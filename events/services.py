import base64
import io

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import transaction
from django.urls import reverse
from PIL import Image

from accounts.sms import send_text
from billing.models import PlanVoucher
from kernel import mail
from notifications.models import Notification

from .models import Certificate, Registration


def notify(r, title, body, key):
    path = reverse('events:mine')
    if r.user_id:
        Notification.objects.create(user=r.user, title=title, body=body, level=Notification.Level.SUCCESS,
                                    url=path, action='مشاهده رویداد')
    url = settings.CANONICAL_URL + path
    if r.user_id and r.event.notify_email:
        transaction.on_commit(lambda: mail.notice(r.user, title, body, url=url, key=key), robust=True)
    if r.event.notify_sms:
        transaction.on_commit(lambda: send_text(r.phone, f'{title}\n{url}'), robust=True)


@transaction.atomic
def issue(registration, template):
    r = Registration.objects.select_for_update().get(pk=registration.pk)
    if (r.status != Registration.Status.APPROVED or template.event_id != r.event_id
            or r.phase != Registration.Phase.AFTER or not r.event.completed):
        raise ValidationError('ثبت‌نام تأییدشده و قالب همین رویداد لازم است.')
    existing = Certificate.objects.filter(registration=r, template=template).first()
    if existing:
        return existing
    artwork = ''
    if template.artwork:
        with template.artwork.open('rb') as source, Image.open(source) as image:
            image.thumbnail((1400, 250))
            buffer = io.BytesIO()
            image.convert('RGB').save(buffer, format='PNG')
            artwork = base64.b64encode(buffer.getvalue()).decode('ascii')
    cert = Certificate.objects.create(registration=r, template=template, snapshot={
        'name': r.full_name, 'event': r.event.title, 'date': r.event.event_date,
        'title': template.title, 'text': template.text, 'issuer': template.issuer, 'duration': template.duration,
        'artwork': artwork,
    })
    notify(r, 'گواهی رویداد صادر شد', template.title, f'event-cert:{cert.pk}')
    return cert


@transaction.atomic
def approve(registration):
    r = Registration.objects.select_for_update().select_related('event').get(pk=registration.pk)
    if r.status == Registration.Status.REJECTED:
        raise ValidationError('درخواست رد شده است.')
    first_approval = r.status != Registration.Status.APPROVED
    event = r.event
    event.clean()
    benefits = event.completed and r.phase == Registration.Phase.AFTER
    if benefits and event.plan_id and r.user_id and not r.voucher_id:
        r.voucher = PlanVoucher.objects.create(user=r.user, plan=event.plan)
    r.status = Registration.Status.APPROVED
    r.save(update_fields=['status', 'voucher'])
    if first_approval:
        notify(r, 'ثبت‌نام رویداد تأیید شد', event.title, f'event-registration:{r.pk}')
    if benefits:
        for template in event.certificate_templates.filter(auto_issue=True):
            issue(r, template)
    return r
