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
  let frame;

  function update(choice) {
    notice.hidden = choice !== 'pending';
    warning.hidden = choice !== 'unavailable';
    permission.checked = choice === 'allow' || choice === 'pending';
    if (!placeholder) return;
    if (choice === 'deny' || choice === 'unavailable') {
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

  function save(choice) {
    try {
      localStorage.setItem(key, JSON.stringify({ version, choice }));
      update(readChoice());
    } catch {
      update('unavailable');
    }
  }

  for (const button of document.querySelectorAll('[data-settings]')) {
    button.hidden = false;
    button.setAttribute('aria-haspopup', 'dialog');
    button.addEventListener('click', () => {
      permission.checked = ['allow', 'pending'].includes(readChoice());
      openDialog(dialog, button);
    });
  }
  for (const button of notice.querySelectorAll('[data-choice]')) {
    button.addEventListener('click', () => save(button.dataset.choice));
  }
  dialog.querySelector('[data-save]').addEventListener('click', () => {
    dialog.close();
    save(permission.checked ? 'allow' : 'deny');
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
