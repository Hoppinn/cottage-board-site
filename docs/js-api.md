# JS API 레퍼런스 — 코티지보드

최종 갱신: 2026-10-23 (닉네임 변경 단일 경로 `updateNickname`, `getMeetingVotes` 현재 닉네임 표시, `upsertProfile` 닉네임 비덮어쓰기) / 2026-09-10 (플레이기록 stable author display·non-null participant 입력 보강 계약, canonical functional-surface ancestor request 계약 명시) / 2026-08-31 (028 프로필 보드 API 4종·프로필 보드 UI/진입 계약·날짜별 `hard_game_learning_ok` 반영) / 2026-08-30 (`getMeetingVotes`/`upsertMeetingVote`에 027 기타 게임 유형의 안정 코드·표시 문구 분리 계약 반영) / 2026-08-29 (`normalizeMemberIntroTimes`/`formatMemberIntroTimes` 추가, `submitMemberIntro`의 30분 슬롯·커스텀 유형 계약 반영)

---

## window.CottageModalStack (header.js)

`modalStack=1` embed iframe에서만 의미가 있는 center-modal frame client다. 독립 URL과 일반 embed에서는 `request()`/`pop()`이 `false`를 반환해 기존 local modal 동작을 유지한다.

| 함수 | 계약 |
|---|---|
| `state()` | `{ enabled, frame: 'root'|'child', kind, presentation: 'overlay'|'drilldown', geometry: 'standard'|'compact', query, hash }`를 반환한다. presentation과 geometry는 Host가 child URL에 전달한 navigation semantics와 shell variant다. |
| `request(kind, payload, { presentation }?)` | 현재 frame을 유지한 채 parent Modal Stack Host에 push를 요청한다. `presentation`은 기본 `overlay`(우상단 ×를 쓰는 별도 center modal)이며, `drilldown`만 좌상단 ←로 이전 frame에 복귀한다. host 밖과 canonical-local surface kind(`game-info`, `game-record`, `game-location`, `game-rule`, `profile`, `meeting`)에서는 `false`를 반환해 호출자의 기존 local renderer를 사용한다. |
| `pop()` | child frame에서만 parent에 최상단 한 장의 pop을 요청한다. active canonical local surface가 있으면 `false`를 반환해 그 surface의 local close가 우선한다. |
| `prepareFunctionalSurface(surface)` | registered canonical local surface가 표시 직전에 호출한다. direct parent에게 `prepare`를 보내 geometry/context ready 응답 뒤 첫 paint를 보이게 한다. |
| `runLocal(fn)` | Host child bootstrap이 기존 open 함수를 최초 한 번 local 실행해야 할 때만 사용한다. bootstrap 중 push 재귀를 막는다. canonical-local surface는 별도 Host bootstrap 없이 기존 호출자가 바로 연다. |

## window.CottageModalStackHost (modal-stack-host.js)

parent root modal이 `create({ container, rootFrame, rootShell, isOpen })`으로 만드는 공통 frame host다. `push(kind,payload,presentation)`와 `pop()`은 공개 소비자용이 아니라 host lifecycle용이며, message source가 top iframe과 일치할 때만 처리한다. route registry는 `geometry` metadata를 함께 갖고, `push()`는 child URL에 `stackPresentation`/`stackGeometry`를 전달하고 Host shell에 ownership marker를 붙인다. current child route is `recommend-all` only. 게임정보/기록/위치/안내, 내 보드/읽기 전용 프로필, 모임 조율은 Host route가 아니라 이미 열린 document의 registered canonical local surface flow다.

## window.CottageFunctionalSurface (header.js)

| 함수 | 계약 |
|---|---|
| `requestAncestor(surface, payload)` | 현재 document의 canonical local surface가 이미 로드된 ancestor document의 같은 renderer에 presentation만 요청한다. 기존 `modalStack=1` Host context는 호환 branch를 유지한다. 일반 iframe은 `embed=1`만으로 요청하지 못하며, immediate parent가 해당 `data-ui-functional-surface-capabilities`를 명시하고 `data-ui-presentation-layer-owner`와 실제 canonical renderer discovery를 모두 제공할 때만 요청한다. 조건이 없거나 parent가 접근 불가하면 `false`를 반환해 caller의 local fallback을 유지한다. 이 API는 ancestor renderer가 있는 surface용이며, iframe 내부 renderer를 parent로 승격하는 일반 portal API가 아니다. |

## window.CottageDB (supabase-client.js)

### Stable identity, public nickname, and historical participant contract

- **Identity SSOT is stable `user_id`.** Profile boards, statistics, codex, achievements, participation counts, and member links use that ID to identify a person; nickname strings must not become a substitute identity.
- **Public member display-name SSOT is `member_intros.nickname`.** In member-card and read-only profile contexts, this is the canonical public nickname for that `user_id`, even if `profiles.nickname` or `profiles.real_name` differs. The member card passes both the stable ID and this public nickname into the profile flow; the read-only panel fixes its title/display name from that same public value while querying data by ID.
- Historical `player_names` tokens can lack an ID, so the participant resolver recognizes only exact `normalizeNick` keys for `profiles.nickname`, a unique `profiles.real_name`, and `member_intros.nickname`. It never uses partial-substring matching; an alias key shared by multiple IDs is not auto-linked; and an alias never replaces a stable ID that already exists.
- ILIKE with `%` between normalized characters is candidate collection only. Parse candidate `player_names` back into comma tokens and apply the exact, unique identity check before display, count, or aggregation; never count a broad candidate result itself.
- The resolver runs at link/display/aggregation time. Do not destructively rewrite `player_names`, author text, meeting rows, or other historical source strings to "clean up" identity.
- Historical participant resolution does not redefine meeting attendance or write a membership relation; stable-ID meeting data keeps its own meaning.
- Audit and verification tools must follow the same contract: confirm the Supabase environment, join `profiles` and `member_intros` by `user_id`, and output public nickname, profile nickname, and real name separately. A profiles-only audit that contradicts runtime is evidence to investigate, not a fact to overwrite runtime with.
- `window.buildPlayPeopleHtml(record, { esc })` shows the stable author first in 게임정보, 기록 더보기, and 홈 요약 미리보기. Display one token per spelling after removing whitespace, keeping the author's spelling or the first listed spelling. Preserve stored names. The author gets micro identity directly, while other names link through the existing exact and unique resolver. Home passes `interactiveNames` to render linked names as buttons, so their press feedback stays within the name.
- `window.formatPlayScore(raw)` is the Play Record Display Family score formatter for 플레이기록 게시판·홈 최근 플레이·게임정보의 플레이기록·게임별 기록페이지. Empty input returns `''`; a numeric score sequence normalizes to ` / ` separators and one final `점`; a nonnumeric-ending free string stays unchanged. It preserves the former 게시판 끝단위 rule rather than rewriting arbitrary text.

### ⚠️ 에러 처리 규약 (2026-07-17 신설 — 신규 DB 함수 작성 시 필독)

**supabase-js는 쿼리가 실패해도 예외를 던지지 않는다.** `{ data: null, error }`를 반환할 뿐이다(실측 확인: 없는 컬럼/없는 테이블 조회 시 예외 0, `error.message`에 사유). 결과적으로:

```js
// ❌ 사각지대 — 컬럼 오타·RLS 차단·테이블 없음이 전부 "데이터 없음"으로 둔갑
const { data } = await db.from('profiles').select('bio');
return data || [];          // → [] 반환, try/catch도 console.error도 안 울림

// ✅ error를 받아서 확인해야 함
const { data, error } = await db.from('profiles').select('bio');
if (error) console.error('[getAllBioTagSuggestions]', error);
return data || [];
```

- `try/catch` + `console.error`는 **네트워크 장애·JS 예외만** 잡는다. 쿼리 오류는 못 잡는다.
- **가장 흔한 실패(컬럼 오타·RLS·테이블 없음)가 정확히 쿼리 오류**라 이 구분이 결정적이다.
- 반환 계약(실패 시 `[]`/`null` fallback)은 **유지**한다 — 호출부가 빈 배열을 전제로 렌더 중이라 에러를 던지게 바꾸면 UI가 깨진다. 바꾸는 건 로그(관측)이지 동작이 아니다.
- **현황(2026-07-17)**: `supabase-client.js`의 `await` **구조분해** 104곳은 전부 error를 받아 로그한다(2단계에서 59곳 추가). 신규 DB 함수도 이 규약을 지킬 것.
  - 🔴 **단 "구조분해 104곳 = 전부"가 아니다 (2026-07-17 R10b에서 정정)**: **`const [aRes, bRes] = await Promise.all([...])` 후 `aRes.data`만 읽는 형태**는 구조분해가 아니라서 2단계 대상에서 통째로 빠졌다. 이 자리들은 `.error`를 아무도 안 봐 **쿼리 오류가 여전히 조용히 빈 값**이 된다. 실측(`Res.error` grep = **0건**): `getMyStats`·`getMyNotifications`·`getVisitorStats` 등 **~16곳**. `getMeetingProfile`(2곳)만 R10b가 선처리(507f2e9). → PROJECT_STATE §3 「감지기 갭 — Promise.all + 비구조분해」.
  - ⚠️ **그래서 점검은 `} = await`로도 부족하다** — **`.data`/`.count` 참조 전수**로 세야 한다. "위반 N곳" 숫자가 좁은 grep 때문에 틀린 게 이번이 **세 번째**다(1단계 40곳 오집계 → 2단계 `{count}`·별칭형 누락 → R10b `Promise.all` 계열 누락).
  - ⚠️ **대상은 `{ data }`만이 아니다**: 2단계 실측에서 `{ data }` 39곳 외에 **`{ count }` 7곳**(getUserPlayCount·getUserRatingCount 등 카운트 함수 전부)과 **별칭형 `{ data: existing/rows/product… }` 13곳**이 같은 사각지대였다. 이전 기재 "40곳"은 `const { data } = await db.`만 센 좁은 grep 결과였음.
  - **이름 충돌 주의**: 같은 블록에 이미 `const { error }`가 있거나 한 함수에서 두 번 조회하면 `error`를 그대로 추가하면 **재선언 SyntaxError**다. 파일 관용대로 `error: <이름>Err` 별칭을 쓴다(현재 10곳: `rowsErr`·`profsErr`·`existErr`·`productErr` 등).
  - **로그 여부의 기준은 "고칠 게 있는가"** — 조용한 실패(화재를 못 봄)와 정상 경로 로그(가짜 경보가 진짜를 가림)는 **같은 원칙의 양쪽 위반**이다. `getUserPhotoCount`의 안쪽 `JSON.parse` catch처럼 실패가 정상 분기인 곳엔 로그 대신 주석을 단다(1단계가 기계적으로 붙여 실제로 가짜 에러 발생). 상세는 현재 사용하는 작업 규칙 파일([AGENTS.md](../AGENTS.md) 또는 [CLAUDE.md](../CLAUDE.md))의 DB 오류 처리 규칙.
  - **쓰기 경로(2026-07-18 4단계 종결)**: insert/update/delete/upsert도 전수 확인 완료. 대부분 `return {error}`로 호출부에 전파(record/comment/pref/meeting 계열)라 이 계층에선 갭 없음. 갭은 **추적성 write**(trackView·trackEvent·anon_sessions·page_sessions fire-and-forget)·**toggle**(like/curious가 SELECT 에러만 로그하고 쓰기 에러 삼킴)·**업적/교환권 지급 family**에 있었고 전부 로그 추가로 닫음(커밋 c5b5f68 외). ⚠️ 업적/교환권 **지급 함수는 UNIQUE 위반(이미 달성/중복 지급 방어)이 정상 경로**라 `if (error.code !== '23505') console.error(...)`로 진짜 실패만 로그 — 여기에 무조건 로그를 달면 정상 중복마다 가짜 경보(늑대소년). `23505`는 파일 관용 상수(`addMeetingVoteGame`도 사용).

