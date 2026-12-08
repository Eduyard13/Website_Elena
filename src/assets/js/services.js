export function initServices() {
  const links = document.querySelectorAll('.category-nav a');
  if (!links.length) return;
  function highlightCategory() {
    links.forEach(link => {
      if (link.hash === location.hash) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    });
  }
  addEventListener('hashchange', highlightCategory);
  highlightCategory();
}
