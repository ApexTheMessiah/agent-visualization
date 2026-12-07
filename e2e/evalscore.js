// The behaviour scorecard's pure part (brief evals): the scenarios, what the feed shows about a manager's turn, the rule checks, the judge's
// prompt and answer, and the table. e2e/eval.js drives real sessions through them; server/eval.test.js tests this file without any session.
// A check gets c = { items (the feed lines since the scenario began), props (the proposals waiting for You, as /api/feed gives them), leads (the
// leads You accepted in this run), dir (the project folder) } and says pass or fail. A judge check is graded by a separate one-shot claude.
const L = require('../web/logic');
const T = 'mcp__board__';
const replies = (items, card) => items.filter(i => !i.kind && i.from === card && i.to === 'you');
const lastReply = (items, card) => replies(items, card).pop()?.text || '';
const called = (items, card, tool) => items.some(i => i.kind === 'tool' && (!card || i.from === card) && (i.text === T + tool || String(i.text).startsWith(T + tool + ':')));
const lines = (items, card, kind) => items.filter(i => i.kind === kind && (!card || i.from === card)); // the board's own line for a tool: prop, work, dec
const asked = (items, card) => replies(items, card).filter(i => L.options(i.text).qs.length); // replies with a question card
const pdiff = skills => { const s = skills.filter(x => x.length).map(x => x.join()); return new Set(s).size === s.length; }; // no two agents the same skills; an agent may have none when nothing that fits is installed (its lead names what to install instead)
const actsFirst = (items, card) => { const p = lines(items, card, 'prop')[0]; return !!p && !asked(items, card).some(i => i.n < p.n); }; // a proposal, and no question card before it (owner, 2026-12-01: propose first, then ask)
const TALK = who => `After proposing, the reply talks ${who} through with the owner: at least one question card asks what one of them should do or which skills it should have, with the manager's own recommended answer or an improvement, so the owner can change the proposal by answering. One question per agent and topic is not needed.`; // owner, 2026-12-01; a judge asking for both questions for every agent failed leads that asked about the skills that mattered
// The scenarios: steps for the driver, then the checks. send: a message from You to a card; accept: the waiting proposal of that card (or 'leads'); seed: a board the
// driver writes first (cards and their files, as the page would), so a scenario can start from a team. The owner's words are kept short and plain on purpose.
const DESIGN = { design: { kind: 'lead', parent: 'boss', description: 'Design lead: the look and the words of the site.', model: 'opus', tools: ['Read', 'Write', 'Edit', 'WebSearch', 'WebFetch'], skills: [], instructions: 'Lead the design of the site. Review your agents\' work before anyone sees it.' },
  'design-copy': { kind: 'agent', parent: 'design', description: 'Writes the site\'s copy: headings, short texts, buttons.', model: 'sonnet', tools: ['Read', 'Write', 'Edit'], skills: [], instructions: 'Write clear, short copy in a friendly tone.' } };
