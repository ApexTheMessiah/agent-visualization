// Playwright checks for Activity → Replay on the Board (steps, play, speed, scrubber, packets along lines, reduced motion: glow only, exit
// restores the live view, nothing sent) and the live packet with its Legend switch. Uses fixture.js (work: talk along the lines).
const fs = require('fs'), path = require('path'), { start } = require('./fixture');
const SHOTS = path.join(__dirname, 'shots'); fs.mkdirSync(SHOTS, { recursive: true });
const assert = (c, m) => { if (!c) throw new Error('FAILED: ' + m); console.log('ok -', m); };
(async () => {
  const F = await start({ work: true });
  const { chromium } = require('playwright');
  const br = await chromium.launch(), ctx = await br.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }), pg = await ctx.newPage();
  const errs = []; pg.on('console', m => { if (m.type() === 'error' && !/\/work\//.test(m.location().url) && !/origin 'null'|ERR_FAILED/.test(m.text())) errs.push(m.text()); }); pg.on('pageerror', e => errs.push(String(e)));
  const shot = n => pg.screenshot({ path: path.join(SHOTS, 'p-' + n + '.png') });
  const feedLen = async () => (await F.call('GET', '/api/feed?key=' + encodeURIComponent(F.KEY))).j.items.length;
  // catch every packet the page starts: the dots are short-lived
  await ctx.addInitScript(() => { window.__pk = 0; new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => { if (n.classList?.contains('pk')) window.__pk++; }))).observe(document, { childList: true, subtree: true }); });
  try {
    await pg.goto(F.base + '/next'); await pg.evaluate(k => { localStorage.setItem('board.pane', 'act'); localStorage.setItem('board.project', k); localStorage.setItem('board.paneW', '760'); }, F.KEY); await pg.reload();
    await pg.waitForSelector('#list .fi'); await pg.waitForTimeout(1500); await pg.click('#clearsel').catch(() => {});
    const n0 = await feedLen();
    await pg.click('#rpgo'); await pg.waitForTimeout(400);
    assert(await pg.locator('#rpb').isVisible() && await pg.locator('#app').isVisible(), 'Replay moves to the Board with its bar');
    assert(await pg.evaluate(() => document.activeElement.id) === 'rpplay', 'focus on Play');
    const total = await pg.evaluate(() => RPL.items.length);
    await pg.click('#rpnext'); await pg.click('#rpnext'); await pg.waitForTimeout(100);
    assert(/^2 of /.test(await pg.locator('#rppos').textContent()) && (await pg.locator('#rpnow').textContent()).length > 5, 'step forward shows the item: ' + await pg.locator('#rpnow').textContent());
    // find the step where design shows work to the boss: a packet along the design line
    const k = await pg.evaluate(() => RPL.items.findIndex(i => i.from === 'design' && i.to === 'boss'));
    const before = await pg.evaluate(() => __pk); await pg.evaluate(k => rpGo(k), k); await pg.waitForTimeout(150);
    assert(await pg.evaluate(() => __pk) > before, 'design → Boss sends a dot along their line');
    await shot('packet');
    await pg.click('#rpprev'); assert(await pg.evaluate(() => RPL.i) === k - 1, 'step back');
    // play at 16x runs to the end
    await pg.getByRole('radio', { name: '16×' }).click(); await pg.evaluate(() => rpGo(-1, false)); await pg.click('#rpplay');
    assert((await pg.locator('#rpplay').textContent()) === 'Pause', 'Play becomes Pause');
    await pg.waitForFunction(n => RPL.i === n - 1 && !RPL.play, total, { timeout: 10000 });
    assert(true, 'at 16x it plays every item to the end');
    // the scrubber
    await pg.evaluate(() => { const r = $('rpt'); r.value = RPL.items[2].t; r.dispatchEvent(new Event('input')); });
    assert(await pg.evaluate(() => RPL.i) >= 2, 'the scrubber moves through time');
    await shot('bar');
    // reduced motion: glows only
    await pg.emulateMedia({ reducedMotion: 'reduce' }); const pk1 = await pg.evaluate(() => __pk);
    await pg.evaluate(k => rpGo(k), k); await pg.waitForTimeout(100);
    assert(await pg.evaluate(() => __pk) === pk1 && await pg.locator('.cp.rph').count() > 0, 'reduced motion: no dot, the cards glow');
    await shot('reduced'); await pg.emulateMedia({ reducedMotion: 'no-preference' });
    // Escape exits; nothing was sent
    await pg.keyboard.press('Escape'); await pg.waitForTimeout(200);
    assert(await pg.locator('#feed').isVisible() && !(await pg.evaluate(() => RPL.on)), 'Escape leaves Replay, back in Activity');
    assert(await feedLen() === n0, 'Replay sent nothing');
    // live: a new message while the Board shows sends one dot; the Legend switch turns it off
    await pg.evaluate(() => setPane('board')); await pg.waitForTimeout(300); const pk2 = await pg.evaluate(() => __pk);
    await F.M('design', 'show_work', { title: 'Icons v2', files: ['mock/shot.png'] }); await pg.waitForTimeout(2200);
    assert(await pg.evaluate(() => __pk) > pk2, 'a new message travels its line live');
    await pg.click('#legb'); await pg.click('#livesw'); assert(await pg.locator('#livesw').getAttribute('aria-checked') === 'false', 'the Legend switch turns it off'); await shot('legend'); await pg.click('#legb');
    const pk3 = await pg.evaluate(() => __pk); await F.M('design', 'show_work', { title: 'Icons v3', files: ['mock/shot.png'] }); await pg.waitForTimeout(2200);
    assert(await pg.evaluate(() => __pk) === pk3, 'off: no dot');
    await pg.setViewportSize({ width: 980, height: 900 }); await pg.evaluate(() => setPane('act')); await pg.click('#rpgo'); await pg.waitForTimeout(300); await pg.click('#rpnext'); await shot('bar-980');
    assert(!errs.length, 'no console errors ' + errs.join('\n'));
    console.log('ALL OK');
  } catch (e) { console.error(e, errs); process.exitCode = 1; await shot('fail'); }
  await br.close(); F.close(); setTimeout(() => process.exit(), 100);
})();
