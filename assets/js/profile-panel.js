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

  return { loadData, loadCollection, openSubsheet };
})();
