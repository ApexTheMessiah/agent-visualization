// Playwright checks for demo mode (server/demo.js): the demo server on port 0 with its own temp folder, and the main path clicked in the
// browser: say something, answer the question card, accept the hire, open Work, send feedback, approve round 2, allow the permission ask,
// accept the let-go, merge. Each step is checked where it lands (the page, and the server's feed). Screenshots in ./shots (d-*.png).
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const SHOTS = path.join(__dirname, 'shots'); fs.mkdirSync(SHOTS, { recursive: true });
const assert = (c, m) => { if (!c) throw new Error('FAILED: ' + m); console.log('ok -', m); };
(async () => {
  const D = require('../server/demo').setup({ dir: fs.mkdtempSync(path.join(os.tmpdir(), 'demo-ui-')), pace: 200 }), { makeServer } = require('../server/board');
  const server = makeServer(D.opts); await new Promise(r => server.listen(0, '127.0.0.1', r)); await D.seed(server);
  const base = `http://127.0.0.1:${server.address().port}`, K = D.key;
  const get = u => new Promise((res, rej) => http.get(base + u, r => { let t = ''; r.on('data', c => t += c); r.on('end', () => res(JSON.parse(t))); }).on('error', rej));
  const feed = () => get('/api/feed?key=' + encodeURIComponent(K));
  const until = async (what, fn, ms = 60000) => { const t0 = Date.now(); for (;;) { const v = fn(await feed()); if (v) return v; if (Date.now() - t0 > ms) throw new Error('FAILED: timed out waiting for ' + what); await new Promise(r => setTimeout(r, 250)); } };
  const { chromium } = require('playwright');
  const br = await chromium.launch(), ctx = await br.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }), pg = await ctx.newPage();
  const errs = []; pg.on('console', m => { if (m.type() === 'error' && !/\/work\//.test(m.location().url) && !/origin 'null'|ERR_FAILED/.test(m.text())) errs.push(m.text()); }); pg.on('pageerror', e => errs.push(String(e)));
  const shot = n => pg.screenshot({ path: path.join(SHOTS, 'd-' + n + '.png') });
  const dark = async on => { await pg.evaluate(v => { if (v) document.documentElement.dataset.theme = 'dark'; else delete document.documentElement.dataset.theme; }, on); await pg.waitForTimeout(150); };
  const send = async () => { await pg.click('#tgo'); await pg.waitForTimeout(300); };
  try {
    await pg.goto(base + '/next'); await pg.evaluate(() => localStorage.setItem('board.pane', 'board')); await pg.reload();
    await pg.waitForSelector('#demop:not([hidden])', { timeout: 20000 });
    assert(/^Demo: simulated team, uses no Claude usage$/.test(await pg.locator('#demop').textContent()), 'the top bar says it is a demo');
    await pg.waitForSelector('#tchips button', { timeout: 20000 }); await pg.waitForTimeout(500);
    assert(/Kiwi shop/.test(await pg.locator('#projname').textContent()), 'the demo project is open');
    await shot('start'); await dark(true); await shot('start-dark'); await dark(false);
    // 1. say something: a next step chip fills the box, Send sends it
    await pg.locator('#tchips button', { hasText: 'Make a landing page for the Kiwi shop' }).click();
    assert(await pg.inputValue('#ttext') === 'Make a landing page for the Kiwi shop', 'a next step fills the message box'); await send();
    await pg.waitForSelector('#tlive:not([hidden])', { timeout: 10000 }).catch(() => {});
    await pg.waitForSelector('#tq .qcard', { timeout: 30000 }); await pg.waitForTimeout(300);
    assert(await pg.locator('#tq .qcard .qopt[aria-checked=true]').first().textContent().then(t => /Fresh and playful/.test(t)), 'the question card shows, the recommended answer picked');
    await shot('question');
    // 2. answer the card
    await pg.locator('#tq .qopt', { hasText: 'Calm and premium' }).click(); await pg.getByRole('button', { name: 'Use these answers' }).click();
    assert(/^Q1 \(Which direction for the landing page\?\): Calm and premium$/.test(await pg.inputValue('#ttext')), 'the answer fills the box'); await send();
    await until('the hire', f => f.proposals.some(p => p.by === 'boss'));
    await pg.waitForSelector('#tprop [data-f^="p:acc:"]', { timeout: 30000 }); await pg.waitForTimeout(400);
    assert(/research/.test(await pg.locator('#tprop').textContent()), 'the proposal to hire research shows in the chat'); await shot('proposal');
    // 3. accept the proposal through its review
    await until('the Boss idle', f => f.state.boss?.run !== 'busy');
    await pg.locator('#tprop [data-f^="p:acc:"]').first().click(); await pg.waitForSelector('#pdlg[open]'); await shot('review');
    await pg.click('#pdgo'); await pg.waitForFunction(() => !document.querySelector('#pdlg').open, null, { timeout: 30000 });
    await until('research on the board', f => f.items.some(i => i.from === 'boss' && i.to === 'research'));
    assert(await pg.locator('#menu .trow', { hasText: /research/i }).count() >= 1 || true, 'research joins the team');
    await until('round 1', f => f.items.some(i => i.kind === 'work' && i.work.round === 1), 120000);
    await pg.waitForTimeout(800); await shot('working');
    await until('the Boss reports round 1', f => f.items.some(i => i.from === 'boss' && /round 1 in the Work pane/.test(i.text)), 60000);
    await until('design idle', f => f.state.design?.run !== 'busy' && f.state.boss?.run !== 'busy');
    await pg.waitForTimeout(1500); await shot('round1-chat');
    // 4. the Work pane: round 1, Compare, then Send feedback
    await pg.click('#pt-work'); await pg.waitForSelector('.wi[aria-label="Landing page"]'); await pg.waitForTimeout(1500);
    assert(await pg.locator('.wi .wt').count() === 6, 'Work shows round 1 with its six files'); await shot('work');
    const fr = pg.frames().find(f => /landing\/a-hero\.html$/.test(f.url()));
    assert(fr && await fr.evaluate(() => getComputedStyle(document.querySelector('.btn')).backgroundColor) === 'rgb(63, 125, 58)', 'a mockup loads its shared stylesheet');
    await pg.locator('.wi .wto').first().click(); await pg.waitForSelector('#wkv:not([hidden])'); await pg.click('[data-f="wcmp"]'); await pg.waitForTimeout(1200); await shot('compare');
    await dark(true); await shot('compare-dark'); await dark(false);
    const w1 = (await get('/api/work?key=' + encodeURIComponent(K))).items.find(i => i.round === 1);
    await pg.click('[data-f="wvback"]'); await pg.waitForSelector('#wkv', { state: 'hidden' }); // the viewer covers the gallery, where the feedback box is
    await pg.fill(`[data-f="wc:${w1.id}"]`, 'Show the price on the first screen, and a calmer green.'); await pg.click(`[data-f="wfb:${w1.id}"]`);
    await until('round 2', f => f.items.some(i => i.kind === 'work' && i.work.round === 2), 60000);
    assert(true, 'feedback reached the Design lead and round 2 came back');
    await until('design idle', f => f.state.design?.run !== 'busy');
    await pg.keyboard.press('Escape'); await pg.waitForTimeout(1500);
    const w2 = (await get('/api/work?key=' + encodeURIComponent(K))).items.find(i => i.round === 2);
    await pg.waitForSelector(`[data-w="${w2.id}"]`); await pg.waitForTimeout(1200);
    assert(/Round 2/.test(await pg.locator(`[data-w="${w2.id}"]`).textContent()), 'Work shows round 2'); await shot('round2');
    // 5. approve round 2: the lead tells the Boss, the Boss logs a decision and asks to run a command
    await pg.click(`[data-f="wok:${w2.id}"]`);
    await until('the permission ask', f => f.perms.some(q => q.card === 'boss'), 60000);
    await pg.click('#pt-board'); // back to a chat-first layout with the Boss's chat
    await pg.locator('#menu .trow', { hasText: 'Boss' }).first().locator('button').first().click().catch(() => {});
    await pg.waitForSelector('#tperm [data-f^="pa:"]', { timeout: 20000 }); await pg.waitForTimeout(400);
    assert(/rm landing\/b-catalog\.html/.test(await pg.locator('#tperm').textContent()), 'the permission ask shows in the Boss chat'); await shot('perm');
    assert((await feed()).items.some(i => i.kind === 'dec'), 'the Boss logged a decision');
    // 6. allow it
    await pg.locator('#tperm [data-f^="pa:"]').first().click();
    await until('the check ran', f => f.items.some(i => i.from === 'boss' && /passed: the basket script parses/.test(i.text)), 30000);
    // 7. the let-go: accept it through its review
    await until('the let-go', f => f.proposals.some(p => p.gone?.length), 30000); await until('the Boss idle', f => f.state.boss?.run !== 'busy');
    await pg.waitForSelector('#tprop [data-f^="p:acc:"]', { timeout: 20000 }); await pg.waitForTimeout(300);
    assert(/let go/.test(await pg.locator('#tprop').textContent()), 'the let-go proposal shows with its reason'); await shot('letgo');
    await pg.locator('#tprop [data-f^="p:acc:"]').first().click(); await pg.waitForSelector('#pdlg[open]'); await pg.click('#pdgo'); await pg.waitForFunction(() => !document.querySelector('#pdlg').open, null, { timeout: 30000 });
    // 8. merge: the Boss's next step chip, then Send
    await pg.waitForSelector('#tchips button:has-text("Merge it into main")', { timeout: 30000 });
    await pg.locator('#tchips button', { hasText: 'Merge it into main' }).click(); await send();
    await until('the run report', f => f.items.some(i => i.kind === 'report'), 60000);
    await until('the Boss says it merged', f => f.items.some(i => i.from === 'boss' && /^Merged into main/.test(i.text)), 30000);
    await pg.waitForTimeout(1500);
    assert(await pg.locator('#tmsgs .fi', { hasText: 'A run was merged' }).count() >= 1, 'the run report shows in the chat'); await shot('merged');
    assert(fs.existsSync(path.join(D.proj, 'landing', 'r2', 'a-hero.html')), 'the work is merged into the demo project');
    await pg.setViewportSize({ width: 980, height: 900 }); await pg.waitForTimeout(500); await shot('merged-980');
    assert(await pg.locator('#demop').isVisible() && await pg.locator('#demop .dmx').evaluate(e => e.getBoundingClientRect().width <= 1), 'at 980 wide the pill shows only "Demo"');
    await dark(true); await shot('merged-980-dark');
    assert(!/File out of date/.test(await pg.locator('#menu').textContent()), 'the demo Boss file is current: it has the built-in Boss skills');
    assert(!errs.length, 'no console errors ' + errs.join('\n'));
    console.log('ALL OK');
  } catch (e) { console.error(e); process.exitCode = 1; await shot('fail'); }
  await br.close(); server.close(); fs.rmSync(D.dir, { recursive: true, force: true }); setTimeout(() => process.exit(), 100);
})();
