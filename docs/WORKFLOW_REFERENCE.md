# 작업 검증 세부 기준

[AGENTS.md](../AGENTS.md)의 작업 태그가 가리키는 절만 연다. 아래의 사례와 기준은 공통 UI, 검증 실패, DB·운영 데이터 작업에서 적용한다.

## 검증

### 검증의 강도와 환경

- 사용자 실화면 확인을 완료 증거로 인정하고 동일 경로의 자동 재검증을 생략한다. 자동 UI는 미확인 경로나 rect·scroll·hit target·frame depth 계측에 쓴다. in-app browser가 없으면 Playwright와 시스템 Edge, 필요 시 Chrome을 검토한다. 인증·네트워크로 실제 경로를 재현할 수 없으면 대체 경로와 구분해 사용자 확인을 요청한다.
- 자동 UI에 운영 관리자 본계정을 쓰지 않는다. 인증은 전용 테스트 계정과 브라우저 프로필을 기본으로 한다. localhost 자동 방문 전에 운영 analytics·`page_sessions` 제외 근거를 코드에서 확인한다. 근거가 없으면 자동 브라우저를 열지 않고 보고한다. 계정 생성·추적 제외 정책은 별도 승인 범위다.
- 단순 CSS 수치·문구 변경은 정적 확인과 사용자 수동 검수로 닫는다. 데이터 저장·DB migration·인증·API·상태 변경은 실제 데이터 추적, 실행 가능한 테스트, 경계값, 브라우저 상호작용, DB/HTTP 응답 중 영향에 맞는 검증을 한다. Plan이 필요했던 기능은 사용자 진입점에서 완료 조건을 다시 대조한다.
- 검사기는 가능하면 알려진 실패를 잡는 음성 대조군을 먼저 확인한다. 판정 구간에 실패가 발생할 표본·기회도 센다. 알려진 사실과 결과가 충돌하면 검사기·환경·입력을 재확인한다. 문자열·주석은 코드 참조로 세지 않고 JS는 좁힌 `rg` 또는 실제 파서로 읽는다. 한글 조사 앞 `rg`의 `\b`, 경로·이스케이프 출력이 의심되면 경계 없는 검색과 원문으로 대조한다. 복잡한 셸 이스케이프가 필요한 검증은 검토 가능한 스크립트와 실제 절대 경로로 실행한다.
- 원칙 감사에서는 규칙 존재·실제 선독·수정 전 적용·완료 증거를 구분한다. 시각 문제는 사용자 화면 또는 동일 조건의 런타임 증거가 있어야 해결로 닫는다.

### 공통 UI 회귀 검증

센터모달·Modal Host·backdrop·inert·ESC/close/back·iframe embed/parent delegation·profile subsheet·공통 header/embed chrome·공통 modal animation/shell geometry를 수정한 작업은, 요청 화면 하나만 확인하고 완료 처리하지 않는다. 같은 공통 구조를 쓰는 대표 경로를 같은 작업 안에서 다시 점검하며, 깨진 경로는 신규 이슈로 넘기지 않고 이번 변경의 회귀로 먼저 처리한다.

- 센터모달/Modal Host 변경의 최소 경로는 다음이다: (A) 전체보기→게임정보→×→전체보기, (B) 게임정보→게임위치→←→게임정보, (C) 게임정보→게임안내→←→게임정보, (D) 플래너 보기→내 보드→×→플래너, (E) 플래너 보기→모임 조율→×→플래너, (F) 내 보드→프로필/모임 보드→←→내 보드, (G) 모임원 프로필→회원 보드→×→모임원 프로필.
- 각 경로에서는 shell 외곽(rect/위치/radius), 단일 backdrop, 최상단만의 pointer/keyboard interaction, click-through 차단, ×/←/ESC의 정확히 한 단계 처리, 아래 frame DOM·scroll·state 보존을 확인한다.
- 정적 검사와 HTTP 응답은 UI 동작 검증을 대체하지 않는다. 실제 브라우저 검증이 불가하면 보고에서 `코드 수정 완료 / 실제 UI 회귀 검증 미완료`를 분리하고, 수정 원인·공통 경로·직접 검증한 시나리오·미검증 시나리오·known issue를 남긴다.

### 공통 구조 실패 후 계측 우선

Modal Host·iframe·navigation·active-view·backdrop·공통 modal shell처럼 여러 화면이 공유하는 구조에서 한 시도가 실패하거나 rollback되면, 바로 다음 패치를 하지 않는다. 먼저 [DEBUGGING_HISTORY.md](DEBUGGING_HISTORY.md)에 실제 현상·틀린 가설·시도·회귀·새로 확인된 사실·다음 시도 조건을 기록하고, 정상 상태 복구 → 원인 계측 → 최소 수정 순서로 돌아간다.

