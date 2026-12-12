const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require('playwright');
const serveDemo = require('./fixtures/record-demo-server');
const { existsSync } = require('node:fs');
const origin = 'http://localhost:3001';
const route = origin + '/_record-test';
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aF6sAAAAASUVORK5CYII=', 'base64');

async function render(url) {
  const headers = {};
  let status = 200;
  let body = '';
  const response = {
    setHeader(name, value) { headers[name] = value; },
    status(value) { status = value; return this; },
    send(content) { body = content; },
    end() {},
  };
  await serveDemo({ method: 'GET', url }, response);
  return { status, headers, body };
}

async function tapWithSiteFeedback(page, target, pressedTarget = target) {
  await target.scrollIntoViewIfNeeded();
  assert.equal(await target.evaluate(el => getComputedStyle(el).webkitTapHighlightColor), 'rgba(0, 0, 0, 0)', String(target));
  const box = await target.boundingBox();
  const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const touch = await page.context().newCDPSession(page);
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
  try {
    assert.equal(await pressedTarget.getAttribute('data-ui-pressed'), '');
    assert.equal(await pressedTarget.evaluate(el => getComputedStyle(el).filter), 'brightness(0.96)');
  } finally {
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await touch.detach();
  }
}

async function verifyNavigation(context) {
  const datesPage = await context.newPage();
  await datesPage.goto(route + '?view=home');
  await datesPage.evaluate(async () => {
    const game = { game_id: '438442', user_id: '601', nickname: '첫 번째 기록자' };
    const response = await window.fetch('https://record-demo.invalid/rest/v1/game_play_records', {
      method: 'POST',
      body: JSON.stringify([
        { ...game, id: 901, played_at: '2026-10-31', created_at: '2026-12-07T10:00:00Z', group_name: '코티지보드 동호회', review_text: '10월에 남긴 게임평' },
        { ...game, id: 902, played_at: '2026-12-01', group_name: '다른 모임', review_text: '12월에 남긴 게임평' },
        { ...game, id: 903, game_id: '199792', played_at: '2026-08-13', group_name: '다른 모임', review_text: '에버델의 게임평' },
      ]),
    });
    if (!response.ok) throw new Error('Could not add navigation dates');
  });
  for (const count of [0, 1]) {
    await datesPage.evaluate(count => {
      const key = 'cottage_record_demo_data_v2';
      const data = JSON.parse(sessionStorage.getItem(key));
      const now = new Date();
      const today = [now.getFullYear(), now.getMonth() + 1, now.getDate()]
        .map(part => String(part).padStart(2, '0')).join('-');
      data.meeting_votes = count ? [{
        vote_date: today, user_id: '501', nickname: '테스트회원', time_start: 12, time_end: 15,
      }] : [];
      sessionStorage.setItem(key, JSON.stringify(data));
    }, count);
    await datesPage.goto(route + '?view=home&focus=meeting');
    const preview = datesPage.locator('#meetingPreview');
    await preview.locator(count ? '.meeting-preview-card' : '.meeting-preview-empty').waitFor();
    await datesPage.locator('#recentPlayBody .rp-rich-card').first().waitFor({ state: 'attached' });
    await datesPage.waitForFunction(count => {
      const maxScroll = document.scrollingElement.scrollHeight - window.innerHeight;
      const section = document.querySelector('#meeting');
      const sectionTop = section.getBoundingClientRect().top + window.scrollY;
      const header = document.querySelector('.site-header').offsetHeight;
      // 섹션 머리는 헤더 밑에 붙는 허브 칩 줄 아래에 닿는다(#meeting scroll-margin-top)
      const chips = parseFloat(getComputedStyle(section).scrollMarginTop) || 0;
      const destination = count ? Math.min(sectionTop - header - chips, maxScroll) : maxScroll;
      return Math.abs(window.scrollY - destination) < 2;
    }, count);
  }
  const meetingDay = datesPage.locator('.meeting-day-chip:not(.is-selected)').first();
  const meetingDate = await meetingDay.getAttribute('data-date');
  await tapWithSiteFeedback(datesPage, meetingDay);
  await datesPage.locator(`.meeting-day-chip.is-selected[data-date="${meetingDate}"]`).waitFor();
  await datesPage.goto(route + '?embed=1');
  const datePanel = datesPage.locator('#prPanelRecords');
  const december = datePanel.locator('.pr-sub-session.is-open[data-date="2026-12-01"]');
  await december.getByRole('button', { name: '이전 기록 날짜' }).waitFor();
  assert.ok(await december.locator('.pr-rec-row').count() > 0);
  assert.equal(await datePanel.locator('.pr-sub-session:not(.is-open) .pr-rec-row').count(), 0);
  assert.ok(await december.getByRole('button', { name: '다음 기록 날짜' }).isDisabled());
  assert.equal(await december.locator('.play-date-arrow').last().getAttribute('aria-label'), '이전 기록 날짜');

  const myFilter = datePanel.getByRole('switch', { name: /내 기록만/ });
  assert.equal(await myFilter.getAttribute('aria-checked'), 'false');
  await datesPage.setViewportSize({ width: 320, height: 844 });
  const controlsFit = await datePanel.locator('.pr-view-options').evaluate(row => {
    const buttons = [...row.querySelectorAll('button')];
    return buttons.length === 2 && buttons[0].offsetTop === buttons[1].offsetTop &&
      row.scrollWidth === row.clientWidth && buttons.every(button => {
        const [label, knob, state] = button.children;
        const center = element => element.offsetTop + element.offsetHeight / 2;
        return button.scrollWidth === button.clientWidth &&
          label.getBoundingClientRect().right + 4 <= knob.getBoundingClientRect().left &&
          knob.getBoundingClientRect().right + 4 <= state.getBoundingClientRect().left &&
          Math.abs(center(state) - center(label)) <= 1 && getComputedStyle(label).whiteSpace === 'nowrap' &&
          button.offsetHeight <= 34 && knob.offsetWidth === 24 && knob.offsetHeight === 12 &&
          getComputedStyle(state).fontSize === '10px';
      });
  });
  assert.ok(controlsFit);
  await datesPage.setViewportSize({ width: 390, height: 844 });
  await myFilter.click();
  assert.equal(await datePanel.getByRole('switch', { name: /내 기록만/ }).getAttribute('aria-checked'), 'true');
  assert.equal(await datePanel.locator('.pr-rec-row[data-id="902"]').count(), 0);
  assert.equal(await datePanel.locator('.pr-rec-row[data-id="801"]').count(), 1);
  for (const view of ['모임별', '게임별', '날짜별']) {
    await datePanel.getByRole('button', { name: view, exact: true }).click();
    await datePanel.getByRole('button', { name: view, exact: true, pressed: true }).waitFor();
    assert.equal(await datePanel.getByRole('switch', { name: /내 기록만/ }).getAttribute('aria-checked'), 'true');
  }
  await datePanel.getByRole('switch', { name: /내 기록만/ }).click();
  await datePanel.locator('.pr-sub-session.is-open[data-date="2026-12-01"]').waitFor();

  const touch = await context.newCDPSession(datesPage);
  const touchEvent = (type, point) => touch.send('Input.dispatchTouchEvent', { type, touchPoints: point ? [point] : [] });
  const swipe = async (target, dx) => {
    await target.scrollIntoViewIfNeeded();
    const box = await target.boundingBox();
    assert.ok(box);
    const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    await touchEvent('touchStart', point);
    await touchEvent('touchMove', { ...point, x: point.x + dx / 3 });
    await touchEvent('touchMove', { ...point, x: point.x + dx });
    await touchEvent('touchEnd');
  };
  const makePhotoStripOverflow = strip => strip.evaluate(el => {
    el.style.width = '250px';
    const item = el.querySelector('.pr-rec-photo-item');
    item.style.width = '110px';
    item.querySelector('img').style.width = '100%';
    el.append(item.cloneNode(true), item.cloneNode(true));
  });
  const assertPhotoStripAtEnd = async strip => {
    await datesPage.waitForFunction(el => {
      const max = el.scrollWidth - el.clientWidth;
      return max > 0 && el.scrollLeft >= max - 1;
    }, await strip.elementHandle());
  };
  const header = await december.locator('.pr-sub-hd').boundingBox();
  const contact = { x: header.x + header.width / 2, y: header.y + header.height / 2 };
  await touchEvent('touchStart', contact);
  await touchEvent('touchMove', { ...contact, x: contact.x - 24 });
  const incoming = datesPage.locator('.play-date-slide-layer .play-date-preview[data-date="2026-11-28"]');
  await incoming.waitFor({ state: 'attached' });
  await touchEvent('touchMove', { ...contact, x: contact.x - 116 });
  assert.match(await datesPage.locator('.play-date-slide-track').evaluate(el => el.style.transform), /^translateX\(-\d+px\)$/);
  await touchEvent('touchEnd');
  const november = datePanel.locator('.pr-sub-session.is-open[data-date="2026-11-28"]');
  await november.waitFor();
  const assertPhotoBeforeReviews = async date => {
    const record = date.locator('.pr-rec-row[data-id="801"]');
    assert.ok(await record.evaluate(row => {
      const photo = row.querySelector('.pr-rec-photo-wrap');
      const reviews = row.querySelector('.pr-rec-reviews');
      return photo && reviews?.querySelector('.pr-rec-review--linked') &&
        photo.getBoundingClientRect().left === reviews.getBoundingClientRect().left &&
        Boolean(photo.compareDocumentPosition(reviews) & Node.DOCUMENT_POSITION_FOLLOWING);
    }));
  };
  await assertPhotoBeforeReviews(november);
  await datesPage.locator('.play-date-slide-layer').waitFor({ state: 'detached' });
  const tabsBottom = await datesPage.locator('.pr-tabs').evaluate(el => el.getBoundingClientRect().bottom);
  assert.ok(Math.abs((await november.boundingBox()).y - tabsBottom) < 3);

  const novemberHeader = await november.locator('.pr-sub-date').boundingBox();
  const shortDrag = { x: novemberHeader.x + 35, y: novemberHeader.y + 10 };
  await touchEvent('touchStart', shortDrag);
  await touchEvent('touchMove', { ...shortDrag, x: shortDrag.x + 20 });
  await datesPage.locator('.play-date-slide-layer').waitFor({ state: 'attached' });
  await touchEvent('touchEnd');
  await datesPage.locator('.play-date-slide-layer').waitFor({ state: 'detached' });
  assert.ok(await november.isVisible());

  const photos = november.locator('.pr-rec-photo-wrap').first();
  await makePhotoStripOverflow(photos);
  await swipe(photos.locator('img').first(), -116);
  await assertPhotoStripAtEnd(photos);
  assert.equal(await datesPage.locator('.play-date-slide-layer').count(), 0);
  assert.ok(await november.isVisible());
  await swipe(photos.locator('img').last(), -116);
  await datePanel.locator('.pr-sub-session.is-open[data-date="2026-10-31"]').waitFor();
  await datesPage.locator('.play-date-slide-layer').waitFor({ state: 'detached' });

  await datePanel.getByRole('button', { name: '모임별', exact: true }).click();
  await datePanel.getByRole('button', { name: '모임별', exact: true, pressed: true }).waitFor();
  const club = datePanel.locator('.pr-session').filter({ has: datesPage.getByText('코티지보드 동호회', { exact: true }) });
  await club.locator('.pr-session-toggle').click();
  const clubNovember = club.locator('.pr-sub-session.is-open[data-date="2026-11-28"]');
  assert.ok(await clubNovember.getByRole('button', { name: '다음 기록 날짜' }).isDisabled());
  await assertPhotoBeforeReviews(clubNovember);
  assert.equal(await clubNovember.locator('[data-personal-game-badges]').count(), 0);
  const singlePhoto = clubNovember.locator('.pr-rec-photo-wrap').first();
  await singlePhoto.locator('img').first().evaluate(img => { img.style.width = '180px'; });
  assert.ok(await singlePhoto.evaluate(strip => strip.scrollWidth === strip.clientWidth));
  await swipe(singlePhoto.locator('img').first(), -116);
  await club.locator('.pr-sub-session.is-open[data-date="2026-10-31"]').waitFor();

  await datePanel.getByRole('button', { name: '게임별', exact: true }).click();
  await datePanel.getByRole('button', { name: '게임별', exact: true, pressed: true }).waitFor();
  const cardGameName = datePanel.getByRole('button', { name: '페야의늪', exact: true });
  await cardGameName.click();
  const infoSheet = datesPage.locator('#gameSheet.is-active');
  await infoSheet.locator('.sheet-sticky-title').getByText('페야의늪', { exact: true }).waitFor();
  assert.ok(await infoSheet.getByRole('button', { name: '다음 게임', exact: true }).isEnabled());
  await infoSheet.locator('.sheet-sticky-close').click();
  await datePanel.getByRole('button', { name: '페야의늪 기록 열기', exact: true }).click();
  const gameSheet = datesPage.locator('#gameSheet.is-active');
  const gameTitle = gameSheet.locator('.sheet-sticky-title');
  assert.match(await gameTitle.innerText(), /페야의늪 기록/);
  const sheetPanel = gameSheet.locator('.game-sheet-panel');
  const gameNavigation = sheetPanel.locator(':scope > .play-date-controls');
  const previousGame = gameNavigation.getByRole('button', { name: '이전 게임' });
  const nextGame = gameNavigation.getByRole('button', { name: '다음 게임' });
  assert.ok(await previousGame.isDisabled());
  assert.ok(await nextGame.isEnabled());
  const social = gameSheet.locator('.sheet-social-group');
  await social.locator('.sheet-comments-list').getByText('12월에 남긴 게임평').waitFor();
  await social.locator('.sheet-photo-grid .pr-rec-photo').first().waitFor();
  const gameRecords = social.locator('.sheet-my-records-list');
  await gameRecords.locator('.sheet-my-record-item').first().getByText('26.12.01(화)', { exact: false }).waitFor();
  for (const [index, label] of ['플레이기록', '사진', '게임평'].entries()) {
    assert.ok((await social.locator(':scope > div').nth(index).innerText()).startsWith(label));
  }
  await gameRecords.locator('.sheet-list-more-btn').click();
  await gameRecords.locator('.sheet-my-record-item').nth(1).getByText('26.11.28(토)', { exact: false }).waitFor();
  assert.ok(await gameRecords.locator('.sheet-my-record-item').nth(1).evaluate(row => {
    const previous = row.closest('.sheet-list-rest').previousElementSibling;
    const style = getComputedStyle(row);
    return style.borderRadius === '0px' && style.borderTopWidth === '1px' &&
      style.borderLeftWidth === '0px' && Math.abs(previous.getBoundingClientRect().bottom - row.getBoundingClientRect().top) < 1;
  }));
  assert.equal(await gameRecords.locator('.sheet-play-record-photos .pr-rec-photo').count(), 2);
  assert.equal(await gameRecords.locator('.sheet-play-record-photos .pr-rec-photo').first()
    .evaluate(photo => getComputedStyle(photo).height), '96px');
  assert.equal(await gameRecords.locator('.sheet-comment-text').count(), 0);
  await gameRecords.scrollIntoViewIfNeeded();
  await gameSheet.locator('.game-sheet-scroll').evaluate(el => {
    if (el.scrollTop === 0) el.scrollTop = el.scrollHeight;
  });
  const shellBox = await sheetPanel.boundingBox();
  const arrowBox = await nextGame.boundingBox();
  assert.ok(Math.abs(arrowBox.y + arrowBox.height / 2 - shellBox.y - shellBox.height / 2) < 3);
  if (process.env.RECORD_DEMO_SCREENSHOT) {
    await sheetPanel.locator('.game-sheet-scroll').evaluate(el => { el.scrollTop = 0; });
    await datesPage.screenshot({ path: process.env.RECORD_DEMO_SCREENSHOT });
  }

  const nextRecordedTitle = await datePanel.locator('.pr-game-card-name').nth(1).innerText();
  const recordedTop = await sheetPanel.locator('.game-sheet-scroll').evaluate(el => el.scrollTop);
  const galleryPhotoWidth = await social.locator('.sheet-photo-grid .pr-rec-photo').first()
    .evaluate(photo => photo.getBoundingClientRect().width);
  await nextGame.click();
  await gameSheet.getByText(`${nextRecordedTitle} 기록`, { exact: true }).waitFor();
  assert.equal(await sheetPanel.locator('.game-sheet-scroll').evaluate(el => el.scrollTop), 0);
  assert.ok(await previousGame.isEnabled());
  const titleBox = await gameTitle.boundingBox();
  const gameContact = { x: titleBox.x + titleBox.width / 2, y: titleBox.y + titleBox.height / 2 };
  await touchEvent('touchStart', gameContact);
  await touchEvent('touchMove', { ...gameContact, x: gameContact.x + 35 });
  const incomingGame = datesPage.locator('.play-date-slide-layer--sheet [data-game-key]');
  await incomingGame.waitFor({ state: 'attached' });
  assert.match(await incomingGame.textContent(), /페야의늪 기록/);
  assert.equal(await incomingGame.evaluate(panel => panel.scrollTop), recordedTop);
  assert.equal(await incomingGame.locator('.sheet-photo-grid .pr-rec-photo').first()
    .evaluate(photo => photo.getBoundingClientRect().width), galleryPhotoWidth);
  await touchEvent('touchMove', { ...gameContact, x: gameContact.x + 116 });
  await touchEvent('touchEnd');
  await gameSheet.getByText('페야의늪 기록', { exact: true }).waitFor();
  await social.locator('.sheet-comments-list').getByText('12월에 남긴 게임평').waitFor();
  await gameRecords.getByRole('button', { name: '접기 ▴' }).waitFor();
  for (const target of [
    social.locator('.sheet-photo-grid .pr-rec-photo').first(),
    gameRecords.locator('.sheet-list-more-btn'),
    sheetPanel.locator('#sheetLikeBtnWrap .sheet-reaction-btn'),
    sheetPanel.locator('#sheetCuriousBtnWrap .sheet-reaction-btn'),
  ]) {
    await swipe(target, -116);
    await gameSheet.getByText(`${nextRecordedTitle} 기록`, { exact: true }).waitFor();
    await previousGame.click();
    await gameSheet.getByText('페야의늪 기록', { exact: true }).waitFor();
  }
  const detailScroll = gameSheet.locator('.game-sheet-scroll');
  const detailTop = await detailScroll.evaluate(el => {
    el.querySelector('.sheet-sticky-bar').dataset.resumeTest = 'record-list';
    el.scrollTop = el.scrollHeight;
    return el.scrollTop;
  });
  assert.ok(detailTop > 0);
  const recordPrevious = gameSheet.getByRole('button', { name: '이전 게임', exact: true });
  const recordNext = gameSheet.getByRole('button', { name: '다음 게임', exact: true });
  const infoLink = gameSheet.getByRole('button', { name: '← 게임 정보', exact: true });
  const recordReturn = gameSheet.getByRole('button', { name: '게임 기록으로 돌아가기', exact: true });
  const recordLink = gameSheet.getByRole('button', { name: '기록 페이지에서 보기 & 남기기 →' });
  assert.ok(await recordPrevious.isDisabled());
  assert.ok(await recordNext.isEnabled());
  await infoLink.evaluate(button => button.click());
  await recordReturn.waitFor();
  assert.equal(await recordNext.count(), 0);
  assert.ok(await recordReturn.evaluate(button => button.getBoundingClientRect().right >
    button.closest('.game-sheet-panel').getBoundingClientRect().right - 10));
  await recordLink.evaluate(button => button.click());
  assert.ok(await recordPrevious.isDisabled());
  assert.ok(await recordNext.isEnabled());
  assert.equal(await detailScroll.locator('[data-resume-test="record-list"]').count(), 1);
  assert.equal(await detailScroll.evaluate(el => el.scrollTop), detailTop);
  await infoLink.evaluate(button => button.click());
  await recordReturn.click();
  const incomingRecord = datesPage.locator('.play-date-slide-layer .game-sheet-scroll')
    .filter({ has: datesPage.locator('[data-resume-test="record-list"]') });
  await incomingRecord.waitFor();
  assert.equal(await incomingRecord.evaluate(el => el.scrollTop), detailTop);
  await recordNext.waitFor();
  await infoLink.evaluate(button => button.click());
  const boardTouch = await context.newCDPSession(datesPage);
  const infoTitle = await gameSheet.locator('.sheet-sticky-title').boundingBox();
  const boardContact = { x: infoTitle.x + infoTitle.width / 2, y: infoTitle.y + infoTitle.height / 2 };
  await boardTouch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [boardContact] });
  await boardTouch.send('Input.dispatchTouchEvent', {
    type: 'touchMove', touchPoints: [{ ...boardContact, x: boardContact.x - 40 }],
  });
  await incomingRecord.waitFor();
  assert.equal(await incomingRecord.evaluate(el => el.scrollTop), detailTop);
  await boardTouch.send('Input.dispatchTouchEvent', {
    type: 'touchMove', touchPoints: [{ ...boardContact, x: boardContact.x - 116 }],
  });
  await boardTouch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await recordNext.waitFor();
  const sheetPhotos = gameRecords.locator('.sheet-play-record-photos .pr-rec-photo-wrap').first();
  await makePhotoStripOverflow(sheetPhotos);
  await swipe(sheetPhotos.locator('img').first(), -116);
  await assertPhotoStripAtEnd(sheetPhotos);
  assert.match(await gameTitle.innerText(), /페야의늪 기록/);
  await swipe(sheetPhotos.locator('img').last(), -116);
  await gameSheet.getByText(`${nextRecordedTitle} 기록`, { exact: true }).waitFor();
  await gameSheet.locator('.sheet-sticky-close').click();
  await gameSheet.waitFor({ state: 'hidden' });
  await cardGameName.waitFor();
  await datePanel.getByRole('button', { name: '날짜별', exact: true }).click();
  await datePanel.getByRole('button', { name: '날짜별', exact: true, pressed: true }).waitFor();
  const dateRecord = datePanel.locator('.pr-sub-session.is-open[data-date="2026-12-01"] .pr-rec-row').first();
  await dateRecord.getByRole('button', { name: '페야의늪 게임 정보 열기', exact: true }).click();
  await gameTitle.getByText('페야의늪', { exact: true }).waitFor();
  await gameSheet.locator('.sheet-sticky-close').click();
  await dateRecord.getByRole('button', { name: '페야의늪', exact: true }).click();
  await gameTitle.getByText('페야의늪', { exact: true }).waitFor();
  await gameSheet.getByRole('button', { name: '기록 페이지에서 보기 & 남기기 →' }).click();
  const regularRecords = gameSheet.locator('.sheet-my-records-list');
  await regularRecords.locator('.sheet-my-record-item').first().getByText('26.12.01(화)', { exact: false }).waitFor();
  await regularRecords.locator('.sheet-list-more-btn').click();
  await regularRecords.locator('.sheet-my-record-item').nth(1).getByText('26.11.28(토)', { exact: false }).waitFor();
  await regularRecords.locator('.pr-rec-photo').first().waitFor();
  assert.deepEqual(await datesPage.evaluate(() => {
    const el = document.createElement('div');
    el.innerHTML = window.buildPlayPeopleHtml({ user_id: '1', nickname: '덕 지', player_names: '덕지, 설애, 설 애' });
    return Array.from(el.querySelectorAll('[data-nick]'), item => item.dataset.nick);
  }), ['덕 지', '설애']);

  const assertScrollAdvance = async (current, older) => {
    const toggle = datesPage.getByRole('switch', { name: '스크롤로 날짜 자동 펼치기' });
    assert.equal(await toggle.getAttribute('aria-checked'), 'true');
    assert.match(await toggle.innerText(), /켜짐/);
    await toggle.click();
    assert.equal(await toggle.getAttribute('aria-checked'), 'false');
    assert.match(await toggle.innerText(), /꺼짐/);
    await current.evaluate(card => {
      card.querySelector('.pr-sub-body').style.minHeight = '650px';
      document.body.style.paddingTop = '420px';
      document.body.style.paddingBottom = '800px';
    });
    const crossing = await current.evaluate(card => window.scrollY + card.getBoundingClientRect().bottom - window.innerHeight / 2);
    const scroll = top => datesPage.evaluate(async y => {
      window.scrollTo({ top: y, behavior: 'instant' });
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    }, top);
    await scroll(crossing + 12);
    await current.waitFor();
    await toggle.click();
    await scroll(crossing - 30);
    await current.waitFor();
    await scroll(crossing + 12);
    await older.waitFor();
    await current.waitFor({ state: 'hidden' });
    assert.equal(await datesPage.locator('.pr-sub-session.is-open:visible').count(), 1);
    await older.evaluate(card => { card.querySelector('.pr-sub-body').style.minHeight = '650px'; });
    const upwardCrossing = await older.evaluate(card => window.scrollY + card.getBoundingClientRect().top - window.innerHeight / 2);
    assert.ok(upwardCrossing > 12);
    await scroll(upwardCrossing + 30);
    await older.waitFor();
    await scroll(upwardCrossing - 12);
    await current.waitFor();
    await older.waitFor({ state: 'hidden' });
    assert.equal(await datesPage.locator('.pr-sub-session.is-open:visible').count(), 1);
  };
  await datesPage.goto(route + '?embed=1');
  await assertScrollAdvance(
    datePanel.locator('.pr-sub-session.is-open[data-date="2026-12-01"]'),
    datePanel.locator('.pr-sub-session.is-open[data-date="2026-11-28"]')
  );
  await datePanel.getByRole('button', { name: '모임별', exact: true }).click();
  await datePanel.getByRole('button', { name: '모임별', exact: true, pressed: true }).waitFor();
  await club.locator('.pr-session-toggle').click();
  await assertScrollAdvance(
    club.locator('.pr-sub-session.is-open[data-date="2026-11-28"]'),
    club.locator('.pr-sub-session.is-open[data-date="2026-10-31"]')
  );

  await datesPage.evaluate(async () => {
    const game = { game_id: '438442', user_id: '601', nickname: '첫 번째 기록자' };
    const newerImports = Array.from({ length: 501 }, (_, i) => ({
      ...game, id: 2000 + i, group_name: '다른 모임',
      played_at: '2025-06-19', created_at: '2026-12-08T00:00:00Z',
    }));
    const response = await window.fetch('https://record-demo.invalid/rest/v1/game_play_records', {
      method: 'POST', body: JSON.stringify([
        { ...game, id: 1000, group_name: '코티지보드 동호회',
          played_at: '2026-12-06', created_at: '2026-12-06T12:00:00Z', review_text: '최신 동호회 모임 후기' },
        ...newerImports,
      ]),
    });
    if (!response.ok) throw new Error('Could not seed the club history fixture');
  });
  await datesPage.goto(route + '?view=history');
  const history = datesPage.locator('#historyRoot');
  const latestClubDate = history.locator('.pr-sub-session.is-open[data-date="2026-12-06"]');
  await latestClubDate.getByText('최신 동호회 모임 후기').waitFor();
  assert.equal(await history.locator('.pr-sub-session[data-date="2026-12-01"]').count(), 0);
  assert.equal(await history.locator('.pr-sub-session[data-date="2025-06-19"]').count(), 0);
  assert.match(await latestClubDate.locator('.pr-sub-date').innerText(), /26\.12\.06\(일\)/);
  await swipe(latestClubDate.locator('.pr-sub-date'), -116);
  const previousClubDate = history.locator('.pr-sub-session.is-open[data-date="2026-11-28"]');
  await previousClubDate.locator('.pr-group-card').first().waitFor();
  assert.match(await previousClubDate.locator('.pr-player-header').first().innerText(), /첫 번째 기록자/);
  await previousClubDate.getByRole('button', { name: '다음 기록 날짜' }).click();
  await latestClubDate.waitFor();
  const historyToggle = datesPage.getByRole('switch', { name: '스크롤로 날짜 자동 펼치기' });
  const historySwitchStyle = () => historyToggle.evaluate(button => {
    const knob = button.querySelector('.pr-switch-knob');
    const state = button.querySelector('.pr-switch-state');
    return {
      display: getComputedStyle(button).display,
      height: button.offsetHeight,
      knob: knob && [knob.offsetWidth, knob.offsetHeight],
      background: knob && getComputedStyle(knob).backgroundColor,
      state: state?.textContent,
    };
  });
  const on = await historySwitchStyle();
  assert.deepEqual([on.display, on.height, on.knob, on.state], ['flex', 34, [24, 12], '켜짐']);
  await historyToggle.click();
  const off = await historySwitchStyle();
  assert.notEqual(off.background, on.background);
  assert.equal(off.state, '꺼짐');
  await historyToggle.click();
  await assertScrollAdvance(latestClubDate, previousClubDate);

  await datesPage.goto(route + '?view=owned');
  await datesPage.setViewportSize({ width: 380, height: 640 });
  const toolbarToggle = datesPage.locator('#ownedToolsToggle');
  const toolbar = datesPage.locator('#ownedToolbar');
  await toolbar.waitFor({ state: 'hidden' });
  assert.equal(await toolbarToggle.getAttribute('aria-expanded'), 'false');
  await toolbarToggle.click();
  await toolbar.waitFor();
  assert.equal(await toolbarToggle.getAttribute('aria-expanded'), 'true');
  await toolbarToggle.click();
  await toolbar.waitFor({ state: 'hidden' });
  const ownedList = datesPage.locator('#ownedGameList');
  const pagination = datesPage.locator('#ownedPagination');
  const firstOwned = ownedList.locator('.owned-game-item').first();
  await firstOwned.waitFor();
  await firstOwned.scrollIntoViewIfNeeded();
  const firstGameKey = await firstOwned.getAttribute('data-game');
  assert.ok(await ownedList.getByRole('button', { name: '이전 페이지' }).isDisabled());
  await swipe(firstOwned, -116);
  await pagination.locator('[data-page="2"].is-active').waitFor();
  assert.notEqual(await firstOwned.getAttribute('data-game'), firstGameKey);
  assert.equal(await datesPage.locator('#gameSheet.is-active').count(), 0);
  await ownedList.getByRole('button', { name: '이전 페이지' }).click();
  await pagination.locator('[data-page="1"].is-active').waitFor();
  assert.equal(await firstOwned.getAttribute('data-game'), firstGameKey);
  const lastPage = Number(await pagination.locator('[data-page]').last().getAttribute('data-page'));
  await pagination.locator(`[data-page="${lastPage}"]`).click();
  for (let i = 0; i < 3; i++) await pagination.locator('[data-page-action="prev"]').click();
  assert.equal(await pagination.locator('.pagination-ellipsis').count(), 2);
  const pageNumbers = await pagination.locator('button').evaluateAll(buttons => buttons.map(button => button.offsetTop));
  assert.equal(new Set(pageNumbers).size, 1);
  assert.ok(await pagination.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
  const visibleCard = ownedList.locator('.owned-game-item').nth(1);
  await visibleCard.scrollIntoViewIfNeeded();
  const scrollTopBeforeSwipe = await datesPage.evaluate(() => window.scrollY);
  assert.ok(scrollTopBeforeSwipe > 0);
  await swipe(visibleCard, 116);
  await pagination.locator(`[data-page="${lastPage - 4}"].is-active`).waitFor();
  assert.ok(Math.abs((await datesPage.evaluate(() => window.scrollY)) - scrollTopBeforeSwipe) < 2);
  await datesPage.locator('#ownedSearchInput').fill('검색 결과가 없어야 하는 값 ZZZ');
  await ownedList.locator('.owned-empty').waitFor();
  assert.equal(await ownedList.locator('.play-date-controls').count(), 0);
  await datesPage.evaluate(async () => {
    for (const [table, game_id] of [['game_curious', '에버델'], ['game_likes', '스플렌더']]) {
      const response = await fetch(`https://record-demo.invalid/rest/v1/${table}`, {
        method: 'POST', body: JSON.stringify({ game_id, user_id: '501' }),
      });
      if (!response.ok) throw new Error('Could not seed personal filters');
    }
  });
  await datesPage.reload();
  await toolbar.waitFor({ state: 'hidden' });
  await toolbarToggle.click();
  await toolbar.waitFor();
  const filter = datesPage.locator('#ownedPlayFilter');
  assert.match(await filter.getAttribute('aria-label'), /전체 게임.+안 해본 게임/);
  await filter.click();
  assert.match(await filter.getAttribute('aria-label'), /안 해본 게임.+해본 게임/);
  assert.equal(await ownedList.locator('[data-game="페야의늪"]').count(), 0);
  for (const [label, gameKeys] of [
    ['해본 게임', ['페야의늪', '스플렌더']], ['궁금한 게임', ['에버델']], ['좋아하는 게임', ['스플렌더']],
  ]) {
    await filter.click();
    assert.ok((await filter.getAttribute('aria-label')).includes(`필터: ${label}.`));
    assert.deepEqual(await ownedList.locator('.owned-game-item').evaluateAll(items => items.map(item => item.dataset.game).sort()), gameKeys.sort());
  }
  await filter.click();
  assert.match(await filter.getAttribute('aria-label'), /필터: 전체 게임/);
  await datesPage.close();

  const recordsBoardPage = await context.newPage();
  await recordsBoardPage.goto(route + '?view=home');
  await recordsBoardPage.evaluate(async () => {
    const common = { game_id: '438442', user_id: '501', nickname: '테스트회원', group_name: '코티지보드 동호회' };
    const base = 'https://record-demo.invalid/rest/v1/';
    const photos = '/assets/images/shelf-locations/';
    const reset = await fetch(base + 'game_play_records?id=in.(801,802)', { method: 'DELETE' });
    if (!reset.ok) throw new Error('Could not reset the records board');
    const records = [
      { ...common, id: 850, played_at: '2026-12-07', created_at: '2026-12-07T02:00:00Z', review_text: '최신 플레이 후기', photo_url: photos + 'heavy_strategy.webp' },
      { ...common, id: 851, played_at: '2026-12-01', created_at: '2026-12-08T03:00:00Z', review_text: '늦게 등록한 플레이 후기', photo_url: photos + 'light_family.webp' },
      { ...common, id: 852, played_at: '2026-12-02', created_at: '2026-12-02T03:00:00Z', user_id: '601', nickname: '첫 번째 기록자' },
      { ...common, id: 853, game_id: '148228', played_at: '2026-11-30', created_at: '2026-11-30T03:00:00Z' },
      { ...common, id: 854, played_at: '2026-12-07', created_at: '2026-12-07T03:00:00Z', user_id: '601', nickname: '첫 번째 기록자' },
    ];
    const comments = [
      { record_id: '852', created_at: '2026-12-08T04:00:00Z', comment_text: '다른 회원 기록에 연결된 게임평' },
      { record_id: null, created_at: '2026-12-05T04:00:00Z', comment_text: '게임에만 남긴 게임평' },
    ].map((comment, index) => ({ ...comment, id: 'board-review-' + index, user_id: '501', game_key: '페야의늪' }));
    for (const [table, rows] of [['game_play_records', records], ['game_comments', comments]]) {
      const response = await fetch(base + table, { method: 'POST', body: JSON.stringify(rows) });
      if (!response.ok) throw new Error('Could not seed the records board');
    }
  });
  await recordsBoardPage.evaluate(() => window.openProfilePanel('records'));
  const recordsBoard = recordsBoardPage.locator('#profileSubSheet');
  await recordsBoard.locator('.record-photo-thumb').first().waitFor();
  const headers = await recordsBoard.locator('.profile-activity-header').allTextContents();
  assert.deepEqual(headers.slice(0, 3).map(text => text.trim().split(' ')[1]), ['플레이', '사진', '게임평']);
  assert.ok(await recordsBoard.locator('.profile-activity-group--plays .profile-activity-item:visible').count() <= 3);
  assert.deepEqual(await recordsBoard.locator('.profile-play-date').allTextContents(),
    ['26.12.07(월)', '26.12.01(화)', '26.11.30(월)']);
  assert.deepEqual(await recordsBoard.locator('.profile-review-date').allTextContents(),
    ['26.12.07(월)', '26.12.05(토)', '26.12.02(수)', '26.12.01(화)']);
  assert.deepEqual(await recordsBoard.locator('.record-photo-thumb').evaluateAll(imgs => imgs.map(img => img.getAttribute('src').split('/').at(-1))),
    ['heavy_strategy.webp', 'light_family.webp']);
  const reviewGroup = recordsBoard.locator('.profile-activity-group--review');
  const expandedReview = reviewGroup.getByText('늦게 등록한 플레이 후기', { exact: true });
  assert.ok(!(await expandedReview.isVisible()));
  await reviewGroup.getByRole('button', { name: '전체보기 ▼' }).click();
  await expandedReview.waitFor();
  await recordsBoard.locator('.profile-subsheet-back').click();
  await recordsBoard.waitFor({ state: 'detached' });
  await recordsBoardPage.locator('#profilePanel [data-subsheet="records"]').click();
  await expandedReview.waitFor();
  await reviewGroup.getByRole('button', { name: '접기 ▲' }).click();
  await expandedReview.waitFor({ state: 'hidden' });
  const detailSheet = recordsBoardPage.locator('#gameSheet.is-active');
  const boardGameTitle = detailSheet.locator('.sheet-sticky-title');
  const closeDetail = () => detailSheet.locator('.sheet-sticky-close').click();
  const plays = recordsBoard.locator('.profile-activity-group--plays');
  for (const section of [plays, reviewGroup]) {
    for (const name of ['페야의늪', '페야의늪 게임 정보 열기']) {
      await section.getByRole('button', { name, exact: true }).first().click();
      await boardGameTitle.getByText('페야의늪', { exact: true }).waitFor();
      if (section === plays) assert.ok(await detailSheet.getByRole('button', { name: '다음 게임', exact: true }).isEnabled());
      await closeDetail();
    }
  }
  const boardFrame = recordsBoardPage.locator('.board-frame-modal.is-open');
  const hub = boardFrame.frameLocator('iframe');
  const closeBoardFrame = async () => {
    await boardFrame.getByRole('button', { name: '플레이 기록 닫기' }).click();
    await boardFrame.waitFor({ state: 'detached' });
    await recordsBoard.waitFor();
  };
  const playDate = plays.locator('.profile-play-date').first();
  await tapWithSiteFeedback(recordsBoardPage, playDate, plays.locator('[data-profile-record]').first());
  const myRecord = hub.locator('.pr-rec-row.is-record-target[data-id="850"]');
  await myRecord.waitFor();
  assert.equal(await hub.getByRole('switch', { name: '내 기록만' }).getAttribute('aria-checked'), 'true');
  assert.equal(await hub.locator('.pr-rec-row[data-id="854"]').count(), 0);
  assert.ok(await myRecord.evaluate(row => {
    const outline = row.closest('.pr-record-target-start') || row;
    return getComputedStyle(outline).outlineColor === 'rgb(180, 129, 97)';
  }));
  await closeBoardFrame();
  await reviewGroup.getByRole('button', { name: '전체보기 ▼' }).click();
  const linkedReview = reviewGroup.getByText('다른 회원 기록에 연결된 게임평', { exact: true });
  const linkedReviewCard = reviewGroup.locator('[data-profile-record]').filter({ hasText: '다른 회원 기록에 연결된 게임평' });
  await tapWithSiteFeedback(recordsBoardPage, linkedReview, linkedReviewCard);
  await hub.locator('.pr-rec-row.is-record-target[data-id="852"]').getByText('다른 회원 기록에 연결된 게임평').waitFor();
  assert.equal(await hub.getByRole('switch', { name: '내 기록만' }).getAttribute('aria-checked'), 'false');
  await closeBoardFrame();
  await reviewGroup.getByText('게임에만 남긴 게임평', { exact: true }).click();
  const standaloneReview = detailSheet.locator('[data-sheet-comment-id="board-review-1"].is-record-target');
  await standaloneReview.waitFor();
  assert.ok(await standaloneReview.evaluate(row => {
    const panel = row.closest('.game-sheet-scroll').getBoundingClientRect();
    const rect = row.getBoundingClientRect();
    return rect.top >= panel.top && rect.bottom <= panel.bottom;
  }));
  await closeDetail();
  const boardPhoto = recordsBoard.locator('.record-photo-thumb').first();
  await boardPhoto.click();
  const boardLightbox = recordsBoardPage.locator('.pr-lightbox');
  const lightboxRecord = boardLightbox.locator('.pr-lightbox-record');
  await lightboxRecord.getByText(/26\.12\.07\(월\)/).waitFor();
  const gameCover = boardLightbox.getByRole('button', { name: '게임 정보 열기', exact: true });
  assert.ok((await gameCover.boundingBox()).x < (await lightboxRecord.boundingBox()).x);
  await gameCover.click();
  await boardGameTitle.getByText('페야의늪', { exact: true }).waitFor();
  await boardLightbox.waitFor({ state: 'detached' });
  await closeDetail();
  await boardPhoto.click();
  await lightboxRecord.click();
  await boardGameTitle.getByText('페야의늪 기록', { exact: true }).waitFor();
  await detailSheet.locator('.sheet-my-record-item').first().getByText(/26\.12\.07\(월\)/).waitFor();
  await detailSheet.locator('.sheet-photo-grid .pr-rec-photo').first().waitFor();
  const latestPhoto = detailSheet.locator('.sheet-photo-grid img[src$="heavy_strategy.webp"]').first();
  await latestPhoto.click();
  await recordsBoardPage.locator('.pr-lightbox-caption').getByText(/26\.12\.07\(월\)/).waitFor();
  await recordsBoardPage.reload();
  await recordsBoardPage.evaluate(() => window.openGameSheet('페야의늪'));
  const dateWithWeekday = /^26\.\d{2}\.\d{2}\([일월화수목금토]\)$/;
  for (const section of ['sheetCommentsPreview', 'sheetPlayPreview']) {
    const dates = recordsBoardPage.locator(`[id^="${section}-"] .sheet-comment-date`);
    await dates.first().waitFor();
    assert.ok((await dates.allTextContents()).every(text => dateWithWeekday.test(text)));
  }
  await recordsBoardPage.locator('.sheet-info-photos button')
    .filter({ has: recordsBoardPage.locator('img[src$="heavy_strategy.webp"]') }).press('Enter');
  const photoCaption = recordsBoardPage.locator('.pr-lightbox-caption');
  await photoCaption.waitFor();
  assert.match(await photoCaption.textContent(), /26\.12\.07\(월\)/);
  await recordsBoardPage.close();
}

