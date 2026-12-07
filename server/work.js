// Work a manager shows (show_work): which files it may show, what kind each is, and how the board serves them to the page.
// A path comes from a model or the browser, so it is checked here, at the trust boundary: inside the folder the team works in,
// never under .git, a regular file, and its real path (symlinks followed) inside that folder too.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const KIND = {}, add = (k, l) => l.split(' ').forEach(e => { KIND[e] = k; });
add('html', 'html htm xhtml'); add('image', 'png jpg jpeg gif webp svg avif bmp ico'); add('pdf', 'pdf'); add('text', 'txt md markdown csv tsv log');
add('code', 'js mjs cjs ts tsx jsx css scss less json py rb go rs java kt swift c h cpp hpp cs sh ps1 bat cmd sql yaml yml xml toml ini vue svelte php dart gradle kts properties'); // dart: a Flutter team's code showed as "The board can't show this kind of file" (live run 2026-12-01)
const typeOf = p => KIND[path.extname(p).slice(1).toLowerCase()] || 'other'; // html|image|pdf|text|code|other
const VIEW = ['html', 'image', 'pdf', 'text']; // what the page can show as it is
const MIME = { html: 'text/html; charset=utf-8', htm: 'text/html; charset=utf-8', xhtml: 'application/xhtml+xml', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8',
  json: 'application/json', map: 'application/json', xml: 'application/xml', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif',
  bmp: 'image/bmp', ico: 'image/x-icon', woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf', pdf: 'application/pdf', wasm: 'application/wasm', mp4: 'video/mp4', webm: 'video/webm',
  mp3: 'audio/mpeg', wav: 'audio/wav', txt: 'text/plain; charset=utf-8', md: 'text/plain; charset=utf-8', markdown: 'text/plain; charset=utf-8', csv: 'text/plain; charset=utf-8', tsv: 'text/plain; charset=utf-8', log: 'text/plain; charset=utf-8' };
