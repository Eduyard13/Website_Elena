import { openDialog } from './navigation.js';

export function initGallery() {
  const dialog = document.getElementById('lightbox');
  const image = dialog.querySelector('img');
  const caption = dialog.querySelector('figcaption');
  const previous = dialog.querySelector('[data-previous]');
  const next = dialog.querySelector('[data-next]');
  const galleries = new Map();
  let active = [];
  let index = 0;

  document.querySelectorAll('[data-gallery]').forEach(link => {
    const group = link.dataset.gallery;
    if (!galleries.has(group)) galleries.set(group, []);
    galleries.get(group).push(link);
    link.addEventListener('click', event => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
      event.preventDefault();
      active = galleries.get(group);
      index = active.indexOf(link);
      previous.hidden = next.hidden = active.length < 2;
      showPhoto();
      openDialog(dialog, link);
    });
  });

  function showPhoto() {
    const link = active[index];
    image.alt = link.querySelector('img').alt;
    image.src = link.href;
    caption.textContent = `${image.alt} · ${index + 1} / ${active.length}`;
  }
  function step(direction) {
    index = (index + direction + active.length) % active.length;
    showPhoto();
  }

  previous.addEventListener('click', () => step(-1));
  next.addEventListener('click', () => step(1));
  dialog.addEventListener('click', event => {
    if (event.target === dialog || event.target.closest('[data-close]')) dialog.close();
  });
  dialog.addEventListener('keydown', event => {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      step(event.key === 'ArrowLeft' ? -1 : 1);
    }
  });
  const rail = document.querySelector('.stories-rail');
  if (!rail) return;
  const controls = document.querySelector('[data-rail-controls]');
  rail.classList.add('rail-ready');
  controls.hidden = false;
  controls.querySelectorAll('button').forEach(button => button.addEventListener('click', () => {
    const behavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';
    rail.scrollBy({ left: Number(button.dataset.railStep) * rail.clientWidth, behavior });
  }));
}
