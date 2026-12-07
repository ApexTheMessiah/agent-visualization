// Worktrees for board runs (step 7c): one kept worktree per project, where the Boss, leads and agents work, so they never edit
// your checkout. The board copies the agent files in, commits the worktree in one commit, checks for overlap and merges.
// git runs with fixed arguments (execFileSync, no shell); nothing here takes a command from a model.
const cp = require('child_process'), fs = require('fs'), path = require('path');
const git = (dir, ...a) => cp.execFileSync('git', ['-C', dir, ...a], { encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }).replace(/\s+$/, ''); // the end only: a status line starts with a space
const tryGit = (dir, ...a) => { try { return git(dir, ...a); } catch { return null; } };
// The same folder however it is spelled: an 8.3 short name (C:\Users\RUNNER~1), a junction, a subst drive, other case or slashes. git prints the
// long real path, so compare real paths; a path that does not exist compares as written. Windows folds case, other systems do not
const real = p => { try { return fs.realpathSync.native(p); } catch { return path.resolve(p); } }, fold = s => process.platform === 'win32' ? s.toLowerCase() : s;
const same = (a, b) => fold(real(a)) === fold(real(b));
const nul = t => (t || '').split('\0').filter(Boolean);
const AG = d => path.join(d, '.claude', 'agents');

