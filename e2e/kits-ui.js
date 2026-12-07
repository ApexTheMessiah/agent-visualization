// Playwright checks for skill kits in the Skills pane: the strip, dragging a kit onto a row, Give to by keyboard, Save as kit (and replace), Delete with a dialog.
const fs = require('fs'), path = require('path'), { start } = require('./fixture');
const SHOTS = path.join(__dirname, 'shots'); fs.mkdirSync(SHOTS, { recursive: true });
const assert = (c, m) => { if (!c) throw new Error('FAILED: ' + m); console.log('ok -', m); };
(async () => {
  const F = await start({});
  for (const [name, skills] of [['Design basics', ['frontend-design', 'house-style', 'not-here']], ['Review', ['verification-before-completion']]]) { const r = await F.call('POST', '/api/kits', { name, skills }); if (r.code !== 200) throw new Error(JSON.stringify(r.j)); }
  const { chromium } = require('playwright');
  const br = await chromium.launch(), pg = await (await br.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })).newPage();
  const errs = []; pg.on('console', m => { if (m.type() === 'error') errs.push(m.text()); }); pg.on('pageerror', e => errs.push(String(e)));
  const shot = n => pg.screenshot({ path: path.join(SHOTS, 'k-' + n + '.png') }), kits = async () => (await F.call('GET', '/api/kits')).j.kits;
  const chip = n => pg.locator(`.kit[data-f="kit:${n}"]`);
  try {
    await pg.goto(F.base + '/next'); await pg.evaluate(() => { localStorage.setItem('board.skhand', '1'); localStorage.setItem('board.pane', 'skills'); localStorage.setItem('board.paneW', '1000'); }); await pg.reload();
    await pg.waitForSelector('.kit'); await pg.waitForTimeout(600);
    assert(await pg.locator('.kit').count() === 2, 'the strip shows both kits');
    assert(/not-here \(not installed here\)/.test(await chip('Design basics').getAttribute('title')) && await chip('Design basics').locator('.kmiss').count() === 1, 'ids not installed here are marked');
    await shot('strip');
    // drag a kit onto a row
    await chip('Design basics').dragTo(pg.locator('.skg th.cn', { has: pg.locator('[data-f="skn:design-icons"]') }));
    await pg.waitForTimeout(200);
    const m1 = await pg.locator('#stgm').textContent();
    assert(/Staged kit Design basics for design-icons: frontend-design, house-style/.test(m1) && /Skipped not-here: not installed here/.test(m1), 'drag a kit onto a row stages what it lacks and says what it skipped: ' + m1);
    assert(await pg.locator('.skc[data-f="skc:design-icons|house-style"]').getAttribute('data-s') === 'pend', 'the matrix shows them staged');
    // refusal: Review onto the Boss, which has it
    await chip('Review').dragTo(pg.locator('.skg th.cn', { has: pg.locator('[data-f="skn:boss"]') })); await pg.waitForTimeout(200);
    assert(/Can't give kit Review to Boss: Boss already has every skill/.test(await pg.locator('#stgm').textContent()), 'a kit the card has is refused with a reason: ' + await pg.locator('#stgm').textContent());
    // Give to by keyboard
    await chip('Design basics').focus(); await pg.keyboard.press('Enter'); await pg.waitForTimeout(100);
    assert(await pg.evaluate(() => document.activeElement.getAttribute('role')) === 'menuitem', 'the kit menu opens with focus inside');
    let lab = ''; for (let i = 0; i < 6 && !/design-copy/.test(lab); i++) { await pg.keyboard.press('ArrowDown'); lab = await pg.evaluate(() => document.activeElement.textContent); }
    await shot('menu');
    await pg.keyboard.press('Enter'); await pg.waitForTimeout(200);
    assert(await pg.locator('.skc[data-f="skc:design-copy|frontend-design"]').getAttribute('data-s') === 'pend', 'Give to design-copy staged the skill it lacked');
    assert(await pg.evaluate(() => document.activeElement.dataset.f) === 'kit:Design basics', 'focus back on the kit');
    // Save as kit from a row menu; then again with the same name asks first
    await pg.locator('[data-f="skm:boss"]').click(); await pg.getByRole('menuitem', { name: 'Save as kit…' }).click(); await pg.waitForSelector('#kitdlg[open]');
    await pg.fill('#kdname', 'Boss kit'); await pg.click('#kdgo'); await pg.waitForTimeout(400);
    assert((await kits()).some(k => k.name === 'Boss kit' && k.skills.join() === 'grilling,verification-before-completion,house-style'), 'Save as kit saved the Boss\'s skills');
    await pg.locator('[data-f="skm:design"]').click(); await pg.getByRole('menuitem', { name: 'Save as kit…' }).click(); await pg.waitForSelector('#kitdlg[open]');
    await pg.fill('#kdname', 'Boss kit'); await pg.waitForTimeout(100);
    assert(/exists with 3 skills/.test(await pg.locator('#kdbody').textContent()) && (await pg.locator('#kdgo').textContent()) === 'Replace kit', 'an existing name asks first: Replace kit');
    await shot('replace'); await pg.click('#kdback');
    assert((await kits()).find(k => k.name === 'Boss kit').skills.length === 3, 'Cancel kept the old kit');
    // delete with a dialog
    await chip('Review').click(); await pg.getByRole('menuitem', { name: 'Delete kit…' }).click(); await pg.waitForSelector('#kitdlg[open]');
    assert(/Delete kit Review\?/.test(await pg.locator('#kdtitle').textContent()), 'delete asks in a dialog'); await shot('delete');
    await pg.click('#kdgo'); await pg.waitForTimeout(400);
    assert(!(await kits()).some(k => k.name === 'Review') && await chip('Review').count() === 0, 'deleted');
    // the one review writes it
    await pg.click('#stgrev'); await pg.waitForSelector('#pdlg[open]'); await pg.click('#pdgo'); await pg.waitForTimeout(800);
    assert(/^skills: frontend-design, house-style$/m.test(fs.readFileSync(F.agentFile('design-icons'), 'utf8')), 'design-icons.md got the kit');
    // Edit file…: skills are chips with Remove, and Add skill searches the Library; Escape closes the search, not the dialog
    await pg.evaluate(() => openFile('design')); await pg.waitForSelector('#fdlg[open]'); await pg.waitForTimeout(500);
    await pg.click('#fdskills [aria-label="Remove skill frontend-design"]'); await pg.click('#fdskadd'); await pg.fill('#fdskq', 'grill'); await pg.keyboard.press('Enter');
    assert(JSON.stringify(await pg.evaluate(() => fd.skills)) === '["grilling"]', 'a chip is removed and a searched skill is added with Enter');
    await shot('edit-skills'); await pg.keyboard.press('Escape');
    assert(await pg.locator('#fdlg[open]').count() === 1 && await pg.locator('#fdskq').count() === 0, 'Escape closes the search and keeps the dialog');
    await pg.click('#fdgo'); await pg.waitForSelector('#fdreview:not([hidden])'); assert(/skills: grilling/.test(await pg.locator('#fdreview').textContent()), 'the review shows the new skills line');
    await pg.click('#fdback'); await pg.click('#fdback'); await pg.waitForSelector('#fdlg', { state: 'hidden' });
    // Remove line on a lead: it goes to Not connected and its agents stay stacked under it
    await pg.evaluate(() => { setPane('board'); sel = 'design'; render(); }); await pg.locator('#sel button', { hasText: 'Remove line' }).click(); await pg.waitForTimeout(400);
    assert(await pg.evaluate(() => { const L = lay(); return b.parent.design === null && L.pos.design.loose && L.pos['design-icons']?.stack && b.parent['design-icons'] === 'design'; }), 'a lead without its line is under Not connected with its agents');
    await pg.setViewportSize({ width: 980, height: 900 }); await pg.waitForTimeout(300); await shot('strip-980');
    assert(!errs.length, 'no console errors ' + errs.join('\n'));
    console.log('ALL OK');
  } catch (e) { console.error(e); process.exitCode = 1; await shot('fail'); }
  await br.close(); F.close(); setTimeout(() => process.exit(), 100);
})();
