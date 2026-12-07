// Run: node --test server/run.test.js. A fake claude child speaks stream-json; no real CLI runs here.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path'), { EventEmitter } = require('events'), { PassThrough } = require('stream');
const { makeRunner, argsOf, fold } = require('./run'), { hash } = require('./write');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'run-')), agents = path.join(dir, '.claude', 'agents');
fs.mkdirSync(agents, { recursive: true }); fs.writeFileSync(path.join(agents, 'boss.md'), 'v1');
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));

function rig(why = () => null, o = {}) {
  const kids = [], db = {}, block = { why };
  const spawn = (cli, args, o) => {
    const p = new EventEmitter(); p.args = args; p.cwd = o.cwd; p.got = []; p.stdout = new PassThrough(); p.stderr = new PassThrough();
    p.stdin = new PassThrough(); p.stdin.on('data', d => p.got.push(...String(d).split('\n').filter(Boolean).map(l => JSON.parse(l).message.content[0].text)));
    p.stdin.on('finish', () => setImmediate(() => p.emit('exit', 0)));
    p.kill = () => setImmediate(() => p.emit('exit', null));
    p.say = (...js) => p.stdout.write(js.map(j => JSON.stringify(j) + '\n').join(''));
    kids.push(p); return p;
  };
  const store = { get: (k, id) => db[k]?.[id], list: k => db[k] || {}, set: (k, id, v) => { db[k] ||= {}; if (v) db[k][id] = v; else delete db[k][id]; } };
  const R = makeRunner({ store, gate: (k, id) => block.why(k, id), spawn, cli: 'claude', env: {}, ...o });
  return { R, kids, db, block };
}
const tick = () => new Promise(r => setImmediate(r));

test('a running session keeps its pid in the store, and loses it when it ends', async () => {
  const pids = [], { R, db } = rig(() => null, { spawn: (cli, args) => { const k = Object.assign(new EventEmitter(), { args, pid: 4000 + pids.length, stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough(), kill() {} }); pids.push(k); return k; } });
  R.send('k', dir, 'boss', 'hi'); await tick(); const p = pids[0];
  assert.equal(db.k.boss.pid, 4000); assert.ok(db.k.boss.at > 0);
  p.stdout.write(JSON.stringify({ type: 'system', subtype: 'init', session_id: 's1' }) + '\n'); await tick();
  assert.equal(db.k.boss.sid, 's1'); assert.equal(db.k.boss.pid, 4000, 'the session id is saved with the pid kept');
  p.emit('exit', 0); await tick(); assert.deepEqual(Object.keys(db.k.boss).sort(), ['hash', 'sid']);
});
const init = sid => ({ type: 'system', subtype: 'init', session_id: sid }), done = (o = {}) => ({ type: 'result', subtype: 'success', result: 'ok', ...o });
const said = R => R.feed('k').items.map(i => `${i.from}>${i.to || ''}${i.kind ? ' ' + i.kind : ''}: ${i.text}`);

test('args: project-only by default, --resume only with an id', () => {
  const a = argsOf('boss', null, false);
  assert.deepEqual(a.slice(a.indexOf('--agent'), a.indexOf('--agent') + 2), ['--agent', 'boss']);
  assert.ok(a.includes('--setting-sources') && a.includes('--strict-mcp-config') && a.includes('acceptEdits') && !a.includes('--resume'));
  const b = argsOf('boss', 'abc', true);
  assert.ok(!b.includes('--setting-sources') && !b.includes('--strict-mcp-config'));
  assert.deepEqual(b.slice(-2), ['--resume', 'abc']);
  assert.equal(fold('Bash', { command: 'ls\n  -la', description: 'x' }), 'Bash: ls -la');
  assert.equal(fold('TodoWrite', { todos: [] }), 'TodoWrite');
  assert.equal(fold('Bash', { command: 'x'.repeat(200) }), 'Bash: ' + 'x'.repeat(159) + '…');
});

