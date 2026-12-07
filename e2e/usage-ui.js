// Playwright checks for the usage history in the Usage popover: 14 day slots (recorded, no turns, not recorded), the tooltip line on hover and
// on keyboard focus, today against the 7-day average, the share by card for Today / 7 days / 30 days, the hidden table, and the empty state.
// The history is seeded into board.json (useday) before the page opens; the server reads it on every request.
const fs = require('fs'), path = require('path'), { start } = require('./fixture');
const SHOTS = path.join(__dirname, 'shots'); fs.mkdirSync(SHOTS, { recursive: true });
const assert = (c, m) => { if (!c) throw new Error('FAILED: ' + m); console.log('ok -', m); };
const day = k => { const t = new Date(); t.setDate(t.getDate() + k); return t.toLocaleDateString('sv'); };
(async () => {
  const F = await start({});
  const { chromium } = require('playwright');
  const br = await chromium.launch(), ctx = await br.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }), pg = await ctx.newPage();
  const errs = []; pg.on('console', m => { if (m.type() === 'error') errs.push(m.text()); }); pg.on('pageerror', e => errs.push(String(e)));
  const shot = n => pg.screenshot({ path: path.join(SHOTS, 'u-' + n + '.png') });
  const open = async () => { await pg.click('#useb'); await pg.waitForSelector('#usepop .uhs h3, #usepop .uhs .sl:not(:has-text("Loading"))', { timeout: 10000 }); await pg.waitForTimeout(300); };
  try {
    // 1. no history yet: an honest empty state (usage today, so the meter shows)
    F.edit(d => { d.usage = { [F.KEY]: { boss: { tok: 1000, cost: 0.01, turns: 1, day: day(0), dtok: 1000, dcost: 0.01 } } }; });
    await pg.goto(F.base + '/next'); await pg.evaluate(k => { localStorage.setItem('board.pane', 'board'); localStorage.setItem('board.project', k); }, F.KEY); await pg.reload();
    await pg.waitForSelector('#useb:not([hidden])', { timeout: 10000 }); await open();
    assert(/No history yet/.test(await pg.locator('#usepop .uhs').textContent()), 'with no history the popover says so, with no chart');
    await pg.keyboard.press('Escape');
    // 2. a history: 10 days ago the first record, a day with no turns since, today
    const c = (boss, design) => ({ tok: boss + design, cost: (boss + design) / 1e5, turns: 2, cards: { boss: { tok: boss, cost: boss / 1e5, turns: 1 }, design: { tok: design, cost: design / 1e5, turns: 1 } } });
    F.edit(d => { d.useday = { [F.KEY]: { [day(-10)]: c(40000, 20000), [day(-6)]: c(90000, 30000), [day(-3)]: c(10000, 50000), [day(-1)]: c(30000, 30000), [day(0)]: c(20000, 100000) } }; });
    await open(); await pg.waitForSelector('#usepop svg.uhc'); await shot('chart');
    assert(await pg.locator('#usepop svg.uhc .ub').count() === 14, '14 day slots');
    assert(await pg.locator('#usepop svg.uhc rect.b').count() === 5 && await pg.locator('#usepop svg.uhc rect.z.nr').count() === 3, 'a bar for each recorded day; the 3 days before the history are not drawn as measured');
    assert(/^Today: 120k tokens, \$1\.20, 2 turns$/.test(await pg.locator('#usepop .uht').textContent()), 'the line under the chart shows today');
    await pg.locator(`#usepop [data-f="uday:${day(-2)}"]`).hover(); assert(/: no turns$/.test(await pg.locator('#usepop .uht').textContent()), 'hover: a day after the first record with no turns says no turns');
    await pg.locator(`#usepop [data-f="uday:${day(-12)}"]`).focus(); assert(/not recorded, before the history starts$/.test(await pg.locator('#usepop .uht').textContent()), 'keyboard focus: a day before the history says not recorded');
    await pg.keyboard.press('Tab'); assert(await pg.evaluate(() => document.activeElement.getAttribute('data-f')) === 'uday:' + day(-11), 'Tab moves to the next day');
    assert(/^Today 120k tokens against your 7-day average of 34k\./.test(await pg.locator('#usepop .uav').textContent()), 'today against the 7-day average (240k over the 7 days before today)');
    const rows = await pg.locator('#usepop table.sr tbody tr').count(); assert(rows === 14 && /not recorded/.test(await pg.locator('#usepop table.sr').textContent()), 'a hidden table with the same 14 days');
    const sh = async () => (await pg.locator('#usepop .ush').textContent());
    assert(/Boss/.test(await sh()) && await pg.locator('[data-f="urng:7"]').getAttribute('aria-pressed') === 'true', '7 days is the default range');
    await pg.click('[data-f="urng:1"]'); assert(/^Design.*83%/.test(await sh()) && await pg.evaluate(() => document.activeElement.getAttribute('data-f')) === 'urng:1', 'Today: design leads with 83%, and the focus stays on the button: ' + await sh() + ' / ' + await pg.evaluate(() => document.activeElement.getAttribute('data-f')));
    await pg.click('[data-f="urng:30"]'); assert(/Boss.*190k/.test(await sh()), '30 days: every recorded day counts');
    await shot('ranges');
    await pg.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark')); await pg.waitForTimeout(200); await shot('dark');
    await pg.setViewportSize({ width: 980, height: 900 }); await pg.waitForTimeout(300); await shot('980');
    const bx = await pg.locator('#usepop').boundingBox(); assert(bx.x >= 0 && bx.x + bx.width <= 980, 'the popover fits at 980 wide');
    assert(!errs.length, 'no console errors ' + errs.join('\n'));
    console.log('ALL OK');
  } catch (e) { console.error(e); process.exitCode = 1; await shot('fail'); }
  await br.close(); F.close(); setTimeout(() => process.exit(), 100);
})();
