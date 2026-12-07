// Demo mode: node server/board.js --demo (start-demo.cmd). The board runs as it always does, on its own data in a temp folder rebuilt at each
// start: a git project "Kiwi shop" with a Boss, a Design lead with three agents of different skills and a Web lead with two, a small skills
// folder, and fake Claude Desktop session files that list the project. No claude CLI runs: makeServer gets makeSpawn's stand-in, which reads
// the stream-json user messages the runner writes (server/run.js), answers with the lines it parses, and acts through the board's real routes
// as its card, as server/mcp.js does for a real session (POST /api/mcp for the board tools, POST /api/perm for a permission ask held until
// You decide). It never reads or writes the real board.json, ~/.claude, Claude Desktop's files or a real project.
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), crypto = require('crypto'), { EventEmitter } = require('events'), { PassThrough } = require('stream'), cp = require('child_process');
const FILES = require('./demo-files');
const NAME = 'Kiwi shop', PORT = 8791;
// API list price in USD per million tokens (input, output, cache read, cache write): the usage meter shows plausible numbers, nothing is billed
const PRICE = { opus: { id: 'claude-opus-4-5', i: 5, o: 25, r: 0.5, w: 6.25 }, sonnet: { id: 'claude-sonnet-4-5', i: 3, o: 15, r: 0.3, w: 3.75 } };
const MANAGERS = ['boss', 'design', 'web'];
const opts = (next, q = '') => '\n\n```options\n' + q + next.map(t => '> ' + t).join('\n') + '\n```';
const clip = (t, n = 160) => { const s = String(t).replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const Q1 = '? Q1 | Which direction for the landing page? | The Design lead and its three agents work from this; changing it later costs a whole round.\n- Fresh and playful* | Bright greens, a drawn kiwi, round shapes. Friendly and easy to remember; a little less premium.\n- Calm and premium | Cream, deep green and serif type, like a delicatessen. Trustworthy; less fun.\n- Bold and graphic | Big type and flat colour blocks. Stands out; harder to keep readable.\n';
const TEAM = 'The team: me (the Boss); the **Design lead** with design-brand (palette, type, the brief), design-layout (HTML and CSS mockups, checked at phone width) and design-illus (SVG marks and icons); and the **Web lead** with web-html (responsive pages) and web-a11y (contrast, keyboard, screen readers). Each card\'s skills show as chips on the board and in the Skills pane.';

// One HTTP call to the board as this card (Host is 127.0.0.1:port, as the board requires). Held calls (a permission ask) end when the process does
function post(S, url, body) {
  return new Promise(res => {
    const data = JSON.stringify(body), r = http.request({ host: '127.0.0.1', port: S.port, path: url, method: 'POST', agent: false, headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data) } }, x => {
      let t = ''; x.setEncoding('utf8'); x.on('data', c => t += c); x.on('end', () => { S.reqs.delete(r); let j = null; try { j = JSON.parse(t); } catch { /* not json */ } res({ code: x.statusCode, j }); });
    });
    S.reqs.add(r); r.on('error', () => { S.reqs.delete(r); res({ code: 0, j: null }); }); r.end(data);
  });
}

// What a turn can do: speak (as the card, or as a subagent under an Agent call), call tools, write files where the session works, and end
function kit(S, pace, stdout) {
  const out = j => { if (!S.dead) stdout.write(JSON.stringify(j) + '\n'); };
  const nap = (k = 1) => new Promise(r => setTimeout(r, pace * k));
  const said = (content, up) => out({ type: 'assistant', session_id: S.sid, parent_tool_use_id: up || null, message: { role: 'assistant', content } });
  // each model call adds tokens: the manager's on its model with its growing context, a subagent's on sonnet
  const spend = (up, outTok) => {
    const m = up ? PRICE.sonnet : S.card === 'boss' || MANAGERS.includes(S.card) ? PRICE.opus : PRICE.sonnet, u = S.use[m.id] ||= { inputTokens: 0, outputTokens: 0, cacheReadInputTokens: 0, cacheCreationInputTokens: 0, costUSD: 0 };
    const add = { inputTokens: up ? 1400 : 900, outputTokens: Math.round(outTok), cacheReadInputTokens: up ? 8000 : 21000 + 1300 * S.calls, cacheCreationInputTokens: S.calls ? (up ? 600 : 300) : 9500 };
    S.calls++; for (const k in add) u[k] += add[k];
    u.costUSD += (add.inputTokens * m.i + add.outputTokens * m.o + add.cacheReadInputTokens * m.r + add.cacheCreationInputTokens * m.w) / 1e6;
  };
  const T = {
    out, nap,
    async say(text, up) { await nap(); spend(up, text.length / 3.6 + 40); said([{ type: 'text', text }], up); },
    async tool(name, input, up) { await nap(0.6); const id = 'toolu_demo_' + crypto.randomBytes(6).toString('hex'); spend(up, 120); said([{ type: 'tool_use', id, name, input }], up); return id; },
    async agent(type, description, prompt) { // the Agent tool: the runner names the subagent from it, and its forwarded lines carry this id
      await nap(); const id = 'toolu_demo_' + crypto.randomBytes(6).toString('hex'); spend(null, 200); S.use[PRICE.sonnet.id] ||= { inputTokens: 0, outputTokens: 0, cacheReadInputTokens: 0, cacheCreationInputTokens: 0, costUSD: 0 };
      const u = S.use[PRICE.sonnet.id]; u.inputTokens += 5200; u.cacheCreationInputTokens += 4800; u.costUSD += (5200 * 3 + 4800 * 3.75) / 1e6; // its own context: its file and skills
      said([{ type: 'tool_use', id, name: 'Agent', input: { subagent_type: type, description, prompt } }]); out({ type: 'system', subtype: 'task_started', tool_use_id: id, subagent_type: type, description });
      return id;
    },
    async write(files, up) { // the files are really written, so the Work pane, Changes and the merge see them
      for (const [rel, t] of Object.entries(files)) { await T.tool('Write', { file_path: rel, content: `(${t.length} characters)` }, up); if (S.dead) return; const f = path.join(S.cwd, ...rel.split('/')); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); }
    },
    async mcp(tool, args) { // a board tool, as server/mcp.js calls it: { ok, text }
      await T.tool('mcp__board__' + tool, args); if (S.dead) return { ok: false, text: 'Stopped.' };
      const r = await post(S, '/api/mcp', { key: S.key, card: S.card, tool, args });
      return r.code === 200 && typeof r.j?.result == 'string' ? { ok: true, text: r.j.result } : { ok: false, text: r.j?.error || 'The board did not answer.' };
    },
    async ask(tool, input) { // a call that needs a permission card: held by the board until You (or, for a lead, the Boss after 10 minutes) decide
      const id = await T.tool(tool, input); if (S.dead) return { behavior: 'deny', message: 'Stopped.' };
      const r = await post(S, '/api/perm', { key: S.key, card: S.card, tool, input, tuid: id });
      return r.code === 200 && r.j?.behavior ? r.j : { behavior: 'deny', message: 'The board did not answer.' };
    },
    done(result) { const u = Object.values(S.use); out({ type: 'result', subtype: 'success', is_error: false, result, session_id: S.sid, num_turns: S.calls, total_cost_usd: u.reduce((a, v) => a + v.costUSD, 0), modelUsage: S.use }); },
  };
  return T;
}

