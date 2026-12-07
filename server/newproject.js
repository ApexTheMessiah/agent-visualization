// New project: a folder, `git init`, a README and its first commit, and optionally a private GitHub repo (gh). Nothing else is started.
// Add a folder: an existing project folder, checked as strictly. Both are listed by the board itself (board.json's made), not by Claude Desktop
const fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process'), { AB, same } = require('./worktree');
const NAME = /^[a-z0-9-]{2,40}$/, CTRL = /[\x00-\x1f\x7f]/;
const ok = (v, max, min = 1) => typeof v == 'string' && v.length <= max && v.trim().length >= min && !CTRL.test(v);
const defaultRun = (cmd, args, cwd) => cp.execFileSync(cmd, args, { cwd, stdio: ['ignore', 'ignore', 'pipe'], timeout: 60000, windowsHide: true }); // stderr: git's own words when a step fails
const why = e => String(e.stderr || e.code || e.message || e).trim().split(/\r?\n/).pop().slice(0, 160);

// the real path of p even when its last parts do not exist yet (links and junctions on the way are resolved)
function real(p) {
  const rest = []; let q = path.resolve(p);
  for (;;) { try { return path.join(fs.realpathSync.native(q), ...rest); } catch { const up = path.dirname(q); if (up == q) throw new Error('no such drive'); rest.unshift(path.basename(q)); q = up; } }
}
const inside = (root, p) => { const r = path.relative(root, p); return r !== '' && !r.startsWith('..') && !path.isAbsolute(r); };

// { dir, repo?, ghError? } or { code, error }. root: the only place a project may go. j: { name, goal, folder?, gh? }, checked here
function create(root, j, run = defaultRun) {
  const bad = e => ({ code: 400, error: e });
  if (!j || typeof j.name != 'string' || !NAME.test(j.name)) return bad('name: 2 to 40 characters, lower-case letters, digits and -');
  if (!ok(j.goal, 300, 3)) return bad('goal: 3 to 300 characters on one line');
  if (!(j.folder == null || ok(j.folder, 500))) return bad('folder: a path of at most 500 characters');
  if (!(j.gh == null || typeof j.gh == 'boolean')) return bad('gh: true or false');
  const want = j.folder == null || !j.folder.trim() ? path.join(root, j.name) : j.folder.trim();
  if (!path.isAbsolute(want) || want.split(/[\\/]+/).includes('..')) return bad('folder: a full path, without ..'); // a relative path would be read from the server's own working directory
  let dir; try { const r = real(root); if (!fs.statSync(root).isDirectory()) throw 0; dir = real(want); if (!inside(r, dir) || path.dirname(dir) !== r) return bad(`folder: must be directly inside ${root}`); } catch { return bad('folder: cannot be checked'); } // shortcut: direct children only (never inside another project); upgrade if groups of projects are wanted
  let made = false;
  try {
    if (fs.existsSync(dir)) { if (!fs.statSync(dir).isDirectory() || fs.readdirSync(dir).length) return { code: 409, error: 'folder: it exists and is not empty' }; }
    else { fs.mkdirSync(dir, { recursive: true }); made = true; }
    run('git', ['init', '-q'], dir);
    fs.writeFileSync(path.join(dir, 'README.md'), `# ${j.name}\n\n${j.goal.trim()}\n`, { flag: 'wx' });
  } catch (e) { if (made) try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* left behind: say so */ } return { code: 500, error: 'could not create the project: ' + (e.code || e.message).toString().slice(0, 100) }; }
  // The first commit, as the board (worktree.js's AB, never your identity; unsigned, so no key prompt), so the team can work in a board worktree
  // from its first turn. The Boss file is not in it: .claude/agents/ stays out of git (write.js exclude) and reaches the worktree by sync.
  // A failure keeps the project as before (the team works in its folder) and says why
  try { run('git', ['add', 'README.md'], dir); run('git', [...AB, '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', `Start ${j.name}`], dir); }
  catch (e) { return { dir, commitError: why(e), ...(j.gh && { ghError: 'skipped: there is no commit to push' }) }; }
  if (!j.gh) return { dir };
  try { run('gh', ['repo', 'create', j.name, '--private', '--source', '.', '--remote', 'origin', '--push'], dir); } // the local project is fine without GitHub: a failure here keeps the folder
  catch (e) { return { dir, ghError: (e.code || e.message).toString().slice(0, 100) }; }
  return { dir, repo: true };
}

// Add a folder (user, 2026-11-30): { dir, name, init? } or { code, error, init? }. j: { folder, init? }. o: { board: [the board's own folders], home?, run? }.
// As strict as create, so the board never becomes a way to register a system folder for agents to work in: a full path without .., that
// exists and is a folder; not a drive root, your home folder or a folder above it, a hidden folder or one inside it, a system folder, or the
// board's own folders, inside them or above them. It must be the top of its own git repo; a folder that is no repo gets git init only when
// You ticked it (init: true), and a folder inside another repo is refused (its worktree would branch that repo)
const SYS = process.platform === 'win32' ? [process.env.SystemRoot || 'C:\\Windows', process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.ProgramData]
  : ['/etc', '/usr', '/bin', '/sbin', '/lib', '/lib64', '/boot', '/proc', '/sys', '/dev', '/run', '/System', '/Library', '/Applications'];
const at = (a, b) => path.relative(a, b) === ''; // the same path; relative() folds case on Windows
function add(j, o = {}) {
  const bad = (e, code = 400) => ({ code, error: e });
  if (!j || !ok(j.folder, 500)) return bad('folder: a path of at most 500 characters');
  if (!(j.init == null || typeof j.init == 'boolean')) return bad('init: true or false');
  const want = j.folder.trim();
  if (!path.isAbsolute(want) || want.split(/[\\/]+/).includes('..')) return bad('folder: a full path, without ..');
  let dir; try { dir = fs.realpathSync.native(want); } catch { return bad('folder: there is no such folder'); }
  try { if (!fs.statSync(dir).isDirectory()) return bad('folder: that is a file, not a folder'); } catch { return bad('folder: cannot be checked'); }
  const re = p => { try { return fs.realpathSync.native(p); } catch { return path.resolve(p); } }, home = re(o.home || os.homedir());
  if (path.parse(dir).root === dir) return bad('folder: a drive root cannot be a project');
  if (at(dir, home) || inside(dir, home)) return bad('folder: your home folder, or a folder that holds it, cannot be a project');
  if ((o.board || []).map(re).some(b => at(b, dir) || inside(b, dir) || inside(dir, b))) return bad("folder: the board's own folder, or one inside or above it, cannot be a project");
  if (path.relative(path.parse(dir).root, dir).split(path.sep).some(s => s.startsWith('.'))) return bad('folder: a hidden folder, or one inside it, cannot be a project');
  if (SYS.filter(Boolean).map(re).some(s => at(s, dir) || inside(s, dir))) return bad('folder: a system folder cannot be a project');
  let top = null; try { top = cp.execFileSync('git', ['-C', dir, 'rev-parse', '--show-toplevel'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true }).trim(); } catch { /* not a git repo */ }
  if (top && !same(top, dir)) return bad(`folder: it is inside the git repository ${top}. Add that folder instead`);
  if (!top && j.init !== true) return { code: 409, init: true, error: 'It is not a git repository yet. Tick "Make it a git repository" to run git init in it, or pick the top folder of its repository.' };
  if (!top) try { (o.run || defaultRun)('git', ['init', '-q'], dir); } catch (e) { return bad('git init failed: ' + why(e), 500); }
  return { dir, name: path.basename(dir), ...(!top && { init: true }) };
}
module.exports = { create, add };
