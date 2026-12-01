"""مانیفست مدیریت رویدادها و گواهینامه‌ها."""
from kernel import nav, plugins, showcase

plugin = plugins.register("events", "رویدادها و گواهینامه‌ها", kind="feature",
                          requires=("accounts", "billing", "notifications"))

nav.admin_item("customers", "events.event", None, plugin=plugin.id, order=70)
nav.admin_item("customers", "events.registration", None, plugin=plugin.id, order=71)
nav.admin_item("customers", "events.certificate", None, plugin=plugin.id, order=72)

showcase.add(plugin.id, showcase.Showcase(
    tagline="ثبت‌نام رویداد، هدیه آزمایشی و گواهینامه آنلاین در یک صفحه",
    category="edu",
    features=(
        "صفحه اختصاصی و قابل تنظیم برای هر رویداد",
        "ثبت‌نام و تأیید شرکت‌کنندگان از پنل مدیریت",
        "اعطای اعتبار آزمایشی پایگاه داده پس از تأیید",
        "گواهینامه PDF با کد و استعلام آنلاین",
    ),
    details="برگزارکنندگان می‌توانند برای هر نشست یا دوره آموزشی صفحه اختصاصی بسازند، "
            "اطلاعات شرکت‌کنندگان را دریافت و درخواست‌ها را بررسی کنند. پس از تأیید، "
            "شرکت‌کننده می‌تواند هدیه آزمایشی تعیین‌شده را دریافت کند و گواهینامه خود را "
            "به صورت PDF دانلود کند. اعتبار گواهینامه از طریق صفحه استعلام قابل بررسی است.",
    audiences=("edu", "org", "student"),
    steps=(
        ("رویداد بسازید", "اطلاعات، شرایط ثبت‌نام و قالب گواهینامه را تنظیم کنید."),
        ("درخواست‌ها را بررسی کنید", "شرکت‌کنندگان واجد شرایط را تأیید کنید."),
        ("گواهینامه صادر کنید", "هدیه و گواهی را در اختیار شرکت‌کننده قرار دهید."),
    ),
))
