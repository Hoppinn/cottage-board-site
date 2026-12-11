/* =========================
   # COTTAGEBOARD FRONT SCRIPT
   - nested gameData schema 기준
   - assets/js/view/game-view-utils.js 필요
========================= */

/* R11c(GS2): 파일 전체를 IIFE로 감싼다.
   내부 헬퍼 60개·모듈 상태는 은닉하고, 하단에서 크로스파일 참조와 템플릿 이벤트에 필요한 API만 명시 노출한다. */
(function () {

const GameView = window.CottageGameView;

if (!GameView) {
  console.warn(
    "CottageGameView가 로드되지 않았습니다. assets/js/game-display-adapter.js를 script.js보다 먼저 불러오세요."
  );
}

const DEFAULT_GAME_IMAGE =
  `${rootPath}assets/images/main/hero.png`;


/* # DIFFICULTY SYSTEM — game-display-adapter.js로 이관(GS7).
   getDifficultyData/normalizeLevelValue + DIFFICULTY_LEVELS/UNKNOWN는 이제
   CottageGameView(=GameView) 네임스페이스. 이 파일 내부는 GameView.getDifficultyData 사용. */


/* =========================
   # GAME DATA FORMATTER
========================= */

function getGameThumbnail(game){
  return (
    GameView?.getGameImage(game) ||
    DEFAULT_GAME_IMAGE
  );
}

function getGameDetailImage(game){
  return (
    GameView?.getGameMainImage(game) ||
    DEFAULT_GAME_IMAGE
  );
}

function cleanTitleForYoutubeSearch(title) {
  return (title || '')
    .replace(/\s*\([^)]*\)/g, '')
    .replace(/\s*\[[^\]]*\]/g, '')
    .replace(/\+.*$/, '')
    .trim();
}

const bggRatingFormat = new Intl.NumberFormat('ko-KR', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

function formatRating(value){
  const num = Number(value);
  if(!value || !Number.isFinite(num) || num <= 0) return "-";
  return bggRatingFormat.format(num);
}

function formatDifficultyWeight(value){
  const num = Number(value);

  if(
    value === undefined ||
    value === null ||
    value === "" ||
    !Number.isFinite(num) ||
    num <= 0
  ){
    return "-";
  }

  return num.toFixed(2);
}

function formatDifficultyLabel(difficulty){
  if(!difficulty || difficulty.id === "unknown") return "";
  if(difficulty.id === "kids"){
    return `(${difficulty.icon} 아이도 <br>할 수 있어요)`;
  }

  return `(${difficulty.icon} ${difficulty.label})`;
}

// BGG 베스트/추천 인원 배열([1,4,5] 등)은 연속 구간이 아닐 수 있다 — min~max로 뭉치면
// 실제로는 표에 없는 인원수(위 예시면 2,3명)까지 "베스트"인 것처럼 보이는 오표시가 된다.
// 연속이면 범위로, 아니면 값을 그대로 나열한다.
function _formatPlayerSet(players){
  if(!Array.isArray(players) || players.length === 0) return null;

  const sorted =
    [...players]
      .map(Number)
      .sort((a, b) => a - b);

  const min = sorted[0];
  const max = sorted[sorted.length - 1];
  if(min === max) return `${min}`;

  const isContiguous = sorted.every((v, i) => i === 0 || v === sorted[i - 1] + 1);
  return isContiguous ? `${min}~${max}` : sorted.join(", ");
}

function formatPlayers(players){
  if(Array.isArray(players)){
    const set = _formatPlayerSet(players);
    return set ? `${set}명` : "-";
  }

  if(!players){
    return "-";
  }

  return `${players}명`;
}

function formatRecommendedPlayers(
  bestPlayers,
  recommendedPlayers
){
  const bestText =
    formatPlayers(bestPlayers);

  const recommendedText =
    formatPlayers(recommendedPlayers);

  if(
    bestText === "-" &&
    recommendedText === "-"
  ){
    return "-";
  }

  if(recommendedText === "-"){
    return `${bestText} 베스트`;
  }

  if(bestText === "-"){
    return `${recommendedText} 추천`;
  }

  return (
    `${bestText} 베스트 ` +
    `(추천 ${recommendedText})`
  );
}

function formatPlayTime(minutes){
  if(!minutes){
    return "-";
  }

  return `${minutes}분`;
}

function getGameDescription(game){
  const detail =
    GameView?.getGameDetailData(game);

  return (
    detail?.comment ||
    detail?.bgg?.description ||
    ""
  );
}

function getGameKey(game){
  return game?.key || game?.id || "";
}

function getGameShelfLabel(game){
  const id = game?.cottage?.shelfGroupId;
  if (id === '협력') {
    const w = game?.bgg?.weight;
    return (w && w >= 2.5) ? '어려운 협력게임' : '쉬운 협력게임';
  }
  return (
    game?.cottage?.shelfLabel ||
    id ||
    "-"
  );
}

// 카드용 위치 span (특수 상태면 배지, 아니면 📦 위치)
function getShelfSpanHtml(game){
  const loc = game?.cottage?.shelfGroupId || "";
  if (loc === "배송중")   return '<span class="avail-shipping">🚚 배송중</span>';
  if (loc === "to_buy")   return '<span class="avail-pending">🛒 구매예정</span>';
  if (loc === "incoming") return '<span class="avail-preorder">⏳ 발매후 도착예정</span>';
  if (loc === "one_time_unavailable") return '<span class="avail-pending">🚫 미제공</span>';
  const label = getGameShelfLabel(game);
  return label && label !== "-" ? `<span>📦 ${label}</span>` : "";
}

// 검색 자동완성용 소형 배지
function getAvailBadgeHtml(game){
  const loc = game?.cottage?.shelfGroupId || "";
  if (loc === "배송중")   return '<span class="avail-badge-sm avail-shipping">🚚 배송중</span>';
  if (loc === "to_buy")   return '<span class="avail-badge-sm avail-pending">🛒 구매예정</span>';
  if (loc === "incoming") return '<span class="avail-badge-sm avail-preorder">⏳ 발매후 도착예정</span>';
  if (loc === "one_time_unavailable") return '<span class="avail-badge-sm avail-pending">🚫 미제공</span>';
  return "";
}

// 모달용 이용 가능 상태 배지
function getAvailNoticHtml(game){
  const loc = game?.cottage?.shelfGroupId || "";
  if (loc === "배송중")
    return '<p class="sheet-avail-notice sheet-avail-notice--shipping">🚚 배송중 · 아직 매장에 입고되지 않았습니다</p>';
  if (loc === "to_buy")
    return '<p class="sheet-avail-notice sheet-avail-notice--pending">🛒 구매예정 · 아직 구매되지 않았습니다</p>';
  if (loc === "incoming")
    return '<p class="sheet-avail-notice sheet-avail-notice--preorder">⏳ 발매후 도착예정 · 선주문 완료, 발매 후 도착 예정입니다</p>';
  if (loc === "one_time_unavailable")
    return '<p class="sheet-avail-notice sheet-avail-notice--pending">🚫 1회용 게임 · 매장에서 제공하지 않습니다</p>';
  return "";
}

function getAllGamesArray(){
  if(GameView?.getAllGamesArray){
    return GameView
      .getAllGamesArray(window.gameData)
      .map(game => ({
        key: game.id,
        ...game
      }));
  }

  return Object.keys(window.gameData || {})
    .map(gameKey => ({
      key: gameKey,
      ...window.gameData[gameKey]
    }));
}


/* =========================
   # GAME SHEET
========================= */

let gameSheet =
  document.querySelector('#gameSheet');

let gameSheetContent =
  document.querySelector('#gameSheetContent');

let closeGameSheetButton =
  document.querySelector('#closeGameSheetButton');

let closeGameSheetDim =
  document.querySelector('#closeGameSheetDim');

function _requestModalStack(kind, payload, options) {
  return window.CottageModalStack?.request(kind, payload, options) === true;
}

function _requestAncestorFunctionalSurface(surface, payload) {
  return window.CottageFunctionalSurface?.requestAncestor?.(surface, payload) === true;
}

function ensureGameSheet() {
  if (document.getElementById('gameSheet')) return;
  const wrap = document.createElement('div');
  wrap.innerHTML = '<div class="game-sheet" id="gameSheet"><div class="game-sheet-dim center-modal-backdrop" id="closeGameSheetDim"></div><div class="game-sheet-panel center-modal-shell"><button aria-label="게임 정보 닫기" class="game-sheet-close" id="closeGameSheetButton" type="button">✕</button><div class="game-sheet-scroll"><div id="gameSheetContent"></div></div></div></div>';
  document.body.appendChild(wrap.firstChild);
  gameSheet          = document.getElementById('gameSheet');
  gameSheetContent   = document.getElementById('gameSheetContent');
  closeGameSheetButton = document.getElementById('closeGameSheetButton');
  closeGameSheetDim  = document.getElementById('closeGameSheetDim');
  closeGameSheetButton.addEventListener('click', closeGameSheet);
  closeGameSheetDim.addEventListener('click', closeGameSheet);
}

let _currentSheetGameKey = null;
let _savedSheetScrollTop = 0;
let _gameSheetHistory = [];
let _gameSheetView = null;
let _gameRecordOrigin = null;
let _gameInfoRecordOrigin = null;
let _gameSheetDataRevision = 0;
const gameSheetStrips = '.pr-rec-photo-wrap, .sheet-play-scroll, .sheet-same-design-scroll';
for (const event of ['cottage-record-changed', 'cottage-likes-changed', 'cottage-auth-changed']) {
  window.addEventListener(event, () => { _gameSheetDataRevision += 1; });
}
let _gameSheetInfoRoute = null;
// 게임 위치 → 다른 게임정보는 일반 게임→게임 history가 아니라, 위치 iframe을 보존하는
// local navigation이다. top context는 앞선 위치 navigation을 parentNavigation으로 이어
// A → 위치1 → B → 위치2 → C 같은 중첩 local chain도 끊지 않는다.
let _gameLocationNavigation = null;
let _savedBodyScrollY = 0;

// An ancestor presentation is a real sibling of the requesting Host, not a
// child of its iframe. Keep the canonical renderer's native geometry, but put
// its complete dim/panel/scroll tree in that Host-relative presentation layer.
function _applyGamePresentationStack(presentationStack) {
  if (!gameSheet || presentationStack?.position !== 'above-requesting-host' || !Number.isFinite(presentationStack.zIndex)) return;
  if (!Object.prototype.hasOwnProperty.call(gameSheet, '_presentationStackRestore')) {
    gameSheet._presentationStackRestore = gameSheet.style.zIndex;
  }
  gameSheet.dataset.uiPresentationStack = presentationStack.position;
  gameSheet.style.zIndex = String(presentationStack.zIndex + 1);
}

function _restoreGamePresentationStack() {
  if (!gameSheet || !Object.prototype.hasOwnProperty.call(gameSheet, '_presentationStackRestore')) return;
  gameSheet.style.zIndex = gameSheet._presentationStackRestore;
  delete gameSheet._presentationStackRestore;
  delete gameSheet.dataset.uiPresentationStack;
}

// 활성 뷰 체류시간 추적(PLAN_active_view_tracking.md 2차) — 게임 정보(_openAndInitSheet)와
// 기록(openGameRecordSheet) 둘 다 같은 #gameSheet 오버레이를 공유하는 "게임시트" 한 뷰라,
// 그 안에서 정보↔기록을 오가도 push를 두 번 하지 않는다. _active 플래그로 "이미 열려 있나"를
// 판단한다(토큰 자체가 null일 수 있어 — 트래커가 스킵 조건이면 — 토큰만으로는 구분 불가).
let _gameSheetViewToken = null;
let _gameSheetViewActive = false;
function _ensureGameSheetViewToken() {
  if (_gameSheetViewActive) return;
  _gameSheetViewActive = true;
  _gameSheetViewToken = window.pushActiveView?.('game-sheet') ?? null;
}

function _openCoverModal(src) {
  document.getElementById('coverModal')?._closeActiveView?.();
  const m = document.createElement('div');
  m.id = 'coverModal';
  m.style.cssText = 'position:fixed;inset:0;z-index:9650;background:rgba(0,0,0,0.8);display:flex;align-items:center;justify-content:center;';
  m.innerHTML = `<img src="${src}" style="max-width:90%;max-height:85vh;object-fit:contain;border-radius:12px;" onerror="this.onerror=null;this.src='${DEFAULT_GAME_IMAGE}';">
    <button aria-label="표지 크게 보기 닫기" class="cover-modal-close" style="position:absolute;top:16px;right:16px;background:rgba(255,255,255,0.15);border:none;color:#fff;font-size:20px;width:36px;height:36px;border-radius:50%;cursor:pointer;line-height:1;">✕</button>`;
  const viewToken = window.pushActiveView?.(window.COTTAGE_ACTIVE_VIEWS?.['game-cover']?.key);
  const close = () => { window.popActiveView?.(viewToken); m.remove(); };
  m._closeActiveView = close;
  m.querySelector('.cover-modal-close').addEventListener('click', close);
  m.addEventListener('click', e => { if (e.target === m) close(); });
  document.body.appendChild(m);
}

// 룰 허브 모달 — 게임 방법(목표/준비/진행/종료 4칸)/자주 틀리는 규칙/정리 방법(사진) 통합.
// (2026-08-09, 021로 게임 방법을 rule_note 단일 텍스트 대신 구조화 필드로 재설계.)
// 관리자는 requests-admin.html에서 4칸에 본문만 넣고, 여기서 안내형 제목을 자동으로 붙인다 —
// 소제목을 매번 직접 타이핑하지 않아 52개 손입력 부담이 줄고 서식이 안 깨진다. 빈 칸은 렌더를
// 건너뛴다(예: 도블처럼 "준비"가 불필요한 게임은 그 소제목 자체가 안 뜬다).
// 자주 틀리는 규칙은 한 줄=한 항목으로 받아 여기서 자동으로 불릿(•) 목록으로 만든다.
// focusSection: 어느 버튼으로 들어왔는지에 따라 그 섹션만 펼치고 나머지는 접어서 시작.
const _RULE_SECTION_LABELS = { goal: '게임 목표', setup: '먼저 준비하세요', play: '게임은 이렇게 진행해요', end: '게임이 끝나면' };
const _RULE_SECTION_ORDER = ['goal', 'setup', 'play', 'end'];
// 관리자가 빈 줄(\n\n)로 구분해 입력한 각 항목을 실제 <p>로 쪼갠다 — 종전엔 통짜 텍스트에
// white-space:pre-wrap만 씌워서 "문단 사이 간격"과 "소제목 사이 간격"이 똑같은 빈 줄 1개
// 굵기라 구분이 안 됐다(2026-08-10 GPT 의견 검토 후 반영 — 실제 DB 데이터로 확인: 관리자가
// 이미 항목마다 빈 줄로 구분해 입력하고 있었다). 문단 사이는 짧게(rule-hub-para 간격),
// 소제목 사이는 크게(rule-hub-subsec 간격) 둬 계층을 나눈다. 문단 내부 단일 줄바꿈은
// white-space:pre-line으로 그대로 유지(예: setup의 "천 조각들을...\n가장 작은..." 두 줄).
//
// 진행 단계 소제목("① 천 조각 가져오기", "시간판 표시를 지나가면" 등) — 텍스트 내용을
// 추측해 스타일링하지 않는다(2026-08-10 사용자 지시). 문단 맨 앞에 관리자가 명시적으로
// "## "를 붙이면 그 문단만 rule-hub-para--step 클래스가 붙어 살짝 굵게 렌더된다. ①②
// 같은 번호는 이 마커와 별개로 관리자가 계속 손으로 적는 텍스트일 뿐이라, 번호 없는
// 문장("## 시간판 표시를 지나가면")도 동일하게 적용된다. DB 컬럼은 늘리지 않음 —
// rule_sections의 기존 텍스트 칸 안에서만 통하는 표기 규칙(admin-game-rule-textarea 힌트 참조).
function _ruleHubParagraphsHtml(text) {
  return String(text || '')
    .split(/\n{2,}/)
    .map(p => p.trim())
    .filter(Boolean)
    .map(p => {
      const stepMatch = p.match(/^##\s*([\s\S]+)$/);
      return stepMatch
        ? `<p class="rule-hub-para rule-hub-para--step">${window.escH(stepMatch[1].trim())}</p>`
        : `<p class="rule-hub-para">${window.escH(p)}</p>`;
    })
    .join('');
}
function _openRuleHubModal(gameName, { sections: ruleSections, errorNote, photos, organizerNote } = {}, focusSection, gameKey = '') {
  if (_requestModalStack('game-rule', { game: String(gameKey || ''), focus: focusSection || '' }, { presentation: 'drilldown' })) return;
  const hasRule = ruleSections && Object.keys(ruleSections).length > 0;
  if (!hasRule && !errorNote && !photos?.length && !organizerNote) return;
  document.getElementById('ruleHubModal')?._closeActiveView?.();
  const panels = [];
  if (hasRule) {
    const subHtml = _RULE_SECTION_ORDER
      .filter(k => ruleSections[k])
      .map(k => `<div class="rule-hub-subsec"><div class="rule-hub-subhead">${window.escH(_RULE_SECTION_LABELS[k])}</div><div class="rule-hub-subbody">${_ruleHubParagraphsHtml(ruleSections[k])}</div></div>`)
      .join('');
    panels.push({ key: 'rule', icon: '📖', label: '게임 방법', warn: false, body: `<div class="rule-hub-body">${subHtml}</div>` });
  }
  if (errorNote) {
    const items = errorNote.split('\n').map(s => s.trim()).filter(Boolean);
    panels.push({ key: 'error', icon: '⚠️', label: '자주 틀리는 규칙', warn: true,
      body: `<ul class="rule-hub-list">${items.map(t => `<li>${window.escH(t)}</li>`).join('')}</ul>` });
  }
  // 정리 방법 — 글과 사진 병행(2026-08). 글이 있으면 먼저, 사진이 있으면 그 아래 갤러리.
  // 사진만 있던 기존 게임은 organizerNote가 비어 있어 글 블록 없이 지금과 동일하게 보인다.
  if (photos?.length || organizerNote) {
    let body = '';
    if (organizerNote) body += `<div class="rule-hub-body">${_ruleHubParagraphsHtml(organizerNote)}</div>`;
    if (photos?.length) body += `<div class="rule-hub-photos">${photos.map((u, i) => `<img class="rule-hub-photo" src="${window.escH(u)}" alt="" data-idx="${i}">`).join('')}</div>`;
    panels.push({ key: 'photos', icon: '📦', label: '정리 방법', warn: false, body });
  }
  const openKey = panels.some(s => s.key === focusSection) ? focusSection : panels[0]?.key;

  const overlay = document.createElement('div');
  overlay.id = 'ruleHubModal';
  // 게임정보 root가 이미 공통 backdrop을 소유한다. child는 입력을 받는 투명 레이어만 만든다.
  overlay.className = 'rule-hub-overlay';
  // child는 제목줄 없이 좌측 ←만 둔다. 게임명은 aria-label로만 남긴다.
  overlay.innerHTML = `<div class="rule-hub-box center-modal-shell" role="dialog" aria-modal="true" aria-label="게임 안내 – ${window.escH(gameName)}">
    <button class="rule-hub-back" type="button" aria-label="게임정보로 돌아가기">←</button>
    <div class="rule-hub-scroll">
      ${panels.map(s => `<details class="rule-hub-section${s.warn ? ' is-warn' : ''}"${s.key === openKey ? ' open' : ''}>
        <summary><span class="rule-hub-icon">${s.icon}</span><span class="rule-hub-label">${window.escH(s.label)}</span><span class="rule-hub-arrow">▾</span></summary>
        ${s.body}
      </details>`).join('')}
    </div>
  </div>`;
  document.body.appendChild(overlay);
  const parentSheet = document.getElementById('gameSheet');
  const previousAriaHidden = parentSheet?.getAttribute('aria-hidden');
  if (parentSheet) {
    parentSheet.classList.add('is-stack-inactive');
    parentSheet.setAttribute('aria-hidden', 'true');
    parentSheet.inert = true;
    parentSheet.setAttribute('inert', '');
  }
  const viewToken = window.pushActiveView?.(window.COTTAGE_ACTIVE_VIEWS?.['game-rule']?.key);
  const close = () => {
    if (!overlay.isConnected) return;
    document.removeEventListener('keydown', onKeydown, true);
    window.popActiveView?.(viewToken);
    overlay.remove();
    if (parentSheet) {
      parentSheet.inert = false;
      parentSheet.removeAttribute('inert');
      parentSheet.classList.remove('is-stack-inactive');
      if (previousAriaHidden === null) parentSheet.removeAttribute('aria-hidden');
      else parentSheet.setAttribute('aria-hidden', previousAriaHidden);
    }
  };
  const onKeydown = e => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    close();
  };
  overlay._closeActiveView = close;
  document.addEventListener('keydown', onKeydown, true);
  overlay.querySelector('.rule-hub-back').addEventListener('click', close);
  overlay.addEventListener('click', e => { if (e.target === overlay) close(); });
  if (photos?.length && window.openLightbox) {
    const captions = photos.map(() => `${gameName} 정리 방법`);
    overlay.querySelectorAll('.rule-hub-photo').forEach(img => img.addEventListener('click', () => {
      window.openLightbox(photos, Number(img.dataset.idx), { captions, dim: 'rgba(0,0,0,0.5)', frame: true });
    }));
  }
}

function openShelfSheet(url, { presentationLocal = false, presentationStack = null } = {}) {
  if (!presentationLocal && _requestAncestorFunctionalSurface('game-location', { url })) return;
  const stackUrl = new URL(url, location.href);
  if (_requestModalStack('game-location', {
    game: stackUrl.searchParams.get('highlight') || '',
    shelf: stackUrl.searchParams.get('shelf') || '',
  }, { presentation: 'drilldown' })) return;
  // 기존에 남아있던(하이드된 채 뒤에 깔린 경우 포함) 오버레이를 강제로 치울 때도
  // 그게 push해둔 토큰을 같이 pop한다 — kakao-auth.js openProfilePanel의 "existing" 패턴과 동일.
  const _existingShelf = document.getElementById('shelfSheetOverlay');
  if (_existingShelf) _existingShelf._closeActiveView?.();
  const parentSheet = document.getElementById('gameSheet');
  const previousAriaHidden = parentSheet?.getAttribute('aria-hidden');
  const deactivateParentSheet = () => {
    if (!parentSheet) return;
    parentSheet.classList.add('is-stack-inactive');
    parentSheet.setAttribute('aria-hidden', 'true');
    parentSheet.inert = true;
    parentSheet.setAttribute('inert', '');
  };
  deactivateParentSheet();

  const overlay = document.createElement('div');
  overlay.id = 'shelfSheetOverlay';
  overlay.className = 'shelf-sheet-overlay';
  if (presentationStack?.position === 'above-requesting-host' && Number.isFinite(presentationStack.zIndex)) {
    overlay.dataset.uiPresentationStack = presentationStack.position;
    overlay.style.zIndex = String(presentationStack.zIndex + 1);
  }
  // The iframe document owns its root scroll. Mirror its functional payload in
  // the hash so an embed redirect cannot drop the shelf/highlight target and
  // leave that scroll owner at the document top.
  const locationUrl = new URL(url, location.href);
  const locationHash = new URLSearchParams(locationUrl.hash.slice(1));
  ['embed', 'shelf', 'highlight'].forEach(key => {
    if (!locationHash.has(key) && locationUrl.searchParams.has(key)) {
      locationHash.set(key, locationUrl.searchParams.get(key));
    }
  });
  if (!locationHash.has('embed')) locationHash.set('embed', '1');
  locationUrl.hash = locationHash.toString();
  const embedUrl = locationUrl.href;
  overlay.innerHTML = `
    <div class="shelf-sheet-box center-modal-shell" role="dialog" aria-modal="true" aria-label="게임 위치">
      <button class="shelf-sheet-back shelf-sheet-back--floating" type="button" aria-label="게임정보로 돌아가기">&#8592;</button>
      <iframe class="shelf-sheet-iframe" src="${embedUrl}"></iframe>
    </div>`;
  document.body.appendChild(overlay);
  // 활성 뷰 체류시간 추적(2차) — 토큰은 오버레이 DOM 노드에 저장(패널 재생성마다 클로저 변수가
  // 아니라 노드에 실어야 위 "existing 강제 치우기"에서도 꺼낼 수 있다, kakao-auth.js와 동일 이유).
  overlay._viewToken = window.pushActiveView?.('game-location-shelf') ?? null;

  const restoreParentSheet = () => {
    if (!parentSheet) return;
    parentSheet.inert = false;
    parentSheet.removeAttribute('inert');
    parentSheet.classList.remove('is-stack-inactive');
    if (previousAriaHidden === null) parentSheet.removeAttribute('aria-hidden');
    else parentSheet.setAttribute('aria-hidden', previousAriaHidden);
  };
  const closeShelf = () => {
    if (!overlay.isConnected) return;
    document.removeEventListener('keydown', onKeydown, true);
    window.removeEventListener('message', handleShelfMsg);
    window.popActiveView?.(overlay._viewToken);
    overlay.remove();
    restoreParentSheet();
  };
  const onKeydown = e => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    closeShelf();
  };
  document.addEventListener('keydown', onKeydown, true);
  overlay._closeActiveView = closeShelf;
  overlay.querySelector('.shelf-sheet-back').addEventListener('click', closeShelf);
  overlay.addEventListener('click', e => { if (e.target === overlay) closeShelf(); });

  function registerMsg() { window.addEventListener('message', handleShelfMsg); }
  function suspendShelfForGame(gameId) {
    if (!parentSheet || !overlay.isConnected || !gameId) return;

    const originGameKey = _currentSheetGameKey;
    const originScrollTop = parentSheet.querySelector('.game-sheet-scroll')?.scrollTop || 0;
    const originHistory = [..._gameSheetHistory];
    const originGameKeys = _gameSheetInfoRoute?.gameKeys;
    const originRecord = _gameInfoRecordOrigin;
    const navigation = {
      parentNavigation: _gameLocationNavigation,
      overlay,
      overlayId: overlay.id,
      rootGameKey: gameId,
      originGameKey,
      originScrollTop,
      originHistory,
      gameViewToken: null,
      returnToShelf: null,
      closeFlow: null,
    };

    _gameLocationNavigation = navigation;
    // #gameSheet는 A/B가 바뀌어도 같은 presentation root다. 위치만 숨기고 iframe DOM은
    // 유지하므로 검색·목록·scroll 상태는 재렌더하지 않는다.
    window.removeEventListener('message', handleShelfMsg);
    document.removeEventListener('keydown', onKeydown, true);
    overlay.inert = true;
    overlay.setAttribute('inert', '');
    overlay.setAttribute('aria-hidden', 'true');
    overlay.style.visibility = 'hidden';
    overlay.style.pointerEvents = 'none';
    // 새 위치 overlay는 canonical #shelfSheetOverlay ID를 사용한다. 보존 중인 이전
    // overlay까지 그 ID로 남으면 새 진입 시 "기존 열린 overlay"로 오인되어 제거된다.
    overlay.removeAttribute('id');
    restoreParentSheet();

    // 위치 navigation과 일반 game history를 섞지 않는다. B 이후의 일반 게임→게임 이동은
    // 새 history에서만 쌓고, 위치로 돌아갈 때 origin history를 그대로 복원한다.
    _gameSheetHistory = [];
    // active-view 정본은 topmost surface만 누적한다. A의 persistent presentation root는
    // 위치 아래에, 위치 토큰은 B 아래에 그대로 보존하고 B를 별도 game-sheet top으로 push한다.
    navigation.gameViewToken = window.pushActiveView?.('game-sheet') ?? null;

    navigation.returnToShelf = () => {
      if (_gameLocationNavigation !== navigation || !overlay.isConnected) return;
      document.removeEventListener('keydown', onGameKeydown, true);
      window.popActiveView?.(navigation.gameViewToken);
      navigation.gameViewToken = null;
      _gameLocationNavigation = navigation.parentNavigation;
      _gameSheetHistory = [...originHistory];
      _savedSheetScrollTop = originScrollTop;
      openGameSheet(originGameKey, true, null, true, { gameKeys: originGameKeys, recordOrigin: originRecord });
      deactivateParentSheet();
      overlay.inert = false;
      overlay.removeAttribute('inert');
      overlay.removeAttribute('aria-hidden');
      overlay.style.removeProperty('visibility');
      overlay.style.removeProperty('pointer-events');
      overlay.id = navigation.overlayId;
      document.addEventListener('keydown', onKeydown, true);
      registerMsg();
    };

    navigation.closeFlow = () => {
      document.removeEventListener('keydown', onGameKeydown, true);
      document.removeEventListener('keydown', onKeydown, true);
      window.removeEventListener('message', handleShelfMsg);
      window.popActiveView?.(navigation.gameViewToken);
      navigation.gameViewToken = null;
      window.popActiveView?.(overlay._viewToken);
      overlay._viewToken = null;
      overlay.remove();
      navigation.parentNavigation?.closeFlow();
    };

    const onGameKeydown = event => {
      if (event.key !== 'Escape' || _gameLocationNavigation !== navigation || _currentSheetGameKey !== gameId) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      navigation.returnToShelf();
    };
    document.addEventListener('keydown', onGameKeydown, true);
    openGameSheet(gameId);
  }
  function handleShelfMsg(e) {
    if (e.data?.action !== 'openGame' || !e.data?.gameId) return;
    suspendShelfForGame(decodeURIComponent(e.data.gameId));
  }
  registerMsg();
}

