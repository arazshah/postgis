import uuid

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models


class Event(models.Model):
    title = models.CharField('عنوان', max_length=200)
    slug = models.SlugField('شناسه صفحه', unique=True)
    description = models.TextField('معرفی', blank=True)
    poster = models.ImageField('پوستر', upload_to='events/posters/', blank=True)
    event_date = models.CharField('تاریخ برگزاری (شمسی)', max_length=80)
    venue = models.CharField('محل برگزاری', max_length=200, blank=True)
    published = models.BooleanField('انتشار', default=False)
    registration_open = models.BooleanField('ثبت‌نام باز', default=True)
    completed = models.BooleanField('رویداد پایان یافته', default=False)
    claims_open = models.BooleanField('پذیرش درخواست گواهی و هدیه', default=True)
    auto_approve = models.BooleanField('تأیید خودکار ثبت‌نام پیش از رویداد', default=False)
    notify_email = models.BooleanField('ارسال ایمیل تأیید', default=False)
    notify_sms = models.BooleanField('ارسال پیامک تأیید', default=False)
    plan = models.ForeignKey('databases.Plan', on_delete=models.PROTECT, null=True, blank=True, verbose_name='پلن هدیه')
    trial_days = models.PositiveIntegerField('روزهای هدیه', default=90)
    sectors = models.TextField('حوزه‌های کاری (هر خط یک گزینه)', blank=True)
    interests = models.TextField('علاقه‌مندی‌ها (هر خط یک گزینه)', blank=True)
    pickup = models.TextField('آدرس و ساعات دریافت نسخه فیزیکی', blank=True)

    class Meta:
        verbose_name = 'رویداد'
        verbose_name_plural = 'رویدادها'

    def __str__(self):
        return self.title

    def clean(self):
        if self.poster and self.poster.size > 5 * 1024 * 1024:
            raise ValidationError({'poster': 'حجم تصویر حداکثر ۵ مگابایت است.'})
        if self.plan_id and (self.trial_days < 1 or self.plan.duration_days != self.trial_days or self.plan.is_renewable):
            raise ValidationError('پلن هدیه باید غیرقابل تمدید و دارای مدت اعتبار برابر با روزهای هدیه باشد.')


class Registration(models.Model):
    class Phase(models.TextChoices):
        BEFORE = 'before', 'ثبت‌نام پیش از رویداد'
        AFTER = 'after', 'درخواست گواهی و هدیه'

    class Status(models.TextChoices):
        PENDING = 'pending', 'در انتظار بررسی'
        APPROVED = 'approved', 'تأیید شده'
        REJECTED = 'rejected', 'رد شده'

    event = models.ForeignKey(Event, on_delete=models.PROTECT, related_name='registrations')
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, null=True, blank=True)
    phase = models.CharField('نوع درخواست', max_length=6, choices=Phase.choices, default=Phase.AFTER)
    full_name = models.CharField('نام و نام خانوادگی', max_length=150)
    organization = models.CharField('سازمان / شرکت / دانشگاه', max_length=200, blank=True)
    position = models.CharField('سمت', max_length=150, blank=True)
    phone = models.CharField('تلفن همراه', max_length=11)
    email = models.EmailField('ایمیل', blank=True)
    sectors = models.JSONField('حوزه کاری', default=list, blank=True)
    interests = models.JSONField('علاقه‌مندی', default=list, blank=True)
    status = models.CharField('وضعیت', max_length=10, choices=Status.choices, default=Status.PENDING)
    voucher = models.OneToOneField('billing.PlanVoucher', on_delete=models.PROTECT, null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = 'ثبت‌نام رویداد'
        verbose_name_plural = 'ثبت‌نام‌های رویداد'
        constraints = [models.UniqueConstraint(fields=['event', 'user', 'phase'], name='event_unique_user'),
                       models.UniqueConstraint(fields=['event', 'phone', 'phase'], name='event_unique_phone')]

    def __str__(self):
        return f'{self.full_name} — {self.event}'


class CertificateTemplate(models.Model):
    event = models.ForeignKey(Event, on_delete=models.PROTECT, related_name='certificate_templates')
    title = models.CharField('عنوان گواهی', max_length=180)
    text = models.TextField('متن گواهی')
    issuer = models.CharField('صادرکننده', max_length=200)
    duration = models.CharField('مدت آموزش', max_length=80, blank=True)
    artwork = models.ImageField('نوار لوگوها، مهر و امضاهای مجاز', upload_to='events/artwork/', blank=True)
    auto_issue = models.BooleanField('صدور پس از تأیید ثبت‌نام', default=False)

    class Meta:
        verbose_name = 'قالب گواهی'
        verbose_name_plural = 'قالب‌های گواهی'

    def __str__(self):
        return self.title

    def clean(self):
        if self.artwork and self.artwork.size > 5 * 1024 * 1024:
            raise ValidationError({'artwork': 'حجم تصویر حداکثر ۵ مگابایت است.'})


class Certificate(models.Model):
    registration = models.ForeignKey(Registration, on_delete=models.PROTECT, related_name='certificates')
    template = models.ForeignKey(CertificateTemplate, on_delete=models.PROTECT)
    code = models.UUIDField(default=uuid.uuid4, unique=True, editable=False)
    snapshot = models.JSONField(editable=False)
    issued_at = models.DateTimeField(auto_now_add=True)
    revoked = models.BooleanField('ابطال شده', default=False)
    collected = models.BooleanField('تحویل فیزیکی', default=False)

    class Meta:
        verbose_name = 'گواهی صادرشده'
        verbose_name_plural = 'گواهی‌های صادرشده'
        constraints = [models.UniqueConstraint(fields=['registration', 'template'], name='event_unique_certificate')]