async function verifyMemberProfiles(context) {
  const membersPage = await context.newPage();
  await membersPage.goto(route);
  await membersPage.evaluate(() => {
    const storageKey = 'cottage_record_demo_data_v2';
    const data = JSON.parse(sessionStorage.getItem(storageKey) || '{}');
    data.member_intros = ['너울', '수야', '베르디', '린내'].map((nickname, index) => ({
      id: String(701 + index), user_id: String(701 + index), nickname,
      created_at: `2026-12-0${8 - index}T00:00:00Z`,
      expectation: `${nickname}의 소개`,
    }));
    data.profiles = data.member_intros.map(({ user_id, nickname }) => ({ user_id, nickname }));
    sessionStorage.setItem(storageKey, JSON.stringify(data));
  });
  await membersPage.goto(route + '?view=members');
  await tapWithSiteFeedback(membersPage, membersPage.getByRole('button', { name: '너울 프로필 보드 열기' }));
  const profile = membersPage.locator('#profileSubSheet');
  const nextMember = profile.getByRole('button', { name: '다음 모임원' });
  const previousMember = profile.getByRole('button', { name: '이전 모임원' });
  await profile.getByText('너울의 소개', { exact: true }).waitFor();
  assert.ok(await previousMember.isDisabled());
  const memberTouch = await context.newCDPSession(membersPage);
  const profileBody = profile.locator('.profile-subsheet-box > .profile-subsheet-body');
  const memberGesture = await profileBody.boundingBox();
  const point = { x: memberGesture.x + memberGesture.width * 0.6, y: memberGesture.y + 140 };
  await memberTouch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
  const dragPreview = profile.locator('.profile-member-slide-panel').last();
  await memberTouch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...point, x: point.x - 36 }] });
  await dragPreview.getByText('수야의 소개', { exact: true }).waitFor();
  const firstPreviewLeft = (await dragPreview.boundingBox()).x;
  await memberTouch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...point, x: point.x - 125 }] });
  await membersPage.waitForFunction(left => {
    const incoming = document.querySelector('.profile-member-slide-panel:last-child');
    return incoming && incoming.getBoundingClientRect().x < left - 80;
  }, firstPreviewLeft);
  await membersPage.evaluate(() => {
    const db = window.CottageDB;
    const getStats = db.getMyStats;
    db.getMyStats = async (...args) => {
      if (String(args[0]) === '702') {
        await new Promise(resolve => { window.releaseMemberStats = resolve; });
      }
      return getStats.apply(db, args);
    };
    const getProfile = db.getProfileBoardData;
    db.getProfileBoardData = async (...args) => {
      if (String(args[0]) === '703' && !window.memberProfileReleased) {
        await new Promise(resolve => { window.releaseMemberProfile = resolve; });
      }
      return getProfile.apply(db, args);
    };
  });
  await memberTouch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await membersPage.waitForFunction(() => typeof window.releaseMemberStats === 'function');
  await profileBody.getByText('수야의 소개', { exact: true }).waitFor();
  assert.ok(await nextMember.isEnabled());
  assert.equal(await dragPreview.count(), 0);
  await membersPage.mouse.move(point.x, point.y);
  await membersPage.mouse.down();
  await membersPage.mouse.move(point.x + 30, point.y, { steps: 3 });
  await dragPreview.getByText('너울의 소개', { exact: true }).waitFor();
  await membersPage.mouse.up();
  await dragPreview.waitFor({ state: 'detached' });
  assert.ok(await profileBody.getByText('수야의 소개', { exact: true }).isVisible());
  await membersPage.mouse.move(point.x, point.y);
  await membersPage.mouse.down();
  await membersPage.mouse.move(point.x - 125, point.y, { steps: 5 });
  await membersPage.mouse.up();
  await profile.locator('.profile-subsheet-box > .profile-subsheet-header')
    .getByText('베르디', { exact: true }).waitFor();
  assert.ok(await nextMember.isEnabled());
  await membersPage.evaluate(() => {
    window.releaseMemberStats();
    window.memberProfileReleased = true;
    window.releaseMemberProfile();
  });
  await profileBody.getByText('베르디의 소개', { exact: true }).waitFor();
  await profileBody.evaluate(body => { body.firstElementChild.dataset.resumeTest = 'visited-profile'; });
  await nextMember.click();
  await profile.getByText('린내의 소개', { exact: true }).waitFor();
  assert.ok(await nextMember.isDisabled());
  await previousMember.click();
  await profile.getByText('베르디의 소개', { exact: true }).waitFor();
  assert.equal(await profileBody.locator('[data-resume-test="visited-profile"]').count(), 1);
  const memberPanel = membersPage.locator('#profilePanel');
  assert.ok(await memberPanel.evaluate(panel => panel.inert && panel.getAttribute('aria-hidden') === 'true'));
  await membersPage.keyboard.press('Escape');
  await profile.waitFor({ state: 'detached' });
  assert.ok(await memberPanel.evaluate(panel => !panel.inert && !panel.hasAttribute('aria-hidden')));
  const profileCard = memberPanel.locator('[data-subsheet="taste"]');
  await profileCard.click();
  await profile.getByText('베르디의 소개', { exact: true }).waitFor();
  await profile.locator('.profile-subsheet-back').click();
  await profile.waitFor({ state: 'detached' });
  await memberPanel.locator('[data-subsheet="meeting"]').click();
  await profile.getByText('모임 보드', { exact: true }).waitFor();
  await profile.getByRole('button', { name: '닫기', exact: true }).click();
  await profile.waitFor({ state: 'detached' });
  await memberPanel.waitFor({ state: 'detached' });
  await membersPage.getByRole('button', { name: '너울 내 보드 열기' }).click();
  await membersPage.locator('#profilePanel').waitFor();
  assert.equal(await membersPage.getByRole('button', { name: '다음 모임원' }).count(), 0);
  await membersPage.close();
}