function parkGameSheet(anchorSelector = '') {
  const scroller = gameSheetContent.closest('.game-sheet-scroll');
  const anchor = anchorSelector && scroller.querySelector(anchorSelector);
  const frame = {
    view: _gameSheetView,
    infoRoute: _gameSheetInfoRoute,
    infoRecordOrigin: _gameInfoRecordOrigin,
    revision: _gameSheetDataRevision,
    scrollTop: scroller.scrollTop,
    strips: new Map(Array.from(scroller.querySelectorAll(gameSheetStrips), strip => [strip, strip.scrollLeft])),
    anchorSelector,
    anchorOffset: anchor ? anchor.getBoundingClientRect().top - scroller.getBoundingClientRect().top : null,
    content: document.createDocumentFragment(),
  };
  gameSheetContent._stopGameNavigation?.();
  frame.content.append(...gameSheetContent.childNodes);
  return frame;
}

function positionGameSheet(scroller, frame, previewStrips) {
  const anchor = frame.anchorOffset != null && scroller.querySelector(frame.anchorSelector);
  if (anchor) {
    const offset = anchor.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
    scroller.scrollTop += offset - frame.anchorOffset;
  } else {
    scroller.scrollTop = frame.scrollTop;
  }
  scroller.querySelectorAll(gameSheetStrips).forEach((strip, index) => {
    strip.scrollLeft = (previewStrips ? previewStrips[index] : frame.strips.get(strip)) ?? 0;
  });
}

function restoreGameSheet(frame) {
  gameSheetContent._stopGameNavigation?.();
  _gameSheetView = frame.view;
  _gameSheetInfoRoute = frame.infoRoute;
  _gameInfoRecordOrigin = frame.infoRecordOrigin;
  _currentSheetGameKey = frame.view.gameKey;
  _gameRecordOrigin = null;
  gameSheetContent.replaceChildren(frame.content);
  positionGameSheet(gameSheetContent.closest('.game-sheet-scroll'), frame);
  bindGameSheetNavigation();
  void window.CottageAchievements?.hydrateIdentityIcons?.(gameSheetContent);
  if (frame.revision !== _gameSheetDataRevision) refreshRestoredGameSheet(frame.view);
}

function refreshRestoredGameSheet({ gameKey, mode }) {
  const requests = [initSheetLikes(gameKey)];
  if (mode === 'record') {
    requests.push(initSheetComments(gameKey), initPlayWidget(gameKey), initSheetPhotos(gameKey));
  } else {
    if (!document.getElementById(`sheetPhotoPreview-${gameKey}`)) {
      const photos = document.createElement('div');
      photos.className = 'sheet-info-photos';
      photos.id = `sheetPhotoPreview-${gameKey}`;
      photos.hidden = true;
      gameSheetContent.querySelector('.sheet-header')?.before(photos);
    }
    requests.push(initSheetCommentsPreview(gameKey), initSheetPlayPreview(gameKey), initSheetPhotoPreview(gameKey));
  }
  requests.forEach(request => request.catch(error => console.error('[refreshRestoredGameSheet]', error)));
}

function goBackGameSheet() {
  const prev = _gameSheetHistory.pop();
  if (prev) restoreGameSheet(prev);
}

function openGameInfoFromRecord() {
  if (_gameRecordOrigin) {
    restoreGameSheet(_gameRecordOrigin);
    return;
  }
  const { gameKey } = _gameSheetView;
  openGameSheet(gameKey, false, null, true, { recordOrigin: parkGameSheet() });
}

// 같은 디자이너 다른 게임 — gameData 전체를 훑어 designer 교집합을 찾는다.
// 시트 표시 + 스크롤 복원 + 서브위젯 초기화 (openGameSheet의 마지막 단계)
function _openAndInitSheet(gameKey, restoreScroll, noAnim) {
  _savedBodyScrollY = window.scrollY;
  // noAnim: 뒤로가기 복귀(backTo)는 "원래 있던 시트로 돌아가는" 것이라 sheetUp(아래에서 올라옴)을
  // 재생하면 새 시트가 열리는 것처럼 보인다. 시트는 display:none↔block이라 켤 때마다 애니메이션이
  // 무조건 재생되므로 클래스로 억제. 새로 여는 경우는 종전대로 올라온다.
  gameSheet.classList.toggle('no-anim', !!noAnim);
  window.CottageModalStack?.prepareFunctionalSurface?.('game-sheet');
  gameSheet.classList.add('is-active');
  document.body.classList.add('sheet-open');
  _ensureGameSheetViewToken();

  const _panel = gameSheet.querySelector('.game-sheet-scroll');
  const renderedHeader = gameSheetContent.firstElementChild;
  const initialTop = restoreScroll ? _savedSheetScrollTop : 0;
  requestAnimationFrame(() => {
    if (!renderedHeader?.isConnected) return;
    _panel.scrollTop = initialTop;
  });

  if (window.CottageDB) window.CottageDB.trackView(gameKey);
  initStickyBar();
  initSheetDescToggle();
  initSheetMechsToggle();
  // 래퍼가 쿼리 오류는 내부에서 로그함(2단계). 여기 catch는 init 함수 렌더 로직의 JS 예외를 삼키던 자리
  initSheetLikes(gameKey).catch(err => console.error('[initSheetLikes]', err));
  initSheetCommentsPreview(gameKey).catch(err => console.error('[initSheetCommentsPreview]', err));
  initSheetPlayPreview(gameKey).catch(err => console.error('[initSheetPlayPreview]', err));
  initSheetPhotoPreview(gameKey).catch(err => console.error('[initSheetPhotoPreview]', err));
  initSheetOrganizerContent(gameKey).catch(err => console.error('[initSheetOrganizerContent]', err));

  // ?scroll=comments → 코멘트 섹션으로 스크롤
  const _scrollParam = new URLSearchParams(location.search).get('scroll');
  if (_scrollParam === 'comments') {
    setTimeout(() => {
      const panel = gameSheet.querySelector('.game-sheet-scroll');
      const commentsEl = document.getElementById(`sheetCommentsList-${gameKey}`);
      if (panel && commentsEl) panel.scrollTo({ top: commentsEl.offsetTop - 20, behavior: 'smooth' });
    }, 400);
  }
}

// 게임평·플레이기록 미리보기와 기록 페이지 링크.
function _buildSheetRecordsHtml(gameKey) {
  return `
    <!-- 기록 섹션 그룹 -->
    <div class="sheet-records-group">

      <!-- 게임평 미리보기 -->
      <div class="sheet-preview-section">
        <div class="sheet-preview-hd">
          <span class="sheet-preview-label" id="sheetPreviewCommentLabel-${gameKey}">게임평</span>
        </div>
        <div class="sheet-preview-body" id="sheetCommentsPreview-${gameKey}">
          <span class="sheet-comments-empty">불러오는 중...</span>
        </div>
      </div>

      <!-- 플레이기록 미리보기 -->
      <div class="sheet-preview-section">
        <div class="sheet-preview-hd">
          <span class="sheet-preview-label" id="sheetPreviewPlayLabel-${gameKey}">플레이기록</span>
        </div>
        <div class="sheet-preview-body" id="sheetPlayPreview-${gameKey}">
          <span class="sheet-comments-empty">불러오는 중...</span>
        </div>
      </div>

      <button class="sheet-records-all-btn" type="button" onclick="openGameRecordSheet('${gameKey}', { fromInfo: true })">기록 페이지에서 보기 &amp; 남기기 →</button>
    </div>
`;
}

const sheetReactions = {
  liked: { name: '좋아요', listLabel: '좋아요한 회원', buttonId: 'sheetLikeBtn', panelId: 'sheetLikerPanel' },
  curious: { name: '궁금해요', listLabel: '궁금해요한 회원', buttonId: 'sheetCuriousBtn', panelId: 'sheetCuriousPanel' },
  played: { name: '해봤어요', listLabel: '해본 회원', buttonId: 'sheetPlayedBtn', panelId: 'sheetPlayedPanel' },
};

function _buildSheetReactionsHtml(gameKey, surface = 'info') {
  const reactionHtml = reaction => {
    const { name, listLabel, buttonId, panelId } = sheetReactions[reaction];
    return `
      <div class="sheet-reaction-btn-wrap" id="${buttonId}Wrap" data-reaction="${reaction}">
        <button class="sheet-reaction-btn" id="${buttonId}" type="button" aria-labelledby="${buttonId}Label" aria-pressed="false" disabled>
          <span class="sheet-reaction-label"><span id="${buttonId}Label">${name}</span><span class="sheet-reaction-check" aria-hidden="true"></span></span>
          ${reaction === 'played' ? '<span class="sheet-reaction-reason" id="sheetPlayedReason" hidden>플레이 기록 있음</span>' : ''}
        </button>
        <span class="sheet-reaction-count">—</span>
        <button class="sheet-reaction-expand-btn" id="${buttonId.replace('Btn', 'ExpandBtn')}" type="button" aria-label="${listLabel} 보기" aria-controls="${panelId}" aria-expanded="false" hidden>
          <span class="sheet-reaction-counter"><span class="sheet-reaction-members-count"></span><span class="sheet-reaction-arrow" aria-hidden="true">▾</span></span>
        </button>
        <div class="sheet-reaction-users-panel" id="${panelId}" role="group" aria-label="${listLabel}" hidden></div>
      </div>`;
  };
  return `
    <div class="sheet-feedback-reactions" data-game-id="${window.escH(gameKey)}" data-surface="${surface}">
      <div class="sheet-reaction-box">
        ${reactionHtml('liked')}${reactionHtml('curious')}${reactionHtml('played')}
      </div>
      <p class="sheet-reaction-error" role="status" hidden>게임 상태를 불러오지 못했어요. <button type="button">다시 불러오기</button></p>
    </div>`;
}

// 메커니즘·테마·디자이너 블록.
function _buildSheetMechsHtml(detail, mechanicsDisplay, categoriesDisplay) {
  return mechanicsDisplay.length || categoriesDisplay.length || detail.bgg.designers?.length ? `
      <div class="sheet-info-group">
        <div class="sheet-card-head">
          <p class="sheet-card-title">상세 정보</p>
          ${mechanicsDisplay.length || categoriesDisplay.length ? `<button class="sheet-mechs-toggle" id="sheetMechsToggle" onclick="toggleSheetMechs(this)">더보기</button>` : ''}
        </div>
        ${mechanicsDisplay.length || categoriesDisplay.length ? `
          <div class="sheet-mechs-wrap" id="sheetMechsWrap">
            ${mechanicsDisplay.length ? `
              <div class="sheet-mechs-section">
                <span class="sheet-mechs-label">진행</span>
                <p class="sheet-mechs-text is-clamped">${mechanicsDisplay.join(" · ")}</p>
              </div>
            ` : ""}
            ${categoriesDisplay.length ? `
              <div class="sheet-mechs-section">
                <span class="sheet-mechs-label">테마</span>
                <p class="sheet-mechs-text is-clamped">${categoriesDisplay.join(" · ")}</p>
              </div>
            ` : ""}
          </div>
        ` : ""}
        ${detail.bgg.designers?.length ? `
          <div class="sheet-meta">
            <span class="sheet-meta-label">디자이너</span>
            <span>${detail.bgg.designers.join(", ")}</span>
          </div>
        ` : ""}
      </div>
    ` : "";
}

function _buildSameDesignerHtml(gameKey, detail) {
  const _sameDesignGames = [];
  if (detail.bgg?.designers?.length && window.gameData) {
    const _dSet = new Set(detail.bgg.designers);
    for (const [_k, _g] of Object.entries(window.gameData)) {
      if (_k === gameKey) continue;
      if (_g.bgg?.designers?.some(d => _dSet.has(d))) {
        _sameDesignGames.push({ key: _k, g: _g });
      }
    }
  }
  return _sameDesignGames.length ? `
    <div class="sheet-same-designer sheet-info-group">
      <p class="sheet-meta-label" style="margin-bottom:8px">같은 디자이너의 다른 게임</p>
      <div class="sheet-same-design-scroll">
        ${_sameDesignGames.map(({ key: _k, g: _g }) => {
          const _title = _g.title?.display || _g.title?.owned || _k;
          const _img = getGameDetailImage(_g);
          const _safeTitle = window.escH(_title);
          const _safeKey = String(_k).replace(/'/g,"\\'");
          const _safeFromKey = String(gameKey).replace(/'/g,"\\'");
          return `<button class="sheet-same-design-card" type="button" onclick="openGameSheet('${_safeKey}', false, '${_safeFromKey}')">
            <img class="sheet-same-design-thumb" src="${_img}" alt="${_safeTitle}" onerror="this.onerror=null;this.src='${DEFAULT_GAME_IMAGE}';">
            <span class="sheet-same-design-title">${_safeTitle}</span>
          </button>`;
        }).join('')}
      </div>
    </div>` : '';
}

function buildGameInfoHeader(detail) {
  return `
    <div class="sheet-sticky-bar" id="sheetStickyBar" onclick="if(!event.target.closest('button,img')){const p=gameSheet?.querySelector('.game-sheet-scroll');if(p)p.scrollTo({top:0,behavior:'smooth'});}">
      <img class="sheet-sticky-thumb"
        src="${detail.image || DEFAULT_GAME_IMAGE}"
        alt="${detail.title}"
        onerror="this.onerror=null;this.src='${DEFAULT_GAME_IMAGE}';"
        onclick="event.stopPropagation();_openCoverModal('${(detail.image || DEFAULT_GAME_IMAGE).replace(/'/g,"\\'")}');"
        style="cursor:pointer;"
      >
      <span class="sheet-sticky-title">${detail.title}</span>
      ${detail.rating ? `<span class="sheet-sticky-bgg">⭐ ${formatRating(detail.rating)}</span>` : ""}
      <button aria-label="게임 정보 닫기" class="sheet-sticky-close" type="button" onclick="closeGameSheet()">✕</button>
    </div>
  `.trim();
}

