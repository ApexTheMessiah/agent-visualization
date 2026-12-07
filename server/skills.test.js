// Run: node --test server/*.test.js   (the tree is built in a temp folder: links and absolute install paths cannot live in git)
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const { skills, skillText, front, markNew } = require('./skills');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'viz-sk-')), j = (...p) => path.join(tmp, ...p), w = (f, t) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); };
const sk = (f, d) => w(f, `---\ndescription: ${d}\n---\nbody\n`);
sk(j('real', 'linked', 'SKILL.md'), 'Linked skill');
w(j('shared', 'alpha', 'SKILL.md'), '---\nname: alpha\ndescription: Alpha does a thing\n---\nbody\n'); sk(j('shared', 'beta', 'SKILL.md'), '"Beta quoted"'); sk(j('shared', 'template', 'SKILL.md'), 'scaffold');
sk(j('solo', 'gamma', 'SKILL.md'), 'Gamma solo');
fs.mkdirSync(j('personal'));
fs.symlinkSync(j('real', 'linked'), j('personal', 'linked'), 'junction'); // a personal skill that is only a link
w(j('personal', 'crlf', 'SKILL.md'), '---\r\nname: crlf\r\ndescription: >\r\n  First line\r\n  second <script>x</script>\r\nother: 1\r\n---\r\nbody secret\r\n');
w(j('personal', 'node_modules', 'bad', 'SKILL.md'), '---\n---\n'); w(j('personal', '.hid', 'bad', 'SKILL.md'), '---\n---\n');
sk(j('proj', '.claude', 'skills', 'mine', 'SKILL.md'), 'Project one');
const plugins = j('installed_plugins.json'), shared = j('shared'), solo = j('solo');
const P = { skills: j('personal'), plugins, cwds: [j('proj')] };
w(plugins, JSON.stringify({ plugins: { 'pa@m': [{ installPath: shared }], 'pb@m': [{ installPath: shared }], 'pc@m': [{ installPath: solo }] } }));
w(path.join(solo, '.claude-plugin', 'plugin.json'), JSON.stringify({ description: 'Solo <b>plugin' }));
const r = skills(P), G = n => r.groups.find(g => g.name == n);
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('groups: project, Personal (linked, CRLF block scalar), merged plugins, solo plugin; all raw', () => {
  assert.deepEqual(r.groups.map(g => g.name), ['proj', 'Personal', 'pa / pb', 'pc']);
  assert.deepEqual(G('Personal').items.map(i => i.id).sort(), ['crlf', 'linked']); // node_modules and dot folders skipped
  assert.equal(G('Personal').items.find(i => i.id == 'linked').d, 'Linked skill');
  assert.equal(G('Personal').items.find(i => i.id == 'crlf').d, 'First line second <script>x</script>'); // not escaped
  assert.deepEqual(G('pa / pb').items.map(i => i.id), ['pa:alpha', 'pa:beta']); // template skipped; id uses the first plugin
  assert.deepEqual(G('pa / pb').items.map(i => i.kind), ['plugin', 'plugin']);
  assert.deepEqual(Object.keys(G('pa / pb').items[0]), ['id', 'name', 'd', 's', 't', 'kind']);
  assert.equal(G('pc').desc, 'Solo <b>plugin'); assert.equal(G('Personal').desc, '');
});
test('a project skill has a bare id, kind proj, and wins over a personal skill of the same name', () => {
  assert.deepEqual({ ...G('proj').items[0], t: 0 }, { id: 'mine', name: 'mine', d: 'Project one', s: 'Project one', t: 0, kind: 'proj' });
  sk(j('personal', 'mine', 'SKILL.md'), 'Personal one');
  const all = skills(P).groups.flatMap(x => x.items).filter(i => i.id == 'mine');
  assert.equal(all.length, 1); assert.equal(all[0].kind, 'proj'); assert.equal(all[0].d, 'Project one');
});
test('a missing installed_plugins.json or folders: empty, no throw', () => {
  assert.deepEqual(skills({ skills: j('nope'), plugins: j('nope.json') }).groups, []);
  assert.deepEqual(skills({}).groups, []);
});
test('front: keys only, stops at the closing ---, list styles', () => {
  const f = j('f.md');
  w(f, '---\nname: n\nmodel: m\ntools: Read\nskills:\n  - a\n  - "b"\n---\ndescription: not me\n');
  assert.deepEqual(front(f), { name: 'n', model: 'm', skills: ['a', 'b'] });
  w(f, 'no frontmatter\n'); assert.deepEqual(front(f), {}); assert.deepEqual(front(j('none.md')), {});
  w(f, '---\nname: n\n--- \nmodel: LEAK\n'); assert.deepEqual(front(f), { name: 'n' }); // a fence with a trailing space closes it
  w(f, '---\nname: n\nmodel: LEAK\n'); assert.deepEqual(front(f), {}); // no closing fence: not frontmatter
});
test('descriptions come back whole (block scalar, many lines), capped at 1024 with an ellipsis', () => {
  const lines = Array.from({ length: 12 }, (_, i) => `  sentence number ${i} of a long description.`), whole = lines.map(l => l.trim()).join(' ');
  w(j('personal', 'long', 'SKILL.md'), `---\nname: long\ndescription: >-\n${lines.join('\n')}\n---\n`);
  w(j('personal', 'huge', 'SKILL.md'), `---\ndescription: ${'x'.repeat(3000)}\n---\n`);
  const it = n => skills(P).groups.flatMap(g => g.items).find(i => i.id == n).d;
  assert.ok(whole.length > 110); assert.equal(it('long'), whole);
  assert.equal(it('huge').length, 1024); assert.ok(it('huge').endsWith('…'));
});
test('skillText: the whole file (CRLF read as LF) by item.file, empty if unreadable; JSON has no paths', () => {
  const it = G('Personal').items.find(i => i.id == 'crlf'), t = skillText(it.file);
  assert.ok(t.includes('name: crlf') && t.includes('body secret') && t.includes('<script>'));
  assert.ok(!t.includes('\r') && t.startsWith('---\nname: crlf\n'), 'a CRLF file reads as \\n lines, the same as on any other checkout');
  assert.equal(skillText(j('nope', 'SKILL.md')), '');
  const json = JSON.stringify(skills(P)); assert.ok(!json.includes('SKILL.md') && !json.includes('viz-sk-') && !json.includes('file'));
});
test('a plugin whose install folder holds a whole marketplace gets only the skills it declares', () => {
  const mk = [1, 2].map(i => j('mk' + i)), pl = j('mk-plugins.json');
  for (const d of mk) { for (const s of ['pdf', 'webapp-testing']) sk(path.join(d, 'skills', s, 'SKILL.md'), 'd'); w(path.join(d, '.claude-plugin', 'marketplace.json'), JSON.stringify({ plugins: [{ name: 'document-skills', skills: ['./skills/pdf'] }, { name: 'example-skills', skills: ['./skills/webapp-testing'] }] })); }
  w(pl, JSON.stringify({ plugins: { 'document-skills@m': [{ installPath: mk[0] }], 'example-skills@m': [{ installPath: mk[1] }] } }));
  assert.deepEqual(skills({ plugins: pl }).groups.flatMap(g => g.items.map(i => i.id)).sort(), ['document-skills:pdf', 'example-skills:webapp-testing']);
});