async function verifyRecommendationSheets(context) {
  const page = await context.newPage();
  page.setDefaultTimeout(7000);
  const waitForAlignedRecommendation = () => page.waitForFunction(() => {
    // 추천 섹션은 헤더 밑에 붙은 메인 허브 칩 줄 바로 아래에서 시작한다.
    const chips = document.querySelector('#homeHubChips');
    const section = document.querySelector('#recommend');
    return Math.abs(section.getBoundingClientRect().top - chips.getBoundingClientRect().bottom) < 2;
  }, undefined, { timeout: 3000 });
  const home = route + '?view=home';
  await page.goto(home);
  await page.locator('#openRecommendModal').click();
  await waitForAlignedRecommendation();
  await page.goto('about:blank');
  await page.goto(home + '#recommend');
  await waitForAlignedRecommendation();
  const sheet = page.locator('#gameSheet.is-active');
  const title = sheet.locator('.sheet-sticky-title');
  const previous = sheet.getByRole('button', { name: '이전 게임' });
  const next = sheet.getByRole('button', { name: '다음 게임' });
  const close = async () => {
    await sheet.locator('.sheet-sticky-close').click();
    await sheet.waitFor({ state: 'hidden' });
  };
  const expectGame = async key => {
    const expected = await page.evaluate(id => GameView.getGameDetailData(window.gameData[id]).title, key);
    await title.getByText(expected, { exact: true }).waitFor();
  };
  const keysOf = cards => cards.evaluateAll(items => [...new Set(items.map(item => item.dataset.game))]);
  const touch = await context.newCDPSession(page);
  const swipeNext = async () => {
    await sheet.locator('.game-sheet-panel').evaluate(panel =>
      Promise.all(panel.getAnimations().map(animation => animation.finished.catch(() => {}))));
    const bounds = await sheet.locator('.game-sheet-scroll').boundingBox();
    const point = { x: bounds.x + bounds.width * 0.7, y: bounds.y + 30 };
    assert.ok(await page.evaluate(({ x, y }) => !!document.elementFromPoint(x, y)?.closest('.game-sheet-scroll.play-date-card'), point));
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
    for (const distance of [45, 135]) {
      await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: point.x - distance, y: point.y }] });
    }
    await page.locator('.play-date-slide-layer').waitFor();
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };

  // 섹션 머리 띠에는 제목·부제만 두고, 전체 게임 링크는 본문 위 탭에 붙는다.
  const banner = page.locator('#recommend .home-band');
  await banner.getByRole('heading', { name: '게임 찾기' }).waitFor();
  assert.equal(await banner.locator('a').count(), 0);
  assert.equal(await page.locator('#recommend > .content-tabs a[href*="owned-games"]').count(), 1);

  // 추천 본문 높이는 현재 탭 본문만 따른다 — 숨은 탭 때문에 아래 여백이 생기지 않는다.
  const recommendationBounds = () => page.locator('#recommendTabPages').evaluate(stage => {
    const { top, height } = stage.getBoundingClientRect();
    const active = stage.querySelector(':scope > .rec-tab-panel:not(.is-hidden)');
    return { top: top + window.scrollY, height, active: active.getBoundingClientRect().height };
  });
  const expectFittedStage = async () => {
    const bounds = await recommendationBounds();
    assert.equal(bounds.height, bounds.active);
    return bounds;
  };
  const unselectedBounds = await expectFittedStage();
  await page.locator('#courseChipGrid .course-chip').first().click();
  const courseBounds = await expectFittedStage();
  const filterTab = page.locator('[data-rec-tab="filter"]');
  const courseTab = page.locator('[data-rec-tab="course"]');
  await filterTab.click();
  await page.locator('[data-rec-tab="filter"][aria-pressed="true"]').waitFor();
  assert.equal((await expectFittedStage()).top, courseBounds.top);
  await courseTab.click();
  await page.locator('[data-rec-tab="course"][aria-pressed="true"]').waitFor();
  assert.deepEqual(await expectFittedStage(), courseBounds);
  await page.locator('#courseChangeButton').click();
  assert.deepEqual(await expectFittedStage(), unselectedBounds);

  const catalogPage = await context.newPage();
  await catalogPage.goto(route + '?view=owned');
  const catalogToggle = catalogPage.locator('#ownedToolsToggle[aria-expanded="false"]');
  await catalogToggle.waitFor();
  await catalogPage.locator('#ownedToolbar[inert]').waitFor({ state: 'attached' });
  await catalogPage.locator('#ownedToolbar').waitFor({ state: 'hidden' });
  await catalogToggle.click();
  await catalogPage.locator('#ownedPlayFilter:enabled').waitFor();
  const ownedList = catalogPage.locator('#ownedGameList');
  const catalogTop = await ownedList.evaluate(list => {
    list.firstElementChild.dataset.resumeTest = 'owned-page';
    window.scrollTo({ top: window.scrollY + list.getBoundingClientRect().top + 100, behavior: 'instant' });
    return window.scrollY;
  });
  await catalogPage.getByRole('button', { name: '다음 페이지', exact: true }).evaluate(button => button.click());
  await catalogPage.locator('#ownedPagination .is-active[data-page="2"]').waitFor();
  await catalogPage.evaluate(() => window.scrollBy({ top: 120, behavior: 'instant' }));
  await catalogPage.getByRole('button', { name: '이전 페이지', exact: true }).evaluate(button => button.click());
  await catalogPage.locator('.play-date-slide-layer [data-resume-test="owned-page"]').waitFor({ state: 'attached' });
  await catalogPage.locator('#ownedPagination .is-active[data-page="1"]').waitFor();
  assert.equal(await ownedList.locator('[data-resume-test="owned-page"]').count(), 1);
  assert.ok(Math.abs(await catalogPage.evaluate(() => window.scrollY) - catalogTop) < 2);
  await catalogPage.close();
  const returnFromRecord = async key => {
    const recordLink = sheet.getByRole('button', { name: '기록 페이지에서 보기 & 남기기 →' });
    await recordLink.scrollIntoViewIfNeeded();
    const before = await recordLink.evaluate(link => {
      link.dataset.resumeTest = 'record-origin';
      return link.closest('.game-sheet-scroll').scrollTop;
    });
    assert.ok(before > 0);
    await recordLink.evaluate(link => link.click());
    assert.equal(await next.count(), 0);
    await sheet.getByRole('button', { name: '게임 정보로 돌아가기' }).click();
    const incoming = page.locator('.play-date-slide-layer .game-sheet-scroll')
      .filter({ has: page.locator('[data-resume-test="record-origin"]') });
    await incoming.waitFor();
    assert.equal(await incoming.evaluate(panel => panel.scrollTop), 0);
    await expectGame(key);
    assert.equal(await recordLink.getAttribute('data-resume-test'), 'record-origin');
    assert.equal(await recordLink.evaluate(link => link.closest('.game-sheet-scroll').scrollTop), 0);
    assert.ok(await next.isEnabled());
    await recordLink.scrollIntoViewIfNeeded();
    await recordLink.evaluate(link => link.click());
    await sheet.getByRole('button', { name: '← 게임 정보', exact: true }).click();
    assert.equal(await recordLink.evaluate(link => link.closest('.game-sheet-scroll').scrollTop), 0);
    assert.ok(await next.isEnabled());
  };

  const courseGrid = page.locator('#courseChipGrid');
  const courseChips = courseGrid.locator('.course-chip');
  const changeCourse = page.locator('#courseChangeButton');
  const courseBox = locator => locator.evaluate(el => {
    const { x, y, width, height } = el.getBoundingClientRect();
    return { x, y: y + window.scrollY, width, height, radius: getComputedStyle(el).borderRadius };
  });
  const initialCourseBox = await courseBox(courseChips.first());
  assert.ok((await courseBox(page.locator('#courseChipCaption'))).y >
    (await courseBox(courseChips.last())).y + initialCourseBox.height);
  const courseNames = await courseChips.allTextContents();
  assert.equal(courseNames.length, 6);
  const course = page.locator('#courseList [data-game]');
  for (const [index, name] of courseNames.entries()) {
    await courseChips.nth(index).click();
    assert.equal(await changeCourse.textContent(), `${name} 변경`);
    assert.deepEqual(await courseBox(changeCourse), initialCourseBox);
    assert.ok(!(await courseGrid.isVisible()));
    await course.first().waitFor();
    await changeCourse.click();
    await courseGrid.waitFor();
    assert.ok(!(await changeCourse.isVisible()));
    assert.equal(await course.count(), 0);
    assert.ok(await page.locator('#courseChipCaption').isVisible());
    assert.deepEqual(await courseChips.allTextContents(), courseNames);
    assert.deepEqual(await courseBox(courseChips.first()), initialCourseBox);
  }
  await courseChips.first().click();
  const courseKeys = await keysOf(course);
  assert.ok(courseKeys.length > 1);
  await course.first().click();
  await expectGame(courseKeys[0]);
  await returnFromRecord(courseKeys[0]);
  assert.ok(await previous.isDisabled());
  await swipeNext();
  await expectGame(courseKeys[1]);
  await previous.click();
  await expectGame(courseKeys[0]);
  await close();
  assert.deepEqual(await keysOf(course), courseKeys);

  await page.locator('[data-rec-tab="filter"]').click();
  const playerPicker = page.locator('[data-toggle-filter="players"]');
  const twoPlayers = page.locator('[data-inline-type="players"][data-inline-value="2"]');
  const recommendStart = page.getByRole('heading', { name: '몇 명이서 플레이하나요?' });
  const resultsTitle = page.locator('#recommendResultsTitle');
  const resultsSummary = page.locator('#recommendResultsSummary');
  const dropdown = page.locator('#recommendFilterDropdown');
  const results = page.locator('#recTabFilter .recommend-results');
  const filterButtons = page.locator('#recommendFilter [data-toggle-filter]');
  const filterPositions = () => filterButtons.evaluateAll(buttons => buttons.map(button => {
    const { x, y, width, height } = button.getBoundingClientRect();
    return { x, y: y + window.scrollY, width, height };
  }));
  await recommendStart.waitFor();
  const initialFilterPositions = await filterPositions();
  assert.ok(await recommendStart.evaluate(heading =>
    heading.getBoundingClientRect().top > document.querySelector('#recommendFilter').getBoundingClientRect().bottom));
  assert.equal((await playerPicker.innerText()).trim(), '인원 ▾');
  assert.ok(!(await page.locator('#gameScroll').isVisible()));
  // 인원 선택 전 결과 영역은 안내 문구만큼만 차지한다 — 카드용 빈 공간을 미리 두지 않는다.
  assert.ok(await results.evaluate(area => {
    const start = area.querySelector('#recommendStart');
    return Math.abs(area.getBoundingClientRect().bottom - start.getBoundingClientRect().bottom) < 2;
  }));
  assert.equal(await playerPicker.getAttribute('aria-expanded'), 'false');
  assert.ok(!(await twoPlayers.isVisible()));
  const difficulty = page.locator('[data-toggle-filter="level"]');
  const capStatus = difficulty.getByText('헤비·하드코어 제외');
  const difficultyTools = page.locator('#recommendDifficultyTools');
  const cap = difficultyTools.getByRole('button', { name: '헤비·하드코어 제외' });
  const guide = difficultyTools.getByRole('button', { name: '난이도 안내' });
  await difficultyTools.waitFor({ state: 'hidden' });
  await capStatus.waitFor();
  await difficulty.click();
  await difficultyTools.waitFor();
  assert.deepEqual(await filterPositions(), initialFilterPositions);
  assert.equal(await cap.getAttribute('aria-pressed'), 'true');
  await cap.click();
  assert.equal(await cap.getAttribute('aria-pressed'), 'false');
  assert.equal(await difficulty.getAttribute('aria-expanded'), 'true');
  await capStatus.waitFor({ state: 'hidden' });
  await cap.click();
  assert.equal(await cap.getAttribute('aria-pressed'), 'true');
  await capStatus.waitFor();
  await guide.click();
  await difficultyTools.locator('.dg-card').first().waitFor();
  await guide.click();
  await difficultyTools.locator('#dgBody').waitFor({ state: 'hidden' });
  await page.locator('[data-inline-type="level"][data-inline-value="heavy"]').click();
  assert.equal(await difficulty.innerText(), '난이도 ▾\n헤비·매니아');
  assert.equal(await resultsSummary.innerText(), '헤비·매니아');
  await difficulty.click();
  await page.locator('[data-inline-type="level"][data-inline-value="light"]').click();
  assert.equal(await difficulty.innerText(), '난이도 ▾\n라이트·패밀리');
  assert.equal(await resultsSummary.innerText(), '라이트·패밀리');
  await difficulty.click();
  await page.locator('[data-inline-type="level"][data-inline-value=""]').click();
  await playerPicker.click();
  await difficultyTools.waitFor({ state: 'hidden' });
  assert.equal(await playerPicker.getAttribute('aria-expanded'), 'true');
  await page.locator('[data-inline-type="players"][data-inline-value="group"]').click();
  await page.locator('[data-inline-type="players"][data-inline-value="9+"]').waitFor();
  await page.locator('[data-inline-type="players"][data-inline-value=""]').click();
  await twoPlayers.click();
  await recommendStart.waitFor({ state: 'hidden' });
  assert.equal(await playerPicker.getAttribute('aria-expanded'), 'false');
  assert.match(await resultsTitle.innerText(), /^2인 추천 게임\s*·\s*\d+개\s+헤비·하드코어 제외$/);
  assert.equal((await playerPicker.innerText()).trim(), '인원 ▾\n2인');
  assert.deepEqual(await filterPositions(), initialFilterPositions);
  const cards = page.locator('#gameScroll .game-card');
  const documentTop = locator => locator.evaluate(el => el.getBoundingClientRect().top + window.scrollY);
  const cardTop = await documentTop(cards.first());
  const mood = page.locator('[data-toggle-filter="mood"]');
  for (const filter of [playerPicker, difficulty, mood]) {
    await filter.click();
    await dropdown.waitFor();
    assert.equal(await documentTop(cards.first()), cardTop);
    assert.deepEqual(await filterPositions(), initialFilterPositions);
    await filter.press('Escape');
    await dropdown.waitFor({ state: 'hidden' });
  }
  await difficulty.click();
  await page.locator('[data-inline-type="level"][data-inline-value="hardcore"]').click();
  await mood.click();
  await page.locator('[data-inline-type="mood"][data-inline-value="luck"]').click();
  assert.equal(await difficulty.innerText(), '난이도 ▾\n하드코어');
  assert.equal(await mood.innerText(), '게임방식 ▾\n운');
  assert.match(await resultsTitle.innerText(), /^2인 추천 게임\s*·\s*\d+개\s+하드코어 · 운$/);
  await difficulty.click();
  await page.locator('[data-inline-type="level"][data-inline-value=""]').click();
  assert.equal(await resultsSummary.innerText(), '운 · 헤비·하드코어 제외');
  await mood.click();
  await page.locator('[data-inline-type="mood"][data-inline-value=""]').click();
  await mood.click();
  await page.locator('#recTabRow .is-active').click();
  await dropdown.waitFor({ state: 'hidden' });
  const resultKeys = await keysOf(cards);
  assert.ok(resultKeys.length > 1);
  await cards.first().click();
  await expectGame(resultKeys[0]);
  await returnFromRecord(resultKeys[0]);
  await swipeNext();
  await expectGame(resultKeys[1]);
  await close();

  // 실제 게임정보 위젯을 쓴다. 고정 샘플에 사진이나 디자이너의 다른 게임이
  // 적을 수 있으므로 목록을 채워 레이아웃과 터치 소유권을 검사한다.
  await page.evaluate(([nextKey]) => window.openGameSheet('페야의늪', false, null, true, {
    gameKeys: ['페야의늪', nextKey],
  }), resultKeys);
  await expectGame('페야의늪');
  await sheet.locator('.sheet-info-photos').waitFor();
  const designerFixtureStyle = await page.addStyleTag({
    content: '.sheet-same-design-scroll { max-width: 65px; }',
  });
  const designerStrip = sheet.locator('.sheet-same-design-scroll');
  const designerPosition = await designerStrip.evaluate(strip => {
    strip.dataset.resumeTest = 'designer-origin';
    strip.scrollIntoView({ block: 'center', behavior: 'instant' });
    strip.scrollLeft = Math.min(44, strip.scrollWidth - strip.clientWidth);
    const panel = strip.closest('.game-sheet-scroll');
    return { top: strip.getBoundingClientRect().top - panel.getBoundingClientRect().top, left: strip.scrollLeft };
  });
  assert.ok(designerPosition.left > 0);
  // Clicking through Playwright's auto-scroll would alter the position we're testing.
  await designerStrip.locator('.sheet-same-design-card').first().evaluate(card => card.click());
  const historyBack = sheet.getByRole('button', { name: '이전에 방문한 게임', exact: true });
  await historyBack.waitFor();
  assert.equal(await sheet.locator('.play-date-controls button').count(), 1);
  assert.equal(await next.count(), 0);
  const firstDesignerTitle = await title.innerText();
  await designerStrip.locator('.sheet-same-design-card').first().evaluate(card => card.click());
  assert.notEqual(await title.innerText(), firstDesignerTitle);
  assert.equal(await sheet.locator('.play-date-controls button').count(), 1);

  await sheet.locator('.game-sheet-panel').evaluate(panel =>
    Promise.all(panel.getAnimations().map(animation => animation.finished.catch(() => {}))));
  const historyHeader = await sheet.locator('.sheet-sticky-bar').boundingBox();
  const backStart = { x: historyHeader.x + historyHeader.width * .22, y: historyHeader.y + historyHeader.height / 2 };
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [backStart] });
  await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...backStart, x: backStart.x + 145 }] });
  await page.locator('.play-date-slide-layer .sheet-sticky-title').filter({ hasText: firstDesignerTitle }).waitFor();
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await sheet.getByText(firstDesignerTitle, { exact: true }).first().waitFor();
  await page.locator('.play-date-slide-layer').waitFor({ state: 'detached' });
  assert.equal(await title.innerText(), firstDesignerTitle);
  assert.equal(await next.count(), 0);
  await historyBack.click();
  const designerIncoming = page.locator('.play-date-slide-layer [data-resume-test="designer-origin"]');
  await designerIncoming.waitFor();
  assert.ok(await designerIncoming.evaluate((strip, { top, left }) => {
    const panel = strip.closest('.game-sheet-scroll');
    return Math.abs(strip.getBoundingClientRect().top - panel.getBoundingClientRect().top - top) < 2 &&
      Math.abs(strip.scrollLeft - left) < 2;
  }, designerPosition));
  await expectGame('페야의늪');
  assert.equal(await designerStrip.getAttribute('data-resume-test'), 'designer-origin');
  await sheet.locator('.sheet-info-photos').waitFor();
  await page.waitForFunction(({ top, left }) => {
    const strip = document.querySelector('#gameSheetContent .sheet-same-design-scroll');
    const panel = strip.closest('.game-sheet-scroll');
    const offset = strip.getBoundingClientRect().top - panel.getBoundingClientRect().top;
    return Math.abs(offset - top) < 2 && Math.abs(strip.scrollLeft - left) < 2;
  }, designerPosition);
  await designerFixtureStyle.evaluate(style => style.remove());
  assert.ok(await next.isEnabled());
  assert.deepEqual(await sheet.locator('.sheet-records-group .sheet-preview-label').evaluateAll(labels =>
    labels.map(label => label.id.split('-')[0])),
  ['sheetPreviewCommentLabel', 'sheetPreviewPlayLabel']);
  const photoPreview = sheet.locator('.sheet-info-photos');
  await photoPreview.waitFor();
  assert.equal(await sheet.locator('.sheet-en-title').innerText(), "Feya's Swamp");
  assert.equal((await photoPreview.innerText()).trim(), '');
  assert.ok(await photoPreview.evaluate(el => {
    const strip = el.firstElementChild;
    const firstPhoto = strip.firstElementChild.getBoundingClientRect();
    const nextPhoto = strip.children[1]?.getBoundingClientRect();
    const stripBounds = strip.getBoundingClientRect();
    const summary = el.nextElementSibling?.querySelector('.sheet-summary');
    const englishTitle = el.previousElementSibling;
    return englishTitle?.classList.contains('sheet-en-title') &&
      englishTitle.previousElementSibling?.classList.contains('sheet-sticky-bar') &&
      summary && Math.abs(firstPhoto.left - summary.getBoundingClientRect().left) < 1 &&
      Math.abs(firstPhoto.width - Math.min(stripBounds.width * 0.76, 260)) < 1 &&
      nextPhoto && nextPhoto.left < stripBounds.right && nextPhoto.right > stripBounds.right;
  }));
  const sections = sheet.locator('.sheet-same-designer, .sheet-info-photos, .sheet-records-group .sheet-preview-section');
  for (const section of await sections.all()) {
    const strip = section.locator('.sheet-play-scroll, .pr-rec-photo-wrap, .sheet-same-design-scroll');
    await strip.waitFor();
    await strip.evaluate(el => {
      const item = el.firstElementChild;
      while (el.children.length < 6) el.append(item.cloneNode(true));
      el.scrollIntoView({ block: 'center', behavior: 'instant' });
    });
    const heading = section.locator('.sheet-preview-hd, .sheet-meta-label');
    if (await heading.count()) {
      const header = await heading.boundingBox();
      const start = { x: header.x + header.width * 0.8, y: header.y + header.height / 2 };
      await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [start] });
      await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: start.x - 160, y: start.y }] });
      assert.ok(await strip.evaluate(el => el.scrollLeft > 0), await section.getAttribute('class'));
      assert.equal(await page.locator('.play-date-slide-layer').count(), 0);
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    }

    await strip.evaluate(el => el.scrollTo({ left: 0, behavior: 'instant' }));
    await page.waitForFunction(el => el.dataset.horizontalPan === 'pan-right', await strip.elementHandle());
    await strip.evaluate(el => el.addEventListener('pointercancel', () => {
      el.dataset.nativeTouch = 'true';
      el.addEventListener('scrollend', () => { el.dataset.nativeTouch = 'settled'; }, { once: true });
    }, { once: true }));
    const box = await strip.boundingBox();
    const contact = { x: box.x + box.width * 0.8, y: box.y + box.height / 2 };
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [contact] });
    for (const dx of [35, 80, 160]) {
      await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...contact, x: contact.x - dx }] });
    }
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForFunction(el => el.dataset.nativeTouch === 'settled', await strip.elementHandle());
    assert.ok(await strip.evaluate(el => el.scrollLeft > 0));
    assert.equal(await page.locator('.play-date-slide-layer').count(), 0);
  }
  const lastSection = sheet.locator('[id^=sheetPlayPreview-]').locator('..');
  const lastStrip = lastSection.locator('.sheet-play-scroll');
  await lastStrip.evaluate(el => el.scrollTo({ left: el.scrollWidth, behavior: 'instant' }));
  await page.waitForFunction(el => el.dataset.horizontalPan === 'pan-left', await lastStrip.elementHandle());
  const edge = await lastStrip.boundingBox();
  const start = { x: edge.x + edge.width * 0.8, y: edge.y + edge.height / 2 };
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [start] });
  await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: start.x - 160, y: start.y }] });
  await page.locator('.play-date-slide-layer').waitFor();
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expectGame(resultKeys[0]);
  await photoPreview.waitFor({ state: 'detached' });
  await close();

  await cards.last().click();
  await expectGame(resultKeys.at(-1));
  assert.ok(await next.isDisabled());
  await close();

  await page.locator('#gameScroll .game-card-more').click();
  const overlay = page.locator('#recommendOverlay.is-open');
  const allCards = overlay.locator('.game-card');
  const allKeys = await keysOf(allCards);
  assert.ok(allKeys.length > resultKeys.length);
  assert.match(await overlay.locator('.recommend-overlay-title').innerText(), /2인/);
  await allCards.first().click();
  await expectGame(allKeys[0]);
  await swipeNext();
  await expectGame(allKeys[1]);
  await close();
  assert.deepEqual(await keysOf(allCards), allKeys);
  await overlay.locator('.recommend-overlay-close').click();
  await overlay.waitFor({ state: 'hidden' });

  await page.evaluate(() => {
    const container = document.createElement('div');
    container.style.cssText = 'position:fixed;inset:0;z-index:9000';
    const rootShell = document.createElement('div');
    const rootFrame = document.createElement('iframe');
    rootShell.append(rootFrame);
    container.append(rootShell);
    document.body.append(container);
    window.CottageModalStackHost.create({ container, rootFrame, rootShell })
      .push('recommend-all', { players: '2', weightCap: '1' });
  });
  const hostLayer = page.locator('.modal-stack-frame-layer[data-stack-kind="recommend-all"]');
  const hostedOverlay = hostLayer.frameLocator('iframe').locator('#recommendOverlay.is-open');
  await hostedOverlay.waitFor();
  const hostedCards = hostedOverlay.locator('.game-card');
  assert.deepEqual(await keysOf(hostedCards), allKeys);
  await hostedCards.first().click();
  await expectGame(allKeys[0]);
  await next.click();
  await expectGame(allKeys[1]);
  await close();
  assert.deepEqual(await keysOf(hostedCards), allKeys);
  await hostLayer.locator('.modal-stack-frame-close').click();
  await hostLayer.waitFor({ state: 'detached' });

  const photoPath = '/storage/v1/object/public/play-photos/fixture.jpg';
  await page.route(url => url.pathname === photoPath, request => {
    const retry = new URL(request.request().url()).searchParams.has('previewRetry');
    return retry ? request.fulfill({ contentType: 'image/png', body: png }) : request.fulfill({ status: 503 });
  });
  await page.evaluate(photoPath => {
    window.SUPABASE_CONFIG.url = location.origin;
    document.body.insertAdjacentHTML('afterbegin', window.buildPhotoHtml([photoPath], 1, false));
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, photoPath);
  await page.waitForFunction(() => document.querySelector('img[data-photo-retry]')?.naturalWidth > 0);
  assert.equal(await page.locator('img[data-photo-retry]').evaluate(img =>
    JSON.parse(img.closest('.pr-rec-photo-wrap').dataset.urls)[0]), photoPath);
  await page.close();
}

