import { domain, categoryPath, graph, integrations } from './seo.mjs';
import { renderDocument, exportPdf } from './legal.mjs';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { readFile, mkdir, writeFile, rm, cp, stat } from 'node:fs/promises';
import { dirname, extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const dist = resolve(root, 'dist');
const production = process.env.SITE_MODE === 'production';
const base = '/' + (process.env.BASE_PATH ?? '/').split('/').filter(Boolean).join('/');
if (!/^\/(?:[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*)?$/.test(base)) {
  throw new Error('BASE_PATH must contain only URL path segments');
}
const prefix = base === '/' ? base : base + '/';
const origin = process.env.SITE_ORIGIN ? new URL(process.env.SITE_ORIGIN) : null;
if (origin && (origin.protocol !== 'https:' || origin.href !== origin.origin + '/')) {
  throw new Error('SITE_ORIGIN must be an HTTPS origin without a path');
}
if (production && (origin?.origin !== domain || prefix !== '/')) {
  throw Error('Production requires SITE_ORIGIN=' + domain + ' and BASE_PATH=/');
}
const siteRoot = (origin?.origin ?? '') + prefix;
const read = path => readFile(resolve(root, 'src', path), 'utf8');
const readJson = async path => JSON.parse(await read('data/' + path + '.json'));
const [salon, services, media, reviews] = await Promise.all(
  ['salon', 'services', 'portfolio', 'reviews'].map(readJson)
);
const menuPages = [
  { path: '', css: 'home', label: 'О салоне' },
  { path: 'uslugi/', css: 'services', label: 'Услуги' },
  { path: 'kontakty/', css: 'contacts', label: 'Контакты' },
];
const metadata = await readJson('seo');
const documents = await readJson('legal');
const legalPages = documents.map(document => ({
  document, path: document.path, css: 'legal',
  title: document.heading + ' | ELENIUM BEAUTY STUDIO', description: document.description,
}));
const pages = [...menuPages, ...services.groups.map(group => ({
  group, path: categoryPath(group), css: 'category',
})), ...legalPages, {
  error: true, path: '404.html', css: 'legal', title: 'Страница не найдена | ELENIUM BEAUTY STUDIO',
  description: 'Ошибка 404. Перейдите на главную страницу, к услугам или контактам студии.',
}];
for (const page of pages) {
  if (!page.document && !page.error) Object.assign(page, metadata['/' + page.path]);
  if (!page.title || !page.description) throw Error('Missing metadata for ' + page.path);
}
const templates = Object.fromEntries(await Promise.all(
  ['head', 'header', 'footer', 'cookies'].map(async name => [name, await read('components/' + name + '.html')])
));
const escape = value => String(value).replace(/[&<>"']/g, char =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const render = (template, data) => template.replace(/{{(\w+)}}/g, (_, key) => {
  if (!Object.hasOwn(data, key)) throw new Error('Unknown template key: ' + key);
  return data[key];
});
const external = value => {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password) throw new Error('Invalid public link');
  return escape(url.href);
};
const local = path => {
  if (!/^[\w/-]+\.[\w]+$/.test(path)) throw new Error('Invalid local asset: ' + path);
  return prefix + path;
};
if (!/^\+\d+$/.test(salon.tel) || !/^[\w.+-]+@[\w.-]+\.[a-z]+$/i.test(salon.email)) {
  throw new Error('Invalid contact data');
}

const phoneLink = `<a href="tel:${salon.tel}">${escape(salon.phone)}</a>`;
const email = `<a href="mailto:${escape(salon.email)}">${escape(salon.email)}</a>`;
const phoneIcon = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M7 3H4a1 1 0 0 0-1 1c0 9.4 7.6 17 17 17a1 1 0 0 0 1-1v-3l-5-2-2 2c-3-1.6-5.4-4-7-7l2-2z"/></svg>';
const phoneWidget = (id, contact = salon) => `<div class="phone-widget"><a class="phone-link" href="tel:${contact.tel}" data-phone aria-controls="${id}">${phoneIcon}${escape(contact.phone)}</a><div class="phone-panel" id="${id}" hidden><span>${escape(contact.phone)}</span><button type="button" class="button button-outline" data-copy-phone>Скопировать</button><a class="text-link" href="tel:${contact.tel}">Позвонить</a><p role="status" data-copy-status></p></div></div>`;
const footerPhones = salon.footerPhones.map((contact, index) => {
  if (!/^\+\d+$/.test(contact.tel)) throw new Error('Invalid footer telephone');
  return phoneWidget('footer-phone-' + (index + 1), contact);
}).join('');
const headerContacts = ['+79772592295', '+79855591980'].map(tel => {
  const contact = salon.footerPhones.find(item => item.tel === tel);
  if (!contact) throw new Error('Missing header telephone: ' + tel);
  return contact;
});
const headerPhones = headerContacts.map((contact,index) => phoneWidget('header-phone-' + (index + 1), contact)).join('');
const messengerAssets = { telegram: 'messenger-telegram.svg', whatsapp: 'messenger-whatsapp-outline-eb2c2be.svg', max: 'messenger-max-gradient-a19c057.svg' };
function messengerGroup(place) {
  return `<div class="${place}-messengers" role="group" aria-label="Мессенджеры">` + salon.footerMessengers.map(item => {
    const asset = messengerAssets[item.id];
    if (!asset) throw new Error('Unknown messenger');
    const label = escape(item.label);
    const icon = `<img src="${local('assets/images/brand/' + asset)}" width="44" height="44" alt="" aria-hidden="true">`;
    return item.url
      ? `<a class="${place}-messenger" href="${external(item.url)}" aria-label="${label}" title="${label}" target="_blank" rel="noopener noreferrer">${icon}</a>`
      : `<span class="${place}-messenger" role="img" aria-label="${label} — ссылка появится позже" title="${label}">${icon}</span>`;
  }).join('') + '</div>';
}
const footerMessengers = messengerGroup('footer');
const headerMessengers = messengerGroup('header');
const maxUrl = external(salon.footerMessengers.find(item => item.id === 'max').url);
function booking(label = 'Записаться онлайн', style = '', css = 'button ' + style) {
  return `<a class="${css}" href="${maxUrl}" target="_blank" rel="noopener noreferrer" aria-label="${escape(label)} — MAX, новая вкладка">${escape(label)}</a>`;
}

async function documentContent(document) {
  const { approved, effectiveDate, version, heading, id } = document;
  let edition = `<strong>Проект · ожидает согласования</strong> <span>${escape(version)}</span>`;
  if (approved) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(effectiveDate) || new Date(effectiveDate).toISOString().slice(0, 10) !== effectiveDate) {
      throw new Error('Effective date required for ' + id);
    }
    const date = effectiveDate.split('-').reverse().join('.');
    edition = `<strong>${escape(version)} · действует с ${date}</strong> <a class="button" download href="${prefix + document.path + id}.pdf">Скачать PDF</a>`;
  }
  if (document.review) {
    edition += ` <span>Предлагаемая дата вступления в силу — ${document.proposedDate} при публикации в этот день</span> <a class="button" download href="${prefix + document.path + id}.pdf">Скачать проект PDF</a>`;
  }
  const source = await read('data/legal/' + id + '.md');
  return { heading: escape(heading), edition, documentText: renderDocument(source, prefix, escape) };
}

