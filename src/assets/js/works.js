export function initWorks() {
  const root = document.querySelector('[data-works]');
  if (!root) return;
  const pages = [...root.querySelectorAll('[data-works-page]')];
  if (!pages.length) return;
  const all = root.querySelector('[data-works-all]');
  const pagination = root.querySelector('[data-works-pagination]');
  const next = root.querySelector('.works-next');
  const current = root.querySelector('[data-works-current]');
  let index = 0, expanded = false;
  function show() {
    pages.forEach((page,i) => { page.hidden = !expanded && i !== index; });
    root.classList.toggle('works-expanded', expanded);
    all.setAttribute('aria-expanded', String(expanded));
    all.innerHTML = expanded ? 'Свернуть галерею <span aria-hidden="true">↑</span>' : 'Посмотреть все работы <span aria-hidden="true">→</span>';
    pagination.hidden = expanded || pages.length < 2;
    next.hidden = expanded || pages.length < 2;
    current.textContent = String(index+1).padStart(2,'0');
  }
  root.querySelectorAll('[data-works-step]').forEach(button => button.addEventListener('click', () => {
    index = (index + Number(button.dataset.worksStep) + pages.length) % pages.length;
    show();
  }));
  all.addEventListener('click', () => {
    expanded = !expanded;
    show();
    if (!expanded) root.scrollIntoView({block:'start'});
  });
  root.querySelector('[data-works-controls]').hidden = false;
  show();
}