// The Boss: the conversation with You. st: where the script is for this project
async function boss(T, text, st, S) {
  const t = text.trim(), ans = /^Q1 \([^)]*\):\s*(.+)$/m.exec(t)?.[1]?.trim();
  if (/^You accepted your proposal/.test(t) && /research/.test(t) && st.boss === 'proposed') {
    st.research = true; st.boss = 'assigned';
    await T.say('Thanks. Research first, then design.');
    const a = await T.agent('research', 'Look at three fruit-box shops', 'Look at three online shops that sell fruit boxes or a fruit subscription. Write what works and what to avoid into docs/research.md, with three points for the Kiwi shop. Keep it under a page.');
    await T.tool('Skill', { skill: 'market-research' }, a); await T.tool('WebSearch', { query: 'fruit box subscription shop landing page' }, a);
    await T.write(FILES.research, a); await T.say('Done: docs/research.md. Three findings: the price on the first screen, one clear button, and the delivery promise in numbers ("picked Monday, at your door Wednesday").', a);
    const r = await assign(T, st);
    const fin = `research's notes are in docs/research.md. The short version: the price on the first screen, one clear button, the delivery promise in numbers.\n\n${r}\n\nRisk: three alternatives cost more than one. Worth it once, to settle the direction.` + opts(['What is the Design lead doing now?', 'Which one would you pick?']);
    await T.say(fin); return fin;
  }
  if (/^You rejected your proposal/.test(t) && st.boss === 'proposed') {
    st.boss = 'assigned'; const r = await assign(T, st);
    const fin = `Fine, no researcher: design starts from what it knows about fruit shops.\n\n${r}` + opts(['What is the Design lead doing now?']); await T.say(fin); return fin;
  }
  if (/^You (accepted|rejected) your proposal/.test(t) && st.boss === 'letgo') {
    const ok = /^You accepted/.test(t); st.boss = 'ready';
    const fin = (ok ? 'research is off the team and its file is gone; its notes stay in docs/research.md.' : 'Keeping research on the team, then. It costs nothing while nobody calls it, but it does sit in my file.')
      + '\n\nThe landing page is approved and checked. Say merge when you want it in your branch: the board commits the team\'s worktree, merges it into main and makes a run report.' + opts(['Merge it into main', 'What did you decide without me?']);
    await T.say(fin); return fin;
  }
  if (/^Report from design on the task/.test(t)) {
    st.boss = 'review';
    const fin = 'The Design lead showed round 1 in the Work pane: three landing pages (A hero, B catalog first, C story), the kiwi mark, the brief and the basket script. It sent the first kiwi mark back to its illustrator before you saw anything.\n\nLook at them in Work: Compare puts two side by side, and the phone width is worth a look. Then Approve or Send feedback on the item: your answer goes straight to the Design lead, which revises and shows you round 2.\n\nMy view: A is the strongest; B is more a shop page than a landing page. Objection: none of them puts the price on the first screen yet, and the research says that matters.' + opts(['Which one would you pick?', 'What is the Design lead doing now?']);
    await T.say(fin); return fin;
  }
  if (/^Message from design, through the board/.test(t)) { // the lead signed off what You approved: the Boss checks, logs what it decided alone, and trims the team
    await T.say('Good work, thanks. I\'ll check the basket script and take it from here.');
    await T.mcp('log_decision', { what: 'Ship variant A as the landing page; C\'s orchard story becomes the About page later', why: 'A puts the price and one button on the first screen, which the research says sells. One page keeps this merge small; C is not lost.' });
    const p = await T.ask('Bash', { command: 'node --check landing/cart.js', description: 'Check that the basket script parses' });
    let chk = 'You denied node --check, so I read landing/cart.js instead: 18 lines, plain browser JavaScript, no build step.';
    if (p.behavior === 'allow') { // a real syntax check with this Node: it reads the file and runs nothing
      try { cp.execFileSync(process.execPath, ['--check', path.join(S.cwd, 'landing', 'cart.js')], { stdio: 'pipe', timeout: 10000, windowsHide: true }); chk = 'node --check landing/cart.js passed: the basket script parses.'; }
      catch (e) { chk = 'node --check landing/cart.js failed: ' + clip(String(e.stderr || e.message), 200); }
    }
    await T.say(chk);
    // the check went through by Your setting (it changes nothing); a delete always asks You, so the demo shows a card
    const rm = await T.ask('Bash', { command: 'rm landing/b-catalog.html', description: 'Remove variant B, dropped in round 2' });
    if (rm.behavior === 'allow') { try { fs.rmSync(path.join(S.cwd, 'landing', 'b-catalog.html'), { force: true }); } catch { /* gone already */ } await T.say('Removed landing/b-catalog.html: round 2 dropped B, so it would only confuse the merge.'); }
    else await T.say('You kept landing/b-catalog.html, so B goes into the merge too.');
    if (st.research) {
      const r = await T.mcp('propose_team', { members: [], let_go: [{ name: 'research', why: 'Its notes are in docs/research.md and no task ahead needs it; it is one more agent listed in my file.' }], note: 'research was a short-term hire for one task, and that task is done.' });
      st.boss = r.ok ? 'letgo' : 'ready';
      const fin = r.ok ? 'Proposed letting research go; I merge when You say so.' : 'Could not propose the let-go: ' + r.text; await T.say(fin); return fin;
    }
    st.boss = 'ready'; const fin = 'Checked; I merge when You say so.'; await T.say(fin); return fin;
  }
  if (/^Handover from your previous session/.test(t)) return '';
  if (/^You (accepted|rejected) your proposal/.test(t)) { const fin = 'Noted.' + opts(next(st)); await T.say(fin); return fin; }
  // from You
  if (/who is on the team|what can each one do/i.test(t)) { const fin = TEAM + '\n\nIn this demo the Design lead\'s team does the work; the Web lead is there to talk to and to look at.' + opts(next(st)); await T.say(fin); return fin; }
  if (st.boss === 'new') {
    st.boss = 'asked'; st.goal = clip(t, 200);
    const fin = `You want: "${st.goal}". I can do that with the Design lead's team: three real alternatives, reviewed by the lead before you see them, then you pick in the Work pane.\n\nOne thing first, because it steers everything after it: the direction.\n\nAn objection up front: a landing page alone does not sell fruit, so I'll have design show the basket working in the mockups too.` + opts(['Go with your recommendation'], Q1);
    await T.say(fin); return fin;
  }
  if (st.boss === 'asked' && (ans || /recommend/i.test(t))) {
    st.answer = ans || 'Fresh and playful'; st.boss = 'proposed';
    await T.say(`${st.answer} it is. Before design starts, I want facts rather than guesses.`);
    const r = await T.mcp('propose_team', { members: [{ name: 'research', kind: 'agent', description: 'Short-term market researcher: compares competitor shops and writes what works into docs/research.md.', model: 'sonnet', tools: ['Read', 'Write', 'WebSearch', 'WebFetch'], skills: ['market-research'],
      instructions: 'You research the market for the Kiwi shop. Look at shops that sell what we sell, note what works and what to avoid, and write it into docs/research.md: short, concrete, with three points the designers can act on.' }], note: 'A short-term hire for one task: facts about competitor shops before design starts. I will propose letting it go once its notes are in.' });
    const fin = (r.ok ? 'I proposed hiring **research**, a short-term agent of mine that compares three fruit-box shops and writes what works into docs/research.md. It runs on sonnet, so it is cheap. Review it under Needs you: accept it, change its model, or reject it.' : 'I tried to propose a researcher, but the board refused: ' + r.text)
      + '\n\nSuggestion: keep it short-term; I\'ll propose letting it go once its notes are in.\n\nTeam: proposed hiring research for one task.' + opts(['Why a researcher and not the Design lead?', 'What will the Design lead make?']);
    await T.say(fin); return fin;
  }
  if (/\bmerge/i.test(t)) {
    if (st.design !== 'approved') { const fin = 'Not yet: nothing is approved. I merge only work You signed off in the Work pane, so the Design lead\'s round has to be approved first.' + opts(next(st)); await T.say(fin); return fin; }
    await T.say('Merging.');
    const r = await T.mcp('merge_run', { summary: 'Kiwi shop landing page: variants A and C, the kiwi mark and the basket script' });
    if (r.ok) st.boss = 'merged';
    const fin = (r.ok ? `Merged into main. ${clip(r.text, 300)}\n\nThe run report is in this chat and under Changes: turns, tokens and cost per manager, the work you answered, my decision, the hire and the let-go.\n\nNext, if you want it: the Web lead could turn A into the real page with its HTML and accessibility agents.` : `The merge was refused: ${r.text}`)
      + opts(r.ok ? ['What would the Web lead do next?', 'Who is on the team and what can each one do?'] : ['Merge it into main']);
    await T.say(fin); return fin;
  }
  if (/Your team changed .+ and nothing was shown/.test(t)) { await T.say('Not yet.'); return 'Not yet.'; } // the board's show-your-work reminder: a bare "not yet" goes to the board, as a real manager's does
  if (/why.*research/i.test(t)) { const fin = 'The Design lead\'s agents are good at making things, not at looking around. A researcher on sonnet costs little, works once, and gives design three facts to aim at. I would rather spend one small turn on that than a whole design round on a guess.' + opts(next(st)); await T.say(fin); return fin; }
  if (/what will the design lead make/i.test(t)) { const fin = 'Three landing page alternatives on one shared stylesheet (a hero, the catalog first, the orchard story), a kiwi mark, a short brand brief and a small basket script, so the mockups count what you add. The lead reviews each piece before you see it.' + opts(next(st)); await T.say(fin); return fin; }
  if (/which one would you pick/i.test(t)) { const fin = st.design === 'idle' || st.design === 'working' ? 'Nothing to pick from yet: the Design lead is still on round 1.' + opts(next(st)) : 'A, the hero: one promise, the price, one button, and the harvest right under it. C has the better story; I would keep it for an About page. B is a shop page, good later, wrong as the first thing people see.' + opts(next(st)); await T.say(fin); return fin; }
  if (/what did you decide/i.test(t)) { const fin = 'One thing, logged under Decisions in the Activity pane: ship variant A as the landing page, and keep C\'s story for an About page later. Overrule it there if you see it differently.' + opts(next(st)); await T.say(fin); return fin; }
  if (/web lead/i.test(t)) { const fin = 'Build A for real: web-html turns the mockup into the shop\'s page with the real basket, and web-a11y checks contrast, keyboard paths and screen reader names before the Web lead shows it. In this demo the script ends with the merge, so it stays a plan.' + opts(['Who is on the team and what can each one do?']); await T.say(fin); return fin; }
  if (/doing now|status|where are we/i.test(t)) { const fin = status(st) + opts(next(st)); await T.say(fin); return fin; }
  if (st.boss === 'asked') { const fin = 'Before anything else I need the direction: answer the question card (or pick Other and write your own).' + opts(['Go with your recommendation'], Q1); await T.say(fin); return fin; }
  const fin = `This is the demo: I follow a script, so I can't act on "${clip(t, 80)}" for real. ${status(st)}` + opts(next(st)); await T.say(fin); return fin;
}
async function assign(T, st) {
  const r = await T.mcp('assign', { lead: 'design', task: `Make the landing page for the Kiwi shop (an online shop for kiwi fruit, gift boxes and a weekly harvest box). Direction from You: ${st.answer || 'fresh and playful'}.${st.research ? ' Read docs/research.md first.' : ''} Three real alternatives on one shared stylesheet, a kiwi mark that reads at icon size, and the basket counting in the mockups. Review your agents' work, then show every file with show_work.` });
  return r.ok ? 'I assigned the landing page to the Design lead: three alternatives on one stylesheet, a kiwi mark, the basket working. It reviews its agents\' work and shows you the files in the Work pane. On the board, the line to the Design lead pulses while it works.' : 'I could not assign it: ' + r.text;
}
const status = st => ({ new: 'Nothing is under way yet. Tell me what you want built.', asked: 'I am waiting for your answer to the question card.', proposed: 'The hire I proposed waits for you under Needs you.',
  assigned: st.design === 'shown1' ? 'Round 1 is in the Work pane, waiting for your answer.' : 'The Design lead is working on round 1 with its agents.',
  review: st.design === 'shown2' ? 'Round 2 is in the Work pane, waiting for your answer.' : st.design === 'working' ? 'The Design lead is revising.' : 'Round 1 is in the Work pane, waiting for your answer.',
  letgo: 'The work is approved; my let-go proposal waits for you under Needs you, then I merge when you say so.', ready: 'The work is approved and checked; I merge when you say so.', merged: 'The work is merged and the run report is made. The demo\'s script ends here.' })[st.boss] || '';