const mapAddress = 'Россия, Московская область, ' + salon.address;
const mapUrl = external('https://yandex.ru/maps/?mode=routes&rtext=~' + encodeURIComponent(mapAddress));
const mapSearchUrl = external('https://yandex.ru/maps/?text=' + encodeURIComponent(mapAddress));
// Building coordinates verified against the property management company's address listing.
const mapPoint = '37.404911,55.899838';
const mapEmbedUrl = external('https://yandex.ru/map-widget/v1/?ll=' + encodeURIComponent(mapPoint) + '&pt=' + encodeURIComponent(mapPoint + ',pm2rdm') + '&z=17&l=map');
const contactPhones = salon.footerPhones.map((contact,index) => phoneWidget('contact-phone-' + (index+1), contact)).join('');
const socials = `<div class="social-links">${salon.socials.map(social =>
  `<a class="text-link" href="${external(social.url)}">${escape(social.label)} <span aria-hidden="true">↗</span></a>`).join('')}</div>`;
const contactDetails = `<address><p>${escape(salon.address)}</p><p>${escape(salon.hours)}</p><p>${phoneLink}</p><p>${email}</p></address>`;
const images = new Map(media.map(image => [image.id, image]));
function imageTag(id, { priority = false, sizes = '(max-width: 600px) 48vw, 30vw' } = {}) {
  const image = images.get(id);
  const srcset = image.thumb ? ` srcset="${local(image.thumb)} ${image.thumbWidth}w, ${local(image.src)} ${image.width}w" sizes="${escape(sizes)}"` : '';
  return `<img src="${local(image.thumb ?? image.src)}"${srcset} alt="${escape(image.alt)}" width="${image.width}" height="${image.height}" decoding="async" ${priority ? 'fetchpriority="high" loading="eager"' : 'loading="lazy"'}>`;
}
function gallery(ids, group, css = '', imageOptions = () => ({})) {
  return `<ul class="gallery-grid ${css}">${ids.map(id => {
    const image = images.get(id);
    return `<li><a href="${local(image.src)}" data-gallery="${group}" data-media-id="${id}" aria-label="Увеличить: ${escape(image.alt)}">${imageTag(id, imageOptions(id))}</a></li>`;
  }).join('')}</ul>`;
}
const ids = category => media.filter(image => image.category === category).map(image => image.id);