function openGameSheet(gameKey, restoreScroll = false, fromKey = null, noAnim = false, { gameKeys, visited = new Map(), recordOrigin = null } = {}) {
  const guideGame = window.gameData?.[gameKey];
  if (_requestAncestorFunctionalSurface('game-sheet', { mode: 'info', gameKey, restoreScroll, fromKey, noAnim, gameKeys })) return;
  if (_requestModalStack(guideGame ? 'game-info' : 'game-record', { game: String(gameKey || '') }, { presentation: 'overlay' })) return;
  gameKeys ??= restoreScroll && _gameSheetInfoRoute?.gameKey === gameKey ? _gameSheetInfoRoute.gameKeys : [];
  if (fromKey && _gameSheetView?.mode === 'info' && _gameSheetView.gameKey === fromKey) {
    _gameSheetHistory.push(parkGameSheet('.sheet-same-design-scroll'));
  } else if (!restoreScroll) {
    _gameSheetHistory = [];
  }
  _gameRecordOrigin = null;
  _gameInfoRecordOrigin = recordOrigin;
  _gameSheetView = { mode: 'info', gameKey, gameKeys, browseInfo: true, visited };
  _gameSheetInfoRoute = { gameKey, gameKeys };
  _currentSheetGameKey = gameKey;
  const game = guideGame;

  if(
    !gameSheet ||
    !gameSheetContent
  ){
    return;
  }
  gameSheetContent._stopGameNavigation?.();

  // 미보유 게임(gameData 없음): 정보시트가 없으므로 기록시트로 라우팅
  if (!game) {
    if (typeof gameKey === 'string' && gameKey) {
      return openGameRecordSheet(gameKey, { gameKeys, browseInfo: true, visited });
    }
    return;
  }

  onCloseCommentModal();
  onClosePhotoModal();
  _closeAllMoreMenus();

  const detail =
    GameView.getGameDetailData(game);

  const difficulty =
    GameView.getDifficultyData(detail.difficultyWeight);

  const isCooperative =
    game.bgg?.mechanics?.includes("Cooperative Game") || false;

  const difficultyLabel = isCooperative
    ? (detail.difficultyWeight <= 2.50 ? "쉬운 협력게임" : "어려운 협력게임")
    : difficulty.label;

  const weightDisplay = detail.difficultyWeight > 0
    ? ` 🏠 ${formatDifficultyWeight(detail.difficultyWeight)}`
    : "";

  const bestText = formatPlayers(detail.bestPlayers);
  const recArr   = detail.recommendedPlayers;
  const recShort = _formatPlayerSet(recArr);
  const playersLine =
    bestText !== "-" && recShort ? `베스트 ${bestText} (추천 ${recShort}명)`
    : bestText !== "-" ? `베스트 ${bestText}`
    : recShort ? `추천 ${recShort}명`
    : detail.playerRangeText || "-";

  const shelfGroupId = game.cottage?.shelfGroupId || "";
  const shelfLabel   = getGameShelfLabel(game);
  // game-location.html 섹션 ID: '협력'은 weight 기준으로 hard_coop / easy_coop으로 분기
  const shelfSectionId = (() => {
    if (shelfGroupId === '협력') {
      const w = game.bgg?.weight;
      return (w && w >= 2.5) ? 'hard_coop' : 'easy_coop';
    }
    return shelfGroupId;
  })();
  const mechanicsDisplay  = (detail.bgg.mechanicsKo?.length  ? detail.bgg.mechanicsKo  : detail.bgg.mechanics)  || [];
  const categoriesDisplay = (detail.bgg.categoriesKo?.length ? detail.bgg.categoriesKo : detail.bgg.categories) || [];

  // 인원 정보
  const bestDisplayMain = bestText !== "-"
    ? `<span class="sheet-player-icon">👥</span> 베스트 ${bestText}`
    : (recShort ? `<span class="sheet-player-icon">👥</span> 추천 ${recShort}명` : `<span class="sheet-player-icon">👥</span> -`);
  const bestDisplaySub = bestText !== "-" && recShort
    ? `(추천 ${recShort}명)`
    : "";

  // 무게/난이도 정보
  const weightMain = detail.difficultyWeight > 0
    ? `🎯 ${formatDifficultyWeight(detail.difficultyWeight)}`
    : `🎯 ${difficultyLabel}`;
  const weightSub = detail.difficultyWeight > 0
    ? `(${difficultyLabel})`
    : "";

  const _sameDesignHtml = _buildSameDesignerHtml(gameKey, detail);

  const _prevHistKey = _gameSheetHistory.at(-1)?.view.gameKey;
  const _prevHistGame = _prevHistKey ? window.gameData?.[_prevHistKey] : null;
  const _prevHistTitle = _prevHistGame ? (_prevHistGame.title?.display || _prevHistGame.title?.owned || _prevHistKey) : null;
  const _locationReturn = _gameLocationNavigation?.rootGameKey === gameKey && _gameSheetHistory.length === 0
    ? _gameLocationNavigation
    : null;

  gameSheetContent.innerHTML = `
    <!-- 고정 헤더 (진입 시부터 표시) -->
    ${buildGameInfoHeader(detail)}

    <!-- 위치에서 고른 게임은 location local navigation이 일반 게임 history보다 우선한다. -->
    ${_locationReturn
      ? '<button class="sheet-back-btn sheet-back-btn--hist" type="button" data-game-location-return>← 게임 위치</button>'
      : _prevHistKey ? `<button class="sheet-back-btn sheet-back-btn--hist" type="button" onclick="goBackGameSheet()">← ${_prevHistTitle ? window.escH(_prevHistTitle) : '이전 게임'}</button>` : ''}

    ${detail.bggTitle && detail.bggTitle !== detail.title ? `<p class="sheet-en-title">${window.escH(detail.bggTitle)}</p>` : ''}
    <div class="sheet-info-photos" id="sheetPhotoPreview-${gameKey}" hidden></div>

    <!-- 설명 + 버튼 -->
    <div class="sheet-header">
      <div class="sheet-title-block">
        ${getAvailNoticHtml(game)}
        ${detail.summaryKo ? `<p class="sheet-summary">${detail.summaryKo}</p>` : ""}
        <div class="sheet-links-block">
          <div class="sheet-links-row2">
            <button class="sheet-loc-btn" type="button" onclick="openShelfSheet('${rootPath}pages/game/game-location.html?${shelfSectionId ? 'shelf=' + encodeURIComponent(shelfSectionId) + '&' : ''}embed=1&highlight=${encodeURIComponent(gameKey)}')">📍 ${shelfLabel} ← 게임 위치</button>
            <a class="sheet-yt-btn"
              href="${detail.youtubeUrl || `https://www.youtube.com/results?search_query=${encodeURIComponent(cleanTitleForYoutubeSearch(detail.title) + ' 보드게임')}`}"
              onclick="return confirm('유튜브로 이동할까요?')"
              target="_blank" rel="noopener noreferrer">
              <svg viewBox="0 0 24 24" width="12" height="12" fill="currentColor" aria-hidden="true"><path d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.6 12 3.6 12 3.6s-7.5 0-9.4.5A3 3 0 0 0 .5 6.2C0 8.1 0 12 0 12s0 3.9.5 5.8a3 3 0 0 0 2.1 2.1c1.9.5 9.4.5 9.4.5s7.5 0 9.4-.5a3 3 0 0 0 2.1-2.1c.5-1.9.5-5.8.5-5.8s0-3.9-.5-5.8zM9.7 15.5V8.5l6.3 3.5-6.3 3.5z"/></svg>
              룰 영상
            </a>
          </div>
          <div class="sheet-org-area" id="sheetOrgArea-${gameKey}"></div>
        </div>
      </div>
    </div>

    <!-- 인원 · 시간 · 무게 한 줄 -->
    <div class="sheet-stats-block">
      <div class="sheet-stats-row">
        <span class="sheet-stats-item">
          <span class="sheet-stats-main">${bestDisplayMain}</span>
          ${bestDisplaySub ? `<span class="sheet-stats-sub">${bestDisplaySub}</span>` : ""}
        </span>
        <span class="sheet-stats-dot">·</span>
        <span class="sheet-stats-item">
          <span class="sheet-stats-main">⏱ ${detail.playingTimeText || "-"}</span>
        </span>
        <span class="sheet-stats-dot">·</span>
        <span class="sheet-stats-item">
          <span class="sheet-stats-main">${weightMain}</span>
          ${weightSub ? `<span class="sheet-stats-sub">${weightSub}</span>` : ""}
        </span>
      </div>
    </div>

    <!-- 분위기 태그 -->
    ${detail.displayTags?.length ? `
      <div class="sheet-dtags">
        ${detail.displayTags.map(t => `<span class="sheet-dtag">${t}</span>`).join("")}
      </div>
    ` : ""}
    <!-- 게임 설명 (한국어 소스만 표시) -->
    ${(detail.bgg.descriptionKo || detail.commentSource !== 'bgg') && detail.comment ? `
      <div class="sheet-section">
        <div class="sheet-card-head">
          <p class="sheet-card-title">게임 설명</p>
          <button class="sheet-desc-toggle" id="sheetDescToggle" onclick="toggleSheetDesc(this)">더보기</button>
        </div>
        <div class="sheet-desc-wrap">
          <p class="sheet-desc is-clamped" id="sheetDesc">${detail.comment.replace(/\n/g, '<br>')}</p>
        </div>
      </div>
    ` : ""}

    <!-- 메커니즘 · 테마 + 디자이너 -->
    ${_buildSheetMechsHtml(detail, mechanicsDisplay, categoriesDisplay)}

    ${_sameDesignHtml}

    <!-- 좋아요 / 궁금해요 (게임 정보 영역 끝) -->
    ${_buildSheetReactionsHtml(gameKey)}

    ${_buildSheetRecordsHtml(gameKey)}

  `;
  gameSheetContent.querySelector('[data-game-location-return]')?.addEventListener('click', () => {
    _locationReturn?.returnToShelf();
  });

  _openAndInitSheet(gameKey, restoreScroll, noAnim);
  bindGameSheetNavigation();
}

function _gameIds(gameKey) {
  const bggId = window.gameData?.[gameKey]?.bgg?.id;
  if (!bggId || String(bggId) === gameKey) return [gameKey];
  return [gameKey, String(bggId)];
}

// 게임평↔플레이기록 연동: 내 기록 전체 / 후기 없는 기록만 조회
async function _getMyUnlinkedPlayRecords(gameKey) {
  const _cu = window.getKakaoUser?.();
  if (!_cu?.id || !window.CottageDB) return { all: [], unreviewed: [] };
  const records = await window.CottageDB.getGamePlayRecords(_gameIds(gameKey));
  const all = records.filter(r => String(r.user_id) === String(_cu.id));
  const unreviewed = all.filter(r => !r.review_text);
  return { all, unreviewed };
}

// 게임평↔플레이기록 연동(Stage 3): 남(내가 아닌 사람)의 세션 목록 — 최신순, dedupe.
// 세션 식별 = group_name|played_at|player_count|player_names. 그룹·날짜 둘 다 없으면 세션으로 안 봄.
async function _getOthersSessions(gameKey) {
  const _cu = window.getKakaoUser?.();
  if (!window.CottageDB) return [];
  const records = await window.CottageDB.getGamePlayRecords(_gameIds(gameKey));
  const myId = _cu?.id ? String(_cu.id) : null;
  const byKey = new Map();
  for (const r of records) {
    if (myId && String(r.user_id) === myId) continue;   // 남의 기록만
    if (!r.group_name && !r.played_at) continue;          // 세션 식별 불가
    const key = `${r.group_name || ''}|${r.played_at || ''}|${r.player_count || ''}|${r.player_names || ''}`;
    if (!byKey.has(key)) {
      byKey.set(key, {
        game_id: r.game_id,
        group_name: r.group_name || null,
        played_at: r.played_at || null,
        player_count: r.player_count || null,
        player_names: r.player_names || null,
        nickname: r.nickname || null,
        rec_ids: [],   // 이 세션에 속한 기록 id들 (특정 기록에서 진입 시 프리셀렉트 매칭용)
      });
    }
    if (r.id != null) byKey.get(key).rec_ids.push(String(r.id));
  }
  const sessions = [...byKey.values()];
  sessions.sort((a, b) => String(b.played_at || '').localeCompare(String(a.played_at || '')));
  return sessions;
}

// 특정 기록에서 진입(⋯메뉴)했을 때 그 기록/세션을 "연동" 기본값으로 체크+선택.
// linkSelect에 내 기록(value=id) 또는 남 세션(data-join, data-rec-ids) 옵션이 이미 채워진 뒤 호출.
function _preselectLinkOption(linkCheck, linkSelect, recordId) {
  if (!recordId || !linkSelect) return false;
  const rid = String(recordId);
  let matched = null;
  for (const opt of linkSelect.options) {
    if (opt.value === rid) { matched = opt; break; }                                  // 내 기록 직접 매칭
    if (opt.dataset.join === '1' && (opt.dataset.recIds || '').split(',').includes(rid)) { matched = opt; break; }  // 남 세션 소속
  }
  if (!matched) return false;
  if (linkCheck) linkCheck.checked = true;
  linkSelect.value = matched.value;
  linkSelect.style.display = 'block';
  return true;
}

// Stage 3(1안): 남의 세션에 내 후기로 참여 — 확인창에서 바로 내 기록 생성(입력폼·페이지이동 없음).
// sourceCommentId 있으면 연동 성공 후 원본 게임평 삭제(후기 이동 = 중복 표시 방지).
function _openJoinConfirm(gameKey, sessions, reviewText, sourceCommentId) {
  const _u = window.getKakaoUser?.();
  if (!_u?.id || !window.CottageDB || !sessions?.length) return;
  const esc = s => window.escH(s);   // GS5: 정본 위임 (supabase-client.js)
  const sessLabel = s => {
    const d = window.formatPlayDateLabel(s.played_at) || '날짜 미상';
    return `${d}${s.group_name ? ' · ' + esc(s.group_name) : ''}${s.player_count ? ' · ' + s.player_count + '명' : ''}${s.nickname ? ' · ' + esc(s.nickname) + '님' : ''}`;
  };
  let modal = document.getElementById('sheetJoinModal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'sheetJoinModal';
    modal.className = 'sheet-comment-modal';
    modal.innerHTML = `
      <div class="sheet-comment-modal-box">
        <p class="sheet-comment-modal-title">플레이 기록에 남기기</p>
        <div class="sheet-join-body"></div>
        <div class="sheet-comment-modal-actions">
          <button class="sheet-comment-form-cancel" type="button" data-act="cancel">취소</button>
          <button class="sheet-comment-form-submit" type="button" data-act="ok">남기기</button>
        </div>
      </div>`;
    modal.addEventListener('click', e => { if (e.target === modal) modal.style.display = 'none'; });
    document.body.appendChild(modal);
  }
  const rv = (reviewText || '').trim();
  const body = modal.querySelector('.sheet-join-body');
  body.innerHTML = `
    ${sessions.length > 1
      ? `<select aria-label="참여할 기록 고르기" class="sheet-join-select">${sessions.map((s, i) => `<option value="${i}">${sessLabel(s)}</option>`).join('')}</select>`
      : `<div class="sheet-join-session">📅 ${sessLabel(sessions[0])}</div>`}
    ${rv ? `<div class="sheet-join-review">💬 “${esc(rv.slice(0, 60))}${rv.length > 60 ? '…' : ''}”</div>` : ''}
    <p class="sheet-join-hint">이 세션에 <b>내 플레이 기록</b>으로 후기를 남깁니다.</p>`;
  const okBtn = modal.querySelector('[data-act="ok"]');
  const cancelBtn = modal.querySelector('[data-act="cancel"]');
  cancelBtn.onclick = () => { modal.style.display = 'none'; };
  okBtn.disabled = false;
  okBtn.onclick = async () => {
    const sel = body.querySelector('.sheet-join-select');
    const s = sessions[sel ? parseInt(sel.value) : 0];
    okBtn.disabled = true;
    // 세션 필드(게임·인원·참여자·그룹·날짜)를 원본 그대로 복사 → 모임별·게임별 뷰 모두 같은 세션에 nest
    const res = await window.CottageDB.recordGamePlay(
      s.game_id, s.player_count || null, s.player_names || null, null, null,
      _u.nickname || null, _u.id, s.group_name || null, s.played_at || null, null, rv || null
    );
    if (res?.error) { console.error('[_openJoinConfirm] recordGamePlay 실패', res.error); okBtn.disabled = false; alert('저장에 실패했어요. 다시 시도해 주세요.'); return; }
    window.CottageDB?.trackEvent('record_complete', { game_id: s.game_id });
    if (sourceCommentId) {
      const del = await window.CottageDB.deleteComment(sourceCommentId);
      if (del?.error) console.error('[_openJoinConfirm] 연동 후 원본 게임평 삭제 실패', del.error);
    }
    modal.style.display = 'none';
    await initSheetComments(gameKey);
    await initSheetCommentsPreview(gameKey);
    await initPlayWidget(gameKey);
    window.refreshPlayRecordsBoard?.(); // 세션 참여로 새 기록 생성 → 게시판 반영
    showActionToast('세션에 후기를 남겼어요');
  };
  modal.style.display = 'flex';
}

// 체크박스를 안 켜고 등록하려는데 연동 대상(이 게임에 내 미연동 기록이 정확히 1건)이
// 뻔히 있을 때만 부른다(2건 이상은 어느 게 맞는지 애매해 여기서 다루지 않는다).
// 🚨 쓰기 전에 물어본다 — 처음엔 게임평만 "일단 독립으로 써놓고 사후에 연동할지" 물었는데,
// 취소해도 이미 써진 독립 게임평이 남는 구조가 이상하다는 지적을 받아 사진 흐름과 맞췄다.
// 🚨 팝업 위에 팝업이 겹치는 게 오히려 복잡해 보인다는 지적(2026-07-31)을 받아, 별도 모달을
// 새로 띄우지 않고 **같은 모달 안에서** 입력 영역(.sheet-comment-modal-normal)을 숨기고
// 그 자리에 확인 UI(.sheet-link-confirm-inline)를 펼치는 방식으로 변경 — 겉보기엔 모달 하나가
// 유지된 채 내용만 바뀐다. [취소]는 원래 입력 화면으로 돌아간다(아무 것도 안 씀), [그냥 남기기]는
// 원래 하려던 대로(미연동), [연동하기]는 그 자리에서 바로 기존 기록에 합친다.
// modalEl = getOrCreateCommentModal()이 반환한 모달. Promise로
// 'cancel'/'plain'/'link' 중 하나를 반환.
function _confirmLinkOrPlain(modalEl, record) {
  return new Promise(resolve => {
    const esc = s => window.escH(s);
    const d = formatPlayRecordDate(record) || '날짜 미상';
    const label = `${d}${record.group_name ? ' · ' + esc(record.group_name) : ''}${record.player_count ? ' · ' + record.player_count + '명' : ''}`;
    const normalEl = modalEl.querySelector('.sheet-comment-modal-normal');
    const inlineEl = modalEl.querySelector('.sheet-link-confirm-inline');
    inlineEl.innerHTML = `
      <p class="sheet-comment-modal-title">이미 있는 기록에 남길까요?</p>
      <div class="sheet-join-session">📅 ${label}</div>
      <p class="sheet-join-hint">이 게임에 이미 남긴 <b>내 플레이 기록</b>이 있어요. 새로 남길까요, 여기에 이어서 남길까요?</p>
      <div class="sheet-comment-modal-actions sheet-comment-modal-actions--triple">
        <button class="sheet-comment-form-cancel" type="button" data-act="cancel">취소</button>
        <button class="sheet-comment-form-plain" type="button" data-act="plain">그냥 남기기</button>
        <button class="sheet-comment-form-submit" type="button" data-act="link">연동하기</button>
      </div>`;
    const restore = () => { inlineEl.style.display = 'none'; inlineEl.innerHTML = ''; normalEl.style.display = ''; };
    inlineEl.querySelector('[data-act="cancel"]').onclick = () => { restore(); resolve('cancel'); };
    inlineEl.querySelector('[data-act="plain"]').onclick = () => { restore(); resolve('plain'); };
    inlineEl.querySelector('[data-act="link"]').onclick = () => { restore(); resolve('link'); };
    normalEl.style.display = 'none';
    inlineEl.style.display = '';
  });
}

async function updateSheetPlayCountLink(gameKey) {
  if (!window.CottageDB) return;
  const count = await window.CottageDB.getGamePlayCount(_gameIds(gameKey));
  const link = document.getElementById(`sheetPlayCountLink-${gameKey}`);
  if (link) link.textContent = `플레이 기록 ${count}건 보기 →`;
}

function closeGameSheet(){
  // 게임 위치에서 연 B의 ×/backdrop close는 B만 남기지 않고 local chain 전체를 종료한다.
  // backdrop은 A/B 데이터가 아니라 persistent #gameSheet presentation root가 계속 소유한다.
  if (_gameLocationNavigation) {
    const navigation = _gameLocationNavigation;
    _gameLocationNavigation = null;
    navigation.closeFlow();
  } else if (window.CottageModalStack?.pop()) return;
  if(!gameSheet){
    return;
  }
  gameSheetContent?._stopGameNavigation?.();
  _gameSheetInfoRoute = null;
  _gameSheetView = null;
  _gameRecordOrigin = null;
  _gameInfoRecordOrigin = null;

  const panel = gameSheet.querySelector('.game-sheet-scroll');
  if (panel?._stickyCleanup) {
    panel._stickyCleanup();
    delete panel._stickyCleanup;
  }

  // 닫을 때 시트 내부 스크롤을 기억 → openGameSheet(key, true)로 되돌아올 때 보던 지점 복원.
  // (종전엔 openGameRecordSheet만 저장해서, 토스트로 취향보드에 갔다 backTo로 돌아오면 옛 값이 복원됐다)
  _savedSheetScrollTop = panel ? panel.scrollTop : 0;

  gameSheet.classList.remove('is-active');
  _restoreGamePresentationStack();
  document.body.classList.remove('sheet-open');
  window.scrollTo(0, _savedBodyScrollY);
  _currentSheetGameKey = null;
  if (_gameSheetViewActive) {
    window.popActiveView?.(_gameSheetViewToken);
    _gameSheetViewActive = false;
    _gameSheetViewToken = null;
  }
}

// ── 게임평/기록 전용 바텀시트 ────────────────────────────────────────
function buildGameRecordHeader(gameKey) {
  const game = window.gameData?.[gameKey];
  const rawTitle = game?.title?.display || game?.title?.owned || game?.title?.bgg || gameKey;
  const safeTitle = window.escH(rawTitle);
  const detail = game ? GameView?.getGameDetailData(game) : null;
  const image = detail?.image || DEFAULT_GAME_IMAGE;
  const rating = detail?.rating;
  return `
    <div class="sheet-sticky-bar" onclick="if(!event.target.closest('button')){const p=gameSheet?.querySelector('.game-sheet-scroll');if(p)p.scrollTo({top:0,behavior:'smooth'});}">
      <img class="sheet-sticky-thumb"
        src="${image}"
        alt="${safeTitle}"
        onerror="this.onerror=null;this.src='${DEFAULT_GAME_IMAGE}';"
      >
      <span class="sheet-sticky-title">${safeTitle} 기록</span>
      ${rating ? `<span class="sheet-sticky-bgg">⭐ ${formatRating(rating)}</span>` : ""}
      <button aria-label="게임 정보 닫기" class="sheet-sticky-close" type="button" onclick="closeGameSheet()">✕</button>
    </div>`;
}

function openGameRecordSheet(gameKey, { gameKeys = [], browseInfo = false, fromInfo = false, visited = new Map(), commentId = '' } = {}) {
  if (_requestAncestorFunctionalSurface('game-sheet', { mode: 'record', gameKey, gameKeys, browseInfo, fromInfo, commentId })) return;
  if (_requestModalStack('game-record', { game: String(gameKey || ''), gameKeys }, { presentation: 'overlay' })) return;
  if (!gameSheet || !gameSheetContent) return;
  if (fromInfo && _gameInfoRecordOrigin?.view.gameKey === gameKey) {
    restoreGameSheet(_gameInfoRecordOrigin);
    return;
  }
  gameSheetContent._stopGameNavigation?.();
  _currentSheetGameKey = gameKey;
  onCloseCommentModal();
  onClosePhotoModal();
  _closeAllMoreMenus();

  const panel = gameSheet.querySelector('.game-sheet-scroll');
  _savedSheetScrollTop = panel ? panel.scrollTop : 0;
  _gameRecordOrigin = fromInfo && _gameSheetView?.mode === 'info' && _gameSheetView.gameKey === gameKey
    ? parkGameSheet() : null;
  if (_gameRecordOrigin) _gameRecordOrigin.scrollTop = 0;
  _gameInfoRecordOrigin = null;
  _gameSheetView = { mode: 'record', gameKey, gameKeys, browseInfo, visited };
  if (_gameSheetInfoRoute?.gameKey !== gameKey) _gameSheetInfoRoute = null;
  const owned = !!window.gameData?.[gameKey];
  const playWidget = `<div class="sheet-play-section">
    <div class="sheet-play-widget" id="sheetPlayWidget-${gameKey}"></div>
  </div>`;

  gameSheetContent.innerHTML = `
    ${buildGameRecordHeader(gameKey)}

    <!-- 뒤로가기 (미보유는 정보시트 없음 → 배지) -->
    ${owned
      ? '<button class="sheet-back-btn sheet-back-btn--hist" type="button" onclick="openGameInfoFromRecord()">← 게임 정보</button>'
      : `<div class="sheet-unowned-badge">🚫 미보유 · 게임 정보 없음</div>`}
    <div class="sheet-top-spacer"></div>
    ${_buildSheetReactionsHtml(gameKey, 'record')}
    <div class="sheet-social-group">
      ${playWidget}
      <div class="sheet-play-section">
        <div class="sheet-comments-area">
          <div class="sheet-comments-header">
            <span class="sheet-comments-count-label" id="sheetPhotosCount-${gameKey}">사진</span>
            <button class="sheet-comment-write-btn" data-game-id="${gameKey}" onclick="onOpenPhotoInput(this)" type="button" aria-expanded="false" aria-controls="sheetPhotoRecordPicker">📷 남기기</button>
          </div>
          <div id="sheetPhotoRecordPicker" class="sheet-review-record-picker" role="group" aria-label="사진을 남길 기록 선택" hidden></div>
          <div class="sheet-record-photo-gallery" id="sheetPhotosArea-${gameKey}"><span class="sheet-comments-empty">불러오는 중...</span></div>
        </div>
      </div>
      <div class="sheet-comments-area">
        <div class="sheet-comments-header">
          <span class="sheet-comments-count-label" id="sheetCommentsCount-${gameKey}">게임평</span>
          <div class="sheet-comments-header-right">
            <button class="sheet-comment-write-btn" data-game-id="${window.escH(gameKey)}" onclick="onChooseReviewRecord(this)" type="button" aria-expanded="false" aria-controls="sheetReviewRecordPicker">게임평 쓰기</button>
          </div>
        </div>
        <div id="sheetReviewRecordPicker" class="sheet-review-record-picker" role="group" aria-label="게임평을 남길 곳 선택" hidden></div>
        <div class="sheet-comments-list" id="sheetCommentsList-${gameKey}">
          <span class="sheet-comments-empty">불러오는 중...</span>
        </div>
      </div>
    </div>
  `;

  if (panel) panel.scrollTop = 0;
  if (!gameSheet.classList.contains('is-active')) _savedBodyScrollY = window.scrollY;
  gameSheet.classList.add('is-active');
  document.body.classList.add('sheet-open');
  _ensureGameSheetViewToken();
  bindGameSheetNavigation();

  // 래퍼가 쿼리 오류는 내부에서 로그함(2단계). 여기 catch는 init 함수 렌더 로직의 JS 예외를 삼키던 자리
  const view = _gameSheetView;
  const comments = initSheetComments(gameKey).catch(err => console.error('[initSheetComments]', err));
  initSheetLikes(gameKey).catch(err => console.error('[initSheetLikes]', err));
  const plays = initPlayWidget(gameKey).catch(err => console.error('[initPlayWidget]', err));
  const photos = initSheetPhotos(gameKey).catch(err => {
    const _el = document.getElementById(`sheetPhotosArea-${gameKey}`);
    if (_el) _el.innerHTML = '<span class="sheet-comments-empty">사진을 불러올 수 없습니다</span>';
    console.error('[initSheetPhotos]', err);
  });
  if (commentId) {
    void Promise.all([comments, plays, photos]).then(() => {
      if (_gameSheetView !== view) return;
      const list = document.getElementById(`sheetCommentsList-${gameKey}`);
      const target = list?.querySelector(`[data-sheet-comment-id="${CSS.escape(String(commentId))}"]`);
      if (target?.closest('.sheet-list-rest')?.style.display === 'none') {
        list.querySelector('.sheet-list-more-btn')?.click();
      }
      const anchor = target || list?.closest('.sheet-comments-area');
      target?.classList.add('is-record-target');
      anchor?.scrollIntoView({ block: 'center', behavior: 'instant' });
    });
  }
}

function bindGameSheetNavigation() {
  const { gameKey, gameKeys, browseInfo, mode, visited } = _gameSheetView;
  const recordOnRight = mode === 'info' ? _gameInfoRecordOrigin : null;
  const historyEntry = mode === 'info' ? recordOnRight || _gameSheetHistory.at(-1) : _gameRecordOrigin;
  const scroller = gameSheetContent.closest('.game-sheet-scroll');
  if (!scroller || (!historyEntry && (gameKeys.length < 2 || !gameKeys.includes(gameKey)))) return;
  const shell = scroller.closest('.game-sheet-panel');
  const index = gameKeys.indexOf(gameKey);
  const preview = (key, showInfo = browseInfo) => {
    const card = document.createElement('div');
    card.className = 'game-sheet-scroll';
    card.dataset.gameKey = key;
    const game = showInfo && window.gameData?.[key];
    if (game) {
      const detail = GameView.getGameDetailData(game);
      card.innerHTML = `${buildGameInfoHeader(detail)}
        <div class="sheet-header"><div class="sheet-title-block">
        ${detail.summaryKo ? `<p class="sheet-summary">${detail.summaryKo}</p>` : ''}
        </div></div>`;
    } else {
      card.innerHTML = `${buildGameRecordHeader(key)}
        <div class="sheet-top-spacer"></div>
        <div class="sheet-play-box"><div class="sheet-play-record">플레이 기록</div>
        <p class="sheet-comments-empty">불러오는 중...</p></div>`;
    }
    return card;
  };
  const cards = recordOnRight ? [scroller, preview(recordOnRight.view.gameKey, false)] :
    historyEntry ? [preview(historyEntry.view.gameKey), scroller] :
    [gameKeys[index - 1], gameKey, gameKeys[index + 1]].filter(Boolean)
      .map(key => key === gameKey ? scroller : preview(key));
  scroller.classList.add('is-open');
  gameSheetContent._stopGameNavigation = window.bindPlayDateNavigation(shell, {
    groups: [cards],
    sheetControls: shell,
    scrollOwner: scroller,
    labels: recordOnRight ? [null, '게임 기록으로 돌아가기'] :
      historyEntry ? [mode === 'record' ? '게임 정보로 돌아가기' : '이전에 방문한 게임', null] : null,
    getIncomingPreview: next => {
      const saved = historyEntry || visited.get(next.dataset.gameKey);
      if (!saved) return null;
      const element = document.createElement('div');
      element.className = 'game-sheet-scroll';
      element.dataset.gameKey = saved.view.gameKey;
      const strips = Array.from(saved.content.querySelectorAll(gameSheetStrips), strip => saved.strips.get(strip));
      element.append(saved.content.cloneNode(true));
      return { element, restore: incoming => positionGameSheet(incoming, saved, strips) };
    },
    viewport: () => {
      const { top, bottom } = shell.getBoundingClientRect();
      return { top, bottom };
    },
    reveal: next => {
      if (historyEntry) {
        if (recordOnRight || mode === 'record') restoreGameSheet(historyEntry);
        else goBackGameSheet();
        return;
      }
      const key = next.dataset.gameKey;
      const saved = visited.get(key);
      visited.delete(key);
      visited.set(gameKey, parkGameSheet());
      if (saved) restoreGameSheet(saved);
      else if (browseInfo) openGameSheet(key, false, null, true, { gameKeys, visited });
      else openGameRecordSheet(key, { gameKeys, visited });
    },
  });
}

async function initSheetOrganizerContent(gameKey) {
  const area = document.getElementById(`sheetOrgArea-${gameKey}`);
  if (!area || !window.CottageDB?.getGameOverride) return;
  const override = await window.CottageDB.getGameOverride(gameKey);
  const photos = override?.organizer_photo_urls || [];
  const organizerNote = override?.organizer_note || ''; // 022: 정리 방법 글(사진과 병행)
  // 021: rule_sections(구조화 4칸)이 정본. 구버전 rule_note(단일 텍스트)만 있는 게임은
  // 그걸 "게임 진행" 한 칸으로 보여준다(소제목 없이 통째로 넣던 옛 방식과 제일 가까운 자리) —
  // 재입력 전까지 화면에서 사라지지 않게 하는 하위호환용이다.
  const sections = override?.rule_sections && Object.keys(override.rule_sections).length
    ? override.rule_sections
    : (override?.rule_note ? { play: override.rule_note } : null);
  const errorNote = override?.error_note || '';
  const hasRule = !!sections;
  if (!photos.length && !hasRule && !errorNote && !organizerNote) { area.innerHTML = ''; return; }
  const _og = window.gameData?.[gameKey];
  const gameName = _og?.title?.display || _og?.title?.owned || String(gameKey);

  let html = '';
  if (hasRule) html += `<button class="sheet-org-btn" type="button" data-org-action="rule">📖 게임 방법</button>`;
  if (errorNote) html += `<button class="sheet-org-btn is-warn" type="button" data-org-action="error">⚠️ 자주 틀리는 규칙</button>`;
  if (photos.length || organizerNote) html += `<button class="sheet-org-btn" type="button" data-org-action="photos">📦 정리 방법</button>`;
  area.innerHTML = html;

  // 세 버튼 전부 같은 룰 허브 모달을 연다 — 누른 섹션만 펼치고 나머지는 접어서 시작(_openRuleHubModal 참조).
  const _org = { sections, errorNote, photos, organizerNote };
  area.querySelector('[data-org-action="rule"]')?.addEventListener('click', () => _openRuleHubModal(gameName, _org, 'rule', gameKey));
  area.querySelector('[data-org-action="error"]')?.addEventListener('click', () => _openRuleHubModal(gameName, _org, 'error', gameKey));
  area.querySelector('[data-org-action="photos"]')?.addEventListener('click', () => _openRuleHubModal(gameName, _org, 'photos', gameKey));
}

async function initSheetCommentsPreview(gameKey) {
  const el = document.getElementById(`sheetCommentsPreview-${gameKey}`);
  const labelEl = document.getElementById(`sheetPreviewCommentLabel-${gameKey}`);
  if (!el || !window.CottageDB) return;

  const [comments, playReviews] = await Promise.all([
    window.CottageDB.getGameComments(_gameIds(gameKey), 5),
    window.CottageDB.getPlayReviewsByGame(_gameIds(gameKey), 5),
  ]);

  const currentUser = window.getKakaoUser?.();
  const commentItems = comments.map(c => ({ id: c.id, user_id: c.user_id, text: c.comment_text, nick: c.nickname || '익명', date: c.created_at, source: 'comment' }));
  const playItems = playReviews.map(r => ({ id: r.id, user_id: r.user_id, text: r.review_text, nick: r.nickname || '익명', date: r.played_at || r.created_at || '', source: 'play' }));
  const allItems = [...commentItems, ...playItems].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const total = allItems.length;

  if (labelEl) labelEl.textContent = total > 0 ? `게임평 ${total}건` : '게임평';

  if (!total) {
    el.innerHTML = '<span class="sheet-comments-empty">게임평이 없습니다</span>';
    return;
  }

  const esc = s => window.escH(s);   // GS5: 정본 위임 (supabase-client.js)
  const cards = allItems.map(item => {
    const txt = esc(item.text);
    const nick = esc(item.nick);
    const dateStr = formatDate(item.date);
    const isMine = item.source === 'comment' && currentUser && String(item.user_id) === String(currentUser.id);
    const editBtns = isMine ? `<div class="sheet-comment-actions">
      <button class="sheet-comment-edit-btn" data-id="${item.id}" data-game="${esc(gameKey)}" data-text="${esc(item.text)}" onclick="onEditComment(this)" type="button">수정</button>
      <button class="sheet-comment-del-btn" data-id="${item.id}" data-game-key="${esc(gameKey)}" onclick="onDeleteCommentPreview(this)" type="button">삭제</button>
    </div>` : '';
    return `<div class="sheet-play-scroll-card">
      <span class="sheet-comment-nickname"><strong class="sheet-comment-nick"${item.user_id ? ` data-user-id="${item.user_id}" data-identity-user-id="${item.user_id}"` : ''}>${nick}</strong>${dateStr ? ` <span class="sheet-comment-date">${dateStr}</span>` : ''}</span>
      <p class="sheet-comment-text">${txt}</p>
      ${editBtns}
    </div>`;
  }).join('');
  el.innerHTML = `<div class="sheet-play-scroll">${cards}</div>`;
  el.querySelectorAll('.sheet-comment-nick[data-user-id]').forEach(n => {
    n.style.cursor = 'pointer';
    n.addEventListener('click', e => { e.stopPropagation(); const _b = _sheetBackTo(_currentSheetGameKey); closeGameSheet(); window.openOtherProfileSheet?.(n.dataset.userId, { backTo: _b }); });
  });
  void window.CottageAchievements?.hydrateIdentityIcons?.(el);
}

// historical player_names는 ID를 갖지 않으므로, 다른 D 화면과 같은 exact + unique resolver만 쓴다.
// 이 함수는 identity를 추정하거나 캐릭터를 조회하지 않고, 확정된 user_id만 hydrator에 넘긴다.
function buildPlayParticipantNickMap(profiles, records) {
  const nickUserMap = new Map();
  const addUniqueNick = (nickname, userId) => {
    const key = window.normalizeNick?.(nickname);
    const id = String(userId || '');
    if (!key || !id) return;
    if (!nickUserMap.has(key)) nickUserMap.set(key, id);
    else if (nickUserMap.get(key) !== id) nickUserMap.set(key, null);
  };
  (profiles || []).forEach(profile => {
    addUniqueNick(profile.nickname, profile.user_id);
    addUniqueNick(profile.real_name, profile.user_id);
    addUniqueNick(profile.public_nickname, profile.user_id);
  });
  (records || []).forEach(record => addUniqueNick(record.nickname, record.user_id));
  return nickUserMap;
}

function isPlayRecordAuthor(record, userId, profileNickMap) {
  const authorId = record.user_id || profileNickMap?.get(window.normalizeNick(record.nickname));
  return String(authorId || '') === userId;
}

function canWriteRecordReview(record, user, profileNickMap) {
  const userId = String(user?.id || '');
  if (!userId || !record.id || !record.game_id) return false;
  return isPlayRecordAuthor(record, userId, profileNickMap) ||
    String(record.player_names || '').split(',').some(
      name => profileNickMap?.get(window.normalizeNick(name)) === userId
    );
}

function _sheetPeopleHtml(record, esc) {
  return window.buildPlayPeopleHtml?.(record, { esc }) || '';
}

function _sheetPeopleMetaHtml(record, peopleHtml) {
  const items = [
    record?.player_count ? `<span class="pr-rec-tag pr-tag-count"><span class="pr-tag-icon">👥</span> ${record.player_count}명</span>` : '',
    peopleHtml || '',
  ].filter(Boolean);
  return items.length ? `<span class="sheet-play-people">${items.join('')}</span>` : '';
}

function _sheetPlayMetaHtml(record, esc) {
  const score = window.formatPlayScore?.(record?.score_note) || '';
  const parts = [
    record?.play_time_min ? `<span class="play-record-meta-time">${record.play_time_min}분</span>` : '',
    score ? esc(score) : '',
  ].filter(Boolean);
  return parts.length ? `<span class="sheet-play-meta">${parts.join(' · ')}</span>` : '';
}

function _hydrateSheetParticipantIcons(root, nickUserMap) {
  window.bindPlayRecordPeople?.(root, nickUserMap, userId => {
    const backTo = _sheetBackTo(_currentSheetGameKey);
    closeGameSheet();
    window.openOtherProfileSheet?.(userId, { backTo });
  });
  void window.CottageAchievements?.hydrateIdentityIcons?.(root);
}

async function initSheetPlayPreview(gameKey) {
  const el = document.getElementById(`sheetPlayPreview-${gameKey}`);
  const labelEl = document.getElementById(`sheetPreviewPlayLabel-${gameKey}`);
  if (!el || !window.CottageDB) return;

  const [records, count, profiles] = await Promise.all([
    window.CottageDB.getGamePlayRecords(_gameIds(gameKey), 5),
    window.CottageDB.getGamePlayCount(_gameIds(gameKey)),
    window.CottageDB.getAllProfiles?.() || [],
  ]);

  if (labelEl) labelEl.textContent = count > 0 ? `플레이기록 ${count}건` : '플레이기록';

  if (!records || !records.length) {
    el.innerHTML = '<span class="sheet-comments-empty">아직 기록이 없습니다</span>';
    return;
  }

  const esc = s => window.escH(s);   // GS5: 정본 위임 (supabase-client.js)
  const participantNickMap = buildPlayParticipantNickMap(profiles, records);

  const cards = records.map(r => {
    const dateStr = formatPlayRecordDate(r);
    const peopleHtml = _sheetPeopleHtml(r, esc);
    const _infoTag = _sheetPeopleMetaHtml(r, peopleHtml);
    const _scoreTag = _sheetPlayMetaHtml(r, esc);
    return `<div class="sheet-play-scroll-card">
      <span class="sheet-comment-nickname">
        ${dateStr ? `<span class="sheet-comment-date">${dateStr}</span>` : ''}
        ${r.group_name ? `<a class="sheet-preview-group sheet-history-link" href="${rootPath}pages/game/game-reviews.html?group=${encodeURIComponent(r.group_name)}${r.played_at ? '&date=' + encodeURIComponent(r.played_at) : ''}">${esc(r.group_name)}</a>` : ''}
      </span>
      <div class="sheet-play-info">
        ${_infoTag}${_scoreTag}
      </div>
    </div>`;
  }).join('');

  el.innerHTML = `<div class="sheet-play-scroll">${cards}</div>`;
  el.querySelectorAll('.sheet-comment-nick[data-user-id]').forEach(n => {
    n.style.cursor = 'pointer';
    n.addEventListener('click', e => { e.stopPropagation(); const _b = _sheetBackTo(_currentSheetGameKey); closeGameSheet(); window.openOtherProfileSheet?.(n.dataset.userId, { backTo: _b }); });
  });
  _hydrateSheetParticipantIcons(el, participantNickMap);
}

function _attachPhotoLightbox(container, allPhotos, entries, deleteOpts) {
  if (!window.openLightbox) return;
  function _buildCaption(e) {
    if (!e) return '';
    const esc = s => window.escH(s);   // GS5: 정본 위임 (supabase-client.js)
    const lines = [];
    if (e.nickname) lines.push(esc(e.nickname));
    const line1 = [e.group_name, formatPlayRecordDate(e)].filter(Boolean).join(' · ');
    if (line1) lines.push(esc(line1));
    const line2 = [e.player_count ? e.player_count + '명' : '', e.player_names, e.play_time_min ? e.play_time_min + '분' : ''].filter(Boolean).join(' · ');
    if (line2) lines.push(esc(line2));
    if (e.score_note) lines.push(esc(e.score_note));
    return lines.join('<br>');
  }
  const captions = entries ? entries.map(_buildCaption) : null;
  const lbOpts = captions ? { captions } : {};
  if (deleteOpts) {
    lbOpts.deletable = deleteOpts.deletable;
    lbOpts.onDelete = deleteOpts.onDelete;
  }
  container.querySelectorAll('.pr-rec-photo').forEach(img => {
    const trigger = img.closest('.sheet-info-photo-button') || img;
    trigger.addEventListener('click', () => {
      const idx = Number(img.dataset.idx || 0);
      // 삼키면 사진 클릭이 조용히 무반응이 된다(전역 부재·렌더 예외 둘 다 여기로 온다) → 로그 필수
      try { window.openLightbox(allPhotos, idx, lbOpts); } catch (e) { console.error('[openLightbox 호출]', e); }
    });
  });
}

async function _fetchGamePhotos(gameKey) {
  const records = await window.CottageDB.getGamePlayRecords(_gameIds(gameKey), 50);
  return records.flatMap(r =>
    (window.parsePhotoUrls ? window.parsePhotoUrls(r.photo_url) : []).map(url => ({
      url,
      record_id: r.id,
      user_id: r.user_id || null,
      nickname: r.nickname || '',
      played_at: window.CottageDB.playRecordSortDate(r),
      group_name: r.group_name || '',
      player_count: r.player_count || null,
      player_names: r.player_names || '',
      play_time_min: r.play_time_min || null,
      score_note: r.score_note || '',
    }))
  );
}

function _photoUploaderMetaHtml(entries, esc) {
  const nicknames = [...new Set((entries || []).map(entry => entry.nickname).filter(Boolean))];
  if (!nicknames.length) return '';
  const singleUploader = nicknames.length === 1;
  const entry = singleUploader ? entries.find(item => item.nickname === nicknames[0]) : null;
  const identity = entry?.user_id
    ? ` data-identity-user-id="${window.escAttr?.(entry.user_id) || entry.user_id}"`
    : '';
  const label = singleUploader ? esc(nicknames[0]) : `${nicknames.length}명의 사진`;
  const date = entry ? formatPlayRecordDate(entry) : '';
  return `<span class="sheet-comment-nickname"><strong class="sheet-comment-nick"${identity}>${label}</strong>${date ? ` <span class="sheet-comment-date">${date}</span>` : ''}</span>`;
}

async function initSheetPhotoPreview(gameKey) {
  const el = document.getElementById(`sheetPhotoPreview-${gameKey}`);
  if (!el || !window.CottageDB) return;

  try {
    const entries = await _fetchGamePhotos(gameKey);
    if (!entries.length) {
      el.remove();
      return;
    }

    const allPhotos = entries.map(entry => entry.url);
    el.innerHTML = `<div class="pr-rec-photo-wrap" role="group" aria-label="플레이 사진">
      ${allPhotos.map((url, index) => `<button type="button" class="sheet-info-photo-button" aria-label="플레이 사진 ${index + 1} 확대">
        <img class="pr-rec-photo" src="${window.escH(url)}" alt="" loading="lazy" data-idx="${index}">
      </button>`).join('')}
    </div>`;
    _attachPhotoLightbox(el, allPhotos, entries);
    el.hidden = false;
  } catch (err) {
    el.remove();
    console.error('[initSheetPhotoPreview]', err);
  }
}

async function initSheetPhotos(gameKey) {
  const el = document.getElementById(`sheetPhotosArea-${gameKey}`);
  const countEl = document.getElementById(`sheetPhotosCount-${gameKey}`);
  if (!el || !window.CottageDB) return;

  try {
  const entries = await _fetchGamePhotos(gameKey);
  const allPhotos = entries.map(e => e.url);
  const total = allPhotos.length;
  if (countEl) countEl.textContent = total > 0 ? `사진 ${total}장` : '사진';

  if (!total) {
    el.innerHTML = '<span class="sheet-comments-empty">사진이 없습니다</span>';
    return;
  }

  const esc = s => window.escH(s);   // GS5: 정본 위임 (supabase-client.js)
  const uploaderMetaHtml = _photoUploaderMetaHtml(entries, esc);

  const SHOW_FIRST = 4;
  const more = total - SHOW_FIRST;
  const dataUrls = JSON.stringify(allPhotos).replace(/&/g,'&amp;').replace(/"/g,'&quot;');
  el.innerHTML = `
    ${uploaderMetaHtml}
    <div class="sheet-photo-grid" data-urls="${dataUrls}">
      ${entries.map((e, i) => `<div class="pr-rec-photo-item${i >= SHOW_FIRST ? ' sheet-photo-hidden' : ''}"><img class="pr-rec-photo" src="${esc(e.url)}" alt="사진" loading="lazy" data-idx="${i}"></div>`).join('')}
    </div>
    ${more > 0 ? `<button class="sheet-list-more-btn sheet-photo-more-btn" type="button">${more}장 더보기 ▾</button>` : ''}`;
  const morePhotoBtn = el.querySelector('.sheet-photo-more-btn');
  if (morePhotoBtn) {
    morePhotoBtn.addEventListener('click', () => {
      const hidden = el.querySelectorAll('.sheet-photo-hidden');
      const isCollapsed = hidden[0]?.style.display !== 'none' && hidden[0]?.classList.contains('sheet-photo-hidden');
      if (isCollapsed || hidden.length) {
        hidden.forEach(item => item.classList.remove('sheet-photo-hidden'));
        morePhotoBtn.textContent = '접기 ▴';
      } else {
        el.querySelectorAll('.pr-rec-photo-item').forEach((item, i) => {
          if (i >= SHOW_FIRST) item.classList.add('sheet-photo-hidden');
        });
        morePhotoBtn.textContent = `${more}장 더보기 ▾`;
      }
    });
  }

  const _myId = window.getKakaoUser?.()?.id || null;
  const _isOwner = window.isOwner?.() || false;
  const deletable = entries.map(e => _isOwner || (_myId && e.user_id && String(e.user_id) === String(_myId)));
  const anyDeletable = deletable.some(Boolean);
  const deleteOpts = anyDeletable ? {
    deletable,
    onDelete: async (idx) => {
      const e = entries[idx];
      if (!e) return;
      const rec = await window.CottageDB.getPlayRecordById(e.record_id);
      if (!rec) return;
      const remaining = (window.parsePhotoUrls?.(rec.photo_url) || []).filter(u => u !== e.url);
      const newPhotoUrl = remaining.length === 0 ? null : remaining.length === 1 ? remaining[0] : JSON.stringify(remaining);
      await window.CottageDB.updateGamePlay(e.record_id, { photo_url: newPhotoUrl });
      await initSheetPhotos(gameKey);
      await initPlayWidget(gameKey);
    }
  } : null;
  _attachPhotoLightbox(el, allPhotos, entries, deleteOpts);
  void window.CottageAchievements?.hydrateIdentityIcons?.(el);
  } catch (err) {
    el.innerHTML = '<span class="sheet-comments-empty">사진을 불러올 수 없습니다</span>';
    console.error('[initSheetPhotos]', err);
  }
}

if(closeGameSheetButton){
  closeGameSheetButton.addEventListener('click', closeGameSheet);
}
if(closeGameSheetDim){
  closeGameSheetDim.addEventListener('click', closeGameSheet);
}


function toggleSheetDesc(btn){
  const desc = document.getElementById('sheetDesc');
  if(!desc) return;
  const clamped = desc.classList.toggle('is-clamped');
  btn.textContent = clamped ? '더보기' : '접기';
}

function initSheetDescToggle(){
  const desc   = document.getElementById('sheetDesc');
  const toggle = document.getElementById('sheetDescToggle');
  if(!desc || !toggle) return;
  if(desc.scrollHeight <= desc.clientHeight){
    toggle.style.display = 'none';
  }
}

function toggleSheetMechs(btn) {
  const wrap = btn.closest('.sheet-info-group')?.querySelector('.sheet-mechs-wrap');
  if (!wrap) return;
  const texts = wrap.querySelectorAll('.sheet-mechs-text');
  const nowClamped = texts.length && texts[0].classList.contains('is-clamped');
  texts.forEach(t => t.classList.toggle('is-clamped', !nowClamped));
  btn.textContent = nowClamped ? '접기' : '더보기';
}

function initSheetMechsToggle() {
  const toggle = document.getElementById('sheetMechsToggle');
  if (!toggle) return;
  const wrap = toggle.closest('.sheet-info-group')?.querySelector('.sheet-mechs-wrap');
  const texts = wrap ? wrap.querySelectorAll('.sheet-mechs-text') : [];
  let needsToggle = false;
  texts.forEach(t => { if (t.scrollHeight > t.clientHeight + 1) needsToggle = true; });
  if (!needsToggle) toggle.style.display = 'none';
}

function initStickyBar() {}

function loginFromSheet(intent) {
  if (typeof Kakao === 'undefined' || typeof kakaoLogin !== 'function') return;
  let loginWindow = window;
  try {
    if (window.top.location.origin === location.origin && window.top.kakaoLogin) loginWindow = window.top;
  } catch { /* Use the current document when embedded on another origin. */ }
  const returnUrl = new URL(loginWindow.location.href);
  if (_currentSheetGameKey && !intent) returnUrl.searchParams.set('open', _currentSheetGameKey);
  const surface = gameSheetContent?.querySelector('.sheet-feedback-reactions')?.dataset.surface;
  loginWindow.kakaoLogin({ returnUrl: returnUrl.href, gameStatusIntent: intent && { ...intent, surface } });
}

function showLoginToast() {
  let toast = document.getElementById('loginToast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'loginToast';
    toast.className = 'login-toast';
    toast.innerHTML = `
      <span>카카오 로그인 후 이용할 수 있어요</span>
      <button onclick="loginFromSheet()" type="button">로그인</button>
    `;
    document.body.appendChild(toast);
  }
  toast.classList.add('is-visible');
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => toast.classList.remove('is-visible'), 3000);
}

function showActionToast(msg, linkLabel, linkAction, linkLabel2, linkAction2) {
  let toast = document.getElementById('actionToast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'actionToast';
    toast.className = 'login-toast';
    document.body.appendChild(toast);
  }
  const closeToast = () => { clearTimeout(toast._timer); toast.classList.remove('is-visible'); };
  const closeBtn = `<button type="button" class="login-toast-close" aria-label="닫기">✕</button>`;
  if (linkLabel && linkAction) {
    const btn2Html = (linkLabel2 && linkAction2) ? `<button type="button" class="toast-btn-2">${linkLabel2}</button>` : '';
    toast.innerHTML = `<span>${msg}</span><button type="button">${linkLabel}</button>${btn2Html}${closeBtn}`;
    toast.querySelector('button').onclick = () => { linkAction(); closeToast(); };
    if (linkLabel2 && linkAction2) {
      toast.querySelector('.toast-btn-2').onclick = () => { linkAction2(); closeToast(); };
    }
  } else {
    toast.innerHTML = `<span>${msg}</span>${closeBtn}`;
  }
  toast.querySelector('.login-toast-close').onclick = closeToast;
  toast.classList.add('is-visible');
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => toast.classList.remove('is-visible'), 5000);
  const message = toast.querySelector('span');
  return text => {
    if (message.isConnected && toast.classList.contains('is-visible')) message.textContent = text;
  };
}

function requireLogin(action) {
  const user = window.getKakaoUser?.();
  if (user) { action(); return; }
  showLoginToast();
}

const sheetReactionQueues = new Map();
const sheetReactionQueueKey = (gameKey, userId) => JSON.stringify([gameKey, userId]);
const playRecordReactionMessage = '플레이 기록이 있어 해봤어요가 유지돼요.';
const sheetReactionMessages = {
  liked: ['좋아요를 취소했어요', '❤️ 좋아하는 게임에 추가됐어요'],
  curious: ['관심을 취소했어요', '👀 해보고 싶은 게임에 추가됐어요'],
  played: ['해봤어요를 해제했어요', '✓ 해본 게임에 추가됐어요'],
};

function showSheetReactionToast(gameKey, enabled, message) {
  return showActionToast(message, enabled ? '프로필 보드 →' : null, enabled ? () => {
    const backTo = _sheetBackTo(gameKey);
    closeGameSheet();
    window.openProfilePanel?.('taste', { backTo });
  } : null);
}

async function initSheetLikes(gameKey) {
  const root = gameSheetContent?.querySelector('.sheet-feedback-reactions');
  if (!root || root.dataset.gameId !== String(gameKey) || !window.CottageDB?.getGameStatuses) return;
  const request = (root._reactionRequest || 0) + 1;
  root._reactionRequest = request;
  const errorMessage = root.querySelector('.sheet-reaction-error');
  errorMessage.querySelector('button').onclick = () => initSheetLikes(gameKey);
  const isCurrent = () => root.isConnected && request === root._reactionRequest
    && String(_currentSheetGameKey) === String(gameKey);
  const userId = String(window.getKakaoUser?.()?.id || '');
  const queue = sheetReactionQueues.get(sheetReactionQueueKey(gameKey, userId));
  if (queue) {
    renderQueuedSheetReactions(queue);
    return;
  }

  try {
    const members = await window.CottageDB.getGameStatuses(gameKey);
    if (!isCurrent()) return;
    errorMessage.hidden = true;
    renderSheetReactions(root, gameKey, members, userId);
  } catch (error) {
    if (!isCurrent()) return;
    errorMessage.hidden = false;
    console.error('[initSheetLikes]', error);
  }
}

function renderSheetReactions(root, gameKey, members, userId) {
  const myStatus = members.find(member => member.user_id === userId);
  function labelRoster(expand, label, open) {
    const count = expand.querySelector('.sheet-reaction-members-count').textContent;
    const includesMe = expand.hasAttribute('data-includes-me') ? ', 나 포함' : '';
    expand.setAttribute('aria-label', `${label} ${count}${includesMe} ${open ? '접기' : '보기'}`);
  }

  function selectPanel(panelId) {
    for (const config of Object.values(sheetReactions)) {
      const panel = root.querySelector(`#${config.panelId}`);
      const expand = root.querySelector(`#${config.buttonId.replace('Btn', 'ExpandBtn')}`);
      const open = config.panelId === panelId;
      panel.hidden = !open;
      expand.setAttribute('aria-expanded', String(open));
      expand.querySelector('.sheet-reaction-arrow').textContent = open ? '▴' : '▾';
      labelRoster(expand, config.listLabel, open);
    }
  }

  for (const [reaction, config] of Object.entries(sheetReactions)) {
    const wrap = root.querySelector(`[data-reaction="${reaction}"]`);
    const button = wrap.querySelector('.sheet-reaction-btn');
    const expand = wrap.querySelector('.sheet-reaction-expand-btn');
    const panel = root.querySelector(`#${config.panelId}`);
    const matches = members.filter(member => member[reaction]).sort((a, b) =>
      (a.nickname || '').localeCompare(b.nickname || '', 'ko'));
    const active = !!myStatus?.[reaction];
    const locked = reaction === 'played' && !!myStatus?.has_record;
    button.setAttribute('aria-pressed', String(active));
    button.disabled = locked;
    button.onclick = () => onSheetReaction(gameKey, reaction, active, userId, members);
    if (reaction === 'played') {
      root.querySelector('#sheetPlayedReason').hidden = !locked;
      if (locked) button.setAttribute('aria-describedby', 'sheetPlayedReason');
      else button.removeAttribute('aria-describedby');
    }

    const count = wrap.querySelector('.sheet-reaction-count');
    count.hidden = matches.length > 0;
    count.textContent = '0명';
    expand.hidden = !matches.length;
    expand.toggleAttribute('data-includes-me', active);
    expand.querySelector('.sheet-reaction-members-count').textContent = `${matches.length}명`;
    labelRoster(expand, config.listLabel, !panel.hidden);
    const renderMembers = () => {
      panel.replaceChildren();
      for (const member of matches) {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'sheet-liker-chip';
        const name = document.createElement('span');
        name.className = 'sheet-liker-name';
        name.textContent = member.nickname || '이름 없는 회원';
        if (member.user_id === userId) {
          chip.classList.add('is-self');
          chip.setAttribute('aria-label', `${name.textContent}, 나`);
        }
        chip.appendChild(name);
        chip.onclick = () => {
          const backTo = _sheetBackTo(gameKey);
          closeGameSheet();
          window.openOtherProfileSheet?.(member.user_id, { backTo });
        };
        panel.appendChild(chip);
      }
    };
    if (!panel.hidden) {
      if (matches.length) renderMembers();
      else selectPanel(null);
    }
    expand.onclick = () => {
      const open = panel.hidden;
      if (open) renderMembers();
      selectPanel(open ? config.panelId : null);
    };
  }
}

