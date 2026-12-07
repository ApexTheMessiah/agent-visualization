// Run: node --test server/demo.test.js. The demo's scripted run through makeServer and the demo spawn, over HTTP, as the page drives it:
// a question, a hire, round 1 and round 2 of shown work, a decision, a permission ask, a let-go and, after the merge, a run report.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const D = require('./demo').setup({ dir: fs.mkdtempSync(path.join(os.tmpdir(), 'demo-')), pace: 2 }); // sets DATA_DIR before write.js logs anything
const { makeServer } = require('./board'), L = require('../web/logic');
const server = makeServer({ ...D.opts, permDelay: 5 }), K = D.key;
let port; test.before(() => new Promise(r => server.listen(0, '127.0.0.1', () => { port = server.address().port; D.seed(server).then(r); })));
test.after(() => { server.close(); fs.rmSync(D.dir, { recursive: true, force: true }); });
const call = (method, url, body) => new Promise((res, rej) => {
  const data = body && JSON.stringify(body), rq = http.request({ host: '127.0.0.1', port, method, path: url, headers: { host: `127.0.0.1:${port}`, ...(data && { 'content-type': 'application/json' }) } }, r => { let t = ''; r.on('data', c => t += c); r.on('end', () => res({ code: r.statusCode, j: JSON.parse(t || '{}') })); });
  rq.on('error', rej); rq.end(data);
});
const feed = async () => (await call('GET', '/api/feed?key=' + encodeURIComponent(K))).j;
async function until(what, fn, ms = 15000) { // the script runs on timers: wait for the feed to show it
  const t0 = Date.now();
  for (;;) { const f = await feed(), v = fn(f); if (v) return v; if (Date.now() - t0 > ms) assert.fail('timed out waiting for ' + what + '\n' + f.items.slice(-8).map(i => `${i.from}>${i.to || ''} ${i.kind || ''}: ${i.text.slice(0, 120)}`).join('\n')); await new Promise(r => setTimeout(r, 30)); }
}
const idle = id => f => f.state[id]?.run !== 'busy' && !f.state[id]?.queue;
async function accept(pid) {
  const v = await call('POST', '/api/proposal/preview', { key: K, pid }); assert.equal(v.code, 200, JSON.stringify(v.j));
  const a = await call('POST', '/api/proposal/accept', { key: K, pid, items: v.j.items.filter(i => !i.error).map(({ name, hash, after }) => ({ name, hash, after })) }); assert.equal(a.code, 200, JSON.stringify(a.j));
}

test('the demo lists one project, says it is a demo, and seeds the team and the first lines through the real routes', async () => {
  const p = (await call('GET', '/api/projects')).j;
  assert.equal(p.demo, true); assert.deepEqual(p.projects.map(x => x.name), ['Kiwi shop']);
  const b = (await call('GET', '/api/board?key=' + encodeURIComponent(K))).j;
  assert.deepEqual(Object.keys(b.board.cards).sort(), ['boss', 'design', 'design-brand', 'design-illus', 'design-layout', 'web', 'web-a11y', 'web-html', 'you']);
  const sk = id => b.files[id].fields.skills.join();
  assert.equal(new Set(['design-brand', 'design-layout', 'design-illus'].map(sk)).size, 3, 'the three design agents have different skills');
  assert.ok(fs.readFileSync(path.join(D.dir, 'write-log.txt'), 'utf8').includes('design-illus'), 'agent files were written through the write route, logged in the demo folder');
  const f = await feed();
  assert.equal(f.items[0].from, 'board'); assert.match(f.items[0].text, /^This is the demo\..*Try first/);
  assert.deepEqual(L.options(f.items[1].text).next, ['Make a landing page for the Kiwi shop', 'Who is on the team and what can each one do?']);
  assert.ok((await call('GET', '/api/library?key=' + encodeURIComponent(K))).j.groups.flatMap(g => g.items).length >= 10, 'the Library has the demo skills');
  assert.equal((await call('POST', '/api/newproject', { name: 'x-shop', goal: 'A shop', gh: true })).code, 400, 'no GitHub repo from the demo');
});

