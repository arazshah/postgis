"""مانیفست مدیریت رویدادها و گواهینامه‌ها."""
from kernel import nav, plugins

plugin = plugins.register("events", "رویدادها و گواهینامه‌ها", kind="feature",
                          requires=("accounts", "billing", "notifications"))

nav.admin_item("customers", "events.event", None, plugin=plugin.id, order=70)
nav.admin_item("customers", "events.registration", None, plugin=plugin.id, order=71)
nav.admin_item("customers", "events.certificate", None, plugin=plugin.id, order=72)
