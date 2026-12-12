# Debugging History

## 2026-12-11 - 기존 회원의 재방문이 신규 가입으로 기록됨

증상:

- 신소현 회원이 12/3·12/5·12/8 세 번 "새로 가입했어요" 알림에 나왔다. 프로필 행은 12/3에 한 번 만들어진 뒤 그대로였고, 같은 기기(session_key)에서 방문한 날마다 `signup_complete`가 쌓였다. 2026-08에도 3명이 같은 형태로 잡혀 전체 62건 중 7건이 중복이었다.

원인:

- `upsertProfile`이 `profiles`를 조회해 행이 없으면 신규로 판정했다. 위 회원들의 기기에서는 행이 있는데도 조회가 오류 없이 빈 결과로 돌아온 날이 있었다. 브라우저가 가입 당일의 빈 응답을 재사용했다는 가설은 응답 헤더를 확인하지 못해 미확정이다.

수정과 검증:

- 조회가 비었을 때 `ignoreDuplicates` insert로 실제 행 생성 여부를 확인해 신규를 판정하고, 기존 회원이면 닉네임·본명을 싣지 않는다. 새 회원 알림은 회원별 최신 1건만 묶는다.
- Chromium에서 Supabase 응답을 모의해 빈 조회의 기존 회원·신규 회원·정상 조회 세 경우의 쓰기 요청과 이벤트를 확인했다. 중복 이벤트 7건(id 2663·2795·2852·2939·3596·8942·9137)은 사용자가 SQL Editor에서 삭제했고, 이후 `signup_complete` 55건·55명으로 회원당 1건임을 확인했다(2026-12-11).

교훈:

- 이벤트처럼 한 번만 생겨야 하는 기록은 조회 결과가 아니라 DB가 확정한 쓰기 결과로 판정한다.

재발(2026-12-12):

- 수정 배포 다음 날 같은 기기(session_key 동일)에서 신소현 회원의 `signup_complete`(id 9580)가 다시 기록돼, 이미 읽은 가입 알림이 NEW로 다시 떴다. 진입 경로(카카오 링크 등)와는 무관하다. 새 코드에서는 기존 행이면 insert가 행을 돌려주지 않으므로, 그 기기가 수정 전 스크립트를 실행했을 가능성이 크지만 확인하지 못했다.
- 알림 쪽은 기록 원인과 무관하게 막도록, 회원별로 **첫** `signup_complete`를 30일 창 밖까지 조회해 읽음 키와 날짜로 쓰고 첫 가입이 창보다 오래된 회원은 제외한다. 중복 이벤트가 생겨도 읽음 키가 바뀌지 않는다. 실데이터 읽기 전용 검사에서 12/5 이후 읽음 상태면 신소현 항목이 `new_member:8725`(12/3)·NEW 아님으로 나왔다.

## 2026-12-11 - 공개 저장소에 추적된 로컬 설정 파일의 API 키

증상:

- 공개 저장소에서 git이 추적하던 `.claude/settings.local.json`의 권한 허용 목록에, 명령 예시와 함께 Anthropic API 키가 평문으로 남아 있었다.

원인:

- `.gitignore`에 `.claude/settings.local.json`이 있었지만, 이 파일이 `73e565d`(2026-12-08)에서 이미 커밋된 상태였다. git은 이미 추적 중인 파일에는 `.gitignore`를 적용하지 않는다.
- Claude Code는 사용자가 허용한 명령을 원문 그대로 권한 목록에 저장한다. 키를 환경변수로 넣는 명령을 허용하면 그 명령 속 키도 함께 저장된다.
- 같은 문제를 이전에도 발견해 키를 폐기했지만 이 문서에 기록하지 않아, 원인 파일이 계속 추적되는 상태로 남았다.

해결:

- 키는 이미 폐기되어 있음을 사용자가 확인했다. 키를 폐기했으므로 git 기록은 다시 쓰지 않는다.
- `git rm --cached`로 `.claude/settings.local.json`을 추적에서 뺐다. 공유 설정 `.claude/settings.json`에는 훅과 프로젝트 공통 권한만 둔다(`8c916f4`).

재발 방지:

- 비밀값·API 키·기기별 절대 경로는 커밋하지 않는다. 기기별 권한 목록은 추적하지 않는 `settings.local.json`에만 둔다([CLAUDE.md](../CLAUDE.md)).
- `.gitignore`에 넣은 파일은 `git ls-files <경로>`로 실제로 추적되지 않는지 함께 확인한다.
- 키가 노출되면 먼저 폐기하고, 폐기 사실과 원인 파일 정리를 이 문서에 남긴다.

## 2026-09-10 - Home record-more briefly reveals the default input tab

증상:

- 홈 최근 플레이의 `기록 더보기`를 누르면 기록 센터모달 안에서 `기록 남기기`가 잠깐 보인 뒤 정상 `기록 보기`로 전환됐다.

원인:

