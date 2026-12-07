// The one writer of agent files <project>/.claude/agents/<name>.md. Adapted from an earlier write.js (jobs, raises,
// notebooks, fire dropped) and adapted: leads and the Boss get Agent(<their agents>) and a team section, built from the SAVED board.
// `dir` is always a project folder from projects.js, never a path from the browser. Everything is checked here, at the trust boundary.
const fs = require('fs'), path = require('path'), crypto = require('crypto'), { NAME, TOOLS, MODELS } = require('../web/logic');
const COLORS = ['red', 'blue', 'green', 'yellow', 'purple', 'orange', 'pink', 'cyan'];
const KEYS = ['name', 'description', 'instructions', 'tools', 'model', 'skills', 'color', 'memory']; // permissionMode and hooks are not here: refused as unknown keys
const FORM = ['description', 'instructions', 'tools', 'model', 'skills']; // what the page may send; color and memory are kept from the file
// The board's own MCP tools (server/mcp.js). A file's tools: list is an allowlist that hides MCP tools too (checked 2026-11-18), so managers name them
const MCP = { boss: ['propose_team', 'assign', 'message_manager', 'decide_permission', 'merge_run', 'find_skills', 'show_work', 'log_decision'], lead: ['propose_team', 'message_manager', 'find_skills', 'show_work'] }, mcpOf = boss => MCP[boss ? 'boss' : 'lead'].map(t => 'mcp__board__' + t);
const MARK = '<!-- Team: written by Agent Board from the lines on the board. Changes below this line are replaced. -->';
const hash = t => crypto.createHash('sha256').update(t).digest('hex'), rd = f => { try { return fs.readFileSync(f, 'utf8'); } catch { return null; } };
const within = (root, p) => { const r = path.relative(root, p); return !!r && !r.startsWith('..') && !path.isAbsolute(r); };
const where = (dir, name) => { // the agent file, or null for a name that would leave its folder
  const a = path.join(dir, '.claude', 'agents'), file = path.resolve(a, name + '.md');
  return typeof name == 'string' && NAME.test(name) && within(a, file) ? { a, file } : null;
};
const log = (action, dir, name) => { try { fs.appendFileSync(path.join(process.env.DATA_DIR || path.join(__dirname, '..'), 'write-log.txt'), `${new Date().toISOString()} ${action} ${dir} ${name}\n`); } catch { /* the log must not undo a write */ } };