// One portfolio, no duplicated lightbox entries: original works, stories, service examples and archive.
const excludedWorks = new Set(['archive-05','archive-06','archive-07','archive-08']);
const workIds = ['portfolio','stories','services','archive'].flatMap(ids).filter(id => !excludedWorks.has(id));
const coverWorks = ['stories-01','portfolio-01','stories-03','stories-02','portfolio-06','portfolio-04','portfolio-05','stories-04','stories-05'];
const orderedWorks = [...new Set([...coverWorks.filter(id => workIds.includes(id)), ...workIds])];
const workGroups = Array.from({length:Math.ceil(orderedWorks.length/9)}, (_,i) => orderedWorks.slice(i*9,i*9+9));
const workLabels = {'stories-01':'Окрашивание','portfolio-04':'Укладка','stories-04':'Сложное окрашивание'};
const worksCollages = workGroups.map((group,index) => `<ul class="works-collage${group.length < 9 ? ' works-collage-short' : ''}" data-works-page="${index}" aria-label="Коллаж ${index+1}">${group.map((id,i) => {
  const img = images.get(id);
  const label = index === 0 ? workLabels[id] : '';
  return `<li class="works-polaroid works-slot-${i+1}${label ? ' works-captioned' : ''}"><a href="${local(img.src)}" data-gallery="works" data-media-id="${id}" aria-label="Увеличить: ${escape(img.alt)}"><span class="works-print">${imageTag(id,{sizes:'(max-width: 700px) 48vw, 25vw'})}</span>${label ? `<span class="works-caption">${escape(label)}</span>` : ''}</a></li>`;
}).join('')}</ul>`).join('');
const worksTotal = String(workGroups.length).padStart(2,'0');

// Keep original before/after photographs in the catalog; show clean crops only on the home cards.
function directionPhoto(slug, id) {
  const options = { sizes: '(max-width: 540px) 92vw, (max-width: 1000px) 46vw, 31vw' };
  const photo = imageTag(id, options);
  if (!['okrashivanie', 'tonirovanie'].includes(slug)) return photo;
  const decorative = photo.replace(/alt="[^"]*"/, 'alt="" aria-hidden="true"');
  return `<span class="direction-comparison" role="img" aria-label="${escape(images.get(id).alt)}"><span class="direction-comparison-pane">${decorative}</span><span class="direction-comparison-pane">${decorative}</span></span>`;
}

