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
    res.writeHead(404, { 'Content-Type': types['.html'] }).end(await readFile(resolve(dist,'404.html')));
  }
});
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' });
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const root = 'http://127.0.0.1:' + server.address().port + prefix;
const contacts = root + 'kontakty/';
const key = 'elenium-cookie-consent-v1';
const shots = process.env.SCREENSHOTS;
const failures = [];
const counter = Number(process.env.METRIKA_ID ?? '115060305');
const production = process.env.SITE_MODE === 'production' && !!counter &&
  (process.env.METRIKA_APPROVED ?? 'true') === 'true';
const tag = 'https://mc.yandex.ru/metrika/tag.js';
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
    if (production && url === tag) return route.fulfill({contentType:'application/javascript', body:'/* intercepted */'});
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
  if (production) await page.waitForFunction(() => window.ym?.a.length === 2);
  await Promise.all([production && page.waitForEvent('load'), page.locator('[data-choice="deny"]').click()]);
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
  await page.locator('.menu-toggle').click();
  await page.waitForSelector('#mobile-menu[open]');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => document.activeElement.matches('.menu-toggle'));
  await page.locator('[data-gallery="interior"]').first().click();
  const first = await page.locator('#lightbox img').getAttribute('src');
  await page.keyboard.press('ArrowRight');
  assert.notEqual(await page.locator('#lightbox img').getAttribute('src'), first);
  await page.keyboard.press('Escape');
  for (let i = 0; i < 7; i++) {
    await page.locator('[data-review-go="' + i + '"]').click();
    assert.ok(await page.locator('[data-review-page="' + i + '"]').isVisible());
  }
  for (const route of routes) {
    await noJs.goto(root + route);
    assert.ok(await noJs.locator('h1').isVisible());
    assert.ok(await noJs.locator('footer a[href^="https://max.ru/"]').first().isVisible());
  }
  const errorPage = await page.goto(root + 'missing/route/');
  assert.equal(errorPage.status(),404);
  assert.equal(await page.locator('h1').textContent(), 'Страница не найдена');
  assert.deepEqual(failures.splice(0), [root + 'missing/route/']);
  for (const width of [320,390,768,1440,1920]) {
    await page.setViewportSize({width,height:844});
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }

  if (production) {
    for (const width of [390,1440]) {
      const metrics = await browser.newContext({ viewport:{width,height:900} });
      const outgoing = [];
      await metrics.route('**/*', route => {
        const url = route.request().url();
        if (url.startsWith(root)) return route.continue();
        outgoing.push(url);
        return route.fulfill({ contentType:'application/javascript', body:'/* intercepted */' });
      });
      const tab = await metrics.newPage();
      tab.setDefaultTimeout(5000);
      for (const path of ['', 'kontakty/', 'uslugi/', '']) {
        await tab.goto(root + path + '?phone=secret', { referer:'https://ya.ru/private?name=secret' });
        await tab.waitForFunction(() => window.ym?.a.length === 2);
        await tab.waitForLoadState('networkidle');
        const calls = await tab.evaluate(() => {
          window.dispatchEvent(new Event('pageshow'));
          document.addEventListener('click', e => { if (e.target.closest('a')) e.preventDefault(); });
          for (const a of document.querySelectorAll('a[href]')) {
            if (a.matches('[href^="tel:"], [href*="max.ru/u/"], [href*="t.me/"], [href*="wa.me/"], .contacts-actions a, .direction, .category-nav a, .detail-link')) a.click();
          }
          return window.ym.a;
        });
        assert.ok(calls.every(c => c[0] === counter));
        assert.deepEqual(calls.slice(0,2).map(c=>c[1]),['init','hit']);
        assert.equal(calls[1][2], 'https://elenium-beauty.ru/' + path);
        assert.equal(calls[1][3].referer,'https://ya.ru/');
        assert.doesNotMatch(JSON.stringify(calls), /secret|private|max\.ru|\+7/);
        const goals = calls.slice(2);
        assert.ok(goals.every(c => c[1] === 'reachGoal'));
        for (const [goal, selector] of Object.entries({
          phone:'a[href^="tel:"]', max_booking:'a[href*="max.ru/u/"]', telegram:'a[href*="t.me/"]',
          whatsapp:'a[href*="wa.me/"]', route:'.contacts-actions a[href*="yandex.ru"]',
          category:'.direction, .category-nav a, .detail-link',
        })) assert.equal(goals.filter(c=>c[2]===goal).length, await tab.locator(selector).count(), goal);
        if (!path) assert.deepEqual(goals.filter(c=>c[2]==='category').map(c=>c[3].category),
          ['strizhki','okrashivanie','tonirovanie','slozhnoe-okrashivanie','ukladki','narashchivanie']);
      }
      await tab.locator('footer [data-settings]').click();
      await tab.locator('#analytics-permission').uncheck();
      await tab.locator('#maps-permission').check();
      await Promise.all([tab.waitForEvent('load'), tab.locator('[data-save]').click()]);
      await tab.goto(contacts);
      await tab.waitForSelector('iframe');
      await tab.reload();
      assert.equal(await tab.evaluate(() => typeof window.ym), 'undefined');
      const disabled = await metrics.newPage();
      await disabled.addInitScript(() => Object.defineProperty(window, 'localStorage', {
        get() { throw new DOMException('Blocked','SecurityError'); },
      }));
      await disabled.goto(contacts);
      await disabled.waitForSelector('.storage-warning');
      assert.deepEqual(outgoing.filter(url=>!url.startsWith('https://yandex.ru/map-widget/')), Array(4).fill(tag));
      const peer = await metrics.newPage();
      await peer.goto(root);
      assert.equal(await peer.evaluate(() => typeof window.ym), 'undefined');
      await tab.locator('footer [data-settings]').click();
      await tab.locator('#analytics-permission').check();
      await tab.locator('[data-save]').click();
      for (const view of [tab, peer]) {
        await view.waitForFunction(() => window.ym?.a.length === 2);
        await view.evaluate(() => {
          document.addEventListener('click', e => { if (e.target.closest('a')) e.preventDefault(); });
          document.querySelector('footer a[href^="https://max.ru/"]').click();
        });
        assert.equal(await view.evaluate(() => window.ym.a[2][2]), 'max_booking');
      }
      await tab.locator('footer [data-settings]').click();
      await tab.locator('#analytics-permission').uncheck();
      await Promise.all([tab.waitForEvent('load'), peer.waitForEvent('load'), tab.locator('[data-save]').click()]);
      for (const view of [tab, peer]) {
        assert.equal(await view.evaluate(() => typeof window.ym), 'undefined');
        assert.equal(await view.evaluate(key => JSON.parse(localStorage.getItem(key)).analytics, key), false);
      }
      await peer.locator('footer [data-settings]').click();
      await peer.locator('#analytics-permission').check();
      await peer.locator('[data-save]').click();
      await peer.waitForFunction(() => window.ym?.a.length === 2);
      await peer.evaluate(() => Object.defineProperty(window, 'localStorage', {
        get() { throw new DOMException('Blocked', 'SecurityError'); },
      }));
      await peer.waitForSelector('.storage-warning');
      assert.deepEqual(await peer.evaluate(() => window.ym.a.map(call => call[1])), ['init','hit','destruct']);
      await metrics.close();
    }
  }
  assert.deepEqual(failures, []);
  console.log('13 routes + 404, 70 viewport checks, menu, gallery, reviews, isolated analytics, network, denial, permission, revocation, storage sync, invalid and blocked storage, no JS passed');
} finally {
  await browser.close();
  server.close();
}
