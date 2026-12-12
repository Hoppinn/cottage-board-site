/* =========================
   # GAME CARD RENDER
========================= */

function renderGameCards(){
  const gameScroll =
    document.getElementById("gameScroll");

  if(!gameScroll){
    return;
  }

  const playerValue = recommendState.players;
  const levelValue = recommendState.level;
  const moodValue = recommendState.mood;
  const hasSelection = Boolean(playerValue || levelValue || moodValue);
  const start = document.getElementById('recommendStart');
  const resultsTitle = document.getElementById('recommendResultsTitle');
  start.hidden = hasSelection;
  resultsTitle.hidden = !hasSelection;
  gameScroll.hidden = !hasSelection;
  if (!hasSelection) {
    gameScroll.replaceChildren();
    return;
  }

  const filteredGames = _getRecommendedGames(playerValue, levelValue, moodValue);
  renderRecommendResultHeading(resultsTitle, filteredGames.length);
  gameScroll.style.cssText = '';
  if(filteredGames.length === 0){
    gameScroll.style.cssText = 'max-width:720px;margin:0 auto;padding:20px 40px;box-sizing:border-box;display:block;';
    gameScroll.innerHTML = `<p class="recommend-empty" style="max-width:480px;width:100%;margin:0 auto;display:block;text-align:center;">조건에 맞는 게임이 아직 없어요.<br>다른 조건으로 다시 찾아보세요.</p>`;

    return;
  }

  _fireRecommendComplete();

  const MAX_CARDS = window.innerWidth >= 720 ? 4 : 5;
  const seenBaseTitles = new Set();
  const dedupedGames = filteredGames.filter(game => {
    const title = GameView.getDisplayTitle(game);
    const base = title.replace(/\s*\d+\s*$/, "").trim();
    if (seenBaseTitles.has(base)) return false;
    seenBaseTitles.add(base);
    return true;
  });
  const displayGames = dedupedGames.slice(0, MAX_CARDS);
  const hasMore = filteredGames.length > MAX_CARDS;

  const cardsHtml =
    displayGames
      .map((game, index) => _recommendCardHtml(game, index))
      .join("");

  const moreParams = new URLSearchParams();
  if(recommendState.players) moreParams.set("players", recommendState.players);
  if(recommendState.level)   moreParams.set("level",   recommendState.level);
  if(recommendState.mood)    moreParams.set("mood",     recommendState.mood);
  moreParams.set("sort", "rating");
  const isHeavyLevel =
    recommendState.level === "heavy" ||
    recommendState.level === "hardcore";
  if(!isHeavyLevel) moreParams.set("weightCap", "1");
  const moreQuery = `?${moreParams.toString()}`;

  const moreHtml = hasMore
    ? `<button class="game-card-more" type="button">전체 ${filteredGames.length}개<br>더보기 →</button>`
    : "";

  gameScroll.innerHTML = cardsHtml + moreHtml;
  bindGameCardEvents(gameScroll, displayGames.map(game => game.id));
  // 더보기 → 전체 추천 오버레이 (매 렌더마다 재생성되는 버튼이라 여기서 재배선)
  gameScroll.querySelector('.game-card-more')?.addEventListener('click', openRecommendOverlay);

  // 추천 결과 게임 클릭 이벤트 (overlay · 일반 목록 카드 제외, gameScroll 스코프)
  gameScroll.querySelectorAll('.game-card').forEach(card => {
    card.addEventListener('click', () => {
      const _gid = card.dataset.game;
      const _gname = window.COTTAGE_GAMES?.find(g => String(g.bggId) === String(_gid) || g.id === _gid)?.display || _gid;
      window.CottageDB?.trackEvent('home_recommend_game_detail_click', { game_id: _gid, game_name: _gname, source: 'home_recommend' });
    });
  });

gameScroll.scrollTo({
  left: 0,
  top: 0,
  behavior: "smooth"
});
}

function renderRecommendResultHeading(container, count) {
  const { players, level, mood } = recommendState;
  container.querySelector('.recommend-results-heading').textContent =
    players ? `${playerTextMap[players]} 추천 게임` : '조건에 맞는 추천 게임';
  container.querySelector('.recommend-results-count').textContent = `· ${count}개`;
  const summary = container.querySelector('.recommend-results-summary');
  summary.textContent = [
    levelShortMap[level],
    moodShortMap[mood],
    !level && isRecommendWeightCapApplied(players, level) && '헤비·하드코어 제외',
  ].filter(Boolean).join(' · ');
  summary.hidden = !summary.textContent;
}

function isRecommendWeightCapApplied(players, level) {
  const normalizedLevel = GameView.normalizeLevelValue(level);
  return recommendState.weightCap && players !== '9+' &&
    normalizedLevel !== 'heavy_mania' && normalizedLevel !== 'hardcore';
}

function _getRecommendedGames(playerValue, levelValue, moodValue){
const maxWeight =
  isRecommendWeightCapApplied(playerValue, levelValue) ? DEFAULT_RECOMMEND_MAX_WEIGHT : 5.0;

return getAllGamesArray()
    .filter((game) => {
      const data =
        GameView.getRecommendData(game);

   const weight =
  Number(data.difficultyWeight) ||
  Number(data.weight) ||
  Number(game?.cottage?.difficultyWeight) ||
  Number(game?.bgg?.weight) ||
  999;

const isMurderMystery = game?.cottage?.shelfGroupId === 'murder_mystery';
if (!isMurderMystery && weight > maxWeight) {
  return false;
}

      return (
        matchRecommendLevel(game, levelValue) &&
        matchBestPlayers(game, playerValue) &&
        matchRecommendMood(game, moodValue)
      );
    })
    .sort((a, b) => {
      const dataA =
        GameView.getRecommendData(a);

      const dataB =
        GameView.getRecommendData(b);

      const ratingA =
        Number(dataA.rating) ||
        Number(dataA.sourceRating) ||
        0;

      const ratingB =
        Number(dataB.rating) ||
        Number(dataB.sourceRating) ||
        0;

      if (ratingA !== ratingB) {
        return ratingB - ratingA;
      }

      const weightA =
        Number(dataA.difficultyWeight) || 999;

      const weightB =
        Number(dataB.difficultyWeight) || 999;

      return weightA - weightB;
    });
}

function _recommendCardHtml(game, index){
        const gameKey =
          getGameKey(game);

        const card =
          GameView.getGameCardData(game);

        const difficulty =
          GameView.getDifficultyData(
            card.difficultyWeight
          );

        return `
          <button
            class="game-card ${index === 0 ? "active" : ""}"
            data-game="${gameKey}"
          >

            <span class="game-card-cover">
              <img
                src="${card.image || DEFAULT_GAME_IMAGE}"
                alt="${card.title}"
                loading="lazy"
                onerror="this.onerror=null; this.src='${DEFAULT_GAME_IMAGE}';"
              >
              ${card.rating > 0 ? `<span class="game-card-rating">⭐ ${formatRating(card.rating)}</span>` : ''}
            </span>

            <strong>
              ${card.title}
            </strong>

            <div class="game-meta">

              <span>
                👥 ${(p => p.includes('~') ? p.replace(/명$/, '') : p)(formatPlayers(card.bestPlayers))}
              </span>

              <span class="card-difficulty ${difficulty.className}">
                ${difficulty.icon} ${formatDifficultyWeight(card.difficultyWeight)}
              </span>

              <span class="game-meta-time">
                ⏱ ${card.playingTimeText || "-"}
              </span>

            </div>

            ${card.tags?.length
              ? `<p class="game-card-description">${card.tags.slice(0, 3).map(t => `#${t}`).join(" ")}</p>`
              : ""}

          </button>
        `;
}

function openRecommendOverlay(){
  const { players, level, mood, weightCap } = recommendState;
  if (window.CottageModalStack?.request('recommend-all', {
    players, level, mood, weightCap: weightCap ? '1' : '0',
  }, { presentation: 'overlay' })) return;
  window.CottageDB?.trackEvent('home_recommend_all_click');
  const overlay = document.getElementById("recommendOverlay");
  const list    = document.getElementById("recommendOverlayList");
  if(!overlay || !list) return;

  const allFiltered = _getRecommendedGames(players, level, mood);
  renderRecommendResultHeading(overlay.querySelector('.recommend-overlay-title'), allFiltered.length);

  list.innerHTML = allFiltered.map(game => {
    const card = GameView.getGameCardData(game);
    const difficulty = GameView.getDifficultyData(card.difficultyWeight);
    return `<button class="game-card" type="button" data-game="${game.id}">
      <span class="game-card-cover">
        <img src="${card.image || DEFAULT_GAME_IMAGE}" alt="${card.title}" loading="lazy" onerror="this.onerror=null;this.src='${DEFAULT_GAME_IMAGE}';">
        ${card.rating > 0 ? `<span class="game-card-rating">⭐ ${formatRating(card.rating)}</span>` : ''}
      </span>
      <strong>${card.title}</strong>
      <div class="game-meta">
        <span>👥 ${(p => p.includes('~') ? p.replace(/명$/, '') : p)(formatPlayers(card.bestPlayers))}</span>
        <span class="card-difficulty ${difficulty.className}">${difficulty.icon} ${formatDifficultyWeight(card.difficultyWeight)}</span>
        <span class="game-meta-time">⏱ ${card.playingTimeText || "-"}</span>
      </div>
      ${card.tags?.length ? `<p class="game-card-description">${card.tags.slice(0,3).map(t=>`#${t}`).join(' ')}</p>` : ''}
    </button>`;
  }).join("");

  const gameKeys = allFiltered.map(game => game.id);
  list.querySelectorAll(".game-card").forEach(btn => {
    btn.addEventListener("click", () => {
      openGameSheet(btn.dataset.game, false, null, false, { gameKeys });
    });
  });

  overlay.classList.add("is-open");
  if (!overlay._activeViewToken) overlay._activeViewToken = window.pushActiveView?.(window.COTTAGE_ACTIVE_VIEWS?.['recommend-all']?.key);
  document.body.style.overflow = "hidden";
}

function closeRecommendOverlay(){
  if (window.CottageModalStack?.pop()) return;
  const overlay = document.getElementById("recommendOverlay");
  if(!overlay) return;
  overlay.classList.remove("is-open");
  window.popActiveView?.(overlay._activeViewToken);
  overlay._activeViewToken = null;
  document.body.style.overflow = "";
}

const _recommendStackState = window.CottageModalStack?.state?.();
if (_recommendStackState?.frame === 'child' && _recommendStackState.kind === 'recommend-all') {
  requestAnimationFrame(() => {
    const filters = _recommendStackState.query;
    for (const key of ['players', 'level', 'mood']) recommendState[key] = filters.get(key) || '';
    recommendState.weightCap = filters.get('weightCap') !== '0';
    window.CottageModalStack.runLocal(openRecommendOverlay);
  });
}


// 메인 섹션을 헤더와 허브 칩 줄 바로 아래에 맞추는 스크롤 위치 — 허브 칩·경로 진입이 같이 쓴다.
// CSS scroll-margin과 같이 칩 줄의 베이지 띠까지 포함한다.
function homeSectionScrollTop(section){
  const headerH = document.querySelector('.site-header')?.offsetHeight || 0;
  const sectionOffset = parseFloat(getComputedStyle(section).scrollMarginTop) || 0;
  return section.getBoundingClientRect().top + window.scrollY - headerH - sectionOffset;
}

function scrollToHomeSection(section, behavior = 'smooth'){
  if (section) window.scrollTo({ top: homeSectionScrollTop(section), behavior });
}

const openRecommendModalButton =
  document.querySelector('#openRecommendModal');

const openRecommendMenuButton =
  document.querySelector('#openRecommendMenu');

const openRecommendFilterMenuButton =
  document.querySelector('#openRecommendFilterMenu');

const recommendModal =
  document.querySelector('#recommendModal');

const closeRecommendModalButton =
  document.querySelector('#closeRecommendModal');

const closeRecommendModalDim =
  document.querySelector('#closeRecommendModalDim');

const applyRecommendConditionButton =
  document.querySelector('#applyRecommendCondition');

const changeRecommendConditionButton =
  document.querySelector('#changeRecommendCondition');

const backToHeroButton =
  document.querySelector('#backToHero');

const recommendSection =
  document.querySelector('#recommend');

const heroSection =
  document.querySelector('.hero');

const goHomeTitle =
  document.querySelector('#goHomeTitle');

const goHomeLogo =
  document.querySelector('#goHomeLogo');

const recommendFilter =
  document.querySelector('#recommendFilter');
const recommendFilterButtons = document.getElementById('recommendFilterButtons');
const recommendFilterDropdown = document.getElementById('recommendFilterDropdown');
const recommendFilterOptions = document.getElementById('recommendFilterOptions');
const recommendDifficultyTools = document.getElementById('recommendDifficultyTools');

const closeRecommendOverlayButton =
  document.querySelector('.recommend-overlay-close');


/*
 * Temporary visual comparison tool for the profile modal backdrop.
 * Remove after the A/B/C visual choice is finalized; this does not change
 * the shared modal CSS or the default backdrop values.
 */
window.testBoardBackdrop = function (mode) {
  const panel = document.querySelector('.profile-panel');
  if (!panel) {
    console.warn('[testBoardBackdrop] 내 보드 모달이 열려 있지 않습니다.');
    return false;
  }

  const presets = {
    A: { background: 'rgba(0,0,0,.45)', blur: 'none' },
    B: { background: 'rgba(0,0,0,.45)', blur: 'blur(1.5px)' },
    C: { background: 'rgba(20,18,14,.5)', blur: 'blur(2px)' }
  };
  const preset = presets[String(mode).toUpperCase()];
  if (!preset) {
    console.warn('[testBoardBackdrop] A, B, C 중 하나를 입력하세요.');
    return false;
  }

  panel.style.background = preset.background;
  panel.style.backdropFilter = preset.blur;
  panel.style.webkitBackdropFilter = preset.blur;
  return true;
};

/* =========================
   # RECOMMEND TABS (추천 코스 / 게임 더 찾기)
   2026-08 — 책자 연동. 기본 탭은 항상 '추천 코스'(히어로·헤더메뉴·QR 전부 동일 진입).
   '게임 더 찾기'는 기존 recommendFilter+gameScroll을 그대로 옮긴 것 — 죽어 있던
   recommendModal은 되살리지 않는다(PROJECT_STATE 2026-08 기획 합의).
========================= */

function switchRecTab(tabName){
  if (tabName !== 'filter' && recommendFilter) setRecommendOpenFilter();
  document.querySelectorAll('.rec-tab-btn').forEach(btn=>{
    const active = btn.dataset.recTab === tabName;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
  });
  document.querySelectorAll('.rec-tab-panel').forEach(panel=>{
    const inactive = panel.dataset.recPanel !== tabName;
    panel.classList.toggle('is-hidden', inactive);
    panel.inert = inactive;
  });
  positionRecommendTabArrow();
  if (tabName === 'course' && _selectedCourseId) requestAnimationFrame(positionCourseFlowArrows);
}

