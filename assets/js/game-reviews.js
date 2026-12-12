(function () {

  // GR6: 파일 내부에서만 쓰이는 상태 — window 노출 제거(IIFE 내부화)
  let _prGroups, _prMoreOutsideClickBound, _refreshAutocompleteLists;
  let inputGroupName = '';
  let recordedGameIds = new Set();
  let recordedGamesRequest = 0;

  // ── helpers ─────────────────────────────────────────────────────

  let indexedCatalogue;
  let gamesById;
  function getGameName(id) {
    if (!id) return '알 수 없는 게임';
    const catalogue = window.COTTAGE_GAMES;
    if (!catalogue) return id;
    if (catalogue !== indexedCatalogue) {
      indexedCatalogue = catalogue;
      gamesById = new Map();
      for (const game of catalogue) {
        for (const key of [game.id, String(game.bggId)]) {
          if (!gamesById.has(key)) gamesById.set(key, game);
        }
      }
    }
    const game = gamesById.get(String(id));
    return game?.display || game?.titleKo || game?.titleEn || id;
  }

  function gameIdByName(name) {
    if (!window.COTTAGE_GAMES || !name) return name;
    const found = window.COTTAGE_GAMES.find(g => {
      const label = g.display || g.titleKo || g.titleEn || '';
      return label.trim() === name.trim();
    });
    return found ? (found.bggId || found.id) : name;
  }

  function gameNameSuggestions() {
    const catalogue = window.COTTAGE_GAMES || [];
    const ownedIds = new Set(catalogue.flatMap(game => [game.id, game.bggId]).filter(Boolean).map(String));
    const suggestions = new Map();
    const add = name => {
      const label = String(name ?? '').trim();
      const key = label.normalize('NFC').toLowerCase();
      if (key && !suggestions.has(key)) suggestions.set(key, label);
    };
    for (const game of catalogue) add(game.display || game.titleKo || game.titleEn);
    for (const id of recordedGameIds) {
      if (!ownedIds.has(String(id).trim())) add(id);
    }
    return [...suggestions.values()];
  }

  async function refreshRecordedGames() {
    const db = window._cottageSupabaseDb;
    if (!db) return;
    const request = ++recordedGamesRequest;
    try {
      const ids = new Set();
      const pageSize = 1000;
      let after = null;
      for (;;) {
        let query = db.from('game_play_records').select('game_id')
          .not('game_id', 'is', null).order('game_id', {ascending: true}).limit(pageSize);
        if (after !== null) query = query.gt('game_id', after);
        const {data, error} = await query;
        if (request !== recordedGamesRequest) return;
        if (error) throw error;
        for (const row of data) ids.add(row.game_id);
        if (data.length < pageSize) break;
        // 같은 게임의 기록이 페이지 경계에 걸쳐도 이름은 이미 수집했다.
        after = data.at(-1).game_id;
      }
      recordedGameIds = ids;
      const input = document.activeElement;
      if (input?.matches('.pr-game-name, .pie-game') && input.value.trim()) {
        input.dispatchEvent(new Event('input'));
      }
    } catch (error) {
      console.error('[refreshRecordedGames]', error);
    }
  }

  // 미보유 게임(표지 없음) 썸네일 플레이스홀더 — hero.png(= DEFAULT_GAME_IMAGE, 미보유 기록시트 헤더와 동일).
  // rootPath 전역이 script.js→script-nav.js 개명으로 깨져 있어 로컬에서 견고하게 계산.
  const GAME_LOGO_PLACEHOLDER = (() => {
    const el = document.querySelector('script[src*="assets/js/script-nav.js"]');
    const base = el ? el.src.replace(/assets\/js\/script-nav\.js.*$/, '') : '';
    return base + 'assets/images/main/hero.png';
  })();

  // 같은 날(+같은 모임) 안에서의 "입력한 순서" — id는 uuid라 순번을 못 주므로 created_at 오름차순.
  // getAllPlayRecordsForHub가 최신 플레이 날짜순으로 내려주는 걸 그대로 그룹에 밀어넣으면
  // 나중에 입력한 게임이 먼저 뜬다(2026-08-10 버그 리포트) — 표시 목록과 캡션 복사 둘 다
  // 이 정렬을 거친 배열을 받아야 첫 입력이 첫 줄로 나온다.
  function _byEntryOrderAsc(recs) {
    return (recs || []).slice().sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || '')));
  }

  function todayKst() {
    return new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
  }

  // toInitials, hangulMatch, attachAc, initTagInput, buildPhotoItemAdder,
  // parsePhotoUrls, buildPhotoHtml, openLightbox, getGameKeyById → play-records-utils.js 전역 사용

  // 참여자 이름 정규화 — 그룹핑 키 전용 (가나다순 정렬)
  function normalizeNames(raw) {
    if (!raw) return null;
    const parts = raw.split(',').map(s => s.trim()).filter(Boolean);
    if (!parts.length) return null;
    return parts.sort((a, b) => a.localeCompare(b, 'ko')).join(', ');
  }

  function showToast(msg) {
    const t = document.getElementById('prToast');
    t.textContent = msg;
    t.classList.remove('has-action');
    t.classList.add('show');
    setTimeout(() => t.classList.remove('show'), 2200);
  }

  function _showCuriousPlayedToast(gameName, gameId, userId, onDone) {
    const t = document.getElementById('prToast');
    const esc = s => window.escH(s);   // GS5: 정본 위임 (supabase-client.js)
    let resolved = false;
    const resolve = () => { if (!resolved) { resolved = true; t.classList.remove('show', 'has-action'); onDone?.(); } };

    const showMain = () => {
      t.innerHTML = `<button aria-label="알림 닫기" class="pr-toast-close-btn" type="button">✕</button>🎲 <b>${esc(gameName)}</b> 드디어 해보셨군요!<br><span style="font-size:12px;opacity:.85">궁금해요가 취소됐어요.</span><br><button class="pr-toast-action-btn">좋아하는 게임으로 추가하기</button>`;
      t.classList.add('show', 'has-action');
      t.querySelector('.pr-toast-action-btn')?.addEventListener('click', showConfirm);
      t.querySelector('.pr-toast-close-btn')?.addEventListener('click', resolve);
    };

    const showConfirm = () => {
      t.innerHTML = `<button aria-label="알림 닫기" class="pr-toast-close-btn" type="button">✕</button><span style="font-size:13px"><b>${esc(gameName)}</b>을<br>좋아하는 게임에 추가할까요?</span><br><button class="pr-toast-action-btn">✓ 추가하기</button> <button class="pr-toast-cancel-btn" type="button">취소</button>`;
      t.querySelector('.pr-toast-action-btn')?.addEventListener('click', () => {
        // Confirm at once; a failed save replaces this message with the error.
        t.classList.remove('has-action');
        t.textContent = '❤️ 좋아하는 게임에 추가됐어요!';
        setTimeout(resolve, 2000);
        void window.CottageDB.setMyGameStatus(userId, gameId, null, 'liked', true).then(result => {
          if (result.error) window.CottageDB.showGameStatusError(result, showToast);
        });
      });
      t.querySelector('.pr-toast-cancel-btn')?.addEventListener('click', resolve);
      t.querySelector('.pr-toast-close-btn')?.addEventListener('click', resolve);
    };

    showMain();
  }



  // ── entry point ──────────────────────────────────────────────────

  const root = document.getElementById('reviewRoot');

  // record_start는 '사용자가 기록 입력 화면에 실제로 들어온 시점'에만 쏜다.
  // 홈(index.html)이 이 페이지를 ?tab=input iframe으로 **미리 로드**하므로 초기화 시점에
  // 쏘면 홈을 열기만 해도 발사된다(발견 #25). 발사 지점은 아래 3곳뿐:
  //   ① 비embed 진입 + ?tab=input (게임시트 → 기록하기)
  //   ② 탭 클릭으로 '기록 입력' 전환
  //   ③ 부모가 모달을 input 탭으로 열 때(cottage-switch-tab) — 프리로드로 이미 활성이라
  //      ②의 click이 안 일어나는 경로다
  function trackRecordStart() { window.CottageDB?.trackEvent('record_start'); }

  function isEmbeddedRecordHub() {
    const queryEmbed = new URLSearchParams(location.search).get('embed');
    const hashEmbed = new URLSearchParams(location.hash.slice(1)).get('embed');
    // Live Server/extensionless redirect가 query/hash를 잃어도 부모 모달 iframe에서는
    // embed 동작을 유지한다. URL 표식은 직접 진입 호환용으로 계속 보존한다.
    return window.parent !== window
      || queryEmbed === '1' || queryEmbed === 'true' || hashEmbed === '1';
  }

  let tried = false;
  function tryInit() { if (tried) return; tried = true; initHub(); }
  window.addEventListener('kakao-auth-ready', tryInit);
  window.addEventListener('cottage-auth-changed', () => {
    renderInputPanel();
    const panel = document.getElementById('prPanelRecords');
    if (recordsData && panel?.classList.contains('is-active') &&
        panel.dataset.reviewUserId !== String(window.getKakaoUser?.()?.id || '')) {
      _pendingBoardState = _saveViewState(panel);
      renderRecords(recordsData);
    }
  });
  setTimeout(tryInit, 1200);

  // 홈 모달은 미리 로드한 문서에 탭과 대상 판을 전달한다.
  window.addEventListener('message', async e => {
    if (window.parent === window || e.source !== window.parent || e.origin !== location.origin) return;
    if (e.data?.type === 'cottage-hub-records-changed') {
      window.refreshPlayRecordsBoard?.();
    } else if (e.data?.type === 'cottage-switch-tab' && root) {
      const { tab: view, recordId, requestId } = e.data;
      if (view !== 'records' && view !== 'input') return;
      const tab = root.querySelector(`.pr-tab[data-tab="${view}"]`);
      if (!tab) return;
      const specificRecord = view === 'records' && /^\d+$/.test(recordId || '');
      const resetHomeTarget = alignHomeRecord;
      if (specificRecord || resetHomeTarget) {
        focusedRecordId = specificRecord ? recordId : '';
        recordTargetRequested = specificRecord;
        alignHomeRecord = specificRecord;
        recordTargetShown = false;
        currentView = 'date';
        _pendingBoardState = null;
        if (specificRecord && recordsData && !recordsData.some(row => String(row.id) === recordId)) {
          invalidateRecordsCache();
        }
        if (!specificRecord) document.scrollingElement?.scrollTo({ top: 0, behavior: 'instant' });
      }
      const changedTab = activateHubTab(tab);
      if (view === 'input') {
        trackRecordStart();
        if (window.getKakaoUser?.()) refreshRecordedGames();
      } else if (specificRecord) {
        await loadRecords();
      } else if (changedTab || resetHomeTarget) {
        void loadRecords();
      }
      window.parent.postMessage({ type: 'cottage-hub-tab-ready', tab: view, requestId }, location.origin);
    } else if (e.data?.type === 'cottage-close-lightbox') {
      document.querySelectorAll('.pr-lightbox').forEach(el => el.remove());
    }
  });

  function activateHubTab(tab) {
    if (tab.classList.contains('is-active')) return false;
    root.querySelector('.pr-tab.is-active')?.classList.remove('is-active');
    root.querySelector('.pr-panel.is-active')?.classList.remove('is-active');
    tab.classList.add('is-active');
    document.getElementById('prPanel' + cap(tab.dataset.tab)).classList.add('is-active');
    announceHubTab(tab.dataset.tab);
    return true;
  }

  // 헤더 메뉴의 「보기 · 남기기」가 지금 열린 탭을 현재 항목으로 표시하게 알린다(script-nav.js가 받는다).
  function announceHubTab(tab) {
    window.dispatchEvent(new CustomEvent('cottage-records-tab', { detail: { tab } }));
  }

  // ══════════════════════════════════════════════════════════════
  // HUB MODE (메인 플레이 기록 허브)
  // ══════════════════════════════════════════════════════════════

  function initHub() {
    document.title = '플레이 기록 | 코티지보드';

    const params = new URLSearchParams(location.search);
    const embedded = isEmbeddedRecordHub();
    if (embedded) document.body.classList.add('is-embedded', 'embed-mode');

    // 동호회 기록&사진에서 건너온 경우에만 복귀 링크. 홈이 이 페이지를 iframe으로 미리 로드하므로
    // embed 모드에선 띄우지 않는다(모달 안에 「돌아가기」가 뜨면 갈 곳이 없다).
    if (!embedded && !document.body.classList.contains('embed-mode')) window.renderCrossBackLink?.();
    const hashParams = new URLSearchParams(location.hash.slice(1));
    const recordParam = params.get('record') ?? hashParams.get('record');
    const meetingDate = params.get('meetingDate');
    focusedMeetingDate = recordParam === null && /^\d{4}-\d{2}-\d{2}$/.test(meetingDate || '') ? meetingDate : '';
    focusedMeetingGroup = focusedMeetingDate ? params.get('meetingGroup')?.trim() || '' : '';
    recordTargetRequested = recordParam !== null;
    alignHomeRecord = embedded && (params.get('align') ?? hashParams.get('align')) === 'home';
    focusedRecordId = /^\d+$/.test(recordParam || '') ? recordParam : '';
    onlyMyRecords = embedded && !!focusedRecordId && params.get('myRecords') === '1';
    const startInput = !recordTargetRequested && !focusedMeetingDate && (params.get('tab') === 'input' || hashParams.get('tab') === 'input');
    if (startInput && params.get('from') === 'club-history') inputGroupName = window.clubPlayGroup;
    // ① embed는 홈의 프리로드(사용자가 연 적 없음)라 제외 — 열릴 땐 ③으로 잡힌다
    if (startInput && !embedded) trackRecordStart();

    root.innerHTML = `
      <div class="pr-tabs">
        <button class="pr-tab${startInput ? '' : ' is-active'}" data-tab="records">기록 보기</button>
        <button class="pr-tab${startInput ? ' is-active' : ''}" data-tab="input">기록 남기기</button>
      </div>
      <div id="prPanelInput" class="pr-panel play-record-entry${startInput ? ' is-active' : ''}"></div>
      <div id="prPanelRecords" class="pr-panel${startInput ? '' : ' is-active'}"></div>`;

    root.querySelectorAll('.pr-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        if (!activateHubTab(tab)) {
          // iframe 자신의 스크롤 컨테이너만 처음으로 되돌린다. 입력값이나 탭 상태는 건드리지 않는다.
          if (embedded) document.scrollingElement?.scrollTo({ top: 0, behavior: 'smooth' });
          return;
        }
        if (tab.dataset.tab === 'records') loadRecords();
        if (tab.dataset.tab === 'input') {
          trackRecordStart();  // ②
          if (window.getKakaoUser?.()) refreshRecordedGames();
        }
      });
    });

    renderInputPanel();
    if (!embedded) announceHubTab(startInput ? 'input' : 'records');
    const loading = startInput ? Promise.resolve() : loadRecords();
    if (startInput && embedded) setTimeout(() => {
      if (!recordsData && !recordsLoading) void loadRecords();
    }, 4000);
    if (window.parent !== window) {
      const notifyReady = () => window.parent.postMessage({ type: 'cottage-hub-ready' }, location.origin);
      if (alignHomeRecord) void loading.then(() => requestAnimationFrame(notifyReady));
      else notifyReady();
    }
  }

  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

  // ── 기록 입력 탭 ─────────────────────────────────────────────

  function _buildGameRow(rowIdx, group) {
    const div = document.createElement('div');
    div.className = 'pr-game-row';
    const menuId = `prLastRecordMenu-${rowIdx}`;
    div.innerHTML = `
      ${window.buildRecentPlayField(menuId)}
      <button class="pr-same-as-above-btn pr-copy-above-btn" type="button">↑ 위와 동일 (인원·참여자)</button>
      <div class="pr-detail-grid">
        ${window.buildPlayCountField()}
        <div>
          <label class="pr-field-label">참여자</label>
          <div class="tag-input-wrap pr-names-wrap">
            <div class="tag-chips"></div>
            <input type="text" class="tag-text-input" placeholder="이름 입력 후 엔터">
            <input type="hidden" class="pr-names">
          </div>
        </div>
      </div>
      <div class="pr-row-head">
        <div class="pr-autocomplete-wrap">
          <input type="text" class="pr-game-name" placeholder="게임명 검색" autocomplete="off">
          <div class="pr-autocomplete-list"></div>
        </div>
        <button class="pr-rm-btn" type="button" title="삭제">✕</button>
      </div>
      <div class="pr-detail-grid">
        <div>
          <label class="pr-field-label">플레이 시간(분)</label>
          <input type="number" class="pr-time" placeholder="–" min="1">
        </div>
        ${window.buildPlayScoreField(`prScore-${rowIdx}`)}
      </div>
      <label class="pr-photo-trigger">
        📷 사진 추가 (선택, 여러 장)
        <input type="file" class="pr-photo" accept="image/*" multiple style="display:none">
      </label>
      <div class="pr-photo-grid"></div>
      <label class="pr-field-label">게임평 (선택)</label>
      <textarea class="pr-review-ta pr-review" placeholder="평가를 남겨주시면 다른 플레이어에게 도움이 돼요." rows="2"></textarea>`;

    // 게임명 자동완성
    attachAc(
      div.querySelector('.pr-game-name'),
      gameNameSuggestions,
      null,
      div.querySelector('.pr-row-head .pr-autocomplete-list')
    );

    const countPicker = window.bindPlayCountField(div.querySelector('.play-record-count'));
    div._score = window.bindPlayScoreField(div, div.querySelector('.play-record-count-value'));

    const photoInput = div.querySelector('.pr-photo');
    const photoGrid  = div.querySelector('.pr-photo-grid');
    div._photoFiles  = [];
    const addPhotoItem = buildPhotoItemAdder(photoGrid, div._photoFiles, 5);

    photoInput.addEventListener('change', async () => {
      for (const f of Array.from(photoInput.files)) await addPhotoItem(f);
      photoInput.value = '';
    });

    const setParticipantNames = initTagInput(div.querySelector('.pr-names-wrap'), div.querySelector('.pr-names'), undefined, name => {
      if (window._prPlayerNames && !window._prPlayerNames.includes(name)) {
        window._prPlayerNames.push(name);
      }
    });

    // 참여자 이름 자동완성 — 콤마 구분 조합 선택 시 개별 칩으로 분리
    attachAc(
      div.querySelector('.tag-text-input'),
      () => {
        const added = [...div.querySelectorAll('.pr-names-wrap .tag-chip')].map(c => c.dataset.val.trim().toLowerCase());
        return (window._prPlayerNames || []).filter(s =>
          !s.split(',').map(n => n.trim().toLowerCase()).some(n => n && added.includes(n))
        );
      },
      s => {
        const ti = div.querySelector('.tag-text-input');
        s.split(',').forEach(name => {
          name = name.trim();
          if (!name) return;
          ti.value = name;
          ti.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
        });
      },
      div.querySelector('.pr-names-wrap')
    );

    const fillCountAndNames = (count, names) => {
      countPicker.set(count);
      setParticipantNames(names);
      div.querySelector('.pr-names-wrap .pr-autocomplete-list')?.classList.remove('is-open');
    };

    const closeMenu = window.bindRecentPlayField(div.querySelector('.pr-last-record-wrap'), group, fillCountAndNames,
      (user, selectedGroup) => window.getRecentRecordSetups(user, selectedGroup, recordsData, _profileNickMap));

    div.querySelector('.pr-copy-above-btn').addEventListener('click', event => {
      const aboveRow = div.previousElementSibling;
      if (!aboveRow) return;
      fillCountAndNames(aboveRow.querySelector('.play-record-count-value').value, aboveRow.querySelector('.pr-names').value);
      event.currentTarget.focus({ preventScroll: true });
    });

    div.querySelector('.pr-rm-btn').addEventListener('click', () => {
      closeMenu();
      window.revokePhotoGridBlobs?.(div);
      div.remove();
    });
    document.getElementById('prGameRows').appendChild(div);
  }

  async function renderInputPanel() {
    const panel = document.getElementById('prPanelInput');
    if (!panel) return;

    const user = window.getKakaoUser?.();
    if (!user) {
      panel.innerHTML = `<div class="pr-login-notice">
        <p>로그인하면 플레이 기록을 남길 수 있어요.</p>
        <button class="btn primary-btn" style="margin-top:14px;font-size:13px;padding:8px 18px;min-width:0" onclick="window.kakaoLogin?.()">카카오 로그인</button>
      </div>`;
      return;
    }

    refreshRecordedGames();
    const groups = await window.CottageDB?.getGroupNames() || [];
    if (!groups.includes(window.clubPlayGroup)) groups.unshift(window.clubPlayGroup);
    _prGroups = groups;
    window._prPlayerNames = await window.CottageDB?.getPlayerNames() || [];
    const voucherHistory = await window.CottageDB?.getVoucherHistory?.(String(user.id), 1000) || [];
    if (String(window.getKakaoUser?.()?.id || '') !== String(user.id)) return;
    const hasFirstPlayVoucher = voucherHistory.some((item) => item.reason === 'first_play' && Number(item.delta) > 0);

    async function refreshAutocompleteLists() {
      const fresh = await window.CottageDB?.getGroupNames() || [];
      if (!fresh.includes(window.clubPlayGroup)) fresh.unshift(window.clubPlayGroup);
      _prGroups = fresh;
      window._prPlayerNames = await window.CottageDB?.getPlayerNames() || [];
      _refreshAutocompleteLists = refreshAutocompleteLists;
    }
    _refreshAutocompleteLists = refreshAutocompleteLists;

    panel.innerHTML = `
      ${hasFirstPlayVoucher ? '' : '<p class="pr-reward-note">🎁 첫 플레이 기록 작성 시 음료 교환권 1장 지급!</p>'}
      <div class="pr-meta-grid">
        <div>
          <label class="pr-field-label" for="prDate">날짜</label>
          <input type="date" id="prDate" value="${todayKst()}">
        </div>
        ${window.buildPlayGroupField('prGroup')}
      </div>

      <div class="pr-game-rows" id="prGameRows"></div>
      <button class="pr-add-btn" id="prAddBtn" type="button">+ 게임 추가</button>
      <button class="pr-submit-btn" id="prSaveBtn" type="button">저장하기</button>`;

    const group = window.bindPlayGroupField(panel.querySelector('.play-record-group'), () => _prGroups);
    group.reset(inputGroupName);

    let rowIdx = 0;
    const addRow = () => _buildGameRow(++rowIdx, group);
    addRow();

    document.getElementById('prAddBtn').addEventListener('click', addRow);
    document.getElementById('prSaveBtn').addEventListener('click', () => _submitInputRows(user, addRow, group));
  }

  // 그룹명 목록은 _prGroups로 참조 — renderInputPanel의 지역 groups와 같은 배열 객체다.
  // _refreshAutocompleteLists()가 _prGroups를 새 배열로 갈아끼우지만 호출~push 사이에
  // await가 없어, push는 항상 갈아끼우기 전 배열에 닿는다(기존 동작과 동일).
  async function _submitInputRows(user, addRow, group) {
    if (window.CottageDB?.isUserBanned?.()) { showToast('⛔ 이용이 제한된 계정입니다.'); return; }
    const dateVal = document.getElementById('prDate').value || todayKst();
    const groupVal = group.value();
    const rows = document.querySelectorAll('#prGameRows .pr-game-row');

    const entries = [];
    // 이름만 비고 다른 칸(인원/시간/참여자/점수/후기/사진)에 뭔가 입력된 행은 그냥 건너뛰면
    // 그 내용이 통째로 사라진다(2026-08-18 사용자 리포트: 게임 2개 동시 작성 중 1개 제목을
    // 빠뜨렸더니 그 기록 전체가 조용히 증발). 완전히 빈 행(=쓰지 않은 여분 행)만 조용히 skip하고,
    // 뭔가 입력됐는데 이름만 없는 행은 저장을 막고 알려준다.
    let firstEmptyTitleRow = null;
    let rowNum = 0;
    for (const row of rows) {
      rowNum++;
      const name = row.querySelector('.pr-game-name').value.trim();
      const playerCount = Number(row.querySelector('.play-record-count-value').value) || null;
      const time = row.querySelector('.pr-time').value.trim();
      const names = row.querySelector('.pr-names').value.trim();
      const score = row._score.value();
      const review = row.querySelector('.pr-review').value.trim();
      const hasPhotos = (row._photoFiles || []).length > 0;

      if (!name) {
        const hasOtherData = playerCount || time || names || score || review || hasPhotos;
        if (hasOtherData && !firstEmptyTitleRow) firstEmptyTitleRow = { rowNum, input: row.querySelector('.pr-game-name') };
        continue;
      }
      if (!row._score.validate()) return;
      entries.push({
        id: gameIdByName(name),
        label: name,
        count: playerCount,
        time: parseInt(time) || null,
        names: names || null,
        score: score.split(/\n+/).map(s=>s.trim()).filter(Boolean).join(' / ') || null,
        review: review || null,
        photoFiles: row._photoFiles || [],
      });
    }

    if (firstEmptyTitleRow) {
      alert(`${firstEmptyTitleRow.rowNum}번째 게임에 내용을 입력했는데 게임 이름이 비어 있어요.\n저장할 수 없습니다 — 게임 이름을 입력해주세요.`);
      firstEmptyTitleRow.input.focus();
      return;
    }

    if (!entries.length) { alert('게임을 하나 이상 입력해주세요.'); return; }
    if (!group.validate()) return;

    const btn = document.getElementById('prSaveBtn');
    btn.disabled = true; btn.textContent = '저장 중...';

    let ok = true;
    let savedAny = false;
    const curiousHits = [];
    let curiousGames = [];
    try {
      curiousGames = await window.CottageDB.getUserCuriousGamesAll(user.id);
    } catch (error) { console.error('[record reaction lookup]', error); }
    const notedCuriosity = new Set();
    for (const e of entries) {
      let photoUrl = null;
      if (e.photoFiles?.length) {
        const uploaded = [];
        for (const pf of e.photoFiles) {
          const url = await window.CottageDB.uploadPlayPhoto(pf, user.id);
          if (url) uploaded.push(url);
          else showToast('⚠️ 사진 업로드 실패 (Storage 정책 확인 필요)');
        }
        if (uploaded.length === 1) photoUrl = uploaded[0];
        else if (uploaded.length > 1) photoUrl = JSON.stringify(uploaded);
      }
      const res = await window.CottageDB.recordGamePlay(
        e.id, e.count, e.names, e.time, e.score,
        user.nickname, user.id, groupVal || null, dateVal, photoUrl, e.review || null
      );
      if (res?.error) { ok = false; continue; }
      if (res?.success) {
        recordedGameIds.add(e.id);
        savedAny = true;
        const key = getGameKeyById(e.id);
        const isCurious = curiousGames.some(game => (key && game.game_id === key)
          || (!game.game_id && game.custom_name?.normalize('NFC').trim().toLowerCase() === String(e.id).normalize('NFC').trim().toLowerCase()));
        const hitKey = key || String(e.id);
        if (isCurious && !notedCuriosity.has(hitKey)) {
          notedCuriosity.add(hitKey);
          curiousHits.push({ label: e.label, id: e.id });
        }
      }
    }
    if (savedAny) refreshRecordedGames();

    btn.disabled = false; btn.textContent = '저장하기';

    if (ok) {
      showToast('저장됐어요!'); _refreshAutocompleteLists?.();
      window.CottageDB?.trackEvent('record_complete');
      window.revokePhotoGridBlobs?.(document.getElementById('prGameRows'));
      document.getElementById('prGameRows').innerHTML = '';
      addRow();
      group.reset(inputGroupName);
      if (groupVal && !_prGroups.includes(groupVal)) _prGroups.push(groupVal);
      invalidateRecordsCache();
      const recTab = root.querySelector('[data-tab="records"]');
      if (recTab) recTab.click();

      if (curiousHits.length) {
        let idx = 0;
        const showNext = () => {
          if (idx >= curiousHits.length) return;
          const game = curiousHits[idx++];
          _showCuriousPlayedToast(game.label, game.id, String(user.id), showNext);
        };
        setTimeout(showNext, 2400);
      }
    } else {
      alert('일부 저장에 실패했어요. 다시 시도해주세요.');
    }
  }

    // ── 기록 보기 탭 ─────────────────────────────────────────────

  let recordsLoading = null;
  let recordsData = null;
  let currentView = 'date';
  let focusedRecordId = '';
  let focusedMeetingDate = '';
  let focusedMeetingGroup = '';
  let linkedMeetingGroups = new Map();
  let recordTargetRequested = false;
  let recordTargetShown = false;
  let alignHomeRecord = false;
  // 회원 전체의 현재 닉네임·본명 → userId. loadRecords에서 1회 채운다(renderRecords는 7곳에서 불리는
  // 동기 재렌더라 그 안에서 조회하면 안 됨). 참여자 태그 클릭 진입점이 이 맵을 쓴다.
  let _profileNickMap = new Map();
  function _setUniqueNicknameMap(map, nickname, userId) {
    const key = window.normalizeNick(nickname);
    const id = String(userId);
    if (!key) return;
    if (!map.has(key)) map.set(key, id);
    else if (map.get(key) !== id) map.set(key, null);
  }
  // (014) 기록 id → 그 기록에 매인 게임평(game_comments.record_id) 배열. loadRecords에서 1회 로드,
  // buildSessionBody가 동기로 읽는다. 위 맵과 같은 이유로 여기 한 번만 조회한다.
  let _recordCommentsMap = new Map();
  let recordCommentsRevision = 0;
  // 게임평/사진 추가 등 전체 리로드(refreshPlayRecordsBoard) 시 펼침·스크롤 보존용.
  // loadRecords가 "불러오는 중"으로 DOM을 지우기 전에 _saveViewState 결과를 여기 담아두고,
  // 재렌더가 끝나는 renderRecords 끝에서 _restoreViewState로 되살린다(동기 편집 경로가 쓰는 것과 같은 헬퍼).
  let _pendingBoardState = null;
  let latestRecordsLoad = 0;
  let latestRecordsRender = 0;

  async function loadHubRecords() {
    const db = window.CottageDB;
    const records = await db.getAllPlayRecordsForHub(null);
    if (!focusedRecordId || records.some(record => String(record.id) === focusedRecordId)) return records;
    // 전체 조회 직후 추가된 기록도 직접 링크로 열 수 있게 한다.
    try {
      const record = await db.getPlayRecordById(focusedRecordId);
      return record ? [...records, record] : records;
    } catch (error) {
      console.error('[loadHubRecords:target]', error);
      return records;
    }
  }

  function invalidateRecordsCache() {
    ++latestRecordsLoad;
    ++latestRecordsRender;
    recordsLoading = null;
    recordsData = null;
  }

  async function loadRecords() {
    const render = ++latestRecordsRender;
    if (recordsData === null && !recordsLoading) {
      const load = ++latestRecordsLoad;
      const panel = document.getElementById('prPanelRecords');
      panel._stopDateNavigation?.();
      panel.innerHTML = '<p class="pr-empty">불러오는 중...</p>';
      recordsLoading = fetchRecords(load, panel).finally(() => {
        if (load === latestRecordsLoad) recordsLoading = null;
      });
    }
    await recordsLoading;
    if (render !== latestRecordsRender || recordsData === null) return;
    try {
      await renderRecords(recordsData);
    } catch (error) {
      if (render !== latestRecordsRender) return;
      console.error('[loadRecords:render]', error);
      invalidateRecordsCache();
      document.getElementById('prPanelRecords').innerHTML = '<p class="pr-empty">불러오기 실패</p>';
    }
  }

  async function fetchRecords(load, panel) {
    try {
      const [_recs, _profiles] = await Promise.all([
        loadHubRecords(),
        window.CottageDB?.getAllProfiles?.() || Promise.resolve([]),
      ]);
      if (load !== latestRecordsLoad) return;
      // 기록과 게임평을 함께 반영해 겹친 새로고침에서 댓글이 섞이지 않게 한다.
      const meetingRecords = loadLinkedMeetingGroups(_recs, focusedMeetingDate, focusedMeetingGroup);
      const commentsByRecord = new Map();
      try {
        const _recIds = (_recs || []).map(r => r.id).filter(id => id != null);
        const _rComments = await window.CottageDB?.getRecordComments?.(_recIds) || [];
        for (const c of _rComments) {
          const k = String(c.record_id);
          if (!commentsByRecord.has(k)) commentsByRecord.set(k, []);
          commentsByRecord.get(k).push(c);
        }
      } catch (e) { console.error('[loadRecords:recordComments]', e); }
      const meetingGroups = await meetingRecords;
      if (load !== latestRecordsLoad) return;
      recordsData = _recs;
      linkedMeetingGroups = meetingGroups;
      _profileNickMap = buildPlayParticipantNickMap(_profiles);
      _recordCommentsMap = commentsByRecord;
    } catch (err) {
      if (load !== latestRecordsLoad) return;
      console.error(err);
      recordsData = null;
      panel.innerHTML = '<p class="pr-empty">불러오기 실패</p>';
    }
  }

  async function loadLinkedMeetingGroups(records, meetingDate, meetingGroup) {
    const groups = new Map();
    const db = window._cottageSupabaseDb;
    if (!meetingDate || !db) return groups;
    // A confirmed session supplies the group for plays on this date and the date for undated plays.
    const candidates = records.filter(record => !record.played_at ||
      (meetingGroup && record.played_at === meetingDate && record.group_name?.trim() !== meetingGroup))
      .map(record => record.id);
    try {
      for (let offset = 0; offset < candidates.length; offset += 100) {
        const { data, error } = await db.from('play_meeting_records')
          .select('record_id, session:play_meeting_sessions(meeting_date, group_name)')
          .in('record_id', candidates.slice(offset, offset + 100));
        if (error) {
          if (!['42P01', 'PGRST205'].includes(error.code)) console.error('[loadRecords:meetingDate]', error);
          break;
        }
        for (const link of data || []) {
          if (link.session?.meeting_date === meetingDate) {
            groups.set(String(link.record_id), link.session.group_name?.trim() || '');
          }
        }
      }
    } catch (error) { console.error('[loadRecords:meetingDate]', error); }
    return groups;
  }

  function dateForRecordBoard(record) {
    if (!record.played_at && focusedMeetingDate && linkedMeetingGroups.has(String(record.id))) return focusedMeetingDate;
    return window.CottageDB.playRecordSortDate(record);
  }

  // 게임(기록)시트 ⋯메뉴(사진/게임평/세션참여)로 기록이 바뀌면 game-sheet.js가 이 훅을 호출 →
  // 게시판 캐시 무효화 후, 기록 탭이 열려있으면 즉시 리로드(닫혀있으면 다음에 열 때 새로 로드).
  window.refreshPlayRecordsBoard = () => {
    const panel = document.getElementById('prPanelRecords');
    const active = panel?.classList.contains('is-active');
    // DOM을 "불러오는 중"으로 지우기 전에 펼침·스크롤을 캡처 → 재렌더 끝에서 복원(사진 추가 등 리로드 경로)
    if (active && recordsData !== null && !_pendingBoardState) _pendingBoardState = _saveViewState(panel);
    invalidateRecordsCache();
    if (active) loadRecords();
  };

  // (014) 한 기록에 매인 게임평 한 줄의 HTML — buildSessionBody와 surgical 삽입이 공유(사본 금지).
  // 플레이기록게시판에서는 작성자 본인만 ⋯(수정·삭제)를 본다(2026-07-27 사용자 결정 — 오너 모더레이션은
  // 게임 시트 쪽 게임평 목록(game-sheet.js initSheetComments)으로 옮겼다. 사진 삭제 canDelPhoto은 별개 유지).
  function _linkedReviewHtml(c, recordId, user) {
    const canManage = !!(user && c.user_id && String(c.user_id) === String(user.id));
    return window.buildPlayRecordReviewHtml(c, { recordId, canManage });
  }
  // 삽입/재렌더 공통 바인딩: 작성자 이름 클릭 + ⋯ 메뉴(토글/수정/삭제)
  function _bindLinkedReview(scope) {
    scope.querySelectorAll('.pr-rec-reviewer[data-user-id]').forEach(span => {
      span.style.cursor = 'pointer';
      span.addEventListener('click', e => { e.stopPropagation(); window.openOtherProfileSheet?.(span.dataset.userId); });
    });
    scope.querySelectorAll('.pr-rev-menu-btn').forEach(btn => btn.addEventListener('click', _onRevMenuToggle));
    scope.querySelectorAll('.pr-rev-edit').forEach(btn => btn.addEventListener('click', _onEditLinkedReview));
    scope.querySelectorAll('.pr-rev-del').forEach(btn => btn.addEventListener('click', _onDeleteLinkedReview));
  }
  function _closeRevMenus() {
    document.querySelectorAll('.pr-rev-menu-wrap.is-open').forEach(w => w.classList.remove('is-open'));
  }
  function _onRevMenuToggle(e) {
    e.stopPropagation();
    const wrap = e.currentTarget.closest('.pr-rev-menu-wrap');
    const open = wrap.classList.contains('is-open');
    _closeRevMenus();
    if (!open) wrap.classList.add('is-open');
  }
  async function _onDeleteLinkedReview(e) {
    e.stopPropagation();
    _closeRevMenus();
    const p = e.currentTarget.closest('.pr-rec-review');
    if (!p) return;
    if (!confirm('이 게임평을 삭제할까요?')) return;
    const res = await window.CottageDB?.deleteComment(p.dataset.commentId);
    if (res?.error) { alert('게임평 삭제에 실패했어요.'); return; }
    const k = String(p.dataset.recordId);
    if (_recordCommentsMap.has(k)) _recordCommentsMap.set(k, _recordCommentsMap.get(k).filter(c => String(c.id) !== String(p.dataset.commentId)));
    p.remove();
    if (recordsData) {
      const panel = document.getElementById('prPanelRecords');
      _pendingBoardState = _saveViewState(panel);
      renderRecords(recordsData);
    }
  }
  // 인라인 수정 — 게임평 텍스트를 그 자리에서 textarea로. 저장 시 updateComment 후 그 줄만 갱신.
  function _onEditLinkedReview(e) {
    e.stopPropagation();
    _closeRevMenus();
    const p = e.currentTarget.closest('.pr-rec-review');
    if (!p || p.querySelector('.pr-rev-edit-wrap')) return;   // 이미 편집 중이면 무시
    const commentId = p.dataset.commentId;
    const recordId = p.dataset.recordId;
    const textSpan = p.querySelector('.pr-rev-text');
    const cur = textSpan ? textSpan.textContent : '';
    const wrap = document.createElement('span');
    wrap.className = 'pr-rev-edit-wrap';
    wrap.innerHTML = `<textarea class="pr-rev-edit-area" rows="2" aria-label="게임평 수정"></textarea><span class="pr-rev-edit-actions"><button class="pr-rev-edit-save" type="button">저장</button><button class="pr-rev-edit-cancel" type="button">취소</button></span>`;
    const ta = wrap.querySelector('.pr-rev-edit-area');
    ta.value = cur;
    if (textSpan) { textSpan.style.display = 'none'; textSpan.after(wrap); }
    ta.focus();
    const done = () => { wrap.remove(); if (textSpan) textSpan.style.display = ''; };
    wrap.querySelector('.pr-rev-edit-cancel').addEventListener('click', ev => { ev.stopPropagation(); done(); });
    wrap.querySelector('.pr-rev-edit-save').addEventListener('click', async ev => {
      ev.stopPropagation();
      const nt = ta.value.trim();
      if (!nt) { alert('게임평 내용을 입력해주세요.'); return; }
      if (nt === cur) { done(); return; }
      const res = await window.CottageDB?.updateComment(commentId, nt);
      if (res?.error) { alert('게임평 수정에 실패했어요.'); return; }
      if (textSpan) textSpan.textContent = nt;
      const arr = _recordCommentsMap.get(String(recordId));
      if (arr) { const c = arr.find(x => String(x.id) === String(commentId)); if (c) { c.comment_text = nt; recordCommentsRevision++; } }
      done();
    });
  }
  // 게임평을 기록에 매단 직후, 게시판을 다시 그리지 않고 그 기록 줄에만 한 줄 꽂는다(위치 이동 없음).
  window.addRecordCommentToBoard = (recordId, comment) => {
    if (!recordId || !comment) return;
    const k = String(recordId);
    if (recordsData) {   // 캐시에도 반영(다음 전체 렌더 일관성)
      if (!_recordCommentsMap.has(k)) _recordCommentsMap.set(k, []);
      if (!_recordCommentsMap.get(k).some(c => String(c.id) === String(comment.id))) {
        _recordCommentsMap.get(k).push(comment);
        recordCommentsRevision++;
      }
    }
    const panel = document.getElementById('prPanelRecords');
    if (!panel) return;
    const user = window.getKakaoUser?.();
    panel.querySelectorAll('.pr-rec-row').forEach(row => {
      if (String(row.dataset.id) !== k) return;
      const reviews = row.querySelector('.pr-rec-reviews');
      if (!reviews) return;
      if ([...reviews.querySelectorAll('.pr-rec-review--linked')].some(review => review.dataset.commentId === String(comment.id))) return;
      const action = reviews.querySelector('.record-review-action');
      const html = _linkedReviewHtml(comment, recordId, user);
      if (action) action.insertAdjacentHTML('beforebegin', html);
      else reviews.insertAdjacentHTML('beforeend', html);
      const review = action ? action.previousElementSibling : reviews.lastElementChild;
      if (user?.id && String(comment.user_id) === String(user.id)) {
        action?.remove();
        row.querySelector('[onclick="onOpenCommentInput(this)"]')?.remove();
      } else {
        const button = action?.querySelector('.record-review-open');
        if (button) button.textContent = '나도 게임평 쓰기';
      }
      _bindLinkedReview(review);
      void window.CottageAchievements?.hydrateIdentityIcons?.(review);
    });
  };

  function _saveViewState(panel) {
    const _openSess = new Set(
      [...panel.querySelectorAll('.pr-session.is-open')]
        .map(el => el.querySelector('.pr-session-date')?.textContent?.trim()).filter(Boolean)
    );
    const _openSub = new Set(
      [...panel.querySelectorAll('.pr-sub-session.is-open')]
        .map(el => el.dataset.date).filter(Boolean)
    );
    const _openMonth = new Set(
      [...panel.querySelectorAll('.pr-month-session.is-open')]
        .map(el => el.querySelector('.pr-month-label')?.textContent?.trim()).filter(Boolean)
    );
    return { _openSess, _openSub, _openMonth, _sy: window.scrollY };
  }

  function _restoreViewState(panel, _openSess, _openSub, _sy, _openMonth) {
    const embeddedDateView = currentView === 'date';
    if (embeddedDateView) {
      // 과거에는 여러 달이 열린 상태도 저장될 수 있었다. 모달 날짜별 보기로 복원할 땐
      // 가장 최근 DOM 순서의 한 달만 되살려 single-open 계약을 넘기지 않는다.
      const restoredMonth = [...panel.querySelectorAll('.pr-session--bydate')]
        .find(el => _openSess.has(el.querySelector('.pr-session-date')?.textContent?.trim()));
      if (restoredMonth) {
        panel.querySelectorAll('.pr-session--bydate').forEach(el => {
          const open = el === restoredMonth;
          el.classList.toggle('is-open', open);
          el.querySelector('.pr-session-toggle')?.setAttribute('aria-expanded', String(open));
        });
      }
    }
    panel.querySelectorAll('.pr-session').forEach(el => {
      if (embeddedDateView && el.classList.contains('pr-session--bydate')) return;
      if (_openSess.has(el.querySelector('.pr-session-date')?.textContent?.trim())) el.classList.add('is-open');
    });
    if (embeddedDateView) {
      const dates = [...panel.querySelectorAll('.pr-sub-session')];
      const restoredSub = dates.find(el => _openSub.has(el.dataset.date));
      dates.forEach(el => {
        const open = el === restoredSub;
        el.classList.toggle('is-open', open);
        el.querySelector('.pr-sub-toggle')?.setAttribute('aria-expanded', String(open));
      });
    } else {
      panel.querySelectorAll('.pr-sub-session').forEach(el => {
        if (_openSub.has(el.dataset.date)) el.classList.add('is-open');
      });
    }
    if (_openMonth) {
      panel.querySelectorAll('.pr-month-session').forEach(el => {
        if (_openMonth.has(el.querySelector('.pr-month-label')?.textContent?.trim())) el.classList.add('is-open');
      });
    }
    panel.querySelectorAll('.pr-sub-session.is-open').forEach(hydrateRecordDate);
    setTimeout(() => window.scrollTo(0, _sy), 0);
  }

  let _nickUserMap = new Map();

  // 기록 사진 라이트박스 — 공용 openRecordLightbox(play-records-utils)에 캡션 생성기와
  // 삭제 후 갱신만 주입. 라이트박스 구성·삭제 DB 반영은 공용 쪽이 담당.
  function _openRecordLightbox(wrap, row, startIdx, panel) {
    window.openRecordLightbox?.(wrap, row, startIdx, {
      gameInfo: true,
      buildCaption: _recCaption,
      onAfterDelete: (recId, newUrl) => {
        const idx = recordsData?.findIndex(r => String(r.id) === String(recId));
        if (idx != null && idx !== -1) recordsData[idx].photo_url = newUrl;
        const { _openSess, _openSub, _openMonth, _sy } = _saveViewState(panel);
        renderRecords(recordsData);
        _restoreViewState(panel, _openSess, _openSub, _sy, _openMonth);
      },
    });
  }

  // 라이트박스 캡션 — rec만 받는 순수 함수
  function _recCaption(rec) {
    const esc = s => window.escH(s);   // GS5: 정본 위임 (supabase-client.js)
    const lines = [];
    if (rec.nick) lines.push(esc(rec.nick));
    const dateStr = window.formatPlayDateLabel(rec.date);
    const line1 = [rec.group, dateStr].filter(Boolean).join(' · ');
    if (line1) lines.push(esc(line1));
    const line2 = [rec.count ? rec.count + '명' : '', rec.names, rec.time ? rec.time + '분' : ''].filter(Boolean).join(' · ');
    if (line2) lines.push(esc(line2));
    if (rec.score) lines.push(esc(rec.score));
    return lines.join('<br>');
  }

  // 기록 행의 ✏️ 수정 → 인라인 폼 생성·바인딩. panel/user는 renderRecords의 지역이라 파라미터로 받는다.
  function _openInlineEditForm(btn, panel, user) {
    const row = btn.closest('.pr-rec-row');
    if (row.querySelector('.pr-inline-edit')) return;
    let rec = {};
    // 같은 코드가 방금 써넣은 dataset이라 실패하면 직렬화 쪽 버그일 가능성이 높다 — 로그로 남긴다
    try { rec = JSON.parse(row.dataset.record || '{}'); } catch (err) { console.error('[_openInlineEditForm] record parse', err); }
    const form = document.createElement('div');
    form.className = 'pr-inline-edit';
    // 현재 게임 표시 이름
    const currentGameDisplay = getGameName(rec.gameId || '');
    form.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
        <span style="font-size:12px;font-weight:700;color:var(--muted)">기록 수정</span>
        <button class="pr-inline-cancel-top" type="button" style="font-size:12px;background:none;border:1px solid var(--border,#e8e4dc);border-radius:6px;padding:3px 10px;cursor:pointer;color:var(--muted);font-family:inherit">✕ 취소</button>
      </div>
      <label for="pie-game-${btn.dataset.id}" style="font-size:11px;color:var(--muted);font-weight:700;color:#c0392b">🎲 게임명 수정</label>
      <input id="pie-game-${btn.dataset.id}" name="pie-game" class="pie-game" placeholder="게임명 검색" value="${escH(currentGameDisplay)}" autocomplete="off" style="border-color:#c0392b">
      <label for="pie-names-text-${btn.dataset.id}" style="font-size:11px;color:var(--muted)">참여자</label>
      <div class="tag-input-wrap pie-names-wrap">
        <div class="tag-chips"></div>
        <input id="pie-names-text-${btn.dataset.id}" type="text" class="tag-text-input" placeholder="이름 입력 후 엔터">
        <input type="hidden" name="pie-names" class="pie-names">
      </div>
      <label for="pie-count-${btn.dataset.id}" style="font-size:11px;color:var(--muted)">인원수</label>
      <input id="pie-count-${btn.dataset.id}" name="pie-count" class="pie-count" type="number" placeholder="명" value="${escH(String(rec.count||''))}">
      <label for="pie-time-${btn.dataset.id}" style="font-size:11px;color:var(--muted)">플레이 시간(분)</label>
      <input id="pie-time-${btn.dataset.id}" name="pie-time" class="pie-time" type="number" placeholder="분" value="${escH(String(rec.time||''))}">
      ${window.buildPlayScoreField(`pie-score-${btn.dataset.id}`)}
      <label for="pie-group-${btn.dataset.id}" style="font-size:11px;color:var(--muted)">모임명</label>
      <input id="pie-group-${btn.dataset.id}" name="pie-group" class="pie-group" placeholder="예: 코티지보드 동호회" value="${escH(rec.group||'')}">
      <label for="pie-date-${btn.dataset.id}" style="font-size:11px;color:var(--muted)">날짜</label>
      <input id="pie-date-${btn.dataset.id}" name="pie-date" class="pie-date" type="date" value="${escH(rec.date||'')}">
      <label for="pie-review-${btn.dataset.id}" style="font-size:11px;color:var(--muted)">게임평 (선택)</label>
      <textarea id="pie-review-${btn.dataset.id}" name="pie-review" class="pie-review" placeholder="평가를 남겨주시면 다른 플레이어에게 도움이 돼요.">${escH(rec.review||'')}</textarea>
      <label style="font-size:11px;color:var(--muted)">사진</label>
      <div class="pie-cur-photos" style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:4px">
        ${parsePhotoUrls(rec.photo).map(u => `<div class="pie-existing-item" data-url="${escH(u)}" style="position:relative;width:80px;height:80px;flex-shrink:0"><img src="${escH(u)}" style="width:100%;height:100%;object-fit:cover;border-radius:7px;display:block"><button aria-label="사진 빼기" type="button" class="pr-photo-item-del pie-existing-del">×</button></div>`).join('')}
      </div>
      <div class="pr-photo-grid pie-new-grid"></div>
      <label class="pr-photo-trigger">📷 사진 추가<input type="file" class="pie-photo-file" accept="image/*" multiple style="display:none"></label>
      <div class="pr-inline-edit-actions">
        <button class="pr-inline-cancel" type="button">취소</button>
        <button class="pr-inline-save" type="button">저장</button>
      </div>`;
    row.querySelector('.pr-rec-main').appendChild(form);
    row.classList.add('is-editing');
    const score = window.bindPlayScoreField(form, form.querySelector('.pie-count'));
    score.reset(rec.score || '');

    attachAc(form.querySelector('.pie-game'), gameNameSuggestions);

    // 모임명 자동완성
    attachAc(form.querySelector('.pie-group'), () => _prGroups || []);

    // 참여자 태그칩 (등록폼과 동일 방식, 기존 값 초기 로드)
    initTagInput(form.querySelector('.pie-names-wrap'), form.querySelector('.pie-names'), rec.names || '');
    attachAc(
      form.querySelector('.pie-names-wrap .tag-text-input'),
      () => {
        const added = [...form.querySelectorAll('.pie-names-wrap .tag-chip')].map(c => c.dataset.val.trim().toLowerCase());
        return (window._prPlayerNames || []).filter(s =>
          !s.split(',').map(n => n.trim().toLowerCase()).some(n => n && added.includes(n))
        );
      },
      s => {
        const ti = form.querySelector('.pie-names-wrap .tag-text-input');
        s.split(',').forEach(name => {
          name = name.trim();
          if (!name) return;
          ti.value = name;
          ti.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
        });
      },
      form.querySelector('.pie-names-wrap')
    );

    // 기존 사진 개별 삭제
    form.querySelectorAll('.pie-existing-del').forEach(btn => {
      btn.addEventListener('click', () => btn.closest('.pie-existing-item').remove());
    });

    // 새 사진 추가 (다중)
    const piePhotoFile = form.querySelector('.pie-photo-file');
    const pieNewGrid = form.querySelector('.pie-new-grid');
    const pieNewFiles = [];

    const addPieNewItem = buildPhotoItemAdder(pieNewGrid, pieNewFiles);

    if (piePhotoFile) {
      piePhotoFile.addEventListener('change', async () => {
        for (const f of Array.from(piePhotoFile.files)) await addPieNewItem(f);
        piePhotoFile.value = '';
      });
    }

    form.querySelector('.pr-inline-cancel').addEventListener('click', () => { window.revokePhotoGridBlobs?.(form); form.remove(); row.classList.remove('is-editing'); });
    form.querySelector('.pr-inline-cancel-top').addEventListener('click', () => { window.revokePhotoGridBlobs?.(form); form.remove(); row.classList.remove('is-editing'); });
    form.querySelector('.pr-inline-save').addEventListener('click', async () => {
      if (!score.validate()) return;
      const saveBtn = form.querySelector('.pr-inline-save');
      saveBtn.disabled = true;
      const gameDisplayInput = form.querySelector('.pie-game').value.trim();
      const newGameId = gameIdByName(gameDisplayInput);
      // 사진 처리 — 남은 기존 URL + 새 업로드 URL 합산
      const remainingUrls = [...form.querySelectorAll('.pie-existing-item')].map(el => el.dataset.url).filter(Boolean);
      const uploadedUrls = [];
      let uploadErr = false;
      for (const pf of pieNewFiles) {
        const url = await window.CottageDB.uploadPlayPhoto(pf, user.id);
        if (url) uploadedUrls.push(url);
        else uploadErr = true;
      }
      if (uploadErr) { saveBtn.disabled = false; alert('사진 업로드에 실패했습니다.'); return; }
      const allPhotoUrls = [...remainingUrls, ...uploadedUrls];
      let photoUrlUpd = null;
      if (allPhotoUrls.length === 1) photoUrlUpd = allPhotoUrls[0];
      else if (allPhotoUrls.length > 1) photoUrlUpd = JSON.stringify(allPhotoUrls);

      const updFields = {
        player_names: form.querySelector('.pie-names').value.trim() || null,
        player_count: parseInt(form.querySelector('.pie-count').value) || null,
        play_time_min: parseInt(form.querySelector('.pie-time').value) || null,
        score_note: score.value().split(/\n+/).map(s=>s.trim()).filter(Boolean).join(' / ') || null,
        group_name: form.querySelector('.pie-group').value.trim() || null,
        played_at: form.querySelector('.pie-date').value || null,
        review_text: form.querySelector('.pie-review').value.trim() || null,
        ...(newGameId ? { game_id: newGameId } : {}),
        photo_url: photoUrlUpd,
      };
      const res = await window.CottageDB?.updateGamePlay(btn.dataset.id, updFields);
      if (!res?.error) {
        const idx = recordsData.findIndex(r => String(r.id) === String(btn.dataset.id));
        if (idx !== -1) Object.assign(recordsData[idx], updFields);
        refreshRecordedGames();
        const { _openSess, _openSub, _openMonth, _sy } = _saveViewState(panel);
        renderRecords(recordsData); _refreshAutocompleteLists?.();
        _restoreViewState(panel, _openSess, _openSub, _sy, _openMonth);
      } else {
        saveBtn.disabled = false;
        alert('수정에 실패했습니다.');
      }
    });
  }

  const autoAdvanceViews = new Map();
  let onlyMyRecords = false;

  function renderRecords(data, { viewCache = { revision: recordCommentsRevision, html: new Map() }, preparedView } = {}) {
    const panel = document.getElementById('prPanelRecords');
    const previousAutoAdvance = panel.querySelector('.pr-auto-advance');
    if (previousAutoAdvance) {
      autoAdvanceViews.set(previousAutoAdvance.dataset.view, previousAutoAdvance.getAttribute('aria-checked') === 'true');
    }
    panel._stopDateNavigation?.();
    // 전체 리로드 경로가 미리 담아둔 펼침·스크롤 상태(있으면). 여기서 꺼내 비워 다음 렌더로 새지 않게 한다.
    const _restoreState = _pendingBoardState; _pendingBoardState = null;
    const user = window.getKakaoUser?.();
    panel.dataset.reviewUserId = String(user?.id || '');

    // identity 별칭 → userId 맵: 회원 전체(현재 닉네임·본명)를 깔고, 기록의 recorder 정보(당시 닉네임)로 보강.
    // 종전엔 recorder만 썼는데, 그러면 "기록을 한 번도 등록한 적 없는 회원"이 맵에 없어 참여자로
    // 태그만 된 이름이 조용히 클릭 불가였다(커서도 안 바뀜). 반대로 profiles만 쓰면 닉네임을 바꾼
    // 회원의 옛 이름(player_names에 텍스트로 박혀 있음)이 안 잡히므로 둘 다 필요하다.
    if (!viewCache.html.size) {
      _nickUserMap = new Map(_profileNickMap);
      for (const r of data || []) {
        if (r.user_id && r.nickname) _setUniqueNicknameMap(_nickUserMap, r.nickname, r.user_id);
      }
    }

    if (onlyMyRecords) data = (data || []).filter(record => canWriteRecordReview(record, user, _nickUserMap));

    const toggleHtml = `<div class="pr-view-toggle rec-tab-row" role="group" aria-label="플레이 기록 보기 방식">
      <button class="pr-vt-btn rec-tab-btn ${currentView === 'date' ? 'is-active' : ''}" type="button" data-view="date" aria-pressed="${currentView === 'date'}">날짜별</button>
      <button class="pr-vt-btn rec-tab-btn ${currentView === 'group' ? 'is-active' : ''}" type="button" data-view="group" aria-pressed="${currentView === 'group'}">모임별</button>
      <button class="pr-vt-btn rec-tab-btn ${currentView === 'game' ? 'is-active' : ''}" type="button" data-view="game" aria-pressed="${currentView === 'game'}">게임별</button>
      ${currentView === 'date' ? '' : `<button class="adjacent-tab-arrow" type="button" data-tab-step="-1" aria-label="${currentView === 'group' ? '날짜별 보기' : '모임별 보기'}">‹</button>`}
      ${currentView === 'game' ? '' : `<button class="adjacent-tab-arrow" type="button" data-tab-step="1" aria-label="${currentView === 'date' ? '모임별 보기' : '게임별 보기'}">›</button>`}
    </div>`;

    const targetRecord = recordTargetRequested && data?.find(record => String(record.id) === focusedRecordId);
    const targetDate = currentView === 'date' && focusedMeetingDate &&
      data?.some(record => dateForRecordBoard(record) === focusedMeetingDate) ? focusedMeetingDate : '';
    const missingTarget = recordTargetRequested && !targetRecord
      ? '<p class="pr-empty">해당 플레이 기록을 찾을 수 없어요.</p>'
      : focusedMeetingDate && currentView === 'date' && !targetDate
        ? '<p class="pr-empty">해당 날짜의 플레이 기록을 찾을 수 없어요.</p>' : '';
    const initialDate = recordTargetShown ? '' : targetDate ||
      (targetRecord ? window.CottageDB.playRecordSortDate(targetRecord) || '?' : '');
    panel.innerHTML = toggleHtml + '<div class="tab-page-stage"></div>';
    const stage = panel.querySelector('.tab-page-stage');
    const content = preparedView || buildRecordViewPage(currentView, data, user, initialDate, viewCache);
    for (const node of content.querySelectorAll('[data-record-preview-id]')) {
      node.id = node.dataset.recordPreviewId;
      delete node.dataset.recordPreviewId;
    }
    if (missingTarget) content.querySelector('.pr-view-options').insertAdjacentHTML('afterend', missingTarget);
    stage.append(content);
    const recordDate = targetRecord && window.CottageDB.playRecordSortDate(targetRecord);
    for (const date of new Set([targetDate, recordDate].filter(Boolean))) {
      content.querySelectorAll(`.pr-sub-session[data-date="${CSS.escape(date)}"]`).forEach(mountRecordDate);
    }
    panel.querySelector('.pr-my-records').addEventListener('click', () => {
      if (!onlyMyRecords && !window.getKakaoUser?.()) { window.requireLogin?.(() => {}); return; }
      onlyMyRecords = !onlyMyRecords;
      recordTargetRequested = false;
      focusedMeetingDate = '';
      focusedMeetingGroup = '';
      alignHomeRecord = false;
      renderRecords(recordsData);
      panel.querySelector('.pr-my-records')?.focus({ preventScroll: true });
    });
    let initialAnchor;
    if (targetDate) {
      const dateCard = panel.querySelector(`.pr-sub-session[data-date="${targetDate}"]`);
      const meetingCard = focusedMeetingGroup && dateCard && Array.from(dateCard.querySelectorAll('.pr-group-card--moim'))
        .find(card => card.dataset.recordGroup === focusedMeetingGroup);
      if (meetingCard) meetingCard.classList.add('is-record-target-card');
      if (dateCard && !recordTargetShown) {
        recordTargetShown = true;
        initialAnchor = meetingCard || dateCard.querySelector('.pr-sub-hd');
      }
    }
    if (targetRecord) {
      const target = panel.querySelector(`.pr-rec-row[data-id="${focusedRecordId}"]`);
      if (target) {
        target.classList.add('is-record-target');
        const card = target.closest('.pr-group-card');
        const firstInMeeting = card?.querySelector('.pr-rec-row') === target;
        let highlightedStart;
        if (!alignHomeRecord) {
          card?.classList.add('is-record-target-card');
        } else if (firstInMeeting && card.classList.contains('pr-group-card--moim')) {
          const section = target.parentElement;
          const people = section.querySelector(':scope > .pr-player-header');
          highlightedStart = document.createElement('div');
          highlightedStart.className = 'pr-record-target-start';
          highlightedStart.append(card.querySelector('.pr-moim-header'));
          if (people) highlightedStart.append(people);
          highlightedStart.append(target);
          card.prepend(highlightedStart);
          if (!section.childElementCount) section.remove();
        }
        if (!recordTargetShown && currentView === 'date') {
          recordTargetShown = true;
          if (alignHomeRecord) {
            const date = target.closest('.pr-sub-session');
            initialAnchor = date.querySelector('.pr-rec-row') === target
              ? date.querySelector('.pr-sub-hd') : highlightedStart || target;
          } else {
            const scrollTarget = firstInMeeting ? card : target;
            requestAnimationFrame(() => scrollTarget.scrollIntoView({
              block: firstInMeeting ? 'start' : 'nearest',
              behavior: 'instant',
            }));
          }
        }
      }
    }
    bindToggle(panel, stage, data, user, initialDate, viewCache);

    const openLatestDate = month => {
      if (!month) return;
      month.querySelectorAll('.pr-sub-session.is-open').forEach(el => el.classList.remove('is-open'));
      month.querySelectorAll('.pr-sub-toggle').forEach(btn => { btn.setAttribute('aria-expanded', 'false'); });
      const latest = month.querySelector('.pr-sub-session');
      if (latest) {
        hydrateRecordDate(latest);
        latest.classList.add('is-open');
      }
      const latestToggle = latest?.querySelector('.pr-sub-toggle');
      if (latestToggle) { latestToggle.setAttribute('aria-expanded', 'true'); }
    };
    const compensateHeaderPosition = (header, beforeTop) => {
      const scroller = document.scrollingElement;
      if (!scroller || beforeTop == null) return;
      void panel.offsetHeight;
      const shift = header.getBoundingClientRect().top - beforeTop;
      if (shift < 0) {
        // 전역 html{scroll-behavior:smooth}가 위치 보정까지 애니메이션으로 만들면
        // 닫히는 항목과 보정이 서로 다른 프레임에 보여 화면이 흔들린다.
        const previousBehavior = scroller.style.scrollBehavior;
        scroller.style.scrollBehavior = 'auto';
        scroller.scrollTop = Math.max(0, scroller.scrollTop + shift);
        scroller.style.scrollBehavior = previousBehavior;
      }
    };
    const hasOpenAbove = (selector, target, beforeTop) => [...panel.querySelectorAll(selector)]
      .some(el => el !== target && el.getBoundingClientRect().top < beforeTop);
    const bindViewportPress = header => {
      let pressedTop = null;
      header.addEventListener('pointerdown', () => { pressedTop = header.getBoundingClientRect().top; });
      header.addEventListener('mousedown', event => event.preventDefault());
      return () => {
        const top = pressedTop ?? header.getBoundingClientRect().top;
        pressedTop = null;
        return top;
      };
    };
    panel.querySelectorAll('.pr-session--bydate > .pr-session-hd').forEach(hd => {
  hd.addEventListener('pointerdown', () => { hd._prPressedTop = hd.getBoundingClientRect().top; });
  hd.addEventListener('mousedown', event => event.preventDefault());
});

    if (!panel.dataset.monthAccordionBound) {
      panel.dataset.monthAccordionBound = '1';
      panel.addEventListener('click', event => {
        const hd = event.target.closest('.pr-session--bydate > .pr-session-hd');
const toggle = hd?.querySelector('.pr-session-toggle');
        if (!hd || !panel.contains(hd)) return;
        const session = hd.closest('.pr-session--bydate');
        if (currentView !== 'date' || !session) return;
        event.preventDefault();
        hd.blur();
        const wasOpen = session.classList.contains('is-open');
        const targetTopBefore = hd._prPressedTop ?? hd.getBoundingClientRect().top;
        hd._prPressedTop = null;
        const shouldCompensate = hasOpenAbove('.pr-session--bydate.is-open', session, targetTopBefore);
        panel.querySelectorAll('.pr-session--bydate.is-open').forEach(el => el.classList.remove('is-open'));
        if (wasOpen) { toggle.setAttribute('aria-expanded', 'false'); return; }
        if (shouldCompensate) compensateHeaderPosition(hd, targetTopBefore);
        session.classList.add('is-open');
        toggle.setAttribute('aria-expanded', 'true');
        requestAnimationFrame(() => openLatestDate(session));
      });
    }
    panel.querySelectorAll('.pr-session:not(.pr-session--bydate) > .pr-session-hd').forEach(hd => {
  const toggle = hd.querySelector('.pr-session-toggle');
  const getPressedTop = bindViewportPress(hd);

  hd.addEventListener('click', event => {
        event.preventDefault();
        hd.blur();
        const session = hd.closest('.pr-session');
        if (!session) return;
        const wasOpen = session.classList.contains('is-open');
        if (wasOpen) {
          session.classList.remove('is-open');
          toggle.setAttribute('aria-expanded', 'false');
          getPressedTop();
          return;
        }
        const targetTopBefore = getPressedTop();
        const shouldCompensate = hasOpenAbove('.pr-session:not(.pr-session--bydate).is-open', session, targetTopBefore);
        panel.querySelectorAll('.pr-session:not(.pr-session--bydate).is-open')
          .forEach(el => el.classList.remove('is-open'));
        if (shouldCompensate) compensateHeaderPosition(hd, targetTopBefore);
        session.classList.add('is-open');
        toggle.setAttribute('aria-expanded', 'true');
        const month = session.querySelector('.pr-month-session');
        if (month) {
          month.classList.add('is-open');
          openLatestDate(month);
        }
      });
    });
    panel.querySelectorAll('.pr-month-hd').forEach(hd => {
  const toggle = hd.querySelector('.pr-month-toggle');
  const getPressedTop = bindViewportPress(hd);

  hd.addEventListener('click', event => {
        event.preventDefault();
        hd.blur();
        const month = hd.closest('.pr-month-session');
        const group = month?.closest('.pr-session');
        if (!month || !group) return;
        const wasOpen = month.classList.contains('is-open');
        const targetTopBefore = getPressedTop();
        const shouldCompensate = hasOpenAbove('.pr-month-session.is-open', month, targetTopBefore);
        group.querySelectorAll('.pr-month-session.is-open').forEach(el => el.classList.remove('is-open'));
        if (!wasOpen) {
          if (shouldCompensate) compensateHeaderPosition(hd, targetTopBefore);
          month.classList.add('is-open');
          toggle.setAttribute('aria-expanded', 'true');
          requestAnimationFrame(() => openLatestDate(month));
        } else {
          toggle.setAttribute('aria-expanded', 'false');
          getPressedTop();
        }
      });
    });
    panel.querySelectorAll('.pr-sub-hd').forEach(hd => {
  const toggle = hd.querySelector('.pr-sub-toggle');
  const getPressedTop = bindViewportPress(hd);

  hd.addEventListener('click', event => {
        event.preventDefault();
        hd.blur();
        const sub = hd.closest('.pr-sub-session');
        const month = sub?.closest('.pr-session--bydate');
        const groupMonth = sub?.closest('.pr-month-session');
        if (!sub) return;
        if (currentView === 'group' && groupMonth) {
          const wasOpen = sub.classList.contains('is-open');
          const targetTopBefore = getPressedTop();
          const shouldCompensate = hasOpenAbove('.pr-sub-session.is-open', sub, targetTopBefore);
          groupMonth.querySelectorAll('.pr-sub-session.is-open').forEach(el => el.classList.remove('is-open'));
          if (!wasOpen) {
            if (shouldCompensate) compensateHeaderPosition(hd, targetTopBefore);
            requestAnimationFrame(() => {
              hydrateRecordDate(sub);
              sub.classList.add('is-open');
            });
            toggle.setAttribute('aria-expanded', 'true');
          } else {
            toggle.setAttribute('aria-expanded', 'false');
            getPressedTop();
          }
          return;
        }
        if (currentView !== 'date' || !month) {
          sub.classList.toggle('is-open');
          const isOpen = sub.classList.contains('is-open');
          if (isOpen) hydrateRecordDate(sub);
          toggle.setAttribute('aria-expanded', String(isOpen));
          getPressedTop();
          return;
        }
        const wasOpen = sub.classList.contains('is-open');
        const targetTopBefore = getPressedTop();
        const shouldCompensate = hasOpenAbove('.pr-session--bydate .pr-sub-session.is-open', sub, targetTopBefore);
        panel.querySelectorAll('.pr-session--bydate .pr-sub-session.is-open')
          .forEach(el => {
            el.classList.remove('is-open');
            el.querySelector('.pr-sub-toggle')?.setAttribute('aria-expanded', 'false');
          });
        if (!wasOpen) {
          if (shouldCompensate) compensateHeaderPosition(hd, targetTopBefore);
          // 2단계: 위치 보정이 끝난 다음 frame에 새 내용만 펼친다.
          requestAnimationFrame(() => {
            hydrateRecordDate(sub);
            sub.classList.add('is-open');
          });
          toggle.setAttribute('aria-expanded', 'true');
        }
      });
    });

    panel.querySelectorAll('.pr-dates-more-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const wrap = btn.closest('.pr-dates-more');
        wrap.classList.toggle('is-open');
        btn.textContent = wrap.classList.contains('is-open')
          ? '접기 ▲'
          : '전체보기 ▼';
      });
    });
    if (!_prMoreOutsideClickBound) {
      _prMoreOutsideClickBound = true;
      document.addEventListener('click', () => {
        document.querySelectorAll('.pr-rec-more.is-open').forEach(m => {
          m.classList.remove('is-open');
          const mm = m.querySelector('.pr-rec-more-menu');
          if (mm) mm.removeAttribute('style');
        });
        window.untrackMoreMenu?.();
        _closeRevMenus();   // 게임평 ⋯ 메뉴도 바깥 클릭에 닫는다
      });
    }

    const identityReady = bindRecordDetails(panel, panel, user);

    // URL 딥링크: ?group=X&date=YYYY-MM-DD → 해당 그룹+날짜 자동 확장
    if (currentView === 'group') {
      const urlP = new URLSearchParams(location.search);
      const urlGroup = urlP.get('group');
      const urlDate  = urlP.get('date');
      if (urlGroup) {
        panel.querySelectorAll('.pr-session').forEach(session => {
          const lbl = session.querySelector('.pr-session-date')?.textContent?.trim();
          if (lbl !== urlGroup) return;
          session.classList.add('is-open');
          if (urlDate) {
            // hidden dates("이전 N회 더 보기") 안에 있으면 먼저 펼침
            const moreWrap = session.querySelector('.pr-dates-more');
            if (moreWrap?.querySelector(`[data-date="${urlDate}"]`)) moreWrap.classList.add('is-open');
            const sub = session.querySelector(`.pr-sub-session[data-date="${urlDate}"]`);
            if (sub) {
              hydrateRecordDate(sub);
              sub.classList.add('is-open');
              setTimeout(() => sub.scrollIntoView({ behavior: 'smooth', block: 'start' }), 250);
            } else {
              setTimeout(() => session.scrollIntoView({ behavior: 'smooth', block: 'start' }), 250);
            }
          } else {
            setTimeout(() => session.scrollIntoView({ behavior: 'smooth', block: 'start' }), 250);
          }
        });
      }
    }
    // 전체 리로드(refreshPlayRecordsBoard) 경로: 지웠던 펼침·스크롤을 복원(동기 편집 경로와 같은 헬퍼)
    if (_restoreState) _restoreViewState(panel, _restoreState._openSess, _restoreState._openSub, _restoreState._sy, _restoreState._openMonth);
    if (currentView === 'game') bindRecordedGameNavigation(panel);
    else if (initialAnchor) {
      return Promise.allSettled([identityReady, document.fonts?.ready]).then(() => {
        if (!initialAnchor.isConnected) return;
        panel._stopDateNavigation = bindBoardDateNavigation(panel, currentView, initialAnchor);
      });
    } else panel._stopDateNavigation = bindBoardDateNavigation(panel, currentView);
  }

  function bindRecordDetails(scope, panel, user) {
    // 참여자 이름 클릭 → 해당 회원 읽기전용 보드 열기
    window.bindPlayRecordPeople?.(scope, _nickUserMap);
    const identityReady = window.CottageAchievements?.hydrateIdentityIcons?.(scope);
    // ⋯ 메뉴 「이 날 캡션 복사」 — 메뉴를 닫지 않도록 전파를 멈춘다(복사됨! 표시를 봐야 한다)
    scope.querySelectorAll('.pr-rec-caption-action').forEach(btn => {
      btn.addEventListener('click', e => { e.stopPropagation(); window.copyCaption?.(btn); });
    });
    // 후기·게임평 작성자 이름 클릭(보드 열기) + 개별 게임평(✕) 삭제 바인딩
    _bindLinkedReview(scope);

    scope.querySelectorAll('.pr-rec-more-btn').forEach(btn => {
      btn.addEventListener('click', e => {
        e.stopPropagation();
        const more = btn.closest('.pr-rec-more');
        const isOpen = more.classList.contains('is-open');
        document.querySelectorAll('.pr-rec-more.is-open').forEach(m => {
          m.classList.remove('is-open');
          const mm = m.querySelector('.pr-rec-more-menu');
          if (mm) mm.removeAttribute('style');
        });
        window.untrackMoreMenu?.();
        if (!isOpen) {
          more.classList.add('is-open');
          const gameId = more.querySelector('.pr-rec-like-action')?.dataset.gameId;
          if (gameId && !more._pendingSaves) void loadRecordMenuStatus(more, gameId);
          // 위치 계산 + 스크롤 추종은 공용(play-records-utils.js trackMoreMenu)
          window.trackMoreMenu?.(btn, more.querySelector('.pr-rec-more-menu'));
        }
      });
    });
    scope.querySelectorAll('.pr-rec-del').forEach(btn => {
      btn.addEventListener('click', async e => {
        e.stopPropagation();
        if (!confirm('이 기록을 삭제할까요?')) return;
        const res = await window.CottageDB?.deleteGamePlay(btn.dataset.id);
        if (!res?.error) {
          recordsData = recordsData.filter(r => String(r.id) !== String(btn.dataset.id));
          refreshRecordedGames();
          const { _openSess, _openSub, _openMonth, _sy } = _saveViewState(panel);
          renderRecords(recordsData);
          _restoreViewState(panel, _openSess, _openSub, _sy, _openMonth);
        }
      });
    });

    scope.querySelectorAll('.pr-rec-photo-del').forEach(btn => {
      btn.addEventListener('click', async e => {
        e.stopPropagation();
        if (!confirm('이 사진을 삭제할까요?')) return;
        const recId = btn.dataset.id;
        const delUrl = btn.dataset.url;
        const idx = recordsData.findIndex(r => String(r.id) === String(recId));
        if (idx === -1) return;
        const remaining = parsePhotoUrls(recordsData[idx].photo_url).filter(u => u !== delUrl);
        let newPhotoUrl = null;
        if (remaining.length === 1) newPhotoUrl = remaining[0];
        else if (remaining.length > 1) newPhotoUrl = JSON.stringify(remaining);
        const res = await window.CottageDB?.updateGamePlay(recId, { photo_url: newPhotoUrl });
        if (!res?.error) {
          recordsData[idx].photo_url = newPhotoUrl;
          const { _openSess, _openSub, _openMonth, _sy } = _saveViewState(panel);
          renderRecords(recordsData);
          _restoreViewState(panel, _openSess, _openSub, _sy, _openMonth);
        }
      });
    });

    scope.querySelectorAll('.pr-rec-edit').forEach(btn => {
      btn.addEventListener('click', e => {
        e.stopPropagation();
        _openInlineEditForm(btn, panel, user);
      });
    });

    // 기록 사진 라이트박스
    scope.querySelectorAll('.pr-rec-photo').forEach(img => {
      img.addEventListener('click', e => {
        e.stopPropagation();
        const wrap = img.closest('.pr-rec-photo-wrap');
        const row = img.closest('.pr-rec-row');
        try { _openRecordLightbox(wrap, row, Number(img.dataset.idx || 0), panel); } catch (err) { console.error('[_openRecordLightbox]', err); }
      });
    });
    scope.querySelectorAll('.pr-rec-photo-more').forEach(el => {
      el.addEventListener('click', e => {
        e.stopPropagation();
        const wrap = el.closest('.pr-rec-photo-wrap');
        wrap.querySelectorAll('.sheet-photo-hidden').forEach(item => item.classList.remove('sheet-photo-hidden'));
        el.remove();
      });
    });

    return identityReady;
  }

  const recordDateBodies = new WeakMap();

  function mountRecordDate(card) {
    const body = card.querySelector(':scope > .pr-sub-body[data-record-date-body]');
    const renders = recordDateBodies.get(card.closest('.tab-page-live'));
    const render = body && renders?.[Number(body.dataset.recordDateBody)];
    if (!render) return null;
    body.innerHTML = render();
    delete body.dataset.recordDateBody;
    return body;
  }

  function hydrateRecordDate(card) {
    const body = mountRecordDate(card);
    if (body) bindRecordDetails(body, card.closest('#prPanelRecords'), window.getKakaoUser?.());
  }

  function bindRecordedGameNavigation(panel) {
    const list = panel.querySelector('[data-record-game-list]');
    list?.addEventListener('click', event => {
      const card = event.target.closest('.pr-game-card[data-record-game-key]');
      if (!card || event.target.closest('[data-record-game-info]')) return;
      const gameKeys = [...new Set([...list.querySelectorAll('.pr-game-card[data-record-game-key]')]
        .map(item => item.dataset.recordGameKey))];
      window.openGameRecordSheet(card.dataset.recordGameKey, { gameKeys });
    });
  }

  function bindBoardDateNavigation(panel, view, initialAnchor) {
    const scopes = view === 'group' ? [...panel.querySelectorAll('.pr-session')] : [panel];
    const groups = scopes.map(scope => [...scope.querySelectorAll('.pr-sub-session')]
      .filter(card => /^\d{4}-\d{2}-\d{2}$/.test(card.dataset.date))
      .sort((a, b) => b.dataset.date.localeCompare(a.dataset.date)));
    const tabs = root.querySelector('.pr-tabs');
    const siteHeader = document.querySelector('.site-header');

    function setOpen(node, toggleSelector, open) {
      node.classList.toggle('is-open', open);
      node.querySelector(toggleSelector)?.setAttribute('aria-expanded', String(open));
    }

    return window.bindPlayDateNavigation(panel, {
      groups,
      autoAdvanceToggle: panel.querySelector('.pr-auto-advance'),
      initialAnchor,
      scrollOwner: document.scrollingElement,
      viewport: () => {
        const boundary = [tabs, siteHeader].reduce((top, header) => {
          if (!header || !['sticky', 'fixed'].includes(getComputedStyle(header).position)) return top;
          const rect = header.getBoundingClientRect();
          return rect.height ? Math.max(top, Math.min(rect.bottom, rect.height + (parseFloat(getComputedStyle(header).top) || 0))) : top;
        }, 0);
        return { top: boundary, bottom: window.innerHeight };
      },
      getIncomingPreview(card) {
        hydrateRecordDate(card);
        return { element: card.cloneNode(true) };
      },
      reveal: card => {
        hydrateRecordDate(card);
        const session = card.closest('.pr-session');
        panel.querySelectorAll('.pr-session.is-open').forEach(open => {
          if (open !== session) setOpen(open, '.pr-session-toggle', false);
        });
        setOpen(session, '.pr-session-toggle', true);
        const month = card.closest('.pr-month-session');
        if (month) {
          session.querySelectorAll('.pr-month-session.is-open').forEach(open => {
            if (open !== month) setOpen(open, '.pr-month-toggle', false);
          });
          setOpen(month, '.pr-month-toggle', true);
        }
        panel.querySelectorAll('.pr-sub-session.is-open').forEach(open => {
          if (open !== card) setOpen(open, '.pr-sub-toggle', false);
        });
        const more = card.closest('.pr-dates-more');
        if (more) {
          more.classList.add('is-open');
          const toggle = more.querySelector('.pr-dates-more-btn');
          if (toggle) toggle.textContent = '접기 ▲';
        }
        setOpen(card, '.pr-sub-toggle', true);
      },
    });
  }

  function renderRecordView(view, data, user, initialDate, dateBody) {
    if (!data?.length) return '<p class="pr-empty">기록이 없어요.</p>';
    if (view === 'date') return renderDateView(data, user, initialDate, dateBody);
    return view === 'group' ? renderGroupView(data, user, dateBody) : renderGameView(data, user);
  }

  function renderRecordViewOptions(view) {
    const autoAdvanceEnabled = autoAdvanceViews.get(view) ?? true;
    const autoAdvance = view === 'game' ? '' :
      `<button class="pr-auto-advance" data-view="${view}" type="button" role="switch" aria-checked="${autoAdvanceEnabled}">
        <span>스크롤로 날짜 자동 펼치기</span><span class="pr-switch-knob" aria-hidden="true"></span><span class="pr-switch-state pr-auto-advance-state" aria-hidden="true">${autoAdvanceEnabled ? '켜짐' : '꺼짐'}</span>
      </button>`;
    const myToggle = `<button class="pr-my-records" type="button" role="switch" aria-checked="${onlyMyRecords}"><span>내 기록만</span><span class="pr-switch-knob" aria-hidden="true"></span><span class="pr-switch-state pr-my-records-state" aria-hidden="true">${onlyMyRecords ? '켜짐' : '꺼짐'}</span></button>`;
    return `<div class="pr-view-options">${autoAdvance}${myToggle}</div>`;
  }

  function cachedRecordView(view, data, user, date, cache) {
    if (cache.revision !== recordCommentsRevision) {
      cache.html.clear();
      cache.revision = recordCommentsRevision;
    }
    const key = `${view}:${date}`;
    if (!cache.html.has(key)) {
      const bodies = [];
      const dateBody = render => {
        const index = bodies.push(render) - 1;
        return `<div class="pr-sub-body" data-record-date-body="${index}"></div>`;
      };
      cache.html.set(key, { html: renderRecordView(view, data, user, date, dateBody), bodies });
    }
    return cache.html.get(key);
  }

  function buildRecordViewPage(view, data, user, date, cache) {
    const page = document.createElement('div');
    page.className = 'tab-page-live';
    const { html, bodies } = cachedRecordView(view, data, user, date, cache);
    page.innerHTML = renderRecordViewOptions(view) + html;
    recordDateBodies.set(page, bodies);
    page.querySelectorAll('.pr-sub-session.is-open').forEach(mountRecordDate);
    return page;
  }

  function bindToggle(panel, stage, data, user, initialDate, viewCache) {
    const tabRow = panel.querySelector('.pr-view-toggle');
    let previewRevision;
    const previews = new Map();
    const dateForView = view => !recordTargetShown && view === 'date' ? focusedMeetingDate || initialDate : '';
    if (window.requestIdleCallback) {
      for (const view of ['date', 'group', 'game']) {
        if (view === currentView) continue;
        window.requestIdleCallback(() => {
          if (!stage.isConnected || previews.has(view)) return;
          const date = dateForView(view);
          const page = buildRecordViewPage(view, data, user, date, viewCache);
          previews.set(view, { page, date, revision: recordCommentsRevision });
        });
      }
    }
    window.bindAdjacentTabSwipe?.(tabRow, {
      stage,
      currentPanel: () => stage.firstElementChild,
      previewPanel(tab) {
        const view = tab.dataset.view;
        const date = dateForView(view);
        const ready = previews.get(view);
        previews.delete(view);
        const preview = ready?.date === date && ready.revision === recordCommentsRevision
          ? ready.page : buildRecordViewPage(view, data, user, date, viewCache);
        previewRevision = recordCommentsRevision;
        for (const node of preview.querySelectorAll('[id]')) {
          node.dataset.recordPreviewId = node.id;
          node.removeAttribute('id');
        }
        return preview;
      },
      onChange(tab, focus, preparedView) {
        currentView = tab.dataset.view;
        renderRecords(recordsData, {
          viewCache,
          preparedView: previewRevision === recordCommentsRevision ? preparedView : null,
        });
        if (focus) panel.querySelector(`.pr-vt-btn[data-view="${currentView}"]`)?.focus({ preventScroll: true });
      },
    });
  }

  function renderGroupView(data, user, dateBody) {
    // 전체 기록 기준 game_id별 날짜순 누적 플레이 순서 계산
    const _orderMap = new Map();
    {
      const _cnt = {};
      [...data]
        .sort((a, b) => {
          const da = a.played_at || (a.created_at || '').slice(0, 10);
          const db = b.played_at || (b.created_at || '').slice(0, 10);
          return da < db ? -1 : da > db ? 1 : 0;
        })
        .forEach(r => {
          if (!r.game_id) return;
          _cnt[r.game_id] = (_cnt[r.game_id] || 0) + 1;
          _orderMap.set(r.id, _cnt[r.game_id]);
        });
    }
    // group_name → ym → date → records[]
    const groups = new Map();
    for (const r of data) {
      const g = r.group_name || '';
      const d = r.played_at || r.created_at?.slice(0, 10) || '?';
      const ym = d.length >= 7 ? d.slice(0, 7) : '?';
      if (!groups.has(g)) groups.set(g, new Map());
      const ymMap = groups.get(g);
      if (!ymMap.has(ym)) ymMap.set(ym, new Map());
      const dateMap = ymMap.get(ym);
      if (!dateMap.has(d)) dateMap.set(d, []);
      dateMap.get(d).push(r);
    }

    let html = '';
    const sortedGroups = [...groups.entries()].sort((a, b) => {
      const latestA = Math.max(...[...a[1].values()].flatMap(dm => [...dm.keys()]).map(d => new Date(d).getTime() || 0));
      const latestB = Math.max(...[...b[1].values()].flatMap(dm => [...dm.keys()]).map(d => new Date(d).getTime() || 0));
      return latestB - latestA;
    });

    for (const [groupName, ymMap] of sortedGroups) {
      const label = groupName || '모임 미선택';
      const totalGames = [...ymMap.values()].reduce((s, dm) => s + [...dm.values()].reduce((s2, recs) => s2 + recs.length, 0), 0);
      const totalDates = [...ymMap.values()].reduce((s, dm) => s + dm.size, 0);

      html += `<div class="pr-session">
        <div class="pr-session-hd">
          <span class="pr-session-date">${escH(label)}</span>
          <span class="pr-session-summary">${totalDates}회 · ${totalGames}게임</span>
          <button class="pr-session-toggle" type="button" aria-expanded="false"><span class="pr-session-arrow">▾</span></button>
        </div>
        <div class="pr-session-body">`;

      const sortedYms = [...ymMap.entries()].sort((a, b) => b[0].localeCompare(a[0]));
      const latestYm = sortedYms[0]?.[0];

      for (const [ym, dateMap] of sortedYms) {
        const [y, m] = ym === '?' ? ['', ''] : ym.split('-');
        const ymLabel = ym === '?' ? '날짜 미지정' : `${y}년 ${Number(m)}월`;
        const ymTotalGames = [...dateMap.values()].reduce((s, recs) => s + recs.length, 0);
        const isLatestYm = ym === latestYm;

        html += `<div class="pr-month-session">
          <div class="pr-month-hd">
            <span class="pr-month-label">${escH(ymLabel)}</span>
            <span class="pr-month-summary">${dateMap.size}회 · ${ymTotalGames}게임</span>
            <button class="pr-month-toggle" type="button" aria-expanded="false"><span class="pr-month-arrow">▾</span></button>
          </div>
          <div class="pr-month-body">`;

        const MAX_DATES = 3;
        const sortedDates = [...dateMap.entries()].sort((a, b) => b[0].localeCompare(a[0]));
        const visibleDates = sortedDates.slice(0, MAX_DATES);
        const hiddenDates = sortedDates.slice(MAX_DATES);

        const renderDateBlock = ([dateStr, recs]) => {
          const orderedRecs = _byEntryOrderAsc(recs);
          // 모임별 탭: 모임은 이미 위 세션 헤더로 고정돼 있으므로 이 날짜 토글 옆 ⋯가
          // 「그 날짜 + 그 모임」 캡션을 담당한다(2026-07-27 역할분리).
          const _dateCaption = window.escAttr(window.buildRecordCaption?.(orderedRecs, getGameName) || '');
          const _dateCaptionMenu = _dateCaption ? `<div class="pr-rec-more pr-hd-caption-menu"><button class="pr-rec-more-btn" type="button" title="더보기">···</button><div class="pr-rec-more-menu"><button class="pr-rec-caption-action" data-caption="${_dateCaption}" type="button">📋 캡션 복사</button></div></div>` : '';
          return `<div class="pr-sub-session" data-date="${dateStr}">
            <div class="pr-sub-hd-row">
              <div class="pr-sub-hd">
                <span class="pr-sub-date">${escH((window.formatPlayDateLabel(dateStr) || '날짜 미지정'))}</span>
                <span class="pr-sub-summary">${recs.length}게임</span>
                <button class="pr-sub-toggle" type="button" aria-expanded="false"><span class="pr-sub-arrow">▾</span></button>
              </div>
              ${_dateCaptionMenu}
            </div>
            ${dateBody(() => buildSessionBody(orderedRecs, user, _orderMap))}
          </div>`;
        };

        html += visibleDates.map(renderDateBlock).join('');

        if (hiddenDates.length > 0) {
          html += `<div class="pr-dates-more">
            <div class="pr-dates-more-body">${hiddenDates.map(renderDateBlock).join('')}</div>
            <button class="pr-dates-more-btn" type="button">전체보기 ▼</button>
          </div>`;
        }

        html += `</div></div>`;
      }

      if (groupName === '코티지보드 동호회') {
        html += `<div class="pr-club-link-row"><a class="pr-club-link" href="../club/club-history.html?from=game-reviews">📸 동호회 기록 &amp; 사진 게시판에서 보러가기 →</a></div>`;
      }

      html += `</div></div>`;
    }
    return html;
  }

  function renderDateView(data, user, initialDate, dateBody) {
    // 전체 기록 기준 game_id별 날짜순 누적 플레이 순서 계산
    const _orderMap = new Map();
    {
      const _cnt = {};
      [...data]
        .sort((a, b) => {
          const da = a.played_at || (a.created_at || '').slice(0, 10);
          const db = b.played_at || (b.created_at || '').slice(0, 10);
          return da < db ? -1 : da > db ? 1 : 0;
        })
        .forEach(r => {
          if (!r.game_id) return;
          _cnt[r.game_id] = (_cnt[r.game_id] || 0) + 1;
          _orderMap.set(r.id, _cnt[r.game_id]);
        });
    }

    // year/month → date → group_name → records[]
    const months = new Map();
    for (const r of data) {
      const d = dateForRecordBoard(r) || '?';
      const ym = d.length >= 7 ? d.slice(0, 7) : '?';
      const linkedGroup = d === focusedMeetingDate ? linkedMeetingGroups.get(String(r.id)) : '';
      const g = linkedGroup || r.group_name?.trim() || '';
      if (!months.has(ym)) months.set(ym, new Map());
      const dateMap = months.get(ym);
      if (!dateMap.has(d)) dateMap.set(d, new Map());
      const groupMap = dateMap.get(d);
      if (!groupMap.has(g)) groupMap.set(g, []);
      groupMap.get(g).push(r);
    }

    // 날짜 미지정('?')은 문자열 정렬에서 숫자 연월보다 앞서므로, 실제 연월이
    // 있으면 그것을 최신 월 기준으로 삼는다. 날짜 미지정 기록만 있을 때만 '?'를 쓴다.
    const sortedMonths = [...months.entries()].sort((a, b) => {
      if (a[0] === '?') return 1;
      if (b[0] === '?') return -1;
      return b[0].localeCompare(a[0]);
    });
    const latestYm = initialDate ? initialDate.slice(0, 7) : sortedMonths[0]?.[0];

    let html = '';
    for (const [ym, dateMap] of sortedMonths) {
      const [y, m] = ym === '?' ? ['', ''] : ym.split('-');
      const monthLabel = ym === '?' ? '날짜 미지정' : `${y}년 ${Number(m)}월`;
      const totalGames = [...dateMap.values()].reduce((s, gm) => s + [...gm.values()].reduce((s2, recs) => s2 + recs.length, 0), 0);
      const isLatestMonth = ym === latestYm;

      html += `<div class="pr-session pr-session--bydate${isLatestMonth ? ' is-open' : ''}">
        <div class="pr-session-hd">
          <span class="pr-session-date">${monthLabel}</span>
          <span class="pr-session-summary">${dateMap.size}일 · ${totalGames}게임</span>
          <button class="pr-session-toggle" type="button" aria-expanded="${isLatestMonth ? 'true' : 'false'}"><span class="pr-session-arrow">▾</span></button>
        </div>
        <div class="pr-session-body">`;

      const sortedDates = [...dateMap.entries()].sort((a, b) => b[0].localeCompare(a[0]));
      const latestDate = initialDate || sortedDates[0]?.[0];

      for (const [dateStr, groupMap] of sortedDates) {
        const isLatestDate = dateStr === latestDate && isLatestMonth;
        const totalDateGames = [...groupMap.values()].reduce((s, recs) => s + recs.length, 0);
        const dateLabel = window.formatPlayDateLabel(dateStr) || '날짜 미지정';

        html += `<div class="pr-sub-session${isLatestDate ? ' is-open' : ''}" data-date="${dateStr}">
          <div class="pr-sub-hd">
            <span class="pr-sub-date">${escH(dateLabel)}</span>
            <span class="pr-sub-summary">${totalDateGames}게임</span>
            <button class="pr-sub-toggle" type="button" aria-expanded="${isLatestDate ? 'true' : 'false'}"><span class="pr-sub-arrow">▾</span></button>
          </div>`;

        const sortedGroupEntries = [...groupMap.entries()].sort((a, b) => a[0].localeCompare(b[0], 'ko'));
        html += dateBody(() => sortedGroupEntries.map(([groupName, recs]) =>
          buildSessionBody(_byEntryOrderAsc(recs), user, _orderMap, groupName || '모임 미선택')).join(''));
        html += '</div>';
      }

      html += `</div></div>`;
    }
    return html;
  }

  function renderGameView(data, user) {
    // game_id → records[]
    const games = new Map();
    for (const r of data) {
      if (!games.has(r.game_id)) games.set(r.game_id, []);
      games.get(r.game_id).push(r);
    }

    // played_at NULL 기록이 Postgres NULLS FIRST로 앞에 오는 문제 → 렌더 단에서 정렬
    const latestOf = recs => Math.max(...recs.map(r => new Date(r.played_at || r.created_at).getTime()));
    const sortedGames = [...games].map(([id, records]) => ({ id, records, latest: latestOf(records) }));
    sortedGames.sort((a, b) => b.latest - a.latest);

    let html = '';
    for (const { id: gameId, records: recs } of sortedGames) {
      const gameName = getGameName(gameId);
      const gKey = getGameKeyById(gameId) || gameId;
      const thumbUrl = window.gameData?.[gKey]?.images?.thumbnail || '';
      const gameAction = `type="button" data-record-game-info="${escH(gKey)}" aria-haspopup="dialog"`;
      html += `<div class="pr-game-card" data-record-game-key="${escH(gKey)}">
        <button class="record-game-thumb-link" ${gameAction} aria-label="${escH(gameName)} 게임 정보 열기">
          <img class="pr-game-thumb${thumbUrl ? '' : ' pr-game-thumb--placeholder'}" src="${escH(thumbUrl || GAME_LOGO_PLACEHOLDER)}" alt="" loading="lazy" onerror="this.style.display='none'">
        </button>
        <div class="pr-game-card-info">
          <button class="pr-game-card-name pr-rec-game-link" ${gameAction}>${escH(gameName)}</button>
          <button class="pr-game-card-meta" type="button" aria-label="${escH(gameName)} 기록 열기" aria-haspopup="dialog">🎲 ${recs.length}회 플레이</button>
        </div>
        <span class="pr-game-card-arrow">›</span>
      </div>`;
    }
    return `<div data-record-game-list>${html}</div>`;
  }

  function buildSessionBody(recs, user, orderMap = new Map(), moimLabel = '') {
    // 이 날+이 모임 전체 캡션 — 게임별 행 메뉴가 아니라 날짜·모임 헤더(.pr-moim-header/.pr-sub-hd)의
    // ⋯ 메뉴에 심는다(2026-07-27 역할분리). 행마다의 캡션은 아래 각 행에서 [r] 하나로 따로 만든다.
    const _dayCaption = window.escAttr(window.buildRecordCaption?.(recs, getGameName) || '');

    // 참여자(인원+이름) 기준으로 묶기
    const playerGroups = new Map();
    for (const r of recs) {
      const key = `${r.player_count||''}|${normalizeNames(r.player_names)||''}`;
      if (!playerGroups.has(key)) playerGroups.set(key, []);
      playerGroups.get(key).push(r);
    }

    const _sections = [];
    for (const [, groupRecs] of playerGroups) {
      const first = groupRecs[0];
      const countTag = first.player_count ? `<span class="pr-rec-tag pr-tag-count"><span class="pr-tag-icon">👥</span> ${first.player_count}명</span>` : '';
      const nameTags = window.buildPlayPeopleHtml?.(first, { esc: escH }) || '';

      const _headerHtml = (countTag || nameTags)
        ? `<div class="pr-player-header">${countTag}${nameTags}</div>`
        : '';

      const _rowsHtml = groupRecs.map(r => {
        const isMine = user && (
          (r.user_id && String(r.user_id) === String(user.id)) ||
          (!r.user_id && r.nickname && r.nickname === (user.nickname || user.kakaoNickname))
        );
        const reviewHtml = window.buildPlayRecordReviewHtml(r);
        // (014) 이 기록에 매인 남의 게임평 — 기록 주인 후기(review_text)와 같은 형식으로 뒤에 잇는다.
        const linkedComments = _recordCommentsMap.get(String(r.id)) || [];
        const linkedHtml = linkedComments.map(c => _linkedReviewHtml(c, r.id, user)).join('');
        const canContribute = canWriteRecordReview(r, user, _profileNickMap);
        const reviewAction = buildRecordReviewAction(r, linkedComments, user, _profileNickMap);
        const detailsHtml = window.buildPlayRecordDetailsHtml(r, reviewHtml + linkedHtml + reviewAction,
          !!r.photo_url && (isMine || window.isOwner?.()));
        const catalogKey = getGameKeyById(r.game_id);
        const gameKey = catalogKey || r.game_id;
        const realThumb = catalogKey ? window.gameData[catalogKey].images?.thumbnail || '' : '';
        const gameName = escH(getGameName(r.game_id));
        const gameAction = `type="button" data-record-game-info="${escH(gameKey)}" aria-haspopup="dialog"`;
        const thumbHtml = gameKey ? `<button class="record-game-thumb-link" ${gameAction} aria-label="${gameName} 게임 정보 열기">
          <img class="pr-rec-thumb${realThumb ? '' : ' pr-rec-thumb--placeholder'}" src="${escH(realThumb || GAME_LOGO_PLACEHOLDER)}" alt="" loading="lazy" onerror="this.style.display='none'">
        </button>` : '';
        const gameTitle = gameKey ? `<button class="pr-rec-game-link" ${gameAction}>${gameName}</button>` : gameName;
        const scoreText = window.formatPlayScore?.(r.score_note) || '';
        const dlParts = [r.play_time_min ? `<span class="play-record-meta-time">${r.play_time_min}분</span>` : '', scoreText ? escH(scoreText) : ''].filter(Boolean);
        const dateline = dlParts.length ? `<span class="pr-rec-dateline play-record-meta-muted">${dlParts.join(' · ')}</span>` : '';
        // 플레이기록게시판의 전체 기록 수정은 본인만(2026-07-27 사용자 결정) — 오너도 남의 인원·시간·평점을
        // 한번에 바꾸는 이 편집은 못 하게 한다. 게임평 텍스트만 다루는 가벼운 모더레이션은 게임 시트 쪽에 둔다.
        const showEdit = isMine;
        const editItems = showEdit ? `<button class="pr-rec-edit" data-id="${r.id}" type="button">✏️ 수정</button><button class="pr-rec-del" data-id="${r.id}" type="button">✕ 삭제</button>` : '';
        const _safeGKey = gameKey ? String(gameKey).replace(/'/g,"\\'") : '';
        const likeItems = _safeGKey ? `<button class="pr-rec-add-action pr-rec-like-action" data-game-id="${_safeGKey}" onclick="onPrMenuLike(this)" type="button">👍 좋아요</button><button class="pr-rec-add-action pr-rec-curious-action" data-game-id="${_safeGKey}" onclick="onPrMenuCurious(this)" type="button">🤔 궁금해요</button>` : '';
        const addItems = _safeGKey && canContribute ? `
          ${reviewAction ? `<button class="pr-rec-add-action" data-game-id="${_safeGKey}" data-record-id="${r.id}" onclick="onOpenCommentInput(this)" type="button">💬 게임평 추가</button>` : ''}
          <button class="pr-rec-add-action" data-game-id="${_safeGKey}" data-record-id="${r.id}" onclick="onOpenPhotoInput(this)" type="button">📷 사진 추가</button>` : '';
        // 캡션 복사는 로그인·소유 여부를 안 본다 — 회원이 아니어도 필요하면 쓰라는 결정(2026-07-22).
        // 그래서 다른 항목이 하나도 없어도 ⋯ 메뉴 자체는 뜬다.
        // 게임별 캡션은 이 기록 하나만(2026-07-27) — 하루 전체 캡션은 날짜·모임 헤더 ⋯로 옮겼다.
        const _gameCaption = window.escAttr(window.buildRecordCaption?.([r], getGameName) || '');
        const captionItem = _gameCaption ? `<button class="pr-rec-caption-action" data-caption="${_gameCaption}" type="button">📋 캡션 복사</button>` : '';
        const moreMenu = (likeItems || addItems || editItems || captionItem) ? `<div class="pr-rec-more"><button class="pr-rec-more-btn" type="button" title="더보기">···</button><div class="pr-rec-more-menu">${likeItems}${addItems}${editItems}${captionItem}</div></div>` : '';
        return `<div class="pr-rec-row pr-rec-row--game" data-id="${r.id}" data-record='${JSON.stringify({gameId: r.game_id||'', nick: r.nickname||'', names: r.player_names||'', count: r.player_count||'', time: r.play_time_min||'', score: r.score_note||'', review: r.review_text||'', group: r.group_name||'', date: r.played_at||'', photo: r.photo_url||'', mine: !!showEdit})}'>
          <div class="pr-rec-row-top">
            ${thumbHtml}
            <div class="pr-rec-main">
              <span class="pr-rec-game">${gameTitle}${orderMap.get(r.id) >= 2 ? `<span class="pr-play-order"> (${orderMap.get(r.id)}번째 플레이)</span>` : ''}</span>
              <div class="pr-rec-meta">${dateline}</div>
            </div>
            ${moreMenu ? `<div class="pr-rec-actions">${moreMenu}</div>` : ''}
          </div>
          ${detailsHtml}
        </div>`;
      }).join('');

      _sections.push(`${_headerHtml}${_rowsHtml}`);
    }

    // 같은 인원으로 플레이한 게임 묶음 = 카드(2026-07-22). 게임별 개별 카드는
    // 월→날짜→인원→게임 다중 중첩 위 카드-속-카드라 기각 — 그룹(인원) 단위 확정.
    // 날짜별 보기(moimLabel 있음)에선 모임 하나를 카드로 삼고 인원 묶음을 내부
    // 섹션으로 둔다 — 모임명이 카드 밖에 맨몸으로 뜨지 않게(2026-07-22). 여기서도
    // 박스는 한 겹뿐이라 카드-속-카드가 아니다.
    if (moimLabel) {
      const _inner = _sections.map(s => `<div class="pr-moim-section">${s}</div>`).join('');
      // 날짜별 탭: 이 카드가 곧 「그 날짜 + 그 모임」이므로 헤더의 ⋯가 그 범위 캡션을 담당한다.
      const _moimCaptionMenu = _dayCaption ? `<div class="pr-rec-more pr-hd-caption-menu"><button class="pr-rec-more-btn" type="button" title="더보기">···</button><div class="pr-rec-more-menu"><button class="pr-rec-caption-action" data-caption="${_dayCaption}" type="button">📋 캡션 복사</button></div></div>` : '';
      return `<div class="pr-group-card pr-group-card--moim" data-record-group="${escH(moimLabel)}"><div class="pr-moim-header"><span class="pr-moim-header-label">${escH(moimLabel)}</span>${_moimCaptionMenu}</div>${_inner}</div>`;
    }
    return _sections.map(s => `<div class="pr-group-card">${s}</div>`).join('');
  }

})();

function setRecordMenuStatus(more, status) {
  for (const [reaction, selector, label] of [
    ['liked', '.pr-rec-like-action', '👍 좋아요'],
    ['curious', '.pr-rec-curious-action', '🤔 궁금해요'],
  ]) {
    const button = more.querySelector(selector);
    if (!button) continue;
    button.dataset.active = String(!!status?.[reaction]);
    button.textContent = status?.[reaction] ? `${label} 취소` : label;
  }
}

async function loadRecordMenuStatus(more, gameId) {
  const userId = window.getKakaoUser?.()?.id;
  if (!userId || !window.CottageDB) return;
  const request = (more._reactionRequest || 0) + 1;
  more._reactionRequest = request;
  delete more.dataset.reactionUser;
  try {
    const state = await window.CottageDB.getMyGameStatus(gameId, userId);
    if (more.isConnected && request === more._reactionRequest) {
      more._status = state || {};
      setRecordMenuStatus(more, more._status);
      more.dataset.reactionUser = String(userId);
    }
  } catch (error) { console.error('[record menu game status]', error); }
}

function onPrMenuReaction(btn, reaction) {
  const gameId = btn.dataset.gameId;
  const more = btn.closest('.pr-rec-more');
  if (!gameId || !more || !window.CottageDB) return;
  requireLogin(async () => {
    const userId = String(window.getKakaoUser?.()?.id || '');
    if (!userId) return;
    if (more.dataset.reactionUser !== userId) await loadRecordMenuStatus(more, gameId);
    if (more.dataset.reactionUser !== userId) {
      window.CottageDB.showGameStatusError('unavailable');
      return;
    }
    // Show the tap at once and let the server catch up in tap order.
    const enabled = btn.dataset.active !== 'true';
    const next = window.applyGameStatusReaction(more._status, { reaction, enabled });
    if (!!next[reaction] !== enabled) {
      window.CottageDB.showGameStatusError('play_record');
      return;
    }
    more._status = next;
    setRecordMenuStatus(more, next);
    more._pendingSaves = (more._pendingSaves || 0) + 1;
    const save = () => window.CottageDB.setMyGameStatus(userId, gameId, null, reaction, enabled);
    more._saveChain = (more._saveChain || Promise.resolve()).then(save, save);
    const result = await more._saveChain;
    more._pendingSaves -= 1;
    if (result.error) {
      window.CottageDB.showGameStatusError({
        ...result, intent: result.intent && { ...result.intent, surface: 'record' },
      });
      if (!more._pendingSaves) void loadRecordMenuStatus(more, gameId);
    } else if (!more._pendingSaves) {
      more._status = result.state;
      setRecordMenuStatus(more, result.state);
    }
  });
}

function onPrMenuLike(btn) { onPrMenuReaction(btn, 'liked'); }
function onPrMenuCurious(btn) { onPrMenuReaction(btn, 'curious'); }

window.addEventListener('cottage-game-status-changed', () => {
  for (const menu of document.querySelectorAll('.pr-rec-more.is-open')) {
    const gameId = menu.querySelector('.pr-rec-like-action')?.dataset.gameId;
    if (gameId && !menu._pendingSaves) void loadRecordMenuStatus(menu, gameId);
  }
});
