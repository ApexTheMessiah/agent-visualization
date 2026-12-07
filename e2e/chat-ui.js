// Playwright checks for the chat upgrades, in the first column and in Split's second where they apply: message Copy and Quote (hover and
// keyboard), code blocks (Copy, folded past 40 lines), Markdown tables, links, italics, quotes and task items, day lines and New, Jump to
// latest, Stop next to Send, drafts that survive a reload, the Up arrow, the / prompt menu, and rows that a redraw keeps (selection included).
// Talk is seeded with the runner's say() (as the board writes a line), with times in the past for the day lines.
const fs = require('fs'), path = require('path'), { start } = require('./fixture');
const SHOTS = path.join(__dirname, 'shots'); fs.mkdirSync(SHOTS, { recursive: true });
const assert = (c, m) => { if (!c) throw new Error('FAILED: ' + m); console.log('ok -', m); };
(async () => {
  const F = await start({});
  const say = o => F.server.runner.say(F.KEY, o), day = 864e5, noon = new Date(); noon.setHours(12, 0, 0, 0); const T0 = noon.getTime();
  const code = Array.from({ length: 50 }, (_, i) => `line ${i + 1}`).join('\n');
  const MD = `## Plan\n\nRead the [spec](https://example.com/spec) and *mind* the \`api\`. Not [this](javascript:alert(1)).\n\n| Card | Tokens | Cost |\n|:---|---:|---:|\n| **Boss** | 412k | $3.10 |\n| Design lead | 98k | $0.74 |\n\n> Quoted note from the brief\n\n- [x] Landing page\n- [ ] Pricing page\n\n\`\`\`js\n${code}\n\`\`\``;
  say({ from: 'boss', to: 'you', text: MD, t: T0 - 3 * day });
  say({ from: 'you', to: 'boss', text: 'First question for the Boss', t: T0 - day });
  const mid = say({ from: 'boss', to: 'you', text: 'An answer from yesterday.', t: T0 - day + 60000 });
  say({ from: 'boss', to: 'you', text: 'Since you looked: the landing page is done.\n\n```options\n> Show me the landing page\n> Plan the pricing page\n```', t: Date.now() - 60000 });
  say({ from: 'design', to: 'you', text: 'Design lead here: the icons are drawn.', t: T0 - day });
  say({ from: 'design', to: 'you', text: 'The icon set:\n\n' + Array.from({ length: 30 }, (_, i) => `- Icon ${i + 1}: drawn at 24 px`).join('\n'), t: T0 - day + 500 });
  say({ from: 'you', to: 'design', text: 'About design-icons: make the icons bigger', t: T0 - day + 1000 });
  say({ from: 'design', to: 'you', text: 'Bigger icons are next.', t: Date.now() - 30000 });
  const { chromium } = require('playwright');
  const br = await chromium.launch(), ctx = await br.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, permissions: ['clipboard-read', 'clipboard-write'] }), pg = await ctx.newPage();
  const errs = []; pg.on('console', m => { if (m.type() === 'error') errs.push(m.text()); }); pg.on('pageerror', e => errs.push(String(e)));
  const shot = n => pg.screenshot({ path: path.join(SHOTS, 'chat-' + n + '.png') });
  const feed = async () => (await F.call('GET', '/api/feed?key=' + encodeURIComponent(F.KEY))).j.items;
  const clip = async () => (await pg.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, '\n'); // the Windows clipboard hands back CRLF
  const act = () => pg.evaluate(() => document.activeElement.id || document.activeElement.className);
  try {
    await pg.goto(F.base + '/next'); await pg.evaluate(([k, n]) => { localStorage.setItem('board.pane', 'none'); localStorage.setItem('board.project', k); localStorage.setItem('board.seen.' + k + ':boss', String(n)); }, [F.KEY, mid.n]);
    await pg.reload(); await pg.waitForSelector('#tmsgs .fi', { timeout: 30000 }); await pg.waitForTimeout(1500);
    // (i) day lines and New
    const seps = await pg.locator('#tmsgs .dsep').allTextContents();
    assert(seps.length === 3 && seps[1] === 'Yesterday' && seps[2] === 'Today' && !/Today|Yesterday/.test(seps[0]), 'day lines: a date, Yesterday, Today ' + JSON.stringify(seps));
    assert(await pg.locator('#tmsgs .newd').count() === 1 && /Since you looked/.test(await pg.locator('#tmsgs .newd + li').textContent()), 'New sits above the first message since the last look');
    assert(+(await pg.evaluate(k => localStorage.getItem('board.seen.' + k + ':boss'), F.KEY)) > mid.n, 'what shows at the end counts as seen');
    // (c) Markdown
    const m0 = pg.locator('#tmsgs .fi', { hasText: 'Plan' }).first();
    assert(await m0.locator('.mdt table thead th').count() === 3 && await m0.locator('.mdt tbody tr').count() === 2 && await m0.locator('th').nth(2).evaluate(e => e.style.textAlign) === 'right', 'a real table with header cells and alignment');
    assert(await m0.locator('.mdt').evaluate(e => getComputedStyle(e).overflowX) === 'auto' && await m0.locator('.mdt').getAttribute('tabindex') === '0', 'the table scrolls sideways in its own box, reachable by keyboard');
    const a = m0.locator('a'); assert(await a.count() === 1 && await a.getAttribute('href') === 'https://example.com/spec' && await a.getAttribute('target') === '_blank' && await a.getAttribute('rel') === 'noopener noreferrer' && await a.textContent() === 'spec', 'an https link shows its text and opens in a new tab');
    assert(/\[this\]\(javascript:alert\(1\)\)/.test(await m0.textContent()), 'a javascript: link stays plain text');
    assert(await m0.locator('em').textContent() === 'mind' && /Quoted note/.test(await m0.locator('blockquote').textContent()), 'italics and a blockquote');
    assert(JSON.stringify(await m0.locator('.tkb').evaluateAll(l => l.map(e => e.getAttribute('aria-label')))) === '["Done","Not done"]', 'task items show their state with a name');
    // (b) code block
    const cb = m0.locator('.cb'); assert((await cb.locator('pre').textContent()).split('\n').length === 20 && await cb.locator('.cbh span').first().textContent() === 'js', 'a 50-line block shows 20 lines and its language');
    const sa = cb.getByRole('button', { name: 'Show all 50 lines' }); assert(await sa.getAttribute('aria-expanded') === 'false', 'Show all 50 lines, collapsed');
    await sa.click(); assert((await cb.locator('pre').textContent()).split('\n').length === 50 && await cb.locator('.cbf button').getAttribute('aria-expanded') === 'true', 'Show all opens it in place');
    await cb.getByRole('button', { name: 'Copy code' }).click(); await pg.waitForTimeout(150);
    assert(await clip() === code && /Copied/.test(await cb.getByRole('button', { name: 'Copy code' }).textContent()), 'Copy code copies the whole block and says so');
    // a redraw keeps rows (and an open block, and a selection)
    await pg.evaluate(() => { document.querySelector('#tmsgs .fi').__mark = 1; const p = [...document.querySelectorAll('#tmsgs .ft p')].find(e => /An answer from yesterday/.test(e.textContent)), r = document.createRange(); r.setStart(p.firstChild, 3); r.setEnd(p.firstChild, 9); getSelection().removeAllRanges(); getSelection().addRange(r); });
    await pg.evaluate(() => render()); await pg.waitForTimeout(1500);
    assert(await pg.evaluate(() => document.querySelector('#tmsgs .fi').__mark === 1 && getSelection().toString() === 'answer'), 'render() and polls keep the rows: same nodes, the selection survives');
    assert((await cb.locator('pre').textContent()).split('\n').length === 50, 'the opened block stays open');
    // (a) Quote the selection, Copy a message, keyboard
    const m2 = pg.locator('#tmsgs .fi', { hasText: 'An answer from yesterday' });
    await m2.hover(); await pg.waitForTimeout(250); assert(await m2.locator('.macts').evaluate(e => getComputedStyle(e).opacity) === '1', 'hover shows the message actions');
    await m2.getByRole('button', { name: 'Quote in the message box' }).click();
    assert(await pg.inputValue('#ttext') === '> answer\n\n' && await act() === 'ttext', 'Quote puts the selected text as a quote in this column\'s box, focus there');
    await pg.fill('#ttext', ''); await pg.evaluate(() => getSelection().removeAllRanges());
    await m2.getByRole('button', { name: 'Copy message as Markdown' }).focus(); await pg.mouse.move(0, 0); await pg.waitForTimeout(250);
    assert(await m2.locator('.macts').evaluate(e => getComputedStyle(e).opacity) === '1', 'keyboard focus shows them too');
    await pg.keyboard.press('Enter'); await pg.waitForTimeout(150); assert(await clip() === 'An answer from yesterday.', 'Copy copies the message');
    await m0.getByRole('button', { name: 'Copy message as Markdown' }).click(); await pg.waitForTimeout(150); assert(await clip() === MD, 'as Markdown, as written');
    const opt = pg.locator('#tmsgs .fi', { hasText: 'Since you looked' }); await opt.getByRole('button', { name: 'Copy message as Markdown' }).click(); await pg.waitForTimeout(150);
    assert(await clip() === 'Since you looked: the landing page is done.', 'without the options block the chat hides');
    await opt.getByRole('button', { name: 'Quote in the message box' }).click(); assert(await pg.inputValue('#ttext') === '> Since you looked: the landing page is done.\n\n', 'Quote with no selection quotes the whole message');
    // (f) drafts
    await pg.fill('#ttext', 'A draft for the Boss'); await pg.reload(); await pg.waitForSelector('#tmsgs .fi'); await pg.waitForTimeout(1200);
    assert(await pg.inputValue('#ttext') === 'A draft for the Boss', 'the draft survives a reload');
    assert(await pg.locator('#tmsgs .newd').count() === 0, 'after a look, no New line on the next visit');
    // (g) Up arrow
    await pg.fill('#ttext', ''); await pg.focus('#ttext'); await pg.keyboard.press('ArrowUp');
    assert(await pg.inputValue('#ttext') === 'First question for the Boss', 'Up in an empty box brings back the last message to this card');
    await pg.keyboard.press('ArrowUp'); assert(await pg.inputValue('#ttext') === 'First question for the Boss', 'and not when the box has text');
    // (h) the / menu
    await pg.fill('#ttext', ''); const n0 = (await feed()).length;
    await pg.keyboard.type('/'); await pg.waitForTimeout(100);
    const lb = pg.locator('#tslash'); const opts = await lb.locator('[role=option]').allTextContents(), gs = await lb.locator('.slg').allTextContents();
    const row = await pg.locator('#tchips button').allTextContents();
    assert(await lb.isVisible() && await lb.getAttribute('role') === 'listbox' && opts[0] === 'Show me the landing page' && opts[1] === 'Plan the pricing page' && opts.includes('Status: where does the work stand?') && opts.includes('What did you decide alone?'), 'typing / opens the prompt menu: the Boss\'s next steps, then starters, then the team prompts ' + JSON.stringify(opts));
    assert(row.every(t => opts.includes(t)) && new Set(opts.map(t => t.toLowerCase())).size === opts.length, 'it holds what the chips row above the box offers, each prompt once');
    assert(await lb.locator('[role=group]').count() === gs.length && /^Suggested by/.test(gs[0]) && gs.includes('Try') && gs[gs.length - 1] === 'Prompts', 'in named groups ' + JSON.stringify(gs));
    assert(await pg.getAttribute('#ttext', 'aria-activedescendant') === 'ts-o0' && await pg.getAttribute('#ts-o0', 'aria-selected') === 'true', 'the first is active, the focus stays in the box');
    await pg.keyboard.press('ArrowDown'); await pg.keyboard.press('ArrowDown'); assert(await pg.getAttribute('#ttext', 'aria-activedescendant') === 'ts-o2', 'arrows move the active option');
    await pg.keyboard.press('ArrowUp'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(600);
    assert(await pg.inputValue('#ttext') === opts[1] && await lb.isHidden() && (await feed()).length === n0, 'Enter fills the box and does not send');
    await pg.fill('#ttext', ''); await pg.keyboard.type('/sugg'); assert((await lb.locator('[role=option]').allTextContents()).every(t => /sugg/i.test(t)) && (await lb.locator('[role=option]').allTextContents()).includes('Suggest skills for your team'), 'typing narrows it');
    await pg.keyboard.press('Escape'); assert(await lb.isHidden() && await pg.getAttribute('#ttext', 'aria-activedescendant') === null && await act() === 'ttext', 'Escape closes it, focus stays in the box');
    await pg.keyboard.type('s'); assert(await lb.isHidden(), 'and it stays closed while the / is there');
    await pg.fill('#ttext', ''); await pg.keyboard.type('/'); await pg.keyboard.press('Control+Enter'); await pg.waitForTimeout(600); assert((await feed()).length === n0, 'Ctrl+Enter in the open menu does not send either');
    await pg.keyboard.press('Escape');
    // (d) Stop: a fake session never ends its turn, so after a send the Boss is working
    await pg.fill('#ttext', 'Please start'); await pg.click('#tgo'); await pg.waitForTimeout(2500);
    assert(await pg.inputValue('#ttext') === '' && await pg.evaluate(k => localStorage.getItem('board.draft.' + k + ':boss'), F.KEY) === null, 'sent: the box and its draft are cleared');
    assert(await pg.locator('#tstop').isVisible() && await pg.locator('#tstop').getAttribute('aria-label') === 'Stop The Boss\'s current turn' || /Stop .*current turn/.test(await pg.locator('#tstop').getAttribute('aria-label')), 'Stop shows next to Send while the Boss works');
    await pg.evaluate(() => document.querySelector('#tstop').scrollIntoView()); await shot('stop');
    await pg.focus('#tstop'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(2500);
    assert((await feed()).some(i => /^Stopped boss/.test(i.text)) && await pg.locator('#tstop').isHidden() && await act() === 'ttext', 'Stop stops the turn, then hides; focus goes to the box');
    // (e) Jump to latest
    await pg.evaluate(() => { $('tscroll').scrollTop = 0; }); await pg.waitForTimeout(300);
    assert(await pg.locator('#tjump').isVisible() && await pg.locator('#tjump').textContent() === 'Jump to latest', 'scrolled up: Jump to latest');
    say({ from: 'boss', to: 'you', text: 'News one' }); say({ from: 'boss', to: 'you', text: 'News two' }); await pg.waitForTimeout(2200);
    assert(await pg.evaluate(() => $('tscroll').scrollTop) < 50 && await pg.locator('#tjump').textContent() === 'Jump to latest · 2 new', 'new talk does not move the chat; it counts on the button');
    await shot('jump');
    await pg.click('#tjump'); await pg.waitForTimeout(1200);
    assert(await pg.locator('#tjump').isHidden() && await act() === 'ttext' && await pg.evaluate(() => { const s = $('tscroll'); return s.scrollHeight - s.scrollTop - s.clientHeight < 40; }), 'Jump goes to the end, then hides; focus in the box');
    await shot('main');
    // ---- the second column (Split) through the same functions
    await pg.locator('#splitb').click(); await pg.waitForTimeout(150); await pg.keyboard.press('Enter'); await pg.waitForSelector('.talk2'); await pg.waitForTimeout(1200);
    const C2 = pg.locator('.talk2');
    assert(/Design lead/.test(await C2.locator('h2').textContent()) && JSON.stringify(await C2.locator('.dsep').allTextContents()) === '["Yesterday","Today"]', 'the second column has its day lines');
    const d1 = C2.locator('.fi', { hasText: 'Design lead here' }); await d1.hover(); await pg.waitForTimeout(250);
    assert(await d1.locator('.macts').evaluate(e => getComputedStyle(e).opacity) === '1', 'its messages have the actions');
    await pg.fill('#ttext', 'main box stays');
    await d1.getByRole('button', { name: 'Quote in the message box' }).click();
    assert(await pg.inputValue('#ttext2') === '> Design lead here: the icons are drawn.\n\n' && await pg.inputValue('#ttext') === 'main box stays' && await act() === 'ttext2', 'Quote in the second column fills the second box only');
    await pg.fill('#ttext2', ''); await pg.focus('#ttext2'); await pg.keyboard.press('ArrowUp');
    assert(await pg.inputValue('#ttext2') === 'About design-icons: make the icons bigger', 'Up recalls the last message to the Design lead');
    await pg.fill('#ttext2', ''); await pg.keyboard.type('/'); assert(await pg.locator('#tslash2').isVisible() && await pg.locator('#tslash2 [role=option]').count() === 5 && JSON.stringify(await pg.locator('#tslash2 .slg').allTextContents()) === '["Prompts"]' && await pg.locator('.talk2 .chips button').count() > 0 && await pg.getAttribute('#ttext2', 'aria-activedescendant') === 'ts2-o0', 'the / menu in the second box: the five prompts only, as its starters already show in the row above the box');
    await pg.keyboard.press('End'); await pg.keyboard.press('ArrowUp'); await pg.keyboard.press('Enter');
    assert(await pg.inputValue('#ttext2') === 'What did you decide alone?' && await pg.locator('#tslash2').isHidden(), 'Up wraps to the last prompt; Enter fills the second box');
    await pg.fill('#ttext2', 'Second draft'); await pg.reload(); await pg.waitForSelector('.talk2'); await pg.waitForTimeout(1500);
    assert(await pg.inputValue('#ttext2') === 'Second draft' && await pg.inputValue('#ttext') === 'main box stays', 'both drafts survive a reload');
    await pg.fill('#ttext2', 'Go on'); await pg.locator('#ttext2').press('Control+Enter'); await pg.waitForTimeout(2500);
    assert(await C2.locator('.stopb').isVisible() && /Design lead/.test(await C2.locator('.stopb').getAttribute('aria-label')), 'Stop in the second column while the Design lead works');
    await pg.evaluate(() => { SP.c.scroll.scrollTop = 0; }); await pg.waitForTimeout(200);
    say({ from: 'design', to: 'you', text: 'A design note' }); await pg.waitForTimeout(2200);
    assert(/Jump to latest · 1 new/.test(await C2.locator('.jump').textContent()) && await pg.locator('#tjump').isHidden(), 'Jump to latest counts in the second column only');
    await shot('split');
    await C2.locator('.jump').click(); await pg.waitForTimeout(1000); assert(await C2.locator('.jump').isHidden() && await act() === 'ttext2', 'and goes to its end');
    await C2.locator('.stopb').click(); await pg.waitForTimeout(2500); assert(await C2.locator('.stopb').isHidden() && (await feed()).some(i => /^Stopped design/.test(i.text)), 'Stop in the second column stops the Design lead');
    // effort: under the box, for the manager this column talks to; saved with the board, one undo step
    assert(await pg.locator('#tsay .eff').isVisible() && await pg.locator('#tsay .eff').getAttribute('aria-label') === 'Effort for Boss' && await pg.inputValue('#tsay .eff') === '', 'Effort under the first box, for the Boss, default');
    await pg.selectOption('#tsay .eff', 'high'); await pg.waitForTimeout(1500);
    const bj = (await F.call('GET', '/api/board?key=' + encodeURIComponent(F.KEY))).j.board;
    assert(bj.effort?.boss === 'high' && /Undo: effort high for Boss/.test(await pg.locator('#undob').getAttribute('title') || await pg.locator('#undob').getAttribute('aria-label') || ''), 'saved with the board, as an undo step');
    assert(await C2.locator('.eff').getAttribute('aria-label') === 'Effort for Design lead' && await C2.locator('.eff').inputValue() === '', 'the second column has its own manager\'s');
    // looks: light and dark, 1440 and 980
    await pg.evaluate(() => $('themeb').click()); await pg.waitForTimeout(300); await shot('split-dark');
    await pg.locator('[data-f="split:x"]').click(); await pg.waitForTimeout(300);
    await pg.evaluate(() => { [...document.querySelectorAll('#tmsgs .fi')].find(e => /Plan/.test(e.textContent)).scrollIntoView(); }); await pg.waitForTimeout(300); await shot('md-dark');
    await pg.fill('#ttext', ''); await pg.focus('#ttext'); await pg.keyboard.type('/'); await shot('slash-dark');
    await pg.setViewportSize({ width: 980, height: 900 }); await pg.waitForTimeout(400); await shot('980-dark');
    await pg.keyboard.press('Escape'); await pg.evaluate(() => $('themeb').click()); await pg.waitForTimeout(300);
    await pg.evaluate(() => { [...document.querySelectorAll('#tmsgs .fi')].find(e => /Plan/.test(e.textContent)).scrollIntoView(); }); await shot('980-light');
    await pg.setViewportSize({ width: 1440, height: 900 }); await pg.waitForTimeout(300); await shot('md-light');
    // attach and @: a line in the box names the attached file; @ lists the project's files
    await pg.locator('[data-f="r:boss"]').click(); await pg.waitForTimeout(300); await pg.fill('#ttext', 'Look at this');
    await pg.setInputFiles('#tsay input[type=file]', { name: 'my logo.png', mimeType: 'image/png', buffer: Buffer.from('PNG!') }); await pg.waitForTimeout(800);
    assert(/^Look at this\nAttached file: \.scratch\/attach\/[a-z0-9]+-my-logo\.png\n$/.test(await pg.inputValue('#ttext')) && await pg.locator('#tsay .att').getAttribute('aria-label') === 'Attach files', 'Attach: the file is saved and a line in the box names it');
    await pg.fill('#ttext', ''); await pg.focus('#ttext'); await pg.keyboard.type('Read @boss'); await pg.waitForTimeout(1200);
    const ao = await pg.locator('#tslash [role=option]').allTextContents(); await shot('at'); assert(await pg.locator('#tslash').getAttribute('aria-label') === 'Files', 'the list is named Files');
    assert(ao.includes('.claude/agents/boss.md') && /Files in the project/.test(await pg.locator('#tslash').innerText()) && !ao.some(t => t.startsWith('.scratch/')), '@ lists the project\'s files by name: ' + ao.join(', '));
    await pg.keyboard.press('Enter'); assert(await pg.inputValue('#ttext') === 'Read .claude/agents/boss.md ' && await pg.locator('#tslash').isHidden(), 'Enter puts the path in place of the @word');
    await pg.keyboard.type('@zzqq'); await pg.waitForTimeout(300); assert(await pg.locator('#tslash').isHidden(), 'nothing matches: no menu');
    await pg.fill('#ttext', '');
    // Desktop's keys the browser leaves to the page
    await pg.focus('#ttext'); await pg.keyboard.press('Control+/'); await pg.waitForTimeout(300);
    assert(await pg.locator('#keysdlg').isVisible() && /Alt\s*\+\s*N\s*New project/.test(await pg.locator('#keysl').innerText()), 'Ctrl+/ opens the shortcuts, also from the message box, and lists the new keys');
    await pg.keyboard.press('Escape'); await pg.waitForTimeout(200);
    const cur = () => pg.evaluate(() => document.querySelector('.trow .row[aria-current=true]')?.dataset.f);
    await pg.locator('[data-f="r:boss"]').click(); await pg.waitForTimeout(300); await pg.keyboard.press('Alt+ArrowDown'); await pg.waitForTimeout(400);
    assert(await cur() === 'r:design' && /Design lead/.test(await pg.locator('#tlabel').textContent()), 'Alt+Down: the next card in the list, its chat');
    await pg.keyboard.press('Alt+ArrowUp'); await pg.waitForTimeout(400); assert(await cur() === 'r:boss', 'Alt+Up: back');
    await pg.keyboard.press('Alt+n'); await pg.waitForTimeout(400); assert(await pg.locator('#npname').isVisible(), 'Alt+N: New project');
    // the context meter: how full the talking session's context was after its last turn (from the session store, as the runner keeps it)
    await pg.keyboard.press('Escape'); await pg.locator('[data-f="r:boss"]').click(); await pg.waitForTimeout(400);
    assert(await pg.locator('#tctx').isHidden(), 'no meter before a turn has ended');
    F.edit(d => { (d.sessions[F.KEY] ||= {}).boss = { hash: '', sid: 's-ctx', ctx: { used: 170000, max: 200000 } }; }); await pg.waitForTimeout(3500);
    assert(await pg.locator('#tctx').isVisible() && await pg.locator('#tctx .ctxt').textContent() === 'Context 85%' && await pg.locator('#tctx').getAttribute('aria-valuenow') === '85' && /170k of 200k/.test(await pg.locator('#tctx').getAttribute('title')) && /hi/.test(await pg.locator('#tctx').getAttribute('class')), 'the Boss\'s chat shows Context 85%, marked as nearly full, with the tokens in its title');
    await pg.locator('[data-f="r:design"]').click(); await pg.waitForTimeout(400); assert(await pg.locator('#tctx').isHidden(), 'a lead without a finished turn shows none');
    await pg.locator('[data-f="r:boss"]').click(); await pg.waitForTimeout(400);
    // scheduled messages: to the Boss or a lead, once, daily, weekdays or a weekday; pause, resume, delete
    await pg.click('#schb'); await pg.waitForSelector('#schdlg[open]');
    assert(JSON.stringify(await pg.locator('#schto option').allTextContents()) === '["Boss","Design lead"]' && await pg.evaluate(() => document.activeElement.id) === 'schtext', 'it opens on the message, for the Boss and the leads that report up to You');
    await pg.selectOption('#schrep', 'week'); assert(await pg.locator('#schdw').isVisible(), 'Every week asks for the day');
    await pg.selectOption('#schdow', '1'); await pg.fill('#schat', '08:30'); await pg.fill('#schtext', 'What did the team finish last week?'); await pg.click('#schadd'); await pg.waitForSelector('#schl li .sct');
    assert(/To Boss · Every Monday at 08:30 · Next Mon/.test(await pg.locator('#schl li').first().textContent()) && await pg.inputValue('#schtext') === '' && await pg.locator('#schn').textContent() === '1', 'Add lists it with its next time and counts it in the sidebar');
    await shot('scheduled');
    const sid = (await F.call('GET', '/api/sched?key=' + encodeURIComponent(F.KEY))).j.items[0].id;
    await pg.click(`[data-f="scp:${sid}"]`); await pg.waitForTimeout(300); assert(/Paused/.test(await pg.locator('#schl li').first().textContent()) && await pg.locator('#schn').isHidden(), 'Pause');
    await pg.click(`[data-f="scp:${sid}"]`); await pg.waitForTimeout(300); assert(/Next Mon/.test(await pg.locator('#schl li').first().textContent()), 'Resume');
    await pg.click(`[data-f="scd:${sid}"]`); await pg.waitForTimeout(300); assert(/None yet/.test(await pg.locator('#schl').textContent()), 'Delete');
    await pg.keyboard.press('Escape'); await pg.waitForTimeout(200); assert(await pg.evaluate(() => document.activeElement.id) === 'schb', 'Escape closes it, back on Scheduled');
    assert(!errs.length, 'no console errors ' + errs.join('\n'));
    console.log('ALL OK');
  } catch (e) { console.error(e, errs); process.exitCode = 1; await shot('fail'); }
  await br.close(); F.close(); setTimeout(() => process.exit(), 100);
})();
