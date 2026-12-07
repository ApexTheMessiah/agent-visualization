const test = require('node:test'), assert = require('node:assert');
const L = require('./logic');

const board = () => ({ cards: { you: 'you', boss: 'boss', design: 'lead', qa: 'lead', 'design-icons': 'agent', 'qa-e2e': 'agent', 'ops-x': 'agent' },
  parent: { boss: 'you', design: 'boss', qa: 'you', 'design-icons': 'design', 'qa-e2e': 'qa', 'ops-x': null }, pos: {} });

test('role limits', () => {
  const b = board();
  assert.equal(L.refuse(b, 'you', 'boss'), 'that line already exists.');
  assert.equal(L.refuse(b, 'you', 'design'), null);
  assert.equal(L.refuse(b, 'boss', 'ops-x'), null); // boss -> agent with no lead
  assert.equal(L.refuse(b, 'design', 'qa-e2e'), null);
  assert.match(L.refuse(b, 'you', 'ops-x'), /not straight to you/);
  assert.match(L.refuse(b, 'design', 'qa'), /not to another lead/);
  assert.match(L.refuse(b, 'design', 'boss'), /only to you/);
  assert.match(L.refuse(b, 'ops-x', 'qa-e2e'), /agents cannot/);
  assert.match(L.refuse(b, 'boss', 'you'), /top/);
  assert.match(L.refuse(b, 'qa', 'qa'), /itself/);
});

test('one parent: wiring re-routes, never adds a second line', () => {
  const b = L.wire(board(), 'boss', 'qa');
  assert.equal(b.parent.qa, 'boss');
  assert.equal(Object.keys(b.parent).filter(k => k === 'qa').length, 1);
});

test('mode follows the lines from You', () => {
  assert.equal(L.mode(L.fresh()).mode, 'boss');
  assert.equal(L.mode(board()).mode, 'direct');
  assert.equal(L.mode({ ...board(), parent: { boss: null } }).mode, 'none');
});

test('removing a card frees its children', () => {
  const b = L.remove(board(), ['boss']);
  assert.ok(!('boss' in b.cards));
  assert.equal(b.parent.design, null);
  assert.equal(L.valid(b) !== null, true);
});

test('valid() is the trust boundary', () => {
  assert.deepEqual(L.valid(L.fresh()), L.fresh());
  assert.equal(L.valid(null), null);
  assert.equal(L.valid({ cards: { boss: 'boss' } }), null, 'needs You');
  assert.deepEqual(L.valid({ ...L.fresh(), effort: { boss: 'high', you: 'low', zz: 'max' } }).effort, { boss: 'high' }, 'effort: a known level, for a Boss or lead only');
  assert.equal(L.valid({ ...L.fresh(), effort: { boss: 'turbo' } }).effort, undefined);
  assert.equal(L.valid({ cards: { you: 'you', x: 'boss' } }), null, 'boss only by id');
  assert.equal(L.valid({ cards: { you: 'you', 'Bad Name': 'lead' } }), null);
  assert.equal(L.valid({ cards: { you: 'you', '../x': 'agent' } }), null);
  assert.equal(L.valid({ cards: { you: 'you', a1: 'agent' }, parent: { a1: 'you' } }), null, 'role limit');
  assert.equal(L.valid({ cards: { you: 'you', a1: 'agent' }, parent: { a1: 'ghost' } }), null);
  assert.equal(L.valid({ cards: { you: 'you', a1: 'agent' }, pos: { a1: { x: 'x', y: 1 } } }), null);
  assert.equal(L.valid(JSON.parse('{"cards":{"you":"you","__proto__":"lead"}}')), null, 'a posted __proto__ id is refused');
  assert.deepEqual(L.valid({ cards: { you: 'you', a1: 'agent' }, pos: { a1: { x: 1.4, y: 2 } }, feedMin: true }), { cards: { you: 'you', a1: 'agent' }, parent: {}, pos: { a1: { x: 1, y: 2 } }, feedMin: true });
});

test('layout: parents over children, stacked agents, bench and strip', () => {
  const b = board(); b.cards.sec = 'lead'; b.parent.sec = null;
  const { pos, bench, strip } = L.layout(b);
  assert.ok(pos.you.y < pos.boss.y && pos.boss.y < pos.design.y);
  assert.equal(pos['design-icons'].stack, true);
  assert.ok(pos['design-icons'].y > pos.design.y + pos.design.h);
  assert.equal(pos['ops-x'].bench, true);
  assert.equal(pos.sec.loose, true);
  assert.ok(bench && strip && strip.x >= bench.x + bench.w);
  // You is centred over its two children (boss subtree and qa)
  assert.ok(Math.abs(pos.you.cx - (pos.boss.cx + pos.qa.cx) / 2) < 1e-9);
});

test('layout: drag overrides win and agents under a loose lead stay stacked under it, inside the strip', () => {
  const b = board(); b.pos = { qa: { x: 900, y: 10 } }; b.parent.design = null;
  const { pos } = L.layout(b);
  assert.equal(pos.qa.x, 900); assert.equal(pos.qa.cx, 900 + pos.qa.w / 2);
  assert.equal(pos.design.loose, true);
  const { pos: p2, strip } = L.layout(b), ic = p2['design-icons'];
  assert.ok(ic.stack && ic.y > p2.design.y + p2.design.h && ic.y + ic.h <= strip.y + strip.h, 'the agent is under its lead and inside the strip');
  assert.ok(Object.keys(b.cards).every(id => p2[id]), 'every card has a place');
});

test('layout grow: a taller card pushes down what hangs under it; no grow is the old layout', () => {
  const b = board(), g = { boss: 20, design: 24, 'design-icons': 30, 'ops-x': 10 }, a = L.layout(b), z = L.layout(b, g);
  assert.deepEqual(L.layout(b, {}), a);
  assert.equal(z.pos.boss.h, a.pos.boss.h + 20); assert.equal(z.pos.design.y, a.pos.design.y + 20);
  assert.equal(z.pos['design-icons'].y, a.pos['design-icons'].y + 20 + 24);
  assert.equal(z.bench.h, a.bench.h + 10); assert.equal(z.pos['ops-x'].h, a.pos['ops-x'].h + 10);
  const s = board(); s.cards.ux = 'agent'; s.parent.ux = 'design'; const t = L.layout(s, { 'design-icons': 30 }), u = L.layout(s);
  assert.equal(t.pos.ux.y, u.pos.ux.y + 30, 'the next stacked agent moves down by the growth');
});

