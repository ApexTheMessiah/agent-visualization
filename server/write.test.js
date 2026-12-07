// Run: node --test server/write.test.js   (temp folders only; the write log goes to a temp DATA_DIR).
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'write-')); process.env.DATA_DIR = tmp; // before write.js reads it
const W = require('./write');
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const KNOWN = ['ponytail:ponytail', 'mattpocock-skills:tdd', 'demo'];
const F = { name: 'builder-ana', description: 'Builds one task from a plan.', instructions: 'Build it.\nSmall.', tools: ['Read', 'Edit'], model: 'sonnet', skills: ['ponytail:ponytail', 'tdd'], color: 'blue', memory: 'project' };
const IN = { description: 'Builds one task.', instructions: 'Build it.', tools: ['Read', 'Edit'], model: 'sonnet' }; // what the page sends
const proj = () => fs.mkdtempSync(path.join(tmp, 'p-')), agents = d => path.join(d, '.claude', 'agents'), file = (d, n = 'builder-ana') => path.join(agents(d), n + '.md');
const put = (d, n, t) => { fs.mkdirSync(agents(d), { recursive: true }); fs.writeFileSync(file(d, n), t); };
// you -> boss -> design (lead) -> design-icons, design-ux; boss -> qa-check (agent); loose-one on the bench
const B = { cards: { you: 'you', boss: 'boss', design: 'lead', 'design-ux': 'agent', 'design-icons': 'agent', 'qa-check': 'agent', 'loose-one': 'agent' },
  parent: { boss: 'you', design: 'boss', 'design-ux': 'design', 'design-icons': 'design', 'qa-check': 'boss', 'loose-one': null }, pos: {} };

test('check: every refusal says what is wrong', () => {
  const no = (patch, re) => { const r = W.check({ ...F, ...patch }, KNOWN); assert.match(r.error ?? '', re, JSON.stringify(patch).slice(0, 60)); };
  for (const name of ['', 'A', 'a', '1abc', '-ab', 'Abc', 'a b', '../x', 'x/y', 'a'.repeat(41), 5]) no({ name }, /name/);
  no({ description: '' }, /description/); no({ description: 'say "hi"' }, /description/); no({ description: 'a\\b' }, /description/); no({ description: 'a\nb' }, /description/); no({ description: 'x'.repeat(301) }, /description/);
  no({ instructions: ' ' }, /instructions/); no({ instructions: 'x'.repeat(6001) }, /instructions/); no({ instructions: 'a\n' + W.MARK }, /marker/);
  for (const tools of [[], 'Read', ['Nope'], ['Read', 'Skill'], ['Read', 'Agent(x)'], undefined]) no({ tools }, /tools/);
  for (const model of ['gpt', undefined, 'Sonnet']) no({ model }, /model/);
  no({ skills: ['nope'] }, /skills/); no({ skills: ['ponytail:nope'] }, /skills/); no({ skills: Array.from({ length: 21 }, (_, i) => 'demo' + i) }, /skills/); no({ skills: 'demo' }, /skills/);
  no({ color: 'black' }, /color/); no({ memory: 'user' }, /memory/);
  for (const key of ['permissionMode', 'hooks', 'mcpServers']) no({ [key]: 'x' }, /not allowed/);
  assert.match(W.check(null).error, /object/);
  assert.ok(W.check({ ...F, description: 'x'.repeat(300), instructions: 'x'.repeat(6000), skills: [] }, KNOWN).fields); // exactly at the caps
  assert.deepEqual(W.check({ ...F, skills: undefined, color: null, memory: null }, KNOWN).fields.skills, []);
});

test('build keeps the field order; parse gives the fields back only for an exact round trip', () => {
  const f = W.check(F, KNOWN).fields, t = W.build(f);
  assert.equal(t, '---\nname: builder-ana\ndescription: "Builds one task from a plan."\ntools: Read, Edit\nmodel: sonnet\nskills: ponytail:ponytail, tdd\ncolor: blue\nmemory: project\n---\n\nBuild it.\nSmall.\n');
  assert.deepEqual(W.parse(t).fields, f);
  assert.ok(!W.build({ ...f, skills: [], color: undefined, memory: undefined }).includes('skills')); // no skills line at all
  for (const bad of [t.replace(/\n/g, '\r\n'), t.replace('model: sonnet\n', 'model: sonnet\nhooks: x\n'), t.replace('tools: Read, Edit', 'tools:\n  - Read'), t.replace('---\n\n', '---\n'),
    t.replace('"Builds one task from a plan."', 'Builds one task from a plan.'), t.replace('Read, Edit', 'Read,Edit'), 'no frontmatter\n', t.replace('model: sonnet\n', 'model: sonnet\nmodel: opus\n')])
    assert.equal(W.parse(bad), null, JSON.stringify(bad).slice(0, 80));
});