- 로그인 뒤 미리 로드하는 `game-reviews.html?embed=1&tab=input`의 기본 탭은 `input`이다.
- 부모 `openModal('records')`가 모달을 먼저 표시하고, iframe의 `cottage-hub-ready` 수신 시 loader를 제거한 다음 `cottage-switch-tab(records)` 메시지를 보냈다. 따라서 기본 input이 탭 전환보다 먼저 visible이 됐다.
- 이 순서는 `bfe512a9` (2026-07-04, pending tab 보존 수정)에서 들어왔고, `4de24a3a` (2026-09-09, Modal Stack Host 도입)가 기존 fade/slide를 제거하면서 한 프레임이 눈에 보이는 회귀가 됐다.

해결:

- 부모는 탭 전환을 요청한 뒤 iframe의 `cottage-hub-tab-ready` 응답을 받을 때까지 loader를 유지한다.
- iframe은 실제 탭 전환 직후 해당 완료 메시지를 부모에 보낸다. 기본 input surface는 loader 아래에만 존재하고 사용자에게 표시되지 않는다.
- 구현: `47bbd345` (`assets/js/index-page.js`, `assets/js/game-reviews.js`, `scripts/verify-record-modal-ux.js`).

실패한 시도:

- `1f4821a1`에서 record iframe의 `game-sheet` ancestor presentation capability를 제거했다. 이는 다른 local/parent renderer 경로를 겨냥한 오진으로, 사용자가 지적한 `기록 남기기 → 기록 보기` 탭 전환 증상과 맞지 않았다. 다음 커밋에서 원래 capability 계약을 복원했다.

재발 방지:

- preloaded iframe의 기본 화면과 사용자가 요청한 화면이 다르면, 부모 modal visibility/loader 해제는 iframe의 실제 view-ready 응답 뒤에만 수행한다.
- modal animation을 제거하거나 즉시 표시로 바꾸기 전에는 loader 제거, iframe ready, tab/view 전환, first visible paint의 순서를 함께 확인한다. animation으로 중간 화면을 감추지 않는다.
- `node scripts/verify-record-modal-ux.js`가 record root capability와 tab-ready handshake를 모두 확인한다. 실제 사용자 경로의 화면 재확인은 별도로 필요하다.

## 2026-09-09 - Modal Stack 작업의 설계 과잉과 측정 지연 postmortem

현상:

- 최초 요구는 복잡한 framework가 아니었다. 기존 center modal A 위에 별도 기능 modal B가 필요하면 같은 표준 크기의 B를 한 장 더 올리고, A의 DOM·scroll·선택 상태는 보존하며 B를 닫은 뒤 A가 그대로 보이면 됐다.
- 내 보드 → 프로필 보드/모임 보드는 내 보드 안의 local navigation이고, 게임정보 → 게임위치/게임안내는 실제 drill-down이라 각각의 ←가 원래 화면으로만 돌아가야 했다.
- 그러나 iframe 안에서 기존 독립 modal renderer를 그대로 열면 작은 inset modal이 다시 생기고, 일부 child는 첫 visible frame에 우하단에서 출발해 보였으며, 프로필 작성·수정 wizard의 X는 root까지 닫는 것처럼 보였다.

잘못된 가설:

- 문제의 주된 원인이 Modal Stack Host의 containing block, `position: fixed`, portal/body root, transform, click bubbling이라고 먼저 판단했다.
- 모든 center modal 관계를 같은 ← back-stack으로 일반화했다가, 별도 기능 overlay와 실제 drill-down/local navigation의 UX 차이를 늦게 분리했다.
- overlay의 × 의미도 “현재 한 장 pop”과 “현재 modal experience 전체 종료” 사이에서 코드·문서 정책을 실제 경로 검증보다 먼저 확정하려 했다.
- 실제 사용자 재현 경로가 아닌 `전체보기 → 게임정보` 같은 대체 경로가 정상이라는 결과를 A의 부재처럼 취급해, 원인 추적을 늦췄다.

시도:

- iframe 내부 작은 modal을 parent delegation으로 넘기고, 처음에는 한 장짜리 child frame으로 처리했다.
- child의 child까지 막으려 공통 Modal Stack Host(frame 배열, inert, 단일 backdrop, iframe 상태 보존)를 만들고 route/presentation을 일반화했다.
- 모든 child를 ←로 보던 구조에서 `overlay`와 `drilldown` presentation을 분리하고, 이후 ×의 종료 의미도 Host가 소유하도록 변경했다.
- A에 대해 absolute/fixed, containing block, portal/body root, transform-origin, topmost guard를 의심해 구조 변경을 시도했다.
- B에 대해 bubbling/click-through/pointerdown·pointerup 전달을 가정하고 stopPropagation, pointer capture, topmost guard 계열을 검토했다.
- profile wizard를 child로 이관하는 시도는 정상 콘텐츠가 흰 화면으로 열리는 회귀를 만들었고, portal/topmost 변경과 함께 rollback했다.
- rollback 뒤 Playwright/Chrome 런타임 계측을 도입했다. 자동화는 실제 외부 데이터 경로를 재현하지 못해, 사용자의 일반 Chrome에서 `?modalDebug=1` 로그를 받아 parent/iframe 값을 시간순으로 확인했다.

