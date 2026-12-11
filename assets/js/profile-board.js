// 프로필 본문과 내 보드 요약을 같은 표시 규칙으로 그린다.
const CottageProfileBoard = (() => {
  const _INTRO_FREQUENCY_LABELS = ['몇 달에 1회 이하','월 1회','월 2~3회','주 1회','주 2회','주 3회','주 4회 이상'];
  const _INTRO_COMPANION_LABELS = { friends:'친구·지인', partner:'연인·배우자', family:'가족', boardgame_group:'보드게임 모임·동호회', various:'상황에 따라 다양함' };
  const _INTRO_DAY_LABELS = { mon:'월', tue:'화', wed:'수', thu:'목', fri:'금', sat:'토', sun:'일', flexible:'유동적' };
  const _INTRO_GAME_TYPE_LABELS = { party:'파티·친목', mystery:'추리·미스터리', strategy:'전략·유로', thematic:'테마·몰입', cooperative:'협력', social_deduction:'마피아·블러핑', card_deckbuilding:'카드·덱빌딩', puzzle_abstract:'퍼즐·추상', campaign_legacy:'캠페인·레거시', any:'장르 무관' };
  const _INTRO_JOIN_SOURCE_LABELS = { store_visit:'매장 방문', friend_referral:'지인 추천', cottage_homepage:'코티지 홈페이지', open_chat_search:'오픈카톡 검색', daangn:'당근 동호회·광고', naver_place:'네이버(플레이스) 검색', social_media:'인스타그램·기타 SNS' };
  const _INTRO_DEPTH_OPTIONS = { intro:{name:'입문 · 추천',start:1,end:1.5}, light:{name:'라이트 · 패밀리',start:1.5,end:2.5}, strategy:{name:'전략 · 매니아',start:2.5,end:3.5}, hardcore:{name:'하드코어',start:3.5,end:5} };
  const _formatDepthRanges = values => {
    const ordered = ['intro','light','strategy','hardcore'].filter(code => (values || []).includes(code));
    const groups = []; ordered.forEach(code => { const item = _INTRO_DEPTH_OPTIONS[code]; const last = groups.at(-1); if (last && last.end === item.start) last.end = item.end; else groups.push({start:item.start,end:item.end}); });
    return groups.map(group => `${group.start.toFixed(1)}~${group.end.toFixed(1)}`).join(' · ');
  };
  const _depthNames = values => (values || []).map(code => _INTRO_DEPTH_OPTIONS[code]?.name).filter(Boolean).join(' · ');
  const _formatPrimaryDepthNames = values => {
    const ordered = ['intro','light','strategy','hardcore'].filter(code => (values || []).includes(code));
    if (ordered.length <= 1) return _depthNames(ordered);
    return ordered.map(code => ({ intro:'입문', light:'라이트', strategy:'매니아', hardcore:'하드코어' })[code]).join(' · ');
  };
  const _INTRO_CLOCKTOWER_LABELS = { love:'매우 좋아함', interested:'기회가 되면 참여하고 싶음', curious:'아직 모르지만 해보고 싶음', not_preferred:'별로 선호하지 않음', no:'참여하고 싶지 않음' };
  const _INTRO_DAY_LABELS_EXTENDED = { ..._INTRO_DAY_LABELS, holiday:'공휴일' };
  const _introLabels = (values, map) => (values || []).map(value => map[value] || value).join(', ');

  // 룰 설명 가능(can_explain_rules) — 취향·모임 보드 공유(meeting_game_prefs). game_id는 슬러그.
  const _makeRuleSet = d => new Set((d?.ruleGames || []).map(g => g.game_id ? `id:${g.game_id}` : `cn:${g.custom_name || ''}`));

  function _buildTasteGameItems(games, ruleSet, limit, listId, played, editOnly) {
    if (!games.length) return '<p class="taste-game-empty">아직 추가된 게임이 없어요</p>';
    const renderItem = g => {
      const gd = g.game_id ? window.gameData?.[g.game_id] : null;
      const name = gd?.title?.display || gd?.title?.owned || gd?.title?.bgg || g.custom_name || g.game_id;
      const thumb = gd?.images?.thumbnail
        ? `<img class="taste-game-thumb" src="${escH(gd.images.thumbnail)}" alt="">`
        : '<span class="taste-game-thumb-empty"></span>';
      const image = gd ? `<button type="button" class="taste-game-open" data-open-profile-game="${escH(g.game_id)}"
        aria-label="${escH(name)} 게임 정보 보기">${thumb}</button>` : thumb;
      const ruleKey = g.game_id ? `id:${g.game_id}` : `cn:${g.custom_name || ''}`;
      const ruleOn = ruleSet.has(ruleKey) ? ' is-on' : '';
      const gameId = g.game_id || (g.game_key?.startsWith('raw:') ? g.game_key.slice(4) : null);
      const gidAttr = gameId ? ` data-game-id="${escH(gameId)}"` : '';
      const cnAttr = g.custom_name ? ` data-custom-name="${escH(g.custom_name)}"` : '';
      const remove = '<button class="taste-game-del" type="button" title="삭제">✕</button>';
      const actions = played
        ? (!gd && !g.has_record ? editOnly(remove) : '')
        : editOnly(`<button class="mb-rule-btn${ruleOn}" type="button" title="룰 설명 가능">📖</button>${remove}`);
      return `<div class="taste-game-item"${gidAttr}${cnAttr}>${image}<span class="taste-game-name">${escH(name)}</span>${actions}</div>`;
    };
    if (games.length <= limit) return games.map(renderItem).join('');
    return `${games.slice(0, limit).map(renderItem).join('')}<div id="${listId}More" class="taste-game-more-wrap" hidden>${games.slice(limit).map(renderItem).join('')}</div>`;
  }

  function _buildProfileGameLists(d, readOnly) {
    const editOnly = html => readOnly ? '' : html;
    const ruleSet = _makeRuleSet(d);
    const playedGames = [...(d.playedGames || [])].sort((a, b) =>
      String(b.played_at || '').localeCompare(String(a.played_at || '')) || _profileGameName(a).localeCompare(_profileGameName(b), 'ko'));
    const lists = [
      ['liked', '❤️ 좋아하는 게임', d.likedGames || [], 4],
      ['curious', '👀 해보고 싶은 게임', d.curiousGames || [], 4],
      ['played', '✓ 해본 게임', playedGames, 2],
    ];
    return lists.map(([reaction, label, games, limit]) => {
      const listId = `taste${reaction}List`;
      const add = reaction === 'played' ? '' : editOnly(`<button class="taste-add-btn taste-add-btn--inline" id="taste${reaction}AddBtn" type="button">+ 게임 추가</button>`);
      const more = games.length > limit ? `<button class="taste-more-btn" data-taste-list="${listId}" type="button"
        aria-controls="${listId}More" aria-expanded="false">전체보기 ▼</button>` : '';
      return `<div class="taste-game-section${reaction === 'liked' ? ' profile-taste-games-section' : ''}" data-profile-reaction="${reaction}">
        <div class="profile-taste-subtitle profile-taste-games-header"><span>${label} <span class="taste-count" id="taste${reaction}Count">${games.length}개</span></span> ${add}${more}</div>
        <div class="taste-game-list" id="${listId}">${_buildTasteGameItems(games, ruleSet, limit, listId, reaction === 'played', editOnly)}</div>
      </div>`;
    }).join('');
  }

  const gameListFields = { liked: 'likedGames', curious: 'curiousGames', played: 'playedGames' };
  const gameListKey = ({ game_id, custom_name, game_key }) => game_key
    || (game_id ? `id:${game_id}` : `name:${String(custom_name || '').trim().normalize('NFC').toLowerCase()}`);

  function applyGameReaction(data, { before, state }) {
    const game = state || before;
    if (!game?.game_key) return [];
    return Object.entries(gameListFields).filter(([reaction, field]) => {
      const games = data[field] || [];
      const index = games.findIndex(row => gameListKey(row) === game.game_key
        || (game.game_id && row.game_id === game.game_id)
        || (!game.game_id && !row.game_id && row.custom_name === game.custom_name));
      if (!state?.[reaction] && index < 0) return false;
      if (state?.[reaction] && index >= 0 && reaction !== 'played' && before?.[reaction]) return false;
      const next = [...games];
      if (index >= 0) next.splice(index, 1);
      if (state?.[reaction]) next.unshift(state);
      data[field] = next;
      return true;
    }).map(([reaction]) => reaction);
  }

  function updateGameLists(root, data, readOnly, changed) {
    const template = document.createElement('template');
    template.innerHTML = _buildProfileGameLists(data, readOnly);
    for (const reaction of changed) {
      const selector = `[data-profile-reaction="${reaction}"]`;
      const section = root.querySelector(selector);
      const next = template.content.querySelector(selector);
      if (!section || !next) continue;
      section.querySelector('.taste-count').textContent = next.querySelector('.taste-count').textContent;
      const list = section.querySelector('.taste-game-list');
      const nextList = next.querySelector('.taste-game-list');
      let more = section.querySelector('[data-taste-list]');
      let rest = list.querySelector('.taste-game-more-wrap');
      const nextMore = next.querySelector('[data-taste-list]');
      if (nextMore && !more) {
        section.querySelector('.profile-taste-games-header').append(nextMore);
        more = nextMore;
        rest = nextList.querySelector('.taste-game-more-wrap').cloneNode(false);
        list.append(rest);
      }
      const rows = [...list.querySelectorAll('.taste-game-item')];
      const byGame = new Map(rows.map(row => [JSON.stringify([row.dataset.gameId, row.dataset.customName]), row]));
      const nextRows = [...nextList.querySelectorAll('.taste-game-item')];
      const hiddenRows = nextList.querySelector('.taste-game-more-wrap');
      const kept = new Set();
      let head = list.firstElementChild;
      let tail = rest?.firstElementChild;
      for (const candidate of nextRows) {
        const key = JSON.stringify([candidate.dataset.gameId, candidate.dataset.customName]);
        const row = byGame.get(key) || candidate;
        if (hiddenRows?.contains(candidate)) {
          if (row !== tail) rest.insertBefore(row, tail || null);
          tail = row.nextElementSibling;
        } else {
          if (row !== head) list.insertBefore(row, head || rest || null);
          head = row.nextElementSibling;
        }
        kept.add(row);
      }
      for (const row of rows) if (!kept.has(row)) row.remove();
      list.querySelector('.taste-game-empty')?.remove();
      if (!nextRows.length) list.append(nextList.querySelector('.taste-game-empty'));
      if (!nextMore) {
        more?.remove();
        rest?.remove();
      }
    }
  }

  const _profileGameName = game => {
    const gameId = game?.game_id || game?.gameId || null;
    const gd = gameId ? window.gameData?.[gameId] : null;
    return gd ? (gd.title?.display || gd.title?.owned || gd.title?.bgg || String(gameId))
      : (game?.custom_name || game?.customName || String(gameId || ''));
  };
  const _profileInfoRowHtml = (label, value) => `<div class="profile-info-row"><span class="profile-info-label">${label}</span><span class="profile-info-value${value ? '' : ' is-empty'}">${value ? escH(value) : '미입력'}</span></div>`;
  const _buildHardestGamesHtml = (games, editOnly) => {
    if (!games.length) return `<p class="profile-hardest-empty">${editOnly('해본 게임 중 어려웠던 게임을 추가해보세요') || '등록된 게임이 없어요'}</p>`;
    return games.map(game => {
      const name = _profileGameName(game);
      const gameId = game.game_id || '';
      const customName = game.custom_name || '';
      return `<div class="profile-hardest-item" data-game-id="${escH(gameId)}" data-custom-name="${escH(customName)}">
        <span class="profile-hardest-order">${Number(game.sort_order) || ''}</span>
        <span class="profile-hardest-name">${escH(name)}</span>
        ${editOnly('<button class="profile-hardest-remove" type="button" title="삭제">✕</button>')}
      </div>`;
    }).join('');
  };

  // 내 프로필 보드 정본: 최신 데이터 전체를 3단 게임 취향까지 읽기 전용으로 보여준다.
  function _buildProfileBoardInnerHtml(d, readOnly) {
    const editOnly = html => readOnly ? '' : html;
    const _gameRangeNames = values => (values || []).includes('any')
      ? _INTRO_GAME_TYPE_LABELS.any
      : _introLabels(values, _INTRO_GAME_TYPE_LABELS);
    const _profileTier = (label, value, range = '') => `
      <div class="profile-taste-tier">
        <span class="profile-taste-tier-label">${label}</span>
        <span class="profile-taste-tier-value${value ? '' : ' is-empty'}">${value ? escH(value) : '미입력'}${range ? `<small>${escH(range)}</small>` : ''}</span>
      </div>`;
    const hardestGames = d.hardestGames || [];
    const availableStructured = window.CottageDB?.formatMemberIntroAvailability?.(d.availableDays, d.availableTimes) || [
      _introLabels(d.availableDays, _INTRO_DAY_LABELS_EXTENDED),
      window.CottageDB?.formatMemberIntroTimes?.(d.availableTimes) || _introLabels(d.availableTimes, {}),
    ].filter(Boolean).join(' · ');
    const usualStructured = window.CottageDB?.formatMemberIntroAvailability?.(d.usualPlayDays, d.usualPlayTimes) || [
      _introLabels(d.usualPlayDays, _INTRO_DAY_LABELS_EXTENDED),
      window.CottageDB?.formatMemberIntroTimes?.(d.usualPlayTimes) || _introLabels(d.usualPlayTimes, {}),
    ].filter(Boolean).join(' · ');
    const avoidTypes = d.avoidGameTypes || [];
    const avoidDepths = d.avoidGameDepths || [];
    return `
    ${d.expectation
      ? `<section class="profile-info-section profile-expectation-section">
      <div class="profile-main-title">코티지에서 함께 게임할 때</div>
      <p class="profile-expectation-text">${escH(d.expectation)}</p>
    </section>`
      : (editOnly(`<section class="profile-info-section profile-expectation-section">
      <div class="profile-main-title">코티지에서 함께 게임할 때</div>
      <p class="profile-info-value is-empty">아직 작성하지 않았어요</p>
    </section>`))}
    <section class="profile-info-section profile-usual-play-section">
      <div class="profile-main-title">평소 플레이</div>
      <div class="profile-info-list">
        ${_profileInfoRowHtml('평균 플레이 빈도', d.averagePlayFrequency != null ? _INTRO_FREQUENCY_LABELS[d.averagePlayFrequency] : '')}
        ${_profileInfoRowHtml('주로 함께하는 사람', _introLabels(d.companionTypes, _INTRO_COMPANION_LABELS))}
        ${_profileInfoRowHtml('주로 플레이하는 때', usualStructured)}
        ${_profileInfoRowHtml('거주 지역', d.location || '')}
        ${_profileInfoRowHtml('가입 경로', _introLabels(d.joinSources, _INTRO_JOIN_SOURCE_LABELS))}
      </div>
    </section>
    <section class="profile-info-section profile-meeting-play-section">
      <div class="profile-main-title">모임 참여 페이스</div>
      <div class="profile-info-list">
        ${_profileInfoRowHtml('참여 가능 빈도', _introFrequencyRange(d.possibleFrequencyMin, d.possibleFrequencyMax))}
        ${_profileInfoRowHtml('원하는 참여 빈도', _introFrequencyRange(d.desiredFrequencyMin, d.desiredFrequencyMax))}
        ${_profileInfoRowHtml('참여 가능한 때', availableStructured || d.available || '')}
      </div>
    </section>
    <section class="profile-info-section profile-taste-section">
      <div class="profile-main-title">게임 취향</div>
      <div class="profile-taste-group">
        <div class="profile-taste-subtitle">게임 유형</div>
        ${_profileTier('주 취향', _introLabels(d.preferredGameTypes, _INTRO_GAME_TYPE_LABELS))}
        ${_profileTier('즐기는 범위', _gameRangeNames(d.gameTypeRange))}
        ${_profileTier('꺼림 유형', avoidTypes.includes('none') ? '없음' : _introLabels(avoidTypes, {}))}
      </div>
      <div class="profile-taste-group">
        <div class="profile-taste-subtitle">게임 난이도</div>
        ${_profileTier('주 난이도', _formatPrimaryDepthNames(d.preferredGameDepths), _formatDepthRanges(d.preferredGameDepths))}
        ${_profileTier('즐기는 범위', _formatPrimaryDepthNames(d.gameDepthRange), _formatDepthRanges(d.gameDepthRange))}
        ${_profileTier('꺼림 난이도', avoidDepths.length ? _depthNames(avoidDepths) : '없음', _formatDepthRanges(avoidDepths))}
      </div>
      ${d.clocktowerPreference ? `<div class="profile-taste-clocktower">${_profileInfoRowHtml('시계탑 선호', _INTRO_CLOCKTOWER_LABELS[d.clocktowerPreference] || d.clocktowerPreference)}</div>` : ''}
      </div>
      <div class="profile-taste-subsection profile-taste-hardest-block">
      <div class="profile-experience-block">
      <div class="profile-experience-head"><span>가장 어려웠던 게임</span></div>
        <div class="profile-hardest-list">${_buildHardestGamesHtml(hardestGames, editOnly)}</div>
        <p class="profile-experience-hint">실제로 플레이해본 범위를 보여줘요.</p>
      </div>
      </div>
    ${!readOnly && window.CottageDB?.isPreviewGameStatus?.() ? '<p class="profile-status-preview">미리보기에서 바꾼 상태는 이 브라우저에만 저장돼요.</p>' : ''}
    <div class="profile-status-games">${_buildProfileGameLists(d, readOnly)}</div>
    </section>
    <div class="profile-board-action-row">
      ${editOnly(`<button class="profile-board-edit-link" data-board-frame-src="/pages/club/club-intro.html?embed=1&wizard=1#embed=1&wizard=1" data-board-frame-title="${d.questionnaireCompletedAt ? '프로필 수정' : '프로필 작성'}" data-board-frame-wizard="true" data-board-frame-wizard-presentation="parent-surface" type="button">${d.questionnaireCompletedAt ? '프로필 수정' : '프로필 작성'}</button>`)}
      <a class="profile-board-page-link" href="/pages/club/club-intro.html">모임원 프로필 페이지 &gt;</a>
    </div>`;
  }
  const _introFrequencyRange = (min, max) => {
    if (min == null || max == null) return '';
    return min === max ? _INTRO_FREQUENCY_LABELS[min] : `${_INTRO_FREQUENCY_LABELS[min]} ~ ${_INTRO_FREQUENCY_LABELS[max]}`;
  };

  // 프로필 보드 미리보기 카드 요약: 주 취향만 빠르게 확인한다. 예전엔 패널 오픈 시 1회 문자열이라 서브시트에서 게임을 추가해도
  // 카드는 옛 개수 그대로였다(들어가면 4개, 나오면 3개). 이제 _boardData(취향·모임 공용
  // 단일 소스)를 받는 함수이고, 변경이 일어난 자리에서 _syncTasteCard()로 다시 그린다.
  const _profileCardDetailRowHtml = (label, value) => value
    ? `<span class="profile-card-detail-row"><b>${escH(label)}:</b> <span class="profile-card-detail-value">${escH(value)}</span></span>`
    : '';
  const _tasteCardSummaryHtml = (d) => {
    const types = (d.preferredGameTypes || []).map(value => _INTRO_GAME_TYPE_LABELS[value] || value);
    const depthLabel = _formatPrimaryDepthNames(d.preferredGameDepths);
    const possibleFrequency = _introFrequencyRange(d.possibleFrequencyMin, d.possibleFrequencyMax);
    const available = window.CottageDB?.formatMemberIntroAvailability?.(d.availableDays, d.availableTimes)
      || [_introLabels(d.availableDays, _INTRO_DAY_LABELS_EXTENDED), window.CottageDB?.formatMemberIntroTimes?.(d.availableTimes)].filter(Boolean).join(' · ')
      || d.available
      || '';
    const bio = d.expectation || d.bio || '';
    return `${bio ? `<span class="profile-card-bio-row">${escH(bio)}</span>` : ''}
      ${(types.length || depthLabel) ? `<span class="profile-card-summary-group profile-card-summary-group--taste">${_profileCardDetailRowHtml('주 취향', types.join(' · '))}${_profileCardDetailRowHtml('주 난이도', depthLabel)}</span>` : ''}
      ${(possibleFrequency || available) ? `<span class="profile-card-summary-group profile-card-summary-group--meeting">${_profileCardDetailRowHtml('참여 가능 빈도', possibleFrequency)}${_profileCardDetailRowHtml('참여 가능한 때', available)}</span>` : ''}
      <span class="profile-card-games-row">좋아하는 게임 ${(d.likedGames || []).length} · 해보고 싶은 게임 ${(d.curiousGames || []).length}</span>`;
  };

  return {
    renderBoard: _buildProfileBoardInnerHtml,
    renderGameLists: _buildProfileGameLists,
    applyGameReaction,
    updateGameLists,
    renderSummary: _tasteCardSummaryHtml,
    resolveGameName: _profileGameName,
    makeRuleSet: _makeRuleSet,
  };
})();
