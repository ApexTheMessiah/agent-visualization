// Run: node --test server/newproject.test.js
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
const NP = require('./newproject');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'np-')), root = path.join(tmp, 'projects'), out = path.join(tmp, 'outside');
fs.mkdirSync(root); fs.mkdirSync(out);
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const J = (o = {}) => ({ name: 'my-app', goal: 'A small tool', ...o });
// real git (with an identity for the commit), fake gh: never touches GitHub
const fake = (calls, ghFails) => (cmd, args, cwd) => {
  calls.push([cmd, ...args]);
  if (cmd === 'gh') { if (ghFails) throw new Error('gh: not logged in'); return; }
  cp.execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd, stdio: 'ignore' });
};

test('create: folder, git init without a remote, README', () => {
  const r = NP.create(root, J()); assert.equal(r.dir, fs.realpathSync.native(path.join(root, 'my-app')));
  assert.ok(fs.existsSync(path.join(r.dir, '.git')));
  assert.equal(cp.execFileSync('git', ['remote'], { cwd: r.dir, encoding: 'utf8' }).trim(), ''); // no remote, so nothing can be pushed
  assert.equal(fs.readFileSync(path.join(r.dir, 'README.md'), 'utf8'), '# my-app\n\nA small tool\n');
  assert.deepEqual(fs.readdirSync(r.dir).sort(), ['.git', 'README.md']);
  // the first commit, by the board: a board worktree can be made from the first turn
  assert.equal(cp.execFileSync('git', ['log', '--format=%an <%ae>|%s'], { cwd: r.dir, encoding: 'utf8' }).trim(), 'Agent Board <agent-board@localhost>|Start my-app');
  assert.equal(cp.execFileSync('git', ['ls-files'], { cwd: r.dir, encoding: 'utf8' }).trim(), 'README.md'); assert.equal(r.commitError, undefined);
  assert.equal(require('./worktree').refuse(r.dir), null);
});
test('create: a failing first commit keeps the project, says why in git\'s words, and skips GitHub', () => {
  const run = (cmd, args, cwd) => { if (args.includes('commit')) throw Object.assign(new Error('Command failed'), { stderr: 'hint: x\nfatal: unable to write new index file\n' }); cp.execFileSync(cmd, args, { cwd, stdio: 'ignore' }); };
  const r = NP.create(root, J({ name: 'no-commit', gh: true }), run);
  assert.deepEqual([r.commitError, r.ghError, r.repo], ['fatal: unable to write new index file', 'skipped: there is no commit to push', undefined]);
  assert.ok(fs.existsSync(path.join(r.dir, 'README.md')) && fs.existsSync(path.join(r.dir, '.git')));
});
test('create: a folder that exists and is not empty is refused, an empty one is used', () => {
  assert.equal(NP.create(root, J()).code, 409);
  fs.mkdirSync(path.join(root, 'empty-one')); assert.ok(NP.create(root, J({ name: 'empty-one' })).dir);
  fs.writeFileSync(path.join(root, 'a-file'), 'x'); assert.equal(NP.create(root, J({ name: 'x-1', folder: path.join(root, 'a-file') })).code, 409);
});
test('create: bad names and goals are refused', () => {
  for (const name of ['', 'a', 'A-b', 'a b', 'a_b', '../x', 'x'.repeat(41), 5, null]) assert.equal(NP.create(root, J({ name })).code, 400, String(name));
  for (const goal of ['', 'ab', '  ', 'x'.repeat(301), 'one\ntwo', 'tab\there', 'nul\0', 7]) assert.equal(NP.create(root, J({ goal })).code, 400, JSON.stringify(goal));
  assert.equal(NP.create(root, null).code, 400);
});
test('create: a folder outside the projects root is refused', () => {
  for (const folder of [out, root + '/../outside/x', root + '/a/../b', root, path.dirname(root), 'relative-' + path.basename(out), 'C:/Windows/x', '/etc/x', 'x\0y'])
    assert.equal(NP.create(root, J({ name: 'ok-name', folder })).code, 400, folder);
  assert.ok(!fs.readdirSync(out).length);
});
test('create: a link or junction inside the root that leads out is refused', () => {
  const l = path.join(root, 'link'); try { fs.symlinkSync(out, l, 'junction'); } catch { return; } // no link rights: skip
  assert.equal(NP.create(root, J({ name: 'via-link', folder: path.join(l, 'via-link') })).code, 400); assert.ok(!fs.readdirSync(out).length);
});
test('create: a projects root that does not exist is refused (nothing is made further up)', () => {
  assert.equal(NP.create(path.join(tmp, 'no-such-root'), J()).code, 400); assert.ok(!fs.existsSync(path.join(tmp, 'no-such-root')));
});
test('create: only a direct child of the root, never inside another project, whatever the working directory is', () => {
  const r = NP.create(root, J({ name: 'other-leaf', folder: path.join(root, 'leaf-name') })); assert.ok(fs.existsSync(path.join(r.dir, 'README.md')));
  const inner = path.join(root, 'my-app', '.git', 'refs', 'tags'), cwd = process.cwd();
  process.chdir(path.join(root, 'my-app'));
  try { for (const folder of [inner, path.join(root, 'group', 'deep-one'), 'x', 'C:x', 'sub/dir']) assert.equal(NP.create(root, J({ name: 'rel-one', folder })).code, 400, folder); } finally { process.chdir(cwd); }
  assert.ok(!fs.existsSync(path.join(root, 'my-app', 'x')) && !fs.existsSync(path.join(root, 'group')));
});
test('gh: git add, commit, then a private repo is created', () => {
  const calls = [], r = NP.create(root, J({ name: 'with-gh', gh: true }), fake(calls));
  assert.deepEqual(r, { dir: fs.realpathSync.native(path.join(root, 'with-gh')), repo: true });
  assert.deepEqual(calls.map(c => c.slice(0, 2).join(' ')), ['git init', 'git add', 'git -c', 'gh repo']);
  assert.deepEqual(calls[2].slice(1), ['-c', 'user.name=Agent Board', '-c', 'user.email=agent-board@localhost', '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'Start with-gh']);
  assert.deepEqual(calls[3], ['gh', 'repo', 'create', 'with-gh', '--private', '--source', '.', '--remote', 'origin', '--push']);
  assert.match(cp.execFileSync('git', ['log', '--format=%s'], { cwd: r.dir, encoding: 'utf8' }), /Start with-gh/);
});
test('gh: a failing gh keeps the folder and reports ghError', () => {
  const r = NP.create(root, J({ name: 'gh-fails', gh: true }), fake([], true));
  assert.equal(r.ghError, 'gh: not logged in'); assert.ok(!r.repo); assert.ok(fs.existsSync(path.join(r.dir, 'README.md')));
});
test('gh: only a boolean is accepted; false and absent run no gh', () => {
  for (const gh of ['yes', 1, {}, []]) assert.equal(NP.create(root, J({ name: 'bad-gh', gh }), fake([])).code, 400, JSON.stringify(gh));
  const calls = []; assert.ok(!NP.create(root, J({ name: 'no-gh', gh: false }), fake(calls)).ghError); assert.deepEqual(calls.map(c => c[0] + ' ' + c.find(a => ['init', 'add', 'commit'].includes(a))), ['git init', 'git add', 'git commit']);
});

test('add: an existing folder is checked as strictly as a new one', () => {
  const A = path.join(tmp, 'add'), H = path.join(A, 'home'), Bd = path.join(A, 'board'), o = { home: H, board: [Bd] }, g = d => cp.execFileSync('git', ['init', '-q', d]);
  for (const d of [H, Bd, path.join(H, 'repo', 'sub'), path.join(H, 'plain'), path.join(H, '.hidden', 'x'), path.join(Bd, 'inner')]) fs.mkdirSync(d, { recursive: true });
  g(path.join(H, 'repo')); fs.writeFileSync(path.join(H, 'a-file'), 'x');
  const no = (folder, re, oo = o) => { const r = NP.add({ folder }, oo); assert.equal(r.code, 400, folder + ' ' + JSON.stringify(r)); assert.match(r.error, re, folder); };
  no('relative/x', /full path/); no(path.join(H, 'repo') + '/../plain', /without \.\./); no(path.join(H, 'nope'), /no such folder/); no(path.join(H, 'a-file'), /a file, not a folder/);
  no(path.parse(tmp).root, /drive root/); no(H, /home folder/); no(A, /home folder/); no(path.join(H, '.hidden', 'x'), /hidden folder/);
  no(Bd, /board's own/); no(path.join(Bd, 'inner'), /board's own/); no(A, /board's own/, { board: [Bd] }); // above the board too
  no(process.platform === 'win32' ? process.env.SystemRoot : '/etc', /system folder/, { board: [] }); no(path.join(H, 'repo', 'sub'), /inside the git repository .*Add that folder instead/);
  for (const v of [null, {}, { folder: 5 }, { folder: 'x'.repeat(501) }, { folder: 'a\nb' }, { folder: H, init: 'yes' }]) assert.equal(NP.add(v, o).code, 400, JSON.stringify(v));
  assert.deepEqual(NP.add({ folder: path.join(H, 'repo') + path.sep }, o), { dir: fs.realpathSync.native(path.join(H, 'repo')), name: 'repo' });
  const p = NP.add({ folder: path.join(H, 'plain') }, o); assert.deepEqual([p.code, p.init], [409, true]); assert.ok(!fs.existsSync(path.join(H, 'plain', '.git'))); // git init only on your tick
  assert.deepEqual(NP.add({ folder: path.join(H, 'plain'), init: true }, o), { dir: fs.realpathSync.native(path.join(H, 'plain')), name: 'plain', init: true }); assert.ok(fs.existsSync(path.join(H, 'plain', '.git')));
  assert.deepEqual(NP.add({ folder: path.join(H, 'plain') }, o), { dir: fs.realpathSync.native(path.join(H, 'plain')), name: 'plain' });
});
