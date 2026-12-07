// Run: node --test server/backup.test.js
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bk-')); process.env.DATA_DIR = tmp; // the write log, before write.js loads
const { makeServer } = require('./board'), BK = require('./backup');
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const put = (f, t) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, typeof t == 'string' ? t : JSON.stringify(t)); };
const age = (f, ms) => { const d = new Date(ms); fs.utimesSync(f, d, d); };
const DAY = 864e5, T0 = new Date(2026, 10, 30, 14, 5).getTime(); // 2026-11-30 14:05 local
const board = n => ({ boards: Object.fromEntries(Array.from({ length: n }, (_, i) => ['p' + i, { cards: { you: 'you' }, parent: {}, pos: {} }])), kits: { k: { skills: ['a'], t: 1 } } });
// a server on its own folder: file is board.json there, backups/ beside it. clock: a box whose t is now
async function srv(name, clock = { t: T0 }) {
  const dir = path.join(tmp, name), file = path.join(dir, 'board.json'); fs.mkdirSync(dir, { recursive: true });
  const P = { desk: path.join(dir, 'desk'), config: path.join(dir, 'config.json') }, web = path.join(dir, 'web'); fs.mkdirSync(web, { recursive: true });
  const s = { dir, file, B: path.join(dir, 'backups'), clock, start: async () => {
    const server = s.server = makeServer({ P, file, root: dir, web, now: () => clock.t, spawn: () => { throw new Error('no sessions here'); }, skills: { skills: path.join(dir, 'skills'), plugins: path.join(dir, 'plugins.json') } });
    await new Promise(r => server.listen(0, '127.0.0.1', r)); s.port = server.address().port; return s; } };
  s.call = (method, url, body) => new Promise((res, rej) => {
    const data = body && JSON.stringify(body), rq = http.request({ host: '127.0.0.1', port: s.port, method, path: url, headers: { host: `127.0.0.1:${s.port}`, ...(data && { 'content-type': 'application/json' }) } }, r => { let t = ''; r.on('data', c => t += c); r.on('end', () => res({ code: r.statusCode, j: JSON.parse(t || '{}') })); });
    rq.on('error', rej); rq.end(data);
  });
  s.stop = () => new Promise(r => s.server.close(r));
  return s;
}
const files = d => fs.existsSync(d) ? fs.readdirSync(d).sort() : [];

test('a missing board.json is a first run: no notice, nothing kept aside; the first save makes the file, the next one today\'s backup', async () => {
  const s = await (await srv('first')).start();
  const r = await s.call('GET', '/api/projects'); assert.equal(r.code, 200); assert.equal(r.j.notice, undefined);
  assert.deepEqual(files(s.dir).filter(n => /corrupt|board/.test(n)), []);
  assert.deepEqual((await s.call('POST', '/api/kits', { name: 'one', skills: ['a'] })).code, 200);
  assert.ok(fs.existsSync(s.file)); assert.deepEqual(files(s.B), []);
  await s.call('POST', '/api/kits', { name: 'two', skills: ['b'] });
  assert.deepEqual(files(s.B), ['board-2026-11-30.json']); assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(path.join(s.B, 'board-2026-11-30.json'))).kits), ['one']); // the state before that day's first save
  await s.stop();
});

test('unreadable board.json at start: kept aside once, the newest backup that parses restored, the page told; never saved over', async () => {
  const s = await srv('corrupt'), bad = '{"boards":{"x":{"cards":', good = board(3);
  put(s.file, bad);
  put(path.join(s.B, 'board-2026-11-27.json'), board(1)); age(path.join(s.B, 'board-2026-11-27.json'), T0 - 3 * DAY);
  put(path.join(s.B, 'board-2026-11-28.json'), good); age(path.join(s.B, 'board-2026-11-28.json'), T0 - 2 * DAY);
  put(path.join(s.B, 'board-2026-11-29.json'), '{"half'); age(path.join(s.B, 'board-2026-11-29.json'), T0 - DAY); // newest, but it does not parse
  await s.start();
  const kept = files(s.dir).filter(n => n.startsWith('board.json.corrupt-'));
  assert.deepEqual(kept, ['board.json.corrupt-2026-11-30T14-05-00']); assert.equal(fs.readFileSync(path.join(s.dir, kept[0]), 'utf8'), bad);
  assert.deepEqual(JSON.parse(fs.readFileSync(s.file, 'utf8')), good);
  const n = (await s.call('GET', '/api/projects')).j.notice;
  assert.match(n.text, /^board\.json was unreadable; restored the backup from 2026-11-28 14:05\. The unreadable file is kept as board\.json\.corrupt-2026-11-30T14-05-00\.$/);
  assert.equal((await s.call('GET', '/api/kits')).j.kits[0].name, 'k'); // the restored state is what the board serves
  await s.call('POST', '/api/kits', { name: 'more', skills: ['b'] });
  assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(s.file, 'utf8')).boards), ['p0', 'p1', 'p2']); // a save builds on the restored state
  assert.equal(files(s.dir).filter(n => n.startsWith('board.json.corrupt-')).length, 1); // once
  assert.equal((await s.call('POST', '/api/backups/dismiss', {})).code, 200); assert.equal((await s.call('GET', '/api/projects')).j.notice, undefined);
  await s.stop();
});