test('effort: --effort only when set; You change it and between turns the session resumes with the new one, the queue kept', async () => {
  assert.ok(!argsOf('boss', null, false).includes('--effort')); const a = argsOf('boss', null, false, [], 'high'); assert.deepEqual(a.slice(a.indexOf('--effort'), a.indexOf('--effort') + 2), ['--effort', 'high']);
  let ef = null; const { R, kids } = rig(() => null, { effortOf: () => ef });
  R.send('k', dir, 'boss', 'one'); assert.ok(!kids[0].args.includes('--effort'));
  ef = 'max'; R.send('k', dir, 'boss', 'two'); await tick(); kids[0].say(init('s1'), done()); await tick(); await tick(); await tick();
  assert.equal(kids.length, 2, 'a new process for the queued message'); assert.deepEqual(kids[0].got, ['one']); assert.deepEqual(kids[1].got, ['two']);
  assert.deepEqual(kids[1].args.slice(kids[1].args.indexOf('--effort'), kids[1].args.indexOf('--effort') + 2), ['--effort', 'max']); assert.deepEqual(kids[1].args.slice(-2), ['--resume', 's1']);
  assert.ok(said(R).includes('board>boss note: boss resumes its session with effort max.'));
  kids[1].say(init('s1'), done()); await tick(); R.send('k', dir, 'boss', 'three'); await tick(); assert.equal(kids.length, 2, 'unchanged: same process');
});
test('a busy session queues; the next message goes after its result; the id is saved', async () => {
  const { R, kids, db } = rig();
  assert.deepEqual(R.send('k', dir, 'boss', 'one'), { ok: true, queued: false });
  assert.equal(kids.length, 1); assert.equal(kids[0].cwd, dir);
  assert.deepEqual(R.send('k', dir, 'boss', 'two'), { ok: true, queued: true });
  await tick(); assert.deepEqual(kids[0].got, ['one']);
  assert.deepEqual(R.feed('k').queued, [2]);
  assert.equal(R.state('k', dir).boss.run, 'busy'); assert.equal(R.state('k', dir).boss.queue, 1);
  kids[0].say(init('s1'), done()); await tick(); await tick();
  assert.deepEqual(kids[0].got, ['one', 'two']); assert.deepEqual(R.feed('k').queued, []);
  assert.deepEqual(db.k.boss, { hash: hash('v1'), sid: 's1' });
  assert.equal(kids.length, 1); // same process for the second turn
});

test('feed tags who -> who: main text to You, Agent calls, subagent text to its caller, tools folded', async () => {
  const { R, kids } = rig();
  R.send('k', dir, 'boss', 'go');
  kids[0].say(init('s1'),
    { type: 'assistant', parent_tool_use_id: null, message: { content: [{ type: 'text', text: 'On it.' }, { type: 'tool_use', id: 't1', name: 'Task', input: { subagent_type: 'web-dev', prompt: 'Build it' } }] } },
    { type: 'system', subtype: 'task_started', tool_use_id: 't1', subagent_type: 'web-dev' },
    { type: 'assistant', parent_tool_use_id: 't1', message: { content: [{ type: 'tool_use', id: 't2', name: 'Bash', input: { command: 'npm test' } }] } },
    { type: 'assistant', parent_tool_use_id: 't1', message: { content: [{ type: 'text', text: 'Done.' }] } },
    done({ permission_denials: [{ tool_name: 'Bash' }] }));
  await tick(); await tick();
  assert.deepEqual(said(R).slice(1), ['boss>you: On it.', 'boss>web-dev: Build it', 'web-dev> tool: Bash: npm test', 'web-dev>boss: Done.']); // denials are on the permission cards now
  assert.equal(R.who('k', 'boss', 't2'), 'web-dev'); assert.equal(R.who('k', 'boss', 'nope'), undefined);
  assert.equal(R.feed('k', 3).items[0].n, 4); assert.equal(R.feed('k').last, 5);
});

test('passive: the running turn finishes, then the session pauses; the queue waits for Active', async () => {
  const { R, kids, block } = rig();
  R.send('k', dir, 'boss', 'one'); R.send('k', dir, 'boss', 'two');
  block.why = () => 'Paused: project went passive.';
  kids[0].say(init('s1'), done()); await tick(); await tick(); await tick();
  assert.deepEqual(kids[0].got, ['one']); assert.equal(R.state('k', dir).boss.run, 'saved');
  assert.match(said(R).at(-1), /Paused: project went passive/);
  R.tick(); assert.equal(kids.length, 1); // still passive: nothing starts
  block.why = () => null; R.tick();
  assert.equal(kids.length, 2); assert.deepEqual(kids[1].args.slice(-2), ['--resume', 's1']);
  await tick(); assert.deepEqual(kids[1].got, ['two']);
});

