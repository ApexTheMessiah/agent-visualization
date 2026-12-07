// Playwright checks for letting a card go (propose_team let_go): the proposal, its review as a deletion, the board's Leaving proposed,
// History's Let go group and Bring back (card back on the board, file written back through the review). Uses fixture.js (fire: true).
const fs = require('fs'), path = require('path'), { start } = require('./fixture');
const SHOTS = path.join(__dirname, 'shots'); fs.mkdirSync(SHOTS, { recursive: true });
const assert = (c, m) => { if (!c) throw new Error('FAILED: ' + m); console.log('ok -', m); };
(async () => {
  const F = await start({ fire: true });
  const { chromium } = require('playwright');
  const br = await chromium.launch(), pg = await (await br.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })).newPage();
  const errs = []; pg.on('console', m => { if (m.type() === 'error') errs.push(m.text()); }); pg.on('pageerror', e => errs.push(String(e)));
  const shot = n => pg.screenshot({ path: path.join(SHOTS, 'f-' + n + '.png') });
  try {
    await pg.goto(F.base + '/next'); await pg.evaluate(() => localStorage.setItem('board.pane', 'board')); await pg.reload(); await pg.waitForSelector('.cp'); await pg.waitForTimeout(1200);
    assert(/Leaving proposed/.test(await pg.locator('.cardb[data-f="c:design-icons"]').textContent()), 'the board marks the card a proposal lets go');
    await shot('board');
    await pg.locator('.row[data-f="r:design"]').click(); await pg.waitForTimeout(500);
    const pm = pg.locator('#tprop .pm.pg'); assert(await pm.count() === 1, 'the proposal shows the let-go member');
    assert(/− design-icons/.test(await pm.textContent()) && /The icons are done/.test(await pm.textContent()), 'with its name and why');
    await pg.getByRole('button', { name: 'Override…' }).click(); await pg.waitForTimeout(200);
    assert(await pm.locator('input, [role=radio]').count() === 0, 'no model or skill overrides for it');
    await pg.getByRole('button', { name: 'Done overriding' }).click();
    await shot('proposal');
    await pg.getByRole('button', { name: /^Accept/ }).click(); await pg.waitForSelector('#pdlg[open]'); await pg.waitForTimeout(300);
    const sum = await pg.locator('#pdsum').textContent(), go = await pg.locator('#pdgo').textContent();
    assert(/Deletes 1 file/.test(sum) || /deletes 1 file/.test(sum), 'the summary says it deletes: ' + sum);
    assert(/Deletes design-icons\.md/.test(await pg.locator('#pdlist').textContent()), 'the item is labelled as a deletion');
    assert(/delete 1 file/i.test(go), 'the button says so: ' + go);
    await shot('review');
    await pg.click('#pdgo'); await pg.waitForTimeout(1200);
    assert(!fs.existsSync(F.agentFile('design-icons')), 'accept deleted design-icons.md on disk');
    assert(await pg.locator('.cardb[data-f="c:design-icons"]').count() === 0, 'and its card left the board');
    // History: the Let go group, under any card
    await pg.click('#pt-hist'); await pg.waitForTimeout(400);
    assert(/Let go/.test(await pg.locator('#thist').textContent()) && /design-icons/.test(await pg.locator('#thist').textContent()), 'History lists the card let go');
    await pg.locator('[data-f="bk:design-icons"]').click(); await pg.waitForTimeout(200);
    assert(await pg.locator('[data-f="bkk:design-icons"]').inputValue() === 'agent' && await pg.locator('[data-f="bkp:design-icons"]').inputValue() === 'design', 'Bring back guesses agent under design');
    assert(await pg.evaluate(() => document.activeElement.dataset.f) === 'bkk:design-icons', 'focus goes to the form');
    assert(/It was an agent under Design lead\./.test(await pg.locator('#thist').textContent()), 'the recorded kind and parent are the defaults, and it says so');
    await pg.locator('[data-f="bkno:design-icons"]').click();
    await pg.evaluate(() => { hist['design-icons'][0] = { ...hist['design-icons'][0], parent: 'ghost' }; }); await pg.locator('[data-f="bk:design-icons"]').click(); await pg.waitForTimeout(100);
    assert(/It was under ghost, which is not on the board now/.test(await pg.locator('#thist').textContent()) && await pg.locator('[data-f="bkp:design-icons"]').inputValue() === 'design', 'an old parent that is gone: says so, picks one');
    await pg.evaluate(() => { const e = { ...hist['design-icons'][0] }; delete e.kind; delete e.parent; hist['design-icons'][0] = e; }); await pg.locator('[data-f="bkno:design-icons"]').click(); await pg.locator('[data-f="bk:design-icons"]').click(); await pg.waitForTimeout(100);
    assert(/were not recorded, so these are a guess/.test(await pg.locator('#thist').textContent()), 'an older entry without them: a guess, said so');
    await shot('history');
    await pg.locator('[data-f="bkgo:design-icons"]').click(); await pg.waitForSelector('#fdlg[open]'); await pg.waitForTimeout(300);
    assert(await pg.evaluate(() => b.cards['design-icons'] === 'agent' && b.parent['design-icons'] === 'design'), 'the card is back on the board');
    assert((await pg.locator('#fddesc').inputValue()) === 'Draws icons.', 'the review starts from its old file');
    await pg.click('#fdgo'); await pg.waitForTimeout(600); await shot('bring-back-review'); await pg.click('#fdgo'); await pg.waitForTimeout(1000);
    assert(fs.existsSync(F.agentFile('design-icons')) && /Draws icons/.test(fs.readFileSync(F.agentFile('design-icons'), 'utf8')), 'the file is written back on disk');
    const bd = (await F.call('GET', '/api/board?key=' + encodeURIComponent(F.KEY))).j.board;
    assert(bd.cards['design-icons'] === 'agent' && bd.parent['design-icons'] === 'design', 'the saved board has it under design again');
    await pg.click('#pt-board'); await pg.waitForTimeout(400); await shot('back');
    await pg.setViewportSize({ width: 980, height: 900 }); await pg.click('#pt-hist'); await pg.waitForTimeout(400); await shot('history-980');
    assert(!errs.length, 'no console errors ' + errs.join('\n'));
    console.log('ALL OK');
  } catch (e) { console.error(e); process.exitCode = 1; await shot('fail'); }
  await br.close(); F.close(); setTimeout(() => process.exit(), 100);
})();
