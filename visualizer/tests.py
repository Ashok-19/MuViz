import io
import shutil
import tempfile
from pathlib import Path
from unittest.mock import patch

from django.core.cache import cache
from django.core.files.base import ContentFile
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings

from visualizer.models import Track
from visualizer.services.artwork import extract_embedded_artwork, save_track_cover
from visualizer.services.lyrics import LyricsService, ResolvedLyrics
from visualizer.services.remote_audio import RemoteAudioService

TEST_MEDIA_ROOT = tempfile.mkdtemp(prefix='muviz-test-media-')
FAKE_JPEG = b'\xff\xd8\xff\xe0' + b'\x00' * 64


def tearDownModule():
    shutil.rmtree(TEST_MEDIA_ROOT, ignore_errors=True)


def mp3_with_cover() -> bytes:
    """A tiny ID3-tagged byte stream carrying a front-cover APIC frame."""
    from mutagen.id3 import APIC, ID3, TIT2, TPE1

    tags = ID3()
    tags.add(TIT2(encoding=3, text='Tagged Song'))
    tags.add(TPE1(encoding=3, text='Tagged Artist'))
    tags.add(APIC(encoding=3, mime='image/jpeg', type=3, desc='Cover', data=FAKE_JPEG))
    buffer = io.BytesIO()
    tags.save(buffer)
    # A few MPEG frame-sync bytes so mutagen recognises the stream as MP3.
    frame = b'\xff\xfb\x90\x64' + b'\x00' * 413
    return buffer.getvalue() + frame * 8


@override_settings(MEDIA_ROOT=TEST_MEDIA_ROOT)
class MediaIsolatedTestCase(TestCase):
    """Base class that keeps uploaded files out of the real media folder."""


class LandingPageTests(MediaIsolatedTestCase):
    def test_index_exposes_upload_and_link_ingest(self):
        response = self.client.get('/')
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, 'Play music.')
        self.assertContains(response, 'SoundCloud, Internet Archive, direct audio.')
        self.assertContains(response, 'id="fileInput"')
        self.assertContains(response, 'multiple')

    def test_empty_library_is_hidden(self):
        response = self.client.get('/')
        self.assertNotContains(response, 'id="libraryGrid"')

    def test_library_lists_playable_tracks_only(self):
        playable = Track.objects.create(title='Playable', playback_url='https://example.com/a.mp3')
        Track.objects.create(title='Ghost Track')  # no audio source

        response = self.client.get('/')
        self.assertContains(response, 'id="libraryGrid"')
        self.assertContains(response, f'/play/{playable.id}/')
        self.assertNotContains(response, 'Ghost Track')


