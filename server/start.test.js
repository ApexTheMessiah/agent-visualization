// Run: node --test server/start.test.js. The app as start.cmd runs it (node server/board.js), on a free PORT, with every path it reads or
// writes in a temp folder: DATA_DIR (board.json, feeds, write log), APPDATA (Claude Desktop's session list), USERPROFILE/HOME (~/.claude). Never a real profile.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), net = require('net'), cp = require('child_process');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'st-')), proj = path.join(tmp, 'Demo Project');
const put = (f, o) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(o)); };
const free = () => new Promise(r => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
const get = (port, u) => new Promise((res, rej) => http.get({ host: '127.0.0.1', port, path: u, headers: { host: `127.0.0.1:${port}` } }, r => { let t = ''; r.on('data', c => t += c); r.on('end', () => res({ code: r.statusCode, t, h: r.headers })); }).on('error', rej));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }));

test('node server/board.js starts on PORT, serves /next and lists the projects from APPDATA, and stops', async t => {
  fs.mkdirSync(proj); put(path.join(tmp, 'Claude', 'config.json'), { lastKnownAccountUuid: 'acct' });
  put(path.join(tmp, 'Claude', 'claude-code-sessions', 'acct', 'ws', 'local_a.json'), { sessionId: 'local_a', folderPlace: 'x', cwd: proj });
  const port = await free(), env = { ...process.env, PORT: String(port), DATA_DIR: tmp, APPDATA: tmp, USERPROFILE: tmp, HOME: tmp };
  const kid = cp.spawn(process.execPath, [path.join(__dirname, 'board.js')], { env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true }); let err = '';
  t.after(() => kid.kill()); kid.stderr.on('data', c => err += c);
  await new Promise((r, j) => { let out = ''; kid.stdout.on('data', c => { out += c; if (out.includes(`http://127.0.0.1:${port}/`)) r(); }); kid.on('exit', c => j(new Error(`exited ${c}: ${err}`))); setTimeout(() => j(new Error('no start line in 10 s: ' + out + err)), 10e3); });
  const n = await get(port, '/next'); assert.equal(n.code, 200); assert.match(n.h['content-type'], /text\/html/); assert.match(n.t, /next\.js/);
  const p = await get(port, '/api/projects'); assert.equal(p.code, 200, p.t);
  assert.deepEqual(JSON.parse(p.t).projects.map(x => [x.name, x.dir, x.on]), [['Demo Project', proj, true]]);
  const gone = new Promise(r => kid.on('exit', r)); kid.kill(); await gone;
  assert.ok(!fs.existsSync(path.join(tmp, 'board.json'))); assert.equal(err, ''); // a GET never writes; nothing went to stderr
});
