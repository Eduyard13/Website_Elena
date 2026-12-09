export function initWorks() {
  const root = document.querySelector('[data-works]');
  if (!root) return;
  const pages = [...root.querySelectorAll('[data-works-page]')];
  const pagination = root.querySelector('[data-works-pagination]');
  const current = root.querySelector('[data-works-current]');
  if (!pages.length || !pagination || !current) return;
  let index = 0;
  function show() {
    pages.forEach((page,i) => { page.hidden = i !== index; });
    pagination.hidden = pages.length < 2;
    current.textContent = String(index+1).padStart(2,'0');
  }
  pagination.querySelectorAll('[data-works-step]').forEach(button => button.addEventListener('click', () => {
    index = (index + Number(button.dataset.worksStep) + pages.length) % pages.length;
    show();
  }));
  show();
}
