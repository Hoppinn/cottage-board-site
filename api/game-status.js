const SESSION_COOKIE = '__Host-cottage_game_session';
const SESSION_SECONDS = 60 * 60 * 24 * 30;
const edgeUrl = 'https://fqddfvprknwcgojwfrbs.supabase.co/functions/v1/game-status';
const gameStatusOrigins = new Set([
  'https://cottageboard.com',
  'https://cottage-board-site-git-cloud-preview-hoppinns-projects.vercel.app',
]);

function send(res, status, body, cookie) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  if (cookie) res.setHeader('Set-Cookie', cookie);
  res.statusCode = status;
  res.end(JSON.stringify(body));
}

function sessionCookie(value, maxAge) {
  return `${SESSION_COOKIE}=${value}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`;
}

function readSession(header) {
  const prefix = `${SESSION_COOKIE}=`;
  return String(header || '').split(';').map(part => part.trim())
    .find(part => part.startsWith(prefix))?.slice(prefix.length);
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
  if (body.action === 'logout') return send(res, 200, { success: true }, sessionCookie('', 0));

  const origin = req.headers.origin;
  let payload;
  if (body.action === 'session') {
    if (!gameStatusOrigins.has(origin)) return send(res, 404, { error: 'unavailable' });
    payload = { action: 'session', origin, code: body.code };
  } else if (body.action === 'set') {
    const session = readSession(req.headers.cookie);
    if (!session) return send(res, 401, { error: 'login_required' });
    const { userId, gameId, customName, reaction, enabled } = body;
    payload = { action: 'set', session, userId, gameId, customName, reaction, enabled };
  } else {
    return send(res, 400, { error: 'invalid' });
  }

  try {
    const reply = await fetch(edgeUrl, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
      signal: AbortSignal.timeout(14000),
    });
    const result = await reply.json();
    if (!reply.ok) return send(res, reply.status, { error: result.error || 'unavailable' });
    if (body.action === 'session') {
      if (!/^[A-Za-z0-9_.-]+$/.test(result.session || '') || !result.user?.id) return send(res, 503, { error: 'unavailable' });
      return send(res, 200, { user: result.user }, sessionCookie(result.session, SESSION_SECONDS));
    }
    return send(res, 200, result);
  } catch (error) {
    console.error('[game-status proxy] request failed', error.name);
    return send(res, 503, { error: 'unavailable' });
  }
};
