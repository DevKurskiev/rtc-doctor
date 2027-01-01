import assert from 'node:assert/strict';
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
