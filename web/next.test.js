const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const js = fs.readFileSync(path.join(__dirname, 'next.js'), 'utf8'), html = fs.readFileSync(path.join(__dirname, 'next.html'), 'utf8');

test('every id next.js looks up with $() exists in next.html', () => {
  const have = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]));
  const want = new Set([...js.matchAll(/\$\('([^']+)'\)/g)].map(m => m[1]));
  // lookups built at run time: id lists mapped through $, and the pane tabs 'pt-' + each of PANES
  for (const m of js.matchAll(/\[([^\]]*)\]\.(?:forEach\(x => \$\(x\)|map\(\$\))/g)) for (const q of m[1].matchAll(/'([^']+)'/g)) want.add(q[1]);
  const panes = js.match(/PANES = \[([^\]]*)\]/);
  assert.ok(panes, 'PANES list');
  for (const q of panes[1].matchAll(/'([^']+)'/g)) want.add('pt-' + q[1]);
  // ids next.js creates itself (h('…', { id: … }) or 'fd' + 't' prefixes); a lookup of one of these must not count as missing
  const made = new Set([...js.matchAll(/\bid: '([^']+)'/g)].map(m => m[1]).concat(['tfullchk', 'fullchk']));
  const missing = [...want].filter(id => !have.has(id) && !made.has(id));
  assert.ok(want.size > 50, 'found the lookups');
  assert.deepEqual(missing, []);
});

test('the shortcuts sheet names only keys a keydown handler in next.js answers to', () => {
  const m = js.match(/^const KEYS = (\[[\s\S]*?\]); \/\/ KEYS end$/m);
  assert.ok(m, 'KEYS, ending with // KEYS end');
  const KEYS = new Function('return ' + m[1])(), lines = js.replace(m[0], '').split('\n');
  // a handler: a line that adds or names a keydown handler (or is skKey / gmKey), and the five lines after it
  const hand = lines.flatMap((l, i) => /keydown|function (skKey|gmKey)\b/.test(l) ? lines.slice(i, i + 6) : []).join('\n');
  const NAME = { Ctrl: /ctrlKey/, Shift: /shiftKey/, Alt: /altKey/, Esc: /'Escape'/, '←': /arrowleft/i, '→': /arrowright/i, '↑': /arrowup/i, '↓': /arrowdown/i };
  const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const known = k => (NAME[k] || (k.length > 1 ? new RegExp(`'${k}'`, 'i') : new RegExp(`'${esc(k)}'|[{,] ?${esc(k)}: `, 'i'))).test(hand);
  const keys = a => a.length > 1 && a.includes('+') ? a.split('+') : [a];
  assert.ok(known('K') && known('J') && known('?') && !known('Q') && !known('F1'), 'the check itself tells a handled key from one nobody handles');
  const all = KEYS.flatMap(([, rows]) => rows.flatMap(([ks]) => ks.flatMap(keys)));
  assert.ok(all.length > 30, 'found the sheet');
  assert.deepEqual([...new Set(all)].filter(k => !known(k)), []);
  assert.deepEqual(KEYS.map(g => g[0]), ['Global', 'Chat', 'Needs you', 'Board', 'Work viewer', 'Skills grid', 'Replay', 'Timeline']);
});

test('next.html loads /logic.js and /next.js, never /app.js', () => {
  const src = [...html.matchAll(/<script[^>]*\ssrc="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(src, ['/logic.js', '/next.js']);
});
test('usage format: 412k, 1.02M, $3.10, <$0.01', () => {
  const line = js.match(/^const fmtU = .*$/m);
  assert.ok(line, 'fmtU is one line');
  const fmtU = new Function(line[0] + '; return fmtU;')();
  assert.deepEqual([0, 999, 412345, 999499, 999500, 1020000].map(n => fmtU(n)), ['0', '999', '412k', '999k', '1.00M', '1.02M']);
  assert.deepEqual([0, 0.0001, 0.0099, 0.01, 3.1, 7.204].map(n => fmtU(n, true)), ['$0.00', '<$0.01', '<$0.01', '$0.01', '$3.10', '$7.20']);
});
