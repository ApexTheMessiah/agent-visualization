// Runs the Boss and the leads wired to You as app-owned `claude -p` stream-json sessions (spec 5, 14a, 18) and keeps one feed per project.
// One process per card. A message waits in the queue until the session's turn ended (its `result` line), and goes out only while
// gate(key, id) returns null; otherwise it says why (switched off, no longer wired to You). The store (board.json) keeps each
// card's session id and the hash of the agent file that session started with: --resume after an app restart, and "file changed" flags.
const cp = require('child_process'), fs = require('fs'), os = require('os'), path = require('path'), { hash } = require('./write');
const CLI = path.join(os.homedir(), '.local', 'bin', 'claude.exe'), KEEP = 500, MAXT = 20000, CAP = 20; // CAP: relays between managers per message from You
const HANDOVER = 'Your agent file changed, so a fresh session takes over from you. In a few short lines, say where your work stands: what is done, what is in progress and what is next. Do not use any tools.';

// Git Bash for the Bash tool. The CLI finds it through CLAUDE_CODE_GIT_BASH_PATH, which goes with the stripped CLAUDE* vars, and
// does not find a per-user Git install by itself (checked 2026-11-18: PowerShell only). null: agents get PowerShell only
function gitBash(env = process.env) {
  if (env.CLAUDE_CODE_GIT_BASH_PATH && fs.existsSync(env.CLAUDE_CODE_GIT_BASH_PATH)) return env.CLAUDE_CODE_GIT_BASH_PATH;
  let out = ''; try { out = cp.execFileSync('where.exe', ['git'], { encoding: 'utf8', windowsHide: true }); } catch { return null; }
  for (const g of out.split(/\r?\n/).filter(Boolean)) { const b = path.resolve(path.dirname(g), '..', 'bin', 'bash.exe'); if (fs.existsSync(b)) return b; }
  return null;
}
// No BUN_INSPECT or CLAUDE* from a host Claude session: they break the child CLI or make it borrow the host's login (step 0)
function childEnv(bash) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(BUN_INSPECT|CLAUDE)/.test(k)));
  if (bash) env.CLAUDE_CODE_GIT_BASH_PATH = bash;
  env.MCP_TOOL_TIMEOUT = String(24 * 3600e3); // a permission card is a held MCP call that waits for You (step 5)
  return env;
}
// full: the card's "Load my setup" switch (user settings, plugins, hooks, MCP servers); off: only the project's own settings.
// acceptEdits: file edits inside the project need no card; everything else asks through --permission-prompt-tool (board.js extra)
// extra: the board's MCP server and the manager's skill text (board.js)
const argsOf = (id, sid, full, extra = [], effort = null) => ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--forward-subagent-text',
  '--agent', id, '--permission-mode', 'acceptEdits', ...(full ? [] : ['--setting-sources', 'project', '--strict-mcp-config']), ...(effort ? ['--effort', effort] : []), ...extra, ...(sid ? ['--resume', sid] : [])];
// A tool call folded to one line: its name and the first telling argument
const fold = (name, i = {}) => { const v = ['command', 'file_path', 'path', 'pattern', 'url', 'query', 'description'].map(k => i[k]).find(x => typeof x == 'string'); const t = v?.replace(/\s+/g, ' '); return t ? `${name}: ${t.length > 160 ? t.slice(0, 159) + '…' : t}` : name; }; // a silent cut can make "rm a/b/c" read as "rm a/"
const rd = f => { try { return fs.readFileSync(f, 'utf8'); } catch { return null; } };

