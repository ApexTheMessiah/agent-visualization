// board.json safety: one file holds every board, session id, Always rule, kit, template and report, so it is never given up silently.
// A file that is missing is a first run; one that is there but does not parse (a crash, a half-synced copy) is kept aside as
// board.json.corrupt-<time> and the newest good copy takes its place. Daily copies go to backups/ next to the file, the newest 14 kept.
const fs = require('fs'), path = require('path');
const DAILY = /^board-(\d{4}-\d{2}-\d{2})\.json$/, PRE = /^board-pre-restore-(\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2})(-\d+)?\.json$/, KEEP = 14, KEEP_PRE = 5;
const dirOf = file => path.join(path.dirname(file), 'backups');
// what load() accepts: an object, as save() writes it. null, an array or a bare number is as unreadable as cut-off text
const parse = t => { const j = JSON.parse(t); if (!j || typeof j != 'object' || Array.isArray(j)) throw new Error('not a board'); return j; };
const stamp = t => new Date(t).toLocaleString('sv').replace(' ', 'T').replace(/:/g, '-'); // local time; no colons, which Windows refuses in a name
const when = t => new Date(t).toLocaleString('sv').slice(0, 16); // 2026-11-30 14:05, for the notice
// Copies a to b through b.tmp, so b is never half written; b gets a's time, so a copy says when its state was saved on every OS
// (Windows' CopyFile keeps the time, Linux's copy does not)
function copy(a, b) { fs.mkdirSync(path.dirname(b), { recursive: true }); const s = fs.statSync(a); fs.copyFileSync(a, b + '.tmp'); fs.utimesSync(b + '.tmp', s.atime, s.mtime); fs.renameSync(b + '.tmp', b); }
const put = (f, t) => { fs.writeFileSync(f + '.tmp', t); fs.renameSync(f + '.tmp', f); };
const free = (dir, stem, ext = '') => { for (let i = 1; ; i++) { const f = path.join(dir, stem + (i > 1 ? '-' + i : '') + ext); if (!fs.existsSync(f)) return f; } }; // a name not taken yet
// The backups, newest first: { name, t (when its state was saved), size, projects (boards in it; null if it does not parse), kind, bad? }
function list(file) {
  const dir = dirOf(file); let names; try { names = fs.readdirSync(dir); } catch { return []; }
  return names.filter(n => DAILY.test(n) || PRE.test(n)).map(name => {
    try { const f = path.join(dir, name), s = fs.lstatSync(f); if (!s.isFile()) return null; let projects = null; try { projects = Object.keys(parse(fs.readFileSync(f, 'utf8')).boards || {}).length; } catch { /* listed, marked bad, never restored */ }
      return { name, t: s.mtimeMs, size: s.size, projects, kind: PRE.test(name) ? 'pre' : 'daily', ...(projects == null && { bad: true }) }; } catch { return null; }
  }).filter(Boolean).sort((a, b) => b.t - a.t || b.name.localeCompare(a.name));
}
// Newest by name (the name holds the date) beyond keep go; the other kind is left alone
const prune = (file, re, keep) => { const dir = dirOf(file); try { fs.readdirSync(dir).filter(n => re.test(n)).sort().reverse().slice(keep).forEach(n => fs.rmSync(path.join(dir, n), { force: true })); } catch { /* no folder yet */ } };
// Today's copy, once a day: at start and before the first save of each day (mem.bday remembers the day, so later saves do no disk work).
// A day whose copy exists keeps it: it is the state the day started with. No file yet (a first run): tried again on the next save
function daily(file, day, mem) {
  if (mem.bday === day) return; try { if (!fs.existsSync(file)) return; const f = path.join(dirOf(file), `board-${day}.json`); if (!fs.existsSync(f)) copy(file, f); prune(file, DAILY, KEEP); } catch { /* a backup that fails never stops a save */ }
  mem.bday = day;
}
// The file is there but does not parse. good: { text, t } the last text this board read or wrote, when it has one (better than any backup:
// it is from this run). Returns { j, text, notice }; hold: the unreadable file could not be kept aside, so it must not be saved over either
function recover(file, t, good) {
  const base = path.basename(file); let kept;
  try { kept = free(path.dirname(file), `${base}.corrupt-${stamp(t)}`); fs.copyFileSync(file, kept); kept = path.basename(kept); }
  catch { return { j: good ? parse(good.text) : {}, hold: true, notice: { t, text: `${base} is unreadable and could not be copied aside, so the board saves nothing until it is fixed. ${good ? 'It shows what it read last.' : 'It shows an empty board.'}` } }; }
  const ok = (j, text, from) => { put(file, text); return { j, text, notice: { t, kept, text: `${base} was unreadable; restored ${from}. The unreadable file is kept as ${kept}.` } }; };
  try {
    if (good) return ok(parse(good.text), good.text, `the copy the board read at ${when(good.t)}`);
    for (const b of list(file).filter(b => !b.bad)) { const text = fs.readFileSync(path.join(dirOf(file), b.name), 'utf8'); try { return ok(parse(text), text, `the backup from ${when(b.t)}`); } catch { /* changed since the listing */ } }
    put(file, '{}');
  } catch { return { j: {}, hold: true, notice: { t, kept, text: `${base} was unreadable and could not be replaced, so the board saves nothing until it is fixed. The unreadable file is kept as ${kept}.` } }; }
  return { j: {}, text: '{}', notice: { t, kept, text: `${base} was unreadable and no backup could be read, so the board started empty. The unreadable file is kept as ${kept}.` } };
}
// Puts the backup called name in place of the file: name must be one list() shows and must parse. stop() runs after the current file
// is kept as board-pre-restore-<time>.json and before the swap. Returns { pre, text, notice } or { code, error }
function restore(file, name, t, stop) {
  const it = typeof name == 'string' && list(file).find(b => b.name === name); // only a listed name: no path, no ..
  if (!it) return { code: 404, error: 'No such backup.' };
  const src = path.join(dirOf(file), it.name); let text;
  try { text = fs.readFileSync(src, 'utf8'); parse(text); } catch { return { code: 409, error: 'That backup does not parse, so it cannot be restored.' }; }
  let pre = null;
  try { if (fs.existsSync(file)) { const f = free(dirOf(file), `board-pre-restore-${stamp(t)}`, '.json'); copy(file, f); pre = path.basename(f); } }
  catch { return { code: 500, error: 'Could not keep the current board as a backup, so nothing was restored.' }; }
  stop();
  try { put(file, text); } catch { return { code: 500, error: 'Could not write the backup in place. The board is unchanged.' }; }
  prune(file, PRE, KEEP_PRE);
  return { pre, text, notice: { t, kind: 'ok', text: `Restored the backup from ${when(it.t)}; every session was stopped.${pre ? ` The board as it was is kept as ${pre}.` : ''}` } };
}
module.exports = { parse, list, daily, recover, restore, dirOf, KEEP, KEEP_PRE };