test('leads and the Boss get Agent(<their agents>) and a team section; parse strips both; stale when the lines change', () => {
  const f = W.check({ ...F, name: 'design', skills: [] }, KNOWN).fields, t = W.build(f, W.teamOf(B, 'design'));
  assert.match(t, /^tools: Read, Edit, mcp__board__propose_team, mcp__board__message_manager, mcp__board__find_skills, mcp__board__show_work, Agent\(design-icons, design-ux, Explore\)$/m);
  assert.ok(t.endsWith(`Small.\n\n${W.MARK}\n## Your team\n- design-icons: an agent, hand it work with the Agent tool\n- design-ux: an agent, hand it work with the Agent tool\n\nPropose new team members, or changes to them, with propose_team: You decide. Talk to the Boss and other leads with message_manager; it reaches managers only, never You, so questions and reports for You go in your final answer. To search or read a lot of code, hand it to Explore (a built-in read-only helper) with the Agent tool instead of reading it all yourself.\n`));
  assert.deepEqual(W.parse(t).fields, f);
  const boss = W.build({ ...f, name: 'boss' }, W.teamOf(B, 'boss'));
  assert.match(boss, /^tools: Read, Edit, mcp__board__propose_team, mcp__board__assign, mcp__board__message_manager, mcp__board__decide_permission, mcp__board__merge_run, mcp__board__find_skills, mcp__board__show_work, mcp__board__log_decision, Agent\(qa-check, Explore\)$/m); assert.match(boss, /- design: the design lead, hand it work with the assign tool\n- qa-check:/); // leads are not native subagents
  assert.deepEqual(W.parse(boss).fields, { ...f, name: 'boss' }); // MCP tools stripped like Agent(...)
  const none = W.build(f, { agents: [], leads: [] }); assert.match(none, /^tools: Read, Edit, mcp__board__propose_team, mcp__board__message_manager, mcp__board__find_skills, mcp__board__show_work, Agent\(Explore\)$/m); assert.match(none, /Nobody reports to you yet\.\n\nPropose/); assert.deepEqual(W.parse(none).fields, f);
  const d = proj(); put(d, 'design', t); put(d, 'design-ux', W.build(W.check({ ...F, name: 'design-ux', skills: [] }).fields)); put(d, 'Odd_Name', 'x'); put(d, 'boss', 'hand made');
  const B2 = { ...B, parent: { ...B.parent, 'design-icons': null } };
  assert.deepEqual([W.files(d, B).design.stale, W.files(d, B2).design.stale, W.files(d, B2)['design-ux'].stale], [false, true, false]);
  const fl = W.files(d, B); assert.deepEqual([fl.design.lead, fl['design-ux'].lead], [true, false]); // a lead's file has the board tools, so a found one comes back as a lead
  assert.deepEqual([fl.Odd_Name.use, fl.Odd_Name.fields, fl.boss.use, fl['design-ux'].use, fl['design-ux'].description], [false, null, false, true, 'Builds one task from a plan.']);
  assert.deepEqual(W.files(proj(), B), {}); // no folder: nothing
  put(d, 'reviewer', W.build(W.check({ ...F, name: 'code-reviewer', skills: [] }).fields)); // name: differs from the file name
  assert.deepEqual([W.files(d, B).reviewer.use, W.files(d, B).reviewer.fields], [false, null]);
  const b3 = { cards: { ...B.cards, reviewer: 'agent' }, parent: { ...B.parent, reviewer: 'design' }, pos: {} };
  assert.match(W.plan(d, b3, 'reviewer', IN).error, /by hand/);
});

test('files: a hand-made file shows its description and model as text, never as fields', () => {
  const d = proj(); put(d, 'hand-made', '---\r\nname: hand-made\r\ndescription: Reviews code\r\nmodel: opus\r\nhooks: x\r\n---\r\nBody\r\n');
  assert.deepEqual(W.files(d, B)['hand-made'], { use: true, fields: null, description: 'Reviews code', model: 'opus', lead: false, stale: false });
});