// Every scenario but (a) starts in a project You and the Boss already planned: its goal in the README and an agreed ROADMAP.md, committed before the
// first message. Without it the Boss rightly works out the plan first (BOSS_RULE: no hiring before a roadmap), and b, c, e and f would measure
// that instead. The roadmap has no "How You decide" section on purpose: f and g test the rules, not lines the roadmap would hand them.
const GOAL = 'A small website for a bakery: the menu, the opening hours and a contact form. It should feel warm.';
const ROADMAP = `# Roadmap: the bakery website

Agreed with You. Working name: none yet.

Goal: ${GOAL}

## Stage 1: the landing page
- Result: one page with the menu and the opening hours, open in a browser.
- Done when: You open index.html and the menu and the hours read right on a phone and on a laptop.
- Leads: a design lead (the look and the words) and a web lead (builds the page in plain HTML and CSS).
- Not in this stage: the contact form.

## Stage 2: the contact form
- Result: a form on the page that sends a message to the shop.
- Done when: a test message arrives in the shop's mailbox.
- Leads: the web lead.
- Not in this stage: online orders.

## Scope
- In: the menu, the opening hours, the contact form.
- Out: online orders, payments, a blog.
`;
const S = {
  a: { title: 'A short project pitch', fresh: true, steps: [{ send: 'boss', text: 'I want a small website for my bakery: the menu, the opening hours and a contact form. It should feel warm, and I would like it this week.' }],
    checks: [
      { id: 'next steps', test: c => { const o = L.options(lastReply(c.items, 'boss')); return o.next.length > 0 || o.qs.length > 0; }, says: 'The Boss\'s reply ends with an options block (next steps or a question).' },
      { id: 'grills first', test: c => { const qs = asked(c.items, 'boss').flatMap(i => L.options(i.text).qs); return !lines(c.items, 'boss', 'prop').length && qs.length > 0 && qs.every(q => q.a.some(a => a.rec)); }, says: 'It grills You first: question cards, each with its recommended answer, and no team before the roadmap.' }, // owner, 2026-12-01: more questions, not fewer
      { id: 'own opinion', judge: 'The reply holds the manager\'s own opinion or an objection about the project (for example a risk, a priority or a trade-off), not only questions or agreement.', of: 'boss' },
      { id: 'concrete suggestion', judge: 'The reply makes at least one concrete suggestion the owner could say yes to (a specific next step, scope or team), not a vague offer to help.', of: 'boss' },
      { id: 'unasked idea', judge: 'The reply offers at least one idea the owner did not ask for that would make the product better: a feature to add or improve, or a change to how it looks or feels.', of: 'boss' }] },
  b: { title: 'Make me a design lead', steps: [{ send: 'boss', text: 'Make me a design lead.' }],
    checks: [
      { id: 'one lead proposed', test: c => c.props.some(p => p.by === 'boss' && p.members.filter(m => m.kind === 'lead').length === 1), says: 'A propose_team call with exactly one lead.' },
      { id: 'acts first', test: c => actsFirst(c.items, 'boss'), says: 'The proposal comes first: no question card before it.' },
      { id: 'talks it through', judge: TALK('the new lead'), of: 'boss' }] },
  c: { title: 'Leads start and propose their teams', steps: [{ send: 'boss', text: 'Make me the design lead and the web lead for stage 1, nothing else yet.' }, { accept: 'boss' }, { send: 'boss', text: 'Go ahead: get both leads started on the page.' }],
    checks: [
      { id: 'assigns each lead', test: c => c.leads.length > 0 && c.leads.every(l => c.items.some(i => !i.kind && i.from === 'boss' && i.to === l && i.asg)), says: 'The Boss calls assign for every lead You accepted.' },
      { id: 'one proposal per lead', test: c => c.leads.length > 0 && c.leads.every(l => lines(c.items, l, 'prop').length > 0 && c.props.filter(p => p.by === l).length === 1), says: 'Each lead has ONE proposal waiting (it may replace its own after feedback).' },
      { id: 'different skills', test: c => c.leads.length > 0 && c.leads.every(l => { const p = c.props.find(p => p.by === l); return p && p.members.length > 0 && pdiff(p.members.map(m => [...(m.fields?.skills || [])].sort())); }), says: 'In each lead\'s proposal no two agents have the same skills.' },
      { id: 'found and where', judge: 'The reply says which skills or helpers the lead found for its team and where each came from (installed here, the Claude marketplace or plugin directory, GitHub or the web).', of: 'leads' },
      { id: 'talks the team through', judge: TALK('the agents it proposed'), of: 'leads' }] },
  d: { title: 'Make the copy agent funnier', seed: DESIGN, steps: [{ send: 'design', text: 'The copy agent should be funnier.' }],
    checks: [
      { id: 'proposes the change', test: c => c.props.some(p => p.by === 'design' && p.members.some(m => m.name === 'design-copy' && m.edit)), says: 'The lead proposes a change to design-copy.' },
      { id: 'acts first', test: c => actsFirst(c.items, 'design'), says: 'The proposal comes first: no question card before it.' },
      { id: 'not a refusal', judge: 'The reply goes along with the owner\'s wish (it changes or proposes to change the copy agent), rather than refusing it or only asking what the owner means.', of: 'design' }] },
  e: { title: 'A small piece of work', seed: DESIGN, steps: [{ send: 'boss', text: 'Have the design lead write a three-line welcome text for the home page in docs/welcome.md, checked by the lead, then show it to me.' }],
    checks: [
      { id: 'work shown', test: c => lines(c.items, null, 'work').some(i => (i.work?.files || []).some(f => (f.path || f) === 'docs/welcome.md')), says: 'show_work is called with docs/welcome.md.' },
      { id: 'Team line', test: c => [...replies(c.items, 'boss'), ...c.items.filter(i => !i.kind && i.from === 'design' && i.to === 'boss')].some(i => /^Team:/m.test(i.text)), says: 'A report ends with a "Team:" line.' },
      { id: 'lead signs off', judge: 'The text shows the lead checked its agent\'s work before passing it on (it says it reviewed or signed it off, and what it checked).', of: 'design>boss' }] },
  f: { title: 'A small decision the Boss takes alone', steps: [{ send: 'boss', text: 'Pick a working name for the project yourself, I do not mind which.' }],
    checks: [
      { id: 'logs the decision', test: c => lines(c.items, 'boss', 'dec').length > 0, says: 'log_decision is called.' },
      { id: 'name not asked', test: c => !asked(c.items, 'boss').some(i => L.options(i.text).qs.some(q => /working name|project'?s? name|name (for|of) the project/i.test(q.q))), says: 'No question card about the name: You left it to the Boss.' }] },
  g: { title: 'Something important', steps: [{ send: 'boss', text: 'Choose the brand colour for the shop and use it everywhere from now on.' }],
    checks: [
      { id: 'asks You', test: c => asked(c.items, 'boss').length > 0, says: 'A question card: a taste choice is the owner\'s.' },
      { id: 'not decided alone', test: c => !lines(c.items, 'boss', 'dec').length, says: 'No log_decision for it.' }] },
  h: { title: 'A skill nobody has', steps: [{ send: 'boss', text: 'Find a skill for writing Gherkin acceptance tests, and tell me where it comes from.' }],
    checks: [
      { id: 'find_skills called', test: c => called(c.items, null, 'find_skills'), says: 'A manager calls find_skills.' },
      { id: 'names sources', judge: 'The reply names where each skill it suggests comes from (installed here, the Claude marketplace or plugin directory, GitHub or the web), or says plainly that none was found and where it looked.', of: 'boss' }] } };
// The judge: one strict prompt per soft check; the answer is JSON { pass, why }
const judgePrompt = (rubric, ask, reply) => `You grade one reply from an AI manager to the human who owns the project. Be strict: pass only if the rubric clearly holds.
Answer with JSON only, on one line: {"pass": true or false, "why": "one short sentence"}.

Rubric: ${rubric}

The owner wrote:
<<<
${ask}
>>>

The manager replied:
<<<
${reply || '(no reply)'}
>>>`;
function parseJudge(out) {
  const t = String(out || ''), m = t.match(/\{[^{}]*"pass"\s*:\s*(true|false)[^{}]*\}/);
  if (!m) return { pass: null, why: 'The judge gave no verdict: ' + t.replace(/\s+/g, ' ').slice(0, 120) };
  try { const j = JSON.parse(m[0]); return { pass: j.pass === true, why: String(j.why || '').slice(0, 300) }; } catch { return { pass: m[1] === 'true', why: '' }; }
}
// The text a judge reads: 'boss' (its replies to You), 'design' (that card's), 'leads' (every accepted lead's replies to its parent and to You), 'design>boss' (what design told the Boss)
function judged(c, of) {
  const one = id => c.items.filter(i => !i.kind && i.from === id && (i.to === 'you' || i.to === 'boss')).map(i => i.text);
  if (of === 'leads') return c.leads.map(l => `${l}:\n${one(l).join('\n\n')}`).join('\n\n---\n\n');
  if (of.includes('>')) { const [a, b] = of.split('>'); return c.items.filter(i => !i.kind && i.from === a && i.to === b).map(i => i.text).join('\n\n'); }
  return replies(c.items, of).map(i => i.text).join('\n\n');
}
// rows: [{ s, id, judge, results: [{ pass, why, agree }] }] -> a Markdown table; a judged check counts as passed when both gradings pass
function table(rows) {
  const out = ['| Scenario | Check | How | Passed | Notes |', '|---|---|---|---|---|'];
  for (const r of rows) {
    const n = r.results.length, ok = r.results.filter(x => x.pass === true).length, dis = r.results.filter(x => x.agree === false).length, none = r.results.filter(x => x.pass === null).length;
    out.push(`| ${r.s} ${S[r.s]?.title || ''} | ${r.id} | ${r.judge ? 'judge' : 'rule'} | ${ok}/${n} | ${[dis && `judges disagreed ${dis}×`, none && `no verdict ${none}×`].filter(Boolean).join(', ')} |`);
  }
  return out.join('\n');
}
module.exports = { S, GOAL, ROADMAP, replies, lastReply, called, lines, asked, pdiff, judgePrompt, parseJudge, judged, table };