결과:

- framework를 먼저 일반화한 동안 원래 단순한 화면 모델(독립 overlay / 내 보드 내부 navigation / 게임정보 drill-down)이 코드의 presentation 규칙보다 뒤로 밀렸다.
- fixed/portal 구조 변경은 A를 해결하지 못했고, profile wizard white-screen이라는 별도 회귀를 만들었다. 회귀 변경을 기반으로 추가 패치를 쌓지 않고 rollback한 것은 맞았지만, 처음부터 geometry를 측정했으면 피할 수 있는 비용이었다.
- B도 일반적인 event propagation 문제가 아니라 parent chrome ownership 문제였으므로, bubbling 차단만 추가했으면 잘못된 층을 고치게 됐을 것이다.
- 정적 검사와 코드 계약은 syntax·참조·선택자 존재만 확인했을 뿐, 첫 visible frame, 실제 hit target, iframe boot 시점, 사용자 경로의 UI 결과를 보장하지 못했다.

확인된 사실:

- A의 canonical reproduction은 `홈 → 프로필페이지 미리보기 → 내 보드`다. Host layer는 append 직후부터 `0,0,362.4×591.2`, Host shell/iframe은 `10,36,342.4×543.2`이고 transform도 `none`이었다. Host 외곽은 첫 프레임부터 정상이었다.
- 실제 이동 주체는 iframe 내부에서 재사용한 `.profile-panel-box.center-modal-shell`이었다. Host가 이미 소유한 `10px / 36px / 12px` outer geometry를 이 panel이 독립 modal 규칙으로 다시 적용했다. 즉 `outer Host center geometry + inner reused center-modal geometry`의 이중 적용이 직접 원인이었다.
- `body.guide-child-mode .profile-panel-box`를 iframe `0,0` 전체(`position:absolute; inset:0; width:auto; height:auto`)로 채우자 내 보드 child의 우하단 시작이 실제 화면에서 사라졌다. 이 원인을 처음부터 확인했으면 portal/fixed 같은 큰 구조 변경은 필요 없었다.
- B에서 iframe 내부 wizard X는 `display:none`/`0×0`이었고, 사용자가 누른 좌표의 실제 hit target은 부모 `#memberProfilesClose`였다. click-through가 아니라 같은 물리 좌표를 공유한 parent chrome ownership 문제였다.
- wizard open/close 상태를 parent에 전달하고, wizard가 열린 동안 부모 X가 root를 닫지 않고 기존 iframe `closeWizard()` 경로를 요청하게 하자 사용자가 실제 화면에서 해결을 확인했다.

다음 시도 조건:

- 사용자 재현 경로와 같은 viewport를 먼저 canonical reproduction으로 고정한다. 대체 경로의 정상 결과로 부재 판정을 하지 않는다.
- 위치/크기 문제는 Host → iframe → 실제 panel → 직계 wrapper → overlay 순서로 생성 직후·첫 rAF·둘째 rAF·load·visible·transitionend의 rect와 computed style을 비교하기 전에는 fixed/portal/containing-block 구조를 다시 바꾸지 않는다.
- 특히 `padding`, `margin`, `inset`, `top/right/bottom/left`, `width/height`, `position`, `transform`, `align-items`, `justify-content` 및 nested-modal용 잔여 geometry를 먼저 배제한다.
- 이벤트 문제는 `elementFromPoint()`와 pointerdown/pointerup/click의 capture·bubble target, 실제 close 함수 호출 순서를 기록하기 전에는 stopPropagation/pointer capture/deferred removal을 추가하지 않는다.
- 같은 가설 계열을 다시 쓰려면 이전과 다른 측정 근거가 있어야 한다. 두 번 실패한 계열은 세 번째부터 계측이 선행 조건이다.

재발 방지:

- 사용자 관점의 화면 모델을 먼저 명시한다: 별도 독립 modal overlay, local internal navigation, drill-down을 같은 stack 규칙으로 강제로 취급하지 않는다.
- parent가 viewport geometry를 소유하면 child renderer는 iframe/container의 `0,0,100%`만 소유하고 같은 center-modal geometry를 재적용하지 않는다.
- 첫 visible frame 버그는 최종 rect 한 번으로 판정하지 않는다. class 적용 전후와 iframe lifecycle을 포함한다.
- 이벤트가 이상해 보여도 propagation부터 고치지 않고 hit target과 chrome ownership을 확인한다.
- 실제 UI가 아직 해결되지 않았으면 API/문서 정책을 확정된 해결책처럼 쓰지 않는다. 정적 검사 통과는 `코드 수정 완료`일 뿐 `실제 UI 검증 완료`가 아니다.
- 최소 수정은 페이지별 숫자 덮어쓰기가 아니라, 측정으로 확인된 공통 책임 경계 하나를 고치는 것을 뜻한다.

