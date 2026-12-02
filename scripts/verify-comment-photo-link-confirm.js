// Run the real record pages against isolated REST and Storage fixtures.
// All non-fixture network requests are blocked by the browser context.
// Run from the repository with node scripts/verify-comment-photo-link-confirm.js.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const root = path.resolve(__dirname, '..');
const home = 'http://localhost/';
const hub = home + 'pages/game/game-reviews.html';
const profile = {user_id:'501',nickname:'테스트회원',real_name:'테스트회원'};
const user = {id:'501',nickname:profile.nickname};
const oldPhoto = '/test-record-photo.png';
const rows = [
  { id: 801, game_id:'438442', user_id:'600', nickname:'기록자', player_names:'기록자, 테스트회원',
    player_count:2, play_time_min:52, score_note:'91 / 87', group_name:'코티지보드 동호회',
    review_text:'기록자의 기존 게임평', photo_url:oldPhoto, played_at:'2026-11-28', created_at:'2026-11-28T13:00:00Z' },
  { id: 802, game_id:'438442', user_id:'601', nickname:'두 번째 기록자', player_names:'두 번째 기록자, 테스트회원',
    player_count:2, play_time_min:45, score_note:'80 / 75', group_name:'코티지보드 동호회',
    review_text:'두 번째 판 리뷰', photo_url:oldPhoto, played_at:'2026-11-28', created_at:'2026-11-28T15:00:00Z' },
  { id: 803, game_id:'438442', user_id:'602', nickname:'다른 사람', player_names:'다른 사람',
    player_count:1, review_text:null, photo_url:null, played_at:'2026-10-28', created_at:'2026-10-28T15:00:00Z' },
];
const comments = [
  {id:'review-1', game_key:'페야의늪', record_id:'801', user_id:'611', nickname:'참여자', comment_text:'다른 참여자가 먼저 남긴 게임평', created_at:'2026-11-29T10:00:00Z'},
  {id:'review-2', game_key:'페야의늪', record_id:null, user_id:'501', nickname:'테스트회원', comment_text:'예전에 따로 작성한 게임평', created_at:'2026-11-29T10:00:00Z'},
];
const uploads = [];
let forceConflict = false, rejectReview = false, photoPatches = 0;
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aF6sAAAAASUVORK5CYII=','base64');
const media = {'.js':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg'};
function filtered(table, url) {
  let result = table;
  for (const [field, filter] of url.searchParams) {
    if (filter.startsWith('eq.')) result = result.filter(row => String(row[field]) === filter.slice(3));
    if (filter.startsWith('neq.')) result = result.filter(row => String(row[field]) !== filter.slice(4));
    if (filter === 'is.null') result = result.filter(row => row[field] == null);
    if (filter.startsWith('in.(')) result = result.filter(row => filter.slice(4,-1).split(',').includes(String(row[field])));
  }
  if (url.searchParams.has('limit')) result = result.slice(0, Number(url.searchParams.get('limit')));
  return result;
}
async function routeEverything(route) {
  const request = route.request(), url = new URL(request.url()), method = request.method();
  if (url.hostname === 'localhost') {
    if (url.pathname === oldPhoto) return route.fulfill({ status:200,contentType:'image/png',body:png });
    let pathname = decodeURIComponent(url.pathname);
    if (pathname === '/') pathname = '/index.html';
    const file = path.resolve(root, '.' + pathname);
    if (file.startsWith(root + '/') && fs.existsSync(file) && fs.statSync(file).isFile()) {
      return route.fulfill({ status:200,contentType:media[path.extname(file)] || 'application/octet-stream',body:fs.readFileSync(file) });
    }
    return route.fulfill({status:404,body:''});
  }
  if (url.hostname === 'cdn.jsdelivr.net' && url.pathname.includes('@supabase/supabase-js'))
    return route.fulfill({ status:200,contentType:'text/javascript',body:fs.readFileSync(root+'/node_modules/@supabase/supabase-js/dist/umd/supabase.js') });
  if (url.hostname === 'cf.geekdo-images.com') return route.fulfill({status:200,contentType:'image/png',body:png});
  if (!url.hostname.endsWith('.supabase.co')) return route.abort();
  const headers = {'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*','content-type':'application/json','content-range':'0-0/1'};
  if (method === 'OPTIONS') return route.fulfill({status:204,headers});
  const send = (body,status=200)=>route.fulfill({status,headers,body:JSON.stringify(body)});
  if (url.pathname.includes('/storage/v1/object/public/')) return route.fulfill({status:200,contentType:'image/png',body:png});
  if (url.pathname.includes('/storage/v1/object/play-photos/')) {
    uploads.push(url.pathname);
    return send({ Key:url.pathname.split('/object/')[1] });
  }
  const name = url.pathname.split('/').at(-1);
  const table = name === 'game_play_records' ? rows : name === 'game_comments' ? comments : name === 'profiles'
    ? [profile, {user_id:'600',nickname:'기록자'},{user_id:'601',nickname:'두 번째 기록자'}] : [];
  if (method === 'HEAD') return route.fulfill({status:200,headers});
  if (method === 'GET') return send(filtered(table, url));
  if (method === 'POST' && name === 'game_comments') {
    if (rejectReview) return send({message:'fixture write failed'},500);
    const comment = {...request.postDataJSON(),id:'review-'+(comments.length+1),created_at:'2026-12-01T10:00:00Z'};
    comments.push(comment); return send([comment],201);
  }
  if (method === 'POST' && name === 'game_play_records') {
    const record = {...request.postDataJSON(),id:900+rows.length};
    rows.push(record); return send([record],201);
  }
  if (method === 'PATCH' && table.length) {
    const payload = request.postDataJSON();
    if (name === 'game_play_records' && Object.keys(payload).join(',') === 'photo_url') {
      photoPatches++;
      if (forceConflict) {
        forceConflict = false;
        rows[0].photo_url = JSON.stringify([oldPhoto, '/concurrent-photo.png']);
      }
    }
    const matched = filtered(table, url);
    matched.forEach(row => Object.assign(row,payload));
    return send(matched);
  }
  return send([]);
}
async function waitUntil(page, fn, arg) { await page.waitForFunction(fn,arg,{timeout:8000}); }
async function main() {
  const systemChromium = '/usr/bin/chromium';
  const executablePath = process.env.COTTAGE_CHROMIUM_PATH ||
    (fs.existsSync(systemChromium) ? systemChromium : undefined);
  const browser = await chromium.launch({ executablePath, headless: true });
  try {
    const context = await browser.newContext({viewport:{width:390,height:844}});
    await context.route('**/*', routeEverything);
    await context.addInitScript(value => localStorage.setItem('kakao_user', JSON.stringify(value)), user);
    const page = await context.newPage();
    page.setDefaultTimeout(8500);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('dialog', dialog => dialog.accept());
    await page.goto(hub+'?record=801#record=801',{waitUntil:'domcontentloaded'});
    const card = page.locator('.pr-focused-record');
    await card.waitFor();
    assert.equal(await card.locator('.pr-rec-row').count(),1);
    assert.match(await card.innerText(), /페야의늪[\s\S]*52분[\s\S]*91 \/ 87점[\s\S]*기록자의 기존 게임평[\s\S]*다른 참여자가 먼저 남긴 게임평[\s\S]*나도 게임평 쓰기/);
    assert.equal(await card.locator('textarea').count(),0);
    assert.equal(await card.locator('.pr-record-contributions').evaluate(el => el.querySelector('.pr-rec-photo').compareDocumentPosition(el.querySelector('.pr-rec-review')) & Node.DOCUMENT_POSITION_FOLLOWING),4);
    assert.equal(await card.locator('.pr-record-contributions').evaluate(el => el.scrollWidth <= el.clientWidth + 2),true);
    const originalCount = rows.length;
    await card.getByRole('button',{name:/나도 게임평 쓰기/}).click();
    await card.getByRole('textbox',{name:'게임평',exact:true}).fill('테스트 게임평 "유지"');
    rejectReview = true;
    await card.getByRole('button',{name:'이 기록에 저장'}).click();
    await card.getByRole('status').filter({hasText:'다시 시도'}).waitFor();
    assert.equal(await card.getByRole('textbox',{name:'게임평',exact:true}).inputValue(),'테스트 게임평 "유지"');
    rejectReview = false;
    await card.getByRole('button',{name:'이 기록에 저장'}).click();
    await card.getByText('테스트 게임평 "유지"').waitFor();
    assert.equal(comments.at(-1).record_id,'801');
    assert.equal(rows.length,originalCount);
    await card.getByRole('button',{name:'내 게임평 수정'}).click();
    assert.equal(await card.getByRole('textbox',{name:'게임평',exact:true}).inputValue(),'테스트 게임평 "유지"');
    await card.getByRole('button',{name:'취소'}).click();
    assert.equal(await card.getByRole('button',{name:'📷 사진 추가'}).isVisible(),false);
    await card.locator('.pr-rec-row .pr-rec-more-btn').click();
    await card.getByRole('button',{name:'📷 사진 추가'}).click();
    await waitUntil(page,()=>document.querySelector('#sheetPhotoPlaySelect')?.value==='801');
    assert.match(await page.locator('#sheetPhotoPlaySelect option:checked').innerText(),/기록자님 기록/);
    await page.locator('#sheetPhotoModalInput').setInputFiles({name:'photo.png',mimeType:'image/png',buffer:png});
    await page.locator('#sheetPhotoModalGrid img').waitFor();
    forceConflict = true;
    await page.getByRole('button',{name:'이 기록에 사진 추가'}).click();
    await page.locator('#sheetPhotoModal').waitFor({state:'hidden'});
    assert.equal(photoPatches,2);
    assert.equal(JSON.parse(rows[0].photo_url).length,3);
    assert.ok(rows[0].photo_url.includes('concurrent-photo.png'));
    assert.equal(rows.length,originalCount);
    assert.equal(uploads.length,1);
    console.log('PASS mobile exact record, full reading order, review failure/retry/edit action, photo menu and concurrent merge');
    await page.goto(hub+'#record=802',{waitUntil:'domcontentloaded'});
    await page.locator('.pr-focused-record').getByText('두 번째 판 리뷰').waitFor();
    assert.equal(await page.getByText('기록자의 기존 게임평').count(),0);
    await page.goto(hub+'?record=9999',{waitUntil:'domcontentloaded'});
    await page.getByText('해당 플레이 기록을 찾을 수 없어요.').waitFor();
    console.log('PASS second round on same date, hash fallback, deleted-record state');
    await page.goto(hub+'?tab=input',{waitUntil:'domcontentloaded'});
    await page.locator('#prGroupCheck').waitFor();
    assert.equal(await page.locator('#prGroupCheck').isChecked(),true);
    assert.equal(await page.locator('#prGroup').isVisible(),true);
    await page.locator('#prGroupCheck').uncheck();
    assert.equal(await page.locator('#prGroup').isVisible(),false);
    await page.locator('#prGroupCheck').check();
    const groupButton = page.getByRole('button',{name:'모임 선택',exact:true});
    await groupButton.click();
    await page.locator('#prGroupChoices').getByRole('button',{name:'코티지보드 동호회'}).click();
    assert.equal(await page.locator('#prGroup').inputValue(),'코티지보드 동호회');
    assert.equal(await page.locator('#prGroupChoices').isVisible(),false);
    await page.locator('.pr-game-name').fill('페야의늪');
    await page.locator('#prGroup').fill('테스트 모임');
    await page.locator('#prSaveBtn').click();
    await waitUntil(page,()=>document.querySelector('[data-tab="records"]').classList.contains('is-active'));
    assert.equal(rows.at(-1).group_name,'테스트 모임');
    console.log('PASS hub meeting default, personal switch, and meeting save');
    await page.goto(home,{waitUntil:'domcontentloaded'});
    const mobileRecent = page.locator('#recentPlayBody');
    await mobileRecent.locator('.rp-rich-card').nth(1).waitFor();
    const secondId = await mobileRecent.locator('.rp-rich-card').nth(1).locator('.pr-rec-row').getAttribute('data-id');
    await mobileRecent.evaluate(el => {
      const [first, second] = el.children;
      el.scrollTo({ left: second.offsetLeft - first.offsetLeft, behavior:'instant' });
    });
    const second = mobileRecent.locator(`.pr-rec-row[data-id="${secondId}"]`);
    await second.locator('.record-review-open').click();
    await second.getByRole('textbox',{name:'게임평',exact:true}).fill('홈 카드에서 저장한 게임평');
    await second.getByRole('button',{name:'이 기록에 저장'}).click();
    await second.locator('.pr-rec-review').filter({ hasText: '홈 카드에서 저장한 게임평' }).waitFor();
    assert.ok(await mobileRecent.evaluate(el => el.scrollLeft > 0));
    console.log('PASS home review save preserves the visible carousel card');
    await page.setViewportSize({width:1280,height:900});
    await page.goto(home,{waitUntil:'domcontentloaded'});
    const recent = page.locator('#recentPlayBody');
    await recent.locator('.pr-rec-row[data-id="801"]').waitFor();
    const preview = recent.locator('.pr-rec-row[data-id="801"]');
    assert.match(await preview.getByRole('link',{name:/페야의늪 플레이 기록 보기/}).getAttribute('href'),/record=801/);
    assert.equal(await preview.getByRole('button',{name:/사진 추가/}).count(),0);
    assert.match(await preview.innerText(),/(테스트 게임평 "유지"|홈 카드에서 저장한 게임평)[\s\S]*내 게임평 수정/);
    await preview.locator('.pr-rec-thumb').click();
    const gameSheet = page.locator('#gameSheet');
    await gameSheet.locator('.sheet-my-record-item').first().waitFor();
    assert.ok(await gameSheet.locator('.sheet-my-record-item .record-review-open').count() >= 2);
    assert.equal(await gameSheet.locator('.sheet-my-record-item .pr-rec-review').count(), 0);
    await gameSheet.locator('.sheet-played-btn').click();
    await page.locator('#sheetPlayModal').waitFor();
    assert.equal(await page.locator('#sheetPlayModalGroupCheck').isChecked(),true);
    assert.equal(await page.locator('#sheetPlayModalGroupName').isVisible(),true);
    await page.locator('#sheetPlayGroupButton').click();
    await page.locator('#sheetPlayGroupNameList').getByRole('button',{name:'코티지보드 동호회'}).click();
    assert.equal(await page.locator('#sheetPlayModalGroupName').inputValue(),'코티지보드 동호회');
    await page.locator('#sheetPlayModalGroupCheck').uncheck();
    assert.equal(await page.locator('#sheetPlayModalGroupName').isVisible(),false);
    await page.evaluate(()=>window.onClosePlayModal());
    await gameSheet.locator('#sheetPhotosArea-페야의늪').waitFor();
    await gameSheet.locator('[onclick="onOpenPhotoInput(this)"]').first().click();
    await waitUntil(page,()=>document.querySelector('#sheetPhotoPlaySelect')?.options.length >= 3);
    assert.equal(await page.locator('#sheetPhotoPlaySelect').inputValue(),'');
    assert.equal(await page.locator('#sheetPhotoFileArea').isVisible(),false);
    const photoTarget = page.locator('#sheetPhotoPlaySelectButton');
    await photoTarget.click();
    const photoChoices = page.locator('#sheetPhotoPlaySelectOptions');
    assert.equal(await photoTarget.getAttribute('aria-expanded'),'true');
    assert.ok((await photoChoices.boundingBox()).y >= ((await photoTarget.boundingBox()).y + (await photoTarget.boundingBox()).height) - 1);
    await photoChoices.getByRole('button',{name:/두 번째 기록자님 기록/}).click();
    assert.equal(await photoChoices.isVisible(),false);
    assert.equal(await page.locator('#sheetPhotoPlaySelect').inputValue(),'802');
    assert.equal(await page.locator('#sheetPhotoFileArea').isVisible(),true);
    console.log('PASS desktop home preview and game history, meeting default and multiple-photo target choice');
    await page.evaluate(()=>window.onClosePhotoModal());
    const detached = gameSheet.locator('.sheet-comment-item').filter({hasText:'예전에 따로 작성한 게임평'});
    const attachButton = detached.getByRole('button',{name:'플레이 기록에 추가'});
    if (!await attachButton.isVisible()) await gameSheet.locator('[id^="sheetCommentsList-"] .sheet-list-more-btn').click();
    await attachButton.click();
    await waitUntil(page,()=>document.querySelector('#sheetCommentPlaySelect')?.options.length >= 3);
    const reviewForm = page.locator('#sheetCommentModal');
    assert.equal(await reviewForm.getByRole('button',{name:'이 기록에 추가'}).isDisabled(),true);
    await reviewForm.locator('#sheetCommentPlaySelectButton').click();
    await reviewForm.locator('#sheetCommentPlaySelectOptions').getByRole('button',{name:/두 번째 기록자님 기록/}).click();
    assert.equal(await reviewForm.locator('select').inputValue(),'802');
    await reviewForm.getByRole('button',{name:'이 기록에 추가'}).click();
    await reviewForm.waitFor({state:'hidden'});
    assert.equal(comments.find(comment=>comment.id==='review-2').record_id,'802');
    assert.equal(comments.filter(comment=>comment.comment_text==='예전에 따로 작성한 게임평').length,1);
    console.log('PASS attaching an existing review preserves its original ID without duplicate rows');
    await page.evaluate(()=>window.closeGameSheet());
    await page.evaluate(()=>window.openProfilePanel('notif'));
    const tagGroup = page.locator('.notif-record-list');
    await tagGroup.locator('summary').click();
    assert.equal(await tagGroup.locator('a').count(),2);
    await tagGroup.locator('a[href*="record=802"]').click();
    await page.locator('.pr-focused-record').getByText('두 번째 판 리뷰').waitFor();
    assert.equal(await page.locator('.pr-focused-record textarea').count(),0);
    console.log('PASS actual grouped notification action leads to the exact full record without opening the editor');
    assert.deepEqual(errors, []);
    console.log('PASS no unhandled page errors');
  } finally {await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
