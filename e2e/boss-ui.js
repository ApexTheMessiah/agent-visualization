// Playwright checks for "the Boss stands in for You" on /next: the Ask me about level (Decisions and the Boss's profile), the built-in
// skills (the Library's Built in group, the offer to an older Boss file through the review), a lead's suggestion on shown work, and
// Ask the Boss what it thinks on a lead's waiting proposal and on shown work (drafts only, never sent).
const fs = require('fs'), path = require('path'), { start } = require('./fixture');
const SHOTS = path.join(__dirname, 'shots'); fs.mkdirSync(SHOTS, { recursive: true });
const assert = (c, m) => { if (!c) throw new Error('FAILED: ' + m); console.log('ok -', m); };
const BUILT = ['brainstorming', 'planning', 'skill-finding', 'reviewing-work', 'deciding-for-you'];
(async () => {
  const F = await start({ work: true });
  await F.M('design', 'propose_team', { members: [{ name: 'design-motion', kind: 'agent', description: 'Animates the icons.', model: 'haiku', tools: ['Read', 'Write'], instructions: 'Animate.', skills: ['house-style'] }], note: 'house-style (this project) fits. Left out: frontend-design, too heavy for one agent.' });
  const { chromium } = require('playwright');
  const br = await chromium.launch(), pg = await (await br.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })).newPage();
  const errs = []; pg.on('console', m => { if (m.type() === 'error' && !/\/work\//.test(m.location().url) && !/origin 'null'|ERR_FAILED/.test(m.text())) errs.push(m.text()); }); // a shown page's own probe is blocked by its sandbox: not the board's error pg.on('pageerror', e => errs.push(String(e)));
  const shot = n => pg.screenshot({ path: path.join(SHOTS, 'boss-' + n + '.png') }), act = () => pg.evaluate(() => document.activeElement.dataset.f || document.activeElement.id);
  const dec = async () => (await F.call('GET', '/api/decisions?key=' + encodeURIComponent(F.KEY))).j, feed = async () => (await F.call('GET', '/api/feed?key=' + encodeURIComponent(F.KEY))).j.items;
  const theme = t => pg.evaluate(t => { document.documentElement.dataset.theme = t; }, t), sent = async () => (await feed()).filter(i => i.from === 'you').length;
  try {
    await pg.goto(F.base + '/next'); await pg.evaluate(() => { localStorage.setItem('board.pane', 'act'); localStorage.setItem('board.paneW', '760'); }); await pg.reload();
    await pg.waitForSelector('#askbox [role=radio]', { timeout: 30000 });

    // 1. the setting, where the Boss's decisions are listed
    const radios = () => pg.locator('#askbox [role=radio]'), checked = async (s = '#askbox') => (await pg.locator(s + ' [role=radio][aria-checked=true]').allTextContents()).join('|');
    assert(JSON.stringify(await radios().allTextContents()) === JSON.stringify(['Everything', 'Important things', 'Only what cannot be undone']) && await checked() === 'Important things', 'Ask me about: three levels, important things by default');
    assert(await pg.locator('#askbox [role=radiogroup]').getAttribute('aria-labelledby') === 'askl' && await pg.locator('#askl').textContent() === 'The Boss asks You about', 'the group is named by its label');
    const t1 = await pg.locator('#askbox').textContent();
    assert(/decides small things that are cheap to undo and logs them here[\s\S]*Hiring, letting go and approving shown work are always Yours\./.test(t1), 'one line says what this level means, and what is always Yours');
    assert(/notes what it learns about how You decide in ROADMAP\.md, under "How You decide"[\s\S]*You can read and edit that file like any other\./.test(t1), 'it says where the Boss keeps how You decide, and that You can edit it');
    assert(await pg.locator('#decl li').count() === 2, 'the decisions are listed below it');
    await shot('1-ask');
    const n0 = await sent();
    await pg.locator('[data-f="ask:undo"]').click(); await pg.waitForTimeout(500);
    assert(await checked() === 'Only what cannot be undone' && (await dec()).askme === 'undo' && await act() === 'ask:undo', 'one click sets it, saved on the server, focus stays on the choice');
    assert(/decides everything itself, taste and direction included/.test(await pg.locator('#askbox').textContent()), 'the line follows the level');
    const nt = (await feed()).pop(); assert(nt.from === 'board' && nt.text === 'You set what the Boss decides alone: it asks You about only what cannot be undone (it was: important things). The Boss reads it with its next message.', 'the change is logged in the feed: ' + nt.text);
    await pg.keyboard.press('ArrowLeft'); await pg.waitForTimeout(500);
    assert(await checked() === 'Important things' && await act() === 'ask:important' && (await dec()).askme === 'important', 'ArrowLeft moves to the level before, with focus');
    assert(await pg.locator('#askbox [role=radio][tabindex="0"]').count() === 1, 'one tab stop in the group');
    assert(await sent() === n0, 'no message was sent for You');

    // 2. the Boss's profile: the same setting, and the built-in skills offered through the file's review
    await pg.evaluate(() => { setPane('board'); sel = 'boss'; render(); }); await pg.waitForSelector('#sel [data-f="pask:important"]', { timeout: 20000 });
    assert(await checked('#sel') === 'Important things' && /What the Boss decides alone/.test(await pg.locator('#sel').textContent()), 'the Boss\'s profile shows the level');
    const wn = await pg.locator('#sel .wn').first().textContent();
    assert(/boss\.md is from before the board's built-in Boss skills \(brainstorming, planning, skill-finding, reviewing-work, deciding-for-you\)\. The review adds them/.test(wn), 'an older Boss file is offered the built-in skills: ' + wn);
    assert(!/brainstorming/.test(fs.readFileSync(F.agentFile('boss'), 'utf8')), 'nothing was written yet');
    await shot('2-profile');
    await pg.evaluate(() => { note = { kind: 'ok', text: 'A line was drawn.' }; renderNote(); });
    assert(await pg.locator('#note [data-f="note:file"]').textContent() === 'Review and write boss.md…', 'after a board change, the note offers the out-of-date file\'s review (notes F13)');
    await pg.evaluate(() => { note = null; renderNote(); });
    await pg.locator('#sel .wn button', { hasText: 'Review and write…' }).click(); await pg.waitForSelector('#fdlg[open]', { timeout: 20000 }); await pg.waitForTimeout(800);
    const rv = await pg.locator('#fdlg').textContent();
    assert(/skills: grilling, verification-before-completion, house-style, brainstorming, planning, skill-finding, reviewing-work, deciding-for-you/.test(rv), 'the review shows the skills line with the five added');
    await shot('2-review');
    await pg.click('#fdgo'); await pg.waitForTimeout(1500);
    assert(/^skills: grilling, verification-before-completion, house-style, brainstorming, planning, skill-finding, reviewing-work, deciding-for-you$/m.test(fs.readFileSync(F.agentFile('boss'), 'utf8')), 'written after the review');
    assert(!/built-in Boss skills/.test(await pg.locator('#sel').textContent()), 'the offer is gone');
    await pg.locator('[data-f="pask:all"]').click(); await pg.waitForTimeout(500);
    assert(await checked('#sel') === 'Everything' && (await dec()).askme === 'all' && await act() === 'pask:all', 'the profile sets it too');
    await pg.evaluate(() => setPane('act')); await pg.waitForTimeout(600);
    assert(await checked() === 'Everything', 'and Decisions shows the same level');

    // 3. the Library: Built in, a group of its own, with each skill's weight; a personal skill of the same name wins and it says so
    await pg.click('#libb'); await pg.waitForSelector('#lbx .lg', { timeout: 20000 }); await pg.waitForTimeout(500);
    const bi = pg.locator('#lbx .lg[aria-label="Built in"]');
    assert(await bi.count() === 1 && JSON.stringify((await bi.locator('.lr1 b').allTextContents()).sort()) === JSON.stringify([...BUILT].sort()), 'Built in lists the five skills');
    assert(/Shipped with the board/.test(await bi.locator('.lgh').textContent()) && (await bi.locator('.lm').allTextContents()).every(t => /^~\d{3} tokens est\. · used by: boss$/.test(t)), 'each shows its token weight and that the Boss holds it: ' + (await bi.locator('.lm').allTextContents())[0]);
    const sh = await bi.locator('.lsh').allTextContents();
    assert(sh.length === 1 && /^grilling: your personal skill of the same name is used instead of the built-in one\.$/.test(sh[0]), 'one clash, said once: this project\'s personal grilling is used instead of the built-in one: ' + JSON.stringify(sh));
    await bi.locator('[data-f="ld:deciding-for-you"]').click(); await pg.waitForTimeout(600);
    assert(/# Deciding for the owner[\s\S]*Small: decide it and log it[\s\S]*Important: ask/.test(await bi.locator('pre').textContent()), 'Details shows its text');
    await bi.scrollIntoViewIfNeeded(); await shot('3-library');
    fs.mkdirSync(path.join(F.tmp, 'skills', 'planning'), { recursive: true }); fs.writeFileSync(path.join(F.tmp, 'skills', 'planning', 'SKILL.md'), '---\nname: planning\ndescription: My own planning.\n---\n\nMine.\n');
    await pg.evaluate(() => setPane(null)); await pg.click('#libb'); await pg.waitForSelector('#lbx .lg .lsh', { timeout: 20000 });
    assert(JSON.stringify((await bi.locator('.lsh').allTextContents()).sort()) === JSON.stringify(['grilling', 'planning'].map(n => n + ': your personal skill of the same name is used instead of the built-in one.')) && await bi.locator('.lr').count() === 4, 'a personal skill of the same name wins, and the Library says so');
    fs.rmSync(path.join(F.tmp, 'skills', 'planning'), { recursive: true });

    // 4. a lead's waiting proposal: Ask the Boss what it thinks drafts a message to the Boss, never sent
    const n1 = await sent();
    await pg.evaluate(() => { setPane('board'); openTalk('design'); }); await pg.waitForSelector('#tprop .prop', { timeout: 20000 });
    const ab = pg.locator('#tprop .prop [data-f^="p:boss:"]');
    assert(await ab.textContent() === 'Ask the Boss what it thinks' && await ab.evaluate(e => e.className) === 'b-ghost sm', 'a lead\'s proposal has a neutral Ask the Boss what it thinks');
    await shot('4-proposal');
    await ab.click(); await pg.waitForTimeout(400);
    assert(await pg.evaluate(() => sel) === 'boss' && await pg.inputValue('#ttext') === "What do you think of Design lead's proposal (design-motion)? Would you accept it, change it or reject it, and why?" && await act() === 'ttext', 'it opens the Boss\'s chat with the question drafted: ' + await pg.inputValue('#ttext'));
    assert(await sent() === n1 && (await F.call('GET', '/api/feed?key=' + encodeURIComponent(F.KEY))).j.proposals.length === 1, 'nothing was sent and the proposal still waits for You');
    await pg.fill('#ttext', '');

    // 5. shown work: the lead's note is its suggestion, and the Boss's view is one click away
    await pg.evaluate(() => setPane('work')); await pg.waitForSelector('#wkg .wi', { timeout: 20000 }); await pg.waitForTimeout(500);
    const wi = pg.locator('#wkg .wi', { hasText: 'Brief and pricing code' });
    assert(await wi.locator('.wsg b').textContent() === "Design lead's suggestion" && await wi.locator('.wsg p').textContent() === 'Copy and the price function, checked against the brief.', 'the lead\'s note shows as its suggestion');
    assert(await pg.locator('#wkg .wi', { hasText: 'Landing page' }).locator('[data-f^="wboss:"]').count() === 0, 'the Boss\'s own work has no Ask the Boss');
    await shot('5-work');
    await wi.locator('[data-f^="wboss:"]').click(); await pg.waitForTimeout(400);
    assert(await pg.inputValue('#ttext') === 'What do you think of "Brief and pricing code" that Design lead showed me? Which would you pick, and what would you still improve?' && await sent() === n1, 'Ask the Boss what it thinks drafts the question about the work, unsent');
    await pg.fill('#ttext', '');

    // 6. looks: dark, and 980 wide
    await pg.evaluate(() => setPane('act')); await pg.waitForTimeout(500);
    await theme('dark'); await pg.waitForTimeout(300); await shot('6-ask-dark');
    await pg.evaluate(() => setPane('work')); await pg.waitForTimeout(500); await shot('6-work-dark');
    await pg.setViewportSize({ width: 980, height: 900 }); await pg.waitForTimeout(600); await shot('6-work-dark-980');
    await pg.evaluate(() => setPane('act')); await pg.waitForTimeout(500); await shot('6-ask-dark-980');
    await theme('light'); await pg.waitForTimeout(300); await shot('6-ask-980');
    assert(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no sideways scroll at 980');
    assert(!errs.length, 'no console errors: ' + errs.join(' | '));
    console.log('ALL OK');
  } catch (e) { await shot('fail').catch(() => {}); console.error(e.message); process.exitCode = 1; } finally { await br.close(); F.close(); }
})();
