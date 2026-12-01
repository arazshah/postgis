import csv

from django.contrib import admin, messages
from django.core.exceptions import ValidationError
from django.http import HttpResponse
from django.template.response import TemplateResponse

from .models import Certificate, CertificateTemplate, Event, Registration
from .services import approve, issue


class CertificateTemplateInline(admin.TabularInline):
    model = CertificateTemplate
    extra = 0


@admin.register(Event)
class EventAdmin(admin.ModelAdmin):
    list_display = ('title', 'slug', 'published', 'registration_open', 'completed', 'claims_open', 'trial_days')
    prepopulated_fields = {'slug': ('title',)}
    inlines = [CertificateTemplateInline]


@admin.register(Registration)
class RegistrationAdmin(admin.ModelAdmin):
    list_display = ('full_name', 'event', 'organization', 'phone', 'phase', 'status', 'created_at')
    list_filter = ('event', 'phase', 'status')
    search_fields = ('full_name', 'phone', 'email', 'organization')
    readonly_fields = ('event', 'user', 'phone', 'phase', 'voucher', 'status', 'created_at')
    actions = ['approve_selected', 'reject_selected', 'issue_selected', 'export_selected']

    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False

    @admin.action(description='تأیید و تخصیص هدیه', permissions=['change'])
    def approve_selected(self, request, queryset):
        for r in queryset:
            try:
                approve(r)
            except ValidationError as exc:
                self.message_user(request, str(exc), messages.ERROR)

    @admin.action(description='رد درخواست‌های در انتظار', permissions=['change'])
    def reject_selected(self, request, queryset):
        queryset.filter(status=Registration.Status.PENDING).update(status=Registration.Status.REJECTED)

    @admin.action(description='صدور گواهی با انتخاب قالب', permissions=['change'])
    def issue_selected(self, request, queryset):
        approved = queryset.filter(status=Registration.Status.APPROVED, phase=Registration.Phase.AFTER, event__completed=True)
        templates = CertificateTemplate.objects.filter(event_id__in=approved.values('event_id'))
        if request.POST.get('confirm_issue'):
            try:
                template = templates.get(pk=request.POST.get('template_id'))
            except (ValueError, CertificateTemplate.DoesNotExist):
                self.message_user(request, 'قالب معتبر انتخاب نشده است.', messages.ERROR)
                return None
            for r in approved.filter(event=template.event):
                issue(r, template)
            self.message_user(request, 'صدور گواهی انجام شد.', messages.SUCCESS)
            return None
        return TemplateResponse(request, 'admin/events/issue.html', {
            **self.admin_site.each_context(request), 'title': 'انتخاب قالب گواهی',
            'templates': templates, 'registrations': approved, 'opts': self.model._meta,
        })

    @admin.action(description='خروجی CSV شرکت‌کنندگان', permissions=['view'])
    def export_selected(self, request, queryset):
        response = HttpResponse('\ufeff', content_type='text/csv; charset=utf-8')
        response['Content-Disposition'] = 'attachment; filename="event-registrations.csv"'
        writer = csv.writer(response)
        writer.writerow(['نام', 'رویداد', 'سازمان', 'سمت', 'موبایل', 'ایمیل', 'حوزه', 'علاقه', 'وضعیت'])
        def safe(value):
            value = str(value)
            return "'" + value if value.lstrip().startswith(('=', '+', '-', '@')) else value
        for r in queryset.select_related('event'):
            writer.writerow([safe(v) for v in (r.full_name, r.event.title, r.organization, r.position,
                r.phone, r.email, '، '.join(r.sectors), '، '.join(r.interests), r.get_status_display())])
        return response


@admin.register(Certificate)
class CertificateAdmin(admin.ModelAdmin):
    list_display = ('registration', 'template', 'issued_at', 'revoked', 'collected')
    list_filter = ('template__event', 'revoked', 'collected')
    search_fields = ('registration__full_name', 'code')
    readonly_fields = ('registration', 'template', 'code', 'snapshot', 'issued_at')

    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False