const directions = [
  ['strizhki', 'Стрижки', 'stories-03'],
  ['okrashivanie', 'Окрашивание', 'services-15'],
  ['tonirovanie', 'Тонирование', 'services-27'],
  ['slozhnoe-okrashivanie', 'Сложное окрашивание', 'stories-06'],
  ['ukladki', 'Укладки и уход', 'portfolio-07'],
  ['narashchivanie', 'Наращивание', 'services-11'],
].map(([slug, label, image]) => `<a class="direction" href="${prefix}uslugi/${slug}/">${directionPhoto(slug, image)}<span class="direction-caption"><span class="direction-title">${escape(label)}</span><svg class="direction-arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 19 19 5M8 5h11v11"/></svg></span></a>`).join('');

function formatPrice(price) {
  if (price.priceRub === null) return escape(price.displayPrice);
  return price.priceRub.toLocaleString('ru-RU').replaceAll('\u00a0', ' ') + ' ₽';
}

function categoryPhoto({ photo, id }, eager = false) {
  const loading = eager ? 'fetchpriority="high" loading="eager"' : 'loading="lazy"';
  const variants = [480, 800].map(w => local('assets/images/responsive/' + id + '-' + w + '.webp') + ' ' + w + 'w');
  variants.push(local(photo.src) + ' ' + photo.width + 'w');
  const sizes = eager ? '(max-width: 680px) 90vw, min(43vw, 680px)' : '(max-width: 900px) 90vw, 32vw';
  return `<img src="${local(photo.src)}" width="${photo.width}" height="${photo.height}" alt="${escape(photo.alt)}" srcset="${variants.join(', ')}" sizes="${sizes}" decoding="async" ${loading}>`;
}

function categoryContent(group) {
  const entries = services.prices.filter(price => price.category === group.id);
  const related = services.groups.filter(item => item !== group);
  const examples = group.examples.filter(id => images.has(id));
  return {
    category: escape(group.title), slug: group.id, introduction: escape(group.intro),
    photo: categoryPhoto(group, true), appointment: booking('Записаться'),
    entries: entries.map(price => `<article data-price-id="${price.id}">
      <div><h3>${escape(price.name)}</h3><p>${escape(price.description)}</p></div>
      <strong>${formatPrice(price)}</strong>${booking('Записаться', 'button-outline')}
    </article>`).join(''),
    note: group.id === 'okrashivanie' ? `<p>${escape(services.surcharge)}</p>` : '',
    related: related.map(item => `<a href="${prefix + categoryPath(item)}">${escape(item.title)}</a>`).join(''),
    showcase: examples.length ? `<section class="showcase" aria-labelledby="gallery-title">
      <div><h2 id="gallery-title">Мои работы</h2><p>Реальные преображения моих клиентов.</p></div>
      <div class="gallery-controls" hidden>
        <button type="button" class="icon-button" aria-label="Предыдущие работы">←</button>
        <button type="button" class="icon-button" aria-label="Следующие работы">→</button>
      </div>
      ${gallery(examples, group.id, 'category-photos', () => ({ sizes: '(max-width: 650px) 78vw, 30vw' }))}
    </section>` : '',
  };
}

const catalog = services.groups.map(group => {
  const rows = services.prices.filter(price => price.category === group.id).map(price => {
    const cost = price.cta === 'inquiry'
      ? booking(price.displayPrice, '', 'text-link')
      : formatPrice(price);
    return `<tr data-price-id="${price.id}"><th scope="row">${escape(price.name)}</th><td>${cost}</td></tr>`;
  }).join('');
  return `<section class="service-section" id="${group.id}" aria-labelledby="${group.id}-title">
    <div class="service-visual service-visual-photo">${categoryPhoto(group)}</div>
    <div class="service-intro"><h2 id="${group.id}-title">${escape(group.title)}</h2><p>${escape(group.intro)}</p><div class="service-actions">${booking('Записаться', 'service-book')}<a class="detail-link" href="${prefix + categoryPath(group)}">Подробнее об услуге <span aria-hidden="true">→</span></a></div></div>
    <div class="service-price-panel"><table aria-label="${escape(group.title)}"><tbody>${rows}</tbody></table>
    ${group.id === 'okrashivanie' ? `<p class="fineprint">${escape(services.surcharge)}</p>` : ''}
    </div>
  </section>`;
}).join('');