const recTabRow = document.getElementById('recTabRow');
const recommendTabArrow = document.getElementById('recommendTabArrow');
const coursePickerRow = document.getElementById('coursePickerRow');
const recommendTabPages = document.getElementById('recommendTabPages');

function positionRecommendTabArrow() {
  const filterActive = recTabRow.querySelector('[data-rec-tab="filter"]').classList.contains('is-active');
  const lowerEdge = filterActive ? recommendFilter : coursePickerRow.hidden ? recTabRow : coursePickerRow;
  recommendTabArrow.dataset.tabStep = filterActive ? '-1' : '1';
  recommendTabArrow.textContent = filterActive ? '‹' : '›';
  recommendTabArrow.setAttribute('aria-label', filterActive ? '입문 코스' : '인원으로 찾기');
  recommendTabArrow.style.insetBlockStart =
    `${(lowerEdge.getBoundingClientRect().bottom - recTabRow.getBoundingClientRect().top) / 2 - recTabRow.clientTop}px`;
}

const cancelRecommendTabSlide = window.bindAdjacentTabSwipe?.(recTabRow, {
  surfaces: [...recommendTabPages.querySelectorAll('[data-rec-panel]')],
  ignore: '.game-scroll, .recommend-filter-dropdown',
  stage: recommendTabPages,
  currentPanel: () => recommendTabPages.querySelector('[data-rec-panel]:not(.is-hidden)'),
  previewPanel: tab => document.getElementById(tab.getAttribute('aria-controls')),
  onChange(tab, focus) {
    switchRecTab(tab.dataset.recTab);
    if (focus) tab.focus({ preventScroll: true });
    window.CottageDB?.trackEvent('home_recommend_tab_click', { tab: tab.dataset.recTab });
  },
});
if(recTabRow){
  const arrowLayout = new ResizeObserver(positionRecommendTabArrow);
  for (const area of [recTabRow, coursePickerRow, recommendFilter]) arrowLayout.observe(area);
}

// 허브 칩·헤더메뉴·QR 진입이 공유하는 진입 함수 — 항상 지정한 탭을 켜고 섹션을 연다.
function openRecommendSectionOnTab(tabName, behavior = 'smooth'){
  cancelRecommendTabSlide?.();
  switchRecTab(tabName);
  setRecommendMenuActive(true);

  if(recommendSection){
    recommendSection.classList.remove('is-hidden');
    recommendSection.scrollIntoView({ block: 'start', behavior });
  }
}


/* =========================
   # RECOMMEND COURSE (추천 코스 탭)
   window.BOOKLET_COURSES(booklet-courses-data.js)를 그대로 렌더링.
   기존 .game-card와 다른 가로형 리스트 카드(.course-item-card) — 비교용이 아니라
   책자 순서를 그대로 훑는 용도라 세로 리스트 + 번호 배지로 간다.
========================= */

let _selectedCourseId = null;

function _courseItemCardHtml(gameKey, note, opts){
  opts = opts || {};
  const game = window.gameData?.[gameKey];
  if(!game) return '';

  const card = GameView.getGameCardData(game);
  const titleText = opts.subtitle ? `${card.title} · ${opts.subtitle}` : card.title;
  const badgeHtml = opts.slot ? `<span class="course-item-badge">${opts.slot}</span>` : '';
  const variantClass =
    (opts.branch ? ' course-item-card--branch' : '') +
    (opts.bonus  ? ' course-item-card--bonus'  : '');

  return `
    <button class="course-item-card${variantClass}" type="button" data-game="${gameKey}">
      ${badgeHtml}
      <span class="game-card-cover">
        <img
          src="${card.image || DEFAULT_GAME_IMAGE}"
          alt="${card.title}"
          loading="lazy"
          onerror="this.onerror=null; this.src='${DEFAULT_GAME_IMAGE}';"
        >
      </span>
      <span class="course-item-text">
        <strong>${titleText}</strong>
        <em class="course-item-note"${note ? '' : ' hidden'}>${note || ''}</em>
      </span>
    </button>
  `;
}

function renderCourseList(course){
  const listEl = document.getElementById('courseList');
  if(!listEl) return;

  // 책자와 같은 좌(메인)→우(심화) 배치는 코스 안에 심화가 하나라도 있을 때만 쓴다.
  // 인원무관처럼 심화가 전혀 없는 코스는 굳이 빈 오른쪽 칸을 만들지 않고 1열 그대로.
  const hasAnyBranch = course.items.some(it => it.type === 'main' && it.branchGameKey);

  // 메인 게임끼리는 ↓로 진행을 잇는다 — 마지막 메인 항목(보너스 앞)에는 안 그린다.
  const mainIndexes = course.items
    .map((it, i) => (it.type === 'main' ? i : -1))
    .filter(i => i >= 0);
  const lastMainIndex = mainIndexes[mainIndexes.length - 1];

  listEl.innerHTML = course.items.map((item, idx) => {
    if(item.type === 'bonus'){
      return `
        <div class="course-row course-row--bonus">
          <span class="course-bonus-label">🔍 추가 추천</span>
          ${_courseItemCardHtml(item.gameKey, item.note, { subtitle: item.subtitle, bonus: true })}
        </div>
      `;
    }

    const rowClass = 'course-row' + (idx === lastMainIndex ? '' : ' course-row--has-next');
    const mainHtml = _courseItemCardHtml(item.gameKey, item.note, { slot: item.slot });

    if(!hasAnyBranch){
      return `<div class="${rowClass}"><div class="course-row-main">${mainHtml}</div></div>`;
    }

    // 이 코스는 좌우 분기 레이아웃 — 이 행에 심화가 없어도 오른쪽 칸을 비워
    // 아래위 행과 왼쪽(메인) 칸 폭이 흔들리지 않게 맞춘다(책자와 동일한 규칙).
    const branchHtml = item.branchGameKey
      ? `
        <div class="course-row-arrow">
          <span class="course-arrow-glyph" aria-hidden="true">→</span>
          <span class="course-arrow-label">심화</span>
        </div>
        <div class="course-row-branch">
          ${_courseItemCardHtml(item.branchGameKey, item.branchNote, { branch: true })}
        </div>
      `
      : `
        <div class="course-row-arrow"></div>
        <div class="course-row-branch"></div>
      `;

    return `
      <div class="${rowClass}">
        <div class="course-row-split">
          <div class="course-row-main">${mainHtml}</div>
          ${branchHtml}
        </div>
      </div>
    `;
  }).join('') + '<span class="course-start-connector" aria-hidden="true" hidden></span>';

  // 화살표는 실제 렌더된 카드 위치를 재서 꽂는다 — 다음 프레임까지 기다려
  // innerHTML 반영 후 레이아웃이 끝난 값을 잡는다.
  requestAnimationFrame(positionCourseFlowArrows);
}

// 심화 유무로 카드 높이가 달라도 항상 "이 카드 바닥 ~ 다음 카드 위쪽"의
// 정중앙에 ↓를 꽂는다. CSS만으로 세 번 시도해도 안 맞았던 문제라
// 실측(getBoundingClientRect) 기반으로 전환(2026-08).
function positionCourseFlowArrows(){
  const listEl = document.getElementById('courseList');
  if(!listEl) return;

  listEl.querySelectorAll('.course-flow-arrow').forEach(el => el.remove());

  const listRect = listEl.getBoundingClientRect();
  const connector = listEl.querySelector('.course-start-connector');
  const firstBadge = listEl.querySelector('.course-row-main .course-item-badge');
  const changeButton = document.getElementById('courseChangeButton');
  if (connector && firstBadge && changeButton) {
    const badge = firstBadge.getBoundingClientRect();
    const button = changeButton.getBoundingClientRect();
    const endX = badge.left + badge.width / 2;
    const startX = Math.max(button.left + 12, Math.min(button.right - 12, endX));
    const dx = endX - startX;
    const dy = badge.top - button.bottom;
    connector.hidden = !badge.width || !button.width || dy <= 0;
    if (!connector.hidden) {
      connector.style.left = `${startX - listRect.left}px`;
      connector.style.top = `${button.bottom - listRect.top}px`;
      connector.style.height = `${Math.hypot(dx, dy)}px`;
      connector.style.transform = `rotate(${-Math.atan2(dx, dy)}rad)`;
    }
  }
  const hasNextRows = Array.from(listEl.querySelectorAll('.course-row--has-next'));

  hasNextRows.forEach(row => {
    const mainCard = row.querySelector('.course-row-main .course-item-card');
    if(!mainCard) return;

    let nextRow = row.nextElementSibling;
    while(nextRow && !nextRow.classList.contains('course-row')) nextRow = nextRow.nextElementSibling;
    if(!nextRow) return;

    const nextCard =
      nextRow.querySelector('.course-row-main .course-item-card') ||
      nextRow.querySelector('.course-item-card');
    if(!nextCard) return;

    const mainRect = mainCard.getBoundingClientRect();
    const nextRect = nextCard.getBoundingClientRect();

    const midY = (mainRect.bottom + nextRect.top) / 2;
    const centerX = mainRect.left + mainRect.width / 2;

    const arrow = document.createElement('div');
    arrow.className = 'course-flow-arrow';
    arrow.style.top = (midY - listRect.top) + 'px';
    arrow.style.left = (centerX - listRect.left) + 'px';
    arrow.innerHTML = '<span class="course-flow-arrow-glyph" aria-hidden="true">↓</span>';
    listEl.appendChild(arrow);
  });
}

window.addEventListener('resize', () => {
  if(_selectedCourseId) positionCourseFlowArrows();
});

const courseChipGrid = document.getElementById('courseChipGrid');
const courseChangeButton = document.getElementById('courseChangeButton');
const courseCaption = document.getElementById('courseChipCaption');

function renderCourseChips(){
  if(!courseChipGrid || !window.BOOKLET_COURSES) return;
  courseChipGrid.innerHTML = window.BOOKLET_COURSES
    .map(c => `<button class="course-chip" type="button" data-course="${c.id}">${c.name}</button>`)
    .join('');
}

function selectCourse(courseId){
  const course = window.BOOKLET_COURSES?.find(c => c.id === courseId);
  if(!course) return;

  _selectedCourseId = courseId;
  coursePickerRow.hidden = false;
  document.getElementById('courseChangeName').textContent = course.name;
  courseChipGrid.hidden = true;
  courseCaption.hidden = true;
  positionRecommendTabArrow();
  courseChangeButton.focus({ preventScroll: true });

  renderCourseList(course);
  window.CottageDB?.trackEvent('home_recommend_course_select', { course: courseId });
}

if(courseChipGrid){
  courseChipGrid.addEventListener('click', (event)=>{
    const chip = event.target.closest('[data-course]');
    if(!chip) return;
    selectCourse(chip.dataset.course);
  });
}

const courseListEl = document.getElementById('courseList');
if(courseChangeButton){
  courseChangeButton.addEventListener('click', () => {
    const selectedChip = courseChipGrid.querySelector(`[data-course="${_selectedCourseId}"]`);
    _selectedCourseId = null;
    coursePickerRow.hidden = true;
    courseChipGrid.hidden = false;
    courseCaption.hidden = false;
    positionRecommendTabArrow();
    courseListEl.replaceChildren();
    selectedChip?.focus({ preventScroll: true });
  });
}

if(courseListEl){
  courseListEl.addEventListener('click', (event)=>{
    const card = event.target.closest('[data-game]');
    if(!card) return;
    const gameKey = card.dataset.game;
    window.CottageDB?.trackEvent('home_recommend_course_game_click', {
      game_id: gameKey,
      course: _selectedCourseId,
    });
    const gameKeys = [...new Set(Array.from(courseListEl.querySelectorAll('[data-game]'), item => item.dataset.game))];
    openGameSheet(gameKey, false, null, false, { gameKeys });
  });
}

renderCourseChips();


/* =========================
   # OPEN / CLOSE MODAL
========================= */

function openRecommendModal(){
  if(!recommendModal){
    return;
  }

  _recommendStartFired = false; // 모달 열 때마다 다음 선택 1회를 다시 추적
  _recommendCompleteFired = false; // 모달 열 때마다 다음 결과 표시 1회를 다시 추적

  // playerSubRow/playerMainRow 상태 보존 — 모달 재열기 시 초기화 방지
  const _subD  = playerSubRow  ? playerSubRow.style.display  : null;
  const _mainD = playerMainRow ? playerMainRow.style.display : null;

  recommendModal.classList.add('is-active');
  if (!recommendModal._activeViewToken) recommendModal._activeViewToken = window.pushActiveView?.(window.COTTAGE_ACTIVE_VIEWS?.['recommend-condition']?.key);

  recommendModal.setAttribute(
    'aria-hidden',
    'false'
  );

  // 상태 복원 (다른 코드가 중간에 덮어썼을 경우 대비)
  if(playerSubRow  && _subD  !== null) playerSubRow.style.display  = _subD;
  if(playerMainRow && _mainD !== null) playerMainRow.style.display = _mainD;
}

function closeRecommendModal(){
  if(!recommendModal){
    return;
  }

  recommendModal.classList.remove('is-active');
  window.popActiveView?.(recommendModal._activeViewToken);
  recommendModal._activeViewToken = null;

  recommendModal.setAttribute(
    'aria-hidden',
    'true'
  );
}


/* =========================
   # UPDATE RECOMMEND FILTER TEXT
========================= */

function renderInlineOption(type, value, label, selectedValue){
  const isNoneOption = value === "";
  const isSelected = value === selectedValue;

  return `
    <button
      class="recommend-inline-option ${isNoneOption ? "is-none-option" : ""} ${isSelected ? "is-selected" : ""}"
      type="button"
      data-inline-type="${type}"
      data-inline-value="${value}"
    >
      ${label}
    </button>
  `;
}

let _recommendStartFired = false;
function _fireRecommendStart() {
  if (_recommendStartFired) return;
  _recommendStartFired = true;
  window.CottageDB?.trackEvent('recommend_start');
}

let _recommendCompleteFired = false;
function _fireRecommendComplete() {
  if (_recommendCompleteFired) return;
  _recommendCompleteFired = true;
  window.CottageDB?.trackEvent('recommend_complete');
}

const recommendState = {
  players: "",
  level: "",
  mood: "",
  weightCap: true
};

const playerTextMap = {
  "1": "1인",
  "2": "2인",
  "3": "3인",
  "4": "4인",
  "group": "단체",
  "5": "5인",
  "6": "6인",
  "7": "7인",
  "8": "8인",
  "9+": "9인+"
};

const levelTextMap = {
  kids: "😊 아이도 할 수 있어요",
  beginner: "🌱 입문 추천",
  light: "🏡 라이트·패밀리",
  heavy: "🧠 헤비·매니아",
  hardcore: "😈 하드코어"
};

