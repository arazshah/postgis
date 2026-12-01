from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


def mark_gis_day_completed(apps, schema_editor):
    apps.get_model('events', 'Event').objects.filter(slug='gis-day-1405').update(
        completed=True, registration_open=False, claims_open=True)


class Migration(migrations.Migration):
    dependencies = [
        ('events', '0004_event_notify_email_event_notify_sms'),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]
    operations = [
        migrations.AlterField(model_name='event', name='auto_approve', field=models.BooleanField(default=False, verbose_name='تأیید خودکار ثبت‌نام پیش از رویداد')),
        migrations.AddField(model_name='event', name='completed', field=models.BooleanField(default=False, verbose_name='رویداد پایان یافته')),
        migrations.AddField(model_name='event', name='claims_open', field=models.BooleanField(default=True, verbose_name='پذیرش درخواست گواهی و هدیه')),
        migrations.AddField(model_name='registration', name='phase', field=models.CharField(choices=[('before', 'ثبت‌نام پیش از رویداد'), ('after', 'درخواست گواهی و هدیه')], default='after', max_length=6, verbose_name='نوع درخواست')),
        migrations.AlterField(model_name='registration', name='user', field=models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.PROTECT, to=settings.AUTH_USER_MODEL)),
        migrations.RemoveConstraint(model_name='registration', name='event_unique_user'),
        migrations.RemoveConstraint(model_name='registration', name='event_unique_phone'),
        migrations.AddConstraint(model_name='registration', constraint=models.UniqueConstraint(fields=('event', 'user', 'phase'), name='event_unique_user')),
        migrations.AddConstraint(model_name='registration', constraint=models.UniqueConstraint(fields=('event', 'phone', 'phase'), name='event_unique_phone')),
        migrations.RunPython(mark_gis_day_completed, migrations.RunPython.noop),
    ]