const logo = `<img src="${local('assets/images/brand/logo-horizontal.webp')}" width="500" height="145" alt="${escape(salon.brand)}">`;
const lightbox = `<dialog id="lightbox" class="lightbox" aria-label="Просмотр фотографий">
  <button type="button" class="icon-button lightbox-close" data-close aria-label="Закрыть фотографию">×</button>
  <div class="lightbox-layout">
    <button type="button" class="icon-button" data-previous aria-label="Предыдущая фотография">←</button>
    <figure><img alt="" src="data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs="><figcaption aria-live="polite"></figcaption></figure>
    <button type="button" class="icon-button" data-next aria-label="Следующая фотография">→</button>
  </div>
</dialog>`;

const reviewPerson = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2Z"/></svg>';
const reviewPages = Array.from({length: Math.ceil(reviews.length / 3)}, (_, index) => reviews.slice(index * 3, index * 3 + 3));
const reviewMarkup = reviewPages.map((group, index) => {
  const cards = group.map((review, i) => {
    const summary = review.kind === 'summary';
    return `<figure class="review-card${i === 0 ? ' review-feature' : ''}${summary ? ' review-summary' : ''}"><div class="review-quote" aria-hidden="true"><span>${summary ? '✧' : '“'}</span><i></i></div>${summary ? `<p class="review-source">Авито · Краткое содержание отзыва</p><p class="review-text">${escape(review.text)}</p>` : `<blockquote>${escape(review.text)}</blockquote>`}<figcaption><span class="review-person">${reviewPerson}</span><span>${escape(review.name)}</span>${i === 0 ? '<i aria-hidden="true"></i>' + (summary ? '' : '<span class="review-close-quote" aria-hidden="true">”</span>') : ''}</figcaption></figure>`;
  }).join('');
  const invite = group.length === 2 ? `<div class="review-card review-invite"><div class="review-quote" aria-hidden="true"><span>✧</span><i></i></div><h3>Ваше мнение важно</h3><p>Уже были в нашей студии? Будем рады узнать о ваших впечатлениях.</p><a class="review-contact" href="${prefix}kontakty/">Связаться со студией <span aria-hidden="true">↗</span></a></div>` : '';
  return `<div class="review-page${group.length === 1 ? ' review-page-single' : ''}" data-review-page="${index}">${cards}${invite}</div>`;
}).join('');
const reviewControls = reviewPages.length > 1 ? `<div class="review-controls" data-review-controls hidden><div class="review-indicators"><span class="review-counter" aria-live="polite"><b data-review-current>01</b> / ${String(reviewPages.length).padStart(2, '0')}</span><div class="review-dots">${reviewPages.map((_, i) => `<button type="button" data-review-go="${i}" aria-label="Страница ${i+1}" aria-current="${i === 0 ? 'true' : 'false'}"></button>`).join('')}</div></div><div class="review-arrows"><button type="button" data-review-step="-1" aria-label="Предыдущие отзывы"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 5-7 7 7 7"/></svg></button><button type="button" data-review-step="1" aria-label="Следующие отзывы"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg></button></div></div>` : '';