test('a failed --resume starts fresh once and keeps the message', async () => {
  const { R, kids, db } = rig();
  db.k = { boss: { sid: 'gone', hash: hash('v1') } };
  R.send('k', dir, 'boss', 'hi');
  assert.deepEqual(kids[0].args.slice(-2), ['--resume', 'gone']);
  kids[0].emit('exit', 1); await tick();
  assert.equal(kids.length, 2); assert.ok(!kids[1].args.includes('--resume'));
  await tick(); assert.deepEqual(kids[1].got, ['hi']);
  assert.match(said(R).join('\n'), /Could not resume/);
});

test('a handover names the team members still working, so the fresh session does not assign their work again', async () => {
  const { R, kids } = rig();
  R.send('k', dir, 'boss', 'work'); kids[0].say(init('s1'), done()); await tick(); await tick();
  R.send('k', dir, 'web', 'build'); await tick(); // web stays busy
  R.restart('k', dir, 'boss'); await tick();
  kids[0].say(done({ result: 'Web is building.' })); for (let i = 0; i < 5; i++) await tick();
  assert.match(kids.at(-1).got[0], /Web is building\.[\s\S]*On the board now: web is working/);
});

test('adopt: a file the board itself rewrote (the team list) does not flag the session as old; a file that had changed before stays flagged', async () => {
  const { R, kids } = rig(), f = path.join(agents, 'boss.md'), v1 = fs.readFileSync(f, 'utf8');
  R.send('k', dir, 'boss', 'work'); kids[0].say(init('s1'), done()); await tick(); await tick();
  fs.writeFileSync(f, v1 + 'team'); R.adopt('k', 'boss', v1, v1 + 'team'); assert.equal(R.state('k', dir).boss.old, false);
  fs.writeFileSync(f, 'hand edit'); fs.writeFileSync(f, 'hand edit + team'); R.adopt('k', 'boss', 'hand edit', 'hand edit + team'); assert.equal(R.state('k', dir).boss.old, true);
  fs.writeFileSync(f, v1);
});

test('file changed: old flag, handover summary, then a fresh session without --resume', async () => {
  const { R, kids, db } = rig();
  R.send('k', dir, 'boss', 'work'); kids[0].say(init('s1'), done()); await tick(); await tick();
  assert.equal(R.state('k', dir).boss.old, false);
  fs.writeFileSync(path.join(agents, 'boss.md'), 'v2');
  assert.equal(R.state('k', dir).boss.old, true);
  assert.deepEqual(R.restart('k', dir, 'boss'), { ok: true });
  await tick(); assert.match(kids[0].got[1], /fresh session takes over/);
  kids[0].say(done({ result: 'Half done; next: tests.' })); await tick(); await tick(); await tick(); await tick();
  assert.equal(kids.length, 2); assert.ok(!kids[1].args.includes('--resume'));
  await tick(); assert.match(kids[1].got[0], /Handover from your previous session[\s\S]*Half done; next: tests\./);
  assert.deepEqual(db.k.boss, { sid: null, hash: hash('v2') });
  kids[1].say(init('s2')); await tick();
  assert.equal(db.k.boss.sid, 's2'); assert.equal(R.state('k', dir).boss.old, false);
  fs.writeFileSync(path.join(agents, 'boss.md'), 'v1');
});

