// HTML 특수문자 이스케이프 — 전역 공용 (game-reviews.html, kakao-auth.js 등에서 참조)
window.escH = function(s) {
  return String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
};

// 이미지 리사이즈 — 긴 쪽 기준 maxPx 이하로 압축, JPEG quality 변환
window.resizeImageFile = function(file, maxPx = 1200, quality = 0.85) {
  return new Promise((resolve) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      const { naturalWidth: w, naturalHeight: h } = img;
      if (Math.max(w, h) <= maxPx) { resolve(file); return; }
      const ratio = maxPx / Math.max(w, h);
      const cw = Math.round(w * ratio);
      const ch = Math.round(h * ratio);
      const canvas = document.createElement('canvas');
      canvas.width = cw; canvas.height = ch;
      canvas.getContext('2d').drawImage(img, 0, 0, cw, ch);
      canvas.toBlob(
        blob => resolve(new File([blob], file.name.replace(/\.[^.]+$/, '.jpg'), { type: 'image/jpeg' })),
        'image/jpeg', quality
      );
    };
    img.onerror = () => { URL.revokeObjectURL(url); resolve(file); };
    img.src = url;
  });
};

// ── 세션 데이터 통합 유틸 — supabase-client.js + kakao-auth.js 공유 ──
window._cottageSess = (function () {
  function _migrate(uid) {
    const key = `cottage_sess_${uid}`;
    if (localStorage.getItem(key)) return;
    const d = {};
    [
      [`cottage_last_visit_date_${uid}`, 'lastVisitDate'],
      [`cottage_prev_visit_date_${uid}`, 'prevVisitDate'],
      [`cottage_last_seen_dt_${uid}`,   'lastSeenDt'],
      [`cottage_prev_seen_dt_${uid}`,   'prevSeenDt'],
      [`cottage_time_sec_${uid}`,       'timeSec'],
      [`cottage_visit_count_${uid}`,    'visitCount'],
    ].forEach(([k, f]) => {
      const v = localStorage.getItem(k);
      if (v !== null) {
        d[f] = (f === 'timeSec' || f === 'visitCount') ? (parseInt(v) || 0) : v;
        localStorage.removeItem(k);
      }
    });
    const kst = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
    Object.keys(localStorage)
      .filter(k => k.startsWith(`cottage_profile_visited_${uid}_`))
      .forEach(k => {
        if (k.endsWith(kst)) d.lastVisitDate = kst;
        localStorage.removeItem(k);
      });
    localStorage.setItem(key, JSON.stringify(d));
  }
  return {
    get(uid) {
      if (!localStorage.getItem(`cottage_sess_${uid}`)) _migrate(uid);
      try { return JSON.parse(localStorage.getItem(`cottage_sess_${uid}`) || '{}'); }
      catch (err) { console.error('[_cottageSess.get]', err); return {}; }
    },
    set(uid, data) {
      localStorage.setItem(`cottage_sess_${uid}`, JSON.stringify(data));
    },
  };
})();

