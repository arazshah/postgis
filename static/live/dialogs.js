(function(root) {
  'use strict';
  let sequence = 0;
  const node = (tag, cls) => {
    const element = document.createElement(tag);
    if (cls) element.className = cls;
    return element;
  };
  function icon(name) {
    const element = node('span', 'live-dialog-icon');
    element.innerHTML = StudioUI.icon(name);
    return element;
  }
  function prepare(dialog, {title, subtitle = '', glyph = 'settings', size = '', close} = {}) {
    if (dialog.liveFrame) return dialog.liveFrame;
    const trigger = document.activeElement;
    const existing = [...dialog.childNodes];
    const header = node('header', 'live-dialog-head');
    const heading = node('div', 'live-dialog-heading');
    const h2 = node('h2');
    h2.id = 'live-dialog-title-' + (++sequence);
    h2.textContent = title || dialog.getAttribute('aria-label') || 'PostGIS Live';
    const description = node('p');
    description.textContent = subtitle;
    description.hidden = !subtitle;
    heading.append(h2, description);
    const exit = node('button', 'live-dialog-close');
    exit.type = 'button';
    exit.setAttribute('aria-label', 'بستن پنجره');
    exit.title = 'بستن پنجره (Esc)';
    exit.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>';
    exit.onclick = close || (() => dialog.close());
    header.append(icon(glyph), heading, exit);
    const body = node('div', 'live-dialog-body');
    const footer = node('div', 'live-dialog-actions');
    footer.hidden = true;
    body.append(...existing);
    dialog.append(header, body, footer);
    dialog.classList.add('live-dialog');
    if (size) dialog.classList.add('live-dialog-' + size);
    dialog.setAttribute('aria-labelledby', h2.id);
    dialog.removeAttribute('aria-label');
    dialog.addEventListener('close', () => {
      const previous = dialog.liveFrame.trigger;
      if (previous?.isConnected) previous.focus();
    });
    dialog.liveFrame = {header, h2, description, body, footer, exit, trigger};
    return dialog.liveFrame;
  }
  function actions(frame, buttons) {
    frame.footer.replaceChildren(...buttons);
    frame.footer.hidden = !buttons.length;
  }
  function formActions(frame, form) {
    if (!form) { actions(frame, []); return; }
    if (!form.id) form.id = 'live-dialog-form-' + (++sequence);
    const submits = [...form.querySelectorAll('button[type="submit"], input[type="submit"]')];
    for (const submit of submits) {
      submit.setAttribute('form', form.id);
      submit.classList.add('primary');
    }
    actions(frame, submits);
  }
  function standardize(dialog, options) {
    if (dialog.liveFrame) return dialog.liveFrame;
    const oldClose = [...dialog.querySelectorAll('button')].find(b => b.textContent.trim() === 'بستن');
    const oldHeading = dialog.querySelector(':scope > h2, :scope > header h2');
    const oldHeader = oldHeading?.closest('header');
    const title = options?.title || oldHeading?.textContent || dialog.getAttribute('aria-label');
    const close = oldClose ? () => oldClose.click() : undefined;
    const frame = prepare(dialog, {...options, title, close});
    if (oldHeader) oldHeader.hidden = true;
    else if (oldHeading) oldHeading.hidden = true;
    if (oldClose) oldClose.hidden = true;
    return frame;
  }
  function enhancePicker(container) {
    if (!container) return;
    const rows = [...container.querySelectorAll('label')];
    const search = node('input');
    search.type = 'search';
    search.placeholder = 'جستجوی لایه‌ها…';
    search.setAttribute('aria-label', 'جستجوی لایه‌ها');
    const count = node('span', 'live-picker-count');
    const chips = node('div', 'live-picker-chips');
    const update = () => {
      const selected = rows.filter(row => row.querySelector('input')?.checked);
      count.textContent = selected.length + ' لایه انتخاب شده';
      chips.replaceChildren();
      for (const row of selected) {
        const chip = node('button', 'live-picker-chip');
        chip.type = 'button';
        chip.textContent = row.textContent.trim() + ' ×';
        chip.onclick = () => { row.querySelector('input').checked = false; update(); };
        chips.append(chip);
      }
    };
    const controls = node('div', 'live-picker-controls');
    controls.append(search, count);
    container.before(controls);
    container.after(chips);
    container.classList.add('live-picker-list');
    search.oninput = () => {
      const query = search.value.toLocaleLowerCase();
      rows.forEach(row => row.hidden = !row.textContent.toLocaleLowerCase().includes(query));
    };
    container.addEventListener('change', update);
    update();
  }
  function searchableSelect(select) {
    if (select.options.length < 15) return;
    const options = [...select.options];
    const search = node('input');
    search.type = 'search';
    search.placeholder = 'جستجوی لایه…';
    search.setAttribute('aria-label', 'جستجو در گزینه‌های لایه');
    select.before(search);
    search.oninput = () => {
      const current = select.value;
      const query = search.value.toLocaleLowerCase();
      const matches = options.filter(option => option.value === current ||
        option.textContent.toLocaleLowerCase().includes(query) ||
        option.value.toLocaleLowerCase().includes(query));
      select.replaceChildren(...matches);
      select.value = current;
    };
  }
  root.LiveDialogs = {prepare, standardize, actions, formActions, enhancePicker, searchableSelect};
})(typeof window !== 'undefined' ? window : globalThis);
