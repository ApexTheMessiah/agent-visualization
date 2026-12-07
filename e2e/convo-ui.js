// Playwright checks for the conversation-first page: starter prompts above the message box (by who You talk to and its state, in both Split
// columns, gone while a reply offers next steps), Edit skills by hand off by default (the grid a picture, no drag, Give to, Copy or stage
// buttons; the conversational ways in instead), the switch remembered and staging back when on, and the proposal card naming where each skill is from.
const fs = require('fs'), path = require('path'), { start } = require('./fixture');
const SHOTS = path.join(__dirname, 'shots'); fs.mkdirSync(SHOTS, { recursive: true });
const assert = (c, m) => { if (!c) throw new Error('FAILED: ' + m); console.log('ok -', m); };
(async () => {
  const F = await start({ work: true });
  const { chromium } = require('playwright');
  const br = await chromium.launch(), pg = await (await br.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })).newPage();
  const errs = []; pg.on('console', m => { if (m.type() === 'error' && !/\/work\//.test(m.location().url) && !/origin 'null'|ERR_FAILED/.test(m.text())) errs.push(m.text()); }); pg.on('pageerror', e => errs.push(String(e)));
  const shot = n => pg.screenshot({ path: path.join(SHOTS, 'c-' + n + '.png') });
  const chips = async (s = '#tchips') => (await pg.locator(s + ' button').allTextContents()).map(t => t.trim());
  const box = () => pg.inputValue('#ttext');
  try {
    await pg.goto(F.base + '/next'); await pg.evaluate(k => { localStorage.setItem('board.pane', 'none'); localStorage.setItem('board.project', k); }, F.KEY); await pg.reload();
    await pg.waitForSelector('#tmsgs .fi'); await pg.waitForTimeout(1500);
    // the Boss with a lead and no next steps showing: its starters
    assert(await pg.locator('#tchips span').first().textContent() === 'Try', 'a "Try" row shows above the box');
    assert(JSON.stringify(await chips()) === JSON.stringify(['What would you improve in this project?', 'Is this the right team for the work? Who would you add or let go?', 'Where does every lead stand?']), 'the Boss with leads: improve, right team, where every lead stands');
    assert(await pg.locator('#tchips .b-clay').count() === 0 && await pg.locator('#tchips button.b-sec').count() === 3, 'neutral buttons, never the clay colour');
    await pg.locator('#tchips button', { hasText: 'Where does every lead stand?' }).click();
    assert(await box() === 'Where does every lead stand?' && await pg.evaluate(() => document.activeElement.id) === 'ttext', 'a starter fills the box and focuses it, nothing is sent');
    assert(!(await F.call('GET', '/api/feed?key=' + encodeURIComponent(F.KEY))).j.items.some(i => /every lead stand/.test(i.text)), 'not sent');
    await pg.fill('#ttext', '');
    // a reply with next steps: those show instead
    F.server.runner.say(F.KEY, { from: 'boss', to: 'you', text: 'The plan is ready.\n\n```options\n> Make the pricing page\n```' }); await pg.waitForTimeout(3800);
    assert(JSON.stringify(await chips()) === JSON.stringify(['Make the pricing page']) && /Reply with/.test(await pg.locator('#tchips').textContent()), 'a reply with next steps: its steps show, the starters go');
    F.server.runner.say(F.KEY, { from: 'boss', to: 'you', text: 'I also logged that decision.' }); await pg.waitForTimeout(3800); // a short line after a later tool call, in the same turn
    assert(JSON.stringify(await chips()) === JSON.stringify(['Make the pricing page']), 'a short line after it does not hide the turn\'s steps');
    // a lead with agents; an agent (the chat goes to its lead)
    await pg.evaluate(() => openTalk('design', false)); await pg.waitForTimeout(300);
    assert(JSON.stringify(await chips()) === JSON.stringify(['Review your team: who did well, and which skills are missing?', 'Suggest skills for your team', 'What would you improve?']), 'a lead with agents: review, suggest skills, improve');
    await pg.evaluate(() => openTalk('design-icons', false)); await pg.waitForTimeout(300);
    const ag = await chips(); assert(ag.length === 2 && /^What should .+ be good at\? Suggest its skills$/.test(ag[0]) && /^Is .+ earning its place\?$/.test(ag[1]), 'an agent: what should it be good at, is it earning its place ' + JSON.stringify(ag));
    // a lead with no agents (its agents moved off in memory only, as after a let-go)
    assert(await pg.evaluate(() => { const p = { ...b.parent }; b.parent['design-icons'] = b.parent['design-copy'] = null; const r = starters('design'); b.parent = p; return JSON.stringify(r); }) === JSON.stringify(['Propose your team', 'Which skills did you find for this team?']), 'a lead with no agents: propose your team, which skills did you find');
    assert(await pg.evaluate(() => { const p = { ...b.parent }, q = props; b.parent['design-icons'] = b.parent['design-copy'] = null; props = [{ id: 'x', by: 'design', members: [] }]; const r = starters('design'); b.parent = p; props = q; return JSON.stringify(r); }) === JSON.stringify(['Which skills did you find for this team?', 'What would you change in your proposal?']), 'its proposal waiting: no "Propose your team" again');
    // Split: the second column has its own
    await pg.evaluate(() => { openTalk('boss', false); }); await pg.waitForTimeout(300); await pg.evaluate(() => openSplit('design')); await pg.waitForTimeout(500);
    assert((await chips('.talk2 .chips')).includes('Suggest skills for your team'), 'Split: the second column shows its own starters');
    await pg.locator('.talk2 .chips button', { hasText: 'Suggest skills for your team' }).click();
    assert(await pg.inputValue('#ttext2') === 'Suggest skills for your team', 'and fills its own box');
    await pg.locator('[data-f="split:x"]').click(); await pg.waitForTimeout(200);
    await shot('starters');
    // a Boss with no leads (the second project)
    await pg.evaluate(k => localStorage.setItem('board.project', k), F.K2); await pg.reload(); await pg.waitForTimeout(2000);
    assert(JSON.stringify(await chips()) === JSON.stringify(['Here is what I want to build:', 'Make me a design lead', 'Make me a coding lead', 'What team would you suggest for this project?']), 'the Boss with no leads: what to build, a design lead, a coding lead, which team');
    await pg.locator('#tchips button', { hasText: 'Here is what I want to build:' }).click();
    assert(await box() === 'Here is what I want to build: ' && await pg.evaluate(() => $('ttext').selectionStart === $('ttext').value.length), '"Here is what I want to build: " leaves the cursor at the end');
    await pg.fill('#ttext', '');
    await pg.evaluate(k => localStorage.setItem('board.project', k), F.KEY); await pg.reload(); await pg.waitForTimeout(2000);
    // Edit skills by hand: off by default
    await pg.evaluate(() => { localStorage.setItem('board.paneW', '1000'); setPane('skills'); }); await pg.waitForSelector('.skg'); await pg.waitForTimeout(500);
    assert(await pg.locator('#skhand').getAttribute('aria-checked') === 'false' && await pg.locator('#skhand').getAttribute('role') === 'switch', 'Skills pane: an Edit skills by hand switch, off');
    assert(await pg.locator('.skg button.skc').count() === 0 && await pg.locator('.skg span.skc').count() > 10 && await pg.locator('.skg').getAttribute('role') === null, 'the grid is a picture: no cell is a button');
    assert(/Who holds what\. Skills are changed by talking to the lead, or by switching Edit skills by hand on\./.test(await pg.locator('#skh').textContent()), 'one line says how skills change');
    assert(/holds house-style/.test(await pg.locator('[data-f="skc:design-copy|house-style"]').getAttribute('aria-label')), 'a cell still says who holds what');
    await pg.locator('[data-f="skm:design-icons"]').click(); await pg.waitForTimeout(100);
    const items = await pg.locator('.skg .gm [role=menuitem]').allTextContents();
    assert(/^Talk to Design.* about .*'s skills…$/.test(items[0]) && !items.some(t => /Copy skills from/.test(t)) && items.some(t => /Compare with/.test(t)), 'a row: Talk to its lead about its skills, Compare stays, no Copy ' + JSON.stringify(items));
    await pg.locator('.skg .gm [role=menuitem]').first().click(); await pg.waitForTimeout(300);
    assert(/^About .+: I want it to be good at \.\.\. Which skills would you give it\?$/.test(await box()) && await pg.evaluate(() => $('ttext').value.slice($('ttext').selectionStart, $('ttext').selectionEnd)) === '...', 'it opens the lead\'s chat with the ask written, "..." selected');
    assert(await pg.evaluate(() => chatOf(tk)) === 'design', 'the chat is the lead\'s');
    await pg.fill('#ttext', '');
    // every manual way in is closed
    assert(await pg.evaluate(() => { stageSk('design-icons', 'house-style', true); stageMany('design-icons', ['house-style'], []); giveKit('design-icons', 'x'); return B.stageCount(stg); }) === 0, 'stageSk, stageMany and giveKit stage nothing while off');
    // the card profile
    await pg.evaluate(() => { sel = 'design-icons'; setPane('board'); }); await pg.waitForTimeout(500);
    assert(await pg.locator('#sel [data-f="lo:copy"]').count() === 0 && await pg.locator('#sel [data-f="lo:cmp"]').count() === 1 && await pg.locator('#sel [data-f^="skx:"]').count() === 0, 'profile: no Copy skills from, no chip remove; Compare with stays');
    assert(/^Change skills with Design/.test(await pg.locator('#sel [data-f="a:sktalk"]').textContent()) && await pg.locator('#pchand').getAttribute('aria-checked') === 'false', 'profile: Change skills with its lead, and the switch');
    await pg.evaluate(() => { sel = 'design'; render(); }); await pg.waitForTimeout(200);
    assert(/^Change skills with Boss/.test(await pg.locator('#sel [data-f="a:sktalk"]').textContent()), 'a lead under the Boss: with the Boss');
    await pg.evaluate(() => { sel = 'boss'; render(); }); await pg.waitForTimeout(200);
    await pg.locator('#sel [data-f="a:sktalk"]').click(); await pg.waitForTimeout(300);
    assert(await box() === 'About your own skills: I want you to be good at ... Which skills would you add?', 'the Boss: with itself, about its own skills');
    await pg.fill('#ttext', '');
    await shot('profile');
    // the Library: Ask a manager to add it, no Give to, no drag
    await pg.evaluate(() => openLib()); await pg.waitForSelector('.lr'); await pg.waitForTimeout(300);
    assert(await pg.locator('[data-f^="lgv:"]').count() === 0 && await pg.locator('[data-f^="lask:"]').count() > 0 && await pg.locator('.lr[draggable]').count() === 0, 'Library: Ask a manager to add it, no Give to, not draggable');
    assert(/ask a manager/.test(await pg.locator('#lbx .hint').first().textContent()), 'its hint says to ask a manager');
    await pg.locator('[data-f="lask:house-style"]').click(); await pg.waitForTimeout(100);
    assert(await pg.locator('[data-f="lask:house-style"]').getAttribute('aria-expanded') === 'true' && JSON.stringify(await pg.locator('#gm [role=menuitem] span:first-child').allTextContents()) === JSON.stringify(await pg.evaluate(() => ['boss', 'design'].map(N))), 'a menu of the managers that reach You');
    await pg.keyboard.press('ArrowDown'); await pg.keyboard.press('Escape'); await pg.waitForTimeout(100);
    assert(await pg.evaluate(() => document.activeElement.dataset.f) === 'lask:house-style' && await pg.locator('#gm').count() === 0, 'Escape closes it, focus back on its button');
    await pg.locator('[data-f="lask:house-style"]').click(); await pg.waitForTimeout(100); await pg.locator('#gm [role=menuitem]').first().click(); await pg.waitForTimeout(300);
    assert(await box() === 'Give house-style to whoever on your team needs it, and tell me why it fits.' && await pg.evaluate(() => chatOf(tk)) === 'boss', 'it fills the Boss\'s box with the ask');
    await pg.fill('#ttext', '');
    // switch it on: everything as before, remembered
    await pg.evaluate(() => setPane('skills')); await pg.waitForSelector('#skhand'); await pg.locator('#skhand').click(); await pg.waitForTimeout(300);
    assert(await pg.locator('#skhand').getAttribute('aria-checked') === 'true' && await pg.evaluate(() => localStorage.getItem('board.skhand')) === '1' && await pg.evaluate(() => document.activeElement.id) === 'skhand', 'on: checked, remembered, focus kept');
    assert(await pg.locator('.skg button.skc').count() > 10 && await pg.locator('.skg').getAttribute('role') === 'grid', 'on: the grid cells are buttons again');
    await pg.locator('[data-f="skc:design-icons|house-style"]').click(); await pg.waitForTimeout(200);
    assert(/1 staged skill change/.test(await pg.locator('#stg').textContent()), 'on: a cell stages');
    await pg.locator('#skhand').click(); await pg.waitForTimeout(300);
    assert(!(await pg.locator('#stg').isHidden()) && /1 staged skill change/.test(await pg.locator('#stg').textContent()) && !(await pg.locator('#stgrev').isDisabled()), 'off again: what is staged stays, reviewable');
    await pg.reload(); await pg.waitForTimeout(1500); await pg.evaluate(() => setPane('skills')); await pg.waitForTimeout(400);
    assert(await pg.locator('#skhand').getAttribute('aria-checked') === 'false', 'off is remembered too');
    await pg.click('#stgdis').catch(() => {});
    // the proposal card: each skill with where it is from, the note and the description first
    await F.M('design', 'propose_team', { members: [{ name: 'design-motion', description: 'Animates the icons for the landing page.', model: 'sonnet', tools: ['Read'], skills: ['house-style'], instructions: 'Animate the icons.' }], note: 'I looked in the installed skills first: house-style (this project) fits the copy rules.\nLeft out: a GIF maker from the web, not needed yet.' });
    await pg.evaluate(() => { sel = 'design'; openTalk('design', false); }); await pg.waitForTimeout(3800);
    assert(/house-style \(this project\) fits[\s\S]*Left out/.test(await pg.locator('#tprop .pnote').textContent()), 'the manager\'s note shows in full, prominent');
    assert(await pg.locator('#tprop .pdesc').textContent() === 'Animates the icons for the landing page.', 'each member\'s one line shows');
    assert(/house-style\u00a0· this project/.test(await pg.locator('#tprop .pm .l2').textContent()), 'each skill says where it is from: ' + await pg.locator('#tprop .pm .l2').textContent());
    assert(JSON.stringify(await pg.locator('#tprop .prop .acts button').allTextContents()) === JSON.stringify(['Accept…', 'Override…', 'Reject…', 'Ask the Boss what it thinks']), 'Accept, Override, Reject, and for a lead\'s proposal Ask the Boss what it thinks');
    await shot('proposal');
    // fixes from the runs with real sessions: a turn that ended with an error offers to carry on, a half-written message survives a reload, Needs you opens over a pane at Full width
    await pg.evaluate(() => openTalk('boss')); await pg.waitForTimeout(300);
    F.server.runner.say(F.KEY, { from: 'you', to: 'boss', text: 'go on' }); F.server.runner.say(F.KEY, { from: 'board', to: 'boss', kind: 'err', text: "boss's turn ended with an error: You've hit your 5-hour limit" }); await pg.waitForTimeout(3800);
    assert(JSON.stringify(await chips()) === JSON.stringify(['Carry on where you stopped', 'Where do things stand?']), 'after a turn that ended with an error the first click is Carry on where you stopped: ' + JSON.stringify(await chips()));
    await pg.locator('#ttext').pressSequentially('half a thought'); await pg.reload(); await pg.waitForSelector('#tmsgs .fi'); await pg.waitForTimeout(1500);
    assert(await box() === 'half a thought', 'a half-written message is back in its chat after a reload: ' + await box());
    await pg.fill('#ttext', ''); await pg.evaluate(() => setPane('work')); await pg.waitForTimeout(300); await pg.click('#pfull'); await pg.waitForTimeout(300);
    assert(await pg.locator('#talk').isHidden() || !(await pg.locator('#ttext').isVisible()), 'a pane at Full width covers the chat');
    await pg.click('#nyb'); await pg.waitForTimeout(400);
    assert(await pg.locator('#needsv').isVisible(), 'Needs you opens over a pane at Full width, so a waiting ask is never unseen');
    await pg.evaluate(() => setPane(null)); await pg.click('#nyback'); await pg.waitForTimeout(200);
    assert(!errs.length, 'no console errors ' + errs.join('\n'));
    console.log('ALL OK');
  } catch (e) { console.error(e, errs); process.exitCode = 1; await shot('fail'); }
  await br.close(); F.close(); setTimeout(() => process.exit(), 100);
})();
