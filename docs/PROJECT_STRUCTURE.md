# PROJECT_STRUCTURE — 코티지보드 홈페이지 구조 문서

화면·용어·데이터 정본 빠른 탐색은 [UI_MAP.md](UI_MAP.md)를 먼저 본다.

이 문서는 페이지·파일·흐름의 빠른 index다. 완료 작업의 경위는 git/DEBUGGING_HISTORY에, 현재 열린 작업은 PROJECT_STATE에, UI presentation/navigation 계약은 UI_PATTERNS에 둔다.

---

화면·기능·UI의 표준 명칭은 [PROJECT_GLOSSARY.md](PROJECT_GLOSSARY.md)를 따른다.

## 참조 파일

| 주제 | 파일 |
|------|------|
| DB 테이블/컬럼/RPC/Storage | [docs/db-schema.md](db-schema.md) |
| CottageDB 함수 / JS 전역 API | [docs/js-api.md](js-api.md) |
| localStorage 키/구조/크로스파일 의존관계 | [docs/ls-schema.md](ls-schema.md) |
| 업적/칭호/캐릭터/교환권/성장보드 (SSOT) | [docs/achievement-system.md](achievement-system.md) |
| 관리자 분석 — 표시 원칙·발견 대장·실행계획 (SSOT) | [docs/admin-analytics.md](admin-analytics.md) |
| UI 구조 inventory — 화면 위치·진입점·owner | [docs/UI_STRUCTURE.md](UI_STRUCTURE.md) |
| UI presentation·modal·local navigation contract | [docs/UI_PATTERNS.md](UI_PATTERNS.md) |
| stable identity·public nickname·participant resolver | [docs/js-api.md](js-api.md) §CottageDB identity contract |
| 소유자용 쉬운 구조 안내 | [docs/OWNER_GUIDE.md](OWNER_GUIDE.md) |

---

## 실행과 배포 흐름

### 브랜치와 주소