function sheetMembersWithStatus(members, userId, status) {
  const others = members.filter(member => member.user_id !== userId);
  return status ? [...others, { ...status, user_id: userId }] : others;
}

function applySheetReaction(status, { reaction, enabled }) {
  if (status.has_record && ((reaction === 'curious' && enabled) || (reaction === 'played' && !enabled))) return status;
  const next = { ...status, [reaction]: enabled };
  if (enabled && (reaction === 'liked' || reaction === 'played')) {
    next.played = true;
    next.curious = false;
  } else if (reaction === 'played' || (reaction === 'curious' && enabled)) {
    next.liked = false;
    next.played = false;
  }
  return next;
}

function activeReactionRoot({ gameKey, userId }) {
  if (String(_currentSheetGameKey) !== String(gameKey) || String(window.getKakaoUser?.()?.id || '') !== userId) return null;
  const root = gameSheetContent?.querySelector('.sheet-feedback-reactions');
  return root?.dataset.gameId === String(gameKey) ? root : null;
}

function renderQueuedSheetReactions(queue) {
  const root = activeReactionRoot(queue);
  if (!root) return;
  root._reactionRequest = (root._reactionRequest || 0) + 1;
  const previous = queue.members.find(member => member.user_id === queue.userId);
  const pending = queue.intents.reduce(applySheetReaction, { nickname: queue.nickname, ...previous });
  renderSheetReactions(root, queue.gameKey, sheetMembersWithStatus(queue.members, queue.userId, pending), queue.userId);
}

