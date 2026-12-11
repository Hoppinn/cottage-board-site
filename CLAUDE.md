# CLAUDE.md

@AGENTS.md

공통 규칙과 작업별 문서·검사 경로는 위 파일을 따른다. Claude Code에서 운영 화면을 브라우저로 검증할 때는 [browser-verify](.claude/commands/browser-verify.md)의 해당 절을 확인한다.

## Claude Code 클라우드 세션

- 세션이 만든 `claude/...` 브랜치가 [실행과 배포 흐름](docs/PROJECT_STRUCTURE.md#실행과-배포-흐름)의 작업 브랜치다. 세션 시작 브랜치가 최신 `origin/main`보다 뒤처졌으면 fast-forward로 맞춘 뒤 시작한다.
- `cloud-preview` push는 `npm run preview:publish`로만 한다. `main` PR 생성·병합과 Vercel 상태 확인은 `gh api`(REST)로 한다.
- 환경 설정: setup script가 세션 시작 때 `npm ci`를 실행하고, 네트워크 허용 목록에 고정 미리보기 호스트가 있다. 고정 미리보기에는 Vercel 로그인 보호가 걸려 있어 `x-vercel-protection-bypass` 키가 환경 secret에 없으면 세션에서 화면을 열 수 없다. 이때 세션 안 검사는 `npm run dev:cloud` 서버로 하고, 미리보기 화면 확인은 사용자에게 요청한다.
- `.claude/settings.json`·`.claude/settings.local.json`의 권한 허용 목록은 로컬 Windows 경로 기준이라 클라우드에서는 맞는 항목이 거의 없다. `settings.json`의 Stop 훅(`.claude/hooks/task-continue.js`)은 양쪽에서 동작한다.

이전 Claude 작업 사례와 규칙 감사는 Git의 `b7068430:CLAUDE.md`와 [규칙 아카이브](docs/_archive_claude_rules.md)에서 찾아볼 수 있다.