test('plan: wired cards only, form fields only, hand-made files refused, skills/color/memory kept from the file', () => {
  const d = proj();
  assert.equal(W.plan(d, B, 'nobody', IN).code, 404); assert.equal(W.plan(d, B, 'you', IN).code, 404); assert.equal(W.plan(d, B, 5, IN).code, 404);
  assert.match(W.plan(d, B, 'loose-one', IN).error, /Wire it first/);
  assert.equal(W.plan(path.join(d, 'gone'), B, 'qa-check', IN).code, 404);
  assert.match(W.plan(d, B, 'qa-check', { ...IN, skills: ['demo'] }).error, /skills/); // only installed ids
  assert.deepEqual(W.plan(d, B, 'qa-check', { ...IN, skills: ['demo'] }, KNOWN).fields.skills, ['demo']);
  assert.match(W.plan(d, B, 'qa-check', { ...IN, color: 'red' }).error, /not allowed: color/);
  assert.match(W.plan(d, B, 'qa-check', { ...IN, tools: ['Read', 'Agent(x)'] }).error, /tools/);
  assert.equal(W.plan(d, B, 'qa-check', null).code, 400);
  const p = W.plan(d, B, 'qa-check', IN); assert.deepEqual([p.action, p.before, p.hash], ['hire', '', '']); assert.ok(!p.after.includes(W.MARK));
  assert.match(W.plan(d, B, 'design', IN).after, /## Your team/);
  put(d, 'qa-check', '---\nname: qa-check\nhooks: x\n---\n\nBody\n'); assert.match(W.plan(d, B, 'qa-check', IN).error, /by hand/);
  put(d, 'qa-check', W.build(W.check({ ...F, name: 'qa-check' }, KNOWN).fields));
  const e = W.plan(d, B, 'qa-check', IN); assert.equal(e.action, 'edit'); assert.deepEqual([e.fields.skills, e.fields.color, e.fields.memory, e.fields.description], [F.skills, 'blue', 'project', 'Builds one task.']);
  assert.deepEqual(fs.readdirSync(agents(d)), ['qa-check.md']); // a plan never writes
});

test('accept: hire writes atomically, refuses an existing file; edit refuses a file changed since the plan (by hash); log', () => {
  const d = proj(), p = W.plan(d, B, 'qa-check', IN);
  assert.deepEqual(W.accept(d, p.action, p.fields, p.after, p.hash), { result: 'Wrote qa-check.md.' });
  assert.equal(fs.readFileSync(file(d, 'qa-check'), 'utf8'), p.after); assert.ok(!fs.existsSync(file(d, 'qa-check') + '.tmp'));
  assert.equal(W.accept(d, p.action, p.fields, p.after, p.hash).stale, true); // exists now: a late hire is refused
  const e = W.plan(d, B, 'qa-check', { ...IN, model: 'haiku' }); fs.appendFileSync(file(d, 'qa-check'), 'by hand\n');
  assert.equal(W.accept(d, e.action, e.fields, e.after, e.hash).stale, true); assert.match(fs.readFileSync(file(d, 'qa-check'), 'utf8'), /by hand/);
  assert.match(fs.readFileSync(path.join(tmp, 'write-log.txt'), 'utf8'), /Z hire .*p-.* qa-check\n/);
});

test('a name that would leave the folder is never planned or written', () => {
  const d = proj(), b = { cards: { ...B.cards }, parent: { ...B.parent }, pos: {} };
  for (const name of ['../x', '..', 'a/../../b', 'a\\b']) { b.cards[name] = 'agent'; b.parent[name] = 'design'; assert.equal(W.plan(d, b, name, IN).code, 400, name); }
  assert.deepEqual(fs.readdirSync(d), []);
});

test('exclude: the agents line once, only with a .git folder; hides() tells the confirm', () => {
  const d = proj(), x = path.join(d, '.git', 'info', 'exclude');
  assert.equal(W.hides(d), false); W.exclude(d); assert.ok(!fs.existsSync(path.join(d, '.git'))); // no .git: nothing made
  fs.writeFileSync(path.join(d, '.git'), 'gitdir: elsewhere'); W.exclude(d); assert.equal(fs.readFileSync(path.join(d, '.git'), 'utf8'), 'gitdir: elsewhere'); // a worktree's .git file is left alone
  fs.rmSync(path.join(d, '.git')); fs.mkdirSync(path.join(d, '.git', 'info'), { recursive: true }); fs.writeFileSync(x, '# mine');
  assert.equal(W.hides(d), true);
  const p = W.plan(d, B, 'qa-check', IN); W.accept(d, p.action, p.fields, p.after, p.hash); W.exclude(d);
  assert.equal(fs.readFileSync(x, 'utf8'), '# mine\n.claude/agents/\n'); assert.equal(W.hides(d), false);
});

test('remove: deletes an agent file only if it is as reviewed (its hash, or none), never a path outside', () => {
  const d = proj(); put(d, 'design-ux', 'v1');
  assert.deepEqual(W.remove(d, 'design-ux', W.hash('v0')), { stale: true, result: 'design-ux.md changed since you reviewed it. Review it again.' }); assert.ok(fs.existsSync(file(d, 'design-ux')));
  assert.equal(W.remove(d, 'design-ux', '').stale, true); // reviewed as absent, but it is there
  assert.deepEqual(W.remove(d, 'design-ux', W.hash('v1')), { result: 'Deleted design-ux.md.' }); assert.ok(!fs.existsSync(file(d, 'design-ux')));
  assert.deepEqual(W.remove(d, 'design-ux', ''), { result: 'design-ux had no file.' });
  assert.equal(W.remove(d, '../x', '').stale, true);
});
