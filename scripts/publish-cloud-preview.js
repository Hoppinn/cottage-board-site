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

// 이 스크립트가 cloud-preview에 만드는 병합 커밋(`Merge … into cloud-preview`)이 작업 브랜치에 있으면
// cloud-preview에서 출발한 것이다. 그러면 main PR에 다른 테스트 작업까지 함께 들어간다.
// 자기 작업을 이전에 전송한 것만으로는 이 커밋이 작업 브랜치에 생기지 않는다.
function warnPreviewBase(commit) {
  const merges = git(root, 'log', '--merges', '--format=%h %s', `origin/main..${commit}`)
    .split('\n').filter(line => line.endsWith(` into ${preview}`));
  if (!merges.length) return;
  console.warn('⚠️ 작업 브랜치가 cloud-preview에서 출발했습니다. main PR에 다른 테스트 작업이 섞이므로 origin/main 기준으로 다시 정리하세요.');
  console.warn(merges.slice(0, 5).join('\n'));
}

// 고정 주소에서 이번 작업과 함께 보이는 다른 미반영 작업을 알린다.
// squash 병합된 커밋은 해시가 main과 달라도 내용은 이미 main에 있다. 그래서 커밋이 넣거나 뺀 줄 중
// 지금 cloud-preview에는 그대로 있고 main과는 다른 줄이 하나라도 있을 때만 미반영으로 본다.
function fileLines(ref, file, cache) {
  const key = `${ref}:${file}`;
  if (!cache.has(key)) {
    let text = '';
    try { text = execFileSync('git', ['show', key], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); } catch {}
    cache.set(key, new Set(text.split('\n').map(line => line.trim()).filter(Boolean)));
  }
  return cache.get(key);
}

function isPending(sha, published, cache) {
  let file = null;
  for (const line of git(root, 'show', '--format=', '--unified=0', '--no-renames', sha).split('\n')) {
    if (line.startsWith('+++ ')) { file = line === '+++ /dev/null' ? null : line.slice(6); continue; }
    if (line.startsWith('--- ')) { if (line !== '--- /dev/null') file = line.slice(6); continue; }
    if (!file || !/^[+-]/.test(line)) continue;
    const text = line.slice(1).trim();
    if (!text) continue;
    const inPreview = fileLines(published, file, cache).has(text);
    const inMain = fileLines('origin/main', file, cache).has(text);
    if (line[0] === '+' ? inPreview && !inMain : !inPreview && inMain) return true;
  }
  return false;
}

function reportOtherWork(published, commit) {
  const cache = new Map();
  const others = git(root, 'log', '--no-merges', '--format=%H %h %s', published, '^origin/main', `^${commit}`)
    .split('\n').filter(Boolean)
    .filter(line => isPending(line.split(' ')[0], published, cache))
    .map(line => line.slice(line.indexOf(' ') + 1));
  if (!others.length) return;
  console.log(`고정 미리보기에 main에 없는 다른 작업 ${others.length}개가 함께 있습니다. 화면 확인 시 함께 알리세요.`);
  console.log(others.slice(0, 10).join('\n'));
}

function publish() {
  if (git(root, 'status', '--porcelain', '--untracked-files=no')) {
    throw new Error('미리보기에 올릴 변경을 먼저 커밋하세요.');
  }
  const commit = git(root, 'rev-parse', 'HEAD');
  const { main, previous } = fetchBranches();
  warnPreviewBase(commit);

  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'cottage-preview-'));
  const checkout = path.join(temp, 'site');
  try {
    git(root, 'worktree', 'add', '--detach', checkout, previous);
    // main을 먼저 합쳐 cloud-preview가 운영보다 뒤처지지 않게 한다. 충돌하면 전송 전에 멈춘다.
    const branchName = git(root, 'rev-parse', '--abbrev-ref', 'HEAD');
    const sources = [[main, 'main'], [commit, branchName === 'HEAD' ? commit.slice(0, 8) : branchName]];
    for (const [source, label] of sources) {
      // 작업 커밋은 항상 병합 커밋으로 남겨 warnPreviewBase가 cloud-preview 출발을 알아보게 한다.
      const noFf = source === commit ? ['--no-ff'] : [];
      run(checkout, 'git', ['merge', '--no-edit', ...noFf, '-m', `Merge ${label} into ${preview}`, source]);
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
    reportOtherWork(published, commit);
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
