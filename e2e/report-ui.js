// Playwright checks for run reports: the chat card, the Reports list in Changes, the report view, Copy as Markdown, Print (only the report),
// and that an unmeasured part is left out. The report comes from a real POST /api/merge in the git fixture; its per-card numbers, skills and
// proposals are seeded into board.json's run first (fixture.js report: true).
const fs = require('fs'), path = require('path'), { start } = require('./fixture');
const SHOTS = path.join(__dirname, 'shots'); fs.mkdirSync(SHOTS, { recursive: true });
const assert = (c, m) => { if (!c) throw new Error('FAILED: ' + m); console.log('ok -', m); };
(async () => {
  const F = await start({ work: true, report: true });
  const { chromium } = require('playwright');
  const br = await chromium.launch(), ctx = await br.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }), pg = await ctx.newPage();
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: F.base });
  const errs = []; pg.on('console', m => { if (m.type() === 'error' && !/\/work\//.test(m.location().url) && !/origin 'null'|ERR_FAILED/.test(m.text())) errs.push(m.text()); }); pg.on('pageerror', e => errs.push(String(e)));
  const shot = n => pg.screenshot({ path: path.join(SHOTS, 'r-' + n + '.png') });
  try {
    await pg.goto(F.base + '/next'); await pg.evaluate(k => { localStorage.setItem('board.pane', 'board'); localStorage.setItem('board.project', k); }, F.KEY); await pg.reload();
    await pg.waitForSelector('#tmsgs .fi', { timeout: 10000 }); await pg.waitForTimeout(800);
    const card = pg.locator('#tmsgs .fi', { hasText: 'A run was merged' });
    assert(await card.count() === 1 && /Merged 9 files/.test(await card.textContent()), 'the chat shows the report as a card with its summary');
    await shot('chat');
    await card.getByRole('button', { name: 'Open report' }).click(); await pg.waitForSelector('.rp'); await pg.waitForTimeout(300);
    const rp = await pg.locator('.rp').textContent();
    for (const [re, m] of [[/merged by You · board\/\S+ → main/, 'header: who merged, branch'], [/Files 9 \(\+20 −0, 2 binary\)Turns 10Tokens 510kCost \$3\.84/, 'totals'], [/Boss7412k\$3\.10/, 'per card'], [/A manager's numbers include its agents/, 'the agents note'],
      [/Landing page · Boss → You · not answered/, 'work shown and its outcome'], [/Kiwi as the working name · Short/, 'decisions'], [/Boss \(template Core\): changed design; let go design-icons/, 'hires and let-gos'], [/design-copy: house-style ×2/, 'skills loaded']])
      assert(re.test(rp), m + ': ' + rp.slice(0, 300));
    assert(await pg.locator('.rp a[href*="/work/"]').count() >= 5 && await pg.locator('.rp a', { hasText: 'mock/a/logo.png' }).getAttribute('rel') === 'noopener', 'viewable files link to the worktree copy');
    await shot('view');
    await pg.getByRole('button', { name: 'Copy as Markdown' }).click(); await pg.waitForTimeout(200);
    const md = await pg.evaluate(() => navigator.clipboard.readText());
    assert(/^# Run report: /.test(md) && /\| Boss \| 7 \| 412k \| \$3\.10 \|/.test(md) && /## Decisions taken alone/.test(md), 'Copy as Markdown puts the report on the clipboard');
    assert(/Copied as Markdown/.test(await pg.locator('.rpa [role=status]').textContent()), 'and says so');
    await pg.evaluate(() => { window.print = () => { window.__printed = true; }; });
    await pg.getByRole('button', { name: 'Print' }).click(); assert(await pg.evaluate(() => window.__printed), 'Print calls window.print');
    await pg.emulateMedia({ media: 'print' }); await pg.waitForTimeout(200); await shot('print');
    assert(await pg.evaluate(() => [...document.body.children].filter(e => getComputedStyle(e).display !== 'none' && e.tagName !== 'SCRIPT').map(e => e.id).join()) === 'printbox', 'in print only the report shows');
    await pg.emulateMedia({ media: 'screen' }); await pg.evaluate(() => dispatchEvent(new Event('afterprint')));
    // the list in Changes; back
    await pg.locator('[data-f="rpback"]').click(); await pg.waitForTimeout(300);
    assert(await pg.locator('#chgrl .rpl li').count() === 1, 'Changes lists the report'); await shot('list');
    // a report that measured little shows little: no totals, no cards
    await pg.evaluate(() => { RP.open = 'x'; RP.r = { id: 'x', t: Date.now(), by: 'boss', summary: 'Merged', totals: { hires: 0, fires: 0 }, cards: {}, skills: {}, proposals: [] }; renderRep(); });
    const bare = await pg.locator('.rp').textContent();
    assert(!/Files|Turns|Tokens|Per card|Work shown|Decided alone/.test(bare) && /Hires 0/.test(bare), 'unmeasured parts are not shown, not even as 0');
    await pg.locator('[data-f="rpback"]').click();
    await pg.setViewportSize({ width: 980, height: 900 }); await pg.locator('#chgrl .rpl button').first().click(); await pg.waitForSelector('.rp'); await pg.waitForTimeout(300); await shot('view-980');
    assert(!errs.length, 'no console errors ' + errs.join('\n'));
    console.log('ALL OK');
  } catch (e) { console.error(e); process.exitCode = 1; await shot('fail'); }
  await br.close(); F.close(); setTimeout(() => process.exit(), 100);
})();
