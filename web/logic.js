// Board rules and tree layout, shared by the page (window.BoardLogic) and the server/tests (require). No DOM, no deps.
// Board shape: { cards: { id: kind }, parent: { id: parentId|null }, pos: { id: {x,y} }, feedMin?: bool }
// kinds: you, boss, lead, agent. Ids: 'you', 'boss', else NAME (they become agent file names in step 2).
(function (root) {
  const NAME = /^[a-z][a-z0-9-]{1,39}$/, KINDS = ['you', 'boss', 'lead', 'agent'], MAX = 200;
  const HT = { you: 52, boss: 56, lead: 62, agent: 80 }, WD = { you: 180, boss: 128, lead: 140, agent: 126 };
  // What an agent file may hold (server/write.js checks it; the page's form offers it). PowerShell: spawned CLIs on Windows may have no Bash (spike, step 0)
  const TOOLS = ['Read', 'Edit', 'Write', 'MultiEdit', 'Bash', 'PowerShell', 'Grep', 'Glob', 'WebSearch', 'WebFetch', 'NotebookEdit', 'TodoWrite'], MODELS = ['sonnet', 'opus', 'haiku', 'fable', 'inherit'];
  const TOOL_INFO = { Read: 'Reads files', Edit: 'Changes part of a file', Write: 'Creates or overwrites whole files', MultiEdit: 'Several changes to one file at once',
    Bash: 'Runs shell commands (asks You unless allowed)', PowerShell: 'Runs PowerShell commands (asks You unless allowed)', Grep: 'Searches text inside files', Glob: 'Finds files by name pattern',
    WebSearch: 'Searches the web', WebFetch: 'Reads a web page', NotebookEdit: 'Edits Jupyter notebook cells', TodoWrite: 'Keeps its own task list' };
  const SLOT = 140, GX = 12, GY = 40, Y0 = 56;

  const fresh = () => ({ cards: { you: 'you', boss: 'boss' }, parent: { boss: 'you' }, pos: {} });
  const nameOf = (id, kind) => kind === 'you' ? 'You' : kind === 'boss' ? 'Boss' : kind === 'lead' ? id.charAt(0).toUpperCase() + id.slice(1) + ' lead' : id;
  const deptOf = (id, kind) => kind === 'lead' ? id : kind === 'agent' ? id.split('-')[0] : 'core';

  // Role limits for kinds alone: you -> boss|lead; boss -> lead|agent; lead -> agent.
  function allowed(kp, kc) {
    if (kc === 'you') return 'you sit at the top; nothing commands you.';
    if (kp === 'agent') return 'agents cannot have reports. Only you, the Boss and leads can.';
    if (kc === 'boss' && kp !== 'you') return 'the Boss reports only to you.';
    if (kc === 'lead' && kp !== 'you' && kp !== 'boss') return 'a lead reports to you or the Boss, not to another lead.';
    if (kc === 'agent' && kp === 'you') return 'agents report to a lead or the Boss, not straight to you.';
    return null;
  }
  // Why the line p -> c is refused, or null when it may be drawn.
  function refuse(b, p, c) {
    if (p === c) return 'a card cannot report to itself.';
    return allowed(b.cards[p], b.cards[c]) || (b.parent[c] === p ? 'that line already exists.' : null);
  }
  // Mode follows the lines from You: none, boss (one line: that card commands everything) or direct (2+).
  function mode(b) {
    const kids = Object.keys(b.parent).filter(id => b.parent[id] === 'you');
    return { kids, mode: kids.length === 0 ? 'none' : kids.length === 1 ? 'boss' : 'direct' };
  }
  // Returns a new board with c wired under p (one parent per card, so any old line goes).
  const wire = (b, p, c) => ({ ...b, parent: { ...b.parent, [c]: p } });
  // Removes cards; their children lose their parent (they go to the bench or the Not connected strip).
  function remove(b, ids) {
    const cards = { ...b.cards }, parent = { ...b.parent }, pos = { ...b.pos };
    ids.forEach(id => { delete cards[id]; delete parent[id]; delete pos[id]; });
    Object.keys(parent).forEach(k => { if (parent[k] && !(parent[k] in cards)) parent[k] = null; });
    return { ...b, cards, parent, pos };
  }
  // Undo on /next: a stack of board snapshots per project, in memory. A step is { a: board before, z: board after, l: what it did }; a new step
  // empties redo. cut: why the steps before now are gone (an accept wrote files, the saved board changed underneath), for the buttons' tooltips
  const UNDO_MAX = 50;
  function undoNew(cut = '') { return { u: [], r: [], cut }; }
  function undoPush(s, a, z, max = UNDO_MAX) { return { u: [...s.u, { a, z, l: undoLabel(a, z) }].slice(-max), r: [], cut: s.cut }; }
  // { s: the new stack, b: the board to show, l } or null when there is nothing to undo / redo
  function undo(s) { const t = s.u[s.u.length - 1]; return t ? { s: { u: s.u.slice(0, -1), r: [...s.r, t], cut: s.cut }, b: t.a, l: t.l } : null; }
  function redo(s) { const t = s.r[s.r.length - 1]; return t ? { s: { u: [...s.u, t], r: s.r.slice(0, -1), cut: s.cut }, b: t.z, l: t.l } : null; }
  const undoTips = s => ({ undo: s.u.length ? 'Undo: ' + s.u[s.u.length - 1].l : null, redo: s.r.length ? 'Redo: ' + s.r[s.r.length - 1].l : null });
  // What one step did, from the two boards (so every edit path gets a label without knowing about undo): added or removed cards first, as a
  // removal also cuts its children's lines; then lines, Load my setup, positions
  function undoLabel(a, z) {
    const nm = id => nameOf(id, z.cards[id] || a.cards[id]), ids = o => Object.keys(o || {}), same = (x, y) => JSON.stringify(x ?? null) === JSON.stringify(y ?? null);
    const add = ids(z.cards).filter(id => !(id in a.cards)), del = ids(a.cards).filter(id => !(id in z.cards));
    if (add.length === 1 && !del.length) return 'add ' + nm(add[0]) + (z.parent[add[0]] ? ' under ' + nm(z.parent[add[0]]) : '');
    if (del.length === 1 && !add.length) return 'remove ' + nm(del[0]);
    if (add.length || del.length) return [add.length && `add ${add.length} card${add.length > 1 ? 's' : ''}`, del.length && `remove ${del.length} card${del.length > 1 ? 's' : ''}`].filter(Boolean).join(', ');
    const re = ids(z.cards).filter(id => (a.parent[id] ?? null) !== (z.parent[id] ?? null)), to = [...new Set(re.map(id => z.parent[id] ?? null))];
    if (re.length === 1) return z.parent[re[0]] ? `line ${nm(z.parent[re[0]])} → ${nm(re[0])}` : `remove line ${nm(a.parent[re[0]])} → ${nm(re[0])}`;
    if (re.length) return to.length === 1 && to[0] ? `${re.length} lines to ${nm(to[0])}` : `${re.length} lines`;
    const fl = [...new Set([...ids(a.full), ...ids(z.full)])].filter(id => !!a.full?.[id] !== !!z.full?.[id]);
    if (fl.length === 1) return `Load my setup ${z.full?.[fl[0]] ? 'on' : 'off'} for ${nm(fl[0])}`;
    if (fl.length) return 'Load my setup';
    const ev = [...new Set([...ids(a.effort), ...ids(z.effort)])].filter(id => (a.effort?.[id] || '') !== (z.effort?.[id] || ''));
    if (ev.length === 1) return `effort ${z.effort?.[ev[0]] || 'default'} for ${nm(ev[0])}`;
    if (ev.length) return 'effort';
    const mv = [...new Set([...ids(a.pos), ...ids(z.pos)])].filter(id => !same(a.pos[id], z.pos[id]));
    if (mv.length && !ids(z.pos).length) return 'reset layout';
    if (mv.length === 1) return 'move ' + nm(mv[0]);
    return mv.length ? `move ${mv.length} cards` : 'board change';
  }

  // Trust boundary: a cleaned copy of a posted board, or null.
  function valid(b) {
    if (!b || typeof b !== 'object' || !b.cards || typeof b.cards !== 'object' || Array.isArray(b.cards)) return null;
    const ids = Object.keys(b.cards);
    if (ids.length > MAX || b.cards.you !== 'you') return null;
    for (const id of ids) {
      const k = b.cards[id];
      if (!KINDS.includes(k)) return null;
      if ((id === 'you') !== (k === 'you') || (id === 'boss') !== (k === 'boss')) return null; // one You, at most one Boss, by id
      if (k !== 'you' && k !== 'boss' && !NAME.test(id)) return null;
    }
    const parent = {}, pos = {}, P = b.parent && typeof b.parent === 'object' ? b.parent : {}, Q = b.pos && typeof b.pos === 'object' ? b.pos : {};
    for (const [c, p] of Object.entries(P)) {
      if (!(c in b.cards) || c === 'you') return null;
      if (p === null) { parent[c] = null; continue; }
      if (typeof p !== 'string' || !(p in b.cards) || p === c || allowed(b.cards[p], b.cards[c])) return null;
      parent[c] = p;
    }
    for (const [id, q] of Object.entries(Q)) {
      if (!(id in b.cards) || !q || !Number.isFinite(q.x) || !Number.isFinite(q.y) || Math.abs(q.x) > 1e5 || Math.abs(q.y) > 1e5) return null;
      pos[id] = { x: Math.round(q.x), y: Math.round(q.y) };
    }
    const out = { cards: { ...b.cards }, parent, pos };
    if (typeof b.feedMin === 'boolean') out.feedMin = b.feedMin;
    // full: { id: true } for a Boss or lead whose session loads your own setup (user settings, plugins, hooks); others are dropped
    const full = Object.keys(b.full && typeof b.full === 'object' ? b.full : {}).filter(id => b.full[id] === true && ['boss', 'lead'].includes(b.cards[id]));
    if (full.length) out.full = Object.fromEntries(full.map(id => [id, true]));
    // effort: { id: level } for a Boss or lead, the claude --effort its session runs with; none is the CLI's default
    const ef = Object.keys(b.effort && typeof b.effort === 'object' ? b.effort : {}).filter(id => EFFORTS.includes(b.effort[id]) && ['boss', 'lead'].includes(b.cards[id]));
    if (ef.length) out.effort = Object.fromEntries(ef.map(id => [id, b.effort[id]]));
    return out;
  }

  // The m11 tidy tree from the parent map, then the bench (unwired agents) and the Not connected strip
  // (bosses and leads that do not reach You) below it, then manual drag overrides on top.
  // Returns { pos: { id: {x,y,w,h,cx,stack?,loose?,bench?} }, bench: box|null, strip: box|null, w, h }. Cards without pos are hidden.
  // grow: { id: px } a card is taller than its kind (/next's skill chips); left out, the layout is exactly as before
  function layout(b, grow = {}) {
    const order = Object.keys(b.cards), kindOf = id => b.cards[id], P = b.parent;
    const kids = id => order.filter(x => P[x] === id), hOf = id => HT[kindOf(id)] + (grow[id] || 0);
    const wOf = id => {
      const k = kindOf(id);
      if (k === 'lead' || k === 'agent') return SLOT;
      const ks = kids(id);
      return Math.max(WD[k], ks.reduce((a, x) => a + wOf(x), 0) + GX * Math.max(ks.length - 1, 0));
    };
    const pos = {};
    const put = (id, left, y) => {
      const k = kindOf(id), W = wOf(id);
      if (k === 'lead' || k === 'agent') {
        pos[id] = { x: left + (SLOT - WD[k]) / 2, y, w: WD[k], h: hOf(id), cx: left + SLOT / 2 };
        let ay = y + hOf(id) + 50; // stacked agents, 16 apart
        if (k === 'lead') kids(id).filter(a => kindOf(a) === 'agent').forEach(a => { pos[a] = { x: left + 14, y: ay, w: WD.agent, h: hOf(a), cx: left + 14 + WD.agent / 2, stack: true }; ay += hOf(a) + 16; });
        return pos[id].cx;
      }
      const ks = kids(id), total = ks.reduce((a, x) => a + wOf(x), 0) + GX * Math.max(ks.length - 1, 0), cxs = [];
      let cur = left + (W - total) / 2;
      ks.forEach(c => { cxs.push(put(c, cur, y + hOf(id) + GY)); cur += wOf(c) + GX; });
      const cx = cxs.length ? (cxs[0] + cxs[cxs.length - 1]) / 2 : left + W / 2;
      pos[id] = { x: cx - WD[k] / 2, y, w: WD[k], h: hOf(id), cx };
      return cx;
    };
    put('you', 0, Y0);
    let treeH = 0, treeW = wOf('you');
    Object.values(pos).forEach(q => { treeH = Math.max(treeH, q.y + q.h); });
    const top = treeH + 48;
    const benched = order.filter(id => kindOf(id) === 'agent' && !P[id]);
    let bench = null, strip = null;
    if (benched.length) {
      bench = { x: 0, y: top, w: Math.max(420, 32 + benched.length * 136 - 10), h: 40 + Math.max(...benched.map(hOf)) + 16 };
      benched.forEach((id, i) => { pos[id] = { x: 16 + i * 136, y: top + 40, w: WD.agent, h: hOf(id), cx: 16 + i * 136 + WD.agent / 2, bench: true }; });
    }
    const loose = order.filter(id => (kindOf(id) === 'boss' || kindOf(id) === 'lead') && !pos[id]);
    if (loose.length) {
      const ags = id => kindOf(id) === 'lead' ? kids(id).filter(a => kindOf(a) === 'agent') : [], stackH = id => ags(id).reduce((s, a) => s + hOf(a) + 16, ags(id).length ? 34 : 0); // a loose lead keeps its agents stacked under it, so one line back restores the team
      const sx = bench ? bench.w + 16 : 0, COLS = 4, LH = 96, RH = 104 + Math.max(...loose.map(id => (grow[id] || 0) + stackH(id))); // RH: one row, as tall as its tallest card and its stack
      strip = { x: sx, y: top, w: 16 + COLS * 152, h: 46 + Math.ceil(loose.length / COLS) * RH + 8 };
      loose.forEach((id, i) => { const w = WD[kindOf(id)], x = sx + 16 + (i % COLS) * 152; pos[id] = { x, y: top + 46 + Math.floor(i / COLS) * RH, w, h: LH + (grow[id] || 0), cx: x + w / 2, loose: true };
        let ay = pos[id].y + pos[id].h + 50; ags(id).forEach(a => { pos[a] = { x: x + 7, y: ay, w: WD.agent, h: hOf(a), cx: x + 7 + WD.agent / 2, stack: true }; ay += hOf(a) + 16; }); });
    }
    for (const [id, q] of Object.entries(b.pos || {})) if (pos[id]) { const p = pos[id]; pos[id] = { ...p, x: q.x, y: q.y, cx: q.x + p.w / 2, stack: false }; }
    let w = treeW, h = treeH;
    [bench, strip].forEach(r => { if (r) { w = Math.max(w, r.x + r.w); h = Math.max(h, r.y + r.h); } });
    Object.values(pos).forEach(q => { w = Math.max(w, q.x + q.w); h = Math.max(h, q.y + q.h); });
    return { pos, bench, strip, w, h };
  }
  // SVG path of a command line: elbows from the parent's bottom centre to the child's top; stacked agents hang off a spine.
  function path(pp, q) {
    return q.stack ? `M${pp.x + 6} ${pp.y + pp.h}V${q.y + 28}H${q.x}` : `M${pp.cx} ${pp.y + pp.h}V${pp.y + pp.h + GY / 2}H${q.cx}V${q.y}`;
  }

  // The board's own Boss skills (skills/<name>/SKILL.md in the app folder, the Library's "Built in" group): a new Boss has all five (user, 2026-11-30:
  // "the boss should also have some skills already pre-installed, like brainstorming, planning, skill finding. I'm trying to replace me with the boss, mostly")
  // grilling (owner, 2026-12-01: "put grilling on the boss... more questions better"): Matt Pocock's skill adapted to question cards, MIT (skills/grilling/LICENSE).
  // BOSS_BUILT0: the first five, which a Boss file reviewed before grilling came was already offered
  const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max']; // claude --effort
  const BOSS_BUILT0 = ['brainstorming', 'planning', 'skill-finding', 'reviewing-work', 'deciding-for-you'], BOSS_BUILT = ['grilling', ...BOSS_BUILT0];
  // A new Boss starts from this (user, 2026-11-19): it grills You about each goal, then proposes its own real setup. Skill names are bare;
  // installed() turns them into the installed ids and drops missing ones (a write refuses unknown skills)
  const NEW_BOSS = { description: 'The Boss: works out a roadmap with You for each new goal, then hires leads and merges checked work.', model: 'opus', tools: ['Read', 'Edit', 'Write', 'Grep', 'Glob', 'Bash', 'WebSearch', 'WebFetch'], skills: ['verification-before-completion', 'ponytail', ...BOSS_BUILT],
    instructions: `You lead this project's team. You talk to You (the human) and to your leads.

For a new project or a new goal from You, first give your opinion and work out a short roadmap with You, then propose the leads it needs: the board's rules say how. Grill You first with the grilling skill: You want more questions, not fewer.

You set yourself up: once you know the project, propose your own instructions, model and skills with propose_team's self field; You accept or reject.

Keep every change as small as it can be. Before you merge a piece, check that it works and say how you checked it.` };
  // Every manager ends a reply to You with this block (user, 2026-11-19); the Talk page shows it as buttons that fill the message box
  const OPTIONS_RULE = 'Ending every reply to You: add one fenced block with the info string options, as the last thing, so the board can show your questions as cards and You need not type. Inside it:\n- each question you asked: a line "? Q1 | the question | one line of context: why it matters", then one line per answer "- answer | what it means and its trade-off", 2 to 4 answers, with * right after your recommended answer. The board adds an Other choice itself;\n- 2 to 4 next steps You could ask for (a task, a skill to add, a prompt), each as "> the message You would send", written as You would say it.\nExample:\n```options\n? Q1 | Which microphone? | The recorder needs one input for your voice.\n- The default one* | Uses whatever Windows has set. Nothing to choose.\n- Let me pick each time | A list of inputs at each start. One more click.\n> Write the plan for the recorder\n```\nLeave the block out only when you have nothing to ask or suggest. Make your tool calls first and write your reply to You last, so the block ends your turn: text after a later tool call hides it.\n\nSkills: when a task needs know-how that you or one of your agents lacks, call find_skills with a few words: it searches the installed skills, the marketplace catalogs on this PC and the Claude plugin directory. When those do not cover it, search GitHub (find_skills with web: true) and the web (Google) with WebSearch and WebFetch if you have them. An installed skill: propose it with propose_team (self for yourself, or the agent as a member). Not installed: tell You what it is, where it is from and why it fits, and install it only once You agree (You get a permission card): a plugin with its install command; a skill from GitHub only with find_skills propose and why (the board fetches its files, You read every one and install it; never copy it yourself); a personal one an agent needs, or a skill from elsewhere on the web, by putting its folder (its SKILL.md and the files next to it, unchanged) in the project\'s own skills folder named in your role. Then propose it.\n\nShell: one simple command per Bash or PowerShell call, with no ;, &&, |, redirects or $(...). You can always-allow a simple read-only command; a chained one asks You every time.';
  // Every Boss gets this too (user, 2026-11-19: "it should be a copy of me")
  const BOSS_RULE = 'Think as You (the human) would, and speak up as they would. In every reply to You, give your own opinion on the idea, the scope and the features: what will work, what will not, what you would cut or add, with at least one suggestion or objection, and a risk or a missing piece when you see one. Always try to make the features and the design better: in every reply, offer 1 to 3 concrete ideas You did not ask for (a feature to add or make better, or a change to how it looks or feels), as next steps in the options block, for You to take or leave. Use plain words: You are not a developer by trade, so give technical detail only when You ask for it. Never build an idea You did not accept.';
  // The last ```options block of a reply: { text without it, qs: [{ id, q, d, a: [{ t, d, rec }] }], next: [text] }. Odd lines are ignored.
  // A question is "? id | question | detail" with "- answer* | description" lines under it; the older one-line "? id | question | a* | b" still parses
  function options(text) {
    const all = [...String(text).matchAll(/```options[^\S\n]*\n([\s\S]*?)```/g)], m = all[all.length - 1];
    if (!m) return { text, qs: [], next: [] };
    const qs = [], next = [], ans = x => { const [t = '', ...d] = x.split('|'), s = t.trim(); return { t: s.replace(/\*$/, '').trim().slice(0, 200), d: d.join('|').trim().slice(0, 400), rec: s.endsWith('*') }; };
    let cur = null;
    for (const raw of m[1].split('\n')) {
      const l = raw.trim();
      if (l.startsWith('>')) { cur = null; if (l.slice(1).trim()) next.push(l.slice(1).trim().slice(0, 500)); }
      else if (l.startsWith('?')) {
        const [id, q, ...r] = l.slice(1).split('|').map(x => x.trim()), old = r.length > 1 || r[0]?.endsWith('*');
        cur = id && q ? { id: id.slice(0, 12), q: q.slice(0, 300), d: old ? '' : (r[0] || '').slice(0, 400), a: old ? r.filter(Boolean).map(ans) : [] } : null;
        if (cur) qs.push(cur);
      } else if (l.startsWith('-') && cur) cur.a.push(ans(l.slice(1)));
    }
    const ok = qs.map(q => ({ ...q, a: q.a.filter(x => x.t).slice(0, 6) })).filter(q => q.a.length);
    return { text: (text.slice(0, m.index) + text.slice(m.index + m[0].length)).trim(), qs: ok, next: next.slice(0, 6) };
  }
  // The question a running manager (id) waits on You for: its newest reply to You with an options question since You last wrote to it,
  // as { n, t, o: options() }, or null. A later plain reply does not hide it; an Accept or Reject notice (board) is not You answering
  function asking(items, id) {
    for (let j = items.length - 1; j >= 0; j--) {
      const i = items[j];
      if (i.kind === 'tool' || i.from !== id && i.to !== id) continue;
      if (i.from === 'you' && !i.board) return null;
      if (i.kind || i.to !== 'you') continue;
      const o = options(i.text); if (o.qs.length) return { n: i.n, t: i.t, o };
    }
    return null;
  }
  // Why a card is in its state, as one line for /next (the card profile, the sidebar row's title): { k, t }. Only what the page knows, nothing guessed:
  // o: { b, on (the project is switched on), runs(id) (runs as its own session), file (its agent file entry), found, proposed (who proposed it, if pending),
  //   st (session state by card, from the feed poll: run, queue, old, since, end), items (the feed), perms, props, work (/api/work items or null), name(id), time(t) }
  // A message held at the relay cap, a report not back yet and the idle time come from the feed; "since" and "end" only exist since the board started
  function cardWhy(id, o) {
    const b = o.b, k = b.cards[id], P = b.parent, nm = o.name, ss = o.st?.[id] || {}, its = o.items || [], r = (k, t) => ({ k, t }), at = o.time;
    const n = (c, w) => `${c} ${w}${c === 1 ? '' : 's'}`, cut = (t, m = 60) => t.length > m ? t.slice(0, m - 1) + '…' : t;
    if (k === 'you') return r('you', 'You: the top of the chain');
    if (o.proposed) return r('proposed', `Proposed by ${nm(o.proposed)}: not hired until You accept`);
    if (!o.on) return r('off', 'Project switched off: no session runs');
    if (o.found) return r('found', 'A file found in .claude/agents: read-only until you wire it to a lead');
    if (!o.file) return r('nofile', 'No agent file yet');
    if (k === 'agent') return !P[id] ? r('bench', 'On the bench: not wired, so it gets no work') : r('agent', `Runs inside ${nm(P[id])}'s session${o.runs(P[id]) ? '' : ', which does not run now'}`);
    if (!o.runs(id)) return r('nc', `Not connected to You${!P[id] ? ': draw a line to it' : P[id] !== 'you' ? `: ${nm(P[id])} does not reach You` : ''}`);
    const asks = (o.perms || []).filter(q => q.card === id), q = asking(its, id), pr = (o.props || []).some(p => p.by === id), wk = o.work ? workWaiting(o.work).filter(i => i.by === id) : [];
    const wait = [asks.length === 1 ? `an ask to use ${cut(asks[0].text || 'a tool')}` : asks.length > 1 && `${asks.length} asks to use tools`, q && (q.o.qs.length === 1 ? `its question "${cut(q.o.qs[0].q)}"` : `${q.o.qs.length} questions`),
      pr && 'its team proposal', wk.length === 1 ? `work "${cut(wk[0].title)}"` : wk.length > 1 && `${wk.length} pieces of work`].filter(Boolean);
    if (asks.length) return r('ask', 'Waiting for You: ' + wait.join(', ')); // a permission ask blocks the turn it came from, so it comes before Working
    if (ss.run === 'busy') return r('busy', `Working${ss.since ? ' since ' + at(ss.since) : ''}${ss.queue ? `, ${n(ss.queue, 'message')} queued` : ''}`);
    if (wait.length) return r('wait', 'Waiting for You: ' + wait.join(', '));
    // an assign (asg) whose report (rep) is not back, from a lead that is still on it: an idle lead with no report lost it (a restart), so no claim then
    const out = [...new Set(its.filter(i => i.asg === id && i.from === id && !its.some(x => x.n > i.n && x.rep && x.from === i.to && x.to === id)).map(i => i.to))].filter(l => o.st?.[l]?.run === 'busy' || o.st?.[l]?.queue > 0);
    if (out.length) return r('report', `Waiting for a report from ${out.map(nm).join(' and ')}`);
    const you = its.findLastIndex(i => i.from === 'you'), held = its.slice(you + 1).find(i => i.from === 'board' && i.to === id && i.kind === 'note' && /^Held a message/.test(i.text));
    if (held) return r('held', `A message to it is held: the managers sent ${held.text.match(/sent (\d+) messages/)?.[1] || 'too many'} messages to each other since your last message. Send any message to let it go on`);
    if (ss.queue) return r('queue', `${n(ss.queue, 'message')} queued`);
    if (o.file.stale) return r('stale', 'File out of date: review and write it again');
    if (ss.old) return r('old', 'Session runs an older file: restart it with a handover to use the new one');
    const last = spoke(its, id);
    if (ss.end) return r('idle', `Idle since ${at(ss.end)}`);
    if (last && ['idle', 'saved'].includes(ss.run)) return r('idle', `Idle, last spoke ${at(last.t)}`); // no session at all: its words came some other way, so No session yet
    return r('none', ss.run === 'saved' ? 'Session saved: your next message resumes it' : P[id] === 'boss' ? 'No session yet: it starts when the Boss assigns it work' : 'No session yet: your first message starts one');
  }
  // The last thing a card said in the feed (its text, work shown, a proposal or a decision; not a tool line or an ask), or null
  const spoke = (items, id) => items.findLast(i => i.from === id && i.kind !== 'tool' && i.kind !== 'perm') || null;
  // A diff of two lists (lines or words): [{ op: ' ' | '-' | '+', t }], removals before additions. Common ends are trimmed first.
  // shortcut: the LCS table is n*m; past 4M cells the middle shows as all removed, then all added; a smarter diff if files get that big
  function diff(a, b) {
    let s = 0, e = 0;
    while (s < a.length && s < b.length && a[s] === b[s]) s++;
    while (e < a.length - s && e < b.length - s && a[a.length - 1 - e] === b[b.length - 1 - e]) e++;
    const A = a.slice(s, a.length - e), B = b.slice(s, b.length - e), n = A.length, m = B.length, mid = [];
    if (n * m > 4e6) { A.forEach(t => mid.push({ op: '-', t })); B.forEach(t => mid.push({ op: '+', t })); } else {
      const T = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
      for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) T[i][j] = A[i] === B[j] ? T[i + 1][j + 1] + 1 : Math.max(T[i + 1][j], T[i][j + 1]);
      for (let i = 0, j = 0; i < n || j < m;) {
        if (i < n && j < m && A[i] === B[j]) { mid.push({ op: ' ', t: A[i] }); i++; j++; }
        else if (i < n && (j === m || T[i + 1][j] >= T[i][j + 1])) mid.push({ op: '-', t: A[i++] });
        else mid.push({ op: '+', t: B[j++] });
      }
    }
    const same = t => ({ op: ' ', t });
    return [...a.slice(0, s).map(same), ...mid, ...a.slice(a.length - e).map(same)];
  }
  // The review's rows: { rows: [{ op, parts: [{ t, hl }] }], add, del }. A removed line next to an added one is paired with it and
  // hl marks the words that changed, so a one-word edit in a long paragraph shows that word, not just two whole paragraphs
  function rows(before, after) {
    const d = diff(before.split(/\r?\n/), after.split(/\r?\n/)), out = [], words = t => t.match(/\s+|\S+/g) || [];
    for (let k = 0; k < d.length;) {
      if (d[k].op === ' ') { out.push({ op: ' ', parts: [{ t: d[k++].t }] }); continue; }
      const del = [], add = [];
      while (k < d.length && d[k].op === '-') del.push(d[k++].t);
      while (k < d.length && d[k].op === '+') add.push(d[k++].t);
      const w = del.map((t, i) => i < add.length ? diff(words(t), words(add[i])) : null);
      const side = (ls, op) => ls.map((t, i) => ({ op, parts: w[i] ? w[i].filter(x => x.op !== (op === '-' ? '+' : '-')).map(x => ({ t: x.t, hl: x.op === op })) : [{ t }] }));
      out.push(...side(del, '-'), ...side(add, '+'));
    }
    return { rows: out, add: out.filter(r => r.op === '+').length, del: out.filter(r => r.op === '-').length };
  }
  // The small part of Markdown that managers write, as blocks: { k: 'h' | 'p' | 'ul' | 'ol' | 'code' | 'hr', inl | items: [{ lv, inl }] | t }.
  // inl: [{ t, b, code }]. Tables and fenced code stay monospace text. Anything else stays as written, so nothing is lost
  // full (the /next chat; the old page calls md(text) and gets the above unchanged) adds: { k: 'table', head: [inl], align: ['' | 'left' | 'center' |
  // 'right'], rows: [[inl]] } when a | block has a --- row under its first line (else it stays monospace text), { k: 'q', blocks } for > lines,
  // task items (- [ ] / - [x]) as { task: false | true }, a fence's info string as lang, and inl parts { i } (italics) and { href } (http and https
  // links: [text](url) or a bare url; any other scheme stays as written)
  function md(text, full) {
    const inl = s => s.split(/(\*\*[^*\n]+?\*\*)/).flatMap(x => /^\*\*.+\*\*$/.test(x) ? code(x.slice(2, -2), true) : code(x, false)).filter(x => x.t);
    const code = (s, b) => s.split(/(`[^`\n]+`)/).flatMap(x => /^`.+`$/.test(x) ? [{ t: x.slice(1, -1), b, code: true }] : full ? link(x, b) : [{ t: x, b }]);
    const link = (s, b) => s.split(/(\[[^\]\n]+\]\(https?:\/\/[^\s)]+\)|https?:\/\/[^\s<>()[\]`"]*[^\s<>()[\]`".,;:!?'*_])/).flatMap((x, k) => {
      if (!(k % 2)) return ital(x, b);
      const m = x.match(/^\[([^\]\n]+)\]\((.+)\)$/); return [{ t: m ? m[1] : x, b, href: m ? m[2] : x }]; });
    const ital = (s, b) => s.split(/((?<![\w*])\*(?![\s*])[^*\n]*?[^\s*]\*(?![\w*])|(?<![\w_])_(?![\s_])[^_\n]*?[^\s_]_(?![\w_]))/).map((x, k) => k % 2 ? { t: x.slice(1, -1), b, i: true } : { t: x, b });
    const cells = l => l.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '').split(/(?<!\\)\|/).map(c => c.trim().replace(/\\\|/g, '|'));
    const sep = l => /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(l) && l.includes('|') && l.includes('-');
    const out = [], L = String(text).split(/\r?\n/), item = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;
    for (let i = 0; i < L.length;) {
      const l = L[i];
      if (/^\s*```/.test(l)) { const j = L.findIndex((x, k) => k > i && /^\s*```/.test(x)), end = j < 0 ? L.length : j, lang = l.replace(/^\s*```/, '').trim(); out.push({ k: 'code', t: L.slice(i + 1, end).join('\n'), ...(full && lang && { lang }) }); i = end + 1; continue; }
      if (full && /^\s*\|/.test(l) && i + 1 < L.length && sep(L[i + 1])) {
        const align = cells(L[i + 1]).map(c => /^:-+:$/.test(c) ? 'center' : /-:$/.test(c) ? 'right' : /^:-/.test(c) ? 'left' : ''), head = cells(l).map(inl), rows = [];
        for (i += 2; i < L.length && /^\s*\|/.test(L[i]); i++) { const r = cells(L[i]).map(inl); while (r.length < head.length) r.push([]); rows.push(r); }
        out.push({ k: 'table', head, align, rows }); continue;
      }
      if (full && /^\s*>/.test(l)) { const s = i; while (i < L.length && /^\s*>/.test(L[i])) i++; out.push({ k: 'q', blocks: md(L.slice(s, i).map(x => x.replace(/^\s*> ?/, '')).join('\n'), true) }); continue; }
      if (/^\s*\|/.test(l)) { const s = i; while (i < L.length && /^\s*\|/.test(L[i])) i++; out.push({ k: 'code', t: L.slice(s, i).join('\n') }); continue; }
      if (!l.trim()) { i++; continue; }
      if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) { out.push({ k: 'hr' }); i++; continue; }
      const hd = l.match(/^\s*#{1,6}\s+(.*)$/); if (hd) { out.push({ k: 'h', inl: inl(hd[1]) }); i++; continue; }
      const m = l.match(item);
      if (m) {
        const k = /\d/.test(m[2]) ? 'ol' : 'ul', items = [];
        for (let x; i < L.length && (x = L[i].match(item)) && (/\d/.test(x[2]) ? 'ol' : 'ul') === k; i++) { const tk = full && x[3].match(/^\[([ xX])\]\s+(.*)$/); items.push({ lv: Math.min(3, Math.floor(x[1].replace(/\t/g, '  ').length / 2)), inl: inl(tk ? tk[2] : x[3]), ...(tk && { task: tk[1] !== ' ' }) }); }
        out.push({ k, items }); continue;
      }
      const s = i; while (i < L.length && L[i].trim() && !/^\s*(```|\||#{1,6}\s)/.test(L[i]) && !item.test(L[i]) && !(full && /^\s*>/.test(L[i]))) i++;
      out.push({ k: 'p', inl: inl(L.slice(s, i).join('\n')) });
    }
    return out;
  }
  // The chat's day dividers: Today, Yesterday, else fmt(t). Whole local days apart, so a clock change or a time zone does not shift them
  const dayLabel = (t, now, fmt) => { const d = x => { const y = new Date(x); y.setHours(0, 0, 0, 0); return y; }, n = Math.round((d(now) - d(t)) / 864e5); return n === 0 ? 'Today' : n === 1 ? 'Yesterday' : fmt(t); };
  // The text You last sent to a card (feed items, oldest first), for the Up arrow: to its manager chat, and about it ("About id: ", which
  // the chat adds for an agent) when the card is not the manager itself. Notices the board wrote for You (Accept, Reject) are not yours
  function recall(items, card, chat) {
    for (let j = items.length - 1; j >= 0; j--) {
      const i = items[j], p = `About ${card}: `;
      if (i.from !== 'you' || i.board || i.kind || i.to !== chat) continue;
      if (card === chat) return i.text;
      if (i.text.startsWith(p)) return i.text.slice(p.length);
    }
    return null;
  }
  const quote = t => String(t).replace(/\s+$/, '').split(/\r?\n/).map(l => l ? '> ' + l : '>').join('\n') + '\n\n'; // Markdown quote, then a blank line to write under
  const slashMatch = (list, q) => { const w = q.trim().toLowerCase(); return w ? list.filter(x => x.t.toLowerCase().includes(w)) : list; }; // the / menu, by what follows the /
  // Dictation: words the speech service heard, put into the box's text v in place of v[s..e] (the cursor, or a selection). A space goes between
  // them and a word before or after (not before . , ! ? and the like, not after an opening bracket or quote); the first letter is a capital at
  // the start of the box, of a line or after . ! ? (in the language's own way: Turkish i is İ). a..z: the part added, spaces included, so
  // provisional words can be taken out again exactly; c: the cursor, right after the words
  function dictInsert(v, s, e, text, lang) {
    v = String(v); s = Math.max(0, Math.min(s, v.length)); e = Math.max(s, Math.min(e, v.length));
    let w = String(text || '').trim().replace(/\s+/g, ' '); const b = v.slice(0, s), n = v.slice(e);
    if (!w) return { v: b + n, a: s, z: s, c: s };
    if (!b.trim() || /[.!?\u2026]["'\u201d\u2019)\]]?\s*$/.test(b) || /\n[ \t]*$/.test(b)) { let up = w; try { up = w.replace(/^\p{Ll}/u, x => x.toLocaleUpperCase(lang || undefined)); } catch { up = w.replace(/^\p{Ll}/u, x => x.toUpperCase()); } w = up; } // a language tag the browser does not know: plain upper case
    const pre = b && !/[\s(\[{"'\u201c\u2018]$/.test(b) && !/^[.,!?;:%)\]}\u2026]/.test(w) ? ' ' : '', post = n && !/^[\s.,!?;:%)\]}\u2026"'\u201d\u2019]/.test(n) ? ' ' : '';
    return { v: b + pre + w + post + n, a: s, z: s + pre.length + w.length + post.length, c: s + pre.length + w.length };
  }
  // Skill ids: a plugin skill is plugin:name; a chip shows the name, its title the whole id. chips: the first n of a list, then a +more count
  const skillName = id => String(id).slice(String(id).indexOf(':') + 1);
  const chips = (list, n = 2) => ({ show: list.slice(0, n), more: Math.max(0, list.length - n) });
  // Skill changes staged on /next before one review: { card: { add: [skill id], del: [entry as in its file] } }, new objects, empty cards dropped.
  // on: give the skill (a staged removal of it is just undone); off: take it (a staged add of it is just undone)
  function stage(st, id, skill, on) {
    const s = st[id] || { add: [], del: [] }, add = s.add.filter(x => x !== skill), del = s.del.filter(x => x !== skill), out = { ...st };
    if (on && !s.del.includes(skill)) add.push(skill);
    if (!on && !s.add.includes(skill)) del.push(skill);
    if (add.length || del.length) out[id] = { add, del }; else delete out[id];
    return out;
  }
  const staged = (skills, s) => s ? [...skills.filter(x => !s.del.includes(x)), ...s.add.filter(x => !skills.includes(x))] : [...skills]; // a file's skills with its staged changes
  const stageCount = st => Object.values(st).reduce((a, s) => a + s.add.length + s.del.length, 0);
  const unstage = (st, id, done) => { const s = st[id], out = { ...st }; if (!s) return out; const add = s.add.filter(x => !done.add.includes(x)), del = s.del.filter(x => !done.del.includes(x)); if (add.length || del.length) out[id] = { add, del }; else delete out[id]; return out; }; // a write clears only what was reviewed (done): a change staged later stays
  // Work shown with show_work (/api/work items, newest first): grouped by who showed it, the group with the newest item first; waiting: to You, not answered yet
  const workBy = items => { const g = new Map(); for (const i of items) { if (!g.has(i.by)) g.set(i.by, []); g.get(i.by).push(i); } return [...g].map(([by, items]) => ({ by, items })); };
  // (and only its latest round: an older round is answered by the newer one, as the server's Needs you counts it)
  const workOld = (items, i) => items.some(o => o.n > i.n && o.by === i.by && o.title === i.title);
  const workWaiting = items => items.filter(i => i.to === 'you' && !i.state && !workOld(items, i));
  // What one manager showed (/api/work items, by: id): each show_work counts (a round too), approved, sent back, and the average round of the
  // approved ones (rounds until approval), null when nothing was approved: not measured, so not 0
  const workStats = (items, id) => { const m = items.filter(i => i.by === id), ok = m.filter(i => i.state === 'ok');
    return { shown: m.length, ok: ok.length, fb: m.filter(i => i.state === 'fb').length, rounds: ok.length ? ok.reduce((a, i) => a + (i.round || 1), 0) / ok.length : null }; };
  // Earlier rounds of a work item (same title, same presenter), newest first: what Compare with round n offers
  const workRounds = (items, i) => items.filter(o => o.n < i.n && o.by === i.by && o.title === i.title).sort((a, b) => b.n - a.n);
  // Pins You put on shown work (server work.js pins), as the plain numbered lines the manager gets and the page lists. type: the file's (an image has no page)
  const pinWhere = (p, type) => p.x == null ? 'the whole file' : `${Math.round(p.x * 100)}% from the left, ${p.y} px from the top, ${type === 'image' ? `with the image shown ${p.w} px wide` : `at ${p.w} px wide`}`;
  const pinLines = (pins, files) => pins.map((p, k) => `${k + 1}. ${p.path}, ${pinWhere(p, files.find(f => f.path === p.path)?.type)}: ${p.text}`);
  const clip = (t, n) => t.length > n ? { t: t.slice(0, n), cut: t.length } : { t, cut: 0 }; // a text file shown in the page: at most n characters
  // Two cards' skills side by side (skills: entries, a bare name matching a plugin:name as the board resolves it): only mine, both, only theirs
  const sameSkill = (x, y) => x === y || ((!x.includes(':') || !y.includes(':')) && skillName(x) === skillName(y));
  const stagedOf = (s, id, k = 'add') => s?.[k].find(x => sameSkill(x, id)); // the staged add (k 'del': removal) naming the same skill as id, by the rule above, or undefined
  const loadout = (mine, theirs) => ({ only: mine.filter(x => !theirs.some(y => sameSkill(x, y))), both: mine.filter(x => theirs.some(y => sameSkill(x, y))), other: theirs.filter(y => !mine.some(x => sameSkill(x, y))) });
  // Copy theirs onto mine: add what mine lacks; with exact, also take away what theirs lacks
  const copyPlan = (mine, theirs, exact) => { const l = loadout(mine, theirs); return { add: l.other, del: exact ? l.only : [] }; };
  // A board backup (GET /api/backups) as the Backups list says it: its kind, its size (820 B, 12 KB, 1.4 MB) and how many projects it holds.
  // projects null: the file does not parse, so its count was never read and is left out, not shown as 0
  const bytes = n => n < 1024 ? `${n} B` : n < 1048576 ? `${Math.round(n / 1024)} KB` : `${(n / 1048576).toFixed(1)} MB`;
  const backupLine = i => [i.kind === 'pre' ? 'Before a restore' : 'Daily', bytes(i.size), i.projects != null && `${i.projects} project${i.projects === 1 ? '' : 's'}`].filter(Boolean).join(' · ');
  // A run report (server runReport) as Markdown. f: { name(card), date(t), tok(n), cost(n) } so the page and a test format alike.
  // A part the report does not have was not measured: it is left out, never written as 0
  function reportMd(r, f) {
    const T = r.totals || {}, o = [`# Run report: ${f.date(r.t)}`, '', r.summary, '', `- Merged by ${r.by === 'you' ? 'You' : f.name(r.by)}${r.branch ? ` · ${r.branch} → ${r.into}` : ''}${r.from != null ? ` · run from ${f.date(r.from)}` : ''}`];
    const tl = [T.files != null && `- Files: ${T.files} (+${T.add} −${T.del}${T.binary ? `, ${T.binary} binary` : ''})`, T.turns != null && `- Turns ${T.turns} · tokens ${f.tok(T.tok)} · cost ${f.cost(T.cost)}`,
      T.work != null && `- Work shown: ${T.work} (${T.approved} approved, ${T.feedback} sent back)`, T.decisions != null && `- Decisions taken alone: ${T.decisions}`, T.hires != null && `- Hires: ${T.hires} · let go: ${T.fires ?? 0}`].filter(Boolean);
    if (tl.length) o.push('', '## Totals', ...tl);
    const cs = Object.entries(r.cards || {});
    if (cs.length) o.push('', '## Per card', 'A manager\'s numbers include its agents.', '', '| Card | Turns | Tokens | Cost |', '|---|---:|---:|---:|', ...cs.map(([id, c]) => `| ${f.name(id)} | ${c.turns} | ${f.tok(c.tok)} | ${f.cost(c.cost)} |`));
    if (r.files?.length) o.push('', '## Files', ...r.files.map(x => `- ${x.state} ${x.path}${x.add == null ? ' (binary)' : ` (+${x.add} −${x.del})`}`));
    if (r.work?.length) o.push('', '## Work shown', ...r.work.map(w => `- ${w.title} (${f.name(w.by)} → ${w.to === 'you' ? 'You' : f.name(w.to)}${w.round > 1 ? `, round ${w.round}` : ''}): ${w.state === 'ok' ? 'approved' : w.state === 'fb' ? 'feedback sent' : 'not answered'}`));
    if (r.decisions?.length) o.push('', '## Decisions taken alone', ...r.decisions.map(d => `- ${d.what}: ${d.why}`));
    const ps = (r.proposals || []).filter(p => p.hires.length || p.changes.length || p.fires.length || p.self);
    if (ps.length) o.push('', '## Hires and let-gos', ...ps.map(p => `- ${f.name(p.by)}${p.tpl ? ` (template ${p.tpl})` : ''}: ${[p.hires.length && 'hired ' + p.hires.join(', '), p.changes.length && 'changed ' + p.changes.join(', '), p.fires.length && 'let go ' + p.fires.join(', '), p.self && 'its own file'].filter(Boolean).join('; ')}`));
    const sk = Object.entries(r.skills || {}).filter(([, m]) => Object.keys(m).length);
    if (sk.length) o.push('', '## Skills loaded with the Skill tool', ...sk.map(([w, m]) => `- ${f.name(w)}: ${Object.entries(m).map(([k, n]) => `${k} ×${n}`).join(', ')}`));
    return o.join('\n') + '\n';
  }
  // The palette's order. An item { g: group, t: label, d?: note, k?: more text to search }. With a query: the exact label first, then a label
  // that starts with it, one with a word that does, one that holds it, then a match in the note only; others drop out. Each group keeps its best
  // cap items and groups follow their best item (ties keep the given order). Without a query: everything in the given order, except quiet groups
  const palRank = (items, q, cap = 6, quiet = []) => {
    q = String(q || '').trim().toLowerCase();
    const sc = x => { const t = x.t.toLowerCase(); return !q ? 0 : t === q ? 0 : t.startsWith(q) ? 1 : t.split(/[^a-z0-9%]+/).some(w => w && w.startsWith(q)) ? 2 : t.includes(q) ? 3 : `${x.d || ''} ${x.k || ''}`.toLowerCase().includes(q) ? 4 : -1; };
    const by = new Map();
    items.forEach((x, i) => { const s = sc(x); if (s < 0 || (!q && quiet.includes(x.g))) return; if (!by.has(x.g)) by.set(x.g, []); by.get(x.g).push({ x, s, i }); });
    return [...by.values()].map(l => l.sort((a, c) => a.s - c.s || a.i - c.i).slice(0, cap)).sort((a, c) => a[0].s - c[0].s || a[0].i - c[0].i).flatMap(l => l.map(e => e.x));
  };
  const installed = (names, ids) => names.map(n => ids.find(i => i === n) || ids.find(i => i.endsWith(':' + n))).filter(Boolean);
  // What a proposal brings, in a few words for a message You draft about it: "design-ui, design-ux, letting go web-old"
  const propNames = q => [...(q.members || []).map(m => m.name), ...(q.self ? ['its own file'] : []), ...((q.gone || []).length ? ['letting go ' + q.gone.map(g => g.name).join(', ')] : [])].join(', ');
  // The Activity timeline (brief timeline): who did what when, from the loaded feed (the last 500 items). One lane per card of the board, the Boss
  // first, then each lead followed by its agents; agents that only appear in the feed come last. A lane's spans are the stretches it worked:
  // its own messages and tool calls, joined while the gap between two is at most o.gap (2 minutes); a card that works now (o.busy) has a stretch from the latest message to it (its turn) to now.
  // Marks: to You (a message, or a question with options), ask (a permission ask, with how long it waited), prop, work, dec, merge, report.
  // o: { now, range (ms, or 0 for everything), gap, busy: Set of cards working now, name(id) }. Returns { t0, t1, lanes: [{ id, spans: [{ a, b, n, live }], ticks: [{ t, n }], marks: [{ t, k, n, text, wait?, open? }], ms, sum }] }
  function timeline(items, b, o = {}) {
    const now = o.now ?? Date.now(), gap = o.gap ?? 120e3, busy = o.busy || new Set(), nm = o.name || (id => id), P = b?.parent || {}, C = b?.cards || {};
    const order = [], add = id => { if (id && id !== 'you' && id !== 'board' && !order.includes(id)) order.push(id); }, kids = id => Object.keys(C).filter(x => P[x] === id);
    add(Object.keys(C).find(id => C[id] === 'boss'));
    for (const l of [...kids('boss'), ...kids('you')].filter(id => C[id] === 'lead')) { add(l); kids(l).forEach(add); }
    for (const id of Object.keys(C).filter(id => C[id] !== 'you')) add(id); // the bench and agents right under the Boss
    const all = (items || []).filter(i => i && typeof i.t == 'number'), lo = o.range ? now - o.range : all.length ? Math.min(...all.map(i => i.t)) : now, its = all.filter(i => i.t >= lo);
    for (const i of its) if (i.from && i.from !== 'you' && i.from !== 'board' && (i.kind === 'tool' || i.kind === 'perm' || !i.kind)) add(i.from); // an agent the board has no card for still gets its lane
    const L = new Map(order.map(id => [id, { id, act: [], ticks: [], marks: [] }])), at = id => L.get(id);
    const ans = (i, j) => all.find(x => x.t >= i.t && x.n > i.n && x.from === 'board' && x.pq && x.to === i.from); // the note that the ask was decided (perm items say from: the asker)
    for (const i of its) {
      const l = at(i.from), mk = (k, extra) => l?.marks.push({ t: i.t, k, n: i.n, text: String(i.text || '').slice(0, 300), ...extra });
      if (i.kind === 'tool') { if (l) { l.act.push(i.t); l.ticks.push({ t: i.t, n: i.n }); } continue; }
      if (!i.kind && l) { l.act.push(i.t); if (i.to === 'you') mk(options(i.text).qs.length ? 'question' : 'you'); continue; }
      if (i.kind === 'perm') { const d = ans(i); mk('ask', d ? { wait: d.t - i.t } : { wait: now - i.t, open: true }); }
      else if (i.kind === 'prop') mk('prop'); else if (i.kind === 'work') mk('work'); else if (i.kind === 'dec') mk('dec');
      else if (i.kind === 'report') at(order[0])?.marks.push({ t: i.t, k: 'report', n: i.n, text: String(i.text || '').slice(0, 300) });
      else if (i.from === 'board' && i.kind === 'note' && /^(You ran a merge\. )?Merged\b/.test(i.text || '')) at(i.to)?.marks.push({ t: i.t, k: 'merge', n: i.n, text: String(i.text).slice(0, 300) });
    }
    const pl = (v, w) => `${v} ${w}${v === 1 ? '' : 's'}`, lanes = [...L.values()].map(l => {
      const spans = [];
      for (const t of l.act.sort((x, y) => x - y)) { const s = spans[spans.length - 1]; if (s && t - s.b <= gap) { s.b = t; s.n++; } else spans.push({ a: t, b: t, n: 1 }); }
      const s = spans[spans.length - 1], st = Math.max(lo, ...all.filter(i => i.to === l.id && !i.kind && i.t <= now).map(i => i.t)); // working now: since the message that started its turn
      if (busy.has(l.id)) { if (s && st <= s.b + gap) Object.assign(s, { b: now, live: true }); else spans.push({ a: st, b: now, n: 0, live: true }); }
      const ms = spans.reduce((a, x) => a + x.b - x.a, 0), min = Math.round(ms / 60e3), w = l.marks.filter(m => m.k === 'work').length, q = l.marks.filter(m => m.k === 'ask').length;
      const sum = `${nm(l.id)}: ` + (spans.length ? [`worked ${spans.length} stretch${spans.length === 1 ? '' : 'es'}, ${min < 1 ? 'under a minute' : pl(min, 'minute')}`, l.ticks.length && pl(l.ticks.length, 'tool call'), w && `showed ${pl(w, 'piece')} of work`, q && `asked ${pl(q, 'time')} to use a tool`].filter(Boolean).join(', ') : 'no activity in this range') + '.';
      return { id: l.id, spans, ticks: l.ticks, marks: l.marks.sort((x, y) => x.t - y.t), ms, sum };
    });
    return { t0: lo, t1: now, lanes };
  }
  const L = { EFFORTS, timeline, BOSS_BUILT, BOSS_BUILT0, propNames, palRank, cardWhy, spoke, workStats, reportMd, sameSkill, stagedOf, loadout, copyPlan, workBy, workWaiting, workOld, clip, skillName, chips, stage, staged, stageCount, unstage, NEW_BOSS, OPTIONS_RULE, BOSS_RULE, options, asking, installed, diff, rows, md, NAME, KINDS, TOOLS, TOOL_INFO, MODELS, fresh, nameOf, deptOf, allowed, refuse, mode, wire, remove, valid, layout, path };
  L.bytes = bytes; L.backupLine = backupLine;
  // Usage history (display only, no budget: the user declined one). days: GET /api/usage, oldest first, only days with data. A day before the
  // first record was not measured ('before'); a day after it with no record had no turns ('idle'): an empty slot, never a bar that looks measured
  const dayAdd = (day, k) => { const t = new Date(day + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + k); return t.toISOString().slice(0, 10); };
  const useSlots = (days, today, n = 14) => { const by = new Map(days.map(d => [d.day, d])), first = days[0]?.day;
    return Array.from({ length: n }, (_, i) => { const day = dayAdd(today, i - n + 1), d = by.get(day); return d ? { day, tok: d.tok, cost: d.cost, turns: d.turns } : { day, tok: 0, cost: 0, turns: 0, none: !first || day < first ? 'before' : 'idle' }; }); };
  // the mean tokens a day over the n days before today, counting only days since the first record; null with none
  const useAvg = (days, today, n = 7) => { const s = useSlots(days, dayAdd(today, -1), n).filter(x => x.none !== 'before'); return s.length ? { tok: s.reduce((a, x) => a + x.tok, 0) / s.length, days: s.length } : null; };
  // per card over the last n days (today included): [{ id, tok, cost, turns, share }] most tokens first; share of the range's tokens
  const useShares = (days, today, n) => { const from = dayAdd(today, 1 - n), m = {};
    for (const d of days) if (d.day >= from && d.day <= today) for (const [id, c] of Object.entries(d.cards || {})) { const o = m[id] ||= { id, tok: 0, cost: 0, turns: 0 }; o.tok += c.tok || 0; o.cost += c.cost || 0; o.turns += c.turns || 0; }
    const l = Object.values(m), t = l.reduce((a, o) => a + o.tok, 0); return l.map(o => ({ ...o, share: t ? o.tok / t : 0 })).sort((x, y) => y.tok - x.tok || x.id.localeCompare(y.id)); };
  Object.assign(L, { dayAdd, useSlots, useAvg, useShares });
  Object.assign(L, { UNDO_MAX, undoNew, undoPush, undo, redo, undoTips, undoLabel });
  // Find more skills (GET /api/market, server skills.js market): the query the server takes (2 to 100 characters, trimmed), else null;
  // short: it has no word of 3+ letters or digits, which is all market() searches by, so it can match nothing
  const mkQ = q => { const t = String(q || '').trim(); return t.length >= 2 && t.length <= 100 ? t : null; };
  const mkShort = q => !/[a-z0-9]{3,}/i.test(q);
  // The commands a result's how says to run, for Copy install command. A catalog plugin is one; a directory plugin adds its marketplace first, then
  // installs under the name that command prints (the placeholder stays for You to fill in). Installed, or 'not installable from here': none
  const mkSteps = how => String(how || '').split(/, then /).filter(s => /^claude plugin /.test(s));
  // Its label: Installed; Verified or Community (Claude Desktop's plugin directory); else the catalog on this PC that lists it (name@catalog)
  const mkLabel = e => e.installed ? 'Installed' : e.verified === true ? 'Verified' : e.verified === false ? 'Community' : e.name.includes('@') ? 'Catalog ' + e.name.slice(e.name.lastIndexOf('@') + 1) : null;
  const mkAsk = e => `Install the skill ${e.name} (${e.how}) and propose it for whoever on your team needs it.`;
  Object.assign(L, { mkQ, mkShort, mkSteps, mkLabel, mkAsk });
  Object.assign(L, { workRounds, pinWhere, pinLines }); // Work v2, on a line of its own
  // @ in the message box: the project's files by what follows the @; a name that starts with it first, then a name that has it, then a path; shorter paths first
  const fileMatch = (files, q, n = 20) => { const w = q.toLowerCase(), base = f => f.slice(f.lastIndexOf('/') + 1).toLowerCase(), rk = f => !w ? 0 : base(f).startsWith(w) ? 0 : base(f).includes(w) ? 1 : f.toLowerCase().includes(w) ? 2 : 3;
    return files.map(f => [rk(f), f]).filter(x => x[0] < 3).sort((a, b) => a[0] - b[0] || a[1].split('/').length - b[1].split('/').length || a[1].length - b[1].length || (a[1] < b[1] ? -1 : 1)).slice(0, n).map(x => x[1]); };
  // the @word the caret ends, or null: { q: what follows the @, a: where the @ is, z: the caret }
  const atTok = (v, caret) => { const m = v.slice(0, caret).match(/(?:^|\s)@([^\s@]{0,120})$/); return m ? { q: m[1], a: caret - m[1].length - 1, z: caret } : null; };
  // A scheduled message's next run after from (local time, the PC the board runs on): rep once | day | weekdays (Mon to Fri) | week (on dow,
  // 0 Sunday); at 'HH:MM'. null for a bad rule. A clock change only moves it to the same wall-clock time
  const SCHED = ['once', 'day', 'weekdays', 'week'];
  function nextRun(rep, at, dow, from) {
    const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(at || ''); if (!m || !SCHED.includes(rep) || rep === 'week' && !(dow >= 0 && dow <= 6)) return null;
    const t = new Date(from); t.setHours(+m[1], +m[2], 0, 0);
    for (let i = 0; i < 9; i++, t.setDate(t.getDate() + 1), t.setHours(+m[1], +m[2], 0, 0)) if (t.getTime() > from && (rep === 'once' || rep === 'day' || rep === 'weekdays' && t.getDay() % 6 !== 0 || rep === 'week' && t.getDay() === dow)) return t.getTime();
    return null;
  }
  Object.assign(L, { dayLabel, recall, quote, slashMatch, fileMatch, atTok, nextRun, SCHED }); // the chat's helpers on a line of their own
  L.dictInsert = dictInsert; // dictation, on a line of its own
  // Start a project with one message (user, 2026-11-30: "make a roadmap and plan with the boss for start, then we hire and build"). firstMsg: the
  // goal typed in New project, as your first message to the Boss, in words that lead into its roadmap-first rule (NEW_BOSS, TEAM_RULE).
  // inDir: the dialog's folder, name inside root with the separator root is written in: a Windows root gets \, any other /; never a fixed \,
  // which on Linux made one folder name of "<root>\<name>" and Create failed (2026-11-30)
  const firstMsg = (name, goal) => `New project ${name}: ${String(goal).trim()}\n\nWhat do you think of it? Let's work out the roadmap first, then hire and build.`;
  const inDir = (root, name) => !root ? name : root.replace(/[\\/]+$/, '') + ((root.match(/[\\/]/g) || ['/']).pop()) + name;
  Object.assign(L, { firstMsg, inDir });
  if (typeof module !== 'undefined' && module.exports) module.exports = L; else root.BoardLogic = L;
})(this);