const knows = (known, k) => known.includes(k) || known.some(id => id.includes(':') && id.slice(id.indexOf(':') + 1) == k); // a bare name matches the part after the colon of some Library id
// The fields as stored ({ fields }, trimmed, no duplicates), or { error } in words a person can fix. known: the allowed skill ids
function check(f, known = []) {
  if (!f || typeof f != 'object' || Array.isArray(f)) return { error: 'the fields must be an object' };
  const bad = Object.keys(f).filter(k => !KEYS.includes(k)); if (bad.length) return { error: `not allowed: ${bad.join(', ')}. Allowed fields: ${KEYS.join(', ')}` };
  const s = v => typeof v == 'string', list = v => v == null ? [] : Array.isArray(v) ? [...new Set(v)] : null, out = { name: f.name };
  if (!s(f.name) || !NAME.test(f.name)) return { error: 'name: 2 to 40 characters, lower-case letters, digits and "-", starting with a letter' };
  out.description = s(f.description) ? f.description.trim() : '';
  if (!/^[^"\\\u0000-\u001f\u007f]{1,300}$/.test(out.description)) return { error: 'description: 1 to 300 characters on one line, without a double quote or a backslash' };
  out.instructions = s(f.instructions) ? f.instructions.trim() : '';
  if (!out.instructions || out.instructions.length > 6000) return { error: 'instructions: 1 to 6000 characters' };
  if (out.instructions.includes(MARK)) return { error: 'instructions: must not contain the team marker line' };
  out.tools = list(f.tools);
  if (!out.tools?.length || out.tools.some(t => !TOOLS.includes(t))) return { error: `tools: a non-empty list from ${TOOLS.join(', ')}` };
  if (!MODELS.includes(f.model)) return { error: `model: one of ${MODELS.join(', ')}` };
  out.model = f.model; out.skills = list(f.skills);
  if (!out.skills || out.skills.length > 20 || out.skills.some(k => !s(k) || !knows(known, k))) return { error: 'skills: at most 20, each a skill id from the Library (or its bare name)' };
  if (f.color != null) { if (!COLORS.includes(f.color)) return { error: `color: one of ${COLORS.join(', ')}` }; out.color = f.color; }
  if (f.memory != null) { if (f.memory !== 'project') return { error: 'memory: only "project"' }; out.memory = 'project'; }
  return { fields: out };
}
// Who reports to a lead or the Boss on board b, sorted. Agents become Agent(...) (native subagents); leads are reached through the app (step 3).
const teamOf = (b, id) => { const kids = Object.keys(b.parent).filter(c => b.parent[c] === id).sort(); return { boss: b.cards[id] === 'boss', agents: kids.filter(c => b.cards[c] === 'agent'), leads: kids.filter(c => b.cards[c] === 'lead') }; };
// The file text, frontmatter in a fixed order; fields must come from check(). team: null for an agent. The description is always double-quoted
function build(f, team) {
  // Explore: the built-in read-only helper, so a manager searches code without filling its own context; the write-capable general-purpose stays out
  const tools = [...f.tools, ...(team ? [...mcpOf(team.boss), `Agent(${[...team.agents, 'Explore'].join(', ')})`] : [])];
  const lines = team && [...team.leads.map(x => `- ${x}: the ${x} lead, hand it work with the assign tool`), ...team.agents.map(x => `- ${x}: an agent, hand it work with the Agent tool`)];
  const how = team && `Propose new team members, or changes to them, with propose_team: You decide. Talk to ${team.boss ? 'your leads' : 'the Boss and other leads'} with message_manager; it reaches managers only, never You, so questions and reports for You go in your final answer.${team.boss ? ' The team works in a board worktree: when a piece of work is done and checked, merge it into the human\'s branch with merge_run.' : ''} To search or read a lot of code, hand it to Explore (a built-in read-only helper) with the Agent tool instead of reading it all yourself.`;
  const body = team ? `${f.instructions}\n\n${MARK}\n## Your team\n${lines.length ? lines.join('\n') : 'Nobody reports to you yet.'}\n\n${how}` : f.instructions;
  return `---\nname: ${f.name}\ndescription: "${f.description}"\ntools: ${tools.join(', ')}\nmodel: ${f.model}\n${f.skills?.length ? `skills: ${f.skills.join(', ')}\n` : ''}${f.color ? `color: ${f.color}\n` : ''}${f.memory ? `memory: ${f.memory}\n` : ''}---\n\n${body}\n`;
}
// The fields of a file the board can rewrite without losing anything: { fields } only when build() gives back exactly the same text
// (Agent(...) and the team section aside, they are regenerated). null for any other file: hooks, block lists, CRLF... stay hand-edited
function parse(t) {
  const m = /^---\n([\s\S]*?)\n---\n\n([\s\S]*)\n$/.exec(t); if (!m) return null;
  const f = {};
  for (const l of m[1].split('\n')) { const x = /^([a-z]+): (.+)$/.exec(l); if (!x || Object.hasOwn(f, x[1])) return null; f[x[1]] = x[2]; }
  const d = /^"(.*)"$/.exec(f.description ?? ''); if (!d) return null; f.description = d[1];
  const a = /(?:^|, )Agent\([^()]*\)$/.exec(f.tools ?? ''); if (a) f.tools = f.tools.slice(0, a.index); // "Agent(a, b)" has commas inside: cut it off before splitting
  f.tools = f.tools ? f.tools.split(', ').filter(t => !t.startsWith('mcp__board__')) : null; if (f.skills) f.skills = f.skills.split(', '); // the board's MCP tools are regenerated, like Agent(...)
  const i = m[2].indexOf('\n\n' + MARK + '\n'); f.instructions = i < 0 ? m[2] : m[2].slice(0, i);
  const c = check(f, f.skills || []); if (!c.fields) return null;
  const base = `---\n${m[1].replace(/^tools: .*$/m, () => 'tools: ' + c.fields.tools.join(', '))}\n---\n\n${f.instructions}\n`;
  return build(c.fields) === base ? { fields: c.fields } : null;
}
// The agent files of a project for the board page: { name: { use, fields|null, description, model, lead, stale } }. use: may show as a card
// (a found file); fields: null when the board can't rewrite it; stale: a card's file whose Agent(...) or team section no longer matches b
function files(dir, b) {
  const a = path.join(dir, '.claude', 'agents'), out = {};
  let names = []; try { names = fs.readdirSync(a).filter(n => n.endsWith('.md')).slice(0, 200); } catch { /* no folder yet */ }
  for (const n of names) {
    const id = n.slice(0, -3), t = rd(path.join(a, n)); if (t == null || t.length > 64e3) continue;
    const p0 = parse(t), p = p0 && p0.fields.name === id ? p0 : null, fm =/^---\r?\n([\s\S]*?)\r?\n---/.exec(t)?.[1] ?? '', get = k => (new RegExp(`^${k}:[ \\t]*"?([^"\\r\\n]{0,300})"?[ \\t]*$`, 'm').exec(fm) || [])[1] || ''; // best effort, shown as text only
    const k = Object.hasOwn(b.cards, id) ? b.cards[id] : null;
    // use: Claude calls an agent by its name: field, the board by the file name, so they must match (Agent(x) would find nothing)
    out[id] = { use: NAME.test(id) && id !== 'you' && id !== 'boss' && (p ? p.fields.name : get('name')) === id, fields: p && p.fields, description: p ? p.fields.description : get('description'), model: p ? p.fields.model : get('model'), lead: /mcp__board__propose_team/.test(get('tools')), // a found file written as a lead comes back as a lead
      stale: !!p && !!k && build(p.fields, k === 'agent' ? null : teamOf(b, id)) !== t };
  }
  return out;
}
// What a write from the page would do, checked against the saved board b: { action, fields, before, after, hash } or { code, error }
function plan(dir, b, id, input, known = []) { // known: installed skill ids (skills.js)
  if (typeof id != 'string' || !Object.hasOwn(b.cards, id) || id === 'you') return { code: 404, error: 'That card is not on the saved board.' };
  if (!b.parent[id]) return { code: 409, error: 'Wire it first: only cards on the tree get a file.' };
  try { if (!fs.statSync(dir).isDirectory()) throw 0; } catch { return { code: 404, error: 'The project folder is missing.' }; }
  const w = where(dir, id); if (!w) return { code: 400, error: 'bad name' };
  if (!input || typeof input != 'object' || Array.isArray(input)) return { code: 400, error: 'the fields must be an object' };
  const bad = Object.keys(input).filter(k => !FORM.includes(k)); if (bad.length) return { code: 400, error: `not allowed: ${bad.join(', ')}` };
  const cur = rd(w.file), was0 = cur == null ? null : parse(cur), was = was0 && was0.fields.name === id ? was0 : null;
  if (cur != null && !was) return { code: 409, error: `${id}.md has parts the board can't keep. Change it by hand.` };
  const keep = was ? { skills: was.fields.skills, color: was.fields.color, memory: was.fields.memory } : {};
  const c = check({ ...keep, ...input, name: id }, [...known, ...keep.skills || []]); if (c.error) return { code: 400, error: c.error };
  return { action: cur == null ? 'hire' : 'edit', fields: c.fields, before: cur ?? '', after: build(c.fields, b.cards[id] === 'agent' ? null : teamOf(b, id)), hash: cur == null ? '' : hash(cur) };
}
// True when a write would add .claude/agents/ to the project's .git/info/exclude (the confirm says so)
const hides = dir => { try { if (!fs.statSync(path.join(dir, '.git')).isDirectory()) return false; } catch { return false; } return !(rd(path.join(dir, '.git', 'info', 'exclude')) ?? '').split(/\r?\n/).includes('.claude/agents/'); };
// .claude/agents/ stays out of git (the user's pick, as in AO): the line only if missing, only when the project has a .git folder (a worktree's .git is a file)
function exclude(dir) {
  if (!hides(dir)) return;
  const f = path.join(dir, '.git', 'info', 'exclude'), t = rd(f) ?? '';
  fs.mkdirSync(path.dirname(f), { recursive: true }); fs.appendFileSync(f, (t && !t.endsWith('\n') ? '\n' : '') + '.claude/agents/\n');
}
// Writes the planned text if the file is still as it was (hire: still absent; edit: same hash). { result } or { stale, result }. Throws on a disk error
function accept(dir, action, f, after, h) {
  const w = where(dir, f.name), cur = rd(w.file);
  if (action == 'hire' ? cur != null : cur == null || hash(cur) != h) return { stale: true, result: `${f.name}.md changed since you reviewed it. Review it again.` };
  fs.mkdirSync(w.a, { recursive: true }); fs.writeFileSync(w.file + '.tmp', after); fs.renameSync(w.file + '.tmp', w.file); // atomic: no half-written file
  exclude(dir); log(action, dir, f.name);
  return { result: `Wrote ${f.name}.md.` };
}
// Deletes an agent file (a card let go) if it is still as reviewed: h is its hash, '' when it had none. { result } or { stale, result }. Throws on a disk error
function remove(dir, name, h) {
  const w = where(dir, name), cur = w && rd(w.file);
  if (!w || (cur == null ? '' : hash(cur)) !== h) return { stale: true, result: `${name}.md changed since you reviewed it. Review it again.` };
  if (cur == null) return { result: `${name} had no file.` };
  fs.rmSync(w.file); log('fire', dir, name);
  return { result: `Deleted ${name}.md.` };
}
module.exports = { check, build, parse, files, plan, accept, remove, exclude, hides, teamOf, hash, where, MARK, mcpOf };
