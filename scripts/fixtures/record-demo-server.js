const fs = require('node:fs/promises');
const path = require('node:path');

const route = '/_record-test';
const policies = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://cf.geekdo-images.com https://geekdo-images.com",
  "connect-src 'none'",
  "frame-src 'none'",
  "form-action 'none'",
  "object-src 'none'",
  "base-uri 'self'",
];

const authFiles = new Set(['kakao-auth.js', 'day-detail.js', 'member-analytics.js']);

module.exports = async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return res.status(405).end();

  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader('Content-Security-Policy', policies.join('; '));
  const { searchParams } = new URL(req.url, 'https://demo.invalid');
  const asset = searchParams.get('asset');
  if (asset) {
    if (asset === 'record-demo-client.js') {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      return res.status(200).send(await fs.readFile(path.join(__dirname, asset), 'utf8'));
    }
    if (!authFiles.has(asset)) return res.status(404).end();
    let script = await fs.readFile(path.resolve('assets/js', asset), 'utf8');
    if (asset === 'kakao-auth.js') {
      script = script.replace(
        "const KAKAO_USER_KEY = 'kakao_user';",
        "const KAKAO_USER_KEY = 'cottage_record_demo_user';",
      ).replaceAll('localStorage', 'sessionStorage');
    }
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    return res.status(200).send(script);
  }

  const view = searchParams.get('view');
  const pages = new Map([
    ['home', 'index.html'],
    ['history', 'pages/club/club-history.html'],
    ['owned', 'pages/game/owned-games.html'],
    ['members', 'pages/club/club-intro.html'],
  ]);
  const page = pages.get(view) || 'pages/game/game-reviews.html';
  const template = await fs.readFile(page, 'utf8');
  const base = view === 'home' ? '/' : `/${path.dirname(page)}/`;
  const banner = `<aside id="recordDemoBar" style="margin-top:var(--header-total-h, 56px);padding:8px 12px;text-align:center;background:#f0e4d3;color:#493421">
    <strong>테스트 데이터 · 이 탭에서만 저장</strong>
    <nav aria-label="체험 화면" style="display:flex;flex-wrap:wrap;gap:8px 16px;justify-content:center">
      <a href="${route}?view=home#recent-play">홈 최근 플레이</a>
      <a href="${route}">기록 보기</a>
      <button type="button" data-record-demo-notifications>샘플 태그 알림</button>
      <a href="${route}?tab=input">기록 남기기</a>
    </nav>
  </aside>`;
  const html = template
    .replace(/<head>/i, `<head><base href="${base}"><script src="${route}?asset=record-demo-client.js"></script>`)
    .replace(/<script\b[^>]*src="https:\/\/t1\.kakaocdn\.net\/[^"]+"[^>]*><\/script>/g, '')
    .replace(/<script\b[^>]*src="[^"]*\/supabase-config\.js"[^>]*><\/script>/g, '')
    .replace(/(<script\b[^>]*src=")[^"]*\/kakao-auth\.js"/g, `$1${route}?asset=kakao-auth.js"`)
    .replace(/(<body[^>]*>)/i, `$1${banner}`);

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  return res.status(200).send(html);
};
