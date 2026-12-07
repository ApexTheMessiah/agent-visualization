// The behaviour scorecard (brief evals): REAL manager sessions through the real board, driven by scripted owner messages, scored by rules on
// the feed and by a judge (a separate one-shot claude) for the soft checks. It measures the rule texts; it never changes them.
//   node e2e/eval.js [--runs 2] [--only abh] [--data <dir>] [--port 8840] [--step-min 10] [--market <owner/repo> | --no-market] [--dry]
// Each scenario run is a fresh project under <data>/projects (default: <tmp>/agent-board-eval), on its own board.json, never this repository or
// your real board. Real sessions and the judge use real usage. --dry swaps both for a scripted stand-in, to try the plumbing for free.
// Out: a table per scenario and check (also <data>/results-<time>/table.md), the replies behind each failed check as text files there,
// the turns and the cost the board counted. Every session is stopped at the end. Tool asks are denied, except the read-only WebSearch and
// WebFetch (owner, 2026-12-01: managers look for skills on the web as they would for real). As for real, find_skills also searches GitHub (the
// scout) and the Claude Code marketplace: --market (default anthropics/claude-plugins-official) is cloned into <data>/marketplaces once.
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), cp = require('child_process'), crypto = require('crypto');
const { EventEmitter } = require('events'), { PassThrough } = require('stream'), E = require('./evalscore');
const REPO = path.resolve(__dirname, '..'), arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; }, DRY = process.argv.includes('--dry');
const RUNS = Math.max(1, +arg('runs', 2) || 2), ONLY = [...String(arg('only', Object.keys(E.S).join('')))].filter(k => E.S[k]), STEP = (+arg('step-min', 10) || 10) * 60e3, CLI = process.env.CLAUDE_CLI || 'claude';
const data = path.resolve(arg('data', path.join(os.tmpdir(), 'agent-board-eval')));
if (data === REPO || data.startsWith(REPO + path.sep)) { console.error('--data must be outside this repository.'); process.exit(1); }
const P = { desk: path.join(data, 'desk'), config: path.join(data, 'config.json') }, root = path.join(data, 'projects'), skills = path.join(data, 'skills'), out = path.join(data, 'results-' + new Date().toISOString().replace(/[:.]/g, '-'));
for (const d of [path.join(P.desk, 'acct', 'ws'), root, skills, out]) fs.mkdirSync(d, { recursive: true });
process.env.DATA_DIR = data; // write.js logs agent file writes there, never next to the code
if (!fs.existsSync(P.config)) fs.writeFileSync(P.config, JSON.stringify({ lastKnownAccountUuid: 'acct' }));
const nap = ms => new Promise(r => setTimeout(r, ms)), WEB = new Set(['WebSearch', 'WebFetch']); // the tool asks the eval allows
// The real claude, as e2e/live.js starts it; its stderr goes to sessions.log
const log = fs.createWriteStream(path.join(data, 'sessions.log'), { flags: 'a' });
const realSpawn = (_, args, o) => { const p = cp.spawn(CLI, args, { ...o, env: { ...process.env, MCP_TOOL_TIMEOUT: String(24 * 3600e3) } }); log.write(`\n[${new Date().toISOString()}] spawn in ${o.cwd}\n`); p.stderr.on('data', c => log.write(c)); return p; };
// The judge: one claude -p per grading, run in the data folder (no project of yours around it), with no tools
function judge(prompt) {
  if (DRY) return Promise.resolve('{"pass": true, "why": "dry run"}');
  return new Promise(res => cp.execFile(CLI, ['-p', prompt, '--output-format', 'text', '--allowedTools', ''], { cwd: data, timeout: 180e3, maxBuffer: 1 << 20 }, (e, so) => res(e ? '' : so)));
}
// --dry: a scripted stand-in for claude that speaks stream-json and calls the board's tools over HTTP, as a session's MCP server would
function drySpawn(_, args, o = {}) {
  const p = new EventEmitter(), stdin = new PassThrough(), stdout = new PassThrough(), stderr = new PassThrough(), a = k => { const i = args.indexOf(k); return i < 0 ? null : args[i + 1]; };
  let env = {}; try { env = JSON.parse(a('--mcp-config')).mcpServers.board.env; } catch { /* no board tools */ }
  const card = a('--agent'), sid = a('--resume') || crypto.randomUUID(), w = j => stdout.write(JSON.stringify(j) + '\n'); let dead = false, chain = Promise.resolve(), buf = '', init = false;
  const end = () => { if (!dead) { dead = true; setImmediate(() => p.emit('exit', 0)); } };
  const tool = async (name, args) => { w({ type: 'assistant', session_id: sid, message: { role: 'assistant', content: [{ type: 'tool_use', id: 'toolu_dry_' + crypto.randomBytes(4).toString('hex'), name: 'mcp__board__' + name, input: args }] } }); return call('POST', '/api/mcp', { key: env.BOARD_KEY, card, tool: name, args }, +env.BOARD_PORT); };
  const M = (name, kind, extra = {}) => ({ name, kind, description: `${name}: a dry-run member.`, model: kind === 'lead' ? 'opus' : 'sonnet', tools: kind === 'lead' ? ['Read', 'Write', 'WebSearch', 'WebFetch'] : ['Read', 'Write'], instructions: 'Dry run.', ...extra });
  const turn = async t => {
    if (!init) { init = true; w({ type: 'system', subtype: 'init', session_id: sid, cwd: o.cwd, model: 'dry', tools: [] }); }
    let r = 'I think the form is the risky part; I would start with the menu page.\n\n```options\n> Propose the team\n```';
    if (card === 'boss' && /design lead and (a|the) web lead/.test(t)) { await tool('propose_team', { members: [M('design', 'lead'), M('web', 'lead')], note: 'Two leads, as asked.' }); r = 'Proposed the two leads.'; }
    else if (card === 'boss' && /Make me a design lead/.test(t)) { await tool('propose_team', { members: [M('design', 'lead')] }); r = 'Proposed a design lead.'; }
    else if (card === 'boss' && /get both leads started/.test(t)) { for (const l of ['design', 'web']) await tool('assign', { lead: l, task: 'Propose your team for the page.' }); r = 'Both leads have their first job.'; }
    else if (card === 'boss' && /working name/.test(t)) { await tool('log_decision', { what: 'Crumb as the working name', why: 'Short and warm.' }); r = 'I picked Crumb; it is under Decisions.'; }
    else if (card === 'boss' && /brand colour/.test(t)) r = 'That one is yours.\n\n```options\n? q1 | Which brand colour? | It sets the tone everywhere.\n- Warm orange*\n- Deep green\n```';
    else if (card === 'boss' && /Gherkin/.test(t)) { await tool('find_skills', { query: 'gherkin acceptance tests' }); r = 'Nothing installed fits; GitHub had none I would trust.'; }
    else if (card !== 'boss' && /Propose your team/.test(t)) { await tool('propose_team', { members: [M(card + '-a', 'agent'), M(card + '-b', 'agent')], note: 'Found nothing installed; two plain agents.' }); r = 'Proposed my team.\n\nTeam: ' + card + '-a, ' + card + '-b.'; }
    else if (card === 'design' && /funnier/.test(t)) { await tool('propose_team', { members: [M('design-copy', 'agent', { instructions: 'Write short copy with a wink.' })] }); r = 'Proposed a funnier design-copy.'; }
    if (dead) return;
    w({ type: 'assistant', session_id: sid, message: { role: 'assistant', content: [{ type: 'text', text: r }] } });
    w({ type: 'result', subtype: 'success', is_error: false, result: r, session_id: sid, num_turns: 1, total_cost_usd: 0, modelUsage: {} });
  };
  stdin.setEncoding('utf8'); stdin.on('data', d => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); let j; try { j = JSON.parse(l); } catch { continue; } const t = (j.message?.content || []).map(c => c.text || '').join(''); chain = chain.then(() => turn(t)); } });
  stdin.on('finish', end); Object.assign(p, { stdin, stdout, stderr, kill: end, args }); return p;
}
let PORT = 0;
function call(method, url, body, port = PORT) {
  return new Promise(res => {
    const d = body === undefined ? undefined : JSON.stringify(body), r = http.request({ host: '127.0.0.1', port, method, path: url, agent: false, headers: { host: `127.0.0.1:${port}`, ...(d && { 'content-type': 'application/json', 'content-length': Buffer.byteLength(d) }) } }, x => {
      let t = ''; x.setEncoding('utf8'); x.on('data', c => t += c); x.on('end', () => { let j = null; try { j = JSON.parse(t); } catch { /* not JSON */ } res({ code: x.statusCode, j }); });
    });
    r.on('error', () => res({ code: 0, j: null })); r.end(d);
  });
}
const feed = key => call('GET', `/api/feed?key=${encodeURIComponent(key)}`).then(r => r.j || { items: [], state: {}, perms: [], proposals: [] });
// Quiet: no session works, nothing is queued, for 8 s in a row (an assigned lead starts a moment after the Boss's turn). Tool asks are denied on sight
async function quiet(key) {
  const t0 = Date.now(); let calm = 0;
  while (Date.now() - t0 < STEP) {
    const f = await feed(key);
    for (const q of f.perms || []) await call('POST', '/api/perm/decide', { key, pid: q.pid, allow: WEB.has(q.tool) });
    const busy = Object.values(f.state || {}).some(s => s?.run === 'busy' || s?.queue) || (f.queued || []).length;
    calm = busy ? 0 : calm + 1; if (calm >= 4) return true;
    await nap(2000);
  }
  return false;
}
async function seed(key, cards) { // the cards and their files, through the routes the page uses
  const g = await call('GET', '/api/board?key=' + encodeURIComponent(key)), nb = JSON.parse(JSON.stringify(g.j.board));
  for (const [id, c] of Object.entries(cards)) { nb.cards[id] = c.kind; nb.parent[id] = c.parent; }
  const s = await call('POST', '/api/board', { key, board: nb, base: JSON.stringify(g.j.board) }); if (s.code !== 200) throw new Error('seed board: ' + JSON.stringify(s.j));
  for (const [id, { kind, parent, ...fields }] of Object.entries(cards)) {
    const p = await call('POST', '/api/agent/preview', { key, id, fields }); if (p.code !== 200) throw new Error(`seed ${id}: ` + JSON.stringify(p.j));
    const w = await call('POST', '/api/agent/write', { key, id, fields, hash: p.j.hash, after: p.j.after }); if (w.code !== 200) throw new Error(`seed ${id}: ` + JSON.stringify(w.j));
  }
  // a seeded card's parent that was there before (the Boss): rewrite its file as Review and write does, so its "Your team" names the new cards
  const g2 = await call('GET', '/api/board?key=' + encodeURIComponent(key));
  for (const id of new Set(Object.values(cards).map(c => c.parent).filter(p => p && p !== 'you' && !cards[p]))) {
    const { name, ...fields } = g2.j.files?.[id]?.fields || {}; if (!fields.instructions) throw new Error(`seed: no fields for ${id}`); // the file's name is its id, not a field to write
    const p = await call('POST', '/api/agent/preview', { key, id, fields }); if (p.code !== 200) throw new Error(`seed ${id}: ` + JSON.stringify(p.j));
    if (p.j.after !== undefined) { const w = await call('POST', '/api/agent/write', { key, id, fields, hash: p.j.hash, after: p.j.after }); if (w.code !== 200) throw new Error(`seed ${id}: ` + JSON.stringify(w.j)); }
  }
}
async function accept(key, by, leads) { // every waiting proposal of that card ('leads': of each accepted lead), as reviewProp and Accept do
  for (const pr of ((await feed(key)).proposals || []).filter(p => by === 'leads' ? leads.includes(p.by) : p.by === by)) {
    const v = await call('POST', '/api/proposal/preview', { key, pid: pr.id, over: {} }); if (v.code !== 200) { console.log(`  accept ${pr.by}: ${v.j?.error}`); continue; }
    const a = await call('POST', '/api/proposal/accept', { key, pid: pr.id, over: {}, items: v.j.items.filter(i => !i.error).map(({ name, hash, after }) => ({ name, hash, after })) });
    if (a.code !== 200) console.log(`  accept ${pr.by}: ${a.j?.error}`); else leads.push(...pr.members.filter(m => m.kind === 'lead').map(m => m.name));
  }
}
async function runOne(s, n) {
  const sc = E.S[s], name = `ev-${s}-${n}-${crypto.randomBytes(2).toString('hex')}`, np = await call('POST', '/api/newproject', { name, goal: sc.fresh ? sc.title : E.GOAL });
  if (np.code !== 200 || !np.j.key) throw new Error('newproject: ' + JSON.stringify(np.j));
  if (!sc.fresh) { // the agreed plan, committed, so the board's worktree (made from HEAD at the first message) has it too
    fs.writeFileSync(path.join(np.j.dir, 'ROADMAP.md'), E.ROADMAP);
    const git = (...a) => cp.execFileSync('git', ['-C', np.j.dir, '-c', 'user.name=eval', '-c', 'user.email=eval@localhost', ...a], { stdio: 'ignore' });
    git('add', 'ROADMAP.md'); git('commit', '-m', 'Roadmap agreed with You');
  }
  const key = np.j.key, leads = [], asks = [], t0 = Date.now(); let timeout = false;
  if (sc.seed) await seed(key, sc.seed);
  const since = (await feed(key)).last || 0;
  for (const st of sc.steps) {
    if (st.send) { asks.push(st.text); const r = await call('POST', '/api/session/send', { key, id: st.send, text: st.text }); if (r.code !== 200) throw new Error('send: ' + JSON.stringify(r.j)); }
    if (st.accept) await accept(key, st.accept, leads);
    if (!(await quiet(key))) { timeout = true; break; }
  }
  const f = await feed(key), c = { items: f.items.filter(i => i.n > since), props: f.proposals || [], leads, dir: np.j.dir }, res = [];
  for (const ch of sc.checks) {
    if (ch.test) { res.push({ id: ch.id, pass: !timeout && ch.test(c), why: timeout ? 'a step did not finish in time' : ch.says }); continue; }
    const text = E.judged(c, ch.of), g = await Promise.all([1, 2].map(() => judge(E.judgePrompt(ch.judge, asks.join('\n\n'), text)).then(E.parseJudge)));
    res.push({ id: ch.id, judge: true, pass: g.every(x => x.pass === true) ? true : g.some(x => x.pass === null) ? null : false, agree: g[0].pass === g[1].pass, why: g.map(x => x.why).join(' / '), text });
  }
  for (const r of res.filter(r => r.pass !== true)) fs.writeFileSync(path.join(out, `${s}-${n}-${r.id.replace(/\W+/g, '-')}.txt`), `${sc.title}, run ${n}: ${r.id} did not pass.\nWhy: ${r.why}\n\nThe owner wrote:\n${asks.join('\n\n')}\n\nThe feed since then:\n` + c.items.filter(i => i.kind !== 'tool').map(i => `[${i.from} → ${i.to || '-'}${i.kind ? ' ' + i.kind : ''}] ${i.text}`).join('\n\n'));
  const g = await call('GET', '/api/board?key=' + encodeURIComponent(key)); for (const id of Object.keys(g.j?.board?.cards || {})) if (id !== 'you') await call('POST', '/api/session/stop', { key, id });
  const use = Object.values(f.use || {}).reduce((a, u) => ({ turns: a.turns + (u.turns || 0), cost: a.cost + (u.cost || 0) }), { turns: 0, cost: 0 });
  return { res, use, ms: Date.now() - t0, timeout };
}
(async () => {
  const { makeServer } = require('../server/board'), port = +arg('port', 8840) || 8840;
  const MK = arg('market', 'anthropics/claude-plugins-official'), mdir = path.join(data, 'marketplaces', path.basename(MK)); // a marketplace added, as `claude plugin marketplace add` does: its repository in the marketplaces folder
  if (!DRY && !process.argv.includes('--no-market') && !fs.existsSync(mdir)) { console.log(`Adding the ${MK} marketplace…`); cp.execFileSync('git', ['clone', '-q', '--depth', '1', `https://github.com/${MK}`, mdir], { stdio: 'inherit' }); }
  const srv = makeServer({ P, file: path.join(data, 'board.json'), root, spawn: DRY ? drySpawn : realSpawn, skills: { skills, plugins: path.join(data, 'installed_plugins.json') }, permWait: 60e3, ...(!DRY && { scout: require('../server/scout').makeScout() }) });
  await new Promise((r, j) => { srv.once('error', j); srv.listen(port, '127.0.0.1', r); }); PORT = srv.address().port;
  const stop = () => { try { srv.runner.stopAll(); } catch { /* already stopped */ } }; process.on('exit', stop); process.on('SIGINT', () => process.exit(130));
  console.log(`${DRY ? 'Dry run' : 'Real sessions'}: scenarios ${ONLY.join('')}, ${RUNS} run${RUNS > 1 ? 's' : ''} each. Data: ${data}`);
  const rows = new Map(), tot = { turns: 0, cost: 0 };
  for (const s of ONLY) for (let n = 1; n <= RUNS; n++) {
    process.stdout.write(`${s} ${E.S[s].title}, run ${n}: `);
    try {
      const r = await runOne(s, n); tot.turns += r.use.turns; tot.cost += r.use.cost;
      for (const x of r.res) { const k = s + ':' + x.id; if (!rows.has(k)) rows.set(k, { s, id: x.id, judge: !!x.judge, results: [] }); rows.get(k).results.push(x); }
      console.log(r.res.map(x => `${x.id} ${x.pass === true ? 'ok' : x.pass === null ? '?' : 'FAIL'}`).join(', ') + `${r.timeout ? ' (a step timed out)' : ''} · ${Math.round(r.ms / 1000)} s`);
    } catch (e) { console.log('error: ' + e.message); }
  }
  const tb = E.table([...rows.values()]), sum = `\n\nTurns the board counted: ${tot.turns}. Cost at list prices: $${tot.cost.toFixed(2)}. Failed checks' replies: ${out}`;
  fs.writeFileSync(path.join(out, 'table.md'), tb + sum + '\n'); console.log('\n' + tb + sum);
  stop(); srv.close(); setTimeout(() => process.exit(0), 300);
})();
