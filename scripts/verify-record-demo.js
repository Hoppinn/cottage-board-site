const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require('playwright');
const serveDemo = require('../api/record-demo');
const { existsSync } = require('node:fs');
const origin = 'http://localhost:3001';
const route = origin + '/api/record-demo';
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aF6sAAAAASUVORK5CYII=', 'base64');

async function render(url) {
  const headers = {};
  let status = 200;
  let body = '';
  const response = {
    setHeader(name, value) { headers[name] = value; },
    status(value) { status = value; return this; },
    send(content) { body = content; },
    end() {},
  };
  await serveDemo({ method: 'GET', url }, response);
  return { status, headers, body };
}

async function main() {
  process.env.VERCEL_ENV = 'production';
  process.env.VERCEL_GIT_COMMIT_REF = 'cloud-preview';
  assert.equal((await render('/api/record-demo')).status, 404);
  process.env.VERCEL_ENV = 'preview';
  process.env.VERCEL_GIT_COMMIT_REF = 'some-other-branch';
  assert.equal((await render('/api/record-demo')).status, 404);
  process.env.VERCEL_GIT_COMMIT_REF = 'cloud-preview';
  const demo = await render('/api/record-demo');
  assert.equal(demo.status, 200);
  assert.match(demo.headers['Content-Security-Policy'], /connect-src 'none'/);
  assert.doesNotMatch(demo.body, /supabase-config\.js|kakao_js_sdk/);

  const browser = await chromium.launch({
    executablePath: process.env.COTTAGE_CHROMIUM_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
    headless: true,
  });
  try {
    const blocked = [];
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const types = { '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png' };
    await context.route('**/*', async request => {
      const url = new URL(request.request().url());
      if (url.pathname === '/api/record-demo' && url.origin === origin) return request.fulfill(await render(url.pathname + url.search));
      if (url.hostname === 'cdn.jsdelivr.net' && url.pathname.includes('/@supabase/supabase-js')) {
        return request.fulfill({ contentType: 'text/javascript', body: await fs.readFile(
          'node_modules/@supabase/supabase-js/dist/umd/supabase.js') });
      }
      if (url.origin === origin && /^\/(assets|game-system)\//.test(url.pathname)) {
        try {
          const file = process.cwd() + decodeURIComponent(url.pathname);
          return request.fulfill({ contentType: types[path.extname(file)] || 'application/octet-stream', body: await fs.readFile(file) });
        } catch {
          return request.fulfill({ status: 404, body: '' });
        }
      }
      if (url.hostname === 'cf.geekdo-images.com') return request.fulfill({ contentType: 'image/png', body: png });
      if (url.hostname.endsWith('.supabase.co') || url.hostname === 'record-demo.invalid' || url.hostname.endsWith('.kakao.com')) blocked.push(url.hostname);
      return request.abort();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(7000);
    page.on('dialog', dialog => dialog.accept());
    await page.goto(route);
    const firstRecord = page.locator('.pr-rec-row[data-id="801"]');
    const secondRecord = page.locator('.pr-rec-row[data-id="802"]');
    await firstRecord.waitFor();
    assert.equal(await firstRecord.locator('.pr-play-order').count(), 0);
    assert.match(await secondRecord.locator('.pr-play-order').textContent(), /2번째 플레이/);
    await page.getByRole('button', { name: '모임별', exact: true }).click();
    assert.equal(await firstRecord.locator('.pr-play-order').count(), 0);
    assert.match(await secondRecord.locator('.pr-play-order').textContent(), /2번째 플레이/);
    await page.getByRole('button', { name: '샘플 태그 알림' }).click();
    const alerts = page.locator('.notif-record-list');
    await alerts.locator('summary').click();
    assert.equal(await alerts.locator('a').count(), 2);
    await alerts.locator('a[href*="record=801"]').click();
    await page.waitForURL(/\/api\/record-demo\?record=801/);
    const focused = page.locator('.pr-focused-record');
    await focused.getByRole('heading', { name: '페야의늪' }).waitFor();
    await focused.locator('.pr-rec-photo').waitFor();
    await focused.getByRole('button', { name: /나도 게임평 쓰기/ }).click();
    const text = '미리보기에서 쓴 게임평';
    await focused.getByRole('textbox', { name: '게임평', exact: true }).fill(text);
    await focused.getByRole('button', { name: '이 기록에 저장' }).click();
    await focused.locator('.pr-rec-review').filter({ hasText: text }).waitFor();
    await page.reload();
    await focused.locator('.pr-rec-review').filter({ hasText: text }).waitFor();
    await focused.locator('.pr-rec-row .pr-rec-more-btn').click();
    await focused.getByRole('button', { name: '📷 사진 추가' }).click();
    await page.getByRole('button', { name: '사진 고르기' }).waitFor();
    await page.locator('#sheetPhotoModalInput').setInputFiles({ name: 'demo.png', mimeType: 'image/png', buffer: png });
    await page.locator('#sheetPhotoModalGrid img').waitFor();
    await page.getByRole('button', { name: '이 기록에 사진 추가' }).click();
    await page.locator('#sheetPhotoModal').waitFor({ state: 'hidden' });
    await focused.locator('.pr-rec-photo').nth(1).waitFor();
    await page.getByRole('link', { name: '기록 남기기', exact: true }).click();
    await page.locator('#prGroupCheck').waitFor();
    assert.equal(await page.locator('#prGroupCheck').isChecked(), true);
    assert.equal(await page.evaluate(() => localStorage.getItem('kakao_user')), null);
    await page.goto(route + '?view=home#recent-play');
    await page.locator('#recentPlayBody .pr-rec-row').first().waitFor();
    await page.locator('#recentPlayBody .pr-rec-thumb').first().click();
    await page.locator('.sheet-my-record-item').first().waitFor();
    assert.deepEqual(blocked, []);
    console.log('PASS preview gate, isolated sample identity, tagged record link, review persistence, photo attach, meeting default, and home/game screens');
  } finally {
    await browser.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
