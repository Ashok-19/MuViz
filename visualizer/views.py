import json

from django.conf import settings
from django.http import HttpResponse, JsonResponse
from django.shortcuts import get_object_or_404, render
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_safe, require_POST

from .forms import MusicLinkForm
from .models import Track
from .services import LyricsService, RemoteAudioError, RemoteAudioService

LIBRARY_SIZE = 60


def track_payload(track):
    title, artist = LyricsService.infer_title_artist(track.title, track.artist)
    return {
        'id': track.id,
        'title': title or track.title,
        'artist': artist,
        'duration': track.duration,
        'url': track.audio_url,
        'cover': track.cover_url,
    }


@require_safe
def index(request):
    """The whole app is one page: songs are opened, read and played in the browser."""
    return render(request, 'visualizer/index.html')


@require_safe
def player(request, track_id):
    """Old player links open the same page and start that song."""
    get_object_or_404(Track, pk=track_id)
    return render(request, 'visualizer/index.html', {'start': track_id if settings.SHARED_LIBRARY else ''})


@require_safe
def api_library(request):
    """Songs already kept on this server. Off on a public site, where it would show everyone's songs to everyone."""
    if not settings.SHARED_LIBRARY:
        return JsonResponse({'songs': []})
    songs, seen = [], set()
    for track in Track.objects.exclude(file='', playback_url='')[:LIBRARY_SIZE * 4]:
        if track.file and not track.playback_url and not track.file.storage.exists(track.file.name):
            continue
        song = track_payload(track)
        key = (song['title'].casefold(), song['artist'].casefold())
        if key in seen:
            continue
        seen.add(key)
        songs.append(song)
        if len(songs) >= LIBRARY_SIZE:
            break
    return JsonResponse({'songs': songs})


# csrf_exempt: no accounts or cookies are involved, and the page is a static shell.
@csrf_exempt
@require_POST
def api_link(request):
    """Fetch a song from a link so the browser can read it."""
    try:
        payload = json.loads(request.body or '{}')
    except (json.JSONDecodeError, UnicodeDecodeError):
        payload = {}
    form = MusicLinkForm(payload if isinstance(payload, dict) else {})
    if not form.is_valid():
        return JsonResponse({'error': form.errors['url'][0]}, status=400)
    try:
        track = RemoteAudioService.ingest(form.cleaned_data['url'])
    except RemoteAudioError as exc:
        return JsonResponse({'error': str(exc)}, status=400)
    return JsonResponse(track_payload(track))


@require_safe
def api_lyrics(request):
    """Timed lyrics for a title and artist, as LRC text. Empty when there are none."""
    title = request.GET.get('title', '').strip()[:200]
    artist = request.GET.get('artist', '').strip()[:200]
    try:
        duration = min(max(float(request.GET.get('duration', '')), 0), 36000) or None
    except ValueError:
        duration = None
    if not title:
        return HttpResponse('', content_type='text/plain; charset=utf-8')
    lrc = LyricsService.find(title, artist, duration)
    if not lrc:
        return HttpResponse('', content_type='text/plain; charset=utf-8')
    response = HttpResponse(lrc, content_type='text/plain; charset=utf-8')
    response['Cache-Control'] = 'private, max-age=86400'
    return response