test('restart now: stops the running turn, keeps the queue, resumes for the handover first, then starts fresh', async () => {
  const { R, kids, db } = rig();
  R.send('k', dir, 'boss', 'long task'); kids[0].say(init('s1')); await tick();
  R.send('k', dir, 'boss', 'later');
  assert.deepEqual(R.restart('k', dir, 'boss', true), { ok: true }); await tick(); await tick(); await tick();
  assert.equal(kids.length, 2); assert.deepEqual(kids[1].args.slice(-2), ['--resume', 's1']); // the killed turn's session gives the summary
  assert.match(kids[1].got[0], /fresh session takes over/);
  assert.ok(!said(R).some(l => / err: /.test(l))); assert.match(said(R).join(' | '), /Stopped boss's current turn/);
  kids[1].say(init('s1'), done({ result: 'Was mid task.' })); for (let i = 0; i < 5; i++) await tick();
  assert.equal(kids.length, 3); assert.ok(!kids[2].args.includes('--resume'));
  assert.match(kids[2].got[0], /Handover[\s\S]*Was mid task\./); kids[2].say(done()); await tick(); await tick();
  assert.equal(kids[2].got[1], 'later'); // the queued message was not lost
  assert.equal(db.k.boss.sid, null);
});

test('stop kills the process, drops the queue, keeps the id; a crash mid-turn is reported', async () => {
  const { R, kids, db } = rig();
  R.send('k', dir, 'boss', 'one'); R.send('k', dir, 'boss', 'two');
  kids[0].say(init('s1')); await tick();
  R.stop('k', 'boss'); await tick();
  assert.equal(R.state('k', dir).boss.run, 'saved'); assert.equal(db.k.boss.sid, 's1');
  assert.deepEqual(R.feed('k').queued, []); assert.match(said(R).at(-1), /Stopped boss. .* 1 queued message was not sent./);
  R.send('k', dir, 'boss', 'three'); assert.deepEqual(kids[1].args.slice(-2), ['--resume', 's1']);
  kids[1].say(init('s1')); await tick();
  kids[1].emit('exit', 3); await tick();
  assert.match(said(R).at(-1), /ended in the middle of a turn \(exit code 3\)/);
});

test('relays between managers: tagged from -> to, the session gets the wrapped text, and they stop at 20 until You write', async () => {
  const { R, kids } = rig();
  assert.deepEqual(R.send('k', dir, 'boss', 'hi', { from: 'web', wrap: 'Message from web: hi' }), { ok: true, queued: false });
  await tick(); assert.deepEqual(kids[0].got, ['Message from web: hi']);
  kids[0].say(init('s1'), { type: 'assistant', message: { content: [{ type: 'text', text: 'Got it.' }] } }, done()); await tick(); await tick();
  assert.deepEqual(said(R).slice(0, 2), ['web>boss: hi', 'boss>you: Got it.']); // a manager is answered with message_manager, so the turn's own text is for whoever the card reports to
  for (let i = 1; i < 20; i++) assert.ok(R.send('k', dir, 'boss', 'm' + i, { from: 'web' }).ok);
  assert.match(R.send('k', dir, 'boss', 'one too many', { from: 'web' }).held, /20 messages/);
  assert.match(said(R).at(-1), /Held a message from web to boss/); assert.ok(!said(R).includes('web>boss: one too many'));
  R.send('k', dir, 'boss', 'carry on'); // a message from You resets the count and lets the held one go
  assert.deepEqual(said(R).slice(-2), ['you>boss: carry on', 'web>boss: one too many']);
  assert.ok(R.send('k', dir, 'boss', 'again', { from: 'web' }).queued);
});

test('a manager\'s answer to a message from a card below it goes up, to You, not back to that card', async () => {
  const { R, kids } = rig(undefined, { parentOf: (k, id) => id === 'web' ? 'boss' : 'you' });
  R.send('k', dir, 'boss', 'done, 15 pass', { from: 'web' }); await tick();
  kids[0].say(init('s1'), { type: 'assistant', message: { content: [{ type: 'text', text: 'The lead is done. Which next?' }] } }, done()); await tick(); await tick();
  assert.deepEqual(said(R), ['web>boss: done, 15 pass', 'boss>you: The lead is done. Which next?']); // written for You, question cards and all (live run 2026-11-30)
});

test('assign: the lead reports its final answer to the assigner once; the assigner answers You, not the lead', async () => {
  fs.writeFileSync(path.join(agents, 'web.md'), 'w');
  const { R, kids } = rig();
  R.send('k', dir, 'web', 'Build it', { from: 'boss', report: 'boss' }); await tick();
  kids[0].say(init('w1'), { type: 'assistant', message: { content: [{ type: 'text', text: 'Built.' }] } }, done({ result: 'Built.' })); await tick(); await tick();
  const b = kids.find(k => k.args.includes('boss')); await tick();
  assert.match(b.got[0], /^Report from web on the task you assigned it:\n\nBuilt\.$/);
  b.say(init('b1'), { type: 'assistant', message: { content: [{ type: 'text', text: 'web built it.' }] } }, done()); await tick(); await tick();
  assert.deepEqual(said(R), ['boss>web: Build it', 'web>boss: Built.', 'web>boss: Reported back (its last answer above).', 'boss>you: web built it.']);
});

test('a long message is cut in the feed with a marker, but the session gets all of it', async () => {
  const { R, kids } = rig(), long = 'x'.repeat(20005);
  R.send('k', dir, 'boss', long); await tick();
  assert.equal(kids[0].got[0], long);
  assert.match(R.feed('k').items.at(-1).text, /x\n\n… \(the rest, 5 characters, is cut from this view\)$/);
});

test('feed: kept in a folder across a restart, nothing in it queued any more (a note says so), and the count goes on', async () => {
  const feeds = path.join(dir, 'feeds'), mk = () => makeRunner({ store: { get: () => null, list: () => ({}), set() {} }, gate: () => null, feeds });
  const A = mk(); A.say('k', { from: 'boss', to: 'you', text: 'hello' }); A.say('k', { from: 'you', to: 'boss', text: 'hi', queued: true });
  await new Promise(r => setTimeout(r, 600)); // written 500 ms after the last change
  const f = mk().feed('k', 1);
  assert.deepEqual(f.items.map(i => [i.n, i.from, i.text.slice(0, 22)]), [[2, 'you', 'hi'], [3, 'board', 'The board restarted, s']]);
  assert.equal(f.items[1].text, 'The board restarted, so 1 queued message was not sent (you to boss), and work that was running stopped. Send again what still matters, or tell the Boss to carry on.'); // whose message, and that turns stopped too
  assert.deepEqual(f.queued, []); assert.equal(f.last, 3);
  assert.deepEqual(mk().feed('none'), { items: [], queued: [], last: 0 });
});

test('usage: each result line hands on what that turn added to its process totals (subagents too); the first turn after a resume counts only its own messages, whatever the CLI kept from before; a fresh session counts from zero', async () => {
  const got = [], { R, kids, db } = rig(undefined, { usage: (k, id, u) => got.push([id, u.tok, +u.cost.toFixed(4)]) });
  const res = (cost, ...m) => done({ total_cost_usd: cost, modelUsage: Object.fromEntries(m.map((x, i) => ['m' + i, x])) });
  R.send('k', dir, 'boss', 'one'); R.send('k', dir, 'boss', 'two'); R.send('k', dir, 'boss', 'three');
  kids[0].say(init('s1'), res(0.01, { inputTokens: 10, outputTokens: 5, cacheReadInputTokens: 100, cacheCreationInputTokens: 20 })); await tick(); await tick();
  kids[0].say(res(0.03, { inputTokens: 30, outputTokens: 5, cacheReadInputTokens: 100, cacheCreationInputTokens: 20 }, { inputTokens: 7, outputTokens: 3 })); await tick(); await tick(); // a subagent's model joins
  kids[0].say(done()); await tick(); await tick(); // no totals in the line: nothing counted, and the next turn not twice
  R.stop('k', 'boss'); await tick(); R.send('k', dir, 'boss', 'four');
  const msg = (id, n) => ({ type: 'assistant', message: { id, usage: { input_tokens: n, output_tokens: 1 }, content: [{ type: 'text', text: 'x' }] } });
  kids[1].say(init('s1'), msg('a', 1), msg('a', 2), msg('b', 0), res(0.169, { inputTokens: 169 })); await tick(); await tick(); // --resume: the totals include 165 from before; this turn's own messages are 3 + 1
  R.send('k', dir, 'boss', 'again'); kids[1].say(res(0.2, { inputTokens: 179 })); await tick(); await tick();
  R.stop('k', 'boss'); await tick(); delete db.k.boss; R.send('k', dir, 'boss', 'five');
  kids[2].say(init('s2'), res(0.005, { inputTokens: 9 })); await tick();
  assert.deepEqual(got, [['boss', 135, 0.01], ['boss', 30, 0.02], ['boss', 0, 0], ['boss', 4, 0.004], ['boss', 10, 0.031], ['boss', 9, 0.005]]);
});

test('context meter: the main session\'s last message counts, not a subagent\'s, with the window from the result; kept for state, cleared by a new session', async () => {
  const { R, kids } = rig();
  const msg = (u, up) => ({ type: 'assistant', ...(up && { parent_tool_use_id: up }), message: { id: 'm' + Math.random(), usage: u, content: [{ type: 'text', text: 'x' }] } });
  R.send('k', dir, 'boss', 'one');
  kids[0].say(init('s1'), msg({ input_tokens: 5, cache_read_input_tokens: 40000, cache_creation_input_tokens: 2000, output_tokens: 300 }), msg({ input_tokens: 90000, output_tokens: 1 }, 'tu1'),
    done({ total_cost_usd: 0.1, modelUsage: { a: { inputTokens: 1, contextWindow: 200000 }, b: { inputTokens: 1, contextWindow: 1000000 } } })); await tick(); await tick();
  assert.deepEqual(R.state('k', dir).boss.ctx, { used: 42305, max: 1000000 });
  R.send('k', dir, 'boss', 'two'); kids[0].say(msg({ input_tokens: 1, cache_read_input_tokens: 50000, output_tokens: 9 }), done({ total_cost_usd: 0.2 })); await tick(); await tick();
  assert.deepEqual(R.state('k', dir).boss.ctx, { used: 50010, max: 1000000 }, 'no window in the result: the last one stands');
  R.send('k', dir, 'boss', 'three'); kids[0].say(init('s9')); await tick();
  assert.equal(R.state('k', dir).boss.ctx, undefined, 'a new session: no meter until its first turn ends');
});
test('pre: text the board puts ahead of the next message a session gets, once; never into a handover', async () => {
  const fyi = { boss: 'FYI: design showed You "Home".' }, { R, kids } = rig(undefined, { pre: (k, id) => { const t = fyi[id] || ''; delete fyi[id]; return t; } });
  R.send('k', dir, 'boss', 'hi'); R.send('k', dir, 'web', 'go'); await tick();
  assert.deepEqual(kids[0].got, ['FYI: design showed You "Home".\n\nhi']); assert.deepEqual(kids[1].got, ['go']);
  assert.equal(R.feed('k').items[0].text, 'hi'); // the feed keeps what was sent
  R.send('k', dir, 'boss', 'two', { from: 'web', wrap: 'Message from web: two' }); kids[0].say(init('s1'), done()); await tick(); await tick();
  assert.deepEqual(kids[0].got.slice(1), ['Message from web: two']);
  fyi.boss = 'later'; R.restart('k', dir, 'boss'); kids[0].say(done()); await tick(); await tick(); // the handover goes after the running turn
  assert.match(kids[0].got.at(-1), /^Your agent file changed/); assert.equal(fyi.boss, 'later'); // kept for the fresh session's first message
});

test('skillUsed and called: a Skill tool call by the card or by the subagent it runs; each Agent call by subagent type', async () => {
  const got = [], { R, kids } = rig(undefined, { skillUsed: (k, who, s) => got.push(['skill', who, s]), called: (k, t) => got.push(['agent', t]) });
  R.send('k', dir, 'web', 'go');
  kids[0].say(init('w1'), { type: 'assistant', parent_tool_use_id: null, message: { content: [{ type: 'tool_use', id: 's0', name: 'Skill', input: { skill: 'site-rules' } }, { type: 'tool_use', id: 't1', name: 'Task', input: { subagent_type: 'web-ui', prompt: 'Build it' } }] } },
    { type: 'assistant', parent_tool_use_id: 't1', message: { content: [{ type: 'tool_use', id: 't2', name: 'Skill', input: { skill: 'tools:lint' } }, { type: 'tool_use', id: 't3', name: 'Skill', input: {} }] } }, done());
  await tick(); await tick();
  assert.deepEqual(got, [['skill', 'web', 'site-rules'], ['agent', 'web-ui'], ['skill', 'web-ui', 'tools:lint']]); // no skill named: nothing counted
  assert.ok(said(R).includes('web-ui> tool: Skill')); // still shown as a tool line
});

test('state says when the current turn began and when the last one ended; an assign and its report are marked in the feed', async () => {
  fs.writeFileSync(path.join(agents, 'web.md'), 'w');
  let t = 1000; const { R, kids } = rig(undefined, { now: () => t });
  R.send('k', dir, 'web', 'Build it', { from: 'boss', report: 'boss' }); await tick();
  assert.equal(R.state('k', dir).web.since, 1000); assert.equal(R.state('k', dir).web.end, undefined);
  t = 5000; kids[0].say(init('w1'), done({ result: 'Built.' })); await tick(); await tick();
  assert.equal(R.state('k', dir).web.end, 5000); assert.equal(R.state('k', dir).web.since, undefined);
  t = 7000; kids[0].say({ type: 'assistant', message: { content: [{ type: 'text', text: 'A background task finished.' }] } }); await tick(); // a turn the CLI starts by itself
  assert.equal(R.state('k', dir).web.since, 7000);
  const it = R.feed('k').items;
  assert.deepEqual(it.filter(i => i.asg || i.rep).map(i => [i.from, i.to, i.asg || null, !!i.rep]), [['boss', 'web', 'boss', false], ['web', 'boss', null, true]]);
  R.send('k', dir, 'web', 'hi'); assert.ok(!R.feed('k').items.at(-1).asg); // a plain message is not an assign
});

test('a turn the CLI starts by itself still answers the last sender: a lead You wrote to answers You, not the card above it', async () => {
  fs.writeFileSync(path.join(agents, 'web.md'), 'w');
  const { R, kids } = rig(() => null, { parentOf: () => 'boss' });
  R.send('k', dir, 'web', 'fix it'); await tick();
  kids[0].say(init('w1'), { type: 'assistant', message: { content: [{ type: 'text', text: 'On it.' }] } }, done()); await tick(); await tick();
  kids[0].say({ type: 'assistant', message: { content: [{ type: 'text', text: 'Fixed.' }] } }, done()); await tick(); await tick(); // a background agent came back
  assert.deepEqual(said(R), ['you>web: fix it', 'web>you: On it.', 'web>you: Fixed.']);
});

test('the board\'s show-your-work reminder is no sender: its turn, and a turn the CLI starts after it, still answer You; a bare "not yet" goes to the board', async () => {
  fs.writeFileSync(path.join(agents, 'web.md'), 'w');
  const { R, kids } = rig(() => null, { parentOf: () => 'boss' }), say = (...c) => ({ type: 'assistant', message: { content: c } });
  R.send('k', dir, 'web', 'add export'); await tick();
  kids[0].say(init('w1'), say({ type: 'tool_use', id: 't1', name: 'Edit', input: { file_path: '/p/notes.js' } }, { type: 'text', text: 'Done.' }), done()); await tick(); await tick();
  assert.match(kids[0].got.at(-1), /^Your team changed notes\.js and nothing was shown/);
  kids[0].say(say({ type: 'text', text: 'Not yet.' }), done()); await tick(); await tick(); // the reminder's turn
  kids[0].say(say({ type: 'text', text: 'Now it is finished.' }), done()); await tick(); await tick(); // a background agent came back
  assert.deepEqual(said(R).filter(l => l.startsWith('web>') && !l.includes('tool:')), ['web>you: Done.', 'web>board: Not yet.', 'web>you: Now it is finished.']);
});

test('files changed and nothing shown: one short reminder to show the work after the turn; none after show_work, for the plan, agent files or .scratch, or twice', async () => {
  const { R, kids } = rig(), tu = (name, input) => ({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 't' + Math.random(), name, input }] } });
  R.send('k', dir, 'boss', 'build it'); await tick();
  kids[0].say(init('s1'), tu('Edit', { file_path: '/p/.claude/worktrees/board-1/notes.js' }), tu('Write', { file_path: '/p/ROADMAP.md' }), tu('Write', { file_path: '/p/.claude/agents/x.md' }), tu('Write', { file_path: 'C:\\p\\.scratch\\stage3-notes.md' }), done()); await tick(); await tick();
  assert.match(kids[0].got.at(-1), /^Your team changed notes\.js and nothing was shown\. If that work is finished and signed off, call show_work now with every changed file and your own suggestion in the note/);
  kids[0].say(tu('Edit', { file_path: '/p/b.js' }), done()); await tick(); await tick(); assert.equal(kids[0].got.length, 2); // the reminder's own turn never gets a second one
  R.send('k', dir, 'boss', 'more'); await tick(); kids[0].say(tu('Edit', { file_path: '/p/c.js' }), tu('mcp__board__show_work', { title: 't', files: ['c.js'] }), done()); await tick(); await tick();
  assert.equal(kids[0].got.length, 3); // shown: nothing to remind
});