function onSheetReaction(gameKey, reaction, active, loadedUserId, members) {
  const user = window.getKakaoUser?.();
  if (!user) { showLoginToast(); return; }
  const userId = String(user.id);
  if (userId !== loadedUserId) { void initSheetLikes(gameKey); return; }
  const key = sheetReactionQueueKey(gameKey, userId);
  const currentQueue = sheetReactionQueues.get(key);
  const queue = currentQueue || { gameKey, userId, nickname: user.nickname, members, intents: [] };
  const enabled = !active;
  // Saving goes through a server round trip, so show the expected result now and correct it later.
  const previous = queue.members.find(member => member.user_id === userId);
  const current = queue.intents.reduce(applySheetReaction, { ...previous });
  const blocked = !!applySheetReaction(current, { reaction, enabled })[reaction] !== enabled;
  if (blocked) showActionToast(playRecordReactionMessage);
  else showSheetReactionToast(gameKey, enabled, sheetReactionMessages[reaction][Number(enabled)]);
  sheetReactionQueues.set(key, queue);
  queue.intents.push({ reaction, enabled, expected: blocked ? null : enabled });
  renderQueuedSheetReactions(queue);
  if (!currentQueue) void saveSheetReactions(key, queue);
}

async function saveSheetReactions(key, queue) {
  const { gameKey, userId } = queue;
  let savedReaction;
  let failure;
  while (queue.intents.length && String(window.getKakaoUser?.()?.id || '') === userId) {
    const { reaction, enabled, expected } = queue.intents[0];
    let result;
    try {
      result = await window.CottageDB.setMyGameStatus(userId, gameKey, null, reaction, enabled);
    } catch (error) {
      console.error('[saveSheetReactions]', error);
      result = { error: 'unavailable' };
    }

    queue.intents.shift();
    if (result.error) {
      // The blocked tap already showed the play record message.
      if (result.error !== 'play_record' || expected !== null) failure = result;
      // The Kakao callback can replay one intent. Stop before prompting for that intent.
      if (result.error === 'login_required') break;
    } else {
      queue.members = sheetMembersWithStatus(queue.members, userId, result.state);
      const saved = !!result.state?.[reaction];
      savedReaction = saved === expected ? null : { enabled: saved, message: sheetReactionMessages[reaction][Number(saved)] };
    }
    if (queue.intents.length) renderQueuedSheetReactions(queue);
  }

  sheetReactionQueues.delete(key);
  const root = activeReactionRoot(queue);
  if (root) {
    renderSheetReactions(root, gameKey, queue.members, userId);
    void initSheetLikes(gameKey);
  }
  if (failure && String(window.getKakaoUser?.()?.id || '') === userId) {
    if (failure.error === 'login_required') document.getElementById('actionToast')?.classList.remove('is-visible');
    window.CottageDB.showGameStatusError(failure, showActionToast, loginFromSheet);
    return;
  }
  if (root && savedReaction) showSheetReactionToast(gameKey, savedReaction.enabled, savedReaction.message);
}

function refreshOpenGameReactions() {
  if (!_currentSheetGameKey) return;
  const userId = String(window.getKakaoUser?.()?.id || '');
  if (!sheetReactionQueues.has(sheetReactionQueueKey(_currentSheetGameKey, userId))) {
    void initSheetLikes(_currentSheetGameKey);
  }
}

