// 내 보드의 데이터 조회와 하위 보드 외곽을 관리한다.
const CottageProfilePanel = (() => {
  async function loadData({ user, readOnly, session, upcomingStart, upcomingEnd }) {
    const _emptyCodex = { html: '', playedCount: 0, totalGames: 0 };
    // likedGames/curiousGames를 따로 조회하지 않는다 — getMeetingProfile이 내부에서 같은
    // getUserLikedGamesAll/getUserCuriousGamesAll를 부르므로 예전엔 같은 쿼리를 한 Promise.all에서
    // 두 번 쏘고 결과를 별도 배열로 들고 있었다. 그 중복이 크로스보드 stale의 실체였다(R10b).
    const [stats, notifs, _codexResult, userStats, voucherBalance, voucherProducts, voucherHistory, bioSuggestions, _upcomingCardVotes, _upcomingCardGames, _noticeAckKeys] = await Promise.all([
      window.CottageDB.getMyStats(String(user.id), user.nickname || null),
      // 알림·교환권은 비공개 → 읽기전용에서는 조회하지 않음(개인정보)
      readOnly ? Promise.resolve([]) : (window.CottageDB.getMyNotifications?.(String(user.id), user.nickname || null, session.notifSeenAt || null, session.newGameSeenAt || null) || Promise.resolve([])),
      (window.CottageAchievements?.buildCodexSection(String(user.id), user.nickname || null) || Promise.resolve(_emptyCodex)).catch(() => _emptyCodex),
      (window.CottageAchievements?.fetchUserStats?.(String(user.id), user.nickname || null) || Promise.resolve(null)).catch(() => null),
      readOnly ? Promise.resolve(0)  : (window.CottageDB?.getVoucherBalance?.(String(user.id)) || Promise.resolve(0)).catch(() => 0),
      readOnly ? Promise.resolve([]) : (window.CottageDB?.getVoucherProducts?.() || Promise.resolve([])).catch(() => []),
      readOnly ? Promise.resolve([]) : (window.CottageDB?.getVoucherHistory?.(String(user.id), 50) || Promise.resolve([])).catch(() => []),
      (window.CottageDB?.getAllBioTagSuggestions?.() || Promise.resolve([])).catch(() => []),
      (window.CottageDB?.getMeetingVotes?.(upcomingStart, upcomingEnd) || Promise.resolve([])).catch(() => []),
      (window.CottageDB?.getMeetingVoteGames?.(upcomingStart, upcomingEnd) || Promise.resolve([])).catch(() => []),
      // 전체공지·교환권공지 확인 여부 — 기기 간 동기화용(로컬 세션만으론 재노출됨)
      readOnly ? Promise.resolve([]) : (window.CottageDB?.getNoticeAckKeys?.(String(user.id)) || Promise.resolve([])).catch(() => []),
    ]);
    return {
      stats, notifs, _codexResult, userStats, voucherBalance, voucherProducts, voucherHistory,
      bioSuggestions, _upcomingCardVotes, _upcomingCardGames, _noticeAckKeys,
    };
  }

  async function loadCollection({ user, readOnly, stats, userStats, achievementsSeenAt }) {
    // 칭호/캐릭터/업적 섹션: rep_title_id + visit_count 확정 후, fetchUserStats 결과 공유 → DB 재조회 없음
    const _repTitleId = stats?.profile?.rep_title_id || null;
    const _visitCount = stats?.profile?.visit_count || 0;
    const _emptyChar = { html: '', earnedCharCount: 0, charTotal: 47 };
    const _emptyAch = { html: '', achCount: 0, achTotal: 96 };
    const _emptyTitle = { html: '', earnedIds: new Set(), titleTotal: 33 };
    // 소급 업적 지급(명시적 write, ACH5) — 내 보드에서만. readOnly 열람은 대상 유저 DB를 건드리지 않는다.
    // 빌드 앞에서 처리해 userStats.achievements가 갱신 → 아래 3섹션이 신규 지급분을 같은 렌더에 반영.
    if (!readOnly && userStats) {
      await (window.CottageAchievements?.grantRetroAchievements?.(String(user.id), userStats) || Promise.resolve()).catch(() => {});
    }
    // 수집 보드 신규 해금 표시(2026-07-27) — 남 보드(readOnly)는 항상 null이라 표시 안 됨.
    // 이 렌더가 "처음 열람"이므로, 빌드에 쓴 뒤 바로 지금 시각으로 갱신해 다음 열람부턴 NEW가 꺼진다.
    const _achSeenAt = readOnly ? null : (achievementsSeenAt || null);
    const [_charResult, _achResult, _titleResult] = await Promise.all([
      (window.CottageAchievements?.buildCharacterSection(String(user.id), user.nickname || null, userStats, _achSeenAt) || Promise.resolve(_emptyChar)).catch(() => _emptyChar),
      (window.CottageAchievements?.buildAchievementsSection(String(user.id), user.nickname || null, userStats, _achSeenAt) || Promise.resolve(_emptyAch)).catch(() => _emptyAch),
      (window.CottageAchievements?.buildTitleSection?.(String(user.id), _repTitleId, _visitCount, user.nickname || null, userStats, _achSeenAt) || Promise.resolve(_emptyTitle)).catch(() => _emptyTitle),
    ]);
    return { _repTitleId, _charResult, _achResult, _titleResult };
  }

  function openSubsheet({
    panel, user, readOnly, boardLabel, identityHtml, title, contentHtml, bodyClass, onLeave, backTo, closePanel,
  }) {
    document.getElementById('profileSubSheet')?._closeStackChild?.();
    const previousAriaHidden = panel.getAttribute('aria-hidden');
    panel.classList.add('is-stack-inactive');
    panel.setAttribute('aria-hidden', 'true');
    panel.inert = true;
    panel.setAttribute('inert', '');
    const restorePanel = () => {
      panel.inert = false;
      panel.removeAttribute('inert');
      panel.classList.remove('is-stack-inactive');
      if (previousAriaHidden === null) panel.removeAttribute('aria-hidden');
      else panel.setAttribute('aria-hidden', previousAriaHidden);
    };
    const sub = document.createElement('div');
    sub.id = 'profileSubSheet';
    sub.className = 'profile-subsheet profile-subsheet--stack-child' + (readOnly ? ' profile-subsheet--readonly' : '');
    if (panel.dataset.uiBackdropOwner === 'owner') sub.dataset.uiBackdropContext = 'inherit';
    if (panel._presentationLocalLayer) {
      sub.dataset.uiPresentationStack = 'profile-local-child';
      sub.style.zIndex = String(panel._presentationLocalLayer.zIndex + 1);
    }
    const isBoardSubsheet = ['프로필 보드', '모임 보드', '기록 보드', '함께한 시간', '수집 보드'].includes(title);
    const backLabel = backTo?.label || (isBoardSubsheet ? '내 보드' : `${escH(user.nickname || (readOnly ? '회원' : '손님'))}의 ${boardLabel}`);
    sub.innerHTML = `
      <div class="profile-subsheet-box center-modal-shell">
        <div class="profile-subsheet-header profile-fixed-header">
          <button class="profile-subsheet-back profile-fixed-header-left" type="button">${isBoardSubsheet
            ? `<span class="profile-subsheet-back-identity"><span class="profile-subsheet-back-arrow">‹</span><span class="profile-subsheet-back-avatar">${identityHtml}</span><span class="profile-subsheet-back-name">${escH(user.nickname || (readOnly ? '회원' : '손님'))}</span></span>`
            : `‹ ${backLabel}`}</button>
          <span class="profile-subsheet-title">${title}</span>
          <button aria-label="닫기" class="profile-subsheet-close profile-fixed-header-close" type="button">✕</button>
        </div>
        <div class="profile-subsheet-body${bodyClass ? ' ' + bodyClass : ''}">${contentHtml}</div>
      </div>`;
    document.body.appendChild(sub);
    // 서브시트를 패널로 되돌릴 때(뒤로가기/백드롭) 현재 DOM 상태를 스냅샷 → 재진입 시 변경분 유지.
    // (✕닫기는 패널 자체를 제거해 다음 오픈 시 DB에서 새로 읽으므로 스냅샷 불필요)
    // onLeave가 조용히 실패하면 스냅샷이 누락돼 재진입 시 상태가 되돌아간다(개별 읽음이 이걸 의존) → 로그 필수
    const _returnToMain = () => {
      document.removeEventListener('keydown', _onSubKeydown, true);
      try { onLeave?.(sub.querySelector('.profile-subsheet-body')); } catch (e) { console.error('[_openSubSheet onLeave]', e); }
      sub.remove();
      restorePanel();
    };
    const _onSubKeydown = e => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      _leaveToPanel();
    };
    sub._closeStackChild = _returnToMain;
    const _leaveToPanel = () => {
      _returnToMain();
      if (backTo?.onClick) backTo.onClick();
    };
    sub.querySelector('.profile-subsheet-back').addEventListener('click', _leaveToPanel);
    sub.querySelector('.profile-subsheet-close').addEventListener('click', closePanel);
    sub.addEventListener('click', e => { if (e.target === sub) _leaveToPanel(); });
    sub.querySelector('.profile-subsheet-header').addEventListener('click', e => { if (!e.target.closest('button')) sub.querySelector('.profile-subsheet-body')?.scrollTo({top:0,behavior:'smooth'}); });
    document.addEventListener('keydown', _onSubKeydown, true);
    return sub;
  }

  function bindMemberProfileSwipe(box, nav, renderPreview, navigate) {
    let drag = null;
    let slide = null;
    let settling = false;
    let suppressClick = false;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const body = box.querySelector('.profile-subsheet-body');
    const header = box.querySelector('.profile-subsheet-header');

    function clearSlide() {
      slide?.layer.remove();
      slide = null;
    }

    function showSlide(step) {
      if (slide?.step === step) return slide;
      clearSlide();
      const layer = document.createElement('div');
      layer.className = 'play-date-slide-layer profile-member-slide';
      layer.setAttribute('aria-hidden', 'true');
      layer.inert = true;
      const track = document.createElement('div');
      track.className = 'play-date-slide-track';
      const outgoing = document.createElement('div');
      outgoing.className = 'profile-member-slide-panel';
      const outgoingBody = body.cloneNode(true);
      outgoing.append(header.cloneNode(true), outgoingBody);
      outgoing.querySelectorAll('[id]').forEach(el => el.removeAttribute('id'));
      const incoming = document.createElement('div');
      incoming.className = 'profile-member-slide-panel';
      incoming.style.left = `${step * 100}%`;
      incoming.append(header.cloneNode(true), body.cloneNode(false));
      const restorePreview = renderPreview(incoming, step);
      track.append(outgoing, incoming);
      layer.append(track);
      box.append(layer);
      outgoingBody.scrollTop = body.scrollTop;
      restorePreview?.();
      slide = { layer, track, step, offset: 0 };
      return slide;
    }

    box.addEventListener('pointerdown', event => {
      suppressClick = false;
      if (settling || !event.isPrimary || event.button !== 0 || event.target.closest('input, textarea, select, [contenteditable]')) return;
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY, horizontal: false };
    });
    box.addEventListener('pointermove', event => {
      if (!drag || drag.id !== event.pointerId) return;
      if (!drag.horizontal) {
        const dx = Math.abs(event.clientX - drag.x);
        const dy = Math.abs(event.clientY - drag.y);
        if (Math.max(dx, dy) < 9) return;
        if (dx < dy * 1.5) { drag = null; return; }
        drag.horizontal = true;
        box.setPointerCapture(event.pointerId);
        if (event.pointerType === 'mouse') window.getSelection()?.removeAllRanges();
      }
      if (event.pointerType === 'mouse') event.preventDefault();
      if (reducedMotion.matches) return;
      const dx = event.clientX - drag.x;
      const step = dx < 0 ? 1 : -1;
      if (!dx || !nav.querySelector(`[data-step="${step}"]:enabled`)) {
        clearSlide();
        return;
      }
      const active = showSlide(step);
      active.offset = Math.max(-box.clientWidth, Math.min(box.clientWidth, dx));
      active.track.style.transform = `translateX(${active.offset}px)`;
    });
    const endDrag = async event => {
      if (!drag || drag.id !== event.pointerId) return;
      const { x, horizontal } = drag;
      drag = null;
      if (!horizontal) return;
      suppressClick = true;
      const dx = event.clientX - x;
      const step = dx < 0 ? 1 : -1;
      const move = event.type === 'pointerup'
        && Math.abs(dx) >= Math.min(96, Math.max(42, box.clientWidth * 0.2))
        && nav.querySelector(`[data-step="${step}"]:enabled`);
      settling = true;
      try {
        if (slide && !reducedMotion.matches) {
          const destination = move && slide.step === step ? -step * box.clientWidth : 0;
          const animation = slide.track.animate([
            { transform: `translateX(${slide.offset}px)` },
            { transform: `translateX(${destination}px)` },
          ], { duration: 220, easing: 'ease-out', fill: 'forwards' });
          await animation.finished.catch(() => {});
        }
        if (move && box.isConnected) await navigate(step);
      } finally {
        clearSlide();
        settling = false;
      }
    };
    box.addEventListener('pointerup', endDrag);
    box.addEventListener('pointercancel', endDrag);
    box.addEventListener('lostpointercapture', event => { if (event.target === box) endDrag(event); });
    box.addEventListener('dragstart', event => { if (drag) event.preventDefault(); });
    box.addEventListener('click', event => {
      if (!suppressClick || !event.detail) return;
      suppressClick = false;
      event.preventDefault();
      event.stopPropagation();
    }, true);
  }

  function bindMemberNavigation({ sub, userId, members, focusStep, loadingHtml, openMember, visits, getData }) {
    if (!members || members.length < 2) return;
    const index = members.findIndex(member => member.userId === userId);
    if (index < 0) return;
    const box = sub.querySelector('.profile-subsheet-box');
    box.classList.add('profile-subsheet-box--member-navigation');
    const nav = document.createElement('div');
    nav.className = 'play-date-controls';
    const previews = new Map();
    const navigate = async (step, focusProfileStep = null) => {
      const member = members[index + step];
      if (!nav.querySelector(`[data-step="${step}"]:enabled`)) return;
      const enabled = [...nav.querySelectorAll('button:enabled')];
      enabled.forEach(item => { item.disabled = true; });
      try {
        const body = box.querySelector('.profile-subsheet-body');
        const data = getData();
        if (data) visits.set(userId, {
          data, scrollTop: body.scrollTop, body: body.cloneNode(true),
          header: box.querySelector('.profile-subsheet-header').cloneNode(true),
        });
        await openMember(member, focusProfileStep, visits.get(member.userId) || previews.get(step));
      } catch (error) {
        console.error('[모임원 프로필 이동]', error);
      } finally {
        enabled.forEach(item => { item.disabled = false; });
      }
    };
    for (const [step, label, symbol] of [[-1, '이전 모임원', '‹'], [1, '다음 모임원', '›']]) {
      const member = members[index + step];
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'play-date-arrow';
      button.dataset.step = step;
      button.setAttribute('aria-label', label);
      button.textContent = symbol;
      button.disabled = !member;
      if (member) {
        button.title = member.nickname;
        const preview = { data: null };
        preview.request = visits.has(member.userId) ? Promise.resolve(visits.get(member.userId).data) :
          (window.CottageDB?.getProfileBoardData?.(member.userId)
          || window.CottageDB?.getMeetingProfile?.(member.userId)
          || Promise.resolve(null)).catch(() => null).then(data => {
          preview.data = data;
          return data;
        });
        previews.set(step, preview);
      }
      button.addEventListener('click', () => navigate(step, document.activeElement === button ? step : null));
      nav.append(button);
    }
    box.append(nav);
    bindMemberProfileSwipe(box, nav, (incoming, step) => {
      const member = members[index + step];
      const saved = visits.get(member.userId);
      if (saved) {
        const previewBody = saved.body.cloneNode(true);
        incoming.replaceChildren(saved.header.cloneNode(true), previewBody);
        incoming.querySelectorAll('[id]').forEach(el => el.removeAttribute('id'));
        return () => { previewBody.scrollTop = saved.scrollTop; };
      }
      const name = incoming.querySelector('.profile-subsheet-back-name');
      const previewBody = incoming.querySelector('.profile-subsheet-body');
      name.textContent = member.nickname;
      incoming.querySelector('.profile-panel-avatar-wrap').innerHTML = member.avatarPath
        ? `<img class="profile-panel-avatar" src="${escH(member.avatarPath)}" alt="">`
        : '<span class="profile-panel-avatar profile-panel-avatar--empty">🐾</span>';
      previewBody.innerHTML = loadingHtml;
      void previews.get(step).request.then(data => {
        if (!incoming.isConnected) return;
        name.textContent = data?.nickname || member.nickname;
        previewBody.innerHTML = data
          ? CottageProfileBoard.renderBoard(data, true)
          : '<p class="taste-game-empty">프로필을 불러오지 못했어요.</p>';
        previewBody.querySelectorAll('[id]').forEach(el => el.removeAttribute('id'));
      });
    }, navigate);
    if (focusStep) {
      (nav.querySelector(`[data-step="${focusStep}"]:enabled`) || nav.querySelector('button:enabled'))
        ?.focus({ preventScroll: true });
    }
  }

  function bindActivityTogglesAndMore(subBody) {
    // 목록 아래에 있던 전체보기는 공통 섹션 헤더의 보조 액션으로 올린다. 숨김 목록 참조를
    // 버튼에 보관하므로, 위치만 바뀌고 기존 표시 수·열림 상태는 그대로 유지된다.
    subBody.querySelectorAll('.profile-activity-group').forEach(group => {
      const btn = group.querySelector('.profile-more-btn');
      const header = group.querySelector('.profile-activity-header, .meeting-recent-header');
      const wrap = group.querySelector('.profile-more-wrap');
      if (!btn || !header || !wrap) return;
      btn._profileMoreWrap = wrap;
      btn.closest('.profile-more-btn-wrap')?.remove();
      header.appendChild(btn);
    });
    subBody.querySelectorAll('.profile-more-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const wrap = btn._profileMoreWrap || btn.closest('.profile-activity-list')?.querySelector('.profile-more-wrap');
        if (!wrap) return;
        const group = btn.closest('.profile-activity-group');
        const header = group?.querySelector('.profile-activity-header');
        const stickyTop = header ? Number.parseFloat(getComputedStyle(header).top) || 0 : 0;
        const wasSticky = !!header && Math.abs(header.getBoundingClientRect().top - (subBody.getBoundingClientRect().top + stickyTop)) < 1;
        const headerEntryTop = wasSticky
          ? subBody.scrollTop + group.getBoundingClientRect().top - subBody.getBoundingClientRect().top - stickyTop
          : null;
        const isHidden = wrap.classList.toggle('is-hidden');
        btn.textContent = isHidden ? '전체보기 ▼' : '접기 ▲';
        // sticky 헤더 아래로 충분히 내려간 상태에서 접으면, 축소로 생긴 빈 높이만큼
        // 최하단에 남지 않도록 그 섹션의 원래 진입점으로 복원한다.
        if (isHidden && headerEntryTop != null) {
          requestAnimationFrame(() => {
            const previousBehavior = subBody.style.scrollBehavior;
            subBody.style.scrollBehavior = 'auto';
            subBody.scrollTop = Math.max(0, headerEntryTop);
            subBody.style.scrollBehavior = previousBehavior;
          });
        }
      });
    });
    subBody.querySelectorAll('.profile-section-more-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const group = btn.closest('.profile-activity-group');
        const header = group?.querySelector('.profile-activity-header');
        const stickyTop = header ? Number.parseFloat(getComputedStyle(header).top) || 0 : 0;
        const wasSticky = !!header && Math.abs(header.getBoundingClientRect().top - (subBody.getBoundingClientRect().top + stickyTop)) < 1;
        const headerEntryTop = wasSticky
          ? subBody.scrollTop + group.getBoundingClientRect().top - subBody.getBoundingClientRect().top - stickyTop
          : null;
        const hidden = group?.querySelectorAll('[data-profile-section-more]') || [];
        const isExpanded = btn.getAttribute('aria-expanded') === 'true';
        hidden.forEach(el => el.classList.toggle('record-photo-hidden', isExpanded));
        btn.setAttribute('aria-expanded', String(!isExpanded));
        btn.textContent = isExpanded ? '전체보기 ▼' : '접기 ▲';
        if (isExpanded && headerEntryTop != null) {
          requestAnimationFrame(() => {
            const previousBehavior = subBody.style.scrollBehavior;
            subBody.style.scrollBehavior = 'auto';
            subBody.scrollTop = Math.max(0, headerEntryTop);
            subBody.style.scrollBehavior = previousBehavior;
          });
        }
      });
    });
  }

  const ACTIVITY_PREVIEW_COUNT = 5;
  function buildActivityList(items, renderFn, previewCount = ACTIVITY_PREVIEW_COUNT) {
    const preview = items.slice(0, previewCount).map(renderFn).join('');
    const rest = items.slice(previewCount).map(renderFn).join('');
    const hasMore = items.length > previewCount;
    return `<ul class="profile-activity-list is-collapsed">
      ${preview}
      ${hasMore ? `<div class="profile-more-wrap is-hidden">${rest}</div>
        <li class="profile-more-btn-wrap">
          <button class="profile-more-btn" type="button">전체보기 ▼</button>
        </li>` : ''}
    </ul>`;
  }

  const openActivityList = html => html.replace('class="profile-activity-list is-collapsed"', 'class="profile-activity-list"');
  const emptyActivityList = msg => `<ul class="profile-activity-list"><li class="profile-gamelist-empty">${msg}</li></ul>`;

  function _getGameThumbKey(gameId) {
    if (!gameId || !window.gameData) return null;
    if (window.gameData[gameId]) return gameId;
    const entry = Object.entries(window.gameData).find(([, g]) => String(g.bgg?.id) === String(gameId));
    return entry ? entry[0] : null;
  }

  function createRecordBoard({ stats, photoCount, readOnly, getGameName, getGameKeyById, openFrame }) {
    const _boardPlayDate = window.CottageDB.playRecordSortDate;
    // game_id별 날짜순 누적 플레이 순서 계산 (표시용)
    const _playOrderMap = new Map();
    {
      const _cnt = {};
      [...stats.plays].reverse()
        .forEach(r => {
          if (!r.game_id) return;
          _cnt[r.game_id] = (_cnt[r.game_id] || 0) + 1;
          _playOrderMap.set(r.id, _cnt[r.game_id]);
        });
    }
    // 플레이기록 날짜 그룹화
    const _playGroups = new Map();
    for (const r of stats.plays) {
      const key = _boardPlayDate(r);
      if (!_playGroups.has(key)) _playGroups.set(key, []);
      _playGroups.get(key).push(r);
    }
    let _playVisHtml = '', _playHidHtml = '', _playVisCnt = 0, _lastDate = null;
    for (const [dateKey, groupItems] of _playGroups) {
      const newGroup = _lastDate !== null;
      _lastDate = dateKey;
      for (let gi = 0; gi < groupItems.length; gi++) {
        const r = groupItems[gi];
        const pn = _playOrderMap.get(r.id);
        const pLabel = pn >= 2 ? ` <span class="pr-play-order">(${pn}번째 플레이)</span>` : '';
        const isFirst = gi === 0;
        const dateHtml = isFirst && dateKey ? `<span class="profile-play-date">${window.formatPlayDateLabel(dateKey)}</span>` : '';
        const sepHtml = (isFirst && newGroup) ? '<li class="profile-date-group-sep" aria-hidden="true"></li>' : '';
        const _thumbKey = _getGameThumbKey(r.game_id);
        const _thumbUrl = _thumbKey ? window.gameData[_thumbKey]?.images?.thumbnail : null;
        const _thumbHtml = `<img class="profile-record-thumb${_thumbUrl ? '' : ' profile-record-thumb--placeholder'}" src="${escH(_thumbUrl || '/assets/images/main/hero.png')}" alt="" loading="lazy" onerror="this.onerror=null;this.src='/assets/images/main/hero.png'">`;
        const itemHtml = `${sepHtml}<li class="profile-activity-item" data-game-id="${escH(String(r.game_id || ''))}">${_thumbHtml}<button class="profile-game-link profile-game-link--light" type="button">${escH(getGameName(r.game_id))}</button>${pLabel}${dateHtml}</li>`;
        if (_playVisCnt < 3) { _playVisHtml += itemHtml; _playVisCnt++; }
        else _playHidHtml += itemHtml;
      }
    }
    const _playHasMore = stats.plays.length > 3;
    const playListHtml = `<ul class="profile-activity-list is-collapsed">
      ${_playVisHtml}
      ${_playHasMore ? `<div class="profile-more-wrap is-hidden">${_playHidHtml}</div>
        <li class="profile-more-btn-wrap"><button class="profile-more-btn" type="button">전체보기 ▼</button></li>` : ''}
    </ul>`;

    const _playsWithReview = stats.plays.filter(r => r.review_text);
    // game_comments도 게임평 섹션에 통합 (game_key = 한글명 또는 BGG ID 모두 getGameName으로 처리)
    const _commentsAsReviews = stats.comments.map(c => ({
      _isComment: true, game_id: c.game_key, review_text: c.comment_text,
      played_at: c.played_at, created_at: c.created_at,
    }));
    const _allReviews = [..._playsWithReview, ..._commentsAsReviews].sort((a, b) =>
      _boardPlayDate(b).localeCompare(_boardPlayDate(a)) || (b.created_at || '').localeCompare(a.created_at || '')
    );
    const reviewListHtml = buildActivityList(_allReviews, r => {
      const pn = r._isComment ? 0 : _playOrderMap.get(r.id);
      const pLabel = pn >= 2 ? ` <span class="pr-play-order">(${pn}번째 플레이)</span>` : '';
      const _thumbKey = _getGameThumbKey(r.game_id);
      const _thumbUrl = _thumbKey ? window.gameData[_thumbKey]?.images?.thumbnail : null;
      const _thumbHtml = `<img class="profile-record-thumb profile-record-thumb--review${_thumbUrl ? '' : ' profile-record-thumb--placeholder'}" src="${escH(_thumbUrl || '/assets/images/main/hero.png')}" alt="" loading="lazy" onerror="this.onerror=null;this.src='/assets/images/main/hero.png'">`;
      return `<li class="profile-activity-item profile-activity-item--review" data-game-id="${escH(String(r.game_id || ''))}"><div class="profile-review-header"><span class="profile-review-left">${_thumbHtml}<button class="profile-game-link" type="button">${escH(getGameName(r.game_id))}</button>${pLabel}</span><span class="profile-review-date">${window.formatPlayDateLabel(r.played_at || r.created_at)}</span></div><p class="profile-review-text">${escH(r.review_text)}</p></li>`;
    }, 1);

    // 기록 보드: 플레이기록/사진/게임평 3섹션 토글 (항상 표시, 기본 열림)
    // 사진 전체 목록 (photo_url: JSON 배열 or 단일 URL) — record 컨텍스트 포함
    const _allPhotoData = [];
    for (const p of stats.plays) {
      if (!p.photo_url) continue;
      const parsed = window.parsePhotoUrls ? window.parsePhotoUrls(p.photo_url) : [p.photo_url];
      for (const url of parsed) {
        _allPhotoData.push({ url, record_id: p.id, user_id: p.user_id, game_id: p.game_id || null, nickname: p.nickname || '', played_at: _boardPlayDate(p), group_name: p.group_name || '', player_count: p.player_count || null, player_names: p.player_names || '', play_time_min: p.play_time_min || null, score_note: p.score_note || '' });
      }
    }
    const _PHOTO_SHOW = 3;
    const _recentPhotoHtml = _allPhotoData.length
      ? `<ul class="profile-activity-list"><li style="display:block;padding:4px 0"><div class="record-photo-grid">${_allPhotoData.map((d, i) => `<img class="record-photo-thumb${i >= _PHOTO_SHOW ? ' record-photo-hidden' : ''}"${i >= _PHOTO_SHOW ? ' data-profile-section-more' : ''} src="${escH(d.url)}" alt="" data-photo-idx="${i}">`).join('')}</div></li></ul>`
      : emptyActivityList('아직 사진이 없어요');
    let _recordInnerHtml = `
      <div class="profile-activity-group profile-activity-group--plays">
        <div class="profile-activity-header">🎲 플레이 기록 <span class="profile-activity-count">${stats.plays.length}건</span></div>
        ${stats.plays.length ? openActivityList(playListHtml) : emptyActivityList('아직 플레이 기록이 없어요')}
      </div>
      <div class="profile-activity-group">
        <div class="profile-activity-header">📸 사진 <span class="profile-activity-count">${photoCount}장</span>${_allPhotoData.length > _PHOTO_SHOW ? '<button class="profile-section-more-btn" type="button" aria-expanded="false">전체보기 ▼</button>' : ''}</div>
        ${_recentPhotoHtml}
      </div>
      <div class="profile-activity-group profile-activity-group--review">
        <div class="profile-activity-header">💬 게임평 <span class="profile-activity-count">${_allReviews.length}개</span></div>
        ${_allReviews.length ? openActivityList(reviewListHtml) : emptyActivityList('아직 게임평이 없어요')}
      </div>`;
    function bindRecordSubsheet(subBody) {
      if (!subBody.querySelector('.profile-record-action-row')) {
        const actionRow = document.createElement('div');
        actionRow.className = 'profile-record-action-row';
        actionRow.innerHTML = `${readOnly ? '' : '<button class="profile-record-link" data-board-frame-src="/pages/game/game-reviews.html?embed=1&tab=input" data-board-frame-title="기록 작성" data-board-frame-tab="input" type="button">기록 작성</button>'}
          <a class="profile-record-link" href="/pages/game/game-reviews.html">플레이 기록 페이지 &gt;</a>`;
        subBody.appendChild(actionRow);
      }
      subBody.querySelectorAll('[data-board-frame-src]').forEach(button => {
        button.addEventListener('click', e => {
          e.preventDefault();
          e.stopPropagation();
          openFrame({
            src: button.dataset.boardFrameSrc,
            title: button.dataset.boardFrameTitle,
            tab: button.dataset.boardFrameTab || null,
            source: button,
          });
        });
      });
      bindActivityTogglesAndMore(subBody);
      // 게임평 텍스트: 2줄로 자르고 항목별 "더보기"를 붙이던 방식은 2026-07-30 제거 —
      // 대부분 짧은 글인데 거의 매 항목마다 잘려서 "더보기"가 반복되니 오히려 산만하고,
      // 텍스트와 떨어진 줄에 떠서 어느 리뷰 것인지도 헷갈렸다(사용자 지적). 그냥 전문 표시.
      // 게임명 + 썸네일 클릭 → 플레이 기록 페이지와 같은 공통 game identity resolver를 거친 기록 시트
      subBody.querySelectorAll('.profile-activity-item[data-game-id]').forEach(li => {
        const gameId = li.dataset.gameId;
        if (!gameId) return;
        const openSheet = () => {
          // gameData에 없는 비보유 게임도 기록 페이지는 raw game_id로 연다.
          // 플레이 기록 게시판과 같은 "해결된 key 또는 원본 ID" 계약이다.
          const key = window.getGameKeyById?.(gameId) || gameId;
          if (!key) return;
          window.ensureGameSheet?.();
          const playItems = [...subBody.querySelectorAll('.profile-activity-group--plays .profile-activity-item[data-game-id]')];
          const gameKeys = [...new Set(playItems.map(item => window.getGameKeyById?.(item.dataset.gameId) || item.dataset.gameId).filter(Boolean))];
          window.openGameRecordSheet?.(key, { gameKeys: li.closest('.profile-activity-group--plays') ? gameKeys : [] });
        };
        li.querySelector('.profile-game-link')?.addEventListener('click', openSheet);
        li.querySelector('.profile-record-thumb, .profile-record-thumb-empty')?.addEventListener('click', openSheet);
      });
      // 사진 클릭 → 라이트박스 (캡션+삭제 포함)
      if (window.openLightbox && _allPhotoData.length) {
        const _myId = String(window.getKakaoUser?.()?.id || '');
        const _escC = s => String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;');
        const _buildPhotoCaption = d => {
          const lines = [];
          if (d.nickname) lines.push(_escC(d.nickname));
          const l1 = [d.group_name, window.formatPlayDateLabel(d.played_at)].filter(Boolean).join(' · ');
          if (l1) lines.push(l1);
          const l2 = [d.player_count ? d.player_count+'명' : '', d.player_names, d.play_time_min ? d.play_time_min+'분' : ''].filter(Boolean).join(' · ');
          if (l2) lines.push(l2);
          if (d.score_note) lines.push(_escC(d.score_note));
          return lines.join('<br>');
        };
        const _photoUrls = _allPhotoData.map(d => d.url);
        const _photoCaptions = _allPhotoData.map(_buildPhotoCaption);
        const _deletable = _allPhotoData.map(d => !!(_myId && d.user_id && String(d.user_id) === _myId));
        // 라이트박스 좌하단 게임 썸네일 — 사진별 해당 게임 표지 + 클릭 시 게임 기록 시트
        const _photoGameKeys = _allPhotoData.map(d => d.game_id ? getGameKeyById(d.game_id) : null);
        const _photoGameThumbs = _photoGameKeys.map(k => k ? (window.gameData?.[k]?.images?.thumbnail || null) : null);
        const _lbOpts = {
          captions: _photoCaptions,
          gameThumbs: _photoGameThumbs,
          gameKeys: _photoGameKeys,
          onGameClick: key => { if (!key) return; window.ensureGameSheet?.(); window.openGameRecordSheet?.(key); },
        };
        if (_deletable.some(Boolean)) {
          _lbOpts.deletable = _deletable;
          _lbOpts.onDelete = async delIdx => {
            const d = _allPhotoData[delIdx];
            if (!d || !window.CottageDB) return;
            const forRec = _allPhotoData.filter(x => x.record_id === d.record_id);
            const rem = forRec.filter(x => x !== d).map(x => x.url);
            const newUrl = rem.length === 0 ? null : rem.length === 1 ? rem[0] : JSON.stringify(rem);
            await window.CottageDB.updateGamePlay(d.record_id, { photo_url: newUrl });
            _allPhotoData.splice(delIdx, 1);
          };
        }
        subBody.querySelectorAll('.record-photo-thumb').forEach(img => {
          img.addEventListener('click', () => {
            const idx = parseInt(img.dataset.photoIdx || '0', 10);
            window.openLightbox(_photoUrls, idx, _lbOpts);
          });
        });
      }
    }

    return {
      summary: `게임평 ${_allReviews.length}개\n사진 ${photoCount}장\n플레이 기록 ${stats.plays.length}건`,
      open(openSubsheet) {
        openSubsheet('기록 보드', _recordInnerHtml, bindRecordSubsheet, 'profile-subsheet-body--records', body => {
          _recordInnerHtml = body.innerHTML;
        });
      },
    };
  }

  return {
    loadData, loadCollection, openSubsheet, bindMemberNavigation, createRecordBoard,
    bindActivityTogglesAndMore, buildActivityList, openActivityList, emptyActivityList,
  };
})();
