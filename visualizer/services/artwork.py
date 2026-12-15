"""Album artwork helpers: extract embedded covers and cache remote artwork."""

import base64
import hashlib
import logging

import requests
from django.core.files.base import ContentFile

logger = logging.getLogger(__name__)

MAX_ARTWORK_BYTES = 8 * 1024 * 1024
USER_AGENT = 'MuViz/1.0 (+https://github.com/)'

_EXTENSIONS = {
    'image/jpeg': '.jpg',
    'image/jpg': '.jpg',
    'image/png': '.png',
    'image/webp': '.webp',
    'image/gif': '.gif',
}


def _sniff_mime(data: bytes, fallback: str = '') -> str:
    if data.startswith(b'\xff\xd8\xff'):
        return 'image/jpeg'
    if data.startswith(b'\x89PNG\r\n\x1a\n'):
        return 'image/png'
    if data[:4] == b'RIFF' and data[8:12] == b'WEBP':
        return 'image/webp'
    if data[:6] in (b'GIF87a', b'GIF89a'):
        return 'image/gif'
    return (fallback or '').lower()


def extract_embedded_artwork(file_obj) -> tuple[bytes, str] | None:
    """Return (image bytes, mime type) for the front cover embedded in an audio file."""
    try:
        import mutagen
        from mutagen.flac import Picture
    except ImportError:  # pragma: no cover - mutagen is a hard requirement
        return None

    try:
        if hasattr(file_obj, 'seek'):
            file_obj.seek(0)
        audio = mutagen.File(file_obj)
    except Exception:
        return None
    finally:
        if hasattr(file_obj, 'seek'):
            try:
                file_obj.seek(0)
            except Exception:
                pass

    if audio is None:
        return None

    candidates: list[tuple[int, bytes, str]] = []

    # FLAC / Ogg FLAC pictures.
    for picture in getattr(audio, 'pictures', None) or []:
        candidates.append((getattr(picture, 'type', 0), picture.data, picture.mime))

    tags = getattr(audio, 'tags', None)
    if tags is not None:
        # ID3 (MP3, AIFF, WAV with ID3).
        if hasattr(tags, 'getall'):
            try:
                for frame in tags.getall('APIC'):
                    candidates.append((getattr(frame, 'type', 0), frame.data, frame.mime))
            except Exception:
                pass
        # MP4 / M4A.
        try:
            covers = tags.get('covr') if hasattr(tags, 'get') else None
        except Exception:
            covers = None
        for cover in covers or []:
            fmt = getattr(cover, 'imageformat', None)
            mime = 'image/png' if fmt == 14 else 'image/jpeg'
            candidates.append((3, bytes(cover), mime))
        # Ogg Vorbis / Opus.
        try:
            blocks = tags.get('metadata_block_picture') if hasattr(tags, 'get') else None
        except Exception:
            blocks = None
        for block in blocks or []:
            try:
                picture = Picture(base64.b64decode(block))
                candidates.append((picture.type, picture.data, picture.mime))
            except Exception:
                continue

    if not candidates:
        return None

    # Prefer the front cover (type 3), then the largest image.
    candidates.sort(key=lambda item: (item[0] != 3, -len(item[1] or b'')))
    _, data, mime = candidates[0]
    if not data or len(data) > MAX_ARTWORK_BYTES:
        return None
    mime = _sniff_mime(data, mime)
    if mime not in _EXTENSIONS:
        return None
    return data, mime


def download_artwork(url: str) -> tuple[bytes, str] | None:
    if not url:
        return None
    try:
        with requests.get(url, headers={'User-Agent': USER_AGENT}, stream=True, timeout=(8, 20)) as response:
            response.raise_for_status()
            chunks = []
            total = 0
            for chunk in response.iter_content(chunk_size=64 * 1024):
                total += len(chunk)
                if total > MAX_ARTWORK_BYTES:
                    return None
                chunks.append(chunk)
            data = b''.join(chunks)
            mime = _sniff_mime(data, response.headers.get('content-type', '').split(';')[0])
    except Exception as exc:
        logger.info('Artwork download failed for %s: %s', url, exc)
        return None
    if mime not in _EXTENSIONS:
        return None
    return data, mime


def save_track_cover(track, data: bytes, mime: str, save: bool = True) -> bool:
    ext = _EXTENSIONS.get(mime)
    if not data or not ext:
        return False
    digest = hashlib.sha1(data).hexdigest()[:16]
    field = track.cover.field
    name = field.generate_filename(track, f'{digest}{ext}')
    storage = track.cover.storage
    if storage.exists(name):
        # Same artwork already cached (e.g. another track from the same album).
        track.cover.name = name
        if save:
            track.save(update_fields=['cover'])
    else:
        track.cover.save(f'{digest}{ext}', ContentFile(data), save=save)
    return True


def ensure_track_cover(track) -> bool:
    """Populate track.cover from the local audio file if it is missing. Returns True if a cover exists."""
    if track.cover:
        try:
            if track.cover.storage.exists(track.cover.name):
                return True
        except Exception:
            return False
    if not track.file:
        return False
    try:
        if not track.file.storage.exists(track.file.name):
            return False
        with track.file.open('rb') as handle:
            artwork = extract_embedded_artwork(handle)
    except Exception:
        return False
    if not artwork:
        return False
    return save_track_cover(track, *artwork)
