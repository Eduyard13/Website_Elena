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

const photos = document.querySelector('.category-photos');
if (photos) {
  const controls = document.querySelector('.gallery-controls');
  const [previous, next] = controls.querySelectorAll('button');
  function updateControls() {
    controls.hidden = photos.scrollWidth <= photos.clientWidth;
    previous.disabled = photos.scrollLeft < 1;
    next.disabled = photos.scrollLeft + photos.clientWidth >= photos.scrollWidth - 1;
  }
  function move(direction) {
    const distance = photos.children[1].offsetLeft - photos.children[0].offsetLeft;
    const behavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';
    photos.scrollBy({ left: direction * distance, behavior });
  }
  previous.addEventListener('click', () => move(-1));
  next.addEventListener('click', () => move(1));
  photos.addEventListener('scroll', updateControls);
  new ResizeObserver(updateControls).observe(photos);
}