const common = {
  base: prefix, logo, salonName: escape(salon.name), headerPhones, headerMessengers,
  footerLogo: logo.replace('logo-horizontal.webp', 'logo-horizontal-white.webp'), footerPhones, footerMessengers,
  footerBooking: booking('Записаться', 'button-footer').replace('</a>', '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12h17m-7-7 7 7-7 7"/></svg></a>'), phone: phoneWidget('contact-phone-panel'), email, contactDetails,
  book: booking(), contactBook: booking('Записаться онлайн', 'contact-book'), contactPhones, socials, mapUrl, mapSearchUrl, mapEmbedUrl, address: escape(salon.address), hours: escape(salon.hours),
  heroPhoto: imageTag('salon-03', { priority: true, sizes: '100vw' }),
  heroBook: booking('Записаться', 'hero-book'),
  contactPhoto: imageTag('salon-02', { priority: true, sizes: '(max-width: 767px) 92vw, 48vw' }),
  biographyTitle: escape(salon.biographyTitle),
  biography: salon.biography.map((paragraph, index) => index === 0
    ? `<p class="about-premium-lead">${salon.biographyLead.map(line => `<span>${escape(line)}</span>`).join('')}</p>`
    : `<p class="about-premium-text">${escape(paragraph)}</p>`).join(''),
  interior: gallery(['salon-04', 'salon-01', 'salon-02', 'salon-03'], 'interior', 'interior-gallery', id => ({
    sizes: id === 'salon-04' ? '(max-width: 720px) 92vw, (max-width: 1250px) 58vw, 710px' : '(max-width: 720px) 92vw, (max-width: 1250px) 32vw, 400px',
  })),
  worksCollages, worksTotal,
  portfolioFirst: gallery(ids('portfolio').slice(0, 6), 'portfolio'),
  portfolioMore: gallery(ids('portfolio').slice(6), 'portfolio'),
  stories: gallery(ids('stories'), 'stories', 'stories-rail'),
  archive: ids('archive').length ? `<details class="more"><summary class="button button-outline">Архив работ</summary>${gallery(ids('archive'), 'archive')}</details>` : '',
  directions, catalog,
  categoryLinks: services.groups.map(group => `<a href="#${group.id}">${escape(group.title)}</a>`).join(''),
  offer: escape(services.offer),
  reviews: reviewMarkup + reviewControls,
};