(function () {
  "use strict";

  const cfg = window.SUPABASE_CONFIG;

  // 설정 미완료 또는 CDN 미로드 시 비활성
  if (
    !cfg?.url ||
    cfg.url === "YOUR_SUPABASE_URL" ||
    !window.supabase
  ) {
    window.CottageDB = null;
    return;
  }

  // 싱글톤 — 동일 페이지에서 여러 번 createClient 호출 방지
  if (!window._cottageSupabaseDb) {
    window._cottageSupabaseDb = window.supabase.createClient(cfg.url, cfg.anonKey);
  }
  const db = window._cottageSupabaseDb;

  // LIKE 패턴에서 와일드카드 문자 제거 — ilike() 호출 시 닉네임 안전화
  function _escapeLike(str) {
    return String(str || '').replace(/[%_]/g, '');
  }

  // player_names는 사람이 입력한 쉼표 구분 텍스트다. ILIKE는 후보를 넓히는 데만 쓰고,
  // 최종 귀속은 공백을 제거한 정확 토큰 비교로만 한다.
  function _normalizeNickname(value) {
    return String(value ?? '').replace(/\s+/g, '').toLowerCase();
  }
  window.normalizeNick = _normalizeNickname;

  function _splitPlayerNames(value) {
    return String(value || '').split(',').map(name => name.trim()).filter(Boolean);
  }

  function _buildNicknameCandidatePattern(nickname) {
    const key = _normalizeNickname(nickname);
    return key ? `%${[...key].map(_escapeLike).join('%')}%` : '';
  }

  function _rawNicknameTokenEqual(token, nickname) {
    return String(token || '').trim().toLowerCase() === String(nickname || '').trim().toLowerCase();
  }

  // 신규/전체 수정에서만 쓰는 저장 보강. null은 참가자 없음이 아니라 이름 상세를 입력하지
  // 않은 기록이므로 건드리지 않는다. 입력된 목록에는 작성자의 당시 nickname이 없을 때만
  // exact token으로 덧붙인다. alias·부분일치·정규화 비교는 하지 않는다.
  function _ensureAuthorInPlayerNames(playerNames, nickname) {
    if (playerNames == null || !String(playerNames).trim() || !String(nickname || '').trim()) return playerNames;
    const author = String(nickname).trim();
    const tokens = String(playerNames).split(',').map(token => token.trim()).filter(Boolean);
    return tokens.some(token => token === author)
      ? playerNames
      : `${String(playerNames).trim()}, ${author}`;
  }

  // 현재 표시 닉네임과 가입 때 저장한 본명은 같은 회원 identity의 별칭이다.
  // 어느 별칭 키든 다른 회원과 충돌하면 그 키는 정규화 연결에 쓰지 않는다.
  function _getIdentityKeys(profile, publicNickname = null) {
    return [...new Set([profile?.nickname, profile?.real_name, publicNickname]
      .map(_normalizeNickname)
      .filter(Boolean))];
  }

  async function _getParticipantRows(userId, nickname, columns) {
    if (!nickname) return { data: [], error: null };
    try {
      const [profileRes, introRes] = await Promise.all([
        db.from('profiles').select('user_id,nickname,real_name'),
        db.from('member_intros').select('user_id,nickname'),
      ]);
      const { data: profiles, error: profileError } = profileRes;
      if (profileError) return { data: [], error: profileError };
      if (introRes.error) return { data: [], error: introRes.error };
      const publicNickByUserId = new Map((introRes.data || [])
        .filter(intro => intro.user_id && intro.nickname)
        .map(intro => [String(intro.user_id), intro.nickname]));
      const targetProfile = (profiles || []).find(profile => String(profile.user_id) === String(userId));
      const identitiesByKey = new Map();
      for (const profile of profiles || []) {
        for (const key of _getIdentityKeys(profile, publicNickByUserId.get(String(profile.user_id)))) {
          if (!identitiesByKey.has(key)) identitiesByKey.set(key, new Set());
          identitiesByKey.get(key).add(String(profile.user_id));
        }
      }
      const uniqueTargetKeys = new Set(_getIdentityKeys(targetProfile, publicNickByUserId.get(String(userId)))
        .filter(key => identitiesByKey.get(key)?.size === 1 && identitiesByKey.get(key).has(String(userId))));
      const candidatePatterns = new Set([
        `%${_escapeLike(nickname)}%`,
        ...[...uniqueTargetKeys].map(key => _buildNicknameCandidatePattern(key)),
      ].filter(Boolean));
      if (!candidatePatterns.size) return { data: [], error: null };
      const { data, error } = await db.from('game_play_records')
        .select(columns.includes('player_names') ? columns : `${columns},player_names`)
        .or([...candidatePatterns].map(pattern => `player_names.ilike.${pattern}`).join(','))
        .order('created_at', { ascending: false });
      if (error) return { data: [], error };
      const filtered = (data || []).filter(row => _splitPlayerNames(row.player_names).some(token => {
        return _rawNicknameTokenEqual(token, nickname) || uniqueTargetKeys.has(_normalizeNickname(token));
      }));
      return { data: filtered, error: null };
    } catch (error) {
      return { data: [], error };
    }
  }


  // 기록 추가/수정/삭제 후 "최근 기록"류 화면에 알리는 신호. 홈의 recordIframeFrame처럼
  // game-reviews.html이 iframe으로 임베드된 경로에선 window.dispatchEvent가 부모(홈)에
  // 안 닿는다 — postMessage도 같이 쏴야 부모 쪽 리스너가 받는다.
  function _emitRecordChanged(gameStatusChanged = false) {
    if (gameStatusChanged) emitGameStatusChange({ reason: 'record' });
    // dispatchEvent/postMessage는 정상 브라우저 환경에서 실패하지 않는다 — 방어적 삼킴, 로그 불필요
    try { window.dispatchEvent(new CustomEvent('cottage-record-changed')); } catch (_) {}
    try { if (window.parent && window.parent !== window) window.parent.postMessage({ type: 'cottage-record-changed' }, '*'); } catch (_) {}
  }

  // ── 세션 키 (익명 중복 방지용) ──────────────────────────

  function getSessionKey() {
    const KEY = "cottage_session_id";
    let id = localStorage.getItem(KEY);
    if (!id) {
      id = Date.now().toString(36) + Math.random().toString(36).slice(2);
      localStorage.setItem(KEY, id);
    }
    return id;
  }

  // ── 게임 조회 트래킹 ────────────────────────────────────

  async function trackView(gameId) {
    if (!gameId) return;
    try {
      const { error } = await db.from("game_views").insert({ game_id: gameId });
      if (error) console.error('[trackView]', error);
    } catch (err) { console.error('[trackView]', err);}
  }

  // ── 별점 조회 ───────────────────────────────────────────

  async function getGameRating(gameId) {
    try {
      const { data, error } = await db
        .from("game_ratings")
        .select("rating")
        .eq("game_id", gameId);
      if (error) console.error('[getGameRating]', error);
      if (!data?.length) return null;
      const avg = data.reduce((s, r) => s + r.rating, 0) / data.length;
      return { avg: parseFloat(avg.toFixed(1)), count: data.length };
    } catch (err) { console.error('[getGameRating]', err);
      return null;
    }
  }

  // ── 별점 제출 ───────────────────────────────────────────

  async function submitRating(gameId, rating) {
    const storageKey = `cottage_rated_${gameId}`;
    const userId = window.getKakaoUser?.()?.id;

    if (userId) {
      // 로그인 사용자: DB 기반 중복 확인
      const existing = await getMyRating(gameId);
      if (existing !== null) return { alreadyRated: true, myRating: existing };
      try {
        const { error } = await db.from("game_ratings").insert({
          game_id: gameId,
          rating: Number(rating),
          user_id: String(userId),
          session_key: getSessionKey(),
        });
        if (!error) {
          localStorage.setItem(storageKey, String(rating));
          return { success: true };
        }
        return { error };
      } catch (e) { return { error: e }; }
    }

    // 비로그인: localStorage 기반 중복 확인
    const existing = localStorage.getItem(storageKey);
    if (existing) return { alreadyRated: true, myRating: Number(existing) };
    try {
      const { error } = await db.from("game_ratings").insert({
        game_id: gameId,
        rating: Number(rating),
        session_key: getSessionKey(),
      });
      if (!error) {
        localStorage.setItem(storageKey, String(rating));
        return { success: true };
      }
      return { error };
    } catch (e) { return { error: e }; }
  }

  // ── 내 별점 확인 — 로그인 시 DB, 비로그인 시 localStorage ──

  async function getMyRating(gameId) {
    const userId = window.getKakaoUser?.()?.id;
    if (userId) {
      try {
        const { data, error } = await db.from("game_ratings")
          .select("rating")
          .eq("game_id", gameId)
          .eq("user_id", String(userId))
          .maybeSingle();
        if (error) console.error('[getMyRating]', error);
        if (data?.rating != null) return Number(data.rating);
      } catch (err) { console.error('[getMyRating]', err);}
    }
    const stored = localStorage.getItem(`cottage_rated_${gameId}`);
    return stored ? Number(stored) : null;
  }

  // ── 인기게임 집계 (최근 30일 조회수) ───────────────────

  async function getPopularGames(limit = 20) {
    try {
      const { data, error } = await db.rpc("get_popular_games", { limit_count: limit });
      if (error) console.error('[getPopularGames]', error);
      return data || [];
    } catch (err) { console.error('[getPopularGames]', err);
      return [];
    }
  }

  // ── 전체 게임 별점 요약 ─────────────────────────────────

  async function getAllGameRatings() {
    try {
      const { data, error } = await db.rpc("get_all_game_ratings");
      if (error) console.error('[getAllGameRatings]', error);
      if (!data) return {};
      return Object.fromEntries(
        data.map((r) => [
          r.game_id,
          { avg: Number(r.avg_rating), count: Number(r.rating_count) },
        ])
      );
    } catch (err) { console.error('[getAllGameRatings]', err);
      return {};
    }
  }

  // ── 페이지 뷰 트래킹 ────────────────────────────────────

  async function trackPageView(page, referrer = null, extra = {}) {
    if (!page) return;
    if (_shouldSkipAnalytics()) return;
    try {
      const payload = { page, session_key: getSessionKey(), ...extra };
      if (referrer) payload.referrer = referrer;
      const { error } = await db.from("page_views").insert(payload);
      if (error && String(error.message || '').includes('session_key')) {
        delete payload.session_key;
        const retry = await db.from("page_views").insert(payload);
        if (retry.error) console.warn('[trackPageView] insert error:', retry.error.message);
        return;
      }
      if (error) console.warn('[trackPageView] insert error:', error.message);
    } catch (e) { console.warn('[trackPageView] exception:', e); }
  }

  // 알려진 크롤러/봇 User-Agent 패턴만 매칭 (완전 차단이 아닌 "알려진 봇 제외" 수준)
  const BOT_UA_PATTERN = /bot|crawl|spider|slurp|googlebot|bingbot|yandex|baiduspider|duckduckbot|facebookexternalhit|twitterbot|slackbot|telegrambot|whatsapp|kakaotalk-scrap|naverbot|daumoa|ahrefsbot|semrushbot|mj12bot|dotbot|petalbot|bytespider|ia_archiver|linkedinbot|discordbot|embedly|pinterest/i;
  function _isBotUA() {
    return typeof navigator !== 'undefined' && BOT_UA_PATTERN.test(navigator.userAgent || '');
  }
  function _currentVisitorUserId() {
    try {
      const u = JSON.parse(localStorage.getItem('kakao_user') || 'null');
      return u?.id ? String(u.id) : null;
    } catch (err) { console.error('[_currentVisitorUserId]', err); return null; }
  }
  const _ADMIN_USER_ID = '4916417947';
  function _isLocalhost() {
    return typeof location !== 'undefined' && (location.hostname === '127.0.0.1' || location.hostname === 'localhost');
  }
  function _isAdminVisitor() {
    try {
      return !!localStorage.getItem('cottage_is_admin') || _currentVisitorUserId() === _ADMIN_USER_ID;
    } catch (err) { console.error('[_isAdminVisitor]', err); return false; }
  }
  function _shouldSkipAnalytics() {
    return _isLocalhost() || _isAdminVisitor();
  }

  // 최상위 프레임인가. index.html은 플래너·기록 모달을 **iframe으로 미리 로드**하는데,
  // 각 iframe이 이 파일을 다시 로드해 자기 세션 추적을 돌린다. 그러면 한 사람이 한 탭만
  // 열어도 같은 실시간이 프레임 수만큼 계상된다(#24 — E2E 실측 3.5배).
  function _isEmbeddedFrame() {
    try { return typeof window !== 'undefined' && window.top !== window.self; }
    catch (err) { return true; } // 크로스오리진 접근 차단 = 남의 프레임 안 = 추적 안 함
  }

  // ── 추적 게이트는 둘뿐이다. 새 추적을 추가할 땐 반드시 이 중 하나를 골라 쓴다 ──
  //
  //   _shouldSkipAnalytics()       ← **사용자 행동**(trackEvent). 프레임 무관.
  //   _shouldSkipSessionTracking() ← **세션·방문**(체류시간·page_views·page_sessions·방문수)
  //
  // 둘을 가르는 기준은 하나다: **"iframe 안에서 일어나도 진짜인가?"**
  //   - 기록 모달(iframe)에서 실제로 저장한 record_complete → **진짜다.** 프레임을 이유로
  //     버리면 퍼널이 다시 빈다. 그래서 이벤트는 프레임을 안 본다.
  //   - 반대로 "방문"과 "체류시간"은 사람·탭 단위 개념이라 **부모 페이지 1회**가 맞다.
  //     iframe은 부모 페이지의 구성요소지 별도 방문이 아니다.
  //
  // ⚠️ 예전엔 호출부마다 `_shouldSkipAnalytics()`와 `_isEmbeddedFrame()`을 **나란히 두 줄**로
  //    적었다(3곳). 같은 규칙을 흩뿌리면 새 추적을 넣을 때 한쪽만 빠뜨린다 — 실제로 #24가
  //    그런 종류의 누락이었다. 규칙은 여기 한 곳에만 둔다.
  function _shouldSkipSessionTracking() {
    return _shouldSkipAnalytics() || _isEmbeddedFrame();
  }

  // ── 이벤트 트래킹 ───────────────────────────────────────

  async function trackEvent(eventType, opts = {}) {
    if (typeof location === 'undefined') return;
    if (_shouldSkipAnalytics()) return;
    const kstDate = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
    const referrer = localStorage.getItem(`cottage_orig_src_${kstDate}`) || null;
    const payload = { event_type: eventType, referrer, session_key: getSessionKey(), user_id: _sessionUserId || null };
    if (opts.game_id) payload.game_id = opts.game_id;
    try {
      const { error } = await db.from('page_events').insert(payload);
      if (error) console.error('[trackEvent]', error);
    } catch (err) { console.error('[trackEvent]', err);}
  }

  // ── 플레이 기록 ─────────────────────────────────────────

  async function uploadPlayPhoto(file, userId) {
    if (!file) return null;
    try {
      const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg';
      const path = `${userId || 'anon'}/${Date.now()}.${ext}`;
      const { data, error } = await db.storage.from('play-photos').upload(path, file, { upsert: false });
      if (error) { console.error('[uploadPlayPhoto]', error); return null; }
      return db.storage.from('play-photos').getPublicUrl(data.path).data.publicUrl;
    } catch (e) { console.error('[uploadPlayPhoto]', e); return null; }
  }

  // ── 게임 정리법 사진 / 룰설명 (관리자 입력, game_overrides) ────────

  // Supabase Storage 키는 ASCII 외 문자를 거부한다(한글 game_key를 그대로 쓰면
  // "Invalid key" 에러 — encodeURIComponent로도 안 됨, 서버가 디코드 후 재검증함).
  // UTF-8 바이트를 hex로 바꿔 순수 ASCII 경로 세그먼트를 만든다(실DB로 검증됨).
  function _storageSafeKey(s) {
    return Array.from(new TextEncoder().encode(String(s))).map(b => b.toString(16).padStart(2, '0')).join('');
  }

  async function uploadOrganizerPhoto(file, gameKey) {
    if (!file || !gameKey) return null;
    try {
      const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg';
      const path = `${_storageSafeKey(gameKey)}/${Date.now()}.${ext}`;
      const { data, error } = await db.storage.from('organizer-photos').upload(path, file, { upsert: false });
      if (error) { console.error('[uploadOrganizerPhoto]', error); return null; }
      return db.storage.from('organizer-photos').getPublicUrl(data.path).data.publicUrl;
    } catch (e) { console.error('[uploadOrganizerPhoto]', e); return null; }
  }

  async function getGameOverride(gameKey) {
    if (!gameKey) return null;
    try {
      const { data, error } = await db.from('game_overrides').select('*').eq('game_key', gameKey).maybeSingle();
      if (error) { console.error('[getGameOverride]', error); return null; }
      return data;
    } catch (e) { console.error('[getGameOverride]', e); return null; }
  }

  // ruleSections: {goal, setup, play, end} 전부 선택값(021) — 관리자 폼이 매번 4칸을
  // 전부 같이 저장하는 단일 폼이라(requests-admin.html 「게임 관리」 저장 버튼 하나) 여기서
  // 부분 필드만 받는 걸 걱정할 필요는 없다. 빈 문자열 키는 null로 접어 DB에 잡동사니를 안 남긴다.
  async function upsertGameOverride(gameKey, { organizerPhotoUrls, organizerNote, ruleNote, errorNote, ruleSections }) {
    if (!gameKey) return false;
    try {
      let sections = null;
      if (ruleSections && typeof ruleSections === 'object') {
        const cleaned = {};
        for (const k of ['goal', 'setup', 'play', 'end']) {
          const v = (ruleSections[k] || '').trim();
          if (v) cleaned[k] = v;
        }
        if (Object.keys(cleaned).length) sections = cleaned;
      }
      const { error } = await db.from('game_overrides').upsert({
        game_key: gameKey,
        organizer_photo_urls: organizerPhotoUrls || [],
        organizer_note: organizerNote || null,
        rule_note: ruleNote || null,
        error_note: errorNote || null,
        rule_sections: sections,
        updated_at: new Date().toISOString(),
      });
      if (error) { console.error('[upsertGameOverride]', error); return false; }
      return true;
    } catch (e) { console.error('[upsertGameOverride]', e); return false; }
  }

  async function recordGamePlay(gameId, playerCount, playerNames, playTimeMin, scoreNote, nickname, userId, groupName, playedAt, photoUrl, reviewText) {
    try {
      const { data, error } = await db.from("game_play_records").insert({
        game_id: gameId,
        player_count: playerCount || null,
        player_names: _ensureAuthorInPlayerNames(playerNames || null, nickname) || null,
        play_time_min: playTimeMin || null,
        score_note: scoreNote || null,
        nickname: nickname || null,
        user_id: userId || null,
        group_name: groupName || null,
        played_at: playedAt || null,
        photo_url: photoUrl || null,
        review_text: reviewText || null,
      }).select("id");
      if (!error) {
        const id = data?.[0]?.id || null;
        if (userId) {
          window.checkAchievements?.('record', userId, { gameId, hasPhoto: !!photoUrl });
          getUserFirstRecordCount(userId).then(frc => {
            window.checkAchievements?.('first_record', userId, { firstRecordCount: frc });
          }).catch(() => {});
          const _nick = window.getKakaoUser?.()?.nickname;
          if (_nick) {
            getUserParticipationCount(userId, _nick).then(pc => {
              window.checkAchievements?.('play', userId, { participationCount: pc });
            }).catch(() => {});
            getUserUniqueDayCount(userId, _nick).then(dc => {
              window.checkAchievements?.('balance', userId, { visitingDayCount: dc });
            }).catch(() => {});
          }
          grantFirstPlayVoucher(userId).then(granted => {
            if (granted) {
              console.log('[voucher] 첫 플레이 기록 교환권 지급 완료');
              setTimeout(() => window._onVoucherGranted?.(), 4500);
            }
          }).catch(e => console.warn('[voucher] grantFirstPlayVoucher 오류:', e));
        }
        _emitRecordChanged(true);
        return { success: true, id };
      }
      return { error };
    } catch (e) {
      return { error: e };
    }
  }

  async function getGamePlayRecords(gameId, limit = 30) {
    const ids = Array.isArray(gameId) ? gameId.map(String) : [String(gameId)];
    const query = () => {
      const base = db.from("game_play_records").select(playRecordHubColumns);
      return ids.length > 1 ? base.in("game_id", ids) : base.eq("game_id", ids[0]);
    };

    // 판을 고를 때는 가장 최근 30건 밖에 있는 참여 판도 포함한다.
    if (limit === null) return (await fetchPlayRecordPages(query)).sort(comparePlayRecordsNewestFirst);

    try {
      const { data, error } = await query().order("created_at", { ascending: false }).limit(limit);
      if (error) console.error('[getGamePlayRecords]', error);
      return data || [];
    } catch (err) { console.error('[getGamePlayRecords]', err);
      return [];
    }
  }

  async function deleteGamePlay(id) {
    if (!id) return { error: "invalid" };
    try {
      const { error } = await db.from("game_play_records").delete().eq("id", id);
      if (error) return { error };
      _emitRecordChanged(true);
      return { success: true };
    } catch (e) {
      return { error: e };
    }
  }

  async function updateGamePlay(id, { player_count, player_names, play_time_min, score_note, group_name, played_at, review_text, game_id, photo_url }) {
    if (!id) return { error: "invalid" };
    try {
      // 🚨 부분 갱신이다 — 호출부가 넘기지 않은 필드는 손대지 않는다(2026-07-31 발견: 예전엔
      // group_name/played_at을 항상 포함해 photo_url·review_text만 바꾸려는 호출(전 프로젝트에
      // 8곳)이 매번 그 둘을 조용히 NULL로 지웠다 — 모임 그룹명·플레이 날짜가 사진 하나 추가할
      // 때마다 사라지는 실제 데이터 손실이었다).
      const fields = {};
      if (player_count !== undefined) fields.player_count = player_count;
      if (player_names !== undefined) {
        const { data: existing, error: existingError } = await db.from("game_play_records")
          .select("nickname").eq("id", id).maybeSingle();
        if (existingError) return { error: existingError };
        fields.player_names = _ensureAuthorInPlayerNames(player_names, existing?.nickname || null);
      }
      if (play_time_min !== undefined) fields.play_time_min = play_time_min;
      if (score_note !== undefined) fields.score_note = score_note;
      if (group_name !== undefined) fields.group_name = group_name || null;
      if (played_at !== undefined) fields.played_at = played_at || null;
      if (review_text !== undefined) fields.review_text = review_text || null;
      if (game_id) fields.game_id = game_id;
      if (photo_url !== undefined) fields.photo_url = photo_url || null;
      const { data, error } = await db.from("game_play_records")
        .update(fields)
        .eq("id", id)
        .select("user_id");
      if (error) return { error };
      const userId = data?.[0]?.user_id;
      if (userId) {
        window.checkAchievements?.('record', userId, {});
        const _nick = window.getKakaoUser?.()?.nickname;
        if (_nick) {
          getUserParticipationCount(userId, _nick).then(pc => {
            window.checkAchievements?.('play', userId, { participationCount: pc });
          }).catch(() => {});
          getUserUniqueDayCount(userId, _nick).then(dc => {
            window.checkAchievements?.('balance', userId, { visitingDayCount: dc });
          }).catch(() => {});
        }
      }
      _emitRecordChanged('game_id' in fields || 'player_names' in fields || 'played_at' in fields);
      return { success: true };
    } catch (e) {
      return { error: e };
    }
  }

  async function appendPlayRecordPhotos(id, uploadedUrls) {
    if (!id || !uploadedUrls.length) return { error: "invalid" };
    try {
      for (let attempt = 0; attempt < 3; attempt++) {
        const record = await getPlayRecordById(id);
        if (!record) return { error: "record_not_found" };
        const existing = window.parsePhotoUrls(record.photo_url);
        const added = [...new Set(uploadedUrls)].filter(url => !existing.includes(url));
        if (!added.length) return { success: true };
        const urls = [...existing, ...added];
        const photoUrl = urls.length === 1 ? urls[0] : JSON.stringify(urls);
        const update = db.from("game_play_records").update({ photo_url: photoUrl }).eq("id", id);
        // 다른 탭에서 사진이 먼저 바뀌면 갱신을 건너뛰고 최신 목록에 다시 덧붙인다.
        const unchanged = record.photo_url == null ? update.is("photo_url", null) : update.eq("photo_url", record.photo_url);
        const { data, error } = await unchanged.select("id");
        if (error) return { error };
        if (data?.length) {
          if (record.user_id) window.checkAchievements?.('record', record.user_id, {});
          _emitRecordChanged();
          return { success: true };
        }
      }
      return { error: "photo_update_conflict" };
    } catch (error) {
      return { error };
    }
  }

  async function getGroupNames() {
    try {
      const { data, error } = await db
        .from("game_play_records")
        .select("group_name")
        .not("group_name", "is", null)
        .neq("group_name", "");
      if (error) console.error('[getGroupNames]', error);
      if (!data) return [];
      return [...new Set(data.map(r => r.group_name).filter(Boolean))].sort();
    } catch (err) { console.error('[getGroupNames]', err);
      return [];
    }
  }

  // 개별 이름 자동완성 표시 순서 — 원하는 순서로 편집
  const MEMBER_ORDER = ['호핀', '김기성', 'DK', '설애', '덕지', '죠르디'];

  // 콤보 문자열을 MEMBER_ORDER 기준으로 정규화 (자동완성 중복 제거용)
  function normalizeComboForAc(str) {
    const parts = str.split(',').map(n => n.trim()).filter(Boolean);
    return [
      ...MEMBER_ORDER.filter(n => parts.includes(n)),
      ...parts.filter(n => !MEMBER_ORDER.includes(n)),
    ].join(', ');
  }

  async function getPlayerNames() {
    try {
      const { data, error } = await db
        .from("game_play_records")
        .select("player_names")
        .not("player_names", "is", null)
        .neq("player_names", "");
      if (error) console.error('[getPlayerNames]', error);
      if (!data) return [];
      // 콤보: MEMBER_ORDER로 정규화 후 중복 제거 → 같은 멤버면 하나만 표시
      const combos = [...new Set(
        data.map(r => r.player_names.trim()).filter(Boolean).map(normalizeComboForAc)
      )];
      const rawIndividuals = [...new Set(
        data.flatMap(r => (r.player_names || "").split(",").map(n => n.trim()).filter(Boolean))
      )];
      // MEMBER_ORDER 기준 정렬, 목록에 없는 이름은 뒤에 추가
      const individuals = [
        ...MEMBER_ORDER.filter(n => rawIndividuals.includes(n)),
        ...rawIndividuals.filter(n => !MEMBER_ORDER.includes(n)),
      ];
      // 조합(전체) 먼저, 그 다음 개별 이름
      return [...new Set([...combos, ...individuals])];
    } catch (err) { console.error('[getPlayerNames]', err);
      return [];
    }
  }

  async function getAllPlayRecordsForHistory(limit = 500, groupName = null) {
    const query = () => {
      const records = db.from('game_play_records').select(playRecordHubColumns);
      return groupName === null ? records : records.eq('group_name', groupName);
    };
    if (limit === null) return (await fetchPlayRecordPages(query)).sort(comparePlayRecordsNewestFirst);

    try {
      const { data, error } = await query()
        .order("created_at", { ascending: false })
        .limit(limit);
      if (error) console.error('[getAllPlayRecordsForHistory]', error);
      return data || [];
    } catch (err) { console.error('[getAllPlayRecordsForHistory]', err);
      return [];
    }
  }

  async function getGamePlayCount(gameId) {
    try {
      const ids = Array.isArray(gameId) ? gameId.map(String) : [String(gameId)];
      const base = db.from("game_play_records").select("*", { count: "exact", head: true });
      const { count, error } = await (ids.length > 1 ? base.in("game_id", ids) : base.eq("game_id", ids[0]));
      if (error) console.error('[getGamePlayCount]', error);
      return count || 0;
    } catch (err) { console.error('[getGamePlayCount]', err);
      return 0;
    }
  }

  // ── 플레이 하이라이트 ────────────────────────────────────

  async function getPlayHighlights(gameId) {
    try {
      const ids = Array.isArray(gameId) ? gameId.map(String) : [String(gameId)];
      const base = db.from("play_highlights").select("highlight_text, created_at");
      const { data, error } = await (ids.length > 1 ? base.in("game_id", ids) : base.eq("game_id", ids[0]))
        .order("created_at", { ascending: false })
        .limit(3);
      if (error) console.error('[getPlayHighlights]', error);
      return data || [];
    } catch (err) { console.error('[getPlayHighlights]', err);
      return [];
    }
  }

  // ── 게임 코멘트 ─────────────────────────────────────────

  async function getPlayReviewsByGame(gameId, limit = 20) {
    if (!gameId) return [];
    try {
      const ids = Array.isArray(gameId) ? gameId.map(String) : [String(gameId)];
      const base = db.from('game_play_records')
        .select('id, nickname, user_id, review_text, played_at, created_at, group_name')
        .not('review_text', 'is', null)
        .neq('review_text', '')
        .order('created_at', { ascending: false })
        .limit(limit);
      const { data, error } = await (ids.length > 1 ? base.in('game_id', ids) : base.eq('game_id', ids[0]));
      if (error) console.error('[getPlayReviewsByGame]', error);
      return data || [];
    } catch (err) { console.error('[getPlayReviewsByGame]', err); return []; }
  }

  async function getGameComments(gameKey, limit = 10) {
    try {
      const keys = Array.isArray(gameKey) ? gameKey.map(String) : [String(gameKey)];
      const base = db
        .from("game_comments")
        .select("id, comment_text, nickname, user_id, record_id, created_at")
        .order("created_at", { ascending: false })
        .limit(limit);
      const { data, error } = await (keys.length > 1 ? base.in('game_key', keys) : base.eq('game_key', keys[0]));
      if (error) console.error('[getGameComments]', error);
      return data || [];
    } catch (err) { console.error('[getGameComments]', err);
      return [];
    }
  }

  // (014) 특정 플레이기록들에 매인 게임평 조회 — 기록 목록을 렌더링하기 전에 로드.
  async function getRecordComments(recordIds, { userId } = {}) {
    const ids = [...new Set((Array.isArray(recordIds) ? recordIds : [recordIds]).map(String).filter(Boolean))];
    if (!ids.length) return [];
    if (userId) {
      const comments = [];
      for (let offset = 0; offset < ids.length; offset += 100) {
        const { data, error } = await db.from('game_comments')
          .select('record_id')
          .in('record_id', ids.slice(offset, offset + 100))
          .eq('user_id', String(userId));
        if (error) throw error;
        comments.push(...(data || []));
      }
      return comments;
    }
    try {
      // 기록 목록 전체의 ID를 하나의 URL에 넣으면 조회 요청이 길어질 수 있다.
      const queries = [];
      for (let offset = 0; offset < ids.length; offset += 100) {
        queries.push(db.from('game_comments')
          .select('id, game_key, comment_text, nickname, user_id, record_id, created_at')
          .in('record_id', ids.slice(offset, offset + 100))
          .order('created_at', { ascending: true }));
      }
      const batches = await Promise.all(queries);
      const comments = batches.flatMap(({ data, error }) => {
        if (error) console.error('[getRecordComments]', error);
        return data || [];
      });
      return comments.sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || '')));
    } catch (err) { console.error('[getRecordComments]', err);
      return [];
    }
  }

  async function insertComment(gameKey, commentText, nickname, userId, recordId) {
    if (!gameKey || !commentText?.trim()) return { error: "invalid" };
    try {
      const { data, error } = await db
        .from("game_comments")
        .insert({
          game_key: gameKey,
          comment_text: commentText.trim(),
          nickname: nickname || null,
          user_id: userId || null,
          record_id: recordId || null,   // (014) 기록에 매인 게임평이면 그 기록 id
        })
        .select("id");
      if (error) return { error };
      if (userId) window.checkAchievements?.('review', String(userId));
      if (recordId) _emitRecordChanged();
      return { success: true, id: data?.[0]?.id };
    } catch (e) {
      return { error: e };
    }
  }

  async function deleteComment(id) {
    if (!id) return { error: "invalid" };
    try {
      const { data, error } = await db.from("game_comments").delete().eq("id", id).select("record_id");
      if (error) return { error };
      if (data?.some(row => row.record_id)) _emitRecordChanged();
      return { success: true };
    } catch (e) {
      return { error: e };
    }
  }

  async function updateComment(id, commentText) {
    if (!id || !commentText?.trim()) return { error: "invalid" };
    try {
      const { data, error } = await db
        .from("game_comments")
        .update({ comment_text: commentText.trim() })
        .eq("id", id)
        .select("record_id");
      if (error) return { error };
      if (data?.some(row => row.record_id)) _emitRecordChanged();
      return { success: true };
    } catch (e) {
      return { error: e };
    }
  }

  const GAME_STATUS_EVENT = 'cottage-game-status-changed';
  const gameStatusChannel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('cottage-game-status') : null;
  const reactionTables = { liked: 'game_likes', curious: 'game_curious' };
  const userGameStatusRequests = new Map();

  function dispatchGameStatusChange(detail) {
    if (detail.reason === 'record') {
      userGameStatusRequests.clear();
      if (fixedGamePreview) previewSnapshotUntil = 0;
    } else {
      userGameStatusRequests.delete(String(detail.userId));
    }
    window.dispatchEvent(new CustomEvent(GAME_STATUS_EVENT, { detail }));
    if (detail.userId !== String(window.getKakaoUser?.()?.id || '')) return;
    for (const [reaction, table] of Object.entries(reactionTables)) {
      const added = !!detail.state?.[reaction];
      if (added === !!detail.before?.[reaction]) continue;
      window.dispatchEvent(new CustomEvent('cottage-likes-changed', {
        detail: { table, gameId: detail.gameId, customName: detail.customName, added },
      }));
    }
  }

  gameStatusChannel?.addEventListener('message', ({ data }) => {
    if (data?.reason === 'record' || data?.reason === 'reaction') dispatchGameStatusChange(data);
  });

  function emitGameStatusChange(detail) {
    dispatchGameStatusChange(detail);
    gameStatusChannel?.postMessage(detail);
  }

  // The fixed preview can run before the shared schema ships. Its edits stay in this browser.
  const fixedGamePreview = location.hostname === 'cottage-board-site-git-cloud-preview-hoppinns-projects.vercel.app';
  const previewMarksKey = 'cottage_preview_game_status_v1';
  let previewStatusMode = false;
  let previewSnapshot;
  let previewSnapshotUntil = 0;

  const previewName = value => String(value ?? '').trim().normalize('NFC').toLowerCase();

  function previewGameReference(gameId, customName) {
    const raw = String(gameId || customName || '').trim();
    const key = previewName(raw);
    const catalogue = window.gameData || {};
    let slug = gameId && Object.hasOwn(catalogue, gameId) ? String(gameId) : null;
    if (!slug) {
      const matches = Object.entries(catalogue).filter(([, game]) => (gameId && String(game.bgg?.id) === raw)
        || Object.values(game.title || {}).some(value => previewName(value) === key));
      if (matches.length === 1) slug = matches[0][0];
    }
    return { game_key: slug ? `id:${slug}` : `${gameId && /^\d+$/.test(raw) ? 'raw' : 'name'}:${key}`,
      game_id: slug, custom_name: slug ? null : raw };
  }

  function readPreviewMarks() {
    const stored = JSON.parse(localStorage.getItem(previewMarksKey) || '[]');
    return Array.isArray(stored) ? stored : [];
  }

  function getPreviewSnapshot() {
    if (previewSnapshot && Date.now() < previewSnapshotUntil) return previewSnapshot;
    previewSnapshotUntil = Date.now() + 30000;
    previewSnapshot = Promise.all([
      db.from('game_likes').select('user_id,game_id,custom_name,created_at'),
      db.from('game_curious').select('user_id,game_id,custom_name,created_at'),
      db.from('game_play_records').select('user_id,game_id,nickname,player_names,played_at,created_at'),
      db.from('profiles').select('user_id,nickname,real_name'),
      db.from('member_intros').select('user_id,nickname'),
    ]).then(results => {
      for (const result of results) if (result.error) throw result.error;
      const [liked, curious, records, profiles, intros] = results.map(result => result.data || []);
      const nicknames = new Map(profiles.map(profile => [String(profile.user_id), profile.nickname]));
      const identities = new Map();
      for (const profile of [...profiles, ...intros]) {
        for (const name of [profile.nickname, profile.real_name]) {
          const key = _normalizeNickname(name);
          if (!key || !profile.user_id) continue;
          if (!identities.has(key)) identities.set(key, new Set());
          identities.get(key).add(String(profile.user_id));
        }
      }
      const memberId = name => {
        const ids = identities.get(_normalizeNickname(name));
        return ids?.size === 1 ? [...ids][0] : null;
      };
      const entries = new Map();
      const refs = new Map();
      const add = (entry, userId, kind, date) => {
        if (!userId || (!entry.game_id && !entry.custom_name)) return;
        const source = JSON.stringify([entry.game_id, entry.custom_name]);
        if (!refs.has(source)) refs.set(source, previewGameReference(entry.game_id, entry.custom_name));
        const ref = refs.get(source);
        const id = JSON.stringify([String(userId), ref.game_key]);
        if (!entries.has(id)) entries.set(id, { ...ref, user_id: String(userId), nickname: nicknames.get(String(userId)) });
        const row = entries.get(id);
        row[kind] = true;
        if (kind === 'has_record') row.record_game_id = entry.game_id;
        if (kind !== 'curious' && date && (!row.played_at || date > row.played_at)) row.played_at = date;
      };
      for (const item of liked) add(item, item.user_id, 'liked', item.created_at);
      for (const item of curious) add(item, item.user_id, 'curious', item.created_at);
      for (const item of records) {
        const ids = new Set([item.user_id || memberId(item.nickname)]);
        for (const token of _splitPlayerNames(item.player_names)) {
          if (item.user_id && _normalizeNickname(item.nickname) === _normalizeNickname(token)) continue;
          ids.add(memberId(token));
        }
        for (const id of ids) add(item, id, 'has_record', item.played_at || item.created_at);
      }
      return { entries, nicknames };
    }).catch(error => { previewSnapshotUntil = 0; throw error; });
    return previewSnapshot;
  }

  async function readPreviewGameStatus(params) {
    const { entries, nicknames } = await getPreviewSnapshot();
    const byPair = new Map(entries);
    for (const override of readPreviewMarks()) {
      const key = JSON.stringify([override.user_id, override.game_key]);
      byPair.set(key, { nickname: nicknames.get(override.user_id), ...override, has_record: !!entries.get(key)?.has_record });
    }
    const key = params.p_raw_game ? previewGameReference(params.p_raw_game).game_key : null;
    return [...byPair.values()].filter(row => key ? row.game_key === key : row.user_id === params.p_user_id)
      .map(row => {
        const played = !!(row.marked || row.liked || row.has_record);
        return { ...row, played, liked: !!row.liked, curious: !played && !!row.curious };
      });
  }

  async function setPreviewGameStatus(userId, gameId, customName, reaction, enabled) {
    if (!['liked', 'curious', 'played'].includes(reaction) || typeof enabled !== 'boolean') return { error: 'invalid' };
    const ref = previewGameReference(gameId, customName);
    const before = (await readPreviewGameStatus({ p_user_id: userId })).find(row => row.game_key === ref.game_key) || null;
    if (before?.has_record && ((reaction === 'played' && !enabled) || (reaction === 'curious' && enabled))) return { error: 'play_record' };
    const state = { ...ref, user_id: userId, marked: !!(before?.marked || before?.liked), liked: !!before?.liked, curious: !!before?.curious,
      played_at: before?.played_at || null, [reaction]: enabled };
    if (enabled && (reaction === 'played' || reaction === 'liked')) {
      state.marked = true;
      state.curious = false;
      state.played_at = new Date().toISOString();
    }
    if (reaction === 'played' && !enabled) { state.liked = false; state.marked = false; }
    if (reaction === 'curious' && enabled) { state.liked = false; state.marked = false; }
    state.played = !!(state.marked || state.liked || before?.has_record);
    const overrides = readPreviewMarks().filter(row => row.user_id !== userId || row.game_key !== ref.game_key);
    localStorage.setItem(previewMarksKey, JSON.stringify([...overrides, state]));
    const result = { gameId: ref.game_id, customName: ref.custom_name, before, state, success: true, previewOnly: true };
    emitGameStatusChange({ ...result, reason: 'reaction', userId });
    return result;
  }

  async function readGameStatus(params) {
    const retryDelays = params.p_user_id ? [300, 900] : [];
    for (let attempt = 0; ; attempt++) {
      if (previewStatusMode) return readPreviewGameStatus(params);
      const { data, error, status } = await db.rpc('get_game_status', params);
      if (!error) return data || [];
      if (fixedGamePreview && ['PGRST202', '42883'].includes(error.code)) {
        previewStatusMode = true;
        return readPreviewGameStatus(params);
      }
      const transient = status === 0 || status === 408 || status === 429 || status >= 500;
      const delay = retryDelays[attempt];
      if (!transient || delay === undefined) throw error;
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }

  function getUserGameStatuses(userId) {
    if (!userId) return Promise.resolve([]);
    const id = String(userId);
    const pending = userGameStatusRequests.get(id);
    if (pending) return pending;
    const request = readGameStatus({ p_user_id: id }).finally(() => {
      if (userGameStatusRequests.get(id) === request) userGameStatusRequests.delete(id);
    });
    userGameStatusRequests.set(id, request);
    return request;
  }

  function getGameStatuses(gameId) {
    return gameId ? readGameStatus({ p_raw_game: String(gameId) }) : Promise.resolve([]);
  }

  async function getMyGameStatus(gameId, userId) {
    if (!userId) return null;
    const rows = await getGameStatuses(gameId);
    return rows.find(row => row.user_id === String(userId)) || null;
  }

  async function setMyGameStatus(userId, gameId, customName, reaction, enabled) {
    if (!userId || (!gameId && !customName)) return { error: 'invalid' };
    try {
      if (previewStatusMode) return await setPreviewGameStatus(String(userId), gameId, customName, reaction, enabled);
      const intent = { userId: String(userId), gameId: gameId ? String(gameId) : null,
        customName: customName || null, reaction, enabled };
      const response = await fetch('/api/game-status', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'set', ...intent }),
        signal: AbortSignal.timeout(16000),
      });
      const result = await response.json();
      const error = result.error || 'unavailable';
      if (!response.ok || result.error) return error === 'login_required' ? { error, intent } : { error };
      emitGameStatusChange({ ...result, reason: 'reaction', userId: String(userId) });
      return { ...result, success: true };
    } catch (error) {
      console.error('[setMyGameStatus]', error);
      return { error: 'unavailable' };
    }
  }

  function showGameStatusError(result, showMessage = window.alert, startLogin) {
    const error = typeof result === 'string' ? result : result?.error;
    if (error === 'login_required') {
      if (!window.confirm('해봤어요가 추가되어 카카오 로그인 확인이 한 번 필요해요. 확인을 누르고 돌아오면 방금 선택한 상태가 자동으로 저장돼요.')) return;
      if (startLogin) { startLogin(result?.intent); return; }
      let loginWindow = window;
      try {
        if (window.top.location.origin === location.origin && window.top.kakaoLogin) loginWindow = window.top;
      } catch { /* Same-origin login remains available in the current window. */ }
      loginWindow.kakaoLogin?.({ gameStatusIntent: result?.intent });
      return;
    }
    showMessage(error === 'play_record' ? '플레이 기록이 있어 해봤어요가 유지돼요.' : '게임 상태를 저장하지 못했어요. 다시 시도해주세요.');
  }

  async function toggleReaction(gameId, userId, reaction) {
    try {
      const previous = await getMyGameStatus(gameId, userId);
      const result = await setMyGameStatus(userId, gameId, null, reaction, !previous?.[reaction]);
      return result.error ? result : { ...result, [reaction]: !!result.state?.[reaction] };
    } catch (error) {
      console.error('[toggleReaction]', error);
      return { error: 'unavailable' };
    }
  }

  function toggleGameLike(gameId, userId) { return toggleReaction(gameId, userId, 'liked'); }
  function toggleGameCurious(gameId, userId) { return toggleReaction(gameId, userId, 'curious'); }

  function readReaction(fn, fallback) {
    return fn().catch(error => { console.error('[readReaction]', error); return fallback; });
  }
  function getGameLikeCount(gameId) { return readReaction(async () => (await getGameStatuses(gameId)).filter(row => row.liked).length, 0); }
  function getGameCuriousCount(gameId) { return readReaction(async () => (await getGameStatuses(gameId)).filter(row => row.curious).length, 0); }
  function hasUserLiked(gameId, userId) { return readReaction(async () => !!(await getMyGameStatus(gameId, userId))?.liked, false); }
  function hasUserCurious(gameId, userId) { return readReaction(async () => !!(await getMyGameStatus(gameId, userId))?.curious, false); }
  function getReactionMembers(gameId, reaction, limit) {
    return readReaction(async () => (await getGameStatuses(gameId)).filter(row => row[reaction]).slice(0, limit)
      .map(({ user_id, nickname, photo_url, rep_achievement_id }) => ({ user_id, nickname, photo_url, rep_achievement_id })), []);
  }
  function getGameLikers(gameId, limit = 6) { return getReactionMembers(gameId, 'liked', limit); }
  function getGameCuriousUsers(gameId, limit = 6) { return getReactionMembers(gameId, 'curious', limit); }

  function preferenceRows(rows, reaction) {
    return rows.filter(row => row[reaction]).map(({ game_id, custom_name }) => ({ game_id, custom_name }));
  }
  async function getUserLikedGames(userId) { return (await getUserLikedGamesAll(userId)).map(row => row.game_id); }
  async function getUserCuriousGames(userId) { return (await getUserCuriousGamesAll(userId)).map(row => row.game_id); }
  function getUserLikedGamesAll(userId) { return readReaction(async () => preferenceRows(await getUserGameStatuses(userId), 'liked'), []); }
  function getUserCuriousGamesAll(userId) { return readReaction(async () => preferenceRows(await getUserGameStatuses(userId), 'curious'), []); }

  function addGamePref(userId, gameId, customName, table) {
    const reaction = Object.keys(reactionTables).find(key => reactionTables[key] === table);
    return setMyGameStatus(userId, gameId, customName, reaction, true);
  }

  function removeGamePref(userId, gameId, customName, table) {
    const reaction = Object.keys(reactionTables).find(key => reactionTables[key] === table);
    return setMyGameStatus(userId, gameId, customName, reaction, false);
  }

  async function getCustomPrefSuggestions() {
    try {
      const [l, c] = await Promise.all([
        db.from('game_likes').select('custom_name').not('custom_name', 'is', null),
        db.from('game_curious').select('custom_name').not('custom_name', 'is', null),
      ]);
      // Promise.all + 비구조분해 결과라 2단계 codemod가 지나친 자리 — 쿼리 오류가 조용히 빈 값이 됨
      if (l.error) console.error('[getCustomPrefSuggestions:game_likes]', l.error);
      if (c.error) console.error('[getCustomPrefSuggestions:game_curious]', c.error);
      const names = new Set([...(l.data || []), ...(c.data || [])].map(r => r.custom_name).filter(Boolean));
      return [...names].sort();
    } catch (err) { console.error('[getCustomPrefSuggestions]', err); return []; }
  }

  // profiles.bio는 "한줄소개" SSOT다. 취향보드(taste board)와 자기소개(member_intros)
  // 양쪽이 이 함수로 동일 컬럼을 읽고/쓴다 — 한쪽에서 수정하면 다른 쪽에도 즉시 반영된다.
  async function updateUserBio(userId, bio) {
    if (!userId) return { error: 'invalid' };
    try {
      const { error } = await db.from('profiles').update({ bio: bio || null }).eq('user_id', userId);
      return error ? { error } : { success: true };
    } catch (e) { return { error: e }; }
  }

  // ── 모임 보드 / 회원 자기소개 공유 프로필 ──────────────────
  // member_intros: 유저당 1행(UNIQUE user_id) — 활동지역/참여시간/이동범위/모임스타일
  // profiles.bio: 한줄소개 SSOT (updateUserBio 재사용, 취향보드와 공유)
  // meeting_game_prefs: list_type으로 "이번에 하고 싶은 게임" / "룰 설명 가능한 게임" 구분

  async function getMeetingGamePrefs(userId, listType) {
    if (!userId) return [];
    try {
      const { data, error } = await db.from('meeting_game_prefs')
        .select('id, game_id, custom_name')
        .eq('user_id', userId)
        .eq('list_type', listType);
      if (error) console.error('[getMeetingGamePrefs]', error);
      return data || [];
    } catch (err) { console.error('[getMeetingGamePrefs]', err); return []; }
  }

  async function addMeetingGamePref(userId, listType, gameId, customName) {
    if (!userId || (!gameId && !customName)) return { error: 'invalid' };
    try {
      const row = { user_id: userId, list_type: listType };
      if (gameId) row.game_id = gameId;
      if (customName) row.custom_name = customName;
      const { error } = await db.from('meeting_game_prefs').insert(row);
      return error ? { error } : { success: true };
    } catch (e) { return { error: e }; }
  }

  async function removeMeetingGamePref(userId, listType, gameId, customName) {
    if (!userId) return { error: 'invalid' };
    try {
      let q = db.from('meeting_game_prefs').delete().eq('user_id', userId).eq('list_type', listType);
      if (gameId) q = q.eq('game_id', gameId);
      else if (customName) q = q.eq('custom_name', customName).is('game_id', null);
      const { error } = await q;
      return error ? { error } : { success: true };
    } catch (e) { return { error: e }; }
  }

  const MEMBER_INTRO_DAY_CODES = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
  const MEMBER_INTRO_DAY_LABELS = { mon:'월', tue:'화', wed:'수', thu:'목', fri:'금', sat:'토', sun:'일' };

  function formatMemberIntroDays(values) {
    const selected = new Set((values || []).map(value => String(value)));
    const days = MEMBER_INTRO_DAY_CODES.filter(code => selected.has(code));
    const hasHoliday = selected.has('holiday');
    let dayLabel = '';
    if (days.length === 7) dayLabel = '매일';
    else if (days.join(',') === 'mon,tue,wed,thu,fri') dayLabel = '평일';
    else if (days.join(',') === 'sat,sun') dayLabel = '주말';
    else {
      const labels = [];
      for (let index = 0; index < days.length;) {
        let end = index;
        while (end + 1 < days.length && MEMBER_INTRO_DAY_CODES.indexOf(days[end + 1]) === MEMBER_INTRO_DAY_CODES.indexOf(days[end]) + 1) end += 1;
        labels.push(index === end ? MEMBER_INTRO_DAY_LABELS[days[index]] : `${MEMBER_INTRO_DAY_LABELS[days[index]]}~${MEMBER_INTRO_DAY_LABELS[days[end]]}`);
        index = end + 1;
      }
      dayLabel = labels.join('·');
    }
    const labels = [dayLabel];
    if (hasHoliday && days.length !== 7) labels.push('공휴일');
    return labels.filter(Boolean).join('·');
  }

  function formatMemberIntroAvailability(days, times) {
    const scheduleFlexible = (days || []).some(value => String(value) === 'flexible');
    const timeLabel = formatMemberIntroTimes(times);
    const compactTimeLabel = scheduleFlexible ? timeLabel.replace('시간대 유동적', '시간대') : timeLabel;
    const timeAndSchedule = scheduleFlexible && compactTimeLabel
      ? `${compactTimeLabel}·일정 유동적`
      : (scheduleFlexible ? '일정 유동적' : compactTimeLabel);
    return [formatMemberIntroDays(days), timeAndSchedule].filter(Boolean).join(' · ');
  }

  const MEMBER_INTRO_LEGACY_TIME_RANGES = {
    morning: [12, 24],
    afternoon: [24, 36],
    evening: [36, 48],
    late_night: [0, 12],
  };

  function memberIntroSlotCode(index) {
    const minutes = (index % 48) * 30;
    return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${minutes % 60 ? '30' : '00'}`;
  }

  // 과거 오전/오후/저녁/심야 값을 30분 슬롯으로 읽되 DB 행을 일괄 변경하지 않는다.
  function normalizeMemberIntroTimes(values) {
    const slots = new Set();
    let flexible = false;
    (values || []).forEach(value => {
      if (value === 'flexible') { flexible = true; return; }
      const legacy = MEMBER_INTRO_LEGACY_TIME_RANGES[value];
      if (legacy) {
        for (let i = legacy[0]; i < legacy[1]; i++) slots.add(memberIntroSlotCode(i));
        return;
      }
      if (/^([01][0-9]|2[0-3]):(00|30)$/.test(value)) slots.add(value);
    });
    const ordered = [...slots].sort((a, b) => a.localeCompare(b));
    if (flexible) ordered.push('flexible');
    return ordered;
  }

  function formatMemberIntroTimePoint(slotIndex, allow24 = false) {
    if (allow24 && slotIndex === 48) return '24시';
    const minutes = (slotIndex % 48) * 30;
    const hour = String(Math.floor(minutes / 60)).padStart(2, '0');
    return minutes % 60 ? `${hour}시30분` : `${hour}시`;
  }

  // 0시 경계에서 이어진 슬롯도 한 범위로 합쳐 22시30분~01시처럼 표시한다.
  function formatMemberIntroTimes(values) {
    const normalized = normalizeMemberIntroTimes(values);
    const flexible = normalized.includes('flexible');
    const selected = new Set(normalized.filter(value => value !== 'flexible').map(value => {
      const [hour, minute] = value.split(':').map(Number);
      return hour * 2 + (minute === 30 ? 1 : 0);
    }));
    const ranges = [];
    let start = null;
    for (let i = 0; i <= 48; i++) {
      const on = i < 48 && selected.has(i);
      if (on && start == null) start = i;
      if (!on && start != null) { ranges.push({ start, end:i, wraps:false }); start = null; }
    }
    if (ranges.length > 1 && ranges[0].start === 0 && ranges[ranges.length - 1].end === 48) {
      const first = ranges.shift();
      const last = ranges.pop();
      ranges.push({ start:last.start, end:first.end, wraps:true });
    }
    const labels = ranges.map(range => {
      const end = range.wraps ? range.end : range.end;
      return `${formatMemberIntroTimePoint(range.start)}~${formatMemberIntroTimePoint(end, !range.wraps)}`;
    });
    if (flexible) labels.push('시간대 유동적');
    return labels.join(' · ');
  }

  // 본인 모임 보드 / 자기소개 편집용 — profiles.bio + member_intros + game_likes/game_curious + can_explain_rules 통합 조회
  // want_this_time은 game_likes 미러링으로 전환 후 읽기 중단 (db-schema.md UNUSED 참조)
  async function getMeetingProfile(userId) {
    if (!userId) return null;
    try {
      const [profileRes, introRes, statuses, ruleGames] = await Promise.all([
        db.from('profiles').select('bio').eq('user_id', userId).maybeSingle(),
        db.from('member_intros').select('*').eq('user_id', userId).maybeSingle(),
        getUserGameStatuses(userId),
        getMeetingGamePrefs(userId, 'can_explain_rules'),
      ]);
      // Promise.all + 비구조분해 결과라 2단계 codemod가 지나친 자리 — 쿼리 오류가 조용히 빈 값이 됨
      if (profileRes.error) console.error('[getMeetingProfile:profiles]', profileRes.error);
      if (introRes.error) console.error('[getMeetingProfile:member_intros]', introRes.error);
      const intro = introRes.data || {};
      return {
        bio: profileRes.data?.bio || '',
        nickname: intro.nickname || '',
        location: intro.location || '',
        available: intro.available || '',
        travelRange: intro.travel_range || '',
        meetingStyle: intro.meeting_style || [],
        favoriteGames: intro.favorite_games || '',
        cardColor: intro.card_color || '',
        companionTypes: intro.companion_types || [],
        averagePlayFrequency: intro.average_play_frequency,
        possibleFrequencyMin: intro.possible_frequency_min,
        possibleFrequencyMax: intro.possible_frequency_max,
        desiredFrequencyMin: intro.desired_frequency_min,
        desiredFrequencyMax: intro.desired_frequency_max,
        usualPlayDays: intro.usual_play_days || [],
        usualPlayTimes: intro.usual_play_times || [],
        availableDays: intro.available_days || [],
        availableTimes: intro.available_times || [],
        preferredGameTypes: intro.preferred_game_types || [],
        gameTypeRange: intro.game_type_range || [],
        avoidGameTypes: intro.avoid_game_types || [],
        preferredGameDepths: intro.preferred_game_depths || [],
        gameDepthRange: intro.game_depth_range || [],
        avoidGameDepths: intro.avoid_game_depths || [],
        joinSources: intro.join_sources || [],
        clocktowerPreference: intro.clocktower_preference || '',
        expectation: intro.expectation || '',
        questionnaireCompletedAt: intro.questionnaire_completed_at || null,
        likedGames: preferenceRows(statuses, 'liked'),
        curiousGames: preferenceRows(statuses, 'curious'),
        playedGames: statuses.filter(row => row.played),
        ruleGames,
      };
    } catch (err) { console.error('[getMeetingProfile]', err); return null; }
  }

  async function getProfileHardestGames(userId) {
    if (!userId) return [];
    try {
      const { data, error } = await db.from('profile_hardest_games')
        .select('id, game_id, custom_name, sort_order')
        .eq('user_id', String(userId))
        .order('sort_order');
      if (error) console.error('[getProfileHardestGames]', error);
      return data || [];
    } catch (err) { console.error('[getProfileHardestGames]', err); return []; }
  }

  // 프로필 보드 전용 통합 읽기. 게임 취향 3단 값은 getMeetingProfile의 member_intros 정본을
  // 그대로 유지하고, 프로필 보드 전용 경험만 합친다.
  async function getProfileBoardData(userId) {
    if (!userId) return null;
    try {
      const [base, hardestGames] = await Promise.all([
        getMeetingProfile(userId),
        getProfileHardestGames(userId),
      ]);
      if (!base) return null;
      return {
        ...base,
        hardestGames,
      };
    } catch (err) { console.error('[getProfileBoardData]', err); return null; }
  }

  async function replaceProfileHardestGames(userId, games) {
    if (!userId || !Array.isArray(games) || games.length > 2) return { error: 'invalid' };
    const normalized = [];
    const seen = new Set();
    for (const game of games) {
      const gameId = String(game?.gameId ?? game?.game_id ?? '').trim();
      const customName = String(game?.customName ?? game?.custom_name ?? '').trim();
      if ((!gameId && !customName) || (gameId && customName) || gameId.length > 100 || customName.length > 100) {
        return { error: 'invalid' };
      }
      const key = gameId ? `id:${gameId}` : `custom:${customName.toLocaleLowerCase('ko-KR')}`;
      if (seen.has(key)) return { error: 'duplicate' };
      seen.add(key);
      normalized.push({ game_id: gameId || null, custom_name: customName || null });
    }
    try {
      const { data, error } = await db.rpc('replace_profile_hardest_games', {
        p_user_id: String(userId),
        p_games: normalized,
      });
      return error ? { error } : { success: true, games: data || [] };
    } catch (e) { return { error: e }; }
  }

  // member_intros upsert — 유저당 1행(UNIQUE user_id), 자기소개/모임보드 양쪽에서 호출
  async function upsertMeetingIntro(userId, fields) {
    if (!userId) return { error: 'invalid' };
    try {
      const row = { user_id: userId, ...fields };
      const { error } = await db.from('member_intros').upsert(row, { onConflict: 'user_id' });
      return error ? { error } : { success: true };
    } catch (e) { return { error: e }; }
  }

  // 필수 자기소개 전체 저장 + 최초 1회 음료교환권 지급.
  // DB RPC가 두 작업을 한 트랜잭션으로 묶고 intro_complete partial unique로 중복 지급을 막는다.
  async function submitMemberIntro(userId, answers) {
    if (!userId || !answers) return { error: 'invalid' };
    try {
      const { data, error } = await db.rpc('submit_member_intro', {
        p_user_id: String(userId),
        p_nickname: answers.nickname,
        p_location: answers.location || '',
        p_join_sources: answers.joinSources,
        p_companion_types: answers.companionTypes,
        p_average_play_frequency: answers.averagePlayFrequency,
        p_possible_frequency_min: answers.possibleFrequencyMin,
        p_possible_frequency_max: answers.possibleFrequencyMax,
        p_desired_frequency_min: answers.desiredFrequencyMin,
        p_desired_frequency_max: answers.desiredFrequencyMax,
        p_usual_play_days: answers.usualPlayDays,
        p_usual_play_times: answers.usualPlayTimes,
        p_available_days: answers.availableDays,
        p_available_times: answers.availableTimes,
        p_preferred_game_types: answers.preferredGameTypes,
        p_game_type_range: answers.gameTypeRange,
        p_avoid_game_types: answers.avoidGameTypes,
        p_preferred_game_depths: answers.preferredGameDepths,
        p_game_depth_range: answers.gameDepthRange,
        p_avoid_game_depths: answers.avoidGameDepths,
        p_clocktower_preference: answers.clocktowerPreference,
        p_expectation: answers.expectation,
        p_hardest_games: answers.hardestGames || [],
      });
      if (error) {
        console.error('[submitMemberIntro]', error);
        return { error };
      }
      const row = data?.[0] || {};
      return { success: true, id: row.intro_id || null, voucherGranted: !!row.voucher_granted };
    } catch (e) {
      console.error('[submitMemberIntro]', e);
      return { error: e };
    }
  }

  async function isMemberIntroHolidaySupported() {
    try {
      const { data, error } = await db.rpc('member_intro_holiday_supported');
      if (error) return false;
      return data === true;
    } catch (e) { return false; }
  }

  async function getAllBioTagSuggestions() {
    try {
      const { data, error } = await db.from('profiles').select('bio').not('bio', 'is', null);
      if (error) console.error('[getAllBioTagSuggestions]', error);
      const allTags = (data || []).flatMap(r => (r.bio || '').split(',').map(t => t.trim()).filter(Boolean));
      return [...new Set(allTags)].sort();
    } catch (err) { console.error('[getAllBioTagSuggestions]', err); return []; }
  }

  // ── 방문자 통계 ─────────────────────────────────────

  async function getVisitorStats() {
    try {
      const kstNow = new Date(Date.now() + 9 * 3600000);
      const todayKst = kstNow.toISOString().slice(0, 10);
      const todayStart = new Date(todayKst + 'T00:00:00+09:00').toISOString();
      const todayEnd   = new Date(todayKst + 'T23:59:59+09:00').toISOString();
      const [totalRes, todayRes] = await Promise.all([
        db.from('page_views').select('id', { count: 'exact', head: true }).eq('page', '__visitor__'),
        db.from('page_views').select('id', { count: 'exact', head: true })
          .eq('page', '__visitor__').gte('created_at', todayStart).lte('created_at', todayEnd),
      ]);
      // Promise.all + 비구조분해 결과라 2단계 codemod가 지나친 자리 — 쿼리 오류가 조용히 빈 값이 됨
      if (totalRes.error) console.error('[getVisitorStats:page_views total]', totalRes.error);
      if (todayRes.error) console.error('[getVisitorStats:page_views today]', todayRes.error);
      return { total: totalRes.count || 0, today: todayRes.count || 0 };
    } catch (err) { console.error('[getVisitorStats]', err);
      return null;
    }
  }

  // ── 자동 페이지 뷰 트래킹 ──────────────────────────────

  document.addEventListener("DOMContentLoaded", function () {
    // 이 블록 전체가 "방문" 기록이다 — 게이트는 여기 하나뿐이어야 한다.
    // (로컬·관리자 제외 + iframe은 부모 페이지의 구성요소지 별도 방문이 아님, #24)
    if (_shouldSkipSessionTracking()) return;
    // 유입 경로 캡처 — 날짜+source+page 기준 1회 dedup, 채널별 페이지 이동 각각 기록
    const kstDate = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
    const visitedKey = "cottage_visited_" + kstDate;
    const page =
      location.pathname.split("/").filter(Boolean).pop()?.replace(".html", "") ||
      "index";
    const referrer = (() => {
      const utm = new URLSearchParams(location.search).get('utm_source');
      if (utm) return utm;
      if (!document.referrer) return null;
      try {
        const u = new URL(document.referrer);
        return u.hostname !== location.hostname ? u.hostname : null;
      } catch (err) { console.error('[getVisitorStats]', err); return null; }
    })();
    // 외부 유입 감지 시 당일 소스 갱신 (last-touch 모델 — 채널 효과 측정 목적)
    const origSrcKey = `cottage_orig_src_${kstDate}`;
    if (referrer) localStorage.setItem(origSrcKey, referrer);
    // 유효 소스: 현재 외부 > 당일 마지막 외부 유입 > 'direct'
    const effectiveSource = referrer || localStorage.getItem(origSrcKey) || 'direct';
    const visitedSourceKey = `cottage_pv_${kstDate}_${effectiveSource}_${page}`;
    if (!localStorage.getItem(visitedSourceKey)) {
      localStorage.setItem(visitedSourceKey, "1");
      // 하루 첫 방문: 방문자 카운트용 마커 삽입 (getVisitorStats는 이것만 카운트)
      if (!localStorage.getItem(visitedKey)) {
        localStorage.setItem(visitedKey, "1");
        trackPageView('__visitor__', effectiveSource === 'direct' ? null : effectiveSource, {
          is_bot: _isBotUA(),
          user_id: _currentVisitorUserId(),
          session_key: getSessionKey(),
        });
      }
      trackPageView(page, effectiveSource === 'direct' ? null : effectiveSource);
    }
    // 비로그인 방문자 추적 — cottage-auth-changed로 로그인 확인 후 결정
    // kakao-auth.js가 로그인 처리 시 startSession → _stopAnonHeartbeat 호출
    // 이벤트가 없으면 (비로그인) anon heartbeat 유지
    window.addEventListener('cottage-auth-changed', function(e) {
      if (!e.detail?.user) _startAnonHeartbeat(); // 비로그인 확정
    }, { once: true });
    // 이벤트가 500ms 내 오지 않으면 비로그인으로 간주 (kakao-auth.js 미로드 페이지 등)
    setTimeout(() => { if (!_sessionUserId) _startAnonHeartbeat(); }, 500);
  });

  // ── 밴 상태 ──────────────────────────────────────────────
  let _isBanned = false;
  function isUserBanned() { return _isBanned; }

  // ── 체류 시간 누적 ──────────────────────────────────────
  let _sessionStart = Date.now();
  let _sessionUserId = null;
  // 페이지 최초 진입 시점의 referrer 캡처 (이후 navigate하면 URL이 바뀌므로 여기서만 읽음)
  const _sessionReferrer = (() => {
    if (typeof location === 'undefined') return null;
    const utm = new URLSearchParams(location.search).get('utm_source');
    if (utm) return utm;
    if (typeof document !== 'undefined' && document.referrer) {
      try {
        const u = new URL(document.referrer);
        if (u.hostname !== location.hostname) return u.hostname;
      } catch (err) { console.error('[isUserBanned]', err);}
    }
    // 내부 이동 시 당일 마지막 외부 유입 소스로 귀속
    const kstDate = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
    return localStorage.getItem(`cottage_orig_src_${kstDate}`) || null;
  })();
  // page_sessions.referrer에 들어갈 값의 **단일 규칙**(#28, 2026-07-21). script-nav.js의 PAGE
  // SESSION TRACKER도 같은 테이블에 쓰는데, 예전엔 자체 규칙으로 **referrer 페이지의 내부 라벨**
  // (`메인`·`/pages/info/guide.html`)을 넣었다 → 읽는 쪽 categorizeRef가 전부 null로 떨궈
  // 11,825행 중 8,382행이 「직접 방문」으로 접혔고 채널별 체류시간이 통째로 과소집계됐다.
  // #14(page 컬럼)와 똑같이 **두 쓰는 경로가 규칙 하나를 공유**하는 것으로 해결한다.
  // ⚠️ 전 페이지에서 supabase-client.js가 script-nav.js보다 먼저 로드된다(14개 전수 확인).
  window.COTTAGE_SESSION_REF = _sessionReferrer;

  // ── heartbeat: 1분 주기, 로그인+탭 활성 상태에서 이용시간 누적 반영 ──
  let _heartbeatTimer = null;
  function _ensureHeartbeat() {
    if (_heartbeatTimer) return;
    _heartbeatTimer = setInterval(async () => {
      if (!_sessionUserId || document.hidden) return;
      await _syncTimeToDBNow(_sessionUserId);
    }, 60 * 1000);
  }

  function _flushTime(userId) {
    if (!userId) return;
    // 🚨 여기가 중복 계상의 뿌리다(#24) — _cottageSess는 localStorage 공유라
    //    iframe이 자기 경과시간을 여기 더하면 최상위 프레임이 그걸 함께 전송한다.
    //    최상위 프레임만 누적하게 막으면 프레임 수와 무관하게 실시간 1배가 된다.
    if (_isEmbeddedFrame()) return;
    const elapsed = Math.floor((Date.now() - _sessionStart) / 1000);
    if (elapsed <= 0) return;
    const s = window._cottageSess.get(userId);
    s.timeSec = (s.timeSec || 0) + elapsed;
    window._cottageSess.set(userId, s);
    _sessionStart = Date.now();
    window._cottageSessionStart = _sessionStart;
  }

  function _popAccumulatedSecs(userId) {
    return window._cottageSess.get(userId).timeSec || 0;
  }

  // 당일 누적 시간을 즉시 DB에 반영 — visibilitychange/heartbeat에서 호출.
  // 🚨 page_sessions는 여기서 더 이상 안 쓴다(2026-08-18) — writer는 script-nav.js
  //    하나로 통일했다(PLAN_active_view_tracking.md 승인조건). 예전엔 이 함수도
  //    visibilitychange에서 page_sessions에 동시에 insert해서 한 방문이 2행 되는
  //    사고(발견 ⑧)가 있었다 — 이 함수는 이제 profiles.today_seconds/total_minutes
  //    누적만 책임진다.
  async function _syncTimeToDBNow(userId) {
    if (!userId) return;
    if (_shouldSkipSessionTracking()) return;
    _flushTime(userId); // 현재 세션 시간을 localStorage에 먼저 저장
    const secs = _popAccumulatedSecs(userId);
    if (secs <= 0) return;
    try {
      const todayStr = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10); // KST
      // 원자적 증가(마이그레이션 012). 예전엔 select → 계산 → update라 탭이 겹치면
      // 나중 write가 앞 증가분을 덮어 조용히 사라졌다(#22 — 동시성 2에서 33% 손실 실측).
      // ⚠️ 실패 시 timeSec을 **리셋하지 않고** 반환한다 → 누적분이 localStorage에 남아
      //    다음 heartbeat에서 다시 시도된다. 012 미적용 상태로 배포돼도 시간이 유실되지 않는다.
      const { data, error } = await db.rpc('increment_profile_counters', {
        p_user_id: String(userId), p_secs: secs, p_today: todayStr, p_bump_visit: false,
      });
      if (error) console.error('[_syncTimeToDBNow] increment_profile_counters', error);
      // 행 없음 = 프로필 미생성 → 기존과 동일하게 아무것도 하지 않는다(upsertProfile이 처리).
      if (!error && data && data.length) {
        const s = window._cottageSess.get(userId);
        s.timeSec = 0;
        window._cottageSess.set(userId, s);
      }
    } catch (err) { console.error('[_syncTimeToDBNow]', err);}
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      // 탭 숨김 시 DB에 즉시 반영 (async이므로 페이지 살아있는 동안 완료)
      if (document.hidden && _sessionUserId) _syncTimeToDBNow(_sessionUserId);
      else { _sessionStart = Date.now(); window._cottageSessionStart = _sessionStart; }
    });
    window.addEventListener('beforeunload', () => {
      // 페이지 종료 시 best-effort 반영 (완료 보장 불가, localStorage가 백업)
      if (_sessionUserId) _flushTime(_sessionUserId);
    });
    window.addEventListener('pagehide', () => {
      // 모바일에서 beforeunload 미발화 시 보완
      if (_sessionUserId) _flushTime(_sessionUserId);
    });
  }

  function startSession(userId) {
    if (_sessionUserId !== userId) {
      const s = window._cottageSess.get(userId); // 첫 호출 시 레거시 키 자동 마이그레이션
      if (s.lastVisitDate) s.prevVisitDate = s.lastVisitDate;
      if (s.lastSeenDt)    s.prevSeenDt    = s.lastSeenDt;
      s.lastVisitDate = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
      s.lastSeenDt    = new Date().toISOString();
      window._cottageSess.set(userId, s);
      _stopAnonHeartbeat();
    }
    if (_sessionUserId) _flushTime(_sessionUserId);
    _sessionUserId = userId;
    _sessionStart = Date.now();
    window._cottageSessionStart = _sessionStart;
    _ensureHeartbeat();
  }

  // ── 비로그인 방문자 heartbeat (anon_sessions 테이블) ──────────────
  let _anonHeartbeatTimer = null;

  function _stopAnonHeartbeat() {
    if (_anonHeartbeatTimer) { clearInterval(_anonHeartbeatTimer); _anonHeartbeatTimer = null; }
  }

  async function _startAnonHeartbeat() {
    if (_anonHeartbeatTimer || _sessionUserId) return;
    if (_shouldSkipSessionTracking()) return;
    const key = getSessionKey();
    let todayKst = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
    let _anonTodaySec = 0;
    try {
      const { data: existing, error } = await db.from('anon_sessions')
        .select('visit_count, today_date, today_seconds')
        .eq('session_key', key).maybeSingle();
      if (error) console.error('[_startAnonHeartbeat]', error);
      if (!existing) {
        const { error: insErr } = await db.from('anon_sessions').insert({
          session_key: key, last_seen_at: new Date().toISOString(),
          first_seen_at: new Date().toISOString(),
          visit_count: 1, today_seconds: 0, today_date: todayKst
        });
        if (insErr) console.error('[_startAnonHeartbeat] insert', insErr);
      } else {
        const isNewDay = existing.today_date !== todayKst;
        _anonTodaySec = isNewDay ? 0 : (existing.today_seconds || 0);
        const { error: updErr } = await db.from('anon_sessions').update({
          last_seen_at: new Date().toISOString(),
          visit_count: (existing.visit_count || 0) + (isNewDay ? 1 : 0),
          today_seconds: _anonTodaySec, today_date: todayKst
        }).eq('session_key', key);
        if (updErr) console.error('[_startAnonHeartbeat] update', updErr);
      }
    } catch (err) { console.error('[_startAnonHeartbeat]', err);}
    // 비로그인 방문자도 page_sessions에 기록 (명 집계용); 실패해도 anon_sessions 영향 없음
    try {
      // 슬러그 규칙은 page-labels.js가 SSOT — 트래커(script-nav.js)와 같은 값을 넣어야 한다(#14)
      const page = window.COTTAGE_PAGE_SLUG
        ? window.COTTAGE_PAGE_SLUG(window.location?.pathname)
        : (window.location?.pathname?.split('/').filter(Boolean).pop()?.replace('.html', '') || 'index');
      db.from('page_sessions').insert({
        page, user_id: null, session_key: key,
        duration_sec: 0, entered_at: new Date().toISOString(), referrer: _sessionReferrer
      }).then(({ error }) => { if (error) console.error('[_startAnonHeartbeat] page_sessions', error); }).catch(() => {});
    } catch (err) { console.error('[_startAnonHeartbeat]', err);}
    _anonHeartbeatTimer = setInterval(() => {
      if (_sessionUserId) { _stopAnonHeartbeat(); return; }
      if (document.hidden) return;
      // 자정(KST) 롤오버: 세션이 안 닫힌 채 날이 바뀌면 새 날의 체류가 전날로 적립되던 버그(④).
      // today_date를 안 갱신하던 것이 원인 — 날이 바뀌면 카운터를 0으로 리셋하고 날짜도 넘긴다.
      const nowKst = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
      if (nowKst !== todayKst) { todayKst = nowKst; _anonTodaySec = 0; }
      _anonTodaySec += 60;
      db.from('anon_sessions').update({
        last_seen_at: new Date().toISOString(), today_seconds: _anonTodaySec, today_date: todayKst
      }).eq('session_key', key).then(({ error }) => { if (error) console.error('[_startAnonHeartbeat] heartbeat', error); }).catch(() => {});
    }, 60 * 1000);
  }

  async function upsertProfile(userId, nickname, realName, explicitVisitCount) {
    startSession(userId);
    try {
      const skipAnalyticsForUser = _shouldSkipAnalytics() && String(userId) === _ADMIN_USER_ID;
      const accumulated = skipAnalyticsForUser ? 0 : _popAccumulatedSecs(userId);
      const { data, error: selectError } = await db.from('profiles').select('visit_count, total_minutes, today_seconds, today_date, real_name, is_banned, nickname, photo_url').eq('user_id', userId).maybeSingle();
      _isBanned = !!data?.is_banned;
      // 이미 저장된 닉네임은 절대 덮지 않는다. 이 함수는 접속 기록용이고, 넘어오는 nickname은
      // 그 기기의 localStorage 값이라 다른 기기에서 바꾼 새 닉네임보다 오래됐을 수 있다.
      // 닉네임 변경은 updateNickname만 한다. 조회 실패 시엔 판단 근거가 없으므로 닉네임을 싣지 않는다.
      const nickToSave = data?.nickname || nickname;
      const isNewUser = !selectError && !data;
      // 숫자 카운터(total_minutes/today_seconds/visit_count)는 여기서 쓰지 않는다 —
      // 아래 원자적 증가 RPC가 담당한다(012, #22). upsert에 계산값을 실으면
      // select → 계산 → write가 되어 탭이 겹칠 때 증가분이 사라진다.
      const { error: upsertError } = await db.from('profiles').upsert({
        user_id: userId,
        ...(selectError ? {} : { nickname: nickToSave }),
        real_name: data?.real_name || realName || null,
        last_seen_at: new Date().toISOString(),
        ...(data?.photo_url ? { photo_url: data.photo_url } : {}),
        ...(isNewUser ? { first_source: _sessionReferrer || null } : {}),
      }, { onConflict: 'user_id' });
      if (upsertError) console.error('[upsertProfile]', upsertError);
      if (!upsertError && isNewUser) trackEvent('signup_complete');

      // 일일 방문 +1의 dedup은 kakao-auth.js의 sess.lastVisitDate !== kstDate 조건이 담당한다.
      // explicitVisitCount는 이제 **플래그로만** 쓴다(undefined면 방문을 올리지 않음) —
      // 실제 값은 DB에서 원자적으로 +1 되므로 localStorage fallback이 필요 없어졌다.
      // 신규 유저도 위 upsert가 행을 먼저 만들었으므로 coalesce(...,0)+n으로 올바르게 시작한다.
      // iframe에서도 initKakaoAuth가 돌아 여기까지 온다 — 프로필(닉네임·사진)은 갱신해도 되지만
      // 방문수·체류시간은 세션 개념이라 최상위 프레임만 올린다(#24).
      const skipSession = skipAnalyticsForUser || _isEmbeddedFrame();
      const bumpVisit = explicitVisitCount !== undefined && !skipSession;
      if (!upsertError && !skipSession && (accumulated > 0 || bumpVisit)) {
        const todayStr = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10); // KST
        const { data: bumped, error: bumpError } = await db.rpc('increment_profile_counters', {
          p_user_id: String(userId), p_secs: accumulated, p_today: todayStr, p_bump_visit: bumpVisit,
        });
        if (bumpError) console.error('[upsertProfile] increment_profile_counters', bumpError);
        // 성공했을 때만 로컬 누적을 비운다 — 실패 시 남겨두면 다음 호출에서 재시도된다.
        if (!bumpError && bumped && bumped.length) {
          const s = window._cottageSess.get(userId);
          s.timeSec = 0;
          window._cottageSess.set(userId, s);
          if (bumpVisit) window.checkAchievements?.('visit', userId, { visitCount: bumped[0].visit_count });
        }
      }
    } catch (err) { console.error('[upsertProfile]', err);}
  }

  async function updateProfilePhoto(userId, photoUrl) {
    if (!userId) return;
    try {
      const { error } = await db.from('profiles')
        .update({ photo_url: photoUrl || null })
        .eq('user_id', userId);
      if (error) console.warn('[updateProfilePhoto] DB error:', error.message);
    } catch (e) { console.warn('[updateProfilePhoto] 예외:', e); }
  }

  async function getProfilePhoto(userId) {
    if (!userId) return null;
    try {
      const { data, error } = await db.from('profiles').select('photo_url').eq('user_id', userId).maybeSingle();
      if (error) console.error('[getProfilePhoto]', error);
      return data?.photo_url || null;
    } catch (err) { console.error('[getProfilePhoto]', err); return null; }
  }

  async function getProfileSnapshot(userId) {
    if (!userId) return null;
    try {
      const { data, error } = await db.from('profiles').select('photo_url,nickname').eq('user_id', userId).maybeSingle();
      if (error) console.error('[getProfileSnapshot]', error);
      return data || null;
    } catch (err) { console.error('[getProfileSnapshot]', err); return null; }
  }

  async function getAllProfiles() {
    try {
      const [profileRes, introRes] = await Promise.all([
        db.from('profiles').select('*').order('last_seen_at', { ascending: false }),
        db.from('member_intros').select('user_id,nickname'),
      ]);
      if (profileRes.error) console.error('[getAllProfiles:profiles]', profileRes.error);
      if (introRes.error) console.error('[getAllProfiles:member_intros]', introRes.error);
      const publicNickByUserId = new Map((introRes.data || [])
        .filter(intro => intro.user_id && intro.nickname)
        .map(intro => [String(intro.user_id), intro.nickname]));
      return (profileRes.data || []).map(profile => ({
        ...profile,
        public_nickname: publicNickByUserId.get(String(profile.user_id)) || null,
      }));
    } catch (err) { console.error('[getAllProfiles]', err); return []; }
  }

  // P4: 한 회원의 이용 요약(누적) — 보드 오너 섹션의 「이용 요약」용. 누적 체류·방문수는
  // R3대로 profiles가 정본이다(page_sessions는 하한). getAllProfiles(*, 전원)를 안 부른다.
  async function getProfileUsage(userId) {
    if (!userId) return null;
    try {
      const { data, error } = await db.from('profiles')
        .select('visit_count, total_minutes, today_seconds, today_date, last_seen_at, first_seen_at')
        .eq('user_id', String(userId)).maybeSingle();
      if (error) console.error('[getProfileUsage]', error);
      return data || null;
    } catch (err) { console.error('[getProfileUsage]', err); return null; }
  }

  async function banUser(userId) {
    try {
      const { error } = await db.from('profiles').update({ is_banned: true }).eq('user_id', userId);
      return error ? { error } : { success: true };
    } catch (e) { return { error: e }; }
  }

  async function unbanUser(userId) {
    try {
      const { error } = await db.from('profiles').update({ is_banned: false }).eq('user_id', userId);
      return error ? { error } : { success: true };
    } catch (e) { return { error: e }; }
  }

  // 사진 삭제는 여기가 아니다 — game-reviews.js의 `.pr-rec-photo-del` 핸들러가
  // parsePhotoUrls로 남은 URL을 다시 조립해 updateGamePlay로 넘긴다(= 개별 삭제).
  // photo_url을 통째로 null로 미는 deletePlayPhoto가 여기 있었으나 호출부 0건이었고,
  // 이름만 보고 부르면 그 기록의 사진이 전부 날아가는 함정이라 제거했다(2026-07-21).

  async function getPageAnalytics() {
    try {
      const since = new Date(Date.now() - 90 * 24 * 3600 * 1000).toISOString();
      const { data, error } = await db.from('page_sessions')
        .select('page, referrer, user_id, session_key, duration_sec, entered_at')
        .gte('entered_at', since)
        .order('entered_at', { ascending: false })
        .limit(20000);
      if (error) console.error('[getPageAnalytics]', error);
      return data || [];
    } catch (err) { console.error('[getPageAnalytics]', err); return []; }
  }

  // user_id/session_key도 함께 반환한다 — 관리자 분석이 "몇 건"뿐 아니라 "몇 명"을
  // 세기 위함(한 사람이 여러 번 누르므로 건수만으론 과대평가된다. 실측: 홈 모임
  // 날짜칩 443회 = 38명). 사람 식별은 `user_id || session_key` 순.
  // ⚠️ session_key는 2026-07부터 100% 채워지고 그 이전(06월)은 8%뿐이라, 오래된
  //    구간의 "명" 집계는 과소집계된다. 건수는 영향 없음.
  async function getEventCounts(eventTypes, daysBack = 7) {
    try {
      const since = new Date(Date.now() - daysBack * 24 * 3600 * 1000).toISOString();
      const { data, error } = await db.from('page_events')
        .select('event_type, created_at, user_id, session_key')
        .in('event_type', eventTypes)
        .gte('created_at', since);
      if (error) console.error('[getEventCounts]', error);
      return data || [];
    } catch (err) { console.error('[getEventCounts]', err); return []; }
  }

  // 관리자 이벤트 퍼널 "메인 방문" 단계용 — page_events가 아니라 page_views(페이지 진입 로그) 기준
  async function getPageViewCounts(page, daysBack = 7) {
    try {
      const since = new Date(Date.now() - daysBack * 24 * 3600 * 1000).toISOString();
      const { data, error } = await db.from('page_views')
        .select('created_at')
        .eq('page', page)
        .gte('created_at', since);
      if (error) console.error('[getPageViewCounts]', error);
      return data || [];
    } catch (err) { console.error('[getPageViewCounts]', err); return []; }
  }

  // ── P4: 한 회원의 세션·이벤트 (관리자 보드 오너 섹션 전용, 읽기 전용) ──────
  // getPageAnalytics/getEventCounts는 전원치(수만 행)를 받아온다 — 보드는 한 사람만
  // 필요하므로 user_id로 걸러 가볍게 받는다. ⚠️ page는 **정규화 전 원문**이라 소비처가
  // MemberAnalytics.normalizePageKey로 접어야 관리자 페이지와 같은 버킷이 된다(#14).
  async function getUserPageSessions(userId, daysBack = 90) {
    try {
      const since = new Date(Date.now() - daysBack * 24 * 3600 * 1000).toISOString();
      const { data, error } = await db.from('page_sessions')
        .select('page, referrer, user_id, session_key, duration_sec, entered_at')
        .eq('user_id', String(userId))
        .gte('entered_at', since)
        .order('entered_at', { ascending: false })
        .limit(20000);
      if (error) console.error('[getUserPageSessions]', error);
      return data || [];
    } catch (err) { console.error('[getUserPageSessions]', err); return []; }
  }

  async function getUserEvents(userId, daysBack = 90) {
    try {
      const since = new Date(Date.now() - daysBack * 24 * 3600 * 1000).toISOString();
      const { data, error } = await db.from('page_events')
        .select('event_type, created_at, user_id, session_key')
        .eq('user_id', String(userId))
        .gte('created_at', since);
      if (error) console.error('[getUserEvents]', error);
      return data || [];
    } catch (err) { console.error('[getUserEvents]', err); return []; }
  }

  // 공개 닉네임은 profiles·member_intros 두 곳에 있으므로 둘 다에서 다른 회원과 겹치는지 본다.
  async function checkNicknameAvailable(nickname, currentUserId) {
    try {
      const [profileRes, introRes] = await Promise.all([
        db.from('profiles').select('user_id').eq('nickname', nickname).neq('user_id', String(currentUserId)).limit(1),
        db.from('member_intros').select('user_id').eq('nickname', nickname).neq('user_id', String(currentUserId)).limit(1),
      ]);
      if (profileRes.error) console.error('[checkNicknameAvailable:profiles]', profileRes.error);
      if (introRes.error) console.error('[checkNicknameAvailable:member_intros]', introRes.error);
      return !profileRes.data?.length && !introRes.data?.length;
    } catch (err) { console.error('[checkNicknameAvailable]', err); return true; }
  }

  // 닉네임 변경의 단일 경로. 계정 닉네임(profiles)과 공개 닉네임(member_intros)을 함께 바꾼다 —
  // 한쪽만 바꾸면 화면마다 다른 이름이 보인다(2026-10-23 잼승/수야). 자기소개 행이 없으면
  // member_intros update는 0행으로 끝난다. 중복 확인은 호출부가 checkNicknameAvailable로 먼저 한다.
  async function updateNickname(userId, nickname) {
    const uid = String(userId || '');
    const nick = String(nickname || '').trim();
    if (!uid || !nick) return { error: 'invalid' };
    try {
      const [profileRes, introRes] = await Promise.all([
        db.from('profiles').update({ nickname: nick }).eq('user_id', uid),
        db.from('member_intros').update({ nickname: nick }).eq('user_id', uid),
      ]);
      if (profileRes.error) console.error('[updateNickname:profiles]', profileRes.error);
      if (introRes.error) console.error('[updateNickname:member_intros]', introRes.error);
      if (profileRes.error || introRes.error) return { error: profileRes.error || introRes.error };
      return { success: true };
    } catch (err) {
      console.error('[updateNickname]', err);
      return { error: err };
    }
  }

  async function getMyStats(userId, nickname) {
    try {
      const queries = [
        db.from('game_play_records').select('id, game_id, user_id, nickname, played_at, created_at, group_name, photo_url, review_text, player_count, player_names, play_time_min, score_note').eq('user_id', userId).order('created_at', { ascending: false }),
        db.from('game_comments').select('id, game_key, comment_text, created_at, record_id').eq('user_id', userId).order('created_at', { ascending: false }),
        db.from('suggestions').select('*', { count: 'exact', head: true }).eq('user_id', userId),
        db.from('profiles').select('*').eq('user_id', userId).maybeSingle(),
        db.from('game_reviews').select('*', { count: 'exact', head: true }).eq('user_id', userId),
      ];
      if (nickname) {
        queries.push(
          _getParticipantRows(userId, nickname, 'id, game_id, user_id, played_at, created_at, group_name, player_count, play_time_min, player_names')
        );
      }
      const [playRes, commentRes, suggestRes, profile, reviewRes, taggedRes] = await Promise.all(queries);
      // Promise.all + 비구조분해 결과라 2단계 codemod가 지나친 자리 — 쿼리 오류가 조용히 빈 값이 됨
      if (playRes.error) console.error('[getMyStats:game_play_records]', playRes.error);
      if (commentRes.error) console.error('[getMyStats:game_comments]', commentRes.error);
      if (suggestRes.error) console.error('[getMyStats:suggestions]', suggestRes.error);
      if (profile.error) console.error('[getMyStats:profiles]', profile.error);
      if (reviewRes.error) console.error('[getMyStats:game_reviews]', reviewRes.error);
      if (taggedRes?.error) console.error('[getMyStats:game_play_records tagged]', taggedRes.error);
      const ownPlays = playRes.data || [];
      const taggedPlays = taggedRes?.data || [];
      // 중복 제거 후 합치기 (내 기록 우선)
      const seenIds = new Set(ownPlays.map(r => r.id));
      const merged = [...ownPlays, ...taggedPlays.filter(r => !seenIds.has(r.id))];
      merged.sort(comparePlayRecordsNewestFirst);
      const comments = commentRes.data || [];
      const playsById = new Map(merged.map(record => [String(record.id), record]));
      const missingIds = [...new Set(comments.map(c => String(c.record_id || '')))]
        .filter(id => /^\d+$/.test(id) && !playsById.has(id));
      for (let offset = 0; offset < missingIds.length; offset += 100) {
        const { data, error } = await db.from('game_play_records').select('id, played_at, created_at')
          .in('id', missingIds.slice(offset, offset + 100));
        if (error) console.error('[getMyStats:linked play dates]', error);
        for (const record of data || []) playsById.set(String(record.id), record);
      }
      // group_name이 비어 있어도(그룹명 미입력) 날짜로는 묶는다 — getMyNotifications의
      // 태그묶음(tagGroups, `${group_name||''}|${date}`)과 같은 방식. group_name 있을 때만
      // 세던 옛 코드는 전체 기록의 14%(group_name null)를 통째로 못 셌다(2026-08-09 실측,
      // 회원 「덕 지」 08-03 기록 2건이 여기 걸려 모임참여 3회가 2회로 보였음).
      const moimSessions = new Set();
      for (const r of merged) {
        const d = r.played_at || (r.created_at || '').slice(0, 10);
        if (!r.group_name && !d) continue; // 세션 식별 불가(game-sheet.js 731번 줄과 같은 기준)
        moimSessions.add(`${r.group_name || ''}_${d}`);
      }
      let meetingByRecordId = {};
      for (let offset = 0; offset < merged.length; offset += 100) {
        const ids = merged.slice(offset, offset + 100).map(record => record.id);
        const { data, error } = await db.from('play_meeting_records')
          .select('record_id, session:play_meeting_sessions(id, meeting_date, group_name, starts_at, session_label)')
          .in('record_id', ids);
        if (error) {
          // Roll out the reader before the optional schema without losing legacy plays.
          if (!['42P01', 'PGRST205'].includes(error.code)) console.error('[getMyStats:play_meeting_records]', error);
          meetingByRecordId = {};
          break;
        }
        for (const link of data || []) {
          if (link.session) meetingByRecordId[link.record_id] = link.session;
        }
      }
      return {
        plays: merged,
        meetingByRecordId,
        comments: comments.map(comment => ({
          ...comment, played_at: playRecordSortDate(playsById.get(String(comment.record_id))) || null,
        })),
        suggestions: suggestRes.count || 0,
        moimCount: moimSessions.size,
        profile: profile.data || null,
        reviewCount: reviewRes?.count || 0,
      };
    } catch (err) { console.error('[getMyStats]', err); return { plays: [], meetingByRecordId: {}, comments: [], suggestions: 0, moimCount: 0, profile: null, reviewCount: 0 }; }
  }


  async function getMyNotifications(userId, nickname, notifSeenAt, newGameSeenAt) {
    if (!userId) return [];
    try {
      // new_intro/new_member는 "읽은 뒤에도 누가 왔었는지 유지"가 의도(2026-07-31)인데,
      // 날짜 제한 없이 limit(20)만 걸려 있어 회원이 늘수록 한 문장에 이름이 끝없이
      // 쌓였다(2026-08-02 사용자 지적 — "춘팝,이파리...등등" 실제 관찰). 교환권 알림에
      // 이미 쓰던 30일 창을 여기도 공유해 상한을 만든다.
      const _NOTIF_RECENT_SINCE = new Date(Date.now() - 30 * 86400000).toISOString();
      const taggedPromise = nickname
        ? _getParticipantRows(userId, nickname, 'id, game_id, user_id, nickname, group_name, played_at, created_at, player_names')
        : Promise.resolve({ data: [] });
      const curiousPromise = db.from('game_curious')
        .select('game_id')
        .eq('user_id', userId);
      const purchasedPromise = db.from('game_requests')
        .select('id, game_name, purchased_at')
        .eq('user_id', userId)
        .eq('status', 'done')
        .not('purchased_at', 'is', null)
        .order('purchased_at', { ascending: false })
        .limit(10);
      const snackDonePromise = db.from('snack_requests')
        .select('id, item_name, done_at')
        .eq('user_id', userId)
        .eq('is_done', true)
        .not('done_at', 'is', null)
        .order('done_at', { ascending: false })
        .limit(10);
      const oneMinAgo = new Date(Date.now() - 60000).toISOString();
      const newGamePromise = db.from('game_requests')
        .select('id, game_name, added_at, actual_games')
        .not('added_at', 'is', null)
        .lt('added_at', oneMinAgo)
        .order('added_at', { ascending: false })
        .limit(10);
      // 게임 관리 GUI가 push 성공 뒤에 남기는 공지(새 게임·도착) — new_game과 같이 로그인 회원 전체 수신(035).
      const announcePromise = db.from('game_announcements')
        .select('id, kind, game_names, location_label, created_at')
        .order('created_at', { ascending: false })
        .limit(10);
      // 동호회 소개글: 타인 최근 소개글 (로그인 회원 전체 수신)
      const introListPromise = db.from('member_intros')
        .select('id, user_id, nickname, created_at')
        .neq('user_id', userId)
        .not('user_id', 'is', null)
        .gte('created_at', _NOTIF_RECENT_SINCE)
        .order('created_at', { ascending: false })
        .limit(20);
      // 신규 회원가입: new_intro와 동일하게 로그인 회원 전체 수신(관리자 action 필요 없는 정보성 알림).
      // 새 테이블·컬럼 없이 이미 있는 signup_complete 이벤트(page_events)를 그대로 쓴다.
      const newMemberPromise = db.from('page_events')
        .select('id, user_id, created_at')
        .eq('event_type', 'signup_complete')
        .neq('user_id', userId)
        .not('user_id', 'is', null)
        .gte('created_at', _NOTIF_RECENT_SINCE)
        .order('created_at', { ascending: false })
        .limit(20);
      const profileSeenPromise = db.from('profiles').select('notif_seen_at, notif_read_keys').eq('user_id', userId).maybeSingle();
      const _ADMIN_ID = '4916417947';
      // 교환권 이벤트는 **관리자에게만** 뜨는 감시용 피드다(의도된 사양). 문제는 존재가 아니라 비중이었다:
      // 2026-07-20 실측에서 관리자 알림 35건 중 30건이 교환권이었는데, 그 30건 중 **26건이
      // 2026-06-24 하루치**이고 **13건이 `dev_test`**(개발 중 발급)였다. 실제 유입은 월 3~4건이라
      // **알림 설계 문제가 아니라 오래된 테스트 로그가 limit 창을 점유한 것**이다.
      //   → ①개발용 발급 제외 ②최근 30일로 제한. **voucher_log 행은 건드리지 않는다** —
      //      잔액·이력의 원장이고, 데이터 삭제는 표시 문제의 해법이 아니다.
      const _VOUCHER_NOTIF_SINCE = new Date(Date.now() - 30 * 86400000).toISOString();
      const voucherEventsPromise = String(userId) === _ADMIN_ID
        ? db.from('voucher_log').select('id, user_id, delta, reason, created_at')
            .neq('reason', 'dev_test')
            .gte('created_at', _VOUCHER_NOTIF_SINCE)
            .order('created_at', { ascending: false }).limit(30)
        : Promise.resolve({ data: [] });
      // 간식·음료 요청 — 관리자에게만, voucher와 같은 30일 창 + 날짜 묶음(새 항목만: 기존 항목
      // 재요청은 request_count UPDATE라 created_at이 안 바뀌어 여기 안 잡힘 = 의도된 동작).
      const snackRequestPromise = String(userId) === _ADMIN_ID
        ? db.from('snack_requests').select('id, item_name, created_at')
            .gte('created_at', _VOUCHER_NOTIF_SINCE)
            .order('created_at', { ascending: false }).limit(30)
        : Promise.resolve({ data: [] });
      // 업적 달성은 지금까지 showAchievementToast(일회성 토스트)만 있고 알림판엔 안 남았다.
      // user_achievements.earned_at 그대로 써서 tagged/new_game과 같은 패턴으로 추가한다.
      const achievementPromise = db.from('user_achievements')
        .select('achievement_id, earned_at')
        .eq('user_id', userId)
        .order('earned_at', { ascending: false })
        .limit(20);
      const [taggedRes, curiousRes, purchasedRes, snackDoneRes, newGameRes, introListRes, newMemberRes, profileSeenRes, voucherEventsRes, snackRequestRes, achievementRes, announceRes] = await Promise.all([
        taggedPromise, curiousPromise, purchasedPromise, snackDonePromise, newGamePromise, introListPromise, newMemberPromise, profileSeenPromise, voucherEventsPromise, snackRequestPromise, achievementPromise, announcePromise
      ]);
      // Promise.all + 비구조분해 결과라 2단계 codemod가 지나친 자리 — 쿼리 오류가 조용히 빈 값이 됨
      // (taggedRes·voucherEventsRes·snackRequestRes는 조건부 Promise.resolve라 .error 없음 = 정상 falsy)
      if (taggedRes.error) console.error('[getMyNotifications:game_play_records tagged]', taggedRes.error);
      if (curiousRes.error) console.error('[getMyNotifications:game_curious]', curiousRes.error);
      if (purchasedRes.error) console.error('[getMyNotifications:game_requests purchased]', purchasedRes.error);
      if (snackDoneRes.error) console.error('[getMyNotifications:snack_requests done]', snackDoneRes.error);
      if (newGameRes.error) console.error('[getMyNotifications:game_requests new]', newGameRes.error);
      if (introListRes.error) console.error('[getMyNotifications:member_intros]', introListRes.error);
      if (newMemberRes.error) console.error('[getMyNotifications:page_events signup_complete]', newMemberRes.error);
      if (profileSeenRes.error) console.error('[getMyNotifications:profiles]', profileSeenRes.error);
      if (voucherEventsRes.error) console.error('[getMyNotifications:voucher_log]', voucherEventsRes.error);
      if (snackRequestRes.error) console.error('[getMyNotifications:snack_requests]', snackRequestRes.error);
      if (achievementRes.error) console.error('[getMyNotifications:user_achievements]', achievementRes.error);
      if (announceRes.error) console.error('[getMyNotifications:game_announcements]', announceRes.error);
      const dbSeenAt = profileSeenRes?.data?.notif_seen_at || null;
      const effectiveSeenAt = [notifSeenAt, dbSeenAt].filter(Boolean).sort().pop() || null;
      const effectiveNewGameSeenAt = [newGameSeenAt, dbSeenAt].filter(Boolean).sort().pop() || null;
      // 개별 읽음 키 — `${type}:${소스행 id}`. notif_seen_at(지평선)이 못 표현하는
      // "이것만 읽음"을 담는다. 지평선을 새로 그으면(모두 읽기) 전부 무의미해지므로
      // updateNotifSeenAt이 이 배열을 비운다 → 무한 증가 없음.
      const _rawReadKeys = profileSeenRes?.data?.notif_read_keys;
      const readKeys = new Set(Array.isArray(_rawReadKeys) ? _rawReadKeys : []);
      const notifs = [];
      if (nickname) {
        // 태그 알림은 **모임(그룹명+날짜) 단위로 묶는다** — `new_intro`·`voucher_*`와 같은 방식.
        // 한 모임에서 게임 여러 개를 한 번에 기록하므로 1:1로 넣으면 그 모임 하나가 목록을
        // 통째로 차지한다(2026-07-21 실측: 김기성 14줄 → 모임 3개, 설애 15줄 → 6개).
        // ⚠️ 게임별로 묶으면 안 접힌다 — 같은 실측에서 16건 중 게임이 11종이었다(거의 전부 다른 게임).
        const tagGroups = new Map();
        const taggedRows = (taggedRes.data || [])
          .filter(r => String(r.user_id) !== String(userId))
          .slice(0, 20);
        for (const r of taggedRows) {
          const date = r.played_at || r.created_at.slice(0, 10);
          const gk = `${r.group_name || ''}|${date}`;
          if (!tagGroups.has(gk)) tagGroups.set(gk, { groupName: r.group_name, date, rows: [] });
          tagGroups.get(gk).rows.push(r);
        }
        for (const g of tagGroups.values()) {
          // taggedRes가 created_at 내림차순이라 rows[0]이 그 모임의 최신 기록이다.
          const keys = g.rows.map(r => `tagged:${r.id}`);
          const isNew = g.rows.some(r =>
            (effectiveSeenAt ? r.created_at > effectiveSeenAt : true) && !readKeys.has(`tagged:${r.id}`));
          notifs.push({
            type: 'tagged',
            key: keys[0],
            keys,
            count: g.rows.length,
            gameId: g.rows[0].game_id,
            // 한 모임에서 같은 게임을 여러 판 하면 행이 여러 개다 → 칩은 게임 단위로 중복 제거.
            // count는 그대로 **기록 수**다(둘이 다를 수 있음 — voucher 묶음의 names/count와 같은 관계).
            gameIds: [...new Set(g.rows.map(r => r.game_id))],
            records: g.rows.map(r => ({ id: r.id, gameId: r.game_id, nickname: r.nickname, playerNames: r.player_names })),
            groupName: g.groupName,
            date: g.date,
            isNew,
          });
        }
      }
      const curiousKeys = (curiousRes.data || []).map(r => r.game_id);
      if (curiousKeys.length > 0) {
        const [{ data: recentComments, error: rcErr }, { data: playRecords, error: prErr }] = await Promise.all([
          db.from('game_comments')
            .select('id, game_key, nickname, created_at')
            .in('game_key', curiousKeys)
            .neq('user_id', userId)
            .order('created_at', { ascending: false })
            .limit(20),
          db.from('game_play_records')
            .select('id, game_id, created_at')
            .in('game_id', curiousKeys)
            .neq('user_id', userId)
            .order('created_at', { ascending: false })
            .limit(20),
        ]);
        // Promise.all + 비구조분해 결과라 2단계 codemod가 지나친 자리 — 쿼리 오류가 조용히 빈 값이 됨
        if (rcErr) console.error('[getMyNotifications:game_comments curious]', rcErr);
        if (prErr) console.error('[getMyNotifications:game_play_records curious]', prErr);
        for (const c of recentComments || []) {
          const key = `curious_comment:${c.id}`;
          const isNew = (effectiveSeenAt ? c.created_at > effectiveSeenAt : true) && !readKeys.has(key);
          notifs.push({ type: 'curious_comment', key, gameKey: c.game_key, commenter: c.nickname, date: c.created_at, isNew });
        }
        const seenPlayGameIds = new Set();
        for (const r of playRecords || []) {
          if (seenPlayGameIds.has(r.game_id)) continue;
          seenPlayGameIds.add(r.game_id);
          const key = `curious_play:${r.id}`;
          const isNew = (effectiveSeenAt ? r.created_at > effectiveSeenAt : true) && !readKeys.has(key);
          notifs.push({ type: 'curious_play', key, gameId: r.game_id, date: r.created_at, isNew });
        }
      }
      for (const r of purchasedRes.data || []) {
        const key = `ordered:${r.id}`;
        const isNew = (effectiveSeenAt ? new Date(r.purchased_at) > new Date(effectiveSeenAt) : true) && !readKeys.has(key);
        notifs.push({ type: 'ordered', key, gameName: r.game_name, date: r.purchased_at, isNew });
      }
      for (const r of snackDoneRes.data || []) {
        const key = `snack_done:${r.id}`;
        const isNew = (effectiveSeenAt ? new Date(r.done_at) > new Date(effectiveSeenAt) : true) && !readKeys.has(key);
        notifs.push({ type: 'snack_done', key, itemName: r.item_name, date: r.done_at, isNew });
      }
      for (const r of newGameRes.data || []) {
        const key = `new_game:${r.id}`;
        const isNew = (effectiveNewGameSeenAt ? new Date(r.added_at) > new Date(effectiveNewGameSeenAt) : true) && !readKeys.has(key);
        const actualGames = Array.isArray(r.actual_games) && r.actual_games.length ? r.actual_games : null;
        notifs.push({ type: 'new_game', key, gameName: r.game_name, actualGames, date: r.added_at, isNew });
      }
      for (const r of announceRes.data || []) {
        const key = `game_announce:${r.id}`;
        const isNew = (effectiveNewGameSeenAt ? new Date(r.created_at) > new Date(effectiveNewGameSeenAt) : true) && !readKeys.has(key);
        const gameNames = Array.isArray(r.game_names) ? r.game_names : [];
        notifs.push({ type: 'game_announce', key, kind: r.kind, gameNames, locationLabel: r.location_label || null, date: r.created_at, isNew });
      }
      // 동호회 소개글 알림: 로그인 회원 전체, 새 소개글 N개 묶음
      {
        const allIntros = introListRes.data || [];
        // 묶음 알림이라 키가 N개 — 읽음 처리 시 구성원 전부를 한 번에 마킹해야 한다
        const newIntros = allIntros.filter(r =>
          (effectiveSeenAt ? r.created_at > effectiveSeenAt : true) && !readKeys.has(`new_intro:${r.id}`)
        );
        if (newIntros.length > 0) {
  notifs.push({
    type: 'new_intro',
    key: `new_intro:${newIntros[0].id}`,
    keys: newIntros.map(r => `new_intro:${r.id}`),
    count: allIntros.length,
    names: allIntros.map(r => r.nickname),
    userIds: allIntros.map(r => r.user_id),
    date: newIntros[0].created_at,
    isNew: true,
  });
} else if (allIntros.length > 0) {
          // 최신 1건으로 접지 않고 전원 유지 — new_member와 같은 이유(2026-07-31,
          // 읽음 처리 후 재조회하면 나머지가 사라지는 게 실제로 불편했다).
           notifs.push({
    type: 'new_intro',
    key: `new_intro:${allIntros[0].id}`,
    keys: allIntros.map(r => `new_intro:${r.id}`),
    count: allIntros.length,
    names: allIntros.map(r => r.nickname),
    userIds: allIntros.map(r => r.user_id),
    date: allIntros[0].created_at,
    isNew: false,
  });
}
      }
      // 신규 회원가입: new_intro와 동일한 묶음 알림 패턴. page_events엔 닉네임이 없어 profiles에서 별도 조회.
      {
        const allNewMembers = newMemberRes.data || [];
        if (allNewMembers.length > 0) {
          const memberIds = [...new Set(allNewMembers.map(r => r.user_id))];
          const { data: nickRows, error: nickErr } = await db.from('profiles')
            .select('user_id, nickname').in('user_id', memberIds);
          if (nickErr) console.error('[getMyNotifications:profiles new_member nicks]', nickErr);
          const nickMap = new Map((nickRows || []).map(r => [String(r.user_id), r.nickname]));
          const newOnes = allNewMembers.filter(r =>
            (effectiveSeenAt ? r.created_at > effectiveSeenAt : true) && !readKeys.has(`new_member:${r.id}`)
          );
          if (newOnes.length > 0) {
            notifs.push({
              type: 'new_member',
              key: `new_member:${newOnes[0].id}`,
              keys: newOnes.map(r => `new_member:${r.id}`),
              count: newOnes.length,
              names: newOnes.map(r => nickMap.get(String(r.user_id)) || '회원'),
              userIds: newOnes.map(r => r.user_id),
              date: newOnes[0].created_at,
              isNew: true,
            });
          } else {
            // 이미 읽은 뒤에도 "누가 왔었는지"는 유지한다 — 최신 1건으로 접으면 나머지는
            // 다시 볼 방법이 없다(2026-07-31 지적: "읽었더니 나머지 2명이 사라짐"). new_intro의
            // "최신 1건만 기록용" 접기와 같은 패턴이었으나 여기선 의도적으로 안 따른다.
            notifs.push({
              type: 'new_member',
              key: `new_member:${allNewMembers[0].id}`,
              keys: allNewMembers.map(r => `new_member:${r.id}`),
              count: allNewMembers.length,
              names: allNewMembers.map(r => nickMap.get(String(r.user_id)) || '회원'),
              userIds: allNewMembers.map(r => r.user_id),
              date: allNewMembers[0].created_at,
              isNew: false,
            });
          }
        }
      }
      {
        const achData = achievementRes.data || [];
        if (achData.length > 0) {
          const _kstDayAch = iso => new Date(new Date(iso).getTime() + 9 * 3600000).toISOString().slice(0, 10);
          const achGroups = new Map();
          for (const r of achData) {
            const gk = _kstDayAch(r.earned_at);
            if (!achGroups.has(gk)) achGroups.set(gk, []);
            achGroups.get(gk).push(r);
          }
          for (const rows of achGroups.values()) {
            const keys = rows.map(r => `achievement:${r.achievement_id}`);
            const isNew = rows.some(r =>
              (effectiveSeenAt ? r.earned_at > effectiveSeenAt : true) && !readKeys.has(`achievement:${r.achievement_id}`));
            notifs.push({
              type: 'achievement',
              key: keys[0],
              keys,
              count: rows.length,
              achievementIds: rows.map(r => r.achievement_id),
              date: rows[0].earned_at,
              isNew,
            });
          }
        }
      }
      if (String(userId) === _ADMIN_ID) {
        const snackData = snackRequestRes.data || [];
        if (snackData.length > 0) {
          const _kstDaySnack = iso => new Date(new Date(iso).getTime() + 9 * 3600000).toISOString().slice(0, 10);
          const snackGroups = new Map();
          for (const r of snackData) {
            const gk = _kstDaySnack(r.created_at);
            if (!snackGroups.has(gk)) snackGroups.set(gk, []);
            snackGroups.get(gk).push(r);
          }
          for (const rows of snackGroups.values()) {
            const keys = rows.map(r => `snack:${r.id}`);
            const isNew = rows.some(r =>
              (effectiveSeenAt ? r.created_at > effectiveSeenAt : true) && !readKeys.has(`snack:${r.id}`));
            notifs.push({
              type: 'snack_request',
              key: keys[0],
              keys,
              count: rows.length,
              names: rows.map(r => r.item_name),
              date: rows[0].created_at,
              isNew,
            });
          }
        }
        const voucherData = voucherEventsRes.data || [];
        if (voucherData.length > 0) {
          const userIds = [...new Set(voucherData.map(r => r.user_id))];
          const { data: profData, error: profErr } = await db.from('profiles').select('user_id, nickname').in('user_id', userIds);
          if (profErr) console.error('[getMyNotifications]', profErr);
          const nickMap = Object.fromEntries((profData || []).map(p => [p.user_id, p.nickname || p.user_id]));
          // 유형+날짜(KST)로 묶는다 — `new_intro`와 같은 묶음 알림 방식.
          // 개별로 넣으면 하루에 몰린 이벤트가 목록을 통째로 차지한다(2026-07-20 실측:
          // 06-24 하루에 교환 13건이 몰려 관리자 알림 8칸이 전부 교환권이었다).
          // 30일 제한만으로는 안 풀린다 — 그 하루가 창 안에 있으면 그대로 13줄이다.
          const _kstDay = iso => new Date(new Date(iso).getTime() + 9 * 3600000).toISOString().slice(0, 10);
          const groups = new Map();
          for (const r of voucherData) {
            const type = r.delta > 0 ? 'voucher_granted' : 'voucher_used';
            const gk = `${type}|${_kstDay(r.created_at)}`;
            if (!groups.has(gk)) groups.set(gk, { type, rows: [] });
            groups.get(gk).rows.push(r);
          }
          for (const g of groups.values()) {
            // 묶음 안에 안 읽은 게 하나라도 있으면 NEW — 읽음 처리는 keys 전부를 한 번에 마킹한다.
            const keys = g.rows.map(r => `voucher:${r.id}`);
            const isNew = g.rows.some(r =>
              (effectiveSeenAt ? r.created_at > effectiveSeenAt : true) && !readKeys.has(`voucher:${r.id}`));
            const names = [...new Set(g.rows.map(r => nickMap[r.user_id] || '사용자'))];
            notifs.push({
              type: g.type,
              key: keys[0],
              keys,
              count: g.rows.length,
              nickname: names[0],
              names,
              reason: g.rows[0].reason,
              delta: g.rows[0].delta,
              date: g.rows[0].created_at,
              isNew,
            });
          }
        }
      }
      notifs.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
      return notifs;
    } catch (err) { console.error('[getMyNotifications]', err); return []; }
  }

  window.CottageDB = {
    trackView,
    trackPageView,
    trackEvent,
    getGameRating,
    submitRating,
    getMyRating,
    getPopularGames,
    getAllGameRatings,
    uploadPlayPhoto,
    uploadOrganizerPhoto,
    getGameOverride,
    upsertGameOverride,
    recordGamePlay,
    deleteGamePlay,
    updateGamePlay,
    appendPlayRecordPhotos,
    getGamePlayCount,
    getPlayHighlights,
    getVisitorStats,
    getPlayReviewsByGame,
    getGameComments,
    getRecordComments,
    insertComment,
    deleteComment,
    updateComment,
    getGamePlayRecords,
    getGroupNames,
    getPlayerNames,
    getAllPlayRecordsForHistory,
    getGameStatuses,
    isPreviewGameStatus: () => previewStatusMode,
    getUserGameStatuses,
    getMyGameStatus,
    setMyGameStatus,
    showGameStatusError,
    getGameLikeCount,
    toggleGameLike,
    hasUserLiked,
    getGameCuriousCount,
    toggleGameCurious,
    hasUserCurious,
    getGameLikers,
    getGameCuriousUsers,
    startSession,
    upsertProfile,
    getAllProfiles,
    checkNicknameAvailable,
    updateNickname,
    getPageAnalytics,
    getEventCounts,
    getPageViewCounts,
    getUserPageSessions,
    getUserEvents,
    getProfileUsage,
    getMyStats,
    getMyNotifications,
    getGameReviews,
    insertGameReview,
    deleteGameReview,
    banUser,
    unbanUser,
    isUserBanned,
    updateProfilePhoto,
    getProfilePhoto,
    getProfileSnapshot,
    getAllPlayRecordsForHub,
    getPlayRecordById,
    playRecordSortDate,
    getUserAchievements,
    grantAchievement,
    setRepAchievement,
    getUserPlayCount,
    getUserDistinctGameCount,
    getUserPlayedGames,
    getUserPhotoCount,
    getUserRatingCount,
    getUserCommentCount,
    getUserVisitCount,
    getUserParticipationCount,
    getUserFirstRecordCount,
    getRepAchievement,
    getRepresentativeCharacters,
    setRepTitle,
    grantFirstPlayVoucher,
    grantAchievementVoucher,
    getUserUniqueDayCount,
    grantDevVoucher,
    getVoucherBalance,
    getVoucherProducts,
    redeemVoucher,
    getVoucherHistory,
    getUserLikedGames,
    getUserCuriousGames,
    getUserLikedGamesAll,
    getUserCuriousGamesAll,
    addGamePref,
    removeGamePref,
    getCustomPrefSuggestions,
    updateUserBio,
    getAllBioTagSuggestions,
    getMeetingVotes,
    getPartySize,
    sumPartySize,
    sumWeeklyPartySize,
    upsertMeetingVote,
    deleteMeetingVote,
    updateNotifSeenAt,
    addNotifReadKeys,
    getNoticeAckKeys,
    normalizeMemberIntroTimes,
    formatMemberIntroDays,
    formatMemberIntroTimes,
    formatMemberIntroAvailability,
    isMemberIntroHolidaySupported,
    getMeetingProfile,
    getProfileBoardData,
    getProfileHardestGames,
    replaceProfileHardestGames,
    upsertMeetingIntro,
    submitMemberIntro,
    addMeetingGamePref,
    removeMeetingGamePref,
    getMeetingVoteGames,
    addMeetingVoteGame,
    removeMeetingVoteGame,
    setMeetingVoteGamePriority,
    setMeetingVoteGameCondition,
  };

  // notif_seen_at/notif_read_keys에 쓰는 두 함수는 select→merge→update라 원자적이지 않다.
  // 사용자가 알림 두 개를 빠르게 연달아 "읽음" 누르면 두 호출이 겹쳐 나중 쓰기가 먼저
  // 쓰기의 select 스냅샷을 덮어써 한쪽 읽음이 사라진다(실측: 동시 호출 시 유실 재현) —
  // "읽었는데 또 뜸"의 원인. 유저별 체인으로 직렬화해 같은 탭 안에서는 겹치지 않게 한다.
  const _notifWriteChains = new Map();
  function _queueNotifWrite(userId, fn) {
    const prev = _notifWriteChains.get(userId) || Promise.resolve();
    const next = prev.catch(() => {}).then(fn);
    _notifWriteChains.set(userId, next);
    return next;
  }

  async function updateNotifSeenAt(userId, timestamp) {
    if (!userId || !timestamp) return;
    return _queueNotifWrite(userId, async () => {
      try {
        // notif_read_keys를 대부분 비운다 — 지평선을 지금으로 옮기면 그 이전의 개별
        // 읽음 키는 전부 지평선에 흡수돼 중복이다. 이게 배열 크기의 상한선 역할.
        // 단 'notice:' 접두사(전체공지·교환권공지 확인)는 시간 지평선과 무관한 1회성
        // ack라 지평선 리셋에 휩쓸리면 안 된다 — 보존한다.
        const { data: cur, error: selError } = await db.from('profiles').select('notif_read_keys').eq('user_id', userId).maybeSingle();
        if (selError) console.error('[updateNotifSeenAt] select', selError);
        // select 실패 시 현재 값을 모르니 notif_read_keys를 건드리지 않는다 — 잘못 비우면
        // notice:* ack가 조용히 사라져 공지가 재노출된다(방금 고친 버그의 재발 경로가 되므로 방어).
        const _updatePayload = { notif_seen_at: timestamp };
        if (!selError) _updatePayload.notif_read_keys = (Array.isArray(cur?.notif_read_keys) ? cur.notif_read_keys : []).filter(k => k.startsWith('notice:'));
        const { error } = await db.from('profiles')
          .update(_updatePayload)
          .eq('user_id', userId);
        if (error) console.error('[updateNotifSeenAt]', error);
      } catch (err) { console.error('[updateNotifSeenAt]', err);}
    });
  }

  // 개별 알림 읽음 — 키 배열을 기존 notif_read_keys에 합집합으로 추가.
  // 묶음 알림(new_intro)은 구성원 키를 한 번에 넘긴다.
  async function addNotifReadKeys(userId, keys) {
    if (!userId || !Array.isArray(keys) || keys.length === 0) return { error: null };
    return _queueNotifWrite(userId, async () => {
      try {
        const { data, error: selectError } = await db.from('profiles')
          .select('notif_read_keys').eq('user_id', userId).maybeSingle();
        if (selectError) { console.error('[addNotifReadKeys] select', selectError); return { error: selectError }; }
        const existing = Array.isArray(data?.notif_read_keys) ? data.notif_read_keys : [];
        const merged = [...new Set([...existing, ...keys])];
        const { error } = await db.from('profiles')
          .update({ notif_read_keys: merged }).eq('user_id', userId);
        if (error) console.error('[addNotifReadKeys] update', error);
        return { error: error || null };
      } catch (err) { console.error('[addNotifReadKeys]', err); return { error: err }; }
    });
  }

  // 전체공지·교환권공지 확인(ack) 여부 — profiles.notif_read_keys를 'notice:' 접두사로 재사용.
  // feeNoticeSeen/voucherNoticeSeen이 localStorage(기기별)에만 있어 기기·브라우저를 바꾸면
  // 재노출되던 문제를 notif_seen_at과 같은 방식(DB 동기화)으로 해소한다.
  async function getNoticeAckKeys(userId) {
    if (!userId) return [];
    try {
      const { data, error } = await db.from('profiles').select('notif_read_keys').eq('user_id', userId).maybeSingle();
      if (error) { console.error('[getNoticeAckKeys]', error); return []; }
      return Array.isArray(data?.notif_read_keys) ? data.notif_read_keys : [];
    } catch (err) { console.error('[getNoticeAckKeys]', err); return []; }
  }

  // 기록의 정렬·표시 기준 날짜 — played_at이 없으면 작성일로 본다.
  // ⚠️ played_at NULL 기록이 실재한다(2026-07-21 실측 70행 중 8건). Postgres는 DESC 정렬에서
  //    NULL을 **맨 앞**에 두므로, 이 폴백 없이 DB 정렬만 믿으면 옛 기록이 목록 선두를 점유한다
  //    (홈 히어로가 6월 27일 기록을 최신으로 보여주던 원인).
  function playRecordSortDate(rec) {
    return rec?.played_at || (rec?.created_at || '').slice(0, 10);
  }

  const playRecordHubColumns = 'id, game_id, user_id, nickname, player_count, player_names, play_time_min, score_note, group_name, played_at, photo_url, review_text, created_at';

  async function getPlayRecordById(id) {
    const { data, error } = await db.from('game_play_records')
      .select(playRecordHubColumns)
      .eq('id', id)
      .maybeSingle();
    if (error) throw error;
    return data;
  }

  async function fetchPlayRecordPages(query) {
    const records = [];
    const batchSize = 100;
    let afterId = null;
    for (;;) {
      const page = query().order('id', { ascending: true }).limit(batchSize);
      const { data, error } = await (afterId == null ? page : page.gt('id', afterId));
      if (error) throw error;
      records.push(...(data || []));
      if (!data || data.length < batchSize) return records;
      afterId = data.at(-1).id;
    }
  }

  // 기록 보기에서는 전체를 조회하고, 최근 기록을 쓰는 호출은 건수 제한을 유지한다.
  async function getAllPlayRecordsForHub(limit = 200) {
    const query = () => db.from('game_play_records').select(playRecordHubColumns);
    if (limit === null) {
      const records = await fetchPlayRecordPages(query);
      return records.sort(comparePlayRecordsNewestFirst);
    }

    try {
      const { data, error } = await query()
        // nullsFirst:false — NULL이 선두를 먹으면 limit 절단이 엉뚱한 행을 남긴다
        .order('played_at', { ascending: false, nullsFirst: false })
        .order('created_at', { ascending: false })
        .limit(limit);
      if (error) console.error('[getAllPlayRecordsForHub]', error);
      // DB는 두 컬럼을 각각 정렬할 뿐 COALESCE 정렬을 못 한다 → 폴백 기준으로 한 번 더 세운다.
      return (data || []).sort(comparePlayRecordsNewestFirst);
    } catch (err) { console.error('[getAllPlayRecordsForHub]', err); return []; }
  }

  function comparePlayRecordsNewestFirst(a, b) {
    return playRecordSortDate(b).localeCompare(playRecordSortDate(a)) ||
      String(b.created_at || '').localeCompare(String(a.created_at || ''));
  }

  async function getGameReviews(gameId) {
    try {
      const { data, error } = await db.from('game_reviews')
        .select('id, user_id, nickname, content, created_at')
        .eq('game_id', gameId)
        .order('created_at', { ascending: false });
      if (error) console.error('[getGameReviews]', error);
      return data || [];
    } catch (err) { console.error('[getGameReviews]', err); return []; }
  }

  async function insertGameReview(gameId, content, nickname, userId) {
    try {
      const { error } = await db.from('game_reviews').insert({
        game_id: gameId, content, nickname: nickname || null, user_id: userId || null,
      });
      return error ? { error } : { success: true };
    } catch (e) { return { error: e }; }
  }

  async function deleteGameReview(id) {
    try {
      const { error } = await db.from('game_reviews').delete().eq('id', id);
      return error ? { error } : { success: true };
    } catch (e) { return { error: e }; }
  }

  // ── 업적/캐릭터 ────────────────────────────────────────────

  async function getUserAchievements(userId) {
    try {
      const { data, error } = await db.from('user_achievements')
        .select('achievement_id, earned_at')
        .eq('user_id', userId)
        .order('earned_at', { ascending: true });
      if (error) console.error('[getUserAchievements]', error);
      return (data || []).map(r => ({ id: r.achievement_id, earned_at: r.earned_at }));
    } catch (err) { console.error('[getUserAchievements]', err); return []; }
  }

  async function grantAchievement(userId, achievementId) {
    try {
      const { error } = await db.from('user_achievements').insert({ user_id: userId, achievement_id: achievementId });
      if (error) {
        // 23505 = UNIQUE 위반(이미 달성 = 정상 중복)만 조용히, 그 외는 컬럼오타·RLS 등 진짜 실패라 로그
        if (error.code !== '23505') console.error('[grantAchievement]', error);
        return false;
      }
      return true;
    } catch (err) { console.error('[grantAchievement]', err); return false; }
  }

  async function setRepAchievement(userId, achievementId) {
    try {
      const { error } = await db.from('profiles').update({ rep_achievement_id: achievementId }).eq('user_id', userId);
      if (error) console.error('[setRepAchievement]', error);
      return !error;
    } catch (err) { console.error('[setRepAchievement]', err); return false; }
  }

  async function getUserPlayCount(userId) {
    try {
      const { count, error } = await db.from('game_play_records').select('id', { count: 'exact', head: true }).eq('user_id', userId);
      if (error) console.error('[getUserPlayCount]', error);
      return count || 0;
    } catch (err) { console.error('[getUserPlayCount]', err); return 0; }
  }

  async function getUserDistinctGameCount(userId) {
    try {
      const { data, error } = await db.from('game_play_records').select('game_id').eq('user_id', userId);
      if (error) console.error('[getUserDistinctGameCount]', error);
      return new Set((data || []).map(r => r.game_id)).size;
    } catch (err) { console.error('[getUserDistinctGameCount]', err); return 0; }
  }

  // 기록자(user_id)뿐 아니라 player_names에 참여자로만 적힌 사람도 "플레이한 게임"에 잡는다.
  // getUserUniqueDayCount/getUserParticipationCount와 같은 패턴 — 여긴 그동안 기록자만 봤다.
  async function getUserPlayedGames(userId, nickname) {
    try {
      const { data: authorRows, error } = await db.from('game_play_records')
        .select('game_id, played_at, created_at')
        .eq('user_id', userId);
      if (error) console.error('[getUserPlayedGames]', error);
      let participantRows = [];
      if (nickname) {
        const { data, error: pErr } = await _getParticipantRows(userId, nickname, 'game_id, played_at, created_at');
        if (pErr) console.error('[getUserPlayedGames]', pErr);
        participantRows = data || [];
      }
      const byGame = new Map();
      for (const r of [...(authorRows || []), ...participantRows]) {
        const existing = byGame.get(r.game_id);
        if (!existing || playRecordSortDate(r) > playRecordSortDate(existing)) byGame.set(r.game_id, r);
      }
      return [...byGame.values()].sort((a, b) => playRecordSortDate(b).localeCompare(playRecordSortDate(a)));
    } catch (err) { console.error('[getUserPlayedGames]', err); return []; }
  }

  async function getUserPhotoCount(userId) {
    try {
      const { data, error } = await db.from('game_play_records').select('photo_url').eq('user_id', userId).not('photo_url', 'is', null);
      if (error) console.error('[getUserPhotoCount]', error);
      return (data || []).reduce((s, r) => {
        if (!r.photo_url) return s;
        try {
          const parsed = JSON.parse(r.photo_url);
          return s + (Array.isArray(parsed) ? parsed.length : 1);
        } catch (_) {
          // 사진 1장은 JSON 배열이 아니라 단일 URL 문자열로 저장된다 → parse 실패가 정상 경로.
          // 여기에 로그를 달면 정상 데이터마다 가짜 에러가 찍힌다(로그 아님, 의도된 분기).
          return s + (r.photo_url.trim() ? 1 : 0);
        }
      }, 0);
    } catch (err) { console.error('[getUserPhotoCount]', err); return 0; }
  }

  async function getUserRatingCount(userId) {
    try {
      const { count, error } = await db.from('game_ratings').select('id', { count: 'exact', head: true }).eq('user_id', userId);
      if (error) console.error('[getUserRatingCount]', error);
      return count || 0;
    } catch (err) { console.error('[getUserRatingCount]', err); return 0; }
  }

  async function getUserCommentCount(userId) {
    try {
      const { count, error } = await db.from('game_comments').select('id', { count: 'exact', head: true }).eq('user_id', userId);
      if (error) console.error('[getUserCommentCount]', error);
      return count || 0;
    } catch (err) { console.error('[getUserCommentCount]', err); return 0; }
  }

  async function getUserVisitCount(userId) {
    try {
      const { data, error } = await db.from('profiles').select('visit_count').eq('user_id', userId).maybeSingle();
      if (error) console.error('[getUserVisitCount]', error);
      return data?.visit_count || 0;
    } catch (err) { console.error('[getUserVisitCount]', err); return 0; }
  }

  async function getUserParticipationCount(userId, nickname) {
    if (!nickname) return 0;
    try {
      // 내 닉네임이 player_names에 포함된 기록 수 (내가 쓴 기록 포함)
      const { data, error } = await _getParticipantRows(userId, nickname, 'id');
      if (error) console.error('[getUserParticipationCount]', error);
      return data?.length || 0;
    } catch (err) { console.error('[getUserParticipationCount]', err); return 0; }
  }

  async function getUserFirstRecordCount(userId) {
    try {
      // 내가 작성한 기록들의 game_id를 가져옴
      const { data: myRecords, error: myErr } = await db.from('game_play_records')
        .select('game_id, created_at')
        .eq('user_id', String(userId));
      if (myErr) console.error('[getUserFirstRecordCount]', myErr);
      if (!myRecords || myRecords.length === 0) return 0;

      const myGameIds = [...new Set(myRecords.map(r => r.game_id))];

      // 해당 game_id들의 전체 기록 중 각 game_id별 가장 오래된 기록 조회
      const { data: allRecords, error: allErr } = await db.from('game_play_records')
        .select('game_id, user_id, created_at')
        .in('game_id', myGameIds)
        .order('created_at', { ascending: true })
        .limit(2000);
      if (allErr) console.error('[getUserFirstRecordCount]', allErr);

      if (!allRecords) return 0;

      // game_id별 최초 기록자 추출 (order ascending이므로 첫 번째가 최초)
      const firstByGame = {};
      for (const r of allRecords) {
        if (!firstByGame[r.game_id]) firstByGame[r.game_id] = r;
      }

      return Object.values(firstByGame)
        .filter(r => String(r.user_id) === String(userId))
        .length;
    } catch (err) { console.error('[getUserFirstRecordCount]', err); return 0; }
  }

  async function getRepAchievement(userId) {
    try {
      const { data, error } = await db.from('profiles').select('rep_achievement_id').eq('user_id', userId).maybeSingle();
      if (error) console.error('[getRepAchievement]', error);
      if (!data?.rep_achievement_id) return null;
      return { id: data.rep_achievement_id };
    } catch (err) { console.error('[getRepAchievement]', err); return null; }
  }

  // 대표 캐릭터 identity icon용 최소 batch read. 화면별 profiles 전체 조회를 피한다.
  async function getRepresentativeCharacters(userIds) {
    const ids = [...new Set((userIds || []).map(id => String(id || '').trim()).filter(Boolean))];
    if (!ids.length) return [];
    try {
      const { data, error } = await db.from('profiles')
        .select('user_id,rep_achievement_id')
        .in('user_id', ids);
      if (error) { console.error('[getRepresentativeCharacters]', error); return null; }
      return data || [];
    } catch (err) { console.error('[getRepresentativeCharacters]', err); return null; }
  }

  async function setRepTitle(userId, titleId) {
    try {
      const { error } = await db.from('profiles').update({ rep_title_id: titleId || null }).eq('user_id', userId);
      if (error) console.error('[setRepTitle]', error);
      return !error;
    } catch (err) { console.error('[setRepTitle]', err); return false; }
  }

  // ── 음료교환권 ──────────────────────────────────────────────────────────

  // 업적 달성 교환권 지급 (record_1 제외 — grantFirstPlayVoucher 경로 사용)
  // [임시] player_names 텍스트 기반 보조 판정 포함. 닉네임 변경/동명이인/부분매칭 오탐 가능성 있음.
  async function grantAchievementVoucher(userId, achievementId) {
    const _OWNER_ID = '4916417947';
    if (!userId || String(userId) === _OWNER_ID) return false;
    try {
      const { data: existing, error: existErr } = await db.from('voucher_log')
        .select('id').eq('user_id', String(userId)).eq('reason', 'achievement').eq('note', achievementId).maybeSingle();
      if (existErr) console.error('[grantAchievementVoucher]', existErr);
      if (existing) return false; // JS 1차 방어
      const nickname = window.getKakaoUser?.()?.nickname || null;
      const { error } = await db.from('voucher_log')
        .insert({ user_id: String(userId), delta: 1, reason: 'achievement', note: achievementId, nickname });
      if (error) {
        // 23505 = partial unique 위반(중복 지급 방어 = 정상)만 조용히, 그 외는 진짜 실패라 로그
        if (error.code !== '23505') console.error('[grantAchievementVoucher]', error);
        return false;
      }
      return true;
    } catch (err) { console.error('[grantAchievementVoucher]', err); return false; }
  }

  // 함께한 날 카운팅 — 매장에 함께한 고유 날짜 수
  // 기준: played_at 우선, 없으면 created_at KST 변환
  // [임시] user_id 작성자 + player_names 닉네임 보조 병행 판정.
  //        닉네임 변경/동명이인/부분매칭 오탐 가능성 있음.
  //        장기적으로 game_play_participants 테이블 전환 예정.
  async function getUserUniqueDayCount(userId, nickname) {
    try {
      const toDateStr = r => {
        if (r.played_at) return r.played_at;
        const d = new Date(r.created_at);
        d.setHours(d.getHours() + 9);
        return d.toISOString().slice(0, 10);
      };
      const { data: authorRows, error: authorErr } = await db.from('game_play_records')
        .select('played_at, created_at').eq('user_id', userId);
      if (authorErr) console.error('[getUserUniqueDayCount]', authorErr);
      const dateSet = new Set((authorRows || []).map(toDateStr));
      if (nickname) {
        const { data: participantRows, error: participantErr } = await _getParticipantRows(userId, nickname, 'played_at, created_at');
        if (participantErr) console.error('[getUserUniqueDayCount]', participantErr);
        (participantRows || []).forEach(r => dateSet.add(toDateStr(r)));
      }
      return dateSet.size;
    } catch (err) { console.error('[getUserUniqueDayCount]', err); return 0; }
  }

  async function grantFirstPlayVoucher(userId) {
    if (!userId) return false;
    try {
      const { data: existing, error: existErr } = await db.from('voucher_log')
        .select('id').eq('user_id', String(userId)).eq('reason', 'first_play').maybeSingle();
      if (existErr) console.error('[grantFirstPlayVoucher]', existErr);
      if (existing) return false; // JS 1차 방어
      const nickname = window.getKakaoUser?.()?.nickname || null;
      const { error } = await db.from('voucher_log')
        .insert({ user_id: String(userId), delta: 1, reason: 'first_play', nickname });
      if (error) {
        // 23505 = unique 위반(중복 지급 방어 = 정상)만 조용히, 그 외는 진짜 실패라 로그
        if (error.code !== '23505') console.error('[grantFirstPlayVoucher]', error);
        return false;
      }
      return true;
    } catch (err) { console.error('[grantFirstPlayVoucher]', err); return false; }
  }

  async function grantDevVoucher(userId) {
    try {
      const { error } = await db.from('voucher_log')
        .insert({ user_id: String(userId), delta: 1, reason: 'dev_test' });
      if (error) console.error('[grantDevVoucher]', error);
      return !error;
    } catch (err) { console.error('[grantDevVoucher]', err); return false; }
  }

  async function getVoucherBalance(userId) {
    try {
      const { data, error } = await db.from('voucher_log')
        .select('delta').eq('user_id', String(userId));
      if (error) console.error('[getVoucherBalance]', error);
      return (data || []).reduce((sum, r) => sum + r.delta, 0);
    } catch (err) { console.error('[getVoucherBalance]', err); return 0; }
  }

  async function getVoucherProducts() {
    try {
      const { data, error } = await db.from('voucher_products')
        .select('id, name, cost').eq('is_active', true).order('id');
      if (error) console.error('[getVoucherProducts]', error);
      return data || [];
    } catch (err) { console.error('[getVoucherProducts]', err); return []; }
  }

  async function redeemVoucher(userId, productId) {
    try {
      const { data: product, error: productErr } = await db.from('voucher_products')
        .select('cost, name').eq('id', productId).maybeSingle();
      if (productErr) console.error('[redeemVoucher]', productErr);
      if (!product) return { ok: false, reason: 'no_product' };
      const balance = await getVoucherBalance(userId);
      if (balance < product.cost) return { ok: false, reason: 'insufficient' };
      const nickname = window.getKakaoUser?.()?.nickname || null;
      const { error } = await db.from('voucher_log')
        .insert({ user_id: String(userId), delta: -product.cost, reason: 'redeem', product_id: productId, nickname, note: product.name });
      if (error) { console.error('[redeemVoucher]', error); return { ok: false, reason: 'db_error' }; }
      return { ok: true };
    } catch (err) { console.error('[redeemVoucher]', err); return { ok: false, reason: 'error' }; }
  }

  async function getVoucherHistory(userId, limit = 20) {
    try {
      const { data, error } = await db.from('voucher_log')
        .select('id, delta, reason, created_at, voucher_products(name)')
        .eq('user_id', String(userId))
        .order('created_at', { ascending: false })
        .limit(limit);
      if (error) console.error('[getVoucherHistory]', error);
      return data || [];
    } catch (err) { console.error('[getVoucherHistory]', err); return []; }
  }

  // ── 모임 플래너 ────────────────────────────────────────────

  async function getMeetingVotes(startDate, endDate) {
    try {
      const { data, error } = await db.from('meeting_votes')
        .select('vote_date, user_id, nickname, time_start, time_end, guest_count, game_style, game_style_custom, game_depth, play_traits, recruitment_message')
        .gte('vote_date', startDate)
        .lte('vote_date', endDate)
        .order('vote_date');
      if (error) console.error('[getMeetingVotes]', error);
      const votes = data || [];
      // meeting_votes.nickname은 등록 시점 복사본이라 이후 닉네임 변경을 따라가지 않는다.
      // 원본 행은 고치지 않고(js-api stable identity 계약) 표시값만 현재 공개 닉네임으로 바꾼다.
      const currentNicks = await _getCurrentNicknames(votes.map(v => v.user_id));
      for (const v of votes) {
        const current = currentNicks.get(String(v.user_id));
        if (current) v.nickname = current;
      }
      return votes;
    } catch (err) { console.error('[getMeetingVotes]', err); return []; }
  }

  // user_id → 현재 공개 닉네임. member_intros.nickname(공개 표시명 정본) → profiles.nickname 순.
  // 조회 실패 시 빈 Map — 호출부는 저장된 닉네임을 그대로 쓴다.
  async function _getCurrentNicknames(userIds) {
    const ids = [...new Set((userIds || []).filter(Boolean).map(String))];
    const map = new Map();
    if (!ids.length) return map;
    try {
      const [profileRes, introRes] = await Promise.all([
        db.from('profiles').select('user_id,nickname').in('user_id', ids),
        db.from('member_intros').select('user_id,nickname').in('user_id', ids),
      ]);
      if (profileRes.error) console.error('[_getCurrentNicknames:profiles]', profileRes.error);
      if (introRes.error) console.error('[_getCurrentNicknames:member_intros]', introRes.error);
      for (const p of profileRes.data || []) if (p.nickname) map.set(String(p.user_id), p.nickname);
      for (const i of introRes.data || []) if (i.nickname) map.set(String(i.user_id), i.nickname);
    } catch (err) { console.error('[_getCurrentNicknames]', err); }
    return map;
  }

  // 등록 1건 ≠ 방문 인원. 철수가 2명을 데려오면 등록은 1건이고 인원은 3명이다.
  // 「N명」을 세는 자리는 전부 이 둘만 쓴다 — 일부만 자체 계산하면 그 일부가 조용히 다른 답을 낸다.
  function getPartySize(vote) {
    const g = Number(vote?.guest_count);
    return 1 + (Number.isFinite(g) && g > 0 ? Math.floor(g) : 0);
  }

  // votes 배열의 총 방문 인원. UNIQUE(vote_date,user_id)라 같은 날 중복 행은 없지만,
  // 호출부가 여러 날짜를 섞어 넘길 수 있어 user_id 기준 dedupe 후 합산한다(기존 Set 의미 보존).
  function sumPartySize(votes) {
    if (!Array.isArray(votes) || !votes.length) return 0;
    const byUser = new Map();
    for (const v of votes) byUser.set(String(v.user_id), v);
    let total = 0;
    for (const v of byUser.values()) total += getPartySize(v);
    return total;
  }

  // guestCount(동반 인원 수)는 기본값 0 — 인자를 안 넘기는 기존 호출부는 동작이 바뀌지 않는다.
  // 상한 99는 DB CHECK와 같은 값(오타 방지). 음수·NaN·소수는 0/정수로 접는다.
  // 여러 날짜에 걸친 「이번주 인원」. 한 사람이 여러 날 등록해도 중복으로 세지 않도록
  // 유저별 **최대** 인원을 합산한다(월 3명·수 1명이면 그 사람 몫은 3).
  // sumPartySize와 다른 질문이다 — 저건 "그날 몇 명", 이건 "이 기간에 올 사람이 몇 명".
  // 동반이 전부 0이면 각자 1이 되어 옛 Set(user_id).size와 정확히 같다(회귀 없음).
  function sumWeeklyPartySize(votes) {
    if (!Array.isArray(votes) || !votes.length) return 0;
    const maxByUser = new Map();
    for (const v of votes) {
      const uid = String(v.user_id);
      const size = getPartySize(v);
      if (size > (maxByUser.get(uid) || 0)) maxByUser.set(uid, size);
    }
    let total = 0;
    for (const n of maxByUser.values()) total += n;
    return total;
  }

  async function upsertMeetingVote(userId, nickname, voteDate, timeStart, timeEnd, guestCount = 0, playIntent) {
    try {
      const g = Number(guestCount);
      const guest = Number.isFinite(g) && g > 0 ? Math.min(99, Math.floor(g)) : 0;
      const row = {
        vote_date: voteDate,
        user_id: String(userId),
        nickname,
        time_start: timeStart,
        time_end: timeEnd,
        guest_count: guest,
      };
      // 기존 호출은 playIntent를 생략한다. 이때 신규 필드를 payload에 넣지 않아
      // 이미 저장된 오늘의 판 의도를 의도치 않게 NULL/빈 배열로 덮지 않는다.
      if (playIntent && typeof playIntent === 'object') {
        const gameStyle = playIntent.gameStyle ?? null;
        const gameStyleCustom = String(playIntent.gameStyleCustom ?? '').trim().slice(0, 30);
        if (gameStyle === 'other' && !gameStyleCustom) {
          return { error: new Error('기타 게임 유형을 입력해주세요.') };
        }
        row.game_style = gameStyle;
        row.game_style_custom = gameStyle === 'other' ? gameStyleCustom : null;
        row.game_depth = playIntent.gameDepth ?? null;
        const playTraits = Array.isArray(playIntent.playTraits)
          ? [...new Set(playIntent.playTraits.map(value => String(value).trim()).filter(Boolean))]
          : [];
        const allowedPlayTraits = new Set(['beginner_welcome', 'new_game_ok', 'hard_game_learning_ok']);
        if (!playTraits.every(value => allowedPlayTraits.has(value))) {
          return { error: new Error('지원하지 않는 오늘의 플레이 성향입니다.') };
        }
        row.play_traits = playTraits;
        const message = String(playIntent.recruitmentMessage ?? '').trim();
        row.recruitment_message = message || null;
      }
      const { error } = await db.from('meeting_votes').upsert(row, { onConflict: 'vote_date,user_id' });
      return error ? { error } : { success: true };
    } catch (e) { return { error: e }; }
  }

  async function deleteMeetingVote(userId, voteDate) {
    try {
      const { error } = await db.from('meeting_votes')
        .delete()
        .eq('vote_date', voteDate)
        .eq('user_id', String(userId));
      // 참여 취소 시 그 날 하고싶은/배우고싶은 게임(meeting_vote_games)도 함께 제거 — orphan 방지
      const { error: vgErr } = await db.from('meeting_vote_games')
        .delete()
        .eq('vote_date', voteDate)
        .eq('user_id', String(userId));
      if (vgErr) console.error('[deleteMeetingVote] vote_games 정리 실패', vgErr);
      return error ? { error } : { success: true };
    } catch (e) { console.error('[deleteMeetingVote]', e); return { error: e }; }
  }

  // ── 모임 플래너 날짜별 게임 선호 (meeting_vote_games) ─────────────
  async function getMeetingVoteGames(startDate, endDate) {
    try {
      const { data, error } = await db.from('meeting_vote_games')
        .select('vote_date, user_id, list_type, game_id, custom_name, is_priority, player_condition')
        .gte('vote_date', startDate)
        .lte('vote_date', endDate)
        .order('vote_date');
      if (error) { console.error('[getMeetingVoteGames] DB error:', error); return []; }
      return data || [];
    } catch (e) { console.error('[getMeetingVoteGames] exception:', e); return []; }
  }

  async function addMeetingVoteGame(userId, voteDate, listType, gameId, customName) {
    if (!userId || !voteDate || (!gameId && !customName)) return { error: 'invalid' };
    try {
      const row = { user_id: String(userId), vote_date: voteDate, list_type: listType };
      if (gameId) row.game_id = gameId;
      if (customName) row.custom_name = customName;
      const { error } = await db.from('meeting_vote_games').insert(row);
      // 중복(23505)은 이미 등록된 것으로 간주해 성공 처리
      if (error && error.code === '23505') return { success: true };
      return error ? { error } : { success: true };
    } catch (e) { return { error: e }; }
  }

  async function setMeetingVoteGamePriority(userId, voteDate, gameId, customName, listType, isPriority) {
    if (!userId || !voteDate || (!gameId && !customName) || !listType) return { ok: false, reason: 'invalid' };
    try {
      // 1. 대상 행 존재 확인 (list_type 가드)
      let existQ = db.from('meeting_vote_games').select('id')
        .eq('user_id', String(userId)).eq('vote_date', voteDate).eq('list_type', listType);
      if (gameId) existQ = existQ.eq('game_id', gameId);
      else existQ = existQ.is('game_id', null).eq('custom_name', customName);
      const { data: existRows, error: existErr } = await existQ;
      if (existErr) return { ok: false, reason: 'db_error' };
      if (!existRows || existRows.length === 0) return { ok: false, reason: 'not_found' };

      // 2. max_priority 체크 (want+learn 합산)
      if (isPriority) {
        const { data: rows, error: cntErr } = await db.from('meeting_vote_games')
          .select('id')
          .eq('user_id', String(userId))
          .eq('vote_date', voteDate)
          .eq('is_priority', true);
        if (cntErr) return { ok: false, reason: 'db_error' };
        if ((rows || []).length >= 2) return { ok: false, reason: 'max_priority' };
      }

      // 3. UPDATE
      let q = db.from('meeting_vote_games')
        .update({ is_priority: isPriority })
        .eq('user_id', String(userId))
        .eq('vote_date', voteDate)
        .eq('list_type', listType)
        .select('id');
      if (gameId) q = q.eq('game_id', gameId);
      else q = q.is('game_id', null).eq('custom_name', customName);

      const { data, error } = await q;
      if (error) return { ok: false, reason: 'db_error' };
      if (!data || data.length === 0) return { ok: false, reason: 'not_found' };
      return { ok: true };
    } catch (err) { console.error('[setMeetingVoteGamePriority]', err); return { ok: false, reason: 'exception' }; }
  }

  async function setMeetingVoteGameCondition(userId, voteDate, gameId, customName, listType, condition) {
    if (!userId || !voteDate || (!gameId && !customName) || !listType || !condition) return { ok: false, reason: 'invalid' };
    try {
      // 1. 대상 행 존재 확인 (list_type 가드)
      let existQ = db.from('meeting_vote_games').select('id')
        .eq('user_id', String(userId)).eq('vote_date', voteDate).eq('list_type', listType);
      if (gameId) existQ = existQ.eq('game_id', gameId);
      else existQ = existQ.is('game_id', null).eq('custom_name', customName);
      const { data: existRows, error: existErr } = await existQ;
      if (existErr) return { ok: false, reason: 'db_error' };
      if (!existRows || existRows.length === 0) return { ok: false, reason: 'not_found' };

      // 2. UPDATE
      let q = db.from('meeting_vote_games')
        .update({ player_condition: condition })
        .eq('user_id', String(userId))
        .eq('vote_date', voteDate)
        .eq('list_type', listType)
        .select('id');
      if (gameId) q = q.eq('game_id', gameId);
      else q = q.is('game_id', null).eq('custom_name', customName);

      const { data, error } = await q;
      if (error) return { ok: false, reason: 'db_error' };
      if (!data || data.length === 0) return { ok: false, reason: 'not_found' };
      return { ok: true };
    } catch (e) { console.error('[setMeetingVoteGameCondition]', e); return { ok: false, reason: 'exception' }; }
  }

  async function removeMeetingVoteGame(userId, voteDate, listType, gameId, customName) {
    if (!userId || !voteDate) return { error: 'invalid' };
    try {
      let q = db.from('meeting_vote_games').delete()
        .eq('user_id', String(userId))
        .eq('vote_date', voteDate)
        .eq('list_type', listType);
      if (gameId) q = q.eq('game_id', gameId);
      else if (customName) q = q.eq('custom_name', customName).is('game_id', null);
      const { error } = await q;
      return error ? { error } : { success: true };
    } catch (e) { return { error: e }; }
  }
})();
