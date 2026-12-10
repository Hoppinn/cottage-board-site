(() => {
  const selectors = '.game-card[data-game], .course-item-card[data-game], .owned-game-item[data-game], .pr-game-card[data-record-game-key], [data-personal-game]';
  const titles = '.course-item-text strong, .owned-game-info strong, .pr-game-card-name, .pr-rec-game, .rp-game-title, strong';
  const statuses = new Map();
  const normalize = value => String(value || '').trim().normalize('NFC').toLowerCase();
  const keyFor = value => normalize(window.getGameKeyById?.(value) || value);
  let account = null;
  let revision = 0;
  let pendingPaint = 0;

  function paint() {
    pendingPaint = 0;
    for (const card of document.querySelectorAll(selectors)) {
      const key = keyFor(card.dataset.game || card.dataset.recordGameKey || card.dataset.personalGame);
      const status = statuses.get(key);
      const flags = [status?.played && 'played', status?.liked && 'liked', status?.curious && 'curious'].filter(Boolean);
      const signature = flags.join(' ');
      if ((card.dataset.personalGameStatus || '') === signature) continue;
      card.dataset.personalGameStatus = signature;
      const title = card.querySelector(titles);
      if (!title) continue;
      let row = title.closest('.personal-game-title-row');
      if (!flags.length) {
        row?.replaceWith(title);
        continue;
      }
      if (!row) {
        row = document.createElement('span');
        row.className = 'personal-game-title-row';
        title.before(row);
        row.append(title);
      }
      row.querySelector('[data-personal-game-badges]')?.remove();
      const badges = document.createElement('span');
      badges.className = 'personal-game-badges';
      badges.dataset.personalGameBadges = '';
      for (const flag of flags) {
        const [glyph, label] = {
          played: ['✓', '해본 게임'],
          liked: ['👍', '좋아하는 게임'],
          curious: ['🤔', '궁금한 게임'],
        }[flag];
        const badge = document.createElement('span');
        badge.className = `personal-game-badge personal-game-badge--${flag}`;
        badge.setAttribute('role', 'img');
        badge.setAttribute('aria-label', label);
        badge.title = label;
        badge.textContent = glyph;
        if (flag === 'played') {
          const text = document.createElement('span');
          text.className = 'personal-game-badge-text';
          text.textContent = '해봄';
          badge.append(text);
        }
        badges.appendChild(badge);
      }
      row.append(badges);
    }
  }

  function schedulePaint() {
    if (!pendingPaint) pendingPaint = requestAnimationFrame(paint);
  }

  async function refresh() {
    const userId = window.getKakaoUser?.()?.id;
    const current = userId ? String(userId) : null;
    if (current !== account) {
      account = current;
      statuses.clear();
      schedulePaint();
    }
    const request = ++revision;
    if (!current || !window.CottageDB?.getUserGameStatuses) return;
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
      schedulePaint();
    } catch (error) { console.error('[personal game cards]', error); }
  }

  const observer = new MutationObserver(mutations => {
    if (mutations.some(mutation => [...mutation.addedNodes].some(node =>
      node instanceof Element && (node.matches(selectors) || node.querySelector(selectors))))) schedulePaint();
  });
  observer.observe(document.body, { childList: true, subtree: true });
  window.addEventListener('kakao-auth-ready', refresh);
  window.addEventListener('cottage-auth-changed', refresh);
  window.addEventListener('storage', event => {
    if (event.key === 'kakao_user' || event.key === null) void refresh();
  });
  window.addEventListener('cottage-game-status-changed', ({ detail }) => {
    if (detail.reason === 'record' || detail.userId === account) void refresh();
  });
  void refresh();
})();