| 함수 | 용도 |
|------|------|
| `trackView(gameId)` | 게임 조회수 기록 |
| `trackPageView(page, referrer = null, extra = {})` | 페이지 뷰 기록 (하루 1회). referrer: utm_source 또는 외부 hostname — page_views.referrer에 저장. extra: `{is_bot, user_id}` 등 추가 컬럼 병합. 143차-190부터 기본 payload에 `session_key: getSessionKey()`를 포함(extra로 session_key 전달 시 override). localhost/127.0.0.1 및 관리자(OWNER_KAKAO_ID)는 자동 제외 |
| `trackEvent(eventType, opts = {})` | 이벤트 기록 — page_events 테이블 insert. localhost/127.0.0.1 및 관리자 자동 제외, referrer는 `cottage_orig_src_{date}`에서 자동 읽음. session_key(getSessionKey())/user_id(_sessionUserId)도 함께 저장(143차-160). opts: `{ game_id? }` |
| `getGameRating(gameId)` | 별점 평균+건수 조회 |
| `submitRating(gameId, rating)` | 별점 제출 |
| `getMyRating(gameId)` | 내 별점 (localStorage) |
| `getPopularGames(limit)` | 인기 게임 (RPC) |
| `getAllGameRatings()` | 전체 게임 별점 요약 (RPC) |
| `uploadPlayPhoto(file, userId)` | 사진 Storage 업로드 |
| `getGameOverride(gameKey)` | `game_overrides`(019+020+021) 단건 조회 — 게임정리 사진 URL 배열 + 룰설명(레거시) + 룰 섹션(jsonb) + 에러로그. 없으면 `null` |
| `upsertGameOverride(gameKey, {organizerPhotoUrls, ruleNote, errorNote, ruleSections})` | 게임정리·룰설명·에러로그·룰 섹션 저장(관리자 전용 UI에서만 호출, DB 레벨 게이트 없음). `ruleSections`는 `{goal,setup,play,end}` 중 값 있는 키만 저장(빈 키는 null로 접힘) — `requests-admin.html` 「게임 관리」 저장 버튼 하나가 4칸을 항상 같이 보내는 단일 폼이라 부분 갱신 경합 없음 |
| `uploadOrganizerPhoto(file, gameKey)` | 게임정리 사진 Storage 업로드(`organizer-photos` 버킷), `uploadPlayPhoto`와 동일 구조 |
| `recordGamePlay(...)` | 플레이 기록 저장. `player_names`가 입력된 경우에만 작성자의 당시 `nickname`이 exact token으로 없으면 끝에 보강한다. `null`은 참가자 없음이 아니라 이름 상세 미입력이며 그대로 저장한다. |
| `deleteGamePlay(id)` | 플레이 기록 삭제 |
| `updateGamePlay(id, fields)` | 플레이 기록 수정. **진짜 부분 갱신**이다 — `fields`에 안 넘긴 키는 안 건드린다. `{ photo_url }`만 넘기면 photo_url만 바뀐다(2026-07-31 수정 — 그 전엔 `group_name`/`played_at`을 안 넘겨도 항상 포함시켜 `null`로 덮어써서, 사진·후기만 추가하는 8곳 호출부가 매번 모임명·날짜를 지웠다). `player_names`를 포함한 전체 수정만 작성자의 당시 nickname exact token 누락을 보강하며 `null`은 유지한다. 성공 시 `record`/`play`/`balance` 업적 재체크(2026-07-15 추가 — 신규 등록만 체크하고 수정은 안 해서 사진 후추가 등으로 임계값을 채워도 다음 신규 등록 전까지 지급 안 되던 버그 수정) |
| `appendPlayRecordPhotos(id, uploadedUrls)` | 동일 기록 ID의 `photo_url`에 새 URL만 덧붙인다. 기존 사진 순서와 단일 문자열·JSON 배열 형식을 유지한다. 저장 사이 목록이 바뀌면 최신 사진 목록을 읽어 재시도한다. 성공 시 기록 변경 알림을 보낸다. |
| `getGamePlayRecords(gameId, limit)` | 게임 플레이 기록 조회. 게임 ID 하나 또는 배열을 받는다. 기본 30건을 입력 시각 내림차순으로 반환한다. `null`을 넘기면 기록 ID 기준으로 페이지를 나눠 전체 판을 조회하고, 조회 실패는 호출부에 전달한다. 각 행에 `game_id`를 포함한다. |
| `getGroupNames()` | 그룹명 목록 조회 |
| `getPlayerNames()` | 참여자 이름 목록 조회 (조합+개별) |
| `getAllPlayRecordsForHistory(limit, groupName)` | `groupName`을 주면 DB에서 해당 모임을 먼저 고른다. 기본 호출은 등록일 최신순 500건이다. 모임 기록 & 사진은 `null`과 동호회 이름을 전달해 해당 모임 전체를 조회한다. 전 기간 조회의 오류는 화면에서 처리한다. |
| `getAllPlayRecordsForHub(limit)` | 기본 200건을 조회한다. 기록 보기는 `null`로 기록 ID 기준 전체를 최대 500건씩 나눠 조회하며 실패는 호출부에 전달한다. 두 방식 모두 `playRecordSortDate` 내림차순으로 반환한다. |
| `getPlayRecordById(id)` | 플레이 기록 ID 한 건의 허브용 필드를 조회한다. 조회 결과가 없으면 `null`, 조회 실패는 오류를 전달한다. |
| `playRecordSortDate(rec)` | 기록의 정렬·표시 기준 날짜 = `played_at ?? created_at의 날짜부분`. 🚨 **플레이기록을 날짜순으로 다룰 땐 반드시 이걸 쓴다** — `played_at`은 NULL일 수 있고(2026-07-21 실측 70행 중 8건), Postgres는 `DESC`에서 NULL을 **맨 앞**에 둔다. 각자 폴백을 재구현하면 화면마다 다른 「최신」이 나온다 |
| `getGamePlayCount(gameId)` | 게임 플레이 건수. `gameId` 배열 지원 |
| `getPlayHighlights(gameId)` | 플레이 하이라이트. `gameId` 배열 지원 |
| `getPlayReviewsByGame(gameId, limit)` | game_play_records에서 review_text IS NOT NULL인 기록. `gameId` 배열 지원 |
| `getGameComments(gameKey)` | 게임 코멘트 조회. select에 `record_id` 포함(014) |
| `getRecordComments(recordIds, { userId }?)` | 판 ID를 100개씩 나눠 연결 게임평을 조회한다. `userId`를 주면 해당 회원이 이미 게임평을 쓴 판 ID만 조회하며 실패는 호출부에 전달한다. |
| `insertComment(gameKey, text, nickname, userId, recordId?)` | 코멘트 등록. `recordId` 있으면(⋯메뉴로 특정 기록에 게임평 첨부, 014) `game_comments.record_id`에 저장 → 그 기록 아래 표시. 연결 게임평 등록 성공 시 `cottage-record-changed`를 보내 홈 최근 플레이도 즉시 다시 고른다 |
| `deleteComment(id)` | 코멘트 삭제. 삭제 행의 `record_id`를 반환받아 연결 게임평이면 `cottage-record-changed` 전파 |
| `updateComment(id, text)` | 코멘트 수정. 수정 행의 `record_id`를 반환받아 연결 게임평이면 `cottage-record-changed` 전파 |
| `getGameLikeCount(gameId)` | 따봉 수 조회 |
| `toggleGameLike(gameId, userId)` | 따봉 토글 |
| `hasUserLiked(gameId, userId)` | 따봉 여부 확인 |
| `getGameCuriousCount(gameId)` | 궁금해요 수 조회 |
| `toggleGameCurious(gameId, userId)` | 궁금해요 토글 → `{ curious: true/false }` |
| `hasUserCurious(gameId, userId)` | 궁금해요 여부 확인 |
| `getVisitorStats()` | 방문자 통계 |
| `startSession(userId)` | 체류 세션 시작. page_sessions.referrer = URL의 `utm_source` 우선, 없으면 `document.referrer` hostname |
| `upsertProfile(userId, nickname, realName, visitCount)` | 프로필 upsert + 방문 카운트 + 시간 반영. **이미 저장된 `nickname`은 덮지 않는다**(2026-10-23) — 넘어오는 값은 그 기기의 localStorage라 다른 기기에서 바꾼 새 닉네임보다 오래됐을 수 있다. 닉네임이 비어 있는 신규 행에만 쓴다. **신규 판정은 조회 결과가 아니라 행 생성 결과로 한다**(2026-12-11) — 조회가 빈 결과면 `ignoreDuplicates` insert를 먼저 보내 실제로 행이 만들어졌을 때만 `first_source`를 싣고 `signup_complete`를 보낸다. 기존 회원의 조회가 비어 돌아오면 닉네임·본명을 싣지 않는다. **기본 2왕복이다** — ①upsert(닉네임 보호·`real_name`·`photo_url`·`first_source`, SELECT가 필요해 RPC로 못 옮김) ②`increment_profile_counters` RPC로 숫자 카운터 증가(012, #22). ⚠️ **`visitCount` 인자는 이제 플래그로만 쓴다** — `undefined`면 방문을 올리지 않고, 값을 줘도 그 숫자는 무시된다(실제 증가는 DB에서 원자적으로 `+1`). 예전엔 SELECT 실패 시 이 값을 fallback으로 썼으나 RPC가 DB 기준으로 올리므로 불필요해졌다. 업적 `visit` 축에 넘기는 카운트도 RPC 반환값에서 온다 |
| `getAllProfiles()` | 전체 프로필. 어드민 회원목록 + **identity 별칭→user_id 해석**(game-reviews 허브 `_profileNickMap`·index-page 홈 최근 플레이 참여자 이름 클릭). profiles 행에 같은 `user_id`의 `member_intros.nickname`을 `public_nickname`으로 보강한다. 참여자 링크는 `nickname`·`real_name`·`public_nickname`의 `normalizeNick` 키를 함께 쓰되, 키가 서로 다른 user_id에 중복되면 연결하지 않는다. ⚠️ 반환 행의 kakao 키는 **`user_id`**(profiles엔 `id` 컬럼 없음) |
| `checkNicknameAvailable(nickname, userId)` | 닉네임 중복 확인. `profiles.nickname`과 `member_intros.nickname` 둘 다에서 다른 회원과 겹치는지 본다 |
| `updateNickname(userId, nickname)` | **닉네임 변경의 유일한 경로**(헤더 「닉네임 변경」·자기소개 저장). `profiles.nickname`과 `member_intros.nickname`을 함께 바꾼다 → `{success}` / `{error}`. 중복 확인은 호출부가 먼저 한다. 로컬 반영은 `window.applyLocalNickname(user, nickname)`(kakao-auth.js) |
| `getPageAnalytics()` | 페이지 분석 (어드민용) — 전체 `page_sessions` 90일(≤2만행) |
| `getUserPageSessions(userId, daysBack=90)` | **한 회원**의 `page_sessions` 필터 조회 (P4 보드 오너 섹션). `page`는 **정규화 전 원문** → 소비처가 `MemberAnalytics.normalizePageKey`로 접는다(#14). 전원치를 보드마다 받는 낭비 회피 |
| `getUserEvents(userId, daysBack=90)` | **한 회원**의 `page_events` 필터 조회 (P4). `[{event_type, created_at, user_id, session_key}]` |
| `getProfileUsage(userId)` | **한 회원**의 이용 누적 `{visit_count, total_minutes, today_seconds, today_date, last_seen_at, first_seen_at}` (P4 「이용 요약」 — 누적·방문은 R3대로 profiles가 정본). `total_minutes`는 **legacy DB 이름이고 실제 저장 단위는 seconds**이므로, 소비처는 읽은 직후 `totalUsageSeconds` 같은 초 단위 변수로 매핑한다. `getAllProfiles(*, 전원)`을 안 부른다 |
| `getEventCounts(eventTypes[], daysBack=7)` | page_events에서 지정 이벤트 타입들의 최근 N일 로우 반환 **`[{event_type, created_at, user_id, session_key}]`**. admin/localhost 제외 없음(쿼리 전용). 소비처: `index-page.js`(히어로 통계 — `event_type`/`created_at`만 읽음)·`requests-admin.html`(요약 계열 카드 + 이벤트 퍼널) |
| ↳ **식별자 2개 추가 (2026-07-19)** | "몇 건"뿐 아니라 **"몇 명"**을 세기 위함 — 한 사람이 여러 번 누르므로 건수만으론 과대평가된다(실측: 홈 모임 날짜칩 **443회 = 38명**, 평균 11.7회). 사람 식별은 **`user_id \|\| session_key`** 순, 둘 다 없는 행(전체의 3%)은 명 집계에서 제외. **가산적 변경이라 기존 소비처 무영향**. ⚠️ `session_key`는 **2026-07부터 100%**, 그 이전(06월)은 **8%**뿐이라 오래된 구간의 명 집계는 과소집계됨(건수는 무관) |
| `getPageViewCounts(page, daysBack=7)` | page_views에서 특정 page의 최근 N일 로우 반환 `[{created_at}]`. ⚠️ **2026-07-19 기준 소비처 0건** — 관리자 퍼널의 "메인 방문" 단계용으로 만들었으나 그 단계를 그리는 코드가 없어 결과를 아무도 읽지 않았고, 헛도는 왕복이라 호출을 제거했다([PLAN_funnel_analytics.md](PLAN_funnel_analytics.md) 정정 참조). 함수 자체는 보존 |
| `getMyStats(userId, nickname)` | 내 활동 통계. `plays`는 작성·태그 기록을 플레이 날짜 최신순으로 합치며 `player_count`, `player_names`, `play_time_min`을 포함한다. `comments`의 `played_at`은 연결된 판의 플레이 날짜이고 판 정보가 없으면 `null`이다. `meetingByRecordId`는 실제 모임 정보를 기록 ID로 조회하는 맵이며, 연결 정보가 없거나 036 마이그레이션 전이면 빈 맵이다. |
| `getMyNotifications(userId, nickname, notifSeenAt, newGameSeenAt)` | 최근 알림 목록 반환. ①태그된 기록(최근20, 묶음별 `records: [{id, gameId, nickname, playerNames}]` 포함) ②궁금해요 게임 코멘트(최근20) ③구매완료(최근10) ④new_game(newGameSeenAt 이후 추가된 게임) ④-b game_announce(게임 관리 GUI 공지, 로그인 회원 전체, 최근10 — `{type:'game_announce', key:'game_announce:<id>', kind:'new'\|'arrived', gameNames, locationLabel, date, isNew}`, `isNew`는 new_game과 같은 지평선, 035) ⑤new_intro(타인 소개글, 로그인 회원 전체 수신, `{type:'new_intro', count, names, firstUserId, date, isNew}`) ⑥snack_done(내 간식·음료 요청 처리완료, 최근10 — `snack_requests.is_done`/`done_at`, 요청자 본인 전용, 015) ⑦new_member(신규 회원가입, 로그인 회원 전체 수신, `{type:'new_member', count, names, userIds, date, isNew}` — 2026-07-30. 새 테이블 없이 `page_events`의 `signup_complete`를 소스로 씀, 같은 회원의 이벤트가 여러 건이면 최신 1건만 쓴다(2026-12-11), 닉네임은 `profiles`에서 별도 in-조회. `userIds`는 2026-08-02 추가 — `names`와 같은 순서라 인덱스로 매칭, 이름마다 개별 클릭 시 그 사람 보드로 이동(`kakao-auth.js` `_renderNotifItem`의 `data-member-uid`, `new_intro`의 `firstUserId`는 1명뿐이라 여럿이 묶이면 첫 명만 갈 수 있었던 것과 다름)). notifSeenAt=null이면 지평선 없음(전체 기간). 반환: `[{type, key, keys?, ..., isNew}]` |
| ↳ **참여자 identity 해소** | 위 **Stable identity, public nickname, and historical participant contract**를 따른다. `getMyStats`·태그 알림·`getUserPlayedGames`·`getUserParticipationCount`·`getUserUniqueDayCount`는 historical token을 resolver로만 보조 해소하며, 기록 원문과 모임 참석 판정은 바꾸지 않는다. |
| ↳ **`isNew` 판정 (2026-07-18 변경)** | `(지평선 이후) && !notif_read_keys.has(key)` — 지평선(`max(notifSeenAt, profiles.notif_seen_at)`)**과** 개별 읽음 키를 **함께** 본다. 이전엔 지평선만 봤음 |
| ↳ **묶음 알림 4종과 묶는 축** | `new_intro`·`new_member`=유형 전체 / `voucher_granted`·`voucher_used`=유형+KST날짜 / **`tagged`=모임(`group_name`+날짜)**(2026-07-21 추가). 🚨 **`tagged`를 게임별로 묶지 말 것** — 실측에서 한 사람 16건 중 게임이 11종이라 거의 안 접힌다. 한 모임에서 게임 여러 개를 한 번에 기록하는 게 실제 패턴이라 **모임 축이어야 접힌다**(전체 91줄→44줄, 김기성 14→3). `new_intro`/`new_member`는 **신규+기존이 섞이면 신규만 센다**(기존 건은 묶음에서 빠짐) — 전부 기존일 때만 "최신 1건 기록용"으로 대체 표시 |
| ↳ **묶음의 `count`와 목록 필드는 단위가 다르다** | `tagged`: `count`=**기록 수**, `gameIds`=**중복 제거된 게임**(한 모임에서 같은 게임을 여러 판 하면 8건/6종). `voucher_*`: `count`=건수, `names`=사람. **둘을 같은 수로 가정한 문구를 쓰지 말 것** — 화면에 「도미니언」이 3번 나열된 게 이 혼동이었다 |
| ↳ **`key` / `keys`** | `key`는 `${type}:${소스행 id}`(예: `tagged:17`·`new_intro:42`). **묶음 알림만 `keys` 배열**을 추가로 가짐(구성원 전부를 한 번에 읽음 처리해야 하므로). 소비처는 `n.keys \|\| [n.key]`로 받을 것. ⚠️ 소스 select 7개가 **이미 전부 `id`를 조회**하고 있어 신규 쿼리는 없음 |
| `addNotifReadKeys(userId, keys[])` | **개별** 알림 읽음 — `profiles.notif_read_keys`에 키 배열을 합집합으로 추가(중복 제거). `notif_seen_at`(지평선)은 **건드리지 않음**. 반환 `{error}`. 소비처: kakao-auth.js `_markOneNotifSeen`. **`notice:fee`/`notice:voucher`도 같은 배열에 저장**(전체공지·교환권공지 확인, 소스 행 id가 없는 정적 singleton 키라 위 `${type}:id` 규칙의 예외) |
| `getNoticeAckKeys(userId)` | `profiles.notif_read_keys`를 그대로 반환 — `notice:fee`/`notice:voucher` 포함 여부 확인용(2026-07-30). `feeNoticeSeen`/`voucherNoticeSeen`이 localStorage(기기별)에만 있어 기기·브라우저를 바꾸면 재노출되던 문제를 `notif_seen_at`과 같은 방식(DB)으로 해소. 소비처: kakao-auth.js `_updateNotifBadge`(로그인 버튼 배지)·`openProfilePanel`(알림 서브시트) 둘 다 |
| `updateNotifSeenAt(userId, timestamp)` | **모두 읽기** — 지평선을 `timestamp`로 옮기고 **`notif_read_keys`에서 `notice:` 접두사가 아닌 키를 전부 비운다**(2026-07-18 도입, 2026-07-30 `notice:*` 보존 예외 추가 — 이 키는 시간 지평선과 무관한 1회성 ack라 "모두 읽기"에 휩쓸리면 안 됨). 소비처: kakao-auth.js `_markAllNotifSeen`(호출 시 `addNotifReadKeys(['notice:fee','notice:voucher'])`를 먼저 큐에 넣어야 이 함수가 보존할 값이 생김 — 같은 유저 write 큐로 직렬화되므로 호출 순서=실행 순서). ※2026-07-18 이전까지 이 표에 **누락돼 있던 항목**(문서 드리프트, 발견 즉시 보강) |
| `getGameReviews(gameId)` | 게임 리뷰 조회 |
| `insertGameReview(...)` | 게임 리뷰 등록 |
| `deleteGameReview(id)` | 게임 리뷰 삭제 |
| `banUser(userId)` / `unbanUser(userId)` | 차단/해제 |
| ~~`deletePlayPhoto(recordId)`~~ | **없다 (2026-07-21 제거)** — 기록 사진 **개별** 삭제는 DB 함수가 아니라 `game-reviews.js`의 `.pr-rec-photo-del` 핸들러가 한다: `parsePhotoUrls`로 남은 URL을 다시 조립(1장이면 문자열·2장 이상이면 JSON 배열·0장이면 `null`)해 `updateGamePlay(id, { photo_url })`로 넘긴다. 옛 `deletePlayPhoto`는 `photo_url`을 통째로 `null`로 밀어 **그 기록의 사진을 전부 지우는** 함수였고 호출부가 0건이었다. 「사진 개별 삭제 불가」라는 버그 기재가 이 함수만 보고 쓰인 것이었다 |
| `isUserBanned()` | 현재 유저 차단 여부 |
| `getProfilePhoto(userId)` | profiles.photo_url 단일 조회 |
| `getProfileSnapshot(userId)` | profiles.photo_url + nickname 단일 조회 (다기기 동기화용) |
| `getUserAchievements(userId)` | 유저가 획득한 업적(캐릭터) 목록 |
| `grantAchievement(userId, achId)` | 업적 지급. 중복이면 false 반환 |
| `setRepAchievement(userId, achId)` | 대표 캐릭터 설정 (profiles.rep_achievement_id) |
| `getUserPlayCount(userId)` | 플레이 기록 건수 |
| `getUserDistinctGameCount(userId)` | 플레이한 게임 종류 수 (distinct game_id) |
| `getUserPhotoCount(userId)` | 첨부 사진 URL 개수 합산 |
| `getUserRatingCount(userId)` | 별점 제출 건수 |
| `getUserVisitCount(userId)` | profiles.visit_count 조회. 방문 업적 체크·진행도 표시에 사용 |
| `getRepAchievement(userId)` | 대표 캐릭터 객체 반환 |
| `getRepresentativeCharacters(userIds)` | identity icon 전용 batch read. 중복·빈 `user_id`를 제거해 `profiles.user_id, rep_achievement_id`만 반환한다. 대표 캐릭터가 없는 회원은 행이 있어도 `rep_achievement_id:null`이며, 공통 hydrator가 stable-ID nickname host에 기본 발바닥을 표시한다. 조회 오류는 `null`을 반환해 hydrator가 실패 결과를 cache하지 않고 다음 렌더에서 재시도하게 한다. |
| `setRepTitle(userId, titleId)` | 대표 칭호 설정 (profiles.rep_title_id). 성공 true, 실패 false |
| `grantFirstPlayVoucher(userId)` | 첫 플레이 기록 보상 교환권 1장 지급. 오너/중복이면 false. DB unique index로 이중 방어 |
| `getVoucherBalance(userId)` | voucher_log delta 합산 → 현재 보유 교환권 수 |
| `getVoucherProducts()` | 활성 상품 목록 (`{ id, name, cost }[]`) |
| `redeemVoucher(userId, productId)` | 교환권 사용. 잔액 부족이면 `{ ok:false, reason:'insufficient' }`. 성공 시 `{ ok:true }` |
| `getVoucherHistory(userId, limit=20)` | 교환권 입출 내역. `voucher_products(name)` FK expand 포함 |
| `getGameLikers(gameId, limit=6)` | 게임을 좋아요한 유저 목록 `[{user_id, nickname, photo_url}]`. 최대 limit명 |
| `getGameCuriousUsers(gameId, limit=6)` | 게임을 궁금해요한 유저 목록 (동일 구조) |
| `getUserLikedGames(userId)` | 유저가 따봉(❤️)한 game_id 배열 반환 (카탈로그 전용, 하위호환) |
| `getUserCuriousGames(userId)` | 유저가 궁금해요(🤔)한 game_id 배열 반환 (카탈로그 전용, 하위호환) |
| `getUserLikedGamesAll(userId)` | 취향보드용: `[{game_id, custom_name}]` 반환. custom_name은 직접입력 게임 |
| `getUserCuriousGamesAll(userId)` | 취향보드용: `[{game_id, custom_name}]` 반환 |
| `addGamePref(userId, gameId, customName, table)` | 취향보드: game_likes 또는 game_curious에 항목 추가. gameId/customName 중 하나만 필요 |
| `removeGamePref(userId, gameId, customName, table)` | 취향보드: 항목 삭제 |
| `getCustomPrefSuggestions()` | 취향보드: 두 테이블 전체에서 distinct custom_name 목록 반환 |
| `updateUserBio(userId, bio)` | profiles.bio 업데이트 — 취향보드/회원 자기소개/모임 보드가 공유하는 한줄소개 SSOT. 한쪽에서 호출하면 나머지 모든 화면에 즉시 반영됨 |
| `getMeetingVotes(startDate, endDate)` | 모임 플래너: 날짜 범위 내 전체 투표 조회. startDate/endDate: 'YYYY-MM-DD'. 각 행에 `game_style`, `game_style_custom`, `game_depth`, `play_traits`, `recruitment_message` 포함. 027부터 `game_style='other'`이면 `game_style_custom`에 최대 30자의 표시 문구가 있다. **반환 `nickname`은 저장된 등록 시점 복사본이 아니라 현재 공개 닉네임**(`member_intros.nickname` → `profiles.nickname` → 저장값 순, 2026-10-23)이다. 원본 행은 고치지 않는다 |
| `getPartySize(vote)` | 그 등록 1건의 **방문 인원** = `1 + guest_count`(동반 인원). null·문자열·음수·NaN 전부 1로 방어 |
| `sumWeeklyPartySize(votes)` | **여러 날짜에 걸친 인원** — 유저별 **최대** 인원을 합산한다(월 3명·수 1명이면 그 사람 몫은 3). `sumPartySize`와 **다른 질문**이다: 저건 "그날 몇 명", 이건 "이 기간에 올 사람이 몇 명". 홈 상태 문구(*"N명이 기다리고 있어요"*)가 유일한 소비처. 동반 0이면 옛 `Set(user_id).size`와 동일 |
| `sumPartySize(votes)` | votes 배열의 총 방문 인원. `user_id` 기준 dedupe 후 `getPartySize` 합산 — 옛 `Set(user_id).size`의 의미를 보존하면서 지인만 더한다. 🚨 **「N명」을 세는 자리는 전부 이것만 쓴다** — `.length`로 세면 그 화면만 조용히 다른 답을 낸다(#15 `visitorKey` 사건과 동형). 현재 소비처: 플래너 3곳+`calcOverlap`/`calcSummary`, 이날 상세 4곳, 홈 이번주 모임 1곳 |
| `upsertMeetingVote(userId, nickname, voteDate, timeStart, timeEnd, guestCount=0, playIntent?)` | 모임 플래너: 가능 시간/날짜별 판 의도 등록·수정. UNIQUE(vote_date, user_id) upsert. `guestCount`는 동반 인원 — **인자를 생략하면 0으로 덮어쓴다**(수정 경로에서 기존 값을 안 실으면 동반 인원이 사라짐). 음수·NaN·소수는 0/정수로, 99 초과는 99로 접는다(DB CHECK와 같은 값). `playIntent`는 `{gameStyle, gameStyleCustom, gameDepth, playTraits, recruitmentMessage}`; `gameStyle='other'`이면 공백 제외 최대 30자의 `gameStyleCustom`이 필수이고 다른 코드에서는 DB에 NULL로 정규화한다. `playTraits` 허용값은 `beginner_welcome\|new_game_ok\|hard_game_learning_ok`이며 중복을 제거한다. 인자 자체를 생략한 기존 호출은 판 의도 필드를 payload에 넣지 않아 저장값을 보존한다 |
| `deleteMeetingVote(userId, voteDate)` | 모임 플래너: 등록 취소. **cascade**: 같은 user_id+vote_date의 `meeting_vote_games`(하고싶은/배우고싶은 게임)도 함께 삭제 — 참여 취소 시 orphan 게임 방지 |
| `getMeetingProfile(userId)` | 회원 공개 프로필 통합 읽기. `profiles.bio`와 `member_intros`를 합쳐 닉네임·거주 지역·가입 경로·빈도·**평소 플레이**(`usualPlayDays/usualPlayTimes`)·**모임 참여 가능 일정**(`availableDays/availableTimes`)·시계탑·서술 및 **유형/난이도 3단**(`preferredGameTypes/gameTypeRange/avoidGameTypes`, `preferredGameDepths/gameDepthRange/avoidGameDepths`)을 반환한다. 공개 닉네임은 `member_intros.nickname` 정본이며, 게임 취향과 가입 경로도 `member_intros` 정본이다. |
| `getProfileBoardData(userId)` | 내 프로필 보드 정본의 통합 읽기. `getMeetingProfile(userId)`가 반환한 `member_intros` 게임 취향 3단을 그대로 유지하고 `hardestGames`(`profile_hardest_games`, sort_order 순)만 합친다. `profiles.preferred_game_depths`·`profiles.avoid_tags`를 읽거나 덮어쓰지 않는다. 본인/readOnly 모두 대상 userId만 다르게 같은 함수를 쓴다. |
| `getProfileHardestGames(userId)` | 028 가장 어려웠던 게임 최대 2개 조회. `[{id, game_id, custom_name, sort_order}]`, sort_order 오름차순. 조회 실패는 로그 후 `[]` |
| `replaceProfileHardestGames(userId, games)` | 028 가장 어려웠던 게임 목록 원자 교체. 최대 2개, 각 항목은 `{gameId}` 또는 `{customName}` 중 정확히 하나. `replace_profile_hardest_games` RPC가 삭제+삽입을 한 트랜잭션으로 처리한다 |
| `upsertMeetingIntro(userId, fields)` | member_intros upsert (`onConflict:'user_id'`). 유저당 1행 보장. fields에 전달한 키만 갱신 |
| `normalizeMemberIntroTimes(values)` | 모임원 프로필 시간 값을 정규화한다. 신규 `HH:00`/`HH:30` 슬롯은 그대로 보존하고, 기존 `morning/afternoon/evening/late_night`는 대응하는 30분 슬롯으로 읽는다. `flexible`은 슬롯과 동시에 유지한다. 기존 DB 행은 조회만으로 재작성하지 않는다 |
| `formatMemberIntroTimes(values)` | 정규화된 30분 슬롯을 연속 범위로 합쳐 `09시30분~12시 · 22시30분~01시 · 시간대 유동적` 형식으로 반환한다. 0시 경계의 마지막/첫 슬롯도 한 범위로 합친다 |
| `formatMemberIntroDays(values)` | `available_days`를 `매일`/`평일`/`주말`/`공휴일`/`평일·공휴일`/`주말·공휴일` 또는 연속 요일 범위(`금~일`)로 요약한다. `holiday`는 7일 전체 선택 시 `매일`에 흡수하며, `flexible`은 요일 요약에 섞지 않는다 |
| `formatMemberIntroAvailability(days, times)` | 요일 요약·가능 시간·`available_days`의 `flexible`을 각각 분리해 `[요일 요약] · [가능 시간] · 일정 유동적`으로 조합한다. 일정이 유동적이면 시간 슬롯 유무와 관계없이 `시간대 유동적`을 `시간대`로 압축해 `… · 시간대·일정 유동적`으로 표시한다. 기존 요일/시간 코드와 신규 `holiday`를 읽기 호환한다 |
| `isMemberIntroHolidaySupported()` | 030 capability RPC를 읽어 공휴일 입력 UI를 migration 적용 이후에만 활성화한다. 오류 시 `false`를 반환한다 |
| `submitMemberIntro(userId, answers)` | 034 필수 자기소개 전체 제출 RPC 래퍼. `joinSources` 허용 코드는 `store_visit|friend_referral|cottage_homepage|open_chat_search|daangn|naver_place|boardlife|social_media`이며, `location`, 공개 `joinSources`, 평소 플레이 `usualPlayDays/usualPlayTimes`, 모임 참여 `availableDays/availableTimes`, 유형·난이도 3단 배열, 최대 2개 `hardestGames`를 `submit_member_intro`에 전달하고 `{success, id, voucherGranted}`를 반환한다. 범위는 주 취향을 포함해야 하고 난이도 범위와 꺼림은 겹칠 수 없다. DB가 소개·어려운 게임 저장과 `intro_complete` 교환권 최초 1회 지급을 한 트랜잭션으로 처리하므로 화면에서 별도 지급 INSERT를 하지 않는다. |
| `addMeetingGamePref(userId, listType, gameId, customName)` / `removeMeetingGamePref(...)` | meeting_game_prefs 추가/삭제. listType: `'want_this_time'` \| `'can_explain_rules'`. addGamePref/removeGamePref와 동일 구조 |
| `getMeetingVoteGames(startDate, endDate)` | 모임 플래너 날짜별 게임 선호 조회. → `[{vote_date, user_id, list_type, game_id, custom_name, is_priority, player_condition}]`. getMeetingVotes와 동일 패턴 |
| `addMeetingVoteGame(userId, voteDate, listType, gameId, customName)` | meeting_vote_games 추가. listType: `'want'`\|`'learn'`. 중복(23505) 성공 처리. addMeetingGamePref와 동일 구조 + voteDate |
| `removeMeetingVoteGame(userId, voteDate, listType, gameId, customName)` | meeting_vote_games 삭제. removeMeetingGamePref와 동일 구조 + voteDate |
| `setMeetingVoteGamePriority(userId, voteDate, gameId, customName, listType, isPriority)` | want/learn 게임 is_priority 토글. listType 가드 — 지정 타입 행만 수정. **isPriority=true 시**: userId+voteDate의 is_priority=true 개수 (want+learn 합산) ≥2이면 `{ok:false, reason:'max_priority'}` 반환. 행 없으면 `{ok:false, reason:'not_found'}`. 성공: `{ok:true}`. |
| `setMeetingVoteGameCondition(userId, voteDate, gameId, customName, listType, condition)` | want/learn 게임 player_condition 업데이트. listType 가드 — 지정 타입 행만 수정. condition 유효값: `'any'`\|`'best'`\|`'recommended'`\|`'2'`\|`'3'`\|`'4'`\|`'5+'`. 행 없으면 `{ok:false, reason:'not_found'}`. 성공: `{ok:true}`. |

---

## window._cottageSess (supabase-client.js)

localStorage 세션 유틸. supabase-client.js와 kakao-auth.js가 공유.

| 메서드 | 용도 |
|--------|------|
| `get(uid)` | 세션 객체 반환. 레거시 키 감지 시 `_migrate()` 자동 실행 후 반환 |
| `set(uid, data)` | 세션 객체 저장 |

`_migrate(uid)` — 레거시 키 6개(`cottage_last_visit_date_*` 등) + `cottage_profile_visited_*` 를 새 형식으로 이전 후 원본 삭제. 첫 접속 시 1회 자동 실행.

---

## window.kakao-auth.js 전역 함수

| 함수 | 용도 |
|------|------|
| `getKakaoUser()` | localStorage에서 유저 객체 반환 |
| `kakaoLogin()` | 카카오 OAuth 리다이렉트 |
| `kakaoLogout()` | 로그아웃 (localStorage 삭제) |
| `promptNicknameChange()` | 닉네임 변경 다이얼로그 |
| `isOwner()` | OWNER_KAKAO_ID와 일치 여부 |
| `openProfilePanel(autoSubsheet?, opts?)` | 내 보드 통합 패널. 메인 카드 순서는 **프로필→모임→기록→함께한 시간**이며 `autoSubsheet`: `'taste'\|'records'\|'usage'\|'meeting'\|'voucher'\|'notif'`. 표시명은 프로필 보드지만 `'taste'` 내부 키와 `my-board-taste` 분석 키는 레거시 호환을 위해 유지한다. 프로필 보드는 `getProfileBoardData`를 읽어 평소 플레이어 정보를 표시한다. 모임 보드와 메인 모임 카드 모두 `meeting_votes`/`meeting_vote_games`를 오늘~180일의 같은 범위로 읽는다. 카드는 일정 날짜와 distinct 하고 싶은/배우고 싶은 게임 수만 요약하며 날짜별 판 성향은 하나로 합성하지 않는다. 모임 보드의 평소 정보는 프로필 요약만 참조한다. `opts={userId, readOnly, backTo, nickname, focusDate}`이고 `readOnly:true`면 대상 `userId`의 공개 보드를 편집 컨트롤 없이 표시한다(비공개 섹션=알림·교환권·함께한 시간 제외, 로그인 없이도 조회 가능). `focusDate`는 모임보드 진입 시 해당 날짜를 강조·스크롤하는 모임 활동 컨텍스트다. 편집 HTML은 `_ro()`로 생략한다. `opts.nickname`이 없으면 `getProfileSnapshot(userId)`로 보충해 태그 참여 기록과 패널 제목을 보존한다 |
| ↳ `opts.backTo` (R10c) | 진입 직전 화면으로 돌아갈 경로. 넘기면 **패널 헤더에 뒤로가기(`.profile-panel-back`)가 생기고** 헤더가 `--with-back` 3열 그리드로 바뀐다(없으면 기존 flex 그대로 = 제목 왼쪽 정렬 보존). 형태: `{type:'gameSheet', gameKey, gameKeys?, label}` → `openGameSheet(gameKey)`로 복귀 / `{type:'panel', autoSubsheet, label, opts?}` → `openProfilePanel(autoSubsheet, opts)`로 복귀. **서브시트→패널 뒤로가기는 `_openSubSheet`가 이미 하므로 backTo는 패널 한 칸만 담당**(깊이 1, 스택 자료구조 없음 — 체인은 각 패널 클로저가 자기 backTo를 들고 있어 자연 발생). ⚠️ 핸들러는 **자기 패널을 먼저 제거한 뒤** 복귀를 호출한다 — 순서가 바뀌면 `openProfilePanel` 토글 가드(`if (existing) … if (!readOnly) return`)에 걸려 내 보드가 안 열린다 |
| ↳ **서브시트 문자열 캐시 주의 (2026-07-18)** | 알림 서브시트는 `_notifInnerHtml` **문자열 캐시**로 재렌더되므로 **DOM만 바꾸는 변경은 재진입 시 되돌아간다.** 바꾸려면 `_openSubSheet`의 **`onLeave` 스냅샷**을 함께 걸 것(기록보드와 같은 방식). 같은 함정이 `profile-panel.js`의 기록 보드(`createRecordBoard`)와 `_collectionBoardInnerHtml` 등 **오픈 시 1회 문자열로 만드는 서브시트**에 적용된다. 기록 보드는 `createRecordBoard` 안에서 닫힐 때 HTML을 보관한다. `profile-board.js`의 `renderBoard`와 `_buildMeetingInnerHtml`은 열 때 데이터를 다시 렌더링한다 |
| `openOtherProfileSheet(userId, opts?)` | 사람 이름·대표 아바타의 공통 진입점. 기본은 얇은 래퍼 → `openProfilePanel(null, {userId, readOnly:true, ...opts})`; 본인이면 내보드 메인, 타인이면 읽기전용 내보드 메인으로 연다. `opts.autoSubsheet`을 넘길 때만 그 서브보드(예: `'taste'`)에 직행한다. 모임원 프로필 카드의 본문·`프로필 자세히 보기 ›`는 이 옵션으로 프로필 보드에 가고, 이름/헤더·게임시트 아바타·게임평/기록 닉네임·참여자/리뷰어·홈 최근 플레이 작성자는 기본 내 보드 진입을 쓴다 |
| `openOtherMeetingSheet(userId, opts?)` | 모임 활동의 공통 진입점. `openProfilePanel('meeting', {userId, readOnly:true, ...opts})`로 모임 보드에 직행한다. 플래너 참여카드 일반 영역에서 사용하며 `opts.focusDate`가 있으면 해당 날짜를 모임보드에서 강조·스크롤한다. 사람 이름·아바타에는 사용하지 않는다 |

---

## window.escH (supabase-client.js)

HTML 특수문자 이스케이프. **이스케이프의 정본이며 사본을 만들지 않는다**(GS5, 2026-07-22).

```js
window.escH = (s) => String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;')
                                    .replace(/>/g,'&gt;').replace(/"/g,'&quot;');
```

- ⚠️ **`'`(작은따옴표)는 이스케이프하지 않는다** — 이 문서가 2026-07-22까지 `[&<>"']`로 잘못 적고 있었다. 작은따옴표로 감싼 속성이나 `onclick="fn('${x}')"` 안에 넣을 값은 이 함수로 안전해지지 않는다.
- **쓰는 쪽은 호출시점에 참조한다**: `const esc = s => window.escH(s);`. `const esc = window.escH` **스냅샷은 금지** — club-schedule.html이 day-detail.js를 supabase-client.js보다 먼저 로드해 그 시점엔 undefined다. **폴백도 붙이지 않는다**(폴백이 곧 사본).
- 통합 대상이 아닌 이스케이퍼 4종(속성 전용·JSON attr·부분 이스케이프 2)의 이유는 `scripts/verify-esch-unify.js`의 `ALLOW`에 있다. 사본이 다시 생겼는지는 `node scripts/verify-esch-unify.js --negctl`.

---

## window.MemberAnalytics (assets/js/member-analytics.js)

관리자 분석의 **「한 사람」 집계 단일 소스** (P4, 2026-07-22). `requests-admin.html`(관리자 페이지)과 `kakao-auth.js`의 오너 전용 「회원 분석」 섹션이 **둘 다** 이 모듈을 쓴다 — 두 곳이 각자 계산하면 조용히 갈린다(#15). 🚨 **순수 함수만** 둔다(전역·클로저 누수 없이 인자로만 동작 — 「함수 추출 3종 함정」 회피).

| export | 설명 |
|---|---|
| `toKstDate(iso)` / `kstToday()` / `kstShift(n)` | KST 날짜 `'YYYY-MM-DD'` |
| `VP_PERIODS` / `VP_DATE_RE` | 기간 프리셋 4종(`all/today/yesterday/7d`) + 날짜정규식 |
| `inVpPeriod(r, period, todayKst)` / `inPeriodByKst(iso, period, todayKst)` | ISO 날짜가 그 기간에 속하나. `inVpPeriod`는 `r.entered_at` 래퍼(buildPageMap용), `inPeriodByKst`는 임의 ISO(예: `page_events.created_at`)용 — **페이지·활동이 같은 기간 규칙**을 쓰게 한다. `'all'`은 아무것도 안 거른다(회귀 가드) |
| `vpLabel(period)` | 고른 값에서 라벨 파생 — 프리셋이면 그 라벨, 날짜면 「M월 D일」(원칙 ①) |
| `PAGE_KEY_ALIASES` / `normalizePageKey(page)` | 페이지 키 정규화(#14). ⚠️ 별칭표에서 **한글 키 삭제 금지**(과거 행이 독립 버킷이 됨) |
| `buildPageMap(rows, idType, id, period, todayKst)` | 한 사람 페이지 맵 `Map<page,{visits,totalSec}>`. rows는 **정규화된 page** 가정. `dedupUserPageDay`를 일부러 안 거친다(과소집계 방지, 5-1 제약) |
| `EVENT_FAMILIES` / `EVENT_ALL_TYPES` / `eventPersonId` | 이벤트 계열 **단일 출처**. 🚨 **새 `trackEvent` 타입은 여기 등록**(안 하면 조회 안 됨, #13) |
| `EVENT_TYPE_LABELS` / `eventTypeLabel(type)` | 타입 → 한글 라벨(보드 「무엇을 했나」가 raw 타입명 대신 이걸 보여줌). 없는 타입은 raw 폴백 — **새 타입 추가 시 여기도 한 줄**(안 하면 raw 노출) |
| `countMemberEvents(events, userId, period?, todayKst?)` | 그 회원 이벤트를 계열별 카운트 `[{key,emoji,label,total,types:[{type,label,n}]}]`(총계 내림차순, `types`의 `label`은 한글). `period`는 `created_at` 기준으로 페이지 분포와 **같은 기간 규칙**(안 넘기면 전 기간). 명단(`ddPanelHtml`)은 여기 없다 — 그건 「여러 사람」 드릴다운 |
| `preparePageSessions(rawRows)` | `page_sessions` 읽기 전처리 단일 경로. 원본을 바꾸지 않고 page 정규화 → 같은 사람·페이지의 3초 인접 twin INSERT 접기(긴 체류·외부 referrer 우선) → v2 cutoff와 `rowsV2`를 계산해 `{rows, v2Cutoff, rowsV2}`로 반환한다. 관리자는 모집단을 먼저 정한 뒤 호출하고, 오너 회원 보드는 `rows`를 소비한다. |

- **관리자 페이지는 별칭·래퍼로 소비**한다(`const _inVpPeriod = (r,p) => MemberAnalytics.inVpPeriod(r,p,todayKst)` 등). 검증 스크립트도 이 모듈을 eval한다(`scripts/_member-analytics.js` 공용 로더, `--negctl`용 소스 변형 지원).
- **로드**: `requests-admin.html`은 인라인 별칭을 위해 명시 `<script>`(kakao-auth.js 앞). 그 외 페이지는 `kakao-auth.js`가 **자기경로 동적 로드**(day-detail.js와 같은 방식)라 HTML 편집 불필요.
- **오너 섹션 렌더**: `kakao-auth.js`의 `_renderAdminMemberBoard(subBody, userId)` — `getUserPageSessions`/`getUserEvents`/`getProfileUsage` 조회 → 이 모듈로 집계 → 페이지 분포(기간 버튼 위임)·이용 요약·활동 렌더. 카드는 `_adminView`(뷰어=오너 + readOnly + 대상≠오너)일 때만(`data-subsheet="adminboard"`). 🚨 **표시 게이팅이지 접근 제어가 아니다**(RLS off).

---

## window.resizeImageFile (supabase-client.js)

업로드 전 이미지 리사이즈. 1200px, JPEG 0.85. play-records-utils.js에서 `window.resizeImageFile?.(file)`로 optional call.

---

## 공유 유틸 (play-records-utils.js)

| 함수 | 용도 | 사용처 |
|------|------|--------|
| `parsePhotoUrls(raw)` | photo_url 문자열 → URL 배열 | game-reviews.js, club-history.html, index-page.js |
| `formatPlayScore(raw)` | score_note 표시용: 숫자 점수열은 `/` + 마지막 `점` 한 번, 자유문자열/빈 값 보존 | game-reviews.js, index-page.js, game-sheet.js |
| `buildPhotoHtml(urls)` | 사진 썸네일 HTML 생성 | 동일 |
| `openLightbox(urls, idx, opts)` | 전체화면 라이트박스(저수준). opts: captions[]/caption, onDelete+deletable[], **gameThumbs[]**(사진별 게임 표지 URL, 좌하단 표시)+**gameKeys[]**를 함께 넘기면 썸네일에서 게임정보를 연다. `onGameClick(key)`으로 목적지를 지정하거나 `showRecordLink`로 가운데 캡션에 개별 게임 기록 링크를 둘 수 있다. ⚠️ **deletable 생략 시 전부 삭제 가능으로 처리** — 남의 기록에도 삭제버튼이 뜨므로 권한 있을 때만 onDelete를 넘길 것 | 동일, profile-panel.js(기록 보드 사진) |
| `openRecordLightbox(wrap, row, idx, opts)` | **기록 행(.pr-rec-row) 사진용 고수준 래퍼.** 캡션 + 좌하단 게임 썸네일 + (내 기록이면) 삭제를 한 번에 구성하고, 삭제 시 `photo_url` 갱신까지 수행. 한 기록의 사진만 띄우므로 게임·소유권이 전 장 동일. 필요 DOM: `wrap[data-urls]`·`row[data-id][data-record]`(record에 `gameId`·`mine` 포함). opts: `buildCaption(rec)`, `onAfterDelete(recId, newPhotoUrl)`(호출부가 화면 갱신), `gameInfo`(좌하단 표지로 게임정보 열기) | game-reviews.js(기록 허브), club-history.html(동호회 기록), index-page.js(홈 최근 플레이 미리보기 — mine은 내 기록/오너면 true) |
| `getGameKeyById(gameId)` | DB `game_id`(gameKey 슬러그 또는 BGG ID) → `gameData` 키. 없으면 null. 원래 kakao-auth.js 지역함수였으나 라이트박스 썸네일 구성에 호출부마다 필요해 공용화(사본 증식 방지). ⚠️ **`openGameSheet`에 DB `game_id`를 넘기기 전엔 반드시 이걸 통과시킬 것** — 테이블마다 저장 형식이 다르다(`game_likes`/`game_curious`=슬러그 / `meeting_vote_games`=BGG ID, 2026-07-17 실측 12/12). BGG ID를 그대로 넘기면 `gameData` 미스 → **에러 없이 기록시트로 폴백**([game-sheet.js](../assets/js/game-sheet.js) `openGameSheet` 미보유 분기) | kakao-auth.js, day-detail.js, game-reviews.js, index-page.js, play-records-utils.js 내부 |
| `game-reviews.html?embed=1&record=<id>&align=home` | 기록 보기 모달에서 날짜와 판을 맞추고 홈 최근 플레이와 동일한 테두리를 표시한다. 본인 기록 보드의 플레이기록 진입에서는 `myRecords=1`로 해당 문서의 내 기록만 스위치를 켠다. | 기록 보드 |
| `bindPlayRecordPeople(root, nickUserMap, openProfile?)` | 렌더된 참여자 이름에 확인된 회원 ID와 클릭을 연결한다. 이름의 클릭은 바깥 카드로 전파하지 않는다. 기본 목적지는 회원의 내 보드다. 게임 시트는 복귀 동작을 콜백으로 넘긴다. | 플레이 기록, 동호회 기록, 홈 최근 플레이, 게임 시트 |
| `data-record-game-info` | 게임명·썸네일 버튼에 원본 게임 ID나 슬러그를 적으면 공통 클릭 처리에서 키를 해석해 `openGameSheet`로 보낸다. `data-record-game-list` 안에서는 표시 순서대로 중복 게임을 제거한 목록을 함께 전달한다. | 게임별·날짜별·모임별 기록, 홈 최근 플레이, 기록 보드 |
| `attachAc(input, getSuggestions, onSelect, listRef)` | 자동완성 드롭다운 연결. getSuggestions=후보 배열 반환 함수, listRef=드롭다운 삽입 기준 DOM(없으면 input을 새 div로 감쌈) | game-reviews.js |
| `initTagInput(wrap, hidden, initialValue, onAdd)` | 태그칩 입력 컴포넌트. wrap=컨테이너, hidden=값 동기화할 hidden input, initialValue=쉼표로 구분한 초기값, onAdd=태그 추가 콜백. 반환 함수에 쉼표로 구분한 이름을 넘기면 참여자 목록을 교체한다. | game-reviews.js |
| `buildPlayScoreField(id, maxLength)` / `bindPlayScoreField(root, countField)` | 점수·메모 직접 입력과 순위별 입력을 제공한다. `reset`은 저장된 점수를 불러오고, `validate`와 `value`는 현재 양식을 검사하고 읽는다. | game-reviews.js, game-sheet.js |
| `buildPlayCountField()` / `bindPlayCountField(details)` | 인원수 펼침 목록을 만든다. 반환 객체의 `set`으로 인원수를 표시하고 `value`로 선택값을 읽는다. | game-reviews.js, game-sheet.js |
| `buildRecentPlayField(id)` / `bindRecentPlayField(root, group, onSelect, getSetups)` | 선택한 모임의 최근 인원수와 참여자를 불러온다. 항목을 고르면 `onSelect`에 두 값을 넘긴다. | game-reviews.js, game-sheet.js |
| `buildPlayGroupField(id, maxLength)` / `bindPlayGroupField(root, getGroups)` | 기존 모임 선택과 모임명 직접 입력을 제공한다. 반환 객체의 `reset`은 새 기록·수정의 초기 모임 상태를 지정한다. `value`는 개인 기록이면 `null`을 반환하고 `validate`는 모임명 누락을 검사한다. | game-reviews.js, game-sheet.js |
| `buildPhotoItemAdder(grid, files)` | 사진 추가 UI 컴포넌트 | game-reviews.js |
| `revokePhotoGridBlobs(root)` | root 안의 `blob:` img 전부 `URL.revokeObjectURL` — 그리드/행/폼을 `innerHTML=''`나 `.remove()`로 통째로 지우기 직전에 호출(개별 ✕삭제는 자체 처리돼 있음). 호출처: game-sheet.js 사진/플레이 모달 그리드 초기화 3곳, game-reviews.js 행삭제·편집폼취소·다중행저장성공 3곳 (2026-07-16 PU2) | play-records-utils.js |
| `toInitials(name)` | 이름 이니셜 변환 | game-reviews.js |
| `hangulMatch(query, target)` | 한글 초성 검색 | game-reviews.js |

---

## game-sheet.js 내부 헬퍼

| 함수 | 용도 |
|------|------|
| `openGameSheet(gameKey, restoreScroll, fromKey, noAnim, { gameKeys }?)` | 게임 정보시트 열기. 추천 목록에서 `gameKeys`를 넘기면 표시 순서대로 좌우 화살표와 스와이프를 연결한다. 센터모달 위의 게임 시트와 상세에서 다른 화면으로 이동했다 돌아오는 경로에도 같은 목록을 전달한다. **미보유 게임**(`gameData[gameKey]` 없음)이면 정보시트가 없으므로 `openGameRecordSheet(gameKey)`로 리다이렉트(gameKey가 비어있지 않은 문자열일 때만). DOM(gameSheet/gameSheetContent) 없으면 무반응. → 모든 openGameSheet 호출처가 미보유를 한 지점에서 처리하는 단일 진입점. **`restoreScroll`**: 시트 내부 스크롤을 이전 위치로(`closeGameSheet`/`openGameRecordSheet`가 `_savedSheetScrollTop`에 저장). **`noAnim`**(R10c 후속): `sheetUp`(아래에서 올라옴) 연출 생략 — 시트는 `display:none↔block`이라 켤 때마다 애니메이션이 재생되므로, **뒤로가기 복귀처럼 "원래 있던 시트로 돌아가는" 경우에만** true. 새로 여는 경로는 false(기본) 유지 |
| `openGameRecordSheet(gameKey)` | 게임 기록시트(좋아요/궁금해요/게임평/사진/플레이기록). `game` 널이어도 제목·이미지·rating 폴백으로 렌더(미보유 지원). 미보유면 "← 게임 정보" 버튼 대신 `.sheet-unowned-badge`("🚫 미보유·게임정보 없음") 표시. 좋아요·게임평 등은 `_gameIds(gameKey)`(미보유는 슬러그 단건)로 조회 |
| `_gameIds(gameKey)` | gameKey → `[gameKey]` 또는 `[gameKey, bggId]` 배열 반환. game_id가 gameKey와 BGG ID 두 가지로 저장될 수 있어 CottageDB 조회 시 배열로 전달하여 `.in()` 쿼리 처리 |
| `_fetchGamePhotos(gameKey)` | 해당 게임 플레이 기록에서 사진 URL 목록 추출 |
| `_getMyUnlinkedPlayRecords(gameKey)` | 게임평↔플레이기록 연동 공용 조회. `{all, unreviewed}` 반환 — all=내 기록 전체, unreviewed=후기(review_text) 없는 것만. `onOpenCommentInput`(작성 시 체크박스 연동)과 `onLinkCommentToPlay`(사후 연동) 양쪽이 공유 |
| `buildPlayParticipantNickMap(profiles, records?)` / `canWriteRecordReview(record, user, profileNickMap)` | 판별 게임평 쓰기 노출은 작성자의 회원 ID와 `player_names`의 정확하고 유일한 회원 별칭을 사용한다. 작성자 ID가 없는 기록은 작성자 이름을 같은 방식으로 확인한다. 기록 목록·판 상세·홈·개별게임은 쓰기 판정에 회원 별칭만 사용하고, 화면의 참여자 링크에는 과거 작성자 별칭을 보강할 수 있다. |
| `buildRecordReviewAction(record, linkedComments, user, profileNickMap)` / `onOpenRecordReview(button)` | 해당 판에 아직 자기 게임평이 없는 기록 작성자 또는 태그된 참여자의 카드에 인라인 버튼을 표시한다. 저장 전에 해당 기록, 현재 회원, 게임평 작성 여부를 다시 확인한 뒤 `insertComment(..., recordId)`를 호출한다. |
| `onChooseReviewRecord(button)` | 개별게임에서 작성하거나 태그됐고 내 게임평이 없는 판을 고른다. 날짜·작성자 버튼을 선택하면 같은 게임평 영역에서 `openRecordReviewForm`으로 작성한다. 저장 전에 판과 작성 여부를 다시 확인한다. 판 후보와 같은 목록에서 `게임에만 남기기`를 선택하면 게임 단위 입력을 연다. |
| `onOpenCommentInput(btn, gameOnly = false)` | `gameOnly`이면 게임 단위 입력을 열고 기록 연결 없이 저장한다. 그 외에는 기존 모달 경로를 사용한다. **두 모드(014)**: ①`btn.dataset.recordId` **있으면** 같은 카드에 인라인 쓰기 버튼을 찾아 연다. 해당 버튼이 없는 호출에서는 **첨부 모드** — 연동 select를 아예 숨기고 `modal.dataset.recordId`만 세팅해, 저장 시 그 기록에 게임평을 매단다(누구 기록이든). ②record_id **없으면**(게임시트 「남기기」) = 기존 연동 select 모드: 내 후기없는 기록(value=id) + 남의 세션(`data-join`, `modal._joinSessions`, `data-rec-ids`), `all.length`→`modal._myRecordCountAtOpen` 캐시(넛지 판정). ⚠️ **①이 별도 모드인 이유**: 예전엔 record_id를 `_preselectLinkOption`으로 남 세션에 매칭해 「남 세션 참여」(=새 기록 생성)로 흘렀고, 그게 사용자가 거부한 「같은 게임 2번」 함정이었다. 첨부 모드는 그 경로를 타지 않는다 |
| `_preselectLinkOption(linkCheck, linkSelect, recordId)` | ⋯메뉴 특정 기록에서 모달 진입 시 그 기록을 "연동" 기본값으로: select에서 value===recordId(내 기록) 또는 `data-join`+`data-rec-ids`에 recordId 포함(남 세션) 옵션을 찾아 체크박스 ON+선택. 레거시 게임평 모달 |
| `onLinkCommentToPlay(btn)` | 기존 게임평(코멘트) → 내 플레이기록 사후 연동. 후기 없는 내 기록이 있으면 `getOrCreateCommentModal()`을 link-mode로 재사용(`modal.dataset.linkCommentId` 설정, 텍스트 readonly 프리필, 기록 select 강제 표시). 내 기록 없으면 `_getOthersSessions` 조회 → 있으면 `_openJoinConfirm`(확인창 → 즉시 참여, 원본 코멘트 이동), 없으면 game-reviews.html?tab=input 빈 입력 넛지 |
| `onSubmitCommentModal()` | link-mode(`linkCommentId`)면 `updateGamePlay`+원본 `deleteComment`. select 연동 분기: `join:` 옵션이면 세션 필드 복사한 `recordGamePlay`(남 세션 참여), 내 기록 id면 `updateGamePlay(review_text)`, 미선택이면 **내 기록이 정확히 1개일 때만** 쓰기 전에 `_confirmLinkOrPlain`으로 확인(2026-07-31, 사후확인 방식에서 변경) — [연동하기]면 `insertComment` 없이 곧바로 그 기록에 `updateGamePlay(review_text)`, [취소]면 아무 것도 안 씀, [그냥 남기기]/그 외엔 `insertComment`. **`modal.dataset.recordId` 있으면(첨부 모드, 014)** 이 확인 없이 바로 `insertComment(..., recordId)` → 그 기록에 매인 게임평 → `refreshPlayRecordsBoard`로 게시판 반영, 넛지 건너뜀. 내 기록 0개면 남 세션 있을 때 `_openJoinConfirm`(방금 쓴 게임평 이동), 없으면 넛지 토스트 |
| `_getOthersSessions(gameKey)` | 남의 세션에 레거시 후기 경로로 참여: `getGamePlayRecords(_gameIds)`에서 내 기록 제외 + `group_name\|played_at\|player_count\|player_names` 키로 dedupe + 최신순 정렬. 각 세션에 `rec_ids`(그 세션 기록 id들, 프리셀렉트 매칭용) 포함. 그룹·날짜 둘 다 없는 기록은 세션으로 안 봄 |
| `_openJoinConfirm(gameKey, sessions, reviewText, sourceCommentId?)` | 남의 세션에 내 후기로 참여(1안 = 확인창, 입력폼·페이지이동 없음). `#sheetJoinModal`(세션 정보+후기 미리보기, 세션 여러 개면 select) → [남기기] 시 세션 필드(게임·인원·참여자·그룹·날짜) 그대로 복사한 `recordGamePlay`로 내 새 기록 생성 → 모임별·게임별 뷰 모두 같은 세션에 nest. `sourceCommentId` 있으면 성공 후 `deleteComment`(후기 이동=중복 방지). 완료 후 `initSheetComments`/`Preview`/`initPlayWidget` 갱신 |
| `_confirmLinkOrPlain(modalEl, record)` | (2026-07-31, 별도 팝업→같은 모달 내 전환으로 재설계) 체크박스 미체크로 등록하려는데 연동 대상(내 미연동 기록 **정확히 1건**)이 있으면 **쓰기 전에** 뜨는 확인. 새 오버레이를 안 띄우고 `modalEl`(호출한 게임평 모달 그 자체) 안의 `.sheet-comment-modal-normal`을 숨기고 `.sheet-link-confirm-inline`을 그 자리에 펼친다 — 겉보기엔 모달 하나 유지. Promise로 `'cancel'`/`'plain'`/`'link'` 반환. 2건 이상이면 안 뜬다(애매해서 미대응). 레거시 `onSubmitCommentModal`에서 사용 |
| `onOpenPhotoInput(btn)` / `onSubmitPhotoModal()` | 작성자와 태그된 참여자의 기존 판에 사진을 남긴다. `btn.dataset.recordId`가 있으면 해당 판만 열고, 사진 섹션에서 여러 후보가 있으면 버튼 아래에 목록을 표시한다. 저장 시 `appendPlayRecordPhotos`로 선택한 판에 추가한다. |
| `window.refreshPlayRecordsBoard()` | game-reviews.js가 노출하는 게시판 리로드 훅(정의: game-reviews.js). game-sheet.js의 ⋯메뉴 모달 저장(사진/게임평/세션참여/플레이기록 수정·신규) 성공 시 호출 → 게시판 캐시 무효화 후 기록 탭 열려있으면 즉시 리로드. 게시판 없는 페이지(index/owned 등)에선 `undefined`라 `?.()`로 no-op. (2026-07-16: ⋯메뉴로 사진/게임평 추가해도 새로고침 전엔 게시판에 안 뜨던 버그 수정) |
| `initPlayWidget(gameKey)` 기록별 ⋯메뉴 | 플레이 기록의 ⋯ 메뉴는 `.sheet-rec-more-actions.is-open`으로 기록 항목 아래에 펼친다. 사진 추가에서 해당 기록을 기본값으로 `onOpenPhotoInput`을 연다. 게임평 쓰기는 개별게임 상단 게임평 영역에서 제공한다. |
| `buildSessionBody(recs, user, orderMap)` (game-reviews.js) | 날짜별·모임별 보기에서 펼친 날짜의 기록 행을 렌더링한다. 기록 작성자의 후기(`review_text`)와 `getRecordComments`로 불러온 해당 판의 게임평을 순서대로 잇고 마지막에 쓰기 버튼을 둔다. |
| `formatPlayDateLabel(value)` (play-records-utils.js) | 플레이·게임평 날짜와 사진 캡션에 쓰는 `26.12.07(월)` 형식. 날짜 값이나 ISO 시각을 받아 한국 날짜와 요일을 표시하고, 비어 있거나 읽을 수 없으면 빈 문자열을 반환한다. |
| `bindAdjacentTabSwipe(tabRow, { surfaces, ignore, stage, currentPanel, previewPanel, onChange })` (play-records-utils.js) | 지정 영역의 수평 터치를 따라 두 화면을 움직이고 탭·화살표 클릭에도 동일한 방향으로 전환한다. 완료 시 `onChange(tab, focus, preparedView)`를 호출한다. 전환 중 임시로 붙인 본문이 있으면 떼어낸 뒤 `preparedView`로 넘겨 재사용할 수 있게 한다. 취소 시 원래 화면으로 돌아간다. `ignore` 영역은 자체 스크롤을 유지하며 모션 감소 설정을 따른다. 반환 함수는 전환을 취소한다. |
| `bindPlayDateNavigation(root, { groups, scrollOwner, viewport, reveal, sheetControls, labels, keepScrollPosition, autoAdvanceToggle, initialAnchor, getIncomingPreview })` (play-records-utils.js) | 범위별로 정렬된 카드 목록에 버튼과 스와이프를 연결한다. 가로 목록과 게임정보 미리보기 섹션에서는 터치 방향으로 가로 목록이 더 움직일 수 있는지 보고, 손을 뗄 때까지 목록 또는 카드에 동작을 맡긴다. 홈 기록에서 특정 판을 열 때 `initialAnchor`를 기능헤더 바로 아래에 맞춘다. 날짜 카드는 최신순으로 넘기며 `reveal` 뒤에 헤더를 맞춘다. `getIncomingPreview`는 전환 중 표시할 카드 요소와 선택적인 위치 복원 함수를 제공한다. `sheetControls`에는 게임 기록 시트 외곽을 넘기며, 시트 중앙에 버튼을 고정하고 인접 게임의 미리보기 카드와 `reveal`로 전환한다. 전체 게임 보기는 `labels`로 페이지 버튼 이름을 지정하고 `keepScrollPosition`으로 들어오는 목록의 세로 위치를 맞춘다. `reveal`에서 필터가 적용된 목록을 다시 그린다. `autoAdvanceToggle`이 있으면 해당 스위치가 켜져 있을 때 스크롤 방향에 맞는 카드 가장자리가 화면 중간을 지나면 인접 날짜를 열고 날짜 헤더의 세로 위치를 보정한다. 반환된 정리 함수는 목록 갱신과 시트 닫기에 호출한다. |
| `_linkedReviewHtml(c, recordId, user)` / `_bindLinkedReview(scope)` / `window.addRecordCommentToBoard(recordId, comment)` | 저장 직후 같은 기록의 게임평 영역에서 쓰기 버튼 앞에 새 글 한 줄을 삽입하고 목록 캐시에도 반영한다. 작성자에게는 해당 글의 ⋯ 메뉴에서 기존 수정·삭제 동작을 제공한다. |

---

## window.CottageGameView / window.COTTAGE_GAMES (game-display-adapter.js)

| 전역 | 내용 |
|------|------|
| `window.CottageGameView` | gameData → 화면 출력용 view 함수 모음 |
| `window.COTTAGE_GAMES` | 게임 플랫 배열 `{id, bggId, display, titleKo, titleEn, abbr, bestPlayers, recPlayers, thumbnail}`. 게임명 자동완성·인원 조건 표시용.<br>`thumbnail`: `getGameImage(g)` 재사용(images.thumbnail→images.main 순, 정규화됨), 없으면 `null`. day-detail.js 자세히/이날모임한눈에보기 모달의 작은 게임 썸네일에 사용(2026-07-15).<br>`abbr` 결정 3단계 (build-output.js): ① `game-abbr.json[bggId]` → ② `game-abbr-byname.json[ownedName]` → ③ `titleKo.slice(0,2)` 폴백.<br>`bestPlayers`/`recPlayers`: gameData.bgg.bestPlayers/recommendedPlayers 배열 원본. 데이터 없으면 `null`. `window.formatCondLabel`이 소비.<br>**abbr 소비처**: 막대 라벨(`resolveGameAbbr`), 룰렛 휠 SVG, 룰렛 후보, 룰렛 수동 추가. 보유 게임은 `COTTAGE_GAMES[i].abbr` 우선, 직접입력 게임은 `COTTAGE_GAME_ABBR_BY_NAME[custom_name]` 우선이며 둘 다 없을 때만 게임명 앞 2글자를 쓴다. `#` 접두 제거 후 조회·slice한다. |
| `window.COTTAGE_GAME_ABBR_BY_NAME` | `game-abbr-byname.json`을 `build-output.js`가 그대로 노출한 게임명별 수동 약칭 정본. BGG ID 없는 보유 게임뿐 아니라 모임 플래너의 직접입력 게임에도 사용한다. `day-detail.js`의 `_resolveNameAbbr(name)`가 정확한 게임명으로 조회하고, 없으면 앞 2글자로 폴백한다. |
| `CottageGameView.getDifficultyData(weight)` · `.normalizeLevelValue(value)` | **난이도 헬퍼 — game-sheet.js에서 이관(GS7, 2026-07-18).** `getDifficultyData`: raw weight(숫자) → 난이도 레벨 객체 `{id,label,shortLabel,icon,className}`. weight 0/미상 → `DIFFICULTY_UNKNOWN`(id `unknown`), 범위 밖·갭값 → `DIFFICULTY_LEVELS[1]`(beginner) 폴백. `normalizeLevelValue`: 필터 레벨값 정규화(`light`→`light_family`, `heavy`→`heavy_mania`, easy_coop/hard_coop 통과, 그 외 원값). **game 객체가 아니라 순수 weight·문자열을 받는다**(어댑터의 `getDifficultyWeight(game)`/`getDifficultyId(game)`와 시그니처 다름). 소비처는 전부 `GameView.getDifficultyData(...)` 형태(= window.GameView, game-sheet가 재노출한 동일 객체): game-sheet.js 내부, index-page.js, script-nav.js, owned-games-page.js. **더 이상 bare `window.getDifficultyData` 아님.** |
| `window.getAllGamesArray` | **소유: game-sheet.js** (전역 함수선언, 무인자). `Object.values(gameData).map(g => ({ key: g.id, ...g }))` — 각 게임에 `key` 필드를 붙여 반환. 호출처(script-nav.js 헤더검색·index-page.js·owned-games-page.js) 전부 무인자로 사용.<br>**주의**: adapter의 `CottageGameView.getAllGamesArray(gameData)`는 **별개 함수**(순수 유틸, `key` 없음, 인자 필요) — game-sheet.js 내부에서만 사용. 과거 adapter가 `window.getAllGamesArray`로도 노출했으나 로드순서상 game-sheet가 항상 덮어써 죽은 코드였고 R7(2026-07-16)에서 제거. 전역은 game-sheet 단일 소스. |

---

## window.COTTAGE_PAGE_SLUG / COTTAGE_PAGE_LABELS / COTTAGE_PAGE_LABELS_BY_PATH (page-labels.js)

페이지 경로 → 한글 라벨 매핑 단일 소스. 구 script.js(현 script-nav.js)의 PAGE_LABELS(pathname 키, 세션 트래커용)와 requests-admin.html의 PAGE_LABEL(slug 키, 분석 대시보드 표시용)이 별도 하드코딩이라 about.html 개명 시 드리프트가 발생했던 것을 통합(143차-161).

| 전역 | 키 형식 | 용도 |
|------|--------|------|
| `window.COTTAGE_PAGE_SLUG(pathname)` | — (함수) | **저장용 SSOT** (#14). `page_sessions.page`에 넣을 슬러그를 만든다. `script-nav.js` 세션 트래커와 `supabase-client.js` `_startAnonHeartbeat`이 **둘 다 이 함수**를 쓴다 |
| `window.COTTAGE_PAGE_LABELS` | slug (예: `'about'`) | **표시용 SSOT.** requests-admin.html의 `page_views`·`page_sessions` 양쪽 화면이 전부 이 맵으로 이름을 붙인다 |
| `window.COTTAGE_ACTIVE_VIEWS` | 활성 뷰 key | 장시간 모달·시트의 `{key,label,v2Only}` registry. lifecycle은 각 surface owner가 `pushActiveView`/`popActiveView`로 유지하며, `label`은 `COTTAGE_PAGE_LABELS`에서 파생한다. stack의 **최상단 active view 하나만** duration segment를 받는다. push는 직전 top segment를 끝내고 새 key로 전환하며, top pop은 바로 아래 key(없으면 base page)를 재개한다. `pushActiveView()`가 돌려준 token은 그 owner scope에 보관하고 같은 token으로만 pop한다. stale/unknown token 또는 현재 stack에 없는 token은 무시되어 다른 surface의 active view를 닫지 않는다. `v2Only:true`는 반드시 `MemberAnalytics.V2_ONLY_PAGE_KEYS`에 있어야 한다 |
| `window.COTTAGE_PAGE_LABELS_BY_PATH` | pathname | ⚠️ **앱 코드에 소비처가 없다** (2026-07-21, #28). 마지막 용도였던 `page_sessions.referrer` 저장이 `COTTAGE_SESSION_REF`로 바뀌면서 비었고, 지금 읽는 건 `scripts/audit-page-buckets.js` 하나뿐이다. **그래서 삭제하지 않았다** — 지우려면 그 스크립트를 먼저 옮길 것 |

홈 iframe 모달에서 실제 독립 페이지를 보여줄 때는 별도 가상 key를 만들지 않고 registry의 실페이지 key를 쓴다. 현재 `game-reviews`, `club-intro`는 `v2Only:false`이며, iframe 자신은 embedded-frame guard로 duration writer와 active-view API를 소유하지 않는다. iframe view도 parent stack의 최상단이면 그 하나의 duration segment를 받을 수 있지만, 부모 surface owner가 open 1회 push·close 1회 pop하고 iframe은 parent message로만 view 상태를 알린다. 같은 embedded surface를 별도 `page_sessions` writer 또는 독립 active-view stack으로 추적하지 않는다.

🚨 **표시 라벨을 DB에 저장하지 않는다** (#14, 2026-07-20). 예전엔 트래커가 `BY_PATH`의 한글 라벨을 `page_sessions.page`에 그대로 넣어서, **라벨을 개명할 때마다 같은 페이지가 새 버킷으로 쪼개졌다**(11,777행이 42종으로 흩어짐). 지금은 **저장=슬러그 / 표시=라벨**로 분리돼 있어 `COTTAGE_PAGE_LABELS` 값은 자유롭게 고쳐도 데이터가 안 갈린다.

⚠️ **두 맵의 값이 어긋나 있었다 (2026-07-21 정정)** — `COTTAGE_PAGE_LABELS`가 개명을 못 따라가 `club-intro`가 `'동호회 소개'`(실제로는 club.html의 옛 이름)로 표시되는 등 6개가 틀렸다. 이제 **각 페이지의 실제 `<title>`과 맞춘다** — 값을 바꿀 땐 title을 보고 바꿀 것.

**`script-nav.js`가 로드 시점에 동기 평가하므로, page-labels.js는 반드시 script-nav.js 로드 직전에 위치해야 함** (14개 HTML 전체 적용 완료).

---

## window.COTTAGE_SESSION_REF (supabase-client.js)

`page_sessions.referrer`에 넣을 **유입 소스**의 SSOT (#28, 2026-07-21). 값(함수 아님)이며 규칙은
**`utm_source` > 외부 호스트 > 당일 last-touch(`cottage_orig_src_{KST날짜}`) > `null`**.
`supabase-client.js`가 파싱 시점에 1회 계산해 노출하고, `script-nav.js` 세션 트래커가 그대로 쓴다.

| 저장 경로 | 어디 |
|---|---|
| `supabase-client.js` `_syncTimeToDBNow` / anon heartbeat | 내부 `_sessionReferrer` 직접 사용 |
| `script-nav.js` PAGE SESSION TRACKER | `window.COTTAGE_SESSION_REF` |

🚨 **사본을 만들지 말 것.** 2026-07-21 이전엔 트래커가 자체 규칙으로 **referrer 페이지의 내부
라벨**(`'메인'`·`/pages/info/guide.html`)을 넣었고, 읽는 쪽 `categorizeRef`는 호스트·utm 토큰을
기대하므로 전부 `null`로 떨어져 **11,825행 중 8,382행(71%)이 「직접 방문」으로 접혔다** —
채널별 체류시간이 통째로 과소집계됐다. `page` 컬럼의 #14와 **완전히 같은 병**이다.

⚠️ **`page-labels.js`가 아니라 `supabase-client.js`에 있다** — 로드 순서가 `supabase-client.js`
→ `page-labels.js` → `script-nav.js`라서 문제없다(14개 HTML 전수 확인, `scripts/verify-referrer.js` ①이 상시 검사).

---

## window._cottageSessionStart (supabase-client.js)

현재 세션 시작 시각 (Date.now() 값). `startSession()` 및 `visibilitychange` 탭 복귀 시 set. `kakao-auth.js`의 `openProfilePanel`에서 현재 세션 경과 시간 계산에 사용.

내부 cross-file 전역 — 외부 페이지에서 직접 호출하지 않음.

---

## 전역 커스텀 이벤트

| 이벤트 | 발화 | 수신 | detail |
|--------|------|------|--------|
| `cottage-likes-changed` | 공통 게임 상태 저장 결과에서 좋아요 또는 궁금해요 값이 바뀐 경우, 해당 회원의 창에서 발화하는 호환 이벤트 | `{ table, gameId, customName, added }` |
| `cottage-game-status-changed` | 센터모달·모임 보드·전체게임찾기가 재조회한다. 프로필 보드는 반응 저장 응답으로 해당 게임을 바로 갱신하고, 기록 변경 시 목록을 재조회한다. 기록 생성·수정·삭제와 반응 저장에서 발생하며 같은 사이트의 탭과 iframe으로 전달한다. | `{ reason:'record' }` 또는 `{ reason:'reaction', userId, gameId, customName, before, state }` |
| `cottage-meeting-changed` | 모임보드 이번주 게임 목록의 인원조건 select 변경 시(kakao-auth.js, `setMeetingVoteGameCondition` 성공 후) (2026-07-15) | index-page.js — 홈 "이번주 모임 진행 중" 미리보기는 `dayVotes`/`dayGames`를 초기 로드 시점 값으로 캐시해 렌더하므로(`openDateMeetingModal`이 실시간 DB 재조회 안 함) 이 신호 없이는 "이날 모임 한눈에 보기" 모달이 갱신되지 않음. 수신 시 `_meetingReload?.()`(=loadWeek) 호출. club-schedule.html은 아직 미구독(자체 reload 함수 부재, 후속 과제) | `{ reason:'condition' }` |

> 카탈로그 게임의 `gameId`는 슬러그다. 직접 입력 게임은 `gameId=null`과 `customName`으로 온다.

---

## 크로스파일 의존관계 (전역 변수 전체)

| 전역 | 정의 파일 | 사용 파일 |
|------|----------|----------|
| `window.CottageDB` | supabase-client.js | game-sheet.js, kakao-auth.js, game-reviews.js, index-page.js, achievements.js, day-detail.js, play-records-utils.js, club-history.html, club-intro.html, club-schedule.html, requests.html, requests-admin.html 등 (**script-nav.js는 미사용** — 2026-07-18 감사에서 정정) |
| `window._cottageSess` | supabase-client.js | kakao-auth.js |
| `window._cottageSessionStart` | supabase-client.js | kakao-auth.js |
| `window.escH` | supabase-client.js | 전체 |
| `window.resizeImageFile` | supabase-client.js | play-records-utils.js (optional) |
| `window.normalizeNick` | supabase-client.js | play-records-utils.js, game-reviews.js, index-page.js, club-history.html. trim·모든 공백 제거·소문자화한 participant identity 키. 회원 링크와 player_names 정확 토큰 판정은 profiles의 nickname·real_name 및 같은 stable user_id의 `member_intros.nickname` 별칭을 함께 보되, 같은 키가 여러 회원이면 호출부는 자동 연결하지 않는다 |
| `window.getKakaoUser` | kakao-auth.js | game-sheet.js, game-reviews.js, index-page.js, day-detail.js, supabase-client.js, requests.html, club-history.html, club-intro.html, club-schedule.html, guide.html 등 (**script-nav.js는 미사용** — 2026-07-18 감사에서 정정) |
| `window.kakaoLogin` | kakao-auth.js | game-reviews.js, 각 페이지 |
| `window.kakaoLogout` | kakao-auth.js | 각 페이지 |
| `window.promptNicknameChange` | kakao-auth.js | 각 페이지 |
| `window.isOwner` | kakao-auth.js | requests-admin.html |
| `window.openCottageGameAddSearchModal(opts)` | kakao-auth.js | club-intro.html | 공용 게임 검색·직접입력 모달. 호출부가 `inList`, `onAdd`, 선택적 `onRemove`로 자기 목록 상태와 저장 시점을 정한다 |
| `window.parsePhotoUrls` | play-records-utils.js | game-reviews.js, club-history.html, index-page.js |
| `window.buildPhotoHtml` | play-records-utils.js | game-reviews.js, club-history.html, index-page.js |
| `window.openLightbox` | play-records-utils.js | game-reviews.js, club-history.html |
| `window.openRecordLightbox` | play-records-utils.js | game-reviews.js, club-history.html, index-page.js |
| `window.getGameKeyById` | play-records-utils.js | kakao-auth.js, day-detail.js, game-reviews.js, index-page.js |
| `window.attachAc` | play-records-utils.js | game-reviews.js |
| `window.initTagInput` | play-records-utils.js | game-reviews.js |
| `window.toInitials` | play-records-utils.js | game-reviews.js |
| `window.hangulMatch` | play-records-utils.js | game-reviews.js |
| `window.checkAchievements` | achievements.js | supabase-client.js (recordGamePlay, submitRating 후 호출) |
| `window.CottageAchievements` | achievements.js | kakao-auth.js (패널 섹션 빌드). 노출: checkAchievements, buildCodexSection(userId) → `{html,playedCount,totalGames}`, buildCharacterSection(userId,nickname,preStats) → `{html,earnedCharCount,charTotal}`, buildAchievementsSection(userId,nickname,preStats) → `{html,achCount,achTotal}` **(순수 read-only 빌드 — 2026-07-16 R6부터 write 없음)**, grantRetroAchievements(userId, stats) **(명시적 write: 카운트 충족했으나 미트리거된 업적을 소급 insert. stats.achievements를 in-place 갱신. 호출부에서 `!readOnly`일 때만 호출)**, handleRepCardSelect, buildTitleSection → `{html,earnedIds,titleTotal}`, handleRepTitleSelect, getTitleById(id), getCharacterPath(achId), `hydrateIdentityIcons(root)`(idempotent batch hydrate; node 연결·현재 user_id를 재확인해 stale async 결과를 버림), `invalidateIdentityIcons(userId, repAchievementId)`(대표 변경 뒤 cache 갱신·현재 document refresh의 단일 경로), getCharacterName(achId), fetchUserStats(userId, nickname), findNextAchievement(preStats) → `{emoji,name,gap,unit}` or null. `data-identity-user-id` host는 stable ID만 쓰고, historical participant는 exact·unique resolver가 확정한 경우에만 이 attribute를 받는다. (2026-07-15 R3: 4개 build 함수 모두 문자열 대신 `{html,...}` 객체 반환으로 통일 — 호출측 HTML regex 스크래핑(`_safeInt`) 제거 목적. 2026-07-16 R6: 소급지급 side-effect를 buildAchievementsSection 밖으로 분리 → readOnly 열람 시 대상 유저 DB write 방지) |
| `window.gameData` | cottage-games-data-output.js | game-display-adapter.js, game-sheet.js, owned-games-page.js, index-page.js |
| `window.COTTAGE_GAME_ABBR_BY_NAME` | cottage-games-data-output.js | day-detail.js (직접입력 게임 막대·룰렛 약칭) |
| `window.COTTAGE_GAMES` | game-display-adapter.js | game-reviews.js, day-detail.js |
| `window.formatCondLabel` | day-detail.js | club-schedule.html (Step 3 칩) |
| `window._condSelWidth` | day-detail.js | kakao-auth.js (모임보드 `.mb-cond-select`) — `(label) => 'Npx'`. 네이티브 select가 가장 긴 옵션 기준으로 폭 고정되는 문제 회피, 선택 라벨 길이 기준 동적 폭 계산(2026-07-15) |
| `window.formatVoteHour` | day-detail.js | `(h, {compact}?) => string`. meeting_votes.time_start/end(017부터 30분 단위, `.5`=30분)를 "9시"/"9시30분"로. `compact:true`면 "9"/"9:30"(막대 안처럼 좁은 자리용). club-schedule.html에서 호출(day-detail.js가 항상 먼저 로드됨). ⚠️ **kakao-auth.js는 이 전역에 기대지 않는다** — day-detail.js를 안 불러오는 페이지(club.html·requests.html 등)에서도 모임보드 미니바가 뜨므로, `_buildMiniBarWeekHtml` 안에 로직이 같은 지역 헬퍼(`_fmtVoteH`)를 따로 둔다(크로스파일 갭 회피, 2026-07-28). |
| `window.CottageGameView` | game-display-adapter.js | game-sheet.js, owned-games-page.js, index-page.js, script-nav.js |
| `window.getAllGamesArray` | game-sheet.js (전역 함수선언, 무인자·`{key,...game}`) | script-nav.js, index-page.js, owned-games-page.js |
| `window.SUPABASE_CONFIG` | supabase-config.js | supabase-client.js |
| `window.COTTAGE_PAGE_SLUG` / `COTTAGE_PAGE_LABELS` / `COTTAGE_ACTIVE_VIEWS` / `COTTAGE_PAGE_LABELS_BY_PATH` | page-labels.js | script-nav.js, supabase-client.js(`_startAnonHeartbeat`), requests-admin.html (script-nav.js 로드 직전 필수) |
| `window.renderDayDetailHTML` | day-detail.js | 일정 상세 블록 HTML 반환 `({ date, timeStart, timeEnd, wantGames, learnGames })`. 모달/인라인 공용. |
| `window.openDayDetailModal` | day-detail.js | 레거시 — 직접 데이터 전달 방식으로 개인 일정 모달 열기 `(opts)`. |
| `window.openDateScheduleModal` | day-detail.js | 개인 날짜 상세 `(userId, voteDate)`. `getProfileBoardData`의 평소 유형·복수 깊이·경험과 해당 날짜 `meeting_votes`/`meeting_vote_games`의 오늘 유형·깊이·성향·모집 문구·게임을 **평소/오늘 두 구획**으로 표시한다. 프로필 조회 실패는 평소 빈 상태로만 처리해 날짜 상세를 유지한다. 대표 게임(`is_priority`)·인원 조건(`player_condition`)은 기존처럼 본인만 편집하고 타인은 readOnly다. |
| `window.openDateMeetingModal` | day-detail.js | 날짜 전체 집계 모달 `(voteDate, votes, voteGames, opts?)`, 화면명은 `모임 조율`. 홈·본 플래너의 `모임 조율`에서 호출한다. 날짜·닫기는 본문 스크롤 밖의 컴팩트한 헤더에 두며, 닫기는 헤더 우측 × 하나다. 헤더 아래 본문은 `모임 현황 → 인원 조율 → 참여자별 상세` 순서다. 모임 현황에는 참여 인원·최대 시간 겹침·선호 유형·공통 게임을 보이고, 인원 조율에는 기존 룰렛과 미참여자의 플래너 등록 진입을 둔다. 게임 투표는 DB/API 설계·승인 전까지 이 API의 범위가 아니다. 참여자별 상세 카드는 `getProfileBoardData`의 평소 유형·깊이·경험과 그날 시간·동반·오늘 성향·게임·희망 인원 조건을 바로 표시하며, 별도 `openDateScheduleModal`로 열리지 않는다. 로그인 본인 카드의 기존 오늘 게임 행에서만 `setMeetingVoteGameCondition`으로 희망 플레이 인원을 즉시 편집하며, 게임 추가·삭제·대표 지정은 플래너 편집에 남긴다. 로그인했지만 미참여이고 `voteDate>=오늘`일 때만 인원 조율 영역의 등록 버튼이 `openPlannerModal({edit:voteDate, onDirtyClose})`을 이 모달 위에 겹쳐 열며, 저장 후 최신 데이터로 다시 그린다. 외곽은 참여자 수와 무관하게 compact 고정 크기이며 본문만 스크롤한다. `opts`는 내부에서 안 읽고 재오픈 시 그대로 전달만 함(DD4). |
| `window.buildBarsInCard` | day-detail.js | 주간 카드/홈 미리보기 시간 막대 HTML 반환 `(dayVotes, voteGames, myVote, includeCoordinationSummary=false)`. 마지막 인자가 true인 플래너 날짜 카드는 참여자 카드 아래에 날짜별 `모임 현황` 요약을 붙이고, 그 아래 `모임 조율` 진입 버튼이 온다. myVote=null이면 is-mine 강조·수정삭제 버튼 없음. **지난 날짜(`vote_date < 오늘`)면 내 막대여도 ✎/✕를 렌더하지 않는다** — 플래너 iframe이 `cottage-edit`을 `ds >= 오늘`에서 버려 눌러도 무반응이던 자리(2026-07-22). 막대 자체는 그대로 그린다(보기 허용). club-schedule.html·index-page.js·openDatePreviewModal에서 호출. |
| `window.openDatePreviewModal` | day-detail.js | 하루치 미리보기 센터모달 `(dateStr, dayVotes, dayGames, myVote?, onChange?)` — buildBarsInCard 재사용, 그날 참여자 막대그래프. 우상단 ✕로 닫기. 현재 플래너·홈·하루치 카드 본문은 모임보드로 통일하며, 이 모달은 기존 호환 진입점/날짜 미리보기 용도로 유지한다. |
| `window.openPlannerModal` | day-detail.js | **공용** 모임 플래너 센터모달(전 페이지, `#__plannerModal`). `(opts)`: `weekOffset`(주차), `register`/`edit`(date), `onDirtyClose`(저장 후 닫힘 콜백). club-schedule.html?embed=true를 iframe으로 띄우고 open 시 목표 상태 전체 선언(cottage-reset-week/register/edit). 호출부: 모임보드 `＋ 참여 등록`(register)과 일정별 ✎(edit), `openDatePreviewModal`·`openDateMeetingModal`의 등록/수정 버튼. ⚠️ **`edit`/`register`가 있으면(quick-entry) 박스를 즉시 안 연다** — club-schedule.html이 시트를 실제로 그린 뒤 보내는 `cottage-sheet-shown`을 받은 시점에만 연다(`_pmAwaitingReveal`) + `.planner-modal-overlay`에 `is-quick-entry` 클래스를 얹어 박스를 풀블리드·투명화한다(안쪽이 하단 바텀시트뿐이라 고정 크기 박스를 그대로 쓰면 빈 카드처럼 남는 레이아웃 갭 방지, 2026-07-30). `weekOffset`만 있는 일반 오픈은 이 신호를 안 보내므로 기존처럼 즉시 연다. |
| `window.formatCondLabel` | day-detail.js | `(cond, game_id)` → 인원 조건 표시 문자열. `'best'`/`'recommended'`는 COTTAGE_GAMES에서 실제 인원 배열 조회 후 포맷(`베스트 4인` / `추천 3~4인` / `베스트 3·5·6·8인`). 데이터 없으면 `베스트인원`/`추천인원` 폴백. `'any'`→`''`. `'2'`/`'3'`/`'4'`/`'5+'`→`'N인'`. club-schedule.html Step 3 칩 레이블에서 호출. |
- 관리자/로컬 제외 기준은 유지한다.

`openProfilePanel`의 네 보드 서브시트와 별도 기능인 `수집 보드`도 특정 사용자 보드 내부 화면이므로 `_openSubSheet`의 공통 사용자 identity back header(대표 캐릭터+닉네임)를 사용한다. 하위 보드 header의 왼쪽 전체 `< 캐릭터 닉네임` 영역은 해당 사용자 내보드 메인으로 돌아가며, 수집 보드를 메인 보드 IA 메뉴에 추가하는 계약은 아니다. 내보드 메인은 큰 identity로 시작하고 스크롤 후에만 `내 보드` compact header를 표시한다.


## 공통 게임 상태 · 037

| CottageDB 함수 | 계약 |
|---|---|
| `getGameStatuses(gameId)` | 게임 한 종의 회원별 상태와 표시 닉네임을 반환한다. 슬러그와 BGG ID, 정확한 직접 입력명을 받는다. |
| `getUserGameStatuses(userId)` | 지정 회원의 전체 게임별 상태를 일괄 반환한다. 같은 페이지에서 진행 중인 동일 회원의 조회를 공유하고, 일시적인 연결·서버 오류는 최대 두 번 재시도한다. 반응·기록 변경 이벤트는 기존 진행 중 조회의 공유를 해제한다. `played`, `liked`, `curious`, `has_record`, `played_at`을 사용한다. |
| `getMyGameStatus(gameId, userId)` | 한 회원의 게임 상태를 반환한다. 반응과 기록이 모두 비어 있으면 `null`이다. |
| `setMyGameStatus(userId, gameId, customName, reaction, enabled)` | 명시적인 상태를 서버에 저장하고 성공한 결과만 발행한다. 실패하면 `{error}`를 반환한다. 카카오 확인이 필요할 때는 원래 회원과 저장할 값을 담은 `intent`도 반환한다. 상태 키는 `liked`, `curious`, `played`다. |
