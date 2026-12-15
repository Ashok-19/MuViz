"""Media file serving with HTTP Range support.

Browsers need `206 Partial Content` responses to seek inside audio files.
Django's built-in static `serve` view always returns the full file, which
makes seeking snap back to 0:00 in Chromium. This view handles byte ranges.
"""

import mimetypes
import re
from pathlib import Path

from django.conf import settings
from django.http import FileResponse, Http404, HttpResponse, StreamingHttpResponse
from django.utils.http import http_date
from django.views.decorators.http import require_http_methods

RANGE_RE = re.compile(r'^bytes=(\d*)-(\d*)$')
CHUNK_SIZE = 256 * 1024


def _resolve_media_path(path: str) -> Path:
    root = Path(settings.MEDIA_ROOT).resolve()
    try:
        full = (root / path).resolve()
    except (OSError, ValueError) as exc:
        raise Http404('Invalid path') from exc
    if root not in full.parents or not full.is_file():
        raise Http404('Media file not found')
    return full


def _iter_range(file_path: Path, start: int, length: int):
    with open(file_path, 'rb') as handle:
        handle.seek(start)
        remaining = length
        while remaining > 0:
            chunk = handle.read(min(CHUNK_SIZE, remaining))
            if not chunk:
                break
            remaining -= len(chunk)
            yield chunk


@require_http_methods(['GET', 'HEAD'])
def serve_media(request, path):
    full = _resolve_media_path(path)
    stat = full.stat()
    size = stat.st_size
    content_type = mimetypes.guess_type(str(full))[0] or 'application/octet-stream'

    match = RANGE_RE.match(request.headers.get('Range', '').strip())
    if match and (match.group(1) or match.group(2)):
        start_text, end_text = match.groups()
        if start_text:
            start = int(start_text)
            end = int(end_text) if end_text else size - 1
        else:
            suffix = int(end_text)
            start = max(0, size - suffix)
            end = size - 1
        end = min(end, size - 1)

        if size == 0 or start >= size or start > end:
            response = HttpResponse(status=416)
            response['Content-Range'] = f'bytes */{size}'
            return response

        length = end - start + 1
        response = StreamingHttpResponse(_iter_range(full, start, length), status=206, content_type=content_type)
        response['Content-Length'] = str(length)
        response['Content-Range'] = f'bytes {start}-{end}/{size}'
    else:
        response = FileResponse(open(full, 'rb'), content_type=content_type)
        response['Content-Length'] = str(size)

    response['Accept-Ranges'] = 'bytes'
    response['Last-Modified'] = http_date(stat.st_mtime)
    response['Cache-Control'] = 'public, max-age=86400'
    return response

