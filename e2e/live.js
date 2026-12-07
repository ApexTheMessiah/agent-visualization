// The real board with REAL claude sessions, on a throwaway data folder: for trying /next the way it is used, on any OS.
// It never touches the real board.json, Claude Desktop's files or ~/.claude: projects, the fake "Desktop" session list and skills live under --data.
//   node e2e/live.js serve --data <dir> --port <n> [--perm-wait <ms>]   start the board (the first run makes the data folder);
//                                                       --perm-wait: how long a lead's permission ask waits for You before it goes to the Boss (default 10 minutes)
//   node e2e/live.js open  --data <dir> <folder>        list <folder> as a project, as opening it in Claude Desktop would
//   node e2e/live.js skill --data <dir> <SKILL.md folder>...   copy skills in as the user's personal skills
// CLAUDE_CLI names the claude binary (default: claude on PATH). Each manager session is a real `claude -p` and uses real usage.
const fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process'), crypto = require('crypto');
const arg = k => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : null; };
const cmd = process.argv[2], data = path.resolve(arg('data') || path.join(os.tmpdir(), 'agent-board-live'));
const P = { desk: path.join(data, 'desk'), config: path.join(data, 'config.json') }, root = path.join(data, 'projects'), skills = path.join(data, 'skills');
for (const d of [path.join(P.desk, 'acct', 'ws'), root, skills]) fs.mkdirSync(d, { recursive: true });
if (!fs.existsSync(P.config)) fs.writeFileSync(P.config, JSON.stringify({ lastKnownAccountUuid: 'acct' }));
const rest = process.argv.slice(3).filter((a, i, l) => !a.startsWith('--') && !(l[i - 1] || '').startsWith('--'));
if (cmd === 'open') {
  for (const f of rest) { const dir = path.resolve(f), id = 'local_' + crypto.createHash('sha1').update(dir).digest('hex').slice(0, 12); fs.writeFileSync(path.join(P.desk, 'acct', 'ws', id + '.json'), JSON.stringify({ sessionId: id, folderPlace: 'x', cwd: dir })); console.log('listed', dir); }
} else if (cmd === 'skill') {
  for (const f of rest) { const to = path.join(skills, path.basename(path.resolve(f))); fs.cpSync(path.resolve(f), to, { recursive: true }); console.log('skill', path.basename(to)); }
} else if (cmd === 'serve') {
  const { makeServer } = require('../server/board'), cli = process.env.CLAUDE_CLI || 'claude', log = fs.createWriteStream(path.join(data, 'sessions.log'), { flags: 'a' });
  // the board's own spawn options, but the claude on this machine and this process's environment (its login); stderr is kept for debugging
  const spawn = (_, args, o) => { const p = cp.spawn(cli, args, { ...o, env: { ...process.env, MCP_TOOL_TIMEOUT: String(24 * 3600e3) } }); log.write(`\n[${new Date().toISOString()}] spawn in ${o.cwd}: ${args.filter(a => a.length < 80).join(' ')}\n`); p.stderr.on('data', d => log.write(d)); p.on('exit', c => log.write(`[exit ${c}]\n`)); return p; };
  const s = makeServer({ P, file: path.join(data, 'board.json'), root, spawn, skills: { skills, plugins: path.join(data, 'installed_plugins.json') }, ...(arg('perm-wait') && { permWait: +arg('perm-wait') }) });
  process.on('exit', () => s.runner?.stopAll()); process.on('SIGINT', () => process.exit(0)); process.on('SIGTERM', () => process.exit(0));
  s.listen(+arg('port') || 0, '127.0.0.1', () => console.log(`Live board: http://127.0.0.1:${s.address().port}/next   data: ${data}`));
} else { console.log('usage: node e2e/live.js serve|open|skill --data <dir> ...'); process.exit(1); }
