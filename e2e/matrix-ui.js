// Playwright checks for the /next Skills pane (cards x skills) and, with COPY=1, Copy skills from / Compare with. Uses fixture.js (big: ~17 cards x ~60 skills).
const fs = require('fs'), path = require('path'), { start } = require('./fixture');
const SHOTS = path.join(__dirname, 'shots'); fs.mkdirSync(SHOTS, { recursive: true });
const assert = (c, m) => { if (!c) throw new Error('FAILED: ' + m); console.log('ok -', m); };
(async () => {
  const F = await start({ big: true });
  const { chromium } = require('playwright');
  const br = await chromium.launch(), pg = await (await br.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })).newPage();
  const errs = []; pg.on('console', m => { if (m.type() === 'error') errs.push(m.text()); }); pg.on('pageerror', e => errs.push(String(e)));
  const shot = n => pg.screenshot({ path: path.join(SHOTS, 'm-' + n + '.png') });
  const cell = (card, sk) => pg.locator(`.skc[data-f="skc:${card}|${sk}"]`);
  try {
    await pg.goto(F.base + '/next'); await pg.evaluate(() => { localStorage.setItem('board.skhand', '1'); localStorage.setItem('board.pane', 'skills'); localStorage.setItem('board.paneW', '1000'); }); await pg.reload();
    await pg.waitForSelector('.skg'); await pg.waitForTimeout(800);
    const rows = await pg.locator('.skg tbody tr').count(), cols = await pg.locator('.skg thead tr:nth-child(2) th').count() - 1;
    assert(rows === 16 && cols >= 60, `matrix ${rows} cards x ${cols} skills`);
    const order = await pg.locator('.skg tbody th .skn').allTextContents();
    assert(order[0] === 'Boss' && order[1] === 'Design lead' && order[2] === 'design-copy', 'Boss first, then each lead and its agents: ' + order.slice(0, 5).join(', '));
    const ms = await pg.evaluate(() => { SK.key = ''; const t = performance.now(); renderSkills(); return performance.now() - t; });
    console.log(`   full build: ${ms.toFixed(1)} ms`);
    assert(ms < 150, 'a full build of the matrix is quick');
    assert(await cell('boss', 'grilling').getAttribute('aria-pressed') === 'true', 'a held skill is pressed');
    assert(/^grilling for Boss$/.test(await cell('boss', 'grilling').getAttribute('aria-label')), 'labelled "<skill> for <card>"');
    assert(/Skill text is large|skills ·/.test(await pg.locator('[data-l="boss"]').textContent()), 'row summary: ' + await pg.locator('[data-l="boss"]').textContent());
    assert(/~\d+ tok on every call/.test(await pg.locator('[data-l="design-copy"]').textContent()), 'an agent\'s skills load in full on every call: ' + await pg.locator('[data-l="design-copy"]').textContent());
    await shot('matrix');
    // click a cell: staged add; the toggle patches, it does not rebuild
    const before = await pg.evaluateHandle(() => document.querySelector('.skg'));
    const tt = await pg.evaluate(() => { const t = performance.now(); document.querySelector('.skc[data-f="skc:design-copy|skill-10-review"]').click(); return performance.now() - t; });
    console.log(`   toggle (stage + render): ${tt.toFixed(1)} ms`);
    assert(await cell('design-copy', 'skill-10-review').getAttribute('data-s') === 'pend', 'click stages an add (pend)');
    assert(await pg.evaluate(t => t === document.querySelector('.skg'), before), 'the table was patched, not rebuilt');
    assert(/1 staged skill change/.test(await pg.locator('#stg').textContent()), 'the staged bar counts it');
    // keyboard: roving tabindex, arrows, Space
    await cell('design-copy', 'skill-10-review').focus();
    assert(await pg.locator('.skc[tabindex="0"]').count() === 1, 'one cell is in the tab order');
    await pg.keyboard.press('ArrowUp'); const f1 = await pg.evaluate(() => document.activeElement.dataset.f);
    assert(f1 === 'skc:design|skill-10-review', 'ArrowUp moves to the row above: ' + f1);
    await pg.keyboard.press('Space'); await pg.waitForTimeout(100);
    assert(await cell('design', 'skill-10-review').getAttribute('data-s') === 'pend', 'Space toggles');
    assert(await pg.evaluate(() => document.activeElement.dataset.f) === 'skc:design|skill-10-review', 'focus stays on the cell');
    await pg.keyboard.press('Home'); assert(/^skc:design\|/.test(await pg.evaluate(() => document.activeElement.dataset.f)) && await pg.evaluate(() => document.activeElement.dataset.c) === '0', 'Home goes to the row start');
    // remove a held skill: staged removal; undo it
    await cell('boss', 'grilling').click(); assert(await cell('boss', 'grilling').getAttribute('data-s') === 'gone', 'a held cell stages a removal');
    await cell('boss', 'grilling').click(); assert(await cell('boss', 'grilling').getAttribute('data-s') === 'on', 'clicking again undoes it');
    // refused: a dirty Setup draft on design-copy
    await pg.evaluate(() => { openTalk('design-copy', false); setPane('setup'); }); await pg.fill('#tsd', 'Writes copy, edited.');
    await pg.evaluate(() => setPane('skills')); await pg.waitForTimeout(200);
    assert(await cell('design-copy', 'skill-20-review').getAttribute('aria-disabled') === 'true' && /Setup for design-copy has changes/.test(await cell('design-copy', 'skill-20-review').getAttribute('title')), 'a refused cell says why in its title');
    await cell('design-copy', 'skill-20-review').click({ force: true }); assert(/Setup for design-copy has changes/.test(await pg.locator('#stgm').textContent()), 'and pressing it says why');
    await pg.evaluate(() => { dr = null; render(); });
    await shot('staged');
    // filters
    await pg.fill('#skq', 'perf'); await pg.waitForTimeout(100);
    const pc = await pg.locator('.skg thead tr:nth-child(2) th').count() - 1; assert(pc === 11, 'filter: ' + pc + ' perf skills');
    await pg.fill('#skq', '');
    await pg.getByRole('radio', { name: 'Only held' }).click(); await pg.waitForTimeout(100);
    const hc = await pg.locator('.skg thead tr:nth-child(2) th').count() - 1; assert(hc > 3 && hc < 20, 'Only held: ' + hc + ' columns');
    await shot('held');
    await pg.getByRole('radio', { name: 'Nobody holds' }).click(); await pg.waitForTimeout(100);
    const nc = await pg.locator('.skg thead tr:nth-child(2) th').count() - 1; assert(nc + hc === cols, `Nobody holds: ${nc} (+ ${hc} held = ${cols})`);
    await pg.getByRole('radio', { name: 'All' }).click();
    // review and write: one dialog for both cards
    await pg.click('#stgrev'); await pg.waitForSelector('#pdlg[open]'); await pg.waitForTimeout(200);
    assert(await pg.locator('#pdlist .pf').count() === 2, 'one review for both touched files');
    await pg.click('#pdgo'); await pg.waitForTimeout(1000);
    assert(/skill-10-review/.test(fs.readFileSync(F.agentFile('design-copy'), 'utf8')) && /skill-10-review/.test(fs.readFileSync(F.agentFile('design'), 'utf8')), 'both files written');
    assert(await cell('design-copy', 'skill-10-review').getAttribute('data-s') === 'on', 'the matrix follows the written files');
    if (process.env.COPY === '1') await require('./copy-steps')(pg, F, { assert, shot, cell });
    await pg.setViewportSize({ width: 980, height: 900 }); await pg.waitForTimeout(400); await shot('matrix-980');
    assert(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no page scroll sideways at 980: the matrix scrolls in the pane');
    assert(!errs.length, 'no console errors ' + errs.join('\n'));
    console.log('ALL OK');
  } catch (e) { console.error(e); process.exitCode = 1; await shot('fail'); }
  await br.close(); F.close(); setTimeout(() => process.exit(), 100);
})();