async function main() {
  const args = process.argv.slice(2);
  const scope = args[0] ?? '--scope=all';
  const scopedChecks = {
    '--scope=navigation': verifyNavigation,
    '--scope=profile': verifyMemberProfiles,
    '--scope=recommendation': verifyRecommendationSheets,
  };
  if (args.length > 1 || (scope !== '--scope=all' && !Object.hasOwn(scopedChecks, scope))) {
    throw new Error('Usage: node scripts/verify-record-demo.js [--scope=all|navigation|profile|recommendation]');
  }
  const demo = await render('/_record-test');
  assert.equal(demo.status, 200);
  assert.match(demo.headers['Content-Security-Policy'], /connect-src 'none'/);
  assert.doesNotMatch(demo.body, /supabase-config\.js|kakao_js_sdk/);

  const browser = await chromium.launch({
    executablePath: process.env.COTTAGE_CHROMIUM_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
    headless: true,
  });
  try {
    const blocked = [];
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    let testHomeIframe = false;
    const types = { '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png' };
    await context.route('**/*', async request => {
      const url = new URL(request.request().url());
      const recordFrame = url.pathname === '/pages/game/game-reviews.html' &&
        url.searchParams.get('embed') === '1';
      const recommendationFrame = url.pathname === '/index.html' &&
        url.searchParams.get('stackKind') === 'recommend-all';
      if (url.origin === origin && (url.pathname === '/_record-test' || recordFrame || recommendationFrame)) {
        if (recommendationFrame) url.searchParams.set('view', 'home');
        const response = await render('/_record-test' + url.search);
        if (url.searchParams.get('view') === 'home') {
          response.headers['Content-Security-Policy'] = response.headers['Content-Security-Policy']
            .replace("frame-src 'none'", "frame-src 'self'");
        }
        if (url.searchParams.get('asset') === 'record-demo-client.js') {
          response.body = response.body.replace('location.pathname !== route',
            "location.pathname !== route && location.pathname !== '/pages/game/game-reviews.html' && location.pathname !== '/index.html'");
          if (testHomeIframe) response.body = response.body.replace(', #openRecordViewBtn, #openRecordModalBtn', '');
        }
        return request.fulfill(response);
      }
      if (url.hostname === 'cdn.jsdelivr.net' && url.pathname.includes('/@supabase/supabase-js')) {
        return request.fulfill({ contentType: 'text/javascript', body: await fs.readFile(
          'node_modules/@supabase/supabase-js/dist/umd/supabase.js') });
      }
      if (url.origin === origin && /^\/(assets|game-system)\//.test(url.pathname)) {
        try {
          const file = process.cwd() + decodeURIComponent(url.pathname);
          const body = await fs.readFile(file);
          return request.fulfill({ contentType: types[path.extname(file)] || 'application/octet-stream', body });
        } catch {
          return request.fulfill({ status: 404, body: '' });
        }
      }
      if (url.hostname === 'cf.geekdo-images.com') return request.fulfill({ contentType: 'image/png', body: png });
      if (url.hostname.endsWith('.supabase.co') || url.hostname === 'record-demo.invalid' || url.hostname.endsWith('.kakao.com')) blocked.push(url.hostname);
      return request.abort();
    });
    if (scope !== '--scope=all') {
      await scopedChecks[scope](context);
      assert.deepEqual(blocked, []);
      console.log(`PASS isolated browser checks ${scope}`);
      return;
    }
    const page = await context.newPage();
    page.setDefaultTimeout(7000);
    page.on('dialog', dialog => dialog.accept());
    let hubNavigations = 0;
    page.on('framenavigated', frame => {
      if (frame.parentFrame() && new URL(frame.url()).pathname === '/pages/game/game-reviews.html') ++hubNavigations;
    });
    testHomeIframe = true;
    await page.goto(route + '?view=home#recent-play');
    const homeHub = page.frameLocator('#recordIframeFrame');
    await homeHub.locator('#prPanelRecords .pr-rec-row').first().waitFor({ state: 'attached' });
    const firstHubDocument = await homeHub.locator('body').evaluate(() => {
      window.extraHubReads = 0;
      const db = window.CottageDB;
      for (const name of ['getAllPlayRecordsForHub', 'getRecordComments']) {
        const original = db[name];
        db[name] = (...args) => {
          ++window.extraHubReads;
          return original(...args);
        };
      }
      return performance.timeOrigin;
    });
    for (const [recordId, firstOfDate] of [[801, true], [802, false]]) {
      const preview = page.locator(`.rp-rich-card[data-record-id="${recordId}"]`);
      const dateLabel = preview.locator('.rp-rich-date');
      await dateLabel.click();
      assert.equal(await page.locator('#recordIframeModal.is-open').count(), 0);
      const card = preview.locator('[data-record-preview]');
      if (firstOfDate) {
        await card.evaluate(el => el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' }));
        const bounds = await card.boundingBox();
        const tap = { x: Math.round(bounds.x + bounds.width / 2), y: Math.round(bounds.y + 5) };
        const touch = await context.newCDPSession(page);
        await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [tap] });
        await page.locator('.pr-rec-row[data-id="801"][data-ui-pressed]').waitFor();
        const pressed = await card.evaluate(el => {
          const css = getComputedStyle(el);
          return [css.outlineStyle, css.outlineOffset, css.backgroundColor];
        });
        assert.deepEqual(pressed, ['solid', '-1px', 'rgb(240, 229, 216)']);
        await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await touch.detach();
        assert.equal(await card.getAttribute('data-ui-pressed'), null);
      } else {
        await preview.locator('[data-open-play-record]').press('Enter');
      }
      const recordModal = page.locator('#recordIframeModal.is-open');
      await recordModal.locator('#recordIframeFrame.is-ready').waitFor();
      const hub = recordModal.frameLocator('iframe');
      const target = hub.locator(`.pr-rec-row.is-record-target[data-id="${recordId}"]`);
      const position = await target.evaluate(row => {
        const date = row.closest('.pr-sub-session');
        const first = date.querySelector('.pr-rec-row') === row;
        const anchor = first ? date.querySelector('.pr-sub-hd') : row;
        return {
          first,
          distance: Math.round(anchor.getBoundingClientRect().top - document.querySelector('.pr-tabs').getBoundingClientRect().bottom),
          rowOutline: getComputedStyle(row).outlineStyle,
          rowOutlineWidth: getComputedStyle(row).outlineWidth,
          groupOutline: getComputedStyle(row.closest('.pr-group-card')).outlineStyle,
          start: row.closest('.pr-record-target-start')?.className ?? null,
        };
      });
      assert.equal(position.first, firstOfDate, `record ${recordId}`);
      assert.equal(position.rowOutline, firstOfDate ? 'none' : 'solid');
      assert.equal(position.groupOutline, 'none');
      assert.equal(position.start, firstOfDate ? 'pr-record-target-start' : null);
      if (firstOfDate) {
        const start = hub.locator('.pr-record-target-start');
        assert.equal(await start.evaluate(el => getComputedStyle(el).outline), 'rgb(180, 129, 97) solid 1px');
        assert.equal(await start.locator('> .pr-moim-header').count(), 1);
        assert.equal(await start.locator('> .pr-player-header .pr-tag-count').count(), 1);
        assert.equal(await start.locator('.pr-rec-row').count(), 1);
      } else assert.equal(position.rowOutlineWidth, '1px');
      assert.equal(await hub.locator('.is-record-target').count(), 1);
      assert.equal(await hub.locator('.is-record-target-card').count(), 0);
      assert.ok(Math.abs(position.distance) <= 2, `record ${recordId} is ${position.distance}px below the tabs`);
      assert.equal(await hub.locator('body').evaluate(() => performance.timeOrigin), firstHubDocument);
      await recordModal.locator('#recordIframeClose').click();
    }
    assert.equal(hubNavigations, 1, 'record cards reuse the preloaded iframe');
    await page.locator('#openRecordViewBtn').click();
    await page.locator('#recordIframeModal.is-open').waitFor();
    await page.locator('#recordIframeLoader').waitFor({ state: 'hidden' });
    await homeHub.locator('#prPanelRecords.is-active .pr-rec-row:visible').first().waitFor();
    assert.equal(await homeHub.locator('.is-record-target').count(), 0);
    assert.equal(await homeHub.locator('body').evaluate(() => window.extraHubReads), 0, 'opening cached records does not repeat the hub queries');
    await page.locator('#recordIframeClose').click();
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('cottage-record-changed')));
    await page.waitForFunction(() => document.getElementById('recordIframeFrame').contentWindow.extraHubReads >= 2);
    assert.equal(hubNavigations, 1, 'record changes refresh the cache in the same document');
    testHomeIframe = false;

    const card = page.locator('#recentPlayBody .pr-rec-row').first();
    await card.evaluate(el => el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' }));
    const swipeBox = await card.boundingBox();
    const swipeStart = { x: Math.round(swipeBox.x + swipeBox.width / 2), y: Math.round(swipeBox.y + 5) };
    const swipe = await context.newCDPSession(page);
    await swipe.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [swipeStart] });
    await page.locator('[data-record-preview][data-ui-pressed]').waitFor();
    await swipe.send('Input.dispatchTouchEvent', {
      type: 'touchMove', touchPoints: [{ x: swipeStart.x + 50, y: swipeStart.y }],
    });
    await page.locator('[data-record-preview][data-ui-pressed]').waitFor({ state: 'detached' });
    await swipe.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await swipe.detach();
    assert.equal(await page.locator('#recordIframeModal.is-open').count(), 0);

    await card.locator('.pr-rec-review').first().waitFor();
    await card.locator('.pr-rec-photo').first().waitFor();
    await card.getByText(/테스트회원/).first().waitFor();
    assert.ok(await card.locator('.pr-rec-reviews').first().evaluate(el =>
      getComputedStyle(el).overflowWrap === 'anywhere' &&
      el.previousElementSibling?.classList.contains('pr-rec-photo-wrap') &&
      el.getBoundingClientRect().left === el.previousElementSibling.getBoundingClientRect().left));
    const firstTitle = card.getByRole('button', { name: '페야의늪', exact: true });
    const firstThumb = card.getByRole('button', { name: '페야의늪 게임 정보 열기', exact: true });
    assert.equal(await firstTitle.getAttribute('data-record-game-info'), await firstThumb.getAttribute('data-record-game-info'));
    await firstTitle.click();
    const previewSheet = page.locator('#gameSheet.is-active');
    await previewSheet.locator('.sheet-sticky-title').getByText('페야의늪', { exact: true }).waitFor();
    await previewSheet.locator('.sheet-sticky-close').click();
    const participant = card.getByRole('button', { name: '테스트회원', exact: true }).first();
    await participant.scrollIntoViewIfNeeded();
    const participantBox = await participant.boundingBox();
    const contact = { x: participantBox.x + participantBox.width / 2, y: participantBox.y + participantBox.height / 2 };
    const touch = await context.newCDPSession(page);
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [contact] });
    assert.equal(await participant.getAttribute('data-ui-pressed'), '');
    assert.deepEqual(await card.evaluate(row => ({
      pressed: row.hasAttribute('data-ui-pressed'),
      nativeHighlight: getComputedStyle(row).webkitTapHighlightColor,
      background: getComputedStyle(row).backgroundColor,
    })), { pressed: false, nativeHighlight: 'rgba(0, 0, 0, 0)', background: 'rgb(255, 255, 255)' });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await touch.detach();
    await page.locator('#profilePanel').waitFor();
    assert.equal(await page.locator('#recordIframeModal.is-open').count(), 0);
    await page.locator('#profilePanel .profile-panel-close:visible').first().click();
    await page.locator('#profilePanel').waitFor({ state: 'hidden' });
    const originalRecords = await page.evaluate(() => window.CottageDB.getAllPlayRecordsForHub());
    // 최근 플레이 카드 영역은 멈춰 있는 현재 카드 높이만 쓴다.
    const fittedRecentPlay = () => page.waitForFunction(index => {
      const body = document.getElementById('recentPlayBody');
      const card = body.children[index];
      const offset = card.offsetLeft - body.firstElementChild.offsetLeft;
      return Math.abs(body.scrollLeft - offset) < 2 && body.clientHeight === card.offsetHeight;
    }, 1);
    const recentPlayHeights = await page.locator('#recentPlayBody').evaluate(body => [...body.children].map(card => card.offsetHeight));
    assert.ok(new Set(recentPlayHeights).size > 1, String(recentPlayHeights));
    // 세게 밀어도 바로 옆 카드까지만 넘어가고, 넘어가는 중에도 그 너머로 지나치지 않는다.
    // 데모 기록은 두 장이라 지나침을 볼 수 있게 잠시 카드 사본을 붙였다가 뗀다.
    await page.locator('#recentPlayBody').evaluate(body => {
      for (let i = 0; i < 3; i++) body.append(body.lastElementChild.cloneNode(true));
      [...body.children].slice(-3).forEach(card => card.setAttribute('data-fling-copy', ''));
    });
    const flingRecentPlay = async dx => {
      const box = await page.locator('#recentPlayBody').boundingBox();
      const start = { x: Math.round(box.x + box.width / 2 - dx / 2), y: Math.round(box.y + 40) };
      await page.locator('#recentPlayBody').evaluate(body => {
        body.dataset.maxLeft = body.dataset.minLeft = String(body.scrollLeft);
        body.addEventListener('scroll', () => {
          body.dataset.maxLeft = String(Math.max(+body.dataset.maxLeft, body.scrollLeft));
          body.dataset.minLeft = String(Math.min(+body.dataset.minLeft, body.scrollLeft));
        });
        // 손을 뗀 뒤의 프레임별 이동량 — 감속만 해야 한다(다시 가속하면 브레이크 느낌이 난다).
        window.__glide = [];
        body.addEventListener('touchend', () => {
          const sample = () => {
            // 화면에 보이는 위치(스크롤 + transform)를 소수 픽셀까지 잰다.
            window.__glide.push(body.getBoundingClientRect().left - body.firstElementChild.getBoundingClientRect().left);
            if (window.__glide.length < 40) requestAnimationFrame(sample);
          };
          requestAnimationFrame(sample);
        }, { once: true });
      });
      const fling = await context.newCDPSession(page);
      await fling.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [start] });
      for (let i = 1; i <= 4; i++) {
        await fling.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: start.x + dx * i / 4, y: start.y }] });
      }
      await fling.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await fling.detach();
      await page.waitForTimeout(900);
      return page.locator('#recentPlayBody').evaluate(body => {
        const step = body.children[1].offsetLeft - body.children[0].offsetLeft;
        const steps = window.__glide.slice(1).map((left, i) => Math.abs(left - window.__glide[i]));
        const speedUp = Math.max(0, ...steps.slice(1).map((d, i) => d - steps[i]));
        return { index: body.scrollLeft / step, max: +body.dataset.maxLeft / step, min: +body.dataset.minLeft / step, speedUp, firstStep: steps[0],
          // 끝무렵에도 1px보다 작게 움직여야 정수 픽셀로 뚝뚝 끊기지 않는다.
          subPixel: steps.some(d => d > 0 && Math.abs(d - Math.round(d)) > 0.05) };
      });
    };
    const forward = await flingRecentPlay(-300);
    assert.ok(Math.abs(forward.index - 1) < 0.01 && forward.max <= 1.01 && forward.speedUp <= 1 && forward.firstStep > 5 && forward.subPixel, JSON.stringify(forward));
    assert.equal(await page.locator('#recordIframeModal.is-open').count(), 0);
    const back = await flingRecentPlay(300);
    assert.ok(Math.abs(back.index) < 0.01 && back.min >= -0.01 && back.speedUp <= 1, JSON.stringify(back));
    await page.locator('#recentPlayBody [data-fling-copy]').evaluateAll(cards => cards.forEach(card => card.remove()));
    // 카드 위에서 세로로 끌면 카드는 그대로이고 페이지가 스크롤된다.
    const beforeY = await page.evaluate(() => window.scrollY);
    const vbox = await page.locator('#recentPlayBody').boundingBox();
    const vstart = { x: Math.round(vbox.x + vbox.width / 2), y: Math.round(vbox.y + 60) };
    const vertical = await context.newCDPSession(page);
    await vertical.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [vstart] });
    for (let i = 1; i <= 5; i++) await vertical.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: vstart.x + i, y: vstart.y - i * 30 }] });
    await vertical.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await vertical.detach();
    await page.waitForTimeout(300);
    assert.ok(await page.evaluate(() => window.scrollY) > beforeY + 50);
    assert.equal(await page.locator('#recentPlayBody').evaluate(body => body.scrollLeft), 0);
    await page.locator('#recentPlayNext').click();
    await fittedRecentPlay();
    const secondCard = page.locator('#recentPlayBody .pr-rec-row[data-id="801"]');
    await secondCard.locator('.pr-rec-thumb').click();
    await previewSheet.locator('.sheet-sticky-title').getByText('페야의늪', { exact: true }).waitFor();
    await previewSheet.getByRole('button', { name: '기록 페이지에서 보기 & 남기기 →' }).click();
    await page.locator('.sheet-my-record-item').first().waitFor();
    const sections = page.locator('.sheet-social-group');
    assert.deepEqual(await sections.locator('[id^=sheetCommentsCount], [id^=sheetPhotosCount], [id^=sheetPlayWidget]').evaluateAll(els => els.map(el => el.id.split('-')[0])),
      ['sheetPlayWidget', 'sheetPhotosCount', 'sheetCommentsCount']);
    const recordsSection = sections.locator('[id^=sheetPlayWidget]');
    assert.match(await recordsSection.innerText(), /다른 전략/);
    assert.ok(await recordsSection.locator('.sheet-my-record-item').first().evaluate(card => {
      const photo = card.querySelector('.sheet-play-record-photos .pr-rec-photo-wrap');
      const review = card.querySelector('.pr-rec-review');
      return photo && review && photo.getBoundingClientRect().left === review.getBoundingClientRect().left &&
        Boolean(photo.compareDocumentPosition(review) & Node.DOCUMENT_POSITION_FOLLOWING) &&
        getComputedStyle(card).backgroundColor === getComputedStyle(card.closest('.sheet-play-box')).backgroundColor;
    }));
    const photoButton = sections.getByRole('button', { name: '📷 남기기', exact: true });
    const photoPicker = sections.getByRole('group', { name: '사진을 남길 기록 선택' });
    const photoModal = page.getByRole('dialog', { name: '사진 남기기' });
    await photoButton.click();
    await photoPicker.getByText('사진을 남길 기록을 고르세요', { exact: true }).waitFor();
    assert.deepEqual(await photoPicker.getByRole('button').allTextContents(),
      ['26.11.28(토) · 두 번째 기록자님 기록', '26.11.28(토) · 첫 번째 기록자님 기록']);
    const photoButtonBox = await photoButton.boundingBox();
    const photoPickerBox = await photoPicker.boundingBox();
    const photoGap = photoPickerBox.y - photoButtonBox.y - photoButtonBox.height;
    assert.ok(photoGap >= 0 && photoGap <= 14);
    await photoPicker.getByRole('button', { name: /첫 번째 기록자/ }).click();
    await photoModal.getByText('26.11.28(토) · 첫 번째 기록자님 기록', { exact: true }).waitFor();
    await photoModal.locator('#sheetPhotoModalInput').setInputFiles({ name: 'play.png', mimeType: 'image/png', buffer: png });
    await photoModal.locator('.pr-photo-item img').waitFor();
    await photoModal.getByRole('button', { name: '이 기록에 저장' }).click();
    await page.getByText('이 기록에 사진을 저장했어요', { exact: true }).waitFor();
    await photoModal.waitFor({ state: 'hidden' });
    const addedPhotos = await page.evaluate(async () => {
      const rows = await window.CottageDB.getAllPlayRecordsForHub();
      return { rows, photos: window.parsePhotoUrls(rows.find(row => row.id === 801).photo_url) };
    });
    const originalTarget = originalRecords.find(row => row.id === 801);
    assert.equal(addedPhotos.photos.length, 2);
    assert.equal(addedPhotos.photos[0], originalTarget.photo_url);
    assert.match(addedPhotos.photos[1], /^data:image\//);
    assert.deepEqual(addedPhotos.rows.map(row => row.id === 801 ? { ...row, photo_url: originalTarget.photo_url } : row), originalRecords);
    const concurrentPhotos = await page.evaluate(async () => {
      const db = window.CottageDB;
      const urlA = '/assets/images/shelf-locations/strategy.webp';
      const urlB = '/assets/images/shelf-locations/family.webp';
      const results = await Promise.all([
        db.appendPlayRecordPhotos(801, [urlA]),
        db.appendPlayRecordPhotos(801, [urlB]),
      ]);
      const record = await db.getPlayRecordById(801);
      return { results, photos: window.parsePhotoUrls(record.photo_url) };
    });
    assert.deepEqual(concurrentPhotos.results, [{ success: true }, { success: true }]);
    assert.deepEqual(concurrentPhotos.photos.slice(0, 2), addedPhotos.photos);
    assert.deepEqual(concurrentPhotos.photos.slice(2).sort(), [
      '/assets/images/shelf-locations/family.webp', '/assets/images/shelf-locations/strategy.webp',
    ]);
    await page.evaluate(({ id, photo_url }) => window.CottageDB.updateGamePlay(id, { photo_url }), originalTarget);

    const reviewButton = sections.getByRole('button', { name: '게임평 쓰기', exact: true });
    const picker = sections.getByRole('group', { name: '게임평을 남길 곳 선택' });
    const pickerInput = picker.getByRole('textbox', { name: '게임평' });
    const originalUrl = page.url();
    assert.equal(await sections.getByRole('button', { name: '게임에만 남기기', exact: true }).count(), 0);
    await reviewButton.click();
    await picker.getByText('게임평을 남길 곳을 고르세요', { exact: true }).waitFor();
    const choicesInSheet = picker.getByRole('button');
    assert.deepEqual(await choicesInSheet.allTextContents(), ['26.11.28(토) · 두 번째 기록자님 기록', '26.11.28(토) · 첫 번째 기록자님 기록', '게임에만 남기기']);
    const buttonBox = await reviewButton.boundingBox();
    const pickerBox = await picker.boundingBox();
    const gap = pickerBox.y - buttonBox.y - buttonBox.height;
    assert.ok(gap >= 0 && gap <= 14);
    assert.ok(pickerBox.x <= buttonBox.x && pickerBox.x + pickerBox.width >= buttonBox.x + buttonBox.width);
    await choicesInSheet.nth(1).click();
    await pickerInput.fill('개별게임에서 선택한 판에 남긴 게임평');
    assert.equal(page.url(), originalUrl);
    assert.equal(await picker.locator('.record-review-action').getAttribute('data-record-id'), '801');
    await picker.getByRole('button', { name: '이 기록에 저장' }).click();
    await sections.getByText('개별게임에서 선택한 판에 남긴 게임평').waitFor();
    const sheetReview = await page.evaluate(async () => {
      const records = await window.CottageDB.getAllPlayRecordsForHub();
      const comments = await window.CottageDB.getRecordComments(['801', '802']);
      return { records, comments };
    });
    assert.deepEqual(sheetReview.records, originalRecords);
    const saved = sheetReview.comments.find(comment => comment.comment_text === '개별게임에서 선택한 판에 남긴 게임평');
    assert.equal(saved.record_id, '801');
    await reviewButton.click();
    await picker.getByText('게임평을 남길 곳을 고르세요', { exact: true }).waitFor();
    assert.deepEqual(await choicesInSheet.allTextContents(), ['26.11.28(토) · 두 번째 기록자님 기록', '게임에만 남기기']);
    await choicesInSheet.first().click();
    await pickerInput.waitFor();
    assert.equal(await picker.locator('.record-review-action').getAttribute('data-record-id'), '802');
    assert.equal(page.url(), originalUrl);
    const otherTab = await page.evaluate(() =>
      window.CottageDB.insertComment('페야의늪', '다른 탭에서 먼저 저장한 게임평', '테스트회원', '501', '802')
    );
    assert.ok(otherTab.success);
    await pickerInput.fill('중복 저장 검사');
    await picker.getByRole('button', { name: '이 기록에 저장' }).click();
    await picker.getByRole('status').getByText(/이미 이 판에 게임평을 남겼어요/).waitFor();
    await picker.getByRole('button', { name: '취소' }).click();
    await page.evaluate(async ids => {
      for (const id of ids) await window.CottageDB.deleteComment(id);
    }, [otherTab.id, saved.id]);

    await page.locator('#gameSheet .sheet-sticky-close').click();
    await page.locator('#gameSheet.is-active').waitFor({ state: 'detached' });
    const homeWrite = secondCard.getByRole('button', { name: '나도 게임평 쓰기' });
    const homeInput = secondCard.getByRole('textbox', { name: '게임평' });
    assert.equal(await homeInput.count(), 0);
    await homeWrite.click();
    await homeInput.fill('홈에서 두 번째 카드에 남긴 게임평');
    await secondCard.getByRole('button', { name: '이 기록에 저장' }).click();
    await secondCard.getByText('홈에서 두 번째 카드에 남긴 게임평').waitFor();
    assert.equal(await homeInput.count(), 0);
    assert.equal(await homeWrite.count(), 0);
    await page.waitForFunction(() => {
      const carousel = document.querySelector('#recentPlayBody');
      const cards = carousel.querySelectorAll('.rp-rich-card');
      return carousel.scrollLeft >= cards[1].offsetLeft - cards[0].offsetLeft - 2;
    });
    const secondTitle = secondCard.getByRole('button', { name: '페야의늪', exact: true });
    const homeUrl = page.url();
    await secondTitle.click();
    await previewSheet.locator('.sheet-sticky-title').getByText('페야의늪', { exact: true }).waitFor();
    assert.equal(page.url(), homeUrl);
    await page.locator('#gameSheet .sheet-sticky-close').click();
    await page.locator('#gameSheet.is-active').waitFor({ state: 'detached' });
    await page.goto(route + '?record=801');
    const homeRecord = page.locator('#prPanelRecords .pr-rec-row.is-record-target');
    await homeRecord.getByText('홈에서 두 번째 카드에 남긴 게임평').waitFor();
    assert.match(await homeRecord.getByRole('img', { name: '사진' }).getAttribute('src'), /heavy_strategy[.]webp$/);
    assert.equal(await homeRecord.getByText(/두 번째 판에는 다른 전략/).count(), 0);
    assert.equal(await homeRecord.locator('.record-review-open, [onclick="onOpenCommentInput(this)"]').count(), 0);
    await page.evaluate(async () => {
      const db = window.CottageDB;
      const comments = await db.getRecordComments(['801']);
      const homeReview = comments.find(comment => comment.comment_text === '홈에서 두 번째 카드에 남긴 게임평');
      if (homeReview) await db.deleteComment(homeReview.id);
    });
    await page.goto(route);
    await page.getByRole('button', { name: '샘플 태그 알림' }).click();
    const alert = page.locator('.notif-card-title').filter({ hasText: /기록 2개 태그/ });
    await alert.waitFor();
    const choices = alert.locator('..').locator('.notif-record-list');
    await choices.locator('summary').click();
    const links = choices.getByRole('link', { name: /게임평 쓰러 가기/ });
    assert.equal(await links.count(), 2);
    assert.deepEqual(await links.allTextContents(), ['게임평 쓰러 가기 →', '게임평 쓰러 가기 →']);
    assert.match(await links.nth(0).getAttribute('href'), /record=802/);
    await links.nth(1).click();
    await page.waitForURL(/\?record=801/);
    const detail = page.locator('#prPanelRecords .pr-rec-row.is-record-target');
    await detail.getByText(/페야의늪/).first().waitFor();
    assert.ok(await page.getByRole('button', { name: '기록 보기', exact: true }).isVisible());
    const activeDate = page.locator('#prPanelRecords .pr-session--bydate.is-open .pr-sub-session.is-open');
    await activeDate.getByText('26.11.28(토)').waitFor();
    await activeDate.locator('.pr-player-header').filter({ hasText: /첫 번째 기록자.*테스트회원.*샘플 참여자/ }).waitFor();
    await detail.getByText(/52분/).waitFor();
    await detail.getByText(/마지막 라운드까지/).waitFor();
    await detail.getByText(/다음에는 다른 시작 카드를/).waitFor();
    await page.evaluate(() => {
      const db = window.CottageDB;
      const getComments = db.getRecordComments;
      const pending = [];
      db.getRecordComments = (...args) => new Promise(resolve => pending.push({ args, resolve }));
      window.pendingRecordReviewLoads = () => pending.length;
      window.finishRecordReviewLoads = async () => {
        db.getRecordComments = getComments;
        await Promise.all(pending.map(async ({ args, resolve }) => resolve(await getComments(...args))));
      };
      window.refreshPlayRecordsBoard();
    });
    await page.waitForFunction(() => window.pendingRecordReviewLoads() === 1);
    await page.evaluate(() => window.refreshPlayRecordsBoard());
    await page.waitForFunction(() => window.pendingRecordReviewLoads() === 2);
    await page.evaluate(() => window.finishRecordReviewLoads());
    assert.equal(await detail.getByText(/다음에는 다른 시작 카드를/).count(), 1);
    assert.equal(await detail.count(), 1);
    const photo = detail.getByRole('img', { name: '사진' });
    assert.match(await photo.getAttribute('src'), /heavy_strategy\.webp$/);
    await photo.scrollIntoViewIfNeeded();
    await page.waitForFunction(() => document.querySelector('.is-record-target img.pr-rec-photo')?.naturalWidth > 0);
    const input = detail.getByRole('textbox', { name: '게임평' });
    const write = detail.getByRole('button', { name: '나도 게임평 쓰기' });
    assert.equal(await input.count(), 0);
    await write.click();
    assert.equal(await write.getAttribute('aria-expanded'), 'true');
    await input.fill('태그 알림에서 확인한 판에 남긴 게임평');
    assert.equal(await write.evaluate(button => getComputedStyle(button).borderTopWidth), '0px');
    await page.evaluate(() => {
      const db = window.CottageDB;
      const insert = db.insertComment;
      db.insertComment = () => {
        db.insertComment = insert;
        return Promise.resolve({ error: 'isolated test failure' });
      };
    });
    const submit = detail.getByRole('button', { name: '이 기록에 저장' });
    await page.evaluate(() => {
      const db = window.CottageDB;
      const getRecord = db.getPlayRecordById;
      db.getPlayRecordById = async id => {
        db.getPlayRecordById = getRecord;
        return { ...(await getRecord(id)), player_names: '첫 번째 기록자, 샘플 참여자' };
      };
    });
    await submit.click();
    await detail.getByText('기록 작성자와 이 판에 태그된 참여자만 게임평을 쓸 수 있어요.').waitFor();
    await submit.click();
    await detail.getByRole('status').getByText('게임평을 저장하지 못했어요. 다시 시도해 주세요.').waitFor();
    assert.equal(await input.inputValue(), '태그 알림에서 확인한 판에 남긴 게임평');
    await submit.click();
    const added = detail.getByText('태그 알림에서 확인한 판에 남긴 게임평');
    await added.waitFor();
    assert.equal(await input.count(), 0);
    assert.equal(await detail.locator('.record-review-open, [onclick="onOpenCommentInput(this)"]').count(), 0);
    const result = await page.evaluate(async () => ({
      records: await window.CottageDB.getAllPlayRecordsForHub(),
      reviews: await window.CottageDB.getRecordComments(['801', '802']),
    }));
    assert.deepEqual(result.records, originalRecords);
    assert.deepEqual(result.reviews.map(review => String(review.record_id)), ['801', '801']);
    await page.reload();
    await added.waitFor();

    await page.evaluate(() => window.CottageDB.updateGamePlay('802', { review_text: '' }));
    await page.goto(route + '?record=802');
    const firstWrite = detail.getByRole('button', { name: '첫 게임평 쓰기' });
    await firstWrite.click();
    await input.fill('취소할 게임평');
    await detail.getByRole('button', { name: '취소' }).click();
    assert.equal(await input.count(), 0);
    await firstWrite.click();
    await input.fill('이 판의 첫 게임평');
    await detail.getByRole('button', { name: '이 기록에 저장' }).click();
    await detail.getByText('이 판의 첫 게임평', { exact: true }).waitFor();
    assert.equal(await detail.locator('.record-review-open').count(), 0);
    const boardRow = page.locator('#prPanelRecords .pr-rec-row[data-id="802"]');
    await boardRow.getByText('이 판의 첫 게임평', { exact: true }).waitFor();
    assert.equal(await boardRow.locator('.record-review-open, [onclick="onOpenCommentInput(this)"]').count(), 0);

    async function switchDemoUser(user) {
      await page.evaluate(nextUser => {
        const key = 'cottage_record_demo_user';
        if (nextUser) sessionStorage.setItem(key, JSON.stringify(nextUser));
        else sessionStorage.removeItem(key);
        window.dispatchEvent(new CustomEvent('cottage-auth-changed', { detail: { user: nextUser } }));
      }, user);
    }

    const reviewedByAuthor = page.locator('#prPanelRecords .pr-rec-row[data-id="801"]');
    await switchDemoUser({ id: '601', nickname: '바꾼 닉네임' });
    await reviewedByAuthor.getByText(/마지막 라운드까지/).waitFor();
    assert.equal(await reviewedByAuthor.locator('.record-review-open, [onclick="onOpenCommentInput(this)"]').count(), 0);

    const otherParticipant = { id: '603', nickname: '샘플 참여자' };
    await switchDemoUser(otherParticipant);
    await boardRow.getByText('이 판의 첫 게임평', { exact: true }).waitFor();
    assert.equal(await boardRow.locator('.record-review-open, [onclick^="onOpenCommentInput"]').count(), 0);
    await page.goto(route + '?record=802');
    await detail.getByText('이 판의 첫 게임평', { exact: true }).waitFor();
    await switchDemoUser(otherParticipant);
    await detail.getByRole('img', { name: '사진' }).waitFor();
    assert.equal(await detail.locator('.record-review-open, [onclick^="onOpenCommentInput"]').count(), 0);
    await switchDemoUser({ id: '602', nickname: '바꾼 닉네임' });
    await detail.getByRole('button', { name: '나도 게임평 쓰기' }).waitFor();
    const detailRow = detail;
    await detailRow.locator('.pr-rec-more-btn').click();
    await detailRow.getByRole('button', { name: '📷 사진 추가', exact: true }).click();
    await photoModal.getByText('26.11.28(토) · 두 번째 기록자님 기록', { exact: true }).waitFor();
    await photoModal.getByRole('button', { name: '취소' }).click();

    await page.goto(route + '?view=home#recent-play');
    const otherCard = page.locator('#recentPlayBody .pr-rec-row[data-id="802"]');
    await otherCard.getByText(/이 판의 첫 게임평/).waitFor();
    assert.equal(await otherCard.locator('.record-review-open').count(), 0);
    await switchDemoUser(otherParticipant);
    await otherCard.locator('.record-review-open').waitFor({ state: 'detached' });
    await secondCard.getByText(/다음에는 다른 시작 카드를/).waitFor();
    assert.equal(await secondCard.locator('.record-review-open').count(), 0);
    await otherCard.locator('.pr-rec-thumb').click();
    await previewSheet.getByRole('button', { name: '기록 페이지에서 보기 & 남기기 →' }).click();
    await page.locator('.sheet-my-record-item').first().waitFor();
    await recordsSection.getByRole('button', { name: '1건 더보기 ▾' }).click();
    assert.equal(await recordsSection.getByRole('link', { name: /게임평/ }).count(), 0);
    const recordItems = recordsSection.locator('.sheet-my-record-item');
    assert.equal(await recordItems.first().getByRole('button', { name: '사진 추가' }).count(), 0);
    await recordItems.nth(1).getByRole('button', { name: '사진 추가', exact: true }).click();
    await recordItems.nth(1).getByRole('button', { name: '📷 사진 추가', exact: true }).click();
    await photoModal.getByText('26.11.28(토) · 첫 번째 기록자님 기록', { exact: true }).waitFor();
    await photoModal.getByRole('button', { name: '취소' }).click();
    await photoButton.click();
    await photoModal.getByText('26.11.28(토) · 첫 번째 기록자님 기록', { exact: true }).waitFor();
    assert.equal(await photoPicker.isVisible(), false);
    await photoModal.getByRole('button', { name: '취소' }).click();
    assert.equal(await recordsSection.getByRole('link', { name: /게임평/ }).count(), 0);
    await page.evaluate(() => {
      const db = window.CottageDB;
      const getRecords = db.getGamePlayRecords;
      db.getGamePlayRecords = (...args) => new Promise(resolve => {
        window.resumeReviewRecords = () => {
          db.getGamePlayRecords = getRecords;
          resolve(getRecords(...args));
        };
      });
    });
    await reviewButton.click();
    await picker.getByText('플레이 기록을 불러오는 중이에요.').waitFor();
    await picker.getByRole('button', { name: '게임에만 남기기', exact: true }).click();
    const modal = page.locator('#sheetCommentModal');
    await modal.getByText('게임에만 남기기', { exact: true }).waitFor();
    await page.evaluate(() => window.resumeReviewRecords());
    await modal.locator('#sheetCommentModalInput').fill('판과 연결하지 않는 게임평');
    assert.equal(await modal.locator('#sheetCommentPlayLink').isVisible(), false);
    await modal.getByRole('button', { name: '등록', exact: true }).click();
    await sections.getByText('판과 연결하지 않는 게임평').waitFor();
    assert.equal(await picker.isVisible(), false);
    assert.deepEqual(await page.evaluate(async () => {
      const db = window.CottageDB;
      const reviews = await db.getGameComments('페야의늪');
      const review = reviews.find(item => item.comment_text === '판과 연결하지 않는 게임평');
      return [review?.record_id, (await db.getAllPlayRecordsForHub()).length];
    }), [null, 2]);

    await reviewButton.click();
    await picker.getByText(/참여한 판에는 이미 게임평을 남겼어요/).waitFor();
    assert.equal(await pickerInput.count(), 0);
    await reviewButton.click();
    await switchDemoUser({ id: '601', nickname: '첫 번째 기록자' });
    await reviewButton.click();
    await picker.getByText(/참여한 판에는 이미 게임평을 남겼어요/).waitFor();
    assert.equal(await pickerInput.count(), 0);
    await reviewButton.click();
    await switchDemoUser({ id: '999', nickname: '다른 회원' });
    await reviewButton.click();
    await picker.getByRole('button', { name: '게임에만 남기기', exact: true }).waitFor();
    await picker.getByText('플레이 기록을 불러오는 중이에요.').waitFor({ state: 'hidden' });
    assert.equal(await picker.getByRole('button').count(), 1);
    await picker.getByRole('button', { name: '게임에만 남기기', exact: true }).click();
    await modal.locator('#sheetCommentModalInput').waitFor();
    await modal.getByText('게임에만 남기기', { exact: true }).waitFor();
    assert.equal(await picker.count(), 0);
    await modal.getByRole('button', { name: '취소' }).click();
    await switchDemoUser(null);
    await secondCard.locator('.record-review-open').waitFor({ state: 'detached' });

    assert.deepEqual(await page.evaluate(() => {
      const reviewer = { id: '1' };
      const profiles = [
        { user_id: '1', nickname: '현재 이름', real_name: '고유 본명', public_nickname: '공용 이름' },
        { user_id: '2', nickname: '공용 이름' },
      ];
      const map = window.buildPlayParticipantNickMap(profiles);
      const record = { id: '99', game_id: '13' };
      return [
        window.canWriteRecordReview({ ...record, user_id: '1' }, reviewer, map),
        window.canWriteRecordReview({ ...record, nickname: '고유 본명' }, reviewer, map),
        window.canWriteRecordReview({ ...record, user_id: '2', nickname: '고유 본명' }, reviewer, map),
        window.canWriteRecordReview({ ...record, player_names: '타인, 고유본명' }, reviewer, map),
        window.canWriteRecordReview({ ...record, player_names: '타인, 먼저고유본명' }, reviewer, map),
        window.canWriteRecordReview({ ...record, player_names: '공용 이름' }, reviewer, map),
      ];
    }), [true, true, false, true, false, false]);
    assert.equal(await page.evaluate(() => localStorage.getItem('kakao_user')), null);
    const pageCounts = await page.evaluate(async () => {
      const db = window.CottageDB;
      const records = Array.from({ length: 100 }, (_, index) => ({
        id: 1000 + index, game_id: '438442', played_at: '2026-11-29',
      }));
      const response = await window.fetch('https://record-demo.invalid/rest/v1/game_play_records', {
        method: 'POST', body: JSON.stringify(records),
      });
      if (!response.ok) throw new Error('Could not add the pagination fixtures');
      const all = await db.getGamePlayRecords('438442', null);
      return [all.length, new Set(all.map(record => record.id)).size, all.some(record => record.id === 801)];
    });
    assert.deepEqual(pageCounts, [102, 102, true]);
    assert.ok(await page.evaluate(async () => (await window.fetch(
      'https://record-demo.invalid/rest/v1/game_play_records?id=gt.999', { method: 'DELETE' }
    )).ok));
    async function assertRecordFormFits(form) {
      assert.deepEqual(await form.evaluate(el => {
        const rowHead = el.querySelector('.pr-row-head');
        const viewport = document.documentElement;
        return [
          viewport.scrollWidth - viewport.clientWidth,
          el.scrollWidth - el.clientWidth,
          rowHead.scrollWidth - rowHead.clientWidth,
        ];
      }), [0, 0, 0]);
    }

    async function assertRecordCardOrder(form) {
      const card = form.locator('.pr-game-row').first();
      const bounds = await card.evaluate(el => {
        const box = selector => el.querySelector(selector).getBoundingClientRect().toJSON();
        return {
          load: box('.pr-last-record-btn'),
          count: box('.play-record-count-toggle'),
          people: box('.pr-names-wrap'),
          game: box('.pr-game-name'),
          time: box('.pr-time'),
          score: box('.pr-score'),
          photo: box('.pr-photo-trigger'),
          review: box('.pr-review'),
        };
      });
      assert.ok(bounds.load.bottom <= bounds.count.top);
      assert.ok(Math.abs(bounds.count.top - bounds.people.top) <= 2);
      assert.ok(bounds.count.right <= bounds.people.left);
      assert.ok(Math.max(bounds.count.bottom, bounds.people.bottom) < bounds.game.top);
      assert.ok(bounds.game.bottom <= bounds.time.top && bounds.game.bottom <= bounds.score.top);
      assert.ok(Math.max(bounds.time.bottom, bounds.score.bottom) <= bounds.photo.top);
      assert.ok(bounds.photo.bottom <= bounds.review.top);
    }

    async function choosePlayerCount(form, value) {
      const toggle = form.locator('.play-record-count-toggle').first();
      const choices = form.getByRole('group', { name: '인원수 목록' });
      assert.equal(await choices.count(), 0);
      await toggle.click();
      const toggleBox = await toggle.boundingBox();
      const choicesBox = await choices.boundingBox();
      const gap = choicesBox.y - toggleBox.y - toggleBox.height;
      assert.ok(gap >= 0 && gap <= 9);
      assert.ok(Math.abs(choicesBox.x - toggleBox.x) < 2);
      assert.deepEqual(await choices.getByRole('button').allTextContents(), [
        '1명', '2명', '3명', '4명', '5명', '6명', '7명', '8명', '인원수 비우기',
      ]);
      await choices.getByRole('button', { name: value, exact: true }).click();
      assert.equal(await choices.count(), 0);
      assert.equal(await toggle.innerText(), value === '인원수 비우기' ? '인원수 선택' : value);
    }

    async function checkGroupPicker(form, startingName = '') {
      const checked = form.getByRole('checkbox', { name: '모임 기록으로 남기기' });
      const name = form.locator('.play-record-group-manual');
      const toggle = form.locator('.play-record-group-toggle');
      const choices = form.getByRole('group', { name: '기존 모임' });
      await checked.waitFor();
      assert.ok(await checked.isChecked());
      assert.equal(await name.inputValue(), startingName);
      assert.equal(await name.isVisible(), false);
      const date = form.locator('#prDate');
      if (await date.count()) {
        const dateBox = await date.boundingBox();
        const groupBox = await toggle.boundingBox();
        assert.ok(Math.abs(dateBox.y - groupBox.y) <= 2 && dateBox.x + dateBox.width <= groupBox.x);
      }
      assert.equal(await name.getAttribute('placeholder'), '새 모임을 추가하세요 (모임명 직접 입력)');
      await toggle.click();
      const club = choices.getByRole('button', { name: '코티지보드 동호회', exact: true });
      await club.waitFor();
      const buttonBox = await toggle.boundingBox();
      const listBox = await choices.boundingBox();
      const gap = listBox.y - buttonBox.y - buttonBox.height;
      assert.ok(gap >= 0 && gap <= 10);
      assert.ok(listBox.x <= buttonBox.x && listBox.x + listBox.width >= buttonBox.x + buttonBox.width);
      await club.click();
      assert.equal(await name.inputValue(), '코티지보드 동호회');
      assert.equal(await toggle.innerText(), '코티지보드 동호회');
      assert.equal(await name.isVisible(), false);
      assert.equal(await choices.isVisible(), false);
      return { checked, name, toggle, choices };
    }

    await page.setViewportSize({ width: 320, height: 640 });
    testHomeIframe = true;
    await page.goto(route + '?view=home&groupTest=1#recent-play');
    await page.locator('#openRecordModalBtn').click();
    const homeInputPanel = page.frameLocator('#recordIframeFrame').locator('#prPanelInput');
    const homeRecentRecords = homeInputPanel.getByRole('button', { name: '지난 기록에서 인원수와 참여자 불러오기', exact: true });
    await homeRecentRecords.click();
    await homeInputPanel.getByText('모임을 먼저 선택하거나 모임명을 입력해 주세요.', { exact: true }).waitFor();
    await homeRecentRecords.click();
    await homeInputPanel.locator('.pr-game-name').fill('모임명 미입력 검사');
    await homeInputPanel.getByRole('button', { name: '저장하기', exact: true }).click();
    await homeInputPanel.getByRole('alert').getByText('모임을 선택하거나 모임명을 입력해 주세요.', { exact: true }).waitFor();
    assert.equal(await homeInputPanel.evaluate(() => window.CottageDB.getGamePlayCount('모임명 미입력 검사')), 0);
    await homeInputPanel.locator('.play-record-group-toggle').click();
    await checkGroupPicker(homeInputPanel);
    await assertRecordFormFits(homeInputPanel);
    await assertRecordCardOrder(homeInputPanel);
    await choosePlayerCount(homeInputPanel, '4명');
    await choosePlayerCount(homeInputPanel, '인원수 비우기');
    await homeInputPanel.getByRole('button', { name: '지난 기록에서 인원수와 참여자 불러오기', exact: true }).click();
    await homeInputPanel.getByRole('button', { name: '2명 · 두 번째 기록자, 테스트회원', exact: true }).click();
    assert.equal(await homeInputPanel.locator('.play-record-count-toggle').innerText(), '2명');
    assert.ok(await homeRecentRecords.evaluate(el => document.activeElement === el));
    testHomeIframe = false;

    await page.goto(route);
    await page.getByRole('button', { name: '기록 남기기', exact: true }).click();
    const inputPanel = page.locator('#prPanelInput');
    const groupInput = await checkGroupPicker(inputPanel);
    await page.locator('#prPanelRecords .pr-rec-row[data-id="802"]').waitFor({ state: 'attached' });
    await assertRecordFormFits(inputPanel);
    await assertRecordCardOrder(inputPanel);
    await page.evaluate(() => {
      window.refreshPlayRecordsBoard();
      const db = window.CottageDB;
      const getRecords = db.getAllPlayRecordsForHub;
      db.getAllPlayRecordsForHub = (...args) => new Promise(resolve => {
        window.resumeRecentRecordSetups = () => {
          db.getAllPlayRecordsForHub = getRecords;
          resolve(getRecords(...args).then(records => [
            ...records,
            { ...records[0], id: '900', group_name: '다른 모임', player_count: 5, player_names: '테스트회원, 다른 모임 참여자' },
            { ...records[0], id: '901', group_name: null, player_count: 1, player_names: '테스트회원' },
          ]));
        };
      });
    });
    await inputPanel.getByRole('button', { name: '지난 기록에서 인원수와 참여자 불러오기', exact: true }).click();
    await inputPanel.getByRole('status').getByText('지난 기록을 불러오는 중이에요.').waitFor();
    await page.evaluate(() => window.resumeRecentRecordSetups());
    const pastRecord = inputPanel.getByRole('button', { name: '2명 · 두 번째 기록자, 테스트회원', exact: true });
    await pastRecord.waitFor();
    assert.deepEqual(await inputPanel.locator('.pr-last-record-item').allTextContents(), [
      '2명 · 두 번째 기록자, 테스트회원',
      '3명 · 첫 번째 기록자, 테스트회원, 샘플 참여자',
    ]);
    await assertRecordFormFits(inputPanel);
    await pastRecord.click();
    assert.ok(await groupInput.checked.isChecked());
    assert.equal(await groupInput.name.inputValue(), '코티지보드 동호회');
    assert.equal(await inputPanel.locator('.play-record-count-toggle').innerText(), '2명');
    assert.match(await inputPanel.locator('.pr-names').inputValue(), /두 번째 기록자/);
    assert.ok(await inputPanel.locator('.pr-last-record-btn').first().evaluate(el => document.activeElement === el));
    const addGame = inputPanel.getByRole('button', { name: '+ 게임 추가', exact: true });
    const gameRows = inputPanel.locator('.pr-game-row');
    const copyAbove = row => row.getByRole('button', { name: /위와 동일/ });
    const reuseParticipants = row => row.getByRole('button', { name: '지난 기록에서 인원수와 참여자 불러오기', exact: true });
    await addGame.click();
    await addGame.click();
    await copyAbove(gameRows.nth(1)).click();
    assert.ok(await copyAbove(gameRows.nth(1)).evaluate(el => document.activeElement === el));
    assert.equal(await gameRows.nth(1).locator('.play-record-count-toggle').innerText(), '2명');
    assert.equal(await gameRows.nth(1).locator('.pr-names').inputValue(), await gameRows.first().locator('.pr-names').inputValue());
    await gameRows.first().locator('.pr-rm-btn').click();
    await reuseParticipants(gameRows.first()).waitFor();
    assert.equal(await copyAbove(gameRows.first()).count(), 0);
    assert.equal(await copyAbove(gameRows.nth(1)).count(), 1);
    await gameRows.last().locator('.pr-rm-btn').click();
    assert.equal(await gameRows.count(), 1);
    await reuseParticipants(gameRows.first()).click();
    await pastRecord.click();
    assert.ok(await reuseParticipants(gameRows.first()).evaluate(el => document.activeElement === el));
    await gameRows.first().locator('.pr-rm-btn').click();
    assert.equal(await gameRows.count(), 0);
    await addGame.click();
    await reuseParticipants(gameRows.first()).waitFor();
    assert.equal(await copyAbove(gameRows.first()).count(), 0);
    await groupInput.toggle.click();
    await groupInput.choices.getByRole('button', { name: '새 모임 추가', exact: true }).click();
    await groupInput.name.waitFor();
    await assertRecordFormFits(inputPanel);
    await inputPanel.locator('.pr-game-name').fill('검사용 모임 선택');
    const manualScore = inputPanel.locator('.play-score-field textarea');
    await manualScore.fill('83\n75');
    await inputPanel.getByRole('button', { name: '순위별 입력', exact: true }).click();
    const rankScores = inputPanel.getByRole('group', { name: '순위별 점수' });
    assert.equal(await rankScores.getByRole('textbox').count(), 2);
    await rankScores.getByRole('button', { name: '+ 순위 추가', exact: true }).click();
    await rankScores.getByRole('textbox', { name: '3등 점수' }).fill('15');
    await inputPanel.getByRole('button', { name: '직접 입력', exact: true }).click();
    assert.equal(await manualScore.inputValue(), '83\n75');
    await inputPanel.getByRole('button', { name: '순위별 입력', exact: true }).click();
    assert.equal(await rankScores.getByRole('textbox', { name: '3등 점수' }).inputValue(), '15');
    await inputPanel.getByRole('button', { name: '직접 입력', exact: true }).click();

    await inputPanel.getByRole('button', { name: '저장하기', exact: true }).click();
    await inputPanel.getByRole('alert').getByText('모임명을 입력해 주세요.', { exact: true }).waitFor();
    assert.equal(await page.evaluate(() => window.CottageDB.getGamePlayCount('검사용 모임 선택')), 0);
    await groupInput.name.fill('직접 입력한 모임');
    await inputPanel.getByRole('button', { name: '저장하기', exact: true }).click();
    await page.waitForFunction(async () => {
      const [record] = await window.CottageDB.getGamePlayRecords('검사용 모임 선택');
      return record?.group_name === '직접 입력한 모임' && record.score_note === '83 / 75';
    });
    await page.getByRole('button', { name: '기록 남기기', exact: true }).click();
    assert.ok(await groupInput.checked.isChecked());
    assert.equal(await groupInput.name.inputValue(), '');
    await groupInput.checked.uncheck();
    assert.equal(await groupInput.name.isVisible(), false);
    await inputPanel.locator('.pr-game-name').fill('검사용 개인 기록');
    await inputPanel.getByRole('button', { name: '저장하기', exact: true }).click();
    await page.waitForFunction(async () => (await window.CottageDB.getGamePlayRecords('검사용 개인 기록'))[0]?.group_name === null);

    await page.goto(route + '?from=club-history&tab=input');
    await checkGroupPicker(inputPanel, '코티지보드 동호회');
    const gameNameInput = inputPanel.locator('.pr-game-name');
    await gameNameInput.fill('검사용 개');
    const historicalGame = inputPanel.locator('.pr-autocomplete-item', { hasText: /^검사용 개인 기록$/ });
    await historicalGame.waitFor();
    assert.equal(await historicalGame.count(), 1);
    await gameNameInput.press('ArrowDown');
    await gameNameInput.press('Enter');
    assert.equal(await gameNameInput.inputValue(), '검사용 개인 기록');
    await gameNameInput.fill('페야의');
    await inputPanel.locator('.pr-autocomplete-item', { hasText: /^페야의늪$/ }).waitFor();

    await page.goto(route + '?view=home#recent-play');
    await page.locator('#recentPlayBody .pr-rec-thumb').first().click();
    await previewSheet.getByRole('button', { name: '기록 페이지에서 보기 & 남기기 →' }).click();
    await page.getByRole('button', { name: '+ 남기기', exact: true }).click();
    const playModal = page.locator('#sheetPlayModal');
    const playsBefore = await page.evaluate(() => window.CottageDB.getGamePlayCount('438442'));
    await playModal.getByRole('button', { name: '남기기', exact: true }).click();
    await playModal.getByRole('alert').getByText('모임을 선택하거나 모임명을 입력해 주세요.', { exact: true }).waitFor();
    assert.equal(await page.evaluate(() => window.CottageDB.getGamePlayCount('438442')), playsBefore);
    await playModal.locator('.play-record-group-toggle').click();
    await checkGroupPicker(playModal);
    assert.ok(await playModal.evaluate(el => {
      const box = selector => el.querySelector(selector).getBoundingClientRect();
      const [date, group, recent, count, people, time, score, photo, review] = [
        '#sheetPlayModalDate', '.play-record-group-toggle', '.pr-last-record-btn',
        '.play-record-count-toggle', '.sheet-play-names-wrap', '#sheetPlayModalTime',
        '#sheetPlayModalScore', '.pr-photo-trigger', '#sheetPlayModalReview',
      ].map(box);
      return Math.abs(date.top - group.top) <= 2 && date.right <= group.left &&
        group.bottom < recent.top && recent.bottom < count.top &&
        Math.abs(count.top - people.top) <= 2 && count.right <= people.left &&
        Math.max(count.bottom, people.bottom) < time.top &&
        Math.max(time.bottom, score.bottom) <= photo.top && photo.bottom <= review.top &&
        el.querySelector('.sheet-play-modal-box').scrollWidth === el.querySelector('.sheet-play-modal-box').clientWidth;
    }));
    await choosePlayerCount(playModal, '4명');
    await playModal.getByRole('button', { name: '지난 기록에서 인원수와 참여자 불러오기', exact: true }).click();
    await playModal.getByRole('button', { name: '2명 · 두 번째 기록자, 테스트회원', exact: true }).click();
    assert.equal(await playModal.locator('.play-record-count-toggle').innerText(), '2명');
    assert.match(await playModal.locator('#sheetPlayModalNames').inputValue(), /두 번째 기록자/);
    assert.ok(await playModal.locator('.pr-last-record-btn').evaluate(el => document.activeElement === el));
    await playModal.getByRole('button', { name: '순위별 입력', exact: true }).click();
    const modalRanks = playModal.getByRole('group', { name: '순위별 점수' });
    assert.equal(await modalRanks.getByRole('textbox').count(), 2);
    await modalRanks.getByRole('textbox', { name: '1등 점수' }).fill('83.5');
    await modalRanks.getByRole('textbox', { name: '2등 점수' }).fill('오류');
    await playModal.getByRole('button', { name: '남기기', exact: true }).click();
    assert.equal(await modalRanks.getByRole('textbox', { name: '2등 점수' }).evaluate(el => el.validationMessage), '점수를 숫자로 입력해 주세요.');
    assert.equal(await page.evaluate(() => window.CottageDB.getGamePlayCount('438442')), playsBefore);
    await modalRanks.getByRole('textbox', { name: '2등 점수' }).fill('-4');
    await playModal.getByRole('button', { name: '남기기', exact: true }).click();
    await playModal.waitFor({ state: 'hidden' });
    await page.waitForFunction(async () => (await window.CottageDB.getGamePlayRecords('438442')).some(
      record => record.user_id === '501' && record.group_name === '코티지보드 동호회' &&
        record.player_count === 2 && record.player_names.includes('두 번째 기록자') && record.score_note === '1등 83.5점 / 2등 -4점'
    ));
    await page.getByRole('button', { name: '+ 남기기', exact: true }).click();
    assert.ok(await playModal.getByRole('checkbox', { name: '모임 기록으로 남기기' }).isChecked());
    assert.equal(await playModal.locator('.play-record-group-manual').inputValue(), '');
    await playModal.getByRole('button', { name: '취소', exact: true }).click();

    await recordsSection.getByRole('button', { name: '플레이 기록 고치기' }).first().click();
    assert.equal(await modalRanks.getByRole('textbox', { name: '1등 점수' }).inputValue(), '83.5');
    assert.equal(await modalRanks.getByRole('textbox', { name: '2등 점수' }).inputValue(), '-4');
    await playModal.getByRole('button', { name: '직접 입력', exact: true }).click();
    assert.equal(await playModal.locator('.play-score-field textarea').inputValue(), '1등 83.5점 / 2등 -4점');
    await playModal.getByRole('button', { name: '취소', exact: true }).click();

    await page.goto(route + '?view=home');
    await page.evaluate(async () => {
      const recordsUrl = 'https://record-demo.invalid/rest/v1/game_play_records';
      const result = await window.fetch(recordsUrl + '?id=gt.802', { method: 'DELETE' });
      if (!result.ok) throw new Error('Could not reset the board fixtures');
      const fixtures = [
        { game_id: '그린우드', played_at: '2026-11-29', group_name: '코티지보드 동호회', player_count: 3, player_names: '테스트회원, 첫 번째 기록자, 샘플 참여자', play_time_min: 90 },
        { game_id: '199792', played_at: '2026-11-29', group_name: '코티지보드 동호회 ' },
        { game_id: '438442', played_at: '2026-11-29', group_name: '다른 모임' },
        { game_id: '199792', played_at: '2026-11-28', group_name: '코티지보드 동호회' },
        { game_id: '199792', played_at: null, created_at: '2026-11-30T11:00:00Z', group_name: null },
        { game_id: '438442', played_at: null, created_at: '2026-11-27T11:00:00Z', group_name: '날짜 미입력 모임' },
        { game_id: '199792', played_at: null, created_at: '2026-11-27T12:00:00Z', group_name: '날짜 미입력 모임', user_id: '601', nickname: '첫 번째 기록자', player_count: 2, player_names: '첫 번째 기록자, 테스트회원', play_time_min: 45 },
        { game_id: '199792', played_at: '2026-11-29', group_name: '코티지보드 동호회', user_id: '602', nickname: '두 번째 기록자' },
        { game_id: '199792', played_at: null, created_at: '2026-12-01T11:00:00Z', group_name: '코티지보드 동호회' },
      ].map((record, index) => ({ id: 803 + index, user_id: '501', nickname: '테스트회원', ...record }));
      const inserted = await window.fetch(recordsUrl, { method: 'POST', body: JSON.stringify(fixtures) });
      if (!inserted.ok) throw new Error('Could not seed the board fixtures');
      const key = 'cottage_record_demo_data_v2';
      const data = JSON.parse(sessionStorage.getItem(key));
      data.play_meeting_records.push({ record_id: 811, session: data.play_meeting_records[0].session });
      sessionStorage.setItem(key, JSON.stringify(data));
    });
    await page.reload();
    await page.evaluate(() => window.openProfilePanel('meeting'));
    const meetingHistory = page.locator('.meeting-recent-section');
    const sessions = meetingHistory.locator('.mb-date-card--past');
    await sessions.first().waitFor();
    assert.match(await meetingHistory.locator('.meeting-recent-cards .meeting-recent-header').innerText(), /^최근 참여 · 6회/);
    assert.equal(await sessions.count(), 6);
    assert.equal(await meetingHistory.locator('.mb-date-card--past:visible').count(), 3);
    const savedGroup = sessions.filter({ hasText: '11/29(일)' }).filter({ hasText: '코티지보드 동호회' });
    assert.equal(await savedGroup.locator('.taste-game-item').count(), 2);
    assert.deepEqual((await savedGroup.locator('.taste-game-item').filter({ hasText: '그린우드' }).innerText()).split('\n'),
      ['그린우드', '3명 · 테스트회원 첫 번째 기록자 샘플 참여자']);
    const afternoon = sessions.filter({ hasText: '오후 모임' });
    const morning = sessions.filter({ hasText: '오전 모임' });
    for (const session of [morning, afternoon]) {
      const params = new URL(await session.getAttribute('href'), origin).searchParams;
      assert.equal(params.get('meetingDate'), '2026-11-28');
      assert.equal(params.get('meetingGroup'), '코티지보드 동호회');
    }
    const registrationGroup = sessions.filter({ hasText: '날짜 미입력 모임' });
    assert.equal(await registrationGroup.locator('time').getAttribute('datetime'), '2026-11-27');
    await meetingHistory.getByRole('button', { name: '전체보기 ▼', exact: true }).click();
    assert.equal(await meetingHistory.locator('.mb-date-card--past:visible').count(), 6);
    assert.equal(await registrationGroup.getByText('등록일 기준', { exact: false }).count(), 2);
    assert.match(await registrationGroup.locator('.taste-game-item').filter({ hasText: '에버델' }).innerText(), /2명 · 첫 번째 기록자 테스트회원\s+등록일 기준/);
    const missingInfo = meetingHistory.locator('.profile-activity-group').filter({ hasText: '모임 카드로 묶이지 않은 기록' });
    assert.equal(await missingInfo.locator('.profile-activity-item').count(), 1);
    assert.ok(await missingInfo.getByText('26.11.30(월) (등록일 기준)', { exact: true }).isVisible());
    const boardUrl = page.url();
    const otherGroup = sessions.filter({ hasText: '다른 모임' });
    for (const [session, selector, date, group, recordIds] of [
      [afternoon, 'time', '2026-11-28', '코티지보드 동호회', ['801', '802', '806', '811']],
      [morning, 'img', '2026-11-28', '코티지보드 동호회', ['801', '802', '806', '811']],
      [sessions.filter({ hasText: '회차 미확인' }), '.mb-past-group', '2026-11-28', '코티지보드 동호회', ['801', '802', '806', '811']],
      [savedGroup, null, '2026-11-29', '코티지보드 동호회', ['803', '804', '810']],
      [otherGroup, 'time', '2026-11-29', '다른 모임', ['805']],
      [registrationGroup, '.taste-game-name', '2026-11-27', '날짜 미입력 모임', ['808', '809']],
    ]) {
      if (selector) await session.locator(selector).first().click();
      else await session.press('Enter');
      const recordDialog = page.getByRole('dialog', { name: '플레이 기록', exact: true });
      await recordDialog.waitFor();
      const frame = recordDialog.frameLocator('iframe');
      const recordPanel = frame.locator('#prPanelRecords');
      const openDate = recordPanel.locator(`.pr-session--bydate.is-open .pr-sub-session.is-open[data-date="${date}"]`);
      const highlighted = openDate.locator('.pr-group-card.is-record-target-card');
      await highlighted.waitFor();
      assert.equal(await highlighted.getAttribute('data-record-group'), group);
      assert.ok(await frame.getByRole('button', { name: '기록 보기', exact: true }).isVisible());
      assert.equal(await recordPanel.locator('.is-record-target').count(), 0);
      assert.equal(await openDate.evaluate(card => getComputedStyle(card).outlineStyle), 'none');
      assert.equal(await highlighted.evaluate(card => getComputedStyle(card).outline), 'rgb(180, 129, 97) solid 1px');
      assert.deepEqual(await highlighted.locator('.pr-rec-row').evaluateAll(rows => rows.map(row => row.dataset.id).sort()), recordIds);
      await openDate.locator('.play-date-controls').waitFor({ state: 'attached' });
      assert.ok(await highlighted.evaluate(card => {
        const tabs = document.querySelector('.pr-tabs');
        return Math.abs(card.getBoundingClientRect().top - tabs.getBoundingClientRect().bottom) < 3;
      }));
      assert.ok(await recordPanel.locator('.pr-sub-session:not(.is-open)').count() > 0);
      assert.equal(page.url(), boardUrl);
      await recordDialog.getByRole('button', { name: '플레이 기록 닫기' }).click();
      await recordDialog.waitFor({ state: 'detached' });
      assert.ok(await session.evaluate(el => el === document.activeElement));
    }

    await missingInfo.locator('.meeting-record-open').click();
    const linkedRecord = page.getByRole('dialog', { name: '플레이 기록', exact: true });
    await linkedRecord.frameLocator('iframe').locator('.pr-rec-row.is-record-target[data-id="807"]').waitFor();
    await linkedRecord.getByRole('button', { name: '플레이 기록 닫기' }).click();
    await linkedRecord.waitFor({ state: 'detached' });

    await page.goto(route + '?view=home');
    await page.evaluate(() => window.openProfilePanel('meeting', { userId: '601', nickname: '첫 번째 기록자', readOnly: true }));
    const otherMemberCard = page.locator('.mb-date-card--past').filter({ hasText: '날짜 미입력 모임' });
    await otherMemberCard.getByText('2명 · 첫 번째 기록자 테스트회원', { exact: true }).waitFor();
    assert.equal(await otherMemberCard.locator('time').getAttribute('datetime'), '2026-11-27');

    await page.evaluate(async () => {
      const record = { game_id: '438442', user_id: '501', nickname: '테스트회원', group_name: '코티지보드 동호회' };
      const old = { ...record, id: 817, played_at: '2025-06-19' };
      const recent = Array.from({ length: 1005 }, (_, index) => ({ ...record, id: 900 + index, played_at: '2026-12-02' }));
      const result = await window.fetch('https://record-demo.invalid/rest/v1/game_play_records', {
        method: 'POST', body: JSON.stringify([old, ...recent]),
      });
      if (!result.ok) throw new Error('Could not add the older focus fixture');
      const comment = await window.fetch('https://record-demo.invalid/rest/v1/game_comments', {
        method: 'POST', body: JSON.stringify({
          game_key: '페야의늪', record_id: String(old.id), user_id: '603', nickname: '샘플 참여자',
          comment_text: '이전 달의 게임평입니다.',
        }),
      });
      if (!comment.ok) throw new Error('Could not add the review for the older play');
    });
    await page.goto(route);
    const recordPanel = page.locator('#prPanelRecords');
    await recordPanel.getByRole('switch', { name: '스크롤로 날짜 자동 펼치기' }).click();
    const olderMonth = recordPanel.locator('.pr-session--bydate').filter({ hasText: '2025년 6월' });
    await olderMonth.locator('.pr-session-toggle').click();
    const olderDate = olderMonth.locator('.pr-sub-session[data-date="2025-06-19"]');
    const dateToggle = olderDate.locator('.pr-sub-toggle');
    if ((await dateToggle.getAttribute('aria-expanded')) !== 'true') await dateToggle.click();
    await olderDate.getByText('이전 달의 게임평입니다.', { exact: true }).waitFor();
    assert.equal(await recordPanel.locator('.pr-rec-row[data-id="817"]').count(), 1);
    assert.equal(await recordPanel.locator('.pr-rec-row[data-id="1904"]').count(), 1);
    assert.equal(await page.evaluate(async () => (await window.CottageDB.getAllPlayRecordsForHub(50)).length), 50);
    await recordPanel.getByRole('button', { name: '모임별', exact: true }).click();
    await recordPanel.getByRole('button', { name: '모임별', exact: true, pressed: true }).waitFor();
    const recordedClub = recordPanel.locator('.pr-session:not(.pr-session--bydate)').filter({
      has: page.locator('.pr-session-date').filter({ hasText: /^코티지보드 동호회$/ }),
    });
    await recordedClub.locator('.pr-session-toggle').click();
    const olderClubMonth = recordedClub.locator('.pr-month-session').filter({
      has: page.getByText('2025년 6월', { exact: true }),
    });
    await olderClubMonth.locator('.pr-month-toggle').click();
    await olderClubMonth.locator('.pr-rec-row[data-id="817"]').waitFor();

    await page.goto(route + '?tab=records#record=817');
    const oldMonth = page.locator('#prPanelRecords .pr-session--bydate.is-open');
    await oldMonth.getByText('2025년 6월', { exact: true }).waitFor();
    await oldMonth.locator('.pr-sub-session.is-open[data-date="2025-06-19"] .is-record-target[data-id="817"]').waitFor();
    assert.equal(await page.locator('#prPanelRecords .pr-session--bydate.is-open').count(), 1);
    assert.equal(await oldMonth.locator('.pr-session-toggle').getAttribute('aria-expanded'), 'true');

    await verifyNavigation(context);
    await verifyMemberProfiles(context);
    await verifyRecommendationSheets(context);

    assert.deepEqual(blocked, []);
    console.log('PASS isolated mobile review, photo and meeting flows, including home iframe and personal records');
  } finally {
    await browser.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
