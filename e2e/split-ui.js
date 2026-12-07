// Playwright checks for Split: a second chat column for another card, its own box and Send, a proposal shown in the column of its card,
// disabled below 1200 px with a pane open, remembered per project, closed with its x.
const fs = require('fs'), path = require('path'), { start } = require('./fixture');
const SHOTS = path.join(__dirname, 'shots'); fs.mkdirSync(SHOTS, { recursive: true });
const assert = (c, m) => { if (!c) throw new Error('FAILED: ' + m); console.log('ok -', m); };
(async () => {
  const F = await start({ work: true });
  const { chromium } = require('playwright');
  const br = await chromium.launch(), pg = await (await br.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })).newPage();
  const errs = []; pg.on('console', m => { if (m.type() === 'error' && !/\/work\//.test(m.location().url) && !/origin 'null'|ERR_FAILED/.test(m.text())) errs.push(m.text()); }); pg.on('pageerror', e => errs.push(String(e)));
  const shot = n => pg.screenshot({ path: path.join(SHOTS, 's-' + n + '.png') });
  const feed = async () => (await F.call('GET', '/api/feed?key=' + encodeURIComponent(F.KEY))).j.items;
  try {
    await pg.goto(F.base + '/next'); await pg.evaluate(k => { localStorage.setItem('board.pane', 'none'); localStorage.setItem('board.project', k); }, F.KEY); await pg.reload();
    await pg.waitForSelector('#tmsgs .fi'); await pg.waitForTimeout(1500);
    assert(!(await pg.locator('#splitb').isDisabled()), 'Split is offered');
    await pg.locator('#splitb').focus(); await pg.keyboard.press('Enter'); await pg.waitForTimeout(100);
    assert(await pg.evaluate(() => document.activeElement.getAttribute('role')) === 'menuitem' && /Design lead/.test(await pg.locator('.chs .gm').textContent()), 'its menu lists the cards with talk');
    await pg.keyboard.press('Enter'); await pg.waitForTimeout(400);
    assert(await pg.locator('.talk2').isVisible() && await pg.evaluate(() => document.activeElement.id) === 'ttext2', 'a second column opens, focus in its box');
    assert(/Talk with Design lead/.test(await pg.locator('.talk2 h2').textContent()) && await pg.locator('.talk2 .fi.k-work', { hasText: 'Brief and pricing code' }).count() === 1, 'it shows that card\'s talk, through the same rendering');
    // a proposal from design shows in design's column, not in the Boss's
    await F.M('design', 'propose_team', { members: [], let_go: [{ name: 'design-icons', why: 'Done.' }] }); await pg.waitForTimeout(2000);
    assert(await pg.locator('.talk2 .prop').count() === 1 && await pg.locator('#tprop .prop').count() === 0, 'its proposal renders in its own column');
    // each box sends to its own card
    await pg.fill('#ttext', 'main draft'); await pg.fill('#ttext2', 'Hello design'); await pg.locator('#ttext2').press('Control+Enter'); await pg.waitForTimeout(800);
    const f = await feed(); assert(f.some(i => i.from === 'you' && i.to === 'design' && /Hello design/.test(i.text)), 'the second box sends to the Design lead');
    assert(await pg.inputValue('#ttext') === 'main draft' && await pg.inputValue('#ttext2') === '', 'the first box keeps its draft; the second is cleared');
    await pg.waitForTimeout(1200); assert(await pg.locator('.talk2 .fi', { hasText: 'Hello design' }).count() === 1, 'the sent line appears in the second column');
    await shot('split');
    // remembered per project
    await pg.reload(); await pg.waitForSelector('.talk2'); await pg.waitForTimeout(800);
    assert(/Design lead/.test(await pg.locator('.talk2 h2').textContent()), 'the second chat is remembered');
    // narrow with a pane: disabled with the reason, its proposal back in the first column
    await pg.setViewportSize({ width: 1100, height: 900 }); await pg.evaluate(() => setPane('board')); await pg.waitForTimeout(400);
    assert(await pg.locator('#splitb').isDisabled() && /1200 px/.test(await pg.locator('#splitb').getAttribute('title')) && await pg.locator('.talk2').count() === 0, 'below 1200 px with a pane open: Split is off and says why');
    await shot('narrow');
    await pg.setViewportSize({ width: 1440, height: 900 }); await pg.evaluate(() => setPane(null)); await pg.waitForTimeout(400);
    assert(await pg.locator('.talk2').isVisible(), 'room again: it comes back');
    await pg.locator('#ttext2').focus(); await pg.click('[data-f="r:design"]'); await pg.waitForTimeout(400); // the main chat moves to the second column's card
    assert(await pg.locator('.talk2').count() === 0 && /Design lead/.test(await pg.locator('#ttitle').textContent()) && !(await pg.evaluate(k => localStorage.getItem('board.split.' + k), F.KEY)), 'selecting its card in the main chat closes the second column: one card, one column');
    await pg.click('[data-f="r:boss"]'); await pg.waitForTimeout(300); await pg.locator('#splitb').click(); await pg.getByRole('menuitem', { name: 'Design lead', exact: true }).click(); await pg.waitForTimeout(400);
    await pg.locator('[data-f="split:x"]').click(); await pg.waitForTimeout(200);
    assert(await pg.locator('.talk2').count() === 0 && await pg.evaluate(() => document.activeElement.id) === 'splitb' && await pg.locator('#tprop .prop').count() === 0, 'x closes it, focus back on Split (the Design lead\'s proposal stays in its own chat, not the Boss\'s) ' + JSON.stringify([await pg.locator('.talk2').count(), await pg.evaluate(() => document.activeElement.id), await pg.locator('#tprop .prop').count()]));
    await pg.setViewportSize({ width: 980, height: 900 }); await pg.waitForTimeout(300); await shot('980');
    assert(!errs.length, 'no console errors ' + errs.join('\n'));
    console.log('ALL OK');
  } catch (e) { console.error(e, errs); process.exitCode = 1; await shot('fail'); }
  await br.close(); F.close(); setTimeout(() => process.exit(), 100);
})();
