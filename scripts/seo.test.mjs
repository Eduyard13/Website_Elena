import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { domain, integrations } from './seo.mjs';

const read = file => readFileSync(file, 'utf8');
const data = name => JSON.parse(read('src/data/' + name + '.json'));
const { groups, prices, surcharge } = data('services');
const metadata = data('seo');
const production = process.env.SITE_MODE === 'production';
const prefix = process.env.BASE_PATH || '/';
const root = (process.env.SITE_ORIGIN || '') + prefix;
const html = path => read('dist' + path + 'index.html');
const schema = path => JSON.parse(html(path).match(/application\/ld\+json">(.+?)<\/script>/)[1])['@graph'];
const docs = data('legal').map(d => '/' + d.path);
const paths = [...Object.keys(metadata), ...docs];
const contains = (str, value) => assert.ok(str.includes(value), value);

test('matrix, social previews and indexing for the selected environment', () => {
  assert.equal(paths.length, 13);
  const sitemap = read('dist/sitemap.xml');
  const robots = read('dist/robots.txt');
  contains(robots, 'Allow: /');
  assert.equal(robots.includes('Sitemap: ' + domain + '/sitemap.xml'), production);
  assert.equal(existsSync('dist/.htaccess'), production);
  if (!production) assert.doesNotMatch(sitemap, /<loc>/);
  for (const path of paths) {
    const source = html(path);
    const head = source.split('</head>')[0];
    const draft = data('legal').some(d => '/' + d.path === path && !d.approved && !d.review);
    assert.equal(head.includes('noindex'), !production || draft);
    assert.equal(sitemap.includes('<loc>' + domain + path + '</loc>'), production && !draft);
    if (production) {
      contains(head, 'property="og:url" content="' + domain + path + '"');
      assert.doesNotMatch(head, /github\.io|Website_Elena|ekrupskaya\.ru/);
    }
    for (const name of ['title', 'description']) {
      const value = metadata[path]?.[name];
      if (value) {
        contains(head, name === 'title' ? '<title>' + value + '</title>' : 'name="description" content="' + value + '"');
        for (const ns of ['og', 'twitter']) contains(head, ns + ':' + name + '" content="' + value + '"');
      }
    }
    const image = head.match(/property="og:image" content="([^"]+)"/)[1];
    contains(head, 'twitter:image" content="' + image + '"');
    contains(head, 'og:image:type" content="image/jpeg"');
    for (const key of ['og:image:alt','twitter:image:alt','og:site_name','og:locale','twitter:card']) contains(head, key);
    assert.ok(image.startsWith(root));
    const bytes = readFileSync('dist/' + image.slice(root.length));
    const frame = bytes.indexOf(Buffer.from([0xff, 0xc0]));
    assert.equal(bytes.readUInt16BE(0), 0xffd8);
    assert.ok(frame > 0);
    assert.deepEqual([bytes.readUInt16BE(frame + 7), bytes.readUInt16BE(frame + 5)], [1200, 630]);
  }
});

test('graph IDs, NAP, provider, prices, category paths and breadcrumb order', () => {
  for (const path of paths) {
    const nodes = schema(path);
    const ids = new Set(nodes.map(n => n['@id']));
    assert.equal(ids.size, nodes.length);
    JSON.stringify(nodes, (k, v) => {
      if (k === '@id') assert.ok(ids.has(v) && v.startsWith(root), v);
      return v;
    });
    const byType = name => nodes.filter(n => n['@type'] === name);
    assert.equal(byType('BeautySalon').length, 1);
    const business = byType('BeautySalon')[0];
    assert.equal(business.telephone[0], data('salon').tel);
    assert.equal(business.telephone[0], '+79772592295');
    assert.deepEqual(business.openingHoursSpecification, { '@type': 'OpeningHoursSpecification', dayOfWeek: ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'], opens: '10:00', closes: '22:00' });
    assert.equal('г. ' + business.address.addressLocality + ', ' + business.address.streetAddress, data('salon').address);
    assert.doesNotMatch(JSON.stringify(nodes), /AggregateRating|Review|Product|priceRange|sameAs|GeoCoordinates/);
    const group = groups.find(g => path === '/uslugi/' + g.id + '/');
    if (group) {
      const crumbs = byType('BreadcrumbList')[0].itemListElement;
      assert.deepEqual(crumbs.map(i => i.position), [1,2,3]);
      assert.deepEqual(crumbs.map(i => i.item), [root, root + 'uslugi/', root + path.slice(1)]);
      contains(html('/'), 'class="direction" href="' + prefix + path.slice(1) + '"');
    }
    const entries = prices.filter(p => path === '/uslugi/' || p.category === group?.id);
    assert.equal(byType('Offer').length, entries.length);
    for (const p of entries) {
      const offer = nodes.find(n => n['@id'] === root + 'uslugi/' + p.category + '/#offer-' + p.id);
      assert.equal(offer.price, p.priceRub);
      assert.equal(offer.priceCurrency, 'RUB');
      assert.equal(offer.name, p.name);
      assert.equal(offer.description.includes(surcharge), p.name.endsWith('*'));
      assert.equal(offer.seller['@id'], business['@id']);
      contains(html(path), p.displayPrice);
    }
  }
});

test('Yandex Business export contains exactly the approved 27 prices and six categories', () => {
  const feed = read('release/yandex-business.yml');
  assert.equal((feed.match(/<category id=/g) || []).length, 6);
  assert.equal((feed.match(/<offer id=/g) || []).length, 27);
  assert.equal(prices.length, 27);
  for (const p of prices) {
    const offer = feed.split('<offer id="' + p.id + '">')[1].split('</offer>')[0];
    const g = groups.find(g => g.id === p.category);
    for (const [k,v] of Object.entries({ name:p.name, price:p.priceRub, currencyId:'RUB',
      url:domain + '/uslugi/' + g.id + '/', picture:domain + '/' + g.photo.src, vendor:data('salon').brand })) {
      contains(offer, '<' + k + '>' + v + '</' + k + '>');
    }
    contains(feed, '<category id="' + offer.match(/<categoryId>(\d+)</)[1] + '">' + g.title + '</category>');
    assert.equal(offer.includes(surcharge), p.name.endsWith('*'));
  }
  assert.equal(existsSync('dist/yandex-business.yml'), false);
});

test('branded noindex error and transparent site icons on every route', () => {
  const error = read('dist/404.html');
  assert.match(error, /noindex/);
  assert.doesNotMatch(error, /rel="canonical"|application\/ld\+json/);
  for (const path of ['', 'kontakty/', 'uslugi/']) contains(error, 'href="' + prefix + path + '"');
  const manifest = JSON.parse(read('dist/site.webmanifest'));
  for (const source of [...paths.map(html), error]) {
    for (const file of ['favicon.ico','apple-touch-icon.png','site.webmanifest','favicon-96x96.png']) contains(source, prefix + file);
  }
  for (const file of ['apple-touch-icon.png', ...manifest.icons.map(i => i.src),
    ...[16,32,48,96].map(n => 'favicon-' + n + 'x' + n + '.png')]) {
    const png = readFileSync('dist/' + file);
    const size = Number(file.match(/(\d+)x/)?.[1] || 180);
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20), png[25]], [size, size, 6]);
  }
  assert.equal(integrations(false), '');
  for (const page of [error, ...paths.map(html)]) {
    const id = process.env.METRIKA_ID ?? '115060305';
    const on = production && !!id && (process.env.METRIKA_APPROVED ?? 'true') === 'true';
    assert.equal(page.includes('Яндекс Метрика автоматически использует'), on);
    if (on) assert.equal(page.split('name="metrika-id" content="' + id + '"').length, 2);
    else assert.doesNotMatch(page, /metrika-id|analytics-permission|mc\.yandex/);
  }
});

test('counter defaults, explicit opt-out, alternate ID and preview isolation', () => {
  assert.match(integrations(true, {}), /content="115060305"/);
  assert.equal(integrations(true, { METRIKA_APPROVED: 'false' }), '');
  assert.match(integrations(true, { METRIKA_ID: '123' }), /content="123"/);
  assert.throws(() => integrations(true, { METRIKA_ID: 'invalid' }));
  assert.equal(integrations(false, { METRIKA_APPROVED: 'true', METRIKA_ID: '123' }), '');
});
