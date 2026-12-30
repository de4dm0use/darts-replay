import { chromium, webkit } from 'playwright';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { serve } from './server.mjs';
// 20 fps in the first second, 60 fps in the second. Generate only test data.
const scratch = mkdtempSync(join(tmpdir(), 'replay-test-'));
const portrait = join(scratch, 'portrait.mov');
const fixture = spawnSync('ffmpeg', [
  '-v',
  'error',
  '-f',
  'lavfi',
  '-i',
  'testsrc2=size=270x480:rate=60:duration=2',
  '-vf',
  "select='gte(n,60)+not(mod(n,3))'",
  '-fps_mode',
  'vfr',
  '-c:v',
  'libx264',
  '-pix_fmt',
  'yuv420p',
  '-bf',
  '2',
  '-movflags',
  'faststart',
  portrait,
]);
const server = process.env.TARGET ? null : await serve();
const url = process.env.TARGET || 'http://127.0.0.1:' + server.address().port + '/';
const chrome =
  process.env.CHROMIUM_EXECUTABLE ||
  (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined);

async function check(engine, mobile) {
  const browser = await engine.launch({
    executablePath: engine === webkit ? process.env.WEBKIT_EXECUTABLE : chrome,
  });
  try {
    const page = await browser.newPage({
      viewport: mobile ? { width: 390, height: 844 } : { width: 1366, height: 900 },
      isMobile: mobile,
      hasTouch: mobile,
      acceptDownloads: true,
    });
    page.setDefaultTimeout(12000);
    const errors = [],
      requests = [];
    page.on('pageerror', (e) => {
      errors.push(e.message);
      console.error(e.message);
    });
    page.on('request', (req) => {
      if (
        req.method() !== 'GET' ||
        (!req.url().startsWith(url) &&
          !req.url().startsWith('blob:') &&
          !req.url().startsWith('data:'))
      )
        requests.push(req.url());
    });
    page.on('dialog', (d) => d.accept());
    const press = (s) => (mobile ? page.tap(s) : page.click(s));
    const frame = () => page.locator('#frame').textContent().then(Number);
    const seek = () =>
      page.waitForFunction(
        () =>
          !document.querySelector('video').seeking &&
          document.querySelector('video').readyState >= 2,
      );
    const drawn = () =>
      page.evaluate(() => {
        const c = document.getElementById('drawing');
        return c
          .getContext('2d')
          .getImageData(0, 0, c.width, c.height)
          .data.some((n) => n > 0);
      });
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.entry.selected');
    await seek();
    console.log(engine.name(), mobile ? 'mobile' : 'desktop', 'loaded');
    assert.equal(await frame(), 164);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await press('#prev');
    await seek();
    assert.equal(await frame(), 163);
    await press('#next');
    await seek();
    assert.equal(await frame(), 164);
    await press('.entry:first-child .jump');
    await seek();
    assert.equal(await frame(), 61);
    await press('#in');
    await press('.entry:nth-child(2) .jump');
    await press('#out');
    await press('#play');
    await page.waitForFunction(() => +document.querySelector('#frame').textContent < 155);
    await press('#play');
    assert.ok((await frame()) >= 61 && (await frame()) <= 164);
    await press('#reset');
    await press('[data-tool=angle]');
    const bounds = await page.locator('#drawing').boundingBox();
    for (const [x, y] of [
      [0.25, 0.3],
      [0.25, 0.67],
      [0.56, 0.67],
    ]) {
      const point = [bounds.x + x * bounds.width, bounds.y + y * bounds.height];
      if (mobile) await page.touchscreen.tap(...point);
      else await page.mouse.click(...point);
    }
    assert.ok(await drawn());
    await press('#next');
    await seek();
    assert.equal(await drawn(), false);
    await press('#prev');
    await seek();
    assert.ok(await drawn());
    if (!mobile) {
      const [download] = await Promise.all([page.waitForEvent('download'), press('#snapshot')]);
      assert.ok(download.suggestedFilename().endsWith('.png'));
      assert.equal(await download.failure(), null);
    }
    await press('#undo');
    assert.equal(await drawn(), false);
    await press('#add');
    await page.fill('input[name=name]', 'Release');
    await press('form button[type=submit]');
    assert.equal(await page.locator('.entry').count(), 4);
    await press('[aria-label="Edit Release"]');
    await press('#delete');
    assert.equal(await page.locator('.entry').count(), 3);
    await press('#plus');
    assert.equal(await page.textContent('#factor'), '1.5×');
    await press('#factor');
    console.log('Controls, loop, markers and drawings passed');
    await page.setInputFiles('#file', 'assets/treble-20.mp4');
    await page.waitForSelector('#demo:visible');
    await page.waitForFunction(
      () =>
        document.querySelector('#total').textContent === '360' &&
        document.querySelector('#fps').dataset.timing === 'exact' &&
        document.querySelector('#count').textContent === '0',
    );
    await seek();
    assert.equal(await frame(), 1);
    await press('#next');
    await seek();
    assert.equal(await frame(), 2);
    assert.ok(
      await page.evaluate(() => Math.floor(document.querySelector('video').currentTime * 60) === 1),
    );
    await page.selectOption('#speed', '.1');
    await press('#play');
    await page.waitForFunction(() => Number(document.querySelector('#frame').textContent) > 3);
    await press('#play');
    if (!mobile) {
      await page.click('#end');
      await seek();
      assert.equal(await frame(), 360);
      await page.keyboard.press('Shift+ArrowLeft');
      assert.equal(await frame(), 350);
    }
    if (fixture.status === 0) {
      await page.setInputFiles('#file', portrait);
      await page.waitForFunction(
        () =>
          document.querySelector('#total').textContent === '80' &&
          document.querySelector('#fps').dataset.timing === 'exact',
      );
      await seek();
      await press('#next');
      await seek();
      assert.equal(await page.textContent('#current'), '00:00.050');
      await page.keyboard.press('Shift+ArrowRight');
      await page.keyboard.press('Shift+ArrowRight');
      await seek();
      assert.equal(await frame(), 22);
      assert.equal(await page.textContent('#current'), '00:01.017');
      await page.waitForFunction(() => {
        const film = document.querySelector('#strip');
        const rgba = film.getContext('2d').getImageData(0, 0, film.width, film.height).data;
        return rgba.some((v) => v > 0);
      });
      console.log('Variable-rate MOV and thumbnails passed');
    } else
      console.warn('Variable-rate MOV check skipped. Install FFmpeg with libx264 to enable it.');
    await press('#demo');
    await page.waitForSelector('.entry.selected');
    assert.deepEqual(errors, []);
    assert.deepEqual(requests, []);
    console.log('Local import, frame stepping, slow motion and reload passed');
  } finally {
    await browser.close();
  }
}
try {
  if (!process.env.ONLY_WEBKIT) await check(chromium, false);
  if (!process.env.ONLY_CHROMIUM) await check(webkit, true);
} finally {
  server?.close();
  rmSync(scratch, { recursive: true });
}
