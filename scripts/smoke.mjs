import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { listen } from './serve.mjs';
const browser = await chromium.launch();
const { url, close } = await listen();
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 940 } });
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.route('https://dns.google/**', (route) =>
    route.fulfill({
      headers: { 'access-control-allow-origin': '*' },
      json: { Status: 0, Answer: [{ type: 1 }] },
    }),
  );
  await page.route('https://example.com/**', (route) => route.fulfill({ status: 200 }));
  await page.goto(url);
  assert.equal(await page.locator('details').count(), 7);
  const shot = async (name) => {
    if (process.env.RTC_SCREENSHOTS)
      await page.screenshot({ path: '.local/' + name + '.png', fullPage: true });
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      true,
    );
  };
  await shot('desktop');
  await page.click('#settings');
  await page.fill('input[name=target]', 'bad/name');
  await page.click('#config .primary');
  assert.ok(await page.textContent('#problem'));
  await page.click('#defaults');
  await page.fill('input[name=seconds]', '3');
  await page.fill('input[name=stun]', 'stun:127.0.0.1:9');
  await page.click('#config .primary');
  await page.click('#start');
  await page.click('#start');
  await page.waitForSelector('body:not(.busy)');
  assert.match(await page.textContent('#summary'), /stopped/);
  await page.click('#start');
  await page.waitForSelector('#export:enabled', { timeout: 35000 });
  await shot('results');
  await page.click('#export');
  const download = page.waitForEvent('download');
  await page.click('#json');
  const data = JSON.parse(await readFile(await (await download).path(), 'utf8'));
  console.log(data.results);
  assert.deepEqual(
    data.results.map((r) => r.id),
    ['dns', 'https', 'stun', 'turn', 'ice', 'audio', 'video'],
  );
  assert.deepEqual(
    data.results.slice(0, 4).map((r) => r.status),
    ['pass', 'pass', 'fail', 'skip'],
  );
  assert.ok(['pass', 'warn'].includes(data.results[4].status));
  assert.equal(data.results[5].metrics?.audioSignal, 'detected');
  for (const result of data.results.slice(5)) assert.ok(result.metrics?.packets > 0);
  await page.keyboard.press('Escape');
  await page.click('#compare');
  const file = (value) => ({
    name: 'test.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(value)),
  });
  await page.setInputFiles('#fileA', file({ version: 0 }));
  await page.waitForSelector('#metaA.invalid');
  assert.equal(await page.locator('#comparison table').count(), 0);
  const baseline = globalThis.structuredClone(data);
  baseline.results[2].status = 'pass';
  baseline.results[5].metrics.lossPct = 3;
  baseline.results[5].status = 'warn';
  await page.setInputFiles('#fileA', file(baseline));
  await page.setInputFiles('#fileB', file(data));
  await page.waitForSelector('#comparison tbody');
  assert.equal(await page.locator('#comparison tbody').count(), 7);
  assert.equal(await page.locator('[data-change=Worse]').first().textContent(), 'Worse');
  await page.waitForSelector('#metaB:text("Imported")');
  await shot('comparison');
  await page.setViewportSize({ width: 375, height: 812 });
  await shot('comparison-phone');
  assert.ok(await page.locator('#comparison').evaluate((el) => el.scrollWidth <= el.clientWidth));
  await page.keyboard.press('Escape');
  await page.click('#start');
  await page.waitForSelector('#export:enabled', { timeout: 35000 });
  await page.click('#compare');
  assert.match(await page.textContent('#metaA'), /Previous run/);
  assert.match(await page.textContent('#metaB'), /Latest run/);
  assert.equal(await page.locator('#comparison tbody').count(), 7);
  await page.keyboard.press('Escape');
  await page.click('#theme');
  await page.setViewportSize({ width: 375, height: 812 });
  await shot('phone');
  await page.click('#settings');
  await shot('settings');
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  close();
}