const next = st => ({ new: ['Make a landing page for the Kiwi shop'], asked: ['Go with your recommendation'], proposed: ['Why a researcher and not the Design lead?'], assigned: ['What is the Design lead doing now?'],
  review: ['Which one would you pick?'], letgo: ['Merge it into main'], ready: ['Merge it into main'], merged: ['What would the Web lead do next?'] })[st.boss] || ['Who is on the team and what can each one do?'];

// The Design lead: runs its agents (one piece goes back once), shows round 1; on feedback from You makes round 2; on approve tells the Boss
async function design(T, text, st) {
  const t = text.trim();
  if (/^Task from the Boss/.test(t)) {
    st.design = 'working';
    await T.say('Taking it. Plan: design-brand writes the brief and the one stylesheet every page shares, design-illus draws the kiwi mark, design-layout builds three different landing pages on top. I review each piece before anyone sees it.');
    const a = await T.agent('design-brand', 'Brand brief and shared stylesheet', `Write landing/brief.md (palette, type, voice, the three pages) and landing/kiwi.css, the one stylesheet every mockup shares. Direction from You: ${st.answer || 'fresh and playful'}.${st.research ? ' Read docs/research.md first.' : ''}`);
    await T.tool('Skill', { skill: 'brand-identity' }, a); if (st.research) await T.tool('Read', { file_path: 'docs/research.md' }, a);
    await T.write(FILES.brand, a); await T.say('Done: landing/brief.md and landing/kiwi.css. Leaf green for actions, lime behind the mark, a cream page, system sans with tight headlines.', a);
    const b = await T.agent('design-illus', 'Kiwi mark', 'Draw the kiwi mark as landing/kiwi-mark.svg: a kiwi slice that reads at 36 px in the header and at 300 px in the hero.');
    await T.tool('Skill', { skill: 'illustration' }, b); await T.write(FILES.markFirst, b); await T.say('Done: landing/kiwi-mark.svg, a flat slice in two greens with a pale core.', b);
    await T.say('Sent the mark back to design-illus: at 36 px it reads as a lime, not a kiwi. It needs the brown fuzzy skin and the ring of black seeds; those are what make a kiwi.');
    const b2 = await T.agent('design-illus', 'Kiwi mark, second try', 'Feedback on landing/kiwi-mark.svg: at 36 px it reads as a lime. Add the brown fuzzy skin and a ring of black seeds around a pale core. Keep it flat.');
    await T.write(FILES.mark, b2); await T.say('Redone: brown skin with a fuzzy edge, 18 seeds in a ring, a pale core. Checked at 36 px: it reads as a kiwi.', b2);
    const c = await T.agent('design-layout', 'Three landing pages', 'Build three different landing page alternatives on landing/kiwi.css with the kiwi mark: A a hero with one promise and one button, B the catalog first, C the orchard story first. Make the basket count in all three (landing/cart.js). Check each at 390 px wide.');
    await T.tool('Skill', { skill: 'frontend-design' }, c); await T.tool('Read', { file_path: 'landing/brief.md' }, c);
    await T.write(FILES.layout, c); await T.say('Done: landing/a-hero.html, b-catalog.html and c-story.html, all on kiwi.css, and cart.js for the basket. Checked each at 390 px wide.', c);
    await T.say('Reviewed: the three pages are really different, they share one stylesheet, and the basket counts. Showing them to the Boss and You.');
    const w = await T.mcp('show_work', { title: 'Landing page', files: ['landing/a-hero.html', 'landing/b-catalog.html', 'landing/c-story.html', 'landing/kiwi-mark.svg', 'landing/brief.md', 'landing/cart.js'], note: 'Three directions on one stylesheet: A hero, B catalog first, C story. The kiwi mark went back once (it read as a lime). Tell me which way to go and what to change.' });
    st.round = 1; st.design = w.ok ? 'shown1' : 'idle';
    const fin = w.ok ? 'Round 1 is shown: three landing pages (A hero, B catalog first, C story), the kiwi mark, the brief and the basket script. I sent the mark back once: it read as a lime at header size. My pick is A; B is more a shop page than a landing page.\n\nTeam: no changes needed.' : 'I could not show the work: ' + w.text;
    await T.say(fin); return fin;
  }
  const fb = /^Feedback from You on "([^"]*)":\n\n([\s\S]*?)\n\nRevise it/.exec(t);
  if (fb && st.round === 1) {
    st.design = 'working';
    await T.say(`Thanks. Your feedback: "${clip(fb[2])}"\n\nFor round 2 I'm keeping the two strongest, A and C, with the price and the free delivery line on the first screen and a calmer green.`);
    const c = await T.agent('design-layout', 'Round 2 of A and C', `Feedback from You on round 1: "${clip(fb[2], 300)}". Revise A and C into landing/r2/: the price and free delivery on the first screen, the basket button up front, the leaf green one step calmer. Keep kiwi.css shared; put round 2's changes in each page.`);
    await T.tool('Read', { file_path: 'landing/a-hero.html' }, c); await T.write(FILES.round2, c);
    await T.say('Done: landing/r2/a-hero.html and r2/c-story.html. The price and free delivery are up front, the basket button is on the first screen of both, the green is one step calmer.', c);
    const w = await T.mcp('show_work', { title: 'Landing page', files: ['landing/r2/a-hero.html', 'landing/r2/c-story.html', 'landing/kiwi-mark.svg'], note: 'Round 2: A and C only, with the price and free delivery on the first screen, a calmer green and the basket button up front. B is dropped: it is a shop page, not a landing page.' });
    st.round = 2; st.design = w.ok ? 'shown2' : 'shown1';
    const fin = (w.ok ? 'Round 2 is in the Work pane: A and C, revised. What changed: the price ("from €4.90 a kilo") and free delivery are on the first screen, the basket button is up front, the green is calmer, and B is gone.\n\n(Demo: round 2 is scripted, so it makes these changes whatever your feedback said.)' : 'I could not show round 2: ' + w.text)
      + '\n\nTeam: no changes needed.' + opts(['What changed since round 1?', 'Why did you drop B?']);
    await T.say(fin); return fin;
  }
  if (fb) { const fin = 'This demo has two scripted rounds, so there is no round 3. Approve round 2 in the Work pane to go on; the Boss takes it from there.' + opts(['What changed since round 1?']); await T.say(fin); return fin; }
  const ok = /^You approved "([^"]*)"/.exec(t);
  if (ok) {
    st.design = 'approved';
    const files = st.round > 1 ? 'landing/r2/a-hero.html, landing/r2/c-story.html' : 'landing/a-hero.html, landing/b-catalog.html, landing/c-story.html';
    const r = await T.mcp('message_manager', { to: 'boss', text: `You approved "${ok[1]}" (round ${st.round}): ${files}, with landing/kiwi.css, landing/kiwi-mark.svg and landing/cart.js. Signed off on my side and ready to merge.` });
    const fin = (r.ok ? 'Thanks: signed off. I told the Boss, which checks it and merges it when you say so.' : 'Thanks: signed off. I could not tell the Boss: ' + r.text) + '\n\nTeam: no changes needed.' + opts(['What changed since round 1?']);
    await T.say(fin); return fin;
  }
  if (/^Handover from your previous session/.test(t)) return '';
  if (/Your team changed .+ and nothing was shown/.test(t)) { await T.say('Not yet.'); return 'Not yet.'; }
  if (/what changed/i.test(t)) { const fin = st.round > 1 ? 'Round 2 keeps A and C. Both now show the price and free delivery on the first screen, put the basket button up front, and use a calmer green; B is dropped. The kiwi mark is the same as in round 1, after its one send-back.' + opts(['Why did you drop B?']) : 'There is only round 1 so far. Send feedback on it in the Work pane and I make round 2.' + opts(['What are you working on?']); await T.say(fin); return fin; }
  if (/drop b/i.test(t)) { const fin = 'B starts with the catalog: good for people who already know they want kiwis, but a landing page has to win over people who do not. It comes back as the shop page later.' + opts(['What changed since round 1?']); await T.say(fin); return fin; }
  const fin = `This is the demo, so I follow a script and can't act on "${clip(t, 80)}" for real. I take tasks from the Boss and answer your feedback in the Work pane. ${st.design === 'idle' ? 'Nothing is assigned to me yet: ask the Boss for a landing page.' : st.design === 'working' ? 'I am working on it now.' : st.design === 'approved' ? 'Your approval is with the Boss.' : 'My latest round is in the Work pane, waiting for your answer.'}`
    + opts(st.round ? ['What changed since round 1?'] : ['Who is on your team?']);
  await T.say(fin); return fin;
}
// Any other card that runs a session (the Web lead): an honest answer, because the script runs through the Boss and the Design lead
async function other(T, text, st, S) {
  if (/^Handover from your previous session/.test(text.trim())) return '';
  const fin = S.card === 'web' ? 'I am the Web lead. My team: web-html (responsive pages from approved mockups) and web-a11y (contrast, keyboard paths and screen reader names). In this demo the script runs through the Boss and the Design lead, so I do not build anything here; in a real run the Boss would assign me variant A once it is approved.' + opts(['What would you need from design?'])
    : `I am ${S.card}. In this demo the script runs through the Boss and the Design lead, so I have nothing scripted to do.`;
  await T.say(fin); return fin;
}

