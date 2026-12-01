from django.test import TestCase
from django.urls import reverse
from django.utils import timezone

from accounts.models import User
from billing.models import PlanVoucher
from databases.models import Plan

from .models import Certificate, CertificateTemplate, Event, Registration
from .services import approve, issue


class EventTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(phone='09123456789', phone_verified_at=timezone.now())
        self.other = User.objects.create_user(phone='09123456780', phone_verified_at=timezone.now())
        self.plan = Plan.objects.create(name='90 days', slug='event-test-90', duration_days=90, is_renewable=False,
                                        is_public=False)
        self.event = Event.objects.create(title='نشست', slug='test-event', event_date='۳ آذر', plan=self.plan,
                                          published=True, completed=True, registration_open=False, sectors='دانشگاه')
        self.template = CertificateTemplate.objects.create(event=self.event, title='حضور', text='متن گواهی',
                                                            issuer='PostGIS.ir', auto_issue=True)
        self.url = reverse('events:detail', args=[self.event.slug])

    def test_registration_approval_and_pdf(self):
        self.client.force_login(self.user)
        for _ in range(2):
            self.client.post(self.url, {'full_name': 'آراز شاه کرمی', 'sectors': ['دانشگاه']})
        r = Registration.objects.get(event=self.event)
        self.assertEqual(r.status, Registration.Status.PENDING)
        approve(r)
        approve(r)
        self.assertEqual(PlanVoucher.objects.filter(user=self.user).count(), 1)
        cert = issue(r, self.template)
        self.assertEqual(Certificate.objects.filter(registration=r).count(), 1)
        pdf = reverse('events:pdf', args=[cert.code])
        verify = reverse('events:verify', args=[cert.code])
        response = self.client.get(pdf)
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.content.startswith(b'%PDF'))
        self.client.force_login(self.other)
        self.assertEqual(self.client.get(pdf).status_code, 404)
        self.assertContains(self.client.get(verify), 'گواهی معتبر است')
        cert.revoked = True
        cert.save()
        self.assertContains(self.client.get(verify), 'ابطال شده')

    def test_unpublished_and_closed(self):
        self.client.force_login(self.user)
        self.event.claims_open = False
        self.event.save()
        self.client.post(self.url, {'full_name': 'نام'})
        self.assertFalse(Registration.objects.filter(event=self.event).exists())
        self.event.published = False
        self.event.save()
        self.assertEqual(self.client.get(self.url).status_code, 404)

    def test_guest_registration_and_claim(self):
        self.client.post(self.url, {'full_name': 'شرکت کننده', 'phone': self.user.phone})
        row = Registration.objects.get(event=self.event)
        self.assertIsNone(row.user_id)
        approve(row)
        self.assertFalse(PlanVoucher.objects.exists())
        self.client.force_login(self.other)
        self.client.post(reverse('events:mine'))
        row.refresh_from_db()
        self.assertIsNone(row.user_id)
        self.client.force_login(self.user)
        self.client.post(reverse('events:mine'))
        row.refresh_from_db()
        self.assertEqual(row.user_id, self.user.pk)
        self.assertTrue(row.voucher_id)

    def test_pre_event_never_grants_benefits(self):
        self.event.completed = False
        self.event.registration_open = True
        self.event.save()
        self.client.post(self.url, {'full_name': 'شرکت کننده', 'phone': self.user.phone})
        row = Registration.objects.get(event=self.event)
        self.assertEqual(row.phase, Registration.Phase.BEFORE)
        approve(row)
        self.assertFalse(PlanVoucher.objects.exists())
        self.assertFalse(Certificate.objects.exists())
        self.event.completed = True
        self.event.save()
        self.client.post(self.url, {'full_name': 'شرکت کننده', 'phone': self.user.phone})
        self.assertEqual(Registration.objects.filter(event=self.event).count(), 2)
