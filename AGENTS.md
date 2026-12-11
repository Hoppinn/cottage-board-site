# AGENTS.md

코티지보드의 모든 작업 에이전트(Codex·Claude Code 등)가 따르는 공통 규칙이다. 도구·환경별 차이는 [CLAUDE.md](CLAUDE.md) 등 해당 환경 문서에 둔다.

## 1. 세션 시작과 작업 순서

**상태 확인 → 필요한 정본 탐색 → 완료 조건 확정 → 최소 수정 → 영향에 맞는 검증 → 반영·기록.**

1. `git status --short --branch`로 기존 변경과 브랜치를 확인한다. 원격 main을 갱신하고 새 작업은 최신 `origin/main`에서 분리한다. 진행 중인 작업은 해당 브랜치와 미완료 변경을 먼저 확인하며 덮어쓰지 않는다.
2. [PROJECT_STATE.md §0·NOW](docs/PROJECT_STATE.md#0-현재-상태)에서 요청과 관련된 항목만 읽는다. 이어 하는 일은 연결된 Plan의 현재 단계·완료 조건, 재현이 필요한 실패는 관련 이력을 찾는다.
3. 아래 작업 태그 1~2개로 진입점과 계약을 찾는다. 긴 문서는 `rg -n '^#{1,4} ' 파일` 또는 `rg -n -F '함수명' 파일`로 필요한 절부터 읽고, 호출 경로·영향이 넓어질 때만 범위를 확장한다.
4. 완료 조건은 사용자 행동과 관찰 가능한 결과로 정한다. 기존 패턴·함수·테스트를 재사용하고, 요청과 무관한 정리는 분리한다. 작은 작업은 별도 계획 문서 없이 진행한다.

토큰 절약은 검증 생략이 아니라 **필요한 맥락만 읽고, 중복 조사·설명·검사를 줄이는 것**이다. 이미 확인한 사실을 반복 수집하지 않는다. 사용량이 부족하면 새 구현을 시작하지 말고 안전한 중단 지점, 미검증 항목, 다음 명령을 남긴다. 접근·실행 권한이 없는 작업은 실제로 수행한 것과 구분한다.

### 작업별 필독 문서

해당 작업의 진입점부터 읽고, 변경이 닿는 계약만 추가로 확인한다.

| 태그 | 탐색 시작점 | 계약·검사 |
|---|---|---|
| `[profile]` | [프로필 흐름](docs/PROJECT_STRUCTURE.md#5-프로필-흐름), `pages/club/club-intro.html`, `assets/js/kakao-auth.js`의 `openProfilePanel`·`_openSubSheet`, 본문·요약 `profile-board.js`, 조회·외곽·회원 탐색 `profile-panel.js` | [인증](docs/PROJECT_STRUCTURE.md#3-인증-흐름), [회원 ID·닉네임](docs/js-api.md#stable-identity-public-nickname-and-historical-participant-contract), 기록 검사 `--scope=profile` |
| `[records]` | [기록 흐름](docs/PROJECT_STRUCTURE.md#4-게임기록-흐름), `pages/game/game-reviews.html`, `assets/js/game-reviews.js`·`play-records-utils.js`·`game-sheet.js`, 내 보드 `profile-panel.js#createRecordBoard` | [UI_MAP](docs/UI_MAP.md), 날짜·게임별 탐색·동호회 기록·전체게임 검사 `--scope=navigation`; 홈·저장·기록·프로필 통합 검사는 옵션 없이 실행 |
| `[meeting]` | [UI_MAP](docs/UI_MAP.md), `pages/club/club-schedule.html`·`club-history.html`, `assets/js/day-detail.js` | [모임 데이터 Plan](docs/plans/meeting-participation-data-plan.md), 관련 날짜·참여자 API |
| `[modal]` `[ui]` | [UI_MAP](docs/UI_MAP.md), [UI_STRUCTURE](docs/UI_STRUCTURE.md), [UI_PATTERNS](docs/UI_PATTERNS.md)에서 화면·owner 검색 | [용어](docs/PROJECT_GLOSSARY.md), [디자인](docs/DESIGN_RULES.md), [iframe 경계](docs/PROJECT_STRUCTURE.md#2-a-인앱-iframe-시트-패턴), [공통 UI 회귀 검증](docs/WORKFLOW_REFERENCE.md#공통-ui-회귀-검증) |
| `[catalog]` | [게임 데이터](docs/PROJECT_STRUCTURE.md#7-게임-데이터-시스템-game-system), [빌드](docs/PROJECT_STRUCTURE.md#8-빌드-파이프라인) | `npm run check`, [정본·재생성](docs/PROJECT_STRUCTURE.md#게임-추가위치-변경의-정본과-재생성) |
| `[storage]` `[api]` | [DB](docs/db-schema.md), [JS API](docs/js-api.md), [localStorage](docs/ls-schema.md)에서 테이블·함수·키 검색 | [DB·데이터·보안](docs/WORKFLOW_REFERENCE.md#db데이터보안) |
| `[analytics]` | [관리자 분석](docs/admin-analytics.md), [추적 흐름](docs/PROJECT_STRUCTURE.md#6-이용시간--방문자-추적-흐름) | 관련 열린 Plan과 추적 계약 |
| `[achievements]` | [업적 시스템](docs/achievement-system.md) | 식별자·지급·표시 계약 |
| `[workflow]` | 이 파일, [실행과 배포 흐름](docs/PROJECT_STRUCTURE.md#실행과-배포-흐름) | [세부 검증](docs/WORKFLOW_REFERENCE.md), 함수 추출 시 [REFACTOR_CHECKPOINT](docs/REFACTOR_CHECKPOINT.md) |

기록 검사 명령은 `node scripts/verify-record-demo.js`다. 추천 게임 탐색·화살표·스와이프·복귀는 `--scope=recommendation`을 사용한다.

## 작업 범위와 승인

- 요청 범위의 읽기·진단·수정·검증과 같은 원인의 누락 경로는 함께 처리한다. 별개 기능·기술 부채는 근거와 재개 조건을 남기고 임의 착수하지 않는다.
- 요청에 없는 CSS 선택자·위치 계약 변경, AGENTS·디자인 원칙 편집, 새 MD·State 섹션 추가는 변경안 승인 후 진행한다. 작은 수치·문구 및 사실에 근거한 기존 상태 갱신은 바로 처리한다.
- DB·RPC·Storage·localStorage 구조, 공개 CottageDB API, 인증, 파일 삭제, 대규모 리팩토링 또는 영향이 불명확한 변경은 Plan과 사전 승인이 필요하다. Plan에는 읽을 범위, 변경·생성 대상과 영향 파일, 보존할 동작, 첫 실패 가능 지점, 롤백·검증 방법을 적는다.
- 이번 작업에서 만든 일회성 임시 파일만 확인 후 정리한다. 기존 사용자 파일·추적 파일·설정·데이터를 승인 없이 삭제하거나 폐기하지 않는다. 운영 DB 쓰기·migration 적용·RLS·인증 설정은 Git 롤백과 별개이므로 실행 전에 승인받는다.

## 검증

- 버그는 실제 진입점 → 이벤트·호출 → 렌더·저장 경로로 추적한다. 검색 한 번으로 소비처가 없다고 결론 내리지 않는다. 새 키·전역·테이블·CSS 클래스보다 기존 계약의 재사용을 먼저 확인한다.
- 같은 화면의 여러 진입점은 공통 함수·ID 해석을 공유하고 문맥만 전달한다(원래 목록 순서·선택 기록 등). 기록의 게임정보 버튼은 `play-records-utils.js`의 `data-record-game-info` 계약을 사용한다. 외부 제안은 현재 코드·데이터로 확인할 가설이다.
- 변경 영향에 비례해 검사한다. 단순 문구·수치: 정적 확인과 필요한 수동 검수. 상호작용·날짜·저장·인증·데이터: 실제 경로·경계 사례·응답. 공통 모달·헤더·내비게이션: 대표 소비처 회귀 검사. 시각 문제: 동일 화면·뷰포트의 실측. 사용자가 확인한 동일 경로는 중복 검사하지 않는다.
- 실패·회귀는 [세부 검증 기준](docs/WORKFLOW_REFERENCE.md#검증)을 따른다. 공통 구조의 실패는 정상 상태 복구·계측부터 시작한다. 사용자가 여전히 같다고 하면 대상 URL·DOM·비교 기준·뷰포트를 다시 고정한다. 두 번 실패하면 세 번째 패치 전에 누적 diff와 런타임 증거를 대조하고 원인 가설·검증·수정 범위·롤백을 제시해 승인받는다.
- **미리보기와 운영은 같은 Supabase를 사용한다.** 운영 관리자 계정으로 자동 검증하지 않는다. 격리 샘플·쓰기 차단을 우선하고, 실제 운영 쓰기는 승인된 대상·복원 절차가 있을 때만 한다. 사용자 ID·누적 기록·수동 정본을 보존한다.
- 검증을 못 한 경로는 완료로 간주하지 않는다. 코드 수정, 자동 검사, 배포 상태, 실제 UI 확인을 구분해 보고한다.

## Git과 협업

- `main`은 운영, `cloud-preview`는 [고정 미리보기](https://cottage-board-site-git-cloud-preview-hoppinns-projects.vercel.app/), 작업 브랜치는 독립 변경 단위다. 세부 명령과 주소 계약은 [실행과 배포 흐름](docs/PROJECT_STRUCTURE.md#실행과-배포-흐름)을 따른다.
- 검증한 요청 범위만 커밋한다. staged diff와 `git diff --cached --check`를 확인하고, 기능과 리팩토링을 분리한다. 같은 worktree는 한 작업자만 수정한다. 출처가 불명확한 변경은 덮어쓰지 않고 파괴적 명령·stash·revert는 승인 없이 사용하지 않는다.
- 작업 브랜치 push 후 별도 요청 없이 `npm run preview:publish`로 고정 미리보기에 전송한다. 격리 worktree에서 합치고 검사·원격 커밋 대조를 거친다. Vercel의 해당 커밋 상태를 확인하고 요청 화면 경로가 포함된 고정 주소를 공유한다. 화면 접근이 막히면 배포 성공과 화면 미검증을 구분한다. `cloud-preview`에는 이 스크립트로만 쓴다.
- `main`은 작업 브랜치 PR의 squash 병합으로만 반영한다. `cloud-preview` 전체를 병합하지 않는다. PR 전에 최신 main 기준 diff를 읽어 다른 미승인 작업의 혼입 여부를 확인한다. 미리보기 혼입 경고는 자기 작업의 이전 전송과 타 작업의 혼입을 구분해 판단한다. 다른 테스트 변경이 같은 미리보기에 남아 있다면 사용자 검증 시 그 사실을 알린다.
  - 화면·동작 영향(`index.html`, `pages/`, `assets/`, `api/`, `supabase/functions/`, `vercel.json`, 게임 산출물 등): 미리보기 공유 → 사용자 실화면 확인 → 반영 요청 후 병합.
  - 화면에 영향 없는 문서·규칙·검사·보조 스크립트·테스트: 승인 범위의 변경만 검증 후 바로 병합하고 보고한다. 경로가 아니라 실제 영향으로 분류하며 혼합 변경은 화면 영향 기준을 따른다.
  - Git으로 복구할 수 없는 작업은 병합 시점과 무관하게 실행 전 승인이 필요하다.
- 미리보기 초기화(`npm run preview:publish -- --reset`), 그 밖의 원격 브랜치 push는 명시적 요청 범위에서만 한다. 병합한 작업의 되돌리기는 사용자 요청 후 revert PR로 처리한다.

## 문서 관리

한 정보는 한 정본에서 관리한다. 반복 설명 대신 링크와 필요한 맥락만 남긴다.

| 정보 | 정본 |
|---|---|
| 열린 작업·현재 증거·다음 행동·재개 조건 | [PROJECT_STATE.md](docs/PROJECT_STATE.md). NOW는 승인된 범위(최대 3개), NEXT·BACKLOG는 후보, DEFERRED는 조건부 재개. 후보 자동 착수 금지 |
| 확정 기획·여러 단계 작업 | 관련 Plan |
| 완료 변경·검증 | Git 커밋 |
| 실패·회귀·롤백의 재사용 가능한 교훈 | [DEBUGGING_HISTORY.md](docs/DEBUGGING_HISTORY.md) |
| 화면·진입점·owner·UI 계약·데이터 계약 | UI_MAP·관련 구조/패턴 절, DESIGN_RULES, DB·JS API·localStorage 문서의 해당 위치 |

- 계약이 실제로 바뀐 곳만 갱신한다. 문서와 코드가 다르면 요청·기존 계약·실제 동작을 대조한다. 버그·리팩토링·Plan 종료 때 State·Plan·REFACTOR_CHECKPOINT의 같은 미해결 항목을 확인한다.
- State에 완료 목록·세션 회고·커밋 목록을 쌓거나 별도 TODO 정본을 만들지 않는다. 외부 프로젝트 지식 사본을 운영한다면 갱신 대상도 알린다.

## 완료 및 인계

보고는 짧되 다음 사실을 빠뜨리지 않는다.

- 달라진 사용자 동작 또는 문서·계약, 검증 결과와 미검증 항목.
- 작업 브랜치·커밋, 고정 미리보기 전송/배포/실화면 확인 여부, main 반영 여부와 선반영 시 되돌리는 방법.
- 남은 변경·차단 요인, 재개 위치·다음 행동. 실제로 바꾼 정본과 외부 사본 갱신 대상을 명시한다.

작업을 중단하거나 에이전트를 교대할 때는 확인된 상태를 기존 State·Plan·Git에 남기고, 다음 에이전트가 같은 조사와 수정을 반복하지 않게 한다.
