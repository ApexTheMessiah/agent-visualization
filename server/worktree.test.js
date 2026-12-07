// Run: node --test server/worktree.test.js. Real git in temp folders; never this repo.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
const WT = require('./worktree');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wt-')), P = path.join(tmp, 'proj');
const git = (...a) => cp.execFileSync('git', ['-C', P, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { encoding: 'utf8' }).trim();
const w = (d, f, t) => { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), t); };
let T;
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('an agent\'s own worktree inside the board worktree: left out of Changes and the merge, and named in both', () => {
  const p = path.join(tmp, 'side'); fs.mkdirSync(p); const g = (d, ...a) => cp.execFileSync('git', ['-C', d, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { encoding: 'utf8' }).trim();
  g(p, 'init', '-q', '-b', 'main'); w(p, 'a.txt', 'a\n'); g(p, 'add', '-A'); g(p, 'commit', '-qm', 'one');
  const t = WT.ensure(p, null, new Date(2026, 11, 1, 9, 0)), ag = path.join(t.dir, '.claude', 'worktrees', 'agent-x');
  g(t.dir, 'worktree', 'add', '-q', '-b', 'worktree-agent-x', ag); w(ag, 'b.txt', 'agent work\n'); w(t.dir, 'c.txt', 'team work\n');
  const c = WT.changes(p, t);
  assert.deepEqual(c.files.map(f => f.path), ['c.txt']); assert.deepEqual(c.side, [{ dir: '.claude/worktrees/agent-x', branch: 'worktree-agent-x', files: 1 }]);
  const m = WT.merge(p, t, 'c'); assert.ok(m.ok, m.error); assert.match(m.text, /1 file \(c\.txt\)\. Not included: \.claude\/worktrees\/agent-x \(1 changed file\)/);
  assert.deepEqual(g(p, 'show', '--name-only', '--format=', 'HEAD^2').split('\n'), ['c.txt'], 'the agent worktree is not committed as a submodule');
  fs.rmSync(path.join(ag, 'b.txt')); assert.deepEqual(WT.changes(p, t).side, [], 'nothing left there: no warning');
});

test('refuses a non-repo, a folder inside another repo, and a repo with no commit', () => {
  fs.mkdirSync(P);
  assert.match(WT.refuse(P), /not a git repo/);
  git('init', '-q', '-b', 'main');
  assert.match(WT.refuse(P), /no commit/);
  w(P, 'a.txt', 'a\n'); w(P, 'sub/x.txt', 'x\n'); git('add', '-A'); git('commit', '-q', '-m', 'one');
  assert.match(WT.refuse(path.join(P, 'sub')), /inside another git repo/);
  assert.equal(WT.refuse(P), null);
});

test('ensure makes one worktree, keeps it, hides it from status; sync copies agent files', () => {
  const t = T = WT.ensure(P, null, new Date(2026, 10, 19, 10, 20) /* local time */);
  assert.equal(t.branch, 'board/20261119-1020'); assert.ok(t.made); assert.ok(fs.existsSync(path.join(t.dir, 'a.txt')));
  assert.deepEqual(WT.ensure(P, { dir: t.dir, branch: t.branch }), { dir: t.dir, branch: t.branch, made: false });
  assert.equal(git('status', '--porcelain'), ''); // the worktree folder is excluded
  w(P, '.claude/agents/boss.md', 'B'); w(t.dir, '.claude/agents/old.md', 'O');
  fs.appendFileSync(path.join(P, '.git', 'info', 'exclude'), '.claude/agents/\n');
  WT.sync(P, t.dir);
  assert.deepEqual(fs.readdirSync(path.join(t.dir, '.claude', 'agents')), ['boss.md']);
});

test('merge: commits the worktree, refuses overlap with your checkout, merges otherwise, nothing twice', () => {
  const t = WT.ensure(P, T);
  assert.ok(!t.made && !t.error);
  w(t.dir, 'a.txt', 'board\n'); w(t.dir, 'new.txt', 'n\n');
  w(P, 'a.txt', 'mine\n'); // uncommitted change to the same file
  const r = WT.merge(P, t, 'did a');
  assert.deepEqual(r.files, ['a.txt'], JSON.stringify(r)); assert.match(r.error, /changed both/);
  git('checkout', '-q', '--', 'a.txt');
  const m = WT.merge(P, t, 'did a');
  assert.ok(m.ok, m.error); assert.match(m.text, /Merged board\/20261119-1020 into main: 2 files/);
  assert.equal(fs.readFileSync(path.join(P, 'new.txt'), 'utf8').trim(), 'n'); // autocrlf may add a CR
  assert.match(git('log', '-1', '--format=%s'), /Merge board\/20261119-1020: Board run: did a/);
  assert.match(WT.merge(P, t, 'again').text, /Nothing to merge/);
  assert.ok(!fs.existsSync(path.join(P, '.claude', 'agents', 'old.md'))); // agent files never travel through git
});

test('merge: agent files are never committed, even when not ignored', () => {
  fs.writeFileSync(path.join(P, '.git', 'info', 'exclude'), '.claude/worktrees/\n'); // undo the hand-made ignore from above
  WT.sync(P, T.dir); w(T.dir, 'c.txt', 'c\n');
  const m = WT.merge(P, T, 'c');
  assert.ok(m.ok, m.error); assert.match(m.text, /1 file \(c\.txt\)/);
});

test('merge: finds a clash in a non-ASCII file name', () => {
  w(T.dir, 'ü.txt', 'board\n'); w(P, 'ü.txt', 'mine\n');
  assert.deepEqual(WT.merge(P, T, 'u').files, ['ü.txt']);
  fs.rmSync(path.join(P, 'ü.txt'));
});

test('merge: refuses while your checkout is mid-merge and keeps your resolution', () => {
  git('checkout', '-q', '-b', 'side'); w(P, 'a.txt', 'side\n'); git('commit', '-qam', 'side');
  git('checkout', '-q', 'main'); w(P, 'a.txt', 'main\n'); git('commit', '-qam', 'main');
  try { git('merge', 'side'); } catch { /* the conflict is the point */ }
  w(P, 'a.txt', 'MY RESOLUTION\n');
  assert.match(WT.merge(P, T, 'x').error, /middle of a merge/);
  assert.ok(fs.existsSync(path.join(P, '.git', 'MERGE_HEAD')));
  assert.equal(fs.readFileSync(path.join(P, 'a.txt'), 'utf8').trim(), 'MY RESOLUTION');
  git('merge', '--abort');
});

test('merge: brings your commits in; a clash stays in the worktree until the team fixes it; then the board branch moves up', () => {
  const head = () => git('rev-parse', 'main'), at = () => git('rev-parse', T.branch);
  w(P, 'e.txt', 'mine\n'); git('add', '-A'); git('commit', '-qm', 'e'); w(T.dir, 'f.txt', 'f\n');
  { const r0 = WT.merge(P, T, 'f'); assert.ok(r0.ok, JSON.stringify(r0)); }
  assert.ok(fs.existsSync(path.join(T.dir, 'e.txt'))); assert.equal(at(), head()); // your commit reached the team; branch moved up
  w(P, 'd.txt', 'mine\n'); git('add', '-A'); git('commit', '-qm', 'd'); w(T.dir, 'd.txt', 'board\n');
  const r = WT.merge(P, T, 'd');
  assert.ok(r.team); assert.deepEqual(r.files, ['d.txt']); assert.match(r.error, /left in the board worktree/);
  assert.match(WT.merge(P, T, 'd').error, /still have conflict markers: d\.txt/);
  w(T.dir, 'd.txt', 'fixed\n');
  const m = WT.merge(P, T, 'd');
  assert.ok(m.ok, m.error);
  assert.equal(fs.readFileSync(path.join(P, 'd.txt'), 'utf8').trim(), 'fixed'); assert.equal(at(), head());
});

test('ensure: a lost worktree is pruned; merged board branches go, unmerged ones stay', () => {
  git('branch', 'board/unmerged'); git('checkout', '-q', 'board/unmerged'); w(P, 'u.txt', 'u\n'); git('add', '-A'); git('commit', '-qm', 'u'); git('checkout', '-q', 'main');
  fs.rmSync(T.dir, { recursive: true, force: true }); // the recorded worktree folder is gone (its branch is merged into main)
  const n = WT.ensure(P, T, new Date(2026, 10, 20, 9, 0));
  assert.ok(n.made, n.error); assert.equal(n.branch, 'board/20261120-0900');
  assert.deepEqual(git('branch', '--list', 'board/*', '--format=%(refname:short)').split('\n').sort(), ['board/20261120-0900', 'board/unmerged']);
  assert.ok(!git('worktree', 'list').includes('board-20261119-1020'));
});

test('changes: the worktree now (committed, staged, unstaged, untracked) against the merge-base, never agent files; one file\'s diff, only for a listed path', () => {
  const t = WT.ensure(P, null, new Date(2026, 10, 21, 9, 0)), g = (...a) => cp.execFileSync('git', ['-C', t.dir, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { encoding: 'utf8' });
  w(t.dir, 'c1.txt', 'one\ntwo\n'); g('add', 'c1.txt'); g('commit', '-qm', 'c1'); // committed by the team
  w(t.dir, 'st.txt', 's\n'); g('add', 'st.txt'); // staged
  w(t.dir, 'a.txt', 'changed\nmore\n'); fs.rmSync(path.join(t.dir, 'e.txt')); // unstaged edit and delete
  w(t.dir, 'un.txt', 'x\ny\nz'); fs.writeFileSync(path.join(t.dir, 'bin.dat'), Buffer.from([1, 0, 2])); w(t.dir, '.claude/agents/boss.md', 'B');
  w(P, 'later.txt', 'mine\n'); git('add', '-A'); git('commit', '-qm', 'later'); // your commit after the fork: not the team's
  const c = WT.changes(P, t);
  assert.deepEqual([c.branch, c.into], ['board/20261121-0900', 'main']);
  assert.deepEqual(c.files.map(f => [f.path, f.state, f.add, f.del]).sort(), [['a.txt', 'M', 2, 1], ['bin.dat', 'A', null, null], ['c1.txt', 'A', 2, 0], ['e.txt', 'D', 0, 1], ['st.txt', 'A', 1, 0], ['un.txt', 'A', 3, 0]]);
  assert.match(WT.fileDiff(P, t, 'a.txt').text, /^-main\n\+changed$/m);
  assert.match(WT.fileDiff(P, t, 'un.txt').text, /new file[\s\S]*^\+x$/m);
  for (const p of ['later.txt', '../proj/a.txt', '.claude/agents/boss.md', ':(glob)*']) assert.ok(WT.fileDiff(P, t, p).error, p);
  assert.match(WT.fileDiff(P, t, 'a.txt', 20).text, /\n… \(cut: the diff is \d+ characters; only the first 20 are shown\)$/);
  assert.match(WT.changes(P, null).error, /no board worktree/);
  w(t.dir, 'a.txt', 'y'.repeat(80) + '\n'.repeat(1) + ('z'.repeat(80) + '\n').repeat(16000)); // a diff past git's 1 MiB output buffer
  assert.match(WT.fileDiff(P, t, 'a.txt').text, /\n… \(cut: the diff is \d+ characters; only the first 200000 are shown\)$/);
});
test('the project is the same folder however it is reached: a junction or link to it, other case on Windows, an 8.3 short name', t => {
  const via = path.join(tmp, 'via'); fs.symlinkSync(P, via, 'junction'); // a junction on Windows needs no privilege; a symlink elsewhere
  assert.ok(WT.same(via, P)); assert.equal(WT.refuse(via), null); assert.match(WT.refuse(path.join(via, 'sub')), /inside another git repo/);
  assert.equal(WT.same(P.toUpperCase(), P), process.platform === 'win32'); assert.ok(!WT.same(path.join(tmp, 'nope'), P)); assert.ok(WT.same(path.join(tmp, 'nope'), path.join(tmp, 'x', '..', 'nope')));
  if (process.platform !== 'win32') return;
  assert.equal(WT.refuse(P.toUpperCase()), null);
  const L = path.join(tmp, 'Long Project Folder'); fs.mkdirSync(L); cp.execFileSync('git', ['-C', L, 'init', '-q', '-b', 'main']); cp.execFileSync('git', ['-C', L, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'a', '--allow-empty']);
  const s = cp.execFileSync('cmd', ['/d', '/s', '/c', `"for %I in ("${L}") do @echo %~sI"`], { encoding: 'utf8', windowsVerbatimArguments: true }).trim();
  if (path.basename(s) === path.basename(L)) return t.skip('8.3 short names are off on this volume');
  assert.ok(WT.same(s, L), s); assert.equal(WT.refuse(s), null);
});

test('sync: the project\'s untracked skills reach the worktree (marked copies); a tracked one comes from git; copies stay out of changes and the merge', () => {
  const t = WT.ensure(P, null, new Date(2026, 10, 22, 9, 0)), S = d => path.join(d, '.claude', 'skills');
  w(P, '.claude/skills/kept/SKILL.md', 'tracked v1'); git('add', '-A'); git('commit', '-qm', 'kept skill'); WT.merge(P, t, 'sync'); // a skill in git reaches the worktree through git
  w(P, '.claude/skills/web-skill/SKILL.md', '---\nname: web-skill\n---\nFrom the web'); w(P, '.claude/skills/web-skill/ref.md', 'more');
  w(t.dir, '.claude/skills/team-own/SKILL.md', 'the team wrote this'); // the team's own skill: work, not a copy
  WT.sync(P, t.dir);
  assert.equal(fs.readFileSync(path.join(S(t.dir), 'web-skill', 'SKILL.md'), 'utf8'), '---\nname: web-skill\n---\nFrom the web');
  assert.ok(fs.existsSync(path.join(S(t.dir), 'web-skill', 'ref.md')) && !fs.existsSync(path.join(S(t.dir), 'kept', '.agent-board-copy')));
  assert.deepEqual(WT.changes(P, t).files.map(f => f.path).sort(), ['.claude/skills/team-own/SKILL.md']);
  w(P, '.claude/skills/web-skill/SKILL.md', 'v2'); WT.sync(P, t.dir);
  assert.equal(fs.readFileSync(path.join(S(t.dir), 'web-skill', 'SKILL.md'), 'utf8'), 'v2'); // refreshed at each sync
  const m = WT.merge(P, t, 'skills'); assert.ok(m.ok, m.error); assert.match(m.text, /1 file \(\.claude\/skills\/team-own\/SKILL\.md\)/); // the copy was not committed
  assert.ok(fs.existsSync(path.join(S(t.dir), 'web-skill', 'SKILL.md'))); // copied back after the merge
  fs.rmSync(path.join(S(P), 'web-skill'), { recursive: true }); WT.sync(P, t.dir);
  assert.ok(!fs.existsSync(path.join(S(t.dir), 'web-skill')) && fs.existsSync(path.join(S(t.dir), 'team-own'))); // gone from the project: the copy goes, the team's folder stays
});

test('pull request: commits the work, pushes the board branch to origin, opens it with gh and reads its checks; plain errors without origin, gh or work', async () => {
  const p = path.join(tmp, 'prp'), o = path.join(tmp, 'origin.git'); fs.mkdirSync(p); const g = (d, ...a) => cp.execFileSync('git', ['-C', d, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { encoding: 'utf8' }).trim();
  g(p, 'init', '-q', '-b', 'main'); w(p, 'a.txt', 'a\n'); g(p, 'add', '-A'); g(p, 'commit', '-qm', 'one');
  const t = WT.ensure(p, null, new Date(2026, 11, 2, 9, 0));
  assert.match(WT.pr(p, t, 'x').error, /no remote named origin/);
  cp.execFileSync('git', ['init', '-q', '--bare', o]); g(p, 'remote', 'add', 'origin', o); g(p, 'push', '-q', 'origin', 'main');
  const log = path.join(tmp, 'gh.log'), fake = path.join(tmp, 'gh.js');
  fs.writeFileSync(fake, `const a = process.argv.slice(2); require('fs').appendFileSync(${JSON.stringify(log)}, JSON.stringify(a) + '\\n');
if (a[1] === 'create') console.log('https://github.com/o/r/pull/7');
else console.log(JSON.stringify({ state: 'OPEN', title: 'T', number: 7, url: 'https://github.com/o/r/pull/7', statusCheckRollup: [{ name: 'test (ubuntu)', status: 'COMPLETED', conclusion: 'SUCCESS', detailsUrl: 'https://github.com/o/r/actions/runs/1' }, { name: 'test (windows)', status: 'IN_PROGRESS', conclusion: '' }, { context: 'lint', state: 'FAILURE', targetUrl: 'javascript:x' }] }));`);
  const GH = [process.execPath, fake];
  assert.match(WT.pr(p, t, 'x', '', GH).error, /Nothing to put in a pull request/);
  w(t.dir, 'site/index.html', '<h1>Hi</h1>\n');
  const r = WT.pr(p, t, '  Landing\n page ', 'Body', GH); assert.ok(r.ok, r.error); assert.equal(r.url, 'https://github.com/o/r/pull/7');
  assert.equal(g(o, 'log', '--format=%s', '-1', t.branch), 'Board run: Landing page', 'the work is one commit on the board branch, pushed to origin');
  assert.deepEqual(JSON.parse(fs.readFileSync(log, 'utf8').trim()), ['pr', 'create', '--base', 'main', '--head', t.branch, '--title', 'Landing page', '--body', 'Body']);
  assert.equal(g(p, 'rev-parse', 'HEAD'), g(p, 'rev-parse', 'main') ); assert.ok(!fs.existsSync(path.join(p, 'site')), 'your checkout is not touched');
  assert.deepEqual(await WT.prState(p, r.url, GH), { state: 'open', title: 'T', number: 7, url: 'https://github.com/o/r/pull/7', checks: [{ name: 'test (ubuntu)', state: 'pass', link: 'https://github.com/o/r/actions/runs/1' }, { name: 'test (windows)', state: 'wait' }, { name: 'lint', state: 'fail' }] });
  assert.match((await WT.prState(p, r.url, [path.join(tmp, 'no-such-gh')])).error, /GitHub CLI \(gh\) is not installed/);
});