const moodTextMap = {
  talk:   "💬 말·이야기 게임",
  luck:   "🍀 운 게임",
  guess:  "🎯 맞추기·추론",
  bluff:  "🃏 속이기·심리전",
  active: "⚡ 몸·반응속도",
  dice:   "🎲 가벼운 주사위게임",
  card:   "🎴 가벼운 카드게임",
  brain:  "🧠 전략·두뇌",
  coop:   "🤝 협력 게임",
  team:   "⚔️ 팀 대항전"
};

const levelShortMap = {
  kids: "아이도 가능", beginner: "입문 추천", light: "라이트·패밀리", heavy: "헤비·매니아", hardcore: "하드코어"
};
const moodShortMap = {
  talk: "말·이야기", luck: "운", guess: "추론", bluff: "심리전",
  active: "몸·반응속도", dice: "주사위", card: "카드", brain: "전략", coop: "협력", team: "팀 대항전",
  murder: "머더미스터리"
};

function setRecommendOpenFilter(group = '') {
  recommendFilterButtons.querySelectorAll('.recommend-step').forEach(step => {
    const open = step.dataset.filterGroup === group;
    step.classList.toggle('is-open', open);
    step.querySelector('[data-toggle-filter]').setAttribute('aria-expanded', String(open));
  });
  recommendFilterOptions.querySelectorAll('[data-options-group]').forEach(options => {
    options.hidden = options.dataset.optionsGroup !== group;
  });
  recommendDifficultyTools.hidden = group !== 'level';
  recommendFilterDropdown.hidden = !group;
  recommendFilterDropdown.scrollTop = 0;
}

function syncRecommendDifficultyValue() {
  const { players, level } = recommendState;
  recommendFilterButtons.querySelector('#recommendLevelValue').textContent =
    levelShortMap[level] || (isRecommendWeightCapApplied(players, level) ? '헤비·하드코어 제외' : '');
}

function updateRecommendFilterText(openGroup = ''){
  if(!recommendFilterButtons){
    return;
  }

  const playerValue = recommendState.players;
  const levelValue = recommendState.level;
  const moodValue = recommendState.mood;

  recommendFilterButtons.innerHTML = `
      <div class="recommend-steps-row">
        <div class="recommend-step" data-filter-group="players">
          <button class="recommend-step-head${playerValue ? ' is-selected' : ''}" type="button" data-toggle-filter="players" aria-controls="recommendPlayers">
            인원 ▾
            <small class="recommend-filter-value">${playerTextMap[playerValue] || ''}</small>
          </button>
        </div>
        <div class="recommend-step" data-filter-group="level">
          <button class="recommend-step-head${levelValue ? ' is-selected' : ''}" type="button" data-toggle-filter="level" aria-controls="recommendLevel recommendDifficultyTools">
            난이도 ▾
            <small class="recommend-filter-value" id="recommendLevelValue"></small>
          </button>
        </div>
        <div class="recommend-step" data-filter-group="mood">
          <button class="recommend-step-head${moodValue ? ' is-selected' : ''}" type="button" data-toggle-filter="mood" aria-controls="recommendMood">
            게임방식 ▾
            <small class="recommend-filter-value">${moodShortMap[moodValue] || ''}</small>
          </button>
        </div>
      </div>
  `;

  recommendFilterOptions.innerHTML = `
      <div class="recommend-options-area" id="recommendPlayers" data-options-group="players">
        ${ ['group','5','6','7','8','9+'].includes(playerValue)
          ? `${renderInlineOption("players", "", "← 뒤로", playerValue)}
             ${renderInlineOption("players","5","5인",playerValue)}
             ${renderInlineOption("players","6","6인",playerValue)}
             ${renderInlineOption("players","7","7인",playerValue)}
             ${renderInlineOption("players","8","8인",playerValue)}
             ${renderInlineOption("players","9+","9인+",playerValue)}`
          : `${playerValue !== "2" ? renderInlineOption("players", "2", "2인", playerValue) : ""}
             ${playerValue !== "3" ? renderInlineOption("players", "3", "3인", playerValue) : ""}
             ${playerValue !== "4" ? renderInlineOption("players", "4", "4인", playerValue) : ""}
             ${playerValue !== "group" ? renderInlineOption("players", "group", "단체", playerValue) : ""}
             ${playerValue !== "1" ? renderInlineOption("players", "1", "1인", playerValue) : ""}
             ${renderInlineOption("players", "", "상관없음", playerValue)}` }
      </div>

      <div class="recommend-options-area" id="recommendLevel" data-options-group="level">
        ${levelValue !== "kids"     ? renderInlineOption("level", "kids",     "아이도 가능",  levelValue) : ""}
        ${levelValue !== "beginner" ? renderInlineOption("level", "beginner", "입문 추천",    levelValue) : ""}
        ${levelValue !== "light"    ? renderInlineOption("level", "light",    "라이트·패밀리",levelValue) : ""}
        ${levelValue !== "heavy"    ? renderInlineOption("level", "heavy",    "헤비·매니아",  levelValue) : ""}
        ${levelValue !== "hardcore" ? renderInlineOption("level", "hardcore", "하드코어",     levelValue) : ""}
        ${renderInlineOption("level", "", "상관없음", levelValue)}
      </div>

      <div class="recommend-options-area" id="recommendMood" data-options-group="mood">
        ${moodValue !== "talk"   ? renderInlineOption("mood", "talk",   "💬 말·이야기 게임",    moodValue) : ""}
        ${moodValue !== "luck"   ? renderInlineOption("mood", "luck",   "🍀 운 게임",            moodValue) : ""}
        ${moodValue !== "guess"  ? renderInlineOption("mood", "guess",  "🎯 맞추기·추론",       moodValue) : ""}
        ${moodValue !== "bluff"  ? renderInlineOption("mood", "bluff",  "🃏 속이기·심리전",     moodValue) : ""}
        ${moodValue !== "active" ? renderInlineOption("mood", "active", "⚡ 몸·반응속도",       moodValue) : ""}
        ${moodValue !== "dice"   ? renderInlineOption("mood", "dice",   "🎲 가벼운 주사위게임", moodValue) : ""}
        ${moodValue !== "card"   ? renderInlineOption("mood", "card",   "🎴 가벼운 카드게임",   moodValue) : ""}
        ${moodValue !== "brain"  ? renderInlineOption("mood", "brain",  "🧠 전략·두뇌",         moodValue) : ""}
        ${moodValue !== "coop"   ? renderInlineOption("mood", "coop",   "🤝 협력 게임",         moodValue) : ""}
        ${moodValue !== "team"   ? renderInlineOption("mood", "team",   "⚔️ 팀 대항전",         moodValue) : ""}
        ${renderInlineOption("mood", "", "상관없어요", moodValue)}
      </div>
  `;
  syncRecommendDifficultyValue();
  setRecommendOpenFilter(openGroup);
}

if(recommendFilter){
  recommendFilter.addEventListener(
    'click',
    (event)=>{
      // 헤더 토글 버튼
      const toggleButton =
        event.target.closest('[data-toggle-filter]');

      if(toggleButton){
        const wasOpen = toggleButton.getAttribute('aria-expanded') === 'true';
        setRecommendOpenFilter(wasOpen ? '' : toggleButton.dataset.toggleFilter);
        return;
      }

      const weightCapBtn = event.target.closest('[data-action="toggle-weight-cap"]');
      if (weightCapBtn) {
        const enabled = !recommendState.weightCap;
        recommendState.weightCap = enabled;
        weightCapBtn.setAttribute('aria-pressed', String(enabled));
        weightCapBtn.classList.toggle('is-on', enabled);
        weightCapBtn.classList.toggle('is-off', !enabled);
        syncRecommendDifficultyValue();
        renderGameCards();
        return;
      }

      const optionButton =
        event.target.closest('[data-inline-type]');

      if(!optionButton){ return; }

      const type  = optionButton.dataset.inlineType;
      const value = optionButton.dataset.inlineValue || "";

      const wasGroupMode = ['group','5','6','7','8','9+'].includes(recommendState.players);
      const keepPlayersOpen = type === 'players' && (value === 'group' || (!value && wasGroupMode));
      recommendState[type] = value;
      updateRecommendFilterText(keepPlayersOpen ? 'players' : '');
      recommendFilterButtons.querySelector(`[data-toggle-filter="${type}"]`).focus({ preventScroll: true });
      renderGameCards();
    }
  );
  recommendFilter.addEventListener('keydown', event => {
    const expanded = recommendFilterButtons.querySelector('[aria-expanded="true"]');
    if (event.key !== 'Escape' || !expanded) return;
    event.stopPropagation();
    setRecommendOpenFilter();
    expanded.focus({ preventScroll: true });
  });
  document.addEventListener('click', event => {
    if (!recommendFilterDropdown.hidden && !event.composedPath().includes(recommendFilter)) {
      setRecommendOpenFilter();
    }
  });
}


/* =========================
   # SHOW RECOMMEND RESULTS
========================= */

function setRecommendMenuActive(active){
  const filterOn = document.querySelector('#recTabRow [data-rec-tab="filter"].is-active');
  const link = document.querySelector(filterOn ? '#openRecommendFilterMenu' : '#openRecommendMenu');
  const other = document.querySelector(filterOn ? '#openRecommendMenu' : '#openRecommendFilterMenu');
  other?.classList.remove('is-current');
  if(!link) return;
  if(active){
    link.classList.add('is-current');
    const group = link.closest('.menu-group');
    if(group) group.classList.add('is-open');
  } else {
    link.classList.remove('is-current');
  }
}

function showRecommendResults(){
  updateRecommendFilterText();
  renderGameCards();
  closeRecommendModal();
  setRecommendMenuActive(true);

  if(recommendSection){
    recommendSection.classList.remove('is-hidden');
    scrollToHomeSection(recommendSection);
  }
}


/* =========================
   # BACK TO HERO
========================= */

function backToHero(){
  setRecommendMenuActive(false);

  const recommendWasOpen =
    recommendSection && !recommendSection.classList.contains('is-hidden');

  if(recommendSection){
    recommendSection.classList.add('is-hidden');
  }

  if(!recommendWasOpen && window.scrollY <= 2){
    return;
  }

  if(heroSection){
    window.scrollTo({
      top: 0,
      behavior: 'smooth',
    });
  }
}


/* =========================
   # EVENT LISTENERS
========================= */

if(openRecommendModalButton){
  openRecommendModalButton.addEventListener('click', () => {
    window.CottageDB?.trackEvent('home_recommend_main_click');
    openRecommendSectionOnTab('course');
  });
}

if(openRecommendMenuButton){
  openRecommendMenuButton.addEventListener(
    'click',
    (event)=>{
      event.preventDefault();
      openRecommendSectionOnTab('course');
    }
  );
}

if(openRecommendFilterMenuButton){
  openRecommendFilterMenuButton.addEventListener('click', (event)=>{
    event.preventDefault();
    openRecommendSectionOnTab('filter');
  });
}

if(changeRecommendConditionButton){
  changeRecommendConditionButton.addEventListener(
    'click',
    openRecommendModal
  );
}

if(closeRecommendModalButton){
  closeRecommendModalButton.addEventListener(
    'click',
    closeRecommendModal
  );
}

if(closeRecommendModalDim){
  closeRecommendModalDim.addEventListener(
    'click',
    closeRecommendModal
  );
}

if(closeRecommendOverlayButton){
  closeRecommendOverlayButton.addEventListener(
    'click',
    closeRecommendOverlay
  );
}

if(applyRecommendConditionButton){
  applyRecommendConditionButton.addEventListener('click', () => {
    window.CottageDB?.trackEvent('recommend_run');
    showRecommendResults();
  });
}

if(backToHeroButton){
  backToHeroButton.addEventListener(
    'click',
    backToHero
  );
}



if(goHomeTitle){
  goHomeTitle.addEventListener(
    'click',
    (event)=>{
      event.preventDefault();
      backToHero();
    }
  );
}

if(goHomeLogo){
  goHomeLogo.addEventListener(
    'click',
    (event)=>{
      event.preventDefault();
      backToHero();
    }
  );
}


/* =========================
   # MODAL SCROLL RESET
========================= */

function forceResetModalScroll(){
  const modal =
    document.querySelector('.recommend-modal');

  const modalPanel =
    document.querySelector('.recommend-modal-panel');

  const modalBody =
    document.querySelector('.recommend-modal-body');

  if(modal){
    modal.scrollTop = 0;
  }

  if(modalPanel){
    modalPanel.scrollTop = 0;
  }

  if(modalBody){
    modalBody.scrollTop = 0;
  }
}

document.addEventListener(
  'click',
  (event)=>{
    const clickedOpenButton =
      event.target.closest(
        '#openRecommendModal, #openRecommendMenu, #changeRecommendCondition'
      );

    if(!clickedOpenButton){
      return;
    }

    setTimeout(()=>{
      forceResetModalScroll();
    }, 30);
  }
);


/* =========================
   # INIT
========================= */

if(document.getElementById("gameScroll")){
  updateRecommendFilterText();
  renderGameCards();
}

// ── 인원 선택 ─────────────────────────────────────────────
const playerMainRow = document.getElementById('playerMainRow');
const playerSubRow  = document.getElementById('playerSubRow');

function showGroupSub() {
  if(playerMainRow) playerMainRow.style.display = 'none';
  if(playerSubRow)  playerSubRow.style.display  = '';
  if(playerSubRow)  playerSubRow.querySelectorAll('.modal-option--sub').forEach(b => b.classList.remove('is-selected'));
}

function showGroupMain() {
  if(playerMainRow) playerMainRow.style.display = '';
  if(playerSubRow)  playerSubRow.style.display  = 'none';
  recommendState.players = "";
  document.querySelectorAll('[data-players]').forEach(b => b.classList.remove('is-selected'));
}

if(playerMainRow){
  playerMainRow.querySelectorAll('[data-players]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      document.querySelectorAll('[data-players]').forEach(b => b.classList.remove('is-selected'));
      btn.classList.add('is-selected');
      if(btn.dataset.players === 'group'){
        e.stopPropagation(); // 단체 클릭 시 버블링 차단 → 드롭다운 닫힘 방지
        showGroupSub();
      } else {
        recommendState.players = btn.dataset.players || "";
        _fireRecommendStart();
      }
    });
  });
}

if(playerSubRow){
  playerSubRow.querySelectorAll('.modal-option--sub').forEach(btn => {
    btn.addEventListener('click', () => {
      playerSubRow.querySelectorAll('.modal-option--sub').forEach(b => b.classList.remove('is-selected'));
      btn.classList.add('is-selected');
      recommendState.players = btn.dataset.players || "";
      _fireRecommendStart();
      showRecommendResults(); // 서브버튼 선택 → 필터 적용 + 드롭다운 닫힘
    });
  });
}

const groupBackBtn = document.getElementById('groupBackBtn');
if(groupBackBtn){
  groupBackBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    showGroupMain();
  });
}

const playerOptions = document.querySelectorAll('[data-players]');

const levelOptions =
  document.querySelectorAll('[data-level]');

const moodOptions =
  document.querySelectorAll('[data-mood]');

