// 작업 브랜치를 고정 미리보기(cloud-preview)에 올린다. 흐름은 docs/PROJECT_STRUCTURE.md#실행과-배포-흐름.
//   npm run preview:publish              최신 cloud-preview에 origin/main과 현재 커밋을 병합해 push
//   npm run preview:publish -- --reset   cloud-preview를 origin/main으로 되돌린다 (사용자 승인 후)
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const preview = 'cloud-preview';
const previewUrl = 'https://cottage-board-site-git-cloud-preview-hoppinns-projects.vercel.app/';

function git(cwd, ...args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
}

function run(cwd, command, args) {
  execFileSync(command, args, { cwd, stdio: 'inherit' });
}

function fetchBranches() {
  git(root, 'fetch', '--no-tags', 'origin',
    'refs/heads/main:refs/remotes/origin/main',
    `refs/heads/${preview}:refs/remotes/origin/${preview}`);
  return {
    main: git(root, 'rev-parse', 'origin/main'),
    previous: git(root, 'rev-parse', `origin/${preview}`),
  };
}

function confirmRemote(expected) {
  const remote = git(root, 'ls-remote', '--exit-code', 'origin', `refs/heads/${preview}`).split(/\s+/)[0];
  if (remote !== expected) throw new Error('전송 직후 cloud-preview가 다른 커밋으로 바뀌었습니다. 최신 상태를 다시 확인하세요.');
}

function reset() {
  const { main, previous } = fetchBranches();
  if (main === previous) {
    console.log(`cloud-preview가 이미 main과 같습니다 · ${main.slice(0, 8)}`);
    return;
  }
  run(root, 'git', ['push', `--force-with-lease=refs/heads/${preview}:${previous}`, 'origin', `${main}:refs/heads/${preview}`]);
  confirmRemote(main);
  console.log(`cloud-preview를 main으로 되돌렸습니다 · ${previous.slice(0, 8)} → ${main.slice(0, 8)}`);
}

// 작업 브랜치가 cloud-preview에만 있는 커밋을 품고 있으면 main PR에 그 커밋까지 함께 들어간다.
function warnPreviewOnlyCommits(commit) {
  const own = new Set(git(root, 'rev-list', `origin/main..${commit}`).split('\n').filter(Boolean));
  const previewOnly = git(root, 'rev-list', `origin/main..origin/${preview}`).split('\n').filter(Boolean);
  const mixed = previewOnly.filter(sha => own.has(sha));
  if (!mixed.length) return;
  console.warn(`⚠️ 작업 브랜치에 main에 없는 cloud-preview 커밋 ${mixed.length}개가 섞여 있습니다. main PR을 만들기 전에 origin/main 기준으로 다시 정리하세요.`);
  console.warn(git(root, 'log', '--oneline', '--no-walk', ...mixed.slice(0, 5)));
}

function publish() {
  if (git(root, 'status', '--porcelain', '--untracked-files=no')) {
    throw new Error('미리보기에 올릴 변경을 먼저 커밋하세요.');
  }
  const commit = git(root, 'rev-parse', 'HEAD');
  const { main, previous } = fetchBranches();
  warnPreviewOnlyCommits(commit);

  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'cottage-preview-'));
  const checkout = path.join(temp, 'site');
  try {
    git(root, 'worktree', 'add', '--detach', checkout, previous);
    // main을 먼저 합쳐 cloud-preview가 운영보다 뒤처지지 않게 한다. 충돌하면 전송 전에 멈춘다.
    const branchName = git(root, 'rev-parse', '--abbrev-ref', 'HEAD');
    const sources = [[main, 'main'], [commit, branchName === 'HEAD' ? commit.slice(0, 8) : branchName]];
    for (const [source, label] of sources) {
      run(checkout, 'git', ['merge', '--no-edit', '-m', `Merge ${label} into ${preview}`, source]);
    }
    run(checkout, process.execPath, ['game-system/tools/check-pipeline-status.js']);

    const published = git(checkout, 'rev-parse', 'HEAD');
    if (published === previous) {
      console.log(`cloud-preview에 이미 반영된 커밋입니다 · ${published.slice(0, 8)}`);
      return;
    }
    run(checkout, 'git', ['push', 'origin', `${published}:refs/heads/${preview}`]);
    confirmRemote(published);
    console.log(`고정 미리보기 전송 완료 · ${published.slice(0, 8)}`);
    console.log(`Vercel 배포를 확인한 뒤 공유: ${previewUrl}`);
    console.log('테스트를 통과하면 이 작업 브랜치를 main PR로 반영합니다.');
  } finally {
    if (fs.existsSync(checkout)) git(root, 'worktree', 'remove', '--force', checkout);
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

try {
  if (process.argv.includes('--reset')) reset();
  else publish();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
