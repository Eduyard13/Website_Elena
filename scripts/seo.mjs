export const domain = 'https://elenium-beauty.ru';
export const categoryPath = group => 'uslugi/' + group.id + '/';
export const details = (price, services) => price.description +
  (price.name.endsWith('*') ? ' ' + services.surcharge : '');

export function graph(page, root, salon, services) {
  const nodes = [];
  function add(type, id, fields) {
    nodes.push({ '@type': type, '@id': id, ...fields });
    return { '@id': id };
  }
  const url = root + page.path;
  const business = add('BeautySalon', root + '#salon', {
    name: salon.brand, alternateName: salon.name, url: root,
    telephone: [salon.tel, ...salon.footerPhones.map(p => p.tel).filter(t => t !== salon.tel)],
    ...(salon.openingHours ? { openingHoursSpecification: { '@type': 'OpeningHoursSpecification', dayOfWeek: salon.openingHours.days, opens: salon.openingHours.opens, closes: salon.openingHours.closes } } : {}),
    logo: root + 'assets/images/brand/logo-horizontal.webp',
    image: root + 'assets/images/salon/salon-03.webp',
    address: {
      '@type': 'PostalAddress', addressCountry: 'RU', addressRegion: 'Московская область',
      addressLocality: 'Химки', streetAddress: salon.address.split(', ').slice(1).join(', '),
    },
  });
  const site = add('WebSite', root + '#website', {
    url: root, name: salon.brand, publisher: business, inLanguage: 'ru-RU',
  });
  const catalog = page.css === 'services';
  const fields = { url, name: page.title, description: page.description, isPartOf: site,
    inLanguage: 'ru-RU', about: business };
  if (!page.path) {
    fields.mainEntity = business;
    fields.mentions = add('Person', root + '#elena', {
      name: 'Елена Крупская', description: salon.biography[0], worksFor: business,
    });
  }
  if (page.css === 'contacts') fields.mainEntity = business;
  if (catalog || page.group) {
    const groups = catalog ? services.groups : [page.group];
    const items = groups.map(group => {
      const link = root + categoryPath(group);
      const service = { '@id': link + '#service' };
      const offers = services.prices.filter(p => p.category === group.id).map(p =>
        add('Offer', link + '#offer-' + p.id, {
          name: p.name, description: details(p, services), url: link, seller: business,
          price: p.priceRub, priceCurrency: 'RUB', itemOffered: service,
        }));
      return add('Service', service['@id'], {
        name: group.title, description: group.intro, url: link, provider: business,
        areaServed: 'Химки', image: root + group.photo.src, offers,
      });
    });
    fields.mainEntity = catalog
      ? add('OfferCatalog', root + '#catalog', { name: 'Услуги и цены', url,
          itemListElement: nodes.filter(n => n['@type'] === 'Offer').map(n => ({ '@id': n['@id'] })) })
      : items[0];
    if (catalog) nodes[0].hasOfferCatalog = fields.mainEntity;
    else fields.breadcrumb = add('BreadcrumbList', url + '#breadcrumbs', {
      itemListElement: [['О салоне', root], ['Услуги и цены', root + 'uslugi/'], [page.group.title, url]]
        .map(([name, item], i) => ({ '@type': 'ListItem', name, item, position: i + 1 })),
    });
  }
  add(catalog ? 'CollectionPage' : page.css === 'contacts' ? 'ContactPage' : 'WebPage',
    url + '#webpage', fields);
  return JSON.stringify({ '@context': 'https://schema.org', '@graph': nodes }).replaceAll('<', '\\u003c');
}

export function integrations(production, overrides = process.env) {
  if (!production) return '';
  const env = { METRIKA_ID: '115060305', METRIKA_APPROVED: 'true', ...overrides };
  const tags = [];
  for (const [name, value] of [['yandex-verification', env.YANDEX_VERIFICATION],
    ['google-site-verification', env.GOOGLE_SITE_VERIFICATION]]) {
    if (!value) continue;
    if (!/^[\w-]+$/.test(value)) throw Error('Invalid ' + name);
    tags.push('<meta name="' + name + '" content="' + value + '">');
  }
  if (env.METRIKA_APPROVED === 'true' && env.METRIKA_ID) {
    if (!/^[1-9]\d{0,11}$/.test(env.METRIKA_ID)) throw Error('Invalid counter');
    tags.push('<meta name="metrika-id" content="' + env.METRIKA_ID + '">');
  }
  return tags.join('\n');
}
