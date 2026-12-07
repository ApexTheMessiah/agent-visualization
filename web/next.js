'use strict';
// Agent Board page: renders the board from BoardLogic, saves it to /api/board. All names go in via textContent (h() appends strings as text).
const B = BoardLogic, $ = id => document.getElementById(id), NS = 'http://www.w3.org/2000/svg';
// [accent, tint] per department, as CSS variables from index.html so both themes follow. Never green or blue: those are You and the Boss in the chat
const COLOR = { core: ['core', 'surface'], design: ['pink', 'pink-bg'], frontend: ['teal', 'teal-bg'], backend: ['brown', 'brown-bg'], qa: ['orange', 'orange-bg'], docs: ['olive', 'olive-bg'], research: ['teal', 'teal-bg'], security: ['red', 'red-bg'] };
const FALL = Object.keys(COLOR).slice(1), SH = '0 0 0 0 transparent';
const dc = d => COLOR[Object.hasOwn(COLOR, d) ? d : FALL[[...d].reduce((a, c) => a + c.charCodeAt(0), 0) % FALL.length]].map(v => `var(--${v})`);
const ICON = {
  err: '<circle cx="12" cy="12" r="9"/><path d="M6 6l12 12"/>', ok: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  clip: '<path d="M20 11.5l-8.2 8.2a5 5 0 0 1-7.1-7.1l8.5-8.5a3.3 3.3 0 0 1 4.7 4.7l-8.5 8.5a1.7 1.7 0 0 1-2.4-2.4l7.8-7.8"/>',
  draw: '<path d="M4 20c4 0 4-8 8-8s4-8 8-8"/><circle cx="4" cy="20" r="1.5"/>', plus: '<path d="M12 5v14M5 12h14"/>', chev: '<path d="M9 6l6 6-6 6"/>', left: '<path d="M15 6l-6 6 6 6"/>', file: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/>', more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>'
};
const h = (t, a = {}, ...k) => {
  const e = document.createElement(t);
  for (const [n, v] of Object.entries(a)) {
    if (n === 'style') e.style.cssText = v; else if (n === 'class') e.className = v;
    else if (n.startsWith('on')) e[n] = v; else if (v !== false && v != null) e.setAttribute(n, v === true ? '' : v);
  }
  e.append(...k.flat().filter(x => x != null && x !== false));
  return e;
};
const ico = (k, s = 14, w = 2) => { const e = h('span', { 'aria-hidden': 'true', style: 'flex:none;display:inline-flex' }); e.innerHTML = `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round">${ICON[k]}</svg>`; return e; };
const api = async (u, body) => {
  try {
    const r = await fetch(u, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : undefined);
    const d = await r.json().catch(() => ({}));
    return { ok: r.ok && !d.error, status: r.status, d };
  } catch { return { ok: false, status: 0, d: { error: 'The server is not reachable.' } }; }
};
const LS = 'board.project';
const lsGet = (k = LS) => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (v, k = LS) => { try { localStorage.setItem(k, v); } catch { /* private mode: just forget it */ } };
// The shell: view is the centre ('talk' | 'needs' | 'new'); pane is the right pane (null when closed), Board on a first load
const PANES = ['board', 'work', 'setup', 'team', 'skills', 'hist', 'chg', 'act', 'lib'], PT = { board: 'Board', work: 'Work', skills: 'Skills', setup: 'Setup', team: 'Team', hist: 'History', chg: 'Changes', act: 'Activity', lib: 'Library' };
let pane = PANES.includes(lsGet('board.pane')) ? lsGet('board.pane') : lsGet('board.pane') === 'none' ? null : 'board', paneW = +lsGet('board.paneW') || 0, full = false,
  selMin = false, tok = false, sideMin = lsGet('board.side') === '1', sideOver = false, fold = {}; // tok: the chat shows a card; fold: sidebar groups You opened or closed
if (innerWidth < 1024) pane = null; // a narrow window opens on the chat: below 1024 px the pane is a drawer over it, opened from its tab (the saved pane is kept for a wide window)

let projects = [], pj = '', cur = null, b = null, ro = false, sel = null, wire = null, note = null, view = 'talk',
  addKind = null, dirty = false, saveT = 0, sb, // sb: the saved board this page started from, sent with each save
   scale = 1, root = '', lane, lineSvg, np = {}, files = {}, found = new Set(), fd = null,
  fitems = [], fn = 0, fq = new Set(), fkey = null, lsel, sstate = {}, sj = '', pulse = {}, fbusy = false, // feed: items, last n, queued ns, its project; sessions by card; pulse ends by child id
  perms = [], pmj = '', allowR = {}, broadR = {}, styleR = 'undo', useC = {}, uj = '', // permission cards waiting for You; Always rules by agent, the broad ones; usage by card
  props = [], pjs = '', skps = [], skj = '', sp = null, pend = new Set(), hist = {}, tk = null, ov = {}, ped = {}, skl = null, pr = null; // proposals, their pending card ids; file history; Talk page card; model overrides and open Override per proposal; skills; the proposal under review
const N = id => B.nameOf(id, b.cards[id]);
let stg = {}, sm = null, dsk = null, dkit = null, sprT = 0, rv = null; // staged skill changes (B.stage) and the line saying what happened to the last one; the Library skill being dragged; since when it rests on the Board tab; the staged review on screen
// Edit skills by hand (user, 2026-11-30: "I don't want to manually do stuff", "I talk to the team leads and boss, not assign skills"): off by default,
// remembered per browser. Off, skills change by talking to a manager and nothing on the page stages one; on, drag, Give to, the grid, kits, Copy and
// Compare stage as before. What is already staged stays shown and reviewable either way
let hand = lsGet('board.skhand') === '1';
const HAND_OFF = 'Edit skills by hand is off: ask the manager in its chat, or switch Edit skills by hand on in the Skills pane.';
function setHand(on) { hand = on; lsSet(on ? '1' : '0', 'board.skhand'); LB.menu = null; dsk = dkit = null; SK.key = ktKey = '';
  sm = { text: on ? 'Edit skills by hand is on: drag a skill or a kit onto a card, or use Give to and the Skills grid. Changes wait for one review.' : 'Edit skills by hand is off: ask a manager for skills in its chat. Changes already staged stay until you review them.' };
  keep(() => { render(); if (pane === 'lib') renderLib(); }); }
// Who You talk to about a card's skills: an agent's lead, the Boss for a lead under it, itself for the Boss or a lead wired to You. [manager, why not now]
const skMgr = id => b.cards[id] === 'boss' || b.cards[id] === 'lead' && b.parent[id] === 'you' ? id : b.parent[id];
const skAsk = id => { const m = skMgr(id); return !m || !Object.hasOwn(b.cards, m) || m === 'you' ? [null, `${N(id)} reports to nobody, so nobody can change its skills.`] : ro ? [m, 'The project is switched off.'] : !runs(m) ? [m, `${N(m)} does not run now: it needs a line up to You.`] : [m, null]; };
const skAskText = (id, m) => id === m ? 'About your own skills: I want you to be good at ... Which skills would you add?' : `About ${N(id)}: I want it to be good at ... Which skills would you give it?`;
// Opens the manager's chat with a request in the box, "..." selected so typing replaces it. Never sent
function askAbout(m, t) { openTalk(m); const T = $('ttext'); if (T.disabled) return; T.value = t; T.focus(); const i = t.indexOf('...'); if (i >= 0) T.setSelectionRange(i, i + 3); else T.setSelectionRange(t.length, t.length); }
const handSw = f => h('div', { class: 'swrow' }, h('button', { type: 'button', class: 'sw', role: 'switch', id: f, 'data-f': f, 'aria-checked': String(hand), 'aria-describedby': f + 'd', onclick: () => setHand(!hand) }),
  h('div', {}, h('label', { for: f }, 'Edit skills by hand'), h('small', { id: f + 'd' }, hand ? 'On: drag, Give to, kits and the grid stage changes for one review.' : 'Off: skills change by talking to the managers. They propose, you decide.')));
// Usage: tokens as 412k / 1.02M, cost (cost = true) as $3.10 or <$0.01. One line: next.test.js evaluates it
const fmtU = (n, cost) => cost ? (n > 0 && n < 0.01 ? '<$0.01' : '$' + n.toFixed(2)) : n >= 999500 ? (n / 1e6).toFixed(2) + 'M' : n >= 1000 ? Math.round(n / 1000) + 'k' : String(Math.round(n));
const useLine = id => { const u = useC[id]; return u?.tok ? `Today ${fmtU(u.dtok)} · ${fmtU(u.dcost, true)} · all time ${fmtU(u.tok)} · ${fmtU(u.cost, true)}` : null; };
// the skills in a card's file, in estimated tokens (the Library's estimate). Every skills: entry goes in full into the context at its start
// (the docs: preloaded, not on demand): a manager's prompt, so every turn; an agent at every call. Over 20 000 gets a badge, for both
const skTok = id => b?.cards[id] && b.cards[id] !== 'you' && skl && files[id]?.fields?.skills ? skl.filter(s => lbHas(files[id].fields.skills, s.id)).reduce((a, s) => a + s.t, 0) : 0;
// A card's skills as its chips show them: { t: the id as in its file }. Board cards show the first two (+n); the profile shows all, by name, the full id in the title
// st: 'pend' a staged add, 'gone' a staged removal. With id, each chip gets the button that stages (or undoes) its change
const skv = id => { const f = files[id]?.fields?.skills || [], s = stg[id]; return [...f.map(t => ({ t, st: s?.del.includes(t) ? 'gone' : '' })), ...(s?.add || []).filter(t => !f.includes(t)).map(t => ({ t, st: 'pend' }))]; };
const skSt = x => x.st === 'pend' ? ' (staged to add)' : x.st === 'gone' ? ' (staged to remove)' : '', skLine = sv => 'Skills: ' + sv.map(x => x.t + skSt(x)).join(', ');
const skList = (sv, id) => h('div', { class: 'sks', role: 'list', 'aria-label': 'Skills' }, ...sv.map(x => h('span', { class: 'sk' + (id ? '' : ' v') + (x.st ? ' ' + x.st : ''), role: 'listitem', title: x.t + skSt(x) },
  x.st === 'gone' ? h('s', {}, B.skillName(x.t)) : B.skillName(x.t), (x.st || x.t.includes(':')) && h('span', { class: 'sr' }, (x.t.includes(':') ? ` (${x.t})` : '') + skSt(x)),
  id && hand && h('button', { type: 'button', class: 'b-ghost x', 'data-f': 'skx:' + x.t, 'aria-label': (x.st === 'gone' ? 'Keep skill ' : x.st === 'pend' ? "Don't add skill " : 'Remove skill ') + x.t, disabled: ro, onclick: () => stageSk(id, x.t, x.st === 'gone') }, ico(x.st === 'gone' ? 'plus' : 'x', 12)))));
// Why a card can't take a staged skill change now: [short, sentence], or null. A dirty Setup draft wins: staging under it would be lost when it is written
const noStage = id => { const f = files[id];
  return ro ? ['switched off', 'the project is switched off. Switch it on under Projects first.'] : b.cards[id] === 'you' ? ['You', 'You hold no skills. Give them to the Boss, a lead or an agent.']
    : pend.has(id) ? ['proposed', `${id} is only proposed. Accept or reject the proposal first.`] : isFound(id) || !b.parent[id] ? ['not wired', `wire ${N(id)} first: only cards on the tree get a file.`]
    : !f ? ['no file', `${N(id)} has no agent file yet. Write it in Setup first.`] : !f.fields ? ['hand-edited', `${id}.md has parts the board can't keep. Change it by hand.`]
    : dr?.id === id && drDirty() ? ['Setup has edits', `Setup for ${N(id)} has changes you have not written. Write or discard them first.`] : null; };
const whyGive = (id, sk) => noStage(id) || (B.stagedOf(stg[id], sk) ? ['staged', `${sk} is already staged for ${N(id)}.`] : lbHas(B.staged(files[id].fields.skills, stg[id]), sk) ? ['has it', `${N(id)} already has ${sk}.`] : null);
// Stage (on: give, else take) a skill on a card: from a drag, Give to, or a chip's button. Undoing a staged change is always allowed. Nothing is written here
function stageSk(id, sk, on) {
  if (!hand) { sm = { err: true, text: HAND_OFF }; return render(); } // every manual way in is hidden while off; this is the last guard
  sk = B.stagedOf(stg[id], sk, on ? 'del' : 'add') || sk; // undoing a staged tdd from the superp:tdd column (or the other way round) undoes that entry
  const undo = on ? stg[id]?.del.includes(sk) : stg[id]?.add.includes(sk), why = undo ? null : on ? whyGive(id, sk) : noStage(id), k = [...(skl || []), ...LB.g.flatMap(g => g.items)].find(x => x.id === sk)?.kind, par = b.parent[id];
  if (why) sm = { err: true, text: `Can't ${on ? 'give ' + sk + ' to' : 'remove ' + sk + ' from'} ${N(id)}: ${why[1]}` };
  else { stg = B.stage(stg, id, sk, on); sm = { text: (undo ? `Undid the staged change of ${sk} on ${N(id)}.` : `Staged: ${on ? 'give ' + sk + ' to' : 'remove ' + sk + ' from'} ${N(id)}. Nothing is written until you review it.`)
    + (on && !undo && b.cards[id] === 'agent' && k && k !== 'proj' && !b.full?.[par] ? ` Personal and plugin skills load for an agent only when its lead has Load my setup on${par ? `, and ${N(par)} has it off` : ''}.` : '') }; }
  render();
}
// A Library skill dragged onto a card (sidebar row or board card): the target is outlined, the line under the pane header says what a drop does; the drop stages it or says why not
const dropOn = (el, id) => {
  const off = () => { delete el.dataset.dz; el.classList.remove('dok', 'dno'); };
  el.ondragover = e => { if (!hand || !dsk && !dkit) return; e.preventDefault(); if (el.dataset.dz) return; el.dataset.dz = 1; const why = dkit ? kitWhy(id, dkit) : whyGive(id, dsk), what = dkit ? 'kit ' + dkit : dsk; el.classList.add(why ? 'dno' : 'dok');
    sm = { err: !!why, text: why ? `Can't give ${what} to ${N(id)}: ${why[1]}` : `Drop to give ${what} to ${N(id)}.` }; renderStg(); };
  el.ondragleave = e => { if (!el.contains(e.relatedTarget)) off(); };
  el.ondrop = e => { e.preventDefault(); off(); dragOff(); const sk = dsk, k = dkit; dsk = dkit = null; if (sk) stageSk(id, sk, true); else if (k) giveKit(id, k); };
  return el;
};
// While a skill or kit is dragged, the staged line floats at a frozen height: a line that appears, grows or goes must not move the board under
// the pointer, or the drop lands on another card
function dragOn() { const w = document.querySelector('.stgw'); w.style.height = w.offsetHeight + 'px'; $('stgmw').style.top = ($('stg').hidden ? 0 : $('stg').offsetHeight) + 'px'; document.body.classList.add('dragging'); }
function dragOff() { document.querySelector('.stgw').style.height = ''; $('stgmw').style.top = ''; document.body.classList.remove('dragging'); }
function renderStg() {
  const n = B.stageCount(stg);
  $('stg').hidden = !n; $('stgn').textContent = n ? `${n} staged skill change${n === 1 ? '' : 's'} · ${Object.keys(stg).map(x => b && Object.hasOwn(b.cards, x) ? N(x) : x).join(', ')}` : ''; $('stgrev').disabled = ro;
  $('stgmw').hidden = !sm; $('stgm').textContent = sm?.text || ''; $('stgm').className = sm?.err ? 'err' : '';
}
const SKH = 22, lay = () => B.layout(b, Object.fromEntries(Object.keys(b.cards).filter(id => skv(id).length).map(id => [id, SKH]))); // a card with skills is SKH taller: its chip row
const skWhen = id => b.cards[id] === 'agent' ? 'on every call' : 'each turn';
const bigSk = id => skTok(id) > 20000 ? `Skill text is large: its skills add up to about ${fmtU(skTok(id))} tokens, loaded in full ${skWhen(id)}` : null;
// Agent files the board didn't make sit on the bench as read-only cards (spec 16). They are in b only in memory:
// own() drops the unwired ones before a save, so the server only learns about one once you wire it.
const isFound = id => found.has(id) && !b.parent[id];
function withFound(nb) {
  for (const [n, f] of Object.entries(files)) if (f.use && !Object.hasOwn(nb.cards, n)) { nb = { ...nb, cards: { ...nb.cards, [n]: f.lead ? 'lead' : 'agent' }, parent: { ...nb.parent, [n]: null } }; found.add(n); }
  return nb;
}
const own = nb => { const cards = { ...nb.cards }, parent = { ...nb.parent }, pos = { ...nb.pos }; found.forEach(n => { if (!parent[n]) { delete cards[n]; delete parent[n]; delete pos[n]; } }); pend.forEach(n => { delete cards[n]; delete parent[n]; delete pos[n]; }); return { ...nb, cards, parent, pos }; };
// A proposal's new members show as dashed cards under the manager that proposed them, in the page only (like found files): Accept makes them real
function withPend(nb) {
  if (!nb) return nb;
  const cards = { ...nb.cards }, parent = { ...nb.parent };
  pend.forEach(n => { delete cards[n]; delete parent[n]; }); pend = new Set();
  for (const q of props) for (const m of q.members) if (!m.edit && !Object.hasOwn(cards, m.name) && Object.hasOwn(cards, q.by)) { cards[m.name] = m.kind; parent[m.name] = q.by; pend.add(m.name); }
  return { ...nb, cards, parent };
}
// Re-rendering rebuilds the DOM, so put keyboard focus back on the same control.
// Two panes can hold the same control (a:file), so the visible one wins
const vis = s => [...document.querySelectorAll(s)].find(e => e.getClientRects().length);
const SCH = { items: [], key: null, from: null, t: 0 }; // scheduled messages of the open project (openSch), here so the first poll finds it
const keep = fn => { const k = document.activeElement?.dataset?.f; fn(); if (k) vis(`[data-f="${CSS.escape(k)}"]`)?.focus(); };

/* ---- saving ---- */
function save() { if (ro || !cur || !b) return; dirty = true; clearTimeout(saveT); saveT = setTimeout(flush, 300); }
let inflight = null; // one save at a time: a second one would still carry the old base and be refused
async function flush() {
  clearTimeout(saveT);
  while (inflight) await inflight;
  if (!dirty) return;
  dirty = false;
  const key = cur; inflight = api('/api/board', { key, board: own(b), base: sb });
  const { ok, status, d } = await inflight; inflight = null;
  if (ok) { sb = d.base; // the server says which files the new lines made out of date
    const r = await api('/api/board?key=' + encodeURIComponent(key));
    if (r.ok && key === cur && !dirty && r.d.files && JSON.stringify(bltOld(r.d.files)) !== JSON.stringify(files)) { files = r.d.files; render(); } // only on a change: a render would cut off a drag
    return;
  }
  note = { kind: 'err', text: d.error || 'Could not save the board.' }; renderNote();
  if (status === 409) loadBoard(cur); // switched off: show what is really saved
}
const changed = () => { ustep(); save(); render(); };
const done = (nb, text) => { b = nb; wire = null; note = { kind: 'ok', text }; changed(); };
/* ---- undo and redo: snapshots of the board as it is saved (own(b)), per project, in memory (B.undo*). Every board edit ends in changed() or a
   drag's end, which call ustep(): a step is the difference from the last snapshot, so no edit path needs to know about undo, and zoom, pan and
   staged skills (not on the board) are never a step. Undo never touches a file: what wrote files (an accept, a let-go) cuts the stack ---- */
let UH = B.undoNew(), ulast = null; // the stack; the last snapshot as JSON (null: no board yet)
const usnap = () => JSON.stringify(own(b));
function ustep() { if (!b) return; const now = usnap(); if (ulast != null && now !== ulast) UH = B.undoPush(UH, JSON.parse(ulast), JSON.parse(now)); ulast = now; }
const ucut = why => { UH = B.undoNew(why); ulast = b ? usnap() : null; };
// back: undo, else redo. The snapshot goes through withFound/withPend like a loaded board: a removed card whose file still exists comes back
// as it was, and an undone add of a card with a file leaves that file on the bench as a found file
function uGo(back) {
  const r = b && !ro && (back ? B.undo(UH) : B.redo(UH)); if (!r) return;
  UH = r.s; found = new Set(); b = withPend(withFound(JSON.parse(JSON.stringify(r.b)))); ulast = usnap(); wire = null;
  note = { kind: 'ok', text: `${back ? 'Undid' : 'Redid'}: ${r.l}. Agent files are not changed.` }; save(); render();
}
function uUi() {
  const t = B.undoTips(UH), off = !b ? 'no project is open.' : ro ? 'the project is switched off. Switch it on under Projects to change the board.' : null;
  [['undob', 'undot', t.undo, 'Undo', 'Ctrl+Z', 'Nothing to undo'], ['redob', 'redot', t.redo, 'Redo', 'Ctrl+Shift+Z or Ctrl+Y', 'Nothing to redo']].forEach(([bi, ti, l, w, k, none]) => {
    $(bi).disabled = !!off || !l; $(ti).textContent = !off && l || w;
    $(bi).title = off ? `${w}: ${off}` : l ? `${l} (${k}). Changes the board only: agent files already written stay as they are.` : none + (UH.cut ? '. ' + UH.cut : '.');
  });
}

/* ---- projects ---- */
async function loadBoard(key) {
  const { ok, d } = await api('/api/board?key=' + encodeURIComponent(key));
  if (key !== cur) return;
  if (ok && d.board && !b) bzLoad(); // a project just opened: its zoom and scroll
  const had = !!b, kept = ok && d.board && had && JSON.stringify(d.board) === sb; // undo: the saved board is the one this page saved last (a reload after a file write)
  if (ok && d.board) { sb = JSON.stringify(d.board); b = d.board; b.parent ||= {}; b.pos ||= {}; ro = !!d.readOnly; files = bltOld(d.files || {}); hist = d.history || {}; found = new Set(); pend = new Set(); b = withPend(withFound(b)); }
  else { b = null; note = { kind: 'err', text: d.error || 'Could not load the board.' }; }
  if (kept) ulast = usnap(); else ucut(ok && d.board && had ? 'The saved board changed underneath (another tab, or an accepted proposal), so the steps before it can\'t be undone.' : ''); // first load: no steps yet
  if (ok && d.board && first) { // like Desktop opening the latest session, or the card an Open (Needs you, search) asked for
    first = false; const k = B.mode(b).kids, g = goTo?.key === key ? goTo : null, gc = g && (g.card ?? talkCard(g)); goTo = null;
    sel = gc && Object.hasOwn(b.cards, gc) ? gc : runs('boss') ? 'boss' : k.find(x => b.cards[x] === 'lead') ?? null;
    if (g?.n) setTimeout(() => jump(gc, g.n)); // a search result: its line, once the feed has it
    const sp = lsGet('board.split.' + key); if (sp && Object.hasOwn(b.cards, sp)) SP.c = mkCol(sp); // this project's second chat, as it was left
  }
  wire = null; render();
}
const STG = {}; // each project's staged skill changes while another one is on screen (stg is the current project's)
let first = false, goTo = null; // a project just opened: its board's first load selects the Boss (or a lead wired to You), or goTo's card
async function use(key) {
  if (key === cur && view !== 'new') return renderTop();
  await flush();
  SP.c?.el.remove(); SP.c = null; $('talk').parentNode.classList.remove('split'); // the second chat is per project
  const n = B.stageCount(stg), was = projects.find(p => p.key === cur)?.name || 'the last project'; if (cur) STG[cur] = stg; if (rv) $('pdlg').close(); // staged changes stay with their project (a review on screen was for it)
  cur = key; sel = wire = note = b = tk = null; LB.add = null; LB.menu = null; stg = STG[key] || {}; sm = n ? { text: `Kept ${n} staged skill change${n === 1 ? '' : 's'} in ${was}: ${n === 1 ? 'it shows' : 'they show'} again when you go back to it. Nothing was written.` } : null; first = true; ro = false; view = 'talk'; files = {}; found = new Set(); pend = new Set(); props = []; pjs = ''; skl = null; usePop(false); CH = chgNew();
  if (key) lsSet(key);
  render();
  RP = { list: null, open: null, r: null, err: '' }; WK = wkNew(); renderWkN(); if (pane === 'work') renderWork(); DC = { items: null, j: '' }; AM = { v: null, levels: null, e: '' }; renderDec(); if (key) loadDec(); SU = suKey = null; SK.open.clear(); if (pane === 'skills') { loadSU(); loadKits(); } TP.apply = TP.save = TP.del = null; TP.err = ''; if (pane === 'team') loadTpl();
  if (key) { loadBoard(key); SCH.key = null; SCH.t = Date.now(); loadSch(); if (pane === 'lib') openLib(); if (pane === 'chg') loadChg(); loadSkl(key); loadWork(); } // the Library, Changes and Work are per project
}
async function loadSkl(key) { // for Skill text is large; /api/skills marks nothing as seen, unlike /api/library
  const { ok, d } = await api('/api/skills?key=' + encodeURIComponent(key));
  if (ok && key === cur) { skl = d.skills; if (b) render(); }
}
const pickProj = () => {
  const on = projects.filter(p => p.on), last = lsGet();
  return (on.find(p => p.key === cur) || on.find(p => p.key === last) || on[0])?.key ?? null;
};
async function poll() {
  const { ok, d } = await api('/api/projects');
  if (!ok) return;
  buNote(d);
  $('demop').hidden = !d.demo; // the demo server (node server/board.js --demo) runs a simulated team
  if (view === 'needs' || NT.on || NT.snd) loadNY();
  if (cur && Date.now() - (SCH.t || 0) > 15e3) { SCH.t = Date.now(); loadSch(); } // a sent one moves its next time // other projects' items: for this view, and for notifications
  const was = projects.find(p => p.key === cur)?.on, s = JSON.stringify(d.projects);
  projects = d.projects; pgone = d.gone || [];
  if (s === pj) return;
  pj = s;
  const want = pickProj();
  if (want !== cur || !cur) return use(want);
  renderTop();
  if (was !== undefined && was !== projects.find(p => p.key === cur)?.on) { await flush(); loadBoard(cur); }
}
// Rename (a name for the list; the folder keeps its own) and Archive (switched off, listed under Archived until Restore), as in Desktop
const PREN = { key: null, v: '' }; let PARCH = false;
function renStart(q) { PREN.key = q.key; PREN.v = q.name; renderTop(); const i = document.querySelector(`[data-f="${CSS.escape('mr:' + q.key)}"]`); i?.focus(); i?.select(); }
function renEnd(key, msg) { PREN.key = null; renderTop(); document.querySelector(`[data-f="${CSS.escape('pm:' + key)}"]`)?.focus(); if (msg) say(msg); }
async function renSave(q) {
  if (PREN.key !== q.key) return; const v = PREN.v.trim(); if (v === q.name) return renEnd(q.key);
  PREN.key = null; const { ok, d } = await api('/api/projects/rename', { key: q.key, name: v });
  pj = ''; await poll(); renEnd(q.key, ok ? (v ? `Renamed to ${v}.` : 'Back to the folder\'s name.') : d.error || 'Could not rename it.');
}
async function setArch(q, on) {
  if (q.key === cur) await flush();
  const { ok, d } = await api('/api/projects/archive', { key: q.key, on }); if (on) PARCH = false;
  pj = ''; await poll(); say(ok ? (on ? `Archived ${q.name}. It is under Archived at the end of the list.` : `Restored ${q.name}. Switch it on to use it.`) : d.error || 'Could not change it.');
  document.querySelector(`[data-f="${CSS.escape((on ? 'pm:' : 's:') + q.key)}"]`)?.focus() || $('menu').querySelector('.pick:not(:disabled), .sw')?.focus();
}
async function setOn(key, on) {
  if (key === cur) await flush();
  await api('/api/projects/switch', { key, on });
  pj = ''; poll();
}

/* ---- top bar ---- */
// The open project's team in the sidebar: the Boss, each lead with its agents, then Not connected and Bench (closed at first).
// A row shows what its board card shows live, plus Waits for You; a click selects the card like a click on the board
// one state per row, by priority; the others go into the row's title
// A Boss file from before the board's built-in skills (files.boss.builtin): out of date on this page, so the usual review offers them; never added silently
const bltOld = fs => { for (const f of Object.values(fs)) if (f.builtin) f.stale = true; return fs; };
const live = id => { const ss = sstate[id]; return [asks(id) && ['Waits for You', 'w'], ss?.run === 'busy' && ['Working…', 'b'], ss?.queue && `${ss.queue} queued`, ss?.old && 'Session runs an older file', files[id]?.stale && 'File out of date'].filter(Boolean); };
// Why a card is in its state (B.cardWhy), from what this page has: one line in the card profile and as its sidebar row's title. A time shows its day when not today
const hlTime = t => new Date(t).toLocaleString([], new Date(t).toDateString() === new Date().toDateString() ? { timeStyle: 'short' } : { dateStyle: 'medium', timeStyle: 'short' });
const whyOf = id => B.cardWhy(id, { b, on: !ro, runs, file: files[id], found: isFound(id), proposed: pend.has(id) ? b.parent[id] : null, st: sstate, items: fkey === cur ? fitems : [], perms, props, work: WK.d?.items || null, name: N, time: hlTime });
const rowTitle = id => [N(id) + ': ' + whyOf(id).t, bigSk(id)].filter(Boolean).join(' · ');
// the feed brought something (a question, a held note, a report): the lines follow without a render, which would cut off a drag
function whyNow() {
  if (!b) return;
  document.querySelectorAll('#menu .row[data-f^="r:"]').forEach(e => { const id = e.dataset.f.slice(2); if (Object.hasOwn(b.cards, id)) e.title = rowTitle(id); });
  if (sel && $('selwhy') && Object.hasOwn(b.cards, sel)) $('selwhy').textContent = whyOf(sel).t;
  if (tk && $('twhy') && Object.hasOwn(b.cards, tk)) $('twhy').textContent = whyOf(tk).t;
}
function team() {
  const L = B.layout(b).pos, P = b.parent, kids = id => Object.keys(b.cards).filter(x => P[x] === id && b.cards[x] === 'agent').sort();
  const isOpen = k => fold[k] ?? !k.startsWith('@'), flip = k => { fold[k] = !isOpen(k); keep(renderTop); };
  const tw = (k, label) => h('button', { type: 'button', class: 'tw' + (isOpen(k) ? ' open' : ''), 'aria-expanded': String(isOpen(k)), 'aria-label': (isOpen(k) ? 'Collapse ' : 'Expand ') + label, 'data-f': 'tw:' + k, onclick: () => flip(k) }, ico('chev', 12));
  const row = (id, lv, twk) => {
    const st = [...(pend.has(id) ? ['proposed'] : []), ...live(id)], top = st[0], mk = Array.isArray(top) ? top[1] : null, t = Array.isArray(top) ? top[0] : top; // Waits and Working also get a mark before the name
    return h('div', { class: 'trow', style: `padding-left:${lv * 14}px` }, twk ? tw(twk, N(id)) : h('span', { class: 'tw' }),
      dropOn(h('button', { type: 'button', class: 'row' + (b.cards[id] === 'agent' ? ' ag' : ''), 'data-f': 'r:' + id, 'aria-current': String(sel === id), title: rowTitle(id),
        onclick: () => pend.has(id) ? openTalk(P[id], false) : openTalk(id, false) },
        h('span', { class: 'dot', 'aria-hidden': 'true', style: 'background:' + dc(B.deptOf(id, b.cards[id]))[0] }),
        mk && h('span', { class: mk === 'b' ? 'spin' : 'wdot', 'aria-hidden': 'true' }), h('span', { class: 'nm' }, N(id)),
        t && h('span', { class: 'rs' + (mk ? ' opt r' + mk : t === 'File out of date' || t === 'Session runs an older file' ? ' rw' : '') }, t),
        useC[id]?.dcost > 0 && h('span', { class: 'uc', title: 'Today, at API list price' }, fmtU(useC[id].dcost, true))), id));
  };
  const withKids = (id, lv) => { const ks = kids(id), k = 'c:' + id; return [row(id, lv, ks.length ? k : null), ...(ks.length && isOpen(k) ? ks.map(a => row(a, lv + 1)) : [])]; };
  const tops = Object.keys(b.cards).filter(id => (id === 'boss' || b.cards[id] === 'lead') && L[id] && !L[id].loose).sort((x, y) => (y === 'boss') - (x === 'boss'));
  const loose = Object.keys(b.cards).filter(id => ['boss', 'lead'].includes(b.cards[id]) && (!L[id] || L[id].loose)), bench = Object.keys(b.cards).filter(id => L[id]?.bench);
  const group = (k, name, ids, fn) => ids.length ? [h('button', { type: 'button', class: 'grp', 'aria-expanded': String(isOpen(k)), 'data-f': 'tw:' + k, onclick: () => flip(k) }, h('span', { class: 'tw' + (isOpen(k) ? ' open' : '') }, ico('chev', 12)), name, h('span', { class: 'n' }, String(ids.length))),
    ...(isOpen(k) ? ids.flatMap(fn) : [])] : [];
  return h('div', { class: 'team', role: 'group', 'aria-label': 'Team' }, ...tops.flatMap(id => withKids(id, 0)),
    ...group('@nc', 'Not connected', loose, id => [row(id, 1), ...kids(id).map(a => row(a, 2))]), ...group('@bench', 'Bench', bench, id => [row(id, 1)]));
}
function renderTop() {
  const p = projects.find(x => x.key === cur), m = $('menu');
  $('projname').textContent = $('projname').title = p ? p.name : 'No project';
  const row = q => [h('div', { class: 'mrow' + (q.on ? '' : ' off') },
    PREN.key === q.key ? h('input', { class: 'pren', 'data-f': 'mr:' + q.key, value: PREN.v, maxlength: 60, 'aria-label': `New name for ${q.name}. Enter saves, Esc cancels; empty goes back to the folder's name`,
      oninput: e => { PREN.v = e.target.value; }, onblur: () => PREN.key === q.key && renSave(q), onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); renSave(q); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); renEnd(q.key); } } })
    : h('button', { class: 'pick', 'data-f': 'm:' + q.key, disabled: !q.on, title: q.folder ? `${q.dir} (folder ${q.folder})` : q.dir, 'aria-current': String(q.key === cur), onclick: () => use(q.key) }, q.name),
    q.use?.dcost > 0 && h('span', { class: 'uc', title: 'Today, at API list price' }, fmtU(q.use.dcost, true)),
    q.key !== cur && q.needs > 0 && h('span', { class: 'cnt', title: `${q.needs} waiting for You` }, String(q.needs)),
    h('span', { class: 'gmw pmw' }, h('button', { type: 'button', class: 'pmore', 'data-f': 'pm:' + q.key, 'aria-haspopup': 'menu', 'aria-expanded': 'false', 'aria-label': 'More for ' + q.name, title: 'More',
      onclick: e => popMenu(e.currentTarget, 'More for ' + q.name, [{ t: 'Rename…', run: () => renStart(q) }, { t: 'Archive', note: 'switches it off', run: () => setArch(q, true) }]) }, ico('more'))),
    h('button', { class: 'sw', role: 'switch', 'aria-checked': String(q.on), 'aria-label': 'Switch ' + q.name + ' on', 'data-f': 's:' + q.key, onclick: () => setOn(q.key, !q.on) })),
  q.key === cur && b ? team() : null];
  const off = projects.filter(q => !q.on && !q.archived), arch = projects.filter(q => q.archived);
  m.replaceChildren(...[...projects.filter(q => q.on).flatMap(row), ...(off.length ? [h('div', { class: 'mh' }, 'Off')] : []), ...off.flatMap(row),
    ...(arch.length ? [h('details', { class: 'parch', open: PARCH || null, ontoggle: e => { PARCH = e.target.open; } }, h('summary', { class: 'mh' }, `Archived (${arch.length})`),
      ...arch.map(q => h('div', { class: 'mrow off' }, h('span', { class: 'pick', title: q.dir }, q.name), h('button', { type: 'button', class: 'b-ghost sm', 'data-f': 'pa:' + q.key, 'aria-label': 'Restore ' + q.name, onclick: () => setArch(q, false) }, 'Restore'))))] : []),
    ...(pgone.length ? [h('div', { class: 'mh' }, 'Folder gone'), ...pgone.map(g => h('p', { class: 'mgone', title: g.dir }, `${g.name}: not found at ${g.dir}`))] : [])].filter(Boolean)); // made or added here; listed again when the folder is back
  if (PREN.key && document.activeElement === document.body) document.querySelector(`[data-f="${CSS.escape('mr:' + PREN.key)}"]`)?.focus(); // a redraw while You type the name
  m.querySelectorAll('.rs.opt').forEach(c => { if (c.scrollWidth > c.clientWidth || c.previousElementSibling.scrollWidth > c.previousElementSibling.clientWidth) c.hidden = true; }); // the name stays readable
  const can = !!b && !ro && B.mode(b).mode === 'boss'; // a lead may work alone, so no agent is needed
  $('start').disabled = !can;
  $('starthint').textContent = b && !ro && !can ? 'Needs a Boss connected to You' : '';
  $('addlead').disabled = $('addagent').disabled = $('reset').disabled = !b || ro;
  uUi();
  $('libb').disabled = $('pt-lib').disabled = $('rulesb').disabled = !cur; $('libb').setAttribute('aria-pressed', String(pane === 'lib'));
  const nr = Object.values(allowR).reduce((a, l) => a + l.length, 0); $('rulesn').textContent = nr; $('rulesn').hidden = !nr;
  $('passive').textContent = b && ro ? 'Switched off: switch it on under Projects' : '';
  const t = Object.values(useC).reduce((a, u) => [a[0] + u.dtok, a[1] + u.dcost], [0, 0]);
  $('useb').hidden = !b; $('useb').textContent = `${fmtU(t[0])} · ${fmtU(t[1], true)}`; $('useb').setAttribute('aria-label', `Usage today: ${$('useb').textContent}`);
  if (!$('usepop').hidden) usePop(true);
}
// The Usage popover: per card today and all time, the project's total
function usePop(open) {
  const was = $('usepop').hidden; $('usepop').hidden = !open; $('useb').setAttribute('aria-expanded', String(open)); if (!open) return;
  if (was || UHS.uj !== uj) { UHS.uj = uj; useHist(); } // on opening, and after a turn ended
  const fo = $('usepop').contains(document.activeElement) && document.activeElement.getAttribute('data-f'); // a redraw keeps the focus where it was
  const ids = Object.keys(useC).sort((x, y) => useC[y].dcost - useC[x].dcost || useC[y].cost - useC[x].cost), sum = k => ids.reduce((a, id) => a + useC[id][k], 0);
  const nm = id => b && Object.hasOwn(b.cards, id) ? N(id) : id, td = (tok, cost) => h('td', {}, `${fmtU(tok)} · ${fmtU(cost, true)}`);
  $('usepop').replaceChildren(h('h3', {}, 'Usage'),
    ids.length ? h('table', {}, h('thead', {}, h('tr', {}, ...['Card', 'Today', 'All time', 'Turns'].map(x => h('th', { scope: 'col' }, x)))),
      h('tbody', {}, ...ids.map(id => h('tr', {}, h('th', { scope: 'row' }, nm(id)), td(useC[id].dtok, useC[id].dcost), td(useC[id].tok, useC[id].cost), h('td', {}, String(useC[id].turns))))),
      h('tfoot', {}, h('tr', {}, h('th', { scope: 'row' }, 'Project'), td(sum('dtok'), sum('dcost')), td(sum('tok'), sum('cost')), h('td', {}, String(sum('turns'))))))
      : h('p', { class: 'sl muted' }, 'No turns yet in this project.'),
    h('p', { class: 'hint' }, 'Cost is the API list price for these tokens, not what a subscription pays.'), h('div', { class: 'uhs' }, ...useHistEl()));
  if (fo) $('usepop').querySelector(`[data-f="${CSS.escape(fo)}"]`)?.focus();
}
// The history under it (GET /api/usage; display only, no budget: the user declined one): tokens per day for 14 days, today against the
// 7-day average, each card's share for a range. A day before the history starts is "not recorded", a later day with no turns says so
const UHS = { key: null, days: null, err: '', n: 7, uj: null, tip: null };
async function useHist() {
  const key = cur, { ok, d } = await api('/api/usage?key=' + encodeURIComponent(key)); if (key !== cur) return;
  Object.assign(UHS, { key, days: ok ? d.days : null, err: ok ? '' : d.error || 'Could not load the usage history.' }); if (!$('usepop').hidden) usePop(true);
}
const dayName = day => new Date(day + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
function useHistEl() {
  if (UHS.err && UHS.key === cur) return [h('p', { class: 'err' }, UHS.err)];
  if (!UHS.days || UHS.key !== cur) return [h('p', { class: 'sl muted' }, 'Loading the last 14 days…')];
  const D = UHS.days, today = new Date().toLocaleDateString('sv'), nm = id => b && Object.hasOwn(b.cards, id) ? N(id) : id;
  if (!D.length) return [h('h3', {}, 'Last 14 days'), h('p', { class: 'sl muted' }, 'No history yet. The board keeps one line per day from the next turn on.')];
  const S = B.useSlots(D, today), mx = Math.max(1, ...S.map(x => x.tok)), W = 412, H = 64, bw = W / S.length, av = B.useAvg(D, today), t = S.at(-1);
  const say = x => `${x.day === today ? 'Today' : dayName(x.day)}: ${x.none === 'before' ? 'not recorded, before the history starts' : x.turns ? `${fmtU(x.tok)} tokens, ${fmtU(x.cost, true)}, ${x.turns} turn${x.turns > 1 ? 's' : ''}` : 'no turns'}`;
  const tip = h('p', { class: 'uht muted' }, say(UHS.tip && S.find(x => x.day === UHS.tip) || t)), svg = document.createElementNS(NS, 'svg');
  const el = (n, a) => { const e = document.createElementNS(NS, n); Object.entries(a).forEach(([k, v]) => e.setAttribute(k, v)); return e; };
  Object.entries({ class: 'uhc', viewBox: `0 0 ${W} ${H + 16}`, role: 'group', 'aria-label': 'Tokens per day, last 14 days' }).forEach(([k, v]) => svg.setAttribute(k, v));
  S.forEach((x, i) => {
    const g = el('g', { class: 'ub' + (x.day === today ? ' today' : ''), tabindex: '0', role: 'img', 'aria-label': say(x), 'data-f': 'uday:' + x.day }), hh = x.tok ? Math.max(2, x.tok / mx * H) : 0;
    g.append(el('rect', { class: 'hit', x: i * bw + 1, y: 0, width: bw - 2, height: H, rx: 2 }), hh ? el('rect', { class: 'b', x: i * bw + 3, y: H - hh, width: bw - 6, height: hh, rx: 2 }) : el('rect', { class: x.none === 'before' ? 'z nr' : 'z', x: i * bw + 3, y: H - 1, width: bw - 6, height: 1 }));
    const show = () => { UHS.tip = x.day; tip.textContent = say(x); }, back = () => { UHS.tip = null; tip.textContent = say(t); };
    g.addEventListener('mouseenter', show); g.addEventListener('focus', show); g.addEventListener('mouseleave', back); g.addEventListener('blur', back); svg.append(g);
  });
  const lab = (x, text, anchor) => { const e = el('text', { x, y: H + 13, 'text-anchor': anchor }); e.textContent = text; return e; }; svg.append(lab(0, dayName(S[0].day), 'start'), lab(W, 'Today', 'end'));
  const shares = B.useShares(D, today, UHS.n), rng = [[1, 'Today'], [7, '7 days'], [30, '30 days']];
  return [h('h3', {}, 'Last 14 days'), svg, tip,
    h('table', { class: 'sr' }, h('caption', {}, 'Tokens per day, last 14 days'), h('thead', {}, h('tr', {}, ...['Day', 'Tokens', 'Cost', 'Turns'].map(x => h('th', { scope: 'col' }, x)))),
      h('tbody', {}, ...S.map(x => h('tr', {}, h('th', { scope: 'row' }, x.day === today ? 'Today' : dayName(x.day)), ...(x.none === 'before' ? [h('td', { colspan: '3' }, 'not recorded')] : [h('td', {}, fmtU(x.tok)), h('td', {}, fmtU(x.cost, true)), h('td', {}, String(x.turns))]))))),
    h('p', { class: 'uav' }, av ? `Today ${fmtU(t.tok)} tokens against your 7-day average of ${fmtU(av.tok)}${av.days < 7 ? ` (over the ${av.days} day${av.days > 1 ? 's' : ''} recorded)` : ''}.` : `Today ${fmtU(t.tok)} tokens. No 7-day average yet: the history starts today.`),
    h('div', { class: 'urng', role: 'group', 'aria-label': 'Share by card for' }, ...rng.map(([n, l]) => h('button', { type: 'button', class: 'b-sec sm', 'aria-pressed': String(UHS.n === n), 'data-f': 'urng:' + n, onclick: () => { UHS.n = n; usePop(true); } }, l))),
    shares.length ? h('ul', { class: 'ush', 'aria-label': 'Share of tokens by card' }, ...shares.map(o => h('li', {}, h('span', { class: 'un' }, nm(o.id)),
      h('span', { class: 'bar', 'aria-hidden': 'true' }, h('i', { style: `width:${(o.share * 100).toFixed(1)}%;background:${tone(o.id)}` })), h('span', { class: 'uv' }, `${Math.round(o.share * 100)}% · ${fmtU(o.tok)} · ${fmtU(o.cost, true)}`))))
      : h('p', { class: 'sl muted' }, UHS.n === 1 ? 'No turns today.' : `No turns in the last ${UHS.n} days.`)];
}

/* ---- board ---- */
const svgPath = (d, sw, cls) => { const e = document.createElementNS(NS, 'path'); e.setAttribute('d', d); e.setAttribute('stroke-width', sw); e.setAttribute('stroke-linejoin', 'round'); if (cls) e.setAttribute('class', cls); return e; };
function drawLines(L) {
  const P = L.pos, out = [];
  for (const [c, p] of Object.entries(b.parent)) {
    const q = P[c], pp = P[p];
    if (p && q && pp && !q.loose && !pp.loose && !q.bench && !pp.bench) { const e = svgPath(B.path(pp, q), 1.5, pulse[c] > Date.now() ? 'pulse' : ''); e.dataset.c = c; out.push(e); }
  }
  // Leads channel: a lane behind the lowest lead row; upper leads and the Boss join it by dotted stubs.
  const leads = Object.keys(P).filter(id => b.cards[id] === 'lead' && !P[id].loose);
  lane.hidden = !leads.length;
  if (leads.length) {
    const lowY = Math.max(...leads.map(id => P[id].y)), low = leads.filter(id => P[id].y === lowY);
    const l = Math.min(...low.map(id => P[id].x)) - 10, r = Math.max(...low.map(id => P[id].x + P[id].w)) + 10, top = lowY - 12;
    const clamp = v => Math.min(Math.max(v, l + 8), r - 8), stub = d => out.push(svgPath(d, 2.5, 'dots'));
    lane.style.cssText = `left:${l}px;top:${top}px;width:${r - l}px;height:104px`;
    leads.filter(id => P[id].y < lowY).forEach(id => { const q = P[id], gx = q.x + q.w + 6; stub(`M${q.x + q.w} ${q.y + q.h / 2}H${gx}V${top + 10}H${clamp(gx)}`); });
    const o = P.boss;
    if (o && !o.loose && o.y + o.h < top && clamp(o.x - 16) < o.x) stub(`M${o.x} ${o.y + o.h / 2}H${clamp(o.x - 16)}V${top}`);
  }
  lineSvg.replaceChildren(...out);
}

function attempt(id) {
  const src = wire.from || wire.child;
  if (id === src) { wire = note = null; return render(); }
  if (pend.has(id)) { note = { kind: 'err', text: `${id} is only proposed. Accept or reject the proposal in its manager's chat first.` }; return render(); }
  const p = wire.from || id, c = wire.from ? id : wire.child, why = B.refuse(b, p, c), old = b.parent[c];
  if (why) { note = { kind: 'err', text: `Can't draw ${N(p)} to ${N(c)}: ${why}` }; return render(); }
  b = B.wire(b, p, c); wire = null; sel = c; found.delete(c); // a wired found card is adopted: it is saved from now on
  note = { kind: 'ok', text: old ? `Re-routed ${N(c)} to ${N(p)}. One parent per card, so the line from ${N(old)} is gone.` : `Wired ${N(c)} to ${N(p)}. Work now flows to it from there.` };
  changed();
}
const startWire = id => { wire = wire && wire.from === id ? null : { from: id }; note = wire ? { kind: 'draw', text: `Drawing a line from ${N(id)}. Click the card that should report to it.` } : null; render(); };

function card(id, q) {
  const k = b.cards[id], you = k === 'you', ag = k === 'agent', [c, tint] = dc(B.deptOf(id, k)), isSel = sel === id;
  const st = !wire ? null : id === (wire.from || wire.child) ? 'source' : (wire.from ? B.refuse(b, wire.from, id) : B.refuse(b, id, wire.child)) ? 'bad' : 'ok';
  const loose = !you && !ag && !b.parent[id], dash = ag ? id.indexOf('-') : -1, pid = b.parent[id];
  const nAg = Object.keys(b.parent).filter(x => b.parent[x] === id && b.cards[x] === 'agent').length;
  const tail = q.loose ? [pid ? `Under ${N(pid)}` : '', nAg ? `${nAg} agent${nAg > 1 ? 's' : ''} inside` : ''].filter(Boolean).join(' · ') : '';
  const border = pend.has(id) && !wire ? '1.5px dashed var(--purple)' : st === 'source' ? '2px solid var(--text)' : st === 'ok' ? '1.5px dashed var(--focus)' : isSel ? `1.5px solid ${you ? 'var(--primary-bg)' : c}` : q.bench ? '1px dashed var(--faint)' : loose ? '1.5px dashed var(--faint)' : `1px solid ${you ? 'var(--primary-bg)' : 'var(--border)'}`;
  const ss = sstate[id], run = ss && (ss.run === 'busy' ? 'Working…' : ss.queue ? `${ss.queue} queued` : ''), oldS = ss?.old, pd = pend.has(id), chg = !pd && props.some(x => x.members.some(m => m.edit && m.name === id)), lv = props.some(x => x.gone?.some(g => g.name === id));
  const drag = !ro && !wire && !isFound(id) && !pd, old = files[id]?.stale, l2 = (loose && k === 'lead') || tail || q.bench || old || run || oldS || pd || chg || lv, sv = skv(id), cs = B.chips(sv);
  const btn = h('button', {
    class: 'cardb', 'data-f': 'c:' + id, 'aria-pressed': String(isSel), title: sv.length ? skLine(sv) : null,
    style: `background:${you ? 'var(--primary-bg)' : k === 'lead' ? tint : 'var(--surface)'};color:var(--${you ? 'primary-text' : 'text'});border:${border};padding:${ag ? '8px 10px' : '9px 10px'};${you ? `min-height:${q.h}px;display:flex;align-items:center;` : ''}box-shadow:${isSel && !wire ? `0 0 0 3px color-mix(in srgb,${you ? 'var(--text) 15%' : c + ' 13.3%'},transparent),` : ''}${SH};${drag ? 'touch-action:none' : ''}`
  },
  h('span', { class: 'l1' }, !you && h('span', { class: 'dot', 'aria-hidden': 'true', style: 'background:' + c }),
    h('span', { class: 'nm' + (ag ? ' ag' : '') }, dash > 0 && h('span', { style: 'color:' + c }, id.slice(0, dash + 1)), dash > 0 ? id.slice(dash + 1) : N(id))),
  l2 && h('span', { class: 'l2' }, loose && k === 'lead' && h('span', { class: 'pill' }, 'No parent'), tail && h('span', { class: 'warn' }, tail), q.bench && h('span', { class: 'muted' }, isFound(id) ? 'Found file' : 'Unwired'), old && h('span', { class: 'warn' }, 'File out of date'), run && h('span', { class: 'live' }, run), oldS && h('span', { class: 'warn' }, 'Session runs an older file'), pd && h('span', { class: 'muted' }, 'Proposed by ' + N(pid)), chg && h('span', { class: 'warn' }, 'Change proposed'), lv && h('span', { class: 'warn' }, 'Leaving proposed')),
  sv.length > 0 && h('span', { class: 'cks', 'aria-hidden': 'true', 'data-more': cs.more }, ...cs.show.map(x => h('span', { class: 'ck' + (x.st ? ' ' + x.st : '') }, B.skillName(x.t))), cs.more > 0 && h('span', { class: 'ck n' }, '+' + cs.more)),
  sv.length > 0 && h('span', { class: 'sr' }, skLine(sv))); // the chips are cut to fit: a screen reader gets the whole list
  const w = h('div', { class: 'cp', style: `left:${q.x}px;top:${q.y}px;width:${q.w}px;opacity:${st === 'bad' ? '.42' : '1'}` }, btn,
    !ag && !pd && h('button', { class: 'port' + (wire && wire.from === id ? ' on' : ''), 'data-f': 'p:' + id, 'aria-label': 'Draw a line from ' + N(id), 'aria-pressed': String(!!wire && wire.from === id), disabled: ro, onclick: () => startWire(id) }, ico('plus', 10, 3)),
    st === 'ok' && h('span', { class: 'tag', onclick: () => btn.click() }, wire.from ? 'Wire here' : 'Report here'),
    you && !Object.hasOwn(b.cards, 'boss') && h('button', {
      class: 'b-sec addboss', 'data-f': 'addboss', disabled: ro,
      onclick: () => { b = { ...b, cards: { ...b.cards, boss: 'boss' }, parent: { ...b.parent, boss: null } }; sel = 'boss'; note = { kind: 'ok', text: 'Added a Boss. It is not connected yet: draw a line from You to it.' }; changed(); }
    }, '+ Boss'));
  dropOn(btn, id);
  // Pointer drag; under 4 px it stays a click. The click that ends a drag is swallowed, then the board re-renders.
  let d = null;
  btn.onpointerdown = e => { if (!drag || e.button) return; d = { x: e.clientX, y: e.clientY }; btn.setPointerCapture(e.pointerId); };
  btn.onpointermove = e => {
    if (!d) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) < 4) return;
    d.moved = true;
    const p = { x: Math.max(0, Math.round(q.x + dx / scale)), y: Math.max(0, Math.round(q.y + dy / scale)) };
    b.pos[id] = p; w.style.left = p.x + 'px'; w.style.top = p.y + 'px'; drawLines(lay());
  };
  btn.onpointerup = btn.onpointercancel = () => { if (d?.moved) { btn.dataset.sup = 1; ustep(); save(); setTimeout(render); } d = null; };
  btn.onclick = () => {
    if (btn.dataset.sup) return;
    if (wire) return attempt(id);
    if (pd) return openTalk(pid); // a proposed card is decided on its manager's Talk page
    note = null; selMin = false; openTalk(id, false); // one selection: the chat follows the board
  };
  return w;
}

function renderBoard() {
  const inner = $('inner'), wrap = $('wrap');
  inner.replaceChildren();
  if (!b) {
    inner.style.cssText = 'position:static';
    wrap.style.height = '';
    return inner.append(h('p', { class: 'empty' }, cur ? (note ? '' : 'Loading board…') : 'No project is switched on. Switch one on under Projects, or create a new project.'));
  }
  const L = lay(), P = L.pos, W = Math.max(L.w, 700), H = L.h + 60, A = $('area');
  const cw = A.clientWidth - 24, ch = A.clientHeight - 48; // Fit: the whole board, centred, never above 1 and never below FIT0 (past that it scrolls)
  scale = BZ.z === 'fit' ? Math.max(FIT0, Math.min(1, cw / W, ch / H)) : BZ.z;
  const top = 24 + Math.max(0, (ch - H * scale) / 2), left = 12 + Math.max(0, (cw - W * scale) / 2);
  inner.style.cssText = `width:${W}px;height:${H}px;transform:scale(${scale});left:${left}px;top:${top}px;--bs:${scale}`;
  wrap.style.height = top + H * scale + 24 + 'px'; wrap.style.width = left + W * scale + 12 + 'px';
  BZ.W = W; BZ.H = H; BZ.left = left; BZ.top = top; BZ.L = L;
  lane = h('div', { class: 'lane', 'aria-hidden': 'true' });
  lineSvg = document.createElementNS(NS, 'svg');
  lineSvg.setAttribute('class', 'lines'); lineSvg.setAttribute('width', 1); lineSvg.setAttribute('height', 1); lineSvg.setAttribute('fill', 'none'); lineSvg.setAttribute('aria-hidden', 'true');
  const skipped = Object.keys(files).filter(x => !files[x].use && !Object.hasOwn(b.cards, x));
  const kids = B.mode(b).kids, n = kids.length, box = r => `left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px`;
  inner.append(...[lane, lineSvg,
    h('div', { class: 'mode', role: 'status', style: `left:${W - 240}px` },
      h('div', { class: 'ml' }, `${n} line${n === 1 ? '' : 's'} from you`),
      h('div', { class: 'mt' }, n === 0 ? 'Nobody answers to you' : n === 1 ? `Boss mode · ${N(kids[0])}` : 'Direct mode'),
      h('p', {}, (n === 0 ? 'Draw a line from your port to a card to put it in charge.' : n === 1 ? `${N(kids[0])} commands everything. You talk only to it.` : `${kids.map(N).join(', ')} each answer to you. Remove lines until one is left to get a boss.`)
        + (Object.hasOwn(b.cards, 'boss') && !b.parent.boss ? ' The Boss card is not connected.' : '')
        + (skipped.length ? ` Not shown: ${skipped.map(n => n + '.md').join(', ')} in .claude/agents (not a usable card name).` : ''))),
    L.bench && h('section', { class: 'bench', 'aria-label': 'Bench', style: box(L.bench) }, h('div', { class: 'bh' }, h('h2', {}, 'Bench'), h('span', {}, 'Agents not wired to a lead yet.'))),
    L.strip && h('section', { class: 'strip', 'aria-label': 'Not connected', style: box(L.strip) }, h('div', { class: 'bh' }, h('h2', {}, 'Not connected'), h('span', {}, 'Draw a line from You or the Boss to connect a card.'))),
    ...Object.keys(P).map(id => card(id, P[id]))].filter(Boolean));
  // a second chip cut to a letter or two says nothing: it joins the +n (the title and the screen reader text keep every skill)
  inner.querySelectorAll('.cks').forEach(r => { const c = r.children[1]; if (c && !c.classList.contains('n') && c.clientWidth < 36) { c.remove(); (r.querySelector('.n') || r.appendChild(h('span', { class: 'ck n' }))).textContent = '+' + (+r.dataset.more + 1); } });
  drawLines(L); zoomUi();
  const w = BZ.want; // where the board was left (this project's, or before the pane was hidden): again on each render until the page is tall enough
  if (w) { A.scrollLeft = w.x; A.scrollTop = w.y; if (Math.abs(A.scrollLeft - w.x) < 2 && Math.abs(A.scrollTop - w.y) < 2) BZ.want = null; }
}
/* ---- zoom and pan. Fit (the default) shows the whole board but never below FIT0, where card text stops being readable: past that the board
   scrolls. Ctrl/Cmd+wheel and pinch zoom around the pointer, a drag on the background pans, + - 0 and the arrows work while the board has
   focus. Per project in localStorage: { z: 'fit' | scale, x, y } (scroll) ---- */
const FIT0 = .7, ZS = [.3, .4, .5, .6, .7, .8, .9, 1, 1.25, 1.5, 1.75, 2];
let BZ = { z: 'fit', x: 0, y: 0, want: null }, bzT = 0;
const bzKey = () => 'board.zoom.' + cur;
function bzLoad() { let o = null; try { o = JSON.parse(lsGet(bzKey()) || 'null'); } catch { /* unreadable: start at Fit */ } BZ = { z: o && (o.z === 'fit' || +o.z > 0) ? o.z : 'fit', x: +o?.x || 0, y: +o?.y || 0 }; BZ.want = { x: BZ.x, y: BZ.y }; }
const bzSave = () => { clearTimeout(bzT); bzT = setTimeout(() => cur && lsSet(JSON.stringify({ z: BZ.z, x: Math.round(BZ.x), y: Math.round(BZ.y) }), bzKey()), 300); };
// a new scale with the board point under (cx, cy) (area client coordinates) staying put
function zoomTo(z, cx, cy) {
  const A = $('area'), r = A.getBoundingClientRect(); cx ??= r.width / 2; cy ??= r.height / 2; BZ.want = null;
  const bx = (A.scrollLeft + cx - BZ.left) / scale, by = (A.scrollTop + cy - BZ.top) / scale;
  BZ.z = z === 'fit' ? 'fit' : Math.max(ZS[0], Math.min(ZS[ZS.length - 1], z)); renderBoard();
  if (z !== 'fit') { A.scrollLeft = bx * scale + BZ.left - cx; A.scrollTop = by * scale + BZ.top - cy; }
  BZ.x = A.scrollLeft; BZ.y = A.scrollTop; zoomUi(); bzSave();
}
const zoomStep = (d, cx, cy) => zoomTo(d > 0 ? ZS.find(v => v > scale + .001) ?? ZS[ZS.length - 1] : [...ZS].reverse().find(v => v < scale - .001) ?? ZS[0], cx, cy);
function zoomUi() {
  const A = $('area'); if (!b) { $('zc').hidden = true; $('mm').hidden = true; return; }
  $('zc').hidden = false; $('zpct').textContent = Math.round(scale * 100) + '%'; $('zfit').setAttribute('aria-pressed', String(BZ.z === 'fit'));
  $('zout').disabled = scale <= ZS[0] + .001; $('zin').disabled = scale >= ZS[ZS.length - 1] - .001;
  const over = A.scrollWidth > A.clientWidth + 2 || A.scrollHeight > A.clientHeight + 2; $('mm').hidden = !over; if (over) drawMini();
}
// the minimap: cards as department-coloured rects, the part in view as a frame you can drag (the keyboard pans with the arrows instead)
function drawMini() {
  const M = $('mm'), A = $('area'), L = BZ.L; if (!L) return;
  const k = Math.min(160 / BZ.W, 110 / BZ.H), svg = document.createElementNS(NS, 'svg'), rect = (x, y, w, h0, a) => { const e = document.createElementNS(NS, 'rect'); Object.entries({ x, y, width: w, height: h0, ...a }).forEach(([n, v]) => e.setAttribute(n, v)); return e; };
  svg.setAttribute('width', Math.ceil(BZ.W * k)); svg.setAttribute('height', Math.ceil(BZ.H * k));
  for (const [id, q] of Object.entries(L.pos)) svg.append(rect(q.x * k, q.y * k, Math.max(2, q.w * k), Math.max(2, q.h * k), { rx: 1.5, fill: b.cards[id] === 'you' ? 'var(--primary)' : dc(B.deptOf(id, b.cards[id]))[0], opacity: .8 }));
  svg.append(rect(0, 0, 0, 0, { class: 'mmv' })); M.replaceChildren(svg); M.dataset.k = k; miniView();
}
const miniView = () => { const v = $('mm').querySelector('.mmv'), A = $('area'), k = +$('mm').dataset.k; if (!v) return; // on scroll: only the frame moves
  [['x', (A.scrollLeft - BZ.left) / scale * k], ['y', (A.scrollTop - BZ.top) / scale * k], ['width', A.clientWidth / scale * k], ['height', A.clientHeight / scale * k]].forEach(([n, x]) => v.setAttribute(n, x)); };
function miniGo(e) { const M = $('mm'), r = M.querySelector('svg').getBoundingClientRect(), k = +M.dataset.k, A = $('area');
  A.scrollLeft = (e.clientX - r.left) / k * scale + BZ.left - A.clientWidth / 2; A.scrollTop = (e.clientY - r.top) / k * scale + BZ.top - A.clientHeight / 2; }
$('mm').onpointerdown = e => { $('mm').setPointerCapture(e.pointerId); miniGo(e); $('mm').onpointermove = miniGo; };
$('mm').onpointerup = $('mm').onpointercancel = () => { $('mm').onpointermove = null; };
$('zin').onclick = () => zoomStep(1); $('zout').onclick = () => zoomStep(-1); $('zpct').onclick = () => zoomTo(1); $('zfit').onclick = () => zoomTo('fit');
$('area').addEventListener('scroll', () => { const A = $('area'); if (A.clientWidth && !BZ.want) { BZ.x = A.scrollLeft; BZ.y = A.scrollTop; bzSave(); } if (!$('mm').hidden) miniView(); }, { passive: true }); // a restore's clamped scroll is not where You left it
for (const ev of ['wheel', 'pointerdown', 'keydown']) $('area').addEventListener(ev, () => { BZ.want = null; }, { passive: true }); // You move it: stop restoring
$('area').addEventListener('wheel', e => { if (!b || !(e.ctrlKey || e.metaKey)) return; e.preventDefault(); const r = $('area').getBoundingClientRect(); zoomTo(scale * Math.exp(-e.deltaY * .0025), e.clientX - r.left, e.clientY - r.top); }, { passive: false }); // trackpad pinch comes as Ctrl+wheel
// a drag on the background pans; two fingers pinch. A card, a port, a tag or the note are not background: their own drags and clicks stay theirs
const bgOf = t => !t.closest('.cp, .tag, #note, button, a, input, select, textarea');
const pts = new Map(); let pan = null;
$('area').addEventListener('pointerdown', e => {
  if (!b || e.button || !bgOf(e.target)) return;
  pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); $('area').setPointerCapture(e.pointerId);
  const A = $('area'); pan = pts.size === 1 ? { x: e.clientX, y: e.clientY, sl: A.scrollLeft, st: A.scrollTop } : null;
  if (pts.size === 2) { const [a, c] = [...pts.values()]; pan = { pinch: Math.hypot(a.x - c.x, a.y - c.y), s0: scale }; }
});
$('area').addEventListener('pointermove', e => {
  if (!pts.has(e.pointerId) || !pan) return; pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); const A = $('area');
  if (pan.pinch) { const [a, c] = [...pts.values()], r = A.getBoundingClientRect(); zoomTo(pan.s0 * Math.hypot(a.x - c.x, a.y - c.y) / pan.pinch, (a.x + c.x) / 2 - r.left, (a.y + c.y) / 2 - r.top); return; }
  A.scrollLeft = pan.sl - (e.clientX - pan.x); A.scrollTop = pan.st - (e.clientY - pan.y); A.classList.add('panning');
});
const panEnd = e => { pts.delete(e.pointerId); if (!pts.size) { pan = null; $('area').classList.remove('panning'); } };
$('area').addEventListener('pointerup', panEnd); $('area').addEventListener('pointercancel', panEnd);
$('area').addEventListener('keydown', e => {
  if (!b || e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
  const A = $('area'), mv = { ArrowLeft: [-60, 0], ArrowRight: [60, 0], ArrowUp: [0, -60], ArrowDown: [0, 60] }[e.key];
  if (mv) { e.preventDefault(); A.scrollLeft += mv[0]; A.scrollTop += mv[1]; }
  else if (e.key === '+' || e.key === '=') { e.preventDefault(); zoomStep(1); } else if (e.key === '-' || e.key === '_') { e.preventDefault(); zoomStep(-1); } else if (e.key === '0') { e.preventDefault(); zoomTo(1); }
});

/* ---- talk on the board: a dot travels the line a message took (parent to child forward, child to parent back; You and a card on the line
   between them). No line between the two (an agent and the Boss, two leads): both cards glow; a tool call: its card glows.
   prefers-reduced-motion: glows only. Used by Replay and, while the Board shows, for each new message (Legend switch) ---- */
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const cpOf = id => $('inner')?.querySelector(`.cardb[data-f="${CSS.escape('c:' + id)}"]`)?.parentNode;
function glow(ids, ms = 900) { ids.forEach(id => { const c = cpOf(id); if (!c) return; c.classList.add('rph'); setTimeout(() => c.classList.remove('rph'), ms); }); }
function packet(i, ms = 800) {
  if (!b || pane !== 'board' || !lineSvg || !lineSvg.isConnected) return;
  const a = i.from === 'board' ? null : i.from, z = i.to || null, known = x => x && Object.hasOwn(b.cards, x);
  if (i.kind === 'tool' || !known(a) || !known(z)) return glow([a, z].filter(known));
  const c = b.parent[a] === z ? a : b.parent[z] === a ? z : null, line = c && lineSvg.querySelector(`path[data-c="${CSS.escape(c)}"]`);
  if (!line || still()) return glow([a, z]);
  const back = c === a, len = line.getTotalLength(), dot = document.createElementNS(NS, 'circle'), t0 = performance.now();
  dot.setAttribute('r', 5); dot.setAttribute('class', 'pk'); dot.setAttribute('fill', tone(a)); lineSvg.append(dot);
  const step = t => { const k = Math.min(1, (t - t0) / ms), p = line.getPointAtLength(len * (back ? 1 - k : k)); dot.setAttribute('cx', p.x); dot.setAttribute('cy', p.y); if (k < 1 && dot.isConnected) requestAnimationFrame(step); else dot.remove(); };
  requestAnimationFrame(step); glow([z], ms + 300);
}
let liveP = lsGet('board.live') !== '0'; // the Legend's switch
const livePackets = items => { if (!liveP || RPL.on || pane !== 'board') return; items.filter(i => (!i.kind || i.kind === 'tool' || i.kind === 'work') && Date.now() - i.t < 15000).slice(-6).forEach((i, k) => setTimeout(() => packet(i), k * 250)); };
$('livesw').setAttribute('aria-checked', String(liveP));
$('livesw').onclick = () => { liveP = !liveP; lsSet(liveP ? '1' : '0', 'board.live'); $('livesw').setAttribute('aria-checked', String(liveP)); };
/* ---- Replay: the talk this page has loaded (the feed, up to 500 items) played on the Board pane, which shares the one pane slot with
   Activity: so Replay moves to the Board and puts its bar on top. It only animates: nothing is sent, nothing on the board changes ---- */
const RPL = { on: false, items: [], i: -1, speed: 1, play: false, t: 0 };
function rpEnter() { RPL.items = fitems.filter(i => i.kind !== 'tool' || i.from !== 'board'); if (!RPL.items.length) return; Object.assign(RPL, { on: true, i: -1, play: false }); setPane('board'); rpUi(); $('rpplay').focus(); }
function rpExit() { clearTimeout(RPL.t); Object.assign(RPL, { on: false, play: false, i: -1 }); lineSvg?.querySelectorAll('.pk').forEach(x => x.remove()); document.querySelectorAll('.cp.rph').forEach(x => x.classList.remove('rph')); setPane('act'); $('rpgo').focus(); }
function rpGo(i, anim = true) { RPL.i = Math.max(-1, Math.min(RPL.items.length - 1, i)); const it = RPL.items[RPL.i]; if (it && anim) packet(it, Math.max(250, 900 / RPL.speed)); rpUi(); }
function rpTick() { if (!RPL.play) return; if (RPL.i >= RPL.items.length - 1) { RPL.play = false; return rpUi(); } rpGo(RPL.i + 1); RPL.t = setTimeout(rpTick, 1400 / RPL.speed); }
function rpUi() {
  $('rpb').hidden = !RPL.on || pane !== 'board'; if (!RPL.on) return;
  const l = RPL.items, it = l[RPL.i], t0 = l[0].t, t1 = l[l.length - 1].t, tm = t => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  $('rpt').min = t0; $('rpt').max = Math.max(t1, t0 + 1); $('rpt').value = it ? it.t : t0; $('rpt').setAttribute('aria-valuetext', it ? `${tm(it.t)}, item ${RPL.i + 1} of ${l.length}` : 'Start');
  $('rppos').textContent = `${RPL.i + 1} of ${l.length}${it ? ' · ' + tm(it.t) : ''}`;
  $('rpplay').textContent = RPL.play ? 'Pause' : 'Play'; $('rpplay').setAttribute('aria-pressed', String(RPL.play));
  $('rpprev').disabled = RPL.i < 0; $('rpnext').disabled = RPL.i >= l.length - 1;
  $('rpnow').replaceChildren(...(it ? [h('b', {}, `${who(it.board ? 'board' : it.from)}${it.to ? ' → ' + who(it.to) : ''}: `), (it.work?.title ? 'shows ' + it.work.title : it.dec ? 'decided alone: ' + it.dec.what : it.text).slice(0, 300)] : ['Press Play, or step forward.']));
}
$('rpgo').onclick = rpEnter; $('rpx').onclick = rpExit;
$('rpplay').onclick = () => { RPL.play = !RPL.play; if (RPL.play) { if (RPL.i >= RPL.items.length - 1) RPL.i = -1; rpTick(); } else clearTimeout(RPL.t); rpUi(); };
$('rpprev').onclick = () => { RPL.play = false; clearTimeout(RPL.t); rpGo(RPL.i - 1); }; $('rpnext').onclick = () => { RPL.play = false; clearTimeout(RPL.t); rpGo(RPL.i + 1); };
$('rpt').oninput = e => { const v = +e.target.value; let k = -1; RPL.items.forEach((x, j) => { if (x.t <= v) k = j; }); if (k !== RPL.i) rpGo(k); };
$('rpspd').onclick = e => { const x = e.target.closest('[role=radio]'); if (!x) return; RPL.speed = +x.dataset.v; $('rpspd').querySelectorAll('[role=radio]').forEach(y => y.setAttribute('aria-checked', String(y === x))); if (RPL.play) { clearTimeout(RPL.t); RPL.t = setTimeout(rpTick, 1400 / RPL.speed); } };
$('rpspd').onkeydown = e => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!d) return; const rs = [...$('rpspd').querySelectorAll('[role=radio]')], i = (rs.indexOf(e.target) + d + rs.length) % rs.length; rs[i].focus(); rs[i].click(); };

function renderNote() {
  const e = $('note');
  e.replaceChildren();
  // a change on the board left a file out of date: its review is one click away here, not on the card (notes F13)
  const st = note?.kind === 'ok' && !wire && !ro && b && Object.keys(b.cards).find(id => files[id]?.stale && files[id].fields && b.parent[id]);
  if (note) e.append(h('div', { class: 'note n-' + note.kind },
    h('span', { class: 'nt' }, ico(note.kind, 15), h('span', {}, note.text)),
    st && h('button', { class: 'b-sec sm', 'data-f': 'note:file', onclick: async () => { await openFile(st); $('fdform').requestSubmit(); } }, `Review and write ${st}.md…`),
    wire ? h('button', { class: 'b-sec sm', 'data-f': 'cancel', onclick: () => { wire = note = null; render(); } }, 'Cancel')
      : h('button', { class: 'b-ghost x', 'aria-label': 'Dismiss message', onclick: () => { note = null; renderNote(); } }, ico('x', 12))));
}

/* ---- feed + selection panel ---- */
const who = id => id === 'you' ? 'You' : id === 'board' ? 'Board' : b && Object.hasOwn(b.cards, id) ? N(id) : id;
const repHere = id => !!b && (id === 'boss' || !Object.hasOwn(b.cards, 'boss') && runs(id)); // a run report (board → You) shows in the Boss's chat and Activity: the Boss runs the team
const shows = i => !sel || i.from === sel || i.to === sel || i.kind === 'report' && repHere(sel);
const qs = {}; // feed item n -> { i: the card shown, p: { question id: picked answer }, o: { id: Other text }, oth: { id: Other picked } }; survives a redraw
// A chip adds its line to what is in the box (once); the cards' answers replace the box, so a second click never sends two answer sets
const fillBox = (t, replace, T = $('ttext')) => { if (T.disabled) return; const v = T.value.trimEnd(); T.value = replace || !v ? t : v.split('\n').includes(t) ? v : v + '\n' + t; t = T.value; T.focus(); T.setSelectionRange(t.length, t.length); if (colAt(T).text === T) draftKeep(colAt(T)); };
// A manager's questions as cards, one at a time, like Desktop's question dialog: detail, answers with descriptions (the recommended one
// picked at first), Other with a text box, Back and Next. The last card fills the message box with every answer; nothing is sent
function qcard(n, o, T) { // T: the message box its answers go into (the column it shows in)
  const s = qs[n] ||= { i: 0, p: Object.fromEntries(o.qs.map(q => [q.id, (q.a.find(a => a.rec) || q.a[0]).t])), o: {}, oth: {} }, box = h('div', { class: 'qcard' });
  const val = q => s.oth[q.id] && s.o[q.id]?.trim() ? s.o[q.id].trim() : s.p[q.id];
  const draw = focus => {
    const q = o.qs[s.i], last = s.i === o.qs.length - 1;
    const mark = () => box.querySelectorAll('.qopt').forEach(x => x.setAttribute('aria-checked', String(x.dataset.a === (s.oth[q.id] ? '\0other' : s.p[q.id]))));
    const other = h('input', { type: 'text', class: 'qother', placeholder: 'Your own answer', 'aria-label': 'Other answer', value: s.o[q.id] || '',
      oninput: e => { s.o[q.id] = e.target.value; s.oth[q.id] = !!e.target.value.trim(); mark(); } }); // no redraw: typing keeps its focus
    box.replaceChildren(...[ // filter: replaceChildren writes a null as the text "null"
      h('div', { class: 'qh' }, h('span', { class: 'chip' }, q.id), h('span', { class: 'muted' }, `${s.i + 1} of ${o.qs.length}`)),
      h('p', { class: 'qq' }, q.q), q.d ? h('p', { class: 'sl muted' }, q.d) : null,
      h('div', { role: 'radiogroup', 'aria-label': q.q, class: 'qlist' },
        ...q.a.map(a => h('button', { type: 'button', class: 'qopt', role: 'radio', 'data-a': a.t, onclick: () => { s.p[q.id] = a.t; s.oth[q.id] = false; mark(); } },
          h('b', {}, a.t, a.rec ? h('span', { class: 'muted', style: 'font-weight:400' }, ' · recommended') : null), a.d ? h('span', { class: 'sl muted' }, a.d) : null)),
        h('div', { class: 'qopt', role: 'radio', 'data-a': '\0other', tabindex: '-1', onclick: () => { s.oth[q.id] = true; mark(); other.focus(); } }, h('b', {}, 'Other'), other)),
      h('div', { class: 'acts' },
        h('button', { type: 'button', class: 'b-ghost sm', disabled: !s.i, onclick: () => { s.i--; draw(true); } }, 'Back'),
        last ? h('button', { type: 'button', class: 'b-pri sm', onclick: () => fillBox(o.qs.map(x => `${x.id} (${x.q}): ${val(x)}`).join('\n'), true, T) }, 'Use these answers')
          : h('button', { type: 'button', class: 'b-pri sm', onclick: () => { s.i++; draw(true); } }, 'Next'))].filter(Boolean));
    mark(); if (focus) box.querySelector('.qopt[aria-checked=true]')?.focus();
  };
  draw(); return box;
}
// A manager's reply to You may end with an options block (L.OPTIONS_RULE): the feed and the chat hide it; the Talk page shows its questions and next steps (renderAsk)
// Who is talking, by colour: You green, the Boss blue, a lead and its agents the colour of their department on the board, the board grey
const tone = id => id === 'you' ? 'var(--green)' : id === 'boss' ? 'var(--focus)' : b && Object.hasOwn(b.cards, id) ? dc(B.deptOf(id, b.cards[id]))[0] : 'var(--muted)';
const mdc = new WeakMap(); // parsed text by feed item, so a redraw does not parse 500 items again
// md's full set (B.md(text, true)): tables scroll sideways in their own box, links open in a new tab (http and https only: md leaves any other
// scheme as text), a code block has Copy and folds past CB_MAX lines, a task item shows a box that is drawn, not a control
function mdView(i, text) {
  if (!mdc.has(i)) mdc.set(i, B.md(text, true));
  const run = inl => inl.map(p => p.code ? h('code', {}, p.t) : (x => p.b ? h('b', {}, x) : x)((x => p.i ? h('em', {}, x) : x)(p.href ? h('a', { href: p.href, target: '_blank', rel: 'noopener noreferrer' }, p.t) : p.t)));
  const al = (x, j) => x.align[j] ? 'text-align:' + x.align[j] : '';
  const blocks = (bs, k) => bs.map((x, j) => x.k === 'h' ? h('h4', {}, ...run(x.inl)) : x.k === 'p' ? h('p', {}, ...run(x.inl)) : x.k === 'hr' ? h('hr', {}) : x.k === 'code' ? codeBlock(x, k + j)
    : x.k === 'q' ? h('blockquote', {}, ...blocks(x.blocks, k + j + '.'))
    : x.k === 'table' ? h('div', { class: 'mdt', role: 'region', 'aria-label': 'Table', tabindex: '0' }, h('table', {}, h('thead', {}, h('tr', {}, ...x.head.map((c, n) => h('th', { scope: 'col', style: al(x, n) }, ...run(c))))),
      h('tbody', {}, ...x.rows.map(r => h('tr', {}, ...r.map((c, n) => h('td', { style: al(x, n) }, ...run(c))))))))
    : h(x.k, {}, ...x.items.map(i => h('li', { class: i.task != null ? 'task' : null, style: i.lv ? `margin-left:${i.lv * 1.2}em` : '' },
      i.task != null && h('span', { class: 'tkb' + (i.task ? ' on' : ''), role: 'img', 'aria-label': i.task ? 'Done' : 'Not done' }), ...run(i.inl)))));
  return blocks(mdc.get(i), cur + ':' + i.n + ':');
}
const topen = new Set(); // quiet chat lines You opened
function li(i, talk) {
  if (i.kind === 'tool') return h('li', { class: 'fi k-tool', 'data-n': i.n }, `${who(i.from)} · ${i.text}`);
  if (i.kind === 'work' && i.work || i.kind === 'dec' && i.dec || i.kind === 'report' && i.report) return wli(i, talk);
  const o = i.to === 'you' && i.from !== 'board' ? B.options(i.text) : null, cls = (i.kind ? ' k-' + i.kind : '') + (fq.has(i.n) ? ' q' : ''), t = new Date(i.t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const by = i.board ? 'board' : i.from, text = o ? o.text : i.text, col = `--tone:${tone(by)}`; // board: You acted, but the board wrote it (Accept, Reject)
  // the chat shows talk between You and the card it talks with in full; everything else (board notes, asks, proposals, the card's talk
  // with its Boss and agents) as one quiet line, a long one cut to two lines that You can open (user, 2026-11-19: the chat was cluttered)
  const c = talk && chatOf(talk.id ?? tk), loud = talk && !i.kind && (by === 'you' && i.to === c || by === c && i.to === 'you');
  if (talk && !loud) {
    const ok = cur + ':' + i.n, long = text.length > 160 || text.split('\n').length > 2, open = topen.has(ok), row =h('li', { class: 'fi tq' + cls + (open ? ' open' : ''), 'data-n': i.n, 'data-pid': i.pid, style: col },
      h('time', {}, t), h('div', { class: 'qt' + (long && !open ? ' cut' : '') }, h('b', {}, who(by)), i.to ? ` → ${who(i.to)}: ` : ': ', ...(open ? mdView(i, text) : [text])),
      long && h('button', { type: 'button', class: 'b-ghost tmore', 'aria-expanded': String(open), onclick: () => { if (open) topen.delete(ok); else topen.add(ok); const nr = rowMark(li(i, talk), i, talk); row.replaceWith(nr); nr.querySelector('.tmore').focus(); } }, open ? 'Less' : 'More'));
    return row;
  }
  return h('li', { class: 'fi' + cls + (talk && by === 'you' ? ' you' : ''), 'data-n': i.n, 'data-pid': i.pid, style: col },
    h('div', { class: 'fh' }, h('b', {}, who(by)), i.to && h('span', { class: 'muted' }, '→ ' + who(i.to)), i.sched && h('span', { class: 'muted' }, 'Scheduled'), h('span', { class: 'qc' }, 'queued'), h('time', {}, t)),
    h('div', { class: 'ft' }, ...mdView(i, text)), talk && msgActs(text));
}
// The replies to You since You last wrote: the newest one with questions goes to Needs you (a later plain reply must not hide them),
// the newest one's next steps go above the message box
function talkOpts(id = tk) {
  const show = fitems.filter(i => talkShows(i, id)); let q = null, c = null;
  for (let j = show.length - 1; j >= 0 && !q; j--) {
    const i = show[j];
    if (i.from === 'you' && !i.board) break; // an Accept or Reject notice is not You answering
    if (i.kind || i.to !== 'you' || i.from === 'board') continue;
    const o = B.options(i.text);
    if (!c && o.next.length) c = { n: i.n, o }; // the turn's steps, also when a short line after a later tool call ends the turn (live run 2026-11-30)
    if (o.qs.length) q = { n: i.n, o };
  }
  return { q, c: c?.o.next.length ? c : null };
}
// A chat column: its card and its elements. C1 is the page's own chat; Split adds a second (SP.c) built from the same parts, rendered by the
// same functions with the column passed in. qk/ck: the replies renderAsk drew there (drawing a card again would wipe an Other answer being typed)
const C1 = { main: true, get id() { return tk; }, msgs: $('tmsgs'), scroll: $('tscroll'), q: $('tq'), chips: $('tchips'), perm: $('tperm'), prop: $('tprop'), perr: $('tperr'), label: $('tlabel'), text: $('ttext'), go: $('tgo'), err: $('terr'), qk: null, ck: null };
const SP = { c: null }; // the second column, while it shows
const splitOwns = chat => !!SP.c && SP.c.shown && chatOf(SP.c.id) === chat && chat !== chatOf(tk); // its asks and proposals go to the second column
const colOf = card => splitOwns(chatOf(card)) ? SP.c : C1;
// Starter prompts: what You might say to this chat's manager when its last reply suggests nothing (user, 2026-11-30: "I want a chatbot experience with
// the boss and the leads"). They fill the box like the next steps do; never sent. An agent's card talks to its lead, about that agent
function starters(id) {
  const m = b && id && Object.hasOwn(b.cards, id) && chatOf(id); if (!m || !runs(m) || ro || pend.has(id) || id === tk && !$('gs').hidden) return []; // Get started shows: its last step drafts the first message
  const has = k => Object.keys(b.cards).some(x => b.parent[x] === m && b.cards[x] === k && !pend.has(x));
  if (b.cards[id] === 'agent') return [`What should ${N(id)} be good at? Suggest its skills`, `Is ${N(id)} earning its place?`];
  if (fitems.filter(i => i.to === m || i.from === m).at(-1)?.kind === 'err') return ['Carry on where you stopped', 'Where do things stand?']; // its turn ended with an error (a usage limit, a crash): one click picks the work up again (live run 2026-12-01)
  if (b.cards[m] === 'boss') return has('lead') ? ['What would you improve in this project?', 'Is this the right team for the work? Who would you add or let go?', 'Where does every lead stand?']
    : ['Here is what I want to build: ', 'Make me a design lead', 'Make me a coding lead', 'What team would you suggest for this project?'];
  return has('agent') ? ['Review your team: who did well, and which skills are missing?', 'Suggest skills for your team', 'What would you improve?'] : props.some(q => q.by === m) ? ['Which skills did you find for this team?', 'What would you change in your proposal?'] : ['Propose your team', 'Which skills did you find for this team?']; // a proposal waits: not "propose" again
}
function renderAsk(C = C1) {
  const { q, c } = talkOpts(C.id), st = c ? [] : starters(C.id), kq = C.id + ':' + q?.n, kc = C.id + ':' + (c ? c.n : 's:' + st.join('|'));
  if (kq !== C.qk) { C.qk = kq; C.q.replaceChildren(...(q && !(C.main && splitOwns(chatOf(C.id))) ? [qcard(q.n, q.o, C.text)] : [])); }
  if (kc !== C.ck) { C.ck = kc; C.chips.replaceChildren(...(c ? [h('span', {}, 'Reply with'), ...c.o.next.map(t => h('button', { type: 'button', class: 'b-sec', onclick: () => fillBox(t, false, C.text) }, t))]
    : st.length ? [h('span', {}, 'Try'), ...st.map(t => h('button', { type: 'button', class: 'b-sec st', 'data-f': 'st:' + t.trim(), onclick: () => fillBox(t, false, C.text) }, t.trim()))] : [])); }
  if (C.main) tabs();
}
/* ---- Timeline (brief timeline): the Activity pane's other view, from the feed this page loaded. B.timeline makes the lanes; drawn again
   only when the feed, the range, the cards at work, the width or the minute changed (never on a poll that brought nothing) ---- */
const TL = { on: lsGet('board.fv') === 'tl', r: lsGet('board.tlr') === null ? 36e5 : +lsGet('board.tlr') || 0, k: '' };
const TLR = [[15 * 60e3, 'Last 15 minutes'], [36e5, 'Last hour'], [0, 'Everything']], TLG = { you: ['Y', 'To You'], question: ['?', 'A question for You'], ask: ['!', 'Asked to use a tool'], prop: ['P', 'Proposed a team'], work: ['W', 'Showed work'], dec: ['D', 'Decided alone'], merge: ['M', 'Merged'], report: ['R', 'Run report'] };
const hm = t => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), mns = ms => ms < 60e3 ? 'under a minute' : (m => m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`)(Math.round(ms / 60e3));
function fvSet(on) { TL.on = on; lsSet(on ? 'tl' : 'list', 'board.fv'); TL.k = ''; fvUi(); }
function fvUi() {
  $('fv-list').setAttribute('aria-pressed', String(!TL.on)); $('fv-tl').setAttribute('aria-pressed', String(TL.on));
  $('list').hidden = TL.on; $('tl').hidden = !TL.on; if (TL.on) renderTL(); else $('list').scrollTop = $('list').scrollHeight;
}
$('fv-list').onclick = () => fvSet(false); $('fv-tl').onclick = () => fvSet(true); fvUi(); // the view You left it in
function renderTL() {
  const E = $('tl'); if (!TL.on || pane !== 'act' || !b) return;
  const now = Date.now(), busy = new Set(Object.keys(sstate).filter(id => sstate[id]?.run === 'busy')), W = Math.max(300, (E.clientWidth || 600) - 32 - 152);
  const k = [cur, fn, TL.r, [...busy].sort().join(), W, Math.floor(now / 60e3), Object.keys(b.cards).join()].join('|'); if (k === TL.k) return; TL.k = k;
  const f = document.activeElement?.closest?.('#tl') && document.activeElement.dataset.f, x0 = E.querySelector('.tlx'), sx = x0 && x0.scrollLeft + x0.clientWidth < x0.scrollWidth - 4 ? x0.scrollLeft : null; // kept through the redraw; at the newest end it stays there
  const T = B.timeline(fitems, b, { now, range: TL.r, busy, name: N }), span = Math.max(T.t1 - T.t0, 60e3), mins = span / 60e3;
  const px = Math.round(Math.min(20000, TL.r === 15 * 60e3 ? W : Math.max(W, mins * (TL.r ? 12 : 4)))), X = t => Math.round((t - T.t0) / span * px), cols = `grid-template-columns:152px ${px}px`;
  const step = [1, 2, 5, 10, 15, 30, 60, 120, 240, 720, 1440].find(m => m * 60e3 / span * px >= 72) || 1440, ax = [];
  for (let t = Math.ceil(T.t0 / (step * 60e3)) * step * 60e3; t <= T.t1; t += step * 60e3) ax.push(h('span', { class: 'tla', style: `left:${X(t)}px` }, hm(t)));
  const tip = (id, m) => `${N(id)} · ${hm(m.t)} · ${TLG[m.k][1]}${m.k === 'ask' ? ` (${m.open ? 'waiting' : 'waited'} ${mns(m.wait)})` : ''}${m.text ? ': ' + m.text.replace(/\s+/g, ' ').slice(0, 200) : ''}`;
  const say = t => { $('tlh').textContent = t; };
  const at = l => { const p = l.marks.map(m => X(m.t)); for (let j = 1; j < p.length; j++) p[j] = Math.max(p[j], p[j - 1] + 17); for (let j = p.length - 1, lim = px - 9; j >= 0; j--) { p[j] = Math.min(p[j], lim); lim = p[j] - 17; } return p; }; // marks of the same moment side by side, inside the track
  const lane = (l, mx = at(l)) => h('div', { class: 'tln', role: 'group', 'aria-label': l.sum, style: cols },
    h('div', { class: 'tll', title: N(l.id) }, h('i', { style: `background:${tone(l.id)}` }), h('span', {}, N(l.id))),
    h('div', { class: 'tlt' },
      ...l.spans.map(s => h('div', { class: 'tls' + (s.live ? ' live' : ''), style: `left:${Math.min(X(s.a), px - 4)}px;width:${Math.max(4, X(s.b) - Math.min(X(s.a), px - 4))}px;background:${tone(l.id)}`, title: `${N(l.id)} worked ${hm(s.a)} to ${s.live ? 'now' : hm(s.b)}`, onmouseenter: () => say(`${N(l.id)} worked ${hm(s.a)} to ${s.live ? 'now' : hm(s.b)} (${mns(s.b - s.a)}${s.n ? `, ${s.n} line${s.n === 1 ? '' : 's'} in the feed` : ''})`) })),
      ...l.ticks.map(t => h('i', { class: 'tlk', style: `left:${X(t.t)}px`, 'aria-hidden': 'true' })),
      ...l.marks.map((m, j) => h('button', { type: 'button', class: `tlm k-${m.k}${m.open ? ' open' : ''}`, style: `left:${mx[j]}px`, tabindex: j ? -1 : 0, 'data-f': 'tlm:' + m.n, 'data-lane': l.id, 'aria-label': tip(l.id, m),
        onmouseenter: () => say(tip(l.id, m)), onfocus: () => say(tip(l.id, m)), onclick: () => tlGo(l.id, m) }, TLG[m.k][0]))));
  const live = T.lanes.some(l => l.spans.some(s => s.live));
  E.replaceChildren(
    h('div', { class: 'tlr', role: 'group', 'aria-label': 'Range' }, ...TLR.map(([r, t]) => h('button', { type: 'button', class: 'b-ghost sm', 'aria-pressed': String(TL.r === r), 'data-f': 'tlr:' + r, onclick: () => { TL.r = r; lsSet(String(r), 'board.tlr'); TL.k = ''; renderTL(); E.querySelector(`[data-f="tlr:${r}"]`)?.focus(); } }, t))),
    h('p', { class: 'tlc' }, 'Each bar is a stretch of work, worked out from the talk and tool calls this page loaded (the newest 500 lines): a pause over 2 minutes starts a new one. Small lines are tool calls.'),
    h('p', { id: 'tlh', class: 'tlh', 'aria-live': 'polite' }),
    !T.lanes.length ? h('p', { class: 'sl muted' }, 'No cards on the board yet.') : h('div', { class: 'tlx' }, h('div', { class: 'tlin', style: `width:${152 + px}px` },
      h('div', { class: 'tlax', style: cols, 'aria-hidden': 'true' }, h('div', { class: 'tll' }), h('div', { class: 'tlt' }, ...ax)),
      ...T.lanes.map(l => lane(l)),
      live && h('div', { class: 'tlnow', style: `left:${152 + X(now)}px`, title: 'Now' }))),
    h('p', { class: 'tlg' }, Object.values(TLG).map(([g, t]) => `${g} ${t[0].toLowerCase() + t.slice(1)}`).join(' · ') + '. Click a mark, or Enter on it, to open that line. Arrow keys move between marks.'));
  const x = E.querySelector('.tlx'); if (x) x.scrollLeft = sx ?? x.scrollWidth; // first view: the newest end
  if (f) E.querySelector(`[data-f="${CSS.escape(f)}"]`)?.focus();
}
// A mark opens what it marks: shown work in its viewer, a run report, else its line in the card's chat (jump finds it in Activity's list otherwise)
function tlGo(id, m) {
  const it = fitems.find(i => i.n === m.n); if (!it) return;
  if (m.k === 'work' && it.work) return openWork(it.work.id);
  if (m.k === 'report' && it.report) return openReport(it.report.id);
  jump(talkCard(it), it.n);
}
// Left / Right: the lane's marks; Up / Down: the nearest mark in the lane above or below
$('tl').onkeydown = e => {
  const m = e.target.closest?.('.tlm'), mv = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[e.key]; if (!m || !mv) return;
  e.preventDefault(); const ls = [...$('tl').querySelectorAll('.tln')], li = ls.indexOf(m.closest('.tln')), ms = l => [...l.querySelectorAll('.tlm')];
  let to = null;
  if (mv[1]) to = ms(ls[li])[ms(ls[li]).indexOf(m) + mv[1]];
  else for (let j = li + mv[0]; j >= 0 && j < ls.length && !to; j += mv[0]) { const c = ms(ls[j]); if (c.length) to = c.reduce((a, x) => Math.abs(x.offsetLeft - m.offsetLeft) < Math.abs(a.offsetLeft - m.offsetLeft) ? x : a); }
  if (to) { $('tl').querySelectorAll('.tlm').forEach(x => x.tabIndex = -1); to.tabIndex = 0; to.focus(); }
};
function renderList() {
  const L = $('list'), show = fitems.filter(shows);
  lsel = sel; L.replaceChildren(...(show.length ? show.map(i => li(i)) : [h('li', { class: 'none' }, sel ? 'No talk to or from this card yet.' : 'No talk yet.')]));
  L.scrollTop = L.scrollHeight;
}
// A line pulses for a moment when talk goes along it: between a card and its parent, or a tool call by a card that has one
function pulseFor(i) {
  const c = !b ? null : i.to ? (b.parent[i.from] === i.to ? i.from : b.parent[i.to] === i.from ? i.to : null) : b.parent[i.from] ? i.from : null;
  if (!c || Date.now() - i.t > 3000) return;
  pulse[c] = Date.now() + 2500;
  lineSvg?.querySelector(`[data-c="${CSS.escape(c)}"]`)?.classList.add('pulse');
  setTimeout(() => { if (pulse[c] <= Date.now()) lineSvg?.querySelector(`[data-c="${CSS.escape(c)}"]`)?.classList.remove('pulse'); }, 2600);
}
// The feed and session states, every second. Talk alone never calls render(): a render would cut off a drag
async function feedPoll() {
  if (!cur || view === 'new') return;
  const key = cur;
  if (fkey !== key) { fkey = key; fitems = []; fn = 0; fq = new Set(); sstate = {}; sj = ''; props = []; pjs = ''; perms = []; pmj = ''; allowR = {}; broadR = {}; styleR = 'undo'; useC = {}; uj = ''; renderList(); }
  if (fbusy) return; // one poll at a time, or an older answer would look like an app restart
  fbusy = true; const { ok, d } = await api(`/api/feed?key=${encodeURIComponent(key)}&since=${fn}`); fbusy = false;
  if (!ok || key !== cur || fkey !== key) return;
  if (d.last < fn) { fkey = null; return; } // the app restarted: start the feed over
  const items = d.items.filter(i => i.n > fn);
  fn = d.last; fq = new Set(d.queued);
  const L = $('list'), end = L.scrollHeight - L.scrollTop - L.clientHeight < 40, add = items.filter(shows);
  fitems.push(...items); if (fitems.length > 500) fitems.splice(0, fitems.length - 500);
  if (add.length) { if (L.querySelector('.none')) renderList(); else { L.append(...add.map(i => li(i))); if (end) L.scrollTop = L.scrollHeight; } }
  L.querySelectorAll('.fi').forEach(e => e.classList.toggle('q', fq.has(+e.dataset.n)));
  items.forEach(pulseFor); livePackets(items); renderTL();
  gsFed(key);
  if (items.some(i => i.kind === 'work')) loadWork();
  if (items.some(i => i.kind === 'dec')) loadDec();
  if (items.some(i => i.kind === 'report') && pane === 'chg') loadReps(); // a manager showed something: the Work pane, its tab's count and Needs you follow
  const S = SP.c; if (S?.shown) { const more = items.filter(i => talkShows(i, S.id)); if (more.length) { colAdd(S, more); renderAsk(S); } S.msgs.querySelectorAll('.fi').forEach(e => e.classList.toggle('q', fq.has(+e.dataset.n))); }
  if (tok) { const T = $('tmsgs'), more = items.filter(i => talkShows(i)); if (more.length) { colAdd(C1, more); renderAsk(); } T.querySelectorAll('.fi').forEach(e => e.classList.toggle('q', fq.has(+e.dataset.n))); }
  const s = JSON.stringify(d.state), ps = JSON.stringify(d.proposals || []);
  if (ps !== pjs) { const more = pjs && props.length <= (d.proposals || []).length; pjs = ps; props = d.proposals || []; b = withPend(b); if (s === sj) render(); if (more) loadSkl(key); } // proposals come and go rarely, so a render here seldom cuts off a drag. A new proposal: the skills are read again, since its manager may just have installed one (it showed as "personal" after being copied into the project, live run 2026-11-30)
  const kj = JSON.stringify(d.skprops || []); if (kj !== skj) { skj = kj; skps = d.skprops || []; if (s === sj) render(); } // skills from GitHub waiting for You: their cards sit with the proposals
  if (s !== sj) { sj = s; sstate = d.state; render(); }
  const pm = JSON.stringify([d.perms || [], d.allow || {}, d.broad || {}, d.style]);
  if (pm !== pmj) { // never render(): permission cards come often and a render would cut off a drag; Needs you draws them below
    const rules = JSON.stringify([d.allow || {}, d.broad || {}, d.style || 'undo']) !== JSON.stringify([allowR, broadR, styleR]); pmj = pm; perms = d.perms || []; allowR = d.allow || {}; broadR = d.broad || {}; styleR = d.style || 'undo';
    if (rules) { keep(renderFeed); if (view === 'rules') keep(renderRules); }
    if (tok) { renderTalkPerms(); talkLive(); if (SP.c?.shown) { renderTalkPerms(SP.c); colLive(SP.c); } }
    keep(renderTop); // the sidebar's Waits for You
  }
  const us = JSON.stringify(d.use || {});
  if (us !== uj) { uj = us; useC = d.use || {}; keep(renderTop); keep(renderFeed); if ($('tuse')) { $('tuse').textContent = useLine(tk) || ''; $('tuse').hidden = !useLine(tk); } } // a turn ended: no render(), it would redraw Setup
  document.querySelectorAll('.fi[data-pid]').forEach(e => e.classList.toggle('done', !perms.some(q => String(q.pid) === e.dataset.pid))); // an ask You answered
  whyNow(); if (pane === 'team' && tok) hlPoll(items.length > 0); // Team health: usage and last words follow the feed
  keep(renderNeeds);
}
// A file tool's input comes as JSON with escaped text: show the path, then the text as it will be written (or old → new for an edit)
const readable = t => { let j; try { j = JSON.parse(t); } catch { return t; } return typeof j?.file_path != 'string' ? t
  : [j.file_path, j.content ?? (j.old_string != null ? `${j.old_string}\n  →\n${j.new_string}` : JSON.stringify(j, null, 1))].join('\n\n'); };
// What a call touches, in plain words (the server reads it by rules): the first line, the marks that matter, the other lines. The call itself
// stays one click away, open from the start when the board could not read all of it. No line: the call as it is (an older server)
const SHELLS = ['Bash', 'PowerShell'], pOpen = new Map(); // a call You opened or closed stays so when the cards are drawn again
// Always: the call's rule ("Always allow Bash: npm test"), or when its words give none, exactly this command. A rule for a call that deletes, writes
// outside the project, installs, sends out or cannot be undone takes a second click that says so (the server refuses it without)
const pSure = new Set();
// team: the same rule for everyone working in the session the card came from (a lead and its agents): offered when that session's card has agents
function alwaysBtn(q, f, key = cur, team = false) {
  const exact = !q.rule, rule = q.rule || q.exact; if (!rule) return null;
  const sk = key + ':' + q.pid + (team ? ':t' : ''), armed = pSure.has(sk), rules = [].concat(rule).join(' + ');
  return h('button', { class: 'b-sec sm awrap', 'data-f': f + q.pid, title: rules, onclick: () => {
    if (q.sure?.length && !armed) { pSure.add(sk); renderTalkPerms(); if (SP.c?.shown) renderTalkPerms(SP.c); nyk = null; renderNeeds(); return; }
    decide(q, true, true, key, { exact, sure: armed, team });
  } }, armed ? `Sure? Later calls like this will not ask${team ? ' anyone in the team' : ''}, and this one ${q.sure.join(' and ')}` : team ? `Always, for all of ${N(q.card)}'s team` : exact ? 'Always allow this exact command' : `Always allow ${rules}`);
}
const hasTeam = id => !!b && Object.keys(b.cards).some(c => b.parent[c] === id && b.cards[c] === 'agent');
const teamBtn = (q, f) => hasTeam(q.card) ? alwaysBtn(q, f, cur, true) : null;
const permSays = (q, f) => q.sum == null ? [h('pre', {}, readable(q.detail))] : [
  h('p', { class: 'psum' }, q.sum), q.marks?.length > 0 && h('div', { class: 'pmks', 'aria-label': 'What to look at' }, ...q.marks.map(m => h('span', { class: 'pmk' }, m))),
  q.says?.length > 1 && h('ul', { class: 'pls' }, ...q.says.slice(1).map(l => h('li', {}, l))),
  h('details', { class: 'pcmd', open: (pOpen.get(f) ?? !q.full) || undefined, ontoggle: e => pOpen.set(f, e.target.open) }, h('summary', { 'data-f': 'pc:' + f }, SHELLS.includes(q.tool) ? 'Show command' : 'Show details'), h('pre', {}, readable(q.detail)))];
function permBox(q, at) {
  const who = Object.hasOwn(b.cards, q.who) ? N(q.who) : q.who;
  return h('div', { class: 'perm', role: 'group', 'aria-label': `${who} asks to use ${q.tool}` },
    h('b', {}, `${who} asks to use ${q.tool}`), who !== N(at) && h('span', { class: 'muted' }, ` in ${N(at)}'s session`),
    ...permSays(q, q.pid),
    q.boss && h('div', { class: 'warn', style: 'margin-bottom:6px' }, 'You did not answer in 10 minutes, so the Boss decides it now. You can still answer first.'),
    h('div', { class: 'acts' },
      h('button', { class: 'b-pri sm', 'data-f': 'pa:' + q.pid, onclick: () => decide(q, true) }, 'Allow'),
      h('button', { class: 'b-sec sm', 'data-f': 'pd:' + q.pid, onclick: () => decide(q, false) }, 'Deny'),
      alwaysBtn(q, 'pw:'), teamBtn(q, 'pt:')));
}
// Cards that say the same thing (the server's grp: same asker, same kind of call on the same target, or the same words) show as one, with Allow all
// and Deny all, and Always when they share a rule; One by one splits it back into cards
const pSplit = new Set();
const permGroups = l => { const m = new Map(); for (const q of l) { const k = q.grp && !pSplit.has(q.grp) ? 'g' + q.grp : 'p' + q.pid; if (m.has(k)) m.get(k).push(q); else m.set(k, [q]); } return [...m.values()]; };
async function decideAll(qs, allow, key = cur) { for (const q of qs) await decide(q, allow, false, key); }
const sameRule = qs => !!qs[0].rule && qs.every(x => JSON.stringify(x.rule) === JSON.stringify(qs[0].rule));
function permGroup(qs, at) {
  const q = qs[0], n = qs.length, who = Object.hasOwn(b.cards, q.who) ? N(q.who) : q.who, f = 'g:' + q.pid;
  return h('div', { class: 'perm', role: 'group', 'aria-label': `${who} asks to use ${q.tool} ${n} times` },
    h('b', {}, `${who} asks to use ${q.tool} ${n} times`), who !== N(at) && h('span', { class: 'muted' }, ` in ${N(at)}'s session`),
    h('p', { class: 'psum' }, q.gt || q.sum), q.marks?.length > 0 && h('div', { class: 'pmks', 'aria-label': 'What to look at' }, ...q.marks.map(m => h('span', { class: 'pmk' }, m))),
    h('details', { class: 'pcmd', open: pOpen.get(f) || undefined, ontoggle: e => pOpen.set(f, e.target.open) }, h('summary', { 'data-f': 'pc:' + f }, `Show the ${n} ${SHELLS.includes(q.tool) ? 'commands' : 'calls'}`), ...qs.map(x => h('pre', {}, readable(x.detail)))),
    h('div', { class: 'acts' },
      h('button', { class: 'b-pri sm', 'data-f': 'pga:' + q.pid, onclick: () => decideAll(qs, true) }, `Allow all ${n}`),
      h('button', { class: 'b-sec sm', 'data-f': 'pgd:' + q.pid, onclick: () => decideAll(qs, false) }, `Deny all ${n}`),
      sameRule(qs) && alwaysBtn(q, 'pw:'), sameRule(qs) && teamBtn(q, 'pt:'), // Always on one: the server also allows the others its rule covers
      h('button', { class: 'b-ghost sm', 'data-f': 'pgo:' + q.pid, onclick: () => { pSplit.add(q.grp); renderTalkPerms(); if (SP.c?.shown) renderTalkPerms(SP.c); nyk = null; renderNeeds(); } }, 'One by one')));
}
// The Talk page shows every ask waiting for You (a lead's too: You may sit on the Boss's page) under Needs you
const renderTalkPerms = (C = C1) => { C.perm.replaceChildren(...permGroups(perms.filter(q => (colOf(q.card) === C))).map(g => g.length > 1 ? permGroup(g, g[0].card) : permBox(g[0], g[0].card))); if (C.main) tabs(); };
const asks = id => perms.some(q => q.card === id);
// Needs you on the board too (user: "now i cant see it unless i open the talk"): every ask, question and proposal waiting for You, in the
// bottom-left corner. Asks are answered here; a question or a proposal opens its Talk page. Drawn again only when what waits changes
// Other switched-on projects' items come from /api/needs (fetched while this view shows); the open project's from its own feed, which is quicker
let nyk = null, NY = [];
async function loadNY() { const { ok, d } = await api('/api/needs'); if (ok) { NY = d.items; keep(renderNeeds); } }
function renderNeeds() {
  const E = $('needs'), qs = b ? Object.keys(b.cards).filter(runs).map(id => ({ id, q: talkOpts(id).q })).filter(x => x.q) : [], pp = b ? perms : [], pr = b ? props : [], sk = b ? skps : [];
  const oth = NY.filter(i => i.key !== cur && projects.some(p => p.on && p.key === i.key));
  const wk = wkWait(); // the open project's from /api/work; other projects' come in /api/needs (kind work)
  const k = JSON.stringify([cur, pp.map(q => q.pid), qs.map(x => x.id + ':' + x.q.n), pr.map(q => q.id), sk.map(s => s.id), wk.map(i => i.id), oth]);
  const mine = pp.length + qs.length + pr.length + sk.length + wk.length, n = mine + projects.filter(p => p.on && p.key !== cur).reduce((a, p) => a + (p.needs || 0), 0);
  $('nyn').textContent = n; $('nyn').hidden = !n; document.title = n ? `(${n}) Agent Board` : 'Agent Board'; // the tab says how much waits for You, in every project
  const go = (id, el) => { view = 'talk'; openTalk(id, false); $(el).scrollIntoView({ block: 'start' }); }; // to the item, at the end of the chat
  const nm = id => B.nameOf(id, id === 'boss' ? 'boss' : 'lead'); // another project's board is not loaded; these cards are always a Boss or a lead
  notifyNew([...pp.map(q => ({ tag: `${cur}:a:${q.pid}`, title: `${Object.hasOwn(b.cards, q.who) ? N(q.who) : q.who} asks to use ${q.tool}`, body: q.sum ?? readable(q.detail).split('\n')[0], open: () => go(q.card, 'tperm') })),
    ...qs.map(({ id, q }) => ({ tag: `${cur}:q:${id}:${q.n}`, title: `${N(id)} asks you`, body: q.o.qs[0].q, open: () => go(id, 'tq') })),
    ...pr.map(q => ({ tag: `${cur}:p:${q.id}`, title: `${N(q.by)} proposes ${pcount(q) === 1 ? 'one change' : pcount(q) + ' changes'}`, body: q.note || '', open: () => go(q.by, 'tprop') })),
    ...sk.map(s => ({ tag: `${cur}:s:${s.id}`, title: `${N(s.by)} proposes the skill ${s.name}`, body: s.why, open: () => go(s.by, 'tprop') })),
    ...wk.map(i => ({ tag: `${cur}:w:${i.id}`, title: `${wkWho(i.by)} shows you ${i.title}`, body: i.note || i.files.map(f => f.path).join(', '), open: () => openWork(i.id) })),
    ...oth.map(i => ({ tag: `${i.key}:${i.kind}:${i.id ?? i.card}`, title: `${i.name}: ${nm(i.card)} ${i.kind === 'ask' ? 'asks to use a tool' : i.kind === 'question' ? 'asks you a question' : i.kind === 'work' ? 'shows you ' + i.title : i.kind === 'skill' ? 'proposes a skill' : 'proposes changes'}`, body: i.text || '', open: () => { goTo = { key: i.key, card: i.card }; wkGo = i.kind === 'work' ? i.id : null; use(i.key); } }))]);
  if (k === nyk) return;
  nyk = k;
  const fi = [...E.querySelectorAll('.ny')].indexOf(document.activeElement); // a row You answered by key goes: focus the one now in its place
  // f: a unique focus key; open: what Enter does; ask: what A / D do
  const row = (f, open, ask, title, text, ...acts) => Object.assign(h('div', { class: 'ny', tabindex: 0, 'data-f': 'nyr:' + f, 'aria-label': title }, h('b', {}, title), text && h('p', { class: 'nyt', title: text }, text), h('div', { class: 'acts' }, ...acts)), { nyOpen: open, nyAsk: ask });
  const groups = [[projects.find(p => p.key === cur)?.name, mine], ...[...new Set(oth.map(i => i.key))].map(key => [oth.find(i => i.key === key).name, oth.filter(i => i.key === key)])].filter(g => Array.isArray(g[1]) ? g[1].length : g[1] > 0);
  E.hidden = !n; $('nynone').hidden = !!n; $('nykeys').hidden = !n;
  const mineRows = () => [
    ...permGroups(pp).map(g => { const q = g[0], n = g.length, who = Object.hasOwn(b.cards, q.who) ? N(q.who) : q.who; // like cards: one row
      return n > 1 ? row(`${cur}:a:${q.pid}`, () => go(q.card, 'tperm'), a => decideAll(g, a), `${who} asks to use ${q.tool} ${n} times`, q.gt || q.sum,
        h('button', { class: 'b-pri sm', 'data-f': 'ny:a:' + q.pid, onclick: () => decideAll(g, true) }, `Allow all ${n}`),
        h('button', { class: 'b-sec sm', 'data-f': 'ny:d:' + q.pid, onclick: () => decideAll(g, false) }, `Deny all ${n}`),
        sameRule(g) && alwaysBtn(q, 'ny:w:'))
      : row(`${cur}:a:${q.pid}`, () => go(q.card, 'tperm'), a => decide(q, a), `${who} asks to use ${q.tool}`, q.sum ?? readable(q.detail),
      h('button', { class: 'b-pri sm', 'data-f': 'ny:a:' + q.pid, onclick: () => decide(q, true) }, 'Allow'),
      h('button', { class: 'b-sec sm', 'data-f': 'ny:d:' + q.pid, onclick: () => decide(q, false) }, 'Deny'),
      alwaysBtn(q, 'ny:w:'), teamBtn(q, 'ny:t:')); }),
    ...qs.map(({ id, q }) => row(`${cur}:q:${id}`, () => go(id, 'tq'), null, `${N(id)} asks you ${q.o.qs.length === 1 ? 'a question' : q.o.qs.length + ' questions'}`, q.o.qs[0].q,
      h('button', { class: 'b-pri sm', 'data-f': 'ny:q:' + id, onclick: () => go(id, 'tq') }, 'Answer'))),
    ...pr.map(q => row(`${cur}:p:${q.id}`, () => go(q.by, 'tprop'), null, `${N(q.by)} proposes ${pcount(q) === 1 ? 'one change' : pcount(q) + ' changes'}`, q.note,
      h('button', { class: 'b-pri sm', 'data-f': 'ny:p:' + q.id, onclick: () => go(q.by, 'tprop') }, 'Review'))),
    ...sk.map(s => row(`${cur}:s:${s.id}`, () => go(s.by, 'tprop'), null, `${N(s.by)} proposes the skill ${s.name}`, s.why,
      h('button', { class: 'b-pri sm', 'data-f': 'ny:s:' + s.id, onclick: () => go(s.by, 'tprop') }, 'Review'))),
    ...wk.map(i => row(`${cur}:w:${i.id}`, () => openWork(i.id), null, `${wkWho(i.by)} shows you ${i.title}${i.round > 1 ? ` (round ${i.round})` : ''}`, i.note || i.files.map(f => f.path).join(', '),
      h('button', { class: 'b-pri sm', 'data-f': 'ny:w:' + i.id, onclick: () => openWork(i.id) }, 'Look at it')))];
  const open = i => () => { goTo = { key: i.key, card: i.card }; wkGo = i.kind === 'work' ? i.id : null; use(i.key); }; // switches project; its first board load selects the card, and the chat scrolls to what waits (work: its viewer)
  const othRow = i => { const f = `${i.key}:${i.kind}:${i.id ?? i.card}`, ask = i.kind === 'ask' ? a => decide({ pid: i.id }, a, false, i.key) : null;
    return row(f, open(i), ask, i.kind === 'ask' ? `${nm(i.card)} asks to use a tool` : i.kind === 'question' ? `${nm(i.card)} asks you a question` : i.kind === 'work' ? `${nm(i.card)} shows you ${i.title}` : i.kind === 'skill' ? `${nm(i.card)} proposes a skill` : `${nm(i.card)} proposes changes`, i.kind === 'work' ? null : i.text,
      h('button', { class: 'b-pri sm', 'data-f': 'ny:o:' + f, onclick: open(i) }, i.kind === 'work' ? 'Look at it' : 'Open'),
      ask && h('button', { class: 'b-sec sm', 'data-f': 'ny:oa:' + f, onclick: () => ask(true) }, 'Allow'),
      ask && h('button', { class: 'b-sec sm', 'data-f': 'ny:od:' + f, onclick: () => ask(false) }, 'Deny'),
      ask && alwaysBtn({ pid: i.id, rule: i.rule, exact: i.exact, sure: i.sure }, 'ny:ow:' + i.key + ':', i.key)); };
  const many = groups.length > 1;
  E.replaceChildren(...(!n ? [] : groups.flatMap(([name, it], gi) => [many && h('h2', { class: 'nyg' }, name), ...(gi || !mine ? it.map(othRow) : mineRows())])).filter(Boolean));
  if (fi >= 0 && !E.contains(document.activeElement)) { const rs = E.querySelectorAll('.ny'); rs[Math.min(fi, rs.length - 1)]?.focus(); }
}
// Keys while focus is in the list (never in a text field): J / K or arrows move, Enter opens, A allows, D denies. Always allow has no key
$('needs').onkeydown = e => {
  const r = e.target.closest('.ny'); if (!r || e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
  const rows = [...$('needs').querySelectorAll('.ny')], i = rows.indexOf(r), k = e.key.toLowerCase(), mv = { j: 1, arrowdown: 1, k: -1, arrowup: -1 }[k];
  if (mv) { e.preventDefault(); rows[Math.max(0, Math.min(rows.length - 1, i + mv))].focus(); }
  else if (k === 'enter' && e.target === r) { e.preventDefault(); r.nyOpen(); }
  else if ((k === 'a' || k === 'd') && r.nyAsk) { e.preventDefault(); r.focus(); r.nyAsk(k === 'a'); }
};
/* ---- Notifications (opt in, from the sidebar foot): one per new item waiting for You, only while the page is in the background; a click
   focuses the page and opens the item. Sound is its own switch, off by default: a short tone from WebAudio. Both remembered here ---- */
const NT = { on: lsGet('board.notify') === '1', snd: lsGet('board.sound') === '1', seen: null, ac: null }; // seen: the tags already known (null until the first look)
const ntCan = () => typeof Notification !== 'undefined';
function notifyNew(items) {
  if (!b) return; // the open project's items come with its board: before that a list would look all new
  const first = !NT.seen; NT.seen ||= new Set();
  const fresh = items.filter(i => !NT.seen.has(i.tag)); fresh.forEach(i => NT.seen.add(i.tag));
  if (first || !fresh.length || (!document.hidden && document.hasFocus())) return; // already in front of You
  if (NT.on && ntCan() && Notification.permission === 'granted') for (const i of fresh) {
    const n = new Notification(i.title, { body: i.body.slice(0, 180), tag: i.tag });
    n.onclick = () => { focus(); n.close(); i.open(); };
  }
  if (NT.snd) beep();
}
function beep() { // a soft two-note chime; the context is made on a click (browsers start it suspended otherwise)
  const a = NT.ac; if (!a) return; a.resume?.();
  [[660, 0], [880, .12]].forEach(([f, t]) => { const o = a.createOscillator(), g = a.createGain(), t0 = a.currentTime + t; o.frequency.value = f; g.gain.setValueAtTime(.0001, t0); g.gain.exponentialRampToValueAtTime(.12, t0 + .02); g.gain.exponentialRampToValueAtTime(.0001, t0 + .25); o.connect(g).connect(a.destination); o.start(t0); o.stop(t0 + .3); });
}
const ntAudio = () => { if (!NT.ac && (window.AudioContext || window.webkitAudioContext)) NT.ac = new (window.AudioContext || window.webkitAudioContext)(); };
function ntUi() {
  const p = ntCan() ? Notification.permission : 'none';
  $('notsw').setAttribute('aria-checked', String(NT.on && p === 'granted')); $('sndsw').setAttribute('aria-checked', String(NT.snd)); $('notsw').disabled = p === 'none';
  $('notblk').hidden = !(p === 'denied' || p === 'none'); $('notblk').textContent = p === 'none' ? 'This browser has no notifications.' : 'Blocked by the browser. To allow them: open the site settings from the icon left of the address, set Notifications to Allow, then switch this on again.';
  $('notst').textContent = NT.on && p === 'granted' ? 'On' : p === 'denied' && NT.want ? 'Blocked' : '';
}
$('notb').onclick = () => { const o = $('notpop').hidden; $('notpop').hidden = !o; $('notb').setAttribute('aria-expanded', String(o)); if (o) { ntUi(); $('notsw').focus(); } };
document.addEventListener('click', e => { if (!$('notpop').hidden && !e.target.closest('.notw')) { $('notpop').hidden = true; $('notb').setAttribute('aria-expanded', 'false'); } });
$('notpop').onkeydown = e => { if (e.key === 'Escape') { e.stopPropagation(); $('notpop').hidden = true; $('notb').setAttribute('aria-expanded', 'false'); $('notb').focus(); } };
$('notsw').onclick = async () => { // asks the browser only here, on a click, never on load
  if (!ntCan()) return ntUi();
  if (NT.on && Notification.permission === 'granted') { NT.on = false; } else { NT.want = true; const p = Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission; NT.on = p === 'granted'; }
  lsSet(NT.on ? '1' : '0', 'board.notify'); ntUi();
};
$('sndsw').onclick = () => { NT.snd = !NT.snd; lsSet(NT.snd ? '1' : '0', 'board.sound'); if (NT.snd) { ntAudio(); beep(); } ntUi(); }; // a tone now, so You know what it sounds like
addEventListener('pointerdown', () => { if (NT.snd) ntAudio(); }, { once: true }); // remembered on: the context needs a gesture first
ntUi();
async function decide(q, allow, always = false, key = cur, o = {}) {
  const { ok, d } = await api('/api/perm/decide', { key, pid: q.pid, allow, always, ...(always && { exact: !!o.exact, sure: !!o.sure, team: !!o.team }) });
  if (!ok) { note = { kind: 'err', text: d.error || 'The board did not answer.' }; renderNote(); }
  if (key === cur) feedPoll(); else loadNY();
}
// The Rules view: every saved Always rule per card, with Forget; the server marks the broad ones, the page only says why
const WHY = [[/^(Bash|PowerShell)$/, 'Allows every command in this shell, without asking.'], [/^\w+ exactly: /, 'Allows this exact command again without asking, and it deletes, moves or runs other things.'],
  [/: (rm|rmdir|del|erase|rd|unlink|remove-item|mv|move|move-item|git rm)\b/i, 'Allows deleting or moving files, without asking.'], [/: (source|\.) /, 'Runs a settings script, which can run any command.'], [/: npm (run|exec)\b/, 'Allows every npm script, and a script can run any command.'],
  [/: (pnpm|yarn)\b/, 'Allows every script of this package manager, and a script can run any command.'], [/: npx\b/, 'Allows running any npm package, also one it downloads first.'],
  [/: (node|python3?|py)\b/, 'Allows running any script with this interpreter.'], [/: find\b/, 'find can also delete files and run other commands.'], [/: git\b/, 'Allows rewriting or pushing git history.']];
const why = rl => WHY.find(([re]) => re.test(rl))?.[1] || 'This rule also allows other commands that start the same way.';
// Which tool calls ask You, per project (server: style). A call the level lets through goes without a card; Always rules come on top
const ASK_LV = [['all', 'Everything', 'Every call that is not plain reading in the project asks You.'],
  ['out', 'Anything outside the project', 'Reading and writing files inside the project goes through. Running programs, and anything outside the project, asks.'],
  ['undo', 'Only what cannot be undone', "Also local git and the project's own tests and scripts go through. Anything outside the project, deleting, the internet, installs, settings and any command the board could not read to the end still ask."]];
function renderAskLv() {
  $('asklv').replaceChildren(...ASK_LV.map(([k, t, d]) => h('button', { type: 'button', class: 'qopt', role: 'radio', 'aria-checked': String(styleR === k), 'data-f': 'al:' + k, onclick: () => setAskLv(k) },
    h('b', {}, t, k === 'undo' ? h('span', { class: 'muted', style: 'font-weight:400' }, ' · default') : null), h('span', { class: 'sl muted' }, d))));
}
async function setAskLv(k) {
  if (k === styleR) return; const was = styleR; styleR = k; renderAskLv();
  const { ok, d } = await api('/api/perm/style', { key: cur, style: k });
  if (!ok) { styleR = was; renderAskLv(); note = { kind: 'err', text: d.error || 'Could not save the setting.' }; renderNote(); }
  feedPoll();
}
function renderRules() {
  renderAskLv();
  const nm = id => id.startsWith('@') ? `${b && Object.hasOwn(b.cards, id.slice(1)) ? N(id.slice(1)) : id.slice(1)}'s team` : b && Object.hasOwn(b.cards, id) ? N(id) : id, ids = Object.keys(allowR).filter(id => allowR[id]?.length).sort((x, y) => nm(x).localeCompare(nm(y)));
  $('rulesnone').hidden = ids.length > 0;
  $('rulesl').replaceChildren(...ids.map(id => h('section', { class: 'rg', 'aria-label': nm(id) }, h('h2', {}, nm(id), h('span', { class: 'n' }, String(allowR[id].length))),
    h('ul', {}, ...allowR[id].map(rl => { const br = broadR[id]?.includes(rl);
      return h('li', { class: 'rl' }, h('div', { class: 'rlt' }, h('span', { class: 'mono' }, rl), br && h('span', { class: 'pill' }, 'Broad'), h('button', { class: 'b-sec sm', 'data-f': `fg:${id}:${rl}`, 'aria-label': `Forget ${rl} for ${nm(id)}`, disabled: ro, onclick: () => forget(id, rl) }, 'Forget')),
        br && h('p', { class: 'hint' }, why(rl))); })))));
}
async function forget(id, rule) {
  const { ok, d } = await api('/api/perm/forget', { key: cur, id, rule });
  if (!ok) { note = { kind: 'err', text: d.error || 'Could not remove the rule.' }; renderNote(); }
  feedPoll();
}
// Backups, under the Rules: board.json's daily copies (and the ones kept before a restore), newest first, each with Restore… behind a dialog
// that says what happens. A restore replaces the state of every project, so the page reloads after it and the server's notice says what was done
let BU = { items: null, err: '', on: false, it: null, nk: null, busy: false }; // on: listed since the Rules view opened; it: the backup in the dialog; nk: the notice on screen; busy: restoring, the page reloads next
const buWhen = t => new Date(t).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
async function loadBu() { const { ok, d } = await api('/api/backups'); if (ok) BU.items = d.items || []; BU.err = ok ? '' : d.error || 'Could not list the backups.'; renderBu(); }
function renderBu() {
  if (!BU.on) { BU.on = true; loadBu(); } // each time the view opens: a day's copy or a restore elsewhere may have added one
  const l = BU.items; $('buerr').textContent = BU.err;
  $('bunone').hidden = !!l?.length || !l && !!BU.err; $('bunone').textContent = l ? 'No backups yet. Once the board has saved something, a copy is made each day it starts or saves.' : 'Loading the backups…';
  $('bul').replaceChildren(...(l || []).map(i => h('li', { class: 'bui' }, h('div', {}, h('span', {}, buWhen(i.t)), h('small', {}, B.backupLine(i))),
    i.bad ? h('span', { class: 'pill' }, 'Does not parse') // listed so a missing day is explained, but never offered
      : h('button', { type: 'button', class: 'b-sec sm', 'data-f': 'bu:' + i.name, 'aria-haspopup': 'dialog', 'aria-label': `Restore the backup from ${buWhen(i.t)}…`, onclick: () => buOpen(i) }, 'Restore…'))));
}
function buOpen(i) {
  BU.it = i; $('buderr').textContent = ''; $('budgo').disabled = false; $('budgo').textContent = 'Restore';
  $('budtitle').textContent = `Restore the backup from ${buWhen(i.t)}?`;
  $('budbody').replaceChildren(h('p', {}, `${i.name}: ${B.backupLine(i)}.`), h('ul', {},
    h('li', {}, 'Every running session stops now. Messages still waiting in a queue are not sent.'),
    h('li', {}, 'The board as it is now is kept first, as a backup marked Before a restore, so you can come back to it from this list.'),
    h('li', {}, 'Then the board, session ids, Always rules, kits, templates and reports of every project become the ones in this backup. A project made or added here after it leaves the list: bring it back with Add a folder.'),
    h('li', {}, 'Agent files and project folders are not changed. The page reloads.')));
  $('budlg').showModal(); $('budback').focus(); // Cancel first: this replaces a lot
}
$('budform').onsubmit = async e => {
  e.preventDefault(); const go = $('budgo'); if (go.disabled) return; go.disabled = BU.busy = true; go.textContent = 'Restoring…';
  await flush(); // a board edit not saved yet goes into the pre-restore copy, not over the restored board
  const { ok, d } = await api('/api/backups/restore', { name: BU.it.name });
  if (!ok) { go.disabled = BU.busy = false; go.textContent = 'Restore'; $('buderr').textContent = d.error || 'Could not restore the backup.'; loadBu(); return; }
  try { sessionStorage.setItem('board.restored', '1'); } catch { /* the notice still says what was done */ }
  location.reload();
};
$('budback').onclick = () => $('budlg').close();
$('budlg').oncancel = e => { if (BU.busy) e.preventDefault(); }; // Escape while it restores: the reload comes anyway
$('budlg').onclose = () => { if (BU.busy) return; (BU.it && vis(`[data-f="${CSS.escape('bu:' + BU.it.name)}"]`) || $('buh')).focus(); };
// The server's notice (GET /api/projects): board.json was unreadable and what was done about it, or a restore. It stays until dismissed, here or
// in another tab. After this tab's restore it lands on the Backups again, once the first poll has opened a project (use() opens the chat)
function buNote(d) {
  const n = d.notice, k = n ? n.t + n.text : ''; if (k === BU.nk) return; BU.nk = k;
  $('bunote').hidden = !n; if (!n) return; $('bunote').className = n.kind === 'ok' ? 'ok' : ''; $('buntext').textContent = n.text;
  let mine = false; if (!BU.busy) try { mine = sessionStorage.getItem('board.restored') === '1'; sessionStorage.removeItem('board.restored'); } catch { /* no storage: stay in the chat */ } // busy: this page reloads now, the new one takes the mark
  const t0 = Date.now(), back = () => cur || !d.projects.length || Date.now() - t0 > 5000 ? (view = 'rules', render(), $('buh').focus()) : setTimeout(back, 50);
  if (mine && n.kind === 'ok') setTimeout(back, 0);
}
const buShow = () => { view = 'rules'; render(); $('buh').focus(); };
$('bungo').onclick = buShow;
$('bunx').onclick = async () => { $('bunote').hidden = true; (view === 'rules' ? $('buh') : vis('#ttext:not(:disabled)') || $('searchb')).focus(); await api('/api/backups/dismiss', {}); }; // focus: where You were reading or typing
const session = async (what, id) => { await flush(); const { ok, d } = await api('/api/session/' + what, { key: cur, id }); if (!ok) { note = { kind: 'err', text: d.error || 'The session did not answer.' }; renderNote(); } feedPoll(); };

// "Load my setup" for a Boss or lead (step 3); saved with the board
// t: the Talk page's copy, with its own ids (the board's copy stays in the hidden board panel)
const fullBox = (id, t = '') => h('div', { class: 'swrow' }, h('button', { type: 'button', class: 'sw', role: 'switch', id: t + 'fullchk', 'data-f': t + 'full', 'aria-checked': String(!!b.full?.[id]), 'aria-describedby': t + 'fulld', disabled: ro,
  onclick: () => { const fl = { ...b.full }; if (fl[id]) delete fl[id]; else fl[id] = true; b = { ...b, full: fl }; changed(); } }),
  h('div', {}, h('label', { for: t + 'fullchk' }, 'Load my setup'), h('small', { id: t + 'fulld' }, 'Your CLAUDE.md, plugins, hooks and MCP servers. From its next start.')));

function renderFeed() {
  // the selected card's profile is a strip at the bottom of the Board pane; its header folds it
  $('selstrip').hidden = !sel; $('tab').setAttribute('aria-expanded', String(!selMin)); $('tabn').textContent = sel && b ? N(sel) : ''; $('sel').hidden = selMin;
  $('clearsel').hidden = !sel;
  $('cap').textContent = sel ? `Only talk to or from ${N(sel)}` : 'Everyone, newest last. Click a card to filter.';
  const box = $('sel');
  box.replaceChildren();
  if (!sel) return;
  const k = b.cards[sel], P = b.parent, nm = N(sel), act = (label, fn, cls = 'b-sec sm') => h('button', { class: cls, 'data-f': 'a:' + label, disabled: ro, onclick: fn }, label);
  const youKids = B.mode(b).kids, f = files[sel], fnd = isFound(sel), path = `.claude/agents/${sel}.md`, ss = sstate[sel], top = runs(sel); // runs as its own session: wired to You, or a lead under a Boss wired to You
  if (k === 'you') return box.append(h('div', { class: 'selbox' }, h('div', { class: 'pct' }, h('div', { class: 'pcn' }, h('b', {}, 'You')), h('p', { class: 'pcs' }, 'You are the top of the chain.'))));
  const [st, sc] = !top ? [] : asks(sel) ? ['Waits for You', 's-wait'] : ss?.run === 'busy' ? ['Working' + (ss.queue ? ` · ${ss.queue} queued` : ''), 's-busy'] : ss?.run === 'idle' ? ['Running', 's-run'] : ss?.run === 'saved' ? ['Saved', ''] : ['No session', ''];
  const sess = top ? (ss?.run === 'idle' ? 'waiting for a message' : ss?.run === 'saved' ? 'your next message resumes it' : ss?.run === 'busy' ? null : 'your first message starts one')
    : k === 'lead' && P[sel] === 'boss' ? (P.boss === 'you' ? 'starts when the Boss assigns it work' : 'runs once the Boss reports to You') : null;
  const warn = [ // each warning with the button that fixes it, when there is one
    fnd ? [`Found in ${path}. The board didn't make it, so it stays read-only until you wire it to a lead.`] : !f ? ['No agent file yet.'] : !f.fields ? [`${path} has parts the board can't keep. Change it by hand.`]
      : f.stale ? [f.builtin ? `${sel}.md is from before the board's built-in Boss skills (${f.builtin.map(B.skillName).join(', ')}). The review adds them; take out any you do not want there.` : `${sel}.md is out of date: the lines changed since it was written.`, h('button', { class: 'b-sec sm', 'data-f': 'a:file', disabled: ro || !P[sel],
        onclick: async () => { await openFile(sel); $('fdform').requestSubmit(); } }, 'Review and write…')] : null, // straight to the review step; Back there still edits
    props.some(x => x.by === sel) && [`${nm} proposed a team. Decide at the end of its chat.`],
    ss?.old && [`${sel}.md changed since this session started. It still follows the old file.`, top && !ss.handover && act('Restart with handover…', () => {
      if (confirm(`Restart ${nm}'s session? It first writes a short summary of where its work stands, then a fresh session starts from the new file with that summary.`)) session('restart', sel);
    })]].filter(Boolean);
  const moves = [
    (k === 'lead' || k === 'agent') && act(P[sel] ? 'Change parent' : k === 'agent' ? 'Wire to a lead' : 'Choose a parent',
      () => { wire = { child: sel }; note = { kind: 'draw', text: `Re-routing ${nm}. Click its new parent.` }; render(); }),
    k === 'lead' && P[sel] === 'boss' && act('Report to me directly', () => done(B.wire(b, 'you', sel), `${nm} now reports to You directly. The board re-arranged.`)),
    k === 'lead' && P[sel] === 'you' && P.boss === 'you' && act('Move under Boss', () => done(B.wire(b, 'boss', sel), `${nm} moved under the Boss. The board re-arranged.`)),
    k === 'boss' && P.boss === 'you' && youKids.some(x => b.cards[x] === 'lead') && act('Move all my leads under Boss',
      () => done(youKids.filter(x => b.cards[x] === 'lead').reduce((nb, x) => B.wire(nb, 'boss', x), b), 'All your leads now report to the Boss. The board re-arranged.')),
    k === 'agent' && P[sel] && act('Remove line', () => done(B.wire(b, null, sel), `Removed the line to ${nm}. It is on the bench and gets no work until you wire it.`)),
    k === 'lead' && P[sel] && act('Remove line', () => done(B.wire(b, null, sel), `Removed the line to ${nm}. It is under Not connected, with its agents, and gets no work until you draw a line to it.`))].filter(Boolean);
  const main = [
    top && (ss?.run === 'busy' || ss?.run === 'idle') && act('Stop session', () => session('stop', sel)),
    !fnd && (!f || f.fields) && !f?.stale && h('button', { class: 'b-sec sm', 'data-f': 'a:file', disabled: ro || !P[sel], title: P[sel] ? null : 'Wire it first: only cards on the tree get a file.', onclick: () => openFile(sel) }, f ? 'Edit file…' : 'Write file…')].filter(Boolean);
  const del = k === 'boss' ? act('Remove Boss', () => {
    const orphans = Object.keys(P).filter(x => P[x] === 'boss');
    sel = null;
    done(B.remove(b, ['boss']), orphans.length ? `Removed the Boss. ${orphans.map(N).join(', ')} ${orphans.length > 1 ? 'have' : 'has'} no parent now. Re-route them to You to give them work.` : 'Removed the Boss.');
  }, 'b-danger') : !fnd && act('Delete card', () => {
    const id = sel; sel = null;
    done(withFound(B.remove(b, [id])), files[id] ? `Deleted ${nm} from the board. Its file stays in .claude/agents, so it is back on the bench as a found file.` : `Deleted ${nm}.`);
  }, 'b-danger');
  box.append(h('div', { class: 'selbox' },
    h('div', { class: 'pct' },
      h('div', { class: 'pcn' }, h('b', {}, nm), f?.model && h('span', { class: 'chip' }, f.model), st && h('span', { class: 'st2 ' + sc }, st)),
      h('p', { class: 'pcs' }, [P[sel] ? `Reports to ${N(P[sel])}` : k === 'boss' ? 'Not connected: draw a line from You' : k === 'lead' ? 'No parent' : 'On the bench, not wired', sess].filter(Boolean).join(' · ')),
      h('p', { class: 'pcw', id: 'selwhy' }, whyOf(sel).t),
      f?.description && h('p', { class: 'desc' }, f.description),
      useLine(sel) && h('p', { class: 'pcs' }, useLine(sel)),
      f && !fnd && h('p', { class: 'pcf' }, path)),
    ...warn.map(([t, fix]) => h('div', { class: 'wn' }, h('span', {}, t), fix)),
    (P[sel] && !fnd || main.length > 0) && h('div', { class: 'pcgo' },
      P[sel] && !fnd && h('button', { class: 'b-pri', 'data-f': 'a:talk', onclick: () => openTalk(sel) }, `Talk with ${nm}`),
      main.length > 0 && h('div', { class: 'acts' }, ...main)),
    f?.fields && !fnd && h('div', { class: 'pcg' }, h('h3', {}, `Skills · ${skv(sel).filter(x => x.st !== 'gone').length}`), skv(sel).length > 0 && skList(skv(sel), sel),
      !skv(sel).length && h('p', { class: 'hint', style: 'margin:0' }, hand ? 'None yet. Open the Library and drag a skill onto this card, or use Give to.' : 'None yet. Ask its manager which skills it needs.'),
      !hand && (([m, why]) => m && h('div', { class: 'acts' }, h('button', { type: 'button', class: 'b-sec sm', 'data-f': 'a:sktalk', disabled: !!why, title: why, onclick: () => askAbout(m, skAskText(sel, m)) }, `Change skills with ${N(m)}…`)))(skAsk(sel)),
      loCards(sel).length > 0 && h('div', { class: 'acts' }, hand && h('button', { type: 'button', class: 'b-sec sm', 'data-f': 'lo:copy', disabled: ro, onclick: () => openLo(sel, 'copy', 'lo:copy') }, 'Copy skills from…'),
        h('button', { type: 'button', class: 'b-sec sm', 'data-f': 'lo:cmp', onclick: () => openLo(sel, 'cmp', 'lo:cmp') }, 'Compare with…')),
      f.fields.skills?.length > 0 && h('div', { class: 'acts' }, h('button', { type: 'button', class: 'b-sec sm', 'data-f': 'kit:save', onclick: () => { if (!KT) loadKits(); kitDlg('save', sel, 'kit:save'); } }, 'Save as kit…')), handSw('pchand')),
    k === 'boss' && AM.v && h('div', { class: 'pcg' }, h('h3', {}, 'What the Boss decides alone'), askSeg('pask'), h('p', { class: 'hint', style: 'margin:6px 0 0' }, ASK_HELP[AM.v])),
    top && h('div', { class: 'pcg' }, fullBox(sel)),
    allowR[sel]?.length > 0 && h('div', { class: 'pcg' }, h('h3', {}, 'Always allowed'), h('div', { class: 'acts' },
      ...allowR[sel].map(rl => h('span', { class: 'rchip' }, rl, h('button', { class: 'b-ghost x', 'data-f': 'fg:' + rl, 'aria-label': `Stop always allowing ${rl}`, disabled: ro, onclick: () => forget(sel, rl) }, ico('x', 10)))))),
    allowR['@' + sel]?.length > 0 && h('div', { class: 'pcg' }, h('h3', {}, 'Always allowed for its whole team'), h('div', { class: 'acts' }, // the lead and every agent working in its session
      ...allowR['@' + sel].map(rl => h('span', { class: 'rchip' }, rl, h('button', { class: 'b-ghost x', 'data-f': 'fgt:' + rl, 'aria-label': `Stop always allowing ${rl} for ${N(sel)}'s team`, disabled: ro, onclick: () => forget('@' + sel, rl) }, ico('x', 10)))))),
    moves.length > 0 && h('div', { class: 'pcg' }, h('h3', {}, 'On the board'), h('div', { class: 'acts' }, ...moves)),
    del && h('div', { class: 'pcx' }, del)));
}

function render() {
  if (sel && !(b && Object.hasOwn(b.cards, sel))) sel = null;
  if (tk !== sel) { // one selection: the board's and the chat's card always agree. Another card drops the last one's asks and cards first, or the first count would see them
    if (dr?.id !== sel) dr = null;
    tneed = 0; tcnt = {}; ['tperm', 'tq', 'tprop', 'tchips', 'tperr'].forEach(x => $(x).replaceChildren()); C1.qk = C1.ck = null; tk = sel; sk0 = null; LB.add = null; // Library's add mode was for the last card
  }
  keep(() => {
    renderTop();
    $('rulesv').hidden = view !== 'rules'; $('rulesb').setAttribute('aria-pressed', String(view === 'rules')); if (view === 'rules') { renderRules(); renderBu(); } else BU.on = false;
    $('needsv').hidden = view !== 'needs'; $('newp').hidden = view !== 'new'; $('talk').hidden = view !== 'talk'; $('nyb').setAttribute('aria-pressed', String(view === 'needs'));
    renderTalk(); renderNeeds(); renderPane(); renderStg(); renderDec(); // Decisions: its Overrule follows ro and the Boss
    gsDraw(); // Getting started: after renderTalk, which sets the chat's empty state
    if (pane === 'board') { renderBoard(); renderNote(); } // the board scales to its pane, so only while it shows
    if (RPL.on && pane !== 'board') { clearTimeout(RPL.t); RPL.on = RPL.play = false; } rpUi(); // Replay lives on the Board: another pane ends it
    renderFeed(); if (lsel !== sel) renderList();
    if (pane === 'lib') renderLib(); else if (pane === 'chg') renderChg(); else if (pane === 'skills') renderSkills();
  });
}
// The right pane: Board, the selected card's Setup / Team / History, Activity (the feed), Library. Open pane and width are remembered
function renderPane() {
  const on = !!pane, cardP = ['setup', 'team', 'hist'].includes(pane);
  $('pane').hidden = !on; $('body').classList.toggle('full', on && full);
  $('app').hidden = pane !== 'board'; $('work').hidden = pane !== 'work'; $('skp').hidden = pane !== 'skills'; $('pcard').hidden = !cardP; $('feed').hidden = pane !== 'act'; $('lib').hidden = pane !== 'lib'; $('chg').hidden = pane !== 'chg';
  $('tsetup').hidden = pane !== 'setup'; $('tmore').hidden = $('ttpl').hidden = pane !== 'team'; $('thist').hidden = pane !== 'hist';
  const p = projects.find(x => x.key === cur);
  $('ptitle').textContent = !on ? '' : PT[pane] + (cardP || pane === 'act' ? (tok || sel === 'you' ? ' · ' + N(sel) : '') : p ? ' · ' + p.name : '');
  $('pane').style.width = full ? '' : paneW ? paneW + 'px' : '50%'; $('grip').setAttribute('aria-valuenow', paneW || Math.round($('pane').offsetWidth) || 320);
  $('pfull').setAttribute('aria-pressed', String(full));
  PANES.forEach((k, i) => { const t = $('pt-' + k); t.setAttribute('aria-selected', String(pane === k)); t.tabIndex = pane === k || (!pane && !i) ? 0 : -1; });
}
function setPane(p) {
  if (p === 'lib') return openLib();
  LB.add = null; if (p === 'board' && pane !== 'board') BZ.want = { x: BZ.x, y: BZ.y }; pane = p; lsSet(p || 'none', 'board.pane'); render(); // a hidden board lost its scroll
  if (p === 'act') { fvUi(); if (!TL.on) $('list').scrollTop = $('list').scrollHeight; } // talk that arrived while the feed was hidden could not scroll it
  if (p === 'chg') { CH.j = ''; loadChg(); loadReps(); }
  if (p === 'work') { keep(renderWork); loadWork(); }
  if (p === 'act') loadDec();
  if (p === 'skills') { loadSU(); loadKits(); }
  if (p === 'team') loadTpl();
  if (p === 'team') hlLoad();
}
/* ---- Changes: what the team changed in the board worktree (read only), and Merge run. Fetched only while the pane is open ---- */
/* ---- Run reports (server runReport, one per merge): a list in Changes, and a view there with Print and Copy as Markdown. A part a report
   does not carry was not measured, so it is not shown at all, never as 0 ---- */
let RP = { list: null, open: null, r: null, err: '' };
async function loadReps() { const key = cur; if (!key) return; const { ok, d } = await api('/api/reports?key=' + encodeURIComponent(key)); if (key !== cur) return; RP.list = ok ? d.items : []; renderReps(); }
function renderReps() {
  const l = RP.list, when = t => new Date(t).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
  $('chgrl').replaceChildren(!l ? h('p', { class: 'sl muted' }, 'Loading…') : !l.length ? h('p', { class: 'sl muted' }, 'No reports yet. Each merge of the team\'s work makes one: what changed, what it cost, what was shown and decided.')
    : h('ul', { class: 'rpl' }, ...l.map(x => h('li', {}, h('button', { type: 'button', 'data-f': 'rp:' + x.id, onclick: () => openReport(x.id, 'rp:' + x.id) }, h('time', {}, when(x.t)), h('span', {}, x.summary))))));
}
async function openReport(id, from) {
  RP.open = id; RP.r = null; RP.err = ''; RP.from = from || null; if (pane !== 'chg') setPane('chg'); else loadReps();
  renderRep(); const key = cur, { ok, d } = await api(`/api/report?key=${encodeURIComponent(key)}&id=${encodeURIComponent(id)}`);
  if (key !== cur || RP.open !== id) return; if (ok) RP.r = d.report; else RP.err = d.error || 'Could not read the report.'; renderRep(); $('rpv').querySelector('[data-f="rpback"]')?.focus();
}
const rpName = id => id === 'you' ? 'You' : b && Object.hasOwn(b.cards, id) ? N(id) : id;
const rpFmt = { name: rpName, date: t => new Date(t).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }), tok: n => fmtU(n), cost: n => fmtU(n, true) };
function repView(r) { // the report as page content: the view in Changes, and what Print prints
  const T = r.totals || {}, f = rpFmt, sec = (t, ...k) => [h('h2', {}, t), ...k];
  const tot = [T.files != null && ['Files', `${T.files} (+${T.add} −${T.del}${T.binary ? `, ${T.binary} binary` : ''})`], T.turns != null && ['Turns', T.turns], T.tok != null && ['Tokens', fmtU(T.tok)], T.cost != null && ['Cost', fmtU(T.cost, true)],
    T.work != null && ['Work shown', `${T.work} (${T.approved} approved, ${T.feedback} sent back)`], T.decisions != null && ['Decided alone', T.decisions], T.hires != null && ['Hires', T.hires], T.fires != null && ['Let go', T.fires]].filter(Boolean);
  const cs = Object.entries(r.cards || {}), ps = (r.proposals || []).filter(p => p.hires.length || p.changes.length || p.fires.length || p.self), sk = Object.entries(r.skills || {}).filter(([, m]) => Object.keys(m).length);
  const view = p => WK.d?.pid && ['html', 'image', 'pdf', 'text', 'code'].includes(wkType(p)) ? h('a', { href: wkSrc(p), target: '_blank', rel: 'noopener', title: 'Open it as it is now in the board worktree' }, p) : p;
  return h('article', { class: 'rp', 'aria-labelledby': 'rph' }, h('h1', { id: 'rph' }, 'Run report'),
    h('p', { class: 'meta' }, `${f.date(r.t)} · merged by ${rpName(r.by)}${r.branch ? ` · ${r.branch} → ${r.into}` : ''}${r.from != null ? ` · run from ${f.date(r.from)}` : ''}`),
    h('p', { class: 'sum' }, r.summary),
    tot.length > 0 && h('div', { class: 'rptot' }, ...tot.map(([k, v]) => h('span', {}, k + ' ', h('b', {}, String(v))))),
    ...(cs.length ? sec('Per card', h('p', { class: 'hint', style: 'margin:0 0 6px' }, 'A manager\'s numbers include its agents: a session\'s result line has no split.'),
      h('table', {}, h('thead', {}, h('tr', {}, ...[['Card'], ['Turns', 'r'], ['Tokens', 'r'], ['Cost', 'r']].map(([x, c]) => h('th', { scope: 'col', class: c }, x)))),
        h('tbody', {}, ...cs.map(([id, c]) => h('tr', {}, h('th', { scope: 'row' }, rpName(id)), h('td', { class: 'r' }, String(c.turns)), h('td', { class: 'r' }, fmtU(c.tok)), h('td', { class: 'r' }, fmtU(c.cost, true))))))) : []),
    ...(r.files?.length ? sec(`Files · ${r.files.length}`, h('table', {}, h('tbody', {}, ...r.files.map(x => h('tr', {}, h('td', { class: 'mono' }, x.state), h('td', { class: 'mono' }, view(x.path)),
      h('td', { class: 'r mono' }, x.add == null ? 'binary' : [h('span', { class: 'ad' }, '+' + x.add), ' ', h('span', { class: 'rm' }, '−' + x.del)])))))) : []),
    ...(r.work?.length ? sec('Work shown', h('ul', {}, ...r.work.map(w => h('li', {}, h('b', { style: 'font-weight:500' }, w.title), ` · ${rpName(w.by)} → ${w.to === 'you' ? 'You' : rpName(w.to)}${w.round > 1 ? ` · round ${w.round}` : ''} · ${w.state === 'ok' ? 'approved' : w.state === 'fb' ? 'feedback sent' : 'not answered'}`)))) : []),
    ...(r.decisions?.length ? sec('Decided alone', h('ul', {}, ...r.decisions.map(d => h('li', {}, h('b', { style: 'font-weight:500' }, d.what), ' · ' + d.why)))) : []),
    ...(ps.length ? sec('Hires and let-gos', h('ul', {}, ...ps.map(p => h('li', {}, `${rpName(p.by)}${p.tpl ? ` (template ${p.tpl})` : ''}: ${[p.hires.length && 'hired ' + p.hires.join(', '), p.changes.length && 'changed ' + p.changes.join(', '), p.fires.length && 'let go ' + p.fires.join(', '), p.self && 'its own file'].filter(Boolean).join('; ')}`)))) : []),
    ...(sk.length ? sec('Skills loaded with the Skill tool', h('ul', {}, ...sk.map(([w, m]) => h('li', {}, `${rpName(w)}: ${Object.entries(m).map(([k, n]) => `${k} ×${n}`).join(', ')}`)))) : []));
}
const wkType = p => { const e = p.slice(p.lastIndexOf('.') + 1).toLowerCase(); return /^(html?|xhtml)$/.test(e) ? 'html' : /^(png|jpe?g|gif|webp|svg|avif|bmp|ico)$/.test(e) ? 'image' : e === 'pdf' ? 'pdf' : /^(txt|md|markdown|csv|tsv|log)$/.test(e) ? 'text' : /^(js|mjs|cjs|ts|tsx|jsx|css|json|py|sh|yaml|yml|xml|toml)$/.test(e) ? 'code' : 'other'; }; // as server work.js names them
function renderRep() {
  const V = $('rpv'), on = !!RP.open && pane === 'chg'; V.hidden = !on; $('chgw').hidden = on; if (!on) return V.replaceChildren();
  V.replaceChildren(h('div', { class: 'rpa' }, h('button', { type: 'button', class: 'b-ghost sm', 'data-f': 'rpback', onclick: () => { const f = RP.from; RP.open = RP.r = null; renderRep(); (f && vis(`[data-f="${CSS.escape(f)}"]`) || $('chgw').querySelector('button'))?.focus(); } }, ico('left', 14), 'All changes'),
      RP.r && h('button', { type: 'button', class: 'b-sec sm', 'data-f': 'rpprint', onclick: () => { $('printbox').replaceChildren(repView(RP.r)); print(); } }, 'Print'),
      RP.r && h('button', { type: 'button', class: 'b-sec sm', 'data-f': 'rpmd', onclick: async e => { const s = e.currentTarget.nextElementSibling; try { await navigator.clipboard.writeText(B.reportMd(RP.r, rpFmt)); s.textContent = 'Copied as Markdown.'; } catch { s.textContent = 'The browser did not allow copying.'; } } }, 'Copy as Markdown'),
      h('span', { class: 'hint', role: 'status' })),
    RP.err ? h('p', { class: 'err' }, RP.err) : !RP.r ? h('p', { class: 'sl muted' }, 'Loading…') : repView(RP.r));
}
addEventListener('afterprint', () => $('printbox').replaceChildren());
const chgNew = () => ({ d: null, j: '', open: null, diff: null, err: '', files: null, ok: '' });
let CH = chgNew(); // d: the last /api/changes answer; open: the file whose diff shows; err/files/ok: the last merge's answer
async function loadChg() {
  const key = cur; if (!key) return;
  const { ok, d } = await api('/api/changes?key=' + encodeURIComponent(key));
  if (key !== cur || pane !== 'chg') return;
  loadPr();
  const j = JSON.stringify([ok, d]); if (j === CH.j) return;
  CH.j = j; CH.d = ok ? d : { error: d.error || 'Could not read the changes.' };
  if (CH.open && !CH.d.files?.some(f => f.path === CH.open)) CH.open = CH.diff = null;
  keep(renderChg);
  if (CH.open) showDiff(CH.open, true); // the list changed, so its diff may have too
}
async function showDiff(p, again) {
  if (!again && CH.open === p) { CH.open = CH.diff = null; return keep(renderChg); }
  if (!again) { CH.open = p; CH.diff = null; keep(renderChg); }
  const key = cur, { ok, d } = await api(`/api/changes/file?key=${encodeURIComponent(key)}&path=${encodeURIComponent(p)}`);
  if (key !== cur || CH.open !== p) return;
  CH.diff = ok ? d.text : { error: d.error || 'Could not read this diff.' }; keep(renderChg);
}
// a unified diff in the review dialog's look: removed red with −, added green with +, headers and hunks muted; a cut diff's last line as a note.
// With a path (the Changes pane), each code line takes a comment, as in Desktop: click a line, or Up/Down to it in the diff and Enter. Comments
// stay here until You put them in the Boss's message box; nothing is sent until You press Send
const CM = { all: {}, open: null, v: '', n: 0, dk: '', pv: false, dev: 'desktop' }; // all: { path: [{ ln, side, code, text }] }; open: { path, i } the line whose box is open
const cmAll = () => Object.entries(CM.all).flatMap(([p, l]) => l.map(c => ({ p, ...c })));
const cmTo = () => b && Object.hasOwn(b.cards, 'boss') ? 'boss' : chatOf(tk);
function cmBar() {
  const all = cmAll(); if (!all.length) return [h('p', { class: 'hint cmh' }, ro ? '' : `Click a line, or press Enter on it, to comment on it. Your comments go to ${N(cmTo())} together.`)];
  return [h('div', { class: 'cmbar' }, h('span', {}, `${all.length} comment${all.length > 1 ? 's' : ''}${Object.keys(CM.all).length > 1 ? ` on ${Object.keys(CM.all).length} files` : ''}`),
    h('button', { type: 'button', class: 'b-sec sm', 'data-f': 'cmsend', disabled: ro, onclick: cmSend }, `Put in ${N(cmTo())}'s message box`),
    h('button', { type: 'button', class: 'b-ghost sm', 'data-f': 'cmclear', onclick: () => { CM.all = {}; CM.n++; renderChg(); say('Comments removed.'); $('chgd').querySelector('pre.dv')?.focus(); } }, 'Remove all'))];
}
function cmSend() {
  const to = cmTo(), t = 'Comments on the changes in the worktree:\n' + cmAll().map(c => `- ${c.p} line ${c.ln}${c.side === '-' ? ' (removed)' : ''}${c.code.trim() ? `, \`${c.code.trim().slice(0, 80).replace(/`/g, "'")}\`` : ''}: ${c.text}`).join('\n');
  CM.all = {}; CM.n++; renderChg(); openTalk(to); fillBox(t); draftKeep(C1); say(`Your comments are in ${N(to)}'s message box. Nothing is sent until you press Send.`);
}
function diffView(t, path) {
  const ls = t.split('\n'), cut = ls.at(-1).startsWith('… (cut:') ? ls.pop() : null; if (ls.at(-1) === '') ls.pop();
  let on = 0, nn = 0; const mine = path && !ro ? CM.all[path] || [] : null;
  const row = (l, i) => {
    if (/^(diff |index |--- |\+\+\+ |new file|deleted file|old mode|new mode|similarity|Binary|\\ )/.test(l) || l.startsWith('@@')) { const m = /^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(l); if (m) { on = +m[1]; nn = +m[2]; } return [h('span', { class: 'dl hk' }, h('i', { 'aria-hidden': 'true' }, ' '), l)]; }
    const side = l[0] === '+' ? '+' : l[0] === '-' ? '-' : ' ', ln = side === '-' ? on++ : (side === ' ' && on++, nn++), tag = side === '+' ? 'ins' : side === '-' ? 'del' : 'span';
    const at = { class: 'dl' }; if (mine) Object.assign(at, { class: 'dl cl', 'data-i': i, 'data-f': 'cl:' + i, tabindex: '-1', title: `Comment on line ${ln}`, onclick: e => { if (!getSelection().toString()) cmOpen(path, i); } });
    const out = [h(tag, at, h('i', { 'aria-hidden': 'true' }, side === '-' ? '−' : side), l.slice(1))];
    if (mine) { mine.forEach((c, k) => { if (c.i === i) out.push(h('div', { class: 'cmn' }, h('b', {}, 'Your comment:'), ' ', c.text, ' ', h('button', { type: 'button', class: 'b-ghost sm', 'data-f': `cmx:${i}:${k}`, 'aria-label': `Remove your comment on line ${c.ln}`, onclick: () => { mine.splice(k, 1); if (!mine.length) delete CM.all[path]; CM.n++; renderChg(); vis(`[data-f="cl:${i}"]`)?.focus(); } }, 'Remove'))); });
      if (CM.open?.path === path && CM.open.i === i) out.push(h('div', { class: 'cmbox' }, h('textarea', { 'data-f': 'cmt', rows: 2, 'aria-label': `Comment on line ${ln}. Ctrl+Enter adds it, Esc cancels`, oninput: e => { CM.v = e.target.value; },
        onkeydown: e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); cmAdd(path, i, ln, side, l.slice(1)); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cmShut(i); } } }, CM.v),
        h('div', { class: 'btns' }, h('button', { type: 'button', class: 'b-sec sm', 'data-f': 'cmadd', onclick: () => cmAdd(path, i, ln, side, l.slice(1)) }, 'Add comment'), h('button', { type: 'button', class: 'b-ghost sm', 'data-f': 'cmno', onclick: () => cmShut(i) }, 'Cancel')))); }
    return out;
  };
  const pre = h('pre', { class: 'dv', ...(mine && { tabindex: '0', 'aria-label': `Diff of ${path}. Up and Down move between lines, Enter comments on one`, onkeydown: e => cmKey(e, pre, path) }) }, ...ls.flatMap(row));
  return [pre, cut && h('p', { class: 'hint' }, cut)].filter(Boolean);
}
function cmKey(e, pre, path) {
  if (e.target.closest('.cmbox, .cmn')) return;
  const l = [...pre.querySelectorAll('.cl')], i = l.indexOf(e.target), d = { ArrowDown: 1, ArrowUp: -1 }[e.key];
  if (d) { e.preventDefault(); (l[i < 0 ? 0 : Math.min(l.length - 1, Math.max(0, i + d))])?.focus(); }
  else if (e.key === 'Enter' && i >= 0) { e.preventDefault(); cmOpen(path, +l[i].dataset.i); }
}
function cmOpen(path, i) { CM.open = { path, i }; CM.v = ''; CM.n++; renderChg(); vis('[data-f="cmt"]')?.focus(); }
function cmShut(i) { CM.open = null; CM.v = ''; CM.n++; renderChg(); vis(`[data-f="cl:${i}"]`)?.focus(); }
function cmAdd(path, i, ln, side, code) {
  const t = CM.v.trim().replace(/\s+/g, ' '); if (!t) return vis('[data-f="cmt"]')?.focus();
  (CM.all[path] ||= []).push({ i, ln, side, code, text: t }); CM.open = null; CM.v = ''; CM.n++; renderChg(); vis(`[data-f="cl:${i}"]`)?.focus(); say(`Comment added on line ${ln}.`);
}
function renderChg() {
  renderRep(); renderReps();
  const d = CH.d, fs = d?.files || [], busy = d?.busy || [], tot = fs.reduce((a, f) => [a[0] + (f.add || 0), a[1] + (f.del || 0)], [0, 0]);
  const nm = id => b && Object.hasOwn(b.cards, id) ? N(id) : id, n = (f, k, s) => f[k] == null ? '' : s + f[k];
  $('chgh').replaceChildren(...[!d ? h('p', { class: 'sl muted' }, 'Loading…') : !d.wt ? h('p', { class: 'sl' }, d.error || 'The team has not started work in a worktree yet. Until it does, it works in the project folder itself.')
    : d.branch && h('div', { class: 'chh' }, h('span', { class: 'mono' }, d.branch), h('span', { class: 'muted', 'aria-label': 'into' }, '→'), h('span', { class: 'mono' }, d.into),
      h('span', { class: 'ct' }, h('span', { class: 'ad' }, '+' + tot[0]), ' ', h('span', { class: 'rm' }, '−' + tot[1]))),
    d?.wt && d.error && h('p', { class: 'err' }, d.error),
    d?.side?.length && h('p', { class: 'warn' }, `Not in this list and not merged: ${d.side.map(x => `${x.dir} (${x.files} changed file${x.files > 1 ? 's' : ''})`).join(', ')}. An agent worked in its own worktree; ask its lead to bring that work into the board worktree.`)].filter(Boolean));
  $('mgf').hidden = !d?.wt || !d.branch;
  $('mgo').disabled = ro || busy.length > 0 || !fs.length; $('prgo').disabled = $('mgo').disabled; renderPr();
  $('mgwhy').replaceChildren(...(ro ? ['Switched off: switch it on under Projects to merge.'] : busy.length ? [`${busy.map(nm).join(', ')} ${busy.length > 1 ? 'are' : 'is'} working. Merge when it is done.`,
    ...busy.map(id => Object.hasOwn(b?.cards || {}, id) && h('button', { type: 'button', class: 'b-sec sm', 'data-f': 'mgs:' + id, onclick: () => openTalk(id, false) }, 'Select ' + nm(id)))] : !fs.length ? ['Nothing to merge yet.'] : []).filter(Boolean));
  $('mgerr').replaceChildren(...(CH.err ? [CH.err, CH.files?.length && h('ul', { class: 'mono' }, ...CH.files.map(f => h('li', {}, typeof f == 'string' ? f : f.path || JSON.stringify(f))))] : []).filter(Boolean));
  $('mgok').textContent = CH.ok;
  $('chgl').replaceChildren(...(!d?.branch ? [] : !fs.length ? [h('p', { class: 'sl muted' }, 'No changes in the worktree yet.')]
    : [h('ul', { class: 'cfl', 'aria-label': 'Changed files' }, ...fs.map(f => h('li', {}, h('button', { type: 'button', class: 'cf', 'data-f': 'cf:' + f.path, 'aria-expanded': String(CH.open === f.path), onclick: () => showDiff(f.path) },
      h('span', { class: 'mono p' }, f.path), h('span', { class: 'chip', title: { A: 'Added', M: 'Changed', D: 'Deleted' }[f.state] }, f.state),
      f.add == null ? h('span', { class: 'muted' }, 'binary') : h('span', { class: 'ct' }, h('span', { class: 'ad' }, n(f, 'add', '+')), ' ', h('span', { class: 'rm' }, n(f, 'del', '−')))))))]));
  const x = CH.diff;
  // Preview: a page in the worktree as it is now, at three widths; it reloads when its diff changes (the list is polled), like Desktop's live preview
  const pf = CH.open && fs.find(f => f.path === CH.open), pv = !!pf && pf.state !== 'D' && /\.html?$/i.test(CH.open) && !!d?.pid, show = pv && CM.pv;
  const dk = JSON.stringify([CH.open, x, CM.n, ro, show]); if (dk === CM.dk) return; CM.dk = dk; // drawn only when it changes, so a comment You type survives the polls
  const seg = (lab, opts, on, set) => h('div', { class: 'seg', role: 'radiogroup', 'aria-label': lab }, ...opts.map(([k, t]) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(on === k), 'data-f': lab + ':' + k, onclick: () => set(k) }, t)));
  const mode = pv && seg('View', [['diff', 'Diff'], ['pv', 'Preview']], show ? 'pv' : 'diff', k => { CM.pv = k === 'pv'; renderChg(); vis(`[data-f="View:${k}"]`)?.focus(); });
  const prev = () => [h('div', { class: 'cpvh' }, seg('Width', [['desktop', 'Desktop'], ['tablet', 'Tablet'], ['phone', 'Phone']], CM.dev, k => { CM.dev = k; $('chgd').querySelectorAll('[data-f^="Width:"]').forEach(r => r.setAttribute('aria-checked', String(r.dataset.f === 'Width:' + k))); $('chgd').querySelector('.wfr').dataset.dev = k; }),
      h('a', { class: 'b-ghost sm', href: `/work/${d.pid}/${CH.open.split('/').map(encodeURIComponent).join('/')}`, target: '_blank', rel: 'noopener' }, 'Open in a new tab')),
    h('div', { class: 'wfr cpv', 'data-dev': CM.dev }, h('iframe', { sandbox: 'allow-scripts', src: `/work/${d.pid}/${CH.open.split('/').map(encodeURIComponent).join('/')}?v=${typeof x == 'string' ? x.length + '.' + (pf.add || 0) + '.' + (pf.del || 0) : 0}`, title: 'Preview: ' + CH.open }))];
  $('chgd').replaceChildren(...(!CH.open ? [] : [h('div', { class: 'cdh' }, h('h3', { class: 'mono' }, CH.open), mode), ...(x == null ? [h('p', { class: 'sl muted' }, 'Loading…')] : x.error ? [h('p', { class: 'err' }, x.error)] : show ? prev() : [...cmBar(), ...diffView(x, CH.open)])].filter(Boolean)));
}
$('mgf').onsubmit = async e => {
  e.preventDefault();
  const go = $('mgo'); if (go.disabled) return;
  go.disabled = true; CH.err = CH.ok = ''; CH.files = null;
  const key = cur, { ok, d } = await api('/api/merge', { key, summary: $('mgsum').value.trim() });
  if (key !== cur) return;
  if (ok) { CH.ok = d.result; $('mgsum').value = ''; } else { CH.err = d.error || 'Could not merge.'; CH.files = d.files || null; }
  CH.j = ''; renderChg(); loadChg(); feedPoll();
};
// Pull request (Desktop parity 9): the team's work pushed to origin and a pull request into your branch, opened with the GitHub CLI on this PC.
// Its state and checks show here, asked of GitHub once a minute while Changes is open
async function loadPr(force) {
  const key = cur; if (!key || !force && CH.prk === key && Date.now() - (CH.prt || 0) < 60e3) return; CH.prt = Date.now(); CH.prk = key;
  const { ok, d } = await api('/api/pr?key=' + encodeURIComponent(key)); if (key !== cur) return; CH.pr = ok ? d.pr : null; renderPr();
}
function renderPr() {
  const p = CH.prk === cur ? CH.pr : null, st = { open: 'Open', merged: 'Merged', closed: 'Closed' }, cs = { pass: 'passed', fail: 'failed', wait: 'running', skip: 'skipped' }; $('prs').hidden = !p; if (!p) return $('prs').replaceChildren();
  const n = k => (p.checks || []).filter(c => c.state === k).length;
  $('prs').replaceChildren(h('div', { class: 'prh' }, h('b', {}, `Pull request${p.number ? ' #' + p.number : ''}`), p.state && h('span', { class: 'chip' }, st[p.state] || p.state),
      p.checks?.length && h('span', { class: 'muted' }, [n('pass') && `${n('pass')} passed`, n('fail') && `${n('fail')} failed`, n('wait') && `${n('wait')} running`].filter(Boolean).join(', ')),
      h('a', { class: 'b-ghost sm', href: p.url, target: '_blank', rel: 'noopener noreferrer' }, 'Open on GitHub')),
    p.error ? h('p', { class: 'err' }, p.error) : p.checks?.length ? h('ul', { class: 'prc', 'aria-label': 'Checks' }, ...p.checks.map(c => h('li', { class: 'pc-' + c.state }, h('span', { class: 'pcd', 'aria-hidden': 'true' }),
      c.link ? h('a', { href: c.link, target: '_blank', rel: 'noopener noreferrer' }, c.name) : h('span', {}, c.name), h('span', { class: 'muted' }, cs[c.state])))) : h('p', { class: 'hint' }, 'No checks on it yet.'));
}
$('prgo').onclick = async () => {
  const go = $('prgo'); if (go.disabled) return; go.disabled = $('mgo').disabled = true; CH.err = CH.ok = ''; CH.files = null; renderChg(); say('Pushing the branch and opening a pull request…');
  const key = cur, { ok, d } = await api('/api/pr', { key, title: $('mgsum').value.trim() }); if (key !== cur) return; go.disabled = false;
  if (ok) { CH.ok = d.result; $('mgsum').value = ''; loadPr(true); } else CH.err = d.error || 'Could not open a pull request.';
  CH.j = ''; renderChg(); loadChg(); feedPoll(); go.focus();
};
/* ---- Work: what managers showed with show_work (server work.js), as a gallery and a viewer. Agent files only ever load from /work/, whose
   sandbox CSP gives them an opaque origin, in frames with sandbox="allow-scripts" (never allow-same-origin). Drawn only when its data or You
   change something: a redraw reloads every frame ---- */
const wkNew = () => ({ key: null, d: null, j: '', err: '', v: null, from: null, cmp: null, dev: 'desktop', cm: {}, ans: {}, e: {}, txt: new Map() });
let WK = wkNew(); // d: the last /api/work; v: the viewer { id: item id or null (other files), i: file index }; cmp: [i, j] while comparing; cm: comment drafts, ans: answer forms opened again, e: errors, by item id
const wkWho = id => b && Object.hasOwn(b.cards, id) ? N(id) : id;
const wkSrc = p => `/work/${WK.d.pid}/${p.split('/').map(encodeURIComponent).join('/')}`, wkBase = p => p.slice(p.lastIndexOf('/') + 1);
const wkName = (f, fl) => fl.some(g => g !== f && wkBase(g.path) === wkBase(f.path)) ? f.path.split('/').slice(-2).join('/') : wkBase(f.path); // two home.html: a/home.html, b/home.html
const wkSeen = f => (!f.gone || f.snap) && ['html', 'image', 'text', 'code'].includes(f.type); // what the viewer draws itself, so what Compare offers (a removed file as it was shown too)
async function loadWork() {
  const key = cur; if (!key) return;
  const { ok, d } = await api('/api/work?key=' + encodeURIComponent(key));
  if (key !== cur) return;
  const j = JSON.stringify([ok, d]); if (j === WK.j) return;
  WK.key = key; WK.j = j; WK.d = ok ? d : null; WK.err = ok ? '' : d.error || 'Could not read the work.';
  renderWkN(); if (pane === 'work') keep(renderWork); render(); renderList(); // the chat's and Activity's work cards show its tiles and state
  if (wkGo && WK.d?.items.some(i => i.id === wkGo)) { const id = wkGo; wkGo = null; openWork(id); }
}
// shown to You, not answered, its latest round, by a card that still runs (as the server's Needs you counts it)
const wkWait = () => b && WK.d ? B.workWaiting(WK.d.items).filter(i => runs(i.by)) : [];
let wkGo = null; // a work item Needs you opened in another project: opened once that project's work is loaded
const renderWkN = () => { const n = wkWait().length; $('wkn').textContent = n || ''; $('wkn').hidden = !n; $('pt-work').setAttribute('aria-label', n ? `Work, ${n} waiting for You` : 'Work'); };
const wkPill = i => !i.state && B.workOld(WK.d?.items || [], i) ? h('span', { class: 'st2' }, 'Older round') : i.state === 'ok' ? h('span', { class: 'st2 s-ok' }, 'Approved') : i.state === 'fb' ? h('span', { class: 'st2 s-fb' }, 'Feedback sent') : i.to === 'you' ? h('span', { class: 'st2 s-wait' }, 'Waiting for you') : h('span', { class: 'st2' }, 'With the Boss');
// A file tile: the thumbnail, its name and type, and one button over it that opens the viewer. small: the chat's, with no live page in it
// (the chat is redrawn often, and every redraw would load the page again)
// id: the item, so a tile shows the file as it was shown (its copy); a removed file with a copy still shows, flagged
const wkTile = (f, f0, open, small, fl = [f], id) => { const g = f.gone && !f.snap, u = wkUrl(f, id, false), fl2 = wkFlag(f);
  return h('div', { class: 'wt' + (g ? ' gone' : '') },
  h('div', { class: 'wth' }, g ? 'Removed' : f.type === 'html' && !small ? h('iframe', { sandbox: 'allow-scripts', src: u, loading: 'lazy', tabindex: '-1', 'aria-hidden': 'true', title: f.path, scrolling: 'no' })
    : f.type === 'image' ? h('img', { src: u, alt: '', loading: 'lazy' }) : h('span', { class: 'wic' }, ico('file', small ? 20 : 28, 1.5), f.type)),
  h('div', { class: 'wtn' }, h('span', { title: f.path }, wkName(f, fl)), !small && h('span', { class: 'muted' }, f.type)),
  !small && fl2 && h('p', { class: 'wchg' }, fl2),
  h('button', { type: 'button', class: 'wto', 'data-f': f0, 'aria-label': `Open ${f.path}${g ? ' (removed)' : fl2 ? ` (${fl2.toLowerCase()})` : ''}`, onclick: open })); };
// Approve (a comment is optional) or Send feedback (it needs one). The presenter gets it as a message; it can be answered again
function wkAns(i) {
  const open = !i.state || WK.ans[i.id], tid = 'wc-' + i.id;
  return h('div', { class: 'wa' }, i.state === 'fb' && i.fb && !open && h('p', { class: 'fbq' }, i.fb), wkPinList(i),
    open ? [h('label', { class: 'sr', for: tid }, `Comment on ${i.title}`), h('textarea', { id: tid, 'data-f': 'wc:' + i.id, rows: 2, maxlength: 4000, placeholder: 'A comment for Approve, or what should change', disabled: ro, oninput: e => { WK.cm[i.id] = e.target.value; } }, WK.cm[i.id] || ''),
      h('div', { class: 'acts' }, h('button', { type: 'button', class: 'b-sec sm', 'data-f': 'wok:' + i.id, disabled: ro, onclick: () => wkSend(i, true) }, 'Approve'),
        h('button', { type: 'button', class: 'b-sec sm', 'data-f': 'wfb:' + i.id, disabled: ro, onclick: () => wkSend(i, false) }, 'Send feedback'),
        WK.ans[i.id] && h('button', { type: 'button', class: 'b-ghost sm', 'data-f': 'wno:' + i.id, onclick: () => { delete WK.ans[i.id]; keep(renderWork); } }, 'Cancel'),
        ro && h('span', { class: 'hint', style: 'margin:0' }, 'Switched off: switch the project on to answer.'))]
      : h('button', { type: 'button', class: 'b-ghost sm', 'data-f': 'wag:' + i.id, onclick: () => { WK.ans[i.id] = true; keep(renderWork); vis(`[data-f="${CSS.escape('wc:' + i.id)}"]`)?.focus(); } }, 'Answer again'),
    h('p', { class: 'err', role: 'alert' }, WK.e[i.id] || ''));
}
async function wkSend(i, ok) {
  const text = (WK.cm[i.id] || '').trim(), pins = wkPins[i.id] || [], np = pins.findIndex(p => !p.text.trim()); // pins: Work v2, sent with the answer
  if (np >= 0) { WK.e[i.id] = `Pin ${np + 1} has no note yet: write one or delete the pin.`; return wkPinsDraw(); }
  if (!ok && !text && !pins.length) { WK.e[i.id] = 'Write what should change first, or pin a note to the work, then send it.'; keep(renderWork); return vis(`[data-f="${CSS.escape('wc:' + i.id)}"]`)?.focus(); }
  const r = await api('/api/work', { key: cur, id: i.id, ok, text: text || undefined, pins: pins.length ? pins : undefined });
  if (r.ok) { delete WK.e[i.id]; delete WK.cm[i.id]; delete WK.ans[i.id]; delete wkPins[i.id]; wkPe = null; } else WK.e[i.id] = r.d.error || 'Could not send it.';
  await loadWork(); keep(renderWork); feedPoll();
}
function renderWork() {
  const d = WK.d, G = $('wkg'), V = $('wkv');
  if (WK.v && d && !(WK.v.id ? d.items.find(x => x.id === WK.v.id) : d.other[WK.v.i])) WK.v = null; // gone from the list
  G.hidden = !!(WK.v && d); V.hidden = !(WK.v && d);
  if (WK.v && d) return drawViewer();
  V.replaceChildren();
  if (!d) return G.replaceChildren(h('p', { class: 'sl muted' }, WK.err || (cur ? 'Loading…' : 'No project is switched on.')));
  const tile = (f, fl, id, x) => wkTile(f, `wt:${id ?? ''}:${x}`, () => wkOpen(id, x, `wt:${id ?? ''}:${x}`), false, fl, id), gs = B.workBy(d.items);
  G.replaceChildren(...[h('div', { class: 'wkh' }, h('h1', {}, 'Work'), h('p', { class: 'sl' }, 'Everything your managers showed You, newest first: mockups, images, documents and code. Open a file to look at it, then approve it or send feedback.')),
    !d.items.length && h('p', { class: 'sl muted', style: 'margin-top:16px' }, 'Nothing shown yet. When a lead or the Boss has checked its team\'s work and would sign it off, it shows the files here with show_work, and you answer each piece.'),
    ...gs.map(g => { const c = tone(g.by);
      return h('section', { class: 'wg', 'aria-label': `Shown by ${wkWho(g.by)}` }, h('h2', {}, h('span', { class: 'dot', 'aria-hidden': 'true', style: 'background:' + c }), wkWho(g.by), h('span', { class: 'n' }, String(g.items.length))),
        ...g.items.map(i => h('article', { class: 'wi', style: '--tone:' + c, 'aria-label': i.title, 'data-w': i.id },
          h('div', { class: 'wih' }, h('b', {}, i.title), i.round > 1 && h('span', { class: 'chip' }, 'Round ' + i.round), wkPill(i)),
          h('p', { class: 'wim' }, `${wkWho(i.by)} showed it to ${i.to === 'you' ? 'You' : 'the Boss and You'} · ${new Date(i.t).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}`),
          i.note && h('div', { class: 'wsg' }, h('b', {}, `${wkWho(i.by)}'s suggestion`), h('p', {}, i.note)),
          h('div', { class: 'wts' }, ...i.files.map((f, x) => tile(f, i.files, i.id, x))),
          i.by !== 'boss' && !i.state && h('div', { class: 'acts wbo' }, bossAsk('wboss:' + i.id, `What do you think of "${i.title}" that ${wkWho(i.by)} showed me? Which would you pick, and what would you still improve?`)), wkAns(i)))); }),
    d.other.length > 0 && h('section', { class: 'wg', 'aria-label': 'Other files the team changed' }, h('h2', {}, 'Other files the team changed', h('span', { class: 'n' }, String(d.other.length))),
      h('p', { class: 'sl muted' }, 'In the board worktree, not shown by anyone yet.'), h('div', { class: 'wts' }, ...d.other.map((f, x) => tile(f, d.other, null, x))))].filter(Boolean));
}
// The viewer: one file large, or two side by side (Compare). Arrow keys move through the item's files, Escape goes back to the gallery
function wkOpen(id, i, from) { WK.v = { id, i }; WK.cmp = null; WK.from = from; keep(renderWork); $('wkv').querySelector('[data-f="wvback"]')?.focus(); }
function wkClose() { WK.v = WK.cmp = null; wkSpot = wkRc = wkPe = null; keep(renderWork); /* Work v2: pin mode and round compare end with the viewer (pin drafts stay) */ const f = WK.from && vis(`[data-f="${CSS.escape(WK.from)}"]`); (f || $('wkg')).focus?.(); f?.scrollIntoView({ block: 'nearest' }); }
function openWork(id, i = 0) { WK.v = { id, i }; WK.cmp = null; WK.from = null; setPane('work'); $('wkv').querySelector('[data-f="wvback"]')?.focus(); }
// id: the shown item, so the file shows as it was shown unless live (Work v2: the As shown / Current file switch)
function wkView(f, id, live = wkLive) {
  const u = wkUrl(f, id, live);
  if (f.gone && u === wkSrc(f.path)) return h('div', { class: 'wfb' }, h('p', {}, `${f.path} was removed after it was shown.`));
  const a = (t, dl) => h('a', { class: 'b-sec sm', href: u, target: '_blank', rel: 'noopener', ...(dl && { download: wkBase(f.path) }) }, t);
  if (f.type === 'html') return h('div', { class: 'wfr', 'data-dev': WK.dev }, h('iframe', { sandbox: 'allow-scripts', src: u, title: 'Mockup: ' + f.path }));
  if (f.type === 'image') return h('button', { type: 'button', class: 'wimg', 'aria-pressed': 'false', 'aria-label': `${f.path}: zoom to 100%`, onclick: e => { const z = e.currentTarget, on = z.getAttribute('aria-pressed') !== 'true'; z.setAttribute('aria-pressed', String(on)); z.setAttribute('aria-label', `${f.path}: ${on ? 'fit to the pane' : 'zoom to 100%'}`); } }, h('img', { src: u, alt: f.path }));
  if (f.type === 'text' || f.type === 'code') {
    const t = WK.txt.get(u); // by URL: a copy and the live file can differ
    if (t === undefined) { WK.txt.set(u, null); fetch(u).then(r => r.ok ? r.text() : Promise.reject()).then(x => WK.txt.set(u, x), () => WK.txt.set(u, false)).then(() => { if (pane === 'work' && WK.v) keep(renderWork); }); }
    if (!t) return h('div', { class: 'wfb' }, h('p', {}, t === false ? `Could not read ${f.path}.` : 'Loading…'));
    const c = B.clip(t, 200000);
    return h('pre', { class: 'wpre', tabindex: '0', 'aria-label': f.path }, c.t, c.cut ? `\n\n… Showing the first 200 000 of ${c.cut} characters. Open it in a new tab for all of it.` : '');
  }
  // pdf: the CSP sandbox that keeps agent files away from the board also stops the browser's PDF viewer in a frame, so a link instead
  return h('div', { class: 'wfb' }, h('p', {}, f.type === 'pdf' ? `A PDF can't be shown inside the board: the sandbox that keeps agent files away from it blocks the PDF viewer here.` : `The board can't show this kind of file (${wkBase(f.path)}).`),
    h('div', { class: 'acts' }, a('Open in new tab'), a('Download', true)));
}
function drawViewer() {
  const d = WK.d, it = WK.v.id ? d.items.find(x => x.id === WK.v.id) : null, fl = it ? it.files : d.other, n = fl.length, i = Math.min(WK.v.i, n - 1), f = fl[i], cmp = WK.cmp;
  const can = fl.filter(wkSeen).length >= 2, html = cmp ? cmp.some(x => fl[x].type === 'html') : f.type === 'html', go = dx => { WK.v.i = (i + dx + n) % n; keep(renderWork); };
  const dev = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': 'Width' }, ...[['desktop', 'Desktop'], ['tablet', 'Tablet'], ['phone', 'Phone']].map(([k, t]) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(WK.dev === k), 'data-f': 'wd:' + k,
    onclick: e => { WK.dev = k; e.currentTarget.parentNode.querySelectorAll('[role=radio]').forEach(r => r.setAttribute('aria-checked', String(r === e.currentTarget))); $('wkv').querySelectorAll('.wfr').forEach(x => { x.dataset.dev = k; }); } }, t))); // no redraw: the page keeps its state
  const side = (x, k) => h('div', { class: 'wvs' }, h('label', {}, k ? 'Right' : 'Left', h('select', { 'data-f': 'wcs:' + k, onchange: e => { cmp[k] = +e.target.value; keep(renderWork); } }, ...fl.map((g, y) => wkSeen(g) && h('option', { value: y, selected: y === x }, g.path)).filter(Boolean))), wkView(fl[x], it?.id));
  const pref = cmp && it && (!it.state || WK.ans[it.id]) && h('div', { class: 'acts', style: 'margin:0 0 6px' }, h('span', { class: 'hint', style: 'margin:0' }, 'Add to your comment:'), ...cmp.map(x => h('button', { type: 'button', class: 'b-sec sm', 'data-f': 'wpf:' + x, disabled: ro, onclick: () => {
    const l = 'I prefer ' + fl[x].path, t = (WK.cm[it.id] || '').trimEnd(); if (!t.split('\n').includes(l)) WK.cm[it.id] = (t ? t + '\n' : '') + l; const T = vis(`[data-f="${CSS.escape('wc:' + it.id)}"]`); if (T) { T.value = WK.cm[it.id]; T.focus(); } } }, 'I prefer ' + wkName(fl[x], fl))));
  $('wkv').replaceChildren(...[h('div', { class: 'wvh' },
      h('button', { type: 'button', class: 'b-ghost sm', 'data-f': 'wvback', onclick: wkClose }, ico('left', 14), 'All work'),
      h('h3', { id: 'wvt' }, cmp ? `Compare · ${it.title}` : wkBase(f.path), !cmp && f.path.includes('/') && h('span', { class: 'muted' }, ' ' + f.path.slice(0, f.path.lastIndexOf('/') + 1))),
      !cmp && n > 1 && h('span', { class: 'pos' }, `${i + 1} of ${n}`),
      !cmp && n > 1 && h('button', { type: 'button', class: 'b-ghost x', 'data-f': 'wprev', 'aria-label': 'Previous file', onclick: () => go(-1) }, ico('left', 14)),
      !cmp && n > 1 && h('button', { type: 'button', class: 'b-ghost x', 'data-f': 'wnext', 'aria-label': 'Next file', onclick: () => go(1) }, ico('chev', 14)),
      it && can && h('button', { type: 'button', class: 'b-sec sm', 'data-f': 'wcmp', 'aria-pressed': String(!!cmp), onclick: () => { const v = fl.map((g, y) => y).filter(y => wkSeen(fl[y])); WK.cmp = cmp ? null : [wkSeen(f) ? i : v[0], v.find(y => y !== (wkSeen(f) ? i : v[0]))]; keep(renderWork); } }, 'Compare'),
      html && dev, html && h('button', { type: 'button', class: 'b-ghost sm', 'data-f': 'wrel', onclick: () => $('wkv').querySelectorAll('iframe').forEach(x => { x.src = x.src; }) }, 'Reload'),
      !cmp && h('a', { class: 'b-sec sm', href: wkUrl(f, it?.id), target: '_blank', rel: 'noopener' }, 'Open in new tab')),
    it && wkBar(it, f, cmp, fl),
    h('div', { class: 'wvb' }, ...(cmp ? cmp.map(side) : it && wkRc?.of === it.id ? wkRound(it, f) : [h('div', { class: 'wvs' }, it && wkSpot === it.id && wkPinnable(f) ? wkCanvas(f, it) : wkView(f, it?.id))])),
    it && h('div', { class: 'wvf' }, h('div', { class: 'wih', style: 'margin-bottom:6px' }, h('b', {}, it.title), it.round > 1 && h('span', { class: 'chip' }, 'Round ' + it.round), wkPill(it)), pref, wkAns(it))].filter(Boolean));
  $('wkv').onkeydown = e => { if (cmp || n < 2 || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return; const dx = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (dx) { e.preventDefault(); go(dx); } };
  if (it && wkSpot === it.id) wkPinsDraw(); // the pins over the page, once it is in the pane
}
/* ---- Work v2: each file as it was shown (its copy, GET /work/<pid>/@<id>/, under the same sandbox as the live file) or as it is now, Compare
   with an earlier round, and pins: notes on a spot of a mockup or image, sent with the answer as numbered lines the manager can act on ---- */
// wkLive: show the current files, not the copies; wkRc: comparing with an earlier round { of: this item, id: that one, pick: { this file's path: that round's file index } };
// wkPins: pin drafts by item id [{ path, x, y, w, text }] (x, y, w null: a note on the whole file); wkSpot: the item whose viewer is in pin mode; wkH: its canvas height; wkPe: the open pin box { id, k }
let wkLive = false, wkRc = null, wkPins = {}, wkSpot = null, wkH = 2400, wkPe = null;
const wkUrl = (f, id, live = wkLive) => f.snap && id && !live ? `/work/${WK.d.pid}/@${id}/${f.path.split('/').map(encodeURIComponent).join('/')}` : wkSrc(f.path);
const wkCanPin = it => !!it && (!it.state || !!WK.ans[it.id]) && !ro; // drafts only while the answer form is open
const wkPinsOf = it => wkCanPin(it) ? (wkPins[it.id] ||= []) : it.pins || []; // else: the pins of your last answer, read only
const wkPinnable = f => (f.type === 'html' || f.type === 'image') && !(f.gone && (wkLive || !f.snap));
const wkFlag = f => f.changed ? f.gone ? 'Removed since it was shown' : 'Changed since it was shown' : '';
// The bar under the viewer's header: the flag, As shown / Current file, Compare with round n, and the pin controls
function wkBar(it, f, cmp, fl) {
  const rs = B.workRounds(WK.d.items, it); if (cmp || (wkRc && (wkRc.of !== it.id || !rs.some(r => r.id === wkRc.id)))) wkRc = null; // Compare (alternatives) replaces it
  const rc = wkRc && rs.find(r => r.id === wkRc.id), shown = cmp ? cmp.map(x => fl[x]) : [f], spot = wkSpot === it.id && !cmp && !rc && wkPinnable(f), mine = wkCanPin(it);
  const el = [!cmp && wkFlag(f) && h('span', { class: 'wchg' }, wkFlag(f)), !cmp && !f.snap && h('span', { class: 'wchg' }, 'No copy was kept of this file: it shows as it is now.'),
    shown.some(g => g.snap) && h('div', { class: 'seg', role: 'radiogroup', 'aria-label': 'Version' }, ...[[false, 'As shown'], [true, 'Current file']].map(([v, t]) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(wkLive === v), 'data-f': 'wlv:' + v, onclick: () => { wkLive = v; keep(renderWork); } }, t))),
    rs.length > 0 && !cmp && h('button', { type: 'button', class: 'b-sec sm', 'data-f': 'wrc', 'aria-pressed': String(!!rc), onclick: () => { wkRc = rc ? null : { of: it.id, id: rs[0].id, pick: {} }; keep(renderWork); } }, `Compare with round ${(rc || rs[0]).round}`),
    !cmp && !rc && wkPinnable(f) && (mine || it.pins?.some(p => p.path === f.path && p.x != null)) && h('button', { type: 'button', class: 'b-sec sm', 'data-f': 'wspot', 'aria-pressed': String(spot), onclick: () => { wkSpot = spot ? null : it.id; wkPe = null; keep(renderWork); } }, mine ? 'Comment on a spot' : 'Show pins'),
    !cmp && !rc && mine && h('button', { type: 'button', class: 'b-ghost sm', 'data-f': 'wnote', onclick: () => wkNote(it, f) }, 'Add a note for this file'),
    spot && f.type === 'html' && h('button', { type: 'button', class: 'b-ghost sm', 'data-f': 'wtall', 'aria-label': `Taller canvas, now ${wkH} px`, disabled: wkH >= 20000, onclick: e => {
      wkH = Math.min(wkH + 1600, 20000); $('wkv').querySelector('.wspc iframe').style.height = wkH + 'px'; e.currentTarget.setAttribute('aria-label', `Taller canvas, now ${wkH} px`); e.currentTarget.disabled = wkH >= 20000; } }, 'Taller canvas')].filter(Boolean); // no redraw: the page and the pane's scroll stay
  return el.length ? h('div', { class: 'wvh2' }, ...el) : null;
}
// Compare with an earlier round: that round's copy on the left (the file with the same path, or the one picked), this round on the right
function wkRound(it, f) {
  const rs = B.workRounds(WK.d.items, it), p = rs.find(r => r.id === wkRc.id), same = p.files.findIndex(g => g.path === f.path), pk = wkRc.pick[f.path];
  const x = pk ?? (same >= 0 ? same : Math.max(0, p.files.findIndex(wkSeen))), pf = p.files[x];
  return [h('div', { class: 'wvs' }, h('div', { class: 'wrcl' },
      rs.length > 1 ? h('label', {}, 'Earlier round', h('select', { 'data-f': 'wrr', onchange: e => { wkRc = { ...wkRc, id: e.target.value, pick: {} }; keep(renderWork); } }, ...rs.map(r => h('option', { value: r.id, selected: r.id === p.id }, 'Round ' + r.round)))) : h('span', {}, 'Round ' + p.round),
      h('label', {}, 'File', h('select', { 'data-f': 'wrf', onchange: e => { wkRc.pick[f.path] = +e.target.value; keep(renderWork); } }, ...p.files.map((g, y) => h('option', { value: y, selected: y === x }, g.path))))),
    same < 0 && pk == null && h('p', { class: 'wchg' }, `Round ${p.round} has no ${f.path}. Pick the file to compare it with.`),
    !pf.snap && h('p', { class: 'wchg' }, `No copy of round ${p.round} was kept, so this is the file as it is now.`), wkView(pf, p.id, false)),
    h('div', { class: 'wvs' }, h('div', { class: 'wrcl' }, h('span', {}, `Round ${it.round}, this one`)), wkView(f, it.id))];
}
// Pin mode: the mockup on a tall canvas the pane scrolls (a sandboxed frame cannot tell the page where it is scrolled, so the frame never scrolls
// and a pin stays on its spot); a clear layer over it takes the click. x: share of the width, y: px from the top, w: the width it was shown at
function wkCanvas(f, it) {
  const html = f.type === 'html', mine = wkCanPin(it), u = wkUrl(f, it.id);
  const c = h('div', { class: 'wspc' + (html ? '' : ' im'), ...(html && { 'data-dev': WK.dev }) },
    html ? h('iframe', { sandbox: 'allow-scripts', src: u, title: 'Mockup: ' + f.path, scrolling: 'no', tabindex: '-1', style: `height:${wkH}px` }) : h('img', { src: u, alt: f.path, onload: () => wkPinsDraw() }),
    mine && h('div', { class: 'wspo', 'aria-hidden': 'true', onclick: e => wkDrop(e, c, f, it) }), h('div', { class: 'wspl' }));
  const say = !mine ? 'Your pins from your last answer. A pin sits where you placed it; at another width the page may lay out differently, so it can be off its spot.'
    : html ? 'Click the page to pin a note to that spot. A pin marks a point on the page as laid out at this width, measured from its top. While you pin, the page takes no clicks and this pane scrolls instead of the page; if the page is cut off at the bottom, use Taller canvas.'
    : 'Click the image to pin a note to that spot. A pin marks a point on the image as shown at this width.';
  return h('div', { class: 'wsp' }, h('p', { class: 'hint' }, say), c);
}
function wkDrop(e, c, f, it) {
  const l = wkPins[it.id] ||= [], r = c.firstChild.getBoundingClientRect(), W = Math.round(r.width);
  if (l.length >= 30) { WK.e[it.id] = 'At most 30 pins: delete one to add another.'; return wkPinsDraw(); }
  l.push({ path: f.path, x: Math.round(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * 1000) / 1000, y: Math.max(0, Math.round(e.clientY - r.top)), w: W, text: '' });
  wkPe = { id: it.id, k: l.length - 1 }; wkPinsDraw(); wkFocusPe();
}
function wkNote(it, f) {
  const l = wkPins[it.id] ||= [];
  if (l.length >= 30) { WK.e[it.id] = 'At most 30 pins: delete one to add another.'; return wkPinsDraw(); }
  l.push({ path: f.path, x: null, y: null, w: null, text: '' }); wkPe = { id: it.id, k: l.length - 1 }; wkPinsDraw(); wkFocusPe();
}
const wkFocusPe = () => wkPe && vis(`[data-f="${CSS.escape(`wpt:${wkPe.id}:${wkPe.k}`)}"]`)?.focus();
// The pin box: in the canvas next to its pin, or in the list for a note on the whole file. Enter or Done keeps it, Escape closes it (an empty one goes)
function wkBox(it, k, cls, style) {
  const p = wkPins[it.id][k], id = `wpt-${it.id}-${k}`;
  return h('div', { class: cls, ...(style && { style }) }, h('label', { class: 'sr', for: id }, `Note for pin ${k + 1}`),
    h('textarea', { id, 'data-f': `wpt:${it.id}:${k}`, rows: 2, maxlength: 500, placeholder: p.x == null ? 'A note on the whole file' : 'What should change here?', oninput: e => { p.text = e.target.value; },
      onkeydown: e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); wkPeEnd(it, k, false); } else if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); wkPeEnd(it, k, false); } } }, p.text),
    h('div', { class: 'acts' }, h('button', { type: 'button', class: 'b-sec sm', 'data-f': `wpd:${it.id}:${k}`, onclick: () => wkPeEnd(it, k, false) }, 'Done'),
      h('button', { type: 'button', class: 'b-ghost sm', 'data-f': `wpx:${it.id}:${k}`, onclick: () => wkPeEnd(it, k, true) }, 'Delete pin')));
}
function wkPeEnd(it, k, del) {
  const l = wkPins[it.id] || [], p = l[k], spot = p?.x != null, gone = del || !p?.text.trim();
  if (gone) l.splice(k, 1); else p.text = p.text.trim();
  wkPe = null; delete WK.e[it.id]; wkPinsDraw();
  vis(`[data-f="${CSS.escape(gone ? (spot ? 'wspot' : 'wnote') : spot ? `wpin:${it.id}:${k}` : `wpe:${it.id}:${k}`)}"]`)?.focus();
}
// Redraw the pins only (never the page: that would reload it and lose the pane's scroll): the layer over the canvas and every pin list in the viewer
function wkPinsDraw() {
  if (!WK.v) return keep(renderWork);
  const it = WK.v.id && WK.d?.items.find(x => x.id === WK.v.id);
  $('wkv').querySelectorAll('[data-pl]').forEach(e => { const i = WK.d.items.find(x => x.id === e.dataset.pl); if (i) e.replaceWith(wkPinList(i)); });
  $('wkv').querySelectorAll('.wa .err').forEach(e => { e.textContent = it && WK.e[it.id] || ''; });
  const c = $('wkv').querySelector('.wspc'); if (!c || !it) return;
  const f = it.files[Math.min(WK.v.i, it.files.length - 1)], img = f.type === 'image', W = c.firstChild.clientWidth, mine = wkCanPin(it), at = p => img ? p.y * W / p.w : p.y; // an image scales with the pane; a page keeps its px
  c.querySelector('.wspl').replaceChildren(...wkPinsOf(it).flatMap((p, k) => p.path !== f.path || p.x == null ? [] : [
    mine ? h('button', { type: 'button', class: 'wpin', 'data-f': `wpin:${it.id}:${k}`, style: `left:${p.x * 100}%;top:${at(p)}px`, 'aria-label': `Pin ${k + 1}: ${p.text || 'no note yet'}`, onclick: () => { wkPe = { id: it.id, k }; wkPinsDraw(); wkFocusPe(); } }, String(k + 1))
      : h('span', { class: 'wpin ro', 'data-f': `wpin:${it.id}:${k}`, role: 'img', style: `left:${p.x * 100}%;top:${at(p)}px`, 'aria-label': `Pin ${k + 1}: ${p.text}`, title: p.text }, String(k + 1)),
    mine && wkPe?.id === it.id && wkPe.k === k && wkBox(it, k, 'wpe', `left:min(${p.x * 100}%, calc(100% - 260px));top:${at(p) + 16}px`)].filter(Boolean)));
}
// The pins next to the comment box: yours while the answer is open (show, edit, delete), else those of your last answer (show)
function wkPinList(it) {
  const mine = wkCanPin(it), l = wkPinsOf(it), nm = p => wkName(it.files.find(f => f.path === p.path) || { path: p.path }, it.files);
  return h('div', { class: 'wpl', 'data-pl': it.id }, ...(!l.length ? [] : [h('p', { class: 'wplh' }, mine ? `Pinned notes, sent with your answer (${l.length})` : 'Pinned notes in your last answer'),
    h('ol', {}, ...l.map((p, k) => h('li', {}, h('span', { class: 'wpn', 'aria-hidden': 'true' }, String(k + 1)), ...(mine && p.x == null && wkPe?.id === it.id && wkPe.k === k ? [wkBox(it, k, 'wpe in')] : [
      h('span', { class: 'wpt' }, h('span', { class: 'sr' }, `Pin ${k + 1}: `), h('span', { class: 'muted' }, `${nm(p)} · ${p.x == null ? 'whole file' : `${Math.round(p.x * 100)}% across, ${p.y} px down`} · `), p.text || h('i', {}, 'no note yet')),
      p.x != null && h('button', { type: 'button', class: 'b-ghost sm', 'data-f': `wps:${it.id}:${k}`, 'aria-label': `Show pin ${k + 1}`, onclick: () => wkShowPin(it, k, false, `wps:${it.id}:${k}`) }, 'Show'),
      mine && h('button', { type: 'button', class: 'b-ghost sm', 'data-f': `wpe:${it.id}:${k}`, 'aria-label': `Edit pin ${k + 1}`, onclick: () => wkShowPin(it, k, true, `wpe:${it.id}:${k}`) }, 'Edit'),
      mine && h('button', { type: 'button', class: 'b-ghost sm', 'data-f': `wpr:${it.id}:${k}`, 'aria-label': `Delete pin ${k + 1}`, onclick: () => { l.splice(k, 1); wkPe = null; wkPinsDraw(); (vis(`[data-f="${CSS.escape(`wpr:${it.id}:${Math.min(k, l.length - 1)}`)}"]`) || vis('[data-f="wnote"]') || vis(`[data-f="${CSS.escape('wc:' + it.id)}"]`))?.focus(); } }, 'Delete')]))))]));
}
// Show (or edit) a pin: its file in the viewer in pin mode, scrolled to it; a note on the whole file is edited in the list
function wkShowPin(it, k, edit, from) {
  const p = wkPinsOf(it)[k], x = it.files.findIndex(f => f.path === p.path);
  wkPe = edit ? { id: it.id, k } : null;
  if (p.x == null) { wkPinsDraw(); return wkFocusPe(); }
  if (!(pane === 'work' && WK.v?.id === it.id && WK.v.i === x && wkSpot === it.id && !WK.cmp && !wkRc)) {
    const back = WK.v ? WK.from : from; WK.v = { id: it.id, i: x }; WK.cmp = wkRc = null; wkSpot = it.id; WK.from = back;
    if (pane !== 'work') setPane('work'); else keep(renderWork);
  } else wkPinsDraw();
  const m = vis(`[data-f="${CSS.escape(`wpin:${it.id}:${k}`)}"]`); if (!m) return;
  m.scrollIntoView({ block: 'center' }); m.classList.add('on'); setTimeout(() => m.classList.remove('on'), 2400);
  if (edit) wkFocusPe(); else if (m.tagName === 'BUTTON') m.focus();
}
/* ---- Skills: every card with a file against every skill held or installed. A cell stages its change like a drag or Give to does (B.stage,
   one review). The table is rebuilt only when its rows or columns change; a toggle only updates the cells and row lines (900 cells stay quick) ---- */
const SK = { show: 'all', key: '', at: [0, 0], cells: [], rows: [], cols: [], open: new Set() }; // at: the cell with tabindex 0 (roving); cells[r][c]: its button; open: rows whose detail shows
// What the board measured about each agent's calls and Skill tool use (/api/skilluse). Skills are preloaded, so a skill never loaded with the
// Skill tool may still be used: nothing here is a reason to remove a skill, it only shows what was seen
let SU = null, suKey = null;
async function loadSU() { const key = cur; if (!key) return; const { ok, d } = await api('/api/skilluse?key=' + encodeURIComponent(key)); if (key !== cur || !ok) return; const j = JSON.stringify(d); if (j !== suKey) { suKey = j; SU = d; if (pane === 'skills') keep(renderSkills); } }
const suDate = t => new Date(t).toLocaleDateString([], { dateStyle: 'medium' });
function skDetail(id) {
  const u = SU?.cards?.[id], k = b.cards[id], w = skWeight(id), par = b.parent[id];
  if (!SU) return [h('p', {}, 'Loading what was measured…')];
  if (k !== 'agent' || u?.na) return [h('p', {}, `Its skills are part of its prompt (~${fmtU(w)} tokens ${skWhen(id)}), so it never calls them: there is nothing to count.`)];
  if (!SU.since || !u) return [h('p', {}, 'No calls recorded yet.')];
  const used = Object.entries(u.used || {}).sort((x, y) => y[1].n - x[1].n), ask = runs(par) && !ro;
  return [u.turns ? h('p', {}, `Called ${u.turns} time${u.turns === 1 ? '' : 's'} since ${suDate(SU.since)}. Its skills cost ~${fmtU(w)} tokens per call, so ~${fmtU(w * u.turns)} so far.`)
      : h('p', {}, `Never called since ${suDate(SU.since)}.`, ' ', par && h('button', { type: 'button', class: 'b-sec sm', 'data-f': 'suask:' + id, disabled: !ask, title: ask ? null : ro ? 'Switched off' : `${N(par)} does not run now: it needs a line up to You.`,
        onclick: () => { openTalk(par); fillBox(`${id} has not been called since ${suDate(SU.since)}. Do we still need it?`); } }, `Ask ${N(par)} about it…`)),
    used.length > 0 && h('p', {}, 'Loaded with the Skill tool: ' + used.map(([s, x]) => `${B.skillName(s)} ×${x.n}`).join(', ') + '.'),
    Array.isArray(u.extra) && h('div', { class: 'acts', style: 'margin-top:4px;align-items:center' }, h('span', {}, 'Picked up on demand, not in its file:'), // the stream shape behind this is not confirmed everywhere: an empty list is "none seen"
      ...(u.extra.length ? u.extra.map(x => !hand ? h('span', { class: 'chip', title: x }, B.skillName(x)) : h('button', { type: 'button', class: 'b-sec sm', 'data-f': `suadd:${id}:${x}`, 'aria-label': `Stage adding ${x} to ${N(id)}`, disabled: ro, onclick: () => stageSk(id, x, true) }, `+ ${B.skillName(x)}`)) : [h('span', { class: 'muted' }, 'none seen')]))];
}
function skRows() { // Boss first, then each lead and its agents, then the rest (bench, not connected, found files)
  const has = id => id !== 'you' && !pend.has(id) && files[id], ids = Object.keys(b.cards).filter(has), out = [], put = id => { if (has(id) && !out.includes(id)) out.push(id); };
  put('boss'); ids.filter(id => b.cards[id] === 'lead').sort().forEach(l => { put(l); ids.filter(a => b.parent[a] === l).sort().forEach(put); });
  ids.filter(a => b.parent[a] === 'boss').sort().forEach(put); ids.sort().forEach(put); return out;
}
function skCols(rows) { // installed skills grouped like the Library (this project, Personal, each plugin), then held names nothing installed matches
  const inst = (skl || []).map(s => ({ id: s.id, name: s.name, t: s.t, g: s.kind === 'proj' ? 'This project' : s.kind === 'p' ? 'Personal' : s.id.slice(0, s.id.indexOf(':')) }));
  const held = [...new Set(rows.flatMap(id => B.staged(files[id].fields?.skills || [], stg[id])))], lost = held.filter(e => !inst.some(s => lbHas([e], s.id))).map(e => ({ id: e, name: B.skillName(e), t: 0, g: 'Not installed' }));
  const rank = g => g === 'This project' ? 0 : g === 'Personal' ? 1 : g === 'Not installed' ? 3 : 2;
  return [...inst, ...lost].sort((x, y) => rank(x.g) - rank(y.g) || x.g.localeCompare(y.g));
}
// a cell: its state (on: in the file; pend: staged add; gone: staged removal; off), the file entry it matches, and why it can't change now
function skCell(id, s) {
  const f = files[id].fields?.skills || [], e = f.find(x => lbHas([x], s.id)), st = stg[id], a = B.stagedOf(st, s.id); // a staged bare tdd is this superp:tdd column's
  const v = a ? 'pend' : e && st?.del.includes(e) ? 'gone' : e ? 'on' : 'off', why = v === 'off' ? whyGive(id, s.id) : v === 'on' ? noStage(id) : null; // undoing a staged change is always allowed
  return { v, e: a || e, why };
}
const skWeight = id => (skl || []).filter(s => lbHas(B.staged(files[id].fields?.skills || [], stg[id]), s.id)).reduce((a, s) => a + s.t, 0);
function skLineOf(id) { // every skills: entry is loaded in full: into a manager's every turn, into an agent at every call (skTok)
  const n = B.staged(files[id].fields?.skills || [], stg[id]).length, w = skWeight(id), when = skWhen(id);
  return [`${n} skill${n === 1 ? '' : 's'}${n ? ` · ~${fmtU(w)} tok ${when}` : ''}`, w > 20000 ? `Skill text is large: about ${fmtU(w)} tokens, loaded in full ${when}` : null,
    `${n} skill${n === 1 ? '' : 's'}, about ${fmtU(w)} tokens of skill text (the Library's estimate), with staged changes. ${b.cards[id] === 'agent' ? 'An agent gets all of it at the start of every call.' : 'A manager has it in its prompt, so in every turn.'}`];
}
function renderSkills() {
  const M = $('skm');
  renderKits();
  if (!b || !skl) { SK.key = ''; return M.replaceChildren(h('p', { class: 'sl muted' }, !cur ? 'No project is switched on.' : 'Loading…')); }
  const rows = skRows(), q = $('skq').value.trim().toLowerCase(), all = skCols(rows);
  const held = s => rows.some(id => skCell(id, s).v !== 'off'), cols = all.filter(s => (!q || (s.id + ' ' + s.name).toLowerCase().includes(q)) && (SK.show === 'all' || (SK.show === 'held') === held(s)));
  $('skh').textContent = `${rows.length} card${rows.length === 1 ? '' : 's'} with a file · ${cols.length} of ${all.length} skills shown · ${all.filter(s => !held(s)).length} installed that nobody holds. ` + (hand ? 'A cell stages its change; nothing is written until Review and write.' : 'Who holds what. Skills are changed by talking to the lead, or by switching Edit skills by hand on.');
  $('sku').textContent = !SU ? '' : SU.since ? `Agent calls counted since ${suDate(SU.since)}. Open a card's name for what was measured. Every skill in a file loads in full: a manager's each turn, an agent's on every call.` : 'No agent calls recorded yet. Every skill in a file loads in full: a manager\'s each turn, an agent\'s on every call.';
  const key = JSON.stringify([cur, rows, cols.map(s => s.id), rows.map(id => b.cards[id]), [...SK.open], SK.open.size ? [suKey, ro] : 0, hand, !hand && rows.map(id => skAsk(id))]);
  if (key !== SK.key) { // the rows or columns changed: build the table again
    const om = M.querySelector('.gm')?.dataset.id, omi = om ? [...M.querySelectorAll('.gm [role=menuitem]')].indexOf(document.activeElement) : -1, ae = document.activeElement; // a row menu open now opens again on the new table
    SK.key = key; SK.rows = rows; SK.cols = cols; SK.at = [Math.min(SK.at[0], rows.length - 1), Math.min(SK.at[1], cols.length - 1)];
    if (!rows.length || !cols.length) { SK.cells = []; return M.replaceChildren(h('p', { class: 'sl muted' }, !rows.length ? 'No card has an agent file yet. Write one in a card\'s Setup.' : SK.show === 'none' && !q ? 'Every installed skill is held by some card.' : 'No skill matches.')); }
    const gs = []; cols.forEach(s => { const g = gs[gs.length - 1]; if (g?.g === s.g) g.n++; else gs.push({ g: s.g, n: 1 }); });
    SK.cells = rows.map(() => []);
    const tb = h('tbody', {}, ...rows.map((id, r) => { const k = b.cards[id];
      return [h('tr', { class: k === 'lead' || k === 'boss' ? 'lead' : '' }, dropOn(h('th', { scope: 'row', class: 'cn' }, h('div', { class: 'skr' }, h('span', { class: 'dot', 'aria-hidden': 'true', style: 'background:' + dc(B.deptOf(id, k))[0] }),
        h('span', {}, h('button', { type: 'button', class: 'skn' + (k === 'agent' ? ' ag' : ''), 'data-f': 'skn:' + id, 'aria-expanded': String(SK.open.has(id)), 'aria-controls': 'skd-' + id, title: 'What was measured for ' + N(id),
          onclick: () => { if (SK.open.has(id)) SK.open.delete(id); else SK.open.add(id); loadSU(); keep(renderSkills); } }, N(id)), h('small', { 'data-l': id })), h('span', { class: 'pill', 'data-w': id, hidden: true }, 'Large'),
        files[id].fields && (loCards(id).length > 0 || files[id].fields.skills?.length > 0 || !hand && skAsk(id)[0]) && h('button', { type: 'button', class: 'b-ghost x skmb', 'data-f': 'skm:' + id, 'aria-label': `More for ${N(id)}`, 'aria-haspopup': 'menu', 'aria-expanded': 'false', onclick: e => skMenu(e.currentTarget, id) }, ico('more', 14)))), id),
        ...cols.map((s, c) => h('td', {}, SK.cells[r][c] = hand ? h('button', { type: 'button', class: 'skc', tabindex: '-1', 'data-r': r, 'data-c': c, 'data-f': `skc:${id}|${s.id}`, onclick: () => skToggle(id, s) }, h('i', { 'aria-hidden': 'true' }))
          : h('span', { class: 'skc ro', role: 'img', 'data-r': r, 'data-c': c, 'data-f': `skc:${id}|${s.id}` }, h('i', { 'aria-hidden': 'true' }))))), // a picture of who holds what: nothing to press
        SK.open.has(id) && h('tr', { class: 'skd' }, h('td', { colspan: cols.length + 1, id: 'skd-' + id }, h('div', { class: 'skdi', role: 'group', 'aria-label': 'Measured for ' + N(id) }, ...skDetail(id).filter(Boolean))))]; }));
    M.replaceChildren(h('table', { class: 'skg', role: hand ? 'grid' : null, 'aria-label': 'Skills by card', onkeydown: hand ? skKey : null },
      h('thead', {}, h('tr', {}, h('th', { class: 'cn', 'aria-hidden': 'true' }), ...gs.map(g => h('th', { colspan: g.n, scope: 'colgroup', title: g.g }, g.g))),
        h('tr', {}, h('th', { class: 'cn', scope: 'col' }, h('span', { class: 'sr' }, 'Card')), ...cols.map(s => h('th', { scope: 'col', title: `${s.id}${s.t ? ` · ~${fmtU(s.t)} tokens` : ''} · ${s.g}` }, h('span', { class: 'skh' }, s.name))))), tb));
    const mb = om && M.querySelector(`[data-f="${CSS.escape('skm:' + om)}"]`); if (mb) { skMenu(mb, om); if (omi >= 0) mb.closest('th').querySelectorAll('[role=menuitem]')[omi]?.focus(); else if (ae?.isConnected) ae.focus(); } // with its focus (a loadSU result rebuilds it)
  }
  // every cell and row line from the current state: cheap attribute writes, no rebuild
  SK.rows.forEach((id, r) => { SK.cols.forEach((s, c) => { const x = skCell(id, s), el = SK.cells[r][c];
      const lab = hand ? `${s.id} for ${N(id)}${x.v === 'pend' ? ', staged to add' : x.v === 'gone' ? ', staged to remove' : ''}` : `${N(id)} ${x.v === 'off' ? 'does not hold' : 'holds'} ${s.id}${x.v === 'pend' ? ' (staged to add)' : x.v === 'gone' ? ' (staged to remove)' : ''}`;
      if (!hand) { el.dataset.s = x.v; if (el.getAttribute('aria-label') !== lab) { el.setAttribute('aria-label', lab); el.title = lab; } return; }
      if (el.dataset.s !== x.v) { el.dataset.s = x.v; el.setAttribute('aria-pressed', String(x.v === 'on' || x.v === 'pend')); }
      if (el.getAttribute('aria-label') !== lab) el.setAttribute('aria-label', lab);
      if ((el.getAttribute('aria-disabled') === 'true') !== !!x.why) { if (x.why) el.setAttribute('aria-disabled', 'true'); else el.removeAttribute('aria-disabled'); }
      const t = x.why ? `Can't change: ${x.why[1]}` : lab; if (el.title !== t) el.title = t; });
    const [l, big, tt] = skLineOf(id), sm2 = M.querySelector(`[data-l="${CSS.escape(id)}"]`), pw = M.querySelector(`[data-w="${CSS.escape(id)}"]`);
    if (sm2 && sm2.textContent !== l) { sm2.textContent = l; sm2.title = tt; } if (pw) { pw.hidden = !big; pw.title = big || ''; } });
  const [ar, ac] = SK.at; SK.cells.flat().forEach(el => { if (el.tabIndex === 0) el.tabIndex = -1; }); if (SK.cells[ar]?.[ac]) SK.cells[ar][ac].tabIndex = 0;
}
function skToggle(id, s) {
  const x = skCell(id, s);
  if (x.v !== 'off') stageSk(id, x.e, x.v === 'gone'); else stageSk(id, s.id, true); // stageSk shows the reason when refused
}
// The grid's keys: arrows move (roving tabindex), Home / End to the row's ends, Ctrl+Home / Ctrl+End to the corners; Space and Enter press the cell
function skKey(e) {
  const t = e.target.closest('.skc'); if (!t) return;
  let r = +t.dataset.r, c = +t.dataset.c; const R = SK.rows.length - 1, C = SK.cols.length - 1;
  const mv = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key];
  if (mv) { r = Math.max(0, Math.min(R, r + mv[0])); c = Math.max(0, Math.min(C, c + mv[1])); } else if (e.key === 'Home') { c = 0; if (e.ctrlKey) r = 0; } else if (e.key === 'End') { c = C; if (e.ctrlKey) r = R; } else return;
  e.preventDefault(); SK.cells[SK.at[0]]?.[SK.at[1]]?.setAttribute('tabindex', '-1'); SK.at = [r, c]; const n = SK.cells[r][c]; n.tabIndex = 0; n.focus();
}
$('skm').addEventListener('focusin', e => { const t = e.target.closest('.skc'); if (t) SK.at = [+t.dataset.r, +t.dataset.c]; });
// A row's menu: Copy skills from…, Compare with… (both open the loadout dialog). Arrows move, Escape and Tab close it
function skMenu(btn, id) {
  const open = document.querySelector('.skg .gm'), was = open?.dataset.id;
  if (open) { open.closest('th')?.classList.remove('mo'); open.remove(); document.querySelectorAll('.skmb[aria-expanded=true]').forEach(x => x.setAttribute('aria-expanded', 'false')); }
  if (was === id) return btn.focus();
  const th = btn.closest('th'), close = f => { m.remove(); th.classList.remove('mo'); btn.setAttribute('aria-expanded', 'false'); if (f) btn.focus(); };
  const it = (t, mode) => h('button', { type: 'button', role: 'menuitem', tabindex: '-1', onclick: () => { close(); openLo(id, mode, 'skm:' + id); } }, t);
  const m = h('div', { class: 'gm', role: 'menu', 'aria-label': `More for ${N(id)}`, 'data-id': id, onkeydown: e => { const l = [...m.querySelectorAll('[role=menuitem]')], i = l.indexOf(document.activeElement), d = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (d) { e.preventDefault(); l[(i + d + l.length) % l.length].focus(); } else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); l[e.key === 'Home' ? 0 : l.length - 1].focus(); }
    else if (e.key === 'Escape' || e.key === 'Tab') { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); } close(true); } } },
    ...(!hand && skAsk(id)[0] ? [h('button', { type: 'button', role: 'menuitem', tabindex: '-1', 'aria-disabled': skAsk(id)[1] ? 'true' : null, title: skAsk(id)[1], onclick: () => { if (skAsk(id)[1]) return; close(); askAbout(skAsk(id)[0], skAskText(id, skAsk(id)[0])); } }, `Talk to ${N(skAsk(id)[0])} about ${id === skAsk(id)[0] ? 'its own' : N(id) + '\'s'} skills…`)] : []),
    ...(ro || !hand ? [] : [it('Copy skills from…', 'copy')]), it('Compare with…', 'cmp'),
    files[id]?.fields?.skills?.length > 0 && h('button', { type: 'button', role: 'menuitem', tabindex: '-1', onclick: () => { close(); kitDlg('save', id, 'skm:' + id); } }, 'Save as kit…'));
  th.classList.add('mo'); th.append(m); btn.setAttribute('aria-expanded', 'true'); m.querySelector('[role=menuitem]').focus();
}
document.addEventListener('click', e => { const m = document.querySelector('.skg .gm'); if (m && !e.target.closest('.skg .gm, .skmb')) { m.closest('th')?.classList.remove('mo'); document.querySelectorAll('.skmb[aria-expanded=true]').forEach(x => x.setAttribute('aria-expanded', 'false')); m.remove(); } });
/* ---- Team templates: a manager's team one level down (/api/templates, every project). Applying one makes a normal pending proposal for a
   manager here, which the usual review writes. Drawn only when its own state changes: a redraw would wipe a name being typed ---- */
const TP = { list: null, key: '', save: null, apply: null, del: null, err: '', busy: false }; // save: { name } being typed; apply: { name, card }; del: name
async function loadTpl() { const { ok, d } = await api('/api/templates'); if (ok) { TP.list = d.templates; if (pane === 'team') keep(renderTpl); } }
function renderTpl() {
  if (!tok || !b) return;
  const k = b.cards[tk], kids = Object.keys(b.parent).filter(x => b.parent[x] === tk && ['lead', 'agent'].includes(b.cards[x])), mgr = ['boss', 'lead'].includes(k);
  const key = JSON.stringify([tk, k, kids, { ...TP, key: 0 }, ro, Object.keys(b.cards).filter(runs)]); if (key === TP.key) return; TP.key = key; // not TP.key itself: it would nest every time
  const ex = TP.save && TP.list?.find(t => t.name === TP.save.name.trim()), when = t => new Date(t).toLocaleDateString([], { dateStyle: 'medium' });
  const draw = () => { TP.key = ''; keep(renderTpl); };
  const targets = t => Object.keys(b.cards).filter(x => b.cards[x] === t.kind && runs(x)).sort();
  $('ttpl').replaceChildren(...[h('div', { class: 'sh' }, h('h2', {}, 'Templates'), TP.list && h('span', { class: 'n' }, String(TP.list.length))),
    h('p', { class: 'sl muted' }, 'A manager\'s team, saved to use again in any project: the cards right under it, with their models, tools, skills and instructions.'),
    mgr && (TP.save ? h('div', { class: 'tplf', role: 'group', 'aria-label': 'Save this team as a template' },
        h('label', {}, 'Name', h('input', { type: 'text', maxlength: 40, spellcheck: 'false', 'data-f': 'tpn', value: TP.save.name, oninput: e => { TP.save.name = e.target.value; TP.err = ''; const x = TP.list?.find(t => t.name === e.target.value.trim()); const go = $('ttpl').querySelector('[data-f="tpsave"]'); go.textContent = x ? 'Replace template' : 'Save template'; $('tpex').textContent = x ? `A template named ${x.name} exists (${x.members.length} members, from ${x.from}). Saving replaces it.` : ''; } })),
        h('button', { type: 'button', class: 'b-sec sm', 'data-f': 'tpsave', disabled: TP.busy, onclick: () => tplSave() }, ex ? 'Replace template' : 'Save template'),
        h('button', { type: 'button', class: 'b-ghost sm', 'data-f': 'tpno', onclick: () => { TP.save = null; TP.err = ''; draw(); vis('[data-f="tpopen"]')?.focus(); } }, 'Cancel'),
        h('p', { id: 'tpex', class: 'warn', style: 'width:100%;font-size:12px' }, ex ? `A template named ${ex.name} exists (${ex.members.length} members, from ${ex.from}). Saving replaces it.` : ''))
      : h('div', { class: 'acts' }, h('button', { type: 'button', class: 'b-sec sm', 'data-f': 'tpopen', disabled: !kids.length, title: kids.length ? null : 'Nobody reports to it yet', onclick: () => { TP.save = { name: `${N(tk)} team` }; TP.err = ''; draw(); vis('[data-f="tpn"]')?.focus(); } }, 'Save this team as a template…'))),
    TP.err && h('p', { class: 'err', role: 'alert' }, TP.err),
    !TP.list ? h('p', { class: 'sl muted' }, 'Loading…') : !TP.list.length ? h('p', { class: 'sl muted' }, 'None yet. Save a team from the Boss or a lead, then apply it to a manager here or in another project.') : null,
    ...(TP.list || []).map(t => { const ap = TP.apply?.name === t.name, ts = targets(t), dl = TP.del === t.name;
      return h('div', { class: 'tpl', role: 'group', 'aria-label': 'Template ' + t.name }, h('div', { class: 'tplh' }, h('b', {}, t.name), h('span', { class: 'chip' }, t.kind === 'boss' ? 'Boss team' : 'lead team'), h('span', { class: 'muted' }, `from ${t.from} · ${when(t.t)}`)),
        h('div', { class: 'tplm' }, ...t.members.map(m => h('div', {}, h('span', { class: 'mono' }, m.name), h('span', { class: 'chip' }, m.kind), h('span', { class: 'chip' }, m.model), ...m.skills.map(x => h('span', { class: 'chip', title: x }, B.skillName(x)))))),
        t.kind === 'boss' && h('p', { class: 'hint' }, 'Its leads come first; apply a lead template to each lead for its agents.'),
        ap ? h('div', { class: 'tplf' }, h('label', {}, 'Apply to', h('select', { 'data-f': 'tpt:' + t.name, onchange: e => { TP.apply.card = e.target.value; } }, ...ts.map(x => h('option', { value: x, selected: x === TP.apply.card }, N(x))))),
            h('button', { type: 'button', class: 'b-sec sm', 'data-f': 'tpgo:' + t.name, disabled: ro || TP.busy || !ts.length, onclick: () => tplApply(t.name) }, 'Make the proposal'),
            h('button', { type: 'button', class: 'b-ghost sm', 'data-f': 'tpano:' + t.name, onclick: () => { TP.apply = null; TP.err = ''; draw(); vis(`[data-f="${CSS.escape('tpa:' + t.name)}"]`)?.focus(); } }, 'Cancel'),
            !ts.length && h('p', { class: 'hint', style: 'width:100%' }, `No ${t.kind === 'boss' ? 'Boss' : 'lead'} here reaches You, so none can take it.`))
          : dl ? h('div', { class: 'tplf' }, h('span', {}, `Delete template ${t.name}? Teams made from it stay as they are.`),
            h('button', { type: 'button', class: 'b-danger', 'data-f': 'tpdgo:' + t.name, disabled: TP.busy, onclick: () => tplDel(t.name) }, 'Delete template'),
            h('button', { type: 'button', class: 'b-ghost sm', 'data-f': 'tpdno:' + t.name, onclick: () => { TP.del = null; draw(); vis(`[data-f="${CSS.escape('tpd:' + t.name)}"]`)?.focus(); } }, 'Cancel'))
          : h('div', { class: 'acts' }, h('button', { type: 'button', class: 'b-sec sm', 'data-f': 'tpa:' + t.name, disabled: ro, onclick: () => { TP.apply = { name: t.name, card: ts.includes(tk) ? tk : ts[0] }; TP.del = null; TP.err = ''; draw(); vis(`[data-f="${CSS.escape('tpt:' + t.name)}"]`)?.focus(); } }, 'Apply to…'),
            h('button', { type: 'button', class: 'b-ghost sm', 'data-f': 'tpd:' + t.name, onclick: () => { TP.del = t.name; TP.apply = null; draw(); vis(`[data-f="${CSS.escape('tpdgo:' + t.name)}"]`)?.focus(); } }, 'Delete…'))); })].filter(Boolean));
}
async function tplSave() {
  const name = TP.save.name.trim(); TP.busy = true; await flush(); // the server reads the saved board
  const r = await api('/api/template', { key: cur, card: tk, name }); TP.busy = false;
  if (!r.ok) { TP.err = r.d.error || 'Could not save the template.'; } else { TP.save = null; TP.err = ''; note = { kind: 'ok', text: `Saved template ${name}: ${r.d.members} member${r.d.members === 1 ? '' : 's'}.` }; renderNote(); }
  await loadTpl(); TP.key = ''; keep(renderTpl); if (r.ok) vis('[data-f="tpopen"]')?.focus();
}
async function tplDel(name) {
  TP.busy = true; const r = await api('/api/template', { name, del: true }); TP.busy = false;
  TP.err = r.ok ? '' : r.d.error || 'Could not delete it.'; if (r.ok) TP.del = null;
  await loadTpl(); TP.key = ''; keep(renderTpl); if (r.ok) ($('ttpl').querySelector('[data-f^="tpa:"]') || $('ttpl').querySelector('button'))?.focus();
}
// Apply: the server makes the proposal; then straight to its review (the proposal's own Accept dialog)
async function tplApply(name) {
  const card = TP.apply.card; TP.busy = true; await flush();
  const r = await api('/api/template/apply', { key: cur, card, name }); TP.busy = false;
  if (!r.ok) { TP.err = r.d.error || 'Could not apply it.'; TP.key = ''; return keep(renderTpl); } // the server's words: name clashes, a waiting proposal, skills not installed
  TP.apply = null; TP.err = '';
  for (let i = 0; i < 20 && !props.some(q => q.id === r.d.pid); i++) { await feedPoll(); if (!props.some(q => q.id === r.d.pid)) await new Promise(f => setTimeout(f, 250)); }
  const q = props.find(q => q.id === r.d.pid); openTalk(card, false);
  if (q) reviewProp(q); else { note = { kind: 'ok', text: `Template ${name} is a proposal for ${N(card)} now: review it at the end of its chat.` }; renderNote(); }
}
/* ---- Team health (Team pane): for each manager what the board measured (skill weight, work shown and your answers, usage, agents never called,
   its last words), its agents under it, and prompts that fill a manager's message box (never sent by itself). What was not measured is left out, never 0.
   The server's "unused" skills are not shown: a listed skill is always loaded, so never being picked up is no reason to remove it ---- */
const HL = { key: '', t: 0, ld: false };
async function hlLoad() { if (HL.ld) return; HL.ld = true; HL.t = Date.now(); await loadSU(); HL.ld = false; HL.key = ''; if (pane === 'team') keep(renderHealth); }
const hlPoll = more => { if (more && Date.now() - HL.t > 5000) hlLoad(); else keep(renderHealth); }; // agent calls are counted on the server: fetched again at most every 5 s
const HLASK = { lead: 'Review your team. For each agent: what it did well and where it fell short. Which skills were missing or would have made the work better (use find_skills). Should we hire, change skills, or let someone go? Send a proposal if you have a case.',
  boss: 'Review your leads. For each lead: what its team did well and where it fell short, and whether its aim still fits the project. Which skills were missing for a lead or its agents, or would have made the work better (use find_skills). Should we hire a lead, change a lead\'s skills or aim, or let one go? Send a proposal if you have a case.' };
const hlSug = a => `Suggest skills for ${a}: look at the work it did and where it fell short. Which skills would make it better (use find_skills)? If one would, propose it with propose_team.`;
const hlNo = m => ro ? 'Switched off: switch the project on to message it.' : !runs(m) ? `${N(m)} does not run now: it needs a line up to You.` : null;
const hlAsk = (m, text, f, label, aria) => h('button', { type: 'button', class: 'b-sec sm', 'data-f': f, 'aria-label': aria, disabled: !!hlNo(m), title: hlNo(m), onclick: () => { openTalk(m); fillBox(text); } }, label);
function renderHealth() {
  const E = $('thealth'); E.hidden = pane !== 'team'; if (E.hidden || !tok || !b) return;
  if (!SU && !HL.ld) hlLoad();
  const P = b.parent, kids = m => Object.keys(b.cards).filter(x => P[x] === m && b.cards[x] === 'agent' && !pend.has(x)).sort(), items = fkey === cur ? fitems : [];
  const mgrs = [...(Object.hasOwn(b.cards, 'boss') ? ['boss'] : []), ...Object.keys(b.cards).filter(x => b.cards[x] === 'lead' && !pend.has(x)).sort((x, y) => (P[y] === 'boss') - (P[x] === 'boss') || x.localeCompare(y))];
  const W = WK.d?.items || null, sp = Object.fromEntries(mgrs.map(m => [m, B.spoke(items, m)?.t ?? null]));
  const key = JSON.stringify([cur, mgrs, mgrs.map(kids), [...mgrs, ...mgrs.flatMap(kids)].map(x => [!!files[x], files[x]?.fields?.skills]), mgrs.map(m => useC[m]), suKey, WK.j, !!skl, sp, ro, mgrs.map(runs), new Date().toDateString()]);
  if (key === HL.key) return; HL.key = key;
  const n = (c, w) => `${c} ${w}${c === 1 ? '' : 's'}`, num = x => Number.isInteger(x) ? String(x) : x.toFixed(1), fact = (k, v) => v ? [h('dt', {}, k), h('dd', {}, v)] : [];
  const arow = (a, m) => { const u = SU?.since && !SU.cards?.[a]?.na ? SU.cards?.[a] : null, f = files[a];
    return h('li', {}, h('span', { class: 'mono' }, a), h('span', { class: 'muted' }, [!f && 'no agent file yet', u && (u.turns ? n(u.turns, 'call') : 'never called'),
      skl && f?.fields && (f.fields.skills?.length ? `~${fmtU(skTok(a))} tokens of skills per call` : 'no skills in its file'),
      u?.turns > 0 && Array.isArray(u.extra) && 'picked up on demand: ' + (u.extra.length ? u.extra.map(B.skillName).join(', ') : 'none seen')].filter(Boolean).join(' · ')),
      hlAsk(m, hlSug(a), 'hls:' + a, `Suggest skills for ${a}…`, `Suggest skills for ${a}… (asks ${N(m)})`)); };
  const mrow = m => { const ks = kids(m), f = files[m], u = useC[m], ws = W && B.workStats(W, m), never = SU?.since ? ks.filter(a => SU.cards?.[a] && !SU.cards[a].na && !SU.cards[a].turns) : [];
    return h('div', { class: 'hl', role: 'group', 'aria-label': N(m) },
      h('div', { class: 'hlh' }, h('span', { class: 'dot', 'aria-hidden': 'true', style: 'background:' + dc(B.deptOf(m, b.cards[m]))[0] }), h('b', {}, N(m)), h('span', { class: 'muted' }, [b.cards[m] === 'boss' && n(mgrs.filter(x => P[x] === m).length, 'lead'), n(ks.length, 'agent'), sp[m] && 'last spoke ' + hlTime(sp[m])].filter(Boolean).join(' · '))),
      h('dl', { class: 'hld' }, ...fact('Skills', skl && f?.fields && (f.fields.skills?.length ? `${n(f.fields.skills.length, 'skill')}, ~${fmtU(skTok(m))} tokens each turn` : 'none in its file')),
        ...fact('Work shown', ws && (ws.shown ? [`${ws.shown} · ${ws.ok} approved · ${ws.fb} sent back`, ws.rounds != null && `${num(ws.rounds)} round${ws.rounds === 1 ? '' : 's'} on average until approval`].filter(Boolean).join(' · ') : 'none yet')),
        ...fact('Usage', u?.turns > 0 && `${n(u.turns, 'turn')} · ${fmtU(u.tok)} tokens · ${fmtU(u.cost, true)} all time, its agents included`),
        ...fact('Never called', never.length > 0 && `${never.join(', ')} (since ${suDate(SU.since)})`)),
      ks.length > 0 && h('ul', { class: 'hla', 'aria-label': `${N(m)}'s agents` }, ...ks.map(a => arow(a, m))),
      h('div', { class: 'acts' }, hlAsk(m, HLASK[b.cards[m]], 'hlr:' + m, 'Ask for a team review…', `Ask for a team review from ${N(m)}…`))); };
  E.replaceChildren(...[h('div', { class: 'sh' }, h('h2', {}, 'Team health'), h('span', { class: 'n' }, String(mgrs.length))),
    h('p', { class: 'sl muted' }, 'What the board measured for each manager. Its turns, tokens and cost include its agents, which run inside its session. Work is counted from the talk the board keeps (its last 500 lines). '
      + (SU ? SU.since ? `Agent calls counted since ${suDate(SU.since)}. ` : 'No agent calls recorded yet. ' : '') + 'A skill never picked up on demand is no reason to remove it: every skill in a file loads in full. What was not measured is left out.'),
    !mgrs.length && h('p', { class: 'sl muted' }, 'No Boss or lead on the board yet.'), ...mgrs.map(mrow)].filter(Boolean));
}
/* ---- Skill kits: named sets of skill ids, shared by every project (/api/kits). Giving a kit stages each skill the card lacks ---- */
let KT = null, ktKey = '';
async function loadKits() { const { ok, d } = await api('/api/kits'); if (!ok) return; KT = d.kits; ktKey = ''; if (pane === 'skills') keep(renderSkills); }
const kitSk = x => (skl || []).find(s => s.id === x) || (skl || []).find(s => lbHas([x], s.id)); // a kit's id as installed here, or undefined
// what giving kit k to card id would stage, and what it skips: { add: [installed ids it lacks], miss: [ids not installed here] }
const kitPlan = (id, k) => { const kit = KT?.find(x => x.name === k), has = B.staged(files[id]?.fields?.skills || [], stg[id]); if (!kit) return { add: [], miss: [] };
  return { add: kit.skills.map(kitSk).filter(s => s && !lbHas(has, s.id)).map(s => s.id), miss: kit.skills.filter(x => !kitSk(x)) }; };
const kitWhy = (id, k) => noStage(id) || (!kitPlan(id, k).add.length ? ['has it', `${N(id)} already has every skill of kit ${k} that is installed here.`] : null);
function giveKit(id, k) {
  if (!hand) { sm = { err: true, text: HAND_OFF }; return render(); }
  const why = kitWhy(id, k), p = kitPlan(id, k), skip = p.miss.length ? ` Skipped ${p.miss.join(', ')}: not installed here.` : '';
  if (why) sm = { err: true, text: `Can't give kit ${k} to ${N(id)}: ${why[1]}${skip}` };
  else { p.add.forEach(x => { stg = B.stage(stg, id, x, true); });
    const ext = b.cards[id] === 'agent' && !b.full?.[b.parent[id]] && p.add.some(x => kitSk(x)?.kind !== 'proj');
    sm = { text: `Staged kit ${k} for ${N(id)}: ${p.add.join(', ')}. Nothing is written until you review it.${skip}` + (ext ? ' Personal and plugin skills load for an agent only when its lead has Load my setup on.' : '') }; }
  render();
}
// A small menu under a button (its parent is position:relative): arrows, Home/End, Escape back to the button, Tab closes. items: [{ t, note?, why?, run }]
function popMenu(btn, label, items) {
  const was = document.querySelector('.gm.pop'), same = was?.dataset.for === btn.dataset.f; popClose(); if (same) return btn.focus();
  const close = f => { m.remove(); btn.setAttribute('aria-expanded', 'false'); if (f) btn.focus(); };
  const m = h('div', { class: 'gm pop', role: 'menu', 'aria-label': label, 'data-for': btn.dataset.f, onkeydown: e => { const l = [...m.querySelectorAll('[role=menuitem]')], i = l.indexOf(document.activeElement), d = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (d) { e.preventDefault(); l[(i + d + l.length) % l.length].focus(); } else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); l[e.key === 'Home' ? 0 : l.length - 1].focus(); }
    else if (e.key === 'Escape' || e.key === 'Tab') { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); } close(true); } } },
    ...items.map(it => h('button', { type: 'button', role: 'menuitem', tabindex: '-1', 'aria-disabled': it.why ? 'true' : null, title: it.why || null, onclick: () => { close(true); it.run(); } }, h('span', {}, it.t), it.note && h('span', { class: 'muted' }, it.note))));
  btn.parentNode.append(m); btn.setAttribute('aria-expanded', 'true'); m.querySelector('[role=menuitem]')?.focus();
}
const popClose = () => { const m = document.querySelector('.gm.pop'); if (!m) return; m.remove(); document.querySelectorAll(`[data-f="${CSS.escape(m.dataset.for || '')}"]`).forEach(x => x.setAttribute('aria-expanded', 'false')); };
document.addEventListener('click', e => { if (document.querySelector('.gm.pop') && !e.target.closest('.gm.pop, [aria-haspopup=menu]')) popClose(); });
function renderKits() {
  $('skhandw').replaceChildren(handSw('skhand')); // drawn each time: the switch and its line follow the mode
  const E = $('skkits'), k = JSON.stringify([KT, (skl || []).map(s => s.id), ro, hand]); if (k === ktKey) return; ktKey = k;
  if (!KT) return E.replaceChildren(h('span', { class: 'muted' }, 'Kits: loading…'));
  E.replaceChildren(h('span', { class: 'kl' }, 'Kits'), ...(KT.length ? KT.map(kt => { const miss = kt.skills.filter(x => !kitSk(x)), f = 'kit:' + kt.name;
    return h('span', { class: 'gmw kw' }, h('button', { type: 'button', class: 'kit', 'data-f': f, draggable: hand ? 'true' : null, 'aria-haspopup': 'menu', 'aria-expanded': 'false', title: kt.skills.map(x => x + (kitSk(x) ? '' : ' (not installed here)')).join('\n'),
      'aria-label': `${kt.name}, ${kt.skills.length} skill${kt.skills.length === 1 ? '' : 's'}` + (miss.length ? `, ${miss.length} not installed here` : ''), // the visible count and mark, said in words
      ondragstart: e => { e.dataTransfer.setData('text/plain', 'kit:' + kt.name); e.dataTransfer.effectAllowed = 'copy'; dkit = kt.name; popClose(); dragOn(); },
      ondragend: () => { dragOff(); document.querySelectorAll('.dok,.dno').forEach(x => { delete x.dataset.dz; x.classList.remove('dok', 'dno'); }); if (dkit) { dkit = null; sm = null; renderStg(); } },
      onclick: e => popMenu(e.currentTarget, `Kit ${kt.name}`, [...(hand ? gmCards() : []).map(id => { const w = kitWhy(id, kt.name); return { t: 'Give to ' + N(id), note: w?.[0], why: w?.[1], run: () => giveKit(id, kt.name) }; }), { t: 'Delete kit…', run: () => kitDlg('del', kt.name) }]) },
      kt.name, h('span', { class: 'n' }, String(kt.skills.length)), miss.length > 0 && h('span', { class: 'kmiss' }, `${miss.length} not installed`))); })
    : [h('span', { class: 'muted' }, 'None yet. Save a card\'s skills as a kit from its row menu or its profile, then drag the kit onto other cards.')]));
}
// Save as kit (from a card) and Delete kit: one dialog. A name that exists asks first: the button turns into Replace
let KD = null; // { mode: 'save' | 'del', name?, skills?, from?, sure? }
function kitDlg(mode, x, from) {
  KD = mode === 'save' ? { mode, skills: [...(files[x]?.fields?.skills || [])], card: x, from } : { mode, name: x, from: 'kit:' + x };
  $('kdname').value = mode === 'save' ? `${x} skills` : x; $('kderr').textContent = ''; drawKd(); $('kitdlg').showModal(); (mode === 'save' ? $('kdname') : $('kdgo')).focus();
}
function drawKd() {
  const sv = KD.mode === 'save', name = $('kdname').value.trim(), ex = sv && KT?.find(k => k.name === name), kt = !sv && KT?.find(k => k.name === KD.name);
  $('kdtitle').textContent = sv ? `Save ${N(KD.card)}'s skills as a kit` : `Delete kit ${KD.name}?`; $('kdnamew').hidden = !sv;
  $('kdbody').replaceChildren(...(sv ? [h('p', {}, `${KD.skills.length} skill${KD.skills.length === 1 ? '' : 's'}, as in its file: ${KD.skills.join(', ') || 'none'}.`),
      ex && h('p', { class: 'warn', style: 'margin-top:6px' }, `A kit named ${name} exists with ${ex.skills.length} skill${ex.skills.length === 1 ? '' : 's'} (${ex.skills.join(', ')}). Saving replaces it.`)]
    : [h('p', {}, `It holds ${kt ? kt.skills.join(', ') : 'nothing'}. Cards that got its skills keep them; only the kit goes, in every project.`)]).filter(Boolean));
  $('kdgo').textContent = sv ? (ex ? 'Replace kit' : 'Save kit') : 'Delete kit'; $('kdgo').className = sv ? 'b-pri' : 'b-danger'; $('kdgo').disabled = sv && (!KD.skills.length || !name);
}
$('kdname').oninput = () => { $('kderr').textContent = ''; drawKd(); };
$('kdform').onsubmit = async e => {
  e.preventDefault(); const go = $('kdgo'); if (go.disabled) return; go.disabled = true;
  const sv = KD.mode === 'save', name = sv ? $('kdname').value.trim() : KD.name, r = await api('/api/kits', sv ? { name, skills: KD.skills } : { name, del: true });
  go.disabled = false; if (!r.ok) { $('kderr').textContent = r.d.error || 'Could not save the kit.'; return; }
  sm = { text: sv ? `Saved kit ${name}: ${KD.skills.join(', ')}.` : `Deleted kit ${name}.` }; $('kitdlg').close(); await loadKits(); render();
};
$('kdback').onclick = () => $('kitdlg').close();
$('kitdlg').onclose = () => { const f = KD?.from && vis(`[data-f="${CSS.escape(KD.from)}"]`); (f || $('skkits').querySelector('.kit'))?.focus(); };
/* ---- Copy skills from… and Compare with…: one dialog, opened from the card profile or a Skills row. Everything goes through staging and the one review ---- */
let LO = { id: null, mode: 'copy', other: null, from: null };
const loHas = id => B.staged(files[id]?.fields?.skills || [], stg[id]);
const loCards = id => b ? Object.keys(b.cards).filter(x => x !== id && x !== 'you' && !pend.has(x) && files[x]?.fields).sort((x, y) => ['boss', 'lead', 'agent'].indexOf(b.cards[x]) - ['boss', 'lead', 'agent'].indexOf(b.cards[y]) || x.localeCompare(y)) : [];
function openLo(id, mode, from) {
  const cs = loCards(id); LO = { id, mode, other: cs.includes(LO.other) ? LO.other : cs[0], from };
  $('loerr').textContent = ''; drawLo(); $('lodlg').showModal(); $('losel').focus();
}
// stage adds and removals on one card at once; one line says what happened (and the Load my setup caveat for an agent)
function stageMany(id, add, del) {
  if (!hand) { $('loerr').textContent = HAND_OFF; return false; }
  const why = noStage(id); if (why) { $('loerr').textContent = `Can't change the skills of ${N(id)}: ${why[1]}`; return false; }
  add.forEach(x => { stg = B.stage(stg, id, x, true); }); del.forEach(x => { stg = B.stage(stg, id, x, false); });
  const ext = b.cards[id] === 'agent' && !b.full?.[b.parent[id]] && add.some(x => { const k = (skl || []).find(s => lbHas([x], s.id))?.kind; return k && k !== 'proj'; });
  sm = { text: `Staged for ${N(id)}: ${[add.length && 'give ' + add.join(', '), del.length && 'remove ' + del.join(', ')].filter(Boolean).join('; ')}. Nothing is written until you review it.` + (ext ? ' Personal and plugin skills load for an agent only when its lead has Load my setup on.' : '') };
  $('loerr').textContent = ''; render(); return true;
}
function drawLo() {
  const { id, mode, other: o } = LO, cs = loCards(id), mine = loHas(id), th = o ? loHas(o) : [], l = B.loadout(mine, th), nm = x => B.skillName(x), ls = (a, w) => a.length ? a.map(nm).join(', ') : 'none';
  const pd = (c, x) => B.stagedOf(stg[c], x) ? h('span', { class: 'muted' }, 'staged') : null;
  $('lotitle').textContent = mode === 'copy' ? `Copy skills to ${N(id)}` : `Compare the skills of ${N(id)}`; $('lolab').textContent = mode === 'copy' ? 'Copy from' : 'Compare with';
  $('losel').replaceChildren(...cs.map(x => h('option', { value: x, selected: x === o }, N(x))));
  const p = o && B.copyPlan(mine, th, true), sp = (n, w) => `${n} skill${n === 1 ? '' : 's'}`;
  $('lobody').replaceChildren(...(!o ? [h('p', { class: 'sl muted' }, 'No other card has a file to copy from.')] : mode === 'copy' ? [
    h('p', {}, `${N(o)} has ${sp(p.add.length)} that ${N(id)} lacks: ${ls(p.add)}.`), h('p', { class: 'sl muted', style: 'margin-top:4px' }, `${N(id)} has ${sp(p.del.length)} that ${N(o)} lacks: ${ls(p.del)}.`),
    hand && h('div', { class: 'acts' }, h('button', { type: 'button', class: 'b-sec sm', 'data-f': 'loadd', disabled: ro || !p.add.length, onclick: () => { if (stageMany(id, p.add, [])) loClose(); } }, p.add.length ? `Stage adding ${sp(p.add.length)}` : 'Nothing to add'),
      p.del.length > 0 && h('button', { type: 'button', class: 'b-sec sm', 'data-f': 'loexact', disabled: ro, onclick: () => { if (stageMany(id, p.add, p.del)) loClose(); } }, `Match exactly: add ${p.add.length}, remove ${p.del.length}`)),
    h('p', { class: 'hint' }, hand ? 'Both only stage the changes: the staged bar shows them and Review and write writes them.' : 'Read only: ask the manager to change skills, or switch Edit skills by hand on.')].filter(Boolean)
  : [h('div', { class: 'lol' },
      h('section', { 'aria-label': 'Only ' + N(id) }, h('h3', {}, `Only ${N(id)} · ${l.only.length}`), h('ul', {}, ...l.only.map(x => h('li', {}, h('span', { class: 'chip', title: x }, nm(x)), pd(id, x),
        hand && h('button', { type: 'button', class: 'b-sec sm', 'data-f': 'log:' + x, disabled: ro, 'aria-label': `Give ${x} to ${N(o)}`, onclick: () => { stageMany(o, [x], []); loAgain(); } }, 'Give →'))))),
      h('section', { 'aria-label': 'Both' }, h('h3', {}, `Both · ${l.both.length}`), h('ul', {}, ...l.both.map(x => h('li', {}, h('span', { class: 'chip', title: x }, nm(x)), pd(id, x) || pd(o, x))))),
      h('section', { 'aria-label': 'Only ' + N(o) }, h('h3', {}, `Only ${N(o)} · ${l.other.length}`), h('ul', {}, ...l.other.map(x => h('li', {}, h('span', { class: 'chip', title: x }, nm(x)), pd(o, x),
        hand && h('button', { type: 'button', class: 'b-sec sm', 'data-f': 'ltk:' + x, disabled: ro, 'aria-label': `Take ${x} for ${N(id)}`, onclick: () => { stageMany(id, [x], []); loAgain(); } }, '← Take')))))),
    h('p', { class: 'hint' }, hand ? 'Give and Take only stage: the change shows here as staged, and Review and write writes it.' : 'Read only: ask the manager to change skills, or switch Edit skills by hand on.')]));
}
const loClose = () => $('lodlg').close();
const loAgain = () => { keep(drawLo); if (!$('lodlg').contains(document.activeElement)) ($('lobody').querySelector('button:not(:disabled)') || $('losel')).focus(); }; // the skill moved to Both: focus stays in the dialog
$('losel').onchange = e => { LO.other = e.target.value; $('loerr').textContent = ''; drawLo(); };
$('lodone').onclick = loClose;
$('lodlg').onclose = () => { const f = LO.from && vis(`[data-f="${CSS.escape(LO.from)}"]`); f?.focus(); };
$('skq').oninput = () => renderSkills();
$('skshow').onclick = e => { const x = e.target.closest('[role=radio]'); if (!x) return; SK.show = x.dataset.v; $('skshow').querySelectorAll('[role=radio]').forEach(y => y.setAttribute('aria-checked', String(y === x))); renderSkills(); };
$('skshow').onkeydown = e => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!d) return; const rs = [...$('skshow').querySelectorAll('[role=radio]')], i = (rs.indexOf(e.target) + d + rs.length) % rs.length; rs[i].focus(); rs[i].click(); };
/* ---- Decisions: what the Boss decided without asking You (log_decision), newest first, each with Overrule (the Boss's message box, prefilled, never sent) ---- */
let DC = { items: null, j: '' }, decOpen = true;
// Ask me about: how much the Boss decides alone, per project. Yours alone: one click here or in the Boss's profile; the Boss reads it with its next message
let AM = { v: null, levels: null, e: '' };
async function setAsk(v, from) {
  if (ro || v === AM.v) return; const key = cur, { ok, d } = await api('/api/askme', { key, level: v }); if (key !== cur) return;
  AM.e = ok ? '' : d.error || 'Could not save the setting.'; if (ok) AM.v = d.askme;
  renderDec(); if (sel === 'boss') render(); vis(`[data-f="${CSS.escape(from + ':' + AM.v)}"]`)?.focus();
}
const askSeg = pre => AM.v && h('div', { class: 'askw' }, h('span', { class: 'sl', id: pre + 'l' }, 'The Boss asks You about'),
  h('div', { class: 'seg', role: 'radiogroup', 'aria-labelledby': pre + 'l', onkeydown: e => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!d) return; e.preventDefault(); const ks = Object.keys(AM.levels); setAsk(ks[(ks.indexOf(AM.v) + d + ks.length) % ks.length], pre); } },
    ...Object.entries(AM.levels).map(([v, t]) => h('button', { type: 'button', role: 'radio', 'data-f': pre + ':' + v, 'aria-checked': String(v === AM.v), tabindex: v === AM.v ? '0' : '-1', disabled: ro, title: ro ? 'Switched off: switch the project on to change it.' : null, onclick: () => setAsk(v, pre) }, t[0].toUpperCase() + t.slice(1)))));
const ASK_HELP = { all: 'The Boss brings every choice to You with its recommendation.', important: 'The Boss decides small things that are cheap to undo and logs them here. Taste, direction, money, scope and anything that cannot be undone come to You.', undo: 'The Boss decides everything itself, taste and direction included, and logs it here. Only what cannot be undone or costs money comes to You.' };
async function loadDec() {
  const key = cur; if (!key) return;
  const { ok, d } = await api('/api/decisions?key=' + encodeURIComponent(key));
  if (key !== cur || !ok) return;
  if (d.askme !== AM.v) { AM = { v: d.askme, levels: d.levels, e: '' }; keep(renderDec); if (sel === 'boss') render(); }
  const j = JSON.stringify(d.items); if (j === DC.j) return;
  DC = { items: d.items, j }; keep(renderDec);
}
// Ask the Boss what it thinks: its view on a lead's waiting proposal or shown work, drafted in the Boss's box and never sent from here. You still decide
const bossAsk = (f, text) => b && Object.hasOwn(b.cards, 'boss') && h('button', { type: 'button', class: 'b-ghost sm', 'data-f': f, disabled: !!ovrWhy(), title: ovrWhy(), onclick: () => askAbout('boss', text) }, 'Ask the Boss what it thinks');
const ovrWhy = () => ro ? 'Switched off: switch the project on to answer the Boss.' : !b || !runs('boss') ? 'The Boss does not run now: it needs a line up to You.' : null;
const ovrBtn = (what, f, cls = 'b-sec sm') => h('button', { type: 'button', class: cls, 'data-f': f, disabled: !!ovrWhy(), title: ovrWhy(), 'aria-label': `Overrule: ${what}`,
  onclick: () => { openTalk('boss'); fillBox(`About your decision: ${what} - I want it differently: `); } }, 'Overrule…');
function renderDec() {
  const l = DC.items || [];
  $('decb').setAttribute('aria-expanded', String(decOpen)); $('decx').hidden = !decOpen; $('decn').textContent = DC.items ? String(l.length) : '';
  $('decnone').hidden = !DC.items || l.length > 0;
  $('askbox').replaceChildren(...(AM.v ? [askSeg('ask'), h('p', { class: 'sl muted' }, ASK_HELP[AM.v] + ' Hiring, letting go and approving shown work are always Yours.'),
    h('p', { class: 'sl muted' }, 'The Boss notes what it learns about how You decide in ROADMAP.md, under "How You decide", and reads it before it decides alone. You can read and edit that file like any other.'), h('p', { class: 'err', role: 'alert' }, AM.e)] : []));
  $('decl').replaceChildren(...l.map(x => h('li', { class: 'dec' }, h('div', { class: 'dech' }, h('b', {}, x.what), h('time', {}, new Date(x.t).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }))),
    h('p', {}, x.why), h('div', { class: 'acts' }, ovrBtn(x.what, 'dov:' + x.n)))));
}
$('decb').onclick = () => { decOpen = !decOpen; renderDec(); };
// A work item in the chat and Activity: a card that opens it in Work. A decision the Boss took alone: one compact line
function wli(i, talk) {
  const t = new Date(i.t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), by = i.from, col = `--tone:${tone(by)}`;
  if (i.kind === 'report') return h('li', { class: 'fi k-work', 'data-n': i.n, style: col }, h('div', { class: 'fh' }, h('b', {}, 'Board'), h('span', { class: 'muted' }, 'run report'), h('time', {}, t)),
    h('div', { class: 'wcard', role: 'group', 'aria-label': 'Run report' }, h('div', { class: 'wih' }, h('b', {}, 'A run was merged')), h('p', { class: 'win' }, i.text),
      h('div', { class: 'acts' }, h('button', { type: 'button', class: 'b-sec sm', 'data-f': 'rpo:' + i.n, onclick: () => openReport(i.report.id) }, 'Open report'))));
  if (i.kind === 'dec') return h('li', { class: 'fi k-dec' + (talk ? ' tq' : ''), 'data-n': i.n, style: col }, talk ? h('time', {}, t) : h('div', { class: 'fh' }, h('b', {}, who(by)), h('span', { class: 'muted' }, 'decided alone'), h('time', {}, t)),
    h('div', { class: talk ? 'qt' : 'ft' }, talk && h('b', {}, `${who(by)} decided alone: `), i.dec.what, h('span', { class: 'muted' }, ' · ' + i.dec.why), ovrBtn(i.dec.what, 'ovr:' + i.n, 'b-ghost sm ovr')));
  const w = i.work, s = WK.d?.items.find(x => x.id === w.id), fl = s?.files || w.files, more = fl.length - 4;
  return h('li', { class: 'fi k-work', 'data-n': i.n, style: col }, h('div', { class: 'fh' }, h('b', {}, who(by)), h('span', { class: 'muted' }, `showed ${i.to === 'you' ? 'You' : 'the Boss and You'}`), h('time', {}, t)),
    h('div', { class: 'wcard', role: 'group', 'aria-label': 'Work: ' + w.title }, h('div', { class: 'wih' }, h('b', {}, w.title), w.round > 1 && h('span', { class: 'chip' }, 'Round ' + w.round), s && wkPill(s)),
      w.note && h('p', { class: 'win' }, w.note),
      WK.d && h('div', { class: 'wts' }, ...fl.slice(0, 4).map((f, x) => wkTile(f, `wct:${i.n}:${x}`, () => openWork(w.id, x), true, fl, w.id)), more > 0 && h('span', { class: 'wmore' }, '+' + more)),
      h('div', { class: 'acts' }, h('button', { type: 'button', class: 'b-sec sm', 'data-f': 'wco:' + i.n, onclick: () => openWork(w.id) }, s?.to === 'you' && !s.state ? 'Look and answer' : 'Open in Work'))));
}
// Sidebar: 260 px or a 56 px rail (remembered); under 1100 px wide always a rail, and its button opens it over the page
function applySide() {
  const narrow = innerWidth < 1100, rail = narrow ? !sideOver : sideMin;
  $('side').classList.toggle('min', rail); $('side').classList.toggle('over', narrow && sideOver);
  $('sidet').setAttribute('aria-expanded', String(!rail)); $('sidet').setAttribute('aria-label', rail ? 'Expand sidebar' : 'Collapse sidebar');
}

/* ---- add lead / agent ---- */
function openAdd(kind) {
  if (addKind === kind) return closeAdd();
  addKind = kind; $('addf').hidden = false; renderTop();
  $('addlabel').textContent = kind === 'lead' ? 'Lead name' : 'Agent name';
  $('addhint').textContent = kind === 'lead' ? 'The department name, like frontend. The card reads “Frontend lead”.' : 'Name it department-role, like frontend-styling. The part before the first - is its department.';
  $('addmsg').textContent = ''; $('addname').removeAttribute('aria-invalid'); $('addname').value = ''; $('addname').focus();
}
function closeAdd() { addKind = null; $('addf').hidden = true; }
$('addf').onsubmit = e => {
  e.preventDefault();
  const n = $('addname').value.trim();
  const why = !B.NAME.test(n) ? 'Use 2 to 40 characters: lowercase letters, digits and -, starting with a letter.' : n === 'you' || n === 'boss' || Object.hasOwn(b.cards, n) ? 'That name is taken.' : '';
  $('addmsg').textContent = why;
  $('addname').setAttribute('aria-invalid', String(!!why));
  if (why) return $('addname').focus();
  const kind = addKind;
  closeAdd();
  b = { ...b, cards: { ...b.cards, [n]: kind }, parent: { ...b.parent, [n]: null } };
  sel = n;
  note = { kind: 'ok', text: kind === 'lead' ? `Added ${N(n)}. It sits in Not connected: draw a line from You or the Boss to it.` : `Added ${n} on the bench. Wire it to a lead.` };
  changed();
};

/* ---- new project ---- */
async function openNew() {
  view = 'new'; wire = note = null; closeAdd();
  np = { name: '', goal: '', folder: '', edited: false, gh: false };
  ['npname', 'npgoal', 'npfolder'].forEach(i => { $(i).value = ''; });
  $('npgh').checked = false; $('npfs').disabled = false; $('nperr').textContent = ''; $('npresult').replaceChildren();
  $('npcancel').textContent = 'Cancel'; $('npcreate').hidden = false; afMode(false);
  render(); npUpdate(); $('npname').focus();
  const { ok, d } = await api('/api/newproject');
  if (ok && d.root) { root = d.root; npUpdate(); }
}
function npUpdate() {
  const n = np.name;
  const err = !n ? '' : n !== n.toLowerCase() ? 'Use lowercase letters only.' : /[^a-z0-9-]/.test(n) ? 'Only lowercase letters, digits and - are allowed.' : n.length < 2 ? 'Too short: use at least 2 characters.'
    : n.length > 40 ? 'Too long: use at most 40 characters.' : projects.some(p => p.name.toLowerCase() === n) ? 'A project with this name already exists.' : '';
  if (!np.edited) { np.folder = B.inDir(root, n); $('npfolder').value = np.folder; } // the separator the server's root uses: a fixed \ failed on Linux
  $('npmsg').textContent = err || 'Lowercase letters, digits and -, 2 to 40 characters.';
  $('npmsg').className = err ? 'err' : 'hint';
  $('npname').setAttribute('aria-invalid', String(!!err));
  $('npnote').textContent = 'Makes the folder, runs git init, writes README.md and commits it, and writes the starter Boss file.' + (np.gh ? ' Creates the private repo and pushes.' : '') + ' Then the Boss chat opens with your goal sent.';
  const ok = !!n && !err && !!np.goal.trim() && !!np.folder.trim();
  $('npcreate').disabled = !ok;
  $('nphint').textContent = ok ? '' : !n || err ? 'Enter a valid name to continue.' : !np.goal.trim() ? 'Add a one-line goal to continue.' : 'Add a folder to continue.';
}
$('npname').oninput = e => { np.name = e.target.value; npUpdate(); };
$('npgoal').oninput = e => { np.goal = e.target.value; npUpdate(); };
$('npfolder').oninput = e => { np.folder = e.target.value; np.edited = true; npUpdate(); };
$('npgh').onchange = e => { np.gh = e.target.checked; npUpdate(); };
$('npcancel').onclick = () => { view = 'talk'; render(); };
$('newf').onsubmit = async e => {
  e.preventDefault();
  if ($('npcreate').disabled) return;
  $('npcreate').disabled = true; $('nperr').textContent = '';
  const { ok, d } = await api('/api/newproject', { name: np.name, goal: np.goal.trim(), folder: np.folder.trim(), gh: np.gh });
  if (!ok) { $('nperr').textContent = d.error || 'Could not create the project.'; return npUpdate(); }
  $('npfs').disabled = true; $('npcreate').hidden = true; $('npcancel').textContent = 'Back to the chat';
  if (d.key) return npStart(d, B.firstMsg(np.name, np.goal)); // the board lists it: straight into the Boss chat
  $('nperr').textContent = d.listError || ''; // the list could not be saved: the old way, through Claude Desktop
  const field = h('input', { type: 'text', readonly: true, value: d.dir, 'aria-label': 'Project folder' });
  const copy = h('button', { type: 'button', class: 'b-sec', onclick: async () => {
    try { await navigator.clipboard.writeText(d.dir); copy.textContent = 'Copied'; } catch { field.select(); copy.textContent = 'Press Ctrl+C'; }
  } }, 'Copy');
  $('npresult').replaceChildren(...[ // falsy entries are optional parts: dropped, or replaceChildren would print them
    h('p', {}, 'Created ', h('span', { class: 'mono' }, d.dir)),
    d.repo && h('p', {}, 'Created the private GitHub repo and pushed.'),
    d.ghError && h('p', { class: 'err' }, 'GitHub step failed: ' + d.ghError),
    // no link: claude://code/new?folder= (tried 2026-11-18) only shows "Trust this workspace?", every time, and then opens nothing
    h('p', {}, 'Open it in Claude Desktop:'),
    h('ol', { class: 'hint' },
      h('li', {}, 'In the Code tab, start a new session and choose the folder.'),
      h('li', {}, 'In the folder window, click the address bar, paste the path below (Ctrl+V) and press Enter, then Select folder.'),
      h('li', {}, 'Send any message. The project then shows up here within a few seconds.')),
    h('div', { class: 'copyrow' }, field, copy)].filter(Boolean));
  copy.click(); // copy the path right away; the button stays for a second try
};
/* ---- start a project with one message (user, 2026-11-30: "make a roadmap and plan with the boss for start, then we hire and build"). After New
   project the page selects it, opens the Boss chat and sends the goal as your first message through the normal send (sendFrom), so the Boss's
   first reply is its opinion and the start of the roadmap: no Start project click. Add a folder opens the same chat for a folder you already
   have and offers the starter Boss file through the usual review when it has none ---- */
let pgone = []; // projects the board made or added whose folder is gone (GET /api/projects gone): a quiet line under the list
const opened = async key => { // the list holds it (the server listed it), it is the open project, and its board is loaded
  pj = ''; await poll(); if (cur !== key || view === 'new') await use(key);
  for (let i = 0; i < 200 && cur === key && !b; i++) await new Promise(r => setTimeout(r, 50));
  return cur === key && !!b;
};
async function npStart(d, text) {
  if (!await opened(d.key) || !Object.hasOwn(b.cards, 'boss')) return; // another project was picked meanwhile
  openTalk('boss');
  if (!d.boss) { fillBox(text, true); $('terr').textContent = `The starter Boss file could not be written${d.bossError ? ` (${d.bossError})` : ''}. Write it from Get started below (you review it first), then press Send: your goal is in the message box.`; return; }
  $('ttext').value = text; await sendFrom(C1); // an error stays under the box with the text in it, as for any send
}
const afMode = on => { $('newf').hidden = on; $('foldf').hidden = !on; $('newp').setAttribute('aria-label', on ? 'Add a folder' : 'New project'); };
const afUpd = () => { $('afgo').disabled = !$('affolder').value.trim(); };
function openAddF() {
  view = 'new'; wire = note = null; closeAdd(); afMode(true);
  $('affolder').value = ''; $('afinit').checked = false; $('aferr').textContent = ''; afUpd();
  render(); $('affolder').focus();
}
const afClose = () => { view = 'talk'; render(); $('addfb').focus(); };
$('affolder').oninput = afUpd;
$('afcancel').onclick = afClose;
$('foldf').onkeydown = e => { if (e.key === 'Escape') { e.stopPropagation(); afClose(); } };
$('foldf').onsubmit = async e => {
  e.preventDefault(); if ($('afgo').disabled) return;
  $('afgo').disabled = true; $('aferr').textContent = '';
  const { ok, d } = await api('/api/addfolder', { folder: $('affolder').value.trim(), init: $('afinit').checked });
  if (!ok) { $('aferr').textContent = d.error || 'Could not add the folder.'; afUpd(); if (d.init) $('afinit').focus(); return; } // not a repo yet: the tick is the next step
  if (!await opened(d.key)) return;
  const m = Object.hasOwn(b.cards, 'boss') ? 'boss' : B.mode(b).kids[0]; if (m) openTalk(m);
  if (m === 'boss' && !files.boss && !ro) openFile('boss'); // the starter Boss file, through the usual review: nothing is written until You click Write file
};
$('addfb').onclick = openAddF;

/* ---- write an agent file: a review step before every write (spec 1) ---- */
const DEF_TOOLS = ['Read', 'Edit', 'Write', 'Grep', 'Glob'];
function fdStep(step) {
  fd.step = step;
  $('fdedit').hidden = step !== 'edit'; $('fdreview').hidden = step !== 'review'; $('fderr').textContent = '';
  $('fdgo').textContent = step === 'edit' ? 'Review' : 'Write file'; $('fdback').textContent = step === 'edit' ? 'Cancel' : 'Back';
}
// The Edit dialog's skills (fd.skills, ids as the file has them): a chip each with its remove button, and Add skill, a search over the Library.
// An id that is not installed stays a chip, marked, so it can be taken out: the write refuses unknown ids
const skSrc = s => s.kind === 'proj' ? 'this project' : s.kind === 'p' ? 'personal' : s.kind === 'built' ? 'built in' : 'plugin ' + s.id.slice(0, s.id.indexOf(':'));
function fdSk(open, q = '') {
  const box = $('fdskills'), known = t => (skl || []).some(s => lbHas([t], s.id)), put = (v, f) => { fd.skills = v; fdSk(open, $('fdskq')?.value); $(f)?.focus(); };
  const res = () => { const ql = $('fdskq').value.trim().toLowerCase(), l = (skl || []).filter(s => !lbHas(fd.skills, s.id) && (!ql || (s.id + ' ' + s.d).toLowerCase().includes(ql)));
    $('fdskres').replaceChildren(...(l.length ? l.map(s => h('li', {}, h('button', { type: 'button', 'data-id': s.id, 'aria-label': `Add ${s.id}, ${skSrc(s)}`, onclick: () => put([...fd.skills, s.id], 'fdskq') },
      h('span', {}, s.name), h('span', { class: 'muted' }, skSrc(s)), h('span', { class: 'd' }, s.s || s.d)))) : [h('li', { class: 'hint' }, !skl ? 'Loading the Library…' : ql ? 'No skill in the Library matches.' : 'Every skill in the Library is already in this file.')])); };
  box.replaceChildren(
    h('div', { class: 'sks', role: 'list', 'aria-label': 'Skills in this file' }, ...fd.skills.map(t => h('span', { class: 'sk' + (skl && !known(t) ? ' bad' : ''), role: 'listitem', title: t },
      B.skillName(t), skl && !known(t) && h('span', { class: 'muted' }, 'not installed'),
      h('button', { type: 'button', class: 'b-ghost x', 'aria-label': 'Remove skill ' + t, onclick: () => put(fd.skills.filter(y => y !== t), 'fdskadd') }, ico('x', 12)))),
      h('button', { type: 'button', class: 'sk add', id: 'fdskadd', 'aria-expanded': String(!!open), onclick: () => { fdSk(!open); $(open ? 'fdskadd' : 'fdskq').focus(); } }, open ? 'Done adding' : '+ Add skill')),
    open && h('div', { class: 'skp' },
      h('input', { type: 'search', id: 'fdskq', value: q || '', placeholder: 'Search the Library', 'aria-label': 'Search the Library', spellcheck: 'false', oninput: res,
        onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); $('fdskres').querySelector('button')?.click(); } // Enter must not send the form
          else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fdSk(false); $('fdskadd').focus(); } } }), // Escape closes the search, not the dialog
      h('ul', { id: 'fdskres', class: 'skres', 'aria-label': 'Skills in the Library' })));
  if (open) res();
}
async function openFile(id, preset) { // preset: fields to start from (Undo)
  const k = b.cards[id], fresh = !preset && !files[id]?.fields && k === 'boss', f = fresh ? B.NEW_BOSS : preset || files[id]?.fields;
  fd = { id };
  $('fdtitle').textContent = (files[id] ? 'Edit ' : 'Write ') + id + '.md'; // Undo and Bring back start from old fields, but the file may be gone
  $('fdsub').textContent = `In .claude/agents of ${projects.find(p => p.key === cur)?.name ?? 'this project'}. Nothing is written until you review it and click Write file.`
    + (k === 'agent' ? '' : ' Agent(…) and a team section are added from the lines on the board.');
  $('fddesc').value = f?.description ?? '';
  $('fdmodel').replaceChildren(...B.MODELS.map(m => h('option', { value: m }, m)));
  $('fdmodel').value = f?.model ?? (k === 'agent' ? 'sonnet' : 'opus'); // spec 2: Opus plans, Sonnet and Haiku do the work
  const have = f?.tools ?? DEF_TOOLS;
  $('fdtools').replaceChildren(...B.TOOLS.map(t => h('div', { class: 'chk' }, h('input', { type: 'checkbox', id: 'fdt-' + t, value: t, checked: have.includes(t) }), h('label', { for: 'fdt-' + t }, t, h('span', { class: 'muted', style: 'margin-left:6px' }, B.TOOL_INFO[t])))));
  $('fdins').value = f?.instructions ?? '';
  fd.skills = [...new Set([...(f?.skills ?? []), ...(!preset && files[id]?.builtin || [])])]; fdSk(false); // builtin: the board's Boss skills an older Boss file lacks, offered here and shown in the review
  $('fdskhint').textContent = k === 'agent' ? 'From the Library. Personal and plugin skills load only when its lead has Load my setup on.' : 'From the Library. Their text goes into its prompt when its session starts.';
  fdStep('edit'); $('fdlg').showModal(); $('fddesc').focus();
  if (!skl) { const { ok, d } = await api('/api/skills?key=' + encodeURIComponent(cur)); if (ok) skl = d.skills; }
  if (fd.id !== id) return; // closed and opened for another card meanwhile
  if (fresh) fd.skills = B.installed(B.NEW_BOSS.skills, (skl || []).map(x => x.id)); // installed ids only: the write refuses unknown ones
  fdSk(!!$('fdskq'), $('fdskq')?.value); // again with the Library: marks what is not installed
}
$('fdform').onsubmit = async e => {
  e.preventDefault();
  const go = $('fdgo'); if (go.disabled) return;
  go.disabled = true;
  try {
    if (fd.step === 'edit') {
      await flush(); // the server plans from the saved board
      fd.fields = { description: $('fddesc').value, instructions: $('fdins').value, model: $('fdmodel').value, tools: [...document.querySelectorAll('#fdtools input:checked')].map(i => i.value), skills: fd.skills };
      const { ok, d } = await api('/api/agent/preview', { key: cur, id: fd.id, fields: fd.fields });
      if (!ok) { $('fderr').textContent = d.error || 'Could not review the file.'; return; }
      fdShow(d); go.focus();
    } else {
      const { ok, d } = await api('/api/agent/write', { key: cur, id: fd.id, fields: fd.fields, hash: fd.r.hash, after: fd.r.after });
      if (!ok) { $('fderr').textContent = d.error || 'Could not write the file.'; return; }
      const q = fd; $('fdlg').close(); if (q.talk && dr?.id === q.id) dr = null; note = { kind: 'ok', text: d.result }; await loadBoard(cur);
      written(q);
    }
  } finally { go.disabled = false; }
};
// The review of an agent file, like a code review: one column, removed lines red with −, added lines green with +, the words that
// changed marked inside them. A new file, or one that does not change, shows plain. Text goes in as text nodes: a manager wrote it
function review(before, after, hire) {
  const r = !hire && before !== after && B.rows(before, after), plain = t => h('div', {}, h('h3', {}, t), h('pre', {}, after));
  if (hire) return plain('New file');
  if (!r) return plain('No change');
  if (!r.add && !r.del) return plain('Only the line endings change');
  const sign = { ' ': ' ', '-': '−', '+': '+' }, tag = { ' ': 'span', '-': 'del', '+': 'ins' };
  return h('div', {}, h('h3', {}, `Changes: +${r.add} −${r.del}. Red is now on disk, green is after you write.`),
    h('pre', { class: 'dv' }, ...r.rows.map(x => h(tag[x.op], { class: 'dl' }, h('i', { 'aria-hidden': 'true' }, sign[x.op]), ...x.parts.map(p => p.hl ? h('mark', {}, p.t) : p.t)))));
}
const toChange = el => requestAnimationFrame(() => el.querySelectorAll('.dv').forEach(pre => { const c = pre.querySelector('del,ins'); if (c) pre.scrollTop = c.offsetTop - 40; })); // the first change in view

function fdShow(d) { // the review step: before and after
  fd.r = d;
  const hire = d.action === 'hire';
  $('fdsum').textContent = (hire ? `Creates .claude/agents/${fd.id}.md.` : d.before === d.after ? 'Nothing changes: the file already says this.' : `Replaces .claude/agents/${fd.id}.md.`)
    + (d.hides ? ' Also adds .claude/agents/ to .git/info/exclude, so git ignores agent files.' : '')
    + (runs(fd.id) && sstate[fd.id] && sstate[fd.id].run !== 'none' ? ` Then its session restarts with a handover${sstate[fd.id].run !== 'busy' ? '' : fd.timing === 'now' ? ', stopping its current turn' : ' after its current turn'}, so it works from the new file.` : ''); // by hand too: no Restart with handover to find and confirm after (notes F13)
  $('fddiff').replaceChildren(review(d.before, d.after, hire)); toChange($('fddiff'));
  fdStep('review');
  if (fd.talk) $('fdback').textContent = 'Cancel';
}
$('fdback').onclick = () => { if (fd.step === 'review' && !fd.talk) { fdStep('edit'); $('fddesc').focus(); } else $('fdlg').close(); };
$('fdlg').onclose = () => vis('[data-f="a:file"]')?.focus();

/* ---- the chat (was the Talk page, m11): the conversation with whoever answers for the selected card; its Setup, Team and History are panes ---- */
// Cards that run as their own session (server board.js reach): the Boss or a lead wired to You, or a lead under a Boss wired to You
const runs = id => !!b && ['boss', 'lead'].includes(b.cards[id]) && (b.parent[id] === 'you' || (b.cards[id] === 'lead' && b.parent[id] === 'boss' && b.parent.boss === 'you'));
const chatOf = id => runs(id) ? id : b.parent[id]; // a running manager talks for itself; an agent through its lead
function talkShows(i, id = tk) {
  if (i.kind === 'tool' || i.pq || !id) return false; // pq: one permission ask or answer; the chat has the turn's one line, Activity has each
  if (i.kind === 'report') return repHere(id);
  const c = chatOf(id);
  return i.from === id || i.to === id || (c !== id && (i.from === c || i.to === c) && (i.from === 'you' || i.to === 'you' || i.kind === 'prop'));
}
// another card: drop the last one's asks and cards first, or the first count would see them
// Selecting a card (board, sidebar) is what Talk… did; render() resets the chat when the card changes. focus: Talk… buttons go to the composer
function openTalk(id, focus = true) { closeAdd(); sel = id; view = 'talk'; if (focus) full = false; wire = null; sk0 = null; render(); if (focus) $('ttext').focus(); }
// Setup editor (m11): a draft of the file's fields, edited in place and written through the usual review (spec 1). It is drawn only when
// the card, its file or ro changes, or on a click here: a poll render must not wipe what you are typing
let dr = null, sk0 = null; // dr: { id, base (JSON of the fields it started from), fields, timing: 'after'|'now' }
const drDirty = () => !!dr && JSON.stringify(dr.fields) !== dr.base;
const clone = o => JSON.parse(JSON.stringify(o));
function drawSetup() {
  const f = files[tk], fl = f?.fields, box = $('tsetup'), par = b.parent[tk];
  if (isFound(tk) || !par) return box.replaceChildren(h('div', { class: 'sh' }, h('h2', {}, 'Setup')), h('p', { class: 'sl' }, isFound(tk) ? `Found in .claude/agents/${tk}.md. The board didn't make it, so it stays read-only until you wire it to a lead.` : 'Wire it first: only cards on the tree get a file.'));
  if (fl && (dr?.id !== tk || !drDirty())) dr = { id: tk, base: JSON.stringify(fl), fields: clone(fl), timing: dr?.id === tk ? dr.timing : 'after' }; // nothing edited: follow the file
  const redraw = () => { sk0 = null; keep(renderTalk); }, F = dr?.fields;
  const x = (label, fn) => h('button', { type: 'button', class: 'b-ghost x', 'aria-label': label, 'data-f': 'sx:' + label, disabled: ro, onclick: fn }, ico('x', 12));
  const sh = (t, n) => h('div', { class: 'sh' }, h('h3', {}, t), n != null && h('span', { class: 'n' }, String(n)));
  const left = fl ? B.TOOLS.filter(t => !F.tools.includes(t)) : [], busy = runs(tk) && sstate[tk]?.run === 'busy';
  box.replaceChildren(...[h('div', { class: 'sh' }, h('h2', {}, 'Setup'), fl && h('span', { class: 'n' }, 'Nothing changes until you write it')),
    !fl && h('p', { class: 'sl' }, f ? `.claude/agents/${tk}.md has parts the board can't keep. Change it by hand.` : 'No agent file yet.'),
    !f && h('div', { class: 'acts' }, h('button', { class: 'b-sec sm', 'data-f': 'a:file', disabled: ro || !par, onclick: () => openFile(tk) }, 'Write file…')),
    fl && h('div', { class: 'fld' }, h('label', { for: 'tsd' }, 'About'), h('input', { type: 'text', id: 'tsd', 'data-f': 'sd', value: F.description, disabled: ro, oninput: e => { F.description = e.target.value; setupDirty(); } })),
    fl && h('div', { class: 'fld' }, h('label', { for: 'tsm' }, 'Model'), h('select', { id: 'tsm', 'data-f': 'sm', disabled: ro, onchange: e => { F.model = e.target.value; setupDirty(); } }, ...B.MODELS.map(m => h('option', { value: m, selected: m === F.model }, m)))),
    fl && sh('Tools', F.tools.length),
    fl && h('div', { class: 'tgrid' }, ...F.tools.map(t => h('div', { class: 'tt' }, h('b', {}, t), B.TOOL_INFO[t] && h('span', {}, B.TOOL_INFO[t]), x('Remove tool ' + t, () => { F.tools = F.tools.filter(y => y !== t); redraw(); }))),
      left.length > 0 && h('div', { class: 'tt add' }, h('select', { 'aria-label': 'Add a tool', 'data-f': 'stool', disabled: ro, onchange: e => { if (e.target.value) { F.tools.push(e.target.value); redraw(); } } },
        h('option', { value: '' }, '+ Add a tool'), ...left.map(t => h('option', { value: t }, `${t}: ${B.TOOL_INFO[t]}`))))),
    fl && sh('Skills', F.skills.length),
    fl && h('div', { class: 'sks' }, ...F.skills.map(t => h('span', { class: 'sk' }, t, x('Remove skill ' + t, () => { F.skills = F.skills.filter(y => y !== t); redraw(); }))),
      h('button', { type: 'button', class: 'sk add', 'data-f': 'slib', disabled: ro, onclick: () => openLib({ id: tk, have: () => dr.fields.skills, put: id => { if (!dr.fields.skills.includes(id)) dr.fields.skills.push(id); } }) }, '+ Add from Library')),
    fl && h('div', { class: 'sh' }, h('h3', {}, h('label', { for: 'tsi' }, 'Instructions'))),
    fl && h('textarea', { id: 'tsi', rows: 8, 'data-f': 'si', disabled: ro, oninput: e => { F.instructions = e.target.value; setupDirty(); } }, F.instructions),
    runs(tk) && fullBox(tk, 't'),
    fl && runs(tk) && h('div', { id: 'ttiming', hidden: !busy, style: 'margin-top:14px;display:flex;flex-wrap:wrap;align-items:center;gap:8px' }, h('span', { id: 'tml', class: 'sl', style: 'font-weight:500' }, 'Takes effect'),
      h('div', { class: 'seg', role: 'radiogroup', 'aria-labelledby': 'tml' }, ...[['after', 'After current task'], ['now', 'Now (stops its current turn)']].map(([k, n]) =>
        h('button', { type: 'button', role: 'radio', 'aria-checked': String(dr.timing === k), 'data-f': 'tm:' + k, onclick: () => { dr.timing = k; redraw(); } }, n)))),
    fl && h('p', { id: 'tserr', class: 'err', role: 'alert' }),
    fl && h('div', { class: 'savebar' },
      h('button', { type: 'button', id: 'tsrev', class: 'b-pri sm', 'data-f': 'srev', disabled: ro || !drDirty() && !f.stale, onclick: () => reviewFile(tk, { description: F.description, instructions: F.instructions, model: F.model, tools: [...F.tools], skills: [...F.skills] }) }, 'Review and write…'),
      h('button', { type: 'button', id: 'tsdis', class: 'b-ghost sm', 'data-f': 'sdis', disabled: !drDirty(), onclick: () => { dr = null; redraw(); } }, 'Discard changes'))].filter(Boolean));
}
// an out-of-date file can be written again as it is
const setupDirty = () => { const same = !drDirty(); $('tsrev').disabled = ro || same && !files[tk]?.stale; $('tsdis').disabled = same; };
// The Talk page's write: the usual review dialog, then the session (if any) restarts with a handover so it runs the new file
async function reviewFile(id, fields) {
  await flush(); // the server plans from the saved board
  const { ok, d } = await api('/api/agent/preview', { key: cur, id, fields });
  $('tserr').textContent = ok ? '' : d.error || 'Could not review the file.'; if (!ok) return;
  fd = { id, fields, talk: true, timing: dr?.timing || 'after' };
  $('fdtitle').textContent = `Edit ${id}.md`; $('fdsub').textContent = `In .claude/agents of ${projects.find(p => p.key === cur)?.name ?? 'this project'}. Nothing is written until you click Write file.`;
  fdShow(d); $('fdlg').showModal(); $('fdgo').focus();
}
async function written(q) {
  const s = sstate[q.id];
  if (!runs(q.id) || !s || s.run === 'none') return;
  const { ok, d } = await api('/api/session/restart', { key: cur, id: q.id, now: q.timing === 'now' && s.run === 'busy' });
  if (!ok) { note = { kind: 'err', text: d.error || 'Could not restart the session.' }; if ($('tserr')) $('tserr').textContent = note.text; }
  feedPoll();
}
// Cards You let go (history 'fire') are off the board, so their history has no card to open: History lists them under every card, each with
// Bring back: the card goes back on the board (kind and parent guessed from who proposed it, both yours to change), then its old file goes
// through the usual review and write. A bring-back being set up: bk = { name, kind, parent }
let bk = null;
function letGone() {
  const ids = Object.keys(hist).filter(id => !Object.hasOwn(b.cards, id) && hist[id][0]?.what === 'fire' && hist[id][0].undo).sort();
  if (!ids.length) return [];
  const kinds = k => Object.keys(b.cards).filter(p => !pend.has(p) && !B.allowed(b.cards[p], k)).sort((x, y) => ['you', 'boss', 'lead'].indexOf(b.cards[x]) - ['you', 'boss', 'lead'].indexOf(b.cards[y]) || x.localeCompare(y));
  // where it was: the history's kind and parent (newer server), else a guess from who proposed letting it go. Either way the pickers decide
  const guess = id => { const e = hist[id][0], by = /proposed by ([a-z0-9-]+)/.exec(e.by)?.[1], kind = ['agent', 'lead'].includes(e.kind) ? e.kind : by === 'boss' && !id.includes('-') ? 'lead' : 'agent', dp = id.split('-')[0], ps = kinds(kind);
    const was = e.kind && e.parent ? e.parent : null, fit = was && ps.includes(was);
    return { name: id, kind, was, fit, parent: fit ? was : kind === 'lead' ? (ps.includes('boss') ? 'boss' : 'you') : ps.includes(dp) && dp !== id ? dp : ps.includes(by) ? by : ps.find(p => b.cards[p] === 'lead') || ps[0] }; };
  return [h('div', { class: 'sh', style: 'margin-top:20px' }, h('h2', {}, 'Let go'), h('span', { class: 'n' }, String(ids.length))), h('p', { class: 'sl muted' }, 'Cards You let go. Their files are deleted; the last text of each is kept here.'),
    ...ids.map(id => { const e = hist[id][0], o = bk?.name === id;
      return h('div', { class: 'rowl', style: 'flex-wrap:wrap' }, h('span', {}, h('span', { class: 'mono' }, id), h('br'), h('span', { class: 'muted', style: 'font-size:11.5px' }, `Let go by ${e.by} · ${new Date(e.t).toLocaleString()}`)),
        !o && h('button', { class: 'b-ghost sm r', 'data-f': 'bk:' + id, disabled: ro, onclick: () => { bk = guess(id); keep(renderTalk); vis(`[data-f="${CSS.escape('bkk:' + id)}"]`)?.focus(); } }, 'Bring back…'),
        o && h('div', { class: 'bkf', role: 'group', 'aria-label': 'Bring back ' + id },
          h('label', {}, 'As', h('select', { 'data-f': 'bkk:' + id, onchange: e => { bk.kind = e.target.value; const ps = kinds(bk.kind); if (!ps.includes(bk.parent)) bk.parent = ps[0]; keep(renderTalk); } }, ...['agent', 'lead'].map(k => h('option', { value: k, selected: bk.kind === k }, k)))),
          h('label', {}, 'under', h('select', { 'data-f': 'bkp:' + id, onchange: e => { bk.parent = e.target.value; } }, ...kinds(bk.kind).map(p => h('option', { value: p, selected: bk.parent === p }, N(p))))),
          h('button', { class: 'b-sec sm', 'data-f': 'bkgo:' + id, disabled: ro || !bk.parent, onclick: () => bringBack(e.undo) }, 'Put it back and review its file…'),
          h('button', { class: 'b-ghost sm', 'data-f': 'bkno:' + id, onclick: () => { bk = null; keep(renderTalk); vis(`[data-f="${CSS.escape('bk:' + id)}"]`)?.focus(); } }, 'Cancel'),
          bk.was && h('p', { class: 'hint', style: 'width:100%' }, bk.fit ? `It was ${bk.kind === 'lead' ? 'a lead' : 'an agent'} under ${bk.was === 'you' ? 'You' : N(bk.was)}.` : `It was under ${bk.was}, which is not on the board now (or can't take it): pick where it goes.`),
          !bk.was && h('p', { class: 'hint', style: 'width:100%' }, 'Its kind and old place were not recorded, so these are a guess from who proposed letting it go.'),
          h('p', { class: 'hint', style: 'width:100%' }, 'The card goes back on the board now. Its file is written only when you click Write file in the review; cancel there and the card stays, with no file.'))); })];
}
async function bringBack(undo) {
  const { name, kind, parent } = bk;
  if (Object.hasOwn(b.cards, name)) { note = { kind: 'err', text: `${name} is on the board already.` }; return renderNote(); }
  b = { ...b, cards: { ...b.cards, [name]: kind }, parent: { ...b.parent, [name]: parent } }; bk = null; sel = name;
  note = { kind: 'ok', text: `${name} is back on the board under ${N(parent)}. Review its old file to write it back.` }; changed();
  await flush(); // the review plans from the saved board
  openFile(name, undo);
}
// The status chip and the message label change with every ask: they update alone, as a full redraw would cut off typing in a card
function talkLive(C = C1) {
  if (!C.main) return colLive(C);
  const k = b.cards[tk], par = b.parent[tk], c = chatOf(tk), ss = sstate[tk];
  const [t, cl] = k === 'agent' ? [`Runs inside ${par ? N(par) : 'nobody'}`] : !runs(tk) ? ['Not running'] : asks(tk) ? ['Waits for You', 's-wait'] : ss?.run === 'busy' ? ['Working', 's-busy'] : ss?.run === 'idle' ? ['Running', 's-run'] : ss?.run === 'saved' ? ['Session saved'] : ['No session yet'];
  $('tlive').textContent = $('tlive').title = t; $('tlive').className = 'st2 ' + (cl || '');
  // Context: how full the talking session's context was after its last turn (the CLI's own count); Claude Code compacts it on its own when nearly full
  const cx = c && sstate[c]?.ctx, pc = cx ? Math.min(100, Math.round(100 * cx.used / cx.max)) : 0; $('tctx').hidden = !cx;
  if (cx) { $('tctx').className = 'ctxm' + (pc >= 80 ? ' hi' : ''); $('tctx').setAttribute('aria-valuenow', pc); $('tctx').setAttribute('aria-label', `Context of ${N(c)}`); $('tctx').querySelector('.ctxt').textContent = `Context ${pc}%`;
    $('tctx').querySelector('.ctxb span').style.width = pc + '%'; $('tctx').title = `${N(c)}'s context after its last turn: ${fmtU(cx.used)} of ${fmtU(cx.max)} tokens.${c !== tk ? ` ${N(tk)} runs inside it.` : ''} When it is nearly full, Claude Code sums up the older talk on its own; a new session starts empty.`; }
  $('tlabel').textContent = labelFor(c); stopVis(C1);
}
const labelFor = c => c && runs(c) ? `Message ${N(c)}` + (asks(c) ? ' (it waits for your answer to its ask above)' : sstate[c]?.run === 'busy' ? ' (it is working: this waits until its turn ends)' : '') : 'Nobody to message';
function renderTalk() {
  tok = !!b && !!tk && Object.hasOwn(b.cards, tk) && !pend.has(tk) && tk !== 'you';
  $('chat').hidden = $('pcardb').hidden = $('tlive').hidden = !tok; if (!tok) $('tctx').hidden = true; $('cempty').hidden = $('pnone').hidden = tok;
  if (!tok) { // the calm empty state, in the centre and in the card panes
    $('tchain').replaceChildren(); $('tchain').title = '';
    $('cempty').textContent = $('pnone').textContent = !b ? (cur ? (note ? '' : 'Loading board…') : 'No project is switched on. Switch one on under Projects, or create a new project.')
      : tk === 'you' ? 'You are the top of the chain. Select the Boss or a lead to talk with it.' : 'Select the Boss or a lead, in the sidebar or on the board, to talk with it.';
    return renderSplit();
  }
  const k = b.cards[tk], par = b.parent[tk], c = chatOf(tk), f = files[tk], fl = f?.fields, ss = sstate[tk], chain = [];
  for (let x = tk; x; x = x === 'you' ? null : b.parent[x]) chain.unshift(x);
  $('tchain').replaceChildren(...chain.flatMap((x, i) => [i ? h('span', { 'aria-hidden': 'true', class: 'muted' }, '›') : null, i === chain.length - 1 ? h('b', {}, N(x)) : h('span', {}, N(x))]).filter(Boolean)); $('tchain').title = chain.map(N).join(' › '); // the whole chain, when a narrow bar shortens its first crumbs
  const kids = Object.keys(b.parent).filter(x => b.parent[x] === tk).sort();
  const hs = hist[tk] || [];
  $('tcard').replaceChildren(...[
    h('h1', {}, N(tk), (fl?.model || f?.model) && h('span', { class: 'chip' }, fl?.model || f?.model), bigSk(tk) && h('span', { class: 'pill', title: bigSk(tk) }, 'Skill text is large')),
    h('p', { class: 'desc' }, f?.description || 'No agent file yet.'), skv(tk).length ? skList(skv(tk)) : '', // replaceChildren writes false as text
    h('p', { class: 'meta' }, k !== 'you' && h('span', {}, 'Reports to ', h('b', {}, par ? N(par) : 'nobody')), f && h('span', { class: 'mono' }, tk + '.md')), h('p', { class: 'meta', id: 'tuse', hidden: !useLine(tk) }, useLine(tk) || ''), h('p', { class: 'meta pcw', id: 'twhy' }, whyOf(tk).t)]);
  const key = JSON.stringify([tk, fl, !!f, ro, runs(tk), !!b.full?.[tk], !!par, isFound(tk)]);
  if (key !== sk0) { sk0 = key; drawSetup(); } else { const tm = $('ttiming'); if (tm) tm.hidden = ss?.run !== 'busy'; }
  $('tmore').replaceChildren(...[h('div', { class: 'sh' }, h('h2', {}, 'Team'), h('span', { class: 'n' }, String(kids.length))), !kids.length && h('p', { class: 'sl muted' }, 'Nobody reports to it yet.'),
    ...kids.map(x => h('div', { class: 'rowl' }, h('span', { class: 'chip' }, b.cards[x]), h('span', { class: 'mono' }, x), h('span', { class: 'muted r' }, pend.has(x) ? 'proposed' : files[x]?.model || 'no file')))].filter(Boolean));
  renderTpl(); renderHealth();
  $('thist').replaceChildren(...[h('div', { class: 'sh' }, h('h2', {}, 'History of changes'), h('span', { class: 'n' }, String(hs.length))), !hs.length && h('p', { class: 'sl muted' }, 'No changes written from the board yet.'),
    ...hs.map((e, i) => h('div', { class: 'rowl' }, h('span', {}, `${e.what === 'hire' ? 'File written' : e.what === 'fire' ? 'Let go' : 'File changed'} by ${e.by}`, h('br'), h('span', { class: 'muted', style: 'font-size:11.5px' }, new Date(e.t).toLocaleString())),
      e.undo && !fl && e.what === 'fire' && h('button', { class: 'b-ghost sm r', 'data-f': 'undo:' + i, disabled: ro || !par, title: 'Write its file back as it was when it was let go; you review it first', onclick: () => openFile(tk, e.undo) }, 'Undo…'), // the card is back on the board, its file is not
      e.undo && fl && h('button', { class: 'b-ghost sm r', 'data-f': 'undo:' + i, disabled: ro || !par || JSON.stringify(e.undo) === JSON.stringify(fl), title: JSON.stringify(e.undo) === JSON.stringify(fl) ? 'Its Setup lines are the same as now (only the team section changed)' : 'Put the file as it was before this change into Setup; review and write it to undo', onclick: () => {
        dr = { id: tk, base: JSON.stringify(fl), fields: clone(e.undo), timing: dr?.timing || 'after' }; sk0 = null; setPane('setup'); $('tsrev')?.focus();
      } }, 'Undo…'))), ...letGone()].filter(Boolean));
  $('ttitle').textContent = c === tk ? `Talk with ${N(tk)}` : c ? `Talk with ${N(c)} about ${N(tk)}` : `${N(tk)}`;
  const can = !!c && runs(c);
  $('tsub').textContent = !c ? 'It reports to nobody, so there is nobody to talk to about it.' : !can ? `${N(c)} does not run as a session now: it needs a line up to You.`
    : c === tk ? 'It answers to the board. It can propose a team; you accept or override.' : `${N(c)} answers for it and can propose changes to it.`;
  talkLive();
  $('ttext').disabled = $('tgo').disabled = ro || !can; dictVis(C1);
  const T = $('tmsgs'), show = fitems.filter(i => talkShows(i));
  const op = C1.ok !== cur + ':' + tk; if (op) { C1.ok = cur + ':' + tk; colOpen(C1); } // another card: its draft, its New line
  const S = $('tscroll'), at = S.scrollTop, end = op || tks !== tk || S.scrollHeight - at - S.clientHeight < 40; tks = tk; // a redraw keeps your place unless you were at the end
  colFill(C1, show); colScroll(C1, end, at); // only rows that changed are drawn again
  renderProp(); renderTalkPerms(); renderAsk(); tabs(); renderSplit();
}
/* ---- Getting started: while a project has no talk, the chat shows its real steps, ticked from live state: switched on; one manager answers to
   You; its file written; its chat open (what Start project does); the first message, which starts its session. Done steps fold into one line;
   only the first open step has a button, and it calls what the page already does for it. Its x hides it for this project (localStorage) ---- */
const GS = { fed: null, file: false }; // fed: the project whose feed has answered (before that, "no talk" is not known); file: a step opened the file dialog
const gsKey = () => 'board.gs.' + cur, gsOff = () => lsGet(gsKey()) === '1', gsTalk = () => fitems.some(i => i.kind !== 'tool');
const gsAddBoss = () => { b = { ...b, cards: { ...b.cards, boss: 'boss' }, parent: { ...b.parent, boss: null } }; sel = 'boss'; note = { kind: 'ok', text: 'Added a Boss. It is not connected yet: draw a line from You to it.' }; changed(); }; // as the board's + Boss
function gsSteps() {
  const p = projects.find(x => x.key === cur), md = B.mode(b), m = md.mode === 'boss' ? md.kids[0] : null, f = m && files[m], nm = !m || m === 'boss' ? 'the Boss' : N(m), Nm = nm[0].toUpperCase() + nm.slice(1);
  const boss = Object.hasOwn(b.cards, 'boss'), others = md.kids.filter(x => x !== 'boss'), why = boss && b.parent.boss !== 'you' && B.refuse(b, 'you', 'boss');
  return [
    { ok: !!p?.on && !ro, t: 'Switch the project on', d: 'It is switched off, so nothing in it can run or change.', did: 'Switched on', go: ['Switch on', () => setOn(cur, true)] },
    { ok: !!m, did: `${Nm} answers to You`, t: 'Add a Boss and connect it to You',
      ...(!boss ? { d: others.length ? `${others.map(N).join(', ')} each answer to You. A Boss above them runs the team, and You talk only to it.` : 'The Boss plans the work and hires leads. You talk only to it.', go: ['Add a Boss', gsAddBoss] }
        : b.parent.boss !== 'you' ? { d: why ? `The Boss is on the board but can't be connected: ${why}` : 'The Boss is on the board but not connected to You.', go: why ? ['Open the Board', () => setPane('board')] : ['Connect it to You', () => done(B.wire(b, 'you', 'boss'), 'Wired the Boss to You. Work now flows to it from there.')] }
        : { d: `${others.map(N).join(', ')} also answer${others.length > 1 ? '' : 's'} to You. With only the Boss answering to You, it runs the whole team.`, go: ['Move my leads under the Boss', () => done(others.reduce((nb, x) => B.wire(nb, 'boss', x), b), 'All your leads now report to the Boss. The board re-arranged.')] }) },
    { ok: !!f && !f.stale, t: `Write ${m ? nm + "'s" : 'its'} file`, did: `${Nm}'s file written`, d: f?.stale ? `${m}.md is out of date: the lines on the board changed since it was written.` : 'Its agent file in .claude/agents says who it is and what it may use. You review it before anything is written.',
      go: f?.stale ? ['Review and write…', async () => { GS.file = true; await openFile(m); $('fdform').requestSubmit(); }] : ['Write file…', () => { GS.file = true; openFile(m); }] },
    { ok: !!m && tok && chatOf(tk) === m, t: 'Press Start project', did: `Chat with ${nm} open`, d: `It opens the chat with ${nm}.`, go: !$('start').disabled && ['Start project', () => $('start').click()] },
    // the team is built by talking: the first message says what to make and asks for the leads; the draft leaves the cursor where the aim goes
    { ok: false, t: `Tell ${nm} what you want`, d: `Your first message starts its session. Say what this project should make: ${nm} works out a short roadmap with you, then proposes the leads it needs, each lead proposes its agents and their skills, and you change the team by talking to them.`,
      go: tok && !$('ttext').disabled && ['Draft the first message', () => { const a = 'I want to make: ', T = $('ttext'); fillBox(`${a}\n\nWork out a short roadmap with me first: the stages, what is in and out of scope, and the leads each stage needs. Tell me what you would add or cut.`); if (T.value.startsWith(a)) T.setSelectionRange(a.length, a.length); }] }];
}
// In the chat after its (empty) list when a card is open, else in its own scroll where the empty-state line would be
function gsDraw() {
  const E = $('gs'), on = !!b && !!cur && GS.fed === cur && fkey === cur && view === 'talk' && !gsTalk() && !gsOff(), had = E.contains(document.activeElement);
  const was = E.hidden; E.hidden = !on; $('gse').hidden = !on || tok; $('cempty').hidden = tok || on; if (was !== E.hidden) renderAsk(); // the starter prompts wait while it shows
  if (!on) return E.replaceChildren();
  if (tok && E.previousElementSibling !== $('tmsgs')) $('tmsgs').after(E); else if (!tok && E.parentNode !== $('gsew')) $('gsew').append(E);
  const st = gsSteps(), open = st.filter(s => !s.ok), n = st.length - open.length, go = open[0]?.go;
  E.replaceChildren(h('div', { class: 'gsh' }, h('h2', { id: 'gsh' }, 'Get started'), h('span', { class: 'muted' }, `${n} of ${st.length} done`),
      h('button', { type: 'button', class: 'b-ghost x', 'data-f': 'gs:x', 'aria-label': 'Hide getting started for this project', title: 'Hide for this project', onclick: gsHide }, ico('x', 12))),
    ...[n > 0 && h('p', { class: 'gsdone' }, h('span', { class: 'sr' }, 'Done: '), ...st.filter(s => s.ok).map(s => h('span', {}, ico('ok', 12), s.did))),
    h('ol', { class: 'gsl' }, ...open.map((s, i) => h('li', { class: i ? '' : 'now' }, h('span', { class: 'gsn', 'aria-hidden': 'true' }, String(st.indexOf(s) + 1)),
      h('div', {}, h('b', {}, h('span', { class: 'sr' }, `Step ${st.indexOf(s) + 1}: `), s.t), h('p', {}, s.d)),
      !i && go && h('button', { type: 'button', class: 'b-sec sm', 'data-f': 'gs:go', onclick: go[1] }, go[0]))))].filter(Boolean));
  // the button You used went with its step (a feed answer redraws outside keep()): focus the next one
  if (had && !E.contains(document.activeElement)) requestAnimationFrame(() => { if (!document.activeElement || document.activeElement === document.body) E.querySelector('button[data-f="gs:go"]')?.focus(); });
}
function gsHide() { lsSet('1', gsKey()); gsDraw(); (tok && !$('ttext').disabled ? $('ttext') : !$('start').disabled ? $('start') : $('searchb')).focus(); }
function gsShow() { lsSet('0', gsKey()); gsDraw(); $('gs').querySelector('button[data-f="gs:go"]')?.focus(); }
const gsFed = key => { const was = GS.fed; GS.fed = key; if (was !== key || !$('gs').hidden) gsDraw(); }; // each feed answer: the first one shows it, talk hides it
$('fdlg').addEventListener('close', () => { if (GS.file) { GS.file = false; vis('[data-f="gs:go"]')?.focus(); } }); // after its own onclose: back to the step (or, once written, the next)
// The rail's tabs. Needs you opens by itself when something new waits, unless You are typing in Setup; panels are only hidden, so a draft survives
// What waits for You sits at the end of the chat, in the same scroll; a one-line strip above the composer says what and scrolls to it.
// Something new waiting scrolls the chat down to it (it used to switch the rail to its Needs you tab)
let tneed = 0, tks = null, tcnt = {};
function tabs() {
  const np = $('tperm').children.length, q = $('tq').children.length ? talkOpts().q : null, pp = $('tprop').children.length, n = np + !!q + pp;
  const grew = ['tperm', 'tq', 'tprop'].map($).find(e => e.children.length > (tcnt[e.id] || 0)); // the new card in full, buttons included (its end when taller than the chat)
  if (n > tneed && grew) requestAnimationFrame(() => { grew.scrollIntoView({ block: grew.offsetHeight > $('tscroll').clientHeight ? 'end' : 'nearest' }); stripVis(); });
  ['tperm', 'tq', 'tprop'].forEach(x => { tcnt[x] = $(x).children.length; });
  tneed = n; stripVis();
  $('nstext').textContent = [np && `${np} ask${np > 1 ? 's' : ''} to use a tool`, q && `${N(chatOf(tk))} asks ${q.o.qs.length === 1 ? 'a question' : q.o.qs.length + ' questions'}`, pp && `${pp} proposal${pp > 1 ? 's' : ''} to review`].filter(Boolean).join(' · ');
}
// The strip shows only while a waiting item is not fully in view
const hiddenItem = () => { const v = $('tscroll').getBoundingClientRect(); return ['tperm', 'tq', 'tprop'].map($).find(e => { if (!e.children.length) return false; const r = e.getBoundingClientRect(); return r.top < v.top - 1 || r.bottom > v.bottom + 1; }); };
const stripVis = () => { $('nstrip').hidden = !tok || !hiddenItem(); };
$('tscroll').addEventListener('scroll', stripVis, { passive: true });
$('nsgo').onclick = () => { const e = hiddenItem(); e?.scrollIntoView({ block: e.offsetHeight > $('tscroll').clientHeight ? 'end' : 'start' }); };
$('ptabs').onkeydown = e => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!d) return; const k = PANES[(PANES.indexOf(e.target.dataset.p) + d + PANES.length) % PANES.length]; if ($('pt-' + k).disabled) return; setPane(k); $('pt-' + k).focus(); };
PANES.forEach(k => { $('pt-' + k).onclick = () => k === 'lib' ? $('libb').click() : setPane(pane === k ? null : k); });
// The proposals of this card's manager (or its own): members with model, skills and instructions; Accept, Override models, Reject
function renderProp(C = C1) {
  const c = C.id && chatOf(C.id), mine = props.filter(q => (q.by === C.id || q.by === c) && colOf(q.by) === C);
  C.prop.replaceChildren(...mine.map(q => {
    const pick = ov[q.id] ||= {};
    return h('section', { class: 'prop', role: 'group', 'aria-label': 'Proposal from ' + N(q.by) },
      h('h3', {}, `${N(q.by)} proposes ${pcount(q) === 1 ? 'one change' : pcount(q) + ' changes'}`, h('span', { class: 'muted', style: 'font-weight:400;font-size:12px' }, 'Nothing changes until you accept')),
      q.tpl && h('p', { class: 'sl muted', style: 'margin-top:4px' }, `From template ${q.tpl}`),
      q.note && h('p', { class: 'pnote' }, q.note), // the manager's why: what it found and where from, read before deciding
      q.full && h('p', { class: 'warn', style: 'margin-top:4px;font-size:12px' }, `Also turns on Load my setup for ${N(q.by)}: your CLAUDE.md, plugins, hooks and MCP servers.`),
      q.self && h('article', { class: 'pm', 'aria-label': q.by + ', its own file' }, // review the full file in Accept's diff
        h('div', { class: 'pmh' }, h('b', { class: 'mono' }, '~ ' + q.by), h('span', { class: 'chip' }, 'its own file'), h('span', { class: 'chip' }, q.self.model)),
        h('p', { class: 'sl', style: 'margin-top:4px' }, q.self.description),
        q.self.skills.length ? h('div', { class: 'l2' }, ...q.self.skills.map(skChip)) : null,
        h('details', {}, h('summary', {}, 'Instructions'), h('pre', { class: 'ins' }, q.self.instructions))),
      ...(q.gone || []).map(g => h('article', { class: 'pm pg', 'aria-label': 'Let go ' + g.name }, // nothing to override: it is a removal
        h('div', { class: 'pmh' }, h('b', { class: 'mono' }, '− ' + g.name), h('span', { class: 'chip' }, 'let go'), h('span', { class: 'chip' }, g.kind)),
        h('p', { class: 'sl', style: 'margin-top:4px' }, g.why), h('p', { class: 'sl muted', style: 'margin-top:2px' }, `Its card leaves the board and ${g.name}.md is deleted. History keeps its text, so You can bring it back.`))),
      ...q.members.map(m => {
        const o = pick[m.name] ||= {}, mod = o.model || m.fields.model, lbl = 'display:block;margin-top:6px;font-weight:500';
        return h('article', { class: 'pm', 'aria-label': m.name },
          h('div', { class: 'pmh' }, h('b', { class: 'mono' }, (m.edit ? '~ ' : '+ ') + m.name), h('span', { class: 'chip' }, m.edit ? 'change' : m.kind), h('span', { class: 'chip' }, mod),
            mod !== m.fields.model && h('span', { class: 'live', style: 'font-size:11px' }, 'override, proposed ' + m.fields.model), m.full && h('span', { class: 'pill', style: 'font-size:11px' }, 'Load my setup')),
          h('p', { class: 'pdesc' }, m.fields.description),
          m.fields.skills.length ? h('div', { class: 'l2' }, h('span', { class: 'muted' }, 'Skills'), ...m.fields.skills.map(skChip)) : h('p', { class: 'sl muted', style: 'margin-top:4px' }, 'No skills'),
          h('p', { class: 'sl muted', style: 'margin-top:4px' }, 'Tools: ' + m.fields.tools.join(', ')),
          h('details', {}, h('summary', {}, 'Instructions'), h('pre', { class: 'ins' }, m.fields.instructions)),
          ped[q.id] && h('div', { class: 'models', role: 'radiogroup', 'aria-label': 'Model for ' + m.name }, ...B.MODELS.map(x => h('button', { type: 'button', class: 'b-sec sm', role: 'radio', 'aria-checked': String(mod === x), 'data-f': `m:${q.id}:${m.name}:${x}`,
            onclick: () => { if (x === m.fields.model) delete o.model; else o.model = x; keep(renderProp); } }, x))),
          ped[q.id] && !m.edit && h('label', { class: 'sl', style: lbl }, 'Name', h('input', { type: 'text', spellcheck: 'false', 'data-f': `n:${q.id}:${m.name}`, value: o.name ?? m.name,
            oninput: e => { const v = e.target.value.trim(); if (v === m.name) delete o.name; else o.name = v; } })),
          ped[q.id] && h('label', { class: 'sl', style: lbl }, 'Skills, comma separated', h('input', { type: 'text', spellcheck: 'false', 'data-f': `s:${q.id}:${m.name}`, value: (o.skills ?? m.fields.skills).join(', '),
            oninput: e => { o.skills = e.target.value.split(/[\s,]+/).filter(Boolean); } })));
      }),
      h('div', { class: 'acts' },
        h('button', { class: 'b-pri sm', 'data-f': 'p:acc:' + q.id, disabled: ro, onclick: () => reviewProp(q, C.perr) }, Object.values(pick).some(x => Object.keys(x).length) ? 'Accept with overrides…' : 'Accept…'),
        h('button', { class: 'b-sec sm', 'data-f': 'p:ov:' + q.id, 'aria-pressed': String(!!ped[q.id]), onclick: () => { ped[q.id] = !ped[q.id]; keep(renderProp); } }, ped[q.id] ? 'Done overriding' : 'Override…'),
        h('button', { class: 'b-ghost sm', 'data-f': 'p:rej:' + q.id, 'aria-expanded': String(Object.hasOwn(rj, q.id)), disabled: ro, onclick: () => { if (Object.hasOwn(rj, q.id)) delete rj[q.id]; else rj[q.id] = ''; keep(renderProp); $('rj:' + q.id)?.focus(); } }, 'Reject…'),
        q.by !== 'boss' && bossAsk('p:boss:' + q.id, `What do you think of ${N(q.by)}'s proposal (${B.propNames(q)})? Would you accept it, change it or reject it, and why?`)),
      Object.hasOwn(rj, q.id) && h('div', { class: 'rj' }, h('label', { class: 'sl', for: 'rj:' + q.id, style: 'display:block;margin-top:10px;font-weight:500' }, `Why? Optional: ${N(q.by)} reads it. Nothing is written.`),
        h('textarea', { id: 'rj:' + q.id, 'data-f': 'rj:' + q.id, rows: 2, maxlength: 2000, oninput: e => { rj[q.id] = e.target.value; } }, rj[q.id]),
        h('div', { class: 'acts' }, h('button', { class: 'b-pri sm', 'data-f': 'p:rjgo:' + q.id, disabled: ro, onclick: () => rejectProp(q, C.perr) }, 'Reject proposal'),
          h('button', { class: 'b-ghost sm', 'data-f': 'p:rjno:' + q.id, onclick: () => { delete rj[q.id]; keep(renderProp); } }, 'Cancel'))));
  }), ...skps.filter(s => (s.by === C.id || s.by === c) && colOf(s.by) === C).map(s => skCard(s, C)));
  if (C.main) tabs();
}
const pcount = q => q.members.length + !!q.self + (q.gone?.length || 0); // what a proposal changes: members, its own file, cards let go
// A skill from GitHub that a manager proposes (find_skills propose): where it is from, why, its files. Read and install shows every file first
const skCard = (s, C) => h('section', { class: 'prop', role: 'group', 'aria-label': `Skill ${s.name} from ${N(s.by)}` },
  h('h3', {}, `${N(s.by)} proposes a skill from GitHub`, h('span', { class: 'muted', style: 'font-weight:400;font-size:12px' }, 'Nothing is installed until you accept')),
  h('p', { class: 'pnote' }, s.why),
  h('article', { class: 'pm', 'aria-label': s.name },
    h('div', { class: 'pmh' }, h('b', { class: 'mono' }, '+ ' + s.name), h('span', { class: 'chip' }, 'skill'), h('span', { class: 'chip' }, s.license ? 'license ' + s.license : 'no license named'), h('span', { class: 'chip' }, `${s.stars} star${s.stars === 1 ? '' : 's'}`)),
    s.description && h('p', { class: 'pdesc' }, s.description),
    h('p', { class: 'sl muted', style: 'margin-top:4px' }, h('a', { href: s.url, target: '_blank', rel: 'noopener noreferrer' }, s.source), ` · ${s.files.length} file${s.files.length === 1 ? '' : 's'}` + (s.pushed ? ` · updated ${s.pushed}` : '')),
    s.exists && h('p', { class: 'warn', style: 'margin-top:4px;font-size:12px' }, `This project already has a skill named ${s.name}. Reading it shows the difference; installing replaces it.`)),
  h('div', { class: 'acts' },
    h('button', { class: 'b-pri sm', 'data-f': 'sk:acc:' + s.id, disabled: ro, onclick: () => skReview(s, C.perr) }, 'Read and install…'),
    h('button', { class: 'b-ghost sm', 'data-f': 'sk:rej:' + s.id, 'aria-expanded': String(Object.hasOwn(rj, 'sk:' + s.id)), disabled: ro, onclick: () => { const k = 'sk:' + s.id; if (Object.hasOwn(rj, k)) delete rj[k]; else rj[k] = ''; keep(renderProp); $('rj:' + k)?.focus(); } }, 'Reject…')),
  Object.hasOwn(rj, 'sk:' + s.id) && h('div', { class: 'rj' }, h('label', { class: 'sl', for: 'rj:sk:' + s.id, style: 'display:block;margin-top:10px;font-weight:500' }, `Why? Optional: ${N(s.by)} reads it. Nothing is installed.`),
    h('textarea', { id: 'rj:sk:' + s.id, 'data-f': 'rj:sk:' + s.id, rows: 2, maxlength: 2000, oninput: e => { rj['sk:' + s.id] = e.target.value; } }, rj['sk:' + s.id]),
    h('div', { class: 'acts' }, h('button', { class: 'b-pri sm', 'data-f': 'sk:rjgo:' + s.id, disabled: ro, onclick: () => skReject(s, C.perr) }, 'Reject skill'),
      h('button', { class: 'b-ghost sm', 'data-f': 'sk:rjno:' + s.id, onclick: () => { delete rj['sk:' + s.id]; keep(renderProp); } }, 'Cancel'))));
// Read and install: every file of the skill as the board fetched it (the difference, when the project has a skill of that name), then Install
async function skReview(s, E = $('tperr')) {
  const { ok, d } = await api(`/api/skillprop?key=${encodeURIComponent(cur)}&id=${encodeURIComponent(s.id)}`);
  if (!ok) { E.textContent = d.error || 'Could not read it.'; feedPoll(); return; }
  E.textContent = ''; pr = null; rv = null; sp = d;
  const was = new Map(d.current.map(f => [f.path, f.text])), had = d.current.length > 0, gone = d.current.filter(f => !d.files.some(n => n.path === f.path)), fl = n => `${n} file${n === 1 ? '' : 's'}`;
  $('pdtitle').textContent = `Install ${d.name} from GitHub`;
  $('pdsum').textContent = `${had ? 'Replaces' : 'Writes'} .claude/skills/${d.name} in this project with ${fl(d.files.length)} from ${d.source}${d.license ? ` (license ${d.license})` : ' (no license named)'}. Agents follow a skill as instructions, so read every file first.`
    + (had ? ` The project's own ${d.name} is replaced: below is the difference${gone.length ? `, and ${fl(gone.length)} of it ${gone.length === 1 ? 'goes' : 'go'}` : ''}.` : '');
  $('pdlist').replaceChildren(...d.files.map(f => { const o = was.get(f.path); return h('details', { class: 'pf', open: d.files.length <= 2 || f.path === 'SKILL.md' },
    h('summary', {}, `${f.path}: ${o === undefined ? 'new file' : o === f.text ? 'no change' : 'changes'}`), h('div', { class: 'diff' }, review(o ?? '', f.text, o === undefined))); }),
    ...gone.map(f => h('details', { class: 'pf' }, h('summary', {}, `Deletes ${f.path}`), h('div', { class: 'diff' }, h('h3', {}, 'Deleted when you install. This is the file as it is now:'), h('pre', { class: 'gonef' }, f.text)))));
  toChange($('pdlist'));
  $('pderr').textContent = ''; $('pdgo').disabled = ro; $('pdgo').textContent = had ? `Replace ${d.name}` : `Install ${fl(d.files.length)}`;
  $('pdlg').showModal(); $('pdgo').focus();
}
async function skInstall() {
  const go = $('pdgo'), s = sp; if (go.disabled || !s) return;
  go.disabled = true;
  try {
    const { ok, d } = await api('/api/skillprop/decide', { key: cur, id: s.id, accept: true, over: s.current.length > 0 });
    if (!ok) { $('pderr').textContent = d.error || 'Could not install it.'; return; }
    $('pdlg').close(); note = { kind: 'ok', text: `${d.replaced ? 'Replaced' : 'Installed'} ${d.name} in .claude/skills/${d.name}. ${N(s.by)} can give it to an agent now.` }; renderNote(); feedPoll(); loadSkl(cur);
  } finally { go.disabled = ro; }
}
async function skReject(s, E = $('tperr')) {
  const { ok, d } = await api('/api/skillprop/decide', { key: cur, id: s.id, accept: false, reason: rj['sk:' + s.id] || '' });
  E.textContent = ok ? '' : d.error || 'Could not reject it.'; if (ok) delete rj['sk:' + s.id]; feedPoll();
}
// A proposed skill with where it comes from (the Library's groups): this project, personal or a plugin; one the PC lacks says so
const skFrom = x => { const s = (skl || []).find(s => s.id === x) || (skl || []).find(s => lbHas([x], s.id)); return !skl ? '' : !s ? 'not installed' : s.kind === 'proj' ? 'this project' : s.kind === 'p' ? 'personal' : 'plugin ' + s.id.slice(0, s.id.indexOf(':')); };
const skChip = x => h('span', { class: 'chip', title: x }, B.skillName(x), skFrom(x) && h('span', { class: 'muted' }, '\u00a0· ' + skFrom(x))); // nbsp: a chip is a flex box, which drops a leading space

const rj = {}; // proposal id -> the reason being typed, while its Reject box is open
async function rejectProp(q, E = $('tperr')) {
  const { ok, d } = await api('/api/proposal/reject', { key: cur, pid: q.id, text: rj[q.id] || '' });
  E.textContent = ok ? '' : d.error || 'Could not reject it.'; if (ok) delete rj[q.id]; feedPoll();
}
// The review step (spec 1): every file the proposal writes, before and after, then Write
async function reviewProp(q, E = $('tperr')) {
  await flush(); // the server plans from the saved board
  const over = JSON.parse(JSON.stringify(ov[q.id] || {})), { ok, d } = await api('/api/proposal/preview', { key: cur, pid: q.id, over });
  if (!ok) { E.textContent = d.error || 'Could not review it.'; return; }
  E.textContent = '';
  pr = { q, over, items: d.items }; rv = null;
  const go = d.items.filter(i => !i.error), bad = d.items.find(i => i.error && !i.own), own = d.items.find(i => i.own), wr = go.filter(i => !i.del).length, dl = go.filter(i => i.del && i.before).length;
  const fl = n => `${n} file${n === 1 ? '' : 's'}`, gone = q.gone?.map(g => g.name) || [];
  $('pdtitle').textContent = `Accept ${N(q.by)}'s proposal`;
  $('pdsum').textContent = ([wr && `Writes ${fl(wr)}`, dl && `${wr ? 'deletes' : 'Deletes'} ${fl(dl)}`].filter(Boolean).join(', ') || 'Changes no file') + ' in .claude/agents' + (q.members.some(m => !m.edit) ? ` and adds the new cards under ${N(q.by)}` : '') + '.'
    + (gone.length ? ` Takes ${gone.join(', ')} off the board${q.gone.some(g => g.kind === 'lead') ? ' and stops ' + (q.gone.filter(g => g.kind === 'lead').length > 1 ? 'their sessions' : 'its session') : ''}; History keeps ${gone.length > 1 ? 'their files' : 'its file'} to bring back.` : '')
    + (own && !own.error ? ` ${q.by}.md changes too (its team list)${q.members.some(m => m.kind === 'agent' && !m.edit) ? ', so its session restarts with a handover' : ''}.` : '') + (own?.error ? ' ' + own.error : '')
    + (q.full ? ` Turns on Load my setup for ${N(q.by)}.` : '') + (d.hides ? ' Also adds .claude/agents/ to .git/info/exclude, so git ignores agent files.' : '');
  $('pdlist').replaceChildren(...d.items.map(i => h('details', { class: 'pf', open: d.items.length <= 2 && !i.error },
    h('summary', {}, i.del ? (i.before ? `Deletes ${i.name}.md` : `${i.name}: no file to delete, only its card goes`) : `${i.name}.md: ${i.error || (i.action === 'hire' ? 'new file' : i.before === i.after ? 'no change' : 'changes')}`),
    !i.error && (i.del ? i.before && h('div', { class: 'diff' }, h('h3', {}, 'Deleted when you accept. This is the file as it is now:'), h('pre', { class: 'gonef' }, i.before)) : h('div', { class: 'diff' }, review(i.before, i.after, i.action === 'hire'))))));
  toChange($('pdlist'));
  $('pderr').textContent = bad ? `${bad.name}: ${bad.error}` : ''; $('pdgo').disabled = !!bad || ro;
  $('pdgo').textContent = [wr && `Write ${fl(wr)}`, dl && `${wr ? 'delete' : 'Delete'} ${fl(dl)}`].filter(Boolean).join(', ') || 'Accept';
  $('pdlg').showModal(); $('pdgo').focus();
}
$('pdform').onsubmit = async e => {
  e.preventDefault(); if (sp) return skInstall(); if (rv) return stgWrite();
  const go = $('pdgo'); if (go.disabled || !pr) return;
  go.disabled = true;
  try {
    const { ok, d } = await api('/api/proposal/accept', { key: cur, pid: pr.q.id, over: pr.over, items: pr.items.filter(i => !i.error).map(({ name, hash, after }) => ({ name, hash, after })) });
    if (!ok) { $('pderr').textContent = d.error || 'Could not write the files.'; return; }
    delete ov[pr.q.id]; delete ped[pr.q.id]; $('pdlg').close();
    note = { kind: 'ok', text: d.result }; $('tperr').textContent = ''; await loadBoard(cur); feedPoll();
    ucut('A proposal was accepted: it wrote or deleted agent files, so the steps before it can\'t be undone.'); uUi();
  } finally { go.disabled = ro; }
};
$('pdback').onclick = () => $('pdlg').close();
$('pdlg').onclose = () => { rv = null; sp = null; };
// Staged skill changes: one review for every touched file in the proposal dialog. The server plans each (the usual preview), the dialog stacks
// their diffs, and only Write writes each with the hash it showed (spec 1). A file that fails stays staged
async function revStg() {
  const was = JSON.stringify(Object.fromEntries(Object.keys(stg).map(id => [id, files[id]?.fields]))), key = cur;
  await flush(); await loadBoard(key); if (key !== cur) return; // the server plans from the saved board; the files as they are on disk now, not as the page last loaded them (a hand edit since then must survive)
  const ids = Object.keys(stg), bad = ids.find(id => noStage(id)), old = JSON.parse(was);
  if (bad) { sm = { err: true, text: `Can't review the skills of ${N(bad)}: ${noStage(bad)[1]}` }; return render(); }
  const moved = ids.filter(id => Object.hasOwn(old, id) && JSON.stringify(files[id].fields) !== JSON.stringify(old[id]));
  const list = await Promise.all(ids.map(async id => { const fl = files[id].fields, fields = { description: fl.description, instructions: fl.instructions, model: fl.model, tools: [...fl.tools], skills: B.staged(fl.skills, stg[id]) };
    const st = { add: [...stg[id].add], del: [...stg[id].del] }; // st: what this review covers (a change staged while it is on screen is not in it)
    const { ok, d } = await api('/api/agent/preview', { key: cur, id, fields }); return { id, fields, st, d: ok ? d : { error: d.error || 'Could not review it.' } }; }));
  const go = list.filter(i => !i.d.error).length, err = list.find(i => i.d.error), ch = i => [...i.st.add.map(x => '+ ' + x), ...i.st.del.map(x => '− ' + x)].join(', ');
  $('pdtitle').textContent = 'Write staged skill changes';
  $('pdsum').textContent = `Writes ${go} file${go === 1 ? '' : 's'} in .claude/agents with their new skills. Nothing is written until you click Write.` + (list.some(i => i.d.hides) ? ' Also adds .claude/agents/ to .git/info/exclude, so git ignores agent files.' : '')
    + (ids.some(id => runs(id) && sstate[id] && sstate[id].run !== 'none') ? ' A running session keeps its old skills until it restarts.' : '');
  $('pdlist').replaceChildren(...list.map(i => h('details', { class: 'pf', open: !i.d.error }, h('summary', {}, `${i.id}.md: ${i.d.error || ch(i)}`), moved.includes(i.id) && h('p', { class: 'warn' }, `${i.id}.md changed on disk since this page loaded; the review shows it as it is now.`), !i.d.error && h('div', { class: 'diff' }, review(i.d.before, i.d.after, i.d.action === 'hire')))));
  toChange($('pdlist'));
  $('pderr').textContent = err ? `${err.id}.md: ${err.d.error}` : ''; $('pdgo').disabled = !!err || ro; $('pdgo').textContent = `Write ${go} file${go === 1 ? '' : 's'}`;
  $('pdlg').showModal(); rv = list; $('pdgo').focus();
}
async function stgWrite() {
  const go = $('pdgo'), list = rv, key = cur; if (go.disabled || !list) return;
  go.disabled = true; rv = null;
  const ok = [], bad = [];
  for (const i of list) { // one at a time, each with the hash You reviewed
    const r = await api('/api/agent/write', { key, id: i.id, fields: i.fields, hash: i.d.hash, after: i.d.after });
    if (r.ok) { ok.push(i.id + '.md'); if (key === cur) stg = B.unstage(stg, i.id, i.st); else STG[key] = B.unstage(STG[key] || {}, i.id, i.st); } else bad.push(`${i.id}.md (${r.d.error || 'could not write it'})`); // clears only what was reviewed: a change staged since stays staged (in its own project)
  }
  const text = (ok.length ? `Wrote ${ok.join(', ')}.` : '') + (bad.length ? ` Not written, still staged: ${bad.join(', ')}` : '');
  sm = { err: !!bad.length, text: text.trim() };
  if (bad.length) $('pderr').textContent = sm.text; else $('pdlg').close();
  await loadBoard(cur);
  if (pane === 'lib') { const r = await api('/api/library?key=' + encodeURIComponent(cur)); if (r.ok && pane === 'lib') { LB.used = r.d.used || {}; keep(renderLib); } } // its "used by" lines
}
$('stgrev').onclick = revStg;
$('stgdis').onclick = () => { const n = B.stageCount(stg); stg = {}; sm = { text: `Discarded ${n} staged skill change${n === 1 ? '' : 's'}. Nothing was written.` }; render(); };
$('stgmx').onclick = () => { sm = null; renderStg(); };
// Send from a chat column: to the manager that answers for its card (an agent's talk goes through its lead, about it)
async function sendFrom(C) {
  const id = C.id, text = C.text.value.trim(), go = C.go, c = id && chatOf(id), dk = C.dk; if (!text || !c || go.disabled) return;
  dictOff(C, true); // Send takes the box as it shows, words still provisional too; nothing heard later lands in it
  go.disabled = true; await flush();
  const { ok, d } = await api('/api/session/send', { key: cur, id: c, text: c === id ? text : `About ${id}: ${text}` });
  go.disabled = ro; C.err.textContent = ok ? '' : d.error || 'Could not send.';
  if (ok) { if (C.dk === dk) { if (C.text.value.trim() === text) C.text.value = ''; draftKeep(C); slashClose(C); } else lsDel(dk); feedPoll(); } // sent: its draft goes (what You typed since stays)
}
$('tsay').onsubmit = e => { e.preventDefault(); sendFrom(C1); };
$('ttext').onkeydown = e => { if (e.key === 'Enter' && e.ctrlKey) $('tsay').requestSubmit(); };
/* ---- Split: a second chat column beside the first, for another card. Its parts are built here without ids (bar its message box and error,
   which a label and aria-describedby need), and drawn by the same functions as the first, with the column passed in ---- */
const splitWhy = () => innerWidth < 1200 && pane ? 'Close the pane or widen the window to split the chat: two chats need about 1200 px with a pane open.' : null;
const splitCards = () => !b ? [] : Object.keys(b.cards).filter(id => id !== 'you' && !pend.has(id) && chatOf(id) && runs(chatOf(id)) && chatOf(id) !== chatOf(tk) && fitems.some(i => talkShows(i, id)));
function mkCol(id) {
  const C = { main: false, id, qk: null, ck: null, shown: false };
  C.title = h('h2', {}); C.sub = h('p', { class: 'hint' }); C.msgs = h('ol', { class: 'tmsgs', 'aria-live': 'polite' }); C.perr = h('p', { class: 'err', role: 'alert' });
  C.perm = h('div', { 'aria-live': 'polite' }); C.q = h('div'); C.prop = h('div'); C.chips = h('div', { class: 'chips' });
  C.label = h('label', { class: 'sl tlabel', for: 'ttext2' }); C.text = h('textarea', { id: 'ttext2', rows: 2, maxlength: 7900, 'aria-describedby': 'terr2', 'aria-autocomplete': 'list', onkeydown: e => { if (e.key === 'Enter' && e.ctrlKey) C.form.requestSubmit(); } });
  C.go = h('button', { class: 'b-clay sm', type: 'submit' }, 'Send'); C.err = h('p', { id: 'terr2', class: 'err', role: 'alert' });
  C.stop = h('button', { class: 'b-sec sm stopb', type: 'button', hidden: true }, 'Stop'); C.jump = h('button', { type: 'button', class: 'b-sec sm jump', hidden: true }); C.slash = h('div', { id: 'tslash2', class: 'slm', role: 'listbox', 'aria-label': 'Prompts', hidden: true }); C.sid = 'ts2';
  C.scroll = h('div', { class: 'scroll' }, h('div', { class: 'colw' }, h('div', { class: 'chd' }, C.title, C.sub,
    h('button', { type: 'button', class: 'b-ghost x x2', 'data-f': 'split:x', 'aria-label': 'Close the second chat', onclick: closeSplit }, ico('x', 14))),
    C.msgs, h('div', { class: 'tpneeds', role: 'region', 'aria-label': 'Needs you' }, C.perr, C.perm, C.q, C.prop)));
  C.form = h('form', { autocomplete: 'off', onsubmit: e => { e.preventDefault(); sendFrom(C); } }, C.chips, C.label, h('div', { class: 'comp' }, C.slash, C.text, h('div', { class: 'crow' }, h('span', { class: 'hint' }, 'Ctrl+Enter sends · / prompts · @ files'), C.stop, C.go)), C.err);
  C.el = h('section', { class: 'talk2', 'aria-labelledby': 'ttitle2' }, h('div', { class: 'chat' }, C.scroll, h('div', { class: 'dock' }, h('div', { class: 'dockin' }, C.jump, C.form))));
  C.title.id = 'ttitle2'; colWire(C); colOpen(C); return C;
}
function openSplit(id) { if (SP.c?.el) SP.c.el.remove(); SP.c = mkCol(id); lsSet(id, 'board.split.' + cur); render(); SP.c.text.focus(); }
function closeSplit() { dictOff(SP.c, true); SP.c?.el.remove(); SP.c = null; lsSet('', 'board.split.' + cur); $('talk').parentNode.classList.remove('split'); render(); $('splitb').focus(); }
const colLive = C => { C.label.textContent = labelFor(chatOf(C.id)); C.text.disabled = C.go.disabled = ro || !runs(chatOf(C.id)); stopVis(C); dictVis(C); };
function renderSplit() {
  const why = splitWhy(), cs = tok ? splitCards() : []; $('splitb').disabled = !!why || !cs.length && !SP.c; $('splitb').title = why || (!cs.length && !SP.c ? 'No other card has talk to show yet' : 'Open a second chat beside this one');
  const C = SP.c, center = $('talk').parentNode;
  if (C && (!b || !Object.hasOwn(b.cards, C.id) || pend.has(C.id))) { C.el.remove(); SP.c = null; } // its card left the board
  if (SP.c && SP.c.id === tk) { const f = SP.c.el.contains(document.activeElement); SP.c.el.remove(); SP.c = null; lsSet('', 'board.split.' + cur); if (f) $('ttext').focus(); } // the main chat moved to its card: one card, one column
  const on = !!SP.c && tok && !why && view === 'talk'; center.classList.toggle('split', on);
  if (!SP.c) return; const was = SP.c.shown; SP.c.shown = on;
  if (!on) { SP.c.el.remove(); if (was) { renderTalkPerms(); renderProp(); } return; } // hidden: its asks and proposals go back to the first column
  if (!SP.c.el.isConnected) { $('talk').after(SP.c.el); SP.c.k = null; }
  const S = SP.c, id = S.id, c = chatOf(id);
  S.title.textContent = c === id ? `Talk with ${N(id)}` : `Talk with ${N(c)} about ${N(id)}`; S.sub.textContent = c === id ? 'Second chat. It answers to the board.' : `Second chat. ${N(c)} answers for it.`;
  { const sc = S.scroll, at = sc.scrollTop, end = S.k !== id || sc.scrollHeight - at - sc.clientHeight < 40; S.k = id; colFill(S, fitems.filter(i => talkShows(i, id))); colScroll(S, end, at); } // as the first column: changed rows only
  colLive(S); renderProp(S); renderTalkPerms(S); renderAsk(S);
  if (!was) { renderTalkPerms(); renderProp(); C1.qk = null; renderAsk(); } // its items just moved out of the first column
}
$('splitb').onclick = e => popMenu(e.currentTarget, 'Open a second chat', splitCards().map(id => ({ t: N(id), note: chatOf(id) !== id ? 'via ' + N(chatOf(id)) : null, run: () => openSplit(id) })));
/* ---- the chat in both columns: message actions, code blocks, day and New lines, Jump to latest, Stop, drafts, the Up arrow and the / menu.
   Each function takes the column (C1, or Split's), so the second chat is the first one again with other elements ---- */
Object.assign(ICON, { copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/>', quote: '<path d="M5 6h14M5 12h9M5 18h12"/>', down: '<path d="M12 5v14M6 13l6 6 6-6"/>' });
Object.assign(C1, { stop: $('tstop'), jump: $('tjump'), slash: $('tslash'), form: $('tsay'), sid: 'ts' });
const lsDel = k => { try { localStorage.removeItem(k); } catch { /* private mode: nothing was kept */ } };
const colAt = el => SP.c?.el.contains(el) ? SP.c : C1; // the column an element is drawn in
const say = t => { $('chst').textContent = ''; setTimeout(() => { $('chst').textContent = t; }, 50); }; // the same text twice is still read out
async function copyText(t, btn) {
  let ok = true; try { await navigator.clipboard.writeText(t); } catch { ok = false; }
  say(ok ? 'Copied.' : 'The browser did not allow copying.'); const l = btn?.querySelector('.bl'); if (!l) return;
  clearTimeout(btn._t); l.textContent = ok ? 'Copied' : 'Not copied'; btn._t = setTimeout(() => { l.textContent = btn.dataset.l; }, 1500);
}
// A message's Copy (its Markdown, without the options block the chat hides) and Quote. They show on hover or when one has focus; a mouse
// press does not take the focus, so a selection in the message survives the click and Quote takes just that
const mBtn = (k, l, aria, fn) => h('button', { type: 'button', class: 'b-ghost sm', 'aria-label': aria, 'data-l': l, onmousedown: e => e.preventDefault(), onclick: fn }, ico(k, 12), h('span', { class: 'bl' }, l));
const msgActs = text => h('div', { class: 'macts', role: 'group', 'aria-label': 'Message actions' },
  mBtn('copy', 'Copy', 'Copy message as Markdown', e => copyText(text, e.currentTarget)), mBtn('quote', 'Quote', 'Quote in the message box', e => quoteMsg(e.currentTarget, text)));
function quoteMsg(btn, text) {
  const C = colAt(btn), s = getSelection(), ft = btn.closest('.fi')?.querySelector('.ft'), part = s && !s.isCollapsed && ft?.contains(s.anchorNode) && ft.contains(s.focusNode) ? s.toString().trim() : '';
  if (C.text.disabled) return say('The message box is off, so there is nowhere to quote into.');
  const v = C.text.value.replace(/\s+$/, ''); C.text.value = (v ? v + '\n\n' : '') + B.quote(part || text);
  C.text.focus(); C.text.setSelectionRange(C.text.value.length, C.text.value.length); draftKeep(C); say(part ? 'Quoted the selected text.' : 'Quoted the message.');
}
// Code blocks: Copy, and past CB_MAX lines only the first CB_CUT until Show all (kept per block across redraws)
const cbOpen = new Set(), CB_MAX = 40, CB_CUT = 20;
function codeBlock(x, k) {
  const ls = x.t.split('\n'), long = ls.length > CB_MAX, cut = () => ls.slice(0, CB_CUT).join('\n'), pre = h('pre', {}, long && !cbOpen.has(k) ? cut() : x.t);
  const lbl = o => o ? 'Show less' : `Show all ${ls.length} lines`;
  const tg = long && h('button', { type: 'button', class: 'b-ghost sm', 'aria-expanded': String(cbOpen.has(k)), onclick: () => {
    const o = !cbOpen.has(k); if (o) cbOpen.add(k); else cbOpen.delete(k); pre.textContent = o ? x.t : cut(); tg.setAttribute('aria-expanded', String(o)); tg.textContent = lbl(o); if (!o) tg.scrollIntoView({ block: 'nearest' }); } }, lbl(cbOpen.has(k)));
  return h('div', { class: 'cb' }, h('div', { class: 'cbh' }, h('span', {}, x.lang || ''), h('button', { type: 'button', class: 'b-ghost sm', 'aria-label': 'Copy code', 'data-l': 'Copy', onclick: e => copyText(x.t, e.currentTarget) }, ico('copy', 12), h('span', { class: 'bl' }, 'Copy'))),
    pre, tg && h('div', { class: 'cbf' }, tg));
}
// A row is drawn again only when what it shows changed: its names, open or not, a work item's state, Overrule's reason
const rowSig = (i, C) => [cur, C.id, chatOf(C.id), who(i.from), who(i.to), topen.has(cur + ':' + i.n), i.kind === 'work' ? JSON.stringify([!!WK.d, WK.d?.items.find(x => x.id === i.work?.id) || null]) : i.kind === 'dec' ? ovrWhy() : ''].join('\n');
const rowMark = (e, i, C) => { if (C?.msgs) { e.dataset.k = 'm:' + i.n; e._sig = rowSig(i, C); } return e; };
// The rows of a column: a line for each day, New above the first message since You last looked at this card, then the messages. Rows that
// did not change keep their node, so a poll or a render does not wipe a selection, an open code block or a focused button
function colFill(C, show) {
  if (C.fresh && show.length) { // the first look at this card's talk: what came since the last look
    C.fresh = false; const s = +lsGet(C.sk) || 0; C.newAt = s ? show.find(i => i.n > s && (i.from !== 'you' || i.board))?.n ?? null : null;
    C.newN = C.newAt == null ? 0 : show.filter(i => i.n >= C.newAt).length; C.goNew = C.newAt != null;
  }
  const old = new Map([...C.msgs.children].map(e => [e.dataset.k, e])), now = Date.now(), want = []; let day = null;
  const fmt = t => new Date(t).toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric', ...(new Date(t).getFullYear() !== new Date(now).getFullYear() && { year: 'numeric' }) });
  for (const i of show) {
    const d = B.dayLabel(i.t, now, fmt);
    if (d !== day) { day = d; want.push(old.get('d:' + d) || h('li', { class: 'dsep', 'data-k': 'd:' + d }, d)); }
    if (i.n === C.newAt) want.push(old.get('new') || h('li', { class: 'newd', 'data-k': 'new' }, 'New'));
    const e = old.get('m:' + i.n); want.push(e && e._sig === rowSig(i, C) ? e : rowMark(li(i, C), i, C));
  }
  if (!show.length) want.push(old.get('none') || h('li', { class: 'none', 'data-k': 'none' }, 'No talk yet.'));
  want.forEach((e, j) => { if (C.msgs.children[j] !== e) C.msgs.insertBefore(e, C.msgs.children[j] || null); }); // moves only what is out of place
  while (C.msgs.children.length > want.length) C.msgs.lastElementChild.remove();
}
const atEnd = C => C.scroll.scrollHeight - C.scroll.scrollTop - C.scroll.clientHeight < 40;
// After a fill: to New when it would be out of sight at the end, else the end when You were there, else where You were
function colScroll(C, end, at) {
  const S = C.scroll, nd = C.goNew && C.msgs.querySelector('.newd'); C.goNew = false;
  const top = nd && nd.getBoundingClientRect().top - S.getBoundingClientRect().top + S.scrollTop - 16;
  if (nd && top < S.scrollHeight - S.clientHeight) S.scrollTop = top; else S.scrollTop = end ? S.scrollHeight : at;
  jumpVis(C); colSeen(C);
}
// New talk while You read further up (or the page is in the background) does not move the chat: it counts on Jump to latest, and New marks it
function colAdd(C, more) {
  const end = atEnd(C), at = C.scroll.scrollTop, mine = more.some(i => i.from === 'you' && !i.board), theirs = more.filter(i => i.from !== 'you' || i.board);
  if (!C.fresh && theirs.length && (!end || document.hidden) && C.newAt == null) C.newAt = theirs[0].n;
  if (!C.fresh && !end && !mine) C.newN += theirs.length;
  colFill(C, fitems.filter(i => talkShows(i, C.id))); colScroll(C, end || mine, at); // what You sent: to the end, to see it
}
function jumpVis(C) {
  const end = atEnd(C); if (end) C.newN = 0;
  C.jump.hidden = end || !C.scroll.clientHeight || (C.main && !tok);
  const l = C.newN ? `Jump to latest · ${C.newN} new` : 'Jump to latest'; if (C.jump.dataset.l !== l) { C.jump.dataset.l = l; C.jump.replaceChildren(ico('down', 12), l); }
}
const colSeen = C => { const n = +C.msgs.lastElementChild?.dataset.n; if (C.sk && n && !document.hidden && C.scroll.clientHeight && atEnd(C) && n > (+lsGet(C.sk) || 0)) lsSet(String(n), C.sk); }; // You saw up to here
// A column shows another card: that card's draft and its last look. Drafts are per card and project, kept while You type, gone once sent
function colOpen(C) {
  dictOff(C, true); // the box gets another card's draft: what was heard for this one goes no further
  C.sk = 'board.seen.' + cur + ':' + C.id; C.fresh = true; C.newAt = null; C.newN = 0; C.goNew = false;
  C.dk = 'board.draft.' + cur + ':' + C.id; C.text.value = lsGet(C.dk) || ''; slashClose(C); C.msgs.replaceChildren();
}
const draftKeep = C => { if (!C.dk) return; const v = dictReal(C); if (v.trim()) lsSet(v, C.dk); else lsDel(C.dk); }; // words still provisional are not kept
// Stop: only while the manager this chat talks to is in a turn. It stops that turn (and drops what waits in its queue, as Stop session does);
// the next message resumes the same session. When it goes, focus goes to the box rather than to the page
function stopVis(C) {
  effVis(C);
  const c = C.id && b && chatOf(C.id), busy = !!c && runs(c) && sstate[c]?.run === 'busy' && !ro, had = document.activeElement === C.stop;
  C.stop.hidden = !busy; if (busy) { C.stop.setAttribute('aria-label', `Stop ${N(c)}'s current turn`); C.stop.title = 'Stops its current turn. Messages waiting in its queue are not sent; your next message resumes the same session.'; }
  if (had && !busy) C.text.focus();
}
// Attach: each file goes to the scratch folder of the folder the team works in; a line in the box names it, so You see what is sent and can take it out
async function attach(C, fl) {
  if (C.text.disabled || ro) return; C.err.textContent = '';
  for (const f of fl) {
    const nm = f.name || 'pasted file';
    if (f.size > 8 << 20) { C.err.textContent = `${nm} is over 8 MB, so it was not attached.`; continue; }
    if (!f.size) { C.err.textContent = `${nm} is empty, so it was not attached.`; continue; }
    const key = cur; let data; try { data = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = no; r.readAsDataURL(f); }); } catch { C.err.textContent = `Couldn't read ${nm}.`; continue; }
    const { ok, d } = await api('/api/attach', { key, name: f.name || (f.type === 'image/png' ? 'pasted.png' : 'pasted'), data }); if (key !== cur) return;
    if (!ok) { C.err.textContent = d.error || `Couldn't attach ${nm}.`; continue; }
    const v = C.text.value; C.text.value = v + (v && !v.endsWith('\n') ? '\n' : '') + 'Attached file: ' + d.path + '\n'; draftKeep(C); say(`Attached ${nm}.`);
  }
  C.text.focus(); C.text.setSelectionRange(C.text.value.length, C.text.value.length);
}
// Effort: for a Boss or lead this chat talks to; an agent runs inside its lead's session
function effVis(C) {
  if (!C.eff) return; const c = C.id && b && chatOf(C.id), on = !!c && ['boss', 'lead'].includes(b.cards[c]);
  C.eff.hidden = !on; if (on) { C.eff.value = b.effort?.[c] || ''; C.eff.disabled = ro; C.eff.setAttribute('aria-label', `Effort for ${N(c)}`); }
}
// The / menu, one list with the row of chips above the box and never a second place for what that row shows: the manager's latest suggested
// next steps, the starter prompts when those steps took the row from them (while the row shows the starters, they are not listed again), then
// prompts for running the team; each prompt once. A listbox under the box's own focus (aria-activedescendant), so You keep typing to narrow it;
// Enter puts the prompt in the box and never sends; Escape closes it until the / goes
const PROMPTS = ['Status: where does the work stand?', 'Show me the work so far', 'Review your team: what did each agent do well, which skills were missing, who to hire or let go', 'Suggest skills for your team', 'What did you decide alone?'];
const slashList = C => {
  const c = chatOf(C.id), nx = talkOpts(C.id).c?.o.next || [], seen = new Set(), one = g => t => { const k = t.trim().toLowerCase(); return seen.has(k) ? [] : (seen.add(k), [{ g, t }]); };
  return [...nx.flatMap(one(`Suggested by ${N(c)}`)), ...(nx.length ? starters(C.id) : []).flatMap(one('Try')), ...PROMPTS.flatMap(one('Prompts'))];
};
const FL = new Map(); // project key -> { t, files } for @, fetched at most once a minute
function slashUpd(C) {
  const v = C.text.value; if (!v.startsWith('/')) C.smNo = false;
  const at = C.text.disabled ? null : B.atTok(v, C.text.selectionStart ?? v.length);
  if (at) return atUpd(C, at); if (C.sm?.at) slashClose(C);
  if (C.smNo || !/^\/[^\n]*$/.test(v) || C.text.disabled) return slashClose(C);
  const l = B.slashMatch(slashList(C), v.slice(1)); if (!l.length) return slashClose(C);
  const was = C.sm; C.sm = { l, a: was ? Math.min(was.a, l.length - 1) : 0 }; slashDraw(C);
  if (!was) say(`${l.length} prompts. Up and down to choose, Enter to put one in the box, Escape to close.`);
}
async function atUpd(C, at) {
  if (C.atNo === at.a) return slashClose(C); C.atNo = null;
  const key = cur, c = FL.get(key);
  if (!c || Date.now() - c.t > 60e3) { if (!c?.busy) { FL.set(key, { ...c, t: c?.t || 0, files: c?.files || [], busy: true }); const { ok, d } = await api('/api/files?key=' + encodeURIComponent(key)); FL.set(key, { t: Date.now(), files: ok ? d.files : [] }); if (key === cur && document.activeElement === C.text) slashUpd(C); } if (!c?.files?.length) return; }
  const l = B.fileMatch(FL.get(key).files, at.q).map(t => ({ g: 'Files in the project', t, at })); if (!l.length) return slashClose(C);
  const was = C.sm?.at ? C.sm : null; C.sm = { l, a: was ? Math.min(was.a, l.length - 1) : 0, at: true }; slashDraw(C);
  if (!was) say(`${l.length} files. Up and down to choose, Enter to put one in the box, Escape to close.`);
}
function slashDraw(C) {
  const M = C.sm, gs = [...new Set(M.l.map(x => x.g))];
  C.slash.replaceChildren(...gs.map((g, k) => h('div', { role: 'group', 'aria-labelledby': `${C.sid}-g${k}` }, h('div', { class: 'slg', id: `${C.sid}-g${k}`, role: 'presentation' }, g),
    ...M.l.map((x, j) => x.g === g && h('div', { class: 'slo', role: 'option', id: `${C.sid}-o${j}`, 'aria-selected': 'false', title: x.t, onmousedown: e => e.preventDefault(), onclick: () => slashPick(C, j) }, x.t)))));
  C.slash.hidden = false; C.slash.setAttribute('aria-label', M.at ? 'Files' : 'Prompts'); C.text.setAttribute('aria-controls', C.slash.id); slashSel(C);
}
const slashSel = C => { C.slash.querySelectorAll('[role=option]').forEach(e => e.setAttribute('aria-selected', String(e.id === `${C.sid}-o${C.sm.a}`))); C.text.setAttribute('aria-activedescendant', `${C.sid}-o${C.sm.a}`); $(`${C.sid}-o${C.sm.a}`)?.scrollIntoView({ block: 'nearest' }); };
function slashPick(C, j) { const x = C.sm?.l[j], t = x?.t; if (!t) return;
  if (x.at) { slashClose(C); const v = C.text.value, a = x.at.a, z = Math.max(x.at.z, a); C.text.value = v.slice(0, a) + t + ' ' + v.slice(z).replace(/^[^\s]*/, '').replace(/^ /, ''); const k = a + t.length + 1; C.text.focus(); C.text.setSelectionRange(k, k); draftKeep(C); say('In the box: ' + t); return; }
  slashClose(C); C.text.value = t; C.text.focus(); C.text.setSelectionRange(t.length, t.length); draftKeep(C); say('In the box: ' + t); }
function slashClose(C) { if (!C.slash) return; C.sm = null; C.slash.hidden = true; C.slash.replaceChildren(); C.text.removeAttribute('aria-activedescendant'); C.text.removeAttribute('aria-controls'); }
// Keys in a column's box, caught on its form before the box's own Ctrl+Enter: the open menu takes arrows, Enter, Escape and Tab;
// otherwise the Up arrow in an empty box brings back your last message to this card
function colKeys(C, e) {
  if (e.target !== C.text) return;
  const M = C.sm, d = { ArrowDown: 1, ArrowUp: -1 }[e.key];
  if (M) {
    if (d) { e.preventDefault(); e.stopPropagation(); M.a = (M.a + d + M.l.length) % M.l.length; slashSel(C); }
    else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); slashPick(C, M.a); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (M.at) C.atNo = M.l[0].at.a; else C.smNo = true; slashClose(C); }
    else if (e.key === 'Tab') slashClose(C);
    return;
  }
  if (d === -1 && !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey && !C.text.value && b && C.id) {
    const t = B.recall(fitems, C.id, chatOf(C.id)); if (!t) return;
    e.preventDefault(); C.text.value = t; C.text.setSelectionRange(t.length, t.length); draftKeep(C); say(`Your last message to ${N(chatOf(C.id))} is back in the box.`);
  }
}
function colWire(C) {
  dictWire(C); // first: its keys go before the menu's and the Up arrow's
  C.eff = h('select', { class: 'eff', 'aria-label': 'Effort', title: 'How hard it thinks before it answers: higher is slower and uses more. It applies from its next turn; the session resumes with it.',
    onchange: e => { const c = chatOf(C.id), v = e.target.value, ef = { ...b.effort }; if (v) ef[c] = v; else delete ef[c]; b = { ...b, effort: ef }; changed(); say(`${N(c)}: effort ${v || 'default'}, from its next turn.`); } },
    h('option', { value: '' }, 'Effort: default'), ...B.EFFORTS.map(v => h('option', { value: v }, 'Effort: ' + (v === 'xhigh' ? 'extra high' : v))));
  C.stop.parentNode.insertBefore(C.eff, C.lang || C.stop);
  C.file = h('input', { type: 'file', multiple: true, hidden: true, tabindex: '-1', 'aria-hidden': 'true', onchange: e => { attach(C, [...e.target.files]); e.target.value = ''; } });
  C.att = h('button', { type: 'button', class: 'b-ghost sm att', 'aria-label': 'Attach files', title: 'Attach files, or drop or paste them in the box: up to 8 MB each. They go to the scratch folder where the team works, and your message names them.', onclick: () => C.file.click() }, ico('clip', 14));
  C.eff.before(C.att); C.form.append(C.file);
  const isF = e => [...(e.dataTransfer?.types || [])].includes('Files');
  C.form.addEventListener('dragover', e => { if (!isF(e) || C.text.disabled) return; e.preventDefault(); C.form.classList.add('drop'); });
  C.form.addEventListener('dragleave', e => { if (!C.form.contains(e.relatedTarget)) C.form.classList.remove('drop'); });
  C.form.addEventListener('drop', e => { C.form.classList.remove('drop'); if (!isF(e)) return; e.preventDefault(); attach(C, [...e.dataTransfer.files]); });
  C.text.addEventListener('paste', e => { const fl = [...(e.clipboardData?.files || [])]; if (fl.length) { e.preventDefault(); attach(C, fl); } });
  C.form.addEventListener('keydown', e => colKeys(C, e), true);
  C.text.addEventListener('input', () => { draftKeep(C); slashUpd(C); }); // a '/' typed first opens the menu; an '@' that starts a word, the project's files
  C.text.addEventListener('blur', () => slashClose(C));
  C.scroll.addEventListener('scroll', () => { jumpVis(C); colSeen(C); }, { passive: true });
  C.jump.onclick = () => { const S = C.scroll; S.scrollTo({ top: S.scrollHeight, behavior: still() ? 'auto' : 'smooth' }); C.newN = 0; if (!C.text.disabled) C.text.focus(); else { S.tabIndex = -1; S.focus(); } };
  C.stop.onclick = async () => { const c = chatOf(C.id); if (C.stop._on) return; C.stop._on = true; await session('stop', c); C.stop._on = false; say(`Stopped ${N(c)}'s turn.`); }; // not disabled: that would drop its focus before it can go to the box
}
/* ---- Dictation: the browser's speech recognition (Edge, which start.cmd opens, and Chrome have it; where it is missing no microphone shows). The
   browser's speech service turns speech into text; the board only ever gets the text, never audio. Each column has its own microphone and one
   listens at a time. Words still being heard show in the box marked as provisional; final words go in at the cursor (B.dictInsert); nothing
   is ever sent by itself ---- */
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
Object.assign(ICON, { mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>' });
const DL = [['', 'Auto'], ['en-US', 'English'], ['tr-TR', 'Türkçe'], ['de-DE', 'Deutsch']]; // '': the browser's own language
const DNOTE = 'Your browser\'s speech service turns speech into text. The board never receives audio.';
const dTag = () => lsGet('board.dict.lang') || navigator.language || 'en-US';
let DI = null; // what listens: { C: the column, r: the recognition, p: { a, z } the provisional words in the box, pv: the box as it was left, end: stopping }
const dictReal = C => { const v = C.text.value, p = DI?.C === C && DI.p; return p && DI.pv === v ? v.slice(0, p.a) + v.slice(p.z) : v; }; // the box without provisional words
function dictWire(C) {
  if (!SR) return;
  const row = C.stop.parentNode; C.hint = row.querySelector('.hint');
  C.mic = h('button', { type: 'button', class: 'b-ghost sm mic', 'aria-pressed': 'false', 'aria-label': 'Dictate', 'aria-keyshortcuts': 'Alt+M', title: 'Dictate (Alt+M). ' + DNOTE, onclick: () => DI?.C === C && !DI.end ? dictOff(C) : dictOn(C) }, ico('mic', 14));
  C.lang = h('select', { class: 'dlang', 'aria-label': 'Dictation language', title: `The language You speak in. Auto: the browser's (${navigator.language || 'en-US'}). ` + DNOTE, onchange: e => { lsSet(e.target.value, 'board.dict.lang'); [C1, SP.c].forEach(x => { if (x?.lang) x.lang.value = e.target.value; }); if (DI?.C === C && !DI.end) { dictOff(C, true); dictOn(C); } } },
    ...DL.map(([v, t]) => h('option', { value: v }, t)));
  C.lang.value = lsGet('board.dict.lang') || '';
  C.dlive = h('span', { class: 'dlive', role: 'status' }); C.dnote = h('p', { class: 'hint dnote', hidden: true }, DNOTE); C.dmir = h('div', { class: 'dmir', 'aria-hidden': 'true' });
  row.insertBefore(C.lang, C.stop); row.insertBefore(C.mic, C.stop); C.hint.after(C.dlive); C.err.before(C.dnote); C.text.before(C.dmir);
  C.form.addEventListener('keydown', e => { // Esc stops (after the / menu, which takes it first while open); Alt+M starts or stops in this column
    if (e.key === 'Escape' && DI?.C === C && !DI.end && !C.sm) { e.preventDefault(); e.stopPropagation(); dictOff(C); }
    else if (e.altKey && !e.ctrlKey && !e.metaKey && (e.code === 'KeyM' || e.key.toLowerCase() === 'm')) { e.preventDefault(); e.stopPropagation(); C.mic.click(); }
  }, true);
  C.text.addEventListener('input', () => { if (DI?.C === C && DI.p) { DI.p = null; dictMark(C); } }, true); // typed into while listening: what shows is Yours now
  C.text.addEventListener('scroll', () => { C.dmir.scrollTop = C.text.scrollTop; }, { passive: true });
}
function dictOn(C) {
  if (!SR || C.text.disabled) return;
  if (DI) dictOff(DI.C, true);
  let r; try { r = new SR(); r.lang = dTag(); r.continuous = true; r.interimResults = true; r.maxAlternatives = 1; } catch { return dictErr(C, 'start'); }
  const D = DI = { C, r, p: null, pv: null, end: false };
  r.onresult = e => { if (DI === D) dictHeard(D, e); };
  r.onerror = e => { if (DI === D) dictErr(C, e.error); };
  r.onend = () => { if (DI === D) dictEnd(D); };
  try { r.start(); } catch { DI = null; return dictErr(C, 'start'); }
  C.err.textContent = ''; dictShow(C, true);
}
// Off: by the button, Esc or Alt+M the service is asked to finish, so the last words it heard still arrive; hard (a send, another card, Split
// closing, the box switched off) drops anything later and keeps the provisional words as typed text
function dictOff(C, hard) {
  const D = DI; if (!C || !D || D.C !== C) return;
  if (hard) { DI = null; try { D.r.abort(); } catch { /* already ended */ } dictEnd(D); return; }
  D.end = true; try { D.r.stop(); } catch { DI = null; dictEnd(D); return; } dictShow(C, false);
}
function dictEnd(D) {
  if (DI === D) DI = null;
  D.p = null; dictMark(D.C); dictShow(D.C, false); draftKeep(D.C); lsSet('1', 'board.dict.told');
}
// Results from the first one that changed: final words replace the provisional ones and stay; the rest show as provisional after them
function dictHeard(D, e) {
  const T = D.C.text; let fin = '', mid = '';
  for (let k = e.resultIndex; k < e.results.length; k++) { const x = e.results[k]; if (x.isFinal) fin += ' ' + x[0].transcript; else mid += ' ' + x[0].transcript; }
  let v = T.value, s = T.selectionStart, n = T.selectionEnd;
  if (D.p && D.pv === v) { v = v.slice(0, D.p.a) + v.slice(D.p.z); s = n = D.p.a; } // else the box changed under them (a chip, Quote, the / menu): they are gone, as is
  D.p = null;
  if (fin.trim()) { const x = B.dictInsert(v, s, n, fin, D.r.lang); v = x.v; s = n = x.c; }
  if (mid.trim()) { const x = B.dictInsert(v, s, n, mid, D.r.lang); v = x.v; D.p = { a: x.a, z: x.z }; }
  T.value = v; D.pv = v; T.setSelectionRange(s, s); dictMark(D.C);
  if (fin.trim()) { draftKeep(D.C); say('Heard: ' + fin.trim()); }
}
// The provisional words, marked by a copy of the box drawn under it: the same text, invisible, with those words on a tint and underlined
function dictMark(C) {
  if (!C.dmir) return; const p = DI?.C === C && DI.p, T = C.text;
  if (!p) { C.dmir.hidden = true; return C.dmir.replaceChildren(); }
  const v = T.value; Object.assign(C.dmir.style, { left: T.offsetLeft + 'px', top: T.offsetTop + 'px', width: T.clientWidth + 'px', height: T.clientHeight + 'px' });
  C.dmir.replaceChildren(v.slice(0, p.a), h('span', { class: 'dpv' }, v.slice(p.a, p.z)), v.slice(p.z) + '\n'); C.dmir.hidden = false; C.dmir.scrollTop = T.scrollTop;
}
function dictShow(C, on) {
  if (!C.mic) return; C.mic.setAttribute('aria-pressed', String(on)); C.mic.setAttribute('aria-label', on ? 'Stop dictating' : 'Dictate');
  C.hint.hidden = on; C.dlive.replaceChildren(...(on ? [h('span', { class: 'ddot', 'aria-hidden': 'true' }), 'Listening…', h('span', { class: 'muted' }, ' Esc stops')] : []));
  C.dnote.hidden = !on || lsGet('board.dict.told') === '1'; // said once, the first time; the microphone's and the language's tooltips keep it
}
// What went wrong, in plain words, where the column shows its errors
function dictErr(C, k) {
  const m = { 'no-speech': 'Heard nothing. Press the microphone and speak, or check that the right microphone is switched on.', 'audio-capture': 'No microphone found. Plug one in or switch it on in the Windows sound settings, then press the microphone again.',
    'not-allowed': `The microphone is blocked for this page. To allow it in Edge: Settings, Cookies and site permissions, Microphone, then allow ${location.host} (or click the icon at the left of the address bar). Then press the microphone again.`,
    'service-not-allowed': 'The browser does not allow its speech service here (a setting or a policy of the browser). Type for now.', network: 'No network: the browser\'s speech service is online and could not be reached. Type for now, or try again when you are connected.',
    'language-not-supported': `The speech service does not take ${dTag()}. Choose another language next to the microphone.`, start: 'Dictation could not start. Try again in a moment.' }[k];
  if (k === 'aborted') return; C.err.textContent = m || `Dictation stopped (${k}).`;
}
// The microphone follows the box: off with it, and listening stops when the box is switched off
function dictVis(C) { if (!C.mic) return; C.mic.disabled = C.lang.disabled = C.text.disabled; if (C.text.disabled && DI?.C === C) dictOff(C, true); }
// Alt+M outside a chat's form: the first chat's box, while it shows (no dialog open)
document.addEventListener('keydown', e => {
  if (!SR || !e.altKey || e.ctrlKey || e.metaKey || !(e.code === 'KeyM' || e.key.toLowerCase() === 'm') || e.target.closest?.('form') && (C1.form.contains(e.target) || SP.c?.form.contains(e.target))) return;
  if (document.querySelector('dialog[open]') || $('chat').hidden || !C1.mic || C1.text.disabled) return;
  e.preventDefault(); C1.text.focus(); C1.mic.click();
});
colWire(C1);
document.addEventListener('visibilitychange', () => { if (!document.hidden) [C1, SP.c].forEach(C => C?.sk && colSeen(C)); }); // back to the page: what shows is seen

/* ---- Library: every skill a session here can load. Read-only, except Add in adding mode (from the Talk page) ---- */
const LB = { g: [], used: {}, nw: false, off: new Set(), open: new Set(), txt: new Map(), err: new Set(), add: null, menu: null }; // menu: the skill whose Give to menu is open // txt: id -> SKILL.md text, fetched once per open
// a skills: entry matches an id exactly, else a bare entry matches the part after the colon (as the board resolves it for a session)
const lbHas = (sk, id) => sk.some(e => e === id || (!e.includes(':') && e === id.slice(id.indexOf(':') + 1)));
async function openLib(add = null) {
  closeAdd(); LB.add = add; LB.txt.clear(); LB.err.clear(); LB.open.clear(); LB.g = []; pane = 'lib'; lsSet('lib', 'board.pane'); wire = null;
  $('lbq').value = ''; $('lbe').textContent = ''; render(); $('lbq').focus();
  mkOpen();
  const key = cur, { ok, d } = await api('/api/library?key=' + encodeURIComponent(key));
  if (key !== cur || pane !== 'lib') return;
  if (!ok) { $('lbe').textContent = d.error || "Couldn't read the Library. Close it and try again."; return; }
  LB.g = [...d.groups].sort((a, x) => (x.name === 'Personal') - (a.name === 'Personal') || x.items.length - a.items.length); LB.used = d.used || {};
  keep(renderLib);
}
// The pane's close; in add mode back to that card's Setup
function closeLib() { const a = LB.add; LB.add = null; if (a) { pane = 'setup'; lsSet('setup', 'board.pane'); return openTalk(a.id); } setPane(null); $('libb').focus(); }
async function lbDetails(i) {
  if (LB.open.has(i.id)) { LB.open.delete(i.id); return keep(renderLib); }
  LB.open.add(i.id); LB.err.delete(i.id); keep(renderLib);
  if (LB.txt.has(i.id)) return;
  const { ok, d } = await api(`/api/skill?key=${encodeURIComponent(cur)}&id=${encodeURIComponent(i.id)}`);
  if (ok) LB.txt.set(i.id, d.text); else LB.err.add(i.id);
  if (pane === 'lib') keep(renderLib);
}
function renderLib() {
  const all = LB.g.flatMap(g => g.items), nNew = all.filter(i => i.isNew).length, q = $('lbq').value.trim().toLowerCase(), a = LB.add;
  const users = id => Object.keys(LB.used).filter(n => lbHas(LB.used[n], id)).sort();
  if (!nNew) LB.nw = false;
  $('lbn').hidden = !nNew; $('lbn').textContent = `New (${nNew})`; $('lbn').setAttribute('aria-pressed', String(LB.nw));
  $('lbback').hidden = !a; $('lbback').textContent = a ? '← ' + N(a.id) : '';
  $('lbs').textContent = (a ? `Adding to ${N(a.id)} · ` : '') + `Library: ${all.length} skill${all.length === 1 ? '' : 's'} · handed out: ${all.filter(i => users(i.id).length).length}`;
  $('lbwarn').hidden = !(a && b.cards[a.id] === 'agent'); $('lbwarn').textContent = 'Personal and plugin skills load for an agent only when its lead has Load my setup on.';
  const groups = LB.g.map((g, gi) => {
    const rows = g.items.filter(i => (!LB.nw || i.isNew) && (!q || (i.name + ' ' + i.s + ' ' + i.d).toLowerCase().includes(q)));
    if ((q || LB.nw) && !rows.length) return null;
    const open = !!q || LB.nw || !LB.off.has(g.name);
    return h('section', { class: 'lg', 'aria-label': g.name },
      h('div', { class: 'lgh' }, h('h2', {}, g.name), g.desc && h('span', {}, g.desc), h('span', { class: 'n' }, String(g.items.length)),
        h('button', { class: 'b-sec sm', 'data-f': 'lg:' + gi, 'aria-expanded': String(open), 'aria-label': `${open ? 'Hide' : 'Show'} ${g.name}`, onclick: () => { LB.off[LB.off.has(g.name) ? 'delete' : 'add'](g.name); keep(renderLib); } }, open ? 'Hide' : 'Show')),
      open && !q && !LB.nw && g.shadowed?.map(x => h('p', { class: 'lsh' }, `${x.name}: ${x.by === 'Personal' ? 'your personal' : `the ${x.by} project's`} skill of the same name is used instead of the built-in one.`)),
      open && rows.map(i => {
        const o = LB.open.has(i.id), t = LB.txt.get(i.id), u = users(i.id), has = a && lbHas(a.have(), i.id), gm = LB.menu === i.id;
        return h('div', { class: 'lr', draggable: b && hand ? 'true' : null, // drag it onto a card: in the sidebar, or on the board (hold it over the Board tab)
          ondragstart: e => { e.dataTransfer.setData('text/plain', i.id); e.dataTransfer.effectAllowed = 'copy'; dsk = i.id; LB.menu = null; dragOn(); },
          ondragend: () => { sprT = 0; dragOff(); document.querySelectorAll('.dok,.dno').forEach(x => { delete x.dataset.dz; x.classList.remove('dok', 'dno'); }); if (dsk) { dsk = null; sm = null; renderStg(); } } }, // dsk still set: dropped nowhere
          h('div', { class: 'lr1' }, h('b', {}, i.name), i.isNew && h('span', { class: 'newb' }, 'New'),
            has && h('span', { class: 'hasb' }, 'has it'),
            a && !has && h('button', { class: 'b-pri sm', style: 'margin-left:auto', 'data-f': 'la:' + i.id, onclick: () => { a.put(i.id); $('lbe').textContent = ''; keep(renderLib); } }, 'Add'),
            !a && b && !hand && h('span', { class: 'gmw' }, h('button', { type: 'button', class: 'b-sec sm give', 'data-f': 'lask:' + i.id, 'aria-haspopup': 'menu', 'aria-expanded': String(gm), 'aria-controls': gm ? 'gm' : null, disabled: ro, title: ro ? 'The project is switched off' : null,
              onclick: () => { LB.menu = gm ? null : i.id; keep(renderLib); if (LB.menu) $('gm').querySelector('[role=menuitem]')?.focus(); } }, 'Ask a manager to add it…'),
              gm && h('div', { id: 'gm', class: 'gm', role: 'menu', 'aria-label': `Ask a manager to add ${i.id}`, onkeydown: gmKey }, ...(() => { const ms = gmCards().filter(runs); // the managers that reach You
                return ms.length ? ms.map(id => h('button', { type: 'button', role: 'menuitem', tabindex: '-1', onclick: () => { LB.menu = null; askAbout(id, `Give ${i.id} to whoever on your team needs it, and tell me why it fits.`); } }, h('span', {}, N(id)), h('span', { class: 'muted' }, b.cards[id] === 'boss' ? 'the Boss' : 'lead')))
                  : [h('button', { type: 'button', role: 'menuitem', tabindex: '-1', 'aria-disabled': 'true', title: 'No manager runs now: the Boss or a lead needs a line up to You.' }, h('span', {}, 'No manager reaches You'))]; })())),
            !a && b && hand && h('span', { class: 'gmw' }, h('button', { type: 'button', class: 'b-sec sm give', 'data-f': 'lgv:' + i.id, 'aria-haspopup': 'menu', 'aria-expanded': String(gm), 'aria-controls': gm ? 'gm' : null, disabled: ro, title: ro ? 'The project is switched off' : null,
              onclick: () => { LB.menu = gm ? null : i.id; keep(renderLib); if (LB.menu) $('gm').querySelector('[role=menuitem]')?.focus(); } }, 'Give to…'),
              gm && h('div', { id: 'gm', class: 'gm', role: 'menu', 'aria-label': `Give ${i.id} to`, onkeydown: gmKey }, ...gmCards().map(id => { const why = whyGive(id, i.id);
                return h('button', { type: 'button', role: 'menuitem', tabindex: '-1', 'aria-disabled': why ? 'true' : null, title: why?.[1],
                  onclick: () => { LB.menu = null; stageSk(id, i.id, true); vis(`[data-f="${CSS.escape('lgv:' + i.id)}"]`)?.focus(); } }, h('span', {}, N(id)), why && h('span', { class: 'muted' }, why[0])); })))),
          // the first sentence as a headline, then only the rest (a cut-off first sentence: the whole text once)
          ...(i.s.endsWith('…') ? [h('p', {}, i.d)] : [h('p', { class: 's1' }, i.s), i.d.startsWith(i.s) ? i.d.slice(i.s.length).trim() && h('p', {}, i.d.slice(i.s.length).trim()) : h('p', {}, i.d)]),
          h('p', { class: 'lm' }, `~${i.t} tokens est.` + (u.length ? ` · used by: ${u.join(', ')}` : '')),
          i.src && h('p', { class: 'lm' }, 'Installed from GitHub: ', h('a', { href: i.src, target: '_blank', rel: 'noopener noreferrer' }, i.src.replace(/^https:\/\/github\.com\//, '').replace(/\/tree\/[^/]+/, ''))),
          h('button', { class: 'b-sec sm', style: 'margin-top:8px', 'data-f': 'ld:' + i.id, 'aria-expanded': String(o), onclick: () => lbDetails(i) }, 'Details'),
          o && (LB.err.has(i.id) ? h('p', { class: 'err' }, 'Could not read this skill. Click Details twice to try again.') : t === undefined ? h('p', {}, 'Loading…') : h('pre', {}, t)));
      }));
  }).filter(Boolean);
  $('lbx').replaceChildren(...(!a && b ? [h('p', { class: 'hint', style: 'margin:0 0 8px' }, hand ? 'To give a card a skill, drag the skill onto the card in the sidebar, or hold it over the Board tab and drop it on a board card. Or use Give to. Changes wait for one review.'
    : 'To add a skill to the team, ask a manager: it proposes who gets it and you decide. To drag skills onto cards yourself, switch Edit skills by hand on in the Skills pane.')] : []),
    ...(groups.length ? groups : [h('p', { class: 'sl muted' }, LB.g.length ? 'No skill matches that filter.' : $('lbe').textContent ? '' : 'Loading…')]),
    ...(a ? [h('p', { class: 'hint' }, `An added skill goes into ${N(a.id)}'s Setup. Nothing is written until you review it there.`)] : []));
}
// Give to: the cards in board order (Boss, leads, agents), a card that can't take it greyed with why
const gmCards = () => { const r = x => ['boss', 'lead', 'agent'].indexOf(b.cards[x]); return Object.keys(b.cards).filter(x => x !== 'you' && !pend.has(x)).sort((x, y) => r(x) - r(y) || x.localeCompare(y)); };
function gmKey(e) { // menu keys: arrows, Home, End; Escape and Tab close it, Escape back to its button
  const it = [...e.currentTarget.querySelectorAll('[role=menuitem]')], i = it.indexOf(document.activeElement), d = { ArrowDown: 1, ArrowUp: -1 }[e.key];
  if (d) { e.preventDefault(); it[(i + d + it.length) % it.length].focus(); } else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); it[e.key === 'Home' ? 0 : it.length - 1].focus(); }
  else if (e.key === 'Escape' || e.key === 'Tab') { const sk = LB.menu; if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); } LB.menu = null; keep(renderLib); vis(`[data-f="${CSS.escape('lgv:' + sk)}"], [data-f="${CSS.escape('lask:' + sk)}"]`)?.focus(); } // Tab then moves on from the button
}
document.addEventListener('click', e => { if (LB.menu && !e.target.closest('.gmw')) { LB.menu = null; keep(renderLib); } });
// Holding a dragged skill over the Board tab for half a second opens the Board, so it can be dropped on a board card. Timed by dragover
// (it repeats while the pointer rests), not a timer: a drag can hold timers back
$('pt-board').ondragenter = $('pt-board').ondragover = () => { if (!hand || !dsk || pane === 'board') return;
 sprT ||= Date.now(); if (Date.now() - sprT > 500) { sprT = 0; setPane('board'); } };
$('pt-board').ondragleave = () => { sprT = 0; };
$('lbq').oninput = () => keep(renderLib);
$('lbn').onclick = () => { LB.nw = !LB.nw; keep(renderLib); };
$('lbback').onclick = closeLib;
$('libb').onclick = () => pane === 'lib' ? closeLib() : openLib();
/* ---- Find more skills (in the Library): the managers' find_skills search (GET /api/market) for You. It installs nothing: You copy a result's command,
   or ask a manager through its message box (filled, never sent), so the install runs in that session behind a permission card ---- */
const MK = { key: null, open: false, q: '', r: null, err: '', busy: false, n: 0, t: 0 }; // r: the results for q; n: the newest search, an older answer is dropped
// on each open of the Library (also on a project switch): another project starts empty; hidden while adding to a Setup, which takes installed skills only
function mkOpen() { if (MK.key !== cur) { Object.assign(MK, { key: cur, q: '', r: null, err: '', busy: false }); MK.n++; $('mkq').value = ''; } $('mkw').hidden = !!LB.add; renderMk(); }
async function mkSearch() {
  const q = B.mkQ($('mkq').value), key = cur, n = ++MK.n;
  if (!q) { Object.assign(MK, { q: '', r: null, err: '', busy: false }); return keep(renderMk); }
  MK.busy = true; MK.err = ''; renderMk();
  const { ok, d } = await api(`/api/market?key=${encodeURIComponent(key)}&q=${encodeURIComponent(q)}`);
  if (n !== MK.n || key !== cur) return;
  Object.assign(MK, { busy: false, q, r: ok ? d.items || [] : null, err: ok ? '' : d.error || "Couldn't search. Try again." }); keep(renderMk);
}
// who can be asked: the managers that run as their own session and so reach You (runs), the Boss first
const mkMgrs = () => !b ? [] : Object.keys(b.cards).filter(id => runs(id) && !pend.has(id)).sort((x, y) => (b.cards[y] === 'boss') - (b.cards[x] === 'boss') || x.localeCompare(y));
const mkSay = (btn, t) => { btn.closest('.lr').querySelector('.mkm').textContent = t; };
async function mkCopy(c, btn) { try { await navigator.clipboard.writeText(c); mkSay(btn, c.includes('<') ? 'Copied. Put the marketplace name in place of the <…> part, then run it in a terminal on this PC.' : 'Copied. Run it in a terminal on this PC.'); } catch { mkSay(btn, 'The browser did not allow copying: select the command above and press Ctrl+C.'); } }
// Show in Library: a skill's own row (filtered to its name), or an installed plugin's group, opened
function mkShow(e, btn) {
  const i = LB.g.flatMap(g => g.items).find(x => x.id === e.name), gi = i ? LB.g.findIndex(g => g.items.includes(i)) : LB.g.findIndex(g => g.name.split(' / ').includes(e.name.split('@')[0]));
  if (gi < 0) return mkSay(btn, LB.g.length ? 'Its skills are not in this Library yet. Close the Library and open it again to scan once more.' : 'The Library is still loading. Try again in a moment.');
  LB.nw = false; LB.off.delete(LB.g[gi].name); $('lbq').value = i ? i.name : ''; renderLib();
  const t = vis(`[data-f="${CSS.escape(i ? 'ld:' + i.id : 'lg:' + gi)}"]`); t?.scrollIntoView({ block: 'center' }); t?.focus();
}
function renderMk() {
  const o = MK.open, v = $('mkq').value, q = B.mkQ(v), ms = mkMgrs(), r = q && MK.q === q ? MK.r : null, all = LB.g.flatMap(g => g.items);
  $('mkb').setAttribute('aria-expanded', String(o)); $('mkb').setAttribute('aria-label', o ? 'Hide the skill search' : 'Search for more skills'); $('mkb').textContent = o ? 'Hide' : 'Search…'; $('mkbody').hidden = !o;
  $('mkspin').hidden = !MK.busy; $('mke').textContent = MK.err;
  $('mks').textContent = MK.busy ? 'Searching…' : !q ? (v.trim() ? 'Type at least 2 characters.' : 'Type what the skill should do, at least 2 characters.') : !r ? ''
    : !r.length ? `Nothing matched "${q}".` + (B.mkShort(q) ? ' Only words of 3 or more letters are searched.' : ' Try other words.') : `${r.length} result${r.length === 1 ? '' : 's'}, best match first.`;
  const off = ro ? 'The project is switched off' : null;
  $('mkx').replaceChildren(...(r || []).map(e => {
    const lab = B.mkLabel(e), st = B.mkSteps(e.how), sk = e.installed && all.some(i => i.id === e.name);
    return h('div', { class: 'lr', role: 'group', 'aria-label': e.name },
      h('div', { class: 'lr1' }, h('b', {}, e.name), lab && h('span', { class: 'chip mkl' + (e.installed ? ' ok' : ''), title: { Verified: 'Reviewed for the Claude plugin directory', Community: 'In the Claude plugin directory, not reviewed' }[lab] || (e.installed ? null : 'Listed in a plugin catalog on this PC') }, lab)),
      e.what && h('p', { class: 's1' }, e.what),
      st.length ? h('pre', {}, st.join('\n')) : !e.installed && h('p', { class: 'lm' }, e.how),
      st.length > 1 && h('p', { class: 'lm' }, 'Two steps: the first adds its marketplace and prints its name; put that name in the second.'),
      h('div', { class: 'acts' }, ...(e.installed ? [
        h('button', { type: 'button', class: 'b-sec sm', 'data-f': 'mksh:' + e.name, onclick: ev => mkShow(e, ev.currentTarget) }, 'Show in Library'),
        sk && !hand && h('span', { class: 'gmw' }, h('button', { type: 'button', class: 'b-sec sm', 'data-f': 'mkask:' + e.name, 'aria-haspopup': 'menu', 'aria-expanded': 'false', disabled: ro || !ms.length, title: off || (ms.length ? null : 'No Boss or lead reaches You yet'), // Edit skills by hand off: a manager gives it
          onclick: ev => popMenu(ev.currentTarget, `Ask a manager to add ${e.name}`, mkMgrs().map(id => ({ t: N(id), run: () => { openTalk(id); fillBox(`Give ${e.name} to whoever on your team needs it, and tell me why it fits.`); } }))) }, 'Ask a manager to add it…')),
        sk && hand && h('span', { class: 'gmw' }, h('button', { type: 'button', class: 'b-sec sm', 'data-f': 'mkgv:' + e.name, 'aria-haspopup': 'menu', 'aria-expanded': 'false', disabled: ro, title: off,
          onclick: ev => popMenu(ev.currentTarget, `Give ${e.name} to`, gmCards().map(id => { const w = whyGive(id, e.name); return { t: N(id), note: w?.[0], why: w?.[1], run: () => stageSk(id, e.name, true) }; })) }, 'Give to…'))
      ] : st.length ? [
        ...(st.length > 1 ? st.map((c, k) => h('button', { type: 'button', class: 'b-sec sm', 'data-f': `mkcp${k}:` + e.name, onclick: ev => mkCopy(c, ev.currentTarget) }, `Copy step ${k + 1}`))
          : [h('button', { type: 'button', class: 'b-sec sm', 'data-f': 'mkcp:' + e.name, onclick: ev => mkCopy(st[0], ev.currentTarget) }, 'Copy install command')]),
        h('span', { class: 'gmw' }, h('button', { type: 'button', class: 'b-sec sm', 'data-f': 'mkask:' + e.name, 'aria-haspopup': 'menu', 'aria-expanded': 'false', disabled: ro || !ms.length, title: off || (ms.length ? null : 'No Boss or lead reaches You yet'),
          onclick: ev => popMenu(ev.currentTarget, `Ask a manager to add ${e.name}`, mkMgrs().map(id => ({ t: N(id), run: () => { openTalk(id); fillBox(B.mkAsk(e)); } }))) }, 'Ask a manager to add it…'))
      ] : [])),
      h('p', { class: 'hint mkm', role: 'status' }));
  }), ...(r?.some(e => !e.installed && B.mkSteps(e.how).length) && !ms.length ? [h('p', { class: 'hint' }, 'No Boss or lead reaches You yet, so there is no manager to ask. Wire one to You on the Board first.')] : []));
}
$('mkb').onclick = () => { MK.open = !MK.open; renderMk(); if (MK.open) $('mkq').focus(); };
$('mkq').oninput = () => { clearTimeout(MK.t); MK.t = setTimeout(mkSearch, 300); };
// Enter searches now; Escape clears the box, and on an empty box closes the search (not the Library) back to its button
$('mkq').onkeydown = e => { if (e.key === 'Enter') { clearTimeout(MK.t); mkSearch(); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); clearTimeout(MK.t); if ($('mkq').value) { $('mkq').value = ''; mkSearch(); } else { MK.open = false; renderMk(); $('mkb').focus(); } } };
const themeb = $('themeb'), htmlEl = document.documentElement, showTheme = () => { const d = htmlEl.dataset.theme === 'dark', t = d ? 'Light mode' : 'Dark mode'; themeb.setAttribute('aria-pressed', String(d)); themeb.setAttribute('aria-label', t); themeb.title = t; themeb.querySelector('.lbl').textContent = t; };
themeb.onclick = () => {
  const d = htmlEl.dataset.theme !== 'dark';
  if (d) htmlEl.dataset.theme = 'dark'; else delete htmlEl.dataset.theme;
  try { localStorage.setItem('board.theme', d ? 'dark' : 'light'); } catch { /* private mode: just forget it */ }
  showTheme();
};
showTheme();

/* ---- wiring up the static controls ---- */
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if (document.querySelector('dialog[open]')) return; // a dialog closes itself
  if (!$('usepop').hidden) { usePop(false); $('useb').focus(); } else if (!$('legend').hidden) { legend(false); $('legb').focus(); } else if (addKind) closeAdd(); else if (RPL.on) rpExit(); else if (wire) { wire = note = null; render(); } else if (pane === 'work' && WK.v) wkClose(); else if (pane === 'lib') closeLib(); else if (innerWidth < 1024 && pane && $('pane').contains(document.activeElement) && !e.target.matches('input,textarea,select')) { const was = pane; setPane(null); $('pt-' + was)?.focus(); } /* a narrow window's drawer, back to its tab */ else if (view === 'needs' || view === 'rules') { view = 'talk'; render(); } else if (sideOver) { sideOver = false; applySide(); }
});
$('addlead').onclick = () => openAdd('lead');
$('addagent').onclick = () => openAdd('agent');
$('addcancel').onclick = closeAdd;
$('start').onclick = () => { selMin = false; openTalk(B.mode(b).kids[0]); }; // the composer is the message box
$('reset').onclick = () => { b = { ...b, pos: {} }; changed(); };
// a button that has just run out of steps is disabled: the focus goes to the other one, not to the page
$('undob').onclick = () => { uGo(true); if ($('undob').disabled && !$('redob').disabled) $('redob').focus(); };
$('redob').onclick = () => { uGo(false); if ($('redob').disabled && !$('undob').disabled) $('undob').focus(); };
// Ctrl+Z undoes a board step, Ctrl+Shift+Z and Ctrl+Y redo: while the Board shows, and not where those keys mean text (a field, a select) or in a dialog
document.addEventListener('keydown', e => {
  if (!(e.ctrlKey || e.metaKey) || e.altKey || pane !== 'board' || view === 'new') return;
  const k = e.key.toLowerCase(), back = k === 'z' && !e.shiftKey, fwd = k === 'z' && e.shiftKey || k === 'y' && !e.shiftKey;
  if (!back && !fwd || e.target.closest?.('input, textarea, select, [contenteditable=""], [contenteditable=true], dialog, [role=dialog]') || document.querySelector('dialog[open]')) return;
  e.preventDefault(); uGo(back);
});
const legend = open => { $('legend').hidden = !open; $('legb').setAttribute('aria-expanded', String(open)); };
$('legb').onclick = () => legend($('legend').hidden);
$('useb').onclick = () => usePop($('usepop').hidden);
document.addEventListener('click', e => { if (!$('usepop').hidden && !e.composedPath().some(n => n.classList?.contains('usew'))) usePop(false); }); // the path as dispatched: a button inside redraws the popover, so its target is gone by now
document.addEventListener('click', e => { if (!$('legend').hidden && !e.target.closest('.legw')) legend(false); });
$('clearsel').onclick = () => { sel = null; render(); };
$('tab').onclick = () => { selMin = !selMin; render(); };
$('newb').onclick = openNew;
$('nyb').onclick = () => { view = view === 'needs' && !full ? 'talk' : 'needs'; full = false; render(); if (view === 'needs') loadNY(); }; // full: a pane at Full width covers this view, so the click showed nothing while an ask waited (live run 2026-12-01)
$('nyback').onclick = $('rulesback').onclick = () => { view = 'talk'; render(); };
$('rulesb').onclick = () => { view = view === 'rules' && !full ? 'talk' : 'rules'; full = false; render(); };
$('pclose').onclick = () => pane === 'lib' ? closeLib() : setPane(null);
$('pfull').onclick = () => { full = !full; render(); };
$('sidet').onclick = () => { if (innerWidth < 1100) sideOver = !sideOver; else { sideMin = !sideMin; lsSet(sideMin ? '1' : '0', 'board.side'); } applySide(); if (pane === 'board' && b) keep(renderBoard); };
// The pane's left edge: drag it, or Left/Right on it; the chat keeps at least 360 px (under 1024 px the pane lies over the chat)
const grip = $('grip'), paneMax = () => $('body').clientWidth - (innerWidth < 1024 ? 0 : 360);
const setW = w => { paneW = Math.round(Math.max(320, Math.min(paneMax(), w))); $('pane').style.width = paneW + 'px'; grip.setAttribute('aria-valuenow', paneW); if (pane === 'board' && b) renderBoard(); };
grip.onpointerdown = e => { if (full) return; grip.setPointerCapture(e.pointerId); grip.classList.add('on'); grip.onpointermove = m => setW($('body').getBoundingClientRect().right - m.clientX); };
grip.onpointerup = grip.onpointercancel = () => { grip.onpointermove = null; grip.classList.remove('on'); lsSet(String(paneW), 'board.paneW'); };
grip.onkeydown = e => { const d = { ArrowLeft: 32, ArrowRight: -32 }[e.key]; if (!d || full) return; e.preventDefault(); setW($('pane').offsetWidth + d); lsSet(String(paneW), 'board.paneW'); };
addEventListener('resize', () => { applySide(); stripVis(); if (b) keep(renderSplit); if (pane === 'board' && b) keep(renderBoard); });
applySide();
render();
poll();
setInterval(poll, 3000);
setInterval(feedPoll, 1000);
setInterval(() => { if (pane === 'chg' && !document.hidden) loadChg(); }, 5000);

/* ---- Keyboard shortcuts: ? (outside a text field) or the sidebar foot. Only keys a handler in this file answers to: next.test.js checks each
   key below against them. A row: [alternatives, what it does]; an alternative is one key, or a combination joined by + ---- */
const KEYS = [
  ['Global', [[['Ctrl+K'], 'Search and commands'], [['?'], 'This list, when the focus is not in a text field'], [['Ctrl+/'], 'This list, from anywhere'],
    [['Alt+N'], 'New project'], [['Alt+↓', 'Alt+↑'], 'The next or previous card in the project list: its chat'],
    [['Esc'], 'Close what is open: a dialog, a popover, the add form, Replay, a line being drawn, the Work viewer, the Library, Needs you or Rules'],
    [['↑', '↓'], 'In search: move through the results'], [['Enter'], 'In search: run the selected one'], [['Enter'], 'In Find more skills: search now. Esc clears the box, then closes the search'],
    [['↑', '↓', 'Home', 'End'], 'In a menu: move. Esc closes it, Tab moves on'], [['←', '→'], 'On the pane tabs: the previous or next pane'], [['←', '→'], 'On the pane\'s edge: wider or narrower']]],
  ['Chat', [[['Ctrl+Enter'], 'Send the message, in either chat when it is split'], [['/'], 'First in the message box: prompts and the manager\'s next steps. Enter puts one in the box, Esc closes'], [['@'], 'In the message box: a file of the project by name. Enter puts its path in the box, Esc closes'],
    [['↑'], 'In an empty message box: your last message to this card'], [['Alt+M'], 'Dictate into the message box, where the browser has speech recognition; Alt+M again or Esc stops']]],
  ['Needs you', [[['J', '↓'], 'Next item'], [['K', '↑'], 'Previous item'], [['Enter'], 'Open the item'], [['A'], 'Allow the ask'], [['D'], 'Deny the ask']]],
  ['Board', [[['Ctrl+Z'], 'Undo a board change'], [['Ctrl+Shift+Z', 'Ctrl+Y'], 'Redo it'], [['+', '='], 'Zoom in'], [['-'], 'Zoom out'], [['0'], 'Zoom to 100%'], [['←', '→', '↑', '↓'], 'Pan']]],
  ['Work viewer', [[['←', '→'], 'The previous or next file of the item'], [['Enter'], 'In a pin\'s note: keep it. Esc closes it'], [['Esc'], 'Back to all work']]],
  ['Skills grid', [[['←', '→', '↑', '↓'], 'Move between cells, with Edit skills by hand on'], [['Home', 'End'], 'The first or last cell of the row, with Edit skills by hand on'], [['Ctrl+Home', 'Ctrl+End'], 'The first or last cell of the grid, with Edit skills by hand on'], [['←', '→'], 'On All, Only held, Nobody holds: switch']]],
  ['Replay', [[['←', '→'], 'On the speed: slower or faster'], [['Esc'], 'Exit replay']]],
  ['Timeline', [[['←', '→'], 'On a mark: the one before or after it in its lane'], [['↑', '↓'], 'On a mark: the nearest mark in the lane above or below']]]]; // KEYS end
const KN = { '←': 'Left arrow', '→': 'Right arrow', '↑': 'Up arrow', '↓': 'Down arrow' };
let ksFrom = null; // where the focus was: it goes back there on close
function openKeys() {
  if (document.querySelector('dialog[open]')) return;
  const kb = k => h('kbd', {}, KN[k] ? [h('span', { 'aria-hidden': 'true' }, k), h('span', { class: 'sr' }, KN[k])] : k);
  const alt = a => a.length > 1 && a.includes('+') ? a.split('+').flatMap((k, j) => [j ? '+' : null, kb(k)]) : [kb(a)];
  ksFrom = document.activeElement;
  $('keysl').replaceChildren(...KEYS.map(([g, rows]) => h('section', { 'aria-label': g }, h('h3', {}, g),
    h('dl', {}, ...rows.map(([ks, t]) => h('div', { class: 'kr' }, h('dt', {}, ...ks.flatMap((a, i) => [i && !(KN[a] && KN[ks[i - 1]]) ? h('span', {}, 'or') : null, ...alt(a)]).filter(Boolean)), h('dd', {}, t))))))); // arrows side by side, other alternatives with "or"
  $('keysdlg').showModal(); $('keysx').focus();
}
$('keysb').onclick = openKeys;
$('keysx').onclick = () => $('keysdlg').close();
$('keysdlg').onclick = e => { const r = $('keysdlg').getBoundingClientRect(); if (e.target === $('keysdlg') && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) $('keysdlg').close(); }; // the backdrop, not the padding
$('keysdlg').onclose = () => { const f = ksFrom?.isConnected && ksFrom.getClientRects().length ? ksFrom : $('keysb'); ksFrom = null; f.focus(); };
// Scheduled messages (Desktop parity 10; server schedTick): for the open project, to the Boss or a lead that reports up to You
const DOW = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const schWhen = s => `${{ once: 'Once', day: 'Every day', weekdays: 'Weekdays', week: 'Every ' + DOW[s.dow] }[s.rep]} at ${s.at}`;
const schNext = s => !s.on ? (s.rep === 'once' && s.last ? 'Sent' : 'Paused') : 'Next ' + new Date(s.next).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
async function loadSch() { const key = cur; if (!key) return; const { ok, d } = await api('/api/sched?key=' + encodeURIComponent(key)); if (key !== cur || !ok) return; SCH.items = d.items; SCH.key = key; drawSch(); }
function drawSch() {
  const n = SCH.key === cur ? SCH.items.filter(s => s.on).length : 0; $('schn').textContent = n; $('schn').hidden = !n; $('schb').disabled = !cur;
  if (!$('schdlg').open) return;
  const nm = id => b && Object.hasOwn(b.cards, id) ? N(id) : id, f = document.activeElement?.dataset?.f;
  $('schl').replaceChildren(...(!SCH.items.length ? [h('li', { class: 'muted' }, 'None yet.')] : SCH.items.map(s => h('li', { class: s.on ? '' : 'off' },
    h('div', { class: 'sct' }, h('b', {}, `To ${nm(s.to)} · ${schWhen(s)}`), h('span', { class: 'muted' }, ' · ' + schNext(s)), h('p', {}, s.text)),
    !(s.rep === 'once' && s.last) && h('button', { type: 'button', class: 'b-ghost sm', 'data-f': 'scp:' + s.id, onclick: () => schOp({ op: 'on', sid: s.id, on: !s.on }, 'scp:' + s.id) }, s.on ? 'Pause' : 'Resume'),
    h('button', { type: 'button', class: 'b-ghost sm', 'data-f': 'scd:' + s.id, 'aria-label': `Delete the message to ${nm(s.to)}, ${schWhen(s)}`, onclick: () => schOp({ op: 'del', sid: s.id }) }, 'Delete')))));
  if (f) vis(`[data-f="${CSS.escape(f)}"]`)?.focus();
}
async function schOp(o, f) {
  const key = cur, { ok, d } = await api('/api/sched', { key, ...o }); if (key !== cur) return;
  $('scherr').textContent = ok ? '' : d.error || 'Could not change it.'; if (ok) { SCH.items = d.items; SCH.key = key; drawSch(); say(o.op === 'add' ? 'Scheduled.' : o.op === 'del' ? 'Deleted.' : o.on ? 'Resumed.' : 'Paused.'); }
  if (o.op === 'del' && ok) ($('schl').querySelector('button') || $('schtext')).focus(); else if (f) vis(`[data-f="${CSS.escape(f)}"]`)?.focus();
  return ok;
}
function openSch() {
  if (!cur || document.querySelector('dialog[open]')) return; SCH.from = document.activeElement;
  const to = b ? Object.keys(b.cards).filter(runs) : [], sel = $('schto').value;
  $('schto').replaceChildren(...to.map(id => h('option', { value: id }, N(id)))); if (to.includes(sel)) $('schto').value = sel; else if (to.includes(chatOf(tk))) $('schto').value = chatOf(tk);
  $('schadd').disabled = !to.length; $('scherr').textContent = to.length ? '' : 'Nobody to message yet: connect a Boss to You first.';
  $('schdlg').showModal(); drawSch(); loadSch(); $('schtext').focus();
}
$('schb').onclick = openSch;
$('schrep').onchange = () => { $('schdw').hidden = $('schrep').value !== 'week'; };
$('schf').onsubmit = async e => { e.preventDefault(); if ($('schadd').disabled) return;
  if (await schOp({ op: 'add', to: $('schto').value, text: $('schtext').value, rep: $('schrep').value, at: $('schat').value, dow: +$('schdow').value })) { $('schtext').value = ''; $('schtext').focus(); } };
$('schx').onclick = () => $('schdlg').close();
$('schdlg').onclick = e => { const r = $('schdlg').getBoundingClientRect(); if (e.target === $('schdlg') && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) $('schdlg').close(); };
$('schdlg').onclose = () => { const f = SCH.from?.isConnected && SCH.from.getClientRects().length ? SCH.from : $('schb'); SCH.from = null; f.focus(); };
// The Guide (docs/GUIDE.md, owner 2026-12-01: "what does every button do… if I want to share it"): md for the text, and for what md leaves out
// headings by level (# is the dialog's own title), the pictures, and Contents as links to the headings
const gslug = t => 'g-' + t.toLowerCase().replace(/[^a-z0-9 -]/g, '').trim().replace(/\s+/g, '-');
function guideView(t) {
  const out = []; let buf = [], k = 0, nav = null;
  const flush = () => { if (buf.join('').trim()) out.push(...mdView({ n: 'g' + k++ }, buf.join('\n'))); buf = []; };
  for (const l of t.split(/\r?\n/)) {
    const hd = /^(#{1,3})\s+(.*)$/.exec(l), im = /^!\[([^\]]*)\]\(guide\/([a-z0-9-]+\.jpg)\)\s*$/.exec(l), ln = /^- \[([^\]]+)\]\(#([a-z0-9-]+)\)\s*$/.exec(l);
    if (hd) { flush(); nav = null; if (hd[1].length > 1) out.push(h('h' + (hd[1].length + 1), { id: gslug(hd[2]) }, hd[2])); }
    else if (im) { flush(); out.push(h('img', { src: '/guide/' + im[2], alt: im[1], loading: 'lazy' })); }
    else if (ln) { flush(); if (!nav) out.push(h('nav', { 'aria-label': 'Contents' }, nav = h('ul', {}))); nav.append(h('li', {}, h('a', { href: '#' + gslug(ln[1]), onclick: e => { e.preventDefault(); document.getElementById(gslug(ln[1]))?.scrollIntoView(); } }, ln[1]))); }
    else if (!/^The same guide is in the app/.test(l)) buf.push(l);
  }
  flush(); return out;
}
let gdFrom = null;
async function openGuide() {
  if (document.querySelector('dialog[open]')) return;
  gdFrom = document.activeElement;
  if (!$('guidel').childElementCount) $('guidel').replaceChildren(h('p', { class: 'hint' }, 'Loading…'));
  $('guidedlg').showModal(); $('guidex').focus();
  if ($('guidel').dataset.ok) return;
  try { const r = await fetch('/api/guide'); if (!r.ok) throw 0; $('guidel').replaceChildren(...guideView((await r.json()).text)); $('guidel').dataset.ok = '1'; }
  catch { $('guidel').replaceChildren(h('p', {}, 'The guide could not be read. It is docs/GUIDE.md in the project folder.')); }
}
$('guideb').onclick = openGuide;
$('guidex').onclick = () => $('guidedlg').close();
$('guidedlg').onclick = e => { const r = $('guidedlg').getBoundingClientRect(); if (e.target === $('guidedlg') && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) $('guidedlg').close(); };
$('guidedlg').onclose = () => { const f = gdFrom?.isConnected && gdFrom.getClientRects().length ? gdFrom : $('guideb'); gdFrom = null; f.focus(); };
// Desktop's keys where a browser leaves them to the page (Ctrl+N and Ctrl+Tab it keeps for itself): Ctrl+/ this list, Alt+N New project, Alt+arrows the next card's chat
document.addEventListener('keydown', e => {
  if (e.metaKey || e.shiftKey) return;
  if (e.ctrlKey && !e.altKey && (e.key === '/' || e.code === 'Slash')) { e.preventDefault(); return openKeys(); }
  if (!e.altKey || e.ctrlKey || document.querySelector('dialog[open]')) return;
  if (e.code === 'KeyN' || e.key.toLowerCase() === 'n') { e.preventDefault(); return $('newb').click(); }
  const d = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (!d) return;
  const rs = [...document.querySelectorAll('.trow .row[data-f^="r:"]')].filter(r => r.getClientRects().length); if (!rs.length) return;
  e.preventDefault(); const i = rs.findIndex(r => r.getAttribute('aria-current') === 'true'), r = rs[i < 0 ? 0 : (i + d + rs.length) % rs.length]; r.click(); say(`${N(r.dataset.f.slice(2))}'s chat`);
});
document.addEventListener('keydown', e => { if (e.key !== '?' || e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable) return; e.preventDefault(); openKeys(); });

/* ---- the palette (Ctrl+K, or Search in the sidebar): only what can be done now, the open project's cards, and from 2 characters all talk ---- */
let PI = [], pi = 0, pac = null, pT = 0, ptalk = [];
// a talk line's card: the manager whose chat holds it (the side that is not You or the board)
const talkCard = it => [it.from, it.to].filter(x => x && x !== 'you' && x !== 'board' && b && Object.hasOwn(b.cards, x)).map(chatOf).find(x => x && runs(x)) ?? null;
function jump(card, n, t = 0) { // select the card, then its line: in the chat, else in Activity; a project just opened gets its feed a moment later
  if (!t && card) openTalk(card, false);
  let e = tok && $('tmsgs').querySelector(`.fi[data-n="${n}"]`);
  const it = !e && fitems.find(i => i.n === n);
  if (it) { if (!shows(it)) { sel = null; render(); } if (pane !== 'act') setPane('act'); if (TL.on) fvSet(false); e = $('list').querySelector(`.fi[data-n="${n}"]`); }
  if (!e) { if (t < 20) setTimeout(() => jump(card, n, t + 1), 250); return; }
  e.scrollIntoView({ block: 'center' }); e.classList.add('hl'); setTimeout(() => e.classList.remove('hl'), 2000);
}
function goTalk(it) { if (it.key !== cur) { goTo = { key: it.key, from: it.from, to: it.to, n: it.n }; use(it.key); } else jump(talkCard(it), it.n); }
// Everything that can be done now, each through the function its own control calls; what can't be done now is left out, not shown dead.
// B.palRank orders it: exact and prefix matches first, a few per group. Without a query the quiet groups stay out, so the first view is short
const PQ = ['Board', 'Panes', 'Split', 'Templates', 'Projects', 'Skills'];
function palItems() {
  const q = $('palq').value.trim().toLowerCase(), can = !!b && !ro, it = [], add = (g, t, run, d, k) => it.push({ g, t, run, d, k });
  const p = projects.find(x => x.key === cur), np = B.stageCount(stg), nperm = ntCan() ? Notification.permission : 'none';
  if (b) wkWait().forEach(i => add('Waiting for you', `Look at ${i.title}`, () => openWork(i.id), `${wkWho(i.by)} shows you`));
  if (!$('start').disabled) add('Actions', 'Start project', () => $('start').click());
  add('Actions', 'Needs you', () => { view = 'needs'; render(); loadNY(); });
  if (np && !ro) add('Actions', 'Review staged skill changes', revStg, `${np} staged`);
  if (np) add('Actions', 'Discard staged skill changes', () => $('stgdis').click(), `${np} staged`);
  if (b && gsOff() && !gsTalk()) add('Actions', 'Show getting started', gsShow);
  add('Actions', 'New project', openNew);
  add('Actions', 'Add a folder…', openAddF, 'a project folder you already have');
  if (can) { add('Actions', '+ Lead', () => { setPane('board'); openAdd('lead'); }); add('Actions', '+ Agent', () => { setPane('board'); openAdd('agent'); }); }
  if (cur) { add('Actions', 'Rules', () => { view = 'rules'; render(); }, 'Always rules'); add('Actions', 'Backups', buShow, 'board.json'); add('Actions', 'Find more skills', () => { openLib(); MK.open = true; renderMk(); $('mkq').focus(); }, 'Library'); }
  if (RPL.on) add('Actions', 'Exit replay', rpExit); else if (b && fitems.some(i => i.kind !== 'tool' || i.from !== 'board')) add('Actions', 'Replay the talk', rpEnter, 'on the board');
  if (RP.list?.length) add('Actions', 'Open the newest run report', () => openReport(RP.list[0].id), RP.list[0].summary);
  if (pane === 'chg' && !$('mgf').hidden && !$('mgo').disabled) add('Actions', 'Merge run', () => $('mgf').requestSubmit());
  add('Actions', $('themeb').querySelector('.lbl').textContent, () => $('themeb').click(), 'theme');
  if (nperm !== 'none' && nperm !== 'denied') add('Actions', NT.on && nperm === 'granted' ? 'Turn notifications off' : 'Turn notifications on', () => $('notsw').click());
  add('Actions', NT.snd ? 'Turn the sound off' : 'Turn the sound on', () => $('sndsw').click(), 'notifications');
  add('Actions', 'Keyboard shortcuts', openKeys, '?');
  add('Actions', 'Guide', openGuide);
  if (cur) add('Actions', 'Scheduled messages', openSch);
  if (b) { const bd = f => () => { if (pane !== 'board') setPane('board'); f(); }, ut = !ro && B.undoTips(UH); if (ut?.undo) add('Board', ut.undo, bd(() => uGo(true)), 'Ctrl+Z'); if (ut?.redo) add('Board', ut.redo, bd(() => uGo(false)), 'Ctrl+Shift+Z'); add('Board', 'Fit board', bd(() => zoomTo('fit')), 'zoom'); add('Board', 'Zoom to 100%', bd(() => zoomTo(1)), 'zoom'); }
  PANES.filter(k => !$('pt-' + k).disabled).forEach(k => add('Panes', `Open ${PT[k]}`, () => k === 'lib' ? openLib() : setPane(k), 'pane'));
  if (pane) add('Panes', 'Close pane', () => pane === 'lib' ? closeLib() : setPane(null));
  if (tok && !splitWhy()) splitCards().forEach(id => add('Split', `Split with ${N(id)}`, () => openSplit(id), chatOf(id) !== id ? 'via ' + N(chatOf(id)) : 'second chat'));
  if (SP.c) add('Split', 'Close the second chat', closeSplit);
  if (tok && !$('chat').hidden) { // the first chat's own actions: prompts, dictation, Stop, Jump to latest
    const T = C1.text, m = N(chatOf(tk));
    if (!T.disabled && !T.value) add('Actions', `Prompts for ${m}`, () => { T.focus(); T.value = '/'; slashUpd(C1); }, '/');
    if (C1.mic && !C1.mic.disabled) add('Actions', DI?.C === C1 && !DI.end ? 'Stop dictating' : 'Dictate a message', () => { T.focus(); C1.mic.click(); }, 'Alt+M');
    if (!C1.stop.hidden) add('Actions', `Stop ${m}'s turn`, () => C1.stop.click(), 'its current turn');
    if (!C1.jump.hidden) add('Actions', 'Jump to latest', () => C1.jump.click(), 'chat');
  }
  const s = b && sel && Object.hasOwn(b.cards, sel) && sel !== 'you' && !pend.has(sel) ? sel : null;
  // a kit for the selected card is a question to the manager who answers for its skills (its lead, or itself for a manager), never staged from here
  const km = s && (b.cards[s] === 'agent' ? b.parent[s] : s);
  if (s && km && runs(km) && !ro) (KT || []).filter(k => !kitWhy(s, k.name)).forEach(k => add('Selected card', `Ask ${N(km)} about kit ${k.name}${km === s ? '' : ' for ' + N(s)}`, () => { openTalk(km); fillBox(`Should ${km === s ? 'you' : N(s)} get kit ${k.name} (${kitPlan(s, k.name).add.join(', ')})? Give me your opinion; if it fits, propose it with propose_team so I can review it.`); }, 'drafts it; you send it', 'kit'));
  // a team review is a message to the manager: drafted in its box, never sent from here (as Overrule and Ask about it do)
  if (s && runs(s) && !ro && Object.keys(b.parent).some(x => b.parent[x] === s && !pend.has(x))) add('Selected card', `Ask ${N(s)} for a team review`, () => { openTalk(s); fillBox(HLASK[b.cards[s]]); }, 'drafts it; you send it'); // the same review Team health asks for
  if (can && TP.list) TP.list.forEach(t => Object.keys(b.cards).filter(x => b.cards[x] === t.kind && runs(x)).sort().forEach(c => add('Templates', `Apply ${t.name} to ${N(c)}`, () => { openTalk(c, false); setPane('team'); TP.apply = { name: t.name, card: c }; TP.err = ''; tplApply(t.name); }, t.kind === 'boss' ? 'Boss team' : 'lead team')));
  if (b) Object.keys(b.cards).filter(id => id !== 'you' && !pend.has(id)).forEach(id => add('Cards', N(id), () => openTalk(id, false), b.cards[id], id));
  projects.filter(x => x.on && x.key !== cur).forEach(x => add('Projects', x.name, () => use(x.key), 'Switch to it'));
  if (p?.on) add('Projects', `Switch ${p.name} off`, () => setOn(p.key, false), 'stops its sessions');
  projects.filter(x => !x.on && !x.archived).forEach(x => add('Projects', `Switch ${x.name} on`, () => setOn(x.key, true)));
  if (p) { add('Projects', `Rename ${p.name}…`, () => renStart(p)); add('Projects', `Archive ${p.name}`, () => setArch(p, true), 'switches it off'); }
  projects.filter(x => x.archived).forEach(x => add('Projects', `Restore ${x.name}`, () => setArch(x, false), 'archived'));
  (skl || []).forEach(x => add('Skills', x.name, () => { openLib(); $('lbq').value = x.name; renderLib(); }, x.id));
  return [...B.palRank(it, q, q ? 8 : 6, PQ), ...(!q ? [] : ptalk.map(i => ({ g: 'Talk', it: i, run: () => goTalk(i) })))];
}
// what the palette offers from data a pane loads only when it opens: kits, templates, run reports. Fetched once per open, then drawn again
const palLoad = () => { const again = () => { if ($('pal').open) palDraw(); }; if (!KT) loadKits().then(again); if (!TP.list) loadTpl().then(again); if (cur && !RP.list) loadReps().then(again); };
function palDraw() {
  PI = palItems(); pi = Math.max(0, Math.min(pi, PI.length - 1));
  const q = $('palq').value.trim().toLowerCase(), nm = (it, x) => it.key === cur ? who(x) : x === 'you' ? 'You' : x;
  const snip = t => { const k = t.toLowerCase().indexOf(q); return k < 0 || !q ? [t] : [t.slice(0, k), h('mark', {}, t.slice(k, k + q.length)), t.slice(k + q.length)]; };
  $('pall').replaceChildren(...(PI.length ? PI.flatMap((x, i) => [(!i || PI[i - 1].g !== x.g) && h('li', { role: 'presentation', class: 'pg' }, x.g),
    h('li', { role: 'option', id: 'po' + i, class: 'po' + (x.it ? ' pt' : ''), 'aria-selected': String(i === pi), onclick: () => palRun(i), onmousemove: () => { if (pi !== i) { pi = i; palSel(); } } },
      ...(x.it ? [h('span', { class: 'pw' }, `${nm(x.it, x.it.from)} → ${x.it.to ? nm(x.it, x.it.to) : '…'}`, x.it.key !== cur && ` · ${x.it.name}`, h('time', {}, new Date(x.it.t).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' }))), h('span', { class: 'ps' }, ...snip(x.it.text))]
        : [h('span', {}, x.t), x.d && h('span', { class: 'muted' }, x.d)]))])
    : [h('li', { role: 'presentation', class: 'pg' }, q.length >= 2 ? 'Nothing found yet.' : 'Nothing matches.')]).filter(Boolean));
  palSel();
}
const palSel = () => { $('pall').querySelectorAll('[role=option]').forEach(e => e.setAttribute('aria-selected', String(e.id === 'po' + pi))); $('palq').setAttribute('aria-activedescendant', PI.length ? 'po' + pi : ''); $('po' + pi)?.scrollIntoView({ block: 'nearest' }); };
function palRun(i) { const x = PI[i]; if (!x) return; $('pal').close(); x.run(); }
function openPal() { if (document.querySelector('dialog[open]')) return; $('palq').value = ''; ptalk = []; pi = 0; palDraw(); $('pal').showModal(); $('palq').focus(); palLoad(); }
$('palq').oninput = () => {
  pi = 0; clearTimeout(pT); pac?.abort(); pac = null; ptalk = []; palDraw();
  const q = $('palq').value.trim(); if (q.length < 2 || q.length > 100) return;
  pT = setTimeout(async () => { const ac = pac = new AbortController();
    try { const r = await fetch('/api/search?q=' + encodeURIComponent(q), { signal: ac.signal }), d = await r.json(); if (ac === pac && r.ok) { ptalk = d.items || []; palDraw(); } } catch { /* aborted, or the server is away: no talk results */ }
  }, 200);
};
$('palq').onkeydown = e => { const d = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (d && PI.length) { e.preventDefault(); pi = (pi + d + PI.length) % PI.length; palSel(); } else if (e.key === 'Enter') { e.preventDefault(); palRun(pi); } };
$('pal').onclose = () => { clearTimeout(pT); pac?.abort(); pac = null; };
$('pal').onclick = e => { if (e.target === $('pal')) $('pal').close(); }; // a click on the backdrop
$('searchb').onclick = openPal;
document.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k') { e.preventDefault(); openPal(); } });