class UploadApiTests(MediaIsolatedTestCase):
    def test_upload_creates_local_track(self):
        response = self.client.post(
            '/api/upload/',
            {'file': SimpleUploadedFile('demo.mp3', b'fake-audio-bytes', content_type='audio/mpeg')},
        )

        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual(payload['title'], 'demo')
        self.assertIn('/media/tracks/', payload['url'])
        self.assertFalse(payload['streamed'])
        self.assertEqual(payload['source'], 'upload')
        self.assertEqual(payload['cover'], '')

    def test_upload_reads_tags_and_embedded_cover(self):
        response = self.client.post(
            '/api/upload/',
            {'file': SimpleUploadedFile('tagged.mp3', mp3_with_cover(), content_type='audio/mpeg')},
        )

        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual(payload['title'], 'Tagged Song')
        self.assertEqual(payload['artist'], 'Tagged Artist')
        self.assertIn('/media/covers/', payload['cover'])
        self.assertTrue(payload['cover'].endswith('.jpg'))

    def test_untagged_upload_still_gets_duration(self):
        import struct
        import wave

        buffer = io.BytesIO()
        with wave.open(buffer, 'wb') as w:
            w.setnchannels(1)
            w.setsampwidth(2)
            w.setframerate(8000)
            w.writeframes(struct.pack('<h', 0) * 8000 * 2)  # 2 seconds of silence
        response = self.client.post(
            '/api/upload/',
            {'file': SimpleUploadedFile('untagged.wav', buffer.getvalue(), content_type='audio/wav')},
        )
        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual(payload['title'], 'untagged')
        self.assertAlmostEqual(payload['duration'], 2.0, places=2)

    def test_upload_rejects_unsupported_extension(self):
        response = self.client.post(
            '/api/upload/',
            {'file': SimpleUploadedFile('notes.txt', b'hello', content_type='text/plain')},
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn('error', response.json())


class LinkApiTests(TestCase):
    def test_link_endpoint_rejects_invalid_url(self):
        response = self.client.post('/api/link/', {'url': 'notaurl'})
        self.assertEqual(response.status_code, 400)
        self.assertIn('valid', response.json()['error'].lower())

    @patch('visualizer.views.RemoteAudioService.ingest')
    def test_link_endpoint_returns_remote_track_payload(self, mock_ingest):
        track = Track.objects.create(
            title='Remote Track',
            artist='Remote Artist',
            source='remote_url',
            source_url='https://example.com/audio.mp3',
            playback_url='https://example.com/audio.mp3',
            mime_type='audio/mpeg',
        )
        mock_ingest.return_value = track

        response = self.client.post(
            '/api/link/',
            data='{"url":"https://example.com/audio.mp3"}',
            content_type='application/json',
        )

        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual(payload['id'], track.id)
        self.assertTrue(payload['streamed'])
        self.assertEqual(payload['source'], 'remote_url')
        self.assertFalse(payload['preview_only'])

    @patch('visualizer.views.RemoteAudioService.ingest')
    def test_plain_form_submit_redirects_to_player(self, mock_ingest):
        track = Track.objects.create(
            title='Remote Track',
            artist='Remote Artist',
            source='remote_url',
            source_url='https://example.com/audio.mp3',
            playback_url='https://example.com/audio.mp3',
            mime_type='audio/mpeg',
        )
        mock_ingest.return_value = track

        response = self.client.post('/api/link/', {'url': 'https://example.com/audio.mp3'})
        self.assertEqual(response.status_code, 302)
        self.assertEqual(response['Location'], f'/play/{track.id}/')


class PlayerPageTests(MediaIsolatedTestCase):
    def test_player_uses_playback_url_and_renders_lyrics_ui(self):
        track = Track.objects.create(
            title='Streaming Track',
            artist='Artist',
            source='remote_url',
            source_url='https://example.com/audio.mp3',
            playback_url='https://example.com/audio.mp3',
            mime_type='audio/mpeg',
        )

        response = self.client.get(f'/play/{track.id}/')
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, 'https://example.com/audio.mp3')
        self.assertContains(response, 'id="lyricsBtn"')
        self.assertContains(response, 'id="lyricsDisplay"')
        self.assertContains(response, 'id="prevTrackBtn"')
        self.assertContains(response, 'id="nextTrackBtn"')
        self.assertContains(response, 'liricle')
        self.assertContains(response, 'lyrics-display.js')
        self.assertContains(response, 'muviz-renderer.js')
        self.assertContains(response, 'id="muvizCanvas"')

    def test_player_backfills_missing_duration(self):
        import struct
        import wave

        buffer = io.BytesIO()
        with wave.open(buffer, 'wb') as w:
            w.setnchannels(1)
            w.setsampwidth(2)
            w.setframerate(8000)
            w.writeframes(struct.pack('<h', 0) * 8000 * 3)
        track = Track.objects.create(title='Old upload')
        track.file.save('old-upload.wav', ContentFile(buffer.getvalue()))
        self.assertIsNone(track.duration)

        response = self.client.get(f'/play/{track.id}/')
        self.assertEqual(response.status_code, 200)
        track.refresh_from_db()
        self.assertAlmostEqual(track.duration, 3.0, places=2)

    def test_library_hides_uploads_whose_file_is_gone(self):
        kept = Track.objects.create(title='Still here')
        kept.file.save('still-here.mp3', ContentFile(b'ID3' + b'\x00' * 64))
        gone = Track.objects.create(title='Deleted from disk')
        gone.file.name = 'tracks/deleted-from-disk.mp3'
        gone.save()

        response = self.client.get('/')
        ids = [item['id'] for item in response.context['library']]
        self.assertIn(kept.id, ids)
        self.assertNotIn(gone.id, ids)

    def test_missing_track_returns_404(self):
        response = self.client.get('/play/999999/')
        self.assertEqual(response.status_code, 404)

    def test_player_shows_preview_warning_when_track_is_preview_only(self):
        track = Track.objects.create(
            title='Preview Track',
            artist='Artist',
            source='soundcloud',
            source_url='https://soundcloud.com/example/preview',
            mime_type='audio/mpeg',
            preview_only=True,
        )

        response = self.client.get(f'/play/{track.id}/')
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, 'Preview only:')

    def test_legacy_youtube_track_still_loads(self):
        track = Track.objects.create(
            title='Legacy Track',
            artist='Legacy Artist',
            source='youtube',
            source_url='https://youtube.com/watch?v=abc123',
            source_identifier='abc123',
            playback_url='https://cdn.example.com/legacy.mp3',
            mime_type='audio/mpeg',
        )

        response = self.client.get(f'/play/{track.id}/')
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, 'Legacy Track')


