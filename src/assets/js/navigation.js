export function openDialog(dialog, trigger) {
  dialog.addEventListener('close', () => trigger.focus({ preventScroll: true }), { once: true });
  dialog.showModal();
  dialog.querySelector('[data-close]')?.focus({ preventScroll: true });
}

export function initNavigation() {
  const header = document.querySelector('.site-header');
  const menu = document.getElementById('mobile-menu');
  const toggle = document.querySelector('.menu-toggle');
  const narrow = matchMedia('(max-width: 1100px)');
  const updateHeader = () => header.classList.toggle('compact', window.scrollY > 90);

  header.classList.add('navigation-ready');
  updateHeader();
  addEventListener('scroll', updateHeader, { passive: true });

  toggle.addEventListener('click', () => {
    toggle.setAttribute('aria-expanded', 'true');
    openDialog(menu, toggle);
  });
  menu.addEventListener('close', () => toggle.setAttribute('aria-expanded', 'false'));
  menu.addEventListener('click', event => {
    if (event.target === menu || event.target.closest('a, [data-close]')) menu.close();
  });
  narrow.addEventListener('change', () => {
    if (!narrow.matches && menu.open) menu.close();
  });
}
