import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir, stat } from 'node:fs/promises';

const file = path => new URL('../' + path, import.meta.url);
const read = path => readFile(file(path), 'utf8');
const readJson = async path => JSON.parse(await read(path));
const categories = ['strizhki', 'okrashivanie', 'tonirovanie', 'slozhnoe-okrashivanie', 'ukladki', 'narashchivanie'];
const legal = await readJson('src/data/legal.json');
const coreRoutes = ['', 'uslugi/', 'kontakty/', ...categories.map(id => 'uslugi/' + id + '/')];
const routes = [...coreRoutes, ...legal.map(doc => doc.path)];
const menuPath = index => index >= 3 ? 'uslugi/' : routes[index];
const docs = await Promise.all(routes.map(route => read('dist/' + route + 'index.html')));
const base = '/' + (process.env.BASE_PATH ?? '/').split('/').filter(Boolean).join('/');
const prefix = base === '/' ? base : base + '/';
const escape = text => text.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const records = (html, attribute) => [...html.matchAll(new RegExp(attribute + '="([^"]+)"', 'g'))].map(match => match[1]);

test('thirteen assembled Russian pages with unique metadata and correct navigation', async () => {
  const built = (await readdir(file('dist'), { recursive: true })).filter(path => path.endsWith('.html')).sort();
  assert.deepEqual(built, routes.map(route => route + 'index.html').concat('404.html').sort());
  const titles = docs.map(html => html.match(/<title>(.+)<\/title>/)?.[1]);
  assert.ok(titles.every(Boolean));
  assert.equal(new Set(titles).size, routes.length);
  assert.equal(new Set(docs.map(html => html.match(/name="description" content="([^"]+)"/)?.[1])).size, routes.length);
  for (const [index, html] of docs.entries()) {
    assert.match(html, /<html lang="ru">/);
    assert.equal((html.match(/<h1(?:\s|>)/g) ?? []).length, 1);
    assert.equal((html.match(/aria-current="page"/g) ?? []).length, index < coreRoutes.length ? 3 : 0);
    if (index < coreRoutes.length) assert.ok(html.includes('href="' + prefix + menuPath(index) + '" aria-current="page"'));
    assert.ok(html.includes('+7 985 559-19-80'));
    assert.ok(html.includes('г. Химки, Молодёжный проезд, д. 6'));
    assert.ok(html.includes('С 10:00 до 22:00'));
    if (index === 2) assert.doesNotMatch(html, /mailto:|ekrupskaya\.ru@gmail\.com/);
    else assert.ok(html.includes('mailto:ekrupskaya.ru@gmail.com'));
    assert.doesNotMatch(html, /495\) 123|{{\w+}}|<video\b/);
    if (process.env.SITE_MODE === 'production') {
      assert.ok(html.includes('rel="canonical" href="' + new URL(prefix + routes[index], process.env.SITE_ORIGIN).href + '"'));
    } else {
      assert.match(html, /noindex, nofollow/);
      assert.doesNotMatch(html, /rel="canonical"/);
    }
  }
});

test('all local links, anchors, assets and responsive image candidates resolve', async () => {
  for (const [index, html] of docs.entries()) {
    const ids = records(html, '(?<![-\\w])id');
    assert.equal(new Set(ids).size, ids.length, 'duplicate ids at ' + routes[index]);
    const links = [...records(html, 'href'), ...records(html, '(?<![-\\w])src'),
      ...records(html, 'srcset').flatMap(set => set.split(',').map(part => part.trim().split(' ')[0]))];
    for (const url of new Set(links)) {
      if (url.startsWith('#')) {
        assert.ok(ids.includes(url.slice(1)), url);
      } else if (url.startsWith('/')) {
        assert.ok(url.startsWith(prefix), url);
        const [path, anchor] = url.slice(prefix.length).split('#');
        if (routes.includes(path)) {
          if (anchor) assert.ok(records(docs[routes.indexOf(path)], '(?<![-\\w])id').includes(anchor), url);
        } else {
          assert.ok((await stat(file('dist/' + path))).isFile(), url);
        }
      }
    }
  }
  const styles = ['tokens', 'base', 'layout', 'components', 'pages/home', 'pages/services', 'pages/contacts', 'pages/category', 'pages/legal'];
  for (const style of styles) {
    const path = file('dist/assets/css/' + style + '.css');
    const css = await readFile(path, 'utf8');
    for (const [, asset] of css.matchAll(/url\(['"]?([^)'"]+)['"]?\)/g)) {
      assert.ok((await stat(new URL(asset, path))).isFile(), asset);
    }
  }
});

test('all 54 verified images are reachable from the main page', async () => {
  const { required } = await readJson('docs/media-coverage.json');
  assert.equal(required.length, 54);
  assert.equal(new Set(required.map(image => image.id)).size, 54);
  const counts = { services: 29, portfolio: 11, stories: 10, salon: 4 };
  for (const [category, count] of Object.entries(counts)) {
    assert.equal(required.filter(image => image.category === category).length, count);
  }
  for (const image of required) {
    const page = docs[0];
    assert.match(image.sha256, /^[a-f0-9]{64}$/);
    assert.ok((await stat(file(image.target))).isFile(), image.id);
    assert.ok(page.includes('data-media-id="' + image.id + '"'), image.id);
    assert.ok(page.includes('alt="' + escape(image.alt) + '"'), image.id);
  }
});

test('the 27 approved prices, disclaimer and reviews are preserved', async () => {
  const data = await readJson('src/data/services.json');
  const reviews = await readJson('src/data/reviews.json');
  const priceIds = records(docs[1], 'data-price-id');
  assert.equal(priceIds.length, 27);
  assert.deepEqual(priceIds.sort(), data.prices.map(price => price.id).sort());
  for (const price of data.prices) {
    assert.ok(docs[1].includes(escape(price.name)), price.name);
    assert.ok(docs[1].includes(escape(price.displayPrice)), price.displayPrice);
  }
  assert.ok(data.prices.every(price => Number.isInteger(price.priceRub) && price.status === 'approved_price'));
  const extension = data.prices.find(price => price.id === 'price-24');
  assert.equal(extension.priceRub, 10490);
  assert.equal(extension.sourceServicePriceRub, 15000);
  assert.equal(extension.sourceHomePrice, '12000 ₽');
  assert.ok(docs[1].includes(data.surcharge));
  assert.ok(docs[1].includes(data.offer));
  assert.deepEqual(reviews.slice(0, 2).map(review => review.name), ['Юлия', 'Вера']);
  assert.ok(reviews.every(review => docs[0].includes(escape(review.text))));
  assert.doesNotMatch(docs[1], /Дополнительные направления|id="additional"|class="extra-grid"/);
  for (const id of Object.keys(data.extra)) assert.ok(!docs[1].includes('id="' + id + '"'));
});

test('approved introduction uses a local portrait and preserves the biography', async () => {
  const salon = await readJson('src/data/salon.json');
  const section = docs[0].match(/<section[^>]*id="about"[^>]*>[\s\S]*?<\/section>/)?.[0];
  assert.ok(section);
  assert.ok(section.includes('id="about-title">' + escape(salon.biographyTitle)));
  assert.ok(section.includes('src="' + prefix + 'assets/images/elena/elena-portrait-premium.webp"'));
  for (const line of [...salon.biographyLead, ...salon.biography.slice(1)]) assert.ok(section.includes(escape(line)));
  const portrait = await readFile(file('dist/assets/images/elena/elena-portrait-premium.webp'));
  assert.equal(portrait.toString('ascii', 0, 4), 'RIFF');
  assert.equal(portrait.toString('ascii', 8, 12), 'WEBP');
});

test('each page loads content-fingerprinted styles and the approved about layout', async () => {
  for (const [index, html] of docs.entries()) {
    const links = [...html.matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map(match => match[1]);
    assert.equal(links.length, 5);
    const expected = ['tokens', 'base', 'layout', 'components', 'pages/' + (['home', 'services', 'contacts'][index] ?? (index < coreRoutes.length ? 'category' : 'legal'))];
    for (const [i, href] of links.entries()) {
      assert.ok(href.startsWith(prefix + 'assets/css/' + expected[i] + '-'));
      const content = await readFile(file('dist/' + href.slice(prefix.length)));
      const hash = createHash('sha256').update(content).digest('hex').slice(0, 16);
      assert.equal(href, prefix + 'assets/css/' + expected[i] + '-' + hash + '.css');
      assert.deepEqual(content, await readFile(file('dist/assets/css/' + expected[i] + '.css')));
      if (index === 0 && i === 4) {
        const css = content.toString('utf8');
        assert.match(css, /\.about-premium-grid\s*\{[^}]*display:\s*grid/);
        assert.match(css, /\.about-premium-photo img\s*\{[^}]*border-radius/);
        assert.match(css, /\.about-premium-copy h2\s*\{[^}]*font-size/);
      }
    }
  }
});

test('studio collage features the fourth original and preserves the three supporting photos and navigation', async () => {
  const section = docs[0].match(/<section[^>]*id="interior"[^>]*>[\s\S]*?<\/section>/)?.[0];
  assert.ok(section);
  assert.match(section, /id="studio-title">Пространство студии/);
  assert.deepEqual(records(section, 'data-media-id'), ['salon-04', 'salon-01', 'salon-02', 'salon-03']);
  assert.equal((section.match(/data-gallery="interior"/g) ?? []).length, 4);
  assert.ok(section.includes('href="' + prefix + 'kontakty/"'));
  const css = await read('dist/assets/css/pages/home.css');
  assert.match(css, /\.studio-premium \.interior-gallery li:first-child\s*\{[^}]*grid-row:\s*1 \/ span 3/);
  assert.match(css, /\.studio-premium \.interior-gallery img\s*\{[^}]*object-fit:\s*cover/);
});

test('approved approach keeps exactly three benefits, decorative artwork and valid anchors', async () => {
  const section = docs[0].match(/<section[^>]*id="approach"[^>]*>[\s\S]*?<\/section>/)?.[0];
  assert.ok(section);
  assert.equal((section.match(/<article>/g) ?? []).length, 3);
  assert.deepEqual([...section.matchAll(/<h3>([^<]+)<\/h3>/g)].map(m => m[1]), ['Индивидуальный подбор', 'Премиальные красители', 'Более 10 лет опыта']);
  assert.doesNotMatch(docs[0], /Гарантия 10 дней|href="#guarantee"/);
  const css = await read('dist/assets/css/pages/home.css');
  assert.match(css, /approach-artwork\.webp/);
  const artwork = await readFile(file('dist/assets/images/brand/approach-artwork.webp'));
  assert.equal(artwork.toString('ascii', 0, 4), 'RIFF');
  assert.equal(artwork.toString('ascii', 8, 12), 'WEBP');
});

test('approved service cards retain the selected six images and destinations with seamless hover styling', async () => {
  const section = docs[0].match(/<section[^>]*id="directions"[^>]*>[\s\S]*?<\/section>/)?.[0];
  assert.ok(section);
  const cards = [...section.matchAll(/<a class="direction" href="([^"]+)">([\s\S]*?)<\/a>/g)];
  const slugs = ['strizhki','okrashivanie','tonirovanie','slozhnoe-okrashivanie','ukladki','narashchivanie'];
  const ids = ['stories-03','services-15','services-27','stories-06','portfolio-07','services-11'];
  const media = await readJson('src/data/portfolio.json');
  assert.equal(cards.length, 6);
  for (const [i, card] of cards.entries()) {
    assert.equal(card[1], prefix + 'uslugi/' + slugs[i] + '/');
    assert.ok(card[2].includes(prefix + media.find(img => img.id === ids[i]).src));
    assert.match(card[2], /class="direction-title"/);
    assert.match(card[2], /class="direction-arrow"/);
  }
  const css = await read('dist/assets/css/pages/home.css');
  assert.match(css, /\.directions-premium \.direction::after\s*\{[^}]*linear-gradient/);
  assert.match(css, /\.directions-premium \.direction:hover[^\{]*\{[^}]*box-shadow/);
  assert.doesNotMatch(css, /\.direction:hover span\s*\{[^}]*underline/);
});

test('service cards are 28 percent taller with individual photo framing', async () => {
  const css = await read('dist/assets/css/pages/home.css');
  assert.match(css, /\.directions-premium \.direction \{ aspect-ratio: 1\.1328125; \}/);
  assert.match(css, /aspect-ratio: 1\.15625/);
  assert.match(css, /transparent 63%/);
  for (const slug of ['strizhki','okrashivanie','tonirovanie','slozhnoe-okrashivanie','ukladki','narashchivanie']) {
    assert.ok(css.includes('[href$="/' + slug + '/"]'));
  }
  assert.match(css, /object-fit: cover/);
  assert.doesNotMatch(css, /img\[src\$="\/stories-0[36]-small\.webp"\]/);
});

test('three requested lower service cards fill their full width without blurred side panels', async () => {
  const css = await read('dist/assets/css/pages/home.css');
  assert.match(css, /\.directions-premium \.direction img\s*\{[^}]*width: 100%; height: 100%; object-fit: cover/);
  const slugs = ['slozhnoe-okrashivanie','ukladki','narashchivanie'];
  for (const slug of slugs) {
    const selector = '.directions-premium .direction[href$="/' + slug + '/"]';
    assert.ok(css.includes(selector + ' img { object-position: center '));
    assert.ok(!css.includes(selector + '::before'));
    assert.ok(!css.includes(selector + ' { --card-photo'));
  }
  assert.ok(!css.includes('.direction:is([href$="/tonirovanie/"]'));
});

test('color and toning cards use two flush crops without baked-in labels or a white divider', async () => {
  const section = docs[0].match(/<section[^>]*id="directions"[^>]*>[\s\S]*?<\/section>/)?.[0];
  const cards = [...section.matchAll(/<a class="direction" href="([^"]+)">([\s\S]*?)<\/a>/g)];
  for (const [index, card] of cards.entries()) {
    const isComparison = index === 1 || index === 2;
    assert.equal((card[2].match(/class="direction-comparison-pane"/g) ?? []).length, isComparison ? 2 : 0);
    assert.equal((card[2].match(/<img /g) ?? []).length, isComparison ? 2 : 1);
  }
  const css = await read('dist/assets/css/pages/home.css');
  assert.match(css, /\.direction-comparison\s*\{[^}]*gap: 0/);
  assert.match(css, /\.direction-comparison-pane img\s*\{[^}]*aspect-ratio: 1/);
  assert.doesNotMatch(css, /--comparison-bottom-cut|clip-path: inset\(0 0 var\(--comparison-bottom-cut\)/);
  assert.doesNotMatch(css, /--card-photo|object-fit: contain/);
  const directionRules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([,selector])=>/\.direction(?:s-premium|-comparison|-comparison-pane|\b)/.test(selector));
  assert.ok(directionRules.length > 0);
  for (const [,selector,declarations] of directionRules) assert.doesNotMatch(declarations, /mask-image/, selector);
  assert.ok(css.includes('--comparison-width: 202%'));
  assert.ok(css.includes('--comparison-width: 204%'));
});

test('comparison photos cover the complete card height without exposing a lower strip or the embedded labels', async () => {
  const css = await read('dist/assets/css/pages/home.css');
  for (const [slug, labelStart] of [['okrashivanie', .90], ['tonirovanie', .90]]) {
    const rule = css.split('.directions-premium .direction[href$="/' + slug + '/"] {')[1].split('}')[0];
    const scale = Number(rule.match(/--comparison-width: ([\d.]+)%/)[1]) / 200;
    const lift = Number(rule.match(/--comparison-lift: ([\d.]+)%/)[1]) / 100;
    for (const ratio of [1.1328125, 1.15625]) {
      assert.ok(scale * (1 - lift) >= 1 / ratio, slug + ': photo covers card bottom');
      assert.ok(lift + 1 / (ratio * scale) < labelStart, slug + ': labels outside visible crop');
    }
  }
  assert.match(css, /rgba\(246,241,233,\.64\) 81%/);
});

test('approved shared footer preserves the header logo and three phone widgets on every page', async () => {
  for (const [index, html] of docs.entries()) {
    const footer = html.match(/<footer[^>]*>[\s\S]*?<\/footer>/)?.[0];
    assert.ok(footer);
    assert.ok(footer.includes('src="' + prefix + 'assets/images/brand/logo-horizontal-white.webp"'));
    assert.ok(html.match(/<header[\s\S]*?<\/header>/)?.[0].includes('src="' + prefix + 'assets/images/brand/logo-horizontal.webp"'));
    assert.doesNotMatch(footer, /footer-logo-white|footer-logo-filter|filter:/);
    assert.deepEqual(records(footer, 'data-phone-unused'), []);
    const phoneLinks = [...footer.matchAll(/<a class="phone-link" href="tel:([^"]+)"/g)].map(m => m[1]);
    assert.deepEqual(phoneLinks, ['+79772592295', '+79773242272', '+79855591980']);
    for (const phone of ['+7 977 259-22-95', '+7 977 324-22-72', '+7 985 559-19-80']) assert.ok(footer.includes(phone));
    assert.equal((footer.match(/class="phone-widget"/g) ?? []).length, 3);
    assert.equal((footer.match(/class="footer-messenger"/g) ?? []).length, 3);
    assert.doesNotMatch(footer, /mailto:|ВКонтакте|Instagram|ссылка появится позже/);
    if (index < coreRoutes.length) assert.ok(footer.includes('href="' + prefix + menuPath(index) + '" aria-current="page"'));
    assert.match(footer, /Главная<\/a>/);
    assert.match(footer, /button-footer/);
    assert.match(footer, /© 2026 ELENIUM/);
  }
  const css = await read('dist/assets/css/components.css');
  assert.match(css, /\.footer-grid\s*\{[^}]*grid-template-columns/);
  assert.match(css, /\.site-footer \{[^}]*#261b17/);
  assert.doesNotMatch(css, /\.footer-brand\s*\{[^}]*background:/);
});

test('premium reviews display only supplied client testimonials, grouped in pages of three', async () => {
  const source = await readJson('src/data/reviews.json');
  const section = docs[0].match(/<section[^>]*id="otzyvy"[^>]*>[\s\S]*?<\/section>/)?.[0];
  assert.ok(section);
  assert.equal((section.match(/<blockquote>/g) ?? []).length, source.filter(item => item.kind !== 'summary').length);
  assert.equal((section.match(/class="review-text"/g) ?? []).length, source.filter(item => item.kind === 'summary').length);
  assert.equal((section.match(/Авито · Краткое содержание отзыва/g) ?? []).length, 7);
  assert.equal(source.length, 19);
  assert.deepEqual(source.slice(0,2).map(item=>item.name), ['Юлия','Вера']);
  assert.equal(source.slice(2,12).filter(item=>item.source==='Яндекс Карты').length,10);
  assert.deepEqual(source.slice(2,12).map(item=>item.name), ['Марина','Эдуард','Daria','Анастасия','Татьяна','Верочка','Ирина','Светлана','Брамбл','Марина']);
  assert.ok(source.slice(12).every(item=>item.source==='Авито' && item.kind==='summary'));
  assert.equal(source.filter(item=>item.excerpt).length,1);
  assert.equal((section.match(/data-review-go="/g) ?? []).length, 7);
  assert.equal((section.match(/data-review-step="/g) ?? []).length, 2);
  assert.ok(!section.includes('review-invite'));
  assert.equal((section.match(/data-review-page="/g) ?? []).length, Math.ceil(source.length/3));
  assert.ok(source.every(item => section.includes(escape(item.text)) && section.includes(escape(item.name))));
  assert.equal(section.includes('data-review-controls'), source.length > 3);
  assert.match(await read('dist/assets/js/main.js'), /initReviews\(\)/);
});

test('approved reviews use original decorative fragments and compact independent rows', async () => {
  const css = await read('dist/assets/css/pages/home.css');
  const section = css.slice(css.indexOf('/* Approved compact ELENIUM testimonials.'));
  assert.match(section, /grid-template-rows:auto auto/);
  assert.doesNotMatch(section, /grid-template-rows:1fr 1fr|min-height:400px/);
  for (const asset of ['reviews-ribbon-top.webp','reviews-ribbon-bottom.webp','reviews-hair.webp']) {
    assert.ok(section.includes(asset));
    const bytes = await readFile(file('dist/assets/images/brand/' + asset));
    assert.equal(bytes.toString('ascii', 8, 12), 'WEBP');
  }
});

test('review artwork uses a high resolution source with proportional scaling', async () => {
  const css = await read('dist/assets/css/pages/home.css');
  assert.match(css, /reviews-hair-hd\.webp'\) right center \/ cover no-repeat/);
  assert.match(css, /\.review-page:is\(\[data-review-page="0"\],\[data-review-page="1"\]\) \.review-feature::before\s*\{[^}]*mask-image:linear-gradient\(to right,transparent 0%/);
  const bytes = await readFile(file('dist/assets/images/brand/reviews-hair-hd.webp'));
  assert.equal(bytes.toString('ascii', 8, 12), 'WEBP');
  assert.ok(bytes.length > 20000);
});

test('approved compact farewell is scoped to the home page and preserves both destinations', async () => {
  const section = docs[0].match(/<section class="studio-farewell" id="contacts"[\s\S]*?<\/section>/)?.[0];
  assert.ok(section);
  assert.match(section,/До встречи в студии/);
  assert.match(section,/г\. Химки, Молодёжный проезд, д\. 6/);
  assert.match(section,/С 10:00 до 22:00/);
  assert.match(section,/Записаться онлайн/);
  assert.ok(section.includes('href="' + prefix + 'kontakty/"'));
  assert.equal((section.match(/class="button(?: |")/g) ?? []).length,2);
  assert.ok(docs.slice(1).every(html => !html.includes('class="studio-farewell"')));
  const css = await read('dist/assets/css/pages/home.css');
  assert.match(css,/\.studio-farewell \{ background:linear-gradient\(100deg/);
  assert.match(css,/\.studio-farewell-actions \.button-outline \{ border:1px solid #fff3e4/);
});

test('farewell doubles its intrinsic height while keeping content centered', async () => {
  const css = await read('dist/assets/css/pages/home.css');
  assert.match(css,/\.studio-farewell \{[^}]*padding-block:clamp\(32px,2\.7vw,56px\); display:grid; grid-template-rows:1fr 2fr 1fr/);
  assert.match(css,/\.studio-farewell \.studio-farewell-inner \{ grid-row:2;/);
  assert.match(css,/#ad9883 75%,#514236 100%\); padding-block:48px/);
});

test('approved full-width hero uses original salon photograph and functioning live content', async () => {
  const section = docs[0].match(/<section class="hero-luxury"[^>]*>[\s\S]*?<\/section>/)?.[0];
  assert.ok(section);
  assert.match(section,/Индивидуальный <span>стиль, цвет и форма<\/span>/);
  assert.match(section,/Персональный подход и современные техники/);
  assert.match(section,/окрашивания — с вниманием к каждой детали/);
  assert.match(section,/salon-03\.webp/);
  assert.match(section,/sizes="100vw"/);
  assert.match(section,/fetchpriority="high"/);
  assert.match(section,/class="button hero-book"/);
  assert.ok(section.includes('href="' + prefix + 'uslugi/"'));
  assert.ok(docs.slice(1).every(html => !html.includes('class="hero-luxury"')));
  const css = await read('dist/assets/css/pages/home.css');
  assert.match(css,/\.hero-luxury \{[^}]*width:100%; aspect-ratio:16\/9/);
  assert.match(css,/\.hero-luxury-photo img \{[^}]*object-fit:cover/);
});

test('unified premium works gallery preserves 54 selected images in six collages', async () => {
  const media = await readJson('src/data/portfolio.json');
  const excluded = ['archive-05','archive-06','archive-07','archive-08'];
  const expected = media.filter(item => ['portfolio','stories','services','archive'].includes(item.category) && !excluded.includes(item.id));
  assert.equal(expected.length,54);
  const section = docs[0].match(/<section class="works-premium"[^>]*>[\s\S]*?<\/section>/)?.[0];
  assert.ok(section);
  assert.match(section,/id="works-title">Мои работы<\/h2>/);
  assert.doesNotMatch(section,/Наши работы|stories-block|Архив работ/);
  const ids = records(section,'data-media-id');
  assert.equal(new Set(ids).size,expected.length);
  assert.deepEqual([...ids].sort(),expected.map(item=>item.id).sort());
  assert.equal(records(section,'data-works-page').length,Math.ceil(expected.length/9));
  assert.equal(records(section,'data-gallery').every(value=>value==='works'),true);
  for(const item of expected) assert.ok(section.includes('href="'+prefix+item.src+'"'));
  assert.doesNotMatch(section,/data-works-all|works-actions|works-social|Посмотреть все работы|Telegram|ВКонтакте/);
  assert.equal(records(section,'data-works-page').length,6);
  assert.equal(records(section,'data-works-step').length,2);
  assert.match(section,/data-works-current>01<\/b> \/ 06/);
  for(const id of excluded) assert.ok(!ids.includes(id));
  assert.match(section,/data-works-step="-1"/);
  assert.match(await read('dist/assets/js/main.js'),/initWorks\(\)/);
  assert.match(await read('dist/assets/js/works.js'),/page.hidden = i !== index/);
  const css = await read('dist/assets/css/pages/home.css');
  assert.match(css,/\.works-slot-9 \{/);
  assert.match(css,/\.works-polaroid \{[^}]*transform:rotate/);
});

test('portfolio and testimonials share a seamless canvas and one crossing ribbon', async () => {
  const block = docs[0].match(/<div class="works-reviews-unified">[\s\S]*?<\/section>\s*<section class="section reviews-premium"[\s\S]*?<\/section>\s*<\/div>/)?.[0];
  assert.ok(block);
  assert.match(block,/id="works"/);
  assert.match(block,/id="otzyvy"/);
  assert.equal(records(block,'data-works-page').length,6);
  assert.equal(records(block,'data-review-page').length,7);
  assert.ok(docs.slice(1).every(html=>!html.includes('works-reviews-unified')));
  const css = await read('dist/assets/css/pages/home.css');
  assert.match(css,/\.works-reviews-unified > \.reviews-premium \{ background:transparent; isolation:auto; overflow:visible;/);
  assert.match(css,/\.works-reviews-unified > \.works-premium::after \{ content:none;/);
  assert.match(css,/\.works-reviews-unified > \.reviews-premium::before \{[^}]*transform:translateY\(-50%\)/);
});

test('works-to-reviews ribbon uses the exact approved high-resolution WebP without stretching', async () => {
  const css = await read('dist/assets/css/pages/home.css');
  assert.match(css,/\.works-reviews-unified > \.reviews-premium::before \{[^}]*aspect-ratio:1448\/1086[^}]*works-reviews-ribbon-hd\.webp[^}]*background-size:contain/);
  const bytes = await readFile(file('dist/assets/images/brand/works-reviews-ribbon-hd.webp'));
  assert.equal(bytes.toString('ascii', 8, 12), 'WEBP');
  assert.equal(bytes.length,24544);
});

test('directions and works share the same canvas and the approved HD ribbon; duplicate heading and badges removed', async () => {
  const block = docs[0].match(/<div class="works-reviews-unified">\s*<section class="section directions-premium"[\s\S]*?<section class="works-premium"[\s\S]*?<section class="section reviews-premium"[\s\S]*?<\/section>\s*<\/div>/)?.[0];
  assert.ok(block);
  const works = block.match(/<section class="works-premium"[\s\S]*?<\/section>/)?.[0];
  assert.ok(works);
  assert.equal((works.match(/Мои работы/g) ?? []).length,1);
  assert.doesNotMatch(works,/works-specialties|works-kicker|премиум-класса|и восстановление/);
  assert.match(works,/Реальные преображения моих клиентов/);
  assert.equal(records(works,'data-works-page').length,6);
  const css = await read('dist/assets/css/pages/home.css');
  assert.match(css,/\.works-reviews-unified > \.directions-premium \{ background:transparent;/);
  assert.match(css,/\.works-reviews-unified > \.works-premium::before \{[^}]*aspect-ratio:1448\/1086[^}]*transform:translateY\(-30%\) scaleX\(-1\)[^}]*works-reviews-ribbon-hd\.webp[^}]*background-size:contain/);
});

test('bottom review ornament is a distinct resolution-independent silk vector', async () => {
  const css = await read('dist/assets/css/pages/home.css');
  assert.match(css,/\.works-reviews-unified > \.reviews-premium::after \{[^}]*aspect-ratio:1920\/420[^}]*reviews-ribbon-silk\.svg[^}]*background-size:contain/);
  const svg = await read('dist/assets/images/brand/reviews-ribbon-silk.svg');
  assert.match(svg,/viewBox="0 0 1920 420"/);
  assert.ok((svg.match(/<path /g) ?? []).length >= 8);
  assert.doesNotMatch(svg,/<image\b|<script\b|<foreignObject\b/);
});

test('approved contacts page displays three shared phone numbers, original photograph, booking and live map', async () => {
  const section = docs[2].match(/<section class="contacts-premium"[\s\S]*?<\/section>/)?.[0];
  assert.ok(section);
  const salon = await readJson('src/data/salon.json');
  assert.deepEqual([...section.matchAll(/<a class="phone-link" href="tel:([^"]+)"/g)].map(m=>m[1]),salon.footerPhones.map(c=>c.tel));
  for (const phone of salon.footerPhones) assert.ok(section.includes(phone.phone));
  assert.ok(section.includes(salon.address));
  assert.ok(section.includes(salon.hours));
  assert.match(section,/class="contacts-appointment">Приём по предварительной записи\.<br>Уточняйте свободное время\./);
  assert.ok(section.includes("+7 985 559-19-80"));
  assert.match(section,/salon-02\.webp/);
  assert.match(section,/Записаться онлайн/);
  assert.match(section,/Построить маршрут/);
  const externalMapLinks = [...section.matchAll(/<a\b[^>]*href="https:\/\/yandex\.ru\/maps\/\?[^"]+"[^>]*>/g)].map(match=>match[0]);
  assert.equal(externalMapLinks.length,2);
  for (const link of externalMapLinks) {
    assert.match(link,/target="_blank"/);
    assert.match(link,/rel="noopener noreferrer"/);
  }
  assert.ok(section.includes('href="' + salon.footerMessengers.find(item => item.id === 'max').url + '"'));
  assert.doesNotMatch(section, /<iframe/i);
  assert.match(section, /Показать карту/);
  assert.doesNotMatch(section,/mailto:|ВКонтакте|Telegram/);
  const src = section.match(/data-map-url="([^"]+)"/)?.[1];
  assert.ok(src);
  const map = new URL(src.replaceAll('&amp;','&'));
  assert.equal(map.origin,'https://yandex.ru');
  assert.equal(map.pathname,'/map-widget/v1/');
  assert.equal(map.searchParams.get('ll'),'37.404911,55.899838');
  assert.equal(map.searchParams.get('pt'),'37.404911,55.899838,pm2rdm');
  assert.equal(map.searchParams.get('z'),'17');
  assert.ok(docs.slice(0,2).every(html=>!html.includes('class="contacts-premium"')));
  const css = await read('dist/assets/css/pages/contacts.css');
  assert.match(css,/works-reviews-ribbon-hd\.webp/);
  assert.match(css,/reviews-ribbon-silk\.svg/);
  assert.ok(css.includes('width:100%; height:clamp(510px,36cqw,720px)'));
  assert.ok(css.includes('.contacts-map iframe { height:680px; }'));
});

test('approved services hero has the original decorative art, six working anchors and no portfolio examples', async () => {
  const section = docs[1].match(/<section class="services-premium-hero"[\s\S]*?<\/section>/)?.[0];
  assert.ok(section);
  assert.match(section,/id="services-title">Услуги и цены<\/h1>/);
  assert.match(section,/Актуальные услуги и стоимость\./);
  assert.doesNotMatch(docs[1],/Примеры работ|service-examples|service-gallery|data-media-id=/);
  const data = await readJson('src/data/services.json');
  assert.deepEqual(records(section,'href'),data.groups.map(group=>'#'+group.id));
  assert.equal(records(docs[1],'data-price-id').length,27);
  for(const group of data.groups) assert.ok(docs[1].includes('id="'+group.id+'"'));
  const css = await read('dist/assets/css/pages/services.css');
  assert.match(css,/services-hero-gold-hair\.webp/);
  const art = await readFile(file('dist/assets/images/brand/services-hero-gold-hair.webp'));
  assert.equal(art.toString('ascii',8,12),'WEBP');
  assert.equal(art.length,89206);
  assert.ok(!docs[0].includes('class="services-premium-hero"') && !docs[2].includes('class="services-premium-hero"'));
});

test('approved champagne service cards keep all current rows, descriptions, anchors and booking links', async () => {
  const data = await readJson('src/data/services.json');
  const sections = [...docs[1].matchAll(/<section class="service-section" id="([^"]+)"[^>]*>[\s\S]*?<\/section>/g)];
  assert.deepEqual(sections.map(m=>m[1]),data.groups.map(g=>g.id));
  for (const [section,id] of sections) {
    const group = data.groups.find(g=>g.id===id);
    if (id === 'strizhki') {
      assert.match(section,/class="service-visual service-visual-photo"><img src="[^"]*haircut-card-hd\.webp" width="1580" height="1920"/);
      assert.equal((section.match(/<img\b/g) ?? []).length,1);
    } else if (id === 'okrashivanie') {
      assert.match(section,/class="service-visual service-visual-photo"><img src="[^"]*coloring-card-hd\.webp" width="1478" height="1920"/);
      assert.equal((section.match(/<img\b/g) ?? []).length,1);
    } else if (id === 'tonirovanie') {
      assert.match(section,/class="service-visual service-visual-photo"><img src="[^"]*toning-card-hd\.webp" width="1370" height="1920"/);
      assert.equal((section.match(/<img\b/g) ?? []).length,1);
    } else if (id === 'slozhnoe-okrashivanie') {
      assert.match(section,/class="service-visual service-visual-photo"><img src="[^"]*complex-coloring-card-hd\.webp" width="1365" height="1920"/);
      assert.equal((section.match(/<img\b/g) ?? []).length,1);
    } else if (id === 'ukladki') {
      assert.match(section,/class="service-visual service-visual-photo"><img src="[^"]*\/styling-card-hd\.webp" width="1803" height="1920"/);
      assert.equal((section.match(/<img\b/g) ?? []).length,1);
    } else if (id === 'narashchivanie') {
      assert.match(section,/class="service-visual service-visual-photo"><img src="[^"]*\/extension-card-hd\.webp" width="1920" height="1920"/);
      assert.equal((section.match(/<img\b/g) ?? []).length,1);
    } else {
      assert.match(section,/class="service-visual" aria-hidden="true"><\/div>/);
      assert.doesNotMatch(section,/<img\b/);
    }
    assert.match(section,/class="service-intro"/);
    assert.match(section,/class="service-price-panel"/);
    assert.match(section,/class="button service-book" href="[^"]+"[^>]*>Записаться<\/a>/);
    assert.ok(section.includes(escape(group.intro)));
    assert.deepEqual(records(section,'data-price-id'),data.prices.filter(p=>p.category===id).map(p=>p.id));
  }
  const css = await read('dist/assets/css/pages/services.css');
  assert.match(css,/grid-template-columns:minmax\(0,26fr\) minmax\(0,32fr\) minmax\(0,42fr\)/);
  assert.match(css,/service-card-silk\.svg/);
  assert.match(css,/service-card-flourish\.svg/);
});

test('haircut photo uses approved processed WebP, with responsive crop and no other card changes', async () => {
  const bytes = await readFile(file('dist/assets/images/services/haircut-card-hd.webp'));
  assert.equal(bytes.toString('ascii',8,12),'WEBP');
  assert.equal(bytes.length,334304);
  const css = await read('dist/assets/css/pages/services.css');
  assert.match(css,/#strizhki \.service-visual-photo img \{ object-fit:cover; object-position:50% 35%;/);
  assert.match(css,/#strizhki \.service-visual-photo \{[^}]*aspect-ratio:1580\/1920/);
  assert.equal((records(docs[1], 'src').join(" ").match(/haircut-card-hd\.webp/g) ?? []).length,1);
  assert.ok([docs[0], docs[2]].every(html=>!html.includes('haircut-card-hd.webp')));
});

test('coloring photo is the approved portrait, with full-height responsive framing', async () => {
  const bytes = await readFile(file('dist/assets/images/services/coloring-card-hd.webp'));
  assert.equal(bytes.toString('ascii',8,12),'WEBP');
  assert.equal(bytes.length,503290);
  const css = await read('dist/assets/css/pages/services.css');
  assert.match(css,/#okrashivanie \.service-visual-photo \{[^}]*min-height:calc\(26cqw \* 1920 \/ 1478\)/);
  assert.match(css,/#okrashivanie \.service-visual-photo \{[^}]*aspect-ratio:1478\/1920/);
  assert.equal((records(docs[1], 'src').join(" ").match(/\/coloring-card-hd\.webp/g) ?? []).length,1);
  assert.ok([docs[0], docs[2]].every(html=>!html.includes('/coloring-card-hd.webp')));
});

test('toning portrait uses approved image and responsive full-height proportions', async () => {
  const bytes = await readFile(file('dist/assets/images/services/toning-card-hd.webp'));
  assert.equal(bytes.toString('ascii',8,12),'WEBP');
  assert.equal(bytes.length,444522);
  const css = await read('dist/assets/css/pages/services.css');
  assert.match(css,/#tonirovanie \.service-visual-photo \{[^}]*min-height:calc\(26cqw \* 1920 \/ 1370\)/);
  assert.match(css,/#tonirovanie \.service-visual-photo \{[^}]*aspect-ratio:1370\/1920/);
  assert.equal((records(docs[1], 'src').join(" ").match(/toning-card-hd\.webp/g) ?? []).length,1);
  assert.ok([docs[0], docs[2]].every(html=>!html.includes('toning-card-hd.webp')));
});

test('complex coloring portrait preserves approved photo and responsive proportions', async () => {
  const bytes = await readFile(file('dist/assets/images/services/complex-coloring-card-hd.webp'));
  assert.equal(bytes.toString('ascii',8,12),'WEBP');
  assert.equal(bytes.length,228670);
  const css = await read('dist/assets/css/pages/services.css');
  assert.match(css,/#slozhnoe-okrashivanie \.service-visual-photo \{[^}]*min-height:calc\(26cqw \* 1920 \/ 1365\)/);
  assert.match(css,/#slozhnoe-okrashivanie \.service-visual-photo \{[^}]*aspect-ratio:1365\/1920/);
  assert.equal((records(docs[1], 'src').join(" ").match(/complex-coloring-card-hd\.webp/g) ?? []).length,1);
  assert.ok([docs[0], docs[2]].every(html=>!html.includes('complex-coloring-card-hd.webp')));
});

test('styling portrait uses approved WebP with responsive full-height proportions', async () => {
  const bytes = await readFile(file('dist/assets/images/services/styling-card-hd.webp'));
  assert.equal(bytes.toString('ascii',8,12),'WEBP');
  assert.equal(bytes.length,328870);
  const css = await read('dist/assets/css/pages/services.css');
  assert.match(css,/#ukladki \.service-visual-photo \{[^}]*min-height:calc\(26cqw \* 1920 \/ 1803\)/);
  assert.match(css,/#ukladki \.service-visual-photo \{[^}]*aspect-ratio:1803\/1920/);
  assert.equal((records(docs[1], 'src').join(" ").match(/\/styling-card-hd\.webp/g) ?? []).length,1);
  assert.ok([docs[0], docs[2]].every(html=>!html.includes('/styling-card-hd.webp')));
});

test('extension card keeps both halves of the approved square comparison visible', async () => {
  const bytes = await readFile(file('dist/assets/images/services/extension-card-hd.webp'));
  assert.equal(bytes.toString('ascii',8,12),'WEBP');
  assert.equal(bytes.length,405412);
  const css = await read('dist/assets/css/pages/services.css');
  assert.match(css,/#narashchivanie \.service-visual-photo \{[^}]*min-height:26cqw/);
  assert.match(css,/#narashchivanie \.service-visual-photo img \{ object-fit:contain/);
  assert.match(css,/#narashchivanie \.service-visual-photo \{[^}]*aspect-ratio:1\/1/);
  assert.equal((records(docs[1], 'src').join(" ").match(/\/extension-card-hd\.webp/g) ?? []).length,1);
  assert.ok([docs[0], docs[2]].every(html=>!html.includes('/extension-card-hd.webp')));
});

test('shared header displays two primary phone widgets and the same three brand icons as footer', async () => {
  for (const html of docs) {
    const header = html.match(/<header[^>]*>[\s\S]*?<\/header>/)?.[0];
    const footer = html.match(/<footer[^>]*>[\s\S]*?<\/footer>/)?.[0];
    assert.ok(header && footer);
    assert.deepEqual([...header.matchAll(/<a class="phone-link" href="tel:([^"]+)"/g)].map(m=>m[1]),['+79772592295','+79855591980']);
    assert.doesNotMatch(header,/324-22-72|79773242272|button-header|Записаться/);
    const icons = ['telegram.svg','whatsapp-outline-eb2c2be.svg','max-gradient-a19c057.svg'].map(name=>prefix+'assets/images/brand/messenger-'+name);
    for (const [part,place] of [[header,'header'],[footer,'footer']]) {
      assert.equal((part.match(new RegExp('class="'+place+'-messenger"','g'))??[]).length,3);
      assert.deepEqual(records(part,'src').filter(src=>src.includes('/messenger-')),icons);
      const links = [...part.matchAll(/<a class="(?:header|footer)-messenger" href="([^"]+)" aria-label="([^"]+)"/g)];
      assert.deepEqual(links.map(([, href, label]) => [label, href]), [
        ['Telegram', 'https://t.me/avrrr25'],
        ['WhatsApp', 'https://wa.me/79855591980'],
        ['MAX', 'https://max.ru/u/f9LHodD0cOJRZ9j-V3-QkEPRJiQvhXpuY6qiM0S_DYK4fbptgETnXPiE6CM'],
      ]);
    }
    assert.match(footer,/button-footer/);
  }
  for(const name of ['telegram','whatsapp-outline-eb2c2be','max-gradient-a19c057']) assert.match(await read('dist/assets/images/brand/messenger-'+name+'.svg'),/<svg\b/);
});

test('header phones are horizontal and messenger SVGs match EcoStar originals', async () => {
  const css = await read('dist/assets/css/components.css');
  assert.match(css,/\.header-phone\s*\{[^}]*display:flex;[^}]*flex-wrap:nowrap/);
  assert.match(css,/\.header-phone \.phone-link\s*\{[^}]*font-size:clamp\(16px,1\.22vw,23px\)/);
  for (const [name,sha] of [['whatsapp-outline-eb2c2be','eb2c2be82ed77040e5e65abe3d35c5157673eaa5'],['max-gradient-a19c057','a19c0577708a9dd615881b9fb07dddaa38638931']]) {
    const bytes=await readFile(file('dist/assets/images/brand/messenger-'+name+'.svg'));
    assert.equal(createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex'),sha);
  }
});

test('desktop header evenly distributes logo, navigation and contact group', async () => {
  const css = await read('dist/assets/css/components.css');
  assert.match(css,/\.site-header \.header-inner\s*\{[^}]*grid-template-columns:max-content max-content max-content; justify-content:space-between/);
  assert.match(css,/\.header-actions\s*\{[^}]*display: flex;[^}]*align-items: center/);
});

test('all header and footer messenger links open safely in a separate tab', async () => {
  for (const html of docs) {
    for (const place of ['header','footer']) {
      const links = [...html.matchAll(new RegExp('<a class="'+place+'-messenger"[^>]*>','g'))].map(m=>m[0]);
      assert.equal(links.length,3);
      for (const link of links) {
        assert.match(link,/target="_blank"/);
        assert.match(link,/rel="noopener noreferrer"/);
      }
    }
  }
});

test('haircuts retain six approved prices and compensate the removed row symmetrically', async () => {
  const section = docs[1].match(/<section class="service-section" id="strizhki"[^>]*>[\s\S]*?<\/section>/)?.[0];
  assert.ok(section);
  assert.deepEqual(records(section,'data-price-id'),['price-01','price-02','price-03','price-04','price-05','price-06']);
  assert.doesNotMatch(docs[1],/Барбер мужские стрижки|data-price-id="price-25"/);
  const css = await read('dist/assets/css/pages/services.css');
  assert.match(css,/#strizhki \.service-price-panel\s*\{[^}]*align-self:center;[^}]*padding-block:calc\(clamp\(20px,2cqw,36px\) \+ var\(--removed-row-half\)\)/);
  assert.match(css,/#strizhki \.service-visual-photo\s*\{[^}]*min-height:calc\(26cqw \* 1\.19\)/);
});

test('coloring uses the four updated prices and retains the surcharge', async () => {
  const section = docs[1].match(/<section class="service-section" id="okrashivanie"[^>]*>[\s\S]*?<\/section>/)?.[0];
  assert.ok(section);
  const expected = [['price-07',3490,'3 490 ₽'],['price-08',4490,'4 490 ₽'],['price-09',5990,'5 990 ₽'],['price-10',7490,'7 490 ₽']];
  const data = await readJson('src/data/services.json');
  assert.deepEqual(data.prices.filter(p=>p.category==='okrashivanie').map(p=>[p.id,p.priceRub,p.displayPrice]),expected);
  assert.deepEqual(records(section,'data-price-id'),expected.map(p=>p[0]));
  for (const [id,,price] of expected) assert.ok(section.match(new RegExp('<tr data-price-id="'+id+'">[^]*?<\/tr>'))?.[0].includes(price));
  assert.ok(section.includes(data.surcharge));
});

test('styling offers both approved services and prices', async () => {
  const data = await readJson('src/data/services.json');
  const expected = [['price-22','Укладка на брашинг',2950,'2 950 ₽'],['price-26','Укладка на горячий инструмент (локоны)',3490,'3 490 ₽']];
  assert.deepEqual(data.prices.filter(p=>p.category==='ukladki').map(p=>[p.id,p.name,p.priceRub,p.displayPrice]),expected);
  const section = docs[1].split('id="ukladki"')[1].split('</section>')[0];
  assert.deepEqual(records(section,'data-price-id'),expected.map(p=>p[0]));
  for (const [id,name,,price] of expected) {
    const row = section.split('data-price-id="'+id+'"')[1].split('</tr>')[0];
    assert.ok(row.includes(name) && row.includes(price));
  }
});

test('extensions display all three approved services and prices', async () => {
  const data = await readJson('src/data/services.json');
  const expected = [['price-24','Наращивание волос',10490,'10 490 ₽'],['price-27','Капсуляция волос',3490,'3 490 ₽'],['price-28','Снятие капсул',4490,'4 490 ₽']];
  assert.deepEqual(data.prices.filter(p=>p.category==='narashchivanie').map(p=>[p.id,p.name,p.priceRub,p.displayPrice]),expected);
  const section = docs[1].split('id="narashchivanie"')[1].split('</section>')[0];
  assert.deepEqual(records(section,'data-price-id'),expected.map(p=>p[0]));
  for (const [id,name,,price] of expected) {
    const row = section.split('data-price-id="'+id+'"')[1].split('</tr>')[0];
    assert.ok(row.includes(name) && row.includes(price));
  }
  assert.doesNotMatch(section,/Уточнить стоимость/);
});

test('each catalog card opens its category with the same prices, artwork and booking', async () => {
  const { groups, prices, surcharge } = await readJson('src/data/services.json');
  assert.deepEqual(groups.map(group => group.id), categories);
  const booking = records(docs[1].match(/class="button service-book"[^>]+/)[0], 'href')[0];
  const allPrices = [];
  for (const [index, group] of groups.entries()) {
    const html = docs[index + 3];
    const section = docs[1].split('id="' + group.id + '"')[1].split('</section>')[0];
    assert.deepEqual(records(section, 'class="detail-link" href'), [prefix + routes[index + 3]]);
    assert.ok(html.includes('<h1>' + escape(group.title) + '</h1>'));
    assert.equal(html.includes(surcharge), group.id === 'okrashivanie');
    assert.doesNotMatch(html, /Барбер мужские стрижки|price-25/);
    const graph = JSON.parse(html.match(/application\/ld\+json">(.+?)<\/script>/)[1]);
    const schema = graph['@graph'].find(node => node['@type'] === 'Service');
    assert.equal(schema.name, group.title);
    const entries = prices.filter(price => price.category === group.id);
    assert.deepEqual(records(html, 'data-price-id'), entries.map(price => price.id));
    assert.deepEqual(schema.offers.map(offer => graph['@graph'].find(n => n['@id'] === offer['@id']).price), entries.map(price => price.priceRub));
    for (const entry of entries) {
      const row = html.split('data-price-id="' + entry.id + '"')[1].split('</article>')[0];
      for (const value of [entry.name, entry.description, entry.displayPrice, booking]) assert.ok(row.includes(escape(value)));
      allPrices.push(entry.id);
    }
    assert.deepEqual(records(html, 'data-media-id'), group.examples);
    for (const other of groups) {
      assert.equal(html.includes('src="' + prefix + other.photo.src + '"'), other === group);
      if (other !== group) assert.ok(html.includes('href="' + prefix + 'uslugi/' + other.id + '/"'));
    }
  }
  assert.deepEqual(allPrices.sort(), prices.map(price => price.id).sort());
  if (process.env.SITE_MODE === 'production') {
    const sitemap = await read('dist/sitemap.xml');
    assert.deepEqual([...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map(match => match[1]),
      [...coreRoutes, ...legal.filter(doc => doc.approved || doc.review).map(doc => doc.path)].map(route => new URL(prefix + route, process.env.SITE_ORIGIN).href));
  }
});

test('legal links, consent controls and draft publication on all routes', async () => {
  assert.deepEqual(legal.map(doc => doc.path), ['privacy/', 'privacy/consent/', 'privacy/cookies/', 'booking-rules/']);
  for (const html of docs) {
    const footer = html.match(/<footer[\s\S]*?<\/footer>/)[0];
    const header = html.match(/<header[\s\S]*?<\/header>/)[0];
    for (const doc of legal) {
      const href = 'href="' + prefix + doc.path + '"';
      assert.ok(footer.includes(href));
      assert.ok(!header.includes(href));
    }
    assert.match(footer, /data-settings hidden>Настройки cookies/);
    assert.deepEqual(records(html, 'data-choice'), ['allow', 'deny']);
    assert.doesNotMatch(html, /<iframe|<form\b|preconnect|dns-prefetch|dikidi|booking-dialog|data-booking|era-cycle/i);
  }
  for (const doc of legal) {
    const html = docs[routes.indexOf(doc.path)];
    assert.ok(html.includes('<h1>' + doc.heading + '</h1>'));
    assert.ok(html.includes(doc.version));
    if (doc.approved || doc.review) {
      assert.ok(html.includes('download href="' + prefix + doc.path + doc.id + '.pdf"'));
      assert.equal((await read('dist/' + doc.path + doc.id + '.pdf')).slice(0, 5), '%PDF-');
    } else {
      assert.match(html, /Проект · ожидает согласования/);
      assert.match(html, /noindex/);
      assert.doesNotMatch(html, /download href=/);
    }
  }
});

test('every booking and price inquiry is a direct MAX link', async () => {
  const max = (await readJson('src/data/salon.json')).footerMessengers.find(item => item.id === 'max').url;
  assert.match(max, /^https:\/\/max\.ru\/u\/[\w-]+$/);
  for (const html of docs) {
    const links = [...html.matchAll(/<a\b[^>]*>(?:Записаться|Уточнить стоимость)/g)];
    assert.ok(links.length);
    for (const [link] of links) {
      assert.ok(link.includes('href="' + max + '"'));
      assert.match(link, /target="_blank" rel="noopener noreferrer"/);
      assert.match(link, /aria-label="[^"]+MAX, новая вкладка"/);
    }
  }
});
