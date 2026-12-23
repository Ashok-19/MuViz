import re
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


class MessyNameTests(TestCase):
    """What files are really called, and the song whose words belong to them. None: no words are better than the wrong ones."""
    SONGS = [
        ('Rap God', 'Eminem', 363),
        ('Rap God (Remix)', 'Eminem', 300),
        ('Blinding Lights', 'The Weeknd', 200),
        ('Monica', 'Anirudh Ravichander, Sublahshini', 219),
        ('Monica', 'Kero Kero', 180),
        ('Unforgettable', 'French Montana feat. Swae Lee', 234),
        ('Unforgettable', 'Imagine Dragons', 190),
        ("We Don't Talk Anymore", 'Charlie Puth', 217),
        ("We Don't Talk Anymore", 'Cliff Richard', 255),
        ('São Paulo', 'The Weeknd & Anitta', 301),
        ('Hello', 'Adele', 295),
        ('Hello', 'Lionel Richie', 251),
        ('நிலவே', 'ஹரிஹரன்', 250),
        ('Baby Doll', 'Meet Bros Anjjan', 240),
        ('I WANNA BE YOUR SLAVE', 'Måneskin', 173),
    ]
    NAMES = [  # file or title, artist label, length in seconds (0: not known yet), which song
        ('Eminem Rap God Explicit', '', 0, 0),
        ('Eminem - Rap God (Explicit)', '', 363, 0),
        ('rap god (explicit)', 'Eminem', 0, 0),
        ('Eminem_-_Rap_God_(Official_Video)', '', 369, 0),
        ('01. Rap God [320kbps]', 'Eminem', 0, 0),
        ('y2mate.com - Eminem  Rap God Explicit_320kbps.mp3', '', 0, 0),
        ('Rap God - Eminem', '', 0, 0),
        ('God', 'Rap', 0, None),
        ('Eminem', 'Rap God', 0, 0),
        ('Eminem - Rap God (Explicit) [XbGs_qK2PQA]', '', 0, 0),
        ('Eminem - Rap God (Explicit)-XbGs_qK2PQA.mp3', '', 0, 0),
        ('Rap God slowed + reverb', 'Eminem', 420, None),
        ('The Weeknd Blinding Lights Official Audio', '', 200, 2),
        ('Blinding Lights', '', 200, 2),
        ('Blinding Lights', '', 0, 2),
        ('Hello', '', 0, None),
        ('Hello', '', 295, 10),
        ('Hello', '', 270, None),
        ('Adele Hello lyrics', '', 0, 10),
        ('Monica - Coolie | Rajinikanth | Anirudh | Sun Pictures', '', 219, 3),
        ('Coolie | Rajinikanth | Anirudh | Sun Pictures', 'Monica', 219, 3),
        ('Monica (From "Coolie")', 'Anirudh Ravichander', 0, 3),
        ('French Montana - Unforgettable ft. Swae Lee', '', 239, 5),
        ("We Don't Talk Anymore (feat. Selena Gomez) [Official Video]", 'Charlie Puth', 231, 7),
        ('Charlie Puth We Dont Talk Anymore', '', 0, 7),
        ('Sao Paulo', 'The Weeknd feat. Anitta', 301, 9),
        ('நிலவே', 'ஹரிஹரன்', 250, 12),
        ('Maneskin I wanna be your slave 4k', '', 0, 14),
        ('Meet Bros Baby Doll Kanika Kapoor Full Video Song', '', 240, 13),
        ('Voice memo 12', '', 60, None),
        ('Rap God', 'Snoop Dogg', 363, None),
        ('Track 05', '', 200, None),
        ('my song', '', 0, None),
        ('Eminem Lose Yourself', '', 0, None),
        ('Rap God (Live)', 'Eminem', 363, None),
        ('Hello', 'Someone Else', 295, None),
        ('Beyonce Hello', '', 0, None),
        ('Interstellar Main Theme', 'Hans Zimmer', 250, None),
    ]

    def test_the_right_words_or_none(self):
        songs = [{'trackName': t, 'artistName': a, 'duration': d, 'syncedLyrics': f'[00:01.00] song {i}.'} for i, (t, a, d) in enumerate(self.SONGS)]
        with patch('visualizer.services.lyrics.requests.get') as get:
            get.return_value.json.return_value = songs
            for name, label, length, which in self.NAMES:
                with self.subTest(name=name, artist=label, length=length):
                    title, artist = LyricsService.infer_title_artist(name, label)
                    found = LyricsService.fetch_from_lrclib(title, artist, length or None)
                    self.assertEqual(found and int(re.search(r'song (\d+)\.', found.lrc)[1]), which)
                    if found:
                        self.assertRegex(found.lrc, r'^\[length:\d\d:\d\d\.\d\d\]\n')

    def test_a_loose_source_must_not_name_another_song(self):
        self.assertTrue(LyricsService.labels_agree('[ti:Rap God]\n[ar:Eminem]\n[00:01.00] a', 'Rap God', 'Eminem'))
        self.assertFalse(LyricsService.labels_agree('[ti:Lose Yourself]\n[ar:Eminem]\n[00:01.00] a', 'Rap God', 'Eminem'))
        self.assertFalse(LyricsService.labels_agree('[ti:Hello]\n[ar:Adele]\n[00:01.00] a', 'Hello', 'Lionel Richie'))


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
