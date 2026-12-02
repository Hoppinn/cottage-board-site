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
    const originalRecords = await page.evaluate(() => window.CottageDB.getAllPlayRecordsForHub());
    await page.locator('#recentPlayNext').click();
    const secondCard = page.locator('#recentPlayBody .pr-rec-row[data-id="801"]');
    const homeWrite = secondCard.getByRole('button', { name: '나도 게임평 쓰기' });
    const homeInput = secondCard.getByRole('textbox', { name: '게임평' });
    assert.equal(await homeInput.count(), 0);
    await homeWrite.click();
    await homeInput.fill('홈에서 두 번째 카드에 남긴 게임평');
    await secondCard.getByRole('button', { name: '이 기록에 저장' }).click();
    await secondCard.getByText('홈에서 두 번째 카드에 남긴 게임평').waitFor();
    assert.equal(await homeInput.count(), 0);
    await page.waitForFunction(() => {
      const carousel = document.querySelector('#recentPlayBody');
      const cards = carousel.querySelectorAll('.rp-rich-card');
      return carousel.scrollLeft >= cards[1].offsetLeft - cards[0].offsetLeft - 2;
    });
    await secondCard.locator('.pr-rec-thumb').click();
    await page.locator('.sheet-my-record-item').first().waitFor();
    const sections = page.locator('.sheet-social-group');
    assert.deepEqual(await sections.locator('[id^=sheetCommentsCount], [id^=sheetPhotosCount], [id^=sheetPlayWidget]').evaluateAll(els => els.map(el => el.id.split('-')[0])),
      ['sheetCommentsCount', 'sheetPhotosCount', 'sheetPlayWidget']);
    const recordsSection = sections.locator('[id^=sheetPlayWidget]');
    assert.doesNotMatch(await recordsSection.innerText(), /다른 전략|마지막 라운드|두 번째 카드에 남긴 게임평/);
    await recordsSection.getByRole('button', { name: '1건 더보기 ▾' }).click();
    const secondRecord = recordsSection.locator('.sheet-my-record-item').nth(1);
    await secondRecord.getByRole('link', { name: '이 판에 게임평 쓰기' }).click();
    await page.waitForURL(/\?record=801/);
    await page.getByRole('region', { name: '플레이 기록 상세' }).getByText('홈에서 두 번째 카드에 남긴 게임평').waitFor();
    await page.goto(route);
    await page.getByRole('button', { name: '샘플 태그 알림' }).click();
    const alert = page.locator('.notif-card-title').filter({ hasText: /기록 2개 태그/ });
    await alert.waitFor();
    const choices = alert.locator('..').locator('.notif-record-list');
    await choices.locator('summary').click();
    const links = choices.getByRole('link');
    assert.equal(await links.count(), 2);
    assert.match(await links.nth(0).getAttribute('href'), /record=802/);
    await links.nth(1).click();
    await page.waitForURL(/\?record=801/);
    const detail = page.getByRole('region', { name: '플레이 기록 상세' });
    await detail.getByRole('heading', { name: '페야의늪' }).waitFor();
    await detail.getByText('11월 28일 (토)').waitFor();
    await detail.locator('.pr-player-header').filter({ hasText: /첫 번째 기록자.*테스트회원.*샘플 참여자/ }).waitFor();
    await detail.getByText(/52분/).waitFor();
    await detail.getByText(/마지막 라운드까지/).waitFor();
    await detail.getByText(/다음에는 다른 시작 카드를/).waitFor();
    assert.equal(await detail.locator('.pr-rec-row').count(), 1);
    const photo = detail.getByRole('img', { name: '사진' });
    assert.match(await photo.getAttribute('src'), /heavy_strategy\.webp$/);
    await photo.scrollIntoViewIfNeeded();
    await page.waitForFunction(() => document.querySelector('.pr-focused-record img.pr-rec-photo')?.naturalWidth > 0);
    const input = detail.getByRole('textbox', { name: '게임평' });
    const write = detail.getByRole('button', { name: '나도 게임평 쓰기' });
    assert.equal(await input.count(), 0);
    await write.click();
    assert.equal(await write.getAttribute('aria-expanded'), 'true');
    await input.fill('태그 알림에서 확인한 판에 남긴 게임평');
    assert.equal(await write.evaluate(button => getComputedStyle(button).borderTopWidth), '0px');
    await page.evaluate(() => {
      const db = window.CottageDB;
      const insert = db.insertComment;
      db.insertComment = () => {
        db.insertComment = insert;
        return Promise.resolve({ error: 'isolated test failure' });
      };
    });
    const submit = detail.getByRole('button', { name: '이 기록에 저장' });
    await submit.click();
    await detail.getByRole('status').getByText('게임평을 저장하지 못했어요. 다시 시도해 주세요.').waitFor();
    assert.equal(await input.inputValue(), '태그 알림에서 확인한 판에 남긴 게임평');
    await submit.click();
    const added = detail.getByText('태그 알림에서 확인한 판에 남긴 게임평');
    await added.waitFor();
    assert.equal(await input.count(), 0);
    assert.ok(await added.evaluate(el =>
      !!(el.compareDocumentPosition(el.closest('.pr-rec-row').querySelector('.record-review-open')) & Node.DOCUMENT_POSITION_FOLLOWING)));
    const result = await page.evaluate(async () => ({
      records: await window.CottageDB.getAllPlayRecordsForHub(),
      reviews: await window.CottageDB.getRecordComments(['801', '802']),
    }));
    assert.deepEqual(result.records, originalRecords);
    assert.deepEqual(result.reviews.map(review => String(review.record_id)), ['801', '801', '801']);
    await page.reload();
    await added.waitFor();

    await page.evaluate(() => window.CottageDB.updateGamePlay('802', { review_text: '' }));
    await page.goto(route + '?record=802');
    const firstWrite = detail.getByRole('button', { name: '첫 게임평 쓰기' });
    await firstWrite.click();
    await input.fill('취소할 게임평');
    await detail.getByRole('button', { name: '취소' }).click();
    assert.equal(await input.count(), 0);
    await firstWrite.click();
    await input.fill('이 판의 첫 게임평');
    await detail.getByRole('button', { name: '이 기록에 저장' }).click();
    await detail.getByText('이 판의 첫 게임평', { exact: true }).waitFor();
    await write.waitFor();
    assert.equal(await firstWrite.count(), 0);
    await page.getByRole('link', { name: '← 전체 기록 보기' }).click();
    const boardRow = page.locator('#prPanelRecords .pr-rec-row[data-id="802"]');
    await boardRow.getByText('이 판의 첫 게임평', { exact: true }).waitFor();
    await boardRow.getByRole('button', { name: '나도 게임평 쓰기' }).click();
    await boardRow.getByRole('textbox', { name: '게임평' }).waitFor();
    assert.equal(await page.evaluate(() => localStorage.getItem('kakao_user')), null);
    assert.deepEqual(blocked, []);
    console.log('PASS isolated mobile reviews on home and record detail, exact record links, and unchanged play records');
  } finally {
    await browser.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