class LyricsApiTests(TestCase):
    @patch('visualizer.views.LyricsService.get_for_track')
    def test_lyrics_json_endpoint_returns_status(self, mock_get_for_track):
        track = Track.objects.create(title='Lyric Track', artist='Singer')
        mock_get_for_track.return_value = ResolvedLyrics(
            lrc='[00:00.00] spaced words here',
            synced=False,
            provider='lrclib',
        )

        response = self.client.get(f'/api/lyrics/{track.id}/')
        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertTrue(payload['available'])
        self.assertEqual(payload['provider'], 'lrclib')
        self.assertEqual(payload['url'], f'/api/lyrics/{track.id}/lrc/')

    @patch('visualizer.views.LyricsService.get_for_track')
    def test_lyrics_lrc_endpoint_returns_plain_text(self, mock_get_for_track):
        track = Track.objects.create(title='Lyric Track', artist='Singer')
        mock_get_for_track.return_value = ResolvedLyrics(
            lrc='[00:00.00] spaced words here',
            synced=False,
            provider='lrclib',
        )

        response = self.client.get(f'/api/lyrics/{track.id}/lrc/')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response['Content-Type'], 'text/plain; charset=utf-8')
        self.assertContains(response, 'spaced words here')


class RemoteAudioServiceTests(TestCase):
    def test_preview_only_soundcloud_track_is_flagged(self):
        preview_info = {
            'id': '1945951599',
            'formats': [
                {
                    'format_id': 'hls_mp3_1_0_preview',
                    'acodec': 'mp3',
                    'vcodec': 'none',
                    'url': 'https://cf-hls-media.sndcdn.com/playlist/preview-track.m3u8',
                },
                {
                    'format_id': 'http_mp3_1_0_preview',
                    'acodec': 'mp3',
                    'vcodec': 'none',
                    'url': 'https://cf-preview-media.sndcdn.com/preview-track.mp3',
                },
            ],
        }

        with patch.object(RemoteAudioService, 'extract_ytdlp_info', return_value=preview_info):
            resolved = RemoteAudioService.resolve_soundcloud('https://soundcloud.com/example/preview')

        self.assertTrue(resolved.preview_only)


