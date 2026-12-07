// Run: node --test server/work.test.js. The path checks behind show_work and GET /work/, in a temp folder.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path'), WK = require('./work');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wk-')), root = path.join(tmp, 'proj');
const w = (f, t = 'x') => { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), t); };
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('typeOf: Flutter and Android code files are code, so the Work pane shows them', () => {
  assert.deepEqual(['lib/a.dart', 'android/app/build.gradle.kts', 'android/build.gradle', 'android/gradle.properties'].map(WK.typeOf), ['code', 'code', 'code', 'code']);
});
test('typeOf by extension, any case; mime: known types, small text, else bytes', () => {
  assert.deepEqual(['a.HTML', 'b.htm', 'c.png', 'd.SVG', 'e.pdf', 'f.md', 'g.csv', 'h.js', 'i.css', 'j.json', 'k.docx', 'Makefile'].map(WK.typeOf), ['html', 'html', 'image', 'image', 'pdf', 'text', 'text', 'code', 'code', 'code', 'other', 'other']);
  assert.equal(WK.mime('a.woff2', Buffer.alloc(0)), 'font/woff2'); assert.equal(WK.mime('a.JPG', Buffer.alloc(0)), 'image/jpeg');
  assert.equal(WK.mime('a.py', Buffer.from('print(1)')), 'text/plain; charset=utf-8'); assert.equal(WK.mime('a.bin', Buffer.from([0])), 'application/octet-stream');
  assert.equal(WK.mime('a.dat', Buffer.alloc(1024 * 1024 + 1, 97)), 'application/octet-stream'); // big: never sniffed as text
});
test('resolve: inside the folder only, never .git, a regular file, links followed; rel uses / on every OS', () => {
  w('mock/home.html'); w('.git/config'); w('sub/.git/x'); w('..x/a.txt'); fs.writeFileSync(path.join(tmp, 'secret.txt'), 's');
  assert.equal(WK.resolve(root, 'mock/home.html').rel, 'mock/home.html');
  assert.deepEqual([WK.resolve(root, 'mock\\home.html').rel, WK.resolve(root, './mock/../mock/home.html').rel, WK.resolve(root, path.join(root, 'mock', 'home.html')).rel, WK.resolve(root, ' mock/home.html ').type], ['mock/home.html', 'mock/home.html', 'mock/home.html', 'html']);
  assert.equal(WK.resolve(root, '..x/a.txt').rel, '..x/a.txt'); // a name that starts with two dots is not a way out
  for (const p of ['../secret.txt', '..\\secret.txt', 'mock/../../secret.txt', path.join(tmp, 'secret.txt'), '/etc/passwd', '.', '']) assert.ok(WK.resolve(root, p).error, JSON.stringify(p));
  assert.equal(WK.resolve(root, '../secret.txt').code, 403);
  for (const p of ['.git/config', '.GIT/config', 'sub/.git/x', 'sub\\.git\\x']) assert.match(WK.resolve(root, p).error, /inside \.git/, p);
  assert.equal(WK.resolve(root, 'nope.html').code, 404); assert.match(WK.resolve(root, 'mock').error, /a folder/);
  for (const p of [null, 3, 'a\0b', 'x'.repeat(401)]) assert.equal(WK.resolve(root, p).code, 400);
  let linked = true; try { fs.symlinkSync(path.join(tmp, 'secret.txt'), path.join(root, 'out.txt')); fs.symlinkSync(path.join(root, 'mock', 'home.html'), path.join(root, 'in.html')); } catch (e) { if (e.code !== 'EPERM') throw e; linked = false; } // Windows needs a privilege for symlinks
  if (linked) { assert.match(WK.resolve(root, 'out.txt').error, /link to a file outside/); assert.equal(WK.resolve(root, 'in.html').rel, 'in.html'); }
});
test('resolve: a hard link is refused, as it may be a file outside the folder under another name', () => {
  fs.writeFileSync(path.join(tmp, 'outside.txt'), 'secret'); fs.linkSync(path.join(tmp, 'outside.txt'), path.join(root, 'hard.txt'));
  const r = WK.resolve(root, 'hard.txt'); assert.equal(r.code, 403); assert.match(r.error, /^"hard\.txt" is a hard link .*Show a plain copy/);
  fs.copyFileSync(path.join(root, 'hard.txt'), path.join(root, 'copy.txt')); assert.equal(WK.resolve(root, 'copy.txt').rel, 'copy.txt');
});
test('oddSeg: name parts Windows would read as another name (trailing dot or space, a GIT~n short name) are refused', () => {
  for (const n of ['.git.', 'a.html.', 'a.html ', '.git ', 'GIT~1', 'git~12', 'Git~3']) assert.equal(WK.oddSeg(n), true, n);
  for (const n of ['a.html', '.github', 'git~', 'git~x', 'mygit~1', 'GIT~1.txt', '..x']) assert.equal(WK.oddSeg(n), false, n);
  w('odd./a.html'); w('GIT~1/config'); w('sub /a.html');
  for (const p of ['odd./a.html', 'GIT~1/config', 'git~1/config', 'sub /a.html', 'mock/x.html.']) assert.match(WK.resolve(root, p).error || '', /ends with a dot or a space, or looks like GIT~1/, p);
});
// The real file system, on Windows only for what only Windows does. short: the 8.3 short name cmd gives for a path that exists (the long path when short names are off)
const cp = require('child_process'), WIN = process.platform !== 'win32' && 'Windows file system rules';
const short = p => cp.execFileSync('cmd', ['/d', '/s', '/c', `"for %I in ("${p}") do @echo %~sI"`], { encoding: 'utf8', windowsVerbatimArguments: true }).trim();
test('resolve: a link or junction inside the folder to a folder outside is outside; the folder reached through a junction, or a subst drive on Windows, is the folder', t => {
  const out = path.join(tmp, 'outdir'), via = path.join(tmp, 'via'); fs.mkdirSync(out); fs.writeFileSync(path.join(out, 's.txt'), 's');
  fs.symlinkSync(out, path.join(root, 'jn'), 'junction'); fs.symlinkSync(root, via, 'junction'); // a junction on Windows needs no privilege; a symlink elsewhere
  assert.match(WK.resolve(root, 'jn/s.txt').error, /link to a file outside/);
  assert.equal(WK.resolve(via, 'mock/home.html').rel, 'mock/home.html'); assert.equal(WK.resolve(root, path.join(via, 'mock', 'home.html')).rel, 'mock/home.html');
  assert.match(WK.resolve(root, path.join(via, '.git', 'config')).error, /inside \.git/); assert.match(WK.resolve(root, path.join(via, '..', 'secret.txt')).error, /outside/);
  if (process.platform !== 'win32') return;
  const L = [...'PQRSTUVWXYZ'].find(l => !fs.existsSync(l + ':\\'));
  try { cp.execFileSync('subst', [L + ':', root], { stdio: 'ignore' }); } catch { return t.diagnostic('subst failed: the drive-letter case is not checked'); }
  t.after(() => cp.execFileSync('subst', [L + ':', '/d'], { stdio: 'ignore' }));
  assert.equal(WK.resolve(root, L + ':\\mock\\home.html').rel, 'mock/home.html'); assert.equal(WK.resolve(L + ':\\', 'mock/home.html').rel, 'mock/home.html');
  assert.match(WK.resolve(root, L + ':\\.git\\config').error, /inside \.git/);
});
test('Windows: .git. and ".git " open .git, a file:stream is a hidden stream, case does not matter; all judged as Windows reads them', { skip: WIN }, t => {
  assert.equal(cp.spawnSync('cmd', ['/d', '/s', '/c', `"type "${path.join(root, '.git.', 'config')}""`], { windowsVerbatimArguments: true, stdio: 'ignore' }).status, 0); // why: Win32 drops a part's trailing dot, so a program opens .git./config as .git/config (Node did not, in CI 2026-11-30)
  for (const p of ['.git./config', '.git /config', '.git.\\config']) assert.match(WK.resolve(root, p).error, /ends with a dot or a space/, p);
  fs.writeFileSync(path.join(root, 'mock', 'home.html:hidden'), 'stream'); assert.equal(fs.readFileSync(path.join(root, 'mock', 'home.html::$DATA'), 'utf8'), 'x'); // NTFS streams are real here
  for (const p of ['mock/home.html:hidden', 'mock/home.html::$DATA', 'mock:x/home.html', path.join(root, 'mock', 'home.html::$DATA')]) assert.equal(WK.resolve(root, p).code, 403, p);
  const r = WK.resolve(root, 'MOCK/HOME.HTML'); assert.ok(!r.error, r.error); assert.equal(path.basename(r.real), 'home.html');
  assert.equal(WK.resolve(root.toUpperCase(), 'mock/home.html').rel, 'mock/home.html'); assert.match(WK.resolve(root, '.Git/CONFIG').error, /inside \.git/);
});
test('Windows: an 8.3 short name reaches the same file; the short name of .git is refused', { skip: WIN }, t => {
  w('Long Folder Name/Long Page Name.html', 'p'); const L = path.join(root, 'Long Folder Name'), sf = short(path.join(L, 'Long Page Name.html')), sd = short(L);
  if (path.basename(sf) === 'Long Page Name.html') return t.skip('8.3 short names are off on this volume');
  const r = WK.resolve(root, path.relative(short(root), sf)); assert.ok(!r.error, r.error); assert.equal(path.basename(r.real), 'Long Page Name.html'); assert.equal(r.type, 'html');
  assert.equal(WK.resolve(sd, 'Long Page Name.html').rel, 'Long Page Name.html'); assert.equal(WK.resolve(L, sf).rel, 'Long Page Name.html'); // the folder by its short name, the file by its long one, and the other way
  const g = path.basename(short(path.join(root, '.git'))); assert.notEqual(g, '.git'); assert.ok(fs.existsSync(path.join(root, g, 'config')), g);
  assert.match(WK.resolve(root, g + '/config').error, /looks like GIT~1|inside \.git/, g);
});
// Work v2: what was shown is kept as it was
test('snap: copies each file under 5 MB with its hash, flags bigger ones nosnap; look: changed and gone against that hash, snap when the copy is there', () => {
  w('v2/a.html', '<p>one</p>'); w('v2/b.css', 'p{}'); fs.writeFileSync(path.join(root, 'v2', 'big.png'), Buffer.alloc(WK.SNAPMAX + 1, 1));
  const dir = path.join(tmp, 'snaps', 'w1'), o = WK.snap(dir, ['v2/a.html', 'v2/b.css', 'v2/big.png'].map(p => WK.resolve(root, p)));
  assert.deepEqual(Object.keys(o.sha), ['v2/a.html', 'v2/b.css', 'v2/big.png']); assert.match(o.sha['v2/a.html'], /^[0-9a-f]{64}$/); assert.deepEqual(o.nosnap, ['v2/big.png']);
  assert.equal(fs.readFileSync(path.join(dir, 'v2', 'a.html'), 'utf8'), '<p>one</p>'); assert.ok(!fs.existsSync(path.join(dir, 'v2', 'big.png')));
  const L = (p, sf = WK.snapFile(dir, p)) => WK.look(root, { path: p, type: WK.typeOf(p) }, o.sha[p], sf);
  assert.deepEqual(L('v2/a.html'), { path: 'v2/a.html', type: 'html', snap: true }); assert.deepEqual(L('v2/big.png', false), { path: 'v2/big.png', type: 'image' });
  w('v2/a.html', '<p>two</p>'); assert.deepEqual(L('v2/a.html'), { path: 'v2/a.html', type: 'html', changed: true, snap: true });
  assert.equal(fs.readFileSync(path.join(dir, 'v2', 'a.html'), 'utf8'), '<p>one</p>'); // the copy keeps what was shown
  fs.rmSync(path.join(root, 'v2', 'b.css')); assert.deepEqual(L('v2/b.css'), { path: 'v2/b.css', type: 'code', gone: true, changed: true, snap: true });
  assert.deepEqual(WK.look(root, { path: 'v2/a.html', type: 'html' }, undefined, false), { path: 'v2/a.html', type: 'html' }); // shown before Work v2: no hash, no flag
});
test('prune: removes the snapshot folders not kept, only those named like a work id', () => {
  const d = path.join(tmp, 'prune'); for (const e of ['wa1', 'wb2', 'wc3', 'keep.txt', 'W9']) fs.mkdirSync(path.join(d, e), { recursive: true });
  assert.equal(WK.prune(d, new Set(['wb2'])), 2); assert.deepEqual(fs.readdirSync(d).sort(), ['W9', 'keep.txt', 'wb2']);
  assert.equal(WK.prune(path.join(tmp, 'none'), new Set()), 0); // no folder yet
});
test('pins: at most 30, a file of the work, text 1 to 500 on one line, a spot (x 0..1, y px, w px) or none', () => {
  const F = [{ path: 'mock/a.html', type: 'html' }, { path: 'shot.png', type: 'image' }], ok = a => WK.pins(a, F), bad = (a, re) => assert.match(ok(a).error || '', re, JSON.stringify(a).slice(0, 80));
  assert.deepEqual(ok(undefined), { pins: [] }); assert.deepEqual(ok(null), { pins: [] });
  assert.deepEqual(ok([{ path: 'mock/a.html', x: 0.3214, y: 410.4, w: 1280, text: ' The button\nsits  too low ' }, { path: 'shot.png', text: 'Too dark' }]).pins,
    [{ path: 'mock/a.html', x: 0.321, y: 410, w: 1280, text: 'The button sits too low' }, { path: 'shot.png', text: 'Too dark' }]);
  bad('x', /^pins: a list/); bad(Array(31).fill({ path: 'shot.png', text: 'a' }), /at most 30/); bad([null], /^pins\[0\]: an object/); bad([[1]], /an object/);
  bad([{ path: 'other.html', text: 'a' }], /^pins\[0\]: path/); bad([{ path: 'shot.png', text: ' \n ' }], /text: 1 to 500/); bad([{ path: 'shot.png', text: 'x'.repeat(501) }], /text/); bad([{ path: 'shot.png', text: 3 }], /text/);
  for (const s of [{ x: 0.5 }, { x: 1.2, y: 1, w: 800 }, { x: -0.1, y: 1, w: 800 }, { x: 0.5, y: -1, w: 800 }, { x: 0.5, y: 1, w: 0 }, { x: 0.5, y: 1, w: 20001 }, { x: 0.5, y: 1, w: 800.5 }, { x: '0.5', y: 1, w: 800 }, { x: 0.5, y: 1e6, w: 800 }, { x: NaN, y: 1, w: 800 }])
    bad([{ path: 'shot.png', text: 'a' }, { path: 'mock/a.html', text: 'b', ...s }], /^pins\[1\]: x \(0 to 1\)/);
  assert.equal(ok(Array(30).fill({ path: 'shot.png', x: 1, y: 0, w: 64, text: 'a' })).pins.length, 30);
});
test('serveAt: a listed file from its snapshot, anything else under the prefix live; the same path checks and sandbox headers on every answer', async () => {
  w('v3/page.html', 'as shown'); w('v3/style.css', 'live css'); fs.writeFileSync(path.join(tmp, 'secret.txt'), 's');
  const dir = path.join(tmp, 'snaps', 'w2'), files = [{ path: 'v3/page.html', type: 'html' }]; WK.snap(dir, [WK.resolve(root, 'v3/page.html')]); w('v3/page.html', 'edited later');
  const get = (rest, fl = files) => new Promise(r => { const res = { writeHead(c, h) { this.c = c; this.h = h; }, end(b) { r({ code: this.c, h: this.h, t: String(b) }); } }; WK.serveAt(res, root, dir, fl, rest); });
  const hd = r => { assert.equal(r.h['content-security-policy'], WK.CSP); assert.equal(r.h['x-content-type-options'], 'nosniff'); assert.equal(r.h['cache-control'], 'no-store'); };
  let r = await get('v3/page.html'); assert.deepEqual([r.code, r.t, r.h['content-type']], [200, 'as shown', 'text/html; charset=utf-8']); hd(r);
  r = await get('v3/style.css'); assert.deepEqual([r.code, r.t], [200, 'live css']); hd(r); // not listed: the live file, for a page's relative links
  assert.equal((await get('v3%2Fpage.html')).t, 'as shown'); assert.equal((await get('v3\\page.html')).t, 'as shown');
  for (const [u, c] of [['..%2fsecret.txt', 403], ['v3/..%2f..%2fsecret.txt', 403], ['.git/config', 403], ['%zz', 400], ['v3/nope.css', 404]]) { r = await get(u); assert.equal(r.code, c, u); hd(r); assert.ok(JSON.parse(r.t).error, u); }
  r = await get('v3/page.html', null); assert.equal(r.code, 404); hd(r); // the item is gone from the feed
  fs.rmSync(path.join(root, 'v3', 'page.html')); r = await get('v3/page.html'); assert.deepEqual([r.code, r.t], [200, 'as shown']); // removed live, still there as shown
});
test('held: what the Boss may not merge yet, replayed from live run 5 (W6)', () => {
  const wk = (n, title, files, from = 'timer') => ({ n, from, to: 'boss', kind: 'work', work: { id: 'w' + n, title, files: files.map(path => ({ path })) } }), you = n => ({ n, from: 'you', to: 'timer', text: 'answer' });
  const s1 = wk(144, 'Stage 1', ['tea-timer.html']), s2 = wk(179, 'Stage 2', ['mockups/look-a.html', 'mockups/look-b.html']), changed = ['ROADMAP.md', 'tea-timer.html', 'mockups/look-a.html', 'mockups/look-b.html'];
  // at the merge: Stage 1 signed off by a question card answer (no Work-pane state yet), Stage 2 shown and not answered; ROADMAP.md was never shown and passes
  assert.deepEqual(WK.held([s1, you(161), s2], {}, changed), [{ title: 'Stage 2', by: 'timer', files: ['mockups/look-a.html', 'mockups/look-b.html'] }]);
  // round 1 sent back, round 2 shown and not answered: still held; round 1 no longer counts
  const r2 = wk(200, 'Stage 2', ['mockups/look-a.html']), late = [s1, you(161), s2, you(188), r2];
  assert.deepEqual(WK.held(late, { w179: { state: 'fb' } }, ['mockups/look-a.html', 'mockups/look-b.html']), [{ title: 'Stage 2', by: 'timer', files: ['mockups/look-a.html'] }]);
  assert.deepEqual(WK.held(late, { w179: { state: 'fb' }, w200: { state: 'ok' } }, ['mockups/look-a.html', 'mockups/look-b.html']), []); // approved: all passes, the deleted look-b.html too
  assert.equal(WK.held([s1, you(161)], { w144: { state: 'fb' } }, changed).length, 1); // sent back never counts as answered, whatever You wrote later
  assert.deepEqual(WK.held([wk(1, 'A', ['Mock/A.html'])], {}, ['mock/a.html'], true)[0].files, ['Mock/A.html']); // Windows folds case
  assert.deepEqual(WK.held([wk(1, 'A', ['Mock/A.html'])], {}, ['mock/a.html'], false), []);
});
