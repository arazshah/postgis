from django.db import migrations


def seed(apps, schema_editor):
    Event = apps.get_model('events', 'Event')
    Template = apps.get_model('events', 'CertificateTemplate')
    event, _ = Event.objects.get_or_create(slug='gis-day-1405', defaults={
        'title': 'نخستین نشست تخصصی GIS به مناسبت روز جهانی GIS',
        'event_date': '۳ آذر ۱۴۰۵', 'venue': 'پردیس دانشگاه ارومیه',
        'description': 'ثبت درخواست شرکت‌کنندگان نشست برای استفاده آزمایشی از پایگاه داده مکانی ابری و دریافت گواهی.',
        'sectors': 'دستگاه اجرایی\nدانشگاه\nبخش خصوصی\nنقشه‌برداری',
        'interests': 'نسخه ابری\nنسخه آفلاین سازمانی\nدوره‌های آموزشی',
        'trial_days': 90, 'published': False,
    })
    for title, text in [('گواهی حضور در نشست', 'حضور نامبرده در این نشست گواهی می‌شود.'),
                        ('گواهی آموزش سامانه PostGIS.ir', 'شرکت نامبرده در آموزش سامانه گواهی می‌شود.')]:
        Template.objects.get_or_create(event=event, title=title, defaults={'text': text, 'issuer': 'PostGIS.ir'})


class Migration(migrations.Migration):
    dependencies = [('events', '0001_initial')]
    operations = [migrations.RunPython(seed, migrations.RunPython.noop)]