test('unreadable board.json and no backup that parses: starts empty, still keeps the file aside and says so', async () => {
  const s = await srv('nobackup'); put(s.file, ''); put(path.join(s.B, 'board-2026-11-29.json'), 'null'); // empty: a sync cut it off
  await s.start();
  assert.equal(files(s.dir).filter(n => n.startsWith('board.json.corrupt-')).length, 1);
  assert.deepEqual(JSON.parse(fs.readFileSync(s.file, 'utf8')), {});
  assert.match((await s.call('GET', '/api/projects')).j.notice.text, /^board\.json was unreadable and no backup could be read, so the board started empty\. The unreadable file is kept as board\.json\.corrupt-/);
  await s.stop();
});

test('unreadable while running: the copy this run last read takes its place, newer than any backup', async () => {
  const s = await srv('runtime'); put(s.file, board(2)); await s.start();
  await s.call('POST', '/api/kits', { name: 'fresh', skills: ['a'] }); // newer than today's backup, which was made at start
  fs.writeFileSync(s.file, '{"boards":'); s.clock.t += 6e4;
  const r = await s.call('GET', '/api/kits'); assert.deepEqual(r.j.kits.map(k => k.name), ['fresh', 'k']);
  assert.match((await s.call('GET', '/api/projects')).j.notice.text, /restored the copy the board read at 2026-11-30 14:05\./);
  assert.ok(JSON.parse(fs.readFileSync(s.file, 'utf8')).kits.fresh);
  await s.stop();
});

test('daily backups: at start and on the first save of a day, atomic, the newest 14 kept; pre-restore copies are not counted', async () => {
  const s = await srv('rotate'); put(s.file, board(1));
  for (let i = 1; i <= 20; i++) put(path.join(s.B, `board-${new Date(T0 - i * DAY).toLocaleDateString('sv')}.json`), board(1));
  put(path.join(s.B, 'board-pre-restore-2026-01-01T10-00-00.json'), board(1)); put(path.join(s.B, 'notes.txt'), 'mine');
  await s.start();
  let d = files(s.B).filter(n => /^board-\d/.test(n));
  assert.equal(d.length, 14); assert.equal(d.at(-1), 'board-2026-11-30.json'); assert.equal(d[0], 'board-2026-11-17.json');
  assert.ok(files(s.B).includes('board-pre-restore-2026-01-01T10-00-00.json') && files(s.B).includes('notes.txt')); // other names are left alone
  assert.ok(!files(s.B).some(n => n.endsWith('.tmp')));
  await s.call('POST', '/api/kits', { name: 'a', skills: ['a'] }); assert.equal(files(s.B).filter(n => /^board-\d/.test(n)).length, 14); // same day: nothing new
  s.clock.t += DAY; await s.call('POST', '/api/kits', { name: 'b', skills: ['b'] });
  d = files(s.B).filter(n => /^board-\d/.test(n)); assert.equal(d.length, 14); assert.equal(d.at(-1), 'board-2026-12-01.json'); assert.equal(d[0], 'board-2026-11-18.json');
  assert.ok(JSON.parse(fs.readFileSync(path.join(s.B, 'board-2026-12-01.json'))).kits.a && !JSON.parse(fs.readFileSync(path.join(s.B, 'board-2026-12-01.json'))).kits.b); // the state the day started with
  await s.stop();
});

