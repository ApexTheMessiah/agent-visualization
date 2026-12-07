// Playwright checks for team templates in the Team pane: the list, save (and replace asks first), apply with a server error shown verbatim,
// apply in another project straight to the proposal review, accept writes the files, From template in the proposal, delete.
const fs = require('fs'), path = require('path'), { start } = require('./fixture');
const SHOTS = path.join(__dirname, 'shots'); fs.mkdirSync(SHOTS, { recursive: true });
const assert = (c, m) => { if (!c) throw new Error('FAILED: ' + m); console.log('ok -', m); };
(async () => {
  const F = await start({ tpl: true });
  const { chromium } = require('playwright');
  const br = await chromium.launch(), pg = await (await br.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })).newPage();
  const errs = []; pg.on('console', m => { if (m.type() === 'error' && !/status of (400|409)/.test(m.text())) errs.push(m.text()); }); pg.on('pageerror', e => errs.push(String(e)));
  const shot = n => pg.screenshot({ path: path.join(SHOTS, 't-' + n + '.png') }), tpls = async () => (await F.call('GET', '/api/templates')).j.templates;
  try {
    await pg.goto(F.base + '/next'); await pg.evaluate(k => { localStorage.setItem('board.pane', 'team'); localStorage.setItem('board.project', k); }, F.KEY); await pg.reload();
    await pg.waitForSelector('#ttpl .tpl'); await pg.waitForTimeout(500);
    await pg.locator('.row[data-f="r:design"]').click(); await pg.waitForTimeout(300);
    assert(await pg.locator('#ttpl .tpl').count() === 2, 'the Team pane lists both templates');
    assert(/design-copy.*sonnet.*house-style/s.test(await pg.locator('#ttpl .tpl', { hasText: 'Design team' }).textContent()), 'members with model and skill chips');
    assert(/Its leads come first; apply a lead template to each lead for its agents/.test(await pg.locator('#ttpl .tpl', { hasText: 'Core' }).textContent()), 'a Boss template says the one-level rule');
    await shot('list');
    // save: a name that exists asks first
    await pg.locator('[data-f="tpopen"]').click(); assert(await pg.evaluate(() => document.activeElement.dataset.f) === 'tpn', 'focus in the name');
    await pg.fill('[data-f="tpn"]', 'Design team'); await pg.waitForTimeout(100);
    assert((await pg.locator('[data-f="tpsave"]').textContent()) === 'Replace template' && /exists/.test(await pg.locator('#tpex').textContent()), 'an existing name asks first');
    await pg.fill('[data-f="tpn"]', 'Design two'); await pg.locator('[data-f="tpsave"]').click(); await pg.waitForTimeout(500);
    assert((await tpls()).some(t => t.name === 'Design two' && t.members.length === 2), 'Save this team as a template saved it');
    // apply here: the server's error, verbatim
    await pg.locator('[data-f="tpa:Design team"]').click(); await pg.waitForTimeout(100);
    assert(await pg.evaluate(() => document.activeElement.dataset.f) === 'tpt:Design team', 'Apply to… focuses the picker');
    await pg.locator('[data-f="tpgo:Design team"]').click(); await pg.waitForSelector('#pdlg[open]', { timeout: 8000 });
    assert(/no change/.test(await pg.locator('#pdlist').textContent()), 'applied to the team it came from: a proposal of no changes, in the review'); await pg.click('#pdback');
    await pg.evaluate(() => setPane('team')); await pg.locator('[data-f="tpa:Design team"]').click(); await pg.locator('[data-f="tpgo:Design team"]').click(); await pg.waitForTimeout(600);
    const er = await pg.locator('#ttpl .err').textContent(); assert(/design has a proposal waiting for You\. Accept or reject it first\./.test(er), 'a server error is shown as it came: ' + er);
    await shot('error');
    await pg.locator('[data-f="tpano:Design team"]').click();
    // delete with a confirm
    await pg.locator('[data-f="tpd:Design two"]').click(); await pg.locator('[data-f="tpdgo:Design two"]').click(); await pg.waitForTimeout(500);
    assert(!(await tpls()).some(t => t.name === 'Design two'), 'Delete… then Delete template removed it');
    // apply Core in Shop2: straight to the review; accept writes design.md there
    await pg.locator('.pick', { hasText: 'Shop2' }).click(); await pg.waitForTimeout(1500);
    await pg.locator('.row[data-f="r:boss"]').click(); await pg.evaluate(() => setPane('team')); await pg.waitForTimeout(500);
    await pg.locator('[data-f="tpa:Core"]').click(); await pg.locator('[data-f="tpgo:Core"]').click();
    await pg.waitForSelector('#pdlg[open]', { timeout: 8000 });
    assert(/Accept Boss's proposal/.test(await pg.locator('#pdtitle').textContent()) && /design\.md/.test(await pg.locator('#pdlist').textContent()), 'Apply goes straight to the proposal review');
    await shot('review');
    await pg.click('#pdback'); await pg.waitForTimeout(300);
    assert(/From template Core/.test(await pg.locator('#tprop').textContent()), 'the proposal says From template Core'); await shot('proposal');
    assert(!/false/.test(await pg.locator('#tcard').textContent()), 'a card without skills shows no stray text');
    await pg.locator('#tprop').getByRole('button', { name: /^Accept/ }).click(); await pg.waitForSelector('#pdlg[open]'); await pg.click('#pdgo'); await pg.waitForTimeout(1000);
    assert(fs.existsSync(path.join(F.D3, '.claude', 'agents', 'design.md')), 'accept wrote design.md in Shop2');
    await pg.setViewportSize({ width: 980, height: 900 }); await pg.evaluate(() => setPane('team')); await pg.waitForTimeout(400); await shot('list-980');
    assert(!errs.length, 'no console errors ' + errs.join('\n'));
    console.log('ALL OK');
  } catch (e) { console.error(e); process.exitCode = 1; await shot('fail'); }
  await br.close(); F.close(); setTimeout(() => process.exit(), 100);
})();