### 후속 세션 재현·검증 필요 항목 — 이번 postmortem에서 수정하지 않음

- 추천게임찾기 → 게임 더 찾기 → 전체보기의 고정헤더가 사라지는 문제.
- 전체보기 → 게임정보 종료 시 부모까지 같이 닫히는 문제.
- 플레이기록 → 게임정보 종료 동작.
- 플래너 → 내 보드 종료 동작.
- 내 보드 하위 보드의 최하단 overscroll / sticky header 끌림.

각 항목은 이번 세션의 해결 완료로 취급하지 않는다. 다음 세션에서는 해당 실제 경로·viewport·target을 각각 고정하고, shared Host 문제인지 local renderer 문제인지 계측으로 분리한 뒤 최소 수정한다.

각 항목이 실제로 해결되면 이 목록에서 지우지 않고, 해당 항목 아래에 **최종 원인**, **최종 해결 방식**, **실제 화면 검증 결과** 세 가지만 추가해 `미해결 → 해결 완료` 기록으로 마감한다. 이후 Markdown 정리에서는 현재 확정된 UX/구조 원칙만 DESIGN_RULES·PROJECT_STRUCTURE 등 해당 정본에 남기고, 오늘의 실패 과정·폐기된 가설·중간 정책(예: `모든 child는 ←`, `X = 전체 stack 종료`)은 이 문서에만 보존한다.

모든 작업의 일지가 아니다. 실패한 시도·rollback·잘못된 가설 중, 같은 공통 구조에서 다시 반복할 위험이 있는 것만 기록한다.

## 2026-09-08 - 상태 축약으로 인한 조기 완료 판정

현상:

- `PROJECT_STATE.md`의 “메인 모임 미리보기의 모임원 프로필 링크”를 기존 참여자 이름의 프로필 보드 링크로 해석해, 새 CTA와 모달 진입 요구가 이미 충족됐다고 조기 완료 처리했다.

잘못된 가설:

- 상태 문서의 축약 키워드가 기존 코드의 같은 이름 경로와 일치하면, 원래 요청의 위치·행동·결과도 일치한다고 보았다.

시도:

- 기존 참여자 이름 링크를 근거로 state를 완료 상태로 갱신했다.

결과:

- 홈 `플래너 보기` 주변의 새 CTA, 모임원 프로필 페이지 modal 진입이라는 실제 요구를 누락했다.

확인된 사실:

- 상태 문구는 진입점·행동·사용자 결과가 빠지면 기존 기능 확인과 신규 기능 추가를 구분할 수 없다.

다음 시도 조건:

- 축약 상태가 둘 이상으로 해석되면 연결 Plan 또는 원 사용자 요구를 복원하기 전에는 기존 코드 경로를 완료 근거로 쓰지 않는다.

재발 방지:

- 상태에는 화면의 진입점, 사용자 행동, 보이는 결과를 함께 기록한다.
- 모호한 상태는 열린 상태로 남기고 키워드 일치만으로 정답 경로를 확정하지 않는다.

## 2026-09-08 - 사용자 지정 비교 대상 대신 대리 요소 측정

현상:

- 사용자는 게임 도감의 가이아프로젝트·다윈의여정 항목이 위로 이동한다고 했지만, 초기 진단에서는 증상이 없다고 판단했다.

잘못된 가설:

- 사용자가 지목한 게임 항목 대신 도감 섹션 시작줄·헤더·버튼과 `.profile-panel-body`의 `scrollTop`으로 같은 현상을 판정할 수 있다고 보았다.

시도:

- 대리 요소와 잘못된 scroll container를 먼저 측정했고, 실제 핸들러의 `.profile-subsheet-body` 확인도 늦었다.

결과:

- 사용자가 보던 이동을 놓쳤다. 이후 첫 게임 항목을 직접 측정해 `471 → 468px` 이동과 접힌 미리보기·펼친 목록의 시작 여백 차이를 확인했다.

확인된 사실:

- 사용자 지정 target의 viewport rect와 실제 조상 scroll container를 대리 지표로 바꾸면 증상 자체를 부정하게 될 수 있다.

다음 시도 조건:

- target의 클릭 전후 `getBoundingClientRect().top`, target DOM, 조상 scroll container, 렌더 경계를 확인하기 전에는 section/header/`scrollTop` 보정 가설을 세우지 않는다.

재발 방지:

- UI 이동 진단은 `증상 → target → 이벤트 → 실제 scroll container → 전후 viewport rect` 순서로 시작한다.

## 2026-08-27 - 스크린샷의 실제 화면 대신 이전 요청 대상을 고정

현상:

- 이후 스크린샷에는 `pages/info/about.html`과 본문이 한 글자 폭으로 붕괴한 증거가 있었지만, 문제를 추천 패널로 계속 분류했다.

잘못된 가설:

- 초기 추천 목록 요청의 대상이 후속 스크린샷에서도 그대로 유효하다고 보았다.

시도:

