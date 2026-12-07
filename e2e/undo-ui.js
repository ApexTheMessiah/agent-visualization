// Playwright checks for board undo and redo: move, wire, add and remove, each undone and redone by keyboard and by button with the saved board
// checked on the server after each; labels and tooltips, keys ignored in a text field, zoom and staged skills untouched, the cuts (accept, a board
// changed underneath, a project switch) and a switched-off project.
const fs = require('fs'), path = require('path'), { start } = require('./fixture');
const SHOTS = path.join(__dirname, 'shots'); fs.mkdirSync(SHOTS, { recursive: true });
const assert = (c, m) => { if (!c) throw new Error('FAILED: ' + m); console.log('ok -', m); };
(async () => {
  const F = await start({ fire: true, tpl: true });
  const { chromium } = require('playwright');
  const br = await chromium.launch(), pg = await (await br.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })).newPage();
  const errs = []; pg.on('console', m => { if (m.type() === 'error') errs.push(m.text()); }); pg.on('pageerror', e => errs.push(String(e)));
  const shot = n => pg.screenshot({ path: path.join(SHOTS, 'u-' + n + '.png') });
  const saved = async () => (await F.call('GET', '/api/board?key=' + encodeURIComponent(F.KEY))).j.board;
  // the page saves 300 ms after a change: wait until the server has what the step should have made (the machine is busy: up to 8 s)
  const until = async (fn, m) => { let s; for (let i = 0; i < 40; i++) { s = await saved(); if (fn(s)) return assert(true, m); await pg.waitForTimeout(200); } assert(false, m + ' ' + JSON.stringify(s)); };
  const tip = async id => [await pg.locator('#' + id).textContent(), await pg.locator('#' + id).getAttribute('title'), await pg.locator('#' + id).isDisabled()];
  const box = id => pg.locator(`.cardb[data-f="c:${id}"]`).boundingBox();
  const reset = async () => { await pg.click('#legb'); await pg.click('#reset'); await pg.click('#legb'); }; // Reset layout sits in the Legend
  const key = async k => { await pg.locator('#area').focus(); await pg.keyboard.press(k); };
  try {
    await pg.goto(F.base + '/next'); await pg.evaluate(k => { localStorage.setItem('board.skhand', '1'); localStorage.setItem('board.pane', 'board'); localStorage.setItem('board.paneW', '760'); localStorage.setItem('board.project', k); }, F.KEY); await pg.reload();
    await pg.waitForSelector('.cp'); await pg.waitForTimeout(1500); // the first feed answer redraws the board, which would cut off a drag
    let t = await tip('undob'); assert(t[0] === 'Undo' && t[2] && /^Nothing to undo/.test(t[1]), 'no steps yet: Undo is disabled and says why');
    assert((await tip('redob'))[2], 'Redo is disabled');
    // 1. move: one drag is one step
    const c = await box('design-copy'); await pg.mouse.move(c.x + 20, c.y + 10); await pg.mouse.down(); await pg.mouse.move(c.x + 140, c.y + 70, { steps: 12 }); await pg.mouse.up();
    await until(s => !!s.pos['design-copy'], 'the move is saved');
    const p1 = (await saved()).pos['design-copy'];
    t = await tip('undob'); assert(t[0] === 'Undo: move design-copy' && /agent files already written stay as they are/.test(t[1]) && /Ctrl\+Z/.test(t[1]) && !t[2], 'the button says what it undoes, and that files stay: ' + t[1]);
    assert(await pg.evaluate(() => UH.u.length) === 1, 'a drag of 12 moves is one step');
    // 2. a line: You -> Design lead
    await pg.locator('[data-f="p:you"]').click(); await pg.locator('.cardb[data-f="c:design"]').click();
    await until(s => s.parent.design === 'you', 'the line You → Design lead is saved');
    assert((await tip('undob'))[0] === 'Undo: line You → Design lead', 'Undo names the line');
    // 3. add a lead
    await pg.click('#addlead'); await pg.fill('#addname', 'web'); await pg.keyboard.press('Enter');
    await until(s => s.cards.web === 'lead', 'the new card is saved');
    assert((await tip('undob'))[0] === 'Undo: add Web lead', 'Undo names the card');
    // a key in a text field is the field's own undo, not the board's
    await pg.click('#addagent'); await pg.keyboard.type('draft'); await pg.keyboard.press('Control+z'); await pg.waitForTimeout(700);
    assert((await saved()).cards.web === 'lead' && await pg.evaluate(() => UH.u.length) === 3 && await pg.evaluate(() => document.activeElement.id) === 'addname', 'Ctrl+Z in a text field leaves the board alone');
    await pg.keyboard.press('Escape');
    // 4. remove a card that has a file: it goes to the bench as a found file, and leaves the saved board
    await pg.locator('.cardb[data-f="c:design-copy"]').click(); await pg.waitForTimeout(300); await pg.locator('#sel [data-f="a:Delete card"]').click();
    await until(s => !s.cards['design-copy'], 'the removal is saved');
    assert((await tip('undob'))[0] === 'Undo: remove design-copy' && /Found file/.test(await pg.locator('.cardb[data-f="c:design-copy"]').textContent()), 'Undo names it; its file keeps it on the bench');
    await shot('steps');
    // zoom and staged skills are not steps, and undo leaves them alone
    await pg.evaluate(() => { zoomTo(1.25); stageSk('design', 'grilling', true); }); await pg.waitForTimeout(200);
    assert(await pg.evaluate(() => UH.u.length) === 4 && (await tip('undob'))[0] === 'Undo: remove design-copy', 'zooming and staging a skill add no step');
    // undo each: keyboard, button, keyboard, button
    await key('Control+z');
    await until(s => s.cards['design-copy'] === 'agent' && s.parent['design-copy'] === 'design' && s.pos['design-copy']?.x === p1.x, 'Ctrl+Z: the removed card is back as it was, place and line');
    assert(!/Found file/.test(await pg.locator('.cardb[data-f="c:design-copy"]').textContent()) && await pg.evaluate(() => scale) === 1.25 && await pg.evaluate(() => stg.design?.add.includes('grilling')), 'not a found file; zoom and the staged skill are unchanged');
    assert((await tip('redob'))[0] === 'Redo: remove design-copy', 'Redo names what it redoes');
    await pg.click('#undob'); await until(s => !s.cards.web, 'Undo button: the added lead is gone');
    await key('Control+z'); await until(s => s.parent.design === 'boss', 'Ctrl+Z: the line is back to the Boss');
    await pg.click('#undob'); await until(s => !s.pos['design-copy'], 'Undo button: the move is undone');
    assert((await tip('undob'))[2] && await pg.evaluate(() => document.activeElement.id) === 'redob', 'out of steps: Undo is disabled, the focus moved to Redo');
    await shot('undone');
    // redo each: Ctrl+Shift+Z, Ctrl+Y, button, button
    await key('Control+Shift+z'); await until(s => s.pos['design-copy']?.x === p1.x, 'Ctrl+Shift+Z: the move again');
    await key('Control+y'); await until(s => s.parent.design === 'you', 'Ctrl+Y: the line again');
    await pg.click('#redob'); await until(s => s.cards.web === 'lead', 'Redo button: the lead again');
    await pg.click('#redob'); await until(s => !s.cards['design-copy'], 'Redo button: the removal again');
    assert((await tip('redob'))[2] && await pg.evaluate(() => document.activeElement.id) === 'undob', 'out of redo steps: the focus moved to Undo');
    // a new step empties redo
    await pg.click('#undob'); await until(s => !!s.cards['design-copy'], 'one more undo');
    await reset(); await until(s => !Object.keys(s.pos).length, 'Reset layout is saved');
    t = await tip('redob'); assert(t[2] && (await tip('undob'))[0] === 'Undo: reset layout', 'a new step empties redo; Reset layout is a step too');
    // the minimap still draws after an undo at 125%
    await key('Control+z'); await until(s => !!s.pos['design-copy'], 'undo of the reset');
    assert(await pg.evaluate(() => scale) === 1.25 && (await pg.locator('#mm').isHidden() || await pg.locator('#mm svg rect').count() > 5), 'zoom kept, minimap drawn');
    // dark mode, then 980 wide
    await pg.evaluate(() => { document.documentElement.dataset.theme = 'dark'; }); await pg.waitForTimeout(200); await shot('dark');
    await pg.setViewportSize({ width: 980, height: 900 }); await pg.waitForTimeout(400); await shot('dark-980');
    assert(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no horizontal page scroll at 980');
    await pg.evaluate(() => { delete document.documentElement.dataset.theme; }); await pg.waitForTimeout(200); await shot('light-980');
    await pg.setViewportSize({ width: 1440, height: 900 }); await pg.waitForTimeout(300);
    // a switched-off project: both disabled, with the reason
    await pg.evaluate(() => { ro = true; render(); }); t = await tip('undob');
    assert(t[2] && (await tip('redob'))[2] && /switched off/.test(t[1]) && /switched off/.test((await tip('redob'))[1]), 'switched off: both disabled, the title says why');
    await key('Control+z'); await pg.waitForTimeout(500); assert(!!(await saved()).pos['design-copy'], 'and Ctrl+Z does nothing');
    await pg.evaluate(() => { ro = false; render(); });
    // the saved board changed underneath (another tab): the next save is refused, the board reloads, the stack is cut
    const s0 = await saved(), nb = JSON.parse(JSON.stringify(s0)); nb.pos.boss = { x: 400, y: 30 };
    assert((await F.call('POST', '/api/board', { key: F.KEY, board: nb, base: JSON.stringify(s0) })).code === 200, 'another tab saves');
    await reset(); await pg.waitForTimeout(1500);
    t = await tip('undob'); assert(t[2] && /changed underneath/.test(t[1]) && (await tip('redob'))[2], 'the stack is cut, and the title says why: ' + t[1]);
    assert((await saved()).pos.boss?.x === 400 && /changed in another tab/.test(await pg.locator('#note').textContent()), 'the other tab\'s board stands, the note says so');
    const e409 = errs.findIndex(x => /409 \(Conflict\)/.test(x)); if (e409 >= 0) errs.splice(e409, 1); // the refused save, as the browser logs it
    // an accepted proposal (it deletes design-icons.md): the stack is cut there
    const c2 = await box('design'); await pg.mouse.move(c2.x + 20, c2.y + 10); await pg.mouse.down(); await pg.mouse.move(c2.x + 60, c2.y + 40, { steps: 6 }); await pg.mouse.up();
    await until(s => !!s.pos.design, 'one more step before the accept'); assert(!(await tip('undob'))[2], 'Undo is on');
    await pg.locator('.row[data-f="r:design"]').click(); await pg.waitForTimeout(500);
    await pg.getByRole('button', { name: /^Accept/ }).click(); await pg.waitForSelector('#pdlg[open]'); await pg.waitForTimeout(300);
    await pg.keyboard.press('Control+z'); await pg.waitForTimeout(500); assert(!!(await saved()).pos.design, 'Ctrl+Z inside the review dialog does nothing to the board');
    await pg.click('#pdgo'); await pg.waitForTimeout(1500);
    assert(!fs.existsSync(F.agentFile('design-icons')), 'the accept deleted design-icons.md');
    t = await tip('undob'); assert(t[2] && /proposal was accepted/.test(t[1]), 'after the accept nothing before it can be undone: ' + t[1]);
    await shot('cut');
    // a project switch clears it
    const c3 = await box('design'); await pg.mouse.move(c3.x + 20, c3.y + 10); await pg.mouse.down(); await pg.mouse.move(c3.x + 70, c3.y + 30, { steps: 6 }); await pg.mouse.up(); await pg.waitForTimeout(800);
    assert(!(await tip('undob'))[2], 'a step after the accept');
    await pg.locator('button.pick', { hasText: /^Shop2$/ }).click(); await pg.waitForFunction(() => !Object.hasOwn(b?.cards || { design: 1 }, 'design')); await pg.waitForTimeout(800);
    assert((await tip('undob'))[2], 'another project: nothing to undo');
    await pg.locator('button.pick', { hasText: /^Demo$/ }).click(); await pg.waitForSelector('.cardb[data-f="c:design"]'); await pg.waitForTimeout(800);
    t = await tip('undob'); assert(t[2] && t[1] === 'Nothing to undo.', 'a project switch clears the stack');
    assert(!errs.length, 'no console errors ' + errs.join('\n'));
    console.log('ALL OK');
  } catch (e) { console.error(e, errs); process.exitCode = 1; await shot('fail'); }
  await br.close(); F.close(); setTimeout(() => process.exit(), 100);
})();