document.addEventListener('DOMContentLoaded', () => {
  if (window !== window.top) return;
  const key = 'kakao_game_status_intent';
  const raw = sessionStorage.getItem(key);
  if (!raw) return;
  let outcome;
  try { outcome = JSON.parse(raw); } catch { sessionStorage.removeItem(key); return; }
  if (!outcome?.completed) return;
  sessionStorage.removeItem(key);

  const gameKey = window.getGameKeyById?.(outcome.gameId) || outcome.gameId;
  if (gameKey && (Object.hasOwn(window.gameData || {}, gameKey) || (outcome.surface === 'record' && !/[<>"'\\]/.test(gameKey)))) {
    ensureGameSheet();
    if (outcome.surface === 'record') openGameRecordSheet(gameKey);
    else openGameSheet(gameKey);
  }
  const messages = {
    saved: '요청한 게임 상태를 저장했어요.',
    account: '다른 카카오 계정으로 로그인했어요. 게임 상태를 다시 선택해 주세요.',
    play_record: '플레이 기록이 있어 해봤어요가 유지돼요.',
    unavailable: '로그인했어요. 게임 상태를 다시 선택해 주세요.',
  };
  if (Object.hasOwn(messages, outcome.status)) showActionToast(messages[outcome.status]);
});

window.addEventListener('cottage-game-status-changed', refreshOpenGameReactions);
window.addEventListener('cottage-auth-changed', refreshOpenGameReactions);
window.addEventListener('kakao-auth-ready', refreshOpenGameReactions);

// 게임시트에서 보드로 갈 때, 원래 게임시트로 돌아오기 위한 경로 (R10c).
// 보드 패널(--z-profile:9100)은 게임시트(--z-sheet:9500)보다 아래라 시트를 연 채 열면 뒤에 깔린다.
// z를 올리면 반대로 "취향보드 → 게임 썸네일 → 게임시트"가 깨지므로(그땐 시트가 위에 떠야 함),
// 게임시트에서 보드로 가는 경로는 전부 "시트를 닫고 backTo로 돌아온다"로 통일한다.
// ⚠️ closeGameSheet()가 _currentSheetGameKey를 null로 만드므로 반드시 닫기 전에 만들 것.
// 라벨에 게임명을 쓰는 건 openShelfSheet 뒤로가기(_prevHistTitle)와 같은 패턴.
function _sheetBackTo(gameKey) {
  const g = window.gameData?.[gameKey];
  return { type: 'gameSheet', gameKey, gameKeys: _gameSheetInfoRoute?.gameKeys, label: g?.title?.display || g?.title?.owned || gameKey };
}

function onSheetComment() { requireLogin(() => {}); }

async function onCancelPlayRecord(gameKey, id) {
  if (!confirm('이 플레이 기록을 삭제할까요?')) return;
  if (!window.CottageDB) return;
  const result = await window.CottageDB.deleteGamePlay(id);
  if (!result.error) {
    removeMyPlayRecord(gameKey, id);
    await initPlayWidget(gameKey);
  }
}

function initSheetCommentGate() {
  // legacy — textarea removed, now using onOpenCommentInput gate
}

function getMyCommentIds() {
  // localStorage 손상 시 "댓글 단 적 없음"으로 처리 — 낮은 위험(내 댓글 강조 표시만 영향)
  try { return JSON.parse(localStorage.getItem('cottage_my_comments') || '[]'); } catch { return []; }
}
function saveMyCommentId(id) {
  const ids = getMyCommentIds();
  if (id && !ids.includes(id)) { ids.push(id); localStorage.setItem('cottage_my_comments', JSON.stringify(ids)); }
}
function removeMyCommentId(id) {
  localStorage.setItem('cottage_my_comments', JSON.stringify(getMyCommentIds().filter(x => x !== id)));
}

function formatDate(isoStr) {
  return window.formatPlayDateLabel(isoStr);
}

async function initSheetComments(gameKey) {
  const listEl = document.getElementById(`sheetCommentsList-${gameKey}`);
  const countEl = document.getElementById(`sheetCommentsCount-${gameKey}`);
  if (!listEl || !window.CottageDB) return;
  const [comments, playReviews] = await Promise.all([
    window.CottageDB.getGameComments(_gameIds(gameKey)),
    window.CottageDB.getPlayReviewsByGame(_gameIds(gameKey)),
  ]);

  const commentItems = comments.map(c => ({ type: 'comment', text: c.comment_text, nick: c.nickname || '익명', date: c.created_at, user_id: c.user_id, raw: c }));
  const playItems = playReviews.map(r => ({ type: 'play', id: r.id, user_id: r.user_id, text: r.review_text, nick: r.nickname || '익명', date: r.played_at || r.created_at || '' }));
  const allItems = [...commentItems, ...playItems].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const total = allItems.length;

  if (!total) {
    if (countEl) countEl.textContent = '게임평';
    listEl.classList.remove('has-comments');
    listEl.innerHTML = '<span class="sheet-comments-empty">게임평이 없습니다</span>';
    return;
  }
  if (countEl) countEl.textContent = `게임평 ${total}개`;
  listEl.classList.remove('is-collapsed');
  const myIds = getMyCommentIds();
  const currentUserId = window.getKakaoUser?.()?.id || null;
  // 게임 시트의 게임평은 review_text/game_comments 텍스트만 지우는 가벼운 모더레이션이라
  // 오너에게 전체 유저 수정·삭제를 허용한다(2026-07-27 사용자 결정 — 플레이기록게시판의 전체
  // 기록 편집과는 반대로, 여기는 오너 권한을 새로 연다).
  const _isOwner = window.isOwner?.() || false;
  listEl.classList.add('has-comments');

  const htmlArr = allItems.map(item => {
    const txt = window.escH(item.text);
    const nick = window.escH(item.nick);
    const dateStr = formatDate(item.date);
    if (item.type === 'comment') {
      const c = item.raw;
      const attr = window.escH(c.comment_text);
      const isSelf = currentUserId
        ? (c.user_id ? String(c.user_id) === String(currentUserId) : false)
        : myIds.includes(c.id);
      const canManage = isSelf || _isOwner;
      // 「플레이기록으로 연동」은 내 기록에만 의미가 있어 오너 모더레이션 범위에서 뺀다 — 본인 것만.
      return `<div class="sheet-comment-item" data-sheet-comment-id="${window.escH(c.id)}">
      <span class="sheet-comment-nickname"><strong class="sheet-comment-nick"${item.user_id ? ` data-user-id="${item.user_id}" data-identity-user-id="${item.user_id}"` : ''}>${nick}</strong>${dateStr ? ` <span class="sheet-comment-date">${dateStr}</span>` : ''}</span>
      <p class="sheet-comment-text">${txt}</p>
      ${canManage ? `<div class="sheet-comment-actions">
        <button aria-label="코멘트 고치기" class="sheet-comment-edit-btn" data-id="${c.id}" data-game="${gameKey}" data-text="${attr}" onclick="onEditComment(this)" type="button">✏️</button>
        ${isSelf ? `<button class="sheet-comment-link-btn" data-id="${c.id}" data-game="${gameKey}" data-text="${attr}" onclick="onLinkCommentToPlay(this)" type="button" title="플레이기록으로 연동">↗</button>` : ''}
        <button aria-label="코멘트 지우기" class="sheet-comment-delete-btn" onclick="onDeleteComment('${c.id}','${gameKey}')" type="button">✕</button>
      </div>` : ''}
    </div>`;
    }
    const textAttr = window.escH(item.text);
    const mine = _isOwner || (currentUserId && item.user_id && String(item.user_id) === String(currentUserId));
    return `<div class="sheet-comment-item">
      <span class="sheet-comment-nickname"><strong class="sheet-comment-nick"${item.user_id ? ` data-user-id="${item.user_id}" data-identity-user-id="${item.user_id}"` : ''}>${nick}</strong>${dateStr ? ` <span class="sheet-comment-date">${dateStr}</span>` : ''}</span>
      <p class="sheet-comment-text">${txt}</p>
      ${mine ? `<div class="sheet-comment-actions">
        <button aria-label="게임평 고치기" class="sheet-comment-edit-btn" data-id="${item.id}" data-game="${gameKey}" data-text="${textAttr}" onclick="onEditPlayReview(this)" type="button">✏️</button>
        <button aria-label="게임평 지우기" class="sheet-comment-delete-btn" data-id="${item.id}" data-game="${gameKey}" onclick="onDeletePlayReview(this)" type="button">✕</button>
      </div>` : ''}
    </div>`;
  });

  const restHtml = htmlArr.slice(1).join('');
  const moreCount = total - 1;
  listEl.innerHTML = htmlArr[0] +
    (moreCount > 0 ? `<div class="sheet-list-rest" style="display:none">${restHtml}</div><button class="sheet-list-more-btn" type="button">${moreCount}건 더보기 ▾</button>` : '');
  listEl.querySelectorAll('.sheet-comment-nick[data-user-id]').forEach(n => {
    n.style.cursor = 'pointer';
    n.addEventListener('click', e => { e.stopPropagation(); const _b = _sheetBackTo(_currentSheetGameKey); closeGameSheet(); window.openOtherProfileSheet?.(n.dataset.userId, { backTo: _b }); });
  });
  void window.CottageAchievements?.hydrateIdentityIcons?.(listEl);
  if (moreCount > 0) {
    const moreBtn = listEl.querySelector('.sheet-list-more-btn');
    const restEl = listEl.querySelector('.sheet-list-rest');
    moreBtn?.addEventListener('click', () => {
      const isExpanded = restEl.style.display !== 'none';
      restEl.style.display = isExpanded ? 'none' : '';
      moreBtn.textContent = isExpanded ? `${moreCount}건 더보기 ▾` : '접기 ▴';
    });
  }
}

async function onDeleteComment(id, gameKey) {
  if (!confirm('이 게임평을 삭제할까요?')) return;
  if (!window.CottageDB) return;
  const result = await window.CottageDB.deleteComment(id);
  if (!result.error) {
    removeMyCommentId(id);
    await initSheetComments(gameKey);
  }
}

function onEditPlayReview(btn) {
  const itemEl = btn.closest('.sheet-comment-item');
  if (!itemEl) return;
  const textEl = itemEl.querySelector('.sheet-comment-text');
  const actionsEl = itemEl.querySelector('.sheet-comment-actions');
  const origText = btn.dataset.text;
  const recId = btn.dataset.id;
  const gameKey = btn.dataset.game;

  const editDiv = document.createElement('div');
  editDiv.className = 'sheet-review-edit-wrap';
  editDiv.innerHTML = `<textarea aria-label="게임평 고치기" class="sheet-review-edit-area" rows="3"></textarea>
    <div class="sheet-review-edit-row">
      <button class="sheet-review-save-btn" type="button">저장</button>
      <button class="sheet-review-cancel-btn" type="button">취소</button>
    </div>`;
  editDiv.querySelector('textarea').value = origText;
  textEl.style.display = 'none';
  textEl.after(editDiv);
  if (actionsEl) actionsEl.style.display = 'none';

  editDiv.querySelector('.sheet-review-save-btn').onclick = async () => {
    const newText = editDiv.querySelector('textarea').value.trim();
    if (!newText) return;
    await window.CottageDB?.updateGamePlay?.(recId, { review_text: newText });
    await initSheetComments(gameKey);
    await initSheetCommentsPreview(gameKey);
    await initPlayWidget(gameKey);
  };
  editDiv.querySelector('.sheet-review-cancel-btn').onclick = () => {
    editDiv.remove();
    textEl.style.display = '';
    if (actionsEl) actionsEl.style.display = '';
  };
}

async function onDeletePlayReview(btn) {
  if (!confirm('게임평을 삭제할까요?')) return;
  const recId = btn.dataset.id;
  const gameKey = btn.dataset.game;
  await window.CottageDB?.updateGamePlay?.(recId, { review_text: '' });
  await initSheetComments(gameKey);
  await initSheetCommentsPreview(gameKey);
  await initPlayWidget(gameKey);
}

function _openTrackedSheetModal(modal, key) {
  if (!modal._activeViewToken) modal._activeViewToken = window.pushActiveView?.(window.COTTAGE_ACTIVE_VIEWS?.[key]?.key);
  modal.style.display = 'flex';
}
function _closeTrackedSheetModal(modal) {
  window.popActiveView?.(modal?._activeViewToken);
  if (modal) modal._activeViewToken = null;
}

function getOrCreateCommentModal() {
  let modal = document.getElementById('sheetCommentModal');
  if (modal) return modal;
  modal = document.createElement('div');
  modal.id = 'sheetCommentModal';
  modal.className = 'sheet-comment-modal';
  modal.innerHTML = `
    <div class="sheet-comment-modal-box">
      <div class="sheet-comment-modal-normal">
        <p class="sheet-comment-modal-title">게임평 남기기</p>
        <textarea class="sheet-comment-modal-input" id="sheetCommentModalInput" rows="4" placeholder="게임에 대한 평가를 남겨주세요"></textarea>
        <div class="sheet-comment-play-link" id="sheetCommentPlayLink" style="display:none;">
          <label class="sheet-comment-play-link-label">
            <input type="checkbox" id="sheetCommentLinkCheck">
            <span>기존 플레이 기록에 연동</span>
          </label>
          <select aria-label="연동할 플레이 기록" class="sheet-comment-play-select" id="sheetCommentPlaySelect" style="display:none;"></select>
        </div>
        <div class="sheet-comment-modal-actions">
          <button class="sheet-comment-form-cancel" onclick="onCloseCommentModal()">취소</button>
          <button class="sheet-comment-form-submit" id="sheetCommentModalSubmit" onclick="onSubmitCommentModal()">등록</button>
        </div>
      </div>
      <div class="sheet-link-confirm-inline" style="display:none;"></div>
    </div>
  `;
  modal.querySelector('#sheetCommentLinkCheck').addEventListener('change', e => {
    document.getElementById('sheetCommentPlaySelect').style.display = e.target.checked ? 'block' : 'none';
  });
  // 🚫 바깥 클릭으로 닫지 않는다 — 작성 중 실수로 바깥을 눌러 내용이 날아간다는 제보(2026-07-28).
  //    닫기는 "취소" 버튼(onCloseCommentModal)이나 등록 성공으로만.
  document.body.appendChild(modal);
  return modal;
}

function buildRecordReviewAction(record, linkedComments, user, profileNickMap) {
  if (!canWriteRecordReview(record, user, profileNickMap)) return '';
  const userId = String(user.id);
  const hasOwnReview = (isPlayRecordAuthor(record, userId, profileNickMap) && record.review_text?.trim()) ||
    linkedComments.some(comment => String(comment.user_id || '') === userId && comment.comment_text?.trim());
  if (hasOwnReview) return '';
  const hasReview = record.review_text?.trim() || linkedComments.some(comment => comment.comment_text?.trim());
  return `<div class="record-review-action" data-record-id="${window.escH(record.id)}">
    <button class="record-review-open" type="button" aria-expanded="false" onclick="onOpenRecordReview(this)">${hasReview ? '나도 게임평 쓰기' : '첫 게임평 쓰기'}</button>
  </div>`;
}

function onOpenRecordReview(button) {
  const action = button.closest('.record-review-action');
  if (!action || button.getAttribute('aria-expanded') === 'true') return;
  requireLogin(() => {
    button.setAttribute('aria-expanded', 'true');
    openRecordReviewForm(action, () => {
      button.setAttribute('aria-expanded', 'false');
      button.focus({ preventScroll: true });
    });
  });
}

function openRecordReviewForm(action, onClose) {
  const form = document.createElement('form');
  form.className = 'record-review-form';
  form.innerHTML = `
    <textarea class="sheet-comment-modal-input" aria-label="게임평" placeholder="이 게임 어떠셨나요?" rows="3" required></textarea>
    <p class="record-review-error" role="status" hidden></p>
    <div class="sheet-comment-modal-actions">
      <button class="sheet-comment-form-cancel" type="button">취소</button>
      <button class="sheet-comment-form-submit" type="submit">이 기록에 저장</button>
    </div>`;
  const authorAtOpen = String(window.getKakaoUser?.()?.id || '');
  const input = form.querySelector('textarea');
  const cancel = form.querySelector('[type="button"]');
  const submit = form.querySelector('[type="submit"]');
  const status = form.querySelector('[role="status"]');
  const closeForm = () => {
    form.remove();
    onClose();
  };
  const showError = message => {
    status.textContent = message;
    status.hidden = false;
  };

  action.append(form);
  input.focus();
  cancel.addEventListener('click', closeForm);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (submit.disabled) return;
    const text = input.value.trim();
    if (!text) {
      showError('게임평 내용을 입력해 주세요.');
      input.focus();
      return;
    }
    const user = window.getKakaoUser?.();
    if (!user?.id) {
      showLoginToast();
      return;
    }

    if (String(user.id) !== authorAtOpen) {
      showError('로그인 상태가 바뀌었어요. 입력을 다시 열어 주세요.');
      return;
    }

    const recordId = action.dataset.recordId;
    submit.disabled = true;
    cancel.disabled = true;
    input.readOnly = true;
    status.hidden = true;
    let gameKey;
    let result;
    let errorMessage = '게임평을 저장하지 못했어요. 다시 시도해 주세요.';
    try {
      const record = await window.CottageDB.getPlayRecordById(recordId);
      if (!record) {
        errorMessage = '해당 플레이 기록을 찾을 수 없어요.';
      } else {
        const userId = String(user.id);
        const profiles = isPlayRecordAuthor(record, userId) ? [] : await window.CottageDB.getAllProfiles();
        const people = buildPlayParticipantNickMap(profiles);
        if (!canWriteRecordReview(record, user, people)) {
          errorMessage = '기록 작성자와 이 판에 태그된 참여자만 게임평을 쓸 수 있어요.';
        } else if (
          (isPlayRecordAuthor(record, userId, people) && record.review_text?.trim()) ||
          (await window.CottageDB.getRecordComments([recordId], { userId })).length
        ) {
          errorMessage = '이미 이 판에 게임평을 남겼어요. 게임평 목록에서 수정할 수 있어요.';
        } else if (String(window.getKakaoUser?.()?.id || '') !== userId) {
          errorMessage = '로그인 상태가 바뀌었어요. 다시 로그인해 주세요.';
        } else {
          gameKey = window.getGameKeyById?.(record.game_id) || record.game_id;
          result = await window.CottageDB.insertComment(gameKey, text, user.nickname, user.id, recordId);
        }
      }
    } catch (error) {
      console.error('[판별 게임평 저장]', error);
    }
    if (!result?.success) {
      showError(errorMessage);
      submit.disabled = false;
      cancel.disabled = false;
      input.readOnly = false;
      return;
    }

    closeForm();
    action.remove();
    if (result.id) {
      try { saveMyCommentId(result.id); } catch (error) { console.warn('[게임평 작성자 표시]', error); }
      window.addRecordCommentToBoard?.(recordId, {
        id: result.id, nickname: user.nickname, user_id: user.id, comment_text: text, record_id: recordId,
      });
    } else {
      window.refreshPlayRecordsBoard?.();
    }
    showActionToast('이 기록에 게임평을 저장했어요');
    void Promise.all([initSheetComments(gameKey), initSheetCommentsPreview(gameKey)])
      .catch(error => console.error('[게임평 새로고침]', error));
  });
}

function playRecordChoices(records) {
  const sortDate = window.CottageDB.playRecordSortDate;
  const ordered = [...records].sort((a, b) => sortDate(b).localeCompare(sortDate(a)) ||
    String(b.created_at || '').localeCompare(String(a.created_at || '')));
  const labels = ordered.map(record => {
    const date = sortDate(record);
    return `${window.formatPlayDateLabel(date) || '날짜 미상'} · ${record.nickname ? record.nickname + '님 기록' : '작성자 미상'}`;
  });
  return ordered.map((record, index) => {
    const label = labels[index];
    return { record, label: labels.indexOf(label) === labels.lastIndexOf(label) ? label : `${label} · 기록 #${record.id}` };
  });
}

function onChooseReviewRecord(button) {
  const picker = document.getElementById(button.getAttribute('aria-controls'));
  if (!picker || button.disabled) return;
  const setOpen = open => {
    picker.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
  };
  if (!picker.hidden) {
    setOpen(false);
    picker.replaceChildren();
    return;
  }

  requireLogin(async () => {
    const user = window.getKakaoUser();
    const userId = String(user.id);
    const isCurrentUser = () => button.isConnected && String(window.getKakaoUser?.()?.id || '') === userId;
    const status = document.createElement('p');
    status.setAttribute('role', 'status');
    status.textContent = '플레이 기록을 불러오는 중이에요.';
    const gameOnly = document.createElement('button');
    gameOnly.className = 'sheet-review-record-choice';
    gameOnly.type = 'button';
    gameOnly.textContent = '게임에만 남기기';
    gameOnly.addEventListener('click', () => {
      setOpen(false);
      picker.replaceChildren();
      if (isCurrentUser()) onOpenCommentInput(button, true);
    });
    picker.replaceChildren(status, gameOnly);
    setOpen(true);
    const isCurrentPicker = () => isCurrentUser() && gameOnly.parentElement === picker;
    try {
      const db = window.CottageDB;
      const [records, profiles] = await Promise.all([
        db.getGamePlayRecords(_gameIds(button.dataset.gameId), null),
        db.getAllProfiles(),
      ]);
      if (!isCurrentPicker()) return;
      const people = buildPlayParticipantNickMap(profiles);
      const eligible = records.filter(record => canWriteRecordReview(record, user, people));
      const existing = await db.getRecordComments(eligible.map(record => record.id), { userId });
      if (!isCurrentPicker()) return;
      const reviewed = new Set(existing.map(comment => String(comment.record_id)));
      const candidates = eligible.filter(record =>
        !reviewed.has(String(record.id)) && !(isPlayRecordAuthor(record, userId, people) && record.review_text?.trim())
      );
      const recordChoices = playRecordChoices(candidates);
      const esc = window.escH;
      const writeOnRecord = ({ record, label }) => {
        if (!isCurrentUser()) { setOpen(false); return; }
        picker.innerHTML = `<div class="record-review-action" data-record-id="${esc(record.id)}">
          <p class="sheet-review-record-context">${esc(label)}</p>
        </div>`;
        setOpen(true);
        button.disabled = true;
        openRecordReviewForm(picker.firstElementChild, () => {
          setOpen(false);
          picker.replaceChildren();
          button.disabled = false;
          button.focus({ preventScroll: true });
        });
      };

      status.textContent = recordChoices.length
        ? '게임평을 남길 곳을 고르세요'
        : (eligible.length ? '참여한 판에는 이미 게임평을 남겼어요. 아래 게임평 목록에서 수정할 수 있어요.' : '');
      status.hidden = !status.textContent;
      status.classList.toggle('sheet-review-record-prompt', !!recordChoices.length);
      for (const choice of recordChoices) {
        const option = document.createElement('button');
        option.className = gameOnly.className;
        option.type = 'button';
        option.textContent = choice.label;
        option.addEventListener('click', () => writeOnRecord(choice));
        gameOnly.before(option);
      }
    } catch (error) {
      console.error('[게임평을 쓸 판 조회]', error);
      if (!isCurrentPicker()) return;
      status.textContent = '플레이 기록을 불러오지 못했어요. 다시 시도해 주세요.';
    }
  });
}

function onOpenCommentInput(btn, gameOnly = false) {
  const gameKey = btn.dataset.gameId;
  const recordId = btn.dataset.recordId || '';   // (014) 특정 기록의 ⋯메뉴에서 진입했으면 존재
  const recordRow = recordId && btn.closest('.pr-rec-row');
  if (recordRow) {
    const inlineButton = recordRow.querySelector('.record-review-open');
    if (inlineButton) onOpenRecordReview(inlineButton);
    return;
  }
  requireLogin(async () => {
    const modal = getOrCreateCommentModal();
    modal.dataset.gameId = gameKey;
    delete modal.dataset.editId;
    delete modal.dataset.linkCommentId;
    modal.dataset.gameOnly = gameOnly ? '1' : '';
    const titleEl = modal.querySelector('.sheet-comment-modal-title');
    const submitEl = document.getElementById('sheetCommentModalSubmit');
    if (submitEl) submitEl.textContent = '등록';
    const input = document.getElementById('sheetCommentModalInput');
    if (input) { input.value = ''; input.readOnly = false; }

    const linkWrap = document.getElementById('sheetCommentPlayLink');
    const linkCheck = document.getElementById('sheetCommentLinkCheck');
    const linkSelect = document.getElementById('sheetCommentPlaySelect');
    const linkLabel = linkWrap?.querySelector('.sheet-comment-play-link-label');

    // (014) 특정 기록에서 진입 → 그 기록에 게임평을 매단다(누구 기록이든). 연동 select 없이 바로 첨부.
    //   연동 select(내 기록 채우기·남 세션 참여)는 '남기기'(기록과 무관) 진입에만 쓴다 — 그 UX를 여기
    //   섞으면 남의 세션에 preselect돼 새 기록이 생기는 옛 함정이 재발한다.
    if (recordId || gameOnly) {
      if (recordId) modal.dataset.recordId = recordId;
      else delete modal.dataset.recordId;
      modal._myRecordCountAtOpen = 0;
      modal._joinSessions = [];
      modal._opening = false;
      if (titleEl) titleEl.textContent = gameOnly ? '게임에만 남기기' : '게임평 추가';
      if (linkWrap) linkWrap.style.display = 'none';
      _openTrackedSheetModal(modal, 'game-comment');
      input?.focus();
      return;
    }
    delete modal.dataset.recordId;

    // 기록과 무관한 '남기기' — 내 기록 연동/남 세션 참여 select UX
    if (titleEl) titleEl.textContent = '게임평 남기기';
    if (linkLabel) linkLabel.style.display = '';
    _openTrackedSheetModal(modal, 'game-comment');
    input?.focus();

    modal._myRecordCountAtOpen = 0;
    modal._joinSessions = [];
    if (linkWrap && linkCheck && linkSelect) {
      linkCheck.checked = false;
      linkSelect.style.display = 'none';
      linkSelect.innerHTML = '';
      linkWrap.style.display = 'none';
      modal._opening = true;
      const { all } = await _getMyUnlinkedPlayRecords(gameKey);
      const others = await _getOthersSessions(gameKey);
      if (!modal._opening) return;
      modal._myRecordCountAtOpen = all.length;
      modal._myUnlinkedRecords = all;
      modal._joinSessions = others;
      // game_comments를 연결하는 경로라 기록의 review_text 유무와 무관하게 후보에 포함한다.
      all.forEach(r => {
        const dateStr = formatPlayRecordDate(r) || '날짜 미상';
        const opt = document.createElement('option');
        opt.value = r.id;
        opt.textContent = `${dateStr}${r.group_name ? ' · ' + r.group_name : ''}${r.player_count ? ' · ' + r.player_count + '명' : ''}`;
        linkSelect.appendChild(opt);
      });
      others.forEach((s, i) => {
        const dateStr = formatPlayRecordDate(s) || '날짜 미상';
        const opt = document.createElement('option');
        opt.value = 'join:' + i;
        opt.dataset.join = '1';
        opt.dataset.recIds = (s.rec_ids || []).join(',');
        opt.textContent = `${dateStr}${s.group_name ? ' · ' + s.group_name : ''}${s.nickname ? ' · ' + s.nickname + '님' : ''} (참여)`;
        linkSelect.appendChild(opt);
      });
      // 특정 기록(⋯메뉴)에서 진입 시 그 기록/세션 기본 연동
      _preselectLinkOption(linkCheck, linkSelect, btn.dataset.recordId);
      if (linkSelect.options.length) linkWrap.style.display = 'block';
    }
  });
}

function onEditComment(btn) {
  const modal = getOrCreateCommentModal();
  modal.dataset.gameId = btn.dataset.game;
  modal.dataset.editId = btn.dataset.id;
  delete modal.dataset.linkCommentId;
  const titleEl = modal.querySelector('.sheet-comment-modal-title');
  const submitEl = document.getElementById('sheetCommentModalSubmit');
  if (titleEl) titleEl.textContent = '게임평 수정';
  if (submitEl) submitEl.textContent = '수정 완료';
  const input = document.getElementById('sheetCommentModalInput');
  if (input) { input.value = btn.dataset.text; input.readOnly = false; }
  const linkWrap = document.getElementById('sheetCommentPlayLink');
  if (linkWrap) linkWrap.style.display = 'none';
  _openTrackedSheetModal(modal, 'game-comment');
  input?.focus();
}

// 게임평 → 플레이기록 연동 (기존 코멘트에 "↗ 플레이기록으로")
async function onLinkCommentToPlay(btn) {
  const gameKey = btn.dataset.game;
  const commentId = btn.dataset.id;
  const text = btn.dataset.text;
  if (!gameKey || !commentId) return;
  const { unreviewed } = await _getMyUnlinkedPlayRecords(gameKey);
  if (!unreviewed.length) {
    // 내 기록이 없으면 → 남의 세션에 내 후기로 참여(확인창), 그마저 없으면 빈 입력 폴백
    const sessions = await _getOthersSessions(gameKey);
    if (sessions.length) {
      _openJoinConfirm(gameKey, sessions, text, commentId);
    } else {
      showActionToast('연동할 플레이 기록이 없어요', '↗ 플레이기록 남기기', () => {
        location.href = `${rootPath}pages/game/game-reviews.html?tab=input`;
      });
    }
    return;
  }
  const modal = getOrCreateCommentModal();
  modal.dataset.gameId = gameKey;
  delete modal.dataset.editId;
  modal.dataset.linkCommentId = commentId;
  const titleEl = modal.querySelector('.sheet-comment-modal-title');
  const submitEl = document.getElementById('sheetCommentModalSubmit');
  const input = document.getElementById('sheetCommentModalInput');
  if (titleEl) titleEl.textContent = '플레이기록에 연동';
  if (submitEl) submitEl.textContent = '연동하기';
  if (input) { input.value = text; input.readOnly = true; }

  const linkWrap = document.getElementById('sheetCommentPlayLink');
  const linkCheck = document.getElementById('sheetCommentLinkCheck');
  const linkSelect = document.getElementById('sheetCommentPlaySelect');
  const linkLabel = linkWrap?.querySelector('.sheet-comment-play-link-label');
  if (linkLabel) linkLabel.style.display = 'none';
  if (linkCheck) linkCheck.checked = true;
  if (linkSelect) {
    linkSelect.innerHTML = '';
    unreviewed.forEach(r => {
      const dateStr = formatPlayRecordDate(r) || '날짜 미상';
      const opt = document.createElement('option');
      opt.value = r.id;
      opt.textContent = `${dateStr}${r.group_name ? ' · ' + r.group_name : ''}${r.player_count ? ' · ' + r.player_count + '명' : ''}`;
      linkSelect.appendChild(opt);
    });
    linkSelect.style.display = 'block';
  }
  if (linkWrap) linkWrap.style.display = 'block';
  _openTrackedSheetModal(modal, 'game-comment');
}

function onCloseCommentModal() {
  const modal = document.getElementById('sheetCommentModal');
  if (modal) {
    modal._opening = false;
    modal.style.display = 'none';
    delete modal.dataset.editId;
    delete modal.dataset.linkCommentId;
    delete modal.dataset.recordId;   // (014) 기록 첨부 모드 해제
    delete modal.dataset.gameOnly;
    const input = document.getElementById('sheetCommentModalInput');
    if (input) input.readOnly = false;
    const linkLabel = document.querySelector('#sheetCommentPlayLink .sheet-comment-play-link-label');
    if (linkLabel) linkLabel.style.display = '';
    _closeTrackedSheetModal(modal);
  }
}

/* ─── 사진 남기기 모달 ────────────────────────────────────── */
function getOrCreatePhotoModal() {
  let modal = document.getElementById('sheetPhotoModal');
  if (modal) return modal;
  modal = document.createElement('div');
  modal.id = 'sheetPhotoModal';
  modal.className = 'sheet-comment-modal';
  modal.innerHTML = `
    <div class="sheet-comment-modal-box" role="dialog" aria-modal="true" aria-labelledby="sheetPhotoModalTitle">
      <p class="sheet-comment-modal-title" id="sheetPhotoModalTitle">사진 남기기</p>
      <p class="sheet-review-record-context" id="sheetPhotoModalContext"></p>
      <div class="sheet-play-photo-row">
        <div class="sheet-play-photo-grid" id="sheetPhotoModalGrid"></div>
        <input aria-label="사진 고르기" type="file" accept="image/*" multiple id="sheetPhotoModalInput" hidden>
        <button class="sheet-play-photo-add-btn" type="button" id="sheetPhotoModalAddBtn" aria-label="사진 고르기">📷</button>
      </div>
      <p role="status" id="sheetPhotoModalStatus" hidden></p>
      <div class="sheet-comment-modal-actions">
        <button class="sheet-comment-form-cancel" type="button">취소</button>
        <button class="sheet-comment-form-submit" id="sheetPhotoModalSubmit" type="button">이 기록에 저장</button>
      </div>
    </div>
  `;
  const input = modal.querySelector('#sheetPhotoModalInput');
  const grid = modal.querySelector('#sheetPhotoModalGrid');
  const add = modal.querySelector('#sheetPhotoModalAddBtn');
  const submit = modal.querySelector('#sheetPhotoModalSubmit');
  add.addEventListener('click', () => input.click());
  submit.addEventListener('click', onSubmitPhotoModal);
  modal.querySelector('.sheet-comment-form-cancel').addEventListener('click', onClosePhotoModal);
  input.addEventListener('change', async () => {
    const adder = window.buildPhotoItemAdder(grid, modal._photoFiles, 5);
    const files = Array.from(input.files || []);
    input.value = '';
    modal._loadingFiles = true;
    add.disabled = submit.disabled = true;
    try {
      for (const file of files) await adder(file);
    } catch (error) {
      console.error('[사진 미리보기]', error);
      photoModalStatus(modal, '사진을 읽지 못했어요. 다시 선택해 주세요.');
    } finally {
      modal._loadingFiles = false;
      add.disabled = submit.disabled = false;
    }
  });
  modal.addEventListener('click', event => { if (event.target === modal) onClosePhotoModal(); });
  document.body.appendChild(modal);
  return modal;
}

function photoModalStatus(modal, message) {
  const status = modal.querySelector('#sheetPhotoModalStatus');
  status.textContent = message;
  status.hidden = !message;
}

function onOpenPhotoInput(button) {
  requireLogin(async () => {
    const user = window.getKakaoUser?.();
    if (!user?.id || button.disabled) return;
    const userId = String(user.id);
    const { gameId: gameKey, recordId } = button.dataset;
    const picker = button.getAttribute('aria-controls')
      ? document.getElementById(button.getAttribute('aria-controls'))
      : null;
    const setStatus = message => {
      if (!picker) { alert(message); return; }
      const status = document.createElement('p');
      status.setAttribute('role', 'status');
      status.textContent = message;
      picker.replaceChildren(status);
      picker.hidden = false;
      button.setAttribute('aria-expanded', 'true');
    };
    const isCurrent = () => button.isConnected && String(window.getKakaoUser?.()?.id || '') === userId;
    const closePicker = () => {
      if (!picker) return;
      picker.replaceChildren();
      picker.hidden = true;
      button.setAttribute('aria-expanded', 'false');
    };
    if (picker && !picker.hidden) { closePicker(); return; }
    if (picker) picker.dataset.userId = userId;
    const openPhotoForm = ({ record, label }) => {
      closePicker();
      if (!isCurrent()) return;
      const modal = getOrCreatePhotoModal();
      modal.dataset.gameId = gameKey;
      modal.dataset.recordId = record.id;
      modal.dataset.userId = userId;
      modal._photoFiles = [];
      modal._uploadedPhotos = new Map();
      modal.querySelector('#sheetPhotoModalContext').textContent = label;
      photoModalStatus(modal, '');
      _openTrackedSheetModal(modal, 'game-photo');
      modal.querySelector('#sheetPhotoModalAddBtn').focus();
    };
    button.disabled = true;
    try {
      const db = window.CottageDB;
      const [records, profiles] = await Promise.all([
        recordId ? db.getPlayRecordById(recordId).then(record => [record]) : db.getGamePlayRecords(_gameIds(gameKey), null),
        db.getAllProfiles(),
      ]);
      if (!isCurrent()) return;
      const people = buildPlayParticipantNickMap(profiles);
      const choices = playRecordChoices(records.filter(record => record && canWriteRecordReview(record, user, people)));
      if (!choices.length) {
        setStatus(recordId ? '이 판에 사진을 추가할 수 없어요.' : '사진을 추가할 참여 기록이 없어요.');
        return;
      }
      if (choices.length === 1) { openPhotoForm(choices[0]); return; }
      const prompt = document.createElement('p');
      prompt.className = 'sheet-review-record-prompt';
      prompt.textContent = '사진을 남길 기록을 고르세요';
      picker.replaceChildren(prompt);
      for (const choice of choices) {
        const option = document.createElement('button');
        option.type = 'button';
        option.className = 'sheet-review-record-choice';
        option.textContent = choice.label;
        option.addEventListener('click', () => openPhotoForm(choice));
        picker.append(option);
      }
      picker.hidden = false;
      button.setAttribute('aria-expanded', 'true');
    } catch (error) {
      console.error('[사진을 남길 판 조회]', error);
      if (isCurrent()) setStatus('플레이 기록을 불러오지 못했어요. 다시 시도해 주세요.');
    } finally {
      button.disabled = false;
    }
  });
}

function onClosePhotoModal() {
  const modal = document.getElementById('sheetPhotoModal');
  if (!modal || modal._saving || modal._loadingFiles) return;
  modal.style.display = 'none';
  const grid = modal.querySelector('#sheetPhotoModalGrid');
  window.revokePhotoGridBlobs(grid);
  grid.replaceChildren();
  modal._photoFiles = [];
  modal._uploadedPhotos.clear();
  _closeTrackedSheetModal(modal);
}

async function onSubmitPhotoModal() {
  const modal = document.getElementById('sheetPhotoModal');
  if (!modal || modal.style.display !== 'flex' || modal._saving || modal._loadingFiles) return;
  if (!modal._photoFiles.length) { photoModalStatus(modal, '사진을 선택해 주세요.'); return; }
  const { gameId: gameKey, recordId, userId } = modal.dataset;
  const user = window.getKakaoUser?.();
  const isCurrentUser = () => String(window.getKakaoUser?.()?.id || '') === userId;
  if (!isCurrentUser()) { photoModalStatus(modal, '로그인 계정이 바뀌었어요. 사진 남기기를 다시 열어 주세요.'); return; }
  const db = window.CottageDB;
  const files = [...modal._photoFiles];
  const buttons = modal.querySelectorAll('button');
  buttons.forEach(button => { button.disabled = true; });
  modal._saving = true;
  photoModalStatus(modal, '사진을 저장하는 중이에요.');
  let saved = false;
  try {
    const [record, profiles] = await Promise.all([db.getPlayRecordById(recordId), db.getAllProfiles()]);
    if (!record || !isCurrentUser() || !canWriteRecordReview(record, user, buildPlayParticipantNickMap(profiles))) {
      photoModalStatus(modal, '이 판에 사진을 추가할 수 없어요.');
      return;
    }
    for (const file of files) {
      if (!isCurrentUser()) throw new Error('로그인 계정 변경');
      if (modal._uploadedPhotos.has(file)) continue;
      const url = await db.uploadPlayPhoto(file, userId);
      if (!url) { photoModalStatus(modal, '사진 업로드에 실패했어요. 다시 시도해 주세요.'); return; }
      modal._uploadedPhotos.set(file, url);
    }
    if (!isCurrentUser()) throw new Error('로그인 계정 변경');
    const result = await db.appendPlayRecordPhotos(recordId, files.map(file => modal._uploadedPhotos.get(file)));
    if (result.error) throw result.error;
    saved = true;
  } catch (error) {
    console.error('[사진 저장]', error);
    photoModalStatus(modal, '사진을 저장하지 못했어요. 다시 시도해 주세요.');
  } finally {
    modal._saving = false;
    buttons.forEach(button => { button.disabled = false; });
  }
  if (!saved) return;
  onClosePhotoModal();
  showActionToast('이 기록에 사진을 저장했어요');
  window.refreshPlayRecordsBoard?.();
  await initSheetPhotos(gameKey);
  await initPlayWidget(gameKey);
}

function _closeAllMoreMenus() {
  document.querySelectorAll('.pr-rec-more').forEach(m => {
    m.classList.remove('is-open');
  });
  document.querySelectorAll('.pr-rec-more-menu').forEach(mm => {
    mm.removeAttribute('style');
    mm.style.display = 'none';
  });
}

async function onDeleteCommentPreview(btn) {
  if (!confirm('게임평을 삭제할까요?')) return;
  const result = await window.CottageDB?.deleteComment?.(btn.dataset.id);
  if (!result?.error) {
    const gameKey = btn.dataset.gameKey;
    if (gameKey) {
      await initSheetComments(gameKey);
      await initSheetCommentsPreview(gameKey);
    }
  }
}

async function onSubmitCommentModal() {
  const modal = document.getElementById('sheetCommentModal');
  const gameKey = modal?.dataset.gameId;
  const editId = modal?.dataset.editId;
  const linkCommentId = modal?.dataset.linkCommentId;
  const gameOnly = modal?.dataset.gameOnly === '1';
  const input = document.getElementById('sheetCommentModalInput');
  const text = input?.value?.trim();
  if (!text || !gameKey) { input?.focus(); return; }
  if (!window.CottageDB) return;
  const submitBtn = document.getElementById('sheetCommentModalSubmit');
  if (submitBtn) submitBtn.disabled = true;
  let result;
  let linkedRecId = null;
  let didJoin = false;
  let joinedGameId = null;
  let attachedRecId = null;   // (014) 특정 기록에 매단 게임평이면 그 기록 id
  if (linkCommentId) {
    const linkSelect = document.getElementById('sheetCommentPlaySelect');
    linkedRecId = linkSelect?.value;
    if (!linkedRecId) {
      if (submitBtn) submitBtn.disabled = false;
      alert('연동할 기록을 선택해주세요.');
      return;
    }
    result = await window.CottageDB.updateGamePlay(linkedRecId, { review_text: text });
    if (!result.error) {
      // 연동 성공 시 원본 게임평 삭제 — 남겨두면 통합 목록(게임평)에 같은 글이 중복 표시됨
      const delResult = await window.CottageDB.deleteComment(linkCommentId);
      if (delResult?.error) console.error('[onSubmitCommentModal] 연동 후 원본 게임평 삭제 실패', delResult.error);
    }
  } else if (editId) {
    result = await window.CottageDB.updateComment(editId, text);
  } else if (gameOnly) {
    const user = window.getKakaoUser?.();
    if (!user?.id) {
      if (submitBtn) submitBtn.disabled = false;
      showLoginToast();
      return;
    }
    result = await window.CottageDB.insertComment(gameKey, text, user.nickname, user.id);
    if (result.success && result.id) saveMyCommentId(result.id);
  } else {
    const linkCheck = document.getElementById('sheetCommentLinkCheck');
    const linkSelect = document.getElementById('sheetCommentPlaySelect');
    const selVal = linkCheck?.checked ? linkSelect?.value : null;
    if (selVal && String(selVal).startsWith('join:')) {
      // 남의 세션에 참여 — 세션 필드 복사한 내 새 기록(후기)
      const s = (modal._joinSessions || [])[parseInt(String(selVal).slice(5))];
      const _cu = window.getKakaoUser?.();
      result = s ? await window.CottageDB.recordGamePlay(
        s.game_id, s.player_count || null, s.player_names || null, null, null,
        _cu?.nickname || null, _cu?.id || null, s.group_name || null, s.played_at || null, null, text
      ) : { error: 'no_session' };
      didJoin = true;
      joinedGameId = s?.game_id || null;
    } else if (selVal) {
      linkedRecId = selVal;
      result = await window.CottageDB.updateGamePlay(selVal, { review_text: text });
    } else {
      const _cu = window.getKakaoUser?.();
      attachedRecId = modal?.dataset.recordId || null;   // (014) 기록 ⋯메뉴 진입이면 그 기록에 매단다
      // 체크 안 하고 등록하려는데 연동 대상(내 미연동 기록 1건)이 뻔히 있으면 쓰기 전에 확인
      // (2건 이상은 애매해 다루지 않는다). [취소]면 아무 것도 안 쓰고 입력창으로 돌아간다.
      if (!attachedRecId && modal._myUnlinkedRecords?.length === 1) {
        const rec = modal._myUnlinkedRecords[0];
        const choice = await _confirmLinkOrPlain(modal, rec);
        if (choice === 'cancel') { if (submitBtn) submitBtn.disabled = false; return; }
        if (choice === 'link') {
          linkedRecId = rec.id;
          result = await window.CottageDB.updateGamePlay(rec.id, { review_text: text });
        }
      }
      if (!linkedRecId) {
        result = await window.CottageDB.insertComment(gameKey, text, _cu?.nickname || null, _cu?.id || null, attachedRecId);
        if (!result.error && result.id) saveMyCommentId(result.id);
      }
    }
  }
  if (!result.error) {
    // 남의 세션 참여만 새 플레이기록을 만든다 — 연동(updateGamePlay)·게임평 단독은 아님
    if (didJoin) window.CottageDB?.trackEvent('record_complete', { game_id: joinedGameId });
    // 새 게임평(어디에도 연동 안 됨) + 이 게임에 내 플레이기록이 아예 없으면 → 남기기 넛지
    const shouldNudge = !gameOnly && !linkCommentId && !editId && !linkedRecId && !didJoin && !attachedRecId && modal._myRecordCountAtOpen === 0;
    onCloseCommentModal();
    await initSheetComments(gameKey);         // 기록전체보기 시트용
    await initSheetCommentsPreview(gameKey);  // 메인 게임시트 미리보기용
    if (linkCommentId || linkedRecId || didJoin) {
      await initPlayWidget(gameKey);          // 연동/참여로 바뀐 기록 반영
      window.refreshPlayRecordsBoard?.();     // 게시판 목록도 반영(연동/참여로 기록 변경 시)
      showActionToast(didJoin ? '세션에 후기를 남겼어요' : '플레이기록에 연동했어요');
    } else if (attachedRecId) {
      // (014) 기록에 매단 게임평 — 게시판을 통째로 다시 그리지 않고 그 기록 줄에만 한 줄 꽂는다(위치 이동 없음)
      const _cu2 = window.getKakaoUser?.();
      window.addRecordCommentToBoard?.(attachedRecId, { id: result.id, nickname: _cu2?.nickname || null, user_id: _cu2?.id || null, comment_text: text, record_id: String(attachedRecId) });
      showActionToast('기록에 게임평을 남겼어요');
    } else if (gameOnly) {
      showActionToast('게임평을 남겼어요');
    } else if (shouldNudge) {
      // 내 기록이 없을 때: 남의 세션 있으면 확인창으로 그 세션에 후기 추가(방금 쓴 게임평은 이동)
      const sessions = await _getOthersSessions(gameKey);
      if (sessions.length) {
        _openJoinConfirm(gameKey, sessions, text, result.id);
      } else {
        showActionToast('게임평을 남겼어요', '↗ 플레이기록으로 남기기', () => {
          location.href = `${rootPath}pages/game/game-reviews.html?tab=input`;
        });
      }
    }
  } else {
    // 🚨 예전엔 여기가 비어 있어서 연동(updateGamePlay)·세션참여(recordGamePlay) 실패 시
    // 모달이 그대로 떠 있는 채 아무 안내도 없었다(2026-07-31, "저장에 실패했어요" 재현 중 발견 —
    // 그 사건 자체는 getGamePlayRecords에 game_id가 안 잡히던 별도 원인이었지만, 이 자리가
    // 조용했던 것도 같이 드러났다).
    console.error('[onSubmitCommentModal] 저장 실패', result.error);
    alert('저장에 실패했어요. 다시 시도해 주세요.');
  }
  if (submitBtn) submitBtn.disabled = false;
}


// ── 손님 별점 위젯 ──────────────────────────────────────

function renderStarIcons(value) {
  return [1, 2, 3, 4, 5]
    .map((n) => `<span class="cottage-star-icon ${n <= value ? "filled" : ""}">${n <= value ? "★" : "☆"}</span>`)
    .join("");
}

function renderRatingWidget(widget, gameKey, ratingData, myRating) {
  const avgText = ratingData
    ? `평균 ${ratingData.avg}점 · ${ratingData.count}명`
    : "아직 별점이 없어요";

  if (myRating) {
    widget.innerHTML = `
      <div class="cottage-rating-result">
        <div class="cottage-rating-stars">${renderStarIcons(myRating)}</div>
        <p class="cottage-rating-info">내 별점 ${myRating}점 · ${avgText}</p>
      </div>`;
    return;
  }

  widget.innerHTML = `
    <div class="cottage-star-input" data-game-id="${gameKey}">
      ${[1, 2, 3, 4, 5]
        .map((n) => `<button class="cottage-star-btn" data-value="${n}" aria-label="${n}점">★</button>`)
        .join("")}
    </div>
    ${ratingData ? `<p class="cottage-rating-info">${avgText}</p>` : ""}`;
}

async function initCottageRatingWidget(gameKey) {
  const widget = document.querySelector(`.cottage-rating-widget[data-game-id="${gameKey}"]`);
  if (!widget) return;

  if (!window.CottageDB) {
    widget.style.display = "none";
    return;
  }

  window.CottageDB.trackView(gameKey);

  const [ratingData, myRating] = await Promise.all([
    window.CottageDB.getGameRating(gameKey),
    window.CottageDB.getMyRating(gameKey),
  ]);

  renderRatingWidget(widget, gameKey, ratingData, myRating);
}

// ── 플레이 기록 localStorage 헬퍼 ──────────────────────

function getMyPlayRecords(gameKey) {
  try {
    const d = localStorage.getItem(`cottage_play_records_${gameKey}`);
    if (d) return JSON.parse(d);
  } catch {} // 새 포맷 파싱 실패 — 아래 구형 포맷 마이그레이션으로 폴백, 의도된 제어흐름(에러 아님)
  // 구형 단일 포맷 마이그레이션
  try {
    const old = localStorage.getItem(`cottage_played_${gameKey}`);
    if (old) {
      const p = JSON.parse(old);
      const rec = (p && typeof p === "object") ? p : { id: old !== "1" ? old : null };
      const arr = [rec];
      localStorage.setItem(`cottage_play_records_${gameKey}`, JSON.stringify(arr));
      localStorage.removeItem(`cottage_played_${gameKey}`);
      return arr;
    }
  } catch {
    // old가 JSON이 아니라 단일 id 문자열이던 가장 오래된 포맷 — 그 경우로 재폴백
    const old = localStorage.getItem(`cottage_played_${gameKey}`);
    if (old) {
      const arr = [{ id: old !== "1" ? old : null }];
      localStorage.setItem(`cottage_play_records_${gameKey}`, JSON.stringify(arr));
      localStorage.removeItem(`cottage_played_${gameKey}`);
      return arr;
    }
  }
  return [];
}

function addMyPlayRecord(gameKey, rec) {
  const arr = getMyPlayRecords(gameKey);
  arr.push(rec);
  localStorage.setItem(`cottage_play_records_${gameKey}`, JSON.stringify(arr));
}

function removeMyPlayRecord(gameKey, id) {
  const arr = getMyPlayRecords(gameKey).filter(r => String(r.id) !== String(id));
  localStorage.setItem(`cottage_play_records_${gameKey}`, JSON.stringify(arr));
}

function togglePlayRecords(listId) {
  const list = document.getElementById(listId);
  const arrow = document.getElementById(`${listId}-arrow`);
  if (!list) return;
  const collapsed = list.classList.toggle('is-collapsed');
  if (arrow) arrow.textContent = collapsed ? "▾" : "▴";
}

// ── 플레이 위젯 ─────────────────────────────────────────

function formatPlayRecordDate(record) {
  return window.formatPlayDateLabel(window.CottageDB.playRecordSortDate(record));
}

// 플레이기록 아이템 렌더러 — R11c에서 initPlayWidget 내부 함수를 모듈 스코프로 추출.
// 캡처하던 gameKey·currentUserIdForPlay·myRecordIds는 인자로 전달, escH는 자기 로컬로 이동.
// (body의 template literal이 곧 HTML 출력이라, 출력 바이트 보존 위해 본문 들여쓰기는 원본 그대로 둔다.)
function buildRecordItemHtml(r, gameKey, currentUserIdForPlay, myRecordIds, canAddPhoto, details = '') {
  const escH = s => window.escH(s);   // GS5: 정본 위임 (supabase-client.js)
    const isMine = (currentUserIdForPlay && r.user_id && String(r.user_id) === String(currentUserIdForPlay))
      || (r.id && myRecordIds.has(String(r.id)));
    const dateStr = formatPlayRecordDate(r);
    const groupLabel = r.group_name
      ? `<a class="sheet-history-link" href="${rootPath}pages/game/game-reviews.html?group=${encodeURIComponent(r.group_name)}${r.played_at ? '&date=' + encodeURIComponent(r.played_at) : ''}">${escH(r.group_name)}</a>`
      : null;
    const header = [dateStr, groupLabel].filter(Boolean).join(" · ");
    const peopleHtml = _sheetPeopleHtml(r, escH);
    const _infoTag2 = _sheetPeopleMetaHtml(r, peopleHtml);
    const _scoreTag2 = _sheetPlayMetaHtml(r, escH);
    const hasDetail = r.player_count || peopleHtml || r.play_time_min || r.score_note;
    return `<div class="sheet-my-record-item${isMine ? ' sheet-my-record-item--mine' : ''}">
      <div class="sheet-record-info">
        ${header ? `<span class="sheet-record-nickname">${header}</span>` : ""}
        ${hasDetail ? `<div class="sheet-play-info">
          ${_infoTag2}${_scoreTag2}
        </div>` : ""}
      </div>
      <div class="sheet-play-record-actions">
        ${canAddPhoto ? `<button class="sheet-rec-more-btn" type="button" aria-label="사진 추가">···</button>` : ''}
        ${isMine ? `<button aria-label="플레이 기록 고치기" class="sheet-play-edit-btn"
          data-game="${gameKey}" data-id="${r.id}"
          data-count="${r.player_count || ''}" data-names="${escH(r.player_names || '')}"
          data-time="${r.play_time_min || ''}" data-score="${escH(r.score_note || '')}"
          data-group="${escH(r.group_name || '')}" data-played-at="${r.played_at || ''}"
          data-review="${escH(r.review_text || '')}"
          type="button">✏️</button>
        <button aria-label="플레이 기록 지우기" class="sheet-play-cancel-btn" onclick="onCancelPlayRecord('${gameKey}','${r.id}')" type="button">✕</button>` : ""}
      </div>
      ${canAddPhoto ? `<div class="sheet-rec-more-actions">
        <button class="sheet-rec-add-btn" data-game-id="${gameKey}" data-record-id="${r.id}" onclick="onOpenPhotoInput(this)" type="button">📷 사진 추가</button>
      </div>` : ''}
      ${details}
    </div>`;
}

function bindPlayRecordPhotos(widget, records) {
  const recordsById = new Map(records.map(record => [String(record.id), record]));
  for (const details of widget.querySelectorAll('.sheet-play-record-photos[data-photo-record-id]')) {
    const record = recordsById.get(details.dataset.photoRecordId);
    const photos = window.parsePhotoUrls(record.photo_url);
    _attachPhotoLightbox(details, photos, photos.map(() => record));
    details.querySelector('.pr-rec-photo-more')?.addEventListener('click', event => {
      const wrap = event.currentTarget.closest('.pr-rec-photo-wrap');
      wrap.querySelectorAll('.sheet-photo-hidden').forEach(photo => photo.classList.remove('sheet-photo-hidden'));
      event.currentTarget.remove();
    });
  }
}

async function initPlayWidget(gameKey) {
  const widget = document.getElementById(`sheetPlayWidget-${gameKey}`);
  if (!widget) return;

  if (!window.CottageDB) {
    widget.style.display = "none";
    return;
  }

  const load = (widget._playLoad || 0) + 1;
  widget._playLoad = load;
  const [playCount, highlights, allRecords, profiles] = await Promise.all([
    window.CottageDB.getGamePlayCount(_gameIds(gameKey)),
    window.CottageDB.getPlayHighlights(_gameIds(gameKey)),
    window.CottageDB.getGamePlayRecords(_gameIds(gameKey), null),
    window.CottageDB.getAllProfiles?.() || [],
  ]);

  const comments = await window.CottageDB.getRecordComments(allRecords.map(record => record.id));
  const myRecordIds = new Set(
    getMyPlayRecords(gameKey).map(r => String(r.id)).filter(Boolean)
  );
  const user = window.getKakaoUser?.();
  const currentUserIdForPlay = user?.id || null;
  const profileNickMap = buildPlayParticipantNickMap(profiles);
  const participantNickMap = buildPlayParticipantNickMap(profiles, allRecords);
  const renderRecord = (record, details = '') => buildRecordItemHtml(
    record, gameKey, currentUserIdForPlay, myRecordIds, canWriteRecordReview(record, user, profileNickMap), details
  );

  let html = "";

  if (highlights.length) {
    html += `<div class="sheet-highlights">
      ${highlights.map(h => `<p class="sheet-highlight-item">✨ ${h.highlight_text}</p>`).join("")}
    </div>`;
  }

  const listId = `sheetAllRecords-${gameKey}`;

  // 플레이 박스 (헤더 + 기록 목록)
  html += `<div class="sheet-play-box">`;
  html += `<div class="sheet-play-record">
    <span class="sheet-play-count">플레이기록 ${playCount}건</span>
    <button class="sheet-played-btn" data-game-id="${gameKey}" type="button">+ 남기기</button>
  </div>`;

  if (allRecords.length) {
    const items = allRecords.map(record => {
      const photos = window.buildPhotoHtml(window.parsePhotoUrls(record.photo_url), String(record.id), false);
      const photoSection = photos
        ? `<div class="sheet-play-record-photos" data-photo-record-id="${window.escAttr(record.id)}">${photos}</div>`
        : '';
      const linkedReviews = comments
        .filter(comment => String(comment.record_id) === String(record.id))
        .map(comment => window.buildPlayRecordReviewHtml(comment, { recordId: record.id }))
        .join('');
      return renderRecord(record, photoSection + window.buildPlayRecordReviewHtml(record) + linkedReviews);
    });
    const [firstItem, ...rest] = items;
    const restItems = rest.join('');
    const moreCount = allRecords.length - 1;
    const expanded = widget.querySelector('.sheet-list-rest')?.style.display === '';
    html += `<div class="sheet-my-records-list" id="${listId}">
      ${firstItem}
      ${moreCount > 0 ? `<div class="sheet-list-rest" id="${listId}-rest"${expanded ? '' : ' style="display:none"'}>${restItems}</div>
      <button class="sheet-list-more-btn" id="${listId}-more" type="button">${expanded ? '접기 ▴' : `${moreCount}건 더보기 ▾`}</button>` : ''}
    </div>`;
  }

  html += `</div>`;

  if (!widget.isConnected || load !== widget._playLoad) return;
  widget.dataset.reviewUserId = String(currentUserIdForPlay || '');
  widget.innerHTML = html;

  _bindPlayWidgetEvents(widget, listId, allRecords);
  bindPlayRecordPhotos(widget, allRecords);
  _hydrateSheetParticipantIcons(widget, participantNickMap);
  widget.querySelectorAll('.pr-rec-reviewer[data-user-id]').forEach(name => {
    name.addEventListener('click', event => {
      event.stopPropagation();
      const backTo = _sheetBackTo(_currentSheetGameKey);
      closeGameSheet();
      window.openOtherProfileSheet?.(name.dataset.userId, { backTo });
    });
  });
  void window.CottageAchievements?.hydrateIdentityIcons?.(widget);
}

// initPlayWidget이 innerHTML을 넣은 뒤의 이벤트 바인딩 (더보기 토글 · ✏️ 수정 · ⋯ 메뉴)
function _bindPlayWidgetEvents(widget, listId, allRecords) {
  const moreBtn = document.getElementById(`${listId}-more`);
  if (moreBtn) {
    const restEl = document.getElementById(`${listId}-rest`);
    moreBtn.addEventListener('click', () => {
      const isExpanded = restEl.style.display !== 'none';
      if (isExpanded) {
        restEl.style.display = 'none';
        moreBtn.textContent = `${allRecords.length - 1}건 더보기 ▾`;
      } else {
        restEl.style.display = '';
        moreBtn.textContent = '접기 ▴';
        restEl.querySelectorAll('.sheet-play-edit-btn').forEach(b => {
          if (!b._editBound) {
            b._editBound = true;
            b.addEventListener('click', () => onOpenEditPlayModal(
              b.dataset.game, b.dataset.id,
              Number(b.dataset.count) || 0, b.dataset.names,
              Number(b.dataset.time) || 0, b.dataset.score,
              b.dataset.group || '', b.dataset.playedAt || '', b.dataset.review || ''
            ));
          }
        });
      }
    });
  }

  widget.querySelectorAll('.sheet-play-edit-btn').forEach(btn => {
    btn.addEventListener('click', () => onOpenEditPlayModal(
      btn.dataset.game, btn.dataset.id,
      Number(btn.dataset.count) || 0,
      btn.dataset.names,
      Number(btn.dataset.time) || 0,
      btn.dataset.score,
      btn.dataset.group || '',
      btn.dataset.playedAt || '',
      btn.dataset.review || ''
    ));
  });

  // 기록별 ⋯ 햄버거(우상단) — 사진/게임평 추가 행을 아래로 인라인 확장(.sheet-play-box overflow:hidden 클리핑 회피)
  widget.querySelectorAll('.sheet-rec-more-btn').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      const actions = btn.closest('.sheet-my-record-item')?.querySelector('.sheet-rec-more-actions');
      if (!actions) return;
      const willOpen = !actions.classList.contains('is-open');
      widget.querySelectorAll('.sheet-rec-more-actions.is-open').forEach(a => a.classList.remove('is-open'));
      actions.classList.toggle('is-open', willOpen);
    });
  });
}