test('skill chips: the name after the colon; the first two, then how many more', () => {
  assert.equal(L.skillName('superpowers:brainstorming'), 'brainstorming'); assert.equal(L.skillName('grilling'), 'grilling');
  assert.deepEqual(L.chips(['a', 'b', 'c', 'd']), { show: ['a', 'b'], more: 2 });
  assert.deepEqual(L.chips(['a']), { show: ['a'], more: 0 }); assert.deepEqual(L.chips([]), { show: [], more: 0 });
});

test('staged skills: add, remove, undo either; apply to a file list; count', () => {
  let st = L.stage({}, 'qa', 'p:x', true);
  assert.deepEqual(st, { qa: { add: ['p:x'], del: [] } });
  st = L.stage(st, 'qa', 'grilling', false); st = L.stage(st, 'boss', 'y', true);
  assert.equal(L.stageCount(st), 3);
  assert.deepEqual(L.staged(['grilling', 'z'], st.qa), ['z', 'p:x']);
  assert.deepEqual(L.staged(['a'], undefined), ['a']);
  const u = L.stage(L.stage(st, 'qa', 'grilling', true), 'qa', 'p:x', false); // undo both: the card drops out, the old object is untouched
  assert.deepEqual(u, { boss: { add: ['y'], del: [] } }); assert.equal(L.stageCount(st), 3);
  assert.deepEqual(L.stage({}, 'qa', 'a', true).qa, L.stage(L.stage({}, 'qa', 'a', true), 'qa', 'a', true).qa, 'staging twice adds once');
  const w = { qa: { add: ['a', 'b'], del: ['c'] }, boss: { add: ['y'], del: [] } }; // written: qa's a and c; b was staged after the review
  assert.deepEqual(L.unstage(w, 'qa', { add: ['a'], del: ['c'] }), { qa: { add: ['b'], del: [] }, boss: { add: ['y'], del: [] } }); assert.deepEqual(L.unstage(w, 'boss', { add: ['y'], del: [] }), { qa: w.qa }); assert.deepEqual(L.unstage(w, 'zz', { add: [], del: [] }), w);
});

test('work: grouped by presenter, newest group first; waiting means to You and unanswered; clip', () => {
  const it = (id, by, to, state = null) => ({ id, by, to, state });
  const g = L.workBy([it('a', 'web', 'you'), it('b', 'boss', 'you', 'ok'), it('c', 'web', 'boss')]);
  assert.deepEqual(g.map(x => [x.by, x.items.map(i => i.id)]), [['web', ['a', 'c']], ['boss', ['b']]]);
  assert.deepEqual(L.workWaiting([it('a', 'web', 'you'), it('b', 'boss', 'you', 'fb'), it('c', 'web', 'boss')]).map(i => i.id), ['a']);
  const r = (id, n, title) => ({ id, n, by: 'web', to: 'you', title, state: null }), rs = [r('h2', 5, 'Home'), r('p', 4, 'Pricing'), r('h1', 2, 'Home')];
  assert.deepEqual(L.workWaiting(rs).map(i => i.id), ['h2', 'p'], 'an older round of the same title does not wait'); assert.equal(L.workOld(rs, rs[2]), true);
  assert.deepEqual(L.clip('abcdef', 4), { t: 'abcd', cut: 6 }); assert.deepEqual(L.clip('ab', 4), { t: 'ab', cut: 0 });
});

test('loadouts: compare and copy, a bare name matching a plugin id', () => {
  assert.ok(L.sameSkill('grilling', 'sp:grilling') && L.sameSkill('a:x', 'a:x') && !L.sameSkill('a:x', 'b:x'));
  const l = L.loadout(['grilling', 'docs', 'a:x'], ['sp:grilling', 'tests', 'b:x']);
  assert.deepEqual(l, { only: ['docs', 'a:x'], both: ['grilling'], other: ['tests', 'b:x'] });
  assert.deepEqual(L.copyPlan(['grilling', 'docs'], ['sp:grilling', 'tests'], false), { add: ['tests'], del: [] });
  assert.deepEqual(L.copyPlan(['grilling', 'docs'], ['sp:grilling', 'tests'], true), { add: ['tests'], del: ['docs'] });
  assert.deepEqual(L.copyPlan([], [], true), { add: [], del: [] });
  const st = { add: ['tdd', 'a:x'], del: ['grilling'] }; // a staged entry matches an id by the same rule: bare tdd is superp:tdd, a:x is not b:x
  assert.equal(L.stagedOf(st, 'superp:tdd'), 'tdd'); assert.equal(L.stagedOf(st, 'b:x'), undefined); assert.equal(L.stagedOf(st, 'sp:grilling', 'del'), 'grilling'); assert.equal(L.stagedOf(undefined, 'tdd'), undefined);
});

test('reportMd: what was measured, nothing for what was not', () => {
  const f = { name: id => id === 'boss' ? 'Boss' : id, date: t => 'D' + t, tok: n => n + 't', cost: n => '$' + n };
  const full = L.reportMd({ id: 'r1', t: 2, from: 1, by: 'you', summary: 'Merged 1 file', branch: 'board/x', into: 'main', totals: { files: 1, add: 3, del: 1, tok: 10, cost: 0.5, turns: 2, work: 1, approved: 1, feedback: 0, decisions: 1, hires: 1, fires: 0 },
    files: [{ path: 'a.js', add: 3, del: 1, state: 'M' }, { path: 'b.png', add: null, del: null, state: 'A' }], cards: { boss: { tok: 10, cost: 0.5, turns: 2 } }, work: [{ by: 'boss', to: 'you', title: 'Home', round: 2, state: 'ok' }],
    decisions: [{ what: 'Blue', why: 'Logo' }], skills: { web: { tdd: 2 } }, proposals: [{ by: 'boss', tpl: 'Core', hires: ['web'], changes: [], fires: [], self: false }] }, f);
  for (const l of ['# Run report: D2', '- Merged by You · board/x → main · run from D1', '- Files: 1 (+3 −1)', '- Turns 2 · tokens 10t · cost $0.5', '| Boss | 2 | 10t | $0.5 |', '- A b.png (binary)', '- Home (Boss → You, round 2): approved', '- Blue: Logo', '- Boss (template Core): hired web', '- web: tdd ×2'])
    assert.ok(full.includes(l), l);
  const bare = L.reportMd({ id: 'r2', t: 2, by: 'boss', summary: 'Merged', totals: { hires: 0, fires: 0 }, cards: {}, skills: {}, proposals: [] }, f);
  assert.ok(!/Files|Turns|Per card|Work shown|Decisions/.test(bare), 'unmeasured parts are left out'); assert.ok(bare.includes('- Merged by Boss'));
});

