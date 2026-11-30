import base64
import io

import jdatetime
import qrcode
from django.conf import settings
from django.contrib import messages
from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from django.http import HttpResponse
from django.shortcuts import get_object_or_404, redirect, render
from django.template.loader import render_to_string
from django.urls import reverse
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_http_methods, require_safe
from PIL import Image

from accounts.decorators import site_user_required
from kernel.reports import FONT_URL, LOGO_URL, ReportError, to_pdf

from .forms import RegistrationForm
from .models import Certificate, Event
from .services import approve


@never_cache
@require_http_methods(['GET', 'POST'])
def detail(request, slug):
    event = get_object_or_404(Event, slug=slug, published=True)
    user = request.user
    mine = None
    form = None
    eligible = user.is_authenticated and not user.is_staff and user.phone and user.phone_verified_at
    if eligible:
        mine = event.registrations.filter(user=user).first()
        if not mine and event.registration_open:
            form = RegistrationForm(request.POST if request.method == 'POST' else None, event=event,
                                    initial={'full_name': user.full_name, 'organization': user.organization,
                                             'email': user.email})
            if request.method == 'POST' and form.is_valid():
                try:
                    with transaction.atomic():
                        locked = Event.objects.select_for_update().get(pk=event.pk)
                        if not locked.published or not locked.registration_open:
                            raise ValidationError('ثبت‌نام بسته است.')
                        mine = form.save(commit=False)
                        mine.event, mine.user, mine.phone = locked, user, user.phone
                        mine.save()
                        if locked.auto_approve:
                            approve(mine)
                except (IntegrityError, ValidationError):
                    messages.error(request, 'ثبت‌نام انجام نشد؛ اطلاعات را بررسی کنید یا با پشتیبانی تماس بگیرید.')
                return redirect('events:detail', slug=slug)
    return render(request, 'events/detail.html', {'event': event, 'mine': mine, 'form': form,
                                                   'eligible': eligible})


@never_cache
@require_safe
def verify(request, code):
    cert = get_object_or_404(Certificate, code=code)
    return render(request, 'events/verify.html', {'cert': cert})


@require_safe
def poster(request, slug):
    event = get_object_or_404(Event, slug=slug, published=True)
    if not event.poster:
        return HttpResponse(status=404)
    with event.poster.open('rb') as source, Image.open(source) as image:
        image.thumbnail((1400, 1400))
        result = io.BytesIO()
        image.convert('RGB').save(result, format='PNG')
    return HttpResponse(result.getvalue(), content_type='image/png')


@never_cache
@site_user_required
@require_safe
def pdf(request, code):
    cert = get_object_or_404(Certificate, code=code, registration__user=request.user, revoked=False)
    url = settings.CANONICAL_URL.rstrip('/') + reverse('events:verify', args=[cert.code])
    qr = io.BytesIO()
    qr_image = qrcode.make(url).get_image().convert('RGB')
    artwork = cert.snapshot.get('artwork')
    if artwork:
        with Image.open(io.BytesIO(base64.b64decode(artwork))) as art:
            art.thumbnail((1400, qr_image.height))
            strip = Image.new('RGB', (art.width + qr_image.width + 40, qr_image.height), 'white')
            strip.paste(art, (0, (strip.height - art.height) // 2))
            strip.paste(qr_image, (art.width + 40, 0))
            qr_image = strip
    qr_image.save(qr, format='PNG')
    html = render_to_string('events/certificate.html', {'cert': cert, 'url': url, 'qr_url': LOGO_URL,
                            'font_url': FONT_URL.format(w=400), 'bold_font_url': FONT_URL.format(w=700),
                            'issued_date': jdatetime.date.fromgregorian(date=cert.issued_at.date()).strftime('%Y/%m/%d'),
                            'has_artwork': bool(artwork)})
    try:
        content = to_pdf(html, cert.snapshot['title'], logo=qr.getvalue())
    except ReportError:
        return HttpResponse('ساخت PDF موقتاً در دسترس نیست.', status=503)
    response = HttpResponse(content, content_type='application/pdf')
    response['Content-Disposition'] = f'attachment; filename="certificate-{cert.code}.pdf"'
    return response
