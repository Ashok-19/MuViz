import json
import mimetypes
import os

from django.http import HttpResponse, JsonResponse
from django.shortcuts import get_object_or_404, redirect, render
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_GET, require_POST

from .forms import AudioUploadForm, MusicLinkForm
from .models import Preset, Track
from .services import LyricsService, RemoteAudioError, RemoteAudioService
from .services.artwork import ensure_track_cover, extract_embedded_artwork, save_track_cover


def track_payload(track, **extra):
    payload = {
        'id': track.id,
        'title': track.title,
        'artist': track.artist,
        'duration': track.duration,
        'url': track.audio_url,
        'cover': track.cover_url,
        'source': track.source,
    }
    payload.update(extra)
    return payload


LIBRARY_SIZE = 24


def ensure_track_duration(track):
    """Read the duration from a local file when it was never stored."""
    if track.duration or not track.file:
        return
    try:
        import mutagen
        with track.file.open('rb') as handle:
            audio = mutagen.File(handle)
        length = getattr(getattr(audio, 'info', None), 'length', None)
    except Exception:
        return
    if length:
        track.duration = length
        track.save(update_fields=['duration'])


def index(request):
    """Landing page with upload, link import and the recent library."""
    library = []
    seen = set()
    # Re-uploads of the same song create new rows; show each song once.
    for t in Track.objects.exclude(file='', playback_url='')[:LIBRARY_SIZE * 4]:
        # An upload whose file was deleted from disk would only open a dead
        # player; leave it out (streams are checked when they play).
        if t.file and not t.playback_url and not t.file.storage.exists(t.file.name):
            continue
        title, artist = LyricsService.infer_title_artist(t.title, t.artist)
        title = title or t.title
        key = (title.casefold(), artist.casefold())
        if key in seen:
            continue
        seen.add(key)
        library.append({
            'id': t.id,
            'title': title,
            'artist': artist,
            'source': t.source,
            'cover': t.cover_url,
            'hue': sum(map(ord, title)) * 37 % 360,
        })
        if len(library) >= LIBRARY_SIZE:
            break
    return render(request, 'visualizer/index.html', {'library': library})


def player(request, track_id):
    """Visualizer player page."""
    track = get_object_or_404(Track, pk=track_id)
    # Older uploads predate cover extraction (and some lost their duration
    # to a tag-reading bug); fill both in lazily.
    ensure_track_cover(track)
    ensure_track_duration(track)
    return render(request, 'visualizer/player.html', {
        'track': track,
        'preview_warning': (
            'Preview only: this source exposes a short sample, so playback may stop early.'
            if track.preview_only else ''
        ),
    })


@csrf_exempt
@require_POST
def api_upload(request):
    """Handle audio file upload."""
    form = AudioUploadForm(request.POST, request.FILES)
    if not form.is_valid():
        return JsonResponse({'error': form.errors['file'][0]}, status=400)

    uploaded_file = form.cleaned_data['file']

    # Extract metadata via mutagen
    title = os.path.splitext(uploaded_file.name)[0]
    artist = ''
    album = ''
    duration = None
    try:
        import mutagen
        audio = mutagen.File(uploaded_file, easy=True)
        # An untagged file is an *empty* mapping (falsy) but still has
        # stream info, so test for None rather than truthiness.
        if audio is not None:
            title = (audio.get('title', [title]) or [title])[0] or title
            artist = (audio.get('artist', ['']) or [''])[0]
            album = (audio.get('album', ['']) or [''])[0]
            duration = audio.info.length if getattr(audio, 'info', None) else None
    except Exception:
        pass
    finally:
        uploaded_file.seek(0)

    artwork = extract_embedded_artwork(uploaded_file)

    track = Track.objects.create(
        title=title[:255],
        artist=artist[:255],
        album=album[:255],
        duration=duration,
        file=uploaded_file,
        source='upload',
        file_size=uploaded_file.size,
        mime_type=(mimetypes.guess_type(uploaded_file.name)[0] or '')[:50],
    )
    if artwork:
        save_track_cover(track, *artwork)

    return JsonResponse(track_payload(track, streamed=False))


@csrf_exempt
@require_POST
def api_link(request):
    """Resolve and ingest a remote music link."""
    if request.content_type and 'application/json' in request.content_type:
        try:
            payload = json.loads(request.body or '{}')
        except json.JSONDecodeError:
            payload = {}
        form = MusicLinkForm(payload)
    else:
        form = MusicLinkForm(request.POST)

    if not form.is_valid():
        return JsonResponse({'error': form.errors['url'][0]}, status=400)

    try:
        track = RemoteAudioService.ingest(form.cleaned_data['url'])
    except RemoteAudioError as exc:
        return JsonResponse({'error': str(exc)}, status=400)

    accepts_json = 'application/json' in request.headers.get('Accept', '')
    wants_json = bool(request.content_type and 'application/json' in request.content_type) or accepts_json
    if not wants_json:
        return redirect('visualizer:player', track_id=track.id)

    return JsonResponse(track_payload(
        track,
        streamed=bool(track.playback_url),
        preview_only=track.preview_only,
    ))


@require_GET
def api_presets(request):
    """List all presets."""
    presets = list(Preset.objects.values('id', 'name', 'config', 'is_builtin'))
    return JsonResponse({'presets': presets})


@csrf_exempt
@require_POST
def api_preset_save(request):
    """Save a custom preset."""
    try:
        data = json.loads(request.body)
        name = data.get('name', 'Untitled')
        config = data.get('config', {})
        preset = Preset.objects.create(name=name, config=config)
        return JsonResponse({'id': preset.id, 'name': preset.name})
    except Exception as e:
        return JsonResponse({'error': str(e)}, status=400)


@csrf_exempt
def api_preset_delete(request, preset_id):
    """Delete a custom preset."""
    if request.method == 'DELETE':
        preset = get_object_or_404(Preset, pk=preset_id, is_builtin=False)
        preset.delete()
        return JsonResponse({'ok': True})
    return JsonResponse({'error': 'Method not allowed'}, status=405)


@require_GET
def api_lyrics(request, track_id):
    """Return lyric availability metadata for a track."""
    track = get_object_or_404(Track, pk=track_id)
    resolved = LyricsService.get_for_track(track)
    if not resolved:
        return JsonResponse({'available': False, 'error': 'No lyrics found'})
    return JsonResponse({
        'available': True,
        'synced': resolved.synced,
        'provider': resolved.provider,
        'url': f'/api/lyrics/{track.id}/lrc/',
    })


@require_GET
def api_lyrics_lrc(request, track_id):
    """Return normalized timed LRC for the lyric visualizer."""
    track = get_object_or_404(Track, pk=track_id)
    resolved = LyricsService.get_for_track(track)
    lrc = LyricsService.strip_cache_marker(resolved.lrc) if resolved else ''
    if not lrc:
        # 204 rather than 404: "no lyrics" is a normal outcome, and the
        # player treats an empty body as missing without a console error.
        return HttpResponse(status=204)
    return HttpResponse(lrc, content_type='text/plain; charset=utf-8')