test('options: the last options block becomes question cards (details, one answer per line) and next steps; the text loses it', () => {
  const t = 'Two questions.\n\n```options\n? Q1 | Which mic? | It needs one input.\n- Default* | Whatever Windows has set.\n- Pick each time | One more click | at start.\n- \n? Q2 | Model? | opus | sonnet*\n?  | no id | x\n- y\n? Q3 | No answers | none\n> Write the plan\n>   \nnoise\n```';
  const o = L.options(t);
  assert.equal(o.text, 'Two questions.');
  assert.deepEqual(o.qs, [
    { id: 'Q1', q: 'Which mic?', d: 'It needs one input.', a: [{ t: 'Default', d: 'Whatever Windows has set.', rec: true }, { t: 'Pick each time', d: 'One more click | at start.', rec: false }] },
    { id: 'Q2', q: 'Model?', d: '', a: [{ t: 'opus', d: '', rec: false }, { t: 'sonnet', d: '', rec: true }] }]); // the older one-line form
  assert.deepEqual(o.next, ['Write the plan']);
  assert.deepEqual(L.options('plain'), { text: 'plain', qs: [], next: [] });
  assert.match(L.OPTIONS_RULE, /```options[\s\S]*- The default one\*/);
});

test('work v2: earlier rounds (same title, same presenter) newest first; pins as the numbered lines the manager gets', () => {
  const it = (n, by, title) => ({ n, by, title }), items = [it(5, 'design', 'Home'), it(4, 'web', 'Home'), it(3, 'design', 'Home'), it(2, 'design', 'Logo'), it(1, 'design', 'Home')];
  assert.deepEqual(L.workRounds(items, items[0]).map(i => i.n), [3, 1]); assert.deepEqual(L.workRounds(items, items[2]).map(i => i.n), [1]); assert.deepEqual(L.workRounds(items, items[3]), []);
  const F = [{ path: 'mock/a/home.html', type: 'html' }, { path: 'shot.png', type: 'image' }];
  assert.deepEqual(L.pinLines([{ path: 'mock/a/home.html', x: 0.32, y: 410, w: 1280, text: 'the button sits too low' }, { path: 'shot.png', x: 0.005, y: 0, w: 640, text: 'dark' }, { path: 'shot.png', text: 'crop it' }], F),
    ['1. mock/a/home.html, 32% from the left, 410 px from the top, at 1280 px wide: the button sits too low', '2. shot.png, 1% from the left, 0 px from the top, with the image shown 640 px wide: dark', '3. shot.png, the whole file: crop it']);
});

test('diff rows: lines removed before added, changed words marked, ends and line endings ignored', () => {
  const v = r => r.rows.map(x => x.op + x.parts.map(p => p.hl ? `[${p.t}]` : p.t).join(''));
  assert.deepEqual(v(L.rows('a\nkeep the red fox\nz', 'a\nkeep the blue fox\nnew\nz')), [' a', '-keep the [red] fox', '+keep the [blue] fox', '+new', ' z']);
  assert.deepEqual(v(L.rows('a\nb\nc', 'a\nc')), [' a', '-b', ' c']);
  const r = L.rows('x\r\ny', 'x\ny'); assert.deepEqual([r.add, r.del], [0, 0]);
  assert.deepEqual(L.diff(['a', 'b'], ['b', 'c']).map(x => x.op + x.t), ['-a', ' b', '+c']);
});

test('md: headings, bold, code, lists, tables and fences; anything else stays as written', () => {
  const t =(x, b) => x.map(p => (p.b ? 'B' : '') + (p.code ? 'C' : '') + p.t).join('');
  const b = L.md('## Done\nI read **SPEC.md** and `x.py`.\nSecond line.\n\n- one\n  - two\n1. first\n| a | b |\n|---|---|\n```\nraw **x**\n```\n---\n2 * 3 = 6');
  assert.deepEqual(b.map(x => x.k), ['h', 'p', 'ul', 'ol', 'code', 'code', 'hr', 'p']);
  assert.equal(t(b[0].inl), 'Done');
  assert.equal(t(b[1].inl), 'I read BSPEC.md and Cx.py.\nSecond line.');
  assert.deepEqual(b[2].items.map(i => [i.lv, t(i.inl)]), [[0, 'one'], [1, 'two']]);
  assert.equal(b[4].t, '| a | b |\n|---|---|'); assert.equal(b[5].t, 'raw **x**');
  assert.equal(t(b[7].inl), '2 * 3 = 6');
  assert.equal(t(L.md('**`bold code`** and **unclosed')[0].inl), 'BCbold code and **unclosed');
  assert.deepEqual(L.md('```\nnever closed').map(x => [x.k, x.t]), [['code', 'never closed']]);
});

test('md full: tables with header cells and alignment, links (http and https only), italics, quotes, task items, a fence language', () => {
  const t = x => x.map(p => (p.b ? 'B' : '') + (p.i ? 'I' : '') + (p.code ? 'C' : '') + (p.href ? `<${p.href}>` : '') + p.t).join('');
  const tb = L.md('| Card | Tokens |\n|:---|---:|\n| **Boss** | 12 |\n| a \\| b |\n\nafter', true);
  assert.deepEqual(tb.map(x => x.k), ['table', 'p']);
  assert.deepEqual(tb[0].head.map(t), ['Card', 'Tokens']); assert.deepEqual(tb[0].align, ['left', 'right']);
  assert.deepEqual(tb[0].rows.map(r => r.map(t)), [['BBoss', '12'], ['a | b', '']]);
  assert.deepEqual(L.md('| no | separator |\n| just | pipes |', true).map(x => [x.k, x.t]), [['code', '| no | separator |\n| just | pipes |']], 'not a table: stays as written');
  assert.equal(L.md('| a |\n|---|', false)[0].k, 'code', 'the old page keeps tables as text');
  const ln = L.md('See [the spec](https://x.dev/a?b=1) and http://y.io/p. Not [this](javascript:alert(1)) or [ftp](ftp://z).', true)[0].inl;
  assert.equal(t(ln), 'See <https://x.dev/a?b=1>the spec and <http://y.io/p>http://y.io/p. Not [this](javascript:alert(1)) or [ftp](ftp://z).');
  assert.equal(t(L.md('*one* and _two_, not 2 * 3 * 4, snake_case_name or a*b*c', true)[0].inl), 'Ione and Itwo, not 2 * 3 * 4, snake_case_name or a*b*c');
  assert.equal(t(L.md('**bold** *it* `co*de*`', true)[0].inl), 'Bbold Iit Cco*de*');
  const q = L.md('> Quoted **line**\n> - item\nplain', true);
  assert.deepEqual(q.map(x => x.k), ['q', 'p']); assert.deepEqual(q[0].blocks.map(x => x.k), ['p', 'ul']); assert.equal(t(q[0].blocks[0].inl), 'Quoted Bline');
  const tl = L.md('- [ ] to do\n- [x] done\n- plain', true)[0].items;
  assert.deepEqual(tl.map(i => [i.task, t(i.inl)]), [[false, 'to do'], [true, 'done'], [undefined, 'plain']]);
  assert.deepEqual(L.md('```js\nlet a\n```', true)[0], { k: 'code', t: 'let a', lang: 'js' });
  assert.equal(t(L.md('> [x] odd **unclosed', true)[0].blocks[0].inl), '[x] odd **unclosed', 'what it does not understand stays as written');
  assert.deepEqual(L.md('- [ ] x\n> q', false).map(x => x.k), ['ul', 'p'], 'the old page: no quotes, no tasks');
});

test('dictInsert: at the cursor, with spaces where words meet, a capital at the start and after a full stop, removable exactly', () => {
  const d = (v, s, e, t, l) => { const r = L.dictInsert(v, s, e, t, l); return r.v.slice(0, r.c) + '|' + r.v.slice(r.c); };
  assert.equal(d('', 0, 0, ' hello there '), 'Hello there|');
  assert.equal(d('I said', 6, 6, 'more'), 'I said more|');
  assert.equal(d('Done.', 5, 5, 'next step'), 'Done. Next step|');
  assert.equal(d('Done. ', 6, 6, 'next'), 'Done. Next|');
  assert.equal(d('Why? ok', 4, 4, 'then'), 'Why? Then| ok');
  assert.equal(d('line one\n', 9, 9, 'two'), 'line one\nTwo|');
  assert.equal(d('make it bigger', 8, 8, 'much'), 'make it much| bigger', 'in the middle: a space on both sides');
  assert.equal(d('make it bigger', 5, 7, 'the icons'), 'make the icons| bigger', 'a selection is replaced');
  assert.equal(d('Fine', 4, 4, ', thanks'), 'Fine, thanks|', 'no space before a comma');
  assert.equal(d('Hello', 0, 0, 'well'), 'Well| Hello');
  assert.equal(d('(', 1, 1, 'aside'), '(aside|', 'no space after an opening bracket');
  assert.equal(d('Tamam.', 6, 6, 'iyi', 'tr-TR'), 'Tamam. İyi|', 'Turkish capital i');
  assert.equal(d('', 0, 0, 'über', 'de-DE'), 'Über|');
  assert.equal(d('', 0, 0, 'x', 'not a tag!!'), 'X|', 'a language the browser does not know');
  const r = L.dictInsert('one two', 3, 3, 'and a half'); assert.equal(r.v, 'one and a half two'); assert.equal(r.v.slice(0, r.a) + r.v.slice(r.z), 'one two', 'a..z takes the words out again');
  assert.deepEqual(L.dictInsert('abc', 1, 1, '   '), { v: 'abc', a: 1, z: 1, c: 1 });
});

test('chat helpers: day labels, the last message to a card, a quote, the / menu filter', () => {
  const at = (d, h) => new Date(2026, 10, d, h).getTime(), fmt = t => 'D' + new Date(t).getDate();
  assert.deepEqual([at(30, 0), at(29, 23), at(29, 0), at(28, 12), at(31 - 30 + 30, 23)].map(t => L.dayLabel(t, at(30, 9), fmt)), ['Today', 'Yesterday', 'Yesterday', 'D28', 'D1']);
  const it = (n, from, to, text, o = {}) => ({ n, from, to, text, ...o });
  const f = [it(1, 'you', 'design', 'About design-icons: bigger icons'), it(2, 'you', 'design', 'hello lead'), it(3, 'design', 'you', 'ok'), it(4, 'you', 'design', 'Accepted', { board: true }), it(5, 'you', 'boss', 'to boss')];
  assert.equal(L.recall(f, 'design', 'design'), 'hello lead'); assert.equal(L.recall(f, 'design-icons', 'design'), 'bigger icons');
  assert.equal(L.recall(f, 'boss', 'boss'), 'to boss'); assert.equal(L.recall(f, 'design-copy', 'design'), null);
  assert.equal(L.quote('a\n\nb  \n'), '> a\n>\n> b\n\n');
  const P = [{ t: 'Status: where does the work stand?' }, { t: 'Suggest skills for your team' }];
  const fl = ['src/app.js', 'docs/logo-notes.md', 'logo.png', 'web/img/logo.svg', 'README.md'];
  assert.deepEqual(L.fileMatch(fl, 'logo'), ['logo.png', 'docs/logo-notes.md', 'web/img/logo.svg'], '@: a name that starts with it, shallower paths first'); assert.deepEqual(L.fileMatch(fl, 'notes'), ['docs/logo-notes.md']); assert.deepEqual(L.fileMatch(fl, 'docs'), ['docs/logo-notes.md'], 'a path last'); assert.deepEqual(L.fileMatch(fl, 'img'), ['web/img/logo.svg']); assert.equal(L.fileMatch(fl, '').length, 5); assert.equal(L.fileMatch(fl, 'o', 1).length, 1);
  assert.deepEqual(L.atTok('see @lo', 7), { q: 'lo', a: 4, z: 7 }); assert.deepEqual(L.atTok('@', 1), { q: '', a: 0, z: 1 }); assert.equal(L.atTok('mail a@b', 8), null, 'not inside a word'); assert.equal(L.atTok('@lo x', 5), null);
  assert.equal(L.slashMatch(P, '').length, 2); assert.deepEqual(L.slashMatch(P, ' SKILL').map(x => x.t), ['Suggest skills for your team']); assert.equal(L.slashMatch(P, 'zzz').length, 0);
});

test('palette rank: exact, then prefix, word prefix, anywhere, note; grouped by best, capped; quiet groups need a query', () => {
  const it = [{ g: 'Actions', t: 'Open Board' }, { g: 'Actions', t: 'Fit board' }, { g: 'Cards', t: 'Board helper', d: 'agent' }, { g: 'Cards', t: 'Boss', k: 'boss' },
    { g: 'Actions', t: 'Keyboard shortcuts' }, { g: 'Panes', t: 'Close pane' }, { g: 'Cards', t: 'Design lead', d: 'lead', k: 'design' }, { g: 'Actions', t: 'Board' }];
  const t = (q, cap, quiet) => L.palRank(it, q, cap, quiet).map(x => x.t);
  assert.deepEqual(t('board'), ['Board', 'Open Board', 'Fit board', 'Keyboard shortcuts', 'Board helper']); // Actions holds the exact match, so it leads
  assert.deepEqual(t('bo'), ['Board helper', 'Boss', 'Board', 'Open Board', 'Fit board', 'Keyboard shortcuts']); // both groups' best is a prefix: the earlier one first
  assert.deepEqual(t('lead'), ['Design lead']); // a word of the label
  assert.deepEqual(t('agent'), ['Board helper']); // the note only
  assert.deepEqual(t('zz'), []);
  assert.deepEqual(t('', 2, ['Panes']), ['Open Board', 'Fit board', 'Board helper', 'Boss']);
  assert.deepEqual(t('pane', 6, ['Panes']), ['Close pane']); // a quiet group shows once there is a query
});

test('asking: the newest reply to You with a question since You last wrote to that manager; plain replies, tools and board notices do not hide it', () => {
  const Q = '```options\n? Q1 | Go? | Why.\n- Yes* | Do it.\n```', it = (n, from, to, text, o = {}) => ({ n, t: n, from, to, text, ...o });
  const items = [it(1, 'boss', 'you', 'Old? ' + Q), it(2, 'you', 'boss', 'Yes'), it(3, 'boss', 'you', 'New? ' + Q), it(4, 'boss', 'you', 'plain'),
    it(5, 'you', 'boss', 'Accepted', { board: true }), it(6, 'boss', '', 'Bash: ls', { kind: 'tool' }), it(7, 'web', 'you', 'Web? ' + Q), it(8, 'board', 'boss', 'note', { kind: 'note' })];
  assert.equal(L.asking(items, 'boss').n, 3); assert.equal(L.asking(items, 'boss').o.qs[0].q, 'Go?');
  assert.equal(L.asking([...items, it(9, 'you', 'boss', 'Done')], 'boss'), null);
  assert.equal(L.asking(items, 'web').n, 7); assert.equal(L.asking(items, 'qa'), null);
  assert.equal(L.asking([it(1, 'boss', 'you', 'Asks ' + Q, { kind: 'perm' })], 'boss'), null);
});

test('backupLine: kind, size and project count of a board backup; a count never read (the file does not parse) is left out, not 0', () => {
  assert.deepEqual([0, 820, 1024, 12345, 1468006].map(L.bytes), ['0 B', '820 B', '1 KB', '12 KB', '1.4 MB']);
  assert.equal(L.backupLine({ kind: 'daily', size: 12345, projects: 3 }), 'Daily · 12 KB · 3 projects');
  assert.equal(L.backupLine({ kind: 'pre', size: 820, projects: 1 }), 'Before a restore · 820 B · 1 project');
  assert.equal(L.backupLine({ kind: 'daily', size: 5, projects: 0 }), 'Daily · 5 B · 0 projects');
  assert.equal(L.backupLine({ kind: 'daily', size: 5, projects: null, bad: true }), 'Daily · 5 B');
});

test('undo: a stack of board snapshots, 50 steps, redo emptied by a new step, labels from the two boards', () => {
  const b0 = board(), mv = { ...b0, pos: { 'design-icons': { x: 10, y: 20 } } }, wd = L.wire(mv, 'boss', 'qa');
  let s = L.undoPush(L.undoPush(L.undoNew(), b0, mv), mv, wd);
  assert.deepEqual(L.undoTips(s), { undo: 'Undo: line Boss → Qa lead', redo: null });
  const u = L.undo(s); assert.equal(u.b, mv); assert.equal(u.l, 'line Boss → Qa lead'); s = u.s;
  assert.deepEqual(L.undoTips(s), { undo: 'Undo: move design-icons', redo: 'Redo: line Boss → Qa lead' });
  const r = L.redo(s); assert.equal(r.b, wd); assert.equal(L.redo(r.s), null);
  s = L.undoPush(s, mv, b0); assert.equal(s.r.length, 0, 'a new step empties redo'); assert.equal(L.undo(L.undo(L.undo(s).s).s), null);
  let big = L.undoNew(); for (let i = 0; i < 60; i++) big = L.undoPush(big, { ...b0, pos: { boss: { x: i, y: 0 } } }, { ...b0, pos: { boss: { x: i + 1, y: 0 } } });
  assert.equal(big.u.length, L.UNDO_MAX); assert.equal(big.u[0].a.pos.boss.x, 10, 'the oldest steps go');
  const c = L.undoNew('An accepted proposal wrote files.'); assert.equal(c.cut, 'An accepted proposal wrote files.'); assert.equal(L.undoPush(c, b0, mv).cut, c.cut); assert.deepEqual(L.undoTips(c), { undo: null, redo: null });
  const lb = (z, a = b0) => L.undoLabel(a, z);
  assert.equal(lb({ ...b0, cards: { ...b0.cards, web: 'lead' }, parent: { ...b0.parent, web: null } }), 'add Web lead');
  assert.equal(lb({ ...b0, cards: { ...b0.cards, 'qa-x': 'agent' }, parent: { ...b0.parent, 'qa-x': 'qa' } }), 'add qa-x under Qa lead');
  assert.equal(lb(L.remove(b0, ['design'])), 'remove Design lead', 'a removal wins over the lines it cut');
  assert.equal(lb(L.remove(b0, ['design', 'qa'])), 'remove 2 cards');
  assert.equal(lb(L.wire(b0, null, 'design-icons')), 'remove line Design lead → design-icons');
  assert.equal(lb(L.wire(L.wire(b0, 'boss', 'qa'), 'you', 'design')), '2 lines');
  assert.equal(lb(L.wire(L.wire(b0, 'boss', 'qa'), 'boss', 'ops-x')), '2 lines to Boss');
  assert.equal(lb({ ...b0, effort: { boss: 'max' } }), 'effort max for Boss'); assert.equal(lb(b0, { ...b0, effort: { boss: 'max' } }), 'effort default for Boss');
  assert.equal(lb({ ...b0, full: { boss: true } }), 'Load my setup on for Boss'); assert.equal(lb(b0, { ...b0, full: { boss: true } }), 'Load my setup off for Boss');
  assert.equal(lb(b0, mv), 'reset layout'); assert.equal(lb({ ...b0, pos: { boss: { x: 1, y: 1 }, qa: { x: 1, y: 1 } } }), 'move 2 cards'); assert.equal(lb(b0), 'board change');
});

test('Find more skills: the query, install steps, label and the message to a manager', () => {
  assert.equal(L.mkQ('  pdf '), 'pdf'); assert.equal(L.mkQ('p'), null); assert.equal(L.mkQ(' p '), null); assert.equal(L.mkQ('x'.repeat(101)), null); assert.equal(L.mkQ('x'.repeat(100)).length, 100);
  assert.equal(L.mkShort('ui'), true); assert.equal(L.mkShort('ui pdf'), false);
  assert.deepEqual(L.mkSteps('claude plugin install pdf-kit@mk'), ['claude plugin install pdf-kit@mk']);
  assert.deepEqual(L.mkSteps('claude plugin marketplace add o/pdf, then claude plugin install pdf-pro@<the marketplace name it prints>'), ['claude plugin marketplace add o/pdf', 'claude plugin install pdf-pro@<the marketplace name it prints>']);
  assert.deepEqual(L.mkSteps('not installable from here'), []); assert.deepEqual(L.mkSteps('skill id x: propose it with propose_team'), []);
  assert.equal(L.mkLabel({ name: 'a', installed: true, verified: null }), 'Installed');
  assert.equal(L.mkLabel({ name: 'a', installed: false, verified: true }), 'Verified');
  assert.equal(L.mkLabel({ name: 'a', installed: false, verified: false }), 'Community');
  assert.equal(L.mkLabel({ name: 'pdf-kit@my@mk', installed: false, verified: null }), 'Catalog mk');
  assert.equal(L.mkAsk({ name: 'pdf-kit@mk', how: 'claude plugin install pdf-kit@mk' }), 'Install the skill pdf-kit@mk (claude plugin install pdf-kit@mk) and propose it for whoever on your team needs it.');
});

test('cardWhy: one honest line per card, in order of what matters; nothing it cannot know', () => {
  const b = board(), Q = '```options\n? Q1 | Ship it now? | Why.\n- Yes* | Do it.\n```', it = (n, from, to, text, o = {}) => ({ n, t: n * 1000, from, to, text, ...o });
  const runs = id => ['boss', 'design', 'qa'].includes(id), base = { b, on: true, runs, file: { fields: {} }, st: {}, items: [], perms: [], props: [], work: [], name: id => L.nameOf(id, b.cards[id]), time: t => 't' + t / 1000 };
  const w = (id, o = {}) => L.cardWhy(id, { ...base, ...o }).t;
  assert.equal(w('boss', { on: false }), 'Project switched off: no session runs');
  assert.equal(w('boss', { file: null }), 'No agent file yet');
  assert.equal(w('design', { runs: id => id === 'qa' }), 'Not connected to You: Boss does not reach You');
  assert.equal(w('design-icons'), "Runs inside Design lead's session");
  assert.equal(w('ops-x'), 'On the bench: not wired, so it gets no work');
  assert.equal(w('qa-e2e', { proposed: 'qa' }), 'Proposed by Qa lead: not hired until You accept');
  assert.equal(w('boss', { st: { boss: { run: 'busy', queue: 2, since: 4000 } } }), 'Working since t4, 2 messages queued');
  assert.equal(w('boss', { st: { boss: { run: 'busy', queue: 0 } } }), 'Working'); // no start time known: none said
  assert.equal(w('boss', { st: { boss: { run: 'busy' } }, perms: [{ card: 'boss', text: 'Bash: npm test' }] }), 'Waiting for You: an ask to use Bash: npm test');
  const waiting = { items: [it(1, 'boss', 'you', 'Well? ' + Q)], props: [{ by: 'boss' }], work: [{ n: 2, by: 'boss', to: 'you', title: 'Landing page', state: null }], st: { boss: { run: 'idle', end: 3000 } } };
  assert.equal(w('boss', waiting), 'Waiting for You: its question "Ship it now?", its team proposal, work "Landing page"');
  assert.equal(w('design', waiting), 'No session yet: it starts when the Boss assigns it work');
  const asg = [it(1, 'boss', 'design', 'Do icons', { asg: 'boss' }), it(2, 'design', 'boss', 'On it')];
  assert.equal(w('boss', { items: asg, st: { design: { run: 'busy' } } }), 'Waiting for a report from Design lead');
  assert.equal(w('boss', { items: asg, st: { boss: { run: 'idle', end: 2000 }, design: { run: 'idle' } } }), 'Idle since t2'); // its lead stopped without a report: not claimed
  assert.equal(w('boss', { items: [...asg, it(3, 'design', 'boss', 'Reported back', { rep: true })], st: { boss: { run: 'saved' }, design: { run: 'busy' } } }), 'Idle, last spoke t1');
  const held = [it(1, 'you', 'boss', 'go'), it(2, 'board', 'design', 'Held a message from boss to design: the managers sent 20 messages to each other since your last message.', { kind: 'note' })];
  assert.match(w('design', { items: held }), /^A message to it is held: the managers sent 20 messages/);
  assert.doesNotMatch(w('design', { items: [...held, it(3, 'you', 'qa', 'next')] }), /held/); // You wrote since: it goes on
  assert.equal(w('qa', { st: { qa: { run: 'saved', queue: 1 } } }), '1 message queued');
  assert.equal(w('qa', { file: { stale: true } }), 'File out of date: review and write it again');
  assert.equal(w('qa', { st: { qa: { run: 'saved', old: true } } }), 'Session runs an older file: restart it with a handover to use the new one');
  assert.equal(w('qa', { st: { qa: { run: 'saved' } } }), 'Session saved: your next message resumes it');
  assert.equal(w('qa'), 'No session yet: your first message starts one');
  assert.equal(L.cardWhy('boss', { ...base, perms: [{ card: 'boss' }] }).k, 'ask');
});

test('workStats: shown, approved, sent back, and rounds until approval only when something was approved', () => {
  const items = [{ by: 'boss', state: 'ok', round: 3 }, { by: 'boss', state: 'fb', round: 2 }, { by: 'boss', state: null, round: 1 }, { by: 'boss', state: 'ok', round: 1 }, { by: 'design', state: 'fb', round: 1 }];
  assert.deepEqual(L.workStats(items, 'boss'), { shown: 4, ok: 2, fb: 1, rounds: 2 });
  assert.deepEqual(L.workStats(items, 'design'), { shown: 1, ok: 0, fb: 1, rounds: null });
  assert.deepEqual(L.workStats([], 'qa'), { shown: 0, ok: 0, fb: 0, rounds: null });
});

test('the starter Boss can search the web for skills and proposes leads itself after a short interview, or at once on a direct ask; the Skills rule names the web and the project\'s skills folder', () => {
  assert.ok(['WebSearch', 'WebFetch'].every(t => L.NEW_BOSS.tools.includes(t) && L.TOOLS.includes(t)));
  assert.match(L.NEW_BOSS.instructions, /first give your opinion and work out a short roadmap with You, then propose the leads it needs: the board's rules say how\./); // the how is said once, in the board's TEAM_RULE, not again in the file
  assert.doesNotMatch(L.NEW_BOSS.instructions, /ROADMAP\.md|claude plugin install|hand them work with assign/);
  assert.doesNotMatch(L.NEW_BOSS.instructions, /Propose no team/); assert.match(L.NEW_BOSS.description, /roadmap/);
  assert.match(L.BOSS_RULE, /Use plain words: You are not a developer by trade/);
  assert.match(L.OPTIONS_RULE, /Make your tool calls first and write your reply to You last, so the block ends your turn/);
  assert.match(L.OPTIONS_RULE, /search GitHub \(find_skills with web: true\) and the web \(Google\) with WebSearch and WebFetch[\s\S]*install it only once You agree[\s\S]*a skill from GitHub only with find_skills propose and why[\s\S]*project's own skills folder/);
  assert.match(L.BOSS_RULE, /own opinion on the idea, the scope and the features/);
  assert.match(L.BOSS_RULE, /Always try to make the features and the design better: in every reply, offer 1 to 3 concrete ideas You did not ask for \(a feature to add or make better, or a change to how it looks or feels\), as next steps in the options block/); // owner, 2026-12-01
  assert.match(L.NEW_BOSS.instructions, /Grill You first with the grilling skill: You want more questions, not fewer\./);
});

test('start: the New project folder takes the separator its root is written in; the goal becomes a first message that leads into the roadmap-first rule', () => {
  assert.equal(L.inDir('/home/me/projects', 'my-app'), '/home/me/projects/my-app'); // Linux: never <root>\<name> (one folder name there)
  assert.equal(L.inDir('C:\\Users\\me\\projects', 'my-app'), 'C:\\Users\\me\\projects\\my-app');
  assert.equal(L.inDir('C:/Users/me/projects/', 'my-app'), 'C:/Users/me/projects/my-app'); assert.equal(L.inDir('C:\\', 'x'), 'C:\\x'); assert.equal(L.inDir('/', 'x'), '/x');
  assert.equal(L.inDir('', 'my-app'), 'my-app'); assert.equal(L.inDir(null, 'my-app'), 'my-app');
  assert.equal(L.firstMsg('my-app', '  A recipe site for my family '), "New project my-app: A recipe site for my family\n\nWhat do you think of it? Let's work out the roadmap first, then hire and build.");
  assert.match(L.NEW_BOSS.instructions, /For a new project or a new goal from You, first give your opinion and work out a short roadmap with You/); // what the message leads into
});
test('propNames: what a proposal brings, for a drafted message; BOSS_BUILT: the new Boss has the five built-in skills beside its own', () => {
  assert.equal(L.propNames({ members: [{ name: 'a' }, { name: 'b' }], self: {}, gone: [{ name: 'c' }, { name: 'd' }] }), 'a, b, its own file, letting go c, d');
  assert.equal(L.propNames({ members: [{ name: 'a' }] }), 'a'); assert.equal(L.propNames({}), '');
  assert.deepEqual(L.NEW_BOSS.skills, ['verification-before-completion', 'ponytail', ...L.BOSS_BUILT]); assert.equal(L.BOSS_BUILT[0], 'grilling');
  assert.deepEqual(L.installed(L.NEW_BOSS.skills, ['superpowers:verification-before-completion', ...L.BOSS_BUILT, 'x:planning']), ['superpowers:verification-before-completion', ...L.BOSS_BUILT]); // the bare built-in id, never a plugin's skill of that name
});

test('usage history: 14 slots ending today, measured or not; the 7-day average before today; shares per card for a range', () => {
  const day = (d, tok, cards) => ({ day: d, tok, cost: tok / 1000, turns: tok ? 1 : 0, cards }), D = [day('2026-11-25', 100, { boss: { tok: 100, cost: 0.1, turns: 1 } }), day('2026-11-28', 300, { boss: { tok: 100, cost: 0.1, turns: 1 }, web: { tok: 200, cost: 0.2, turns: 2 } }), day('2026-12-01', 50, { web: { tok: 50, cost: 0.05, turns: 1 } })];
  assert.equal(L.dayAdd('2026-03-01', -1), '2026-02-28'); assert.equal(L.dayAdd('2026-12-31', 1), '2027-01-01');
  const s = L.useSlots(D, '2026-12-01');
  assert.equal(s.length, 14); assert.equal(s[0].day, '2026-11-18'); assert.equal(s.at(-1).day, '2026-12-01');
  assert.deepEqual(s.map(x => x.none || x.tok).slice(-8), ['before', 100, 'idle', 'idle', 300, 'idle', 'idle', 50]); // before the first record: not measured; after it: no turns
  assert.deepEqual(L.useAvg(D, '2026-12-01'), { tok: 400 / 6, days: 6 }); // 25 Nov to 30 Nov: the record starts on the 25th
  assert.equal(L.useAvg([], '2026-12-01'), null); assert.equal(L.useAvg([day('2026-12-01', 5, {})], '2026-12-01'), null); // history starts today: no average yet
  assert.deepEqual(L.useShares(D, '2026-12-01', 1).map(o => [o.id, o.tok, o.share]), [['web', 50, 1]]);
  assert.deepEqual(L.useShares(D, '2026-12-01', 7).map(o => [o.id, o.tok, +o.share.toFixed(2)]), [['web', 250, 0.56], ['boss', 200, 0.44]]); // 25 Nov to 1 Dec
  assert.deepEqual(L.useShares(D, '2026-12-01', 6).map(o => [o.id, o.tok]), [['web', 250], ['boss', 100]]); // 25 Nov is out
  assert.deepEqual(L.useShares(D, '2026-12-01', 30).map(o => o.tok), [250, 200]); assert.deepEqual(L.useShares([], '2026-12-01', 7), []);
});
test('timeline: lanes in tree order, spans by the gap rule, ticks, marks with waits, ranges, a card working now, summaries', () => {
  const b = { cards: { you: 'you', boss: 'boss', web: 'lead', design: 'lead', 'design-icons': 'agent', bench: 'agent' }, parent: { boss: 'you', design: 'boss', web: 'you', 'design-icons': 'design' } };
  const M = 60e3, T = 1e9, it = (n, m, o) => ({ n, t: T + m * M, ...o });
  const items = [
    it(1, 0, { from: 'you', to: 'boss', text: 'Build it' }),
    it(2, 0.5, { from: 'boss', kind: 'tool', text: 'Read a.md' }),
    it(3, 1, { from: 'boss', to: 'design', text: 'Do the mockups' }),
    it(4, 2, { from: 'design', kind: 'tool', text: 'Write m.html' }),
    it(5, 3, { from: 'design-icons', kind: 'tool', text: 'Write i.svg' }),
    it(6, 3.5, { from: 'design-icons', to: 'you', kind: 'perm', pq: true, text: 'Asks to use Bash: rm x' }),
    it(7, 5.5, { from: 'board', to: 'design-icons', kind: 'note', pq: true, text: 'You allowed rm x' }),
    it(8, 6, { from: 'design', to: 'you', kind: 'work', text: 'Home page mockups' }),
    it(9, 20, { from: 'design', kind: 'tool', text: 'Edit m.html' }), // 14 minutes later: a new stretch
    it(10, 21, { from: 'design', to: 'you', text: 'Which one?\n```options\n? q1 | Which layout?\n- A*\n- B\n```' }),
    it(11, 22, { from: 'boss', to: 'you', kind: 'dec', text: 'Took A - it fits' }),
    it(12, 23, { from: 'board', to: 'boss', kind: 'note', text: 'Merged board/x into main: 2 files' }),
    it(13, 23.2, { from: 'board', to: 'you', kind: 'report', text: 'Merged 2 files' }),
    it(14, 24, { from: 'boss', to: 'you', text: 'Done.' }),
    it(15, 25, { from: 'qa-helper', kind: 'tool', text: 'Read t.js' }), // an agent with no card
    it(16, 26, { from: 'web', to: 'you', kind: 'perm', text: 'Asks to use Bash: npm i' }), // not answered yet
    it(17, 24.5, { from: 'design', to: 'you', kind: 'prop', text: 'Proposed design-copy' })];
  const r = L.timeline(items, b, { now: T + 30 * M, name: id => id.toUpperCase(), busy: new Set(['web']) });
  assert.deepEqual(r.lanes.map(l => l.id), ['boss', 'design', 'design-icons', 'web', 'bench', 'qa-helper'], 'the Boss, each lead with its agents, the bench, then agents with no card');
  assert.equal(r.t0, T); assert.equal(r.t1, T + 30 * M);
  const ln = id => r.lanes.find(l => l.id === id);
  assert.deepEqual(ln('design').spans, [{ a: T + 2 * M, b: T + 2 * M, n: 1 }, { a: T + 20 * M, b: T + 21 * M, n: 2 }], 'a gap over 2 minutes starts a new stretch');
  assert.deepEqual(ln('boss').spans, [{ a: T + 0.5 * M, b: T + M, n: 2 }, { a: T + 24 * M, b: T + 24 * M, n: 1 }]);
  assert.deepEqual(ln('design').marks.map(m => m.k), ['work', 'question', 'prop'], 'a reply with an options question is a question mark');
  assert.deepEqual(ln('boss').marks.map(m => m.k), ['dec', 'merge', 'report', 'you']);
  const ask = ln('design-icons').marks[0]; assert.equal(ask.k, 'ask'); assert.equal(ask.wait, 2 * M); assert.ok(!ask.open, 'the ask waited 2 minutes for You');
  const open = ln('web').marks[0]; assert.ok(open.open); assert.equal(open.wait, 4 * M, 'an open ask waits until now');
  assert.deepEqual(ln('web').spans, [{ a: T, b: T + 30 * M, n: 0, live: true }], 'a card working now with nothing in the feed: a live stretch to now');
  assert.equal(ln('design-icons').ticks.length, 1);
  assert.equal(ln('design').sum, 'DESIGN: worked 2 stretches, 1 minute, 2 tool calls, showed 1 piece of work.');
  assert.equal(ln('design-icons').sum, 'DESIGN-ICONS: worked 1 stretch, under a minute, 1 tool call, asked 1 time to use a tool.');
  assert.equal(ln('bench').sum, 'BENCH: no activity in this range.');
  // range: the last 15 minutes keeps only what falls in it; a busy card's stretch joins up to now when its last item is recent
  const q = L.timeline(items, b, { now: T + 30 * M, range: 15 * M, busy: new Set(['design']) });
  assert.equal(q.t0, T + 15 * M); assert.deepEqual(q.lanes.find(l => l.id === 'design').spans, [{ a: T + 20 * M, b: T + 30 * M, n: 2, live: true }], 'its turn began with the Boss\'s message (before the range), so its stretch runs on to now');
  assert.deepEqual(L.timeline([...items, it(18, 27, { from: 'you', to: 'design', text: 'And the icons?' })], b, { now: T + 30 * M, range: 15 * M, busy: new Set(['design']) }).lanes.find(l => l.id === 'design').spans.pop(), { a: T + 27 * M, b: T + 30 * M, n: 0, live: true }, 'a new message after a pause: a new live stretch from it');
  assert.deepEqual(L.timeline(items, b, { now: T + 22 * M, range: 15 * M, busy: new Set(['design']) }).lanes.find(l => l.id === 'design').spans, [{ a: T + 20 * M, b: T + 22 * M, n: 2, live: true }], 'within the gap: the stretch runs to now');
  assert.ok(!q.lanes.find(l => l.id === 'design-icons').marks.length, 'older marks are out of range');
  assert.deepEqual(L.timeline([], { cards: { you: 'you' }, parent: {} }, { now: 5 }), { t0: 5, t1: 5, lanes: [] });
});

test('nextRun: once, every day, weekdays and a weekday at a local time, always after from; bad rules give null', () => {
  const at = (y, mo, d, h = 0, mi = 0) => new Date(y, mo, d, h, mi).getTime(), wed = at(2026, 11, 2, 10, 0); // Wednesday 2 Dec 2026, 10:00
  assert.equal(L.nextRun('once', '09:00', null, wed), at(2026, 11, 3, 9, 0), 'past today: tomorrow');
  assert.equal(L.nextRun('day', '10:30', null, wed), at(2026, 11, 2, 10, 30), 'later today: today');
  assert.equal(L.nextRun('day', '10:00', null, wed), at(2026, 11, 3, 10, 0), 'exactly now: the next one');
  assert.equal(L.nextRun('weekdays', '09:00', null, at(2026, 11, 4, 12, 0)), at(2026, 11, 7, 9, 0), 'Friday noon: Monday');
  assert.equal(L.nextRun('week', '08:15', 0, wed), at(2026, 11, 6, 8, 15), 'Sunday');
  assert.equal(L.nextRun('week', '11:00', 3, wed), at(2026, 11, 2, 11, 0), 'this Wednesday, later');
  for (const [r, a, d] of [['day', '24:00'], ['day', '9:00'], ['hourly', '09:00'], ['week', '09:00', 7], ['week', '09:00', null]]) assert.equal(L.nextRun(r, a, d, wed), null, `${r} ${a} ${d}`);
});