// 플레이 위젯 클릭 이벤트
if (gameSheetContent) {
  gameSheetContent.addEventListener("click", function (e) {
    const playBtn = e.target.closest(".sheet-played-btn");
    if (playBtn) {
      requireLogin(() => onOpenPlayModal(playBtn.dataset.gameId));
      return;
    }
  });
}


// ── 플레이 기록 모달 ─────────────────────────────────────

function getOrCreatePlayModal() {
  let modal = document.getElementById('sheetPlayModal');
  if (modal) return modal;
  modal = document.createElement('div');
  modal.id = 'sheetPlayModal';
  modal.className = 'sheet-play-modal';
  modal.innerHTML = _buildPlayModalHtml();
  _bindPlayModalEvents(modal);
  document.body.appendChild(modal);
  _initPlayModalNamesInput(modal);
  modal._group = window.bindPlayGroupField(modal.querySelector('.play-record-group'),
    () => window.CottageDB?.getGroupNames());
  modal._count = window.bindPlayCountField(modal.querySelector('.play-record-count'));
  modal._score = window.bindPlayScoreField(modal, modal.querySelector('.play-record-count-value'));
  modal._closeRecent = window.bindRecentPlayField(modal.querySelector('.pr-last-record-wrap'), modal._group,
    (count, names) => {
      modal._count.set(count);
      modal._setNames(names);
    });

  return modal;
}