test('the scripted run: question, hire, rounds 1 and 2, decision, permission ask, let-go, merge and its report', { timeout: 120000 }, async () => {
  assert.equal((await call('POST', '/api/session/send', { key: K, id: 'boss', text: 'Make a landing page for the Kiwi shop' })).code, 200);
  const q = await until('the question', f => L.asking(f.items, 'boss'));
  assert.equal(q.o.qs[0].id, 'Q1'); assert.equal(q.o.qs[0].a.find(a => a.rec).t, 'Fresh and playful');
  await until('the Boss idle', idle('boss'));
  await call('POST', '/api/session/send', { key: K, id: 'boss', text: 'Q1 (Which direction for the landing page?): Calm and premium' });
  const hire = await until('the hire', f => f.proposals.find(p => p.by === 'boss' && p.members[0]?.name === 'research'));
  assert.ok((await feed()).items.some(i => i.kind === 'prop' && /research/.test(i.text)));
  await until('the Boss idle', idle('boss')); await accept(hire.id);
  // the accept restarts the Boss with a handover; research runs, then the Design lead gets the task, runs its agents and shows round 1
  const w1 = await until('round 1', f => f.items.find(i => i.kind === 'work' && i.work.round === 1), 40000);
  assert.equal(w1.from, 'design'); assert.equal(w1.to, 'boss'); assert.equal(w1.work.files.length, 6);
  const f1 = await feed(), said = f1.items.map(i => `${i.from}>${i.to}: ${i.text}`).join('\n');
  assert.match(said, /boss>research: Look at three/); assert.match(said, /design>design-illus: Feedback on landing\/kiwi-mark\.svg/); // an Agent call, and a piece sent back
  assert.match(said, /design-illus>design: Redone/); assert.ok(f1.items.some(i => i.kind === 'tool' && i.from === 'design-layout' && /Write: landing\/a-hero\.html/.test(i.text)));
  const wt = JSON.parse(fs.readFileSync(D.opts.file, 'utf8')).wt[K].dir;
  assert.match(fs.readFileSync(path.join(wt, 'landing', 'kiwi-mark.svg'), 'utf8'), /ellipse/, 'the redone mark is on disk');
  assert.match(fs.readFileSync(path.join(wt, 'landing', 'c-story.html'), 'utf8'), /href="kiwi\.css"/, 'the pages share a relative stylesheet');
  assert.match(fs.readFileSync(path.join(wt, 'docs', 'research.md'), 'utf8'), /# Kiwi shop/);
  await until('the report to the Boss', f => f.items.some(i => i.from === 'boss' && i.to === 'you' && /round 1 in the Work pane/.test(i.text)), 20000);
  await until('everyone idle', f => idle('boss')(f) && idle('design')(f));
  const u = (await feed()).use; assert.ok(u.boss.tok > 20000 && u.boss.cost > 0 && u.design.cost > u.boss.cost / 4, 'plausible usage: ' + JSON.stringify(u));
  // feedback on round 1: round 2 comes back to You
  assert.equal((await call('POST', '/api/work', { key: K, id: w1.work.id, ok: false, text: 'Show the price up front.' })).code, 200);
  const w2 = await until('round 2', f => f.items.find(i => i.kind === 'work' && i.work.round === 2), 20000);
  assert.deepEqual(w2.work.files.map(f => f.path), ['landing/r2/a-hero.html', 'landing/r2/c-story.html', 'landing/kiwi-mark.svg']);
  await until('the lead answers You', f => f.items.some(i => i.from === 'design' && i.to === 'you' && /Round 2 is in the Work pane/.test(i.text) && L.options(i.text).next.length));
  await until('design idle', idle('design'));
  // approve round 2: the lead tells the Boss, which logs a decision and asks to run a command
  assert.equal((await call('POST', '/api/work', { key: K, id: w2.work.id, ok: true })).code, 200);
  const ask = await until('the permission ask', f => f.perms.find(q => q.card === 'boss'), 20000);
  assert.equal(ask.tool, 'Bash'); assert.match(ask.text, /rm landing\/b-catalog\.html/);
  assert.ok((await feed()).items.some(i => i.kind === 'dec' && /variant A/.test(i.dec.what)), 'a decision taken alone');
  assert.equal((await call('POST', '/api/perm/decide', { key: K, pid: ask.pid, allow: true })).code, 200);
  await until('the check', f => f.items.some(i => i.from === 'boss' && /passed: the basket script parses/.test(i.text)));
  const go = await until('the let-go', f => f.proposals.find(p => p.by === 'boss' && p.gone?.[0]?.name === 'research'));
  await until('the Boss idle', idle('boss')); await accept(go.id);
  assert.ok(!fs.existsSync(path.join(D.proj, '.claude', 'agents', 'research.md')), 'the let-go deleted its file');
  await until('the Boss offers the merge', f => f.items.some(i => i.from === 'boss' && i.to === 'you' && L.options(i.text).next.includes('Merge it into main')));
  await until('the Boss idle', idle('boss'));
  await call('POST', '/api/session/send', { key: K, id: 'boss', text: 'Merge it into main' });
  const rep = await until('the run report', f => f.items.find(i => i.kind === 'report'), 20000);
  const r = (await call('GET', `/api/report?key=${encodeURIComponent(K)}&id=${rep.report.id}`)).j.report;
  assert.ok(r.totals.files >= 9 && !fs.existsSync(path.join(D.proj, "landing", "b-catalog.html")) && r.totals.decisions === 1 && r.totals.hires === 1 && r.totals.fires === 1 && r.totals.work === 2 && r.totals.feedback === 1 && r.totals.approved === 1, JSON.stringify(r.totals));
  assert.ok(fs.existsSync(path.join(D.proj, 'landing', 'r2', 'a-hero.html')), 'merged into the demo project');
  await until('the Boss says it merged', f => f.items.some(i => i.from === 'boss' && /^Merged into main/.test(i.text)));
});

test('a message the script does not know gets an honest answer with next steps', async () => {
  await until('the Boss idle', idle('boss'));
  await call('POST', '/api/session/send', { key: K, id: 'web', text: 'Build me a rocket' });
  const a = await until('the Web lead answers', f => f.items.find(i => i.from === 'web' && i.to === 'you'));
  assert.match(a.text, /In this demo the script runs through the Boss and the Design lead/); assert.ok(L.options(a.text).next.length);
  await call('POST', '/api/session/send', { key: K, id: 'boss', text: 'Paint it purple' });
  const b = await until('the Boss answers', f => f.items.find(i => i.from === 'boss' && /can't act on "Paint it purple"/.test(i.text)));
  assert.ok(L.options(b.text).next.length);
});
