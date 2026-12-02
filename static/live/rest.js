(function(root) {
  'use strict';
  function enhance(container, frame, selected) {
    const items = [...container.querySelectorAll('[data-rest-select]')];
    const forms = [...container.querySelectorAll('[data-rest-panel]')];
    const search = container.querySelector('[data-rest-search]');
    const filter = container.querySelector('[data-rest-filter]');
    let active = null, submit = null, initial = '', busy = false;
    const snapshot = form => JSON.stringify([...form.querySelectorAll('input[type=checkbox]')].map(c => c.checked));
    const dirty = () => active && snapshot(active) !== initial;
    const canLeave = () => !busy && (!dirty() || confirm('تنظیمات ذخیره نشده است. تغییرات کنار گذاشته شود؟'));
    function select(key) {
      const form = forms.find(f => f.dataset.restPanel === key);
      if (!form || form === active || !canLeave()) return;
      if (active && submit) { active.append(submit); active.reset(); }
      active = form;
      initial = snapshot(form);
      forms.forEach(f => f.hidden = f !== form);
      items.forEach(item => item.setAttribute('aria-pressed', String(item.dataset.restSelect === key)));
      container.querySelector('[data-rest-placeholder]').hidden = true;
      submit = form.querySelector('button[type=submit]');
      LiveDialogs.formActions(frame, form);
      const enabled = form.elements.namedItem('enabled');
      const permissions = form.querySelector('[data-rest-permissions]');
      const sync = () => { permissions.disabled = !enabled.checked; };
      enabled.onchange = sync;
      sync();
    }
    function draw() {
      const query = search.value.trim().toLocaleLowerCase();
      const value = filter.value;
      for (const item of items) {
        const matches = value === 'all' || value === item.dataset.status ||
          (value === 'public' && item.dataset.public === '1') ||
          (value === 'write' && item.dataset.write === '1');
        item.hidden = !matches || !item.dataset.restSelect.toLocaleLowerCase().includes(query);
      }
      for (const group of container.querySelectorAll('.live-rest-group')) {
        group.hidden = !group.querySelector('[data-rest-select]:not([hidden])');
        if (query) group.open = true;
      }
      container.querySelector('[data-rest-empty]').hidden = items.some(item => !item.hidden);
    }
    for (const item of items) item.onclick = () => select(item.dataset.restSelect);
    for (const form of forms) {
      form.querySelector('[data-rest-copy]').onclick = async () => {
        const status = form.querySelector('[data-rest-copy-status]');
        try {
          await navigator.clipboard.writeText(form.querySelector('.live-rest-endpoint input').value);
          status.textContent = 'نشانی کپی شد.';
        } catch { status.textContent = 'نشانی را از فیلد بالا انتخاب و کپی کنید.'; }
      };
    }
    search.oninput = draw;
    filter.onchange = draw;
    draw();
    LiveDialogs.actions(frame, []);
    select(selected || items.find(i=>i.dataset.status==='on')?.dataset.restSelect || items[0]?.dataset.restSelect);
    return {
      canLeave,
      key: () => active?.dataset.restPanel,
      setBusy: value => { busy = value; },
      confirmSubmit(form) {
        const flags = [...form.querySelectorAll('input[type=checkbox]')];
        const increased = flags.some(c => c.name !== 'enabled' && !c.defaultChecked && c.checked && !c.disabled);
        const disabled = form.elements.namedItem('enabled').defaultChecked && !form.elements.namedItem('enabled').checked;
        return !(form.elements.namedItem('enabled').checked && increased || disabled) ||
          confirm(disabled ? 'REST API این جدول غیرفعال می‌شود. ادامه می‌دهید؟' : 'مجوز دسترسی جدول گسترده‌تر می‌شود. از تنظیمات مطمئن هستید؟');
      }
    };
  }
  root.LiveRest = {enhance};
})(typeof window !== 'undefined' ? window : globalThis);
