from django.urls import path

from . import views

app_name = 'visualizer'

urlpatterns = [
    path('', views.index, name='index'),
    path('play/<int:track_id>/', views.player, name='player'),
    path('api/library/', views.api_library, name='api_library'),
    path('api/link/', views.api_link, name='api_link'),
    path('api/lyrics/', views.api_lyrics, name='api_lyrics'),
]
