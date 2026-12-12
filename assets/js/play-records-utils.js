// play-records-utils.js
// game-reviews.html, club-history.html 공통 유틸
// 전역 노출: window.parsePhotoUrls / window.buildPhotoHtml / window.openLightbox
//            window.toInitials / window.hangulMatch / window.attachAc
//            window.initTagInput / window.buildPhotoItemAdder / window.revokePhotoGridBlobs
//            window.getGameKeyById / window.renderCrossBackLink / window.normalizeNick
//            window.buildRecordCaption / window.copyCaption / window.trackMoreMenu
//            window.buildPlayPeopleHtml / window.bindPlayRecordPeople

(function () {
  function _escAttr(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;');
  }

  // DB의 game_id(gameKey 슬러그 또는 BGG ID) → gameData 키.
  // openLightbox의 gameThumbs/gameKeys를 만들려면 호출부마다 필요해서 여기 둔다
  // (원래 kakao-auth.js 지역함수였음 — 사본을 늘리지 않고 단일 소스로 공유).
  let indexedGameData;
  let gameKeysByBggId;
  function getGameKeyById(gameId) {
    const gameData = window.gameData;
    if (!gameId || !gameData) return null;
    if (gameData[gameId]) return gameId;
    if (indexedGameData !== gameData) {
      indexedGameData = gameData;
      gameKeysByBggId = new Map();
      for (const [key, game] of Object.entries(gameData)) {
        const id = String(game.bgg?.id);
        if (!gameKeysByBggId.has(id)) gameKeysByBggId.set(id, key);
      }
    }
    return gameKeysByBggId.get(String(gameId)) ?? null;
  }

  function openRecordGameInfo(gameId, gameKeys = []) {
    if (!gameId) return;
    window.ensureGameSheet?.();
    window.openGameSheet?.(getGameKeyById(gameId) || gameId, false, null, false, { gameKeys });
  }

  function openRecordGameDetail(gameId) {
    if (!gameId) return;
    window.ensureGameSheet?.();
    window.openGameRecordSheet?.(getGameKeyById(gameId) || gameId);
  }

  document.addEventListener('click', event => {
    const button = event.target.closest('button[data-record-game-info]');
    if (!button) return;
    const list = button.closest('[data-record-game-list]');
    const gameKeys = list ? [...new Set(Array.from(list.querySelectorAll('[data-record-game-info]'), item =>
      getGameKeyById(item.dataset.recordGameInfo) || item.dataset.recordGameInfo).filter(Boolean))] : [];
    openRecordGameInfo(button.dataset.recordGameInfo, gameKeys);
  });

  function parsePhotoUrls(raw) {
    if (!raw) return [];
    if (raw.trimStart().startsWith('[')) {
      try { return JSON.parse(raw).filter(Boolean); } catch (_) {}
      // 파싱 실패 시 아래 return [raw]로 폴백 — supabase-client.js의 같은 필드 처리와 동일하게
      // "사진 1장은 배열이 아니라 단일 URL 문자열"인 경우를 그대로 통과시킨다(에러 아님)
    }
    return [raw];
  }

  function formatPlayDateLabel(value) {
    if (!value) return '';
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) return '';
    const kst = new Date(date.getTime() + 9 * 3600000);
    const weekday = '일월화수목금토'[kst.getUTCDay()];
    return `${kst.toISOString().slice(2, 10).replaceAll('-', '.')}(${weekday})`;
  }

  function buildPhotoHtml(photoUrls, recordId, canDelPhoto) {
    if (!photoUrls.length) return '';
    const SHOW = 3;
    const more = photoUrls.length - SHOW;
    const allAttr = _escAttr(JSON.stringify(photoUrls));
    return `<div class="pr-rec-photo-wrap" data-urls="${allAttr}">
      ${photoUrls.map((u, i) => `<div class="pr-rec-photo-item${i >= SHOW ? ' sheet-photo-hidden' : ''}"><img class="pr-rec-photo" src="${_escAttr(u)}" alt="사진" width="106" height="80" loading="lazy" data-idx="${i}">${canDelPhoto ? `<button aria-label="사진 빼기" class="pr-rec-photo-del" data-id="${recordId}" data-url="${_escAttr(u)}" type="button">×</button>` : ''}</div>`).join('')}
      ${more > 0 ? `<div class="pr-rec-photo-more">+${more}장</div>` : ''}
    </div>`;
  }

  function buildPlayRecordReviewHtml(review, { recordId, canManage = false } = {}) {
    const linked = recordId != null;
    const text = linked ? review.comment_text : review.review_text;
    if (!text) return '';
    const esc = window.escH;
    const identity = review.user_id ? ` data-user-id="${esc(review.user_id)}" data-identity-user-id="${esc(review.user_id)}"` : '';
    const name = review.nickname ? `<span class="pr-rec-reviewer"${identity}>${esc(review.nickname)}</span> ` : '';
    const menu = canManage ? '<span class="pr-rev-menu-wrap"><button class="pr-rev-menu-btn" type="button" aria-label="게임평 수정·삭제">⋯</button><span class="pr-rev-menu"><button class="pr-rev-edit" type="button">✏️ 수정</button><button class="pr-rev-del" type="button">✕ 삭제</button></span></span>' : '';
    const attributes = linked ? ` data-comment-id="${esc(review.id)}" data-record-id="${esc(recordId)}"` : '';
    const content = linked ? `<span class="pr-rev-text">${esc(text)}</span>` : esc(text);
    return `<p class="pr-rec-review${linked ? ' pr-rec-review--linked' : ''}${canManage ? ' pr-rec-review--managed' : ''}"${attributes}>${menu}${name}${content}</p>`;
  }

  function buildPlayRecordDetailsHtml(record, reviewsHtml, canDeletePhoto = false) {
    const photos = buildPhotoHtml(parsePhotoUrls(record.photo_url), record.id, canDeletePhoto);
    return `${photos}<div class="pr-rec-reviews">${reviewsHtml}</div>`;
  }

  // 공유 기록 썸네일만 새 요청으로 재시도한다. 라이트박스는 data-urls의 원본을 사용한다.
  document.addEventListener('error', event => {
    const img = event.target;
    if (!img.matches?.('.pr-rec-photo-wrap img.pr-rec-photo')) return;
    const url = new URL(img.src);
    if (!img.dataset.photoRetry && url.origin === window.SUPABASE_CONFIG?.url &&
        url.pathname.startsWith('/storage/v1/object/public/play-photos/')) {
      img.dataset.photoRetry = 'true';
      img.loading = 'eager';
      url.searchParams.set('previewRetry', '1');
      img.src = url.href;
      return;
    }
    img.classList.add('is-photo-unavailable');
  }, true);

  // 플레이기록의 사람 표시는 기록 작성자와 participant 입력 텍스트를 다른 의미로 다룬다.
  // 작성자는 stable user_id가 있으면 직접 연결하고 항상 먼저 보인다. player_names는 전체 입력
  // 목록 그대로 두고, 공백을 뺀 이름이 같으면 화면에는 첫 이름만 표시한다.
  // 이름과 회원 ID의 연결은 기존 resolver가 결정한다.
  function buildPlayPeopleHtml(record, opts = {}) {
    const esc = typeof opts.esc === 'function' ? opts.esc : (window.escH || (value => String(value ?? '')));
    const authorNickname = String(record?.nickname || '').trim();
    const authorUserId = String(record?.user_id || '').trim();
    const withoutWhitespace = name => name.replace(/\s+/gu, '');
    const seen = new Set([withoutWhitespace(authorNickname)]);
    const names = String(record?.player_names || '').split(',').map(token => token.trim()).filter(token => {
      const key = withoutWhitespace(token);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    const person = (nickname, userId, isAuthor) => {
      const resolvedId = userId || opts.interactiveNames?.get(window.normalizeNick(nickname));
      const identity = resolvedId ? ` data-identity-user-id="${_escAttr(resolvedId)}" data-identity-icon-variant="participant"` : '';
      const tag = opts.interactiveNames && resolvedId ? 'button' : 'span';
      const action = tag === 'button' ? ` type="button" aria-haspopup="dialog" aria-label="${_escAttr(nickname)}"` : '';
      return `<${tag}${action} class="pr-rec-tag pr-tag-who pr-rec-recorder${isAuthor ? ' pr-tag-who-first' : ''}" data-nick="${_escAttr(nickname)}"${identity}>${esc(nickname)}</${tag}>`;
    };
    return [
      authorNickname ? person(authorNickname, authorUserId, true) : '',
      ...names.map(nickname => person(nickname, '', false)),
    ].filter(Boolean).join('');
  }

  function bindPlayRecordPeople(root, nickUserMap, openProfile = userId => window.openOtherProfileSheet?.(userId)) {
    root.querySelectorAll('.pr-tag-who[data-nick]').forEach(host => {
      const userId = host.dataset.identityUserId || nickUserMap.get(window.normalizeNick(host.dataset.nick));
      if (!userId) return;
      host.dataset.identityUserId = String(userId);
      host.dataset.identityIconVariant = 'participant';
      host.style.cursor = 'pointer';
      host.addEventListener('click', event => {
        event.stopPropagation();
        openProfile(userId);
      });
    });
  }

  // 플레이기록 점수 표시의 기존 게시판 규칙을 공용화한다. 숫자로만 이뤄진 여러 점수는
  // slash와 단위를 한 번으로 정리하되, 협력승리 같은 자유 문자열은 기존 끝문자 판단을 보존한다.
  function formatPlayScore(raw) {
    const score = String(raw ?? '').trim();
    if (!score) return '';
    const parts = score.split('/').map(part => part.trim());
    if (parts.length > 1 && parts.every(part => /^\d+점?$/.test(part))) {
      return `${parts.map(part => part.replace(/점$/, '')).join(' / ')}점`;
    }
    return /\d$/.test(score) ? `${score.replace(/점$/, '')}점` : score;
  }

  // 기록 행(.pr-rec-row) 사진 라이트박스 — 캡션 + 좌하단 게임 썸네일 + (내 기록이면) 삭제.
  // 기록 허브·동호회 기록이 공유. 한 기록의 사진만 띄우므로 게임·소유권이 전 장에 동일 →
  // gameThumbs/gameKeys는 같은 값으로 채운다.
  // 필요 DOM: wrap[data-urls] · row[data-id][data-record] (record에 gameId·mine 포함)
  // opts: { buildCaption?: (rec) => string, onAfterDelete?: (recId, newPhotoUrl) => void, gameInfo?: boolean }
  function openRecordLightbox(wrap, row, startIdx, opts) {
    let urls = [];
    try { urls = JSON.parse(wrap?.dataset.urls || '[]'); } catch (e) { console.error('[openRecordLightbox] urls 파싱', e); }
    if (!urls.length) return;
    let rec = {};
    try { rec = JSON.parse(row?.dataset.record || '{}'); } catch (e) { console.error('[openRecordLightbox] record 파싱', e); }

    const gameKey = rec.gameId ? getGameKeyById(rec.gameId) : null;
    const thumb = gameKey ? (window.gameData?.[gameKey]?.images?.thumbnail || null) : null;

    const lbOpts = {
      caption: opts?.buildCaption?.(rec) || '',
      gameThumbs: urls.map(() => thumb),
      gameKeys: urls.map(() => gameKey),
      onGameClick: opts?.gameInfo ? openRecordGameInfo : openRecordGameDetail,
    };

    // deletable을 생략하면 openLightbox가 '전부 삭제 가능'으로 처리하므로,
    // 남의 기록에 삭제버튼이 뜨지 않도록 내 기록일 때만 onDelete를 넘긴다.
    if (rec.mine) {
      lbOpts.onDelete = async delIdx => {
        const recId = row?.dataset.id;
        if (!recId || !window.CottageDB) return;
        const rem = urls.filter((_, i) => i !== delIdx);
        const newUrl = rem.length === 0 ? null : rem.length === 1 ? rem[0] : JSON.stringify(rem);
        const res = await window.CottageDB.updateGamePlay(recId, { photo_url: newUrl });
        if (res?.error) { console.error('[openRecordLightbox] 사진 삭제', res.error); alert('사진 삭제에 실패했습니다.'); return; }
        opts?.onAfterDelete?.(recId, newUrl);
      };
    }
    openLightbox(urls, startIdx, lbOpts);
  }

  function openLightbox(urls, startIdx, opts) {
    if (!urls || !urls.length) return;
    let cur = ((startIdx || 0) + urls.length) % urls.length;

    const lb = document.createElement('div');
    lb.className = 'pr-lightbox';
    let activeViewToken = window.pushActiveView?.(window.COTTAGE_ACTIVE_VIEWS?.['photo-lightbox']?.key);

    const img = document.createElement('img');
    img.className = 'pr-lightbox-img';
    img.addEventListener('click', e => e.stopPropagation());

    const close = document.createElement('button');
    close.className = 'pr-lightbox-close'; close.type = 'button'; close.textContent = '✕';

    const prev = document.createElement('button');
    prev.className = 'pr-lightbox-nav pr-lightbox-prev'; prev.type = 'button'; prev.textContent = '‹';

    const next = document.createElement('button');
    next.className = 'pr-lightbox-nav pr-lightbox-next'; next.type = 'button'; next.textContent = '›';

    const counter = document.createElement('div');
    counter.className = 'pr-lightbox-counter';

    const cap = (opts?.captions || opts?.caption) ? document.createElement('div') : null;
    if (cap) cap.className = 'pr-lightbox-caption';
    const recordLink = cap && opts?.showRecordLink ? document.createElement('button') : null;
    if (recordLink) {
      recordLink.type = 'button';
      recordLink.className = 'pr-lightbox-record';
      recordLink.setAttribute('aria-haspopup', 'dialog');
      recordLink.addEventListener('click', () => {
        closeLb();
        openRecordGameDetail(opts.gameKeys[cur]);
      });
      cap.append(recordLink);
    }

    const delBtn = opts?.onDelete ? document.createElement('button') : null;
    if (delBtn) {
      delBtn.className = 'pr-lightbox-del';
      delBtn.type = 'button';
      delBtn.textContent = '삭제';
    }

    // 좌하단 게임 썸네일은 기본으로 게임정보를 연다. 기록 행 라이트박스는 기존 기록 진입을 유지한다.
    const gameThumb = opts?.gameThumbs ? document.createElement('button') : null;
    const gameThumbImage = gameThumb ? document.createElement('img') : null;
    if (gameThumb) {
      gameThumb.type = 'button';
      gameThumb.className = 'pr-lightbox-game-thumb';
      gameThumb.setAttribute('aria-label', opts.onGameClick === openRecordGameDetail ? '게임 기록 열기' : '게임 정보 열기');
      gameThumb.setAttribute('aria-haspopup', 'dialog');
      gameThumbImage.alt = '';
      gameThumb.append(gameThumbImage);
      gameThumb.addEventListener('click', () => {
        const key = opts.gameKeys ? opts.gameKeys[cur] : null;
        if (!key) return;
        closeLb();
        const openGame = opts.onGameClick || openRecordGameInfo;
        openGame(key);
      });
    }

    function show(idx) {
      cur = ((idx % urls.length) + urls.length) % urls.length;
      img.src = urls[cur];
      const multi = urls.length > 1;
      prev.style.display = multi ? '' : 'none';
      next.style.display = multi ? '' : 'none';
      counter.textContent = multi ? `${cur + 1} / ${urls.length}` : '';
      if (cap) {
        const text = opts.captions ? (opts.captions[cur] || '') : (opts.caption || '');
        (recordLink || cap).innerHTML = text;
        if (recordLink) recordLink.disabled = !opts.gameKeys?.[cur];
      }
      if (delBtn) {
        const canDel = !opts.deletable || opts.deletable[cur];
        delBtn.style.display = canDel ? '' : 'none';
      }
      if (gameThumb) {
        const turl = opts.gameThumbs[cur];
        if (turl) { gameThumbImage.src = turl; gameThumb.style.display = ''; }
        else gameThumb.style.display = 'none';
      }
    }

    function closeLb() {
      document.removeEventListener('keydown', onKey);
      window.popActiveView?.(activeViewToken);
      activeViewToken = null;
      lb.remove();
      if (window.parent !== window) window.parent.postMessage({ type: 'cottage-lightbox-close' }, '*');
    }

    if (delBtn) {
      delBtn.addEventListener('click', e => {
        e.stopPropagation();
        if (confirm('이 사진을 삭제할까요?')) { opts.onDelete(cur); closeLb(); }
      });
    }
    prev.addEventListener('click', e => { e.stopPropagation(); show(cur - 1); });
    next.addEventListener('click', e => { e.stopPropagation(); show(cur + 1); });
    close.addEventListener('click', closeLb);

    let touchStartX = 0;
    lb.addEventListener('touchstart', e => { touchStartX = e.touches[0].clientX; }, { passive: true });
    lb.addEventListener('touchend', e => {
      const dx = e.changedTouches[0].clientX - touchStartX;
      if (Math.abs(dx) > 40) show(dx < 0 ? cur + 1 : cur - 1);
    }, { passive: true });

    function onKey(e) {
      if (e.key === 'ArrowRight') show(cur + 1);
      else if (e.key === 'ArrowLeft') show(cur - 1);
      else if (e.key === 'Escape') closeLb();
    }
    document.addEventListener('keydown', onKey);

    lb.append(close, prev, img, next, counter);
    if (cap) lb.appendChild(cap);
    if (delBtn) lb.appendChild(delBtn);
    if (gameThumb) lb.appendChild(gameThumb);
    if (opts?.dim) lb.style.background = opts.dim;
    if (opts?.frame) {
      img.style.background = '#fff';
      img.style.padding = '16px';
      img.style.boxSizing = 'border-box';
      img.style.borderRadius = '12px';
    }
    document.body.appendChild(lb);
    if (window.parent !== window) window.parent.postMessage({ type: 'cottage-lightbox-open' }, '*');
    show(cur);
  }

  // 한글 초성 검색
  const _INITIALS = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
  function _escH(s) {   // GS5: 정본 위임 (supabase-client.js의 window.escH) — 호출시점 참조
    return window.escH(s);
  }

  function toInitials(str) {
    return [...str].map(ch => {
      const code = ch.charCodeAt(0);
      return (code >= 0xAC00 && code <= 0xD7A3)
        ? _INITIALS[Math.floor((code - 0xAC00) / 28 / 21)]
        : ch;
    }).join('');
  }

  function hangulMatch(target, query) {
    const t = target.toLowerCase(), q = query.toLowerCase();
    if (t.includes(q)) return true;
    if (/^[ㄱ-ㅎ]+$/.test(q)) return toInitials(target).includes(q);
    return false;
  }

  // 공용 자동완성 드롭다운
  function attachAc(input, getSuggestions, onSelect, listRef) {
    let list, focusedIdx = -1;
    if (listRef && listRef.classList.contains('pr-autocomplete-list')) {
      list = listRef;
    } else if (listRef) {
      list = document.createElement('div');
      list.className = 'pr-autocomplete-list';
      listRef.style.position = 'relative';
      listRef.appendChild(list);
    } else {
      const wrap = document.createElement('div');
      wrap.style.cssText = 'position:relative';
      input.parentNode.insertBefore(wrap, input);
      wrap.appendChild(input);
      list = document.createElement('div');
      list.className = 'pr-autocomplete-list';
      wrap.appendChild(list);
    }
    function render(matches) {
      list.innerHTML = ''; focusedIdx = -1;
      if (!matches.length) { list.classList.remove('is-open'); return; }
      matches.forEach(s => {
        const item = document.createElement('div');
        item.className = 'pr-autocomplete-item'; item.textContent = s;
        item.addEventListener('mousedown', e => {
          e.preventDefault();
          if (onSelect) { onSelect(s); } else { input.value = s; }
          list.classList.remove('is-open');
        });
        list.appendChild(item);
      });
      list.classList.add('is-open');
    }
    function updateFocus() {
      const items = [...list.querySelectorAll('.pr-autocomplete-item')];
      items.forEach((el, i) => el.classList.toggle('is-focused', i === focusedIdx));
      if (focusedIdx >= 0 && items[focusedIdx]) items[focusedIdx].scrollIntoView({ block: 'nearest' });
    }
    input.addEventListener('input', () => {
      const q = input.value.trim();
      if (!q) { render([]); return; }
      render(getSuggestions().filter(s => hangulMatch(s, q)));
    });
    input.addEventListener('focus', () => {
      const q = input.value.trim();
      if (!q) return;
      render(getSuggestions().filter(s => hangulMatch(s, q)));
    });
    input.addEventListener('keydown', e => {
      if (!list.classList.contains('is-open')) return;
      const items = [...list.querySelectorAll('.pr-autocomplete-item')];
      if (e.key === 'ArrowDown') { e.preventDefault(); focusedIdx = Math.min(focusedIdx + 1, items.length - 1); updateFocus(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); focusedIdx = Math.max(focusedIdx - 1, 0); updateFocus(); }
      else if (e.key === 'Enter' && focusedIdx >= 0) {
        e.preventDefault();
        const s = items[focusedIdx].textContent;
        items.forEach(el => el.classList.remove('is-focused'));
        focusedIdx = -1;
        list.classList.remove('is-open');
        if (onSelect) { onSelect(s); } else { input.value = s; }
      } else if (e.key === 'Escape') { list.classList.remove('is-open'); }
    });
    input.addEventListener('blur', () => setTimeout(() => list.classList.remove('is-open'), 150));
  }

  // 공용 태그칩 입력 초기화
  function initTagInput(wrap, hidden, initialValue, onAdd) {
    if (!wrap) return;
    const chips = wrap.querySelector('.tag-chips');
    const text = wrap.querySelector('.tag-text-input');
    function updateHidden() {
      hidden.value = [...chips.querySelectorAll('.tag-chip')].map(c => c.dataset.val).join(', ');
    }
    function addTag(val) {
      val = val.trim(); if (!val) return;
      if ([...chips.querySelectorAll('.tag-chip')].some(c => c.dataset.val.trim().toLowerCase() === val.toLowerCase())) return;
      const chip = document.createElement('span');
      chip.className = 'tag-chip'; chip.dataset.val = val;
      chip.innerHTML = _escH(val) + '<button aria-label="참여자 빼기" type="button" class="tag-chip-del">×</button>';
      chip.querySelector('.tag-chip-del').addEventListener('click', () => { chip.remove(); updateHidden(); });
      chips.appendChild(chip); updateHidden();
      if (onAdd) onAdd(val);
    }
    function triggerRefresh() { text.dispatchEvent(new Event('input', { bubbles: true })); }
    text.setAttribute('enterkeyhint', 'done');
    let _enterDone = false;
    text.addEventListener('keydown', e => {
      if (e.key === ' ' || e.key === 'Enter') {
        if (wrap.querySelector('.pr-autocomplete-item.is-focused')) { e.preventDefault(); return; }
        e.preventDefault();
        if (e.isComposing) { _enterDone = false; return; }
        const v = text.value.trim(); _enterDone = !!v;
        if (v) { addTag(v); text.value = ''; triggerRefresh(); text.focus(); }
      } else if (e.key === 'Backspace' && !text.value) {
        const last = chips.querySelector('.tag-chip:last-child');
        if (last) { last.remove(); updateHidden(); }
      }
    });
    text.addEventListener('keyup', e => {
      if (e.key === 'Enter' && !e.isComposing) {
        if (_enterDone) { _enterDone = false; return; }
        if (wrap.querySelector('.pr-autocomplete-item.is-focused')) return;
        const v = text.value.trim();
        if (v) { addTag(v); text.value = ''; triggerRefresh(); text.focus(); }
      }
    });
    wrap.addEventListener('click', () => text.focus());
    if (initialValue) initialValue.split(',').forEach(v => addTag(v));
    return value => {
      chips.replaceChildren();
      text.value = '';
      updateHidden();
      (value || '').split(',').forEach(addTag);
    };
  }

  // PU2: root(그리드/행/폼) 안의 blob: URL 전부 해제 — innerHTML='' 또는 .remove()로
  // 통째로 지우기 전에 호출해야 createObjectURL로 만든 blob이 페이지 수명 내내 누적되지 않음
  function revokePhotoGridBlobs(root) {
    if (!root) return;
    root.querySelectorAll('img').forEach(img => {
      if (img.src && img.src.startsWith('blob:')) URL.revokeObjectURL(img.src);
    });
  }

  // 공용 사진 그리드 아이템 추가 함수
  function buildPhotoItemAdder(grid, files, maxCount) {
    return async function(file) {
      if (maxCount && files.length >= maxCount) { alert(`사진은 최대 ${maxCount}장까지 추가할 수 있어요.`); return; }
      const resized = window.resizeImageFile ? await window.resizeImageFile(file) : file;
      files.push(resized);
      const item = document.createElement('div');
      item.className = 'pr-photo-item'; item.dataset.idx = String(files.length - 1);
      const img = document.createElement('img');
      img.src = URL.createObjectURL(resized);
      img.style.cursor = 'pointer';
      img.addEventListener('click', e => {
        e.stopPropagation();
        const allImgs = [...grid.querySelectorAll('.pr-photo-item img')];
        openLightbox(allImgs.map(i => i.src), allImgs.indexOf(img));
      });
      const del = document.createElement('button');
      del.type = 'button'; del.className = 'pr-photo-item-del'; del.textContent = '×';
      del.addEventListener('click', () => {
        URL.revokeObjectURL(img.src);
        const i = parseInt(item.dataset.idx);
        files.splice(i, 1); item.remove();
        grid.querySelectorAll('.pr-photo-item').forEach((el, j) => el.dataset.idx = j);
      });
      item.append(img, del); grid.appendChild(item);
    };
  }

  // ── 캡션 복사 (동호회 기록&사진 + 플레이기록 공용) ─────────────────────────
  // 캡션은 인스타·단톡에 그대로 붙여넣는 용도라 **실제로 쓰던 양식**을 따른다(2026-07-22 확정).
  // 게임 블록 3줄: 「게임명 (N인)」 / 「2시간30분」 / 「154 / 143 / 141점」.
  // 참여자 이름·해시태그·🎲 헤더는 넣지 않는다 — 앞뒤 인사말은 사람이 직접 쓴다.
  // ⚠️ player_count·play_time_min·score_note는 비어 있을 수 있고, 그 줄은 통째로 빠진다.
  // ⚠️ window에 formatPlayTime을 그대로 노출하지 않는다 — game-sheet.js에 같은 이름의
  //    전역 함수가 있고(「N분」 반환) 의미가 다르다.
  function _captionPlayTime(min) {
    const m = Number(min);
    if (!Number.isFinite(m) || m <= 0) return '';
    const h = Math.floor(m / 60), r = m % 60;
    if (!h) return `${r}분`;
    return r ? `${h}시간${r}분` : `${h}시간`;
  }

  // score_note는 자유 텍스트다 — 실측(70행)에 「154 / 143 / 141」뿐 아니라 「실패」·「1패 1승」·
  // 「볼테어 이지모드 클리어」·「탐험가120 / 인간94」가 실재한다. 무조건 「점」을 붙이면
  // 「실패점」이 되므로, 숫자와 구분자로만 이뤄졌을 때만 붙인다.
  function _captionScore(note) {
    const s = String(note ?? '').trim();
    if (!s) return '';
    return /^[0-9\s/]+$/.test(s) ? `${s}점` : s;
  }

  // 게임명 해석 기본값 — 호출부가 자기 resolver를 넘기면 그걸 쓴다.
  function _captionGameName(gameId) {
    if (!window.COTTAGE_GAMES) return gameId;
    const g = window.COTTAGE_GAMES.find(x => String(x.bggId) === String(gameId) || x.id === gameId);
    return g ? (g.display || g.titleKo || g.titleEn || gameId) : gameId;
  }

  function buildRecordCaption(records, getName) {
    const name = typeof getName === 'function' ? getName : _captionGameName;
    return (records || []).map(r => [
      `${name(r.game_id)}${r.player_count ? ` (${r.player_count}인)` : ''}`,
      _captionPlayTime(r.play_time_min),
      _captionScore(r.score_note),
    ].filter(Boolean).join('\n')).join('\n\n');
  }

  // ⋯ 메뉴의 「캡션 복사」 — 클립보드가 막힌 환경(비보안 컨텍스트 등)엔 prompt 폴백.
  // 로그인·회원 여부를 보지 않는다: 캡션은 누구나 쓸 수 있어야 한다(2026-07-22 사용자 결정).
  function copyCaption(btn) {
    const text = btn.dataset.caption || '';
    const done = () => {
      const old = btn.textContent;
      btn.textContent = '📋 복사됨!';
      setTimeout(() => { btn.textContent = old; }, 1600);
    };
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(() => prompt('아래 텍스트를 복사해주세요', text));
    } else {
      prompt('아래 텍스트를 복사해주세요', text);
    }
  }

  // ── 기록 행 ⋯ 메뉴의 위치 ──────────────────────────────────────────────────
  // **JS는 이 메뉴의 위치를 계산하지 않는다.** CSS의 position:absolute 하나로 끝이다 —
  // 페이지와 함께 움직이고, 헤더 위로 떠오르지 않고, 잘리지도 않는다.
  // 2026-07-22 하루에 두 번 틀린 자리다. 남기는 이유는 세 번째를 막기 위해서다:
  //   ①position:fixed + 스크롤마다 좌표 재계산 → 메뉴가 스크롤을 쫓아다니고 헤더를 덮었다
  //   ②자리가 없으면 위로 펼치기 → 카드가 짧으면 위에도 자리가 없어 그대로 잘렸다
  //   ③(현재) 자르는 주체인 `.pr-session { overflow: hidden }`을 없앴다 — 그게 근원이었고,
  //     헤더의 각진 배경은 헤더 자신의 border-radius로 해결했다(style.css).
  // 남은 두 함수는 호출부 호환용 빈 껍데기다. 여기에 좌표 계산을 다시 넣지 말 것.
  function trackMoreMenu(btn, menu) { menu?.removeAttribute('style'); }
  function untrackMoreMenu() { /* no-op */ }

  // 참여자 이름 ↔ 회원 닉네임 대조용 정규화.
  // 참여자 이름은 사람이 손으로 친 자유 텍스트라 회원 닉네임과 공백·대소문자가 어긋난다.
  // 실제 사건(2026-07-22): 회원 닉네임이 「덕 지」인데 기록엔 「덕지」로 적혀 있어 13건이
  // 조용히 클릭 불가였다. 맵을 만들 때와 조회할 때 **양쪽 다** 이 함수를 통과시킬 것.
  const normalizeNick = window.normalizeNick || function (s) {
    return String(s ?? '').replace(/\s+/g, '').toLowerCase();
  };

  // ── 크로스 페이지 복귀 링크 (플레이기록 ↔ 동호회 기록&사진) ────────────────
  // 두 게시판이 서로를 링크하는데 돌아올 길이 없었다(2026-07-22 사용자 지적).
  // 「닫고 전환」이지 「겹쳐 쌓기」가 아니므로(PROJECT_STRUCTURE §2-A 6) 모달이 아니라
  // 복귀 링크가 맞다 — 넘어간 페이지 자체를 계속 쓰다가 돌아오는 동선이기 때문.
  // 링크에 ?from=키 를 붙이면 도착 페이지 맨 위에 「← ○○로」가 뜬다.
  const _BACK_TARGETS = {
    'club-history': { href: '../club/club-history.html', label: '모임 기록 & 사진' },
    'game-reviews': { href: '../game/game-reviews.html', label: '플레이 기록' },
  };

  function renderCrossBackLink() {
    const key = new URLSearchParams(location.search).get('from');
    const target = _BACK_TARGETS[key];
    if (!target) return;
    // 타이틀 띠 바로 아래에 둔다(띠 안은 상위 허브 경로 + 제목 두 줄까지).
    const band = document.querySelector('.inner-page > .page-mini-hero');
    if (!band || document.querySelector('.cross-back-link')) return;

    // 조사: 마지막 글자에 받침이 있으면 「으로」, 없으면 「로」
    // (「사진로 돌아가기」가 실제로 나왔다 — 라벨을 새로 추가할 때도 이 판정이 알아서 맞춘다)
    const last = target.label.trim().slice(-1).charCodeAt(0);
    const josa = (last >= 0xAC00 && last <= 0xD7A3 && (last - 0xAC00) % 28 !== 0) ? '으로' : '로';

    const a = document.createElement('a');
    a.className = 'cross-back-link';
    a.href = target.href;
    a.textContent = `← ${target.label}${josa} 돌아가기`;
    // 뒤로가기로 갈 수 있으면 그쪽을 쓴다 — 스크롤 위치가 보존된다.
    // (referrer가 비거나 다른 경로로 들어왔으면 href 그대로 이동)
    a.addEventListener('click', e => {
      const ref = document.referrer || '';
      if (history.length > 1 && ref.includes(target.href.replace('../', '/'))) {
        e.preventDefault();
        history.back();
      }
    });
    band.after(a);
  }

  const clubPlayGroup = '코티지보드 동호회';

  function buildPlayGroupField(id, maxLength) {
    return `<div class="play-record-group">
      <span class="pr-field-label">모임</span>
      <button class="play-record-group-toggle" type="button" aria-controls="${id}Choices" aria-expanded="false">모임 선택</button>
      <div class="play-record-group-choices" id="${id}Choices" role="group" aria-label="기존 모임" hidden></div>
      <input class="sheet-play-detail-input play-record-group-manual" id="${id}" name="group_name" aria-label="모임명" type="text" hidden
        placeholder="새 모임을 추가하세요 (모임명 직접 입력)" autocomplete="off"${maxLength ? ` maxlength="${maxLength}"` : ''}>
      <label class="sheet-play-group-check-label">
        <input type="checkbox" data-play-group-enabled checked>
        <span>모임 기록으로 남기기</span>
      </label>
      <p class="play-record-group-error" role="alert" hidden></p>
    </div>`;
  }

  function bindPlayGroupField(root, getGroups) {
    const enabled = root.querySelector('[data-play-group-enabled]');
    const toggle = root.querySelector('.play-record-group-toggle');
    const choices = root.querySelector('.play-record-group-choices');
    const input = root.querySelector('.play-record-group-manual');
    const error = root.querySelector('.play-record-group-error');

    function showError(message = '') {
      error.textContent = message;
      error.hidden = !message;
    }

    function updateToggle() {
      toggle.disabled = !enabled.checked;
      toggle.textContent = enabled.checked
        ? (input.hidden && input.value ? input.value : '모임 선택')
        : '개인 기록';
    }

    function setOpen(open) {
      choices.hidden = !open;
      toggle.setAttribute('aria-expanded', String(open));
      if (!open) choices.replaceChildren();
    }
    function updateEnabled() {
      if (!enabled.checked) input.hidden = true;
      showError();
      updateToggle();
      setOpen(false);
    }
    enabled.addEventListener('change', updateEnabled);
    input.addEventListener('input', () => showError());
    toggle.addEventListener('click', async () => {
      if (!choices.hidden) { setOpen(false); return; }
      setOpen(true);
      const status = document.createElement('p');
      status.setAttribute('role', 'status');
      status.textContent = '모임을 불러오는 중이에요.';
      choices.replaceChildren(status);
      let names;
      try {
        names = await getGroups();
      } catch (error) {
        console.error('[플레이 기록 모임 조회]', error);
      }
      if (!root.isConnected || status.parentElement !== choices) return;
      const options = [...new Set([clubPlayGroup, ...(names || [])].map(name => name.trim()).filter(Boolean))];
      choices.replaceChildren();
      for (const name of options) {
        const option = document.createElement('button');
        option.type = 'button';
        option.textContent = name;
        option.addEventListener('click', () => {
          input.value = name;
          input.hidden = true;
          showError();
          updateToggle();
          setOpen(false);
          toggle.focus({ preventScroll: true });
        });
        choices.append(option);
      }
      const add = document.createElement('button');
      add.type = 'button';
      add.textContent = '새 모임 추가';
      add.addEventListener('click', () => {
        if (input.hidden) input.value = '';
        input.hidden = false;
        showError();
        updateToggle();
        setOpen(false);
        input.focus();
      });
      choices.append(add);
    });

    return {
      reset(name = '', useGroup = true) {
        enabled.checked = useGroup;
        input.value = name;
        input.hidden = true;
        updateEnabled();
      },
      value() {
        return enabled.checked ? input.value.trim() : null;
      },
      validate() {
        if (!enabled.checked || input.value.trim()) return true;
        showError(input.hidden ? '모임을 선택하거나 모임명을 입력해 주세요.' : '모임명을 입력해 주세요.');
        if (input.hidden) {
          if (choices.hidden) toggle.click();
          toggle.focus();
        } else {
          input.focus();
        }
        return false;
      },
    };
  }

  function buildPlayCountField() {
    const choices = [1, 2, 3, 4, 5, 6, 7, 8].map(
      count => `<button type="button" data-count="${count}" aria-pressed="false">${count}명</button>`
    ).join('');
    return `<div>
      <span class="pr-field-label">인원수</span>
      <details class="play-record-count">
        <summary class="play-record-count-toggle">인원수 선택</summary>
        <div class="play-record-count-options" role="group" aria-label="인원수 목록">
          ${choices}
          <button type="button" data-count="">인원수 비우기</button>
        </div>
        <input type="hidden" class="play-record-count-value">
      </details>
    </div>`;
  }

  function bindPlayCountField(details) {
    const toggle = details.querySelector('summary');
    const options = details.querySelector('.play-record-count-options');
    const input = details.querySelector('input');
    const set = count => {
      const value = Number(count) > 0 ? String(count) : '';
      const changed = input.value !== value;
      input.value = value;
      toggle.textContent = input.value ? `${input.value}명` : '인원수 선택';
      toggle.setAttribute('aria-label', input.value ? `인원수 ${input.value}명` : '인원수 선택');
      options.querySelectorAll('[aria-pressed]').forEach(option => {
        option.setAttribute('aria-pressed', String(option.dataset.count === input.value));
      });
      details.open = false;
      if (changed) input.dispatchEvent(new Event('change'));
    };
    options.addEventListener('click', event => {
      const option = event.target.closest('button[data-count]');
      if (!option) return;
      set(option.dataset.count);
      toggle.focus({ preventScroll: true });
    });
    details.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || !details.open) return;
      event.stopPropagation();
      details.open = false;
      toggle.focus({ preventScroll: true });
    });
    return { set, value: () => Number(input.value) || null };
  }

  function buildPlayScoreField(id, maxLength) {
    return `<div class="play-score-field">
      <div class="play-score-heading">
        <label class="pr-field-label" for="${id}">점수·메모</label>
        <button class="play-score-mode" type="button" aria-controls="${id}-ranked" aria-expanded="false">순위별 입력</button>
      </div>
      <textarea class="pr-score" id="${id}" placeholder="예: 83 / 75점" rows="2"${maxLength ? ` maxlength="${maxLength}"` : ''}></textarea>
      <div class="play-score-ranked" id="${id}-ranked" role="group" aria-label="순위별 점수" hidden>
        <div class="play-score-rank-list">
          ${[1, 2, 3, 4, 5, 6, 7, 8].map(rank => `<label class="play-score-rank" hidden>
            <span>${rank}등</span><input type="text" inputmode="decimal" aria-label="${rank}등 점수"><span aria-hidden="true">점</span>
          </label>`).join('')}
        </div>
        <button class="play-score-add" type="button">+ 순위 추가</button>
      </div>
    </div>`;
  }

  function bindPlayScoreField(root, countField) {
    const manual = root.querySelector('.play-score-field textarea');
    const mode = root.querySelector('.play-score-mode');
    const ranked = root.querySelector('.play-score-ranked');
    const rankRows = [...ranked.querySelectorAll('.play-score-rank')];
    const rankInputs = rankRows.map(row => row.querySelector('input'));
    const addRank = ranked.querySelector('.play-score-add');
    let extraRank = 0;

    function refreshRows() {
      const lastFilled = rankInputs.findLastIndex(input => input.value.trim()) + 1;
      const visible = Math.min(rankRows.length, Math.max(Number(countField.value) || 2, extraRank, lastFilled));
      rankRows.forEach((row, index) => { row.hidden = index >= visible; });
      addRank.hidden = visible === rankRows.length;
    }

    function setMode(useRanks) {
      ranked.hidden = !useRanks;
      manual.hidden = useRanks;
      mode.textContent = useRanks ? '직접 입력' : '순위별 입력';
      mode.setAttribute('aria-expanded', String(useRanks));
      if (useRanks) refreshRows();
    }

    mode.addEventListener('click', () => setMode(ranked.hidden));
    addRank.addEventListener('click', () => {
      const next = rankRows.findIndex(row => row.hidden);
      if (next < 0) return;
      extraRank = next + 1;
      refreshRows();
      rankInputs[next].focus();
    });
    countField.addEventListener('input', refreshRows);
    countField.addEventListener('change', refreshRows);
    rankInputs.forEach(input => input.addEventListener('input', () => input.setCustomValidity('')));

    return {
      reset(score = '') {
        manual.value = score;
        extraRank = 0;
        rankInputs.forEach(input => {
          input.value = '';
          input.setCustomValidity('');
        });
        const matches = score.trim().split(/\s*\/\s*/).map(part =>
          part.match(/^([1-8])등 ([+-]?\d+(?:\.\d+)?)점$/)
        );
        const formatted = matches.every((match, index) =>
          match && (index === 0 || Number(match[1]) > Number(matches[index - 1][1]))
        );
        if (formatted) matches.forEach(match => { rankInputs[Number(match[1]) - 1].value = match[2]; });
        setMode(formatted);
      },
      value() {
        if (ranked.hidden) return manual.value.trim();
        return rankInputs.flatMap((input, index) => {
          const score = input.value.trim();
          return score ? [`${index + 1}등 ${score}점`] : [];
        }).join(' / ');
      },
      validate() {
        if (ranked.hidden) return true;
        return rankInputs.every(input => {
          const value = input.value.trim();
          input.setCustomValidity(!value || /^[+-]?\d+(?:\.\d+)?$/.test(value) ? '' : '점수를 숫자로 입력해 주세요.');
          return input.reportValidity();
        });
      },
    };
  }

  function buildRecentPlayField(id) {
    return `<div class="pr-last-record-wrap">
        <button class="pr-same-as-above-btn pr-last-record-btn" type="button" aria-controls="${id}" aria-expanded="false">지난 기록에서 인원수와 참여자 불러오기</button>
        <div class="pr-last-record-menu" id="${id}" hidden></div>
      </div>`;
  }

  async function getRecentRecordSetups(user, selectedGroup, cachedRecords, cachedPeople) {
    if (!user?.id) return [];
    const db = window.CottageDB;
    const [records, people] = cachedRecords
      ? [cachedRecords, cachedPeople]
      : await Promise.all([
        db.getAllPlayRecordsForHub(),
        db.getAllProfiles().then(profiles => buildPlayParticipantNickMap(profiles)),
      ]);
    const nickname = window.normalizeNick(user.nickname);
    const sameGroup = records.filter(record => (record.group_name?.trim() || null) === selectedGroup);
    const eligible = sameGroup.filter(record =>
      window.canWriteRecordReview(record, user, people) ||
      (nickname && !people.has(nickname) && (record.player_names || '').split(',').some(
        name => window.normalizeNick(name) === nickname
      ))
    );
    eligible.sort((a, b) => db.playRecordSortDate(b).localeCompare(db.playRecordSortDate(a)) ||
      String(b.created_at || '').localeCompare(String(a.created_at || '')));

    const setups = new Map();
    for (const record of eligible) {
      const names = record.player_names?.trim() || '';
      const count = record.player_count;
      if (!names && !count) continue;
      const key = JSON.stringify([count, names]);
      if (!setups.has(key)) setups.set(key, { count, names });
    }
    return [...setups.values()];
  }

  function bindRecentPlayField(root, group, fillCountAndNames, getSetups = getRecentRecordSetups) {
    const recentButton = root.querySelector('.pr-last-record-btn');
    const menu = root.querySelector('.pr-last-record-menu');
    const closeMenu = () => {
      menu.hidden = true;
      menu.replaceChildren();
      recentButton.setAttribute('aria-expanded', 'false');
      document.removeEventListener('click', onDocClick);
      document.removeEventListener('keydown', onEsc);
    };
    const onDocClick = e => { if (!e.target.closest('.pr-last-record-wrap')) closeMenu(); };
    const onEsc = e => {
      if (e.key === 'Escape') {
        closeMenu();
        recentButton.focus({ preventScroll: true });
      }
    };
    recentButton.addEventListener('click', async e => {
      e.stopPropagation();
      if (!menu.hidden) { closeMenu(); return; }
      const user = window.getKakaoUser?.();
      const selectedGroup = group.value();
      const status = document.createElement('p');
      status.setAttribute('role', 'status');
      status.textContent = '지난 기록을 불러오는 중이에요.';
      menu.replaceChildren(status);
      menu.hidden = false;
      recentButton.setAttribute('aria-expanded', 'true');
      document.addEventListener('click', onDocClick);
      document.addEventListener('keydown', onEsc);
      if (selectedGroup === '') {
        status.textContent = '모임을 먼저 선택하거나 모임명을 입력해 주세요.';
        return;
      }
      try {
        const recentSetups = await getSetups(user, selectedGroup);
        if (!menu.isConnected || status.parentElement !== menu) return;
        if (group.value() !== selectedGroup || String(window.getKakaoUser?.()?.id || '') !== String(user?.id || '')) {
          closeMenu();
          return;
        }
        if (!recentSetups.length) {
          status.textContent = selectedGroup ? '이 모임에서 가져올 지난 기록이 없어요.' : '가져올 지난 개인 기록이 없어요.';
          return;
        }
        menu.replaceChildren(...recentSetups.map(rec => {
          const option = document.createElement('button');
          option.type = 'button';
          option.className = 'pr-last-record-item';
          option.textContent = [rec.count ? `${rec.count}명` : '', rec.names].filter(Boolean).join(' · ');
          option.addEventListener('click', () => {
            if (group.value() !== selectedGroup) { closeMenu(); return; }
            closeMenu();
            fillCountAndNames(rec.count, rec.names);
            recentButton.focus({ preventScroll: true });
          });
          return option;
        }));
      } catch (error) {
        console.error('[지난 플레이 기록 조회]', error);
        if (status.parentElement === menu) status.textContent = '지난 기록을 불러오지 못했어요.';
      }
    });

    return closeMenu;
  }

  function bindPlayDateNavigation(root, {
    groups, scrollOwner, viewport, reveal, sheetControls = null, labels, keepScrollPosition = false, autoAdvanceToggle = null, initialAnchor = null, getIncomingPreview,
  }) {
    const controls = new Map();
    const events = new AbortController();
    const options = { signal: events.signal };
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const scrollTarget = scrollOwner === document.scrollingElement ? window : scrollOwner;
    const stripSelector = '.pr-rec-photo-wrap, .sheet-play-scroll, .sheet-same-design-scroll';
    const editable = 'input, textarea, select, [contenteditable]';
    let frame = 0;
    let drag = null;
    let slide = null;
    let settling = false;
    let suppressClick = false;
    let lastScrollTop = scrollOwner.scrollTop;
    const spacer = document.createElement('div');
    spacer.className = 'play-date-scroll-space';
    spacer.setAttribute('aria-hidden', 'true');

    function mountControls(card) {
      const entry = controls.get(card);
      if (!entry || entry.nav) return entry?.nav;
      const { cards, index } = entry;
      const nav = document.createElement('div');
      nav.className = 'play-date-controls';
      const [leftLabel, rightLabel] = labels || (sheetControls
        ? ['이전 게임', '다음 게임'] : ['다음 기록 날짜', '이전 기록 날짜']);
      for (const [step, icon, label] of [[-1, '‹', leftLabel], [1, '›', rightLabel]]) {
        if (!label) continue;
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'play-date-arrow';
        button.dataset.step = step;
        button.setAttribute('aria-label', label);
        button.textContent = icon;
        button.disabled = !cards[index + step];
        button.addEventListener('click', () => {
          if (settling || slide || button.disabled) return;
          void settle(card, cards[index + step], step, document.activeElement === button);
        }, options);
        nav.append(button);
      }
      (sheetControls || card).append(nav);
      entry.nav = nav;
      return nav;
    }

    for (const cards of groups) {
      if (cards.length < 2) continue;
      cards.forEach((card, index) => {
        if (!card.isConnected) return;
        card.classList.add('play-date-card');
        controls.set(card, { cards, index, nav: null });
        if (sheetControls || card.classList.contains('is-open')) mountControls(card);
      });
    }

    if (autoAdvanceToggle) {
      autoAdvanceToggle.hidden = !controls.size;
      autoAdvanceToggle.addEventListener('click', () => {
        const enabled = autoAdvanceToggle.getAttribute('aria-checked') !== 'true';
        autoAdvanceToggle.setAttribute('aria-checked', String(enabled));
        autoAdvanceToggle.querySelector('.pr-auto-advance-state').textContent = enabled ? '켜짐' : '꺼짐';
        lastScrollTop = scrollOwner.scrollTop;
      }, options);
    }
    if (initialAnchor) align(initialAnchor);
    if (!controls.size) return () => {
      events.abort();
      cancelAnimationFrame(frame);
      spacer.remove();
    };

    function placeControls() {
      frame = 0;
      if (sheetControls) return;
      const { top, bottom } = viewport();
      const scrollTop = scrollOwner.scrollTop;
      const direction = Math.sign(scrollTop - lastScrollTop);
      lastScrollTop = scrollTop;
      if (direction && autoAdvanceToggle?.getAttribute('aria-checked') === 'true' && !drag && !settling) {
        advanceOnScroll(top, bottom, direction);
      }
      for (const card of root.querySelectorAll('.play-date-card.is-open')) {
        const rect = card.getBoundingClientRect();
        const visibleTop = Math.max(rect.top, top);
        const visibleBottom = Math.min(rect.bottom, bottom);
        const nav = mountControls(card);
        nav.style.visibility = visibleBottom - visibleTop < 36 ? 'hidden' : '';
        nav.style.setProperty('--play-date-nav-y', `${(visibleTop + visibleBottom) / 2 - rect.top}px`);
      }
    }

    function queueControls() {
      if (!frame) frame = requestAnimationFrame(placeControls);
    }

    function clearSlide() {
      if (!slide) return;
      slide.animation?.cancel();
      slide.layer.remove();
      slide.card.classList.remove('play-date-in-motion');
      slide = null;
    }

    function previewCard(card, y, clone = card.cloneNode(true)) {
      clone.hidden = false;
      clone.classList.add('is-open', 'play-date-preview');
      clone.classList.remove('play-date-in-motion');
      clone.inert = true;
      clone.removeAttribute('id');
      clone.querySelectorAll('[id]').forEach(el => el.removeAttribute('id'));
      clone.style.top = `${y}px`;
      return clone;
    }

    function showSlide(card, next, step) {
      if (slide?.next === next) return slide;
      clearSlide();
      const rect = card.getBoundingClientRect();
      const { top, bottom } = viewport();
      if (bottom <= top || !rect.width) return null;
      const layer = document.createElement('div');
      layer.className = 'play-date-slide-layer';
      if (sheetControls) {
        layer.classList.add('play-date-slide-layer--sheet');
        layer.style.borderRadius = getComputedStyle(sheetControls).borderRadius;
      }
      layer.setAttribute('aria-hidden', 'true');
      Object.assign(layer.style, {
        top: `${top}px`, left: `${rect.left}px`, width: `${rect.width}px`, height: `${bottom - top}px`,
      });
      const track = document.createElement('div');
      track.className = 'play-date-slide-track';
      const outgoing = previewCard(card, rect.top - top);
      const savedPreview = getIncomingPreview?.(next);
      const incoming = previewCard(next, keepScrollPosition ? rect.top - top : 0, savedPreview?.element);
      incoming.style.left = `${step * 100}%`;
      track.append(outgoing, incoming);
      layer.append(track);
      document.body.append(layer);
      savedPreview?.restore?.(incoming);
      outgoing.scrollTop = card.scrollTop;
      const originalStrips = card.querySelectorAll(stripSelector);
      outgoing.querySelectorAll(stripSelector).forEach((strip, index) => {
        strip.scrollLeft = originalStrips[index].scrollLeft;
      });
      card.classList.add('play-date-in-motion');
      slide = { layer, track, card, next, width: rect.width, offset: 0 };
      return slide;
    }

    function align(card, anchor = viewport().top) {
      const destination = scrollOwner.scrollTop + card.getBoundingClientRect().top - anchor;
      const naturalMax = scrollOwner.scrollHeight - scrollOwner.clientHeight - spacer.offsetHeight;
      const needed = Math.max(0, Math.ceil(destination - naturalMax));
      if (needed) {
        spacer.style.height = `${needed}px`;
        if (!spacer.isConnected) root.append(spacer);
      } else spacer.remove();
      scrollOwner.scrollTo({ top: destination, behavior: 'instant' });
      lastScrollTop = scrollOwner.scrollTop;
      queueControls();
    }

    function advanceOnScroll(top, bottom, direction) {
      const mid = Math.max(top, bottom / 2);
      const card = [...root.querySelectorAll('.play-date-card.is-open')]
        .find(item => item.getClientRects().length);
      if (!card) return;
      const rect = card.getBoundingClientRect();
      const reachedBoundary = direction > 0
        ? rect.bottom <= mid
        : rect.top >= mid || scrollOwner.scrollTop <= 1;
      if (!reachedBoundary) return;
      const { cards, index } = controls.get(card);
      const next = cards[index + direction];
      if (!next) return;
      const headerTop = next.getClientRects().length ? next.getBoundingClientRect().top : mid;
      reveal(next);
      align(next, Math.max(top, Math.min(headerTop, bottom - 44)));
    }

    async function settle(card, next, step, restoreFocus = false) {
      settling = true;
      const active = next && !motion.matches ? showSlide(card, next, step) : slide;
      if (active && !motion.matches) {
        active.animation = active.track.animate([
          { transform: `translateX(${active.offset}px)` },
          { transform: `translateX(${next ? -step * active.width : 0}px)` },
        ], { duration: 220, easing: 'ease-out', fill: 'forwards' });
        await active.animation.finished.catch(() => {});
      }
      if (!events.signal.aborted && next && root.isConnected) {
        const revealed = reveal(next) || next;
        if (!sheetControls && !keepScrollPosition && !events.signal.aborted) align(revealed);
        if (restoreFocus) {
          const nav = sheetControls ? sheetControls.querySelector(':scope > .play-date-controls') : mountControls(revealed);
          const button = nav?.querySelector(`[data-step="${step}"]:enabled`) || nav?.querySelector('button:enabled');
          button?.focus({ preventScroll: true });
        }
      }
      clearSlide();
      settling = false;
    }

    // Let the browser own a touch that starts on a sheet strip. At either
    // edge, leave just the outward direction to the page gesture.
    if (sheetControls) {
      const directionalPan = CSS.supports('touch-action', 'pan-right pan-y pinch-zoom');
      const updateStrip = strip => {
        const max = strip.scrollWidth - strip.clientWidth;
        const horizontalPan = max <= 1 ? '' : strip.scrollLeft <= 1 ? 'pan-right'
          : strip.scrollLeft >= max - 1 ? 'pan-left' : 'pan-x';
        const allowedPan = directionalPan || !horizontalPan ? horizontalPan : 'pan-x';
        if ((strip.dataset.horizontalPan || '') !== allowedPan) strip.dataset.horizontalPan = allowedPan;
      };
      const updateStrips = () => scrollOwner.querySelectorAll(stripSelector).forEach(updateStrip);
      const observer = new MutationObserver(updateStrips);
      observer.observe(scrollOwner, {
        childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'hidden', 'style'],
      });
      const resize = new ResizeObserver(updateStrips);
      resize.observe(scrollOwner);
      events.signal.addEventListener('abort', () => {
        observer.disconnect();
        resize.disconnect();
      }, { once: true });
      scrollOwner.addEventListener('scroll', event => {
        if (event.target.matches?.(stripSelector)) updateStrip(event.target);
      }, { ...options, passive: true, capture: true });
      updateStrips();

      // Safari lacks pan-left/pan-right. Cancel the browser's gesture only
      // when the touch starts at an edge and moves out of the strip.
      if (!directionalPan) {
        let edgeTouch = null;
        scrollOwner.addEventListener('touchstart', event => {
          edgeTouch = null;
          const strip = event.target.closest(stripSelector);
          if (!strip || event.touches.length !== 1 || event.target.closest(editable)) return;
          const max = strip.scrollWidth - strip.clientWidth;
          if (max <= 1) return;
          const outward = strip.scrollLeft <= 1 ? 1 : strip.scrollLeft >= max - 1 ? -1 : 0;
          const { clientX, clientY } = event.touches[0];
          if (outward) edgeTouch = { outward, clientX, clientY, claimed: false };
        }, { ...options, passive: true });
        scrollOwner.addEventListener('touchmove', event => {
          if (!edgeTouch || event.touches.length !== 1) return;
          if (!edgeTouch.claimed) {
            const { clientX, clientY } = event.touches[0];
            const dx = clientX - edgeTouch.clientX;
            const dy = Math.abs(clientY - edgeTouch.clientY);
            if (Math.max(Math.abs(dx), dy) < 9) return;
            if (dx * edgeTouch.outward < dy * 1.5 || dx * edgeTouch.outward <= 0) {
              edgeTouch = null;
              return;
            }
            edgeTouch.claimed = true;
          }
          if (event.cancelable) event.preventDefault();
        }, { ...options, passive: false });
      }
    }

    root.addEventListener('pointerdown', event => {
      suppressClick = false;
      if (event.pointerType !== 'touch' || !event.isPrimary || settling || event.target.closest(editable)) return;
      const card = event.target.closest('.play-date-card.is-open');
      if (!controls.has(card)) return;
      const directStrip = event.target.closest(stripSelector);
      drag = {
        card, id: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp,
        nativeStrip: !!(sheetControls && directStrip?.dataset.horizontalPan),
        strip: directStrip ||
          event.target.closest('.sheet-preview-section, .sheet-same-designer')?.querySelector(stripSelector),
        owner: null,
      };
    }, options);

    root.addEventListener('pointermove', event => {
      if (!drag || drag.id !== event.pointerId) return;
      const dx = event.clientX - drag.x;
      const dy = Math.abs(event.clientY - drag.y);
      if (!drag.owner) {
        if (Math.max(Math.abs(dx), dy) < 9) return;
        if (Math.abs(dx) < dy * 1.5) {
          drag = null;
          return;
        }
        const strip = drag.strip;
        const scrollLeft = strip?.scrollLeft ?? 0;
        const scrollMax = strip ? strip.scrollWidth - strip.clientWidth : 0;
        // 목록 끝에 닿으면 다음 스와이프부터 페이지를 넘긴다.
        const canScroll = scrollMax > 1 && (dx < 0 ? scrollLeft < scrollMax - 1 : scrollLeft > 1);
        if (canScroll && drag.nativeStrip) {
          drag = null;
          return;
        }
        drag.owner = canScroll ? 'strip' : 'card';
        if (canScroll) strip.classList.add('is-dragging');
        drag.scrollLeft = scrollLeft;
        root.setPointerCapture(event.pointerId);
      }
      if (drag.owner === 'strip') {
        drag.strip.scrollLeft = drag.scrollLeft - dx;
        return;
      }
      const step = dx < 0 ? 1 : -1;
      const { cards, index } = controls.get(drag.card);
      const next = cards[index + step];
      if (!next || motion.matches) {
        clearSlide();
        return;
      }
      const active = showSlide(drag.card, next, step);
      if (!active) return;
      active.offset = Math.max(-active.width, Math.min(active.width, dx));
      active.track.style.transform = `translateX(${active.offset}px)`;
    }, options);

    const endDrag = event => {
      if (!drag || drag.id !== event.pointerId) return;
      const { card, owner, strip, x, time } = drag;
      drag = null;
      if (!owner) return;
      suppressClick = true;
      if (owner === 'strip') {
        strip.classList.remove('is-dragging');
        return;
      }
      const dx = event.clientX - x;
      const distance = Math.abs(dx);
      const threshold = Math.min(108, Math.max(48, card.clientWidth * 0.25));
      const flick = distance >= 32 && distance / Math.max(1, event.timeStamp - time) > 0.55;
      const step = dx < 0 ? 1 : -1;
      const { cards, index } = controls.get(card);
      const next = event.type === 'pointerup' && (distance >= threshold || flick) ? cards[index + step] : null;
      void settle(card, next, step);
    };
    root.addEventListener('pointerup', endDrag, options);
    root.addEventListener('pointercancel', endDrag, options);
    root.addEventListener('lostpointercapture', event => {
      if (event.target === root) endDrag(event);
    }, options);
    root.addEventListener('click', event => {
      if (event.detail === 0 || !suppressClick) return;
      suppressClick = false;
      event.preventDefault();
      event.stopPropagation();
    }, { ...options, capture: true });
    root.addEventListener('click', queueControls, options);
    scrollTarget.addEventListener('scroll', queueControls, { ...options, passive: true });
    window.addEventListener('resize', queueControls, options);
    queueControls();

    return () => {
      drag?.strip?.classList.remove('is-dragging');
      events.abort();
      cancelAnimationFrame(frame);
      clearSlide();
      spacer.remove();
      for (const [card, { nav }] of controls) {
        nav?.remove();
        card.classList.remove('play-date-card');
      }
    };
  }

  function bindAdjacentTabSwipe(tabRow, { surfaces = [], ignore = '', stage, currentPanel, previewPanel, onChange }) {
    if (!tabRow) return;
    const tabs = [...tabRow.querySelectorAll('button[aria-pressed]')];
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const activeIndex = () => tabs.findIndex(tab => tab.getAttribute('aria-pressed') === 'true');
    let slide;

    function resetSlide() {
      if (!slide) return;
      const { outgoing, incoming, temporary, inert, ariaHidden, animations, next } = slide;
      slide = null;
      next.classList.remove('is-tab-entering');
      animations?.forEach(animation => animation.cancel());
      for (const page of [outgoing, incoming]) {
        delete page.dataset.tabPageMotion;
        page.style.transform = '';
      }
      incoming.inert = inert;
      if (ariaHidden === null) incoming.removeAttribute('aria-hidden');
      else incoming.setAttribute('aria-hidden', ariaHidden);
      if (temporary) incoming.remove();
      stage.classList.remove('is-tab-sliding');
      stage.style.blockSize = '';
    }

    function showSlide(next, step) {
      if (slide?.next === next) return slide;
      resetSlide();
      if (!next || !stage?.clientWidth || reducedMotion.matches) return null;
      const outgoing = currentPanel();
      const incoming = previewPanel(next);
      if (!outgoing || !incoming || outgoing === incoming) return null;
      const temporary = !incoming.isConnected;
      const inert = incoming.inert;
      const ariaHidden = incoming.getAttribute('aria-hidden');
      const width = stage.clientWidth;
      stage.style.blockSize = `${stage.getBoundingClientRect().height}px`;
      stage.classList.add('is-tab-sliding');
      outgoing.dataset.tabPageMotion = 'outgoing';
      incoming.dataset.tabPageMotion = 'incoming';
      incoming.inert = true;
      incoming.setAttribute('aria-hidden', 'true');
      if (temporary) stage.append(incoming);
      slide = { outgoing, incoming, temporary, inert, ariaHidden, width, next, step, offset: 0 };
      moveSlide(slide, 0);
      return slide;
    }

    function moveSlide(active, offset) {
      active.offset = offset;
      active.outgoing.style.transform = `translateX(${offset}px)`;
      active.incoming.style.transform = `translateX(${active.step * active.width + offset}px)`;
    }

    function settleSlide(active, next, focus) {
      if (!active) {
        if (next) onChange(next, focus);
        return;
      }
      const end = next ? -active.step * active.width : 0;
      if (next) next.classList.add('is-tab-entering');
      const remaining = Math.min(1, Math.abs(end - active.offset) / active.width);
      const options = { duration: 110 + 65 * remaining, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'forwards' };
      active.animations = [active.outgoing, active.incoming].map((page, index) => {
        const base = index * active.step * active.width;
        return page.animate([
          { transform: `translateX(${base + active.offset}px)` },
          { transform: `translateX(${base + end}px)` },
        ], options);
      });
      void Promise.allSettled(active.animations.map(animation => animation.finished)).then(() => {
        if (slide !== active) return;
        const prepared = active.temporary ? active.incoming : null;
        resetSlide();
        if (next && stage.isConnected) onChange(next, focus, prepared);
      });
    }

    for (const surface of [tabRow, ...surfaces]) {
      surface.classList.add('adjacent-tab-swipe');
      let drag;
      let suppressClick = false;

      surface.addEventListener('pointerdown', event => {
        suppressClick = false;
        if (event.pointerType !== 'touch' || !event.isPrimary || slide?.animations ||
            (ignore && event.target.closest(ignore))) {
          drag = null;
          return;
        }
        drag = { id: event.pointerId, x: event.clientX, y: event.clientY, horizontal: false };
      });
      surface.addEventListener('pointermove', event => {
        if (!drag || drag.id !== event.pointerId) return;
        const dx = event.clientX - drag.x;
        const dy = Math.abs(event.clientY - drag.y);
        if (!drag.horizontal) {
          if (Math.max(Math.abs(dx), dy) < 10) return;
          if (Math.abs(dx) < dy * 1.5) { drag = null; return; }
          drag.horizontal = true;
          surface.setPointerCapture(event.pointerId);
        }
        const step = dx < 0 ? 1 : -1;
        const active = showSlide(tabs[activeIndex() + step], step);
        if (active) moveSlide(active, -step * Math.min(Math.abs(dx), active.width));
      });
      const endDrag = event => {
        if (!drag || drag.id !== event.pointerId) return;
        const { x, y, horizontal } = drag;
        drag = null;
        if (!horizontal) return;
        suppressClick = true;
        const dx = event.clientX - x;
        const step = dx < 0 ? 1 : -1;
        const complete = event.type === 'pointerup' && Math.abs(dx) >= 42 && Math.abs(dx) >= Math.abs(event.clientY - y) * 1.5;
        const next = complete ? tabs[activeIndex() + step] : null;
        settleSlide(next ? showSlide(next, step) : slide, next, false);
      };
      surface.addEventListener('pointerup', endDrag);
      surface.addEventListener('pointercancel', endDrag);
      surface.addEventListener('click', event => {
        if (!suppressClick || event.detail === 0) return;
        suppressClick = false;
        event.preventDefault();
        event.stopPropagation();
      }, true);
      surface.addEventListener('click', event => {
        const arrow = event.target.closest('button[data-tab-step]');
        const clicked = event.target.closest('button[aria-pressed]');
        const index = activeIndex();
        const next = arrow ? tabs[index + Number(arrow.dataset.tabStep)] : tabs.find(tab => tab === clicked);
        if (!next) return;
        if (slide?.animations) resetSlide();
        const step = Math.sign(tabs.indexOf(next) - index);
        if (step) settleSlide(showSlide(next, step), next, document.activeElement === (arrow || clicked));
      });
    }
    return resetSlide;
  }

  // 전역 노출
  window.bindAdjacentTabSwipe = bindAdjacentTabSwipe;
  window.bindPlayDateNavigation = bindPlayDateNavigation;
  window.buildPlayScoreField = buildPlayScoreField;
  window.bindPlayScoreField = bindPlayScoreField;
  window.buildPlayCountField = buildPlayCountField;
  window.bindPlayCountField = bindPlayCountField;
  window.buildRecentPlayField = buildRecentPlayField;
  window.getRecentRecordSetups = getRecentRecordSetups;
  window.bindRecentPlayField = bindRecentPlayField;
  window.clubPlayGroup = clubPlayGroup;
  window.buildPlayGroupField = buildPlayGroupField;
  window.bindPlayGroupField = bindPlayGroupField;
  window.renderCrossBackLink = renderCrossBackLink;
  window.normalizeNick = normalizeNick;
  window.escAttr = _escAttr;   // 속성값 이스케이프(& 와 ")는 escH가 안 해준다
  window.buildRecordCaption = buildRecordCaption;
  window.buildPlayPeopleHtml = buildPlayPeopleHtml;
  window.bindPlayRecordPeople = bindPlayRecordPeople;
  window.formatPlayScore = formatPlayScore;
  window.copyCaption = copyCaption;
  window.trackMoreMenu = trackMoreMenu;
  window.untrackMoreMenu = untrackMoreMenu;
  window.parsePhotoUrls = parsePhotoUrls;
  window.formatPlayDateLabel = formatPlayDateLabel;
  window.buildPhotoHtml = buildPhotoHtml;
  window.buildPlayRecordReviewHtml = buildPlayRecordReviewHtml;
  window.buildPlayRecordDetailsHtml = buildPlayRecordDetailsHtml;
  window.openLightbox = openLightbox;
  window.toInitials = toInitials;
  window.hangulMatch = hangulMatch;
  window.attachAc = attachAc;
  window.initTagInput = initTagInput;
  window.buildPhotoItemAdder = buildPhotoItemAdder;
  window.getGameKeyById = getGameKeyById;
  window.openRecordLightbox = openRecordLightbox;
  window.revokePhotoGridBlobs = revokePhotoGridBlobs;
})();
