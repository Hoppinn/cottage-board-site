# PROJECT_STATE — 코티지보드 현재 상태

최종 갱신: 2026-12-12

> 이 문서는 세션을 다시 시작할 수 있게 **열린 상태와 그 재개 맥락**만 보관한다. 완료한 변경·검증의 상세는 git commit, 계속 유효한 구조·데이터 계약은 도메인 문서가 정본이다. 완료 목록·커밋 목록·세션 회고는 여기서 제거한다.

## 0. 현재 상태

- 폐기한 디자인 시도(2026-12-11, 사용자 판단: 품질 미달로 처음부터 다시 시작): `claude/design-foundation-1796976643`(디자인 토대 Plan 초안·홈 v2 히어로), `claude/home-touchups-1796992266`(홈 히어로 버튼·추천 간격·최근 플레이 높이·모임 표시 손질). `main`에 병합하지 않고 참고용으로 GitHub에 보류해 둔다. 고정 미리보기에서는 제거했다. 재설계는 NEXT 1부터 새로 시작한다.
- 홈 추천게임찾기·최근 플레이 빈 공간 제거: 고정 미리보기 휴대폰 확인 대기. 최근 플레이 한 장씩 넘기기와 신규 회원 알림 수정은 작업 브랜치 `claude/great-lovelace-cmdzx5`에 있고 main 미반영이다(2026-12-12).
- **확인 대기 — 고정 미리보기 배포 후 휴대폰 확인**: 2026-12-12 Vercel 배포 한도(24시간 127건, 작업 브랜치 97건)로 `cloud-preview` 배포가 막혔다. 작업 브랜치 배포는 [#22](https://github.com/Hoppinn/cottage-board-site/pull/22)로 껐고, 지난 배포가 24시간 창에서 빠지면 다시 배포된다. 다음 세션은 `cloud-preview` 최신 커밋의 Vercel 상태를 확인하고, 실패면 `npm run preview:publish`로 다시 올린 뒤 사용자에게 아래를 확인받는다. 확인되면 작업 브랜치를 main PR로 squash 병합한다.
  1. 홈 최근 플레이(`/#recent-play`): 세게 밀어도 바로 옆 카드에서 멈추는지, 손을 뗀 뒤 가속·브레이크 없이 감속만 하는지, 끝무렵 끊김이 없는지(소수 픽셀 transform 적용본은 아직 사용자가 못 봤다). 세로로 밀면 페이지가 스크롤되는지, 카드 안 이름 탭·좌우 화살표가 되는지. 그래도 끊기면 다음 조정은 감속 구간을 늘리는 것이다(`index-page.js`의 `glideTo`).
  2. 신규 회원 알림: 이미 읽은 가입 알림이 다시 NEW로 뜨지 않는지(회원별 첫 `signup_complete` 기준). 039(회원당 가입 이벤트 1건)는 사용자가 운영 DB에 적용했고 55건·55명을 확인했다.
- 홈 허브 칩 줄(NOW 메뉴·허브 개편 ②): 맨 앞 「홈」 칩을 더한 5칸 줄을 사용자가 미리보기 휴대폰으로 확인했다(2026-12-12).
- 그 밖의 열린 실화면 확인 없음. 플레이 기록 휴대폰 확인, #149 모임명, 게임 상태 일반 회원 재로그인은 사용자가 확인했다(2026-12-11).

## 1. NOW

- **메뉴·허브 개편** — 메인 히어로 영역을 허브로 삼아 메뉴·히어로 버튼·경로 표시가 같은 지도(게임 찾기 → 플레이 기록 → 동호회 모임 → 공간 이용)를 쓰게 한다. 확정 구조는 [헤더 메뉴 구조](PROJECT_STRUCTURE.md#헤더-메뉴-구조-assetsjsheaderjs).
  - 1단계(메뉴 모바일·PC, 경로 표시, 탭·메뉴 이름)와 메인 히어로 재구성은 `main`에 병합했다(2026-12-11). 히어로 배치·색·버튼의 결정 근거는 해당 PR 커밋 메시지에 있다. 남은 판단:
    - 그룹 이름 「공간 이용」은 시험 적용 상태로 병합했다. 다른 이름으로 정하면 header.js·index.html 히어로·경로 표시 4곳·문서의 「공간 이용」만 바꾼다.
    - 「좋은 사람 사이에, 좋은 게임을 놓다」는 모바일 헤더에만 보인다. PC 히어로에 다시 넣지 않는 쪽을 추천했고 사용자는 보류 — 헤더 재설계 때 다시 본다.
    - 외관 사진(photo-exterior)은 공간 이용 허브의 찾아오는 길 후보.
  - ② 허브 칩 줄이 히어로 버튼을 대체(첫 화면 맨 아래 입구 → 스크롤하면 헤더 밑 고정, 세로 바 구분, 현재 허브 갈색 채움, 칩 줄 선과 추천 섹션 윗선 한 줄)·섹션 제목 변경: `main`·운영 반영(2026-12-12, #17·#19). #17 운영 빌드는 Vercel 빌드 횟수 제한으로 실패했고 #19에서 운영 배포됐다 — 병합 후 운영(Production) 배포 상태까지 확인한다. 이어 맨 앞에 「홈」 칩을 더해 5칸으로 바꿨다(첫 화면·첫 섹션 전에는 「홈」을 채워 나머지가 버튼임을 알림, 누르면 맨 위로). 칸 폭을 글자 폭 기준으로 바꾸고 340px 이하만 글자를 11.5px로 줄여 iPhone SE에서 글자가 세로 바에 붙던 문제도 함께 해소했다.
  - 다음 단계: ③ 게임 찾기 허브 확장(검색·바로가기, 사진 배너 제거), 메인 공간 이용 허브(찾아오는 길 포함) — 생기면 경로 표시 「공간 이용」와 히어로 버튼 대상을 그 허브로 바꾼다, 동호회 홈의 「처음이라면」을 참여 안내로 옮기고 club.html은 자동 이동 ④ 하위 페이지 제목·사진 정리(제목만, club-rules·game-location은 제목 옆 사진).

## 2. NEXT (자동 착수 금지)

다음 세션부터 아래 순서로 한 세션에 한 항목씩 진행한다. 1~2는 사이트 재설계, 3~4는 재설계와 독립적이라 중간에 끼워 넣을 수 있다. 사용자가 항목을 지정하면 그 항목을 NOW로 옮겨 시작한다. 새 세션에서는 `/next-from-state`(번호 지정은 `/next-from-state 2`)로 시작한다. 세션을 끝낼 때는 `/handoff`(번호 지정은 `/handoff 2`)로 인계를 정리하고 새 세션을 띄운다.

1. **재설계 토대(디자인 기준)** — 페이지별 재설계 전에 공통 기준을 정한다. 글자 크기 선언 약 1,218곳이 대부분 고정 px(12px·13px·11px 순)라 일괄 조절 장치가 없다. Plan으로 ① 글자 크기 단계·간격·색·카드·버튼을 이름 붙은 CSS 변수로 정리하되 화면 불변 확인 ② 기본 글자 크기를 키우는 값 조정 ③ 미리보기 휴대폰 확인 순서를 정하고 승인 후 진행한다. 디자인 원칙이 바뀌면 [DESIGN_RULES](DESIGN_RULES.md)를 함께 갱신한다. 같은 단계에서 [관리자 분석](admin-analytics.md)의 방문 데이터로 재설계할 페이지 순서를 정한다(기본 시작점: 홈 메인 히어로).
2. **페이지별 재설계** — "이 화면의 목적을 감안해 처음부터 새로 만든다면"의 관점으로 디자인·기능·편의성·정보 밀도를 기획한다. 한 세션에 한 화면씩 ① 목적·방문 이유·현재 기능과 데이터 정리([UI_MAP](UI_MAP.md)) ② 시안을 포함한 기획안 보고 ③ 사용자 승인 ④ 구현 → 미리보기 휴대폰 확인 → 반영 순서로 진행한다. 기능 제거·변경이 DB나 다른 화면에 닿으면 기획안에 영향 범위를 따로 적어 승인받는다. §4의 홈페이지 기능 안내 재기획·모임 플래너 닉네임 가독성·개별 게임 기록 상세의 카드 구성은 해당 화면을 재설계할 때 함께 판단한다.
3. **저장소 정리** — `scripts/` 94개 중 일회성으로 보이는 `verify-*` 54·`audit-*` 10개, 계획 문서가 `docs/plans/`·`docs/PLAN_*.md`·`docs/superpowers/`로 나뉜 것, `docs/` 바로 아래 SQL. 보존·이동·삭제 목록을 먼저 보고하고 승인받는다. BACKLOG의 선반 목록 두 벌도 이때 함께 판단한다.
4. **기록 입력에서 실제 모임 직접 연결** — [모임 참여 데이터 계획](plans/meeting-participation-data-plan.md)의 후속 기능이다. 회원이 자기 기록을 실제 모임에 직접 연결하려면 서버에서 카카오 회원 신원과 해당 기록의 연결 권한을 확인하는 쓰기 경로가 필요하다.

## 3. BACKLOG (자동 착수 금지)


| 항목 | 남은 확인 | 재개·판정 경로 |
|---|---|---|
| 레거시 프로필 취향 | `profiles.preferred_game_depths`·`profiles.avoid_tags`가 새 설문 출력에 다시 섞이지 않는지 | 새 설문 정본은 `member_intros`; [UI_MAP.md](UI_MAP.md)와 [db-schema.md](db-schema.md)의 계약을 따른다. |
| 자기소개 제출·교환권 | 최초 제출 1회 지급, 재수정 미지급, PC/모바일 입력 화면 | [db-schema.md](db-schema.md) 023과 [js-api.md](js-api.md) `submitMemberIntro`. 기존 자동 검사는 통과했으나 실사용 경로 확인이 남음. |
| 플래너 다른 날짜 동기화 | 실제 폰에서 개별 게임 ↔ 토글이 반응하는지, 수정 진입 시 노출 조건이 이해되는지 | 등록일 2개 선택 → 개별 게임 ↔ ON → 기존 게임 보존·신규 반영 → 삭제 시 사본 제거. 여러 날짜의 양식 복사는 Chromium 360px·1280px에서 확인했다. [참여 등록·수정](UI_MAP.md#a-화면-지도) 참조. |
| `record_complete` 분석 이벤트 | 운영 URL의 비관리자 계정으로 기록 저장 시 `page_events`에 쌓이는지 | [db-schema.md](db-schema.md) `page_events`. 관리자 플래그 또는 localhost에서는 의도적으로 추적되지 않으므로 다른 기기/시크릿 창의 실제 비관리자 계정이 필요하다. |
| 업적 2건 | 게임평 진행도, 기존 기록에 사진·참여자 수정으로 임계값을 넘겼을 때 업적이 즉시 반영되는지 | 커밋 `22488d7`, `7a1b68d`. 브라우저 실확인만 남음. |
| cotton조(`4922210631`) 모임 등록 실패 | 9/16~17 플래너 진입 7회 이상, `meeting_votes` 0행. 같은 기간 타 회원 등록은 정상이고, `a03ab910`(게임 미선택 등록) 배포 뒤 새로고침해도 실패했다는 사용자 보고(10/23) — 다른 원인이다. ⟹ 영향: 그 회원이 모임 참여 표시에 영영 안 뜸 | 본인 기기에서 저장 시 화면·콘솔 에러를 받거나 같이 재현. 저장 경로는 `club-schedule.html` → `upsertMeetingVote`. 저장 성공 이벤트가 없어 `page_events`로는 실패 지점을 못 가린다. |
| 선반 목록 두 벌 | `game-system/config/shelf-locations.js`의 `SHELF_GROUPS`와 `pages/game/game-location.html`의 `SECTIONS`가 같은 선반을 따로 정의한다(2026-10-23 「따로 보관」 G 추가 때 두 곳 모두 수정). ⟹ 영향: 한쪽만 바꾸면 위치 화면에서 선반이 빠지거나 라벨이 달라짐 | 지금은 `node scripts/verify-shelf-lists.js`가 id·code 일치를 검사한다. 근본 해소는 위치 화면이 빌드 산출물의 선반 목록을 읽게 하는 것. |
| 정리 방법 사진 후보 고르기 | 사용자 요청(2026-10-23): 직접 찍는 대신 오거나이저 사진 후보를 보고 고르기. BGG 갤러리 API(`api.geekdo.com/api/images?objectid=<bggId>&gallery=creative`)는 토큰 없이 응답하고, 캡션 키워드(insert·organizer·storage)로 아크노바에서 후보 4건 확인. ⟹ 영향: 게임 관리 GUI 수정 탭 「정리 방법(사진)」 | ⚠️ 사진 저작권은 BGG 업로더에게 있음 — 복사 업로드 대신 링크+출처 표기 여부를 사용자가 결정해야 함. 비공식 API라 바뀔 수 있음. GUI 병합 후 착수. |
| 게임 관리 GUI 첫 실사용 | `npm run admin`에서 위치 변경 → 「사이트에 올리기」 → 운영 위치 화면·회원 종 알림을 확인하는 GUI 경로는 아직 미검증. 2026-11-20 직접 push로 도착예정 게임 3개를 이동했고 회원 알림 표시를 사용자가 확인했지만, 이는 GUI 대기열 경로의 검증은 아니다. | GUI 첫 사용 시 결과 메시지·운영 위치 화면·회원 종 알림을 함께 확인. 알림 실패 시 HTTP 코드로 INSERT 정책 확인. 사용법 [game-admin-gui.md](game-admin-gui.md). 바탕화면 아이콘은 미생성(문서 1절대로 사용자가 만듦) |
| 게임 설명 번역 — 구독 CLI 폴백 | `runPipeline`의 번역 단계가 `ANTHROPIC_API_KEY` 없으면 건너뛴다(사용자: API 키 안 씀, 확정 2026-10-23). ⟹ 영향: 새 게임의 한 줄 소개·설명이 빈칸 | `description-translator.js` 호출을 ①`claude -p` ②`codex exec` ③실패 시 비움 순서로. 사이트는 빈 칸을 숨김(`game-sheet.js` 조건부 렌더). 두 CLI의 WSL 로그인 상태 미확인 |
| 추천게임 코스·QR | 실제 폰에서 변경 버튼으로 코스 선택 초기 화면이 복원되는지, 배포 뒤 QR이 코스 탭까지 이동하는지 | 배포된 URL에서만 확인 가능. |

## 4. BACKLOG — 사용자 판단 대기 (자동 착수 금지)

| 항목 | 현재 판단 | 재개 조건 |
|---|---|---|
| 홈페이지 기능 안내 재기획 | 기능은 안내되어 있으나 사용 흐름이 한눈에 들어오지 않는다는 피드백이 있다. | 사용자가 새 기획을 전달하면 화면의 정보 순서, 실제 사용 흐름과 진입 링크, 문구를 함께 검토한다. |
| 모임 플래너·홈 모임 미리보기 닉네임 가독성 | 이름을 막대 안에서 찾기 어렵다. 우선 모바일에서 현 위치의 글자·행 높이만 키운 안과 이름을 막대 밖에 둔 안을 같은 데이터로 비교한다. | 긴 닉네임, 아주 짧은 시간 막대, 같은 시간대에 여러 명이 있는 좁은 화면에서 이름과 시간을 함께 읽을 수 있는지 확인한다. 막대의 시작·끝 시각을 유지한 채 높이를 비교하고, 사용자와 안을 고른 뒤 구현한다. |
| 개별 게임 기록 상세의 카드 구성 | 큰 바깥 카드 대신 플레이 기록·사진·게임평을 섹션으로 구분하고, 개별 판에만 카드 테두리를 두는 안이다. | [카드 구성안](plans/play-record-contributions-plan.md#개별-게임-기록-상세의-카드-구성안)을 검토하고 사용자 승인 뒤 구현한다. 좁은 화면, 빈 섹션, 판별 사진·게임평 연결을 검증한다. |
| 게임 관리 GUI 모바일 접속 | 운영 도메인 연결은 비추천 — GUI가 PC의 엑셀 수정·빌드·git push를 하므로 서버로 옮기면 사실상 재작성이고, 카카오 로그인엔 서버측 검증이 없어 인증부터 새로 필요. 추천은 Tailscale(폰→PC 사설망, PC가 켜져 있을 때만): 서버 listen 주소와 `server.js` `isForeignRequest`의 Host 허용 목록에 tailnet 주소 추가 정도 | 사용자가 폰에서 쓸 필요가 생기면 Tailscale 설치 후 착수 |
| 보드게이머 유형검사(MBTI식) | 신규 DB 구조·화면 설계가 필요한 별도 기능 | 사용자가 구현을 다시 요청하면 Plan부터 작성 |
| Kakao Make 알림 토큰 만료 | 원인은 만료된 Kakao refresh token. 사용자가 “나중에”로 보류 | 토큰 재발급 또는 Discord 웹훅 전환 선택/URL 제공 |
| 참여자 이름 5건의 회원 연결 | `춘팝·도라·준혁·지인·호핀`이 실제 회원인지 미확정. `도라`와 `돠`는 혼동 가능 | 사용자 확인 뒤에만 연결. 재측정 시 `node scripts/audit-nick-click.js --negctl` |
| 외부 인프라 확인 | Supabase·Vercel 요금/한도, 도메인 만료, Kakao 앱 상태는 사용자 소유 | 사용자가 확인 결과를 공유 |
| 에러 관측 시스템 | 브라우저 `console.error` 밖으로 수집하지 않는 한계는 남아 있음 | 필요성 확정 시 Red/Plan으로 별도 설계 |
| #155 participant 보정 후보 | 원본 기록에서 작성자의 historical nickname exact token 누락이 확정되면 그 레코드만 별도 승인으로 보정 가능 | 사용자 승인과 원본 대조 후 exact token만 추가; alias/추정 금지 |
| #157 participant 이름 | alias 가능성만으로 자동 연결·수정하면 historical 입력 의미가 바뀔 수 있음 | 사용자가 실제 participant identity를 확인한 뒤에만 별도 보정 검토 |
| 모임 데이터 쓰기 보호 | Kakao 인증에 서버측 신원 검증이 없어 anon 클라이언트가 `user_id`를 자기 주장할 수 있다. meeting만 보호하면 같은 구조의 다른 쓰기 경로는 남는다 | 범위(meeting만/전체)와 Edge Function 배포 환경을 확정한 뒤 Plan |
| 닉네임 불일치 4명 기존 데이터 | 코드는 한쪽을 바꾸면 양쪽이 바뀌게 고쳤다(`updateNickname`). 모임 화면은 이미 자기소개 닉네임으로 보인다. 남은 것은 계정 닉네임(`profiles.nickname`)이 옛 값인 4명: 잼승→수야, 서은희(Sunny)→써니, 해민→라이어, 돠→도리. ⟹ 영향: 이 4명의 헤더 표시·새 기록 작성자명이 옛 이름 | 추천: 4명의 `profiles.nickname`을 자기소개 닉네임으로 맞춤(운영 DB 쓰기라 사용자 승인 후). 또는 본인이 헤더 「닉네임 변경」으로 한 번 저장하면 각자 해소 |
| 한줄소개 GPT 연동 | 이전 기획의 입력·출력 기준이 복원되지 않음 | 사용자가 원하는 경험을 다시 설명 |
| 취향보드 Phase 2 | 성향 5축의 정책·표현이 미확정 | Phase 1 사용자 검토 후 재개 |

## 5. DEFERRED / TRIGGER (자동 착수 금지)

- **레거시 쓰기 권한 회수** — 운영 사이트에서 본인 계정과 별도 일반 회원의 재로그인·저장을 사용자가 확인했다(2026-12-11). 재로그인 뒤에는 자동 저장 없이 원래 화면으로 돌아와 회원이 다시 선택한다. 남은 일은 [운영 적용 계획](plans/game-played-status-plan.md#운영-적용과-검증) 4단계의 `game_likes`·`game_curious` 쓰기 권한 회수이며, 운영 DB 권한 변경이므로 실행 전 승인받는다. 고정 미리보기의 실제 카카오 콜백 복귀는 별도 미확인이다.

- **Presentation entry contract 정리** — 현재는 정상 경로 보존을 위해 `modalStack=1` trusted legacy admission 및 structure/entry flag 결합을 리팩터링하지 않는다. route/embed/modalStack/wizard/iframe 플래그 변경이 다른 surface의 owner·presentation·geometry·close/back·active-view를 함께 바꾸거나, 같은 예외 분기·상이한 capability 판정·교차 surface 회귀가 추가로 실제 버그 원인이 될 때만 재개한다. 재개 시 renderer, presentation owner, functional-surface capability, entry mode, geometry, lifecycle owner, active-view/analytics owner, fallback을 독립 축으로 대조하고, trusted legacy admission과 explicit capability + renderer discovery를 공통 판단 표면으로 통합할지 검토한다.
- **Active-view 페이지 분석 실사용 검증** — 구현 완료, 정적 검증 완료, 격리 브라우저 전송 검증 완료. 남은 완료조건은 실제 일반 사용자 계정의 운영 surface(대표 센터모달·바텀시트·iframe) 행동 뒤 `page_sessions` 및 관리자 페이지 `페이지` 분석 표시를 확인하는 것이다. 현재 차단 조건은 일반 사용자 테스트 계정 없음이며, 일반 사용자 테스트 계정 확보 또는 실제 일반 사용자 검증 가능 시 재개한다. 상세: [PLAN_active_view_tracking.md](PLAN_active_view_tracking.md).
- **보드 sticky 헤더 우선순위** — 수집 보드와 프로필 보드의 UI 후보다. 각 보드 scroll container 안에서 현재 섹션 하나만 고정하며, 여러 보드를 건드리는 Yellow 작업이므로 별도 Plan과 변경안 승인 뒤에만 착수한다.
- **Legacy naming migration** — 다음 점검: 현재 큰 기능 묶음 완료 후. 구조 안정화·의존관계 파악·회귀 검증·호환 전략·반복 혼선 여부를 함께 판단하며, 트리거는 검토 시작 시점일 뿐 실행 확정이 아니다. 상세 기준은 [명칭 정합성 조사 Plan](plans/naming-alignment-audit-plan.md)을 따른다.
- **최근 참여 데이터 모델** — [모임 참여 데이터 Plan](plans/meeting-participation-data-plan.md)에 따라 데이터 관계와 범위를 먼저 확정한 뒤 재검토한다.
- `game_play_records`가 약 1,500행에 가까워지면 `getUserFirstRecordCount`의 RPC 전환을 재검토한다. 정확성 위험과 근거는 [REFACTOR_CHECKPOINT.md](REFACTOR_CHECKPOINT.md)에 있다.

## 6. 작업별 정본

- 페이지 구조·렌더 경로: [PROJECT_STRUCTURE.md](PROJECT_STRUCTURE.md)
- DB·RLS·RPC: [db-schema.md](db-schema.md)
- 공개 JS API·반환 계약: [js-api.md](js-api.md)
- localStorage·세션: [ls-schema.md](ls-schema.md)
- UI·sticky·modal: [DESIGN_RULES.md](DESIGN_RULES.md)
- 관리자 분석: [admin-analytics.md](admin-analytics.md)
