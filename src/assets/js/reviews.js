export function initReviews() {
  const root = document.querySelector('[data-reviews]');
  if (!root) return;
  const pages = [...root.querySelectorAll('[data-review-page]')];
  const controls = root.querySelector('[data-review-controls]');
  if (!controls || pages.length < 2) return;
  let index = 0;
  const show = next => {
    index = (next + pages.length) % pages.length;
    pages.forEach((page, i) => { page.hidden = i !== index; });
    root.querySelectorAll('[data-review-go]').forEach((dot, i) => dot.setAttribute('aria-current', String(i === index)));
    root.querySelector('[data-review-current]').textContent = String(index + 1).padStart(2, '0');
  };
  controls.addEventListener('click', event => {
    const step = event.target.closest('[data-review-step]');
    const dot = event.target.closest('[data-review-go]');
    if (step) show(index + Number(step.dataset.reviewStep));
    if (dot) show(Number(dot.dataset.reviewGo));
  });
  show(0);
  controls.hidden = false;
}
