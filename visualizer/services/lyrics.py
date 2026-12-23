import hashlib
import html
import re
import unicodedata
from dataclasses import dataclass

import requests
from django.core.cache import cache


@dataclass
class ResolvedLyrics:
    lrc: str
    synced: bool
    provider: str


class LyricsService:
    USER_AGENT = 'MuViz/1.0 (+https://github.com/)'
    SYNC_CACHE_PREFIX = '[source:MuViz-synced:'
    MISS_CACHE_SECONDS = 60 * 30

    @classmethod
    def get_for_track(cls, track) -> ResolvedLyrics | None:
        cached_lrc = (track.lyrics_lrc or '').strip()
        cached_provider = cls.read_cached_synced_provider(cached_lrc)
        if cached_provider:
            return ResolvedLyrics(lrc=cached_lrc, synced=True, provider='cache')

        title, artist = cls.infer_title_artist(track.title, track.artist)
        if not title:
            return None

        # Provider lookups are slow; remember misses for a while so repeat
        # visits (and the availability + LRC endpoint pair) stay fast.
        miss_key = cls.miss_cache_key(track.id, title, artist)
        if cache.get(miss_key):
            return None

        resolved = cls.fetch_from_lrclib(title, artist, track.duration)
        if not resolved:
            resolved = cls.fetch_from_syncedlyrics(title, artist, track.duration)
        if not resolved:
            cache.set(miss_key, True, cls.MISS_CACHE_SECONDS)
            if cached_lrc and not cached_provider:
                # Drop untrusted historical cache entries that were generated without
                # provider-verified sync metadata, so they cannot cause drift.
                track.lyrics_lrc = ''
                track.save(update_fields=['lyrics_lrc'])
            return None

        marked_lrc = cls.mark_synced_cache(resolved.lrc, resolved.provider)
        if track.lyrics_lrc != marked_lrc:
            track.lyrics_lrc = marked_lrc
            track.save(update_fields=['lyrics_lrc'])

        return ResolvedLyrics(lrc=marked_lrc, synced=True, provider=resolved.provider)

    @classmethod
    def find(cls, raw_title: str, raw_artist: str, duration: float | None) -> str:
        """Timed lyrics by name alone, for songs that never leave the listener's device."""
        title, artist = cls.infer_title_artist(raw_title, raw_artist)
        if not title:
            return ''
        key = 'muviz:lrc:' + hashlib.sha256(f'3|{title}|{artist}|{round(duration or 0)}'.casefold().encode()).hexdigest()
        known = cache.get(key)
        if known is not None:
            return known
        resolved = cls.fetch_from_lrclib(title, artist, duration)
        # The second source matches loosely, so it is only asked when the artist is known.
        if not resolved and artist:
            resolved = cls.fetch_from_syncedlyrics(title, artist, duration)
        lrc = cls.strip_cache_marker(resolved.lrc) if resolved else ''
        cache.set(key, lrc, 86400 if lrc else cls.MISS_CACHE_SECONDS)
        return lrc

    @classmethod
    def miss_cache_key(cls, track_id, title: str, artist: str) -> str:
        digest = cls.normalized_text(f'{title}|{artist}').replace(' ', '-')[:120]
        return f'muviz:lyrics-miss:{track_id}:{digest}'

    @classmethod
    def strip_cache_marker(cls, lrc: str) -> str:
        lines = (lrc or '').strip().splitlines()
        if lines and lines[0].strip().startswith(cls.SYNC_CACHE_PREFIX):
            lines = lines[1:]
        return '\n'.join(lines).strip()

    @classmethod
    def read_cached_synced_provider(cls, lrc: str) -> str | None:
        if not lrc:
            return None
        first_line = lrc.splitlines()[0].strip()
        if not first_line.startswith(cls.SYNC_CACHE_PREFIX) or not first_line.endswith(']'):
            return None
        provider = first_line[len(cls.SYNC_CACHE_PREFIX):-1].strip()
        return provider or None

    @classmethod
    def mark_synced_cache(cls, lrc: str, provider: str) -> str:
        safe_lrc = (lrc or '').strip()
        if not safe_lrc:
            return ''

        existing_provider = cls.read_cached_synced_provider(safe_lrc)
        if existing_provider:
            return safe_lrc

        safe_provider = re.sub(r'[^a-z0-9_\-]+', '-', (provider or 'unknown').lower()).strip('-') or 'unknown'
        return f'{cls.SYNC_CACHE_PREFIX}{safe_provider}]\n{safe_lrc}'

    # ── Reading a song's name ──
    # Files carry a lot besides the name: "01. Eminem - Rap God (Explicit) [Official Video] 320kbps (1).mp3".
    JUNK = (
        r'official|lyrics?|lyrical|audio|video|visuali[sz]er|explicit|clean|uncensored|hd|hq|uhd|4k|8k|1080p|720p|480p|'
        r'\d{2,3}\s?kbps|remaster(?:ed)?|full\s+song|music\s+video|m/?v|with\s+lyrics|letra|audio\s+only|high\s+quality|'
        r'prod\.?|copyright|free\s+download|bonus\s+track|album\s+version|single\s+version|dolby|atmos|jukebox|topic'
    )
    LOOSE_JUNK = (
        r'official\s+(?:music\s+|lyric\s+|hd\s+|4k\s+)?(?:video|audio|visuali[sz]er)|(?:full\s+)?(?:video|audio)\s+song|full\s+song|'
        r'lyric(?:al|s)?\s+video|music\s+video|with\s+lyrics|\d{2,3}\s?kbps|explicit(?:\s+version)?|uncensored|1080p|720p|480p|4k|'
        r'album\s+version|high\s+quality|remaster(?:ed)?(?:\s+\d{4})?|\d{4}\s+remaster(?:ed)?|(?:video|audio|lyrics?|lyrical|hd|hq)(?=\s*$)'
    )
    # A version with another tempo or arrangement: the usual lyrics would run off, so only its own will do.
    OTHER_VERSION = r'\b(slowed|reverb|sped\s*up|speed\s*up|nightcore|8d|remix|mashup|live|acoustic|karaoke|instrumental|cover|unplugged|reprise|lofi|lo-fi)\b'
    FEATURED = r'\s*[(\[]?\b(?:feat|ft|featuring)\b\.?\s.*$'

    @classmethod
    def infer_title_artist(cls, raw_title: str, raw_artist: str) -> tuple[str, str]:
        title = html.unescape((raw_title or '').strip())
        artist = html.unescape((raw_artist or '').strip())

        if not artist:
            parts = re.split(r'\s+[-–—]\s+', cls.tidy(title), maxsplit=1)
            if len(parts) == 2 and all(parts):
                artist, title = parts

        return cls.clean_title(title), cls.clean_artist(artist)

    @classmethod
    def tidy(cls, name: str) -> str:
        """The name without file endings, track numbers, site names and the labels that downloads carry."""
        text = html.unescape(name or '')
        text = re.sub(r'[\[(-]([\w-]{11})[\])]?(?=\s*(?:\.\w{3,4})?\s*$)', lambda m: ' ' if re.search(r'\d', m[1]) and re.search(r'[a-z][A-Z]|[A-Z][a-z]*\d|\d[a-zA-Z]|_', m[1]) else m[0], text)
        text = text.replace('_', ' ').replace('｜', '|').replace('：', ':')
        text = re.sub(r'\.(mp3|m4a|mp4|wav|flac|ogg|opus|aac|webm|mov|wma)\s*$', '', text, flags=re.I)
        text = re.sub(r'(?:https?://)?\b(?:www\.)?[\w-]+\.(?:com|net|org|in|io|me|co|info|cc|to)\b', ' ', text, flags=re.I)
        text = re.sub(r'\s*\(\d{1,2}\)\s*$', '', text)
        text = re.sub(rf'[\[({{][^\])}}]*\b(?:{cls.JUNK})\b[^\])}}]*[\])}}]', ' ', text, flags=re.I)
        text = re.sub(rf'(?<![\w])(?:{cls.LOOSE_JUNK})(?![\w])', ' ', text, flags=re.I)
        text = re.sub(r'^\s*(?:track\s*)?(?:\d{1,2}\s*[.)-]\s*|0\d\s+)(?=\D)', '', text, flags=re.I)
        text = re.sub(r'[\[(]\s*[\])]', ' ', text)
        text = re.sub(r'\s+', ' ', text)
        text = re.sub(r'(?:\s[-–—|]\s*)+$|^(?:\s*[-–—|]\s)+', '', text)
        return text.strip(' -–—|')

    @classmethod
    def clean_title(cls, title: str) -> str:
        return cls.tidy(title) or re.sub(r'\s+', ' ', title or '').strip()

    @classmethod
    def clean_artist(cls, artist: str) -> str:
        artist = re.sub(r'\s+-\s+topic$|vevo$', '', artist or '', flags=re.I)
        return re.sub(r'\s+', ' ', artist).strip(' -')

    @classmethod
    def core(cls, title: str) -> str:
        """The bare title: no guests, no "(from the film)"."""
        text = re.sub(cls.FEATURED, '', title or '', flags=re.I)
        text = re.sub(r'\s*[\[(][^\])]*[\])]\s*', ' ', text)
        text = re.sub(r'\s+-\s+(?:from\b|\d{4}\b|single\b|remaster).*$', '', text, flags=re.I)
        return text.strip() or (title or '').strip()

    @classmethod
    def words(cls, text: str) -> list[str]:
        return cls.normalized_text(text).split()

    @classmethod
    def people(cls, artist: str) -> list[set[str]]:
        """Every name in an artist line, each as a set of words."""
        names = re.split(r'\s*(?:,|;|/|&|\+|\bx\b|\band\b|\bfeat\b\.?|\bft\b\.?|\bfeaturing\b|\bwith\b)\s*', artist or '', flags=re.I)
        return [w for w in (set(cls.words(n)) - {'the'} for n in names) if w]

    # ── Asking ──
    @classmethod
    def fetch_from_lrclib(cls, title: str, artist: str, duration: float | None) -> ResolvedLyrics | None:
        whole = f'{artist} {title}'.strip()
        asks = []
        if artist:
            asks.append({'track_name': cls.core(title), 'artist_name': re.split(r'\s*(?:,|&|;|\bfeat\b|\bft\b)', artist, flags=re.I)[0].strip()})
        parts = [p.strip() for p in re.split(r'\s*\|\s*|\s+[-–—]\s+', title) if p.strip()]
        asks.append({'q': ' '.join(cls.words(cls.core(whole)))[:120]})
        if len(parts) > 1:
            asks.append({'q': ' '.join(cls.words(f'{artist} {parts[0]}'))[:120]})
        for params in asks[:3]:
            if not any(params.values()):
                continue
            try:
                response = requests.get(
                    'https://lrclib.net/api/search',
                    params=params,
                    headers={'User-Agent': cls.USER_AGENT},
                    timeout=(6, 12),
                )
                response.raise_for_status()
                data = response.json()
            except Exception:
                continue
            found = data if isinstance(data, list) else []
            best = cls.select_best_lrclib_match(found, title, artist, duration)
            if not best and artist:
                # "Rap God - Eminem": the two can be the wrong way round, or not be artist and title at all.
                best = cls.select_best_lrclib_match(found, f'{artist} - {title}', '', duration, least=2)
            if best:
                length = best.get('duration')
                head = f'[length:{cls.format_timestamp(length)}]\n' if length else ''
                return ResolvedLyrics(lrc=head + best['syncedLyrics'].strip(), synced=True, provider='lrclib')
        return None

    @classmethod
    def select_best_lrclib_match(cls, candidates: list[dict], title: str, artist: str, duration: float | None, least: int = 1) -> dict | None:
        """The entry that is this song, or nothing. Someone else's words are worse than none, so everything has to add up."""
        said = cls.words(f'{artist} {title}')
        known = set(said)
        given = cls.people(artist)
        name = cls.words(cls.core(title))
        parts = [cls.words(cls.core(p)) for p in re.split(r'\s*\|\s*|\s+[-–—]\s+', title)]
        version = set(re.findall(cls.OTHER_VERSION, title.lower()))
        fits = []
        for entry in candidates:
            if not (isinstance(entry, dict) and (entry.get('syncedLyrics') or '').strip()):
                continue
            its_title = entry.get('trackName') or entry.get('name') or ''
            its_name = cls.words(cls.core(its_title))
            if not its_name or set(re.findall(cls.OTHER_VERSION, its_title.lower())) != version:
                continue
            who = cls.people(entry.get('artistName') or '')
            length = entry.get('duration')
            off = abs(float(length) - float(duration)) if duration and length else None
            if off is not None and off > 45:
                continue
            same = its_name == name or its_name in parts or ''.join(its_name) == ''.join(name)
            if given:
                # The artist is known: one of the names has to be the same, or be part of the other.
                if not any(a <= b or b <= a for a in given for b in who):
                    continue
                if not same and not (set(its_name) <= known and len(set(name) - set(its_name)) <= max(1, len(name) // 3)):
                    continue
                sure = 3 if same else 2
            else:
                singers = [p for p in who if p <= known]
                if not singers and off is not None and off <= 4 and set(its_name) <= known:
                    # Names are often shortened in file names; then the length has to confirm it.
                    singers = [p for p in who if len(p & (known - set(its_name))) * 2 >= len(p)]
                if singers and set(its_name) <= known:
                    # Artist and title run together: between them they must explain nearly the whole name.
                    left = known - set(its_name) - set().union(*who) - set().union(*[p for p in parts if tuple(p) != tuple(its_name)] if same and len(parts) > 2 else [set()]) - {'the', 'by', 'ft', 'feat', 'and', 'x', 'from', 'song'}
                    if len(left) > (1 if off is None else 2) and not same:
                        continue
                    sure = 3 if not left else 2
                elif same:
                    sure = 1  # only a title: plenty of songs share one
                else:
                    continue
            fits.append((sure, off, entry, tuple(sorted(' '.join(sorted(p)) for p in who[:1]))))
        if not fits:
            return None
        top = max(f[0] for f in fits)
        if top < least:
            return None
        if top == 1:
            near = [f for f in fits if f[1] is not None and f[1] <= 2.5]
            if near:
                fits = near
            elif duration or len({f[3] for f in fits}) > 1:
                return None
        else:
            fits = [f for f in fits if f[0] == top or (f[1] is not None and f[1] <= 2 and f[0] > 1)]
        return min(fits, key=lambda f: (f[1] if f[1] is not None else 0, -f[0]))[2]

    @classmethod
    def fetch_from_syncedlyrics(cls, title: str, artist: str, duration: float | None) -> ResolvedLyrics | None:
        search_term = f'{title} {artist}'.strip()
        if not search_term:
            return None
        try:
            import syncedlyrics
            synced = syncedlyrics.search(search_term, synced_only=True)
            if synced and cls.labels_agree(synced, title, artist):
                return ResolvedLyrics(lrc=synced, synced=True, provider='syncedlyrics')
        except Exception:
            return None
        return None

    @classmethod
    def labels_agree(cls, lrc: str, title: str, artist: str) -> bool:
        """This source guesses. When the words say whose they are, they have to be this song's."""
        its_title = re.search(r'^\[ti:(.+)\]\s*$', lrc, flags=re.M)
        its_artist = re.search(r'^\[ar:(.+)\]\s*$', lrc, flags=re.M)
        if its_title and not set(cls.words(cls.core(its_title[1]))) & set(cls.words(cls.core(title))):
            return False
        if its_artist and artist and cls.people(its_artist[1]):
            return any(a & b for a in cls.people(artist) for b in cls.people(its_artist[1]))
        return True

    @classmethod
    def normalized_text(cls, text: str) -> str:
        """Lower case, no accents, no punctuation, in any script."""
        flat = unicodedata.normalize('NFKD', (text or '').casefold())
        flat = ''.join(c for c in flat if not ('\u0300' <= c <= '\u036f')).replace("'", '').replace('’', '')
        return ' '.join(re.findall(r'[^\W_]+(?:[\u0900-\u0fff]*[^\W_]*)*', unicodedata.normalize('NFC', flat)))

    @classmethod
    def estimate_lrc(cls, plain_lyrics: str, duration: float | None) -> str:
        lines = [line.strip() for line in plain_lyrics.splitlines() if line.strip()]
        if not lines:
            return ''

        weights = [max(1.0, len(line.split()) * 0.55) for line in lines]
        total_weight = sum(weights)
        total_duration = max(float(duration or 0), total_weight)
        scale = total_duration / total_weight if total_weight else 1.0

        cursor = 0.0
        output = []
        for line, weight in zip(lines, weights):
            output.append(f'[{cls.format_timestamp(cursor)}] {line}')
            cursor += weight * scale
        return '\n'.join(output)

    @classmethod
    def format_timestamp(cls, seconds: float) -> str:
        seconds = max(0.0, float(seconds))
        minutes = int(seconds // 60)
        remainder = seconds - minutes * 60
        return f'{minutes:02d}:{remainder:05.2f}'