test('markNew: the first scan marks nothing; a skill seen later is New for 7 days; an empty scan changes nothing', () => {
  const seen = {}, D = 864e5, it = (...ids) => ids.map(id => ({ id }));
  assert.equal(markNew([], seen, 0), false); assert.deepEqual(seen, {});
  const a = it('a', 'b'); assert.equal(markNew(a, seen, 1000), true); assert.deepEqual(a.map(i => i.isNew), [false, false]);
  const b = it('a', 'b', 'c'); assert.equal(markNew(b, seen, 5 * D), true); assert.deepEqual(b.map(i => i.isNew), [false, false, true]);
  const c = it('a', 'c'); assert.equal(markNew(c, seen, 12 * D - 1), false); assert.deepEqual(c.map(i => i.isNew), [false, true]);
  const d = it('c'); markNew(d, seen, 12 * D); assert.equal(d[0].isNew, false);
});
test('the summary is the first sentence, capped at 120', () => {
  const s = skills(P).groups.flatMap(g => g.items);
  sk(j('personal', 'long', 'SKILL.md'), 'One. Two.'); sk(j('personal', 'huge', 'SKILL.md'), 'x'.repeat(200));
  const t = skills(P).groups.flatMap(g => g.items);
  assert.equal(t.find(i => i.id == 'long').s, 'One.'); assert.equal(t.find(i => i.id == 'huge').s.length, 120); assert.ok(s.length);
});