async function build() {
  await rm(dist, { recursive: true, force: true });
  await mkdir(dist, { recursive: true });
  await cp(resolve(root, 'src/assets'), resolve(dist, 'assets'), { recursive: true });
  await cp(resolve(root, 'src/icons'), dist, { recursive: true });
  // Fingerprint styles so cached CSS can never be paired with new HTML.
  // Keep the hashed copy beside its source so relative font/image URLs stay valid.
  const stylesheetPaths = new Map();
  for (const name of ['tokens', 'base', 'layout', 'components', ...new Set(pages.map(page => 'pages/' + page.css))]) {
    const sourcePath = 'assets/css/' + name + '.css';
    const content = await readFile(resolve(dist, sourcePath));
    const hash = createHash('sha256').update(content).digest('hex').slice(0, 16);
    const versionedPath = 'assets/css/' + name + '-' + hash + '.css';
    await writeFile(resolve(dist, versionedPath), content);
    stylesheetPaths.set(name, versionedPath);
  }
  const tags = integrations(production);
  const analyticsEnabled = tags.includes('name="metrika-id"');
  const urls = [];
  for (const page of pages) {
    const canonical = production && !page.error ? origin.origin + prefix + page.path : null;
    if (canonical && (!page.document || page.document.approved || page.document.review)) urls.push(canonical);
    const active = page.group ? menuPages[1] : page;
    const nav = menuPages.map(link =>
      `<a href="${prefix + link.path}"${link === active ? ' aria-current="page"' : ''}>${link.label}</a>`).join('');
    const styles = ['tokens', 'base', 'layout', 'components', 'pages/' + page.css].map(name =>
      `<link rel="stylesheet" href="${local(stylesheetPaths.get(name))}">`).join('\n');
    const structuredData = page.error ? '' : '<script type="application/ld+json">' +
      graph(page, siteRoot, salon, services) + '</script>';
    const data = {
      legalLinks: documents.map(doc => `<a href="${prefix + doc.path}">${escape(doc.label)}</a>`).join(''),
      ...(page.document ? await documentContent(page.document) : {}),
      ...common, ...(page.group ? categoryContent(page.group) : {}), nav, footerNav: nav.replace('>О салоне</a>', '>Главная</a>'), styles, structuredData, title: escape(page.title), description: escape(page.description),
      ogImage: escape(siteRoot + 'assets/images/share/' + (page.group?.id ?? 'site') + '.jpg'),
      ogAlt: escape(salon.brand + ' — ' + (page.group?.photo.alt ?? images.get('salon-03').alt)),
      integrations: tags,
      notice: analyticsEnabled
        ? 'Яндекс Метрика автоматически использует cookies для статистики посещений и кликов. Карта загружается с вашего разрешения. «Отклонить» отключит обе функции. Изменить выбор можно в настройках cookies.'
        : 'Мы сохраняем необходимые технические настройки. С вашего разрешения загружаем встроенные Яндекс Карты, которым могут передаваться технические сведения. Вы можете изменить выбор в любое время.',
      analyticsSettings: analyticsEnabled
        ? '<label hidden><input type="checkbox" id="analytics-permission"> Яндекс Метрика включена автоматически. Снимите отметку для отказа от аналитики.</label>'
        : '',
      seo: canonical
        ? `<link rel="canonical" href="${escape(canonical)}"><meta property="og:url" content="${escape(canonical)}">`
        : '<meta name="robots" content="noindex, nofollow">',
    };
    if (production && page.document && !page.document.approved && !page.document.review) {
      data.seo += '<meta name="robots" content="noindex, nofollow">';
    }
    const template = page.error ? 'pages/404.html' : page.document ? 'pages/legal.html'
      : page.group ? 'pages/uslugi/category.html' : 'pages/' + page.path + 'index.html';
    const body = render(await read(template), data);
    const mobileHeaderDetails = `<address><p>${escape(salon.address)}</p><p>${escape(salon.hours)}</p>${headerContacts.map(c => `<p><a href="tel:${c.tel}">${escape(c.phone)}</a></p>`).join('')}${page.css === 'contacts' ? '' : '<p>' + email + '</p>'}</address>`;
    const header = render(templates.header, { ...data, mobileHeaderDetails });
    const output = `<!doctype html>
<html lang="ru">
<head>
${render(templates.head, data)}
</head>
<body>
${header}
${render(templates.cookies, data)}
<main id="main" tabindex="-1">${body}</main>
${render(templates.footer, data)}
${lightbox}
</body>
</html>`;
    const target = page.error ? resolve(dist, page.path) : resolve(dist, page.path, 'index.html');
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, output);
    if (page.document?.approved || page.document?.review) {
      await exportPdf(body, resolve(dirname(target), page.document.id + '.pdf'), origin?.origin ?? 'http://localhost');
    }
    console.log('Built ' + prefix + page.path);
  }
  if (production) await cp(resolve(root, 'server/.htaccess'), resolve(dist, '.htaccess'));
  else await writeFile(resolve(dist, '.nojekyll'), '');
  await writeFile(resolve(dist, 'robots.txt'), production
    ? `User-agent: *\nAllow: /\nSitemap: ${origin.origin + prefix}sitemap.xml\n`
    : 'User-agent: *\nAllow: /\n');
  await writeFile(resolve(dist, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${production ? urls.map(url => '<url><loc>' + escape(url) + '</loc></url>').join('') : ''}</urlset>\n`);
}

const mime = { '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.pdf': 'application/pdf', '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.xml': 'application/xml', '.txt': 'text/plain; charset=utf-8' };
async function preview(req, res) {
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    if (prefix !== '/' && path === base) {
      res.writeHead(308, { Location: prefix }).end();
      return;
    }
    if (!path.startsWith(prefix)) throw new Error('Outside base path');
    let target = resolve(dist, path.slice(prefix.length));
    if (target !== dist && !target.startsWith(dist + sep)) throw new Error('Outside dist');
    if ((await stat(target)).isDirectory()) {
      if (!path.endsWith('/')) {
        res.writeHead(308, { Location: path + '/' }).end();
        return;
      }
      target = resolve(target, 'index.html');
    }
    const content = await readFile(target);
    res.writeHead(target === resolve(dist, '404.html') ? 404 : 200, {
      'Content-Type': mime[extname(target)] ?? 'application/octet-stream',
      ...(!production ? { 'X-Robots-Tag': 'noindex, nofollow' } : {}),
    }).end(req.method === 'HEAD' ? undefined : content);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' }).end(await readFile(resolve(dist, '404.html')));
  }
}
await build();
if (process.argv.includes('--preview')) {
  const port = Number(process.env.PORT ?? 3000);
  const host = process.env.HOST ?? '127.0.0.1';
  createServer(preview).listen(port, host, () => console.log(`Listening on ${host}:${port}${prefix}`));
}
