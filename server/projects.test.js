// Run: node --test server/projects.test.js
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const { projects, merge, proj } = require('./projects');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pr-')), P = { desk: path.join(tmp, 'desk'), config: path.join(tmp, 'config.json') };
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const put = (f, o) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(o)); };
const mine = path.join(P.desk, 'acct-1'), D = (id, o) => put(path.join(mine, 'ws', `local_${id}.json`), { sessionId: 'local_' + id, folderPlace: 'x', ...o });
fs.writeFileSync(P.config, JSON.stringify({ lastKnownAccountUuid: 'acct-1' }));
const alpha = 'C:\\w\\Alpha', beta = 'C:\\w\\Beta';
D('a1', { cwd: alpha, cliSessionId: 'cli-a1' });
D('a2', { cwd: alpha + '\\.claude\\worktrees\\x', originCwd: alpha }); // folds into Alpha
D('a3', { cwd: alpha, isArchived: true });
D('a4', { cwd: alpha, isDeleted: true });
D('a5', { cwd: alpha, folderPlace: null });
D('a6', { cwd: alpha, remoteControlSpawn: {} });
D('b1', { cwd: beta, cliSessionId: 'cli-b1' });
D('c1', { cwd: 'C:\\w\\Gamma' });
put(path.join(mine, 'waiting-input', 'local_x.json'), { sessionId: 'local_w', folderPlace: 'x', cwd: 'C:\\w\\Stub' });
put(path.join(P.desk, 'acct-2', 'ws', 'local_o.json'), { sessionId: 'local_o', folderPlace: 'x', cwd: 'C:\\w\\Other' });

test('groups and filters', () => {
  const r = projects(P);
  assert.deepEqual(r.map(p => [p.name, p.sessions]), [['Alpha', 2], ['Beta', 1], ['Gamma', 1]]);
  assert.equal(r[0].dir, alpha); assert.equal(r[0].key, 'c:\\w\\alpha');
});
test('merge: projects the board made or added join the list once each under the same key rule; a gone folder drops out into gone', () => {
  const T = fs.mkdtempSync(path.join(tmp, 'm-')), made = path.join(T, 'made-one'), both = path.join(T, 'Both'), gone = path.join(T, 'gone');
  fs.mkdirSync(made); fs.mkdirSync(both);
  const desk = [{ key: proj(both), name: 'Both', dir: both, sessions: 3 }], again = (process.platform === 'win32' ? both.toUpperCase() : both) + path.sep; // other case on Windows, a trailing slash: the same project
  const r = merge(desk, [{ dir: made, name: 'made-one', t: 1 }, { dir: again, name: 'both', t: 2 }, { dir: gone, name: 'gone', t: 3 }, null, { dir: 5, name: 'x' }]);
  assert.deepEqual(r.list.map(p => [p.name, p.dir, p.sessions, !!p.made]), [['Both', both, 3, false], ['made-one', made, 0, true]]); // Desktop's entry wins, once
  assert.equal(r.list[1].key, proj(made));
  assert.deepEqual(r.gone, [{ key: proj(gone), name: 'gone', dir: gone }]);
  assert.deepEqual(merge(desk, undefined), { list: desk, gone: [] });
  assert.deepEqual(projects(P, [{ dir: made, name: 'made-one', t: 1 }]).map(p => p.name), ['Alpha', 'Beta', 'Gamma', 'made-one']); // projects() takes the made list too
});
