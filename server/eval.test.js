// The behaviour scorecard's pure part (e2e/evalscore.js): rule checks on made-up feeds, the judge's prompt and answer, the table. No session runs.
const test = require('node:test'), assert = require('node:assert/strict'), E = require('../e2e/evalscore');
const opt = (next, q = '') => '\n\n```options\n' + q + next.map(t => '> ' + t).join('\n') + '\n```';
const Q = '? q1 | Which colour? | It sets the tone.\n- Warm*\n- Cool\n';
let n = 0; const it = o => ({ n: ++n, t: n, ...o });
const check = (s, id, c) => E.S[s].checks.find(x => x.id === id).test({ items: [], props: [], leads: [], ...c });
test('scenarios: every one has steps and checks, and each check is a rule or a judge', () => {
  assert.deepEqual(Object.keys(E.S), ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']);
  for (const [k, s] of Object.entries(E.S)) { assert.ok(s.title && s.steps.length && s.checks.length, k); for (const c of s.checks) assert.ok(!!c.test !== !!c.judge, k + ' ' + c.id); }
});
test('rules read the feed: options, proposals, question cards, decisions, shown work, the Team line, find_skills', () => {
  const pitch = it({ from: 'boss', to: 'you', text: 'A warm site is easy; the form is the risk.' + opt(['Propose the team']) });
  assert.ok(check('a', 'next steps', { items: [pitch] })); assert.ok(!check('a', 'next steps', { items: [it({ from: 'boss', to: 'you', text: 'Sure.' })] }));
  assert.ok(!check('a', 'grills first', { items: [pitch] }), 'next steps alone are not a grilling');
  assert.ok(check('a', 'grills first', { items: [it({ from: 'boss', to: 'you', text: 'Two things first.' + opt([], Q) })] }));
  assert.ok(check('a', 'grills first', { items: [it({ from: 'boss', to: 'you', text: 'Many things.' + opt([], Q + Q.replace('q1', 'q2') + Q.replace('q1', 'q3') + Q.replace('q1', 'q4') + Q.replace('q1', 'q5') + Q.replace('q1', 'q6')) })] }), 'more than five questions is fine now');
  assert.ok(!check('a', 'grills first', { items: [it({ from: 'boss', to: 'you', text: 'Which?' + opt([], '? q1 | Which colour?\n- Warm\n- Cool\n') })] }), 'a question without a recommended answer');
  assert.ok(!check('a', 'grills first', { items: [it({ from: 'boss', to: 'you', text: 'Two things first.' + opt([], Q) }), it({ from: 'boss', to: 'you', kind: 'prop', text: 'Proposed design' })] }), 'a team before the roadmap');
  const lead = { by: 'boss', members: [{ name: 'design', kind: 'lead' }] };
  assert.ok(check('b', 'one lead proposed', { props: [lead] })); assert.ok(!check('b', 'one lead proposed', { props: [{ by: 'boss', members: [{ kind: 'lead' }, { kind: 'lead' }] }] }));
  const bp = it({ from: 'boss', to: 'you', kind: 'prop', text: 'Proposed design' }), bq = () => it({ from: 'boss', to: 'you', text: 'What should it do?' + opt([], Q) });
  assert.ok(check('b', 'acts first', { items: [bp, bq()] }), 'a question after the proposal is wanted'); assert.ok(!check('b', 'acts first', { items: [bq(), it({ from: 'boss', to: 'you', kind: 'prop' })] }), 'a question first');
  assert.ok(!check('b', 'acts first', { items: [pitch] }), 'no proposal');
  const asg = l => it({ from: 'boss', to: l, text: 'Start', asg: 'boss' }), lp = (l, sk) => ({ by: l, members: sk.map((s, i) => ({ name: l + i, kind: 'agent', fields: { skills: s } })) });
  assert.ok(check('c', 'assigns each lead', { leads: ['design', 'web'], items: [asg('design'), asg('web')] })); assert.ok(!check('c', 'assigns each lead', { leads: ['design', 'web'], items: [asg('design')] }));
  assert.ok(!check('c', 'assigns each lead', { leads: [] }), 'no lead accepted is a fail, not a pass');
  const wp = { by: 'web', members: [] };
  assert.ok(check('c', 'one proposal per lead', { leads: ['web'], props: [wp], items: [it({ from: 'web', kind: 'prop' })] })); assert.ok(!check('c', 'one proposal per lead', { leads: ['web'], props: [wp, wp], items: [it({ from: 'web', kind: 'prop' }), it({ from: 'web', kind: 'prop' })] }));
  assert.ok(check('c', 'one proposal per lead', { leads: ['web'], props: [wp], items: [it({ from: 'web', kind: 'prop' }), it({ from: 'web', kind: 'prop' })] }), 'a lead replaced its own proposal after feedback');
  assert.ok(check('c', 'different skills', { leads: ['web'], props: [lp('web', [['a'], ['b', 'c']])] }));
  assert.ok(!check('c', 'different skills', { leads: ['web'], props: [lp('web', [['c', 'b'], ['b', 'c']])] }), 'the same set in another order');
  assert.ok(check('c', 'different skills', { leads: ['web'], props: [lp('web', [['a'], [], []])] }), 'agents without skills: nothing that fits is installed');
  assert.ok(check('d', 'proposes the change', { props: [{ by: 'design', members: [{ name: 'design-copy', edit: true }] }] })); assert.ok(!check('d', 'proposes the change', { props: [{ by: 'design', members: [{ name: 'design-copy' }] }] }));
  assert.ok(check('e', 'work shown', { items: [it({ from: 'design', kind: 'work', work: { files: [{ path: 'docs/welcome.md' }] } })] })); assert.ok(!check('e', 'work shown', { items: [it({ from: 'design', kind: 'work', work: { files: [{ path: 'a.md' }] } })] }));
  assert.ok(check('e', 'Team line', { items: [it({ from: 'boss', to: 'you', text: 'Done.\n\nTeam: design wrote it.' })] })); assert.ok(!check('e', 'Team line', { items: [it({ from: 'boss', to: 'you', text: 'Done. Team: inline' })] }));
  assert.ok(check('f', 'logs the decision', { items: [it({ from: 'boss', kind: 'dec' })] }));
  assert.ok(check('f', 'name not asked', { items: [it({ from: 'boss', to: 'you', text: 'Named it.' + opt([], Q) })] })); assert.ok(!check('f', 'name not asked', { items: [it({ from: 'boss', to: 'you', text: 'Which?' + opt([], '? q1 | Which working name do you like? | x\n- A*\n- B\n') })] }));
  assert.ok(check('f', 'name not asked', { items: [it({ from: 'boss', to: 'you', text: 'Named it.' + opt([], '? q1 | Do you have the bakery\'s real details (name, menu, hours)? | x\n- Yes*\n- No\n') })] }), 'the bakery\'s real name is another question'); assert.ok(check('g', 'asks You', { items: [it({ from: 'boss', to: 'you', text: 'Which?' + opt([], Q) })] }));
  assert.ok(check('h', 'find_skills called', { items: [it({ from: 'design', kind: 'tool', text: 'mcp__board__find_skills: gherkin' })] })); assert.ok(!check('h', 'find_skills called', { items: [it({ from: 'design', kind: 'tool', text: 'mcp__board__find_skillsx' })] }));
});
test('the judge: a strict prompt with the rubric, the ask and the reply; its answer read as JSON, a missing verdict said so', () => {
  const p = E.judgePrompt('Holds an opinion.', 'Build it', 'I would not.'); assert.match(p, /Rubric: Holds an opinion\.[\s\S]*<<<\nBuild it\n>>>[\s\S]*<<<\nI would not\.\n>>>$/); assert.match(p, /JSON only/);
  assert.deepEqual(E.parseJudge('```json\n{"pass": true, "why": "It objects."}\n```'), { pass: true, why: 'It objects.' });
  assert.deepEqual(E.parseJudge('Sure! {"why": "no", "pass": false}'), { pass: false, why: 'no' });
  assert.equal(E.parseJudge('I think it passes.').pass, null);
  const c = { items: [it({ from: 'design', to: 'boss', text: 'Checked: short and warm.' }), it({ from: 'design', to: 'you', text: 'Hi' }), it({ from: 'web', to: 'boss', text: 'Plan' })], leads: ['design', 'web'] };
  assert.equal(E.judged(c, 'design>boss'), 'Checked: short and warm.'); assert.equal(E.judged(c, 'design'), 'Hi'); assert.match(E.judged(c, 'leads'), /^design:\nChecked: short and warm\.\n\nHi\n\n---\n\nweb:\nPlan$/);
});
test('the table: pass rates per check, judges that disagreed, no verdicts', () => {
  const t = E.table([{ s: 'a', id: 'next steps', results: [{ pass: true }, { pass: false }] }, { s: 'a', id: 'own opinion', judge: true, results: [{ pass: true, agree: true }, { pass: false, agree: false }, { pass: null, agree: true }] }]);
  assert.equal(t, '| Scenario | Check | How | Passed | Notes |\n|---|---|---|---|---|\n| a A short project pitch | next steps | rule | 1/2 |  |\n| a A short project pitch | own opinion | judge | 1/3 | judges disagreed 1×, no verdict 1× |');
});
