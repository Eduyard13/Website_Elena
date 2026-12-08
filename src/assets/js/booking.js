import { openDialog } from './navigation.js';

async function copyPhone(panel) {
  const number = panel.querySelector('span').textContent;
  try {
    await navigator.clipboard.writeText(number);
  } catch {
    const field = document.createElement('textarea');
    field.value = number;
    field.setAttribute('readonly', '');
    field.className = 'copy-field';
    panel.append(field);
    field.select();
    try {
      if (!document.execCommand('copy')) throw new Error('Clipboard unavailable');
    } finally {
      field.remove();
      panel.querySelector('[data-copy-phone]').focus();
    }
  }
}

function initPhone(widget) {
  const phone = widget.querySelector('[data-phone]');
  const panel = widget.querySelector('.phone-panel');
  const status = panel.querySelector('[data-copy-status]');
  const desktop = matchMedia('(hover: hover) and (pointer: fine)');
  const setOpen = open => {
    panel.hidden = !open;
    phone.setAttribute('aria-expanded', String(open));
    if (open) status.textContent = '';
  };
  const updateMode = () => {
    setOpen(false);
    if (!desktop.matches) phone.removeAttribute('aria-expanded');
  };
  updateMode();
  desktop.addEventListener('change', updateMode);
  phone.addEventListener('click', event => {
    if (!desktop.matches) return;
    event.preventDefault();
    setOpen(panel.hidden);
  });
  document.addEventListener('pointerdown', event => {
    if (!panel.hidden && !widget.contains(event.target)) setOpen(false);
  });
  widget.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !panel.hidden) {
      setOpen(false);
      phone.focus();
    }
  });
  panel.querySelector('[data-copy-phone]').addEventListener('click', async () => {
    try {
      await copyPhone(panel);
      status.textContent = 'Номер скопирован';
    } catch {
      status.textContent = 'Выделите номер и скопируйте его вручную.';
    }
  });
}

export function initBooking() {
  document.querySelectorAll('.phone-widget').forEach(initPhone);
  const dialog = document.getElementById('booking-dialog');
  if (!dialog) return;
  document.querySelectorAll('[data-booking]').forEach(trigger => {
    trigger.addEventListener('click', event => {
      event.preventDefault();
      openDialog(dialog, trigger);
    });
  });
  dialog.addEventListener('click', event => {
    if (event.target === dialog || event.target.closest('[data-close]')) dialog.close();
  });
}