- 같은 가설을 다시 시도하려면 이전과 다른 측정 근거가 있어야 한다. 같은 계열 가설이 두 번 실패하면 세 번째 시도는 반드시 계측부터 시작한다.
- “가능성이 높다”와 “측정으로 확인했다”를 구분한다. 공통 구조는 추측 기반 구조 변경보다 DOM rect, `elementFromPoint`, event target/path, computed style, animation/iframe lifecycle 로그를 우선한다.
- 회귀를 만든 변경을 다음 시도의 기반으로 덧붙이지 않는다. rollback 뒤에도 새 증거 없이 fixed/portal, stopPropagation/pointer capture, route 승격 같은 같은 계열 변경을 재도입하지 않는다.
- 실제 사용자 재현이 아직 실패한 공통 UI의 API·navigation 정책은 정적 검사만으로 최종 계약으로 확정하지 않는다. 문서에는 미검증/잠정 상태를 명시하고, 같은 재현 경로의 실제 렌더 확인 뒤에만 확정한다.

- 자동 assert는 질문한 것만 확인한다. 강화 검증 대상인 UI 동작을 수정한 경우 실제 화면이나 스크린샷을 **읽고** 확인한다.
- 데이터·기능 영향이 없는 단순 UI/CSS 수정은 브라우저 자동화 인프라를 추가하지 않고 사용자 수동 검수로 닫는다.
- 사용자가 스크린샷을 보내면 먼저 **주소·뷰포트·열린 화면·비교 기준**을 화면에서 식별하고, 그 증거를 현재 가설과 대조한다. 화면에 이미 있는 기준을 다시 요구하거나, 이전 요청의 대상에 묶여 현재 화면을 다른 페이지로 분류하지 않는다.
- 레이아웃·scroll·sticky·position·offset·CSS 변수는 추론만으로 고치지 않는다. `getComputedStyle()`, `getBoundingClientRect()`, `offsetHeight`, `clientHeight` 등 실제 값을 확인한다.
- 시각적 위치·크기 버그는 공통 구조 리팩터링 전에 대상 panel·직계 wrapper·overlay/container의 `getBoundingClientRect()`와 `padding`, `margin`, `inset`, `top/right/bottom/left`, `width/height`, `transform`, `justify-content`, `align-items`, `position`을 먼저 계측한다. nested-modal용 offset이나 flex 정렬 잔여 여부를 이 값으로 배제한 뒤에만 Host·portal·iframe 구조를 건드린다.
- 아코디언처럼 콘텐츠 높이가 바뀌는 UI는 `scrollTop` 자체를 보존 목표로 삼지 않는다. 사용자가 고정되어 보길 기대하는 target의 클릭 전후 viewport `top`을 같은 렌더 단계에서 측정하고, `afterTop - beforeTop`의 실제 부호로만 보정한다. 이벤트 capture 시점이나 첫 `requestAnimationFrame` 측정값을 최종 상태로 오판하지 말고, 전역 `scroll-behavior`와 sticky 기준 scroll container도 함께 확인한다.
- `calc()`·`var()`·`env()`가 섞인 값을 `parseFloat()`로 단순 숫자화하지 않는다. 실제 DOM 크기를 재거나 CSS가 처리하게 둔다.
- CSS·iframe·bottom sheet·깜빡임의 구체 규칙은 [DESIGN_RULES.md](DESIGN_RULES.md)와 [PROJECT_STRUCTURE.md §2-A](PROJECT_STRUCTURE.md#2-a-인앱-iframe-시트-패턴)를 따른다.
- `style.css`를 브라우저 하니스의 `<style>`에 인라인할 때는 선두 BOM이 `:root`를 무효화할 수 있다. 실제 `<link>` 로드와 다른 증상이면 BOM과 origin 조건을 먼저 확인한다.
- 브라우저 자동화 산출물은 저장소 안에 쓰지 않는다. Live Server 감시 리로드를 피하도록 OS 임시 경로를 사용한다.

### 반복 패치 정지

같은 파일·함수·CSS 선택자·검증 스크립트를 두 번 수정했는데도 해결되지 않으면 즉시 값 추측을 멈추고 보고한다. 세 번째 수정 전에는 다음을 제시하고 승인받는다.

- 원인 가설
- 검증 방법
- 변경 예정 파일
- 롤백 방법

서로 다른 메커니즘의 두 수정이 완전히 같은 결과를 내면 “강도가 부족했다”가 아니라 가설 범주가 틀렸을 가능성을 먼저 본다. 세 번째 변형 대신 런타임 계산값과 환경 전제를 측정한다.

사용자가 한 번이라도 “여전히 같다”고 보고하면, 다음 패치 전에 현재 스크린샷으로 **대상 URL/파일·깨진 DOM·비교 컴포넌트·검증 뷰포트**를 다시 고정한다. 두 번 실패했다면 세 번째 수정 전에 대상과 기준 요소의 DOM 클래스·매칭 CSS 규칙·`getBoundingClientRect()`·계산된 padding을 같은 뷰포트에서 대조하고, **첫 시도 직전부터의 누적 diff**를 읽어 실패한 예외 규칙을 먼저 제거한다. 파일 수정이 아니라 검증 환경이 다른 중이면 환경부터 바꾼다.

반응형 UI에서는 수정하려는 규칙의 media query가 **현재 검증 뷰포트에 실제로 적용되는지**를 첫 번째로 확인한다. 예를 들어 `360px` 기기 에뮬레이션은 `@media (min-width:720px)` 내부의 PC 수정을 검증할 수 없다. 이후 같은 유형은 뷰포트·활성 규칙·실제 `getComputedStyle()` 값을 먼저 대조한 뒤에만 수정한다.

### 증거 없는 부재 판정 금지

grep 한 번으로 기능·동작·호출처가 없다고 단정하지 않는다. 정의, 간접 호출, 이벤트 바인딩, HTML 속성, 실제 런타임 중 필요한 경로를 확인한다. “없음”이나 “문제없음”으로 문서를 닫을 때는 재검증 근거를 남긴다.

---

## DB·데이터·보안

DB 작업 전 `docs/db-schema.md`, 공개 함수 작업 전 `docs/js-api.md`를 정본으로 읽는다.

### Supabase 오류 처리

- `supabase-js`는 쿼리 오류에서 예외 대신 `{ data: null, error }`를 반환할 수 있다. `try/catch`만 믿지 말고 `error`를 확인한다.
- 고칠 수 있는 실패는 위치를 식별할 수 있게 로그하고 기존 fallback 반환 계약(`[]`, `null` 등)은 유지한다.
- 정상적으로 허용되는 실패는 무조건 경고하지 말고 왜 삼켜도 되는지 주석을 남긴다.
- `.data`나 `.count`를 읽는 `Promise.all` 결과도 각 `.error`를 확인한다.
- DB/HTTP 조회는 상태 코드를 확인한다. 컬럼 오타의 400 응답을 0행으로 오독하지 않는다.
- 컬럼·필드명은 추측하지 말고 마이그레이션 SQL에서 확인한다.

### 행 수와 RLS

- 대량 조회가 정확히 1000행이면 PostgREST `max-rows` 절단을 의심한다. 현재 설정과 한계는 `db-schema.md`를 확인한다.
- 0행은 데이터 없음, 쿼리 오류, RLS 필터링, 테이블 없음으로 나눠 검증한다. 필요하면 `count: 'exact'`와 HTTP 상태로 대조한다.
- 이 프로젝트는 카카오 OAuth를 사용해 Supabase Auth의 `authenticated`/`auth.uid()`가 앱 사용자 인증으로 작동하지 않는다.
- **모든 테이블을 일괄 RLS DISABLE로 만들지 않는다.** `db-schema.md`에서 해당 테이블의 실제 계약을 확인한다. 새 테이블은 RLS 상태를 마이그레이션에 명시하고, RLS를 켜는 경우 필요한 작업별 `anon` 정책을 검증한다.
- DB 변경 전 기존 사용자가 잃을 데이터·권한·누적값을 먼저 확인한다.

### 데이터 보호

- 방문자·통계 버그 수정 시 데이터 초기화 금지. 원래 있어야 할 값을 복원하는 방식으로 처리한다.
- 브라우저 검증은 운영 DB 쓰기 여부를 먼저 확인한다. 가능하면 쓰기를 차단한다. 쓰기가 필요한 검증은 대상과 복원 절차를 명시하고, 종료 후 원복과 재확인을 수행한다.
- iframe 추적은 [PROJECT_STRUCTURE.md §2-A](PROJECT_STRUCTURE.md#2-a-인앱-iframe-시트-패턴)의 기준을 따른다. 방문·체류는 부모 단위지만 iframe 안의 실제 사용자 행동 이벤트는 버리지 않는다.

### 영구 식별자

다음 ID는 사용자 데이터가 누적되는 기준이므로 배포 후 변경하지 않는다.

- `achievements.id`
- `game_play_records.game_id` (BGG ID)
- 회원 identity의 `user_id` — 화면·통계·업적·도감·상세 보드에서 사람을 다시 찾는 기준

이 ID들은 도감 완성률, 새 게임 경험 수, 캐릭터 해금, 플레이 통계의 기준이며 이미 사용자 자산이 연결돼 있다.

| 금지 | 허용 |
|---|---|
| `rabbit_20` → `rabbit_explorer_20`처럼 업적 ID 변경 | 업적 `name`·설명·포인트 변경 |
| 기존 플레이 기록의 BGG `game_id` 일괄 변경 | 신규 게임에 올바른 BGG ID 사용 |
| nickname 문자열로 회원 identity 재탐색 | stable `user_id`로 조회하고, historical token은 js-api의 exact alias resolver만 보조 사용 |

ID 변경이 불가피하면 기존 ID 유지, 별도 migration, 기존 사용자 데이터 이전 방안을 포함한 Plan 승인 후 진행한다.

---