| 브랜치 | 역할 | 주소 |
|---|---|---|
| `main` | 운영. 작업 브랜치만 PR로 들어온다. 병합이 곧 운영 배포다. | Vercel 운영 배포 |
| `cloud-preview` | 고정 테스트 주소. `main`에 테스트 중인 변경을 얹은 상태다. `main`으로 직접 병합하지 않는다. | [고정 미리보기](https://cottage-board-site-git-cloud-preview-hoppinns-projects.vercel.app/) |
| 작업 브랜치 | 변경 한 건. 최신 `origin/main`에서 시작한다. Claude Code·Codex 클라우드에서는 세션이 만든 브랜치를 쓴다. | `claude/*` 브랜치는 Vercel이 배포하지 않는다(`vercel.json`의 `git.deploymentEnabled`) — 2026-12-12 하루 배포 127건 중 97건이 작업 브랜치 push라 배포 한도에 걸렸다. 다른 작업 브랜치는 Vercel이 주소를 만들지만 공유 기준으로 쓰지 않는다 |

고정 주소는 다음 계약 때문에 유지한다. 주소를 바꾸면 이 두 곳을 함께 고친다.

- 카카오 로그인은 열린 사이트의 출처에 `/auth-callback.html`을 붙여 콜백을 만든다. 콜백 등록과 브라우저 로그인 상태가 같은 주소를 쓰도록 미리보기 로그인 검증은 고정 주소에서 시작한다.
- `api/game-status.js`와 `supabase/functions/game-status/index.js`의 허용 출처 목록에 이 주소가 있다.

미리보기도 운영과 같은 Supabase(`assets/js/supabase-config.js`)를 쓴다. 미리보기에서의 저장은 운영 데이터 쓰기이고, migration은 미리보기 테스트 전에 운영 DB에 적용된다. 해당 작업은 [DB·데이터·보안](WORKFLOW_REFERENCE.md#db데이터보안)을 따른다.

### 작업 한 건의 흐름

1. **시작** — `git fetch origin main` 후 최신 `origin/main`에서 작업 브랜치를 만든다. `cloud-preview`에서 시작하면 다른 테스트 중인 변경이 main PR에 섞인다.
2. **수정·검증·커밋** — [AGENTS.md 검증](../AGENTS.md#검증)대로 확인하고 작업 브랜치에 커밋·push한다.
3. **미리보기 전송** — 화면·동작에 닿는 변경만 `npm run preview:publish`로 올린다. 문서·규칙·도구만 바꾼 작업은 3·4단계를 건너뛴다. 격리된 worktree에서 최신 `cloud-preview`에 `origin/main`과 현재 커밋을 차례로 병합하고, `npm run check`를 통과하면 push한 뒤 원격 커밋을 대조한다. 작업 커밋은 항상 `Merge <브랜치> into cloud-preview` 병합 커밋으로 남는다. 충돌·검사 실패는 전송 전에 멈춘다. 작업 브랜치에 이 병합 커밋이 들어 있으면(= `cloud-preview`에서 출발) 경고하고, 고정 주소에 함께 올라가 있는 `main` 미반영 작업 목록을 출력한다. 이 목록은 커밋 해시가 아니라 내용으로 판정한다. 커밋이 넣거나 뺀 줄이 `cloud-preview`에는 남아 있고 `main`과 다를 때만 넣으므로, squash 병합으로 해시가 바뀐 커밋은 빠진다. 그 목록은 사용자에게 화면 확인을 요청할 때 함께 알린다.
4. **배포 확인·공유** — 전송 커밋의 Vercel 상태를 확인한다(`gh api repos/Hoppinn/cottage-board-site/commits/<sha>/status`의 `Vercel` 항목). 사용자에게 고정 주소에 요청 화면 경로를 붙여 공유한다.
5. **운영 반영** — 작업 브랜치 → `main` PR을 만들어 squash 병합한다. 화면·동작에 닿는 변경은 사용자가 고정 주소에서 확인하고 요청한 뒤, 화면에 닿지 않는 변경은 검증 직후 병합하고 보고한다. 기준 경로는 [AGENTS.md Git과 협업](../AGENTS.md#git과-협업)에 있다. 수정이 더 필요하면 같은 작업 브랜치에 커밋하고 3단계부터 반복하며, 되돌리기는 병합한 PR의 revert PR로 한다.
6. **정리** — 반영된 `main`은 다음 전송 때 `cloud-preview`에 자동으로 합쳐진다. 버린 시도가 고정 주소에 남아 테스트를 헷갈리게 하면, 사용자 승인 후 `npm run preview:publish -- --reset`으로 `cloud-preview`를 `origin/main`으로 되돌린다.

### 로컬·클라우드 실행

- **PC** — Node.js 20 이상에서 `local-server.cmd`(Windows)·`local-server.command`(macOS, Linux는 `./local-server.command`)를 실행하거나 `npm run dev`. 주소는 VS Code Live Server와 같은 `http://127.0.0.1:5500/`이고 포트는 `npm run dev -- --port 5501`로 바꾼다. 서버 창에서 `Ctrl+C`로 끈다.
- **클라우드 세션** — `npm run dev:cloud`로 `0.0.0.0:3000`에서 실행한다. 세션 안의 브라우저 검사는 이 주소를 쓴다. Codex Cloud에서 자기 기기로 열려면 **Edit Environment → HTTP Previews**에 `3000`을 추가한다. Claude Code 클라우드는 포트를 외부에 열지 않으므로 사용자 확인은 고정 미리보기로 한다.
- 로컬 서버는 홈페이지·페이지·웹 자산·게임 데이터 산출물만 제공한다. 수정한 내용은 새로고침으로 본다.

### PC에서 고정 미리보기 커밋 따라가기

Vercel 대신 PC 브라우저로 `cloud-preview`를 보려면 Git과 Node.js 20 이상을 설치하고 실행기 하나를 저장한다. 실행기는 테스트 전용 폴더에 최신 `cloud-preview`를 받아 `http://127.0.0.1:5500/`을 열고, 페이지를 열거나 새로고침할 때 새 커밋이 있으면 받은 뒤 제공한다(`scripts/sync-cloud-preview.js`). 연결 오류가 나면 PC에 있는 버전이 열린다. 동기화 방식이 바뀌면 한 번 재시작한다.

- Windows는 `cloud-preview.cmd`를 더블클릭한다. 테스트 폴더는 `%LOCALAPPDATA%\CottageBoardPreview\cottage-board-site`다.
- macOS와 Linux는 `sh cloud-preview.command`. 테스트 폴더는 `$XDG_DATA_HOME/CottageBoardPreview/cottage-board-site`이고, `XDG_DATA_HOME`이 없으면 `~/.local/share`를 쓴다.

테스트 폴더에서 직접 수정하거나 커밋하면 동기화가 멈춘다. 실행 창에서 테스트 중인 커밋을 확인할 수 있다.

### 격리 브라우저 검사

`node scripts/verify-record-demo.js`는 홈 최근 플레이, 기록 보기·입력, 개별 게임 기록, 모임원 프로필을 모바일 브라우저에서 검사한다. 좁은 수정은 `--scope=profile`로 모임원 프로필 이동을, `--scope=navigation`으로 기록 날짜·게임별 탐색, 동호회 모임 기록, 전체 게임 페이지를 검사할 수 있다. `--scope=recommendation`은 추천게임찾기 세 경로에서 목록 순서·화살표·스와이프·닫기 복귀를 검사한다. 샘플 저장은 테스트 탭의 세션에 남는다. 여러 화면이 공유하는 모달·내비게이션 계약 변경에는 관련 [공통 UI 회귀 검증](WORKFLOW_REFERENCE.md#공통-ui-회귀-검증)을 함께 적용한다. `npm run check`는 게임 데이터 파이프라인 상태를 검사한다.

## 1. 페이지 구조

```
/
├── index.html                      # 메인 (추천 게임, 인기 게임, 검색)
├── auth-callback.html              # 카카오 OAuth 리다이렉트 처리
├── pages/
│   ├── game/                       # 게임 찾기 & 기록
│   │   ├── owned-games.html        # 전체 게임 목록 + 필터 + 바텀시트
│   │   ├── game-reviews.html       # 플레이 기록 허브 (핵심 기능 페이지)
│   │   └── game-location.html      # 게임 위치 안내
│   ├── info/                       # 코티지보드 소개
│   │   ├── about.html              # 코티지가 만들어진 이유 (브랜드 스토리: Hero→WHY1→WHY2→4개 제약 목록→WHY 회수→버튼)
│   │   ├── price-rules.html        # 가격·이용 규칙 (이용요금→운영시간→이용 약속→음식 안내)
│   │   └── guide.html              # 홈페이지 기능 안내
│   ├── club/                       # 동호회
│   │   ├── club.html               # 동호회 소개
│   │   ├── club-intro.html         # 동호회 멤버 소개
│   │   ├── club-schedule.html      # 모임 플래너 (달력, 가능 시간 등록, 겹침 계산, 자유 댓글)
│   │   ├── club-meeting.html       # → club-schedule.html 리다이렉트 (구 투표 페이지)
│   │   ├── club-rules.html         # 동호회 규칙
│   │   └── club-history.html       # 모임 기록 & 사진 (DB 연동)
│   ├── admin/                      # 요청/관리
│   │   ├── requests.html           # 게임/간식 요청 (로그인 필요)
│   │   └── requests-admin.html     # 요청 관리 어드민 (오너 전용)
│   └── store/                      # 구 URL 리다이렉트 shim (카카오톡 링크 404 방지)
│       ├── requests.html           # → pages/admin/requests.html
│       └── requests-admin.html     # → pages/admin/requests-admin.html
├── scripts/                        # DB/운영/분석 스크립트 (게임 파이프라인과 무관)
│   ├── analyze-user-data.js        # 유저 데이터 전수 분석 (재사용 가능)
│   ├── recover-time-data.js        # total_minutes 복구 (완료, 보관)
│   ├── recover-user-data.js        # 유저 데이터 복구 (완료, 보관)
│   ├── recover-visit-count.js      # visit_count 복구 (완료, 보관)
│   ├── resize-existing-photos.js   # Storage 사진 일괄 리사이즈 (완료, 보관)
│   ├── crop-characters.js          # 캐릭터 스프라이트 크롭 (완료, 보관)
│   ├── split-characters.js         # 캐릭터 시트 분할 (완료, 보관)
│   ├── split-seasons.js            # 시즌 캐릭터 시트 분할 (완료, 보관)
│   ├── test-subsheet.js            # 서브시트 레이아웃 테스트
│   ├── test-profile-area.js        # 프로필 영역 테스트
│   ├── verify-notif-read.js        # 개별 알림 읽음 E2E 스모크 ⚠️운영DB 일시변경(finally 복원)
│   ├── audit-admin-analytics.js    # 관리자 분석 감사 — 절단/RLS + 렌더 (읽기전용)
│   ├── shot-admin-tabs.js          # 관리자 6개 탭 스크린샷 + 표시층 발견 #5~#7 판정 (읽기전용)
│   │                               # ⚠️출력 폴더를 리포 안으로 주지 말 것(Live Server 리로드로 죽음)
│   │                               # supabase 쓰기는 라우트로 차단(GET만 통과) + 실행 시 출력폴더 비움
│   ├── audit-anon-count.js         # #27 「비회원」 — 두 화면이 각각 무엇을 세는지 + 고아 마커 (읽기전용)
│   ├── probe-orphan-markers.js     # #27 고아 마커의 정체 — 사람 대조군 포함 (읽기전용)
│   ├── verify-anon-definition.js   # #27 옛/새 규칙 대조 + 음성 대조군 + 불변식 12건 (읽기전용)
│   ├── audit-drilldown.js          # P3b 「이걸 한 사람들」 명단을 DB에서 직접 집계 (읽기전용)
│   ├── verify-drilldown.js         # P3b 드릴다운 — 화면 명단 vs DB 교차 검증 (읽기전용)
│   │                               # 🚨 --negctl(음성 대조군)을 먼저 돌릴 것. 기대값을 1 비틀어
│   │                               #    그 줄에서만 🔴이 뜨는 걸 본 뒤에야 「전부 통과」를 믿는다
│   ├── verify-home-hero.js         # 히어로 미노출 + #recommend 딥링크 회귀 (읽기전용)
│   ├── probe-home-hero-recent.js   # 「최근 플레이」가 옛 기록을 보이던 원인 실측 (읽기전용)
│   ├── verify-home-hero-recent.js  # 「최근 플레이」 선택 로직 — 본문/사후 연결 게임평+사진 후보를
│   │                               #   supabase-client.js 실코드·합성 표본으로 검증(읽기전용). --negctl 먼저
│   │                               # ⚠️ setInterval을 스텁하지 말 것 — undici가 .unref()를 부른다.
│   │                               #   덮으면 전 쿼리가 죽고 검사기가 0행을 정상처럼 보고한다
│   ├── verify-profile-board-ia.js  # 028 프로필 깊이·어려웠던 게임·날짜별 학습 의지 DB/API 계약
│   │                               #   기본 모의 DB(무접속), --live는 격리 행 왕복·삭제. --negctl 먼저
│   ├── verify-meeting-board-ia.js  # 모임 보드 평소 참조/가까운 미래 범위/날짜별 게임 SSOT 계약
│   │                               #   DB 무접속. --negctl로 이번 주 경계 퇴행 감지 확인
│   ├── verify-record-modal-ux.js   # 홈 최근 플레이 → 기록 iframe 모달의 compact/embed·sticky 탭·날짜별 월 단일 accordion 계약
│   │                               #   DB 무접속. 독립 페이지 상단 구조와 기록 입력 API 경로를 함께 보존 확인
│   ├── verify-planner-profile-today.js # 개인 날짜 상세의 프로필 평소/날짜별 오늘 분리와 편집 보존
│   │                               #   DB 무접속. --negctl로 정보 순서 판정 확인
│   ├── verify-meeting-detail-game-editor.js # 모임 조율의 본인 게임 편집 이전 계약
│   │                               #   DB 무접속. --negctl로 본인 전용 게이트 판정 확인
│   ├── verify-party-size.js        # 모임 인원(등록 건수 ≠ 방문 인원) — 회귀 불변식 + 엣지 (읽기전용)
│   │                               #   --negctl 먼저. --live를 줘야 실DB 조회(guest_count 필드 확인)
│   ├── verify-intro-questionnaire.js # 필수 자기소개 문항·원자적 RPC·교환권 1회 unique 계약 (DB 불필요)
│   │                               #   --negctl은 unique index를 제거해 검사기가 누락을 잡는지 확인
│   ├── verify-title-links.js       # TITLE_DEFS ↔ ACH_DEFS.rewards.title 정합성 (DB 불필요)
│   │                               #   고아/허수/중복/임계값 불일치 4종. --negctl 먼저 돌릴 것
│   ├── audit-member-today.js       # 회원 카드 「오늘」 칩이 사라지는 조건 실측 (읽기전용)
│   │                               #   --negctl 먼저. 오늘 회원 체류가 0건이면 아무것도
│   │                               #   판정 못 한다고 스스로 보고한다(--days N으로 범위 확대)
│   ├── verify-character-assets.js  # ACH_DEFS.rewards.character ↔ 실제 png 대조 (DB 불필요)
│   │                               #   onerror 폴백이 404를 가려 눈으론 안 잡히는 자리.
│   │                               #   --negctl 먼저. 전건 누락이면 경로 규칙 어긋남으로 보고 중단
│   ├── audit-referrer.js           # #28 page_sessions.referrer 실제 값 분포 + 「직접 방문」으로
│   │                               #   접힌 행 (읽기전용). 착수 첫 동작인 재측정용
│   ├── verify-referrer.js          # #28 유입 소스가 「직접 방문」에서 갈라지는가 (읽기전용)
│   │                               #   --negctl 먼저. categorizeRef와 집계 루프를 화면 코드에서
│   │                               #   원문 그대로 잘라 eval + 14개 페이지 로드 순서 전수
│   ├── audit-notifications.js      # 알림 — 사람별 줄 수 + 유형별 「줄 vs 원본행」 (읽기전용)
│   │                               #   getMyNotifications를 실제 회원 전원에게 돌린다.
│   │                               #   묶음을 새로 넣기 전후로 돌려 줄 수가 실제로 줄었는지 볼 것
│   ├── verify-iframe-rows.js       # #24 「홈 방문 1회 = page_sessions 1행」 사후 확인 (읽기전용)
│   │                               #   --negctl 먼저. 같은 session_key+같은 초에 index와
│   │                               #   프레임 페이지가 함께 들어온 묶음을 센다. 수정 이후
│   │                               #   구간에 행이 없으면 「통과」가 아니라 「판정 불가」로 보고한다
│   │                               #   🚨 이 스크립트의 「✅ 0건」만으로 종결하지 말 것 — 아래 짝을 먼저
│   ├── verify-iframe-precondition.js # 위 판정의 **표본이 있는지**를 잰다 (읽기전용)
│   │                               #   버그는 「로그인 상태 홈 방문」에서만 발동한다(iframe 미리로드가
│   │                               #   kakao-auth-ready 이후, 세션당 1회). 그 기회 수를 세어
│   │                               #   판정에 필요한 표본(현재 11건)과 대조한다. 2026-07-22에
│   │                               #   verify-iframe-rows의 「✅ 0건」이 무증상 구간이었음을 이걸로 잡았다
│   ├── audit-session-double-insert.js # 「방문 1회 = page_sessions 몇 행인가」 실측 (읽기전용)
│   │                               #   --negctl 먼저. 화면의 normalizePageKey를 원문 그대로
│   │                               #   잘라 eval한다 — 원본 page로 묶으면 과거 쌍을 못 본다
│   ├── verify-session-dedup.js     # 위 부풀림의 읽기측 접기(collapseTwinInserts) 검증 (읽기전용)
│   │                               #   --negctl(창 -1ms) 먼저. 0ms는 `<=0`이라 동시 행이 접혀
│   │                               #   대조군이 성립하지 않는다. 불변식 6종 + 화면 「진입 N회」 변화
│   ├── verify-past-meeting-actions.js # A-10 지난 날짜의 무반응 버튼(✎/✕·등록) 제거 검증 (DB 불필요)
│   │                               #   --negctl 먼저. day-detail.js를 실제 eval하고,
│   │                               #   index-page.js의 판정식은 원문 그대로 잘라 eval한다
│   ├── link-bbok-0711-records.js   # (구·되돌림) 뽁님 게임평 → 호핀 세션에 새 기록 삽입 접근.
│   │                               #   같은 게임 2번 뜨는 문제로 --undo 완료. 보관만
│   ├── link-bbok-0711-comments.js  # (P1) 뽁님 7/11 게임평 game_comments.record_id를 호핀
│   │                               #   7/11 기록 id로 세팅 → 기록 아래 표시(새 기록 안 만듦).
│   │                               #   ⚠️운영DB UPDATE. 기본 드라이런, --commit. --undo로 NULL 복원.
│   │                               #   🚨 마이그레이션 014 선행 필수(없으면 드라이런도 400).
│   │                               #   멱등(이미 그 record_id면 건너뜀). 원본 코멘트는 안 지움
│   ├── verify-history-caption.js   # 모임 기록 「캡션복사」 양식 (DB 불필요, --live로 실DB 대조)
│   │                               #   --negctl 먼저. club-history.html의 formatPlayTime·
│   │                               #   formatScore·buildCaption을 원문 그대로 잘라 eval한다
│   │                               #   🚨 score_note는 자유 텍스트다 — 「점」을 무조건 붙이면
│   │                               #      「실패점」이 된다(실측 51행 중 21건이 숫자가 아님)
│   ├── verify-esch-unify.js        # GS5 escH 사본 통합 — 정본 동작(eval) + 남은 사본 스캔 (DB 불필요)
│   │                               #   --negctl 먼저. ALLOW에 「통합 대상 아님」 4종의 이유가 있다
│   ├── audit-nick-click.js         # 참여자 닉네임 태그 중 몇 개가 회원과 연결되는가 (읽기전용)
│   │                               #   --negctl 먼저(맵을 비우면 0%). game-reviews.js의 맵 구성을
│   │                               #   원문 그대로 재현한다. 안 열리는 이름 목록을 함께 낸다 —
│   │                               #   비회원 손님 이름이면 정상, 회원인데 빠졌으면 버그다
│   ├── verify-cross-nav.js         # 닉네임 클릭 + 크로스 페이지 복귀 링크 (DB 불필요)
│   │                               #   --negctl 먼저. renderCrossBackLink를 원문 그대로 잘라 eval
│   ├── shot-cross-nav.js           # 위 둘의 육안 확인 스크린샷 (읽기전용, supabase 쓰기 차단)
│   │                               #   ⚠️ HEAD(count) 요청도 함께 막히므로 보드 안의 개수는 가짜다
│   ├── verify-member-period.js     # 회원 카드 펼침의 기간 선택 — 계산 층 (읽기전용)
│   │                               #   --negctl 먼저. 화면의 기간 헬퍼·pageMapFor를 원문 그대로
│   │                               #   잘라 eval하고, 대조군 집계는 일부러 손으로 따로 짰다
│   │                               #   (같은 코드를 두 번 부르면 검증이 아니라 반복이다).
│   │                               #   ⚠️ 잘라오는 조각은 **한 번의 eval**에 몰 것 — const는
│   │                               #      eval 밖으로 안 새서 나눠 부르면 서로도 못 본다
│   │                               #   ⚠️ 합성 데이터의 날짜를 박지 말 것(내일 썩는다)
│   ├── shot-member-period.js       # 위의 화면 층 + 스크린샷 (읽기전용, supabase 쓰기 차단)
│   │                               #   표·버튼 숫자·기준 표기가 같은 기간을 말하는지 + 390px
│   │                               #   🚨 회원 탭 키는 **member**(단수)다. 'members'로 쓰면 클릭이
│   │                               #      무효인데 querySelector는 숨은 카드도 찾아줘서
│   │                               #      「숨겨진 패널을 재고 전부 통과」가 된다(실제로 그랬다)
│   ├── _member-analytics.js        # (P4) 검증 스크립트용 공용 로더 — member-analytics.js를
│   │                               #   eval해 window.MemberAnalytics를 꺼내온다(사본 금지, #15).
│   │                               #   mutate(src)로 음성 대조군용 소스 변형 지원
│   ├── verify-member-board-admin.js # (P4) 오너 「회원 분석」 섹션 — 가드 진리표 + countMemberEvents
│   │                               #   독립대조 + 필터조회 충실도 (읽기전용). --negctl 먼저
│   ├── shot-member-board-admin.js  # (P4) 위의 브라우저 렌더 — 오너엔 카드·amb, 비오너엔 미표시
│   │                               #   (읽기전용, 뮤테이션만 차단). 🚨 HEAD(count)는 통과시킬 것 —
│   │                               #   막으면 getMyStats가 깨져 패널이 안 뜬다(카드 0으로 오판)
│   ├── verify-lost-update.js       # #22 profiles read-modify-write 손실 재현 + 수정 후 검증
│   │                               # ⚠️운영DB에 임시 행 1개 생성(finally 삭제 + 삭제 재확인)
│   │                               # 순차 대조군 내장 — 순차가 N이 아니면 결과 신뢰 금지
│   ├── build-shelf-photos.js       # (2026-08) 게임위치 페이지 책장 사진 원본(raw/, gitignore,
│   │                               #   배경제거 컷아웃 PNG)을 shelf-locations.js SHELF_GROUPS id
│   │                               #   기준 assets/images/shelf-locations/{id}.webp 로 크롭+압축.
│   │                               #   computeContentBBox: 알파채널 축소+blur로 상자 사이 틈을
│   │                               #   이어붙인 뒤 연결요소(flood fill)에서 가장 큰 덩어리의 bbox만
│   │                               #   취해 원본을 크롭 — 단순 trim()은 귀퉁이에 안 지워진 배경
│   │                               #   조각 하나에도 bbox가 거기까지 넓어져 실패(전량 재작업 사례).
│   │                               #   webp로 저장(알파 유지, jpeg면 라이트박스에서 검은 박스로 보임).
│   │                               #   raw 파일명은 섹션 코드(A, A-1, C-1...)로 매칭 — 사진 교체 시
│   │                               #   raw/에 같은 코드 파일명으로 넣고 재실행. DB 무관, 읽기전용 아님(로컬 파일 쓰기만)
│   │
│   # 🚨 브라우저로 사이트를 띄우는 검증 스크립트 주의 (2026-07-19 실제 오염)
│   #   localStorage에 가짜 kakao_user를 심으면 **사이트 코드가 실제로 upsertProfile을
│   #   실행해 운영 profiles에 행을 만든다**. page_views·page_events도 함께 쌓인다.
│   #   → 반드시 finally에서 정리하고, **삭제 후 건수를 재확인**할 것.
│   #   → page_views·page_events는 anon DELETE 정책이 없어 **스크립트로는 못 지운다**
│   #      (SQL Editor 필요). 상세는 db-schema.md 「anon 키로는 지울 수 없다」.
│   #   → 실측 사례: 프로브 3개가 정리 없이 끝나 profiles 4행·page_views 14행·
│   #      page_events 14행이 남았고, 관리자 회원 수가 20→24로 보였다.
│   ├── ss_subsheet/                # 서브시트 스크린샷 (비교용 이미지)
│   ├── ss_4axis/                   # 4축 UI 스크린샷
│   └── ss_profile/                 # 프로필 패널 스크린샷
```

### 헤더 메뉴 구조 (assets/js/header.js)

사이트 지도 순서(홈 → 공간 이용 → 게임 찾기 → 플레이 기록 → 동호회 모임, 2026-12-12)를 메뉴·홈 허브 칩 줄(첫 화면 입구 버튼 겸 고정 줄)이 같이 쓴다. 홈 섹션도 같은 순서(히어로 → 공간 이용 `#space` → 게임 찾기 `#recommend` → 플레이 기록 `#recent-play` → 동호회 모임 `#meeting`)이고, 각 섹션은 허브 이름을 제목으로 단 진갈색 띠(`.home-band`)로 시작한다. 섹션 본문으로 이어지는 링크는 본문 상자 오른쪽 위 탭(`.content-tabs`, 설명 + 굵은 이름)이다.

```
홈                            ← 모바일 메뉴에만(PC는 로고가 홈). 메인에서 추천 섹션을 안 볼 때 현재 항목(글자만 감싸는 채움), 누르면 맨 위로
공간 이용                     ← 펼침 그룹
 만들어진 이유(info/about.html) | 가격·이용 규칙 | 홈페이지 기능 | 요청하기

게임 찾기                     ← 펼침 그룹
 입문 코스 | 인원으로 찾기 | 전체 게임 | 게임 위치
   입문 코스·인원으로 찾기는 메인 #recommend의 두 탭(메인 밖에서는 index.html#recommend, #recommend=filter)

플레이 기록 보기 · 남기기     ← .menu-solo 한 줄, 펼치지 않음. 점 양쪽이 각각 링크
   (game-reviews.html, game-reviews.html?tab=input). PC 상단에서는 「플레이 기록 · 남기기」
   두 링크는 같은 색. 기록 페이지에서는 열린 탭 쪽만 현재 항목(game-reviews.js가 `cottage-records-tab` 이벤트로
   알리고 script-nav.js가 받는다).
   메인 표시 규칙: 채움(is-current) = 지금 있는 원본, 막대(preview-active) = 보고 있는 다른 페이지의 미리보기.
   첫 화면 → 「홈」 채움 / 추천 섹션 → 「입문 코스」(또는 「인원으로 찾기」) 채움 / 플레이 기록·모임 섹션 → 「홈」 채움 +
   이 줄·「모임 플래너」 왼쪽 막대. 지금 허브는 홈 칩 줄과 같은 판정(index-page.js window.getHomeHubCurrent)을 써서
   칩과 메뉴가 같은 지점에서 바뀌고, 메뉴를 눌러 이동해도 스크롤로 온 것과 같은 표시가 된다.

동호회 모임                   ← 펼침 그룹
 모임 플래너 | 모임원 프로필 | 모임 기록·사진 | 참여 안내(club/club-rules.html)
```

- 모바일은 햄버거를 누르면 헤더 바로 밑에 화면 폭 가로 메뉴가 붙어 뜬다(메인 히어로 허브 칩 줄과 같은 칸 채움 문법, 모서리 없음). 첫 줄은 허브 5칸(홈 / 공간 이용 / 게임 찾기 / 플레이 기록 / 동호회 모임), 둘째 줄은 펼친 그룹의 하위 메뉴(베이지 바탕, 한 번에 한 그룹), 끝 줄은 오른쪽 끝에 붙은 계정 칸(비로그인 「카카오 로그인」, 회원 「내 보드」, 관리자는 그 왼쪽에 「관리자 페이지」)이다. 하위 메뉴가 없으면(홈·플레이 기록) 계정 줄이 둘째 줄이 된다. 지금 있는 허브 칸과 현재 하위 항목은 칸 전체를 진갈색으로 채우고, 다른 그룹을 눌러 펼치면 그 칸은 하위 메뉴 줄과 같은 베이지로 이어진다. 플레이 기록 칸은 「플레이 기록」 하나이고 남기기는 페이지 탭으로 들어간다. HTML은 PC와 같고 CSS에서 그룹 껍데기를 `display:contents`로 풀어 줄을 나눈다. PC는 같은 순서의 세로 hover 드롭다운이다.
- 그룹은 `data-menu-hub`(game·records·club·info)로 찾는다. `동호회 홈`(club/club.html)은 메뉴에서 빠졌고, 동호회 하위 페이지가 메뉴 항목과 정확히 맞지 않으면 동호회 모임 그룹만 펼친다.
- 경로 표시는 하위 페이지 타이틀 띠 안 첫 줄 「‹ ⌂ 상위 허브」(`.band-crumb`, 한 단계)이고 메인 허브 섹션으로 간다: 공간 이용 → `index.html#space`, 게임 찾기 → `#recommend`, 플레이 기록 → `#recent-play`, 동호회 모임 → `#meeting`. 홈에서 들어온 경우(같은 출처 `/`·`/index.html` referrer)는 header.js가 `history.back()`으로 원래 스크롤 자리로 돌려보낸다. 요청 관리(requests-admin)는 집 아이콘 없이 「‹ 요청하기」다.

### 페이지별 인증 요구

| 페이지 | 인증 필요 | 오너 전용 |
|--------|----------|----------|
| index.html | 선택 (별점 등) | N |
| game/owned-games.html | 선택 (코멘트, 따봉, 플레이 기록 필터) | N |
| game/game-reviews.html | 기록 입력 시 필수 | N |
| admin/requests.html | 필수 | N |
| admin/requests-admin.html | 필수 | **Y** |
| club/club-* | 대부분 선택 | N |

---

## 2. JS 파일 역할

```
assets/js/
├── header.js                   # 헤더 HTML 주입(로고·메뉴·검색버튼) + embed 모드 처리(query/hash의 embed=1 시 헤더 미삽입,
│                               #   내부 .html 링크 클릭에 embed=1 자동 전파). data-index="true" 스크립트 속성으로
│                               #   index.html vs 하위 페이지 상대경로 분기. 상세는 §2-A "embed 모드"
├── modal-stack-host.js         # 홈페이지 기능·플래너 보기·모임원 프로필 root의 공통 parent frame stack host
│                               #   (route registry, top source 검증, push/pop, inert, child active-view)
├── supabase-config.js          # Supabase URL + anonKey 설정 (window.SUPABASE_CONFIG)
├── supabase-client.js          # DB 접근 모듈 (window.CottageDB, window._cottageSess, window.escH 노출)
│                               # 방문자 추적(__visitor__), 체류시간, 비로그인 heartbeat 포함
├── kakao-auth.js               # 카카오 로그인/로그아웃, 프로필 패널, 알림, 교환권
│                               # (window.getKakaoUser / openProfilePanel 노출)
├── profile-board.js            # 프로필 본문·카드 요약 렌더링. kakao-auth.js 앞에서 로드
├── profile-panel.js            # 내 보드 데이터 조회, 하위 보드 외곽과 닫기, 모임원 탐색, 기록 보드. kakao-auth.js 앞에서 로드
│                               # day-detail.js + member-analytics.js를 자기경로 동적 로드(모든 페이지)
│                               # 오너가 남의 보드 열면 「회원 분석」 오너 섹션(_renderAdminMemberBoard, P4)
├── member-analytics.js         # 관리자 「한 사람」 집계 단일 소스(window.MemberAnalytics, P4)
│                               # 기간 헬퍼·페이지 정규화·페이지 맵·이벤트 계열(EVENT_FAMILIES)
│                               # requests-admin.html과 kakao-auth 오너 섹션이 공유(#15 방지)
│                               # 순수 함수만 — 상세는 docs/js-api.md MemberAnalytics
├── script-nav.js               # 한글 검색 유틸, rootPath, 모바일 메뉴/스크롤스파이, 헤더 검색, 카드 이벤트, 세션 트래커
├── game-sheet.js               # GameView, 게임 데이터 포매터, 게임시트, 플레이 모달, 코멘트·사진 모달
├── game-display-adapter.js     # gameData → 화면 출력용 view adapter (window.COTTAGE_GAMES 생성) · 난이도 시스템(getDifficultyData/normalizeLevelValue, GS7 이관)
├── game-reviews.js             # 플레이기록 허브 (game-reviews.html 전용)
│                               # 기록 등록·수정·삭제, 모임/게임별 보기, 사진 업로드
│                               # 게임명 자동완성은 보유 목록과 game_play_records.game_id의 저장 이름을 합친다.
├── achievements.js             # 업적·캐릭터·칭호 체크 및 지급 (window.checkAchievements 노출)
├── day-detail.js               # 일정 상세 모달 + 막대 공용 컴포넌트 (즉시실행 IIFE, CSS 자기주입)
│                               # window 노출: renderDayDetailHTML / openDayDetailModal /
│                               #   openDateScheduleModal / openDateMeetingModal /
│                               #   buildBarsInCard(dayVotes, voteGames, myVote)
│                               # 로드 페이지: index.html, club-schedule.html
│                               # 의존: window.CottageDB (getMeetingVotes, getMeetingVoteGames,
│                               #   getProfileBoardData — 개인 날짜 상세의 평소 참조),
│                               #   window.COTTAGE_GAMES (게임명 해석, optional),
│                               #   window.openOtherProfileSheet/openOtherMeetingSheet (kakao-auth.js — 참여자 이름/카드 클릭),
│                               #   window.getGameKeyById (play-records-utils.js) +
│                               #     window.ensureGameSheet/openGameSheet (game-sheet.js — 게임 행 클릭)
│                               # ⚠️ 위 전역은 전부 클릭 시점에 window.X?.()로 참조할 것 —
│                               #   club-schedule.html은 day-detail.js를 kakao-auth.js·game-sheet.js·
│                               #   play-records-utils.js보다 먼저 로드하므로 IIFE 실행 시점 스냅샷은 undefined
│                               # index-page.js → openDateMeetingModal 호출 (홈 미리보기 카드 클릭)
│                               # club-schedule.html → openDateScheduleModal 호출 (막대 클릭).
│                               #   프로필의 평소 유형·깊이·경험과 해당 날짜의 유형·깊이·성향·모집
│                               #   문구·게임을 「평소」「오늘」 두 구획으로 표시한다. 대표 게임/인원
│                               #   조건은 기존처럼 본인만 편집하고 타인은 readOnly다.
│                               # openDateMeetingModal은 날짜 전체 「모임 현황」·「인원 조율」·「참여자별 상세」를
│                               #   세 섹션으로 보여 준다. 인원 조율은 기존 룰렛을 제공하고, 본인 카드의 오늘 게임에서 희망 인원만 즉시
│                               #   편집하고 게임 추가·삭제·대표 지정은 기존 플래너 편집을 유지한다.
├── booklet-courses-data.js      # 추천게임 책자 코스 정적 데이터(window.BOOKLET_COURSES, 2026-08)
│                               # DB 아님 — 책자가 자주 안 바뀐다는 전제로 코드 배포로만 갱신
│                               # gameKey는 cottage-games-data-output.js(window.gameData) 키와 일치해야 함
│                               # index.html에서 index-page.js보다 먼저 로드(추천 코스 탭이 참조)
│                               # requests-admin.html도 로드 — 「게임 관리」 시트의 빠른 선택 칩(52개,
│                               #   코스별 그룹)이 이 데이터로 검색 없이 게임을 고를 수 있게 함(2026-08-10)
├── index-page.js               # 메인 페이지 전용 (추천게임, 인기게임, 홈 모임 미리보기)
│                               # day-detail.js 함수 호출 (openDateMeetingModal)
│                               # 🎲 추천 섹션(#recommend)은 '입문 코스'/'인원으로 찾기' 2탭.
│                               #   히어로 「게임 찾기」·메뉴 「입문 코스」·QR(/qr-game-recommend)은
│                               #   openRecommendSectionOnTab('course'), 메뉴 「인원으로 찾기」와
│                               #   #recommend=filter는 'filter'로 진입. 인원 탭은 recommendFilter와 gameScroll을 사용한다.
│                               #   ⚠️ recommendModal(전체화면 조건선택 모달)은 죽은 코드 —
│                               #   여는 버튼이 DOM에 없다(2026-08 확인). 되살리지 말 것,
│                               #   인라인 recommendFilter에서 인원·난이도·게임방식 조건을 제공한다.
│                               # index.html#recommend는 히어로 통계와 별도로
│                               # 입문 코스를 열고 헤더·허브 칩 줄 아래로 이동한다. #recent-play도 기록이 채워진 뒤 맞춘다.
│                               # 히어로: H1 하나(공간 소개 + 브랜드명) · 이용 정보 두 줄. 입구 버튼은 히어로 밖 칩 줄이 맡는다.
│                               # 허브 칩 줄 #homeHubChips(initHomeHubChips): 첫 화면 맨 아래(히어로 높이가 칩 줄 높이만큼 짧다)의
│                               #   입구 버튼이고, 스크롤하면 헤더 밑에 붙어(is-stuck) 지금 보는 섹션의 허브를 is-current로 채운다.
│                               #   맨 앞 「홈」 칩(#homeHubHome)은 첫 화면과 첫 섹션 전까지 채워지고, 누르면 맨 위로 올라간다.
│                               #   칩 id는 예전 히어로 버튼 것(게임 찾기 #openRecommendModal / 플레이 기록 #heroRecordBtn /
│                               #   동호회 모임 #heroMeetingBtn, 공간 이용 #homeHubSpace → #space 섹션)이라 클릭 이벤트 이름이 그대로다.
│                               #   섹션 이동은 scrollToHomeSection 하나로 헤더+칩 줄 높이를 뺀다(CSS scroll-margin과 같은 틈).
├── owned-games-page.js         # owned-games.html 전용 (게임 목록 필터·렌더)
├── play-records-utils.js       # 공유 유틸 (parsePhotoUrls / openLightbox / attachAc / initTagInput 등)
│                               # renderCrossBackLink: ?from= 키로 게시판 간 복귀 링크 삽입
│                               #   (플레이기록 ↔ 동호회 기록&사진. 키 추가는 _BACK_TARGETS 한 곳)
│                               # buildRecordCaption/copyCaption: 「이 날 캡션 복사」 조립·복사 (SSOT)
│                               #   ⚠️ 페이지에 사본을 만들지 말 것 — verify-history-caption.js가 막는다
│                               # normalizeNick: 참여자 이름↔회원 닉네임 대조(공백 제거+소문자).
│                               #   맵을 만들 때와 조회할 때 **양쪽 다** 통과시킬 것
│                               # trackMoreMenu/untrackMoreMenu: 이제 빈 껍데기(호출부 호환용).
│                               #   ⋯ 메뉴 위치는 **CSS의 absolute 하나로 끝난다** — JS로 좌표를
│                               #   계산하지 말 것. 2026-07-22에 두 번 틀렸다(fixed+스크롤 추종 →
│                               #   위로 펼치기). 근원은 `.pr-session{overflow:hidden}`이었고 그걸
│                               #   없앤 뒤 헤더가 자기 border-radius를 갖게 해 모서리를 지켰다.
│                               #   회귀 방지: scripts/verify-cross-nav.js ②-b
└── page-labels.js              # 페이지 경로→한글 라벨 단일 소스 (window.COTTAGE_PAGE_LABELS{,_BY_PATH})
                                 # ⚠️ 새 _trackPvOnce/trackPageView 가상 페이지 키를 추가하면
                                 #   COTTAGE_PAGE_LABELS에 라벨도 같이 추가할 것 — 관리자 분석이
                                 #   `_pageLabels[r.page] || r.page` 폴백이라 라벨이 없으면 slug가
                                 #   그대로 노출되고 에러는 안 남(조용히 발생). 2026-07-16에
                                 #   my-board-meeting·other-board가 실제로 이 상태였음(커밋 aaa0b1d)
                                 # script-nav.js를 로드하는 모든 페이지에서 script-nav.js 직전 로드 필수
                                 # 로드 순서: page-labels.js → script-nav.js → game-sheet.js → 페이지별 JS
```

함수 목록 → [docs/js-api.md](js-api.md)

---

## 2-A. 인앱 iframe 시트 패턴

### 기록 센터 실제 렌더 경계

`index.html`의 `#openRecordViewBtn`은 `assets/js/index-page.js`의
`openModal('records')`를 거쳐 `#recordIframeFrame`에
`pages/game/game-reviews.html`을 embed URL로 로드한다. iframe 내부의
`assets/js/game-reviews.js`가 `initHub()`를 실행하고, `loadRecords()`의
데이터 로딩 완료 후 `renderRecords()`와 `renderDateView()`가 기록 월을
렌더링한다. 월 기본 open·single-open·탭 재클릭 scroll-top은 이 iframe
문서의 상태를 기준으로 동작한다.

홈 최근 플레이에서 특정 판을 열 때는 같은 iframe에 탭과 기록 ID를 전달한다.
프리로드 중인 조회와 이미 불러온 기록을 재사용하고, 해당 판에 맞춰 스크롤한 뒤
모달 본문을 표시한다. 홈에서 기록이 바뀌면 iframe의 캐시를 무효화한다.

기록 iframe은 query/hash의 `embed` 표식뿐 아니라 실제 iframe 여부도
확인하므로 redirect가 URL 표식을 잃어도 embed CSS와 모달 동작 경계를
유지한다.

### embed 모드 (`?embed=1`)

URL query 또는 hash에 `embed=1`이 있으면 `header.js`가 `body.embed-mode` 클래스 추가 후 헤더 미삽입. localhost의 extensionless redirect가 query를 버리는 경로에서는 hash 표식을 사용한다.
`style.css`에 전역 규칙 → `body.embed-mode .site-header, .site-footer { display:none }`

embed 모드에서는 `header.js`가 `document` 클릭을 가로채 내부 `.html` 링크 클릭 시 `embed=1`을 자동으로 붙여 재이동시킨다(143차-176) — 시트 안에서 다른 내부 링크(브레드크럼, 카드 등)를 눌러도 헤더가 다시 삽입되지 않도록 하는 단일 진입점. 외부 링크·`target="_blank"`·`#`/`mailto:`/`tel:`/`javascript:` 링크는 제외.

사용 페이지:
- `game-location.html` — `openShelfSheet(url)`이 `?embed=1&highlight=GAMEID` URL로 호출
- `guide.html` — `openGuideOverlay(href)` 내부에서 `?embed=1` 자동 추가
- `index.html` 홈 코티지 모임의 `모임원 프로필`은 `club-intro.html?embed=1#embed=1`을 기존 `record-iframe-modal` 규격으로 연다. localhost의 extensionless redirect가 query를 버려도 hash 표식으로 iframe의 `body.embed-mode`를 유지한다. 부모 모달은 제목 전용 header를 두지 않고 닫기 제어와 iframe 본문을 바로 보여주며, embed 상태는 iframe 안의 독립 페이지 chrome(공통 header·breadcrumb·mini hero·footer)만 숨긴다. iframe 자체는 frame guard로 추적하지 않고, 부모가 기존 `club-intro` active-view 키를 열기 1회 push·모든 닫기 경로에서 같은 token 1회 pop해 체류 구간만 분할한다.
- 내 프로필 보드의 `프로필 작성/수정`도 같은 `club-intro.html` canonical wizard를 iframe으로 연다. `wizard=1`은 data 준비 뒤 부모가 auto-start를 요청한다는 entry intent뿐이며, 부모가 `parent-surface` presentation을 메시지로 명시해 기존 `.record-iframe-panel` outer geometry를 제공한다. renderer의 prefill/edit/save/쿠폰 로직은 iframe에 남고, profile-board parent는 active-view·ESC·body lock과 최종 close lifecycle만 소유한다.

⚠️ **헤더 높이 기반 CSS는 `body.embed-mode{--header-total-h:0px}` 하나로 다 안 잡힌다** — 이 재정의는 **body의 자손**에게만 적용되고, `html{scroll-padding-top:var(--header-total-h)}`(style.css 81번째 줄)처럼 **`<html>` 자신에** 선언된 속성은 `<body>`가 그 조상이라 변수 재정의가 거꾸로 안 흐른다(2026-08-10, `game-location.html`의 `shelf=` 자동 스크롤이 헤더 없는 embed 화면에서도 매번 52px씩 못 미치던 사건 — `html:has(body.embed-mode){scroll-padding-top:0}`로 별도 수정, 현재 사용하는 작업 규칙 파일의 반복 패치 정지 규칙에도 기록). **새 embed 대응 CSS를 `<html>` 셀렉터에 선언하려면 `body.embed-mode` 변수 재정의로는 안 되고 `html:has(body.embed-mode)`(또는 JS로 `<html>`에도 클래스 부여)가 필요하다.**

### embed 화면의 chrome 경계

홈 센터모달이나 `pages/info/guide.html`의 `#guideIframeOverlay`에서 독립 페이지를 임베드할 때는 해당 페이지의 글로벌 header/footer, breadcrumb, hero, page title을 숨기고 실제 기능 UI부터 시작한다. `game-reviews.html`의 기록 탭, `club-schedule.html`의 주간 플래너 UI, `requests.html`의 요청 폼처럼 기능 역할을 하는 UI는 유지한다. 직접 URL로 들어간 독립 페이지에서는 이 embed 규칙을 적용하지 않는다.

### openShelfSheet (game-sheet.js)

게임 상세시트 위에 게임위치 페이지를 바텀시트로 표시하는 스택 내비게이션.

`openShelfSheet()`는 기존 dim/panel/scroll tree를 유지하는 local sheet이며 새 Host frame으로 승격하지 않는다. Host 문맥에서는 `CottageFunctionalSurface.requestAncestor()`가 ancestor presentation을 요청해 requesting Host 바로 위 local layer를 계산한다. 새 전역 고정 z-index를 부여하지 않으며, presentation stack과 local navigation의 정본은 [UI_PATTERNS.md](UI_PATTERNS.md) P3-B다.

```
게임시트(A) 열림
  → openShelfSheet(?embed=1&highlight=A) 호출
  → 선반 오버레이 표시 — 선반에서 게임 칩 클릭
  → postMessage({ action:'openGame', gameId }) 수신
  → 선반 iframe DOM은 inert/hidden으로 보존하고 A의 scroll·일반 game history를 snapshot
  → 같은 persistent #gameSheet presentation root에 B 렌더
  → active view stack: game-sheet(A) → game-location-shelf → game-sheet(B)
  → B의 ←/ESC: B token pop → 보존된 선반 iframe(목록·scroll·선택 상태)을 다시 표시
  → B에서 게임 위치를 다시 거치면 이전 context를 parent로 보존해 `A → 위치1 → B → 위치2 → C → 위치2 → B → 위치1 → A`를 복원. 숨겨 보존한 이전 위치 overlay는 canonical `#shelfSheetOverlay` ID를 잠시 반납해 새 위치 진입에서 제거되지 않는다.
  → 선반의 ←/ESC: 선반 token pop → 바로 아래 복원된 게임정보 표시
  → B의 ×/backdrop: B·선반·A로 이어진 local chain 전체 종료
```

### openGuideOverlay (pages/info/guide.html)

이용안내 카드 클릭 → 해당 페이지를 인앱 iframe 오버레이(z:9000, viewport에서 상단 36px·하단 12px을 남기는 외곽틀)로 표시.
`?embed=1` 자동 추가 → 로드된 페이지의 헤더/푸터 자동 숨김.

홈페이지 기능·플래너 보기·모임원 프로필의 iframe root는 `assets/js/modal-stack-host.js`의 공통 Modal Stack Host를 사용한다. `modalStack=1` frame에서 `openRecommendOverlay`만 `{ kind, payload, presentation }` child frame을 요청한다. parent는 source가 현재 top iframe인지 확인하고 같은 viewport 외곽의 child iframe shell을 필요한 depth만큼 쌓으며, 아래 frame은 inert 상태로 DOM·scroll을 보존한다. Host는 `stackGeometry` variant로 outer shell 형태를 선택하되 child가 inset을 다시 소유하지 않는다. `game-sheet`, `profile-panel`, `game-location`은 feature-owned canonical renderer를 유지하되, Host iframe에서 independent overlay가 필요하면 `CottageFunctionalSurface.requestAncestor()`가 이미 로드된 ancestor document의 같은 renderer에 presentation document만 위임한다. `profile-panel`은 추가로 requesting Host의 `data-ui-presentation-layer-owner` 기준 `above-requesting-host` stack position을 받아 그 Host 바로 위에 표시한다. 이때 parent geometry/variant는 preserve이고 iframe의 fixed containing box를 넓히지 않는다. `meeting-adjust`의 compact variant와 profile 내부 local subsheet navigation은 각 feature renderer가 계속 소유한다. `data-ui-*` marker와 registry가 functional surface·geometry owner/variant·presentation document/stack owner·chrome·navigation·scroll boundary를 연결한다. `guide-child-mode`는 legacy compatibility class로만 남으며 CSS ownership은 data marker를 읽는다. 직접 URL과 capability 없는 일반 embed에는 이 위임을 적용하지 않는다.

---

### 모달/iframe 재사용 원칙 (2026-07-07 교훈)

홈에서 iframe으로 열리는 모달(기록·플래너 등)은 재사용 구조이므로 직전 상태가 잔류한다.

1. **open 시점에 목표 상태 전체를 선언한다.** 뷰 모드·주차·목적지 등 원하는 최종 상태를 postMessage 하나로 선언. close 시 청소나 부분 상태만의 리셋은 누락 경로(ESC·백드롭 등)가 생긴다.
2. **src 속성 비교로 재로드 스킵 금지.** iframe 내부 탐색 시 src 속성값은 바뀌지 않는다. 실제 현재 위치 확인은 `contentWindow.location.pathname` 사용.
3. **조건부 재로드.** 같은 페이지에 머물렀으면 postMessage로 탭/상태 전환, 다른 페이지로 이탈했으면 src 재설정.
4. **닫기 경로는 한 함수로 모은다 (2026-07-16 교훈).** dim(백드롭)·✕·ESC가 각자 닫기를 호출하면 레이어 가드(예: 라이트박스 먼저 닫기)가 한 곳에만 들어가고 나머지에서 누락된다. "닫기 요청은 항상 가장 위 레이어 하나만" 규칙을 한 함수(`closeTopLayer` 등)에 넣고 세 경로가 공유.
5. **iframe 경계에서 z-index로 클릭 가능성 추론 금지 (2026-07-16 교훈).** 부모 문서의 요소(모달 ✕ 등)는 iframe **내부** z-index로 가려지지 않는다. iframe 안 오버레이가 `z-index:9999`여도 그 위에 겹쳐 보이는 부모 버튼이 실제로 눌린다. "위 레이어라 밑은 클릭 불가"라는 추론은 같은 문서 안에서만 성립 — 크로스 도큐먼트는 실제 클릭 대상을 이벤트로 확인할 것. 사용자가 "특정 조건에서만"이라고 짚은 반례를 z-index 이론으로 반박하지 말 것.
6. **"닫고 전환"과 "겹쳐 쌓기"를 구분한다 (2026-07-17 교훈).** A에서 B를 열 때 **판단 기준은 사용자가 B를 닫은 뒤 무엇을 기대하는가** 하나다. "닫으면 A가 그대로 있어야지"라고 느끼는 관계면 그건 전환이 아니라 **레이어**다 → **A를 닫지 말고 B가 위에 뜨게** 한다(= z 순서 문제). A를 지우고 B를 연 뒤 복귀 장치(뒤로가기·`backTo`)를 다는 건 **오답**이다 — 복귀 버튼을 안 누르고 닫으면 A가 사라지고, 애초에 사용자는 "전환"한 적이 없다. 실제 사고: 이날모임 상세 → 닉네임 → 보드에서 보드가 모달보다 z가 낮다는 이유로 모달을 `remove()`했다가 "보드 닫으면 상세가 없어진다"는 지적을 받았고, 이어 `backTo`를 붙이려다 또 반려됐다. 정답은 **그 모달만 보드 아래 z로 내리고 안 닫는 것**이었다.
   - **z가 안 맞으면 z를 고친다 — 단 공유 클래스 전체가 아니라 그 인스턴스만.** `.dd-overlay`(9200)를 통째로 낮추면 **모임보드 서브시트 안에서 열리는** `openDatePreviewModal`이 뒤에 깔린다 → `openDateMeetingModal`에만 `.dd-overlay--under-board`(9050)를 줬다. **같은 클래스를 쓰는 다른 호출부가 "무엇 안에서" 열리는지 먼저 grep할 것.** (R10c 「z를 올려 고치지 말 것」의 대칭 — **내려도 깨진다**.)
   - **반대로 정당한 `close()`도 있다**: B가 A보다 z가 높을 수 없는 구조적 이유가 있고(예: 박스모달 9700 > 게임시트 9500) 사용자도 복귀를 기대하지 않는 자리. 이땐 닫는 게 맞다. **규칙은 "닫지 마라"가 아니라 "닫기 전에 레이어로 풀리는지 먼저 보라"이다.**

7. 🚨 **iframe은 부모 페이지의 구성요소지 별도 방문이 아니다 (2026-07-20 교훈).** index.html이 플래너·기록 모달을 iframe으로 **미리 로드**하는데, 각 프레임이 `supabase-client.js`를 다시 로드해 **자기 세션 추적을 돌리고 있었다** → 한 사람이 한 탭만 열어도 체류시간이 **3배**로 계상됐고, 사용자가 이동한 적 없는 페이지에 `page_views`·`record_start`까지 쌓였다(발견 #24·#25). 지금은 `_shouldSkipSessionTracking()`이 막는다.
   - ⚠️ **단 `trackEvent`(사용자 행동)에는 걸지 않는다** — 기록 모달 안에서 실제로 저장한 건 진짜다. 프레임을 이유로 버리면 퍼널이 다시 빈다. **가르는 기준은 "iframe 안에서 일어나도 진짜인가?" 하나.**

---

## 3. 인증 흐름

```
[유저] 카카오 로그인 버튼 클릭
  → kakao-auth.js: kakaoLogin()
  → Kakao.Auth.authorize() → 카카오 OAuth 서버
  → auth-callback.html?code=... 리다이렉트

auth-callback.html:
  1. code로 카카오 REST API 토큰 교환
  2. 토큰으로 /v2/user/me 프로필 조회
  3. localStorage.cottage_custom_nick_{userId} 확인
  4. 없으면 Supabase REST API로 DB 프로필 닉네임 조회 (다기기 복원용)
  5. user 객체 구성: { id, nickname, kakaoNickname, profileImage, kakaoProfileImage }
  6. localStorage.kakao_user 저장
  7. 원래 페이지로 window.location.replace()

[페이지 로드 후]
kakao-auth.js: initKakaoAuth()
  1. localStorage.kakao_user 파싱 → updateLoginUI()
  2. _cottageSess.get(uid) → 당일 첫 방문 체크 (lastVisitDate ≠ 오늘)
  3. 당일 첫 방문 → visitCount++ 후 upsertProfile() (방문 카운트 + 누적 시간 DB 반영)
  4. 당일 재방문 → startSession() (체류 시간 세션 시작만)
  5. 로그인 UI 업데이트, '내 활동' 버튼 삽입

[닉네임 변경]
  promptNicknameChange()
  → localStorage 갱신 (kakao_user + cottage_custom_nick_{id})
  → upsertProfile()로 DB도 갱신

[로그아웃]
  kakaoLogout()
  → localStorage.kakao_user 삭제
  → cottage_custom_nick_*, cottage_custom_photo_* 는 유지
```

---

## 4. 게임기록 흐름

```
[기록 입력 (신규)]
game-reviews.html — 기록 입력 탭
  1. 날짜, 그룹명 입력 (그룹명: 자동완성 - DB groupNames 기반)
  2. addRow()로 게임 행 추가
     - 게임명 검색 (COTTAGE_GAMES 자동완성)
     - 인원수 토글 버튼 (1~8명)
     - 플레이시간, 참여자 (태그칩 방식), 점수/메모
     - 사진 최대 5장 선택 (multiple file input → _photoFiles 배열 관리)
     - 후기 텍스트
  3. 저장 버튼 클릭
     - 각 게임 행의 _photoFiles 배열 순회 → uploadPlayPhoto() 업로드
     - 1장: 단일 URL 문자열, 2장 이상: JSON.stringify([...]) 저장
     - CottageDB.recordGamePlay() 호출 (게임당 1 INSERT)
     - 저장 성공 → 기록 보기 탭으로 자동 전환

[기록 조회]
  - 모임별 보기: group_name → date → records 3단 계층
  - 게임별 보기: game_id → group/player → records
  - 기록 보기는 DB 전체를 ID 기준으로 나눠 조회한다. 접힌 날짜에는 제목과 건수를 표시하고, 펼치거나 날짜를 넘길 때 상세 행을 생성한다.

[기록 수정]
  - ✏️ 버튼 클릭 → 인라인 수정폼 생성
  - 기존 사진: parsePhotoUrls()로 썸네일 전체 표시, 각 장 X 삭제
  - 신규 사진: multiple file input → pie-new-grid 관리
  - 저장: 남은 기존 URL + 새 업로드 URL 합산 → photo_url 갱신
  - CottageDB.updateGamePlay() 호출

[기록 삭제]
  - ✕ 버튼 → confirm → CottageDB.deleteGamePlay(id)
  - 로컬 recordsData 배열에서도 제거 → 리렌더링
```

---

## 5. 프로필 흐름

```
[DB profiles 갱신 시점]
  - 하루 첫 방문 시 upsertProfile() 실행
    - visit_count: _cottageSess의 visitCount 값 사용
    - total_minutes += timeSec (초 단위) → 분으로 변환
    - last_seen_at 갱신
    - nickname: 기존 커스텀 닉네임 보호 로직 적용
    - selectError 발생 시 시간 필드 업데이트 제외 (0 덮어쓰기 방지)

[닉네임 우선순위]
  auth-callback: cottage_custom_nick_{userId} > DB 닉네임 > 카카오 닉네임
  upsertProfile: 기존 DB 닉네임(≠ 카카오명)이 있으면 유지, 없으면 새 닉네임 저장

[프로필 사진 우선순위]
  auth-callback: cottage_custom_photo_{userId} > 카카오 프로필 사진
  initKakaoAuth: getProfileSnapshot()으로 DB photo_url 복원 (다기기 동기화)
  → profiles.photo_url에 저장됨 (updateProfilePhoto)

[내 활동 패널 (openProfilePanel)]
  - getMyStats()로 플레이 기록, 코멘트, 건의, 모임 참석 집계
  - historical player_names 참여 기록은 js-api의 stable identity / participant resolver 계약으로만 보조 해소
  - _cottageSess에서 visitCount, timeSec, prevSeenDt 표시

[프로필·모임 보드 ↔ 회원 자기소개 연동]
  - SSOT: profiles.bio(한줄소개) + member_intros(활동지역/참여시간/이동범위/모임스타일, user_id당 1행)
    + meeting_game_prefs(룰 설명 가능한 게임) + meeting_votes/meeting_vote_games(날짜별 상태·게임)
  - 내 보드 > 프로필 보드(kakao-auth.js openProfilePanel('taste'))가 평소 생활 정보를 본격 표시하고,
    모임 보드(openProfilePanel('meeting'))는 필요한 평소 정보를 짧게 참조하고 편집은 프로필 보드로 보낸다.
    모임 보드의 일정·하고 싶은/배우고 싶은 게임은 모두 오늘~180일의 같은 가까운 미래 범위로 읽어
    월~일 경계에서 다음 주 데이터가 빠지지 않는다. 회원 자기소개(club-intro.html)와
    동일 테이블/컬럼을 읽고 써서 한쪽 수정이 다른 쪽에 즉시 반영된다. `taste`는 레거시 내부 키다.
  - 자기소개 작성은 로그인 필수(member_intros.user_id 기준 upsert, 유저당 1행)
  - 회원 자기소개 카드의 공개 표시명은 `member_intros.nickname`이고, card는 stable `user_id`와 함께 이를 전달한다. 닉네임·헤더 클릭 → `openOtherProfileSheet(userId)` → 읽기전용 내 보드 메인, 카드 본문과
    `프로필 자세히 보기 ›` → `openOtherProfileSheet(userId, {autoSubsheet:'taste'})` → 프로필 보드. 본인이면 편집 가능한 같은 보드로 열고,
    타회원이면 편집 컨트롤·비공개 섹션(알림/교환권/함께한시간)을 제외한다. 카드 안 수정·삭제·색상 버튼은 이 진입과 독립적으로 동작한다.
    (구 별도 otherMainPanel/_openOtherMeetingSubSheet 구조는 폐지)
  - 참여자 navigation은 이름·identity 헤더 → openOtherProfileSheet(내 보드), 모임 참여 카드의 빈 영역 →
    openOtherMeetingSheet(모임 보드 직행, 해당 날짜는 focusDate)로 통일한다. 게임시트 좋아요/궁금해요 아바타,
    게임평·플레이기록 닉네임/리뷰어 이름도 전자에 따른다. 모임 조율의 참여자 상세 카드도 같은 규칙이며, 중첩된 이름 click은
    카드 click으로 전파하지 않는다. 상세는 js-api.md openOtherProfileSheet/openOtherMeetingSheet 항목.
  - ⚠️ **Phase D가 club-history.html(동호회 기록 & 사진)을 빠뜨렸고 2026-07-22에 보강**했다 — 그 페이지 참여자 태그엔
    `data-nick`도 핸들러도 없어 구조상 100% 안 열렸다. **닉네임을 렌더하는 화면을 새로 만들면 이 진입점을 함께 붙일 것.**
    닉네임→userId 맵 규칙은 **회원 명부 ∪ 기록 작성자**(한쪽만 쓰면 닉네임 변경자·미기록 회원이 조용히 빠진다).
    검사: `node scripts/audit-nick-click.js`(회원 연결률) + `node scripts/verify-cross-nav.js`.
```

---

## 6. 이용시간 / 방문자 추적 흐름

```
[로그인 세션 시작]
  startSession(userId) ← initKakaoAuth()에서 호출
  _sessionStart = Date.now()
  _sessionUserId = userId

[시간 누적 (로컬)]
  visibilitychange → 탭 숨김: _flushTime()
  beforeunload / pagehide → 이탈: _flushTime()

  _flushTime():
    elapsed = Date.now() - _sessionStart (초 단위)
    cottageSess.timeSec += elapsed

[로그인 누적 DB 반영]
  _syncTimeToDBNow() ← visibilitychange:hidden / heartbeat(1분)
    localhost 방문 시 즉시 return (dev 환경 카운팅 제외)
    profiles.total_minutes / today_seconds UPDATE
  beforeunload / pagehide → _flushTime()으로 localStorage에 백업

[page_sessions 지속시간 writer]
  script-nav.js PAGE SESSION TRACKER ← visibilitychange / pagehide / 활성 뷰 push·pop
    현재 presentation/view stack의 최상단 active view 하나만 현재 구간으로 누적하여 3초 이상일 때 keepalive POST
    새 view push 시 직전 top 구간을 끝내고 새 view만 기록; top view pop 시 바로 아래 view(없으면 메인) 기록을 재개
    실제 duration_sec > 0을 쓰는 유일한 writer
    surface owner는 push가 돌려준 token으로만 pop하며 stale close는 현재 top view를 닫지 않음
    embedded iframe도 최상단 active view가 될 수 있으나 writer/token owner는 아니고 parent가 open 1회 push·close 1회 pop

[비로그인 방문자 추적]
  cottage-auth-changed 이벤트 없거나 user=null → _startAnonHeartbeat()
    localhost 방문 시 즉시 return
    anon_sessions UPSERT (session_key, last_seen_at) — 1분 주기 갱신
    page_sessions INSERT (user_id: null, session_key, page, duration_sec: 0, referrer) — 입장 마커 1회

[방문자 마커 (__visitor__)]
  DOMContentLoaded → localhost/admin 제외
  하루 첫 방문 (cottage_visited_{date} 미존재) 시:
    page_views INSERT (page: '__visitor__', referrer: effectiveSource or null,
                       session_key, user_id, is_bot)  ← 143차-178/190부터
  관리자 분석에서 유입 명/회 집계 = __visitor__ 행의 user_id || session_key 기준
  (page_sessions와 섞지 않음)

[session_key]
  getSessionKey() ← localStorage.cottage_session_id (없으면 생성)
  로그인/비로그인 모두 동일 키 사용
  비로그인 명 집계 = page_sessions.session_key WHERE user_id IS NULL
```

---

### 6-1. 관리자/로컬 카운팅 제외

2026-07-02부터 localhost/127.0.0.1 및 관리자(OWNER_KAKAO_ID=4916417947)는
`page_views`, `page_events`, `page_sessions`, `anon_sessions`, `profiles.visit_count/total_minutes/today_seconds`
누적에서 제외한다. 관리자 분석 화면도 관리자 `user_id`가 붙은 `rows/pageViews/profiles`를 표시 집계에서 제외한다.

## 7. 게임 데이터 시스템 game-system/

```
game-system/
  config/
    difficulty-levels.js          ← 난이도 5단계 기준 (kids/beginner/light/heavy/hardcore)
    shelf-locations.js            ← 선반 위치 그룹 (A~F, Z 및 하위 분류)
    bgg-label-map.js              ← BGG 영어 mechanics/categories → 한국어 lookup map
    tags/                         ← 태그 시스템 기준 정의
  game-data/
    source/                       ← 원본 입력 (수동 관리)
      1-bgg/csv/                  ← BGG 랭킹 CSV
      2-cottage-manual/           ← cottage-owned-games.xlsx
      3-abbr/game-abbr.json       ← BGG ID → 약칭 매핑 (수동 관리)
      3-abbr/game-abbr-byname.json ← 게임명 → 약칭 매핑 (bggId 없는 보유 게임 + 직접입력 게임)
      3-abbr/game-abbr-migration-manifest.json ← 2026-08-29 정본 전환 완료를 보증하는 ID-only invariant
                                    보유 게임: abbrMap[bggId] → abbrByName[ownedName] → titleKo 앞 2글자 폴백
                                    직접입력: abbrByName[custom_name] → 게임명 앞 2글자 폴백
    staging/                      ← 자동 생성 중간물 (재생성 가능)
    library/                      ← 최종 정제물 (사이트가 읽는 데이터)
      human-input/missing-fill/manual-game-info.json ← BGG 없는 게임의 사람 입력 인원·시간·나이·설명(게임 관리 GUI가 씀). build-master가 BGG 값이 없을 때만 사용
      images/thumb/{gameId}.{png|jpg|jpeg|webp} ← 직접 올린 대표 사진. BGG 사진보다 우선(build-output findLocalThumb)
  tools/                          ← 빌드/관리 스크립트
```

약칭 운영 원칙:

- 사람이 확정한 수동 약칭은 자동 앞 2글자보다 우선하는 durable 데이터다. 약칭 소스를 통합할 때 기존 정본에 값이 없으면 누락 없이 이관하고, 서로 충돌하면 최신 정본을 보존하되 사용자가 명시한 값으로만 덮는다.
- 서로 다른 게임의 약칭은 겹치지 않게 한다. 같은 본판·확장·언어판처럼 의도적으로 한 게임군으로 묶는 경우의 수동 중복은 허용하며, `build-output.js` 린트는 fallback이 포함된 충돌만 실패 후보로 알린다.
- 약칭 수정 정본은 `game-abbr.json`과 `game-abbr-byname.json` 두 파일뿐이다. 구 `assets/data/game-short-names.js`는 런타임에서 더 이상 로드하지 않는 레거시 자료이므로 새 값을 추가하지 않는다.

#### 수동 약칭 정본 전환 누락 사례와 방지선 (2026-08-29)

- **발생 경로와 단위:** 2026-07-02 `assets/data/game-short-names.js`에 엑셀 기반 수동 약칭 **148 BGG-ID 키**가 먼저 생겼다(`602f9a7a`). 2026-07-04~05 막대 렌더가 공용 경로로 이동한 뒤 새 정본 `game-abbr.json`은 **2키**만 가진 채 시작했다(`65b3ba0c`). 2026-07-08 직전 fallback 충돌 **83건은 약칭 문자열 그룹 수**이며, 그 그룹 안에는 게임 행 204개·고유 BGG-ID 189키가 있었다. 따라서 83과 누락 키 수는 합산 대상이 아니다.
- **실제 집합 관계:** 레거시 148키와 충돌 대상 189키의 교집합은 **47키**, 차집합은 `레거시-충돌=101키`, `충돌-레거시=142키`였다. `bb92e265` 직후 정본 192키는 `충돌 대상 189키 + 충돌 밖 레거시 3키(12333·173346·227935)`로 구성됐다. 그 결과 레거시에서 실제 이관된 것은 **50키**, 미이관은 **98키**였다. 이후 `601af4e1`에서 레거시 키 `248562`가 별도 추가되어 이번 발견 직전에는 이관 51키·미이관 **97키**, `a91f4fb0` 이후 현재 미이관은 **0키**다. 전체 키 목록과 교집합·차집합은 `node game-system/tools/5-build-output/audit-abbr-migration.js`로 역사 커밋에서 재현한다.
- **원인 판정:** 자동 빌드가 수동 정본을 덮은 사건이 아니다. 정본 전환 때 기존 수동값의 집합 포함관계를 검사하지 않았고, 충돌 검사만으로 이관 완료를 판정한 것이 원인이다. 이후 렌더가 `COTTAGE_GAMES[].abbr`만 읽으면서 남아 있던 레거시 파일은 로드돼도 실질적으로 죽은 두 번째 소스가 됐다.
- **자동 되돌림 경계:** `npm run build`는 두 정본 JSON을 읽기만 하며 수정하지 않는다. 반대로 `library/3-output/cottage-games-data-output.{json,js}`는 산출물이므로 직접 고친 값은 다음 빌드에서 정본값으로 되돌아간다. 산출물을 약칭 수정 장소로 사용하지 않는다.
- **우선순위 충돌 금지:** 같은 보유 게임을 BGG-ID 맵과 게임명 맵 양쪽에 등록하지 않는다. 값이 달라 ID 맵이 조용히 이기거나, 지금은 같아도 나중에 한쪽만 바뀌는 이중 정본을 모두 오류로 취급한다.
- **이관 manifest의 지위:** `game-abbr-migration-manifest.json`은 레거시의 약칭 **값을 복제하지 않고**, 이관되어야 했던 148개 BGG ID만 고정한다. 이번 정본 전환의 집합 포함관계를 보증하는 migration invariant이며 새 약칭을 추가하는 곳도, 값 충돌 때 참조하는 곳도 아니다. 앞으로 새 약칭은 두 정본 JSON에만 추가하고 manifest는 갱신하지 않는다. 검사기는 manifest의 버전·출처·ID 수 148·정렬된 ID 집합 checksum도 고정 계약과 대조한다. 따라서 레거시 파일이나 manifest가 세 번째 값 정본이 되지 않는다.
- **자동 검사:** `npm run check`는 ①manifest의 148개 BGG ID가 현재 ID 정본에 전부 포함되는지 ②ID/이름 맵 중복 정본이 없는지 ③정본 계산값과 JSON·JS 산출물이 같은지 ④직접입력 이름맵이 JS 전역에 그대로 실렸는지를 검사한다. ①·②는 수동 해결 전 실패, ③·④는 `npm run build` 재실행 대상으로 보고한다. `npm run build`도 ①·②가 깨지면 산출물을 쓰기 전에 중단한다. 검사·빌드는 레거시 파일을 읽지 않는다.
- **판정 단일화:** 빌드·`npm run check`·`dump-abbr.js`는 `_core/abbr-audit.js`의 `resolveAbbrEntry()`를 함께 쓴다. 약칭 우선순위를 소비처마다 다시 구현하지 않는다.

---

## 8. 빌드 파이프라인

```
cottage-owned-games.xlsx
    ↓
tools/1-matcher/b_run-local-match.js
    ↓ 2-match-map.json
tools/2-fetcher/a_fetch-bgg-game-data-by-id.js
    ↓ bgg-game-details.json
node game-system/tools/3-build-master/build-master.js
    ↓ cottage-owned-games-master.json
node game-system/tools/4-label-translator/description-translator.js
    ↓
node game-system/tools/5-build-output/build-output.js
    ↓ cottage-games-data-output.js → window.gameData
```

주요 빌드 명령:
```bash
node game-system/tools/3-build-master/build-master.js
node game-system/tools/4-label-translator/description-translator.js --summary
node game-system/tools/5-build-output/build-output.js
```

게임 추가·위치 변경의 비대화형 진입점은 `tools/0-input/game-ops.js`다(`parseBggInput`·`confirmBgg`·`addGame`·`setLocation`·`runPipeline`). `npm run add-game` CLI와 게임 관리 GUI가 같은 함수를 쓰며, 위치 선택 규칙(`협력` 허용·도착 판정·위치 확인 필요 목록)은 `tools/_core/location-rules.js`가 정본이다.

게임 관리 GUI(`npm run admin`, `game-system/admin-gui/`)의 「사이트에 올리기」는 `publish.js`가 한다: **main 브랜치에서만**, `game-system/game-data/` 경로만 경로 지정 커밋 → `npm run check` 통과 → GitHub이 앞서 있으면 중단 → push. 회원 종 알림(신규·도착)은 저장 때 `~/.cottage-admin/pending-announcements.json`에 쌓였다가 **push 성공 뒤에만** `game_announcements`로 보낸다. 실패한 알림은 대기열에 남는다.

게임 데이터를 CLI/수동 편집 후 직접 `main`에 push한 경우에는 `.github/workflows/game-announcements.yml`이 마스터 JSON의 커밋 전후를 비교해 신규 게임과 도착예정·배송중·구매예정 → 실제 선반으로 옮긴 게임을 `game_announcements`에 기록한다(`scripts/announce-game-push.js`). 같은 push에 여러 게임이 있으면 도착 선반별로 묶는다. GUI의 `data:` 커밋은 GUI 대기열에서 보내므로 자동 경로에서 제외한다. `1회용(미제공)게임`으로 이동한 항목은 도착 공지가 아니다. GitHub Actions 실패 시에는 해당 실행 로그를 확인하고 중복 공지를 확인한 뒤 다시 실행한다.

핵심 원칙: BGG API는 실시간 호출하지 않는다. source → staging → library → output 레이어 분리. output만 사이트에서 읽는다.

### 게임 추가·위치 변경의 정본과 재생성

- **진입점 선택:** 화면에서 게임 추가·위치 변경·BGG 연결·사이트 반영을 이어서 하려면 게임 관리 GUI(`npm run admin`, 사용법은 [game-admin-gui.md](game-admin-gui.md))를 사용한다. 터미널에서 게임 하나를 추가하거나 기존 게임의 위치·BGG 매칭을 보정할 때는 프로젝트 루트에서 Windows PowerShell은 `npm.cmd run add-game -- "정확한 보유게임명"`, 다른 셸은 `npm run add-game -- "정확한 보유게임명"`을 실행한다. CLI는 엑셀 저장과 필요한 빌드를 이어서 실행하지만 사이트 반영은 별도 commit/push가 필요하다.
- CLI에서 기존 게임은 BGG 매칭 유지/변경을 확인하고 `위치를 변경하시겠습니까?`에 `y`를 입력해 위치를 고른다. 새 게임은 위치와 BGG 후보를 확인한다. `--rematch`는 기존 게임 재매칭, `--skip-translate`는 번역 생략 옵션이다. 완료 뒤 엑셀/마스터 위치 요약과 `npm run check` 결과를 확인하고, 같은 게임에 빌드 명령을 반복하지 않는다.
- **위치의 수동 정본은** `game-system/game-data/source/2-cottage-manual/cottage-owned-games.xlsx`의 `위치` 열이다. 기존 게임 위치 변경 시 진입점은 이 셀과 마스터의 `location`을 함께 갱신한다. `build:master`는 엑셀 값을 다시 읽어 마스터와 장부를 재생성하므로, 마스터·장부·출력 JSON/JS만 직접 수정한 위치는 다음 빌드에서 되돌아간다.
- BGG 매칭은 match-map, BGG 응답은 staging 캐시가 담당한다. `fetch:bgg`는 게임 위치를 수정하지 않는다. `build:master`가 엑셀 위치를 마스터에 반영하고 기존 수동 `comment`·`tags`·`youtubeUrl` 및 유효한 번역을 보존한다. BGG ID가 바뀌면 이전 번역을 비우며, `translate`·`translate:desc`·`translate:summary`는 위치를 수정하지 않는다. 마지막 `build`가 `shelf-locations.js`의 분류명/ID로 화면용 JSON·JS를 만든다.
- 수동 위치 수정 뒤에는 `build:master` → 필요한 번역 단계 → `build` 순으로 실행하고, 엑셀·마스터·출력 JSON/JS의 해당 게임 위치가 일치하는지 확인한다. `npm run check`는 현재 BGG 캐시·매칭·번역·약칭 상태와 필요한 명령을 안내하지만, 엑셀 위치와 출력 위치의 일치 자체는 검사하지 않으므로 별도로 대조한다.
- Z-3 `1회용(미제공)게임`은 제공 가능 여부를 알리는 위치 분류다. 게임 위치 화면과 게임정보 카드·검색 배지·상세 안내에 미제공으로 표시한다. 해당 분류의 게임이 목록 데이터에서 제거되는 것은 아니다.
- 위치 분류 자체를 신설하거나 이름을 바꾸는 작업은 게임별 위치 변경과 다르다. `config/shelf-locations.js`의 ID·코드·라벨·엑셀 입력값 매핑과 `pages/game/game-location.html`의 섹션을 함께 갱신한 뒤 출력 빌드를 실행한다. 대화형 프로그램의 위치 선택 목록은 엑셀에 이미 쓰인 값을 모으므로, 첫 게임에 새 분류를 지정할 때는 `새 위치 직접 입력`을 선택한다.