levelOptions.forEach(option=>{
  option.addEventListener(
    'click',
    ()=>{
      levelOptions.forEach(btn=>{
        btn.classList.remove('is-selected');
      });

      option.classList.add('is-selected');
      _fireRecommendStart();
    }
  );
});

moodOptions.forEach(option=>{
  option.addEventListener(
    'click',
    ()=>{
      moodOptions.forEach(btn=>{
        btn.classList.remove('is-selected');
      });

      option.classList.add('is-selected');
      _fireRecommendStart();
    }
  );
});

const recommendTitle =
  document.getElementById("recommendTitle");

if (recommendTitle && recommendSection) {

  recommendTitle.addEventListener("click", () => scrollToHomeSection(recommendSection));

}

function toDateStr(d) {
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}

const heroStatsReady = (async function initHeroStats() {
  const recEl = document.getElementById("heroRecommendCount");
  const playEl = document.getElementById("heroPlayCount");
  try {
    if (!recEl && !playEl) return;
    const events = await window.CottageDB?.getEventCounts(
      ['recommend_complete', 'record_complete'], 1
    );
    if (!events) return;
    // created_at은 UTC ISO 문자열이라 KST(+9h)로 변환 후 날짜 비교.
    // (그냥 slice(0,10)하면 KST 00~09시 이벤트가 UTC 기준 전날로 잘려 오늘 집계에서 누락됨)
    const kstDateStr = ts => {
      const t = ts ? new Date(ts).getTime() : NaN;
      return Number.isNaN(t) ? '' : new Date(t + 9 * 3600000).toISOString().slice(0, 10);
    };
    const todayKst = kstDateStr(Date.now());
    const recCount = events.filter(e =>
      e.event_type === 'recommend_complete' && kstDateStr(e.created_at) === todayKst
    ).length;
    const playCount = events.filter(e =>
      e.event_type === 'record_complete' && kstDateStr(e.created_at) === todayKst
    ).length;
    if (recEl) {
      recEl.textContent = recCount > 0
        ? `오늘 ${recCount}번의 추천게임이 완료됐어요. 🎲`
        : '';
    }
    if (playEl) {
      playEl.textContent = playCount > 0
        ? `오늘 ${playCount}개의 플레이기록이 작성됐어요. 📝`
        : '';
    }
  } catch (err) {
    console.error('[히어로 오늘 통계]', err);
  }
})();

// 추천 링크의 첫 위치는 통계 조회와 별도로 맞춘다.
const recommendHash = new URLSearchParams(location.hash.slice(1));
// #recommend(QR·기존 링크)는 입문 코스, #recommend=filter(메뉴 「인원으로 찾기」)는 인원 탭으로 연다.
if (recommendSection && (location.hash === '#recommend' || recommendHash.has('recommend'))) {
  openRecommendSectionOnTab(recommendHash.get('recommend') === 'filter' ? 'filter' : 'course', 'instant');
  // 인원 탭은 게임 목록이 늦게 채워져 처음엔 섹션을 위로 끝까지 올릴 만큼 문서가 길지 않다.
  // 페이지 로드가 끝나면 한 번 더 맞춘다.
  window.addEventListener('load', () => recommendSection.scrollIntoView({ block: 'start', behavior: 'instant' }), { once: true });
}


/* =========================
   # HERO RECORD BUTTON
========================= */

(function initHeroRecordBtn() {
  const btn = document.getElementById('heroRecordBtn');
  if (!btn) return;
  btn.addEventListener('click', () => {
    window.CottageDB?.trackEvent('home_record_main_click');
    scrollToHomeSection(document.getElementById('recent-play'));
  });
})();


/* =========================
   # RECENT PLAY SECTION
========================= */

let recentPlayLoad = 0;

async function initRecentPlay() {
  const body = document.getElementById('recentPlayBody');
  if (!body) return;
  const load = ++recentPlayLoad;

  function rpGameName(id) {
    if (!id) return '알 수 없는 게임';
    if (window.COTTAGE_GAMES) {
      const g = window.COTTAGE_GAMES.find(g => String(g.bggId) === String(id) || g.id === id);
      if (g) return g.display || g.titleKo || g.titleEn || String(id);
    }
    return String(id);
  }

  function rpDate(played_at, created_at) {
    // 표시 날짜도 정렬과 같은 기준을 쓴다 — 어긋나면 "최신"으로 뽑힌 행에 다른 날짜가 찍힌다.
    const iso = window.CottageDB?.playRecordSortDate?.({ played_at, created_at })
      ?? (played_at || (created_at || '').slice(0, 10));
    return window.formatPlayDateLabel(iso);
  }

  try {
    const [records, profiles] = await Promise.all([
      window.CottageDB?.getAllPlayRecordsForHub(50),
      window.CottageDB?.getAllProfiles?.() || Promise.resolve([]),
    ]);
    if (load !== recentPlayLoad) return;
    if (!records || records.length === 0) {
      body.innerHTML = '<p class="rp-empty">아직 기록된 플레이가 없어요.</p>';
      refreshRecentPlayNavigation();
      return;
    }

    // 기록 본문 후기뿐 아니라 나중에 그 기록에 매인 게임평도 후보 판정에 포함한다.
    // 후보를 고른 뒤 한 건만 조회하면 "사진 기록 → 사후 게임평 첨부" 순서가 누락된다.
    const allLinkedComments = await window.CottageDB?.getRecordComments?.(records.map(rec => rec.id)) || [];
    if (load !== recentPlayLoad) return;
    const linkedCommentsByRecord = new Map();
    for (const comment of allLinkedComments) {
      if (!comment.record_id || !comment.comment_text?.trim()) continue;
      const key = String(comment.record_id);
      if (!linkedCommentsByRecord.has(key)) linkedCommentsByRecord.set(key, []);
      linkedCommentsByRecord.get(key).push(comment);
    }
    const hasReview = rec => !!rec.review_text?.trim() || linkedCommentsByRecord.has(String(rec.id));
    const recentRecords = records.filter(rec => hasReview(rec) && rec.photo_url?.trim()).slice(0, 10);
    if (recentRecords.length === 0) recentRecords.push(records[0]);

    // 참여자 이름 → user_id 해석용 맵 (전체 프로필 기준 + 기록에서 보강).
    // ⚠️ profiles엔 id 컬럼이 없고 kakao 키는 user_id — game-reviews의 p.id 프로필맵은 빈 맵이었음.
    const profileNickMap = buildPlayParticipantNickMap(profiles);
    const _nickUser = buildPlayParticipantNickMap(profiles, records);
    const esc = window.escH;
    const _me = window.getKakaoUser?.();
    const reviewUserId = String(_me?.id || '');
    const keepDrafts = body.dataset.reviewUserId === reviewUserId;
    body.dataset.reviewUserId = reviewUserId;
    const isOwner = window.isOwner?.() || false;
    const center = body.getBoundingClientRect().left + body.clientWidth / 2;
    const visibleCard = [...body.children].find(card => card.getBoundingClientRect().right > center);
    const visibleRecordId = visibleCard?.querySelector('.pr-rec-row')?.dataset.id;
    const activeElement = body.contains(document.activeElement) ? document.activeElement : null;
    const activeAction = activeElement?.closest('.record-review-action');
    const openForms = keepDrafts ? [...body.querySelectorAll('.record-review-form')] : [];
    const drafts = new Map(openForms.map(form => {
      const action = form.parentElement;
      return [action.dataset.recordId, action];
    }));

    body.innerHTML = recentRecords.map(r => {
      const name = rpGameName(r.game_id);
      const date = rpDate(r.played_at, r.created_at);
      const catalogKey = window.getGameKeyById(r.game_id);
      const thumb = window.gameData?.[catalogKey]?.images?.thumbnail;
      const gameAction = r.game_id ? `type="button" data-record-game-info="${esc(r.game_id)}" aria-haspopup="dialog"` : '';
      const linkedComments = linkedCommentsByRecord.get(String(r.id)) || [];
      // 이 기록이 내 것(또는 오너)인지 — 사진 삭제 권한
      const _canManagePhoto = !!(_me && ((r.user_id && String(r.user_id) === String(_me.id)) || (!r.user_id && r.nickname && r.nickname === (_me.nickname || _me.kakaoNickname)))) || isOwner;

      const thumbImage = thumb ? `<img class="pr-rec-thumb" src="${esc(thumb)}" alt="" loading="lazy" onerror="this.style.display='none'">` : '';
      const thumbHtml = thumbImage && gameAction
        ? `<button class="record-game-thumb-link" ${gameAction} aria-label="${esc(name)} 게임 정보 열기">${thumbImage}</button>`
        : thumbImage;
      const titleHtml = gameAction
        ? `<button class="pr-rec-game-link" ${gameAction}>${esc(name)}</button>`
        : esc(name);

      const countTag = r.player_count
        ? `<span class="pr-rec-tag pr-tag-count"><span class="pr-tag-icon">👥</span> ${r.player_count}명</span>`
        : '';
      const nameTags = window.buildPlayPeopleHtml?.(r, { esc, interactiveNames: _nickUser }) || '';
      const playerHtml = (countTag || nameTags)
        ? `<div class="pr-player-header">${countTag}${nameTags}</div>`
        : '';

      const timeParts = [
        r.play_time_min ? `<span class="play-record-meta-time">${r.play_time_min}분</span>` : '',
        esc(window.formatPlayScore?.(r.score_note)),
      ].filter(Boolean);
      const metaHtml = timeParts.length
        ? `<div class="pr-rec-meta"><span class="pr-rec-dateline play-record-meta-muted">${timeParts.join(' · ')}</span></div>`
        : '';

      const reviewHtml = window.buildPlayRecordReviewHtml(r);
      const linkedHtml = linkedComments.map(c =>
        window.buildPlayRecordReviewHtml(c, { recordId: r.id })
      ).join('');
      const reviewAction = buildRecordReviewAction(r, linkedComments, _me, profileNickMap);

      return `
        <div class="rp-rich-card" data-record-id="${esc(r.id)}">
          <div class="rp-rich-date">${date}</div>
          <div class="pr-rec-row pr-rec-row--game" data-record-preview data-id="${esc(r.id)}" data-record="${esc(JSON.stringify({ gameId: r.game_id || '', mine: _canManagePhoto }))}">
            <button type="button" data-open-play-record aria-haspopup="dialog" aria-label="${esc(name)}의 ${esc(date)} 기록 더보기"></button>
            <div class="pr-rec-row-top">
              ${thumbHtml}
              <div class="pr-rec-main">
                <span class="pr-rec-game">${titleHtml}</span>
                ${playerHtml}
                ${metaHtml}
              </div>
            </div>
            ${window.buildPlayRecordDetailsHtml(r, reviewHtml + linkedHtml + reviewAction)}
          </div>
        </div>`;
    }).join('');
    let restoreFocus;
    body.querySelectorAll('.record-review-action').forEach(action => {
      const draft = drafts.get(action.dataset.recordId);
      if (draft) {
        draft.querySelector('.record-review-open').textContent = action.querySelector('.record-review-open').textContent;
        action.replaceWith(draft);
      }
      if (activeAction?.dataset.recordId === action.dataset.recordId) {
        restoreFocus = draft ? activeElement : action.querySelector('.record-review-open');
      }
    });
    refreshRecentPlayNavigation(visibleRecordId);
    restoreFocus?.focus({ preventScroll: true });

    // 참여자 이름 → 해당 회원 읽기전용 보드 (기록에서 user_id가 해석되는 이름만 클릭 가능)
    window.bindPlayRecordPeople?.(body, _nickUser);

    // 사진 → 라이트박스 (공용 openRecordLightbox — wrap[data-urls] + row[data-record] 사용)
    body.querySelectorAll('.pr-rec-photo').forEach(img => {
      img.addEventListener('click', e => {
        e.stopPropagation();
        const wrap = img.closest('.pr-rec-photo-wrap');
        const row = img.closest('.pr-rec-row');
        try { window.openRecordLightbox?.(wrap, row, Number(img.dataset.idx || 0), { gameInfo: true }); } catch (err) { console.error('[openRecordLightbox]', err); }
      });
    });
    body.querySelectorAll('.pr-rec-photo-more').forEach(el => {
      el.addEventListener('click', e => {
        e.stopPropagation();
        const wrap = el.closest('.pr-rec-photo-wrap');
        wrap.querySelectorAll('.sheet-photo-hidden').forEach(item => item.classList.remove('sheet-photo-hidden'));
        el.remove();
      });
    });

    // 리뷰어 닉네임 → 프로필 (기존)
    body.querySelectorAll('.pr-rec-reviewer[data-user-id]').forEach(span => {
      span.style.cursor = 'pointer';
      span.addEventListener('click', e => {
        e.stopPropagation();
        window.openOtherProfileSheet?.(span.dataset.userId);
      });
    });
    void window.CottageAchievements?.hydrateIdentityIcons?.(body);
  } catch (err) {
    if (load !== recentPlayLoad) return;
    console.error('[홈 최근기록 패널]', err);
    body.innerHTML = '<p class="rp-empty">불러오기 실패</p>';
    refreshRecentPlayNavigation();
  }
}
const refreshRecentPlayNavigation = (() => {
  const body = document.getElementById('recentPlayBody');
  const controls = document.getElementById('recentPlayControls');
  const prev = document.getElementById('recentPlayPrev');
  const next = document.getElementById('recentPlayNext');
  if (!body || !controls || !prev || !next) return () => {};

  // 화면에 걸친 카드 중 가장 높은 카드에 높이를 맞춘다 — 멈춰 있을 때는 현재 카드 높이만 쓴다.
  const cardResize = new ResizeObserver(() => fitHeight());
  // 미끄러지는 중에는 scrollLeft가 이미 목표 카드에 있고 transform으로 보이는 위치를 옮긴다.
  // 그동안의 높이 계산은 화면에 보이는 위치(glideLeft)를 기준으로 한다.
  let glideLeft = null;
  function fitHeight() {
    const left = glideLeft ?? body.scrollLeft;
    const right = left + body.clientWidth;
    const first = body.firstElementChild;
    let height = 0;
    for (const card of body.children) {
      const start = card.offsetLeft - (first?.offsetLeft || 0);
      if (start + card.offsetWidth > left + 1 && start < right - 1) height = Math.max(height, card.offsetHeight);
    }
    body.style.height = height ? `${height}px` : '';
    if (body.scrollTop) body.scrollTop = 0;
  }

  // 한 번 밀면 바로 옆 카드까지만 넘긴다. 브라우저 관성 스크롤을 쓴 뒤 위치를 되돌리던 방식은
  // 휴대폰에서 여러 장을 지나쳤다가 옆 카드로 돌아와 멈췄다(2026-12-12 사용자 확인).
  // 보정을 지우고 scroll-snap-stop: always만 둬도 지나쳤다. 그래서 가로로 끄는 터치는
  // touchmove를 취소해 브라우저 스크롤을 막고 여기서 손가락을 따라 움직인 뒤, 놓으면 시작
  // 카드의 앞뒤 한 장 안에서 목표 카드로 이동한다. CSS touch-action: pan-y로 막으면 카드 안
  // 이름 탭의 click이 가끔 사라져(테스트 실측) 쓰지 않는다.
  function cardStep() {
    const [first, second] = body.children;
    return second ? second.offsetLeft - first.offsetLeft : 0;
  }
  let drag = null;
  let suppressClick = false;
  let glideFrame = 0;
  function setGlideOffset(offset) {
    for (const card of body.children) card.style.transform = offset ? `translate3d(${offset}px,0,0)` : '';
  }
  // 미끄러지던 카드를 잡으면 보이던 자리를 실제 스크롤 위치로 옮기고 transform을 지운다.
  function stopGlide() {
    if (!glideFrame) return false;
    cancelAnimationFrame(glideFrame);
    glideFrame = 0;
    const visible = glideLeft;
    glideLeft = null;
    setGlideOffset(0);
    if (visible != null) body.scrollLeft = visible;
    return true;
  }
  // 손을 뗀 순간의 손가락 속도로 출발해 감속만 하며 목표 카드에 멈춘다. 브라우저의
  // smooth 스크롤은 0에서 다시 가속해 "가속하다 브레이크 걸리는" 느낌이 났다(2026-12-12 사용자 지적).
  // 위치는 3차 Hermite 곡선(시작 속도 v0, 끝 속도 0)이고, v0·T가 거리의 2배를 넘지 않게
  // 시간을 잡아 목표를 지나치지 않는다. scrollLeft는 정수 픽셀로만 움직여 끝무렵 1px씩
  // 뚝뚝 끊겼다(2026-12-12 사용자 지적) — 그래서 scrollLeft는 목표에 먼저 두고, 남은 거리를
  // 카드의 transform(소수 픽셀)으로 줄여 간다.
  function glideTo(left, velocity) {
    stopGlide();
    const from = body.scrollLeft;
    const distance = left - from;
    if (Math.abs(distance) < 1 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      body.scrollLeft = left;
      body.style.scrollSnapType = '';
      return;
    }
    let v0 = velocity * distance > 0 ? velocity : 0;
    const duration = v0 ? Math.min(Math.max(2 * Math.abs(distance / v0), 160), 420) : 320;
    v0 = Math.sign(v0) * Math.min(Math.abs(v0), 2 * Math.abs(distance) / duration);
    const startTime = performance.now();
    glideLeft = from;
    body.scrollLeft = left;
    setGlideOffset(left - from);
    const frame = now => {
      const t = Math.min((now - startTime) / duration, 1);
      const t2 = t * t, t3 = t2 * t;
      glideLeft = from + (t3 - 2 * t2 + t) * duration * v0 + (3 * t2 - 2 * t3) * distance;
      if (t < 1) {
        setGlideOffset(left - glideLeft);
        fitHeight();
        glideFrame = requestAnimationFrame(frame);
        return;
      }
      glideFrame = 0;
      glideLeft = null;
      setGlideOffset(0);
      body.style.scrollSnapType = '';
      fitHeight();
    };
    glideFrame = requestAnimationFrame(frame);
  }
  body.addEventListener('touchstart', event => {
    const step = cardStep();
    if (event.touches.length !== 1 || !step) { drag = null; return; }
    const touch = event.touches[0];
    // 미끄러지는 중에 다시 잡으면 그 자리에서 멈추고 거기서부터 끈다.
    const interrupted = stopGlide();
    drag = {
      x: touch.clientX, y: touch.clientY, axis: null, step, interrupted,
      from: Math.round(body.scrollLeft / step), startLeft: body.scrollLeft,
      lastX: touch.clientX, lastTime: event.timeStamp, lastWallTime: performance.now(), velocity: 0,
    };
  }, { passive: true });
  function innerScrollerCanMove(target, dx) {
    for (let el = target instanceof Element ? target : null; el && el !== body; el = el.parentElement) {
      if (el.scrollWidth <= el.clientWidth + 1) continue;
      if (!/(auto|scroll)/.test(getComputedStyle(el).overflowX)) continue;
      return dx < 0 ? el.scrollLeft < el.scrollWidth - el.clientWidth - 1 : el.scrollLeft > 1;
    }
    return false;
  }
  body.addEventListener('touchmove', event => {
    if (!drag || event.touches.length !== 1) return;
    const touch = event.touches[0];
    const dx = touch.clientX - drag.x;
    const dy = touch.clientY - drag.y;
    if (!drag.axis) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) {
        // 방향이 정해지기 전에도 가로가 우세하면 브라우저 가로 스크롤이 먼저 시작되지 않게 막는다.
        if (Math.abs(dx) > Math.abs(dy) && !innerScrollerCanMove(event.target, dx) && event.cancelable) event.preventDefault();
        return;
      }
      drag.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
      // 카드 안 사진 줄처럼 가로로 더 넘어갈 수 있는 목록은 그 목록이 먼저 움직인다.
      if (drag.axis === 'x' && innerScrollerCanMove(event.target, dx)) drag.axis = 'inner';
      if (drag.axis === 'x') body.style.scrollSnapType = 'none';
    }
    if (drag.axis !== 'x') return;
    if (event.cancelable) event.preventDefault();
    const elapsed = event.timeStamp - drag.lastTime;
    if (elapsed > 0) {
      const sample = (touch.clientX - drag.lastX) / elapsed;
      drag.velocity = drag.velocity ? drag.velocity * 0.4 + sample * 0.6 : sample;
    }
    drag.lastX = touch.clientX;
    drag.lastTime = event.timeStamp;
    drag.lastWallTime = performance.now();
    const max = body.scrollWidth - body.clientWidth;
    body.scrollLeft = Math.min(Math.max(drag.startLeft - dx, 0), max);
  }, { passive: false });
  function endDrag() {
    const current = drag;
    drag = null;
    if (!current) return;
    if (current.axis !== 'x') {
      // 미끄러지던 카드를 잡았다 놓기만 했으면 가장 가까운 카드로 마저 붙인다.
      if (current.interrupted) glideTo(Math.round(body.scrollLeft / current.step) * current.step, 0);
      return;
    }
    suppressClick = true;
    setTimeout(() => { suppressClick = false; }, 0);
    // 손을 떼기 직전 잠시 멈췄다면 관성 없이 놓은 것으로 본다.
    if (performance.now() - current.lastWallTime > 80) current.velocity = 0;
    const moved = current.startLeft - body.scrollLeft;
    const flung = Math.abs(current.velocity) > 0.3 && Math.abs(moved) > 20;
    let direction = 0;
    if (Math.abs(moved) > current.step * 0.2 || flung) direction = (flung ? -current.velocity : -moved) > 0 ? 1 : -1;
    const last = body.children.length - 1;
    const target = Math.min(Math.max(current.from + direction, 0), last);
    // 손가락 속도(px/ms)는 스크롤 방향과 반대 부호다.
    glideTo(target * current.step, -current.velocity);
  }
  body.addEventListener('touchend', endDrag, { passive: true });
  body.addEventListener('touchcancel', endDrag, { passive: true });
  // 가로로 끈 뒤 손을 떼면 카드 클릭(기록·게임정보 열기)으로 이어지지 않게 한다.
  body.addEventListener('click', event => {
    if (!suppressClick) return;
    event.preventDefault();
    event.stopPropagation();
  }, true);

  function updateNavigation() {
    prev.disabled = body.scrollLeft <= 1;
    next.disabled = body.scrollWidth - body.clientWidth - body.scrollLeft <= 1;
    fitHeight();
  }

  function moveCard(direction) {
    if (stopGlide()) body.style.scrollSnapType = '';
    const step = cardStep();
    if (!step) return;
    const target = Math.round(body.scrollLeft / step) + direction;
    const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
    body.scrollTo({ left: target * step, behavior });
  }

  prev.addEventListener('click', () => moveCard(-1));
  next.addEventListener('click', () => moveCard(1));
  body.addEventListener('scroll', updateNavigation, { passive: true });
  new ResizeObserver(updateNavigation).observe(body);

  return recordId => {
    drag = null;
    stopGlide();
    body.style.scrollSnapType = '';
    controls.hidden = body.children.length < 2;
    cardResize.disconnect();
    for (const card of body.children) cardResize.observe(card);
    const firstCard = body.firstElementChild;
    const targetCard = recordId && [...body.children].find(card => card.querySelector('.pr-rec-row')?.dataset.id === recordId);
    body.scrollLeft = targetCard ? targetCard.offsetLeft - firstCard.offsetLeft : 0;
    updateNavigation();
  };
})();