// store: { get(key, id) -> {sid, hash}|undefined, set(key, id, value|null), list(key) -> { id: {sid, hash} } }
// fullOf: the card's "Load my setup"; parentOf: who it reports to; extra(s): more CLI args for its process
// feeds: a folder that keeps each project's feed across a restart (one file per project); null keeps it in memory only
// usage(key, id, { tok, cost }): what one turn used, subagents included (cost: API list price in USD)
// skillUsed(key, who, name): who (the card, or the subagent it runs) called the Skill tool for skill name; called(key, type): an Agent call for subagent type
// pre(key, id): text the board puts ahead of the next message the session gets ('' for none); the board clears it once taken
// The command line of a running process ('' when there is none): to make sure a saved pid is still a claude process before stopping it
function procOf(pid) {
  try {
    if (process.platform === 'win32') { const o = cp.execFileSync('tasklist', ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH'], { encoding: 'utf8', windowsHide: true, timeout: 5000 }); return o.includes(`"${pid}"`) ? o : ''; }
    if (process.platform === 'linux') return fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8').replace(/\0/g, ' ');
    return cp.execFileSync('ps', ['-p', String(pid), '-o', 'command='], { encoding: 'utf8', timeout: 5000 });
  } catch { return ''; }
}

function makeRunner({ store, gate, spawn = cp.spawn, cli = CLI, env = null, now = Date.now, fullOf = () => false, effortOf = () => null, parentOf = () => 'you', extra = () => [], feeds = null, usage = () => {}, pre = () => '', skillUsed = () => {}, called = () => {}, turnEnd = () => {} }) {
  const S = new Map(), F = new Map(), hops = new Map(), held = new Map(), dirty = new Set();
  const feedFile = key => path.join(feeds, hash(key).slice(0, 16) + '.json');
  const feedOf = key => F.get(key) || F.set(key, restore(key)).get(key);
  function restore(key) { // the feed from before a restart: its sessions died with it, so nothing in it is queued or waiting any more
    let f; try { f = JSON.parse(fs.readFileSync(feedFile(key), 'utf8')); } catch { return { n: 0, items: [] }; }
    const q = f.items.filter(i => i.queued), lost = q.length, who = [...new Set(q.map(i => `${i.from} to ${i.to}`))].join(', '); f.items.forEach(i => { i.queued = false; });
    // who: so You know whose message to send again (live run 2026-11-30: "5 queued messages were not sent" named nobody). Turns that were running stopped too
    if (lost) f.items.push({ n: ++f.n, t: now(), from: 'board', to: 'you', kind: 'note', text: `The board restarted, so ${lost} queued message${lost > 1 ? 's were' : ' was'} not sent (${who}), and work that was running stopped. Send again what still matters, or tell the Boss to carry on.` });
    return f;
  }
  function flush() { // atomic per file: a crash never leaves half a feed
    for (const key of dirty) try { fs.mkdirSync(feeds, { recursive: true }); fs.writeFileSync(feedFile(key) + '.tmp', JSON.stringify(F.get(key))); fs.renameSync(feedFile(key) + '.tmp', feedFile(key)); } catch { /* the feed stays in memory */ }
    dirty.clear(); clearTimeout(flush.t); flush.t = null;
  }
  if (feeds) process.on('exit', flush);
  const keep = key => { if (!feeds) return; dirty.add(key); if (!flush.t) { flush.t = setTimeout(flush, 500); flush.t.unref(); } };
  // The feed only shows text; whoever the text was for got all of it
  const cut = t => t.length > MAXT ? `${t.slice(0, MAXT)}\n\n… (the rest, ${t.length - MAXT} characters, is cut from this view)` : t;
  const add = (key, o) => { const f = feedOf(key), it = { n: ++f.n, t: now(), ...o, text: cut(String(o.text ?? '')) }; f.items.push(it); if (f.items.length > KEEP) f.items.shift(); keep(key); return it; };
  const note = (s, text, kind = 'note') => add(s.key, { from: 'board', to: s.id, kind, text });
  const fileOf = s => path.join(s.dir, '.claude', 'agents', s.id + '.md');
  const open = (key, dir, id) => { const k = key + '\n' + id; let s = S.get(k); if (!s) S.set(k, s = { key, id, dir, proc: null, busy: false, queue: [], names: {}, by: {}, tu: {} }); s.dir = dir; return s; };

  function start(s) {
    const saved = store.get(s.key, s.id), sid = saved?.sid || null;
    if (!sid) store.set(s.key, s.id, { sid: null, hash: hash(rd(fileOf(s)) ?? '') }); // a fresh session runs the file as it is now; a resumed one keeps its old file (step 0)
    env ||= childEnv(gitBash());
    s.full = !!fullOf(s.key, s.id); s.effort = effortOf(s.key, s.id) || null;
    const p = spawn(cli, argsOf(s.id, sid, s.full, extra(s), s.effort), { cwd: s.dir, env, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    if (p.pid) store.set(s.key, s.id, { ...(store.get(s.key, s.id) || { sid: null, hash: '' }), pid: p.pid, at: now() }); // so a board that was killed hard stops this process when it starts again (live run 3, T7)
    Object.assign(s, { proc: p, inited: false, resumed: !!sid, retire: false, names: {}, by: {}, tu: {}, cum: { tok: 0, cost: 0 }, own1: sid ? {} : null }); // cum: a result line's totals count from this process's start, or after --resume from whatever the CLI kept of the session before (all of it after a clean exit, less after a kill: live run 2026-12-01). own1: so the first turn after a resume adds up its own messages, and the rest of that first total is taken as from before, not counted again
    let buf = '', err = '';
    p.stdout.setEncoding('utf8'); p.stderr.setEncoding('utf8');
    p.stdout.on('data', d => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); let j; try { j = JSON.parse(l); } catch { continue; } if (s.proc === p) line(s, j); } });
    p.stderr.on('data', d => { err = (err + d).slice(-400); });
    p.stdin.on('error', () => { /* the child died; 'exit' tells the story */ });
    const ended = why => {
      if (s.proc !== p) return;
      const o = store.get(s.key, s.id); if (p.pid && o?.pid === p.pid) { const { pid, at, ...r } = o; store.set(s.key, s.id, r); } // it ended: nothing left to stop
      s.proc = null; s.retire = false;
      if (s.resumed && !s.inited && !s.stopped) { // --resume failed (its transcript is gone?): forget the id and start fresh, once
        store.set(s.key, s.id, null); if (s.cur) s.queue.unshift(s.cur);
        note(s, `Could not resume ${s.id}'s session, so it starts a fresh one.`);
      } else if (s.busy && !s.stopped) note(s, `${s.id}'s session ended in the middle of a turn (${why}${err.trim() ? ': ' + err.trim().split('\n').pop() : ''}).`, 'err');
      if (s.busy) s.t1 = now(); // a turn cut off ends here too
      s.busy = false; s.cur = null; s.stopped = false;
      pump(s);
    };
    p.on('error', e => ended(e.code === 'ENOENT' ? `claude not found at ${cli}` : e.message));
    p.on('exit', code => ended('exit code ' + code));
  }

  // One stream-json line. Speakers: the card for the main session, else the subagent named by the Agent call it runs under.
  function line(s, j) {
    if (j.type === 'system' && j.subtype === 'init') {
      s.inited = true;
      const o = store.get(s.key, s.id); if (j.session_id && o?.sid !== j.session_id) { const { ctx, ...r } = o || {}; store.set(s.key, s.id, { ...r, hash: o?.hash ?? '', sid: j.session_id }); } // a new session starts with an empty context
    } else if (j.type === 'system' && j.subtype === 'task_started' && j.tool_use_id && j.subagent_type) s.names[j.tool_use_id] ||= j.subagent_type;
    else if (j.type === 'assistant') {
      if (!s.busy) s.t0 = now(); // a turn the CLI started by itself begins here (one the board sent began in pump)
      if (!j.parent_tool_use_id && j.message?.usage) { const u = j.message.usage; s.ctxu = (+u.input_tokens || 0) + (+u.cache_read_input_tokens || 0) + (+u.cache_creation_input_tokens || 0) + (+u.output_tokens || 0); } // what its own context holds now (a subagent has its own)
      if (s.own1 && j.message?.id && j.message.usage) { const u = j.message.usage; s.own1[j.message.id] = (+u.input_tokens || 0) + (+u.output_tokens || 0) + (+u.cache_read_input_tokens || 0) + (+u.cache_creation_input_tokens || 0); } // a message comes once per content block: the last count stands
      s.busy = true; // also a turn the CLI starts by itself, e.g. when a background subagent finishes (seen live)
      const up = j.parent_tool_use_id, who = up ? s.names[up] || 'agent' : s.id, to = up ? s.by[up] || s.id : toOf(s); // who the main text is for
      for (const c of j.message?.content || []) {
        if (c.type === 'text' && c.text.trim()) add(s.key, { from: who, to: !up && s.cur?.nudge && /^not yet\b[^\n]{0,80}$/i.test(c.text.trim()) ? 'board' : to, text: c.text.trim() }); // a bare "not yet" answers the board's reminder, not You (live run 2026-12-01: it landed in the owner's chat while the builder still worked)
        else if (c.type === 'tool_use' && c.input?.subagent_type) { s.names[c.id] = c.input.subagent_type; s.by[c.id] = who; called(s.key, c.input.subagent_type); add(s.key, { from: who, to: c.input.subagent_type, text: c.input.prompt || c.input.description || '' }); } // the Agent tool (named Task in the init line)
        else if (c.type === 'tool_use') { s.tu[c.id] = who; made(s, c); if (c.name === 'Skill' && typeof c.input?.skill == 'string') skillUsed(s.key, who, c.input.skill); add(s.key, { from: who, kind: 'tool', text: fold(c.name, c.input) }); } // tu: who asks when this call needs a permission card
      }
    } else if (j.type === 'result') {
      const m = s.cur; s.busy = false; s.cur = null;
      s.t1 = now(); // the page's "Idle since"
      const mu = j.modelUsage && typeof j.modelUsage == 'object' ? Object.values(j.modelUsage) : null; let c = s.cum; // missing: keep the last totals, or the next turn counts twice
      const tok = mu ? mu.reduce((a, u) => a + (+u?.inputTokens || 0) + (+u?.outputTokens || 0) + (+u?.cacheReadInputTokens || 0) + (+u?.cacheCreationInputTokens || 0), 0) : c.tok, cost = Number.isFinite(j.total_cost_usd) ? j.total_cost_usd : c.cost;
      if (s.own1 && mu) { const own = Object.values(s.own1).reduce((a, x) => a + x, 0), base = own ? Math.max(0, tok - own) : 0; c = s.cum = { tok: base, cost: tok ? cost * base / tok : 0 }; s.own1 = null; } // the cost from before: in proportion to the tokens
      if (s.ctxu) { const o = store.get(s.key, s.id), cw = mu ? Math.max(0, ...mu.map(u => +u?.contextWindow || 0)) : 0; if (o) store.set(s.key, s.id, { ...o, ctx: { used: s.ctxu, max: cw || o.ctx?.max || 200000 } }); s.ctxu = 0; } // the context meter: kept, so it shows after a restart
      turnEnd(s.key, s.id); // the board's one line on the turn's permissions, before any reminder below
      usage(s.key, s.id, { tok: Math.max(0, tok - c.tok), cost: Math.max(0, cost - c.cost) }); s.cum = { tok: Math.max(tok, c.tok), cost: Math.max(cost, c.cost) };
      if (m?.report) relay(s.key, s.dir, m.report, 'Reported back (its last answer above).', s.id, `Report from ${s.id} on the task you assigned it:\n\n${j.result || '(no answer)'}`, null, true); // like a subagent's hand-back; its text is already in the feed
      if (s.made?.size && !m?.handover && !m?.nudge && !j.is_error && j.subtype === 'success') { // files changed, nothing shown: one short reminder, since the rule alone did not hold (live run 2026-12-01: two reports of finished code as a summary only)
        const l = [...s.made].slice(0, 12).join(', '); s.made = null;
        const text = `Your team changed ${l} and nothing was shown. If that work is finished and signed off, call show_work now with every changed file and your own suggestion in the note, then answer in one line. If it is still going on, answer "not yet" in one line.`;
        s.queue.push({ text, item: add(s.key, { from: 'board', to: s.id, text, queued: true, board: true }), from: 'board', nudge: true });
      }
      if (j.is_error || j.subtype !== 'success') note(s, `${s.id}'s turn ended with an error: ${j.result || j.subtype}`, 'err');
      if (s.handover === 'asked') { // the old session said where it stands: a fresh one starts from its agent file with that summary
        s.handover = null; store.set(s.key, s.id, null); retire(s);
        const team = [...S.values()].filter(x => x.key === s.key && x !== s && (x.busy || x.queue.length)).map(x => `${x.id} is ${x.busy ? 'working' : 'idle'}${x.queue.length ? `, ${x.queue.length} queued` : ''}`); // so the fresh session does not assign the same work again
        s.queue.unshift({ text: `Handover from your previous session (your agent file changed, so you start fresh):\n\n${j.result || '(no summary)'}${team.length ? `\n\nOn the board now: ${team.join('; ')}. Their work goes on; wait for their reports.` : ''}` });
        note(s, `Starting a fresh session for ${s.id} with the handover.`);
      }
      pump(s);
    }
  }
  // made: the files this session and its agents wrote since it last showed work (by name; the plan, agent and skill files are not deliverables; the board worktree itself is under .claude/worktrees)
  const made = (s, c) => { const p = String(c.input?.file_path || ''); if (c.name === 'mcp__board__show_work') s.made = null; else if (/^(Edit|Write|NotebookEdit)$/.test(c.name) && p && !/(^|[\\/])(ROADMAP\.md$|\.scratch[\\/]|\.claude[\\/](agents|skills)[\\/])/.test(p)) (s.made ||= new Set()).add(path.basename(p)); }; // .scratch: temp files and notes, never work to show (live run 5)
  const retire = s => { const p = s.proc; if (!p || s.retire) return; s.retire = true; p.stdin.end(); setTimeout(() => { if (s.proc === p) p.kill(); }, 5000).unref(); }; // closing stdin ends the CLI (step 0)

  // Sends the next queued message if the session is between turns and nothing blocks it. Called after each turn, exit and tick.
  // Who a session's main text is for. A task handed over with assign: whoever assigned it, since the final answer is relayed back to them. Anything
  // else: You if You wrote, else the card it reports to. A message_manager message is answered with message_manager, so the turn's text never reaches
  // its sender: the Boss wrote it for You, and it showed as "Boss → Qa lead" with its question cards lost (live run 2026-11-30)
  // The board's show-your-work reminder (nudge) is no sender: its turn is answered to whoever the turn before it answered
  // s.last: a turn the CLI starts by itself (a background agent came back) has no message of its own; it goes on answering the last one, or a lead
  // You wrote to answered "to the Boss" and its question card was lost (live run 2026-12-01)
  const toOf = s => { const m = s.cur?.nudge ? s.last : s.cur || s.last; return m?.from === 'you' ? 'you' : m?.report && !m.isReport && m.from || parentOf(s.key, s.id) || 'you'; };
  function pump(s) {
    if (s.busy || s.retire) return;
    const why = gate(s.key, s.id);
    if (why) { if (s.proc) { retire(s); note(s, why); } return; } // only between turns: a turn in progress is never cut here
    if (!s.queue.length) return;
    if (s.proc && s.effort !== (effortOf(s.key, s.id) || null)) { retire(s); note(s, `${s.id} resumes its session with effort ${effortOf(s.key, s.id) || 'default'}.`); return; } // You changed its effort: a flag of the process, so between turns it resumes with the new one; the queue waits
    if (!s.proc) start(s);
    const m = s.queue.shift(); s.cur = m; if (!m.nudge) s.last = m; s.busy = true;
    s.t0 = now(); // the page's "Working since"
    if (m.handover) s.handover = 'asked';
    if (m.item) m.item.queued = false;
    const before = m.handover ? '' : pre(s.key, s.id); // not into a handover: that session's answer is only a summary
    s.proc.stdin.write(JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: (before ? before + '\n\n' : '') + (m.wrap || m.text) }] } }) + '\n');
  }
  // A message to card id. from: 'you' or the manager that sent it (shown in the feed as from -> id); wrap: the text the session gets;
  // report: the card that gets this turn's final answer back (assign); board: You acted, but the board wrote the text (Accept, Reject).
  // Relays between managers pause at CAP since your last message:
  // they are held, and go out after You write again (so two managers can't burn your usage limit talking to each other)
  function relay(key, dir, id, text, from = 'you', wrap = null, report = null, isReport = false, board = false, sched = false) {
    if (from !== 'you' && (hops.get(key) || 0) >= CAP) {
      (held.get(key) || held.set(key, []).get(key)).push([dir, id, text, from, wrap, report, isReport]);
      add(key, { from: 'board', to: id, kind: 'note', text: `Held a message from ${from} to ${id}: the managers sent ${CAP} messages to each other since your last message. Send any message to let them go on.` });
      return { ok: true, held: `Held: the managers sent ${CAP} messages to each other since You last wrote. It goes to ${id} after You write again.` };
    }
    hops.set(key, from === 'you' ? 0 : (hops.get(key) || 0) + 1);
    const s = open(key, dir, id), item = add(key, { from, to: id, text, queued: true, ...(board && { board: true }), ...(sched && { sched: true }), ...(report && { asg: report }), ...(isReport && { rep: true }) }); // asg: an assign, whose report goes to asg; rep: that report coming back (the page's "Waiting for a report")
    s.queue.push({ text, wrap, item, from, report, isReport }); pump(s);
    if (from === 'you') { const h = held.get(key) || []; held.delete(key); h.forEach(m => relay(key, ...m)); }
    return { ok: true, queued: item.queued };
  }

  return {
    send: (key, dir, id, text, o = {}) => relay(key, dir, id, text, o.from, o.wrap, o.report, false, !!o.board, !!o.sched),
    say: (key, o) => add(key, o), // a feed line from the board (a proposal arrived)
    who: (key, id, tuid) => S.get(key + '\n' + id)?.tu[tuid], // the agent that made tool call tuid in card id's session, if its line came in
    // The file changed: ask the old session for a summary, then start fresh with it (step 0: --resume keeps the old file).
    // The summary goes first in the queue, so it waits for the current turn; now: stop that turn instead (queued messages stay)
    restart(key, dir, id, now = false) {
      const s = open(key, dir, id);
      if (s.handover) return { error: 'A handover is already under way.' };
      if (!store.get(key, id)?.sid && !s.proc) { store.set(key, id, null); return { ok: true }; } // nothing to hand over
      s.handover = 'queued'; s.queue.unshift({ text: HANDOVER, handover: true });
      if (now && s.busy && s.proc) { s.stopped = true; s.proc.kill(); note(s, `Stopped ${id}'s current turn to use its new file now. The handover says where that work stood.`); }
      else note(s, `Asking ${id} for a handover summary.`);
      pump(s);
      return { ok: true };
    },
    // The board itself rewrote this manager's file (its team list, after a proposal You accepted) and tells the session what changed, so it is not "an older file":
    // no warning, no restart to click (live run 2026-11-30: the Boss showed one after every lead it hired). A file that had already changed before stays flagged
    adopt(key, id, before, after) { const o = store.get(key, id); if (o && o.hash === hash(before ?? '')) store.set(key, id, { ...o, hash: hash(after) }); },
    stop(key, id, why) {
      const s = S.get(key + '\n' + id); if (!s) return;
      const n = s.queue.filter(m => m.item).length; s.queue.forEach(m => { if (m.item) m.item.queued = false; });
      s.queue = []; s.handover = null;
      const lost = n ? ` ${n} queued message${n > 1 ? 's were' : ' was'} not sent.` : '';
      if (s.proc) { s.stopped = true; s.proc.kill(); note(s, (why || `Stopped ${id}. Its next message resumes the same session.`) + lost); } else if (lost) note(s, (why || `Stopped ${id}.`) + lost);
    },
    stopAll(key, why) { for (const s of S.values()) if (key == null || s.key === key) this.stop(s.key, s.id, why); },
    tick() { for (const s of S.values()) pump(s); },
    // { items newer than since, queued: [n], last } for the page; a last below since means the app restarted
    feed(key, since = 0) { const f = feedOf(key); return { items: f.items.filter(i => i.n > since), queued: f.items.filter(i => i.queued).map(i => i.n), last: f.n }; },
    // { id: { run: busy|idle|saved|none, queue, old, since?, end?, ctx?: { used, max } } }: ctx = tokens in its context after its last turn, and the window; old = the agent file differs from the one the session started with;
    // since: when its current turn began; end: when its last turn ended (both only known since this board started)
    state(key, dir) {
      const out = {}, saved = store.list(key);
      for (const id of new Set([...Object.keys(saved), ...[...S.values()].filter(s => s.key === key).map(s => s.id)])) {
        const s = S.get(key + '\n' + id), o = saved[id], t = rd(path.join(dir, '.claude', 'agents', id + '.md'));
        out[id] = { run: s?.busy ? 'busy' : s?.proc ? 'idle' : o?.sid ? 'saved' : 'none', queue: s?.queue.length || 0, old: !!o?.sid && t != null && hash(t) !== o.hash, handover: !!s?.handover, ...(s?.busy && s.t0 && { since: s.t0 }), ...(!s?.busy && s?.t1 && { end: s.t1 }), ...(o?.ctx && { ctx: o.ctx }) };
      }
      return out;
    },
  };
}
module.exports = { makeRunner, argsOf, childEnv, gitBash, fold, procOf, CLI };
