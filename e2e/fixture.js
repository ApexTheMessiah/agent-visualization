// Shared fixture for the /next Playwright checks: a temp DATA_DIR, a fake desk session -> project "Demo" (a git repo) with boss, a design lead
// and two agents written through the real preview/write API, personal + project skills, a fake spawn (no claude CLI runs).
// work: true also makes the board worktree (a message to the Boss), puts real files in it (two HTML mockups sharing a CSS file and a PNG,
// a PNG, a .md, a .js, a .pdf, an extra html nobody shows) and seeds show_work / log_decision over /api/mcp as server/board.test.js does.
// node fixture.js --serve   serves it on :8799 (with work) for poking by hand.
const REPO = require('path').resolve(__dirname, '..');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), zlib = require('zlib'), { execFileSync } = require('child_process');
const put = (f, o) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, typeof o == 'string' || Buffer.isBuffer(o) ? o : JSON.stringify(o)); };
// a real PNG: w x h, colour by (x, y)
function png(w, h, px) {
  const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = b => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]), c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const raw = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y++) { raw[y * (w * 3 + 1)] = 0; for (let x = 0; x < w; x++) { const [r, g, b] = px(x, y); const o = y * (w * 3 + 1) + 1 + x * 3; raw[o] = r; raw[o + 1] = g; raw[o + 2] = b; } }
  const hd = Buffer.alloc(13); hd.writeUInt32BE(w, 0); hd.writeUInt32BE(h, 4); hd[8] = 8; hd[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', hd), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
async function start({ port = 0, work = false, fire = false, big = false, tpl = false, report = false, scout, gh } = {}) { // scout: a canned GitHub (server/scout.js); none: GitHub search is off
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'skui-')); process.env.DATA_DIR = tmp;
  const { makeServer } = require(REPO + '/server/board'), { proj } = require(REPO + '/server/projects');
  const P = { desk: path.join(tmp, 'desk'), config: path.join(tmp, 'config.json') }, file = path.join(tmp, 'board.json'), root = path.join(tmp, 'projects');
  fs.mkdirSync(root); put(P.config, { lastKnownAccountUuid: 'acct' });
  const DIR = path.join(tmp, 'Demo'); fs.mkdirSync(DIR);
  put(path.join(P.desk, 'acct', 'ws', 'local_d.json'), { sessionId: 'local_d', folderPlace: 'x', cwd: DIR });
  const KEY = proj(DIR), git = (...a) => execFileSync('git', a, { cwd: DIR, stdio: 'pipe' });
  if (work) { put(path.join(DIR, 'README.md'), '# Demo\n'); git('init', '-q', '-b', 'main'); git('-c', 'user.email=a@b.c', '-c', 'user.name=t', 'add', '.'); git('-c', 'user.email=a@b.c', '-c', 'user.name=t', 'commit', '-qm', 'init'); }
  const skill = (d, n, desc) => put(path.join(d, n, 'SKILL.md'), `---\nname: ${n}\ndescription: ${desc}\n---\n\n# ${n}\n\nBody of ${n}.\n`);
  const SKD = path.join(tmp, 'skills');
  skill(SKD, 'grilling', 'Interview the user with numbered questions. Each has a recommended answer.');
  skill(SKD, 'verification-before-completion', 'Run the checks before saying it is done.');
  skill(SKD, 'frontend-design', 'Make pages that look designed. Type, colour and spacing.');
  skill(path.join(DIR, '.claude', 'skills'), 'house-style', 'Write in the house style of this project.');
  skill(path.join(DIR, '.claude', 'skills'), 'api-contracts', 'Keep the API contracts in sync with the server.');
  if (big) for (let i = 0; i < 55; i++) skill(SKD, `skill-${String(i).padStart(2, '0')}-${['review', 'tests', 'docs', 'perf', 'a11y'][i % 5]}`, `Helper skill number ${i}. It does one thing well.`); // ~60 columns
  const { EventEmitter } = require('events'), { PassThrough } = require('stream');
  const spawn = (cli, args, o) => { const p = new EventEmitter(); Object.assign(p, { args, o, stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough(), kill: () => setImmediate(() => p.emit('exit', null)) }); return p; };
  const server = makeServer({ P, file, root, web: path.join(REPO, 'web'), spawn, scout, skills: { skills: SKD, plugins: path.join(tmp, 'plugins.json') }, ...(gh && { gh }) }); // gh: a stand-in GitHub CLI for pull requests
  await new Promise(r => server.listen(port, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = (method, url, body) => new Promise((res, rej) => {
    const data = body && JSON.stringify(body), u = new URL(base + url);
    const rq = http.request({ host: u.hostname, port: u.port, method, path: u.pathname + u.search, headers: { host: u.host, ...(data && { 'content-type': 'application/json' }) } }, r => { let t = ''; r.on('data', c => t += c); r.on('end', () => { let j = {}; try { j = JSON.parse(t || '{}'); } catch { j = { raw: t }; } res({ code: r.statusCode, j, h: r.headers }); }); });
    rq.on('error', rej); rq.end(data);
  });
  const board = { cards: { you: 'you', boss: 'boss', design: 'lead', 'design-icons': 'agent', 'design-copy': 'agent' }, parent: { boss: 'you', design: 'boss', 'design-icons': 'design', 'design-copy': 'design' }, pos: {} };
  const g = await call('GET', '/api/board?key=' + encodeURIComponent(KEY));
  const s = await call('POST', '/api/board', { key: KEY, board, base: JSON.stringify(g.j.board) }); if (s.code !== 200) throw new Error('board ' + JSON.stringify(s.j));
  const F = {
    boss: { description: 'The Boss: plans and hires.', model: 'opus', tools: ['Read', 'Grep'], skills: ['grilling', 'verification-before-completion', 'house-style'], instructions: 'Lead the project.' },
    design: { description: 'Design lead.', model: 'opus', tools: ['Read'], skills: ['frontend-design'], instructions: 'Lead design.' },
    'design-icons': { description: 'Draws icons.', model: 'sonnet', tools: ['Read', 'Write'], skills: [], instructions: 'Draw icons.' },
    'design-copy': { description: 'Writes copy.', model: 'sonnet', tools: ['Read', 'Write'], skills: ['house-style'], instructions: 'Write copy.' } };
  if (big) { // ~15 cards: two more leads with five agents each
    const bb = (await call('GET', '/api/board?key=' + encodeURIComponent(KEY))).j.board, nb = JSON.parse(JSON.stringify(bb));
    for (const l of ['web', 'qa']) { nb.cards[l] = 'lead'; nb.parent[l] = 'boss'; for (let i = 1; i <= 5; i++) { nb.cards[`${l}-a${i}`] = 'agent'; nb.parent[`${l}-a${i}`] = l; } }
    const r = await call('POST', '/api/board', { key: KEY, board: nb, base: JSON.stringify(bb) }); if (r.code !== 200) throw new Error('big board ' + JSON.stringify(r.j));
    for (const l of ['web', 'qa']) { F[l] = { description: l + ' lead.', model: 'opus', tools: ['Read'], skills: ['skill-00-review', 'skill-03-perf'], instructions: 'Lead.' }; for (let i = 1; i <= 5; i++) F[`${l}-a${i}`] = { description: 'Agent.', model: 'sonnet', tools: ['Read'], skills: [`skill-${String(i * 7).padStart(2, '0')}-${['review', 'tests', 'docs', 'perf', 'a11y'][(i * 7) % 5]}`], instructions: 'Work.' }; }
  }
  for (const [id, fields] of Object.entries(F)) {
    const p = await call('POST', '/api/agent/preview', { key: KEY, id, fields }); if (p.code !== 200) throw new Error(id + ' preview ' + JSON.stringify(p.j));
    const w = await call('POST', '/api/agent/write', { key: KEY, id, fields, hash: p.j.hash, after: p.j.after }); if (w.code !== 200) throw new Error(id + ' write ' + JSON.stringify(w.j));
  }
  // edit board.json in place (the server reads it on every request): used to seed what only real sessions would make, like skuse
  const edit = fn => { const d = JSON.parse(fs.readFileSync(file, 'utf8')); fn(d); fs.writeFileSync(file, JSON.stringify(d)); };
  const out = { tmp, base, KEY, DIR, call, server, edit, file, agentFile: id => path.join(DIR, '.claude', 'agents', id + '.md'), close: () => { server.close(); fs.rmSync(tmp, { recursive: true, force: true }); } };
  if (fire) { // design proposes letting design-icons go (no new members): the review deletes its file, History brings it back
    const r = await call('POST', '/api/mcp', { key: KEY, card: 'design', tool: 'propose_team', args: { members: [], let_go: [{ name: 'design-icons', why: 'The icons are done and nothing else needs it.' }], note: 'Smaller team for the next phase.' } });
    if (r.code !== 200) throw new Error('let_go ' + JSON.stringify(r.j));
  }
  if (tpl) { // two templates saved from Demo (its design lead's team, the Boss's team), and a second project, Shop2, with only a Boss to apply one to
    for (const [card, name] of [['design', 'Design team'], ['boss', 'Core']]) { const r = await call('POST', '/api/template', { key: KEY, card, name }); if (r.code !== 200) throw new Error('template ' + JSON.stringify(r.j)); }
    const D3 = path.join(tmp, 'Shop2'); fs.mkdirSync(D3); put(path.join(P.desk, 'acct', 'ws', 'local_s2.json'), { sessionId: 'local_s2', folderPlace: 'x', cwd: D3 });
    const K3 = proj(D3), g3 = await call('GET', '/api/board?key=' + encodeURIComponent(K3));
    await call('POST', '/api/board', { key: K3, board: { cards: { you: 'you', boss: 'boss' }, parent: { boss: 'you' }, pos: {} }, base: JSON.stringify(g3.j.board) });
    out.K3 = K3; out.D3 = D3;
  }
  if (!work) return out;
  const sd = await call('POST', '/api/session/send', { key: KEY, id: 'boss', text: 'hi' }); if (sd.code !== 200) throw new Error('send ' + JSON.stringify(sd.j));
  const WT = JSON.parse(fs.readFileSync(file, 'utf8')).wt?.[KEY]?.dir; if (!WT) throw new Error('no worktree made');
  const css = 'body{margin:0;font:16px system-ui;color:#222}header{display:flex;align-items:center;gap:12px;padding:16px 24px;background:#1f3b73;color:#fff}header img{width:40px;height:40px;border-radius:8px}main{padding:32px 24px}h1{font-size:40px;margin:0 0 12px}.cta{display:inline-block;margin-top:16px;padding:12px 20px;border-radius:8px;background:#e07a3f;color:#fff}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:16px;margin-top:24px}.grid div{height:120px;border-radius:12px;background:#dfe7f5}';
  const probe = `<script>fetch('/api/projects').then(r => r.text()).then(t => { document.body.dataset.r = 'read:' + t.length; }, e => { document.body.dataset.r = 'blocked:' + e.name; });</script>`;
  put(path.join(WT, 'mock/a/style.css'), css);
  put(path.join(WT, 'mock/a/logo.png'), png(64, 64, (x, y) => [224, 122 + y, 63 + x]));
  put(path.join(WT, 'mock/a/home.html'), `<!doctype html><html><head><meta charset=utf-8><meta name=viewport content="width=device-width"><link rel=stylesheet href=style.css><title>Landing A</title></head><body><header><img src=logo.png alt=""><b>Kiwi</b></header><main><h1>Landing A: big hero</h1><p>One clear promise, one button.</p><span class=cta>Start free</span><div class=grid><div></div><div></div><div></div></div></main>${probe}</body></html>`);
  put(path.join(WT, 'mock/b/home.html'), `<!doctype html><html><head><meta charset=utf-8><meta name=viewport content="width=device-width"><link rel=stylesheet href=../a/style.css><style>header{background:#2e7d4f}h1{font-size:28px}</style><title>Landing B</title></head><body><header><img src=../a/logo.png alt=""><b>Kiwi</b></header><main><h1>Landing B: the product first</h1><div class=grid><div></div><div></div></div><p>Three features, then the price.</p><span class=cta>See plans</span></main></body></html>`);
  put(path.join(WT, 'mock/shot.png'), png(480, 300, (x, y) => [40 + (x >> 2), 90 + (y >> 2), 160]));
  put(path.join(WT, 'mock/extra.html'), '<!doctype html><title>Extra</title><body style="font:20px system-ui;background:#fde8d8;padding:24px"><h1>Pricing table draft</h1></body>');
  put(path.join(WT, 'docs/brief.md'), '# Brief\n\n- Who: small teams\n- Promise: set up in five minutes\n\n' + 'Long line. '.repeat(40) + '\n');
  put(path.join(WT, 'src/app.js'), "'use strict';\nexport function price(n) {\n  return n * 12; // per seat\n}\n");
  put(path.join(WT, 'docs/spec.pdf'), '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 200]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj 4 0 obj<</Length 44>>stream\nBT /F1 24 Tf 40 100 Td (Spec PDF) Tj ET\nendstream endobj 5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');
  const M = async (card, tool, args) => { const r = await call('POST', '/api/mcp', { key: KEY, card, tool, args }); if (r.code !== 200) throw new Error(tool + ' ' + JSON.stringify(r.j)); return r.j; };
  await M('design', 'show_work', { title: 'Brief and pricing code', files: ['docs/brief.md', 'src/app.js', 'docs/spec.pdf'], note: 'Copy and the price function, checked against the brief.' });
  await M('boss', 'log_decision', { what: 'Kiwi as the working name', why: 'Short, and the domain is free.' });
  await M('boss', 'show_work', { title: 'Landing page', files: ['mock/a/home.html', 'mock/b/home.html', 'mock/shot.png'], note: 'Two takes on the landing page and a screenshot of the current one. Which direction?' });
  await M('boss', 'log_decision', { what: 'Orange for the call to action', why: 'It is the only warm colour in the palette, so it stands out.' });
  // a second project (no git, so its team works in the folder itself) whose Boss shows You one page: Needs you lists it across projects
  const D2 = path.join(tmp, 'Shop'); fs.mkdirSync(D2); put(path.join(P.desk, 'acct', 'ws', 'local_s.json'), { sessionId: 'local_s', folderPlace: 'x', cwd: D2 });
  const K2 = proj(D2), g2 = await call('GET', '/api/board?key=' + encodeURIComponent(K2));
  await call('POST', '/api/board', { key: K2, board: { cards: { you: 'you', boss: 'boss' }, parent: { boss: 'you' }, pos: {} }, base: JSON.stringify(g2.j.board) });
  put(path.join(D2, 'shop.html'), '<!doctype html><title>Shop</title><body style="font:20px system-ui;padding:24px;background:#eef6ee"><h1>Shop front</h1></body>');
  const s2 = await call('POST', '/api/mcp', { key: K2, card: 'boss', tool: 'show_work', args: { title: 'Shop front', files: ['shop.html'] } }); if (s2.code !== 200) throw new Error('shop ' + JSON.stringify(s2.j));
  if (report) { // a run report: stop the Boss's session (a fake one never ends its turn, and a merge waits for it), seed what only real
    // result lines and proposals would record (tokens per manager, skills loaded, a hire and a let-go) by editing board.json, then merge
    await call('POST', '/api/session/stop', { key: KEY, id: 'boss' });
    edit(d => { d.run = { [KEY]: { t0: Date.now() - 36e5, cards: { boss: { tok: 412345, cost: 3.1, turns: 7 }, design: { tok: 98000, cost: 0.74, turns: 3 } }, skills: { 'design-copy': { 'house-style': 2 } },
      props: [{ t: Date.now() - 18e5, by: 'design', hires: ['design-copy'], changes: [], fires: [], self: false }, { t: Date.now() - 9e5, by: 'boss', tpl: 'Core', hires: [], changes: ['design'], fires: ['design-icons'], self: false }] } }; });
    const mg = await call('POST', '/api/merge', { key: KEY, summary: 'Landing page and pricing' }); if (mg.code !== 200) throw new Error('merge ' + JSON.stringify(mg.j));
  }
  return { ...out, WT, M, K2 };
}
module.exports = { start, png };
if (require.main === module && process.argv.includes('--serve')) start({ port: 8799, work: !process.argv.includes('--fire'), fire: process.argv.includes('--fire') }).then(f => console.log('serving', f.base + '/next', 'data', f.tmp, 'worktree', f.WT), e => { console.error(e); process.exit(1); });