- 주소와 열린 화면을 먼저 식별하지 않고 이전 대상 가설에 맞춰 원인을 찾았다.

결과:

- 화면의 실제 오류와 다른 경로를 조사했다.

확인된 사실:

- 스크린샷에는 현재 URL·뷰포트·열린 화면·비교 기준이 있으며, 이전 대화의 대상보다 우선하는 증거다.

다음 시도 조건:

- 스크린샷을 받은 뒤 URL, 뷰포트, 열린 화면, 비교 기준을 식별하기 전에는 기존 가설의 대상 페이지를 유지하지 않는다.

재발 방지:

- 스크린샷 증거를 현재 가설과 먼저 대조하고, 불일치하면 대상 분류부터 수정한다.

## 2026-08-27 - 비활성 media query를 수정한 반응형 UI 진단

현상:

- 추천 목록 패널에서 PC용 `max-width`를 연속 수정했지만 360px 검증 화면은 바뀌지 않았다.

잘못된 가설:

- 수정한 PC media query가 현재 모바일 검증 뷰포트에도 적용된다고 보았다.

시도:

- 활성 여부를 확인하지 않고 `@media (min-width:720px)` 내부 규칙을 반복 수정했다.

결과:

- 화면 변화가 없었고, 실제 검증 조건과 수정 규칙이 맞지 않았다.

확인된 사실:

- 반응형 문제에서 규칙 자체보다 현재 뷰포트에서 해당 media query가 활성인지가 먼저 확인되어야 한다.

다음 시도 조건:

- 수정 전 검증 뷰포트, 활성 media query, 대상 요소의 실제 `getComputedStyle()`을 확인한다.

재발 방지:

- 다른 breakpoint의 규칙을 수정할 때는 그 breakpoint에서 따로 검증한다.

## 2026-08-31 - 센터모달 렌더 경계와 scroll target을 추측으로 판단

현상:

- 기록 센터모달 작업에서 iframe 렌더 경계와 sticky 위치가 잘못 판단됐고, 같은 영역의 부분 패치가 반복됐다.

잘못된 가설:

- 부분 코드와 정적 검사만으로 iframe 경계, sticky 상위 여백, 최종 scroll 위치를 충분히 알 수 있다고 보았다.

시도:

- 구조 문서를 선독하지 않은 채 수정했고, 이벤트 capture/첫 `requestAnimationFrame` 값을 최종 상태로 취급했다. `scrollTop`을 보정 목표로 삼아 부호도 반대로 적용했다.

결과:

- 원인 파악과 수정 횟수가 불필요하게 늘었고, 사용자가 고정되어 보길 기대한 target header의 viewport 위치를 놓쳤다.

확인된 사실:

- iframe·sticky·scroll 문제는 문서상 렌더 경계와 실제 target의 안정 시점 viewport rect를 함께 확인해야 한다.

다음 시도 조건:

- 관련 구조 문서, 실제 scroll container, 안정 렌더 이후 target rect를 확인하기 전에는 같은 영역을 다시 패치하지 않는다.

재발 방지:

- 공통 UI는 구조 선독 → 런타임 계측 → 최소 수정 순서로 진행하며, 첫 animation frame을 최종 상태로 단정하지 않는다.

## 2026-09-08 - Modal Stack child 첫 프레임 우하단 시작

현상:

- 사용자는 modal → modal 전환에서 최상단 child가 최종 위치와 달리 첫 순간에는 부모 modal의 우하단/내부 위치에서 시작한다고 확인했다.

잘못된 가설:

- Host child의 `absolute` 좌표계가 원인이며 `fixed` 또는 body 직계 portal로 바꾸면 해결된다고 추정했다.

시도:

- child layer/shell을 `fixed`로 바꾸고, 이어서 body 직계 portal로 mount하도록 변경했다.

결과:

- 실제 증상은 해결되지 않았다.
- `profile-wizard` child 이관과 결합되며 일부 프로필 작성·수정 wizard가 흰 화면으로 열리는 회귀가 생겼고, portal·topmost 변경은 rollback했다.

확인된 사실:

- 현재 코드만으로는 움직이는 대상이 Host outer shell인지, iframe 내부 기존 local component인지, iframe load/bootstrapping 시점인지 확정되지 않았다.
- container/containing block 가설은 실제 rect 측정으로 확인된 사실이 아니었다.

다음 시도 조건:

- 같은 재현 경로에서 Host layer/shell과 iframe 내부 local component의 `getBoundingClientRect()`를 생성 직후, 첫 rAF, iframe load, 다음 rAF에 각각 확보하기 전에는 fixed/portal/containing-block 구조를 다시 바꾸지 않는다.

재발 방지:

- shared modal의 첫 프레임 문제는 `transform`, `filter`, `perspective`, `contain`, animation keyframe, iframe lifecycle의 computed style/rect를 먼저 비교한다.
- outer shell과 local component 중 실제 이동 주체를 하나로 확정한 뒤 최소 selector만 수정한다.

### 2026-09-09 실제 계측·해결

