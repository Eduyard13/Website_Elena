// Loaded only after a separate opt-in. Never include chat links or query strings.
export function start(id) {
  const script = document.createElement('script');
  script.src = 'https://mc.yandex.ru/metrika/tag.js';
  script.referrerPolicy = 'no-referrer';
  script.async = true;
  window.ym = function (...args) { window.ym.a.push(args); };
  window.ym.a = [];
  window.ym.l = Date.now();
  window.ym(id, 'init', { defer: true, webvisor: false, clickmap: false, trackLinks: false });
  window.ym(id, 'hit', location.origin + location.pathname, { referer: '' });
  document.head.append(script);
  document.addEventListener('click', event => {
    const link = event.target.closest('a[href]');
    if (!link) return;
    const goal = link.protocol === 'tel:' ? 'phone'
      : link.hostname === 'max.ru' && link.matches('[aria-label*=" — MAX"]') ? 'max_booking'
      : link.hostname === 't.me' ? 'telegram'
      : link.hostname === 'wa.me' ? 'whatsapp'
      : link.matches('.contacts-actions a[href*="yandex.ru"]') ? 'route'
      : link.matches('.direction, .detail-link, .related a') ? 'category' : null;
    if (goal) window.ym(id, 'reachGoal', goal);
  });
}
