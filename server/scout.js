// Skills from GitHub, found and fetched as data for You to review before anything is installed (brief scout; owner: "here are your design
// skills, here are the things I found from Marketplace and GitHub or Google"). Unauthenticated GitHub: the repository search (code search needs
// a login), one repository call and one tree call per skill, the files themselves from raw.githubusercontent.com. Nothing here runs a file.
// get(url) -> Promise<{ status, text }> is injectable, so tests use canned answers.
const https = require('https'), path = require('path');
const UA = 'agent-board', HOUR = 36e5, MAXF = 40, MAXB = 400 * 1024;
const NAME = /^[a-z0-9][a-z0-9-]{0,63}$/, SEG = /^[A-Za-z0-9._ -]{1,100}$/;
const TEXT = /\.(md|markdown|txt|json|ya?ml|toml|csv|tsv|xml|html?|css|js|mjs|cjs|ts|py|sh|ps1|rb|go|rs|java|kt|swift|sql|svg|ini|cfg|conf|env\.example|gitignore|lua|r|php|pl|c|h|cpp|hpp)$|(^|\/)(LICEN[CS]E|README|NOTICE|Makefile|Dockerfile)$/i;
function get0(url) {
  return new Promise(res => {
    const r = https.get(url, { headers: { 'user-agent': UA, accept: url.includes('api.github.com') ? 'application/vnd.github+json' : '*/*' }, timeout: 5000 }, s => {
      if (s.statusCode >= 300 && s.statusCode < 400 && s.headers.location) { s.resume(); return res({ status: s.statusCode, location: s.headers.location }); }
      let t = '', n = 0; s.setEncoding('utf8'); s.on('data', c => { n += c.length; if (n > MAXB * 2) r.destroy(); else t += c; }); s.on('end', () => res({ status: s.statusCode, text: t })); s.on('error', () => res({ status: 0 }));
    });
    r.on('timeout', () => r.destroy()); r.on('error', () => res({ status: 0 }));
  });
}
// 'owner/repo', 'owner/repo/path/to/skill' or a github.com URL of a folder (…/tree/<ref>/path); { owner, repo, ref?, dir } or { error }
function parse(src) {
  let s = String(src || '').trim().replace(/\/+$/, ''), ref = null; const u = /^https?:\/\/github\.com\/(.+)$/.exec(s);
  if (u) { const p = u[1].split('/'); if (p[2] === 'tree' || p[2] === 'blob') { ref = p[3]; s = [p[0], p[1], ...p.slice(4)].join('/'); } else s = u[1]; }
  const p = s.split('/').filter(Boolean); if (p.length < 2 || !p.every(x => SEG.test(x) && x !== '.' && x !== '..')) return { error: 'source: owner/repo/path of a folder with a SKILL.md, or its github.com link' };
  if (ref && !SEG.test(ref)) return { error: 'source: an odd branch name in the link' };
  const dir = p.slice(2).join('/').replace(/\/SKILL\.md$/i, ''); return { owner: p[0], repo: p[1].replace(/\.git$/, ''), ref, dir };
}
// The frontmatter's name and description of a SKILL.md text (the same shape skills.js reads)
function meta(t) {
  const l = String(t).replace(/^﻿/, '').split(/\r?\n/); if (l[0] !== '---') return {}; const o = {};
  for (const x of l.slice(1)) { if (x.trim() === '---') break; const m = /^(name|description):\s*(.*)$/.exec(x); if (m) o[m[1]] = m[2].trim().replace(/^(['"])(.*)\1$/, '$2'); }
  return o;
}
function makeScout({ get = get0, now = Date.now } = {}) {
  const cache = new Map(), J = async url => { const r = await get(url); if (r.status !== 200) return { status: r.status }; try { return { status: 200, j: JSON.parse(r.text) }; } catch { return { status: 0 }; } };
  const down = s => s === 0 ? 'GitHub could not be reached' : s === 403 || s === 429 ? 'GitHub refused for now (its limit for requests without a login; try again in a few minutes)' : s === 404 ? 'not found on GitHub' : `GitHub answered ${s}`;
  // { items: [{ name, source, what, stars, pushed, license, url }] } or { error }; repositories whose name, description or readme match the words and say skill
  async function search(q) {
    const words = (String(q).toLowerCase().match(/[a-z0-9][a-z0-9-]{2,}/g) || []).slice(0, 6); if (!words.length) return { items: [] };
    const k = words.join(' '), c = cache.get(k); if (c && now() - c.t < HOUR) return c.r;
    const r = await J(`https://api.github.com/search/repositories?q=${encodeURIComponent(words.join(' ') + ' skill in:name,description,readme')}&per_page=8`);
    if (r.status !== 200) return { error: down(r.status) }; // not cached: the next search tries again
    const out = { items: (r.j.items || []).filter(i => i && typeof i.full_name == 'string').map(i => ({ name: i.name, source: i.full_name, what: String(i.description || '').replace(/\s+/g, ' ').trim().slice(0, 200), stars: +i.stargazers_count || 0, pushed: String(i.pushed_at || '').slice(0, 10), license: i.license?.spdx_id && i.license.spdx_id !== 'NOASSERTION' ? i.license.spdx_id : null, url: i.html_url })) };
    cache.set(k, { t: now(), r: out }); return out;
  }
  // The skill folder's files as text, for review: { name, description, source, url, ref, stars, license, pushed, files: [{ path, size, text }] },
  // { error }, or { error, choices } when the source is a repository with several skills (each a folder with a SKILL.md)
  async function fetch(src) {
    const s = parse(src); if (s.error) return s;
    const rp = await J(`https://api.github.com/repos/${s.owner}/${s.repo}`); if (rp.status !== 200) return { error: `${s.owner}/${s.repo}: ${down(rp.status)}` };
    const ref = s.ref || rp.j.default_branch || 'main', tr = await J(`https://api.github.com/repos/${s.owner}/${s.repo}/git/trees/${encodeURIComponent(ref)}?recursive=1`);
    if (tr.status !== 200) return { error: `${s.owner}/${s.repo}: ${down(tr.status)}` };
    const blobs = (tr.j.tree || []).filter(e => e && e.type === 'blob' && typeof e.path == 'string'), pre = s.dir ? s.dir + '/' : '';
    if (!blobs.some(e => e.path === pre + 'SKILL.md')) {
      const choices = blobs.filter(e => /(^|\/)SKILL\.md$/.test(e.path)).map(e => `${s.owner}/${s.repo}/${path.posix.dirname(e.path)}`.replace(/\/\.$/, '')).slice(0, 30);
      return { error: choices.length ? `${s.owner}/${s.repo}${s.dir ? '/' + s.dir : ''} has no SKILL.md. Its skills: ${choices.join(', ')}. Propose one of these.` : `${s.owner}/${s.repo}${s.dir ? '/' + s.dir : ''} has no SKILL.md: it is not a skill.`, choices };
    }
    const mine = blobs.filter(e => e.path.startsWith(pre)).map(e => ({ path: e.path.slice(pre.length), size: +e.size || 0 }));
    if (mine.length > MAXF) return { error: `The skill has ${mine.length} files; the board takes at most ${MAXF}.` };
    const odd = mine.find(f => !f.path.split('/').every(x => SEG.test(x) && x !== '..' && x !== '.') || !TEXT.test(f.path)); if (odd) return { error: `The skill holds ${odd.path}, which is not a text file the board can show You; it installs only skills made of text files.` };
    const tot = mine.reduce((a, f) => a + f.size, 0); if (tot > MAXB) return { error: `The skill's files are ${Math.round(tot / 1024)} KB; the board takes at most ${MAXB / 1024} KB.` };
    const files = [];
    for (const f of mine) {
      const r = await get(`https://raw.githubusercontent.com/${s.owner}/${s.repo}/${encodeURIComponent(ref)}/${(pre + f.path).split('/').map(encodeURIComponent).join('/')}`);
      if (r.status !== 200) return { error: `${f.path}: ${down(r.status)}` };
      if (r.text.includes('\0')) return { error: `${f.path} is not a text file.` };
      files.push({ path: f.path, size: Buffer.byteLength(r.text), text: r.text.replace(/\r\n/g, '\n') });
    }
    files.sort((a, b) => (b.path === 'SKILL.md') - (a.path === 'SKILL.md') || a.path.localeCompare(b.path));
    const m = meta(files[0].text), name = String(m.name || path.posix.basename(s.dir || s.repo)).toLowerCase();
    if (!NAME.test(name)) return { error: `The skill's name "${name.slice(0, 80)}" is not one the board installs (lowercase letters, digits and dashes).` };
    return { name, description: String(m.description || '').slice(0, 600), source: `${s.owner}/${s.repo}${s.dir ? '/' + s.dir : ''}`, url: `https://github.com/${s.owner}/${s.repo}/tree/${ref}${s.dir ? '/' + s.dir : ''}`, ref, stars: +rp.j.stargazers_count || 0, license: rp.j.license?.spdx_id && rp.j.license.spdx_id !== 'NOASSERTION' ? rp.j.license.spdx_id : null, pushed: String(rp.j.pushed_at || '').slice(0, 10), files };
  }
  return { search, fetch };
}
module.exports = { makeScout, parse, meta, NAME, MAXF, MAXB };
