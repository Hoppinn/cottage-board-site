const { createHmac, timingSafeEqual } = require('node:crypto');

const SESSION_COOKIE = '__Host-cottage_game_session';
const SESSION_SECONDS = 60 * 60 * 24 * 30;
const REACTIONS = new Set(['liked', 'curious', 'played']);

function send(res, status, body, cookie) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  if (cookie) res.setHeader('Set-Cookie', cookie);
  res.statusCode = status;
  res.end(JSON.stringify(body));
}

function cookie(value, maxAge) {
  return `${SESSION_COOKIE}=${value}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`;
}

function signature(payload, secret) {
  return createHmac('sha256', secret).update(payload).digest('base64url');
}

function sessionUser(cookieHeader, secret) {
  const match = String(cookieHeader || '').split(';').map(part => part.trim())
    .find(part => part.startsWith(`${SESSION_COOKIE}=`));
  const [userId, expiry, signed, ...rest] = (match?.slice(SESSION_COOKIE.length + 1) || '').split('.');
  if (rest.length || !/^\d+$/.test(userId) || !/^\d+$/.test(expiry || '') || Number(expiry) <= Date.now()) return null;
  const actual = Buffer.from(signed || '');
  const expected = Buffer.from(signature(`${userId}.${expiry}`, secret));
  return actual.length === expected.length && timingSafeEqual(actual, expected) ? userId : null;
}

async function jsonBody(req) {
  if (req.body !== undefined) return typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
  let body = '';
  for await (const part of req) {
    body += part;
    if (body.length > 8192) throw new Error('invalid_body');
  }
  return JSON.parse(body);
}

module.exports = async function gameStatus(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return send(res, 405, { error: 'method' });
  }
  if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')
    || req.headers['sec-fetch-site'] === 'cross-site') return send(res, 403, { error: 'origin' });

  let body;
  try {
    body = await jsonBody(req);
  } catch {
    return send(res, 400, { error: 'invalid' });
  }
  if (!body || typeof body !== 'object') return send(res, 400, { error: 'invalid' });
  if (body.action === 'logout') return send(res, 200, { success: true }, cookie('', 0));

  const { COTTAGE_GAME_SESSION_SECRET, COTTAGE_KAKAO_APP_ID,
    SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;
  if (!COTTAGE_GAME_SESSION_SECRET || Buffer.byteLength(COTTAGE_GAME_SESSION_SECRET) < 32 || !COTTAGE_KAKAO_APP_ID
    || !SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) return send(res, 503, { error: 'unavailable' });

  try {
    if (body.action === 'session') {
      if (typeof body.token !== 'string' || body.token.length > 4096 || /[\s\x00-\x1f]/.test(body.token)) {
        return send(res, 400, { error: 'invalid' });
      }
      const response = await fetch('https://kapi.kakao.com/v1/user/access_token_info', {
        headers: { Authorization: `Bearer ${body.token}` },
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) return send(res, 401, { error: 'login_required' });
      const verified = await response.json();
      const userId = String(verified.id);
      if (!/^\d+$/.test(userId) || String(verified.app_id) !== COTTAGE_KAKAO_APP_ID) {
        return send(res, 401, { error: 'login_required' });
      }
      const payload = `${userId}.${Date.now() + SESSION_SECONDS * 1000}`;
      return send(res, 200, { success: true }, cookie(`${payload}.${signature(payload, COTTAGE_GAME_SESSION_SECRET)}`, SESSION_SECONDS));
    }

    const userId = sessionUser(req.headers.cookie, COTTAGE_GAME_SESSION_SECRET);
    if (!userId || userId !== body.userId) return send(res, 401, { error: 'login_required' });
    const { gameId, customName, reaction, enabled } = body;
    const textOrNull = value => value === null || (typeof value === 'string' && value.trim() && value.length <= 300);
    if (body.action !== 'set' || !REACTIONS.has(reaction) || typeof enabled !== 'boolean'
      || !textOrNull(gameId) || !textOrNull(customName) || (!gameId && !customName)) {
      return send(res, 400, { error: 'invalid' });
    }
    const headers = { apikey: SUPABASE_SERVICE_ROLE_KEY, 'Content-Type': 'application/json' };
    if (!SUPABASE_SERVICE_ROLE_KEY.startsWith('sb_secret_')) headers.Authorization = `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`;
    const response = await fetch(`${SUPABASE_URL.replace(/\/$/, '')}/rest/v1/rpc/set_game_status`, {
      method: 'POST', headers,
      body: JSON.stringify({ p_user_id: userId, p_game_id: gameId, p_custom_name: customName,
        p_reaction: reaction, p_enabled: enabled }),
      signal: AbortSignal.timeout(12000),
    });
    const result = await response.json();
    if (!response.ok) {
      console.error('[game-status] database request failed', response.status, result.code);
      return send(res, 503, { error: 'unavailable' });
    }
    return send(res, result.error ? 409 : 200, result);
  } catch (error) {
    console.error('[game-status] request failed', error.name);
    return send(res, 503, { error: 'unavailable' });
  }
};
