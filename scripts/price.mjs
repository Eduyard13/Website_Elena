import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { domain, categoryPath, details } from './seo.mjs';

const read = async name => JSON.parse(await readFile('src/data/' + name + '.json', 'utf8'));
const services = await read('services');
const { brand } = await read('salon');
const xml = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const categoryIds = { strizhki: 1, okrashivanie: 2, tonirovanie: 3, 'slozhnoe-okrashivanie': 4, ukladki: 5, narashchivanie: 6 };
const groups = services.groups.map(g => {
  if (!categoryIds[g.id]) throw Error('Assign a stable category ID for ' + g.id);
  return '      <category id="' + categoryIds[g.id] + '">' + xml(g.title) + '</category>';
});
const offers = services.prices.map(p => {
  const group = services.groups.find(g => g.id === p.category);
  if (!/^price-\d+$/.test(p.id) || !Number.isSafeInteger(p.priceRub) || p.priceRub <= 0) throw Error(p.id);
  const fields = {
    name: p.name, vendor: brand, url: domain + '/' + categoryPath(group), price: p.priceRub,
    currencyId: 'RUB', categoryId: categoryIds[p.category], picture: domain + '/' + group.photo.src,
    description: details(p, services),
  };
  return '      <offer id="' + p.id + '">\n' +
    Object.entries(fields).map(([k, v]) => '        <' + k + '>' + xml(v) + '</' + k + '>').join('\n') +
    '\n      </offer>';
});
await mkdir('release', { recursive: true });
await writeFile('release/yandex-business.yml', `<?xml version="1.0" encoding="UTF-8"?>
<yml_catalog>
  <shop>
    <name>${xml(brand)}</name>
    <url>${domain}/</url>
    <categories>
${groups.join('\n')}
    </categories>
    <offers>
${offers.join('\n')}
    </offers>
  </shop>
</yml_catalog>
`);