const recentPlayReady = initRecentPlay();

// 다른 페이지 경로 표시의 「플레이 기록」(index.html#recent-play)으로 들어오면 기록이 채워진 뒤
// 허브 칩과 같은 위치(헤더·칩 줄 바로 아래)로 맞춘다.
if (location.hash === '#recent-play') {
  Promise.allSettled([recentPlayReady, document.fonts?.ready]).then(() => {
    scrollToHomeSection(document.getElementById('recent-play'), 'instant');
  });
}
// 하위 페이지 띠 경로 「‹ ⌂ 공간 이용」(index.html#space)도 글꼴이 자리 잡은 뒤 같은 위치로 맞춘다.
if (location.hash === '#space') {
  const pageLoaded = document.readyState === 'complete'
    ? Promise.resolve()
    : new Promise(resolve => window.addEventListener('load', resolve, { once: true }));
  Promise.allSettled([pageLoaded, document.fonts?.ready]).then(() => {
    requestAnimationFrame(() => {
      if (location.hash === '#space') scrollToHomeSection(document.getElementById('space'), 'instant');
    });
  });
}
// 기록 추가/수정/삭제 후 재조회 — 같은 창에서 직접 호출된 경우(window 이벤트)와
// record 모달이 iframe으로 열린 경우(message) 둘 다 온다. 아래 initRecordModal의
// message 리스너에서도 같은 타입을 받아 한 번 더 호출하지만 초기화 순서가 갈릴 수 있어
// 여기서도 독립적으로 듣는다 — 두 번 불려도 재조회일 뿐 부작용 없음.
window.addEventListener('cottage-record-changed', initRecentPlay);
window.addEventListener('cottage-auth-changed', () => {
  const body = document.getElementById('recentPlayBody');
  const userId = String(window.getKakaoUser?.()?.id || '');
  if (body?.dataset.reviewUserId != null && body.dataset.reviewUserId !== userId) initRecentPlay();
});


/* =========================
   # RECORD MODAL
========================= */

(function initRecordModal() {
  const modal    = document.getElementById('recordIframeModal');
  const frame    = document.getElementById('recordIframeFrame');
  const dim      = document.getElementById('recordIframeDim');
  const closeBtn = document.getElementById('recordIframeClose');
  const openBtn     = document.getElementById('openRecordModalBtn');
  const openViewBtn = document.getElementById('openRecordViewBtn');
  const loader      = document.getElementById('recordIframeLoader');
  if (!modal || (!openBtn && !openViewBtn)) return;

  let preloaded = false;
  let pendingOpen = null;
  let nextRequestId = 0;
  let hubReady = false;
  let iframeLightboxOpen = false;
  // 활성 뷰 체류시간 추적(PLAN_active_view_tracking.md 3차) — 이 모달은 game-reviews.html을
  // embed=1 iframe으로 보여준다. localhost extensionless redirect가 query를 버릴 때도
  // compact 상태가 남도록 같은 표식을 hash에도 둔다. iframe 내부는 _isEmbeddedFrame() 가드로 자기 트래킹이
  // 이미 꺼져 있으니(#24 방지), 부모(이 파일)가 대신 push/pop한다. 새 가상 키를 만들지 않고
  // 기존 실페이지 키 'game-reviews'를 그대로 쓴다 — 직접 이동해서 보든 이 팝업으로 보든
  // 같은 화면이라 같은 라벨이 맞다(V2_ONLY_PAGE_KEYS엔 추가하지 않는다 — 이미 v1부터 있던
  // 진짜 페이지 키라 추가하면 v2 cutoff 계산이 과거 v1 방문까지 "v2 마커"로 오인한다).
  let _recordModalViewToken = null;
  let _recordModalViewActive = false;

  function isHubDocument() {
    try {
      return /\/game-reviews(?:\.html)?$/.test(frame.contentWindow?.location.pathname ?? '');
    } catch {
      return false;
    }
  }

  function loadHub() {
    preloaded = true;
    hubReady = false;
    frame.classList.remove('is-ready');
    frame.src = './pages/game/game-reviews.html?embed=1&tab=input#embed=1&tab=input';
  }
  function preloadHub() {
    if (!preloaded) loadHub();
  }
  window.addEventListener('kakao-auth-ready', preloadHub);
  window.addEventListener('cottage-auth-changed', preloadHub);
  window.addEventListener('cottage-record-changed', () => {
    if (isHubDocument()) frame.contentWindow?.postMessage({ type: 'cottage-hub-records-changed' }, '*');
  });

  function sendPendingOpen() {
    frame.contentWindow?.postMessage({ type: 'cottage-switch-tab', ...pendingOpen }, '*');
  }

  function revealHub() {
    frame.classList.add('is-ready');
    if (loader) loader.style.display = 'none';
  }

  function openModal(tab, recordId = '') {
    pendingOpen = { tab, recordId, requestId: ++nextRequestId };
    modal.setAttribute('aria-hidden', 'false');
    modal.classList.add('is-open');
    document.body.style.overflow = 'hidden';
    if (!_recordModalViewActive) { _recordModalViewActive = true; _recordModalViewToken = window.pushActiveView?.('game-reviews') ?? null; }

    // 로딩 중에는 직전에 본 탭이나 판이 비치지 않도록 가린다.
    if (loader) loader.style.display = 'flex';
    if (!preloaded || (hubReady && !isHubDocument())) loadHub();
    else if (hubReady) sendPendingOpen();
  }
  function closeModal() {
    if (!modal.classList.contains('is-open')) return;
    frame.contentWindow?.postMessage({ type: 'cottage-close-lightbox' }, '*');
    iframeLightboxOpen = false;
    modal.setAttribute('aria-hidden', 'true');
    modal.classList.remove('is-open');
    document.body.style.overflow = '';
    pendingOpen = null;
    if (_recordModalViewActive) { window.popActiveView?.(_recordModalViewToken); _recordModalViewActive = false; _recordModalViewToken = null; }
    if (hubReady && !isHubDocument()) loadHub();
  }

  window.addEventListener('message', e => {
    if (e.source !== frame.contentWindow || e.origin !== location.origin) return;
    if (e.data?.type === 'cottage-hub-ready') {
      hubReady = true;
      if (pendingOpen) sendPendingOpen();
      else revealHub();
    } else if (e.data?.type === 'cottage-hub-tab-ready' && pendingOpen && pendingOpen.requestId === e.data.requestId) {
      pendingOpen = null;
      revealHub();
    } else if (e.data?.type === 'cottage-lightbox-open') {
      iframeLightboxOpen = true;
      if (!modal._iframeLightboxViewToken) modal._iframeLightboxViewToken = window.pushActiveView?.(window.COTTAGE_ACTIVE_VIEWS?.['photo-lightbox']?.key);
    } else if (e.data?.type === 'cottage-lightbox-close') {
      iframeLightboxOpen = false;
      window.popActiveView?.(modal._iframeLightboxViewToken);
      modal._iframeLightboxViewToken = null;
    } else if (e.data?.type === 'cottage-record-changed') {
      // iframe(game-reviews.html embed) 안에서 기록을 쓰면 window.dispatchEvent는
      // iframe 자신의 window에서만 울려 부모(홈)엔 안 닿는다 — postMessage로 받는다.
      window.initRecentPlay?.();
    }
  });

  openBtn?.addEventListener('click', () => { window.CottageDB?.trackEvent('home_record_write_click'); openModal('input'); });
  openViewBtn?.addEventListener('click', () => { window.CottageDB?.trackEvent('home_record_more_click'); openModal('records'); });
  document.getElementById('recentPlayBody')?.addEventListener('click', event => {
    const card = event.target.closest('[data-record-preview]');
    if (!card || !/^\d+$/.test(card.dataset.id)) return;
    if (!event.target.closest('[data-open-play-record]') &&
        event.target.closest('button, a, input, textarea, select, form, [role="button"], .pr-rec-reviewer[data-user-id], .pr-tag-who[data-identity-user-id], .pr-rec-photo, .pr-rec-photo-more')) return;
    if (event.detail && window.getSelection()?.toString()) return;
    window.CottageDB?.trackEvent('home_record_more_click');
    openModal('records', card.dataset.id);
  });
  // 닫기 요청은 항상 '가장 위 레이어' 하나만 닫는다. iframe 안 라이트박스가 떠 있으면
  // 그것부터. closeModal()은 라이트박스+모달을 함께 닫으므로(위 postMessage) 이 가드가
  // 없으면 라이트박스만 닫으려 해도 모달까지 같이 닫힌다.
  // ⚠️ 부모의 ✕(recordIframeClose)는 iframe 밖 요소라 iframe 내부 z-index로 안 가려짐 —
  //    라이트박스 ✕와 위치가 겹쳐 사용자는 라이트박스를 누른다고 여긴다.
  function closeTopLayer() {
    if (iframeLightboxOpen) {
      frame.contentWindow?.postMessage({ type: 'cottage-close-lightbox' }, '*');
      iframeLightboxOpen = false;
    } else {
      closeModal();
    }
  }
  dim.addEventListener('click', closeTopLayer);
  closeBtn.addEventListener('click', closeTopLayer);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeTopLayer(); });
})();


