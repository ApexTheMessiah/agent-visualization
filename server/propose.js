// Team proposals (spec 12): a manager's propose_team is checked here and kept in board.json until You accept or reject it.
// Accept goes through the same plan/accept review as a hand write (server/write.js): one before/after per file, hash-checked.
const fs = require('fs'), W = require('./write'), { NAME } = require('../web/logic');
const MAX = 8, FORM = ['description', 'instructions', 'tools', 'model', 'skills'], rd = f => { try { return fs.readFileSync(f, 'utf8'); } catch { return null; } };

// Who a manager may let go: a lead its own agents; the Boss its leads and agents, and the agents of a lead it lets go in the same list.
// [{ name, kind, why }] or { error } it can fix. Never boss, you or itself; a lead goes only with every agent under it
function letGo(b, by, l) {
  if (l == null) return [];
  if (!Array.isArray(l) || l.length > MAX) return { error: `let_go: a list of up to ${MAX} { name, why }` };
  const names = l.map(g => g && typeof g == 'object' ? g.name : null), boss = b.cards[by] === 'boss', out = [];
  for (const [i, g] of l.entries()) {
    const name = names[i], why = typeof g?.why == 'string' ? g.why.trim() : '';
    if (typeof name != 'string' || !Object.hasOwn(b.cards, name)) return { error: `let_go: "${String(name).slice(0, 40)}" is not a card on the board` };
    if (name === 'boss' || name === 'you' || name === by) return { error: `let_go: ${name} can't be let go${name === by ? ' by itself' : ''}` };
    if (names.indexOf(name) !== i) return { error: `let_go: ${name} is in the list twice` };
    const up = b.parent[name], mine = up === by && (boss || b.cards[name] === 'agent'), under = boss && b.cards[name] === 'agent' && b.cards[up] === 'lead' && b.parent[up] === by && names.includes(up);
    if (!mine && !under) return { error: `let_go: ${name} is not in your team. ${boss ? 'You may let go your leads and your own agents (and a lead\'s agents together with that lead).' : 'You may let go only agents directly under you.'}` };
    const kids = Object.keys(b.parent).filter(c => b.parent[c] === name && !names.includes(c));
    if (kids.length) return { error: `let_go: ${name} still has ${kids.join(', ')} under it. Let ${kids.length > 1 ? 'them' : 'it'} go in the same list, or move ${kids.length > 1 ? 'them' : 'it'} first.` };
    if (!why || why.length > 300) return { error: `let_go: ${name}: why, 1 to 300 characters` };
    out.push({ name, kind: b.cards[name], why });
  }
  return out;
}
// The model's propose_team arguments -> { members, full, note, gone? } or { error } it can fix. b: the saved board; by: the proposing card;
// sk: installed skills [{ id, kind }] (skills.js). Skills of an agent load only from the project, unless its lead runs with "Load my setup" (spike 2026-11-18);
// a lead or Boss gets its skills' text in its prompt instead, so any installed skill works for it.
function proposal(dir, b, by, a, sk) {
  if (!a || typeof a != 'object' || Array.isArray(a)) return { error: 'propose_team takes { members: [...], self?, let_go?, load_my_setup?, note? }' };
  const list = a.members ?? [], gone = letGo(b, by, a.let_go); if (gone.error) return gone;
  if (!Array.isArray(list) || list.length > MAX || (!list.length && a.self == null && !gone.length)) return { error: `members: a list of up to ${MAX} team members (it may be empty when you send self or let_go)` };
  if (a.load_my_setup != null && typeof a.load_my_setup != 'boolean') return { error: 'load_my_setup: true or false' };
  if (a.note != null && (typeof a.note != 'string' || a.note.length > 1000)) return { error: 'note: at most 1000 characters' };
  const full = a.load_my_setup === true || !!b.full?.[by], proj = new Set(sk.filter(s => s.kind === 'proj').map(s => s.id)), ids = sk.map(s => s.id), seen = new Set(), members = [];
  for (const m of list) {
    if (!m || typeof m != 'object' || Array.isArray(m)) return { error: 'each member is an object' };
    const { kind = 'agent', load_my_setup, name, ...rest } = m;
    if (kind !== 'agent' && kind !== 'lead') return { error: `${name}: kind is "agent" or "lead"` };
    if (kind === 'lead' && b.cards[by] !== 'boss') return { error: 'Only the Boss proposes leads. Propose agents for your own team.' };
    if (typeof name != 'string' || !NAME.test(name) || name === 'boss' || name === 'you') return { error: `name "${String(name).slice(0, 40)}": 2 to 40 characters, lower-case letters, digits and "-", starting with a letter, like frontend-styling` };
    if (seen.has(name)) return { error: `${name} is in the list twice` }; seen.add(name);
    if (gone.some(g => g.name === name)) return { error: `${name} is both in members and in let_go. Pick one.` };
    const on = Object.hasOwn(b.cards, name);
    if (on && (b.parent[name] !== by || b.cards[name] !== kind)) return { error: `${name} is already on the board and not in your team. Pick another name.` };
    if (!on && rd(W.where(dir, name).file) != null) return { error: `${name}.md already exists in .claude/agents. Pick another name.` };
    if (load_my_setup != null && (kind !== 'lead' || typeof load_my_setup != 'boolean')) return { error: `${name}: load_my_setup is only for a lead (true or false)` };
    const c = W.check({ ...rest, name }, ids); if (c.error) return { error: `${name}: ${c.error}` };
    const far = kind === 'agent' && !full ? c.fields.skills.filter(s => !proj.has(s)) : [];
    if (far.length) return { error: `${name}: ${far.join(', ')} load only when you run with the human's own setup. Add load_my_setup: true to the proposal, or use the project's own skills.` };
    members.push({ name, kind, edit: on, fields: c.fields, ...(load_my_setup && { full: true }) });
  }
  let self = null; // the proposer's own file (user, 2026-11-19): only the form fields, on top of what its file has now
  if (a.self != null) {
    if (typeof a.self != 'object' || Array.isArray(a.self)) return { error: 'self: an object with any of ' + FORM.join(', ') };
    const odd = Object.keys(a.self).filter(k => !FORM.includes(k)); if (odd.length) return { error: `self: ${odd.join(', ')} can't be set; only ${FORM.join(', ')}` };
    const cur = rd(W.where(dir, by).file), f = cur && W.parse(cur)?.fields;
    if (!f) return { error: `self: ${by}.md has parts the board can't keep, so You must change it by hand.` };
    const c = W.check({ ...f, ...a.self, name: by }, ids); if (c.error) return { error: 'self: ' + c.error };
    self = pick(c.fields);
  }
  return { members, ...(gone.length && { gone }), ...(self && { self }), ...(a.load_my_setup === true && !b.full?.[by] && { full: true }), ...(a.note && { note: a.note }) };
}