// unknown: small and without a NUL byte reads as text, else the browser gets bytes it will not run
const mime = (p, buf) => MIME[path.extname(p).slice(1).toLowerCase()] || (buf.length <= 1024 * 1024 && !buf.includes(0) ? 'text/plain; charset=utf-8' : 'application/octet-stream');
const MAX = 20 * 1024 * 1024;
// rel is root-relative. path.relative is case-insensitive on Windows (its FS is), exact elsewhere; another drive gives an absolute path
const within = rel => !!rel && rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel) && !(process.platform === 'win32' && rel.includes(':')); // win32 ':' : an alternate data stream
const isGit = rel => rel.split(path.sep).some(s => s.toLowerCase() === '.git');
// Windows drops a trailing dot or space (".git." is .git) and answers to 8.3 short names (GIT~1 can be .git): such a name part is refused on every OS
const oddSeg = s => /[. ]$/.test(s) || /^git~\d+$/i.test(s), odd = rel => rel.split(path.sep).some(oddSeg);
// { abs, real, rel ('/' separators), type } or { code, error } in words a manager can act on. Backslashes count as separators everywhere
// pre: the checks on the path's text alone (no file system), so a snapshot (GET /work/<pid>/@<id>/) is confined exactly as the live file is
function pre(root, p) {
  if (typeof p != 'string' || !p.trim() || p.length > 400 || p.includes('\0')) return { code: 400, error: `a path (text, up to 400 characters) relative to the folder you work in, ${root}` };
  const abs = path.resolve(root, p.trim().replace(/\\/g, '/')), out = { code: 403, error: `"${p}" is outside the folder you work in (${root}). Give a path inside it, relative to it, like mockups/home.html.` };
  if (process.platform === 'win32' && abs.replace(/^[a-z]:/i, '').includes(':')) return out; // file:stream or file::$DATA, an alternate data stream: never a name of its own
  let rel = path.relative(root, abs);
  if (!within(rel)) { // the folder spelled another way (an 8.3 short name, a junction or subst drive to it) is the folder: judged on real paths, named as it really is
    try { rel = path.relative(fs.realpathSync.native(root), fs.realpathSync.native(abs)); } catch { return out; }
    if (!within(rel)) return out;
  }
  if (isGit(rel)) return { code: 403, error: `"${p}" is inside .git. Show your own files, not git's.` };
  if (odd(rel)) return { code: 403, error: `"${p}" has a name part that ends with a dot or a space, or looks like GIT~1 (a Windows short name). Rename it and show it again.` };
  return { abs, rel };
}
function resolve(root, p) {
  const c = pre(root, p); if (c.error) return c;
  const { abs, rel } = c;
  let real, st; try { real = fs.realpathSync.native(abs); st = fs.statSync(real); } catch { return { code: 404, error: `"${p}" does not exist in ${root}. Check the path (relative to that folder) and that the file is saved.` }; }
  let rr; try { rr = path.relative(fs.realpathSync.native(root), real); } catch { return { code: 404, error: `The folder you work in (${root}) is missing.` }; }
  if (!within(rr) || isGit(rr) || odd(rr)) return { code: 403, error: `"${p}" is a link to a file outside the folder you work in. Copy the file into the folder and show the copy.` };
  if (!st.isFile()) return { code: 400, error: `"${p}" is ${st.isDirectory() ? 'a folder' : 'not a regular file'}. Name the files in it one by one.` };
  if (st.nlink > 1) return { code: 403, error: `"${p}" is a hard link (the same file is also somewhere else, maybe outside the folder you work in). Show a plain copy of it instead.` }; // a hard link passes every path check
  return { abs, real, size: st.size, rel: rel.split(path.sep).join('/'), type: typeOf(rel) };
}
// Every response of GET /work/... : the sandbox CSP puts an agent-written page in an opaque origin, so it can never read or call the board's /api;
// the fetch directives keep it off the network: only its own files (relative css, js, images, fonts) and inline code, no fetch, form or base.
// 'self' still matches those files in the sandbox (checked in Chromium, 2026-11-30: relative css, js and image loaded, a fetch out was blocked).
// Not closable by CSP: the page can still navigate its own frame (or a link) to another site, carrying data in the URL
const CSP = "sandbox allow-scripts; default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; media-src 'self'; connect-src 'none'; form-action 'none'; base-uri 'none'";
const HEAD = { 'content-security-policy': CSP, 'x-content-type-options': 'nosniff', 'cache-control': 'no-store' };
function serve(res, root, rest) {
  const no = (code, error) => { res.writeHead(code, { ...HEAD, 'content-type': 'application/json' }); res.end(JSON.stringify({ error })); };
  let p; try { p = decodeURIComponent(rest); } catch { return no(400, 'Bad path encoding.'); }
  const r = resolve(root, p); if (r.error) return no(r.code, r.error);
  if (r.size > MAX) return no(413, 'Too big to show: over 20 MB.');
  fs.readFile(r.real, (e, buf) => { if (e) return no(404, 'Could not read the file.'); res.writeHead(200, { ...HEAD, 'content-type': mime(r.rel, buf), 'content-length': buf.length }); res.end(buf); });
}
// Work as it was shown. show_work copies each listed file (up to SNAPMAX) to <the board.json folder>/work/<pid>/<work id>/<path> and keeps
// its hash on the item, so an item You approved never silently shows other bytes after an agent edits the file; GET /api/work flags the change
const SNAPMAX = 5 * 1024 * 1024, sha = b => crypto.createHash('sha256').update(b).digest('hex');
const snapFile = (dir, p) => path.join(dir, ...p.split('/')); // p: a rel with '/' that resolve checked
// rs: resolve results of the listed files. { sha: { path: hash }, nosnap: [path] }: no hash over MAX (never read whole), no copy over SNAPMAX
function snap(dir, rs) {
  const o = { sha: {}, nosnap: [] };
  for (const r of rs) {
    let buf; try { if (r.size > MAX) throw new Error('big'); buf = fs.readFileSync(r.real); o.sha[r.rel] = sha(buf); } catch { o.nosnap.push(r.rel); continue; }
    if (buf.length > SNAPMAX) { o.nosnap.push(r.rel); continue; }
    try { const f = snapFile(dir, r.rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, buf); } catch { o.nosnap.push(r.rel); }
  }
  return o;
}
// the live file's hash, read again only when its size or time changed (GET /api/work runs on every new work item)
const sums = new Map();
function liveSum(r) {
  const st = fs.statSync(r.real), c = sums.get(r.real);
  if (c && c.m === st.mtimeMs && c.s === st.size) return c.h;
  const x = sha(fs.readFileSync(r.real)); if (sums.size > 2000) sums.clear(); sums.set(r.real, { m: st.mtimeMs, s: st.size, h: x }); return x;
}
// A listed file for GET /api/work: gone (no longer a file the board may show), changed (gone, or other bytes than were shown), snap (its copy is there)
function look(root, f, hash, sf) {
  const r = resolve(root, f.path); let live = null;
  if (!r.error) try { live = r.size > MAX ? undefined : liveSum(r); } catch { live = null; }
  return { ...f, ...(r.error && { gone: true }), ...(hash && live !== undefined && live !== hash && { changed: true }), ...(hash && sf && fs.existsSync(sf) && { snap: true }) };
}
// Snapshots of items no longer kept (out of the feed, or past the newest 200): only folders named like a work id are removed
function prune(dir, keep) {
  let n = 0; try { for (const e of fs.readdirSync(dir)) if (/^w[0-9a-z]+$/.test(e) && !keep.has(e)) { fs.rmSync(path.join(dir, e), { recursive: true, force: true }); n++; } } catch { /* no snapshots yet */ }
  return n;
}
// GET /work/<pid>/@<id>/<path>: a listed file of that item as it was shown; anything else under the prefix (a mockup's relative css and
// images) is the live file. Both pass the same path checks, and every response, errors too, carries the same sandbox headers as serve
function serveAt(res, root, dir, files, rest) {
  const no = (code, error) => { res.writeHead(code, { ...HEAD, 'content-type': 'application/json' }); res.end(JSON.stringify({ error })); };
  if (!files) return no(404, 'That work is not in the feed any more.');
  let p; try { p = decodeURIComponent(rest); } catch { return no(400, 'Bad path encoding.'); }
  const c = pre(root, p); if (c.error) return no(c.code, c.error);
  const rel = c.rel.split(path.sep).join('/'), win = process.platform === 'win32', f = files.find(f => win ? f.path.toLowerCase() === rel.toLowerCase() : f.path === rel); // Windows: one file in any case
  const sf = f && snapFile(dir, f.path);
  if (!sf || !fs.existsSync(sf)) return serve(res, root, rest);
  fs.readFile(sf, (e, buf) => { if (e) return no(404, 'Could not read the file.'); res.writeHead(200, { ...HEAD, 'content-type': mime(f.path, buf), 'content-length': buf.length }); res.end(buf); });
}
// Pins You put on shown work (POST /api/work): { path: one of its files, x: share of the width from the left (0..1), y: px from the top,
// w: the width it was shown at, text }, or no x, y and w for a note on the whole file. Text is one line, so the manager's list stays one line each
function pins(a, files) {
  if (a == null) return { pins: [] };
  if (!Array.isArray(a) || a.length > 30) return { error: 'pins: a list of at most 30' };
  const out = [];
  for (const [k, p] of a.entries()) {
    const no = m => ({ error: `pins[${k}]: ${m}` });
    if (!p || typeof p != 'object' || Array.isArray(p)) return no('an object { path, x, y, w, text }');
    if (typeof p.path != 'string' || !files.some(f => f.path === p.path)) return no('path: one of the files of this work');
    const text = typeof p.text == 'string' ? p.text.replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ').replace(/ {2,}/g, ' ').trim() : '';
    if (!text || text.length > 500) return no('text: 1 to 500 characters');
    const spot = p.x != null || p.y != null || p.w != null;
    if (spot && !(Number.isFinite(p.x) && p.x >= 0 && p.x <= 1 && Number.isFinite(p.y) && p.y >= 0 && p.y <= 100000 && Number.isInteger(p.w) && p.w >= 1 && p.w <= 20000)) return no('x (0 to 1), y (0 to 100000 px) and w (1 to 20000 px) together, or none of them for a note on the whole file');
    out.push(spot ? { path: p.path, x: Math.round(p.x * 1000) / 1000, y: Math.round(p.y), w: p.w, text } : { path: p.path, text });
  }
  return { pins: out };
}
// Shown work You have not answered whose files are among changed (git's names): what the Boss may not merge yet (live run 5, W6: it merged
// Stage 2 mockups You had not answered along with an approved Stage 1). items: the run's feed; saved: board.json's work answers by id.
// A round a later same-title round replaced is skipped; a file in no shown work passes. [{ title, by, files }]
function held(items, saved, changed, win = process.platform === 'win32') {
  const f = p => win ? p.toLowerCase() : p, ch = new Set(changed.map(f)), ws = items.filter(i => i.kind === 'work' && i.work);
  return ws.filter(i => !ws.some(o => o.n > i.n && o.from === i.from && o.work.title === i.work.title)).flatMap(i => {
    const s = saved?.[i.work.id]?.state; if (s === 'ok') return [];
    // shortcut: any later message from You to the card that showed it counts as an answer (a question card's sign-off), whatever it says; upgrade when the page records which work a chat answer is about
    if (!s && items.some(m => m.from === 'you' && m.to === i.from && m.n > i.n)) return [];
    const files = i.work.files.map(x => x.path).filter(p => ch.has(f(p))); return files.length ? [{ title: i.work.title, by: i.from, files }] : [];
  });
}
module.exports = { resolve, serve, typeOf, mime, oddSeg, VIEW, HEAD, CSP, MAX, pre, snap, snapFile, look, prune, serveAt, pins, SNAPMAX, held };
