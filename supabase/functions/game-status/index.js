const kakaoClientId = '0e496d427628f9f9b239b106cb5313fa';
const gameStatusOrigins = new Set([
  'https://cottageboard.com',
  'https://cottage-board-site-git-cloud-preview-hoppinns-projects.vercel.app',
]);
const reactions = new Set(['liked', 'curious', 'played']);
const thirtyDays = 30 * 24 * 60 * 60 * 1000;
const encoder = new TextEncoder();

function respond(status, data) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
}

function base64url(value) {
  return btoa(String.fromCharCode(...new Uint8Array(value))).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function signedPayload(payload) {
  return encoder.encode(`cottageboard:game-status-session:v1:${payload}`);
}

async function verifiedMember(token, key) {
  if (typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 4) return null;
  const [id, expiry, nonce, signature] = parts;
  if (!/^\d+$/.test(id) || !/^\d+$/.test(expiry) || Number(expiry) <= Date.now()
    || !/^[a-f\d-]{36}$/.test(nonce) || !/^[A-Za-z0-9_-]{43}$/.test(signature)) return null;
  const bytes = Uint8Array.from(atob(signature.replace(/-/g, '+').replace(/_/g, '/') + '='), char => char.charCodeAt(0));
  return await crypto.subtle.verify('HMAC', key, bytes, signedPayload(`${id}.${expiry}.${nonce}`)) ? id : null;
}

async function redeemCode(body, key) {
  if (!gameStatusOrigins.has(body.origin) || typeof body.code !== 'string'
    || !/^[!-~]{8,1024}$/.test(body.code)) return respond(400, { error: 'invalid' });
  const tokenResponse = await fetch('https://kauth.kakao.com/oauth/token', {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'authorization_code', client_id: kakaoClientId,
      redirect_uri: body.origin + '/auth-callback.html', code: body.code,
    }),
    signal: AbortSignal.timeout(6000),
  });
  if (!tokenResponse.ok) return respond(401, { error: 'login_required' });
  const token = await tokenResponse.json();
  const profileResponse = await fetch('https://kapi.kakao.com/v2/user/me', {
    headers: { Authorization: `Bearer ${token.access_token}` },
    signal: AbortSignal.timeout(6000),
  });
  if (!profileResponse.ok) return respond(401, { error: 'login_required' });
  const profile = await profileResponse.json();
  const id = String(profile.id);
  if (!/^\d+$/.test(id)) return respond(401, { error: 'login_required' });
  const payload = `${id}.${Date.now() + thirtyDays}.${crypto.randomUUID()}`;
  const signature = await crypto.subtle.sign('HMAC', key, signedPayload(payload));
  return respond(200, {
    user: { id, nickname: profile.kakao_account?.profile?.nickname || '', photo: profile.kakao_account?.profile?.profile_image_url || '' },
    session: `${payload}.${base64url(signature)}`,
  });
}

Deno.serve(async req => {
  if (req.method !== 'POST') return respond(405, { error: 'method' });
  if (!/^application\/json(?:;|$)/i.test(req.headers.get('content-type') || '')
    || Number(req.headers.get('content-length')) > 8192) return respond(400, { error: 'invalid' });
  try {
    const rawBody = await req.text();
    const body = rawBody.length <= 8192 ? JSON.parse(rawBody) : null;
    if (!body || typeof body !== 'object') return respond(400, { error: 'invalid' });
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    if (!serviceKey || !supabaseUrl) return respond(503, { error: 'unavailable' });
    const key = await crypto.subtle.importKey('raw', encoder.encode(serviceKey), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
    if (body.action === 'session') return await redeemCode(body, key);

    const id = await verifiedMember(body.session, key);
    if (!id || id !== body.userId) return respond(401, { error: 'login_required' });
    const { gameId, customName, reaction, enabled } = body;
    const validText = value => value === null || (typeof value === 'string' && value.trim() && value.length <= 300);
    if (body.action !== 'set' || !reactions.has(reaction) || typeof enabled !== 'boolean' ||
        !validText(gameId) || !validText(customName) || (!gameId && !customName)) {
      return respond(400, { error: 'invalid' });
    }

    const reply = await fetch(`${supabaseUrl}/rest/v1/rpc/set_game_status`, {
      method: 'POST',
      headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_user_id: id, p_game_id: gameId, p_custom_name: customName, p_reaction: reaction, p_enabled: enabled }),
      signal: AbortSignal.timeout(8000),
    });
    const result = await reply.json();
    if (!reply.ok) {
      console.error('[game-status] database request failed', reply.status, result.code);
      return respond(503, { error: 'unavailable' });
    }
    return respond(result.error ? 409 : 200, result);
  } catch (error) {
    console.error('[game-status] request failed', error.name);
    return respond(error instanceof SyntaxError ? 400 : 503, { error: error instanceof SyntaxError ? 'invalid' : 'unavailable' });
  }
});