// Why the project can't get a worktree, or null. A folder inside another repo (like a spike under .scratch) would branch that repo instead
function refuse(dir) {
  const top = tryGit(dir, 'rev-parse', '--show-toplevel');
  if (!top) return 'The project folder is not a git repo.';
  if (!same(top, dir)) return `The project folder is inside another git repo (${top}), not the top of its own.`;
  if (!tryGit(dir, 'rev-parse', '--verify', '--quiet', 'HEAD')) return 'The project has no commit yet.';
  if (tryGit(dir, 'rev-parse', '--abbrev-ref', 'HEAD') === 'HEAD') return 'The project is on a detached HEAD, not a branch.';
  return null;
}
// The worktree in `wt` ({ dir, branch }) if it still exists, else a new one at <project>/.claude/worktrees/board-<stamp> on branch board/<stamp>.
// Returns { dir, branch, made } or { error }. The worktree folder is added to .git/info/exclude so your checkout's status stays clean.
function ensure(dir, wt, now = new Date()) {
  if (wt && fs.existsSync(path.join(wt.dir, '.git')) && tryGit(dir, 'rev-parse', '--verify', '--quiet', 'refs/heads/' + wt.branch)) return { ...wt, made: false };
  const why = refuse(dir); if (why) return { error: why };
  tryGit(dir, 'worktree', 'prune'); // a recorded worktree whose folder is gone: forget it, then drop board branches already merged (-d keeps unmerged work)
  for (const br of (tryGit(dir, 'for-each-ref', '--format=%(refname:short)', 'refs/heads/board/') || '').split('\n').filter(Boolean)) tryGit(dir, 'branch', '-d', br);
  const z = n => String(n).padStart(2, '0'), stamp = `${now.getFullYear()}${z(now.getMonth() + 1)}${z(now.getDate())}-${z(now.getHours())}${z(now.getMinutes())}`, branch = 'board/' + stamp, wdir = path.join(dir, '.claude', 'worktrees', 'board-' + stamp);
  try {
    const ex = path.join(git(dir, 'rev-parse', '--git-common-dir').replace(/^(?![A-Za-z]:|\/)/, dir + '/'), 'info', 'exclude');
    const t = fs.existsSync(ex) ? fs.readFileSync(ex, 'utf8') : '';
    if (!/^\/?\.claude\/worktrees\/?$/m.test(t)) { fs.mkdirSync(path.dirname(ex), { recursive: true }); fs.appendFileSync(ex, (t && !t.endsWith('\n') ? '\n' : '') + '.claude/worktrees/\n'); }
    git(dir, 'worktree', 'add', '-b', branch, wdir, 'HEAD');
  } catch (e) { return { error: 'git worktree add failed: ' + String(e.stderr || e.message).trim().split('\n').pop() }; }
  return { dir: wdir, branch, made: true };
}
// Copies the project's agent files into the worktree (the board writes them in the project; they are out of git, so a worktree has none)
function sync(dir, wdir) {
  const from = AG(dir), to = AG(wdir), have = fs.existsSync(from) ? fs.readdirSync(from).filter(n => n.endsWith('.md')) : [];
  fs.mkdirSync(to, { recursive: true });
  for (const n of fs.readdirSync(to)) if (n.endsWith('.md') && !have.includes(n)) fs.rmSync(path.join(to, n));
  for (const n of have) fs.copyFileSync(path.join(from, n), path.join(to, n));
  skills(dir, wdir);
}
// The project's own skills (.claude/skills) that git does not track never reach a worktree, so its agents could not load them (2026-11-30).
// Each such folder is copied in with a COPY mark, refreshed at every sync, and kept out of the team's commit, changes and merge
const SKD = d => path.join(d, '.claude', 'skills'), COPY = '.agent-board-copy', ls = d => { try { return fs.readdirSync(d); } catch { return []; } };
const copies = wdir => ls(SKD(wdir)).filter(n => fs.existsSync(path.join(SKD(wdir), n, COPY)));
function skills(dir, wdir) {
  const from = SKD(dir), to = SKD(wdir), want = ls(from).filter(n => { try { return fs.statSync(path.join(from, n)).isDirectory(); } catch { return false; } }).filter(n => !tryGit(wdir, 'ls-files', '--', '.claude/skills/' + n));
  for (const n of copies(wdir)) if (!want.includes(n)) fs.rmSync(path.join(to, n), { recursive: true, force: true });
  for (const n of want) {
    const t = path.join(to, n); if (fs.existsSync(t) && !fs.existsSync(path.join(t, COPY))) continue; // the team's own folder of that name: left alone
    fs.rmSync(t, { recursive: true, force: true }); fs.cpSync(path.join(from, n), t, { recursive: true, dereference: true }); fs.writeFileSync(path.join(t, COPY), 'Copied by Agent Board from the project folder; not part of the team\'s work.\n');
  }
}
const AB = ['-c', 'user.name=Agent Board', '-c', 'user.email=agent-board@localhost'], last = e => String(e.stderr || e.message).trim().split('\n').pop();
const unmerged = d => nul(tryGit(d, 'diff', '--name-only', '-z', '--diff-filter=U'));
// Commits the worktree (one commit), brings your branch's new commits into it (a conflict stays in the worktree for the team to fix),
// then merges it into your branch unless a file the team changed is also changed, uncommitted, in your checkout. Afterwards the board
// branch moves up to yours. { ok, text } or { error, files?, team? } (team: the team must fix files in the worktree).
const sideNote = wt => { const s = side(wt); return s.length ? ` Not included: ${s.map(x => `${x.dir} (${x.files} changed file${x.files > 1 ? 's' : ''})`).join(', ')}, an agent's own worktree. Have its lead bring that work into the board worktree, then merge again.` : ''; };
function commit(wt, msg, force) {
  git(wt.dir, 'add', '-A'); git(wt.dir, 'reset', '-q', '--', '.claude/agents'); tryGit(wt.dir, 'reset', '-q', '--', '.claude/worktrees'); // nor an agent's own worktree (side()) // agent files are the board's copies (sync), not the team's work; an exclude pathspec fails when the folder is ignored
  for (const n of copies(wt.dir)) git(wt.dir, 'reset', '-q', '--', '.claude/skills/' + n); // the skill copies too (skills())
  if (force || tryGit(wt.dir, 'diff', '--cached', '--quiet') === null) git(wt.dir, ...AB, 'commit', '-q', '-m', msg); // force: this commit ends a fixed merge
}
function merge(dir, wt, summary) {
  const why = refuse(dir); if (why) return { error: why };
  if (!wt || !fs.existsSync(path.join(wt.dir, '.git'))) return { error: 'This project has no board worktree yet.' };
  const msg = 'Board run: ' + (String(summary || '').replace(/\s+/g, ' ').trim().slice(0, 200) || 'work from the board');
  if (tryGit(dir, 'rev-parse', '-q', '--verify', 'MERGE_HEAD')) return { error: 'Not merged: your checkout is in the middle of a merge. Finish or abort it first.' }; // our abort below would throw away your resolutions
  const into = git(dir, 'rev-parse', '--abbrev-ref', 'HEAD'), mid = !!tryGit(wt.dir, 'rev-parse', '-q', '--verify', 'MERGE_HEAD');
  if (mid) { // last time your commits clashed; the team was asked to fix the files
    const left = unmerged(wt.dir).filter(f => { try { return /^(<{7}|>{7})( |$)/m.test(fs.readFileSync(path.join(wt.dir, f), 'utf8')); } catch { return false; } });
    if (left.length) return { error: `Not merged: these files in the board worktree still have conflict markers: ${left.join(', ')}. Have a lead fix them, then call merge_run again.`, files: left, team: true };
  }
  try { commit(wt, msg, mid); } catch (e) { return { error: 'Could not commit the worktree: ' + last(e) }; }
  try { // so only your uncommitted changes can clash below. The board's agent copies go first: if your repo tracks agent files, they block git
    fs.rmSync(AG(wt.dir), { recursive: true, force: true }); tryGit(wt.dir, 'checkout', 'HEAD', '--', '.claude/agents'); for (const n of copies(wt.dir)) fs.rmSync(path.join(SKD(wt.dir), n), { recursive: true, force: true }); // a skill You committed since would clash with its untracked copy
    git(wt.dir, ...AB, 'merge', '--no-edit', '-m', `Bring ${into} into ${wt.branch}`, into);
  } catch (e) {
    const clash = unmerged(wt.dir);
    if (clash.length) return { error: `Not merged: your commits on ${into} and the team's work both changed ${clash.join(', ')}. The conflict is left in the board worktree (${wt.dir}): have a lead fix those files, then call merge_run again.`, files: clash, team: true };
    tryGit(wt.dir, 'merge', '--abort'); return { error: `Could not bring ${into} into the board worktree: ` + last(e) };
  } finally { try { sync(dir, wt.dir); } catch { /* a locked file: sessions resync on their next send */ } }
  const mb = git(dir, 'merge-base', 'HEAD', wt.branch);
  const theirs = nul(git(dir, 'diff', '--name-only', '-z', mb, wt.branch)); // -z: raw names, so non-ASCII names match on both sides
  if (!theirs.length) return { ok: true, text: `Nothing to merge: ${wt.branch} has no changes that ${into} lacks.${sideNote(wt)}` };
  const mine = new Set(nul(git(dir, 'diff', '--name-only', '-z', mb, 'HEAD'))), st = nul(git(dir, 'status', '--porcelain', '-z', '-uall'));
  for (let i = 0; i < st.length; i++) { mine.add(st[i].slice(3)); if (/^[RC]/.test(st[i])) mine.add(st[++i]); } // "XY name"; a rename's old name follows bare
  const both = theirs.filter(f => mine.has(f));
  if (both.length) return { error: `Not merged: these files changed both on ${wt.branch} and in your checkout: ${both.join(', ')}.`, files: both };
  try { git(dir, ...AB, 'merge', '--no-ff', '--no-edit', '-m', `Merge ${wt.branch}: ${msg}`, wt.branch); }
  catch (e) { tryGit(dir, 'merge', '--abort'); return { error: 'git merge failed and was undone: ' + last(e) }; }
  tryGit(wt.dir, 'merge', '--ff-only', into); // the board branch moves up to yours, so the next work starts from it
  return { ok: true, text: `Merged ${wt.branch} into ${into}: ${theirs.length} file${theirs.length > 1 ? 's' : ''} (${theirs.slice(0, 8).join(', ')}${theirs.length > 8 ? ', …' : ''}).${sideNote(wt)}` };
}
// What the team changed: the worktree's files as they are now (committed, staged, unstaged, untracked) against the merge-base of your
// branch and the board branch. { branch, into, files: [{ path, add, del, state: A|M|D }] } (add/del null: binary) or { error }
function base(dir, wt) {
  const why = refuse(dir); if (why) return { error: why };
  if (!wt || !fs.existsSync(path.join(wt.dir, '.git'))) return { error: 'This project has no board worktree yet.' };
  try { const into = git(dir, 'rev-parse', '--abbrev-ref', 'HEAD'); return { into, mb: git(dir, 'merge-base', 'HEAD', wt.branch) }; } catch (e) { return { error: last(e) }; }
}
const team = f => !f.startsWith('.claude/agents/') && !f.startsWith('.claude/worktrees/'); // the board's copies, never the team's work; nor an agent's own worktree (side())
// Worktrees an agent made inside the board worktree (live run 3, T8: Claude Code's isolated agents work in .claude/worktrees/agent-*): Changes
// and merge do not take their work, so the board says so. [{ dir, branch, files }]: each with changes the board branch lacks
function side(wt) {
  const out = [], top = real(wt.dir); let cur = null;
  for (const l of (tryGit(wt.dir, 'worktree', 'list', '--porcelain') || '').split('\n').concat('')) {
    if (l.startsWith('worktree ')) cur = { dir: l.slice(9) }; else if (cur && l.startsWith('branch ')) cur.branch = l.slice(7).replace(/^refs\/heads\//, '');
    else if (!l && cur) {
      const r = path.relative(top, real(cur.dir)), d = cur.dir, br = cur.branch || ''; cur = null;
      if (!r || r.startsWith('..') || path.isAbsolute(r)) continue;
      const mb = tryGit(d, 'merge-base', 'HEAD', wt.branch), f = new Set(mb ? nul(tryGit(d, 'diff', '--name-only', '-z', mb)) : []);
      for (const s of nul(tryGit(d, 'ls-files', '--others', '--exclude-standard', '-z'))) f.add(s);
      if (f.size) out.push({ dir: r.split(path.sep).join('/'), branch: br, files: f.size });
    }
  }
  return out;
}
const notCopy = wdir => { const c = copies(wdir); return f => !c.some(n => f.startsWith('.claude/skills/' + n + '/')); }; // the skill copies (skills()) neither
// shortcut: while a clash with your commits sits unfixed in the worktree, files from those commits are listed too; diff against MERGE_HEAD's base if that confuses
function changes(dir, wt) {
  const b = base(dir, wt); if (b.error) return b;
  try {
    const st = nul(git(wt.dir, 'diff', '--no-renames', '--name-status', '-z', b.mb)), files = [];
    const num = {}; for (const r of nul(git(wt.dir, 'diff', '--no-renames', '--numstat', '-z', b.mb))) { const [a, d, ...p] = r.split('\t'); num[p.join('\t')] = a === '-' ? [null, null] : [+a, +d]; }
    for (let i = 0; i < st.length; i += 2) if (team(st[i + 1])) files.push({ path: st[i + 1], add: num[st[i + 1]]?.[0] ?? null, del: num[st[i + 1]]?.[1] ?? null, state: st[i][0] === 'A' || st[i][0] === 'D' ? st[i][0] : 'M' });
    for (const f of nul(git(wt.dir, 'ls-files', '--others', '--exclude-standard', '-z')).filter(team).filter(notCopy(wt.dir))) {
      let t = null; try { t = fs.readFileSync(path.join(wt.dir, f)); } catch { /* gone since the list */ }
      files.push({ path: f, add: !t || t.includes(0) ? null : t.toString('utf8').split('\n').length - (t.at(-1) === 10 || !t.length ? 1 : 0), del: t && !t.includes(0) ? 0 : null, state: 'A' });
    }
    return { branch: wt.branch, into: b.into, files, side: side(wt) };
  } catch (e) { return { error: last(e) }; }
}
// One changed file's unified diff, { text } or { error }. path must be one of changes().files: it is only ever a name git gave us
function fileDiff(dir, wt, p, max = 200000) {
  const c = changes(dir, wt); if (c.error) return c;
  if (!c.files.some(f => f.path === p)) return { error: 'No such changed file.' };
  const b = base(dir, wt); if (b.error) return b;
  let t; try { t = git(wt.dir, '--literal-pathspecs', 'diff', '--no-renames', b.mb, '--', p); } catch (e) { t = String(e.stdout || ''); if (!t) return { error: last(e) }; } // over 1 MiB: git's output so far (ENOBUFS), cut below
  if (!t) try { git(wt.dir, 'diff', '--no-index', '--', '/dev/null', p); } catch (e) { t = String(e.stdout || ''); } // untracked: --no-index exits 1 when the files differ
  return { text: t.length > max ? t.slice(0, max) + `\n… (cut: the diff is ${t.length} characters; only the first ${max} are shown)` : t };
}
// A pull request instead of a local merge (Desktop parity 9): the team's work as one commit on the board branch, pushed to origin, and a pull
// request from it into your branch with the GitHub CLI. gh: the command to run it ([path, ...args]; tests use a stand-in). { ok, url, text } or { error }
const ghRun = (gh, cwd, a) => cp.execFileSync(gh[0], [...gh.slice(1), ...a], { cwd, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], timeout: 60e3 });
const ghErr = e => e.code === 'ENOENT' ? 'The GitHub CLI (gh) is not installed. Install it from cli.github.com, run "gh auth login" once, then try again.' : /auth login|not logged/i.test(String(e.stderr)) ? 'The GitHub CLI is not logged in. Run "gh auth login" once, then try again.' : last(e);
function pr(dir, wt, title, body, gh = ['gh']) {
  const why = refuse(dir); if (why) return { error: why };
  if (!wt || !fs.existsSync(path.join(wt.dir, '.git'))) return { error: 'This project has no board worktree yet.' };
  if (!tryGit(dir, 'remote', 'get-url', 'origin')) return { error: 'This project has no remote named origin, so there is nowhere to open a pull request. Use Merge run, or add the GitHub repository as origin first.' };
  const into = git(dir, 'rev-parse', '--abbrev-ref', 'HEAD'), t = String(title || '').replace(/\s+/g, ' ').trim().slice(0, 200) || 'Work from the board';
  if (tryGit(wt.dir, 'rev-parse', '-q', '--verify', 'MERGE_HEAD')) return { error: 'The board worktree is in the middle of a merge. Have a lead fix it, or merge locally, first.' };
  try { commit(wt, 'Board run: ' + t); } catch (e) { return { error: 'Could not commit the worktree: ' + last(e) }; }
  if (tryGit(wt.dir, 'rev-list', '--count', `${into}..HEAD`) === '0') return { error: `Nothing to put in a pull request: ${wt.branch} has no commits that ${into} lacks.` };
  try { git(wt.dir, 'push', '-q', '-u', 'origin', `HEAD:refs/heads/${wt.branch}`); } catch (e) { return { error: 'Could not push the board branch to origin: ' + last(e) }; }
  let out; try { out = ghRun(gh, dir, ['pr', 'create', '--base', into, '--head', wt.branch, '--title', t, '--body', String(body || '').slice(0, 20000) || 'Made by the team on Agent Board.']); }
  catch (e) { if (!/already exists/i.test(String(e.stderr))) return { error: 'Pushed, but the pull request was not opened: ' + ghErr(e) }; try { out = ghRun(gh, dir, ['pr', 'view', wt.branch, '--json', 'url', '--jq', '.url']); } catch (e2) { return { error: ghErr(e2) }; } }
  const url = (String(out).match(/https:\/\/\S+/) || [])[0]; if (!url) return { error: 'The GitHub CLI gave no pull request address: ' + String(out).trim().slice(0, 200) };
  return { ok: true, url, text: `Pushed ${wt.branch} and opened a pull request into ${into}: ${url}` };
}
// A pull request's state and checks, { state, title, number, url, checks: [{ name, state: pass|fail|wait|skip, link? }] } or { error }
// async: the page asks every minute, and the board must not wait on GitHub meanwhile
async function prState(dir, url, gh = ['gh']) {
  let j; try { j = JSON.parse(await new Promise((ok, no) => cp.execFile(gh[0], [...gh.slice(1), 'pr', 'view', url, '--json', 'state,title,number,url,statusCheckRollup'], { cwd: dir, encoding: 'utf8', windowsHide: true, timeout: 60e3 }, (e, out, err) => e ? no(Object.assign(e, { stderr: err })) : ok(out)))); }
  catch (e) { return { error: e instanceof SyntaxError ? 'The GitHub CLI answered something unexpected.' : ghErr(e) }; }
  const st = c => { const v = String(c.conclusion || c.state || c.status || '').toUpperCase(); return /SUCCESS|NEUTRAL/.test(v) ? 'pass' : /SKIPPED|CANCELLED|STALE/.test(v) ? 'skip' : /FAIL|ERROR|TIMED_OUT|ACTION_REQUIRED|STARTUP/.test(v) ? 'fail' : 'wait'; };
  return { state: String(j.state || '').toLowerCase(), title: String(j.title || ''), number: j.number, url: j.url, checks: (Array.isArray(j.statusCheckRollup) ? j.statusCheckRollup : []).slice(0, 50).map(c => ({ name: String(c.name || c.context || 'check'), state: st(c), ...(/^https:\/\//.test(c.detailsUrl || c.targetUrl || '') && { link: c.detailsUrl || c.targetUrl }) })) };
}
module.exports = { same, refuse, ensure, sync, merge, changes, fileDiff, side, pr, prState, AB }; // AB: the board's own git identity, also for a new project's first commit
