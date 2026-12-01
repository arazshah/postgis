from django.urls import path

from . import views

app_name = 'events'
urlpatterns = [
    path('certificates/verify/<uuid:code>/', views.verify, name='verify'),
    path('certificates/<uuid:code>/pdf/', views.pdf, name='pdf'),
    path('<slug:slug>/poster/', views.poster, name='poster'),
    path('<slug:slug>/', views.detail, name='detail'),
]
