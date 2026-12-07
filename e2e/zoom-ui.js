// Playwright checks for board zoom, pan, Fit with a readable floor, the minimap, keys, per-project memory, and card drag / wiring / skill drop at 60%, 100%, 150%.
const fs = require('fs'), path = require('path'), { start } = require('./fixture');
const SHOTS = path.join(__dirname, 'shots'); fs.mkdirSync(SHOTS, { recursive: true });
const assert = (c, m) => { if (!c) throw new Error('FAILED: ' + m); console.log('ok -', m); };
(async () => {
  const F = await start({ big: true });
  const { chromium } = require('playwright');
  const br = await chromium.launch(), pg = await (await br.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })).newPage();
  const errs = []; pg.on('console', m => { if (m.type() === 'error') errs.push(m.text()); }); pg.on('pageerror', e => errs.push(String(e)));
  const shot = n => pg.screenshot({ path: path.join(SHOTS, 'z-' + n + '.png') });
  const sc = () => pg.evaluate(() => scale), box = id => pg.locator(`.cardb[data-f="c:${id}"]`).boundingBox();
  try {
    await pg.goto(F.base + '/next'); await pg.evaluate(() => { localStorage.setItem('board.skhand', '1'); localStorage.setItem('board.pane', 'board'); localStorage.setItem('board.paneW', '560'); }); await pg.reload();
    await pg.waitForSelector('.cp'); await pg.waitForTimeout(700);
    const s0 = await sc(); assert(s0 >= 0.7 - 1e-9 && s0 <= 1, 'Fit in a narrow pane stops at the readable floor: ' + s0);
    assert(await pg.locator('#mm').isVisible(), 'the board overflows, so the minimap shows');
    assert(await pg.locator('#zfit').getAttribute('aria-pressed') === 'true' && (await pg.locator('#zpct').textContent()) === Math.round(s0 * 100) + '%', 'the controls show Fit and the level');
    await shot('fit-narrow');
    // Ctrl+wheel zooms around the pointer: the card under it stays under it
    const b0 = await box('qa'), cx = b0.x + b0.width / 2, cy = b0.y + b0.height / 2;
    await pg.mouse.move(cx, cy); await pg.keyboard.down('Control'); await pg.mouse.wheel(0, -300); await pg.keyboard.up('Control'); await pg.waitForTimeout(200);
    const s1 = await sc(), b1 = await box('qa'); assert(s1 > s0 && Math.abs(b1.x + b1.width / 2 - cx) < 6 && Math.abs(b1.y + b1.height / 2 - cy) < 6, `Ctrl+wheel zooms in (${s0.toFixed(2)} → ${s1.toFixed(2)}) around the pointer`);
    // a plain wheel scrolls
    const st0 = await pg.evaluate(() => $('area').scrollTop); await pg.mouse.wheel(0, 200); await pg.waitForTimeout(200);
    assert(await pg.evaluate(() => $('area').scrollTop) > st0 && Math.abs(await sc() - s1) < 1e-9, 'a plain wheel scrolls, no zoom');
    // drag on the background pans
    const ar = await pg.locator('#area').boundingBox(), sl0 = await pg.evaluate(() => $('area').scrollLeft);
    await pg.mouse.move(ar.x + ar.width - 120, ar.y + 30); await pg.mouse.down(); await pg.mouse.move(ar.x + ar.width - 300, ar.y + 30, { steps: 6 }); await pg.mouse.up();
    assert(await pg.evaluate(() => $('area').scrollLeft) !== sl0, 'a drag on the background pans');
    // keys while the board has focus
    await pg.locator('#area').focus(); await pg.keyboard.press('0'); assert(Math.abs(await sc() - 1) < 1e-9 && (await pg.locator('#zpct').textContent()) === '100%', '0 goes to 100%');
    await pg.keyboard.press('+'); assert(await sc() === 1.25, '+ zooms in a step'); await pg.keyboard.press('-'); await pg.keyboard.press('-'); assert(await sc() === 0.9, '- zooms out');
    await pg.evaluate(() => { $('area').scrollLeft = 60; $('area').scrollTop = 100; }); await pg.keyboard.press('ArrowLeft'); await pg.keyboard.press('ArrowUp');
    assert(JSON.stringify(await pg.evaluate(() => [$('area').scrollLeft, $('area').scrollTop])) === '[0,40]', 'arrows pan ' + JSON.stringify(await pg.evaluate(() => [$('area').scrollLeft, $('area').scrollTop, $('area').scrollWidth, $('area').clientWidth, document.activeElement.id])));
    // minimap: a click moves the view
    await pg.evaluate(() => zoomTo(1.5)); await pg.waitForTimeout(100); const mm = await pg.locator('#mm svg').boundingBox(), v0 = await pg.evaluate(() => [$('area').scrollLeft, $('area').scrollTop]);
    await pg.mouse.click(mm.x + mm.width - 4, mm.y + mm.height - 4); await pg.waitForTimeout(100);
    const v1 = await pg.evaluate(() => [$('area').scrollLeft, $('area').scrollTop]); assert(v1[0] !== v0[0] || v1[1] !== v0[1], 'the minimap moves the view');
    await shot('zoomed');
    // remembered per project
    await pg.waitForTimeout(500); const kept = await pg.evaluate(() => [scale, $('area').scrollLeft, $('area').scrollTop]); await pg.reload(); await pg.waitForSelector('.cp'); await pg.waitForTimeout(700);
    const back = await pg.evaluate(() => [scale, $('area').scrollLeft, $('area').scrollTop]); await pg.waitForTimeout(1500); // the first feed answer redraws the board, which would cut off a drag
    assert(back[0] === kept[0] && Math.abs(back[1] - kept[1]) < 2 && Math.abs(back[2] - kept[2]) < 2, 'zoom and position are remembered: ' + JSON.stringify([kept, back]));
    // at 60, 100, 150: card drag, wiring, skill drop
    for (const z of [0.6, 1, 1.5]) {
      await pg.evaluate(z => { zoomTo(z); document.querySelector('.cardb[data-f="c:design-copy"]').scrollIntoView({ block: 'center', inline: 'center' }); }, z); await pg.waitForTimeout(200);
      const p0 = await pg.evaluate(() => ({ ...lay().pos['design-copy'] })), c = await box('design-copy');
      await pg.mouse.move(c.x + 20, c.y + 10); await pg.mouse.down(); await pg.mouse.move(c.x + 20 + 60, c.y + 10 + 30, { steps: 6 }); await pg.mouse.up(); await pg.waitForTimeout(300);
      const p1 = await pg.evaluate(() => b.pos['design-copy']);
      assert(Math.abs(p1.x - p0.x - 60 / z) <= 2 && Math.abs(p1.y - p0.y - 30 / z) <= 2, `at ${z * 100}%: a card drag moves it by the screen distance / zoom (${p1.x - p0.x}, ${p1.y - p0.y})`);
      await pg.evaluate(() => document.querySelector('[data-f="p:boss"]').scrollIntoView({ block: 'center', inline: 'center' }));
      await pg.locator('[data-f="p:boss"]').click(); await pg.evaluate(() => document.querySelector('.cardb[data-f="c:design-icons"]').scrollIntoView({ block: 'center', inline: 'center' }));
      await pg.locator('.cardb[data-f="c:design-icons"]').click(); await pg.waitForTimeout(200);
      assert(await pg.evaluate(() => b.parent['design-icons']) === 'boss', `at ${z * 100}%: wiring works`);
      await pg.evaluate(() => { b = B.wire(b, 'design', 'design-icons'); b.pos = {}; changed(); }); await pg.waitForTimeout(300);
      // skill drop: Library, hold over the Board tab, drop on qa-a2
      await pg.evaluate(() => document.querySelector('.cardb[data-f="c:qa-a2"]').scrollIntoView({ block: 'center', inline: 'center' }));
      await pg.click('#libb'); await pg.waitForSelector('.lr');
      const row = pg.locator('.lr', { has: pg.locator('b', { hasText: /^grilling$/ }) }); await row.hover(); await pg.mouse.down();
      const tb = await pg.locator('#pt-board').boundingBox(); await pg.mouse.move(tb.x + 10, tb.y + 10, { steps: 5 }); await pg.waitForTimeout(700); await pg.mouse.move(tb.x + 12, tb.y + 12, { steps: 2 });
      const q = await box('qa-a2'); await pg.mouse.move(q.x + q.width / 2, q.y + q.height / 2, { steps: 8 }); await pg.mouse.move(q.x + q.width / 2 + 2, q.y + q.height / 2, { steps: 2 }); await pg.mouse.up(); await pg.waitForTimeout(300);
      assert(await pg.evaluate(() => stg['qa-a2']?.add.includes('grilling')), `at ${z * 100}%: a skill dropped on qa-a2 hits qa-a2 ` + await pg.evaluate(() => JSON.stringify([sm, stg, pane, dsk])));
      await pg.evaluate(() => { stg = {}; sm = null; render(); });
      if (z === 1.5) await shot('150');
    }
    // the legend is not covered
    await pg.click('#legb'); const lg = await pg.locator('#legend').boundingBox(), zc = await pg.locator('#zc').boundingBox(), m2 = await pg.locator('#mm').boundingBox();
    assert(lg.x + lg.width < zc.x && (!m2 || lg.x + lg.width < m2.x), 'the legend and the zoom controls do not overlap'); await shot('legend'); await pg.click('#legb');
    await pg.setViewportSize({ width: 980, height: 900 }); await pg.evaluate(() => zoomTo('fit')); await pg.waitForTimeout(300); await shot('fit-980');
    assert(await pg.evaluate(() => scale) >= 0.7, 'Fit at 980 keeps the floor too');
    assert(!errs.length, 'no console errors ' + errs.join('\n'));
    console.log('ALL OK');
  } catch (e) { console.error(e, errs); process.exitCode = 1; await shot('fail'); }
  await br.close(); F.close(); setTimeout(() => process.exit(), 100);
})();