- 재현 경로는 `홈 → 프로필페이지 미리보기 → 내 보드`로 확정했다. 이전의 `전체보기 → 게임정보` 미재현은 A 부재 근거가 아니었다.
- `frame-append`·첫/둘째 rAF에서 Host layer는 `0,0,362.4×591.2`, Host shell과 iframe은 모두 `10,36,342.4×543.2`였고 transform은 `none`이었다. Host outer shell은 첫 프레임부터 정상 위치였다.
- iframe 내부 `panel-visible`·다음 rAF에서 `.profile-panel-box.center-modal-shell`은 다시 `left:10px; top:36px; bottom:12px`를 적용받고 있었다. 직계 `.profile-panel`은 iframe 전체를 덮지만 `align-items:flex-end` 상태였다. 즉 이동/중복 좌표의 주체는 Host가 아니라 기존 독립 profile renderer의 두 번째 outer shell이었다.
- `body.guide-child-mode .profile-panel-box`만 `position:absolute; inset:0; width:auto; height:auto`로 바꿔 iframe 안에서 독립 center-modal 좌표를 재계산하지 않게 했다. padding 등 기존 board 본문 레이아웃은 보존했다.
- 사용자가 같은 경로에서 우하단 시작이 사라지고 부모 center shell을 처음부터 채우는 것을 실제 화면으로 확인했다.

## 2026-09-08 - 최상단 X가 아래 modal까지 닫힘

현상:

- 사용자는 프로필 modal 위 작성·수정 wizard의 X를 눌렀을 때 wizard뿐 아니라 뒤의 프로필 modal도 닫힌다고 확인했다.

잘못된 가설:

- 일반적인 click-through 또는 bubbling이 원인이므로 Host에 `stopPropagation`, pointer capture, topmost guard를 추가하면 해결된다고 추정했다.

시도:

- Host child layer의 pointer/click 소비와 root close topmost guard를 추가했다.

결과:

- 실제 event target을 측정하지 않은 상태에서 변경해 white-screen 회귀와 함께 rollback했다.

확인된 사실:

- profile root embed에서는 iframe 내부 `.intro-wizard-close`가 숨겨지고 부모 `#memberProfilesClose`가 같은 우상단 영역에 존재한다.
- profile child의 raw `board-wizard-modal`도 parent Host `.modal-stack-frame-close`와 같은 물리 좌표를 공유할 가능성이 있다.
- 이 충돌은 실제 `elementFromPoint()`·pointer/click target 기록 전에는 가능성일 뿐 확정 원인이 아니다.

다음 시도 조건:

- 각 재현 지점에서 `elementFromPoint()`와 pointerdown/pointerup/click capture·bubble target/currentTarget 로그를 확보하기 전에는 `stopPropagation`, pointer capture, deferred removal, topmost guard를 다시 추가하지 않는다.

재발 방지:

- nested modal close는 event propagation 가설보다 먼저 화면상 X 좌표의 실제 hit target과 iframe 경계를 확인한다.
- 회귀를 만든 close 정책 변경은 다음 시도의 기반으로 덧붙이지 않고 정상 상태로 복구한 뒤 다시 계측한다.

## 2026-09-08 - 공통 UI의 정적 검증과 실제 렌더 혼동

현상:

- 정적 검사와 코드 경로 검토만으로 shared modal UI가 해결된 것처럼 보고된 뒤, 사용자가 실제 화면에서 첫 프레임 위치·흰 화면·close 회귀를 확인했다.

잘못된 가설:

- syntax check, diff check, selector/호출 경로 검토가 실제 pointer·animation·iframe lifecycle 동작을 충분히 보장한다고 취급했다.

시도:

- 실제 브라우저 연결이 없는 상태에서 구조 변경을 진행하고 정적 결과를 근거로 완료에 가까운 표현을 사용했다.

결과:

- 실제 렌더 회귀를 놓쳤고, 사용자가 후속 회귀를 하나씩 찾아내는 흐름이 생겼다.

확인된 사실:

- 정적 검사는 문법·참조·CSS 선언 확인만 보장하며 rect, hit target, animation 첫 프레임, iframe load 순서는 보장하지 않는다.

다음 시도 조건:

- 실제 브라우저 측정이 불가능하면 `코드 수정 완료 / 실제 UI 검증 미완료` 외의 완료 표현을 쓰지 않는다.

재발 방지:

- 공통 UI 변경은 실제 렌더 검증 또는 사용자가 실행할 수 있는 전체 회귀 경로를 함께 제시한다.
- “가능성이 높다”와 “측정으로 확인했다”를 같은 수준의 근거로 보고하지 않는다.
## 2026-09-09 - Modal Stack / canonical functional surface 및 wizard scroll closure

증상:

- 추천게임 → 게임 더 찾기 → 전체보기에서 게임정보를 열면 parent 전체보기의 geometry를 보존하면서도 game-sheet가 parent modal 안의 작은 surface로 표시됐다.
- profile 작성·수정 wizard를 최하단까지 내린 뒤 계속 scroll하면 parent/root가 움직였다.

