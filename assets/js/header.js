(function () {
  const isEmbedValue = value => value === '1' || value === 'true';
  const _embedQuery = new URLSearchParams(location.search);
  const _embedHash = new URLSearchParams(location.hash.slice(1));
  const _stackValue = _embedQuery.get('modalStack') || _embedHash.get('modalStack');
  const _stackFrame = _embedQuery.get('modalFrame') || _embedHash.get('modalFrame') || '';
  const _stackKind = _embedQuery.get('stackKind') || _embedHash.get('stackKind') || '';
  const _stackPresentation = _embedQuery.get('stackPresentation') || _embedHash.get('stackPresentation') || 'overlay';
  const _stackGeometry = _embedQuery.get('stackGeometry') || _embedHash.get('stackGeometry') || 'standard';
  // A functional surface stays local even when its parent page is a Host child.
  // `request()` returns false for these kinds so existing callers use their
  // canonical renderer instead of creating another iframe document.
  const _canonicalLocalSurfaces = Object.freeze({
    'game-info': 'game-sheet',
    'game-record': 'game-sheet',
    'game-location': 'game-sheet',
    'game-rule': 'game-sheet',
    profile: 'profile-panel',
    meeting: 'meeting-adjust',
  });
  // A local surface may sit above a Host context without becoming a Host frame.
  // The node selector owns state detection only; renderer and geometry remain
  // feature/parent responsibilities respectively.
  const _canonicalLocalSurfaceStates = Object.freeze({
    // Parent geometry is opt-in. A game sheet is an independent local overlay:
    // its prepare/ready handshake must not reclassify the preserved parent shell.
    'game-sheet': { nodeSelector: '.game-sheet', isActive: node => node.classList.contains('is-active'), parentGeometry: 'preserve', presentationOwner: 'ancestor', presentationStack: 'above-requesting-host' },
    'profile-panel': { nodeSelector: '#profilePanel', isActive: () => true, parentGeometry: 'preserve', presentationOwner: 'ancestor', presentationStack: 'above-requesting-host' },
    'game-location': { nodeSelector: '#shelfSheetOverlay', isActive: () => true, parentGeometry: 'preserve', presentationOwner: 'ancestor', presentationStack: 'above-requesting-host' },
    'meeting-adjust': { nodeSelector: '#__ddModal', isActive: node => node.classList.contains('is-open'), parentGeometry: 'preserve' },
  });
  let _localStackOpenDepth = 0;

  function _surfaceState(surface) {
    return _canonicalLocalSurfaceStates[surface] || null;
  }

  function _hasActiveCanonicalLocalSurface() {
    return Object.values(_canonicalLocalSurfaceStates).some(({ nodeSelector, isActive }) => {
      const node = document.querySelector(nodeSelector);
      return !!node && isActive(node);
    });
  }

  function _setChildSurfaceGeometry(event) {
    const data = event.data;
    if (!['cottage-functional-surface-state', 'cottage-functional-surface-prepare'].includes(data?.type) || !_surfaceState(data.surface)) return;
    if (event.origin !== location.origin) return;
    const frame = Array.from(document.querySelectorAll('iframe'))
      .find(candidate => candidate.contentWindow === event.source);
    const owner = frame?.closest('[data-ui-surface-geometry-owner]');
    if (owner && _surfaceState(data.surface).parentGeometry === 'available') {
      if (data.type === 'cottage-functional-surface-prepare' || data.active) owner.dataset.uiFunctionalSurface = data.surface;
      else if (owner.dataset.uiFunctionalSurface === data.surface) delete owner.dataset.uiFunctionalSurface;
    }
    if (data.type === 'cottage-functional-surface-prepare') {
      event.source?.postMessage({ type: 'cottage-functional-surface-ready', surface: data.surface }, event.origin);
    }
  }

  function _completeLocalSurfaceGeometry(event) {
    if (event.origin !== location.origin || event.data?.type !== 'cottage-functional-surface-ready' || !_surfaceState(event.data.surface)) return;
    if (document.documentElement.dataset.uiFunctionalSurfacePending !== event.data.surface) return;
    delete document.documentElement.dataset.uiFunctionalSurfacePending;
  }

  function _prepareLocalSurfaceGeometry(surface) {
    if (!_surfaceState(surface) || window.parent === window) return;
    document.documentElement.dataset.uiFunctionalSurfacePending = surface;
    window.parent.postMessage({ type: 'cottage-functional-surface-prepare', surface }, location.origin);
  }

  // Geometry ownership decides a surface's rect; presentation ownership decides
  // which document may create that rect. A fixed node cannot escape its iframe,
  // so an ancestor-owned presentation must claim an already-loaded canonical
  // renderer instead of changing the parent Host shell's geometry.
  function _forwardFunctionalSurfaceRequest(event) {
    const request = event.detail;
    const surface = _surfaceState(request?.surface);
    if (!surface || surface.presentationOwner !== 'ancestor' || request.handled) return;
    if (_stackFrame === 'child' && window.parent !== window) {
      request.presentationAnchor = window;
      window.parent.dispatchEvent(new window.parent.CustomEvent('cottage-functional-surface-request', { detail: request }));
      return;
    }
    _resolvePresentationStack(request, surface);
    window.dispatchEvent(new CustomEvent('cottage-functional-surface-open', { detail: request }));
  }

  function _resolvePresentationStack(request, surface) {
    if (surface.presentationStack !== 'above-requesting-host' || request.presentationStack) return;
    const anchor = request.presentationAnchor;
    const frame = anchor && Array.from(document.querySelectorAll('iframe'))
      .find(candidate => candidate.contentWindow === anchor);
    const layerOwner = frame?.closest('[data-ui-presentation-layer-owner]');
    const zIndex = Number.parseInt(layerOwner ? getComputedStyle(layerOwner).zIndex : '', 10);
    if (!layerOwner || !Number.isFinite(zIndex)) return;
    request.presentationStack = { position: surface.presentationStack, zIndex, interactionOwner: layerOwner };
  }

  // Non-Host embeds stay local unless their immediate parent explicitly offers
  // this exact canonical surface. This is capability/renderer discovery, not
  // an inference from embed mode or a route name.
  function _hasExplicitAncestorSurfaceCapability(surfaceName, surface) {
    if (window.parent === window) return false;
    try {
      const frame = window.frameElement;
      const parentDocument = window.parent.document;
      const layerOwner = frame?.closest?.('[data-ui-presentation-layer-owner][data-ui-functional-surface-capabilities]');
      const capabilities = (layerOwner?.dataset.uiFunctionalSurfaceCapabilities || '').trim().split(/\s+/).filter(Boolean);
      const zIndex = Number.parseInt(layerOwner ? window.parent.getComputedStyle(layerOwner).zIndex : '', 10);
      return capabilities.includes(surfaceName)
        && !!parentDocument.querySelector(surface.nodeSelector)
        && Number.isFinite(zIndex);
    } catch (_) {
      // Cross-origin or inaccessible parents retain their local renderer.
      return false;
    }
  }

  function _requestAncestorFunctionalSurface(surfaceName, payload) {
    const surface = _surfaceState(surfaceName);
    if (!surface || surface.presentationOwner !== 'ancestor' || window.parent === window) return false;
    const isExistingStackContext = _stackValue === '1';
    const isExplicitCapabilityContext = !isExistingStackContext
      && _hasExplicitAncestorSurfaceCapability(surfaceName, surface);
    if (!isExistingStackContext && !isExplicitCapabilityContext) return false;
    const request = { surface: surfaceName, payload, presentationAnchor: window, handled: false };
    window.parent.dispatchEvent(new window.parent.CustomEvent('cottage-functional-surface-request', { detail: request }));
    return request.handled;
  }

  function _publishLocalSurfaceGeometry() {
    if (window.parent === window) return;
    Object.entries(_canonicalLocalSurfaceStates).forEach(([surface, { nodeSelector, isActive }]) => {
      const node = document.querySelector(nodeSelector);
      window.parent.postMessage({ type: 'cottage-functional-surface-state', surface, active: !!node && isActive(node) }, location.origin);
    });
  }
  window.addEventListener('message', _setChildSurfaceGeometry);
  window.addEventListener('message', _completeLocalSurfaceGeometry);
  window.addEventListener('cottage-functional-surface-request', _forwardFunctionalSurfaceRequest);
  const _surfaceStateObservers = new Map();
  const _surfaceDiscoveryObserver = new MutationObserver(_watchLocalSurfaceGeometry);
  function _watchLocalSurfaceGeometry() {
    Object.entries(_canonicalLocalSurfaceStates).forEach(([surface, { nodeSelector }]) => {
      const node = document.querySelector(nodeSelector);
      const observed = _surfaceStateObservers.get(surface);
      if (observed?.node === node) return;
      observed?.observer.disconnect();
      if (!node) {
        _surfaceStateObservers.delete(surface);
        return;
      }
      const observer = new MutationObserver(_publishLocalSurfaceGeometry);
      observer.observe(node, { attributes: true, attributeFilter: ['class'] });
      _surfaceStateObservers.set(surface, { node, observer });
    });
    _publishLocalSurfaceGeometry();
  }
  _surfaceDiscoveryObserver.observe(document.documentElement, { childList: true, subtree: true });
  _watchLocalSurfaceGeometry();

  // A Host child reuses an existing page/component renderer. Annotate concrete
  // roles once so CSS can follow ownership instead of route or tag names.
  function _applyHostChildContract() {
    const body = document.body;
    if (!body || _stackValue !== '1' || _stackFrame !== 'child') return;
    const set = (selector, name, value) => document.querySelectorAll(selector)
      .forEach(el => { el.dataset[name] = value; });

    body.dataset.uiStructure = 'host-child';
    body.dataset.uiGeometryOwner = 'host';
    body.dataset.uiNavigation = _stackPresentation === 'drilldown' ? 'drilldown' : 'overlay';
    body.dataset.uiChromeOwner = 'mixed';
    body.dataset.uiGeometryVariant = _stackGeometry === 'compact' ? 'compact' : 'standard';
    body.dataset.uiScrollBoundary = 'child';
    body.dataset.uiFunctionalSurface = _canonicalLocalSurfaces[_stackKind] || 'page';

    set('.site-header, .site-footer, .breadcrumb, .page-hero, .inner-page-title', 'uiChrome', 'global');
    if (_stackKind === 'game-location') {
      set('main', 'uiContentRole', 'functional');
    } else {
      set('main, #recommend, .inner-page', 'uiChrome', 'global-content');
    }
    set('.dd-meeting-modal, .recommend-overlay-panel, .profile-panel-box, .profile-subsheet-box, .rule-hub-box', 'uiGeometry', 'host-fill');
    set('.dd-overlay, .recommend-overlay, .profile-panel, .profile-subsheet, .rule-hub-overlay', 'uiLayer', 'host-transparent');
    set('.dd-meeting-header .dd-x-btn, .recommend-overlay-close, .profile-panel-close, .profile-subsheet-close, .profile-subsheet-title, .rule-hub-back', 'uiChrome', 'host-duplicate');
    set('.recommend-overlay-header, .profile-subsheet-header, .profile-subsheet-back', 'uiChrome', 'functional');
    set('.profile-subsheet-back', 'uiNavigation', 'local');
    set('.game-sheet-scroll, .rule-hub-scroll, .recommend-overlay-list, .profile-panel-body, .profile-subsheet-body, .dd-modal-scroll', 'uiScrollOwner', 'feature');
    set('.game-sheet, .game-sheet-panel, .game-sheet-scroll', 'uiFunctionalSurface', 'game-sheet');
  }
  window.CottageModalStack = {
    state: () => ({ enabled: _stackValue === '1', frame: _stackFrame, kind: _stackKind, presentation: _stackPresentation, geometry: _stackGeometry, query: _embedQuery, hash: _embedHash }),
    request: (kind, payload = {}, options = {}) => {
      if (_stackValue !== '1' || _localStackOpenDepth || window.parent === window || _canonicalLocalSurfaces[kind]) return false;
      const presentation = options?.presentation === 'drilldown' ? 'drilldown' : 'overlay';
      window.parent.postMessage({ type: 'cottage-modal-stack-push', kind, payload, presentation }, '*');
      return true;
    },
    pop: () => {
      if (_hasActiveCanonicalLocalSurface()) return false;
      if (_stackValue !== '1' || _stackFrame !== 'child' || window.parent === window) return false;
      window.parent.postMessage({ type: 'cottage-modal-stack-pop' }, '*');
      return true;
    },
    prepareFunctionalSurface: _prepareLocalSurfaceGeometry,
    runLocal: fn => {
      _localStackOpenDepth++;
      try { return fn(); } finally { _localStackOpenDepth--; }
    },
  };
  window.CottageFunctionalSurface = Object.freeze({
    requestAncestor: _requestAncestorFunctionalSurface,
  });
  if (isEmbedValue(_embedQuery.get('embed')) || isEmbedValue(_embedHash.get('embed'))) {
    document.body.classList.add('embed-mode');
    // Parent stack child는 첫 paint부터 원 페이지 chrome을 숨긴다.
    if (_stackValue === '1' && _stackFrame === 'root') document.body.classList.add('modal-stack-root');
    if (_stackValue === '1' && _stackFrame === 'child') {
      document.body.classList.add('guide-child-mode');
      // child chrome 예외는 URL 자체가 아니라 Host가 지정한 route kind에만 한정한다.
      if (/^[a-z-]+$/.test(_stackKind)) document.body.classList.add(`modal-stack-kind-${_stackKind}`);
      _applyHostChildContract();
      new MutationObserver(_applyHostChildContract).observe(document.body, { childList: true, subtree: true });
      document.addEventListener('keydown', function (e) {
        if (e.key !== 'Escape') return;
        if (window.CottageModalStack.pop()) {
          e.preventDefault();
          e.stopImmediatePropagation();
        }
      }, true);
    }
    document.addEventListener('click', function (e) {
      const a = e.target.closest('a[href]');
      if (!a || a.target === '_blank') return;
      const href = a.getAttribute('href');
      if (!href || /^(#|mailto:|tel:|javascript:)/.test(href)) return;
      let url;
      try { url = new URL(href, location.href); } catch (err) { return; }
      if (url.origin !== location.origin || !url.pathname.endsWith('.html')) return;
      if (isEmbedValue(url.searchParams.get('embed')) || isEmbedValue(new URLSearchParams(url.hash.slice(1)).get('embed'))) return;
      url.searchParams.set('embed', '1');
      // localhost의 extensionless redirect가 query를 버려도 hash는 보존된다.
      url.hash = 'embed=1';
      e.preventDefault();
      location.href = url.toString();
    });
    return;
  }
  const _s = document.currentScript;
  const isIndex = _s && _s.dataset.index === 'true';
  const root = isIndex ? './' : '../../';
  const p    = isIndex ? './pages/' : '../';

  const homeHref  = isIndex ? '#' : root + 'index.html';
  const logoId    = isIndex ? ' id="goHomeLogo"' : '';
  const centerId  = isIndex ? ' id="goHomeTitle"' : '';
  // 게임 찾기 첫 두 항목은 메인 추천 섹션의 두 탭을 바로 연다. 메인에서는 페이지 이동 없이
  // index-page.js가 탭을 켜고, 다른 페이지에서는 #recommend 해시로 메인을 연다.
  const recommendLinks = isIndex
    ? '<a href="#" id="openRecommendMenu">입문 코스</a><a href="#" id="openRecommendFilterMenu">인원으로 찾기</a>'
    : `<a href="${root}index.html#recommend">입문 코스</a><a href="${root}index.html#recommend=filter">인원으로 찾기</a>`;

  const html = `<header class="site-header">
  <a class="header-logo" href="${homeHref}"${logoId}>
    <img src="${root}assets/images/main/logo.png" alt="코티지보드 로고">
  </a>
  <a class="header-center" href="${homeHref}"${centerId} onclick="event.preventDefault();window.scrollTo({top:0,behavior:'smooth'});">좋은 사람 사이에, 좋은 게임을 놓다</a>
  <div class="header-actions">
    <button class="header-search" id="headerSearchButton" type="button" aria-label="게임 검색 열기"><svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><line x1="16.5" y1="16.5" x2="22" y2="22"/></svg></button>
    <button class="menu-toggle" id="menuToggle" type="button" aria-label="메뉴 열기">☰</button>
  </div>
  <nav class="header-menu" id="mobileMenu">
    <a href="${homeHref}" class="menu-link-home menu-home-link" data-menu-hub="home"${isIndex ? ` onclick="event.preventDefault();window.scrollTo({top:0,behavior:'smooth'});"` : ''}>홈</a>
    <div class="menu-group" data-menu-hub="info">
      <button class="menu-group-header" type="button" aria-expanded="false">공간 이용 <span class="menu-group-arrow" aria-hidden="true">›</span></button>
      <div class="menu-group-body">
        <a href="${p}info/about.html">만들어진 이유</a>
        <a href="${p}info/price-rules.html">가격·이용 규칙</a>
        <a href="${p}info/guide.html">홈페이지 기능</a>
        <a href="${p}admin/requests.html">요청하기</a>
      </div>
    </div>
    <div class="menu-group" data-menu-hub="game">
      <button class="menu-group-header" type="button" aria-expanded="false">게임 찾기 <span class="menu-group-arrow" aria-hidden="true">›</span></button>
      <div class="menu-group-body">
        ${recommendLinks}
        <a href="${p}game/owned-games.html">전체 게임</a>
        <a href="${p}game/game-location.html">게임 위치</a>
      </div>
    </div>
    <div class="menu-solo" data-menu-hub="records">
      <a href="${p}game/game-reviews.html">플레이 기록<span class="menu-solo-verb"> 보기</span></a><span class="menu-solo-dot" aria-hidden="true">·</span><a href="${p}game/game-reviews.html?tab=input" data-menu-no-current aria-label="플레이 기록 남기기">남기기</a>
    </div>
    <div class="menu-group" data-menu-hub="club">
      <button class="menu-group-header" type="button" aria-expanded="false">동호회 모임 <span class="menu-group-arrow" aria-hidden="true">›</span></button>
      <div class="menu-group-body">
        <a href="${p}club/club-schedule.html">모임 플래너</a>
        <a href="${p}club/club-intro.html">모임원 프로필</a>
        <a href="${p}club/club-history.html">모임 기록·사진</a>
        <a href="${p}club/club-rules.html">참여 안내</a>
      </div>
    </div>
    <div class="menu-login-area">
      <button id="kakaoLoginBtn" class="menu-kakao-login-btn" type="button">
        <img id="kakaoProfileImg" src="" alt="" style="display:none">
        <span id="kakaoLoginText">카카오 로그인</span>
        <span class="menu-login-board">내 보드</span>
        <span class="menu-login-arrow" aria-hidden="true">›</span>
      </button>
      <a id="menuAdminLink" class="menu-admin-link" href="/pages/admin/requests-admin.html" style="display:none;">🔧 관리자 페이지</a>
      <div id="kakaoUserActions" class="menu-kakao-user-actions">
        <button id="kakaoPhotoBtn" type="button">사진 변경</button>
        <button id="kakaoNicknameBtn" type="button">닉네임 변경</button>
        <button id="kakaoLogoutBtn" type="button">로그 아웃</button>
      </div>
    </div>
  </nav>
  <div class="header-search-panel" id="headerSearchPanel">
    <input id="headerSearchInput" type="search" placeholder="게임명을 입력하세요">
    <p class="header-search-hint">게임명을 누르면 바로 보기 · Enter를 누르면 전체 검색</p>
    <div class="header-search-results" id="headerSearchResults"></div>
  </div>
</header>`;

  if (_s && _s.parentNode) {
    _s.insertAdjacentHTML('afterend', html);
  }
})();

// Feedback follows the actual link or button even when it sits inside a clickable card.
(function () {
  const targets = [
    '.meeting-preview-card', '.game-coordination-summary[role="button"]',
    '.meeting-day-chip', '.mpc-detail-btn', '.mpc-register-btn', '.sched-card-detail-btn',
    '.sched-bar-item[data-uid]', '.dd-participant-card[data-uid]',
    '.sched-bar-name[data-uid]', '.dd-participant-name[data-uid]',
    'button.intro-card-news-identity', '.intro-card-news-body[data-user-id]',
    '.profile-panel-nick', '.profile-subsheet-back',
    '.pr-tag-who[data-identity-user-id]', '.pr-rec-reviewer[data-user-id]', '.sheet-comment-nick[data-user-id]',
    '[data-record-preview]', '[data-profile-record]', '[data-record-preview] :is(.pr-rec-photo, .pr-rec-photo-more)',
    '.sheet-reaction-btn', '.sheet-reaction-expand-btn',
    '.sheet-liker-chip[data-user-id]', '.notif-member-link[data-intro-member-uid]',
    '.dd-game-hit[data-game-id]', '.pr-rec-thumb--link', '.meeting-record-open', '[data-record-game-info]',
    '.taste-game-item--clickable[data-game-id] :is(.taste-game-thumb, .taste-game-thumb-empty)',
    '.profile-activity-item[data-game-id] :is(.profile-record-thumb, .profile-record-thumb-empty, .profile-game-link)',
    '.pr-game-card', '.pr-game-card-meta', '.profile-codex-game-item[data-game-id]',
    '.game-card[data-game]', '.course-item-card[data-game]', '.owned-game-item[data-game]', '.header-search-result[data-game]',
    '.sheet-same-design-card', '.loc-game-chip', '.loc-result-item',
  ].join(',');
  const boundaries = 'button, a[href], input, select, textarea, [role="button"], [role="link"], [data-record-preview] form';
  let pressed = null;

  function clearPress() {
    pressed?.target.removeAttribute('data-ui-pressed');
    pressed = null;
  }

  document.addEventListener('pointerdown', event => {
    clearPress();
    if (!event.isPrimary || event.button !== 0) return;
    const target = event.target.closest(`${targets},${boundaries}`);
    if (!target?.matches(targets) || target.closest('[inert], :disabled, [aria-disabled="true"]')) return;
    target.setAttribute('data-ui-pressed', '');
    pressed = { target, id: event.pointerId, x: event.clientX, y: event.clientY };
  }, { capture: true, passive: true });

  document.addEventListener('pointermove', event => {
    if (pressed?.id !== event.pointerId) return;
    if (Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) >= 8 ||
        (event.pointerType === 'mouse' && !pressed.target.contains(event.target))) clearPress();
  }, { capture: true, passive: true });

  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    window.addEventListener(type, event => {
      if (pressed?.id === event.pointerId) clearPress();
    }, true);
  }
  window.addEventListener('blur', clearPress);
})();

