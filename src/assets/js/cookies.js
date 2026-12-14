import { openDialog } from './navigation.js';

const version = 1;
const key = 'elenium-cookie-consent-v' + version;

function readChoice() {
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (saved?.version === version && ['allow', 'deny'].includes(saved.choice)) return saved.choice;
    return 'pending';
  } catch (error) {
    return error instanceof SyntaxError ? 'pending' : 'unavailable';
  }
}

function initCookies() {
  const notice = document.querySelector('.cookie-notice');
  const dialog = document.querySelector('.cookie-dialog');
  const permission = dialog.querySelector('input');
  const warning = document.querySelector('.storage-warning');
  const placeholder = document.querySelector('[data-map-url]');
  const counter = document.querySelector('meta[name="metrika-id"]')?.content;
  const analytics = dialog.querySelector('#analytics-permission');
  let active = false;
  let stop;
  let frame;

  function enabled() {
    try {
      const saved = JSON.parse(localStorage.getItem(key));
      return saved === null || (saved.version === version &&
        ['allow', 'deny'].includes(saved.choice) && saved.analytics !== false);
    } catch { return false; }
  }

  function syncAnalytics(choice) {
    if (!counter) return;
    analytics.parentElement.hidden = false;
    const allowed = choice !== 'unavailable' && enabled();
    analytics.checked = allowed;
    if (active && !allowed) {
      active = false;
      stop?.();
      if (choice !== 'unavailable' && stop) location.reload();
    } else if (allowed && !active) {
      active = true;
      import('./analytics.js').then(({ start }) => {
        if (active) stop = start(Number(counter), () => active && enabled());
      });
    }
  }

  function update(choice) {
    notice.hidden = choice !== 'pending';
    warning.hidden = choice !== 'unavailable';
    permission.checked = choice === 'allow';
    syncAnalytics(choice);
    if (!placeholder) return;
    if (choice !== 'allow') {
      frame?.remove();
      frame = null;
      placeholder.hidden = false;
    } else if (!frame) {
      const url = new URL(placeholder.dataset.mapUrl);
      if (url.origin !== 'https://yandex.ru' || url.pathname !== '/map-widget/v1/') return;
      frame = document.createElement('iframe');
      frame.title = 'Яндекс Карты — расположение студии';
      frame.referrerPolicy = 'no-referrer';
      frame.allowFullscreen = true;
      frame.src = url.href;
      placeholder.hidden = true;
      placeholder.after(frame);
    }
  }

  function save(choice, measure = false) {
    try {
      localStorage.setItem(key, JSON.stringify({ version, choice, ...(counter ? { analytics: measure } : {}) }));
      update(readChoice());
    } catch {
      update('unavailable');
    }
  }

  for (const button of document.querySelectorAll('[data-settings]')) {
    button.hidden = false;
    button.setAttribute('aria-haspopup', 'dialog');
    button.addEventListener('click', () => {
      update(readChoice());
      openDialog(dialog, button);
    });
  }
  for (const button of notice.querySelectorAll('[data-choice]')) {
    button.addEventListener('click', () => save(button.dataset.choice, button.dataset.choice === 'allow'));
  }
  dialog.querySelector('[data-save]').addEventListener('click', () => {
    dialog.close();
    save(permission.checked ? 'allow' : 'deny', analytics?.checked);
    if (document.activeElement === document.body || !document.activeElement.getClientRects().length) {
      document.querySelector('main').focus({ preventScroll: true });
    }
  });
  dialog.querySelector('[data-close]').addEventListener('click', () => dialog.close());
  warning.querySelector('button').addEventListener('click', () => { warning.hidden = true; });
  window.addEventListener('storage', event => {
    if (event.key === key || event.key === null) update(readChoice());
  });
  window.addEventListener('pageshow', () => update(readChoice()));
  update(readChoice());
}

initCookies();