// The spawn stand-in for makeServer: one per session, like the claude CLI. Its card, project and port come from the arguments the board
// gives a real session (--agent, the board MCP server's env in --mcp-config), its folder from cwd. pace: ms between steps (tests use less)
function makeSpawn({ pace = 700 } = {}) {
  const ST = new Map(); // project key -> where its script is; kept while sessions stop and start again (a handover, a restart)
  return (cli, args, o = {}) => {
    const p = new EventEmitter(), stdin = new PassThrough(), stdout = new PassThrough(), stderr = new PassThrough();
    const arg = k => { const i = args.indexOf(k); return i < 0 ? null : args[i + 1]; };
    let env = {}; try { env = JSON.parse(arg('--mcp-config')).mcpServers.board.env; } catch { /* no board tools: it can still talk */ }
    const S = { card: arg('--agent'), key: env.BOARD_KEY, port: +env.BOARD_PORT, cwd: o.cwd || process.cwd(), sid: arg('--resume') || crypto.randomUUID(), dead: false, inited: false, reqs: new Set(), use: {}, calls: 0 };
    const end = () => { if (S.dead) return; S.dead = true; S.reqs.forEach(r => r.destroy()); setImmediate(() => p.emit('exit', 0)); };
    Object.assign(p, { stdin, stdout, stderr, kill: end, args });
    let chain = Promise.resolve(), buf = '';
    stdin.setEncoding('utf8');
    stdin.on('data', d => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); let j; try { j = JSON.parse(l); } catch { continue; } const text = (j.message?.content || []).map(c => c.text || '').join(''); chain = chain.then(() => turn(S, ST, text, pace, stdout)); } });
    stdin.on('finish', end); // the CLI ends when its stdin closes (the runner's retire)
    return p;
  };
}
// What the board puts ahead of a message (From You straight to a lead under the Boss; the Boss's notes from the board) is not what the script answers
const plain = t => { let m; while ((m = /^(From You \(the human\), straight to you[^\n]*|From the board\b[\s\S]*?)\n\n(?=\S)/.exec(t))) t = t.slice(m[0].length); return t; };
async function turn(S, ST, text, pace, stdout) {
  if (S.dead) return; text = plain(text);
  const st = ST.get(S.key) || ST.set(S.key, { boss: 'new', design: 'idle', round: 0, research: false }).get(S.key), T = kit(S, pace, stdout);
  if (!S.inited) { S.inited = true; T.out({ type: 'system', subtype: 'init', session_id: S.sid, cwd: S.cwd, model: MANAGERS.includes(S.card) ? PRICE.opus.id : PRICE.sonnet.id, tools: [] }); }
  let r = '';
  try {
    if (/^Your agent file changed, so a fresh session takes over/.test(text)) { r = `Where it stands: ${S.card === 'boss' ? status(st) : st.design === 'working' ? 'a design round is under way.' : 'nothing is half-done.'}`; await T.say(r); }
    else r = await (S.card === 'boss' ? boss : S.card === 'design' ? design : other)(T, text, st, S);
  } catch (e) { r = 'The demo script failed: ' + e.message; await T.say(r); }
  T.done(r || '');
}

