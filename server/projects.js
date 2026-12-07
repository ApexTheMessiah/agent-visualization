// The project list: desk sessions of the signed-in account, grouped by project folder. Reads Claude Desktop's files; never writes.
const fs = require('fs'), path = require('path');
const read = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const home = cwd => String(cwd).replace(/[\\/]\.claude[\\/]worktrees[\\/][^\\/]+([\\/].*)?$/i, ''); // a git worktree belongs to its project
const base = d => d.split(/[\\/]+/).filter(Boolean).pop() || d; // the folder's name whichever slash the path uses: Desktop's files hold Windows paths, read on any OS
const proj = cwd => home(cwd).toLowerCase().replace(/\//g, '\\').replace(/\\+$/, ''); // key of a project folder: case, slash kind and worktrees do not matter

// P = { desk, config } paths. Whether a project runs is the board's own On switch (user, 2026-11-19), not an open Desktop session.
// made: board.json's made list (projects the board made or added), merged in by merge()
function projects(P, made) {
  // only the signed-in account's folder: old accounts keep their files, but the app no longer lists them
  const acct = read(P.config)?.lastKnownAccountUuid, deskDir = typeof acct == 'string' && /^[\w-]+$/.test(acct) && fs.existsSync(path.join(P.desk, acct)) ? path.join(P.desk, acct) : P.desk;
  const desk = fs.existsSync(deskDir) ? fs.readdirSync(deskDir, { recursive: true }).filter(f => /local_[^\\/]*\.json$/.test(f) && !/(^|[\\/])waiting-input[\\/]/.test(f)) /* the app's stubs share the file name but hold no data */.map(f => read(path.join(deskDir, f))).filter(s => s && s.sessionId) : [];
  const by = new Map();
  for (const s of desk) {
    const cwd = s.originCwd || s.cwd;
    if (s.isArchived || s.isDeleted || !s.folderPlace || s.remoteControlSpawn || !cwd) continue;
    const key = proj(cwd), p = by.get(key) || by.set(key, { key, name: base(home(cwd)), dir: home(cwd), sessions: 0 }).get(key);
    p.sessions++;
  }
  const list = [...by.values()].sort((a, b) => a.name.localeCompare(b.name));
  return made ? merge(list, made).list : list;
}
// Projects the board made (New project) or added (Add a folder), from board.json's made: [{ dir, name, t }], join Desktop's list under the same
// key rule, so one Desktop also lists appears once, as Desktop has it. A folder that is gone (or a drive not plugged in) drops out into gone,
// for a note: its record stays, so the project comes back with its folder. sessions: Desktop's count, which is 0 for one only the board knows
function merge(list, made) {
  const keys = new Set(list.map(p => p.key)), out = [...list], gone = [];
  for (const m of Array.isArray(made) ? made : []) {
    if (!m || typeof m.dir != 'string' || typeof m.name != 'string') continue;
    const key = proj(m.dir); if (keys.has(key)) continue; keys.add(key);
    let there = false; try { there = fs.statSync(m.dir).isDirectory(); } catch { /* gone, or not readable: not listed */ }
    (there ? out : gone).push({ key, name: m.name, dir: m.dir, ...(there && { sessions: 0, made: true }) });
  }
  return { list: out.sort((a, b) => a.name.localeCompare(b.name)), gone };
}
module.exports = { projects, merge, home, proj };
