from django.contrib import admin

from .models import Preset, Track


@admin.register(Track)
class TrackAdmin(admin.ModelAdmin):
    list_display = ('title', 'artist', 'source', 'preview_only', 'created_at')
    list_filter = ('source', 'preview_only')
    search_fields = ('title', 'artist', 'album', 'source_url')


@admin.register(Preset)
class PresetAdmin(admin.ModelAdmin):
    list_display = ('name', 'is_builtin', 'created_at')
