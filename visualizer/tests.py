import io
import shutil
import tempfile
from pathlib import Path
from unittest.mock import patch

from django.core.cache import cache
from django.test import TestCase, override_settings

from visualizer.models import Track
from visualizer.services.artwork import extract_embedded_artwork, save_track_cover
from visualizer.services.lyrics import LyricsService, ResolvedLyrics
from visualizer.services.remote_audio import RemoteAudioError, RemoteAudioService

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


class PageTests(MediaIsolatedTestCase):
    def test_home_is_one_page_with_a_way_to_add_songs(self):
        response = self.client.get('/')
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, 'Add a song')
        self.assertContains(response, 'muviz/app.js')
        self.assertContains(response, '.mp4')

    def test_every_script_the_page_needs_is_served(self):
        from django.contrib.staticfiles import finders
        for name in ('app.js', 'paint.js', 'painter.js', 'worker.js', 'analyse.js', 'lyrics.js', 'world/stage.js', 'world/world.js', 'world/genes.js', 'fonts/narrow.woff2', 'style.css'):
            self.assertIsNotNone(finders.find(f'muviz/{name}'), name)

    def test_old_player_links_still_open_their_song(self):
        track = Track.objects.create(title='Kept', playback_url='https://example.com/a.mp3')
        with override_settings(SHARED_LIBRARY=True):
            self.assertContains(self.client.get(f'/play/{track.id}/'), f'data-start="{track.id}"')
        self.assertEqual(self.client.get('/play/9999/').status_code, 404)


class LibraryApiTests(MediaIsolatedTestCase):
    @override_settings(SHARED_LIBRARY=True)
    def test_lists_playable_songs_once(self):
        Track.objects.create(title='Singer - Song', playback_url='https://example.com/a.mp3')
        Track.objects.create(title='Singer - Song', playback_url='https://example.com/b.mp3')
        Track.objects.create(title='Ghost')
        Track.objects.create(title='Deleted', file='tracks/never-there.mp3')
        songs = self.client.get('/api/library/').json()['songs']
        self.assertEqual([(s['title'], s['artist']) for s in songs], [('Song', 'Singer')])

    @override_settings(SHARED_LIBRARY=False)
    def test_a_public_site_never_lists_other_peoples_songs(self):
        Track.objects.create(title='Private', playback_url='https://example.com/a.mp3')
        self.assertEqual(self.client.get('/api/library/').json(), {'songs': []})


class LinkApiTests(TestCase):
    def post(self, body):
        return self.client.post('/api/link/', data=body, content_type='application/json')

    def test_bad_input_is_refused_politely(self):
        for body in ('{"url":"notaurl"}', '{"url":"ftp://example.com/a.mp3"}', '{}', 'not json', '[1]'):
            response = self.post(body)
            self.assertEqual(response.status_code, 400, body)
            self.assertTrue(response.json()['error'])

    @patch('visualizer.views.RemoteAudioService.ingest')
    def test_returns_what_the_player_needs(self, ingest):
        ingest.return_value = Track.objects.create(title='Remote', artist='Someone', playback_url='https://example.com/a.mp3')
        payload = self.post('{"url":"https://example.com/a.mp3"}').json()
        self.assertEqual((payload['title'], payload['artist'], payload['url']), ('Remote', 'Someone', 'https://example.com/a.mp3'))

    @patch('visualizer.views.RemoteAudioService.ingest', side_effect=RemoteAudioError('No audio there.'))
    def test_a_dead_link_says_why(self, _):
        response = self.post('{"url":"https://example.com/a.mp3"}')
        self.assertEqual((response.status_code, response.json()['error']), (400, 'No audio there.'))


class LyricsApiTests(TestCase):
    def setUp(self):
        cache.clear()

    def test_timed_lyrics_come_back_as_text_and_are_remembered(self):
        found = ResolvedLyrics(lrc='[00:01.00] hello', synced=True, provider='lrclib')
        with patch.object(LyricsService, 'fetch_from_lrclib', return_value=found) as lrclib:
            for _ in range(2):
                response = self.client.get('/api/lyrics/', {'title': 'Song', 'artist': 'Singer', 'duration': '200'})
                self.assertEqual(response.content.decode(), '[00:01.00] hello')
        self.assertEqual(lrclib.call_count, 1)

    def test_nothing_found_is_quietly_empty(self):
        with patch.object(LyricsService, 'fetch_from_lrclib', return_value=None) as lrclib, \
                patch.object(LyricsService, 'fetch_from_syncedlyrics', return_value=None) as loose:
            for _ in range(2):
                self.assertEqual(self.client.get('/api/lyrics/', {'title': 'AUD-0003', 'duration': 'abc'}).content, b'')
        self.assertEqual(lrclib.call_count, 1)
        loose.assert_not_called()  # without an artist a loose match would show the wrong song's words
        self.assertEqual(self.client.get('/api/lyrics/').content, b'')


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

    def test_strip_cache_marker(self):
        marked = LyricsService.mark_synced_cache('[00:01.00] hello', 'lrclib')
        self.assertTrue(marked.startswith(LyricsService.SYNC_CACHE_PREFIX))
        self.assertEqual(LyricsService.strip_cache_marker(marked), '[00:01.00] hello')
        self.assertEqual(LyricsService.strip_cache_marker('[00:01.00] plain'), '[00:01.00] plain')