test('market: installed skills, marketplace catalogs and the Desktop directory (Verified or Community), best match first', () => {
  const { market } = require('./skills'), d = fs.mkdtempSync(path.join(os.tmpdir(), 'viz-mk-')), P = { plugins: path.join(d, 'installed_plugins.json') };
  try {
    fs.writeFileSync(P.plugins, JSON.stringify({ plugins: { 'tdd-kit@mk': [{}] } }));
    fs.mkdirSync(path.join(d, 'marketplaces', 'mk', '.claude-plugin'), { recursive: true });
    fs.writeFileSync(path.join(d, 'marketplaces', 'mk', '.claude-plugin', 'marketplace.json'), JSON.stringify({ plugins: [{ name: 'tdd-kit', description: 'Test driven development' }, { name: 'whisper', description: 'Transcribe audio locally' }] }));
    fs.writeFileSync(path.join(d, 'plugin-directory-cache-v2.json'), JSON.stringify({ entryNames: { a: 'whisper', b: 'speech-pro', c: 'talky' }, listings: [
      { id: 'a', summary: 'dup of the catalog one' }, { id: 'b', summary: 'Speech to text transcription', source: { repository: { url: 'https://github.com/o/speech.git' } }, checks: { review: { state: 'done' } } },
      { id: 'c', summary: 'Transcribes meetings', source: { repository: { url: 'https://github.com/x/talky' } }, checks: { review: { state: 'none' } } }] }));
    const r = market(P, 'transcribe speech', [{ id: 'local:notes', s: 'Meeting notes from speech' }]);
    assert.deepEqual(r.map(e => [e.name, !!e.installed, e.verified]), [['speech-pro', false, true], ['local:notes', true, undefined], ['whisper@mk', false, undefined], ['talky', false, false]]);
    assert.equal(r[0].how, 'claude plugin marketplace add o/speech, then claude plugin install speech-pro@<the marketplace name it prints>');
    assert.equal(r.find(e => e.name === 'whisper@mk').how, 'claude plugin install whisper@mk'); // the catalog wins over the directory copy
    assert.equal(market(P, 'test driven', [])[0].how, 'installed plugin, usable now with no restart: its skills are in the Library, and find_skills lists each one as installed with how an agent loads it');
    assert.deepEqual(market(P, 'a', []), []); // no word of 3+ letters
    // ranking: a word in the name and a rare word count more; a short word is not the start of a longer one (page is not pagerduty)
    fs.writeFileSync(path.join(d, 'marketplaces', 'mk', '.claude-plugin', 'marketplace.json'), JSON.stringify({ plugins: [{ name: 'scraper', description: 'Scrape any web page and design data pipelines' }, { name: 'pagerduty', description: 'Incidents' },
      { name: 'web-tools', description: 'Web page helpers' }, { name: 'frontend-design', description: 'Distinctive interfaces' }, { name: 'web-fetch', description: 'Fetch a web page' }] }));
    assert.deepEqual(market(P, 'frontend design web page', []).filter(e => e.name.endsWith('@mk')).map(e => e.name), ['frontend-design@mk', 'web-tools@mk', 'web-fetch@mk', 'scraper@mk']);
    // a personal skill names its folder, so a manager can copy it into the project instead of searching the disk; a project skill needs no copy
    assert.equal(market(P, 'audit', [{ id: 'audit', s: 'Audit a page', kind: 'personal', file: path.join('p', 'audit', 'SKILL.md') }])[0].how, `skill id audit: propose it with propose_team (not in this project: an agent loads it once its folder ${path.join('p', 'audit')} is copied into the project's skills folder, or when its lead runs with load_my_setup)`);
    assert.equal(market(P, 'audit', [{ id: 'audit', s: 'Audit a page', kind: 'proj', file: 'x' }])[0].how, 'skill id audit: propose it with propose_team (in this project: every agent can load it)');
    assert.equal(market(P, 'audit', [{ id: 'audit', s: 'Audit a page' }])[0].how, 'skill id audit: propose it with propose_team');
    assert.deepEqual(market(P, 'notes', [{ id: 'p', s: 'notes', kind: 'proj' }, { id: 'u', s: 'notes', kind: 'user' }]).map(e => e.how), ['skill id p: propose it with propose_team (in this project: every agent can load it)', 'skill id u: propose it with propose_team (not in this project: an agent loads it only when its lead runs with load_my_setup)']); // a manager can tell You which needs Load my setup
    assert.deepEqual(r.map(e => e.from), ['the Claude plugin directory', 'installed here', 'the mk marketplace', 'the Claude plugin directory']); // where each comes from, for the manager's reply to You

  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test('addOfficial: the CLI adds the official marketplace once when Claude Code has none by that name; not when it is there or there is no CLI', () => {
  const { addOfficial, OFFICIAL } = require('./skills'), d = fs.mkdtempSync(path.join(os.tmpdir(), 'viz-off-')), P = { plugins: path.join(d, 'installed_plugins.json') }, cli = path.join(d, 'claude.exe'), calls = [];
  const spawn = (c, a) => (calls.push([c, ...a]), { child: true });
  try {
    assert.equal(addOfficial(P, cli, spawn), null, 'no CLI'); fs.writeFileSync(cli, '');
    assert.deepEqual(addOfficial(P, cli, spawn), { child: true }); assert.deepEqual(calls, [[cli, 'plugin', 'marketplace', 'add', OFFICIAL]]);
    fs.writeFileSync(path.join(d, 'known_marketplaces.json'), JSON.stringify({ 'claude-plugins-official': {} })); assert.equal(addOfficial(P, cli, spawn), null, 'known');
    fs.rmSync(path.join(d, 'known_marketplaces.json')); fs.mkdirSync(path.join(d, 'marketplaces', 'claude-plugins-official'), { recursive: true }); assert.equal(addOfficial(P, cli, spawn), null, 'its folder is there');
    assert.equal(calls.length, 1);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});