// 플레이 기록 모달의 정적 HTML — 캡처 없음(호출자 상태 불필요)
function _buildPlayModalHtml() {
  return `
    <div class="sheet-play-modal-box play-record-entry">
      <p class="sheet-play-modal-title">플레이 기록하기</p>
      <div class="pr-meta-grid">
        <div>
          <label class="pr-field-label" for="sheetPlayModalDate">날짜</label>
          <input id="sheetPlayModalDate" type="date">
        </div>
        ${window.buildPlayGroupField('sheetPlayModalGroupName', 50)}
      </div>
      ${window.buildRecentPlayField('sheetPlayModalRecentPlayers')}
      <div class="pr-detail-grid">
        ${window.buildPlayCountField()}
        <div>
          <label class="pr-field-label" for="sheetPlayModalNamesText">참여자</label>
          <div class="tag-input-wrap sheet-play-names-wrap" id="sheetPlayModalNamesWrap">
            <div class="tag-chips"></div>
            <input id="sheetPlayModalNamesText" type="text" class="tag-text-input" placeholder="이름 입력 후 엔터" autocomplete="off">
            <input type="hidden" id="sheetPlayModalNames">
          </div>
        </div>
      </div>
      <div class="pr-detail-grid">
        <div>
          <label class="pr-field-label" for="sheetPlayModalTime">플레이 시간(분)</label>
          <input id="sheetPlayModalTime" type="number" placeholder="–" min="1" max="999">
        </div>
        ${window.buildPlayScoreField('sheetPlayModalScore', 100)}
      </div>
      <label class="pr-photo-trigger">
        📷 사진 추가 (선택, 여러 장)
        <input aria-label="사진 고르기" type="file" accept="image/*" multiple id="sheetPlayModalPhotoInput" hidden>
      </label>
      <div class="sheet-play-photo-grid" id="sheetPlayModalPhotoGrid"></div>
      <div>
        <label class="pr-field-label" for="sheetPlayModalReview">게임평 (선택)</label>
        <textarea class="pr-review-ta" id="sheetPlayModalReview" rows="2" placeholder="이 게임 어떠셨나요?" maxlength="200"></textarea>
      </div>
      <div class="sheet-play-modal-actions">
        <button class="sheet-play-modal-cancel" onclick="onClosePlayModal()" type="button">취소</button>
        <button class="sheet-play-modal-submit" id="sheetPlayModalSubmit" onclick="onSubmitPlayModal(false)" type="button">남기기</button>
      </div>
    </div>
  `;
}

// 모달 자체 이벤트: 배경 클릭 닫기 · 사진 추가
function _bindPlayModalEvents(modal) {
  modal.addEventListener('click', e => { if (e.target === modal) onClosePlayModal(); });
  modal._photoFiles = [];
  modal.querySelector('#sheetPlayModalPhotoInput').addEventListener('change', async e => {
    const grid = document.getElementById('sheetPlayModalPhotoGrid');
    const adder = window.buildPhotoItemAdder?.(grid, modal._photoFiles, 5);
    if (!adder) return;
    for (const f of Array.from(e.target.files || [])) await adder(f);
    e.target.value = '';
  });
}

// 참여자 이름 태그칩 + 자동완성 (play-records-utils 전역 사용)
function _initPlayModalNamesInput(modal) {
  // 참여자 이름 태그칩 + 자동완성
  const _namesWrap = modal.querySelector('#sheetPlayModalNamesWrap');
  const _namesHidden = modal.querySelector('#sheetPlayModalNames');
  if (_namesWrap && window.initTagInput) {
    modal._setNames = window.initTagInput(_namesWrap, _namesHidden);
    window.attachAc?.(
      _namesWrap.querySelector('.tag-text-input'),
      () => {
        const added = [..._namesWrap.querySelectorAll('.tag-chip')].map(c => c.dataset.val.trim().toLowerCase());
        return (window._prPlayerNames || []).filter(s =>
          !s.split(',').map(n => n.trim().toLowerCase()).some(n => n && added.includes(n))
        );
      },
      s => {
        const ti = _namesWrap.querySelector('.tag-text-input');
        s.split(',').forEach(name => {
          name = name.trim(); if (!name) return;
          ti.value = name;
          ti.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
        });
      },
      _namesWrap
    );
  }
}


function onOpenPlayModal(gameKey) {
  const modal = getOrCreatePlayModal();
  modal.dataset.gameId = gameKey;
  delete modal.dataset.editId;
  modal._count.set();
  modal._setNames('');
  modal._closeRecent();
  if (!window._prPlayerNames) window.CottageDB?.getPlayerNames?.().then(n => { window._prPlayerNames = n || []; });
  document.getElementById('sheetPlayModalTime').value = '';
  modal._score.reset();
  modal._group.reset();
  const dateInput = document.getElementById('sheetPlayModalDate');
  if (dateInput) {
    // new Date().toISOString()은 UTC라 한국시간 오전 9시 전엔 "오늘"이 하루 전으로 나온다
    // (day-detail.js의 경고 주석과 동일 함정, 2026-07-28 실측으로 발견).
    const todayKst = new Date(Date.now() + 9 * 3600000).toISOString().split('T')[0];
    dateInput.value = todayKst;
    dateInput.max = todayKst;
  }
  const reviewInput = document.getElementById('sheetPlayModalReview');
  if (reviewInput) reviewInput.value = '';
  modal._photoFiles = [];
  const photoGrid = document.getElementById('sheetPlayModalPhotoGrid');
  if (photoGrid) { window.revokePhotoGridBlobs?.(photoGrid); photoGrid.innerHTML = ''; }
  _openTrackedSheetModal(modal, 'game-play');
}

function onClosePlayModal() {
  const modal = document.getElementById('sheetPlayModal');
  if (!modal) return;
  modal.style.display = 'none';
  _closeTrackedSheetModal(modal);
  modal._closeRecent();
  delete modal.dataset.editId;
  const title = modal.querySelector('.sheet-play-modal-title');
  const submit = document.getElementById('sheetPlayModalSubmit');
  if (title) title.textContent = '플레이 기록하기';
  if (submit) submit.textContent = '남기기';
  const reviewInput = document.getElementById('sheetPlayModalReview');
  if (reviewInput) reviewInput.value = '';
  modal._photoFiles = [];
  const photoGrid = document.getElementById('sheetPlayModalPhotoGrid');
  if (photoGrid) { window.revokePhotoGridBlobs?.(photoGrid); photoGrid.innerHTML = ''; }
}

function onOpenEditPlayModal(gameKey, recordId, playerCount, playerNames, playTimeMin, scoreNote, groupName, playedAt, reviewText) {
  const modal = getOrCreatePlayModal();
  modal.dataset.gameId = gameKey;
  modal.dataset.editId = recordId;
  modal._count.set(playerCount);
  modal._setNames(playerNames);
  modal._closeRecent();

  document.getElementById('sheetPlayModalTime').value = playTimeMin || '';
  modal._score.reset(scoreNote || '');

  modal._group.reset(groupName || '', !!groupName);

  const dateInput = document.getElementById('sheetPlayModalDate');
  if (dateInput) {
    // KST 보정(위 sheetPlayModalDate 초기화 자리와 동일 이유)
    const todayKst = new Date(Date.now() + 9 * 3600000).toISOString().split('T')[0];
    dateInput.value = playedAt || todayKst;
    dateInput.max = todayKst;
  }

  const errEl = modal.querySelector('.sheet-play-modal-err');
  if (errEl) errEl.textContent = '';

  const title = modal.querySelector('.sheet-play-modal-title');
  const submit = document.getElementById('sheetPlayModalSubmit');
  if (title) title.textContent = '플레이 기록 수정';
  if (submit) submit.textContent = '수정하기';

  const reviewInput = document.getElementById('sheetPlayModalReview');
  if (reviewInput) reviewInput.value = reviewText || '';

  _openTrackedSheetModal(modal, 'game-play');
}

async function onSubmitPlayModal() {
  const modal = document.getElementById('sheetPlayModal');
  const gameKey = modal?.dataset.gameId;
  const editId = modal?.dataset.editId || null;
  if (!gameKey || !window.CottageDB) return;
  const count = modal._count.value();
  const playerNames = document.getElementById('sheetPlayModalNames')?.value?.trim() || null;
  const tv = document.getElementById('sheetPlayModalTime')?.value;
  const playTimeMin = tv ? parseInt(tv, 10) : null;
  if (!modal._score.validate()) return;
  const scoreNote = modal._score.value() || null;
  if (!editId && !modal._group.validate()) return;
  const groupName = modal._group.value() || null;
  const playedAt = document.getElementById('sheetPlayModalDate')?.value || null;
  const reviewText = document.getElementById('sheetPlayModalReview')?.value?.trim() || null;
  const submitBtn = document.getElementById('sheetPlayModalSubmit');
  if (submitBtn) submitBtn.disabled = true;

  if (editId) {
    const result = await window.CottageDB.updateGamePlay(editId, {
      player_count: count || null,
      player_names: playerNames,
      play_time_min: playTimeMin,
      score_note: scoreNote,
      group_name: groupName,
      played_at: playedAt,
      review_text: reviewText,
    });
    if (!result?.error) {
      onClosePlayModal();
      await initPlayWidget(gameKey);
      window.refreshPlayRecordsBoard?.(); // 기록 수정 → 게시판 반영
    } else {
      const errEl = modal.querySelector('.sheet-play-modal-err') || (() => {
        const el = document.createElement('p');
        el.className = 'sheet-play-modal-err';
        el.style.cssText = 'color:#e03;font-size:12px;margin:6px 0 0;text-align:center';
        modal.querySelector('.sheet-play-modal-actions').before(el);
        return el;
      })();
      errEl.textContent = '수정에 실패했습니다. 잠시 후 다시 시도해주세요.';
    }
  } else {
    const _u = window.getKakaoUser?.();
    const storeGameId = window.gameData?.[gameKey]?.bgg?.id || gameKey;
    let photoUrl = null;
    const photoFiles = modal?._photoFiles || [];
    if (photoFiles.length && _u?.id) {
      const uploaded = [];
      for (const pf of photoFiles) {
        const url = await window.CottageDB.uploadPlayPhoto(pf, _u.id);
        if (url) uploaded.push(url);
      }
      if (uploaded.length === 1) photoUrl = uploaded[0];
      else if (uploaded.length > 1) photoUrl = JSON.stringify(uploaded);
    }
    const playResult = await window.CottageDB.recordGamePlay(
      storeGameId, count, playerNames, playTimeMin, scoreNote,
      _u?.nickname || null, _u?.id || null, groupName, playedAt, photoUrl, reviewText
    );
    if (!playResult?.error) {
      window.CottageDB?.trackEvent('record_complete', { game_id: storeGameId });
      addMyPlayRecord(gameKey, {
        id: playResult?.id || null,
        playerCount: count || null,
        playerNames: playerNames || null,
        playTimeMin: playTimeMin || null,
        scoreNote: scoreNote || null,
      });
      onClosePlayModal();
      await initPlayWidget(gameKey);
      window.refreshPlayRecordsBoard?.(); // 신규 기록 → 게시판 반영
    }
  }
  if (submitBtn) submitBtn.disabled = false;
}

/* =========================
   # RECOMMEND MODAL ELEMENTS
========================= */

/* ===== R11c(GS2) 공개 API 노출 =====
   전역 유지 필수 = 파일 밖(js/html) 참조 14 ∪ 자기 템플릿 onclick 호출 27 = 함수 37개
   (GS7에서 getDifficultyData·normalizeLevelValue 2개를 game-display-adapter로 이관 → 39→37).
   (2026-08-09 룰 허브 모달 통합: _openOrganizerLightbox 제거 — grep 결과 파일 밖 참조가
   실제로는 0건이라 export 목록에 있을 이유가 없었다(죽은 export) → 37→36)
   홈·플레이 기록 카드의 게임평 버튼 렌더러와 클릭 핸들러를 함께 노출한다.
   + 크로스파일에서 bare 참조되는 상수 2개(DEFAULT_GAME_IMAGE·GameView).
   나머지 최상위 함수(_openNoteModal류 3개 삭제 + _openRuleHubModal 1개 신설, 순감 2)는
   IIFE 내부 은닉. */
Object.assign(window, {
  _openCoverModal, buildPlayParticipantNickMap, buildRecordReviewAction, canWriteRecordReview, closeGameSheet, ensureGameSheet,
  formatDate, formatDifficultyWeight, formatPlayers, formatRating,
  getAllGamesArray, getAvailBadgeHtml, getGameKey, getShelfSpanHtml,
  goBackGameSheet, openGameInfoFromRecord, loginFromSheet,
  onCancelPlayRecord, onCloseCommentModal, onClosePhotoModal, onClosePlayModal,
  onDeleteComment, onDeleteCommentPreview, onDeletePlayReview, onEditComment,
  onChooseReviewRecord, onEditPlayReview, onLinkCommentToPlay, onOpenCommentInput, onOpenPhotoInput, onOpenRecordReview,
  onSubmitCommentModal, onSubmitPhotoModal, onSubmitPlayModal,
  openGameRecordSheet, openGameSheet, openShelfSheet, requireLogin,
  applyGameStatusReaction: applySheetReaction, toggleSheetDesc, toggleSheetMechs,
  DEFAULT_GAME_IMAGE, GameView,
});

// gameSheet: 재할당되는 시트 요소라 스냅샷 노출 불가 → 라이브 getter.
// (owned-games-page.js:884 + 자기 인라인 onclick 2곳이 bare `gameSheet` 참조)
Object.defineProperty(window, 'gameSheet', {
  get: function () { return gameSheet; },
  configurable: true,
});

window.addEventListener('cottage-auth-changed', () => {
  const picker = document.getElementById('sheetPhotoRecordPicker');
  const userId = String(window.getKakaoUser?.()?.id || '');
  if (picker && !picker.hidden && picker.dataset.userId !== userId) {
    picker.replaceChildren();
    picker.hidden = true;
    gameSheet.querySelector('[aria-controls="sheetPhotoRecordPicker"]')?.setAttribute('aria-expanded', 'false');
  }
  const widget = document.getElementById(`sheetPlayWidget-${_currentSheetGameKey}`);
  if (widget && widget.dataset.reviewUserId !== userId) {
    void initPlayWidget(_currentSheetGameKey).catch(error => console.error('[플레이 기록 새로고침]', error));
  }
});

window.addEventListener('cottage-functional-surface-open', event => {
  const request = event.detail;
  if (request?.surface === 'game-sheet' && !request.handled) {
    const { mode = 'info', gameKey, restoreScroll = false, fromKey = null, noAnim = false, gameKeys, browseInfo = false, fromInfo = false, commentId = '' } = request.payload || {};
    if (!gameKey) return;
    ensureGameSheet();
    _applyGamePresentationStack(request.presentationStack || null);
    request.handled = true;
    if (mode === 'record') openGameRecordSheet(gameKey, { gameKeys, browseInfo, fromInfo, commentId });
    else openGameSheet(gameKey, restoreScroll, fromKey, noAnim, { gameKeys });
  }
  if (request?.surface === 'game-location' && !request.handled) {
    const { url } = request.payload || {};
    if (!url) return;
    request.handled = true;
    openShelfSheet(url, { presentationLocal: true, presentationStack: request.presentationStack || null });
  }
});

})();


