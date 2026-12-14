const categories = new Set(['strizhki', 'okrashivanie', 'tonirovanie', 'slozhnoe-okrashivanie', 'ukladki', 'narashchivanie']);

function goalFor(link) {
  if (link.protocol === 'tel:') return ['phone'];
  if (link.hostname === 'max.ru') return ['max_booking'];
  if (link.hostname === 't.me') return ['telegram'];
  if (link.hostname === 'wa.me') return ['whatsapp'];
  if (link.hostname === 'yandex.ru' && new URL(link.href).searchParams.get('mode') === 'routes') return ['route'];
  if (link.origin !== location.origin) return;
  const category = link.pathname === '/uslugi/' ? link.hash.slice(1)
    : link.pathname.match(/^\/uslugi\/([a-z-]+)\/$/)?.[1];
  if (categories.has(category)) return ['category', { category }];
}

function source() {
  if (!document.referrer) return '';
  const ref = new URL(document.referrer);
  if (!['http:', 'https:'].includes(ref.protocol)) return '';
  return ref.origin + '/';
}

let initialized = false;
export function start(id, enabled) {
  if (initialized || !enabled()) return;
  initialized = true;
  const script = document.createElement('script');
  script.src = 'https://mc.yandex.ru/metrika/tag.js';
  script.referrerPolicy = 'no-referrer';
  script.async = true;
  window.ym = function (...args) { window.ym.a.push(args); };
  window.ym.a = [];
  window.ym.l = Date.now();
  // Only known canonical paths. Never forward arbitrary URLs, fragments or query values.
  const url = document.querySelector('link[rel="canonical"]')?.href || location.origin + '/404.html';
  window.ym(id, 'init', {
    defer: true, accurateTrackBounce: true, webvisor: false, clickmap: false,
    trackLinks: false, ecommerce: false, sendTitle: false,
  });
  window.ym(id, 'hit', url, { referer: source() });
  document.head.append(script);
  document.addEventListener('click', event => {
    const link = event.target.closest('a[href]');
    if (!link || !enabled()) return;
    const goal = goalFor(link);
    if (goal) window.ym(id, 'reachGoal', ...goal);
  }, true);
  return () => {
    script.remove();
    window.ym(id, 'destruct');
  };
}
