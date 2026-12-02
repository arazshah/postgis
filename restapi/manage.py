"""مدیریت REST API و فرم‌های میدانی یک پایگاه داده (مالک و ویرایشگرها)."""
from django.conf import settings
from django.contrib import messages
from django.http import JsonResponse
from django.shortcuts import get_object_or_404, redirect, render
from django.template.loader import render_to_string
from django.views.decorators.http import require_http_methods

from accounts.decorators import site_user_required
from kernel import tenantdb, workspace
from kernel.tenantdb import TenantError
from publish import access
from publish.models import Service

from . import engine
from .models import ApiTable, FieldForm


@site_user_required
@require_http_methods(["GET", "POST"])
def manage(request, pk):
    db = workspace.get(request, pk, "editor")
    if not db.is_live:
        messages.error(request, "پایگاه داده فعال نیست.")
        return redirect("databases:detail", pk=db.pk)
    service, _ = Service.objects.get_or_create(database=db)
    in_live = getattr(request, "live_rest_flow", False)
    here = redirect("live:workflow_rest" if in_live else "restapi:manage", pk=db.pk)
    if request.method == "POST":
        action = request.POST.get("action", "")
        if action == "save_table":
            schema, _, table = (request.POST.get("table") or "").partition(".")
            try:
                meta = engine.describe(db, schema, table)
            except engine.RestError as exc:
                messages.error(request, str(exc))
                return here
            if request.POST.get("enabled") != "on":
                ApiTable.objects.filter(service=service, schema=schema, table=table).delete()
                messages.success(request, f"{table} از REST API برداشته شد.")
                return here
            writes = {k: request.POST.get(k) == "on" for k in ("can_insert", "can_update", "can_delete")}
            if (writes["can_update"] or writes["can_delete"]) and not meta["pk"]:
                messages.error(request, "برای ویرایش و حذف، جدول کلید اصلی تک‌ستونی لازم دارد (بخش «سلامت داده»).")
                return here
            ApiTable.objects.update_or_create(service=service, schema=schema, table=table, defaults={
                "public_read": request.POST.get("public_read") == "on", **writes})
            messages.success(request, f"تنظیم REST API جدول {table} ذخیره شد.")
            return here
        if action == "form_create":
            t = get_object_or_404(ApiTable, pk=request.POST.get("api_table"), service=service)
            fields = request.POST.getlist("fields")
            title = (request.POST.get("title") or "").strip()
            if not title or not fields:
                messages.error(request, "عنوان و دست‌کم یک ستون برای فرم لازم است.")
                return here
            if not t.can_insert:
                t.can_insert = True
                t.save(update_fields=["can_insert"])
            f = FieldForm.objects.create(api_table=t, title=title[:120], intro=request.POST.get("intro", "")[:2000],
                                         fields=fields[:40], access=request.POST.get("access") or "team")
            messages.success(request, f"فرم «{f.title}» ساخته شد.")
            return here
        f = FieldForm.objects.filter(pk=request.POST.get("form") or 0, api_table__service=service).first()
        if f and action == "form_toggle":
            f.is_open = not f.is_open
            f.save(update_fields=["is_open"])
        elif f and action == "form_delete":
            f.delete()
            messages.success(request, "فرم حذف شد؛ داده‌های ثبت‌شده در جدول می‌مانند.")
        return here
    pks = set()
    try:
        ex = tenantdb.catalog(db)
        tables = [t for t in ex.tables() if t.kind in ("r", "p")]
        pks = ex.single_pk_tables()
    except TenantError as exc:
        messages.error(request, str(exc))
        tables = []
    api = {(a.schema, a.table): a for a in service.api_tables.prefetch_related("forms")}
    rows = []
    for t in tables:
        if t.schema in ("routing",) and t.name in ("configuration", "pointsofinterest"):
            continue
        rows.append({"t": t, "api": api.get((t.schema, t.name)), "has_pk": (t.schema, t.name) in pks})
    rows.sort(key=lambda r: (r["api"] is None, r["t"].schema, r["t"].name))  # جدول‌های فعال اول
    form_cols, pk_of = {}, {}
    for a in api.values():
        try:
            m = engine.describe(db, a.schema, a.table)
            form_cols[a.pk] = [c["name"] for c in m["columns"] if c is not m["geom"] and c["name"] != m["pk"]]
            pk_of[a.pk] = m["pk"] or "id"
        except engine.RestError:
            form_cols[a.pk] = []
            pk_of[a.pk] = "id"
    base = request.build_absolute_uri("/")[:-1]
    if in_live and settings.LIVE_SSO_ENABLED:
        base = settings.LIVE_MAIN_ORIGIN
    context = {
        "db": db, "service": service, "rows": rows, "apis": list(api.values()), "form_cols": form_cols,
        "pk_of": pk_of, "n_active": len(api), "used": access.usage_today(db), "cap": db.plan.publish_daily_requests,
        "base": base, "sample": next(iter(api.values()), None), "forms": FieldForm.objects.filter(
            api_table__service=service).select_related("api_table"),
     }
    if in_live:
        rows.sort(key=lambda r: (r["t"].schema, r["t"].name))
        return JsonResponse({"html": render_to_string("live/workflows/rest.html", context, request=request)})
    return render(request, "restapi/manage.html", context)
