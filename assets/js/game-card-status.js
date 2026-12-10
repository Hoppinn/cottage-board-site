(() => {
  const selectors = '.game-card[data-game], .course-item-card[data-game], .owned-game-item[data-game], .pr-game-card[data-record-game-key]';
  const badgeLabels = {
    played: ['해봄', '해본 게임'],
    liked: ['👍', '좋아하는 게임'],
    curious: ['🤔', '궁금한 게임'],
  };
  const statuses = new Map();
  const normalize = value => String(value || '').trim().normalize('NFC').toLowerCase();
  const keyFor = value => normalize(window.getGameKeyById?.(value) || value);
  let account = null;
  let revision = 0;
  let pendingPaint = 0;
  let pendingRead = false;
  let loaded = false;

  function addBadges(target, flags, placement) {
    if (!target || !flags.length) return;
    const badges = document.createElement('span');
    badges.dataset.personalGameBadges = placement;
    if (placement === 'course' && target.textContent.trim()) {
      const dot = document.createElement('span');
      dot.setAttribute('aria-hidden', 'true');
      dot.textContent = '·';
      badges.append(dot);
    }
    for (const flag of flags) {
      const [text, label] = badgeLabels[flag];
      const badge = document.createElement('span');
      badge.className = `personal-game-badge personal-game-badge--${flag}`;
      badge.setAttribute('role', 'img');
      badge.setAttribute('aria-label', label);
      badge.title = label;
      badge.textContent = text;
      if (placement === 'title') badges.append(document.createElement('wbr'));
      badges.append(badge);
    }
    target.append(badges);
  }

  function paint() {
    pendingPaint = 0;
    let courseChanged = false;
    for (const card of document.querySelectorAll(selectors)) {
      const key = keyFor(card.dataset.game || card.dataset.recordGameKey);
      const status = statuses.get(key);
      const flags = [
        status?.played && !card.dataset.recordGameKey && 'played',
        status?.liked && 'liked',
        status?.curious && 'curious',
      ].filter(Boolean);
      const signature = flags.join(' ');
      if ((card.dataset.personalGameStatus || '') === signature) continue;
      card.dataset.personalGameStatus = signature;
      card.querySelectorAll('[data-personal-game-badges]').forEach(badges => badges.remove());
      const note = card.querySelector('.course-item-note');
      const cover = card.querySelector('.game-card-cover');
      const ownedMeta = card.querySelector('.owned-game-meta');
      const recommendMeta = card.querySelector('.game-meta');
      const reactions = cover ? flags.filter(flag => flag !== 'played') : flags;
      if (cover && flags.includes('played')) addBadges(cover, ['played'], 'cover');
      if (note) {
        note.hidden = !note.textContent.trim() && !reactions.length;
        addBadges(note, reactions, 'course');
        courseChanged = true;
      } else if (ownedMeta) {
        addBadges(ownedMeta, reactions, 'tags');
      } else if (recommendMeta) {
        addBadges(recommendMeta, reactions, 'recommend');
      } else {
        addBadges(card.querySelector('.pr-game-card-name, strong'), flags, 'title');
      }
    }
    if (courseChanged) window.positionCourseFlowArrows?.();
  }

  function schedulePaint() {
    if (!pendingPaint) pendingPaint = requestAnimationFrame(paint);
  }

  async function refresh(force = false) {
    const userId = window.getKakaoUser?.()?.id;
    const current = userId ? String(userId) : null;
    if (current !== account) {
      account = current;
      pendingRead = false;
      loaded = false;
      statuses.clear();
      schedulePaint();
    } else if (!force && (pendingRead || loaded)) {
      return;
    }
    const request = ++revision;
    if (!current || !window.CottageDB?.getUserGameStatuses) return;
    pendingRead = true;
    try {
      const rows = await window.CottageDB.getUserGameStatuses(current);
      if (request !== revision) return;
      statuses.clear();
      for (const row of rows) {
        if (!row.played && !row.liked && !row.curious) continue;
        for (const id of [row.game_id, row.record_game_id, row.custom_name]) {
          if (id) statuses.set(keyFor(id), row);
        }
      }
      loaded = true;
      schedulePaint();
    } catch (error) {
      if (request === revision) console.error('[personal game cards]', error);
    } finally {
      if (request === revision) pendingRead = false;
    }
  }

  const observer = new MutationObserver(mutations => {
    if (mutations.some(mutation => [...mutation.addedNodes].some(node =>
      node instanceof Element && (node.matches(selectors) || node.querySelector(selectors))))) {
      schedulePaint();
      if (!loaded && !pendingRead && account) void refresh();
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });
  window.addEventListener('kakao-auth-ready', () => refresh());
  window.addEventListener('cottage-auth-changed', () => refresh());
  window.addEventListener('online', () => refresh(true));
  window.addEventListener('pageshow', event => {
    if (event.persisted) void refresh(true);
  });
  window.addEventListener('storage', event => {
    if (event.key === 'kakao_user' || event.key === null) void refresh();
  });
  window.addEventListener('cottage-game-status-changed', ({ detail }) => {
    if (detail.reason === 'record' || detail.userId === account) void refresh(true);
  });
  void refresh();
})();