test('GET /api/backups: newest first with time, size and project count; one that does not parse is marked, its count left out, not 0', async () => {
  const s = await srv('listing'); put(s.file, board(1));
  put(path.join(s.B, 'board-2026-11-28.json'), board(4)); age(path.join(s.B, 'board-2026-11-28.json'), T0 - 2 * DAY);
  put(path.join(s.B, 'board-2026-11-29.json'), '{'); age(path.join(s.B, 'board-2026-11-29.json'), T0 - DAY);
  await s.start(); age(path.join(s.B, 'board-2026-11-30.json'), T0);
  const l = (await s.call('GET', '/api/backups')).j.items;
  assert.deepEqual(l.map(i => [i.name, i.projects, i.kind, !!i.bad]), [['board-2026-11-30.json', 1, 'daily', false], ['board-2026-11-29.json', null, 'daily', true], ['board-2026-11-28.json', 4, 'daily', false]]);
  assert.equal(l[2].size, fs.statSync(path.join(s.B, 'board-2026-11-28.json')).size); assert.equal(l[2].t, T0 - 2 * DAY);
  await s.stop();
});

test('restore: only a listed name that parses; the current board kept as a pre-restore backup first, every session stopped, then the swap', async () => {
  const s = await srv('restore'), now = board(2); put(s.file, now); put(path.join(s.B, 'board-2026-11-20.json'), board(5)); put(path.join(s.B, 'board-2026-11-21.json'), '[1]');
  await s.start(); const stops = []; s.server.runner.stopAll = (k, why) => stops.push([k, why]);
  for (const name of ['../board.json', 'board.json', 'backups/board-2026-11-20.json', '..\\board-2026-11-20.json', 'board-2026-11-19.json', 'BOARD-2026-11-20.JSON', 'board-2026-11-20.json.tmp', '', 7, null, ['board-2026-11-20.json']])
    assert.equal((await s.call('POST', '/api/backups/restore', { name })).code, 404, String(name));
  const bad = await s.call('POST', '/api/backups/restore', { name: 'board-2026-11-21.json' }); assert.equal(bad.code, 409); assert.match(bad.j.error, /does not parse/);
  assert.deepEqual(stops, []); assert.deepEqual(JSON.parse(fs.readFileSync(s.file, 'utf8')), now); // refused: nothing stopped, nothing changed
  const r = await s.call('POST', '/api/backups/restore', { name: 'board-2026-11-20.json' });
  assert.equal(r.code, 200); assert.equal(r.j.pre, 'board-pre-restore-2026-11-30T14-05-00.json');
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(s.B, r.j.pre), 'utf8')), now);
  assert.deepEqual(stops, [[null, 'Stopped: a backup of the board was restored.']]);
  assert.deepEqual(JSON.parse(fs.readFileSync(s.file, 'utf8')), board(5));
  assert.equal((await s.call('GET', '/api/backups')).j.items.find(i => i.name === r.j.pre).kind, 'pre');
  const n = (await s.call('GET', '/api/projects')).j.notice; assert.equal(n.kind, 'ok');
  assert.match(n.text, /^Restored the backup from \d{4}-\d{2}-\d{2} \d{2}:\d{2}; every session was stopped\. The board as it was is kept as board-pre-restore-2026-11-30T14-05-00\.json\.$/);
  const r2 = await s.call('POST', '/api/backups/restore', { name: r.j.pre }); // and back: the restored state is kept too, under a second name
  assert.equal(r2.j.pre, 'board-pre-restore-2026-11-30T14-05-00-2.json'); assert.deepEqual(JSON.parse(fs.readFileSync(s.file, 'utf8')), now);
  await s.stop();
});

test('backup names: only board-<date>.json and board-pre-restore-<time>.json are listed', () => {
  const dir = path.join(tmp, 'names'), B = path.join(dir, 'backups'), file = path.join(dir, 'board.json');
  for (const n of ['board-2026-11-30.json', 'board-pre-restore-2026-11-30T10-00-00.json', 'board-pre-restore-2026-11-30T10-00-00-3.json', 'board-2026-11-30.json.tmp', 'board-26-11-30.json', 'x.json', 'board-2026-11-30.jsonx']) put(path.join(B, n), board(1));
  fs.mkdirSync(path.join(B, 'board-2026-11-29.json')); // a folder with the name is not a backup
  assert.deepEqual(BK.list(file).map(i => i.name).sort(), ['board-2026-11-30.json', 'board-pre-restore-2026-11-30T10-00-00-3.json', 'board-pre-restore-2026-11-30T10-00-00.json']);
});