/* =========================
   # DIFFICULTY GUIDE TOGGLE
========================= */

(function initDgToggle() {
  const btn     = document.getElementById('dgToggle');
  const body    = document.getElementById('dgBody');
  if (!btn || !body) return;

  function syncOpen(open) {
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    body.hidden = !open;
  }

  btn.addEventListener('click', () => {
    syncOpen(btn.getAttribute('aria-expanded') !== 'true');
  });

  syncOpen(false); // 초기 접힘
})();


/* =========================
   # HERO MEETING BUTTON
========================= */

(function initHeroMeetingBtn() {
  const btn = document.getElementById('heroMeetingBtn');
  if (!btn) return;
  btn.addEventListener('click', () => {
    window.CottageDB?.trackEvent('home_meeting_main_click');
    scrollToHomeSection(document.getElementById('meeting'));
  });
})();


/* =========================
   # HOME HUB CHIPS
   히어로 바로 아래 칩 줄. 첫 화면에서는 입구 버튼이고, 스크롤하면 헤더 밑에 붙어(is-stuck)
   지금 보는 섹션의 허브를 채운다. 맨 앞 「홈」 칸은 첫 화면과 첫 섹션 전까지 채워지고, 누르면 맨 위로 올라간다. 게임 찾기·플레이 기록·동호회 모임 칩은 예전 히어로 버튼 id
   (#openRecommendModal·#heroRecordBtn·#heroMeetingBtn)를 그대로 써서 위 진입 함수와 클릭 이벤트를 공유한다.
========================= */

// 공간 이용 섹션의 보유 게임 수 — 전체 게임 페이지(「○종의 게임이 기다리고 있어요」)와 같은 값을 쓴다.
(function initSpaceGameCount() {
  const el = document.getElementById('spaceGameCount');
  const count = typeof window.getAllGamesArray === 'function' ? window.getAllGamesArray().length : 0;
  if (el && count) el.textContent = String(count);
})();

(function initHomeHubChips() {
  const bar = document.getElementById('homeHubChips');
  if (!bar) return;
  const chips = [...bar.querySelectorAll('[data-home-hub]')];
  const targets = [
    ['info', document.getElementById('space')],
    ['game', document.getElementById('recommend')],
    ['records', document.getElementById('recent-play')],
    ['club', document.getElementById('meeting')],
  ].filter(([, el]) => el);

  // 칩으로 이동한 직후에는 페이지 끝이라 섹션이 기준선까지 못 올라와도 누른 허브를 채운다.
  // 사용자가 직접 스크롤을 시작하면 다시 위치로 판단한다.
  let pinned = '';
  const unpin = () => { if (pinned) { pinned = ''; schedule(); } };
  for (const type of ['wheel', 'pointerdown', 'keydown']) window.addEventListener(type, unpin, { passive: true });

  bar.addEventListener('click', (event) => {
    const hub = event.target.closest('[data-home-hub]')?.dataset.homeHub;
    if (hub) { pinned = hub; schedule(); }
    if (hub === 'home') window.scrollTo({ top: 0, behavior: 'smooth' });
    if (hub === 'info') scrollToHomeSection(document.getElementById('space'));
  });

  // 지금 허브 판정. 햄버거 메뉴(script-nav.js)도 window.getHomeHubCurrent로 같은 판정을 써서
  // 칩 줄과 메뉴가 같은 지점에서 바뀐다.
  const computeCurrent = () => {
    const headerH = document.querySelector('.site-header')?.offsetHeight || 0;
    // 칩 줄이 헤더 밑에 붙기 전(첫 화면)과, 붙었어도 첫 섹션에 닿기 전에는 「홈」을 채운다.
    const stuck = bar.getBoundingClientRect().top <= headerH + 1;
    let current = stuck ? pinned : 'home';
    if (!current && stuck) {
      const line = headerH + bar.offsetHeight + 24;
      for (const [key, el] of targets) {
        if (el.getBoundingClientRect().top <= line) current = key;
      }
      // 마지막 섹션이 짧아 기준선까지 못 올라와도 페이지 끝에서는 그 섹션을 채운다.
      const atEnd = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
      const last = targets[targets.length - 1];
      if (atEnd && last && last[1].getBoundingClientRect().top < window.innerHeight) current = last[0];
    }
    if (!current) current = 'home';
    return { stuck, current };
  };
  window.getHomeHubCurrent = () => computeCurrent().current;

  let frame = 0;
  const update = () => {
    frame = 0;
    const { stuck, current } = computeCurrent();
    bar.classList.toggle('is-stuck', stuck);
    for (const chip of chips) {
      const on = chip.dataset.homeHub === current;
      chip.classList.toggle('is-current', on);
      if (on) chip.setAttribute('aria-current', 'location');
      else chip.removeAttribute('aria-current');
    }
  };
  const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule);
  // 추천 섹션이 열리고 닫히면 문서 길이가 바뀐다.
  new ResizeObserver(schedule).observe(document.body);
  update();
})();


/* =========================
   # MEETING SECTION
========================= */

let _meetingDirty  = false;    // 플래너에서 저장 완료 신호 수신 → closeModal 시 재조회
let _meetingReload = null;     // initMeetingSection이 loadWeek 참조를 주입

// 모임보드 게임 목록 인원조건 select(kakao-auth.js)에서 바로 반영 — 홈 미리보기는
// dayVotes/dayGames를 초기 로드 시점 값으로만 렌더해 별도 갱신 신호 없이는 갱신 안 됨.
window.addEventListener('cottage-meeting-changed', () => { _meetingReload?.(); });

(function initPlannerModal() {
  const modal    = document.getElementById('plannerSheetModal');
  const frame    = document.getElementById('plannerSheetFrame');
  const dim      = document.getElementById('plannerSheetDim');
  const closeBtn = document.getElementById('plannerSheetClose');
  const openBtn  = document.getElementById('openPlannerBtn');
  const loader   = document.getElementById('plannerSheetLoader');
  if (!modal || !openBtn) return;

  let preloaded = false;
  let stackHost = null;
  // 활성 뷰 체류시간 추적(3차) — club-schedule.html?embed=true를 iframe으로 보여주는 홈 전용
  // 모달. day-detail.js의 #__plannerModal(같은 iframe 소스, 다른 진입점)과 같은 이유로
  // 'planner-register' 키를 공유한다 — 등록/수정 빠른진입뿐 아니라 주간뷰만 보는 일반 오픈도
  // "플래너를 보고 있다"는 점은 같아 굳이 키를 더 쪼개지 않는다(reveal 지점이 두 곳 — 일반
  // openModal / 빠른진입 cottage-sheet-shown — 이라 active 플래그로 재-push을 막는다).
  let _viewToken = null;
  let _viewActive = false;
  function _ensureView() { if (_viewActive) return; _viewActive = true; _viewToken = window.pushActiveView?.('planner-register') ?? null; }
  function _popView() { if (!_viewActive) return; window.popActiveView?.(_viewToken); _viewActive = false; _viewToken = null; }

  function preload() {
    if (preloaded) return;
    preloaded = true;
    frame.src = './pages/club/club-schedule.html?embed=1&modalStack=1&modalFrame=root#embed=1&modalStack=1&modalFrame=root';
  }
  window.addEventListener('kakao-auth-ready', preload);

  function openModal(skipReset) {
    // 정상(주간뷰) 오픈 — 이전 빠른진입 잔여 상태 정리. (닫기에선 안 뗀다: 닫기 페이드 중
    // is-quick-entry가 빠지면 패널이 흰 480px 박스로 되돌아가 깜빡이므로, 정리는 여기서만.)
    pendingQuickEntry = null;
    modal.classList.remove('is-quick-entry', 'is-awaiting-sheet');
    modal.setAttribute('aria-hidden', 'false');
    modal.classList.add('is-open');
    document.body.style.overflow = 'hidden';
    _ensureView();
    if (frame.classList.contains('is-ready')) {
      if (!skipReset) frame.contentWindow?.postMessage({ type: 'cottage-reset-week', offset: 0 }, '*');
    } else {
      if (loader) loader.style.display = 'flex';
      if (!preloaded) preload();
    }
  }

  // 등록/수정 진입 전용 — 주간 뷰 카드 없이 등록 시트만 전체화면으로 보여주고,
  // 시트가 실제로 뜬 뒤(cottage-sheet-shown)에만 드러낸다. 시트를 닫으면
  // 돌아갈 주간 뷰가 없으므로 플래너 자체를 닫는다(cottage-quick-entry-closed).
  let pendingQuickEntry = null;
  window.__openPlannerFor = function (dateStr, isEdit) {
    window.CottageDB?.trackEvent('home_meeting_planner_click');
    const request = { type: isEdit ? 'cottage-edit' : 'cottage-register', date: dateStr };
    pendingQuickEntry = request;
    modal.classList.add('is-quick-entry', 'is-awaiting-sheet');
    // 실제 로컬 환경에서 iframe 준비/DB 조회가 늦으면 cottage-sheet-shown 전까지 부모 모달이
    // 완전히 숨겨져 클릭이 무시된 것처럼 보였다. 클릭 즉시 투명 quick-entry 위에 로더를
    // 드러내고, 등록 시트가 준비되면 같은 자리에서 교체한다.
    modal.setAttribute('aria-hidden', 'false');
    modal.classList.add('is-open');
    if (loader) loader.style.display = 'flex';
    document.body.style.overflow = 'hidden';
    _ensureView();
    if (!preloaded) preload();
    if (frame.classList.contains('is-ready')) frame.contentWindow?.postMessage(request, '*');
  };
  function closeModal() {
    if (!modal.classList.contains('is-open')) return;
    pendingQuickEntry = null;
    stackHost?.clear();
    modal.setAttribute('aria-hidden', 'true');
    modal.classList.remove('is-open');
    // ⚠️ is-quick-entry는 여기서 제거하지 말 것 — is-open 제거는 opacity 0.25s로 페이드되는데,
    //    그 사이 is-quick-entry가 빠지면 .planner-sheet-panel이 흰 480px 박스(background:#fff)로
    //    되돌아가 슬라이드·페이드하며 "플래너 모달이 켜졌다 꺼짐". 정리는 openModal(정상 오픈)에서.
    document.body.style.overflow = '';
    _popView();
    if (_meetingDirty) { _meetingDirty = false; _meetingReload?.(); }
  }

  // 🚨 e.source가 이 iframe(frame)이 맞는지 반드시 먼저 확인한다 — day-detail.js가
  // 「모임 조율」 등록 버튼용으로 club-schedule.html?embed=true를 여는 **별도의
  // 독립 iframe**(window.openPlannerModal, #__plannerModal)을 똑같이 띄우는데, 그쪽도
  // 똑같은 cottage-planner-ready/cottage-sheet-shown을 window.parent로 쏜다. 이 검사가
  // 없으면 그 iframe이 준비됐다는 신호에 **이 홈 전용 미리로드 패널(#plannerSheetModal)이
  // 엉뚱하게 열려**, 아무 날짜도 지시받지 못한 빈(주간뷰 로딩 중) 박스가 진짜 등록 시트
  // 위에 겹쳐 뜬다(2026-07-29 사용자가 스크린샷으로 잡은 "흰 빈 배경 모달").
  window.addEventListener('message', e => {
    if (e.source !== frame.contentWindow) return;
    if (e.data?.type === 'cottage-planner-ready') {
      frame.classList.add('is-ready');
      if (pendingQuickEntry) frame.contentWindow?.postMessage(pendingQuickEntry, '*');
      else if (loader) loader.style.display = 'none';
    }
    if (e.data?.type === 'cottage-meeting-saved') {
      _meetingDirty = true;
    }
    if (e.data?.type === 'cottage-sheet-shown' && pendingQuickEntry) {
      pendingQuickEntry = null;
      modal.classList.remove('is-awaiting-sheet');
      if (loader) loader.style.display = 'none';
    }
    if (e.data?.type === 'cottage-quick-entry-closed') {
      closeModal();
    }
  });

  stackHost = window.CottageModalStackHost?.create({
    container: modal,
    rootFrame: frame,
    rootShell: modal.querySelector('.planner-sheet-panel'),
    isOpen: () => modal.classList.contains('is-open'),
    onRootClose: closeModal,
  });
  openBtn.addEventListener('click', () => { window.CottageDB?.trackEvent('home_meeting_planner_click'); openModal(); });
  dim.addEventListener('click', closeModal);
  closeBtn.addEventListener('click', closeModal);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });
})();


