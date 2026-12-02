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
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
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
    await page.goto(route + '?view=home#recent-play');
    const card = page.locator('#recentPlayBody .pr-rec-row').first();
    await card.locator('.pr-rec-review').first().waitFor();
    await card.locator('.pr-rec-photo').first().waitFor();
    await card.getByText(/테스트회원/).first().waitFor();
    assert.ok(await card.locator('.pr-rec-review').first().evaluate(el =>
      !!(el.compareDocumentPosition(el.closest('.pr-rec-row').querySelector('.pr-rec-photo')) & Node.DOCUMENT_POSITION_FOLLOWING)));
    await card.locator('.pr-rec-thumb').click();
    await page.locator('.sheet-my-record-item').first().waitFor();
    const sections = page.locator('.sheet-social-group');
    assert.deepEqual(await sections.locator('[id^=sheetCommentsCount], [id^=sheetPhotosCount], [id^=sheetPlayWidget]').evaluateAll(els => els.map(el => el.id.split('-')[0])),
      ['sheetCommentsCount', 'sheetPhotosCount', 'sheetPlayWidget']);
    assert.doesNotMatch(await sections.locator('[id^=sheetPlayWidget]').innerText(), /다른 전략|마지막 라운드/);
    await page.goto(route);
    await page.getByRole('button', { name: '샘플 태그 알림' }).click();
    const alert = page.locator('.notif-card-title').filter({ hasText: /기록 2개 태그/ });
    await alert.waitFor();
    await alert.locator('..').getByText(/게임평 쓰러 가기/).click();
    const month = page.locator('.pr-session--bydate').first();
    await month.waitFor();
    if (!(await month.evaluate(el => el.classList.contains('is-open')))) await month.locator('.pr-session-toggle').click();
    const day = month.locator('.pr-sub-session').first();
    assert.match(await day.locator('.pr-sub-date').innerText(), /11[./월]\s*28/);
    if (!(await day.evaluate(el => el.classList.contains('is-open')))) await day.locator('.pr-sub-toggle').click();
    const record = day.locator('.pr-rec-row[data-id="802"]');
    await day.locator('.pr-player-header').filter({ hasText: /두 번째 기록자.*테스트회원/ }).waitFor();
    await record.getByText(/다른 전략을 써 봤어요/).waitFor();
    await record.getByText(/45분/).waitFor();
    const photo = record.locator('.pr-rec-photo');
    await photo.waitFor();
    await photo.scrollIntoViewIfNeeded();
    await page.waitForFunction(() => {
      const image = document.querySelector('.pr-rec-row[data-id="802"] img.pr-rec-photo');
      return image?.naturalWidth > 0;
    });
    assert.equal(await page.evaluate(() => localStorage.getItem('kakao_user')), null);
    assert.deepEqual(blocked, []);
    console.log('PASS mobile demo without Kakao login, including the three restored layouts');
  } finally {
    await browser.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
