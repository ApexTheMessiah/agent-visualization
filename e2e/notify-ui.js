// Playwright checks for the tab title count and opt-in notifications and sound. Notification and AudioContext are stubbed in the page
// (headless Chromium shows no real notifications) to record what the page asks for; "in the background" is document.hasFocus() returning false.
const fs = require('fs'), path = require('path'), { start } = require('./fixture');
const SHOTS = path.join(__dirname, 'shots'); fs.mkdirSync(SHOTS, { recursive: true });
const assert = (c, m) => { if (!c) throw new Error('FAILED: ' + m); console.log('ok -', m); };
(async () => {
  const F = await start({ fire: true });
  const { chromium } = require('playwright');
  const br = await chromium.launch(), ctx = await br.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }), pg = await ctx.newPage();
  await ctx.addInitScript(() => {
    window.__perm = 'default'; window.__n = []; window.__osc = 0; window.__asked = 0;
    window.Notification = class { constructor(t, o) { this.t = t; this.o = o; window.__n.push(this); } close() {} static get permission() { return window.__perm; } static requestPermission() { window.__asked++; window.__perm = window.__grant || 'granted'; return Promise.resolve(window.__perm); } };
    window.AudioContext = class { constructor() { this.currentTime = 0; this.destination = {}; } resume() {} createOscillator() { window.__osc++; return { frequency: {}, connect: g => g, start() {}, stop() {} }; } createGain() { return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect: d => d }; } };
  });
  const errs = []; pg.on('console', m => { if (m.type() === 'error') errs.push(m.text()); }); pg.on('pageerror', e => errs.push(String(e)));
  const shot = n => pg.screenshot({ path: path.join(SHOTS, 'n-' + n + '.png') });
  const show = async t => { fs.writeFileSync(path.join(F.DIR, t + '.html'), `<!doctype html><title>${t}</title><h1>${t}</h1>`); const r = await F.call('POST', '/api/mcp', { key: F.KEY, card: 'boss', tool: 'show_work', args: { title: t, files: [t + '.html'] } }); if (r.code !== 200) throw new Error(JSON.stringify(r.j)); };
  try {
    await pg.goto(F.base + '/next'); await pg.waitForSelector('.cp'); await pg.waitForTimeout(1500);
    assert(await pg.title() === '(1) Agent Board', 'the tab title counts what waits for You: ' + await pg.title());
    assert(await pg.evaluate(() => __asked) === 0, 'nothing is asked of the browser on load');
    await pg.click('#notb'); assert(await pg.evaluate(() => document.activeElement.id) === 'notsw', 'the popover opens on the first switch');
    await shot('popover');
    await pg.keyboard.press('Space'); await pg.waitForTimeout(100);
    assert(await pg.evaluate(() => __asked) === 1 && await pg.locator('#notsw').getAttribute('aria-checked') === 'true', 'the switch asks for permission on click and turns on');
    await pg.click('#sndsw'); assert(await pg.evaluate(() => __osc) === 2, 'turning sound on plays the tone once');
    assert(await pg.evaluate(() => localStorage.getItem('board.notify') + localStorage.getItem('board.sound')) === '11', 'both are remembered');
    await pg.keyboard.press('Escape'); assert(await pg.locator('#notpop').isHidden() && await pg.evaluate(() => document.activeElement.id) === 'notb', 'Escape closes it, focus back');
    // in front of You: nothing
    await show('Pricing'); await pg.waitForTimeout(2000);
    assert(await pg.evaluate(() => __n.length) === 0, 'no notification while the page is in front of You');
    assert(await pg.title() === '(2) Agent Board', 'the title follows: ' + await pg.title());
    // in the background: one, with a tag, and a tone
    await pg.evaluate(() => { document.hasFocus = () => false; window.__osc = 0; });
    await show('Checkout'); await pg.waitForTimeout(2000);
    const n = await pg.evaluate(() => __n.map(x => [x.t, x.o.body, x.o.tag]));
    assert(n.length === 1 && n[0][0] === 'Boss shows you Checkout' && /checkout\.html/i.test(n[0][1]) && /:w:/.test(n[0][2]), 'one notification for the new work: ' + JSON.stringify(n));
    assert(await pg.evaluate(() => __osc) === 2, 'and the tone');
    await pg.waitForTimeout(2000); assert(await pg.evaluate(() => __n.length) === 1, 'it never repeats');
    await pg.evaluate(() => __n[0].onclick()); await pg.waitForTimeout(600);
    assert(await pg.locator('#wkv').isVisible() && /Checkout\.html/.test(await pg.locator('#wvt').textContent()), 'a click opens the item');
    // blocked
    await pg.evaluate(() => { document.hasFocus = () => true; NT.on = false; window.__perm = 'denied'; ntUi(); });
    await pg.click('#notb'); await pg.click('#notsw'); await pg.waitForTimeout(100);
    assert(/Blocked by the browser\. To allow them/.test(await pg.locator('#notblk').textContent()) && await pg.locator('#notsw').getAttribute('aria-checked') === 'false', 'denied: says Blocked by the browser and how to unblock');
    await shot('blocked');
    await pg.setViewportSize({ width: 980, height: 900 }); await pg.waitForTimeout(300); await pg.click('#sidet'); await pg.waitForTimeout(200); await pg.click('#notb').catch(() => {}); await shot('popover-980');
    assert(!errs.length, 'no console errors ' + errs.join('\n'));
    console.log('ALL OK');
  } catch (e) { console.error(e, errs); process.exitCode = 1; await shot('fail'); }
  await br.close(); F.close(); setTimeout(() => process.exit(), 100);
})();