(function initMemberProfilesModal() {
  const modal    = document.getElementById('memberProfilesModal');
  const frame    = document.getElementById('memberProfilesFrame');
  const dim      = document.getElementById('memberProfilesDim');
  const closeBtn = document.getElementById('memberProfilesClose');
  const openBtn  = document.getElementById('openMemberProfilesBtn');
  const loader   = document.getElementById('memberProfilesLoader');
  if (!modal || !frame || !dim || !closeBtn || !openBtn) return;

  // localhost의 extensionless redirect가 query를 버려도 hash 표식은 남는다.
  const introSrc = './pages/club/club-intro.html?embed=1&modalStack=1&modalFrame=root#embed=1&modalStack=1&modalFrame=root';
  let viewToken = null;
  let viewActive = false;
  let stackHost = null;
  let wizardOpen = false;

  function setWizardOpen(open) {
    wizardOpen = !!open;
    closeBtn.setAttribute('aria-label', wizardOpen ? '작성 닫기' : '모임원 프로필 닫기');
  }

  // iframe은 script-nav.js의 embedded-frame 가드로 자체 세션 추적을 하지 않는다.
  // 부모가 기존 실페이지 key만 push/pop해 홈 체류와 프로필 열람 체류를 나눈다.
  function ensureView() {
    if (viewActive) return;
    viewActive = true;
    viewToken = window.pushActiveView?.(window.COTTAGE_ACTIVE_VIEWS?.['club-intro']?.key) ?? null;
  }

  function popView() {
    if (!viewActive) return;
    window.popActiveView?.(viewToken);
    viewActive = false;
    viewToken = null;
  }

  function openModal() {
    modal.setAttribute('aria-hidden', 'false');
    modal.classList.add('is-open');
    document.body.style.overflow = 'hidden';
    ensureView();

    if (frame.classList.contains('is-ready')) return;
    if (loader) loader.style.display = 'flex';
    if (!frame.src || !frame.src.includes('/club-intro.html')) frame.src = introSrc;
  }

  // 배경·×·ESC는 이 경로만 호출한다. viewActive 가드가 같은 token의 중복 pop을 막는다.
  function closeModal() {
    if (!modal.classList.contains('is-open')) return;
    // root iframe의 위저드는 기존 local renderer가 소유한다. 같은 좌표의 부모 X는
    // 위저드가 열린 동안 root를 닫지 않고 그 renderer의 닫기 경로만 요청한다.
    if (wizardOpen) {
      frame.contentWindow?.postMessage({ type: 'cottage-close-profile-wizard' }, '*');
      return;
    }
    stackHost?.clear();
    modal.setAttribute('aria-hidden', 'true');
    modal.classList.remove('is-open');
    document.body.style.overflow = '';
    popView();

    // iframe 내부 링크로 다른 페이지로 이동했을 때만 다음 열기에 프로필 목록으로 되돌린다.
    const currentPath = frame.contentWindow?.location?.pathname ?? '';
    if (!currentPath.endsWith('club-intro.html')) {
      frame.classList.remove('is-ready');
      frame.src = introSrc;
    }
  }

  frame.addEventListener('load', () => {
    setWizardOpen(false);
    frame.classList.add('is-ready');
    if (loader) loader.style.display = 'none';
  });
  window.addEventListener('message', event => {
    if (event.source !== frame.contentWindow) return;
    if (event.data?.type === 'cottage-profile-wizard-state') {
      setWizardOpen(event.data.open);
    }
  });
  stackHost = window.CottageModalStackHost?.create({
    container: modal,
    rootFrame: frame,
    rootShell: modal.querySelector('.record-iframe-panel'),
    isOpen: () => modal.classList.contains('is-open'),
    onRootClose: closeModal,
  });
  openBtn.addEventListener('click', openModal);
  dim.addEventListener('click', closeModal);
  closeBtn.addEventListener('click', closeModal);
})();


