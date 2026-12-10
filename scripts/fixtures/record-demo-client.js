(() => {
  const route = '/_record-test';
  if (location.pathname !== route) return;

  const backend = 'https://record-demo.invalid';
  const storageKey = 'cottage_record_demo_data_v2';
  const user = { id: '501', nickname: '테스트회원' };
  const date = '2026-11-28';
  const game = '438442';
  const group = '코티지보드 동호회';
  const photoDir = '/assets/images/shelf-locations';

  const tables = {
    game_play_records: [
      {
        id: 801, game_id: game, user_id: '601', nickname: '첫 번째 기록자',
        player_count: 3, player_names: '첫 번째 기록자, 테스트회원, 샘플 참여자',
        played_at: date, created_at: date + 'T11:00:00Z', group_name: group,
        play_time_min: 52, score_note: '91 / 87 / 80', photo_url: photoDir + '/heavy_strategy.webp',
        review_text: '마지막 라운드까지 점수가 비슷해서 재미있었어요.',
      },
      {
        id: 802, game_id: game, user_id: '602', nickname: '두 번째 기록자',
        player_count: 2, player_names: '두 번째 기록자, 테스트회원',
        played_at: date, created_at: date + 'T15:00:00Z', group_name: group,
        play_time_min: 45, score_note: '80 / 75', photo_url: photoDir + '/two_player_best.webp',
        review_text: '두 번째 판에는 다른 전략을 써 봤어요.',
      },
    ],
    game_comments: [{
      id: 'demo-review-1', game_key: '페야의늪', record_id: '801', user_id: '603',
      nickname: '샘플 참여자', comment_text: '다음에는 다른 시작 카드를 골라보고 싶어요.',
      created_at: date + 'T12:00:00Z',
    }],
    profiles: [
      { user_id: user.id, nickname: user.nickname, real_name: user.nickname },
      { user_id: '601', nickname: '첫 번째 기록자' },
      { user_id: '602', nickname: '두 번째 기록자' },
      { user_id: '603', nickname: '샘플 참여자' },
    ],
    play_meeting_records: [
      { record_id: 801, session: { id: 'morning', meeting_date: date, group_name: group, starts_at: '11:00:00', session_label: '오전 모임' } },
      { record_id: 802, session: { id: 'afternoon', meeting_date: date, group_name: group, starts_at: '15:00:00', session_label: '오후 모임' } },
    ],
  };

  function respond(body, status = 200, total = null) {
    const headers = { 'Content-Type': 'application/json' };
    if (total != null) headers['Content-Range'] = total ? `0-${total - 1}/${total}` : '*/0';
    return new Response(body == null ? null : JSON.stringify(body), { status, headers });
  }

  function matches(row, filters) {
    for (const [key, expression] of filters) {
      if (expression.startsWith('eq.') && String(row[key]) !== expression.slice(3)) return false;
      if (expression.startsWith('neq.') && String(row[key]) === expression.slice(4)) return false;
      if (expression.startsWith('gt.') && Number(row[key]) <= Number(expression.slice(3))) return false;
      if (expression === 'is.null' && row[key] != null) return false;
      if (expression === 'not.is.null' && row[key] == null) return false;
      if (expression.startsWith('in.(') &&
          !expression.slice(4, -1).split(',').map(value => value.replace(/^"|"$/g, '')).includes(String(row[key]))) return false;
    }
    return true;
  }

  function ordered(rows, order) {
    const fields = (order || '').split(',').filter(Boolean);
    return [...rows].sort((a, b) => {
      for (const field of fields) {
        const [key, direction] = field.split('.');
        const comparison = String(a[key] ?? '').localeCompare(String(b[key] ?? ''), undefined, { numeric: key === 'id' });
        if (comparison) return direction === 'desc' ? -comparison : comparison;
      }
      return 0;
    });
  }

  const writable = new Set(['game_play_records', 'game_comments', 'profiles', 'game_likes', 'game_curious']);
  let data = tables;
  try {
    data = JSON.parse(sessionStorage.getItem(storageKey)) || tables;
  } catch {
    data = tables;
  }
  sessionStorage.setItem('cottage_record_demo_user', JSON.stringify(user));

  function gameStatusRows({ p_user_id, p_raw_game }) {
    const canonicalGame = game => window.getGameKeyById?.(game) || game;
    const rows = new Map();
    function mark(game, userId, flag) {
      if (!game || !userId) return;
      const gameId = canonicalGame(game);
      if (p_user_id && userId !== String(p_user_id)) return;
      if (p_raw_game && gameId !== canonicalGame(p_raw_game)) return;
      const key = JSON.stringify([userId, gameId]);
      if (!rows.has(key)) {
        const profile = (data.profiles || []).find(row => row.user_id === userId);
        rows.set(key, {
          game_id: gameId, game_key: 'id:' + gameId, user_id: userId,
          nickname: profile?.nickname || '', played: false, liked: false, curious: false, has_record: false,
        });
      }
      rows.get(key)[flag] = true;
    }
    for (const record of data.game_play_records || []) {
      mark(record.game_id, record.user_id, 'has_record');
      const names = (record.player_names || '').split(',').map(name => name.trim());
      for (const profile of data.profiles || []) {
        if (names.includes(profile.nickname)) mark(record.game_id, profile.user_id, 'has_record');
      }
    }
    for (const row of data.game_likes || []) mark(row.game_id, row.user_id, 'liked');
    for (const row of data.game_curious || []) mark(row.game_id, row.user_id, 'curious');
    return [...rows.values()].map(row => {
      const played = row.has_record || row.liked;
      return { ...row, played, curious: row.curious && !played };
    });
  }

  window.SUPABASE_CONFIG = { url: backend, anonKey: 'record-demo-fixture' };
  window.fetch = async (input, init) => {
    const req = new Request(input, init);
    const url = new URL(req.url);
    if (url.origin === backend && url.pathname === '/rest/v1/rpc/get_game_status' && req.method === 'POST') {
      return respond(gameStatusRows(await req.json()));
    }
    const match = url.pathname.match(/^\/rest\/v1\/([a-z_]+)$/);
    if (url.origin !== backend || !match) return respond({ message: 'Request unavailable in demo' }, 404);
    const table = match[1];
    const patch = req.method === 'PATCH' && writable.has(table) ? await req.json() : null;
    const collection = data[table] || [];
    const selected = collection.filter(row => matches(row, url.searchParams));
    if (req.method === 'HEAD') return respond(null, 200, selected.length);
    if (req.method === 'GET') {
      const rows = ordered(selected, url.searchParams.get('order'));
      const limit = Number(url.searchParams.get('limit') || rows.length);
      return respond(rows.slice(0, limit), 200, selected.length);
    }
    if (!writable.has(table)) return respond([]);
    const next = { ...data };
    let affected;
    if (req.method === 'POST') {
      const payload = await req.json();
      affected = (Array.isArray(payload) ? payload : [payload]).map(row => ({
        id: table === 'game_play_records'
          ? Math.max(800, ...collection.map(item => Number(item.id))) + 1
          : crypto.randomUUID(),
        created_at: new Date().toISOString(),
        ...row,
      }));
      next[table] = [...collection, ...affected];
    } else if (req.method === 'PATCH') {
      const replacements = new Map(selected.map(row => [row, { ...row, ...patch }]));
      affected = [...replacements.values()];
      next[table] = collection.map(row => replacements.get(row) || row);
    } else if (req.method === 'DELETE') {
      affected = selected;
      next[table] = collection.filter(row => !selected.includes(row));
    } else {
      return respond({ message: 'Unsupported demo operation' }, 405);
    }
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      return respond({ message: '이 탭의 테스트 저장 공간이 부족합니다.' }, 507);
    }
    data = next;
    return respond(affected, req.method === 'POST' ? 201 : 200);
  };

  function installFilePreview() {
    if (!window.CottageDB) return;
    window.CottageDB.uploadPlayPhoto = file => new Promise(resolve => {
      if (!file) return resolve(null);
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(file);
    });
  }

  document.addEventListener('DOMContentLoaded', installFilePreview, { once: true });
  document.addEventListener('click', event => {
    const trigger = event.target.closest('[data-record-demo-notifications], #openRecordViewBtn, #openRecordModalBtn');
    if (trigger) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (trigger.hasAttribute('data-record-demo-notifications')) window.openProfilePanel?.('notif');
      else location.assign(trigger.id === 'openRecordModalBtn' ? route + '?tab=input' : route);
      return;
    }
    const link = event.target.closest('a[href]');
    if (!link || link.matches('.meeting-date-open')) return;
    const href = link.getAttribute('href');
    if (href.startsWith('?')) {
      event.preventDefault();
      location.assign(route + href);
      return;
    }
    const url = new URL(link.href);
    if (url.origin === location.origin && url.pathname === route) return;
    if (url.origin === location.origin && url.pathname === '/pages/game/game-reviews.html') {
      event.preventDefault();
      location.assign(route + url.search + url.hash);
    } else if (url.origin === location.origin && (url.pathname === '/' || url.pathname === '/index.html')) {
      event.preventDefault();
      location.assign(route + '?view=home#recent-play');
    }
  }, { capture: true });
})();