최종 원인:

- `position: fixed`인 game-sheet도 Host child iframe의 containing box 밖으로는 나갈 수 없었다. parent geometry 보존만으로는 child의 독립 geometry owner/layer를 확보하지 못했다.
- 실제로 움직인 scroll owner는 `.intro-wizard-body`가 아니라 embed root `html/body`였다. wizard body의 `overscroll-behavior`만으로는 그 root scroll 경로를 차단할 수 없었다.

최종 해결:

- Host child의 functional-surface request를 ancestor document에 이미 열린 동일 canonical game-sheet renderer로 portal하여, parent geometry는 건드리지 않고 child는 독립 surface geometry를 사용하게 했다.
- wizard lifecycle 동안 embed root scroll을 lock하고 wizard overlay를 iframe viewport 기준 `fixed`로 유지했다.

왜 이전 수정만으로 부족했는가:

- parent geometry preservation은 parent의 geometry owner 재분류를 막았지만, iframe 내부에 남은 child의 containing block/clipping은 해소하지 못했다.
- wizard body에만 `overscroll-behavior: contain`을 적용한 것은 실제 root scroll owner를 lock하지 못했다.

재발 방지:

- Independent Overlay는 parent geometry owner 보존과 child의 독립 outer layer/geometry owner를 함께 확인한다.
- nested scroll 문제는 child boundary CSS만으로 결론 내리지 않고 실제로 움직이는 document/root/panel/drag owner를 먼저 확정한다.

실제 화면 검증:

- 사용자 실화면에서 추천 전체보기의 geometry 유지, 독립 game-sheet 표시, 열기·닫기 흐름을 통과했다.
- 사용자 실화면에서 wizard 최하단 overscroll 시 parent/root가 움직이지 않음을 통과했다.

## 2026-09-10 - geometry preservation과 presentation placement 혼동 회귀

증상:

- planner iframe에서 내 보드를 열면 planner 깜빡임은 사라졌지만 profile-panel이 planner modal 안의 작은 modal로 표시됐다.
- game-sheet에서 게임위치를 열면 local boot/payload 처리는 유지됐지만 shelf overlay가 game-info parent 안의 작은 modal로 표시됐다.

원인:

- 이전 수정은 `parentGeometry: 'preserve'`로 parent Host shell 재분류를 막았지만, child surface를 어느 document/layer에서 생성할지 정의하지 않았다. profile-panel은 presentation portal 등록이 없었고 game-location은 기존 local overlay만 만들었다.
- 따라서 iframe 내부의 `position: fixed` renderer가 parent iframe viewport에 계속 갇혔다. geometry owner가 layer placement까지 해결한다고 취급한 것이 반복된 잘못된 사고방식이었다.

해결:

- canonical functional-surface registry에 `presentationOwner: 'ancestor'`를 명시하고 `CottageFunctionalSurface.requestAncestor()`를 추가했다. `game-sheet`, `profile-panel`, `game-location`은 Host iframe에서 이미 열린 ancestor document의 동일 canonical renderer에 presentation만 요청한다.
- `openProfilePanel()`과 `openShelfSheet()`은 target renderer에서만 local 실행으로 재진입을 막는다. parent shell geometry, variant, DOM, scroll, lifecycle은 바꾸지 않았고 game-location의 hash payload와 lazy local boot도 유지했다.

재발 방지:

- 새 modal/embed/iframe functional surface는 구현 전에 canonical renderer, functional surface, outer context, geometry owner, geometry variant, presentation/layer owner, chrome/navigation owner, scroll owner/boundary를 각각 결정한다.
- iframe의 `position: fixed`는 iframe viewport 밖으로 탈출하지 못한다. child를 크게 보이게 하려고 parent geometry를 fullscreen/available로 확대하지 않는다.
- 정상 canonical renderer가 있으면 Host 전용 renderer/document를 새로 만들지 않고, independent overlay가 필요한 경우 presentation owner만 ancestor canonical renderer로 정한다.

## 2026-09-10 - 운영 규칙을 구조 문서에 기록한 위치 분류 오류

증상:

- 게임 추가 파이프라인의 최소 실행·검증·사용자 화면 확인 절차를 기록하면서, 해당 절차를 `PROJECT_STRUCTURE.md §8`에 추가했다.

원인:

- 게임 데이터라는 주제만 보고 문서 위치를 골랐고, 이미 정해진 분류 기준인 “프로젝트 구조·데이터 계약은 도메인 문서, 여러 세션에 지속되는 에이전트 행동 원칙은 `AGENTS.md`”을 적용하지 않았다.
- 따라서 파이프라인 자체의 구조·정본·입출력 설명과, 에이전트가 어느 수준까지 실행·검증·보고할지라는 운영 규칙을 구분하지 못했다.

해결:

- 구조 문서에서 해당 운영 절차를 제거하고 `AGENTS.md`의 게임 데이터 작업 규칙에 옮겼다. `PROJECT_STRUCTURE.md`에는 source → staging → library → output 구조와 도메인별 제약만 유지한다.

