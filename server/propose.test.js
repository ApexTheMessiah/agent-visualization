// Run: node --test server/propose.test.js
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), os = require('os'), path = require('path');
const P = require('./propose');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pr-')); test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
const B = { cards: { you: 'you', boss: 'boss', web: 'lead', 'web-ui': 'agent', 'qa-x': 'agent' }, parent: { boss: 'you', web: 'boss', 'web-ui': 'web', 'qa-x': 'boss' }, pos: {} };
const SK = [{ id: 'local', kind: 'proj' }, { id: 'mine', kind: 'p' }, { id: 'tools:lint', kind: 'plugin' }];
const M = (o = {}) => ({ name: 'web-api', description: 'Builds the API.', model: 'sonnet', tools: ['Read'], instructions: 'Build it.', ...o });
const err = (by, a, re) => assert.match(P.proposal(dir, B, by, a, SK).error, re);

test('proposal: who may propose what, names, skills that load, edits of own members', () => {
  err('web', { members: [M({ kind: 'lead', name: 'api' })] }, /Only the Boss proposes leads/);
  err('web', { members: [M({ name: 'qa-x' })] }, /not in your team/); // on the board under the Boss
  err('web', { members: [M({ name: 'Bad_Name' })] }, /name/);
  err('web', { members: [M(), M()] }, /twice/);
  err('web', { members: Array.from({ length: 9 }, (_, i) => M({ name: 'web-a' + i })) }, /up to 8/);
  err('web', { members: [M({ skills: ['mine'] })] }, /load only when you run with the human's own setup/);
  err('web', { members: [M({ load_my_setup: true })] }, /only for a lead/);
  err('web', { members: [M({ tools: ['Agent(x)'] })] }, /tools/);
  assert.equal(P.proposal(dir, B, 'web', { members: [M({ skills: ['local'] })] }, SK).members[0].fields.skills[0], 'local'); // project skills always load
  const ok = P.proposal(dir, B, 'web', { members: [M({ skills: ['mine', 'lint'] }), M({ name: 'web-ui' })], load_my_setup: true, note: 'Two.' }, SK);
  assert.deepEqual([ok.full, ok.note, ok.members.map(m => [m.name, m.edit])], [true, 'Two.', [['web-api', false], ['web-ui', true]]]);
  const lead = P.proposal(dir, B, 'boss', { members: [M({ name: 'api', kind: 'lead', skills: ['mine'], load_my_setup: true })] }, SK).members[0]; // a lead's skills go in its prompt: any installed one
  assert.deepEqual([lead.kind, lead.full], ['lead', true]);
  fs.mkdirSync(path.join(dir, '.claude', 'agents'), { recursive: true }); fs.writeFileSync(path.join(dir, '.claude', 'agents', 'web-api.md'), 'hand made');
  err('web', { members: [M()] }, /already exists/);
  const nb = P.boardWith(B, { by: 'boss', full: true, members: [{ name: 'api', kind: 'lead', full: true }] });
  assert.deepEqual([nb.parent.api, nb.full.api, nb.full.boss, B.full], ['boss', true, true, undefined]); // the saved board is not changed
  const p0 = { by: 'web', members: [{ name: 'web-api', kind: 'agent', fields: { ...M(), name: 'web-api', skills: [] } }] };
  assert.match(P.proposal(dir, B, 'web', P.args(p0, { 'web-api': { name: 'Bad_' } }), SK).error, /name/); // You's overrides are checked too
  const q = P.proposal(dir, B, 'web', P.args(p0, { 'web-api': { name: 'web-new', model: 'haiku', skills: ['local'] } }), SK);
  assert.match(P.told(p0, true, q), /web-api is named web-new; web-new runs on haiku, not sonnet; web-new has skills: local/);
});

test('told: after You accept new leads, the Boss hands each its aim and asks it to propose its own agents; agents alone get no such line', () => {
  const m = (name, kind) => ({ name, kind, fields: { ...M({ name }), skills: [] } }), lp = { by: 'boss', members: [m('design', 'lead')] }, ap = { by: 'web', members: [m('web-api', 'agent')] };
  assert.match(P.told(lp, true, lp), /^You accepted your proposal and the board wrote the agent files: design\. Next, in this turn: hand each new lead its aim with assign, with what You answered about it, and tell it to look for skills and propose its own agents to You before it builds anything\. Ask You nothing new about these leads now: a question You have not answered yet goes to the lead, to settle with You in its proposal\.$/);
  assert.doesNotMatch(P.told(ap, true, ap), /assign/);
  const ep = { by: 'boss', members: [{ ...m('design', 'lead'), edit: true }] }; assert.doesNotMatch(P.told(ep, true, ep), /assign/); // a change to a lead that is there is no new lead (live run 2026-11-30)
});

test('let_go: a lead its own agents; the Boss its leads (with all their agents) and its own agents; never boss, you or itself; never also hired', () => {
  const G = (name, why = 'Overlaps.') => ({ name, why }), ok = (by, a) => { const r = P.proposal(dir, B, by, a, SK); assert.ok(!r.error, r.error); return r; };
  assert.deepEqual(ok('web', { let_go: [G('web-ui')] }), { members: [], gone: [{ name: 'web-ui', kind: 'agent', why: 'Overlaps.' }] }); // a proposal of only let_go
  err('web', { let_go: [G('qa-x')] }, /qa-x is not in your team\. You may let go only agents directly under you/);
  err('web', { let_go: [G('web')] }, /web can't be let go by itself/); err('boss', { let_go: [G('boss')] }, /boss can't be let go/); err('boss', { let_go: [G('you')] }, /you can't be let go/);
  err('boss', { let_go: [G('nope')] }, /"nope" is not a card/); err('boss', { let_go: [G('qa-x'), G('qa-x')] }, /twice/);
  err('boss', { let_go: [G('web')] }, /web still has web-ui under it\. Let it go in the same list/);
  err('boss', { let_go: [G('web-ui')] }, /web-ui is not in your team/); // a lead's agent only together with its lead
  err('boss', { let_go: [G('qa-x', ' ')] }, /qa-x: why, 1 to 300/); err('boss', { let_go: [G('qa-x', 'x'.repeat(301))] }, /why/);
  err('boss', { let_go: Array(9).fill(G('qa-x')) }, /up to 8/); err('boss', { let_go: 'qa-x' }, /let_go: a list/);
  err('web', { members: [M({ name: 'web-ui' })], let_go: [G('web-ui')] }, /web-ui is both in members and in let_go/);
  const r = ok('boss', { let_go: [G('web'), G('web-ui', ' Gone with web. ')] });
  assert.deepEqual(r.gone, [{ name: 'web', kind: 'lead', why: 'Overlaps.' }, { name: 'web-ui', kind: 'agent', why: 'Gone with web.' }]);
  const q = { by: 'boss', ...r }, nb = P.boardWith({ ...B, full: { web: true }, pos: { web: { x: 1, y: 1 }, boss: { x: 0, y: 0 } } }, q);
  assert.deepEqual([Object.keys(nb.cards), nb.parent, nb.full, nb.pos], [['you', 'boss', 'qa-x'], { boss: 'you', 'qa-x': 'boss' }, {}, { boss: { x: 0, y: 0 } }]);
  assert.deepEqual(P.args(q).let_go, [G('web', 'Overlaps.'), G('web-ui', 'Gone with web.')]); assert.deepEqual(P.proposal(dir, B, 'boss', P.args(q), SK).gone, r.gone); // checked again on accept
  assert.match(P.told(q, true, q), /^You accepted your proposal\. You let go web, web-ui: their cards are off the board and their files are deleted\. Do not hand them work\.$/);
  assert.match(P.told(q, false, q, 'Keep them.'), /^You rejected your proposal \(letting go web, web-ui\)\. Their reason: Keep them\. Nothing was written and nobody was let go\.$/);
});

test('self: a manager proposes changes to its own file; You review it like any other; empty members are fine then', () => {
  const W = require('./write'), d2 = fs.mkdtempSync(path.join(os.tmpdir(), 'prs-')), b = { cards: { you: 'you', boss: 'boss' }, parent: { boss: 'you' }, pos: {} };
  try {
    const e = (a, re) => assert.match(P.proposal(d2, b, 'boss', a, SK).error, re);
    e({ members: [] }, /may be empty when you send self/);
    e({ self: { model: 'opus' } }, /boss\.md has parts the board can't keep/); // no file yet
    const s = W.plan(d2, b, 'boss', { description: 'Old.', instructions: 'Old.', model: 'opus', tools: ['Read'], skills: [] }, []); W.accept(d2, s.action, s.fields, s.after, s.hash);
    e({ self: { name: 'x' } }, /name can't be set/);
    e({ self: { skills: ['nope'] } }, /^self: skills/);
    const q = { by: 'boss', ...P.proposal(d2, b, 'boss', { self: { instructions: 'New.', skills: ['lint'] } }, SK) }; // the board adds by, as on accept
    assert.deepEqual([q.members, q.self.instructions, q.self.description, q.self.skills], [[], 'New.', 'Old.', ['lint']]); // left-out fields stay
    const items = P.plans(d2, P.boardWith(b, q), q, SK.map(i => i.id));
    assert.deepEqual(items.map(i => [i.name, i.own, i.self]), [['boss', true, true]]); assert.match(items[0].after, /New\./);
    assert.deepEqual(P.args(q).self, q.self); // You's overrides keep it
    assert.match(P.told(q, true, q), /your own file.*restarts with your new file/);
  } finally { fs.rmSync(d2, { recursive: true, force: true }); }
});