// The demo's data folder, rebuilt from nothing: { dir, key, opts for makeServer, seed(server) }. dir must be inside the temp folder, because it is wiped
const SKILLS = { grilling: 'Interview the user with numbered questions before any work. Each question has a recommended answer.', 'find-skills': 'Find installed skills and plugins that fit a task.', 'verification-before-completion': 'Run the checks before saying something is done, and say how it was checked.',
  'frontend-design': 'Make pages that look designed: type, colour, spacing and hierarchy.', 'brand-identity': 'Set a palette, type and voice, and write them down as a short brief.', copywriting: 'Short, concrete web copy: numbers over adjectives.',
  'responsive-html': 'HTML and CSS that work from 360 px phones to wide screens.', illustration: 'Flat vector illustrations with a clear silhouette.', 'svg-icons': 'SVG marks and icons that read at 16 to 48 px.', accessibility: 'Contrast, keyboard paths, focus and screen reader names (WCAG 2.2 AA).' };
const PSKILLS = { 'kiwi-voice': 'The Kiwi shop\'s voice: warm, short, concrete. Say "at your door in 48 hours", never "super fast".', 'market-research': 'Look at competitors and write what works, what to avoid, and three points to act on.' };
const AGENTS = {
  boss: { description: 'The Boss of Kiwi shop: plans each goal with You, hires and hands work to the leads, merges checked work.', model: 'opus', tools: ['Read', 'Grep', 'Glob', 'Bash'], skills: ['grilling', 'verification-before-completion', 'kiwi-voice', 'brainstorming', 'planning', 'skill-finding', 'reviewing-work', 'deciding-for-you'], instructions: 'Run the Kiwi shop project: an online shop for kiwi fruit, gift boxes and a weekly harvest box. Plan each goal with You, hand design work to the Design lead and build work to the Web lead, and merge only work that is checked.' },
  design: { description: 'Design lead: brand, layout and illustration. Reviews its agents\' work and shows You every mockup.', model: 'opus', tools: ['Read', 'Glob', 'Grep'], skills: ['frontend-design', 'kiwi-voice'], instructions: 'Lead design for the Kiwi shop. Hand each piece to the agent whose skills fit it, review what comes back, send it back with specific feedback until you would sign it off, then show it with show_work.' },
  'design-brand': { description: 'Brand designer: palette, type and voice; writes the brief and the shared stylesheet.', model: 'sonnet', tools: ['Read', 'Write', 'Edit'], skills: ['brand-identity', 'copywriting', 'kiwi-voice'], instructions: 'Set the Kiwi shop\'s palette, type and voice. Write them as a short brief and as the one stylesheet every mockup shares.' },
  'design-layout': { description: 'Layout designer: builds landing page mockups in HTML and CSS, checked at phone width.', model: 'sonnet', tools: ['Read', 'Write', 'Edit', 'Glob'], skills: ['frontend-design', 'responsive-html'], instructions: 'Build landing page mockups in plain HTML on the shared stylesheet. Make real alternatives, not variations of one idea, and check each at 390 px wide.' },
  'design-illus': { description: 'Illustrator: draws marks and icons as SVG that read at small sizes.', model: 'sonnet', tools: ['Read', 'Write'], skills: ['illustration', 'svg-icons'], instructions: 'Draw the Kiwi shop\'s mark and icons as flat SVG. Check each at 36 px: it must still read as what it is.' },
  web: { description: 'Web lead: turns approved designs into real, accessible pages.', model: 'opus', tools: ['Read', 'Glob', 'Grep', 'Bash'], skills: ['frontend-design', 'accessibility'], instructions: 'Lead the build of the Kiwi shop\'s pages from approved designs. Review your agents\' work for accessibility and phone widths before you show it.' },
  'web-html': { description: 'HTML developer: builds responsive pages from approved mockups.', model: 'sonnet', tools: ['Read', 'Write', 'Edit', 'Bash'], skills: ['responsive-html'], instructions: 'Turn approved mockups into the shop\'s real pages: semantic HTML, the shared stylesheet, no framework.' },
  'web-a11y': { description: 'Accessibility checker: contrast, keyboard paths and screen reader names.', model: 'sonnet', tools: ['Read', 'Grep'], skills: ['accessibility'], instructions: 'Check every page for contrast, keyboard paths, visible focus and screen reader names, and say exactly what to fix.' },
};
const BOARD = { cards: { you: 'you', boss: 'boss', design: 'lead', 'design-brand': 'agent', 'design-layout': 'agent', 'design-illus': 'agent', web: 'lead', 'web-html': 'agent', 'web-a11y': 'agent' },
  parent: { boss: 'you', design: 'boss', 'design-brand': 'design', 'design-layout': 'design', 'design-illus': 'design', web: 'boss', 'web-html': 'web', 'web-a11y': 'web' }, pos: {}, full: { design: true, web: true } }; // full: Load my setup, so the agents' personal skills load
