import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { readdir, mkdir, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, resolve, sep } from 'node:path';

const prefix = process.env.BASE_PATH || '/';
const dist = resolve('dist');
const types = { '.js':'text/javascript', '.css':'text/css', '.html':'text/html; charset=utf-8', '.webp':'image/webp', '.svg':'image/svg+xml', '.woff2':'font/woff2' };
const server = createServer(async (req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname;
  const target = resolve(dist, path.slice(prefix.length), path.endsWith('/') ? 'index.html' : '');
  if (!path.startsWith(prefix) || !target.startsWith(dist + sep)) return res.writeHead(404).end();
  try {
    const data = await readFile(target);
    res.writeHead(200, { 'Content-Type': types[extname(target)] ?? 'application/octet-stream' }).end(data);
  } catch {
    res.writeHead(404).end();
  }
});
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' });
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const root = 'http://127.0.0.1:' + server.address().port + prefix;
const contacts = root + 'kontakty/';
const key = 'elenium-cookie-consent-v1';
const shots = process.env.SCREENSHOTS;
const failures = [];
const requests = [];
try {
  const context = await browser.newContext({ reducedMotion:'reduce' });
  context.on('page', page => page.on('pageerror', error => failures.push(error.message)));
  context.on('response', response => {
    if (response.status() >= 400) failures.push(response.url());
  });
  await context.route('**/*', route => {
    const url = route.request().url();
    if (url.startsWith(root)) return route.continue();
    requests.push(url);
    return route.fulfill({ contentType:'text/html', body:'<p>External request intercepted</p>' });
  });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  const routes = (await readdir(dist, { recursive:true })).filter(name => name.endsWith('index.html'));
  assert.equal(routes.length, 13);
  if (shots) await mkdir(shots, { recursive:true });
  for (const route of routes) {
    await page.goto(root + route.replace('index.html', ''));
    await page.waitForSelector('.cookie-notice');
    await page.evaluate(() => document.fonts.ready);
    assert.equal(await page.locator('iframe').count(), 0);
    for (const width of [320,390,768,1440,1920]) {
      await page.setViewportSize({ width, height:width < 500 ? 844 : 900 });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), route + width);
      if (shots && [390,1440].includes(width)) {
        const name = route.replace('index.html','').replaceAll('/','-') || 'home-';
        await page.screenshot({path:shots + '/' + name + width + '.png'});
      }
    }
  }
  assert.deepEqual(requests, []);
  assert.deepEqual(await context.cookies(), []);
  assert.deepEqual(await page.evaluate(() => [localStorage.length, sessionStorage.length]), [0,0]);
  await page.setViewportSize({width:390,height:844});
  await page.goto(contacts);
  await page.locator('[data-choice="deny"]').click();
  await page.reload();
  await page.locator('.cookie-notice').waitFor({state:'hidden'});
  if (shots) {
    await page.locator('.map-placeholder').scrollIntoViewIfNeeded();
    await page.screenshot({path:shots + '/map.png'});
    await page.locator('footer').screenshot({path:shots + '/footer.png'});
  }
  await page.locator('.map-placeholder button').click();
  const checkbox = page.locator('#maps-permission');
  assert.equal(await checkbox.isChecked(), false);
  await checkbox.check();
  if (shots) await page.screenshot({path:shots + '/settings.png'});
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => document.activeElement.matches('.map-placeholder button'));
  assert.deepEqual(requests, []);
  const second = await context.newPage();
  await second.goto(root);
  await second.locator('footer [data-settings]').click();
  await second.locator('#maps-permission').check();
  await second.locator('[data-save]').click();
  await page.waitForSelector('iframe');
  await page.waitForLoadState('load');
  assert.equal(await second.locator('iframe').count(), 0);
  await page.reload();
  await page.waitForSelector('iframe');
  assert.equal(requests.length, 2);
  assert.ok(requests.every(url => url.startsWith('https://yandex.ru/map-widget/v1/')));
  await second.locator('footer [data-settings]').click();
  await second.locator('#maps-permission').uncheck();
  await second.locator('[data-save]').click();
  await page.locator('iframe').waitFor({state:'detached'});
  await page.reload();
  await page.waitForSelector('.map-placeholder');
  assert.equal(requests.length, 2);
  for (const invalid of ['{', '{"version":0,"choice":"allow"}', '{"version":1,"choice":"invalid"}']) {
    await page.evaluate(([key, value]) => localStorage.setItem(key,value), [key,invalid]);
    await page.reload();
    await page.waitForSelector('.cookie-notice');
    assert.equal(await page.locator('iframe').count(), 0);
  }
  await page.locator('[data-choice="allow"]').click();
  await page.waitForSelector('iframe');
  await page.evaluate(() => localStorage.clear());
  await page.evaluate(() => window.dispatchEvent(new Event('pageshow')));
  await page.locator('iframe').waitFor({state:'detached'});
  const blocked = await context.newPage();
  await blocked.addInitScript(() => Object.defineProperty(window, 'localStorage', {
    get() { throw new DOMException('Blocked','SecurityError'); },
  }));
  await blocked.goto(contacts);
  await blocked.waitForSelector('.storage-warning');
  assert.equal(await blocked.locator('iframe').count(),0);
  const noJs = await browser.newPage({javaScriptEnabled:false});
  await noJs.goto(contacts);
  assert.ok(await noJs.locator('.contacts-map-label').isVisible());
  assert.ok(await noJs.locator('.contacts-actions a[href^="https://max.ru/"]').isVisible());
  assert.ok(await noJs.locator('.cookie-notice').isHidden());
  await page.goto(root);
  const popup = context.waitForEvent('page');
  await page.locator('.hero-book').click();
  const max = await popup;
  await max.waitForLoadState();
  assert.equal(max.url(), await page.locator('.hero-book').getAttribute('href'));
  assert.equal(page.url(),root);
  assert.equal(await max.evaluate(() => window.opener),null);
  assert.deepEqual(failures, []);
  console.log('13 routes, 65 viewport checks, network, denial, permission, revocation, storage sync, invalid and blocked storage, no JS passed');
} finally {
  await browser.close();
  server.close();
}
