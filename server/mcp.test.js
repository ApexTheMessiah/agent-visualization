// Run: node --test server/mcp.test.js. Drives server/mcp.js over stdio against a fake board.
const test = require('node:test'), assert = require('node:assert/strict'), http = require('http'), cp = require('child_process'), path = require('path');

test('mcp: tools by kind; a call posts to /api/mcp as its card and returns the board text or an error', async () => {
  const got = [], board = http.createServer((req, res) => { let b = ''; req.on('data', d => b += d); req.on('end', () => {
    const j = JSON.parse(b); got.push({ host: req.headers.host, ...j });
    if (req.url === '/api/perm') { res.writeHead(j.tool === 'Bash' ? 200 : 500, { 'content-type': 'application/json' }); return setTimeout(() => res.end(JSON.stringify(j.tool === 'Bash' ? { behavior: 'allow', updatedInput: j.input } : { error: 'boom' })), 50); }
    res.writeHead(j.args.bad ? 400 : 200, { 'content-type': 'application/json' }); res.end(JSON.stringify(j.args.bad ? { error: 'name: fix it' } : { result: 'Sent to You.' }));
  }); });
  await new Promise(r => board.listen(0, '127.0.0.1', r));
  const port = board.address().port;
  const run = async (kind, msgs) => {
    const p = cp.spawn(process.execPath, [path.join(__dirname, 'mcp.js')], { env: { ...process.env, BOARD_PORT: String(port), BOARD_KEY: 'k', BOARD_CARD: 'web', BOARD_KIND: kind } });
    let out = ''; p.stdout.on('data', d => out += d);
    const want = msgs.filter(m => m.id !== undefined).length;
    p.stdin.write(msgs.map(m => JSON.stringify({ jsonrpc: '2.0', ...m }) + '\n').join(''));
    await new Promise((r, x) => { const t = setInterval(() => { if (out.split('\n').filter(Boolean).length >= want) { clearInterval(t); r(); } }, 10); setTimeout(() => { clearInterval(t); x(new Error('no answer: ' + out)); }, 5000); });
    p.stdin.end(); return out.split('\n').filter(Boolean).map(l => JSON.parse(l)).sort((a, b) => a.id - b.id);
  };
  const lead = await run('lead', [{ id: 1, method: 'initialize', params: {} }, { id: 2, method: 'tools/list' }]);
  assert.deepEqual(lead[1].result.tools.map(t => t.name), ['propose_team', 'message_manager', 'find_skills', 'show_work', 'permission']);
  const boss = await run('boss', [{ id: 1, method: 'tools/list' }, { id: 2, method: 'tools/call', params: { name: 'propose_team', arguments: { members: [] } } },
    { id: 3, method: 'tools/call', params: { name: 'assign', arguments: { bad: true } } }, { id: 4, method: 'nope' }]);
  assert.deepEqual(boss[0].result.tools.map(t => t.name), ['propose_team', 'assign', 'message_manager', 'decide_permission', 'merge_run', 'find_skills', 'show_work', 'log_decision', 'permission']);
  for (const t of boss[0].result.tools) assert.ok(t.description && t.inputSchema?.type === 'object', t.name); // one bad tool and the CLI loads none (seen live)
  assert.deepEqual(boss[1].result, { content: [{ type: 'text', text: 'Sent to You.' }] });
  assert.deepEqual(boss[2].result, { isError: true, content: [{ type: 'text', text: 'name: fix it' }] });
  assert.equal(boss[3].error.code, -32601);
  assert.deepEqual(got.map(g => [g.host, g.key, g.card, g.tool]), [[`127.0.0.1:${port}`, 'k', 'web', 'propose_team'], [`127.0.0.1:${port}`, 'k', 'web', 'assign']]);
  const lone = await run('lead', [{ id: 1, method: 'tools/call', params: { name: 'assign', arguments: {} } }]); // not a lead's tool
  assert.equal(lone[0].result.isError, true); assert.equal(got.length, 2);
  const perm = await run('lead', [{ id: 1, method: 'tools/call', params: { name: 'permission', arguments: { tool_name: 'Bash', input: { command: 'ls' }, tool_use_id: 't9' } } },
    { id: 2, method: 'tools/call', params: { name: 'permission', arguments: { tool_name: 'Edit', input: {} } } }]);
  assert.deepEqual(JSON.parse(perm[0].result.content[0].text), { behavior: 'allow', updatedInput: { command: 'ls' } });
  assert.deepEqual(JSON.parse(perm[1].result.content[0].text), { behavior: 'deny', message: 'boom' }); // any failure denies, as JSON
  assert.deepEqual(got.slice(2).map(g => [g.card, g.tool, g.tuid]), [['web', 'Bash', 't9'], ['web', 'Edit', undefined]]);
  board.close();
});
