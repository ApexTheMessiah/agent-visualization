// Playwright checks for the Skills pane's measured detail (/api/skilluse) and the preload wording. skuse is seeded by editing board.json
// (what the runner would record from Skill and Agent calls in the stream), not by feeding the fake session stream lines.
const fs = require('fs'), path = require('path'), { start } = require('./fixture');
const SHOTS = path.join(__dirname, 'shots'); fs.mkdirSync(SHOTS, { recursive: true });
const assert = (c, m) => { if (!c) throw new Error('FAILED: ' + m); console.log('ok -', m); };
(async () => {
  const F = await start({});
  const since = Date.now() - 3 * 864e5, KEY = F.KEY;
  F.edit(d => { d.skuse = { [KEY]: { since, use: { 'design-copy': { 'house-style': { n: 2, t: Date.now() }, 'api-contracts': { n: 1, t: Date.now() } } }, calls: { 'design-copy': 5 } } }; });
  const { chromium } = require('playwright');
  const br = await chromium.launch(), pg = await (await br.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })).newPage();
  const errs = []; pg.on('console', m => { if (m.type() === 'error') errs.push(m.text()); }); pg.on('pageerror', e => errs.push(String(e)));
  const shot = n => pg.screenshot({ path: path.join(SHOTS, 'u-' + n + '.png') });
  try {
    await pg.goto(F.base + '/next'); await pg.evaluate(() => { localStorage.setItem('board.skhand', '1'); localStorage.setItem('board.pane', 'skills'); localStorage.setItem('board.paneW', '1000'); }); await pg.reload();
    await pg.waitForSelector('.skg'); await pg.waitForTimeout(800);
    assert(/~\d+ tok on every call/.test(await pg.locator('[data-l="design-copy"]').textContent()), 'an agent: "~N tok on every call"');
    assert(/~\d+ tok each turn/.test(await pg.locator('[data-l="boss"]').textContent()), 'a manager: "each turn"');
    assert(/Agent calls counted since/.test(await pg.locator('#sku').textContent()), 'the header says since when calls are counted');
    assert(await pg.evaluate(() => { const s = skl.find(x => x.id === 'house-style'), t = s.t; s.t = 30000; const r = bigSk('design-copy'); s.t = t; return /on every call/.test(r || ''); }), 'the Large warning applies to agents too');
    await pg.locator('[data-f="skn:design-copy"]').click(); await pg.waitForTimeout(300);
    const dt = await pg.locator('#skd-design-copy').textContent();
    assert(/Called 5 times since .* ~\d+ tokens per call, so ~\d+ so far/.test(dt), 'measured calls and cost: ' + dt);
    assert(/Loaded with the Skill tool: house-style ×2, api-contracts ×1/.test(dt), 'Skill tool loads');
    assert(/Picked up on demand, not in its file:\s*\+ api-contracts/.test(dt), 'extra from the server: a skill loaded that is not in its file');
    assert(await pg.locator('[data-f="skn:design-copy"]').getAttribute('aria-expanded') === 'true', 'the name is a disclosure');
    await pg.locator('[data-f="skn:boss"]').click(); await pg.waitForTimeout(200);
    assert(/part of its prompt/.test(await pg.locator('#skd-boss').textContent()), 'a manager: nothing to count');
    await pg.locator('[data-f="skn:design-icons"]').click(); await pg.waitForTimeout(200);
    assert(/Never called since/.test(await pg.locator('#skd-design-icons').textContent()), 'never called: a neutral line');
    await shot('detail');
    // an agent with no extra says none seen; stage the extra one
    assert(/none seen/.test(await pg.locator('#skd-design-icons').textContent()), 'an empty extra reads "none seen"');
    await pg.getByRole('button', { name: 'Stage adding api-contracts to design-copy' }).click(); await pg.waitForTimeout(200);
    assert(/1 staged skill change/.test(await pg.locator('#stg').textContent()), 'on-demand skill staged with one click');
    await shot('extra');
    await pg.click('#stgdis');
    await pg.locator('#skd-design-icons').getByRole('button', { name: /Ask Design lead about it/ }).click(); await pg.waitForTimeout(300);
    assert(/^design-icons has not been called since .*\. Do we still need it\?$/.test(await pg.locator('#ttext').inputValue()), 'Ask its lead prefills the lead\'s box, not sent: ' + await pg.locator('#ttext').inputValue());
    await pg.locator('#ttext').fill('');
    await pg.evaluate(() => { setPane('skills'); SU = { since: null, cards: {} }; SK.key = ''; renderSkills(); });
    assert(/No calls recorded yet/.test(await pg.locator('#skd-design-copy').textContent()) && /No agent calls recorded yet/.test(await pg.locator('#sku').textContent()), 'nothing recorded yet: says so');
    await pg.setViewportSize({ width: 980, height: 900 }); await pg.evaluate(() => { suKey = null; loadSU(); }); await pg.waitForTimeout(500); await shot('detail-980');
    assert(!errs.length, 'no console errors ' + errs.join('\n'));
    console.log('ALL OK');
  } catch (e) { console.error(e); process.exitCode = 1; await shot('fail'); }
  await br.close(); F.close(); setTimeout(() => process.exit(), 100);
})();