class MediaServingTests(MediaIsolatedTestCase):
    def setUp(self):
        media_dir = Path(TEST_MEDIA_ROOT) / 'tracks'
        media_dir.mkdir(parents=True, exist_ok=True)
        self.sample_path = media_dir / 'media-route-smoke.txt'
        self.sample_path.write_text('muviz-media-ok', encoding='utf-8')

    def tearDown(self):
        self.sample_path.unlink(missing_ok=True)

    def test_uploaded_media_url_is_served(self):
        response = self.client.get('/media/tracks/media-route-smoke.txt')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response['Accept-Ranges'], 'bytes')
        self.assertEqual(b''.join(response.streaming_content), b'muviz-media-ok')

    def test_range_request_returns_partial_content(self):
        response = self.client.get('/media/tracks/media-route-smoke.txt', HTTP_RANGE='bytes=6-10')
        self.assertEqual(response.status_code, 206)
        self.assertEqual(response['Content-Range'], 'bytes 6-10/14')
        self.assertEqual(b''.join(response.streaming_content), b'media')

    def test_suffix_range_returns_tail(self):
        response = self.client.get('/media/tracks/media-route-smoke.txt', HTTP_RANGE='bytes=-2')
        self.assertEqual(response.status_code, 206)
        self.assertEqual(b''.join(response.streaming_content), b'ok')

    def test_unsatisfiable_range_returns_416(self):
        response = self.client.get('/media/tracks/media-route-smoke.txt', HTTP_RANGE='bytes=500-')
        self.assertEqual(response.status_code, 416)
        self.assertEqual(response['Content-Range'], 'bytes */14')

    def test_path_traversal_is_blocked(self):
        response = self.client.get('/media/../manage.py')
        self.assertEqual(response.status_code, 404)
        response = self.client.get('/media/tracks/..%2F..%2Fmanage.py')
        self.assertEqual(response.status_code, 404)

    def test_missing_file_returns_404(self):
        response = self.client.get('/media/tracks/nope.mp3')
        self.assertEqual(response.status_code, 404)


class ArtworkTests(MediaIsolatedTestCase):
    def test_extracts_front_cover_from_id3(self):
        artwork = extract_embedded_artwork(io.BytesIO(mp3_with_cover()))
        self.assertIsNotNone(artwork)
        data, mime = artwork
        self.assertEqual(mime, 'image/jpeg')
        self.assertEqual(data, FAKE_JPEG)

    def test_non_audio_has_no_artwork(self):
        self.assertIsNone(extract_embedded_artwork(io.BytesIO(b'not audio at all')))

    def test_identical_covers_are_stored_once(self):
        first = Track.objects.create(title='One')
        second = Track.objects.create(title='Two')
        save_track_cover(first, FAKE_JPEG, 'image/jpeg')
        save_track_cover(second, FAKE_JPEG, 'image/jpeg')
        first.refresh_from_db()
        second.refresh_from_db()
        self.assertTrue(first.cover_url)
        self.assertEqual(first.cover.name, second.cover.name)


class LyricsServiceTests(TestCase):
    def setUp(self):
        cache.clear()

    def test_misses_are_cached(self):
        track = Track.objects.create(title='Obscure Song', artist='Nobody')
        with patch.object(LyricsService, 'fetch_from_lrclib', return_value=None) as lrclib, \
                patch.object(LyricsService, 'fetch_from_syncedlyrics', return_value=None) as synced:
            self.assertIsNone(LyricsService.get_for_track(track))
            self.assertIsNone(LyricsService.get_for_track(track))
        self.assertEqual(lrclib.call_count, 1)
        self.assertEqual(synced.call_count, 1)

    def test_lrc_endpoint_returns_no_content_when_missing(self):
        track = Track.objects.create(title='Instrumental', artist='Nobody')
        with patch.object(LyricsService, 'get_for_track', return_value=None):
            response = self.client.get(f'/api/lyrics/{track.id}/lrc/')
        self.assertEqual(response.status_code, 204)
        self.assertEqual(response.content, b'')

    def test_strip_cache_marker(self):
        marked = LyricsService.mark_synced_cache('[00:01.00] hello', 'lrclib')
        self.assertTrue(marked.startswith(LyricsService.SYNC_CACHE_PREFIX))
        self.assertEqual(LyricsService.strip_cache_marker(marked), '[00:01.00] hello')
        self.assertEqual(LyricsService.strip_cache_marker('[00:01.00] plain'), '[00:01.00] plain')

    def test_lrc_endpoint_hides_cache_marker(self):
        track = Track.objects.create(
            title='Cached', artist='Singer',
            lyrics_lrc=LyricsService.mark_synced_cache('[00:01.00] cached words', 'lrclib'),
        )
        response = self.client.get(f'/api/lyrics/{track.id}/lrc/')
        self.assertEqual(response.status_code, 200)
        self.assertNotContains(response, 'MuViz-synced')
        self.assertContains(response, 'cached words')