// 푸터 외부 이동 링크(지도·전화·카카오채널·인스타그램) — 바로 이동하지 않고 확인창 먼저.
// 마크업은 pages/*.html 15곳에 중복돼 있지만 header.js는 그 전부에 공통 로드되므로 여기 한 곳만 고치면 된다.
(function () {
  document.addEventListener('click', function (e) {
    const a = e.target.closest('.site-footer a[href]');
    if (!a) return;
    const href = a.getAttribute('href') || '';
    let msg;
    if (href.indexOf('tel:') === 0) {
      msg = href.slice(4) + '로 전화를 거시겠어요?';
    } else {
      const label = (a.textContent || '').replace(/^←\s*/, '').trim() || '외부 사이트';
      msg = label + '(으)로 이동할까요? 코티지보드를 벗어납니다.';
    }
    e.preventDefault();
    if (!window.confirm(msg)) return;
    if (a.target === '_blank') {
      window.open(a.href, '_blank', 'noopener,noreferrer');
    } else {
      location.href = a.href;
    }
  });
})();

// 타이틀 띠 경로(.band-crumb, 「‹ ⌂ 상위 허브」) — 홈에서 들어왔으면 뒤로 가기로 돌아가 홈에서 보던 위치를 지킨다.
// 다른 곳에서 들어왔으면 링크대로 홈의 그 허브 섹션(index.html#space 등)으로 간다.
(function () {
  document.addEventListener('click', function (e) {
    const a = e.target.closest('a.band-crumb[href*="index.html#"]');
    if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return;
    let fromHome = false;
    try {
      const ref = new URL(document.referrer);
      fromHome = ref.origin === location.origin && /^\/(index\.html)?$/.test(ref.pathname);
    } catch (_) { /* referrer 없음 */ }
    if (fromHome && history.length > 1) {
      e.preventDefault();
      history.back();
    }
  });
})();