실패한 시도:

- “게임 파이프라인에 관한 내용이므로 파이프라인 설명 섹션이 정본”이라고 판단해, 문서 책임을 확인하지 않고 구조 문서에 바로 추가했다.

재발 방지:

- 지속 규칙을 기록하기 전 먼저 질문한다: “이 문장이 시스템이 어떻게 구성·동작하는지 설명하는가, 아니면 에이전트가 어떻게 판단·실행·보고해야 하는지 지시하는가?” 전자는 도메인 문서, 후자는 `AGENTS.md`에 둔다.
- 도메인별 스크립트의 입력·출력·판정 한계처럼 프로젝트 고유 사실은 구조 문서에 유지하되, 그 스크립트를 언제 어디까지 실행하고 사용자에게 무엇을 넘길지는 AGENTS에 기록한다.
- 위 분류를 사용자 확인 절차가 아닌 에이전트 내부의 문서 편집 전 트리거로 `AGENTS.md`에 추가했다. 이 사례는 그 규칙의 배경·실패 경위만 보존한다.

## 2026-09-10 - ancestor presentation portal의 stack position 누락

증상:

- planner iframe에서 ancestor document의 `openProfilePanel()` renderer가 실행돼 small modal clipping은 사라졌지만, profile-panel이 planner root modal 아래에 표시됐다.

원인:

- `presentationOwner: 'ancestor'`는 renderer document만 선택했고 그 document 안의 stacking position은 정하지 않았다. planner Host container는 `--z-shelf` layer에 있고 profile-panel의 기본 `--z-profile` layer는 그보다 아래라, sibling DOM insertion만으로는 ordering이 보장되지 않았다.

해결:

- `ModalStackHost` container를 `data-ui-presentation-layer-owner="host"`로 표시하고, profile-panel registry에 `presentationStack: 'above-requesting-host'`를 추가했다. portal request는 requesting iframe의 Host layer computed z-index를 전달하고, canonical profile renderer는 그 바로 한 단계 위에만 표시한다.

재발 방지:

- ancestor presentation을 쓰는 surface는 document owner와 stack position을 별도로 결정한다. document를 찾았다는 사실만으로 sibling stacking order가 보장된다고 가정하지 않는다.
- relative stack position은 requesting Host에만 적용한다. route selector, unconditional high z-index, parent hide/reload/geometry mutation으로 ordering을 보정하지 않는다.

## 2026-09-10 - 플레이기록 compact 사람줄의 전체 nowrap과 token 여백

증상:

- 게임정보 모달과 게임별 기록 페이지에서 360px 실데이터 `4명 / 호핀 / 김기성 / 덕지 / 뽁 / 180분`을 한 줄에 보이게 한 뒤, 사람 token이 카드 전체 폭으로 퍼지거나 `180분`이 오른쪽에서 잘렸다.

원인:

- 사람 묶음 전체를 nowrap으로 고정하면 각 token은 보존되지만, 작성자·참가자 identity icon과 기본 `.pr-rec-tag` 좌우 padding이 합쳐져 실제 가용 폭을 넘었다.
- separator가 별도 flex item으로 남아 gap까지 추가 소비했고, `.sheet-my-record-item .sheet-play-info { flex:1; }`가 compact 경로의 content-width 의도를 덮을 수 있었다.

해결:

- compact 경로만 outer 사람/meta row를 `flex-wrap: wrap`·`justify-content: flex-start`로 두고, 각 사람/시간 token만 `flex: 0 0 auto`·nowrap으로 유지했다.
- compact 경로의 separator를 숨기고 4px gap 하나로 통일했으며, 글자·identity icon 크기를 바꾸지 않고 `.pr-rec-tag`의 compact 전용 좌우 padding만 제거했다.
- 실제 클래스와 micro identity icon을 포함한 360px 브라우저 측정 fixture에서 token 폭 254.8px, overflow 없음으로 확인했고, 최종 사용자 실화면에서도 완료를 확인했다.

실패한 시도:

- `flex:1`만 제거하면 폭 분산은 사라졌지만, 전체 사람 묶음의 nowrap이 남아 긴 실제 조합에서 시간 token을 다음 줄로 보내지 못하고 잘리게 했다.
- separator를 유지한 채 일반 gap을 적용하면 separator 자체 폭과 양쪽 gap이 중복되어 compact 행의 불필요한 폭을 계속 소비했다.

재발 방지:

- 여러 token을 한 줄에 우선 배치해야 할 때 outer row 전체에 nowrap을 부여하지 않는다. outer row는 wrap 가능하게 두고, 의미적으로 분리되면 안 되는 icon+nickname 및 duration token에만 nowrap을 적용한다.
- compact UI의 폭은 inline-flex 존재만으로 판단하지 말고 outer row → meta group → token의 computed `width`, `flex-grow`, `flex-basis`, `gap`, margin과 separator를 실제 아이콘 포함 상태로 함께 측정한다.
