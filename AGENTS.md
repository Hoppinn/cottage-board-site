# AGENTS.md

코티지보드의 공통 작업 규칙과 탐색 시작점이다. [CLAUDE.md](CLAUDE.md)는 이 파일을 불러온다.

## 세션 시작과 상태 복원

작업 순서: **상태 확인 → 필요한 정본 탐색 → 완료 조건 확정 → 최소 수정 → 영향에 맞는 검증 → 반영·기록.**

1. `git status --short --branch`로 브랜치와 기존 변경을 확인한다. 새 수정은 최신 `origin/main`에서 시작한 작업 브랜치에서 한다.
2. [PROJECT_STATE.md §0·NOW](docs/PROJECT_STATE.md#0-현재-상태)에서 이번 요청에 연결된 열린 항목과 재개 조건을 찾는다. 이어 하는 일이라면 연결된 Plan의 현재 단계와 완료 조건을 읽는다. 관련 과거 이력은 증상이나 함수명으로 찾아본다.
3. 아래 태그 한두 개를 골라 화면의 진입점, 수정할 함수, 바뀌는 계약만 확인한다. 긴 문서는 먼저 `rg -n '^#{1,4} ' 파일` 또는 `rg -n -F '함수명' 파일`로 위치를 찾고 해당 절을 읽는다. 예를 들어 프로필 스와이프는 `[profile]`과 `[modal]`에서 시작한다.

작업의 완료 조건은 사용자 행동과 관찰 결과로 정한다. 기존 패턴과 테스트를 우선 사용하고, 호출 경로나 계약이 확인되면 읽는 범위를 넓힌다.

토큰 절약은 검증을 생략하는 것이 아니라 필요한 맥락만 읽고 중복 조사·설명·검사를 줄이는 것이다. 사용량이 부족하면 새 구현을 시작하지 않고, 안전한 중단 지점과 미검증 항목, 다음 행동을 [완료와 인계](#완료와-인계)대로 남긴다.

### 작업별 필독 문서

| 태그 | 작업과 먼저 찾을 곳 | 영향이 닿을 때 확인할 계약·검사 |
|---|---|---|
| `[profile]` | 모임원 프로필·내 보드·카카오 로그인. [프로필 흐름](docs/PROJECT_STRUCTURE.md#5-프로필-흐름), `pages/club/club-intro.html`, `assets/js/kakao-auth.js`의 `openProfilePanel`·`_openSubSheet`, 본문·요약은 `assets/js/profile-board.js`, 보드 조회·하위 보드 외곽·모임원 탐색은 `assets/js/profile-panel.js` | [인증 흐름](docs/PROJECT_STRUCTURE.md#3-인증-흐름), [공개 닉네임·회원 ID](docs/js-api.md#stable-identity-public-nickname-and-historical-participant-contract). 해당 화면은 `node scripts/verify-record-demo.js --scope=profile`. |
| `[records]` | 플레이 기록·게임평·사진. [기록 흐름](docs/PROJECT_STRUCTURE.md#4-게임기록-흐름), `pages/game/game-reviews.html`, `assets/js/game-reviews.js`, `assets/js/play-records-utils.js`, `assets/js/game-sheet.js`. 내 보드의 기록은 `assets/js/profile-panel.js`의 `createRecordBoard` | [UI_MAP에서 화면명 검색](docs/UI_MAP.md). 날짜·게임별 넘기기, 동호회 모임 기록, 전체 게임 보기는 `node scripts/verify-record-demo.js --scope=navigation`. 저장·홈·기록·프로필을 함께 검사할 때는 옵션 없이 실행한다. |
| `[meeting]` | 모임 조율·참여·모임 보드. [UI_MAP에서 화면명 검색](docs/UI_MAP.md), `pages/club/club-schedule.html`, `pages/club/club-history.html`, `assets/js/day-detail.js` | [모임 데이터 계획](docs/plans/meeting-participation-data-plan.md), 사용 중인 날짜·참여자 API 행. |
| `[modal]` `[ui]` | 모달·시트·iframe·sticky·CSS. [UI_MAP](docs/UI_MAP.md), [UI_PATTERNS](docs/UI_PATTERNS.md), [UI_STRUCTURE](docs/UI_STRUCTURE.md)에서 화면명이나 owner 검색 | [iframe 경계](docs/PROJECT_STRUCTURE.md#2-a-인앱-iframe-시트-패턴), [용어](docs/PROJECT_GLOSSARY.md)와 [디자인](docs/DESIGN_RULES.md)의 해당 절. 공통 수명주기 변경 시 [공통 UI 회귀 검증](docs/WORKFLOW_REFERENCE.md#공통-ui-회귀-검증)을 적용한다. |
| `[catalog]` | 게임 데이터·BGG·선반·번역. [게임 데이터 시스템](docs/PROJECT_STRUCTURE.md#7-게임-데이터-시스템-game-system), [파이프라인](docs/PROJECT_STRUCTURE.md#8-빌드-파이프라인) | `npm run check`로 필요한 단계부터 확인. 게임 추가와 위치 변경은 [정본과 재생성](docs/PROJECT_STRUCTURE.md#게임-추가위치-변경의-정본과-재생성)의 절차를 사용한다. |
| `[storage]` `[api]` | Supabase 테이블·RPC·Storage, JS 공개 함수, 브라우저 저장 키 | [DB](docs/db-schema.md)에서 테이블·migration, [JS API](docs/js-api.md)에서 함수·소비처, [localStorage](docs/ls-schema.md)에서 키 이름을 검색한다. 운영 데이터 작업은 [DB·데이터·보안](docs/WORKFLOW_REFERENCE.md#db데이터보안)을 적용한다. |
| `[analytics]` | 관리자 분석·방문·체류·퍼널 | [관리자 분석](docs/admin-analytics.md), [추적 흐름](docs/PROJECT_STRUCTURE.md#6-이용시간--방문자-추적-흐름), 관련 열린 Plan. |
| `[achievements]` | 업적·칭호·캐릭터·교환권·성장 보드 | [업적 시스템](docs/achievement-system.md)에서 식별자와 지급·표시 계약을 확인한다. |
| `[workflow]` | 작업 상태·문서·브랜치·검증 도구 | 이 파일의 [문서 관리](#문서-관리), [검증](#검증), [Git과 협업](#git과-협업), [실행과 배포 흐름](docs/PROJECT_STRUCTURE.md#실행과-배포-흐름). 함수 추출은 [기존 리팩토링 교훈](docs/REFACTOR_CHECKPOINT.md)을 확인한다. |

## 문서 관리

- **열린 상태**는 [PROJECT_STATE.md](docs/PROJECT_STATE.md)가 정본이다. 대상 화면·진입점, 현재 확인 결과, 다음 실행 또는 재개 조건을 남긴다. `NOW`는 승인된 범위, `NEXT`·`BACKLOG`는 후보, `DEFERRED`는 차단 또는 재개 조건을 뜻한다. 활성 작업은 최대 3개다.
- **확정 기획**과 여러 단계 작업의 상세는 관련 Plan에 둔다. **완료 변경과 검증**은 Git 커밋에, **실패·회귀·롤백의 교훈**은 [DEBUGGING_HISTORY.md](docs/DEBUGGING_HISTORY.md)에 남긴다. 같은 내용을 State·Plan·세션 요약에 복사하거나 별도 TODO 파일로 관리하지 않는다.
- 실제로 계약이 바뀐 곳만 함께 갱신한다. 화면과 진입점은 UI_MAP과 관련 구조 절, DB·API·키는 해당 계약 행, UI 원칙은 DESIGN_RULES, 진행 상태는 State의 기존 항목에 반영한다. 화면 지도와 코드가 다르면 원래 요청·계약·실제 동작을 대조한다.
- 버그·리팩토링·Plan을 닫을 때 관련 State, Plan, REFACTOR_CHECKPOINT에 같은 미해결 항목이 있는지 검색한다. 새 문서보다 기존 정본의 해당 위치를 우선한다.

## 작업 범위와 승인

- 이미 요청받은 범위에서 읽기·진단·수정·검증을 진행한다. 같은 원인의 누락 경로는 함께 처리한다. 별개 기능이나 기술 부채는 발견 근거와 재개 대상을 남긴다.
- 별도 요청에 포함되지 않은 CSS 선택자·위치 계약 변경, AGENTS 또는 디자인 원칙 편집, 새 MD 또는 State 섹션 추가는 변경안을 보고한 뒤 승인받는다. 작은 수치·문구 수정과 사실에 근거한 기존 상태 갱신은 바로 진행한다.
- DB·RPC·Storage·localStorage 구조, 공개 CottageDB API, 인증, 파일 삭제, 대규모 리팩토링 또는 영향이 불명확한 변경은 Plan과 승인이 필요하다. Plan에 읽을 범위, 변경·생성 대상, 영향 파일, 보존할 동작, 첫 실패 가능 지점과 롤백 방법을 적는다.
- 이번 세션이 생성한 일회성 임시 파일임이 확인되면 정리할 수 있다. 기존 사용자 파일, Git 추적 파일, 설정과 데이터는 명시적 승인 없이 삭제하거나 폐기하지 않는다.

## 검증

- 버그는 실제 진입점 → 이벤트·호출 → 렌더·저장 경로를 따라간다. 신규 키·전역·테이블·CSS 클래스가 필요하면 관련 계약에서 재사용 가능성을 먼저 찾는다. 같은 화면을 여는 여러 진입점은 공통 함수와 ID 해석을 공유하고, 호출부에서 원래 목록 순서나 선택한 기록처럼 문맥이 달라지는 값만 전달한다. 기록 화면의 게임정보 버튼은 `play-records-utils.js`의 `data-record-game-info` 계약을 사용한다. grep 한 번으로 소비처나 기능이 없다고 판정하지 않는다.
- 실제 영향을 기준으로 검증을 고른다. 작은 문구·값 수정은 정적 확인, 상호작용·날짜·데이터 작업은 실제 진입점과 경계 사례를 검사한다. 사용자가 확인한 경로는 증거로 인정한다. 시각 문제는 동일한 화면·뷰포트에서 실측한다.
- 공통 모달·헤더·내비게이션 변경 및 실패한 시도 뒤의 진단은 [세부 검증 기준](docs/WORKFLOW_REFERENCE.md#검증)을 따른다. 동일한 패치가 두 번 실패하면 다음 변형 전에 런타임 증거와 누적 diff를 대조하고 가설·검증·변경 범위·롤백을 제시한다.
- 검증에 운영 관리자 계정을 사용하지 않는다. 격리된 샘플을 우선 사용하고 운영 DB 쓰기를 차단한다. 데이터·로그인·추적은 환경과 응답을 확인한다. 기존 사용자 데이터의 ID와 누적 기록을 유지한다. 운영 검증이 막히면 확인한 경로와 남은 확인 조건을 보고한다.
- 외부 제안은 현재 코드·데이터와 대조할 가설이다. 화면·지표를 바꿀 때는 표시할 관계를 데이터가 뒷받침하는지 확인한다.

## Git과 협업

- 검증을 마친 요청 범위만 커밋한다. staged diff와 `git diff --cached --check`로 사용자 변경이나 미완료 작업이 섞이지 않았는지 확인한다. 기능과 리팩토링은 분리한다.
- 브랜치는 세 층이다. `main`은 운영, `cloud-preview`는 [고정 미리보기](https://cottage-board-site-git-cloud-preview-hoppinns-projects.vercel.app/), 작업 브랜치는 변경 한 건이다. 단계별 명령과 고정 주소에 묶인 계약은 [실행과 배포 흐름](docs/PROJECT_STRUCTURE.md#실행과-배포-흐름)을 따른다.
- 커밋한 작업 브랜치는 push한다. 화면·동작에 닿는 변경은 별도 요청 없이 `npm run preview:publish`로 고정 미리보기에 올리고, 대상 커밋의 Vercel 상태를 확인한 뒤 고정 주소에 요청 화면 경로를 붙여 공유한다. 전송 결과에 다른 미반영 작업이 표시되면 화면 확인을 요청할 때 함께 알린다. 화면에 닿지 않는 변경은 미리보기에 올리지 않는다. `cloud-preview`에는 이 스크립트로만 쓴다.
- `main` 반영은 작업 브랜치 PR의 squash 병합으로만 하고, 시점은 사용자가 확인할 수 있는 것을 기준으로 나눈다. `cloud-preview`를 `main`에 병합하지 않는다. 분류는 파일 경로보다 실제 영향을 따르고, 두 종류가 섞인 변경은 화면·동작 기준을 따른다.
  - **화면·동작에 닿는 변경**(`index.html`, `pages/`, `assets/`, `api/`, `supabase/functions/`, `vercel.json`, 게임 데이터 산출물): 미리보기 공유 → 사용자 실화면 확인 → 사용자가 요청하면 병합한다.
  - **화면에 닿지 않는 변경**(`docs/`, `AGENTS.md`·`CLAUDE.md`, `.claude/`, 검사·운영 보조 스크립트, 테스트): 검증 후 바로 병합하고 보고한다. 사용자가 되돌리기를 요청하면 해당 PR의 revert PR로 되돌린다.
  - git으로 되돌릴 수 없는 작업(DB·RLS·migration 적용, 운영 데이터 쓰기, 인증 설정)은 병합 시점과 무관하게 [작업 범위와 승인](#작업-범위와-승인)대로 실행 전에 승인받는다. AGENTS·디자인 원칙 편집도 그 절대로 변경안 승인 뒤 편집하고, 승인된 편집은 바로 병합한다.
- `cloud-preview` 초기화(`--reset`), 그 밖의 원격 브랜치 push는 사용자의 명시적 요청 범위에서만 한다.
- 같은 worktree의 수정자는 한 명이다. 출처가 불분명한 변경을 덮어쓰지 않는다. 파괴적 Git 명령, stash, revert는 사용자 승인 없이 사용하지 않는다.

## 완료와 인계

- 완료 보고에는 사용자에게 달라진 동작, 테스트 결과, 미검증 항목, 커밋, 미리보기 전송·`main` 반영 여부(선반영했다면 되돌리는 방법)와 남은 변경을 담는다. 코드 수정·자동 검사·배포 상태·실제 화면 확인을 구분한다. DB·키·디자인·구조 정본을 바꿨다면 파일을 함께 표시한다. 외부 프로젝트 지식 사본을 운영한다면 갱신 대상을 알린다.
- 작업을 중단하거나 다른 에이전트에 넘길 때는 확인된 사실, 남은 차단 요인, 재개 위치와 다음 행동을 기존 State·Plan·커밋에 남겨 다음 에이전트가 같은 조사와 수정을 반복하지 않게 한다.