function setup({ dir = path.join(os.tmpdir(), 'agent-board-demo'), pace } = {}) {
  const rel = path.relative(os.tmpdir(), path.resolve(dir));
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) throw new Error('The demo folder must be inside the temp folder: it is wiped at each start.');
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  process.env.DATA_DIR = dir; // write.js logs agent file writes here, never next to the code
  const put = (f, t) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, typeof t == 'string' ? t : JSON.stringify(t)); };
  const skill = (d, n, desc) => put(path.join(d, n, 'SKILL.md'), `---\nname: ${n}\ndescription: ${desc}\n---\n\n# ${n}\n\n${desc}\n\n(A demo skill: the board lists it, counts its weight and gives it to cards; no model reads it.)\n`);
  const P = { desk: path.join(dir, 'desk'), config: path.join(dir, 'config.json') }, root = path.join(dir, 'projects'), proj = path.join(root, NAME);
  put(P.config, { lastKnownAccountUuid: 'demo' });
  put(path.join(P.desk, 'demo', 'demo', 'local_demo.json'), { sessionId: 'local_demo', folderPlace: 'demo', cwd: proj, title: 'Kiwi shop' }); // what Claude Desktop keeps per session: the board lists the project from it
  put(path.join(proj, 'README.md'), '# Kiwi shop\n\nAn online shop for kiwi fruit, gift boxes and a weekly harvest box. (The Agent Board demo project.)\n');
  for (const [n, d] of Object.entries(PSKILLS)) skill(path.join(proj, '.claude', 'skills'), n, d);
  for (const [n, d] of Object.entries(SKILLS)) skill(path.join(dir, 'skills'), n, d);
  try { // a git repo with a commit, so the team gets a board worktree and merge_run works; without git the team works in the folder and a merge is refused
    const git = (...a) => cp.execFileSync('git', ['-c', 'user.name=Agent Board demo', '-c', 'user.email=demo@localhost', ...a], { cwd: proj, stdio: 'pipe', windowsHide: true });
    git('init', '-q', '-b', 'main'); git('add', '.'); git('commit', '-qm', 'Start the Kiwi shop');
  } catch { /* no git */ }
  const { proj: keyOf } = require('./projects'), key = keyOf(proj);
  // The team through the board's own routes: each agent file is previewed and written with the hash it was reviewed with, like a write from the page
  async function seed(server) {
    const port = server.address().port, S = { port, reqs: new Set() }, get = u => new Promise((res, rej) => http.get({ host: '127.0.0.1', port, path: u, agent: false }, x => { let t = ''; x.on('data', c => t += c); x.on('end', () => res(JSON.parse(t))); }).on('error', rej));
    const g = await get('/api/board?key=' + encodeURIComponent(key));
    const b = await post(S, '/api/board', { key, board: BOARD, base: JSON.stringify(g.board) }); if (b.code !== 200) throw new Error('demo board: ' + JSON.stringify(b.j));
    for (const [id, fields] of Object.entries(AGENTS)) {
      const v = await post(S, '/api/agent/preview', { key, id, fields }); if (v.code !== 200) throw new Error(`demo ${id}: ${JSON.stringify(v.j)}`);
      const w = await post(S, '/api/agent/write', { key, id, fields, hash: v.j.hash, after: v.j.after }); if (w.code !== 200) throw new Error(`demo ${id}: ${JSON.stringify(w.j)}`);
    }
    // what to try first, said by the board as the first line of the feed; then the Boss's opener, so its next steps show above the message box
    server.runner.say(key, { from: 'board', to: 'you', kind: 'note', text: 'This is the demo. The team is simulated by the board: no Claude session runs and no usage is spent, and everything happens in a temporary folder that is rebuilt at each start. Try first: tell the Boss what you want (for example a landing page for the shop), answer its question card, accept its hire, then look at the work in the Work pane and approve it or send feedback.' });
    server.runner.say(key, { from: 'boss', to: 'you', text: `Hi, I am the Boss of ${NAME}: an online shop for kiwi fruit, gift boxes and a weekly harvest box. ${TEAM}\n\nTell me what you want built.` + opts(['Make a landing page for the Kiwi shop', 'Who is on the team and what can each one do?']) });
  }
  return { dir, key, proj, seed, opts: { P, file: path.join(dir, 'board.json'), root, skills: { skills: path.join(dir, 'skills'), plugins: path.join(dir, 'plugins.json') }, spawn: makeSpawn({ pace }), demo: true } };
}
// node server/board.js --demo: the board on its own port (8791, PORT overrides), so it never meets the real one on 8790
function main() {
  const { makeServer } = require('./board'), D = setup(), s = makeServer(D.opts), port = +process.env.PORT || PORT;
  process.on('exit', () => s.runner.stopAll()); process.on('SIGINT', () => process.exit(0));
  if (process.argv.includes('--exit-when-idle')) { let last = Date.now(); s.on('request', () => { last = Date.now(); }); setInterval(() => { if (Date.now() - last > 90e3) process.exit(0); }, 10e3).unref(); } // as the real board: start-demo.cmd's window closed
  s.listen(port, '127.0.0.1', () => D.seed(s).then(() => console.log(`Agent Board demo: http://127.0.0.1:${s.address().port}/next (data in ${D.dir}, rebuilt at each start)`), e => { console.error('The demo could not start: ' + e.message); process.exit(1); }));
}
module.exports = { makeSpawn, setup, main, PORT };