(async function initMeetingSection() {
  const sectionEl = document.getElementById('meeting');
  const viewport = sectionEl?.querySelector('.meeting-week-viewport');
  const track = viewport?.querySelector('.meeting-week-track');
  let activePanel = track?.firstElementChild;
  if (!activePanel) return;
  const focusMeeting = new URLSearchParams(location.search).get('focus') === 'meeting' || location.hash === '#meeting';

  const panelIds = {
    meetingStatus: '.meeting-status',
    meetingStatusMsg: '.meeting-status-msg',
    meetingDays: '.meeting-days',
    meetingPreview: '.meeting-week-preview',
    mpeGoPlanner: '.meeting-preview-empty .mpe-link',
  };
  function setPanelActive(panel, active) {
    panel.inert = !active;
    for (const [id, selector] of Object.entries(panelIds)) {
      const element = panel.querySelector(selector);
      if (!element) continue;
      if (active) element.id = id;
      else element.removeAttribute('id');
    }
  }

  const panelTemplate = activePanel.cloneNode(true);
  setPanelActive(panelTemplate, false);

  function getWeekRange(offset) {
    const now = new Date();
    const day = now.getDay();
    const diffToMon = day === 0 ? -6 : 1 - day;
    const mon = new Date(now);
    mon.setDate(now.getDate() + diffToMon + offset * 7);
    mon.setHours(0, 0, 0, 0);
    const sun = new Date(mon);
    sun.setDate(mon.getDate() + 6);
    const fmt = d => toDateStr(d);
    return { start: fmt(mon), end: fmt(sun), monDate: mon };
  }

  // updateNav()의 주간 네비 라벨과 같은 문구 — 사본을 두지 않고 여기 하나만 쓴다(#15류 방지).
  function _weekSuffix(weekOffset) {
    return weekOffset === 0  ? '이번주'
         : weekOffset === 1  ? '다음주'
         : weekOffset === -1 ? '지난주'
         : weekOffset > 0    ? `${weekOffset}주 후`
         :                     `${Math.abs(weekOffset)}주 전`;
  }

  // weekOffset을 안 받던 시절엔 지난주·다음주를 봐도 무조건 "이번주 모임 진행 중"이라고
  // 떴다(2026-08-02 사용자 지적 — 이미 끝난 주인데 "진행 중", 다음주인데도 "이번주").
  // 과거/현재/미래를 나눠 시제와 라벨을 맞춘다. 현재 주(weekOffset===0)는 기존 문구 그대로.
  //
  // 🚨 실제 "모임"은 같은 날 2명 이상이 모여야 성사된다(2026-08-02, 사용자 예시: 월 1명+수
  // 1명=총 2명이지만 어느 날도 안 뭉쳐서 모임이 아님). maxDayCount(하루 최댓값)가 2 미만이면
  // 총원이 몇이든 "모였다/진행 중/진행 예정"으로 부풀리지 않는다 — 과거는 "없었어요", 현재·
  // 미래는 총원 기준 "기다리고 있어요"(약한 신호, 관심은 있으나 아직 안 뭉침)로 낮춘다.
  function getMeetingStatusMsg(count, weekOffset = 0, maxDayCount = 0) {
    const label = _weekSuffix(weekOffset);
    const clustered = maxDayCount >= 2; // 최소 하루에 2명 이상 뭉쳤는가
    if (weekOffset < 0) {
      if (!clustered) return `📭 ${label}엔 함께한 판이 없었어요`;
      return `✅ ${label}엔 ${count}명이 함께했어요`;
    }
    if (weekOffset > 0) {
      if (count === 0) return `🎲 ${label}, 함께할 사람을 기다려요`;
      if (!clustered) return `${count === 1 ? '🙋' : '👥'} ${label}에 ${count}명이 함께할 사람을 기다리고 있어요`;
      return `📅 ${label} 모임에 ${count}명이 함께할 예정이에요`;
    }
    if (count === 0) return '🎲 이번주, 함께할 사람을 기다려요';
    if (!clustered) return `${count === 1 ? '🙋' : '👥'} ${count}명이 함께할 사람을 기다리고 있어요`;
    if (count === 3) return '🎲 3명이 모였어요';
    return '🔥 이번주 함께할 판이 열렸어요';
  }

  // 상태 메시지가 뜨는 모든 인원수에서 반짝임 — 모임 요일칩(has-vote)과 같은 정도로 항상 강조.
  // 단, 지난주(이미 끝난 일)는 반짝일 이유가 없어 현재·미래 주만 켠다(2026-08-02).
  function isGlowworthyMeetingCount(count, weekOffset = 0) {
    return weekOffset >= 0;
  }

  const DAY_LABELS = ['월', '화', '수', '목', '금', '토', '일'];

  // 날짜별 참여 인원은 등록 행 수가 아니라 등록자 본인 + 동반 인원 합계다.
  // 상단 요일 탭과 상태 판정이 같은 공용 규칙을 사용하도록 한 곳에서 위임한다.
  function partyCount(votes) {
    return window.CottageDB?.sumPartySize?.(votes) ?? (votes ? votes.length : 0);
  }

  function renderPreview(previewEl, dateStr, dayVotes, dayGames) {
    // 지난 날짜는 등록 진입을 렌더하지 않는다 — 플래너 iframe이 `ds >= 오늘`에서
    // 조용히 버려(club-schedule.html) 눌러도 모달조차 안 떴다. 보기는 그대로 허용.
    const isPastDate = dateStr < toDateStr(new Date());
    if (!dayVotes.length) {
      previewEl.innerHTML = `<div class="meeting-preview-empty">
        <div class="mpe-msg">${isPastDate ? '이날은 모임이 없었어요' : '아직 모임이 없어요'}</div>
        ${isPastDate ? '' : `<button class="mpe-link" type="button">+ 플래너에서 등록하기</button>`}
      </div>`;
      const planner = previewEl.querySelector('.mpe-link');
      if (planner) {
        if (!previewEl.closest('[inert]')) planner.id = 'mpeGoPlanner';
        planner.addEventListener('click', () => window.__openPlannerFor?.(dateStr));
      }
      return;
    }
    const _me     = window.getKakaoUser?.();
    const myVote  = _me ? dayVotes.find(v => String(v.user_id) === String(_me.id)) ?? null : null;

    const actionsHtml = (myVote || isPastDate)
      ? `<button class="mpc-detail-btn" type="button">모임 조율 ›</button>`
      : `<div class="mpc-actions-split">
          <button class="mpc-register-btn" type="button">+ 이날 함께하기</button>
          <button class="mpc-detail-btn" type="button">모임 조율 ›</button>
        </div>`;

    const statusLabel = isPastDate ? '지난 모임'
      : dateStr === toDateStr(new Date()) ? '오늘' : '다가오는 모임';
    previewEl.innerHTML = `<div class="meeting-preview-card${isPastDate ? ' is-past' : ''}" role="button" tabindex="0">
      <span class="meeting-date-status">${statusLabel}</span>
      ${window.buildBarsInCard(dayVotes, dayGames, myVote, true)}
      ${actionsHtml}
    </div>`;
    if (!previewEl.closest('[inert]')) {
      void window.CottageAchievements?.hydrateIdentityIcons?.(previewEl);
    }

    async function openMeetingDetail() {
      window.CottageDB?.trackEvent('home_meeting_preview_card_click');
      // 미리보기 캐시보다 최신인 모임보드 게임 추가를 반영해 이날 상세를 연다.
      const [freshVotes, freshGames] = await Promise.all([
        window.CottageDB?.getMeetingVotes(dateStr, dateStr) || Promise.resolve([]),
        window.CottageDB?.getMeetingVoteGames(dateStr, dateStr) || Promise.resolve([]),
      ]);
      const currentVotes = Array.isArray(freshVotes) ? freshVotes : dayVotes;
      const currentGames = Array.isArray(freshGames) ? freshGames : dayGames;
      window.openDateMeetingModal?.(dateStr, currentVotes, currentGames, { fromHome: true });
    }

    previewEl.querySelector('.mpc-detail-btn')?.addEventListener('click', e => {
      e.stopPropagation();
      openMeetingDetail();
    });
    previewEl.querySelector('.game-coordination-summary[role="button"]')?.addEventListener('keydown', e => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      openMeetingDetail();
    });

    previewEl.querySelector('.mpc-register-btn')?.addEventListener('click', e => {
      e.stopPropagation();
      window.__openPlannerFor?.(dateStr);
    });

    previewEl.querySelectorAll('.sched-card-more-btn').forEach(btn => {
      btn.addEventListener('click', e => {
        e.stopPropagation();
        const hiddenEl   = btn.previousElementSibling;
        const isExpanded = hiddenEl.style.display !== 'none';
        hiddenEl.style.display = isExpanded ? 'none' : '';
        const hiddenCnt  = hiddenEl.querySelectorAll('.sched-bar-item').length;
        btn.textContent  = isExpanded ? `+${hiddenCnt}명 더보기` : '접기 ▴';
      });
    });

    previewEl.querySelectorAll('.sched-bar-item[data-date][data-uid]').forEach(card => {
      const openParticipant = e => {
        if (e.type === 'keydown' && !['Enter', ' '].includes(e.key)) return;
        if (e.type === 'keydown' && e.target !== card) return;
        if (e.target.closest('button, a, input, select, textarea, .dd-game-hit, .sched-bar-name')) return;
        e.preventDefault();
        e.stopPropagation();
        const uid  = card.dataset.uid;
        const date = card.dataset.date;
        window.CottageDB?.trackEvent('meeting_planner_bar_click', { date, user_id: uid });
        window.openOtherMeetingSheet?.(uid, { focusDate: date });
      };
      card.addEventListener('click', openParticipant);
      card.addEventListener('keydown', openParticipant);
    });

    previewEl.querySelectorAll('.sched-bar-name[data-uid]').forEach(name => {
      const openMember = e => {
        if (e.type === 'keydown' && !['Enter', ' '].includes(e.key)) return;
        e.preventDefault();
        e.stopPropagation();
        window.CottageDB?.trackEvent('meeting_profile_click', { user_id: name.dataset.uid });
        window.openOtherProfileSheet?.(name.dataset.uid);
      };
      name.addEventListener('click', openMember);
      name.addEventListener('keydown', openMember);
    });

    previewEl.querySelectorAll('.sched-bar-edit-btn').forEach(btn => {
      btn.addEventListener('click', e => {
        e.preventDefault();
        e.stopPropagation();
        const ds = btn.closest('.sched-bar-item')?.dataset.date;
        if (!ds) return;
        window.__openPlannerFor?.(ds, true);
      });
    });

    previewEl.querySelectorAll('.sched-bar-del-btn').forEach(btn => {
      btn.addEventListener('click', async e => {
        e.preventDefault();
        e.stopPropagation();
        const ds = btn.closest('.sched-bar-item')?.dataset.date;
        if (!ds) return;
        if (!confirm('참여를 취소할까요?')) return;
        const me = window.getKakaoUser?.();
        if (!me) return;
        const result = await window.CottageDB?.deleteMeetingVote(String(me.id), ds);
        if (result?.success) {
          _meetingReload?.();
        } else {
          alert('취소 중 오류가 발생했어요.');
        }
      });
    });

    // 「하고 싶은/배우고 싶은 게임」 썸네일 클릭 → 게임시트 (2026-07-27, 예전엔 안 뚫려 있었음)
    window._bindDdGameHitClicks?.(previewEl);

    previewEl.querySelector('.meeting-preview-card')?.addEventListener('click', openMeetingDetail);
  }

  let weekOffset = 0;
  let weekLoad = 0;
  let neighbor = null;
  let swipe = null;
  let swipeHandled = false;
  let settling = false;
  let refreshPending = false;
  let queuedSteps = 0;
  const weekCache = new Map();
  const visitedWeekPanels = new Map();
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  async function fetchWeek(offset, { start, end, monDate }) {
    let [votes, voteGames] = await Promise.all([
      window.CottageDB?.getMeetingVotes(start, end) ?? [],
      window.CottageDB?.getMeetingVoteGames(start, end) ?? [],
    ]);
    votes ??= [];
    voteGames ??= [];

    // [DEV] localhost ?dev=N — 메모리 더미 주입 (이번주만)
    const _devN = (location.hostname === 'localhost' || location.hostname === '127.0.0.1')
      ? parseInt(new URLSearchParams(location.search).get('dev') || '0') : 0;
    if (_devN >= 2 && offset === 0) {
      const tgt = new Date(monDate);
      tgt.setDate(monDate.getDate() + 1); // 이번주 화요일 고정
      const tgtStr = toDateStr(tgt);
      const NAMES = ['더미1','더미2','더미3','더미4','더미5','더미6','더미7'];
      const TIMES = [[10,15],[9,12],[12,17],[14,19],[16,21],[18,23],[9,23]];
      const WANT  = [
        { name: '아르낙',     id: null },
        { name: '윙스팬',     id: null },
        { name: '에버델',     id: null },
        { name: null,        id: '227935' },
        { name: '글룸헤이븐', id: null },
        { name: '브라스',     id: null },
        { name: '파운더스',   id: null },
      ];
      const LEARN = ['글룸헤이븐','루트','추산도','퀄라나리','팬데믹','윙스팬','아크노바'];
      for (let _i = 0; _i < Math.min(_devN - 1, NAMES.length); _i++) {
        const uid = `dev_u${_i + 2}`;
        votes = [...votes, { vote_date: tgtStr, user_id: uid, nickname: NAMES[_i], time_start: TIMES[_i][0], time_end: TIMES[_i][1] }];
        const w0 = WANT[_i], w1 = WANT[_i + 1];
        voteGames = [...voteGames,
          { vote_date: tgtStr, user_id: uid, list_type: 'want',  game_id: w0.id,  custom_name: w0.name },
          ...(LEARN[_i] ? [{ vote_date: tgtStr, user_id: uid, list_type: 'learn', game_id: null, custom_name: LEARN[_i] }] : []),
          ...(w1        ? [{ vote_date: tgtStr, user_id: uid, list_type: 'want',  game_id: w1.id, custom_name: w1.name }]  : []),
        ];
      }
    }

    return { votes, voteGames, monDate };
  }

  function getWeekData(offset) {
    const range = getWeekRange(offset);
    const cached = weekCache.get(offset);
    if (cached?.start === range.start && Date.now() - cached.fetchedAt < 30_000) return cached.request;
    const request = fetchWeek(offset, range);
    weekCache.set(offset, { start: range.start, fetchedAt: Date.now(), request });
    void request.catch(() => {
      if (weekCache.get(offset)?.request === request) weekCache.delete(offset);
    });
    return request;
  }

  function prefetchNearbyWeeks() {
    for (const offset of weekCache.keys()) {
      if (Math.abs(offset - weekOffset) > 1) weekCache.delete(offset);
    }
    getWeekData(weekOffset - 1);
    getWeekData(weekOffset + 1);
  }

  function renderNav(panel, offset) {
    const { start, end } = getWeekRange(offset);
    const s = start.slice(5).replace('-', '/');
    const e = end.slice(5).replace('-', '/');
    const nav = panel.querySelector('.meeting-week-nav');
    nav.innerHTML = `
      <button class="mwn-btn" type="button" data-dir="prev">◀ 이전주</button>
      <span class="mwn-label">${s} ~ ${e} · ${_weekSuffix(offset)}</span>
      <button class="mwn-btn" type="button" data-dir="next">다음주 ▶</button>
    `;
    nav.querySelector('[data-dir="prev"]').addEventListener('click', () => void moveWeek(-1));
    nav.querySelector('[data-dir="next"]').addEventListener('click', () => void moveWeek(1));
  }

  function renderWeek(panel, offset, { votes, voteGames, monDate }, selectedDate = null) {
    const statusEl = panel.querySelector('.meeting-status-msg');
    const daysEl = panel.querySelector('.meeting-days');
    const previewEl = panel.querySelector('.meeting-week-preview');
    const todayStr = toDateStr(new Date());
    const byDate = {};
    for (let i = 0; i < 7; i++) {
      const d = new Date(monDate);
      d.setDate(monDate.getDate() + i);
      byDate[toDateStr(d)] = [];
    }
    // 날짜별 vote 행을 그대로 담는다 — 인원은 sumPartySize(동반 인원 포함)로 세므로 Set(user_id)로 접지 않는다
    votes.forEach(v => { if (byDate[v.vote_date]) byDate[v.vote_date].push(v); });

    // 이번주 인원 = 등록자 + 동반 인원 (유저별 최대치 합산 — 공용 헬퍼가 규칙의 단일 출처)
    const weekPeople = window.CottageDB?.sumWeeklyPartySize?.(votes)
      ?? new Set(votes.map(v => String(v.user_id))).size;
    // 실제 "모임"은 같은 날 2명 이상이 모여야 성사된다(2026-08-02 사용자 지적) — 요일이
    // 갈려 있으면(월 1명+수 1명=총 2명) 총원은 2여도 아무 날도 안 뭉쳐 모임이 아니다.
    // 요일칩 인원수(mdc-count)와 같은 sumPartySize를 하루 단위로 재사용해 최댓값을 구한다.
    const maxDayCount = Math.max(0, ...Object.values(byDate).map(partyCount));
    statusEl.textContent = getMeetingStatusMsg(weekPeople, offset, maxDayCount);
    statusEl.classList.toggle('is-glow', isGlowworthyMeetingCount(weekPeople, offset));

    const dateKeys = Object.keys(byDate).sort();
    const voteDates = dateKeys.filter(d => byDate[d].length > 0);
    // 다가오는 첫 모임의 강조는 사용자가 다른 요일을 선택해도 유지한다.
    const earliestVoteDate = voteDates.find(d => d >= todayStr) || null;

    // 해당 주의 수동 선택은 유지하고, 지난 주의 기본값은 가장 최근 참여 등록일이다.
    if (selectedDate == null || !dateKeys.includes(selectedDate)) {
      selectedDate = offset < 0
        ? voteDates.at(-1) || dateKeys[0]
        : earliestVoteDate || dateKeys.find(d => d >= todayStr) || dateKeys[0];
    }

    function renderChips() {
      daysEl.innerHTML = dateKeys.map((ds, i) => {
        const cnt = partyCount(byDate[ds]);
        const hasVote  = cnt > 0;
        const isPast   = ds < todayStr;
        const isSelected = ds === selectedDate;
        const isEarliest = ds === earliestVoteDate;
        let cls = 'meeting-day-chip';
        if (hasVote)    cls += ' has-vote';
        if (isPast)     cls += ' is-past';
        if (isSelected) cls += ' is-selected';
        if (isEarliest) cls += ' is-earliest';
        return `<div class="${cls}" data-date="${ds}">
          <span class="mdc-day">${DAY_LABELS[i]}</span>
          <span class="mdc-count">${hasVote ? cnt + '명' : '-'}</span>
        </div>`;
      }).join('');

      daysEl.querySelectorAll('.meeting-day-chip').forEach(chip => {
        chip.addEventListener('click', () => {
          window.CottageDB?.trackEvent('home_meeting_date_preview_click');
          selectedDate = chip.dataset.date;
          daysEl.querySelectorAll('.meeting-day-chip').forEach(c =>
            c.classList.toggle('is-selected', c.dataset.date === selectedDate)
          );
          renderPreview(
            previewEl,
            selectedDate,
            votes.filter(v => v.vote_date === selectedDate),
            voteGames.filter(g => g.vote_date === selectedDate),
          );
        });
      });
    }

    renderChips();
    renderPreview(
      previewEl,
      selectedDate,
      votes.filter(v => v.vote_date === selectedDate),
      voteGames.filter(g => g.vote_date === selectedDate),
    );
  }

  function showWeekError(panel, err) {
    console.error('[홈 이번주 모임 미리보기]', err);
    panel.querySelector('.meeting-status-msg').textContent = '모임을 불러오지 못했어요';
  }

  function showNeighbor(step) {
    if (neighbor?.step === step) return neighbor;
    neighbor?.panel.remove();
    const offset = weekOffset + step;
    const savedPanel = visitedWeekPanels.get(offset);
    const panel = savedPanel || panelTemplate.cloneNode(true);
    panel.dataset.side = step > 0 ? 'next' : 'prev';
    if (!savedPanel) renderNav(panel, offset);
    track.append(panel);
    const ready = savedPanel ? Promise.resolve() : getWeekData(offset)
      .then(data => renderWeek(panel, offset, data))
      .catch(err => showWeekError(panel, err));
    neighbor = { step, panel, ready };
    return neighbor;
  }

  async function animateSlide(target, destination = null) {
    if (reducedMotion.matches) {
      track.style.transform = target;
      return;
    }

    const timing = { duration: 220, easing: 'ease-out', fill: 'forwards' };
    const movement = track.animate([
      { transform: track.style.transform || 'translateX(0px)' },
      { transform: target },
    ], timing);
    const height = destination && viewport.animate([
      { height: `${viewport.offsetHeight}px` },
      { height: `${destination.offsetHeight}px` },
    ], timing);
    try {
      await movement.finished;
      track.style.transform = target;
    } finally {
      movement.cancel();
      height?.cancel();
    }
  }

  function finishSlide() {
    neighbor?.panel.remove();
    neighbor = null;
    track.style.transform = '';
    settling = false;
    if (refreshPending) {
      refreshPending = false;
      void reloadWeek();
    }
    if (queuedSteps) {
      const step = Math.sign(queuedSteps);
      queuedSteps -= step;
      void moveWeek(step);
    }
  }

  async function moveWeek(step) {
    if (settling) {
      queuedSteps += step;
      return;
    }
    settling = true;
    const { panel, ready } = showNeighbor(step);
    const focusDirection = activePanel.contains(document.activeElement)
      ? document.activeElement.dataset.dir : null;
    try {
      await ready;
      await animateSlide(`translateX(${-step * 100}%)`, panel);
      setPanelActive(activePanel, false);
      visitedWeekPanels.set(weekOffset, activePanel);
      activePanel.remove();
      delete panel.dataset.side;
      activePanel = panel;
      setPanelActive(panel, true);
      neighbor = null;
      weekOffset += step;
      visitedWeekPanels.delete(weekOffset);
      if (focusDirection) panel.querySelector(`[data-dir="${focusDirection}"]`)?.focus({ preventScroll: true });
      void window.CottageAchievements?.hydrateIdentityIcons?.(panel.querySelector('.meeting-week-preview'));
      window.CottageDB?.trackEvent('home_meeting_week_nav', {
        direction: step > 0 ? 'next' : 'prev', offset: weekOffset,
      });
      prefetchNearbyWeeks();
    } finally {
      finishSlide();
    }
  }

  async function returnToCurrentWeek() {
    settling = true;
    try {
      await animateSlide('translateX(0px)');
    } finally {
      finishSlide();
    }
  }

  sectionEl.addEventListener('pointerdown', event => {
    swipeHandled = false;
    if (event.pointerType !== 'touch' || settling) return;
    if (!event.isPrimary) {
      if (swipe?.dragging) void returnToCurrentWeek();
      swipe = null;
      return;
    }
    swipe = { id: event.pointerId, x: event.clientX, y: event.clientY, dragging: false };
  });

  sectionEl.addEventListener('pointermove', event => {
    if (event.pointerId !== swipe?.id) return;
    const dx = event.clientX - swipe.x;
    const dy = event.clientY - swipe.y;
    if (!swipe.dragging && (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(dy) * 1.5)) return;
    swipe.dragging = true;
    showNeighbor(dx <= 0 ? 1 : -1);
    const width = track.clientWidth;
    track.style.transform = `translateX(${Math.max(-width, Math.min(width, dx))}px)`;
  });

  function endSwipe(event) {
    if (event.pointerId !== swipe?.id) return;
    const dx = event.clientX - swipe.x;
    const wasDragging = swipe.dragging;
    swipe = null;
    if (!wasDragging) return;
    swipeHandled = true;
    if (event.type === 'pointerup' && Math.abs(dx) >= 40) {
      void moveWeek(dx < 0 ? 1 : -1);
    } else {
      void returnToCurrentWeek();
    }
  }
  sectionEl.addEventListener('pointerup', endSwipe);
  sectionEl.addEventListener('pointercancel', endSwipe);

  // 스와이프 끝의 터치 클릭이 상세나 플래너를 열지 않도록 한다.
  sectionEl.addEventListener('click', event => {
    if (!swipeHandled || event.detail === 0) return;
    swipeHandled = false;
    event.preventDefault();
    event.stopPropagation();
  }, { capture: true });

  async function reloadWeek() {
    if (settling || swipe?.dragging) {
      refreshPending = true;
      return;
    }
    const load = ++weekLoad;
    const panel = activePanel;
    const offset = weekOffset;
    weekCache.clear();
    visitedWeekPanels.clear();
    try {
      const data = await getWeekData(offset);
      if (load !== weekLoad) return;
      if (panel !== activePanel) {
        void reloadWeek();
        return;
      }
      if (settling || swipe?.dragging) {
        refreshPending = true;
        return;
      }
      const selectedDate = panel.querySelector('.meeting-day-chip.is-selected')?.dataset.date;
      renderWeek(panel, offset, data, selectedDate);
      prefetchNearbyWeeks();
      return data.votes.length;
    } catch (err) {
      if (load === weekLoad && panel === activePanel) showWeekError(panel, err);
    }
  }

  renderNav(activePanel, weekOffset);
  _meetingReload = reloadWeek;
  const meetingReady = reloadWeek();
  if (focusMeeting) {
    const [week] = await Promise.allSettled([meetingReady, heroStatsReady, recentPlayReady, document.fonts?.ready]);
    if (week.status === 'fulfilled' && week.value === 0) {
      window.scrollTo({ top: document.scrollingElement.scrollHeight, behavior: 'instant' });
    } else {
      sectionEl.scrollIntoView({ block: 'start', behavior: 'instant' });
    }
  }
})();
