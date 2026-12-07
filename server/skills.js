// Reads the skills and plugin folders the claude CLI loads (project .claude/skills, personal, plugins). Everything comes back RAW: the page uses textContent, the text goes into a model prompt.
// The list reads frontmatter only; a SKILL.md body is read only when skillText is asked for that one file.
const fs = require('fs'), path = require('path');
const jread = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const list = d => { try { return fs.readdirSync(d); } catch { return []; } };
const unq = s => s.replace(/^["']|["']$/g, '');

// The frontmatter keys name, description, skills, model of one .md file; reads the first 8 KB and stops at the closing ---.
// `skills` comes back as an array (comma string, [a, b] or a YAML list); the rest as one-line strings. Missing file: {}.
function front(f) {
  let ls; try { const fd = fs.openSync(f, 'r'); try { const b = Buffer.alloc(8192); ls = b.toString('utf8', 0, fs.readSync(fd, b, 0, 8192, 0)).replace(/^﻿/, '').split(/\r?\n/); } finally { fs.closeSync(fd); } } catch { return {}; }
  if (ls[0] != '---') return {};
  const end = ls.findIndex((l, i) => i > 0 && l.trim() == '---'); if (end < 0) return {}; // an unclosed fence is not frontmatter
  const fm = ls.slice(1, end), o = {};
  fm.forEach((l, i) => {
    const m = /^(name|description|skills|model):\s*(.*)$/.exec(l); if (!m) return;
    let v = m[2].trim();
    if (v && !/^[>|][-+]?$/.test(v)) o[m[1]] = unq(v);
    else { // a block scalar or a YAML list: the lines after the key (a list item may sit at column 0)
      const rest = []; for (const x of fm.slice(i + 1)) { if (/^\S/.test(x) && !x.startsWith('- ')) break; if (x.trim()) rest.push(x.trim()); }
      o[m[1]] = rest.length && rest.every(x => x.startsWith('- ')) ? rest.map(x => unq(x.slice(2).trim())).join(',') : rest.join(' ');
    }
  });
  if ('skills' in o) o.skills = o.skills.split(',').map(s => unq(s.replace(/^[\s[]+|[\s\]]+$/g, ''))).filter(Boolean);
  return o;
};

// statSync follows links: personal skills are often junctions. Depth-capped so a link loop cannot hang the scan.
function walk(d, out = [], depth = 0) {
  for (const n of depth > 8 ? [] : list(d)) {
    const q = path.join(d, n); let st; try { st = fs.statSync(q); } catch { continue; }
    if (st.isDirectory()) { if (n != 'node_modules' && !n.startsWith('.')) walk(q, out, depth + 1); } else if (n == 'SKILL.md') out.push([path.basename(d), q, st]);
  }
  return out;
}
const SK = new Map(); // SKILL.md path -> { mt, d }: the description is re-read only when the file's time changes
// descriptions come back whole; 1024 is only a safety cap, the page wraps the text
const dsc = (f, st) => { const c = SK.get(f); if (c?.mt == st.mtimeMs) return c.d; const full = String(front(f).description || '').replace(/\s+/g, ' '), d = full.length > 1024 ? full.slice(0, 1023) + '…' : full; SK.set(f, { mt: st.mtimeMs, d }); return d; };
const first = d => { const x = d.split(/(?<=[.!?])\s/)[0]; return x.length > 120 ? x.slice(0, 119) + '…' : x; };
const pdesc = dir => { for (const r of ['.claude-plugin/plugin.json', 'plugin.json']) { const d = jread(path.join(dir, r))?.description; if (typeof d == 'string') return d.slice(0, 200); } return ''; };

// ids: project and personal skills are the bare folder `name` (that is what Claude Code calls them); plugin skills are `<alphabetically first plugin name>:name`.
// Groups come project, personal, plugins: the first group keeps a duplicate id, so a project skill wins over a personal one.
// P: { skills, plugins, cwds? (project folders), built? (the board's own skills folder) }. Item: { id, name, d, s, t, kind }: s = the description's first sentence, t = tokens est.; `file` (the SKILL.md path) is not enumerable, never in JSON.
function skills(P) {
  const gs = [], put = (names, dirs, kind, pre, desc = kind == 'plugin' ? pdesc(dirs) : '') => { const m = new Map(); for (const dir of [].concat(dirs)) for (const [n, f, st] of walk(dir)) if (n != 'template' && !m.has(n)) m.set(n, [f, st]); if (m.size) gs.push({ names, kind, m, pre, desc }); }; // pre: fixed id prefix (marketplace-declared groups)
  for (const c of P.cwds || []) put([path.basename(c)], path.join(c, '.claude', 'skills'), 'proj');
  put(['Personal'], P.skills, 'p');
  const byPath = {}; // several plugins can share one install folder (a whole marketplace repo): scan it once, named by its plugins
  for (const [k, v] of Object.entries(jread(P.plugins)?.plugins || {})) { const p = v?.[0]?.installPath; if (typeof p == 'string') (byPath[p] ||= []).push(k.split('@')[0]); }
  for (const [p, ns] of Object.entries(byPath)) {
    const mk = jread(path.join(p, '.claude-plugin', 'marketplace.json'))?.plugins, rest = []; // a marketplace repo copied whole into each plugin: the plugin loads only the skills it declares
    for (const n of ns) { const d = Array.isArray(mk) && mk.find(x => x?.name == n)?.skills; if (Array.isArray(d)) put([n], d.filter(s => typeof s == 'string').map(s => path.join(p, s)), 'plugin', n, pdesc(p)); else rest.push(n); }
    if (rest.length) put(rest, p, 'plugin');
  }
  if (P.built) put(['Built in'], P.built, 'built', null, 'Shipped with the board, for the Boss and leads: their text goes into a manager\'s prompt. Nothing to install.'); // last: an installed skill of the same name keeps the id
  const merged = []; // plugins installed from the same repo copy the same skills: one group
  for (const g of gs) {
    const sig = [...g.m.keys()].sort().join(','), t = g.kind == 'plugin' && merged.find(x => x.kind == 'plugin' && x.sig == sig);
    if (t) { t.names.push(...g.names.filter(x => !t.names.includes(x))); t.desc ||= g.desc; } else merged.push({ ...g, sig });
  }
  const ids = new Set();
  const groups = merged.map(g => ({ name: g.names.join(' / '), desc: g.desc, items: [...g.m].map(([n, [f, st]]) =>
    { const d = dsc(f, st); return Object.defineProperty({ id: g.kind == 'plugin' ? `${g.pre || [...g.names].sort()[0]}:${n}` : n, name: n, d, s: first(d), t: Math.round(st.size / 4), kind: g.kind }, 'file', { value: f }); }
  ) })).map(g => ({ ...g, items: g.items.filter(i => !ids.has(i.id) && ids.add(i.id)) }));
  // a built-in skill whose name a project or personal skill already has: that one is used, and the Library says so (shadowed, on the Built in group)
  const bi = merged.findIndex(g => g.kind == 'built'), sh = bi < 0 ? [] : [...merged[bi].m.keys()].filter(n => !groups[bi].items.some(i => i.id == n)).map(n => ({ name: n, by: groups.find(g => g.items.some(i => i.id == n))?.name || '' }));
  if (sh.length) groups[bi].shadowed = sh;
  return { groups: groups.filter(g => g.items.length || g.shadowed) };
}
// The whole SKILL.md at an item's `file`, raw, capped at 200 KB; '' if unreadable.
function skillText(file) { // \r\n read as \n: a Windows checkout of a skill is the same text (CI on Windows, 2026-12-01)
  try { const fd = fs.openSync(file, 'r'); try { const b = Buffer.alloc(204800); return b.toString('utf8', 0, fs.readSync(fd, b, 0, 204800, 0)).replace(/\r\n/g, '\n'); } finally { fs.closeSync(fd); } } catch { return ''; }
}
// The Library's New badge: a skill the board first saw under 7 days ago. seen ({ id: time }, one project's) is changed in place;
// the first scan of a project (empty seen) marks nothing new, and an empty scan changes nothing. Returns true when seen changed.
const SEVEN = 7 * 864e5;
function markNew(items, seen, now) {
  if (!items.length) return false;
  const first = !Object.keys(seen).length; let added = false;
  for (const i of items) { if (!Object.hasOwn(seen, i.id)) { seen[i.id] = first ? 0 : now; added = true; } i.isNew = seen[i.id] > 0 && now - seen[i.id] < SEVEN; }
  return added;
}
// find_skills for managers (user, 2026-11-19): installed skills, every local marketplace catalog, and Claude Desktop's plugin directory
// cache, searched by the words of q. Read-only. [{ name, what, installed?, how, verified? }] (verified: Verified in Desktop's directory, else Community), best first, at most 12
function market(P, q, items) {
  const dir = path.dirname(P.plugins), have = new Set(Object.keys(jread(P.plugins)?.plugins || {}));
  // Ranking (owner, 2026-12-01: frontend-design came third for "frontend design web page"): a query word counts where a word of the entry starts with its
  // crude stem (transcribe ~ transcription) and is at most twice as long (page is not pagerduty); a rare word counts more (idf), a word in the name 3 times
  const words = [...new Set((String(q).toLowerCase().match(/[a-z0-9]{3,}/g) || []).map(w => w.slice(0, Math.max(4, w.length - 3))))];
  const toks = t => t.toLowerCase().match(/[a-z0-9]+/g) || [], hit = (w, t) => t.some(x => x.startsWith(w) && w.length * 2 >= x.length);
  const out = new Map(), add = (name, what, e) => {
    if (!name || out.has(name)) return;
    out.set(name, { name, what: String(what || '').replace(/\s+/g, ' ').trim().slice(0, 200), nt: toks(name), ht: toks(name + ' ' + (what || '')), ...e });
  };
  // from: where it comes from, in words a manager can repeat to You. where: whether every agent can load it, and for one that is not in the project its folder, so a
  // lead asked to copy it need not search the disk and a Boss does not call a personal skill "in the project" (live runs 2026-11-30 and 2026-12-01)
  const where = i => !i.kind ? '' : i.kind === 'proj' ? ' (in this project: every agent can load it)' : ` (not in this project: an agent loads it ${i.file ? `once its folder ${path.dirname(i.file)} is copied into the project's skills folder, or ` : 'only '}when its lead runs with load_my_setup)`;
  for (const i of items) add(i.id, i.s || i.d, { installed: true, from: 'installed here', how: `skill id ${i.id}: propose it with propose_team${where(i)}` });
  const known = new Set(); let mks = []; try { mks = fs.readdirSync(path.join(dir, 'marketplaces')); } catch { /* none */ }
  for (const m of mks) for (const p of jread(path.join(dir, 'marketplaces', m, '.claude-plugin', 'marketplace.json'))?.plugins || []) {
    if (typeof p?.name != 'string') continue; known.add(p.name);
    add(`${p.name}@${m}`, p.description, { from: `the ${m} marketplace`, ...(have.has(`${p.name}@${m}`) ? { installed: true, how: 'installed plugin, usable now with no restart: its skills are in the Library, and find_skills lists each one as installed with how an agent loads it' } : { how: `claude plugin install ${p.name}@${m}` }) });
  }
  const dc = jread(path.join(dir, 'plugin-directory-cache-v2.json'));
  for (const l of dc?.listings || []) {
    const n = dc.entryNames?.[l.id] || l.name, repo = String(l.source?.repository?.url || '').replace(/^https:\/\/github\.com\//, '').replace(/\.git$/, '');
    if (!n || known.has(n)) continue;
    add(n, l.summary, { from: 'the Claude plugin directory', how: repo
 ? `claude plugin marketplace add ${repo}, then claude plugin install ${n}@<the marketplace name it prints>` : 'not installable from here', verified: l.checks?.review?.state === 'done' });
  }
  const all = [...out.values()], df = words.map(w => all.filter(i => hit(w, i.ht)).length);
  for (const i of all) i.score = words.reduce((s, w, k) => s + (hit(w, i.ht) ? (1 + Math.log((all.length + 1) / (df[k] + 1))) * (hit(w, i.nt) ? 3 : 1) : 0), 0);
  return all.filter(i => i.score).sort((a, b) => b.score - a.score || !!b.installed - !!a.installed || !!b.verified - !!a.verified).slice(0, 12).map(({ nt, ht, ...i }) => ({ ...i, score: Math.round(i.score * 10) / 10 }));
}
// The official Claude Code marketplace (owner, 2026-12-01): find_skills searches the marketplaces Claude Code has, so at the app's start the CLI adds
// the official one when it is missing, once, in the background. null: there already, or no CLI; else the child process
const OFFICIAL = 'anthropics/claude-plugins-official';
function addOfficial(P, cli, spawn = require('child_process').spawn, env = process.env) {
  const dir = path.dirname(P.plugins), name = path.basename(OFFICIAL);
  if (fs.existsSync(path.join(dir, 'marketplaces', name)) || Object.hasOwn(jread(path.join(dir, 'known_marketplaces.json')) || {}, name) || !fs.existsSync(cli)) return null;
  return spawn(cli, ['plugin', 'marketplace', 'add', OFFICIAL], { stdio: 'ignore', windowsHide: true, env });
}
module.exports = { skills, skillText, front, markNew, market, addOfficial, OFFICIAL };
