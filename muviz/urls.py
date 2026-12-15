from django.conf import settings
from django.contrib import admin
from django.urls import include, path, re_path

from visualizer.media import serve_media

urlpatterns = [
    path('admin/', admin.site.urls),
    path('', include('visualizer.urls')),
]

# Uploaded audio must stay reachable when DEBUG=False, and the browser needs
# HTTP Range support to seek, so media goes through a range-aware view.
# Static files are served by WhiteNoise (see settings).
media_prefix = settings.MEDIA_URL.strip('/')
urlpatterns += [
    re_path(rf'^{media_prefix}/(?P<path>.+)$', serve_media, name='media'),
]
