// Keep links to other dashboard modules outside the embedded satellite workspace.
document.addEventListener('click', event => {
  const link = event.target.closest('a[href]');
  if (!link || link.target || link.hasAttribute('download')) return;
  const url = new URL(link.href, location.href);
  if (url.pathname !== location.pathname && !url.searchParams.has('download')) {
    link.target = '_blank';
    link.rel = 'noopener';
  }
}, true);

document.addEventListener('submit', event => {
  const form = event.target;
  if (!(form instanceof HTMLFormElement) || form.method.toLowerCase() !== 'post') return;
  if (new URL(form.action, location.href).origin !== location.origin) return;
  if (form.querySelector('[name="live"]')) return;
  const flag = document.createElement('input');
  flag.type = 'hidden';
  flag.name = 'live';
  flag.value = '1';
  form.append(flag);
}, true);
