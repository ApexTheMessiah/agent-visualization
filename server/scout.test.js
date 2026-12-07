// The GitHub scout with canned answers: search (words, cache, failures), fetch (a skill folder, a repository of skills, caps, odd files, names).
const test = require('node:test'), assert = require('node:assert/strict'), { makeScout, parse, meta, MAXF } = require('./scout');
const J = j => ({ status: 200, text: JSON.stringify(j) });
function gh(over = {}) { // a tiny GitHub: owner o, repository r, skills in skills/a (SKILL.md, ref.md) and skills/b
  const calls = [], files = { 'skills/a/SKILL.md': '---\nname: a-skill\ndescription: "Does A"\n---\nBody\r\n', 'skills/a/ref.md': 'more', 'skills/b/SKILL.md': '---\nname: b\n---\n', 'README.md': 'hi', ...over.files };
  const get = async url => {
    calls.push(url); if ('fail' in over) return { status: over.fail };
    if (url.includes('/search/repositories')) return J({ items: [{ name: 'r', full_name: 'o/r', description: ' Skills  for\nthings ', stargazers_count: 12, pushed_at: '2026-11-02T00:00:00Z', license: { spdx_id: 'MIT' }, html_url: 'https://github.com/o/r' }, { nope: 1 }] });
    if (/\/repos\/o\/r$/.test(url)) return J({ default_branch: 'main', stargazers_count: 12, license: { spdx_id: 'NOASSERTION' }, pushed_at: '2026-11-02T00:00:00Z' });
    if (url.includes('/git/trees/')) return J({ tree: Object.entries(files).filter(([, t]) => t !== undefined).map(([path, t]) => ({ type: 'blob', path, size: Buffer.byteLength(t) })).concat({ type: 'tree', path: 'skills' }) });
    const m = /raw\.githubusercontent\.com\/o\/r\/main\/(.+)$/.exec(url); if (m) { const f = decodeURI(m[1]); return f in files ? { status: 200, text: files[f] } : { status: 404 }; }
    return { status: 404 };
  };
  return { calls, get };
}
test('parse: owner/repo/path, github.com links, and nothing odd', () => {
  assert.deepEqual(parse('o/r/skills/a'), { owner: 'o', repo: 'r', ref: null, dir: 'skills/a' });
  assert.deepEqual(parse('https://github.com/o/r/tree/dev/skills/a/'), { owner: 'o', repo: 'r', ref: 'dev', dir: 'skills/a' });
  assert.deepEqual(parse('https://github.com/o/r.git'), { owner: 'o', repo: 'r', ref: null, dir: '' });
  assert.equal(parse('o/r/skills/a/SKILL.md').dir, 'skills/a');
  for (const s of ['o', 'o/../x', 'o/r/../../etc', 'o/r/a?b', '']) assert.ok(parse(s).error, s);
});
test('meta reads the frontmatter', () => {
  assert.deepEqual(meta('---\nname: x\ndescription: \'Y z\'\n---\nname: no'), { name: 'x', description: 'Y z' });
  assert.deepEqual(meta('no frontmatter'), {});
});
test('search: repositories that say skill, cached for an hour, failures in plain words and not cached', async () => {
  let t = 0; const g = gh(), S = makeScout({ get: g.get, now: () => t });
  const r = await S.search('Make PDF forms!');
  assert.equal(r.items.length, 1); assert.deepEqual(r.items[0], { name: 'r', source: 'o/r', what: 'Skills for things', stars: 12, pushed: '2026-11-02', license: 'MIT', url: 'https://github.com/o/r' });
  assert.match(decodeURIComponent(g.calls[0]), /q=make pdf forms skill in:name,description,readme/);
  await S.search('make pdf forms'); assert.equal(g.calls.length, 1, 'the same words come from the cache');
  t = 36e5 + 1; await S.search('make pdf forms'); assert.equal(g.calls.length, 2, 'an hour later it asks again');
  assert.deepEqual(await S.search('!! a'), { items: [] });
  for (const [s, re] of [[0, /could not be reached/], [403, /limit for requests without a login/], [429, /limit/], [500, /answered 500/]]) {
    const f = gh({ fail: s }), F = makeScout({ get: f.get }); assert.match((await F.search('pdf')).error, re); await F.search('pdf'); assert.equal(f.calls.length, 2, 'a failure is not cached');
  }
});
test('fetch: a skill folder as text, SKILL.md first, CRLF made LF', async () => {
  const g = gh(), r = await makeScout({ get: g.get }).fetch('https://github.com/o/r/tree/main/skills/a');
  assert.equal(r.name, 'a-skill'); assert.equal(r.description, 'Does A'); assert.equal(r.source, 'o/r/skills/a'); assert.equal(r.url, 'https://github.com/o/r/tree/main/skills/a');
  assert.equal(r.license, null); assert.equal(r.stars, 12);
  assert.deepEqual(r.files.map(f => f.path), ['SKILL.md', 'ref.md']); assert.ok(!r.files[0].text.includes('\r'));
});
test('fetch: a repository of skills names its skills; a folder without one says so', async () => {
  const g = gh(), S = makeScout({ get: g.get }), r = await S.fetch('o/r');
  assert.deepEqual(r.choices, ['o/r/skills/a', 'o/r/skills/b']); assert.match(r.error, /Propose one of these/);
  const n = await makeScout({ get: gh({ files: { 'skills/a/SKILL.md': undefined } }).get }).fetch('o/r/docs'); assert.ok(n.error);
});
test('fetch: refuses big, binary, odd and badly named skills, and says why', async () => {
  const many = Object.fromEntries(Array.from({ length: MAXF + 1 }, (_, i) => [`skills/a/f${i}.md`, 'x']));
  assert.match((await makeScout({ get: gh({ files: many }).get }).fetch('o/r/skills/a')).error, /at most 40/);
  assert.match((await makeScout({ get: gh({ files: { 'skills/a/big.md': 'x'.repeat(401 * 1024) } }).get }).fetch('o/r/skills/a')).error, /at most 400 KB/);
  assert.match((await makeScout({ get: gh({ files: { 'skills/a/tool.exe': 'MZ' } }).get }).fetch('o/r/skills/a')).error, /tool\.exe, which is not a text file/);
  assert.match((await makeScout({ get: gh({ files: { 'skills/a/x.md': 'a\0b' } }).get }).fetch('o/r/skills/a')).error, /not a text file/);
  assert.match((await makeScout({ get: gh({ files: { 'skills/a/SKILL.md': '---\nname: Bad Name\n---\n' } }).get }).fetch('o/r/skills/a')).error, /not one the board installs/);
  assert.match((await makeScout({ get: gh({ fail: 404 }).get }).fetch('o/r/skills/a')).error, /o\/r: not found on GitHub/);
});