// The proposal as propose_team arguments again, with You's overrides { name: { model?, name?, skills? } } on top: proposal() then checks
// the overridden names and skills exactly as it checked the manager's. A member that changes an existing card keeps its name
function args(p, ov = {}) {
  const o = n => ov && typeof ov == 'object' && Object.hasOwn(ov, n) && ov[n] && typeof ov[n] == 'object' ? ov[n] : {};
  return { ...(p.full && { load_my_setup: true }), ...(p.note && { note: p.note }), ...(p.self && { self: p.self }), ...(p.gone && { let_go: p.gone.map(g => ({ name: g.name, why: g.why })) }), members: p.members.map(m => {
    const { name, ...f } = m.fields, x = o(m.name);
    return { ...f, kind: m.kind, name: !m.edit && x.name !== undefined ? x.name : name, ...(x.model !== undefined && { model: x.model }), ...(x.skills !== undefined && { skills: x.skills }), ...(m.full && { load_my_setup: true }) };
  }) };
}
// The board after an accept: new members wired under the proposer, "Load my setup" where the proposal asked for it, the let-go cards off it
function boardWith(b, p) {
  const nb = { ...b, cards: { ...b.cards }, parent: { ...b.parent }, full: { ...b.full }, pos: { ...b.pos } };
  for (const g of p.gone || []) for (const m of [nb.cards, nb.parent, nb.full, nb.pos]) delete m[g.name];
  for (const m of p.members) { nb.cards[m.name] = m.kind; nb.parent[m.name] = p.by; if (m.full) nb.full[m.name] = true; }
  if (p.full) nb.full[p.by] = true;
  return nb;
}
const pick = f => Object.fromEntries(FORM.filter(k => f[k] !== undefined).map(k => [k, f[k]]));
// One reviewed file per member, one removal per let-go card ({ name, action: 'fire', del: true, before: its text or '', after: '', hash: of before, '' when no file }),
// plus the proposer's own (its Agent(...) and team section change): [{ name, action, before, after, hash, fields } | { name, error }].
// p: a checked proposal, overrides already applied (args + proposal)
function plans(dir, nb, p, known = []) {
  const out = p.members.map(m => {
    const r = W.plan(dir, nb, m.name, pick(m.fields), known);
    return r.error ? { name: m.name, error: r.error } : { name: m.name, ...r };
  });
  for (const g of p.gone || []) { const cur = rd(W.where(dir, g.name).file); out.push({ name: g.name, action: 'fire', del: true, before: cur ?? '', after: '', hash: cur == null ? '' : W.hash(cur) }); }
  const cur = rd(W.where(dir, p.by).file), f = p.self || (cur && W.parse(cur)?.fields && pick(W.parse(cur).fields));
  const r = f ? W.plan(dir, nb, p.by, f, known) : { error: `${p.by}.md has parts the board can't keep, so its team list is not updated. Change it by hand.` };
  const self = !!p.self; // an error in the proposer's own file blocks the accept only when the change to it was asked for
  if (r.error) out.push({ name: p.by, error: r.error, own: true, self }); else if (r.after !== r.before) out.push({ name: p.by, own: true, self, ...r });
  return out;
}
// The message the proposer gets after You decide. p: as proposed; q: as accepted (same order)
function told(p, ok, q = p, why = '') {
  const names = [...(ok ? q : p).members.map(m => m.name), ...(p.self ? ['your own file'] : [])].join(', '), go = (p.gone || []).map(g => g.name).join(', ');
  if (!ok) return `You rejected your proposal (${[names, go && 'letting go ' + go].filter(Boolean).join(', ')}).${why ? ' Their reason: ' + why : ''} Nothing was written${go ? ' and nobody was let go' : ''}.`;
  const out = go ? ` You let go ${go}: ${p.gone.length > 1 ? 'their cards are' : 'its card is'} off the board and ${p.gone.length > 1 ? 'their files are' : 'its file is'} deleted. Do not hand ${p.gone.length > 1 ? 'them' : 'it'} work.` : '';
  if (!q.members.length && !p.self) return `You accepted your proposal.${out}`;
  const ch = p.members.flatMap((m, i) => { const n = q.members[i], d = [];
    if (n.name !== m.name) d.push(`${m.name} is named ${n.name}`);
    if (n.fields.model !== m.fields.model) d.push(`${n.name} runs on ${n.fields.model}, not ${m.fields.model}`);
    if (n.fields.skills.join() !== m.fields.skills.join()) d.push(`${n.name} has skills: ${n.fields.skills.join(', ') || 'none'}`);
    return d; });
  return `You accepted your proposal and the board wrote the agent files: ${names}.${ch.length ? ' You changed: ' + ch.join('; ') + '.' : ''}${q.members.some(m => m.kind === 'lead' && !m.edit) ? ' Next, in this turn: hand each new lead its aim with assign, with what You answered about it, and tell it to look for skills and propose its own agents to You before it builds anything. Ask You nothing new about these leads now: a question You have not answered yet goes to the lead, to settle with You in its proposal.' : ''}${p.self ? ' Your session restarts with your new file after this turn, with a handover.' : ''}${out}`;
}
module.exports = { proposal, letGo, args, boardWith, plans, told, MAX };
