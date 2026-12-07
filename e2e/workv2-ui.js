// Playwright checks for Work v2 in /next: a file changed after it was shown (the quiet flag, As shown / Current file), Compare with round n,
// and pins (Comment on a spot, Add a note for this file, edit, delete, Send feedback: the manager's message on the server). Uses fixture.js (work: true).
// Screenshots in ./shots (wv2-*.png), light and dark, 1440 and 980 wide. Run: node workv2-ui.js
const fs = require('fs'), path = require('path'), { start } = require('./fixture');
const SHOTS = path.join(__dirname, 'shots'); fs.mkdirSync(SHOTS, { recursive: true });
const assert = (c, m) => { if (!c) throw new Error('FAILED: ' + m); console.log('ok -', m); };
(async () => {
  const F = await start({ work: true });
  const { chromium } = require('playwright');
  const br = await chromium.launch(), ctx = await br.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }), pg = await ctx.newPage();
  pg.setDefaultTimeout(20000);
  // errors of the page itself; a mockup's own (its blocked fetch) come from /work/ and are expected
  const errs = []; pg.on('console', m => { if (m.type() === 'error' && !/\/work\//.test(m.location().url) && !/origin 'null'|ERR_FAILED/.test(m.text())) errs.push(m.text()); }); pg.on('pageerror', e => errs.push(String(e)));
  const shot = n => pg.screenshot({ path: path.join(SHOTS, 'wv2-' + n + '.png') });
  const work = async () => (await F.call('GET', '/api/work?key=' + encodeURIComponent(F.KEY))).j;
  const h1 = async sel => { const fr = await pg.locator(sel).first().elementHandle(); const c = await fr.contentFrame(); await c.waitForSelector('h1'); return c.evaluate(() => document.querySelector('h1').textContent); };
  const dark = async on => { await pg.evaluate(on => { if (on) document.documentElement.dataset.theme = 'dark'; else delete document.documentElement.dataset.theme; }, on); await pg.waitForTimeout(200); };
  try {
    // an agent edits a mockup after the Boss showed it
    const A = path.join(F.WT, 'mock/a/home.html'), was = fs.readFileSync(A, 'utf8');
    fs.writeFileSync(A, was.replace('Landing A: big hero', 'Landing A: edited later'));
    let w = await work(), lp = w.items.find(i => i.title === 'Landing page');
    assert(lp.files[0].changed === true && lp.files[0].snap === true && !lp.files[1].changed && lp.files[1].snap === true, 'GET /api/work: changed on the edited file only, snap on both');
    await pg.goto(F.base + '/next'); await pg.evaluate(() => { localStorage.setItem('board.pane', 'work'); }); await pg.reload();
    await pg.waitForSelector('#wkg .wi'); await pg.waitForTimeout(800);
    const tile = pg.locator('.wi', { hasText: 'Landing page' }).locator('.wt').first();
    assert(/Changed since it was shown/.test(await tile.textContent()), 'the gallery tile has the quiet changed flag');
    assert(/changed since it was shown/i.test(await tile.locator('.wto').getAttribute('aria-label')), 'and its open button says so');
    assert(/\/@w[0-9a-z]+\/mock\/a\/home\.html$/.test(await tile.locator('iframe').getAttribute('src')), 'the tile shows the copy');
    await shot('gallery');
    await tile.locator('.wto').click(); await pg.waitForTimeout(800);
    assert(await pg.locator('.wvh2 .wchg', { hasText: 'Changed since it was shown' }).isVisible(), 'the viewer has the flag');
    const asShown = pg.getByRole('radio', { name: 'As shown' }), current = pg.getByRole('radio', { name: 'Current file' });
    assert(await asShown.getAttribute('aria-checked') === 'true', 'As shown is the default');
    assert(await h1('.wfr iframe') === 'Landing A: big hero', 'As shown: the page as it was shown');
    const css = await (await (await pg.locator('.wfr iframe').elementHandle()).contentFrame()).evaluate(() => getComputedStyle(document.querySelector('header')).backgroundColor);
    assert(css === 'rgb(31, 59, 115)', 'the copy still finds its relative css');
    await shot('viewer-as-shown');
    await current.click(); await pg.waitForTimeout(700);
    assert(await current.getAttribute('aria-checked') === 'true' && await h1('.wfr iframe') === 'Landing A: edited later', 'Current file: the file as it is now');
    await shot('viewer-current');
    await asShown.click(); await pg.waitForTimeout(500); assert(await asShown.evaluate(e => e === document.activeElement), 'focus stays on the switch');
    await pg.keyboard.press('Escape'); await pg.waitForTimeout(300);
    // the @ route: confinement and headers on a copy, a live fallback and an error
    const at = `/work/${w.pid}/@${lp.id}/`, r1 = await F.call('GET', at + 'mock/a/home.html'), r2 = await F.call('GET', at + '..%2f..%2fetc%2fpasswd'), r3 = await F.call('GET', at + 'mock/a/style.css');
    assert(r1.code === 200 && /sandbox/.test(r1.h['content-security-policy']) && r2.code === 403 && /sandbox/.test(r2.h['content-security-policy']) && r3.code === 200, 'the @ route: the copy, a refused escape and a live css, all sandboxed');
    // round 2: the same title by the same presenter, with a file round 1 did not have
    await F.M('boss', 'show_work', { title: 'Landing page', files: ['mock/a/home.html', 'mock/extra.html'], note: 'Round two.' });
    await pg.waitForFunction(() => WK.d && WK.d.items.filter(i => i.title === 'Landing page').length === 2, null, { timeout: 15000 }); await pg.waitForTimeout(500);
    w = await work(); const r2i = w.items.find(i => i.title === 'Landing page' && i.round === 2);
    await pg.locator('.wi', { hasText: 'Round two.' }).locator('.wto').first().click(); await pg.waitForTimeout(800);
    assert(await pg.locator('.wvh2 .wchg', { hasText: 'Changed since' }).count() === 0, 'round 2 was shown after the edit: no flag');
    await pg.getByRole('button', { name: 'Compare with round 1' }).click(); await pg.waitForTimeout(1000);
    assert(await pg.locator('[data-f="wrc"]').getAttribute('aria-pressed') === 'true' && await pg.locator('.wvb .wvs').count() === 2, 'Compare with round 1: two sides');
    assert(await h1('.wvb .wvs:nth-child(1) iframe') === 'Landing A: big hero' && await h1('.wvb .wvs:nth-child(2) iframe') === 'Landing A: edited later', 'round 1 as shown on the left, this round on the right');
    await shot('round-compare');
    await pg.locator('[data-f="wnext"]').click(); await pg.waitForTimeout(700);
    assert(/Round 1 has no mock\/extra\.html/.test(await pg.locator('.wvb').textContent()), 'a file round 1 lacks: says so and offers a picker');
    await pg.locator('[data-f="wrf"]').selectOption({ label: 'mock/b/home.html' }); await pg.waitForTimeout(700);
    assert(await h1('.wvb .wvs:nth-child(1) iframe') === 'Landing B: the product first' && await h1('.wvb .wvs:nth-child(2) iframe') === 'Pricing table draft', 'the picked file on the left');
    await pg.locator('[data-f="wrc"]').click(); await pg.locator('[data-f="wprev"]').click(); await pg.waitForTimeout(700);
    // pins on round 2's home.html
    await pg.getByRole('button', { name: 'Comment on a spot' }).click(); await pg.waitForTimeout(900);
    assert(await pg.locator('[data-f="wspot"]').getAttribute('aria-pressed') === 'true' && await pg.locator('.wspc iframe').isVisible(), 'Comment on a spot: the page on a tall canvas');
    assert(/A pin marks a point on the page as laid out at this width/.test(await pg.locator('.wsp .hint').textContent()), 'it says what a pin marks');
    const fh = await pg.locator('.wspc iframe').evaluate(e => e.getBoundingClientRect().height); assert(fh >= 2400, 'the canvas is tall: ' + fh);
    const ov = pg.locator('.wspo'), ob = await ov.boundingBox();
    await ov.click({ position: { x: ob.width * 0.3, y: 200 } }); await pg.waitForTimeout(300);
    assert(await pg.evaluate(() => document.activeElement.dataset.f) === `wpt:${r2i.id}:0`, 'a click drops pin 1 and focuses its note');
    await pg.keyboard.type('The button sits too low'); await shot('pin-box'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(200);
    assert(await pg.locator('.wpin').count() === 1 && /^Pin 1: The button sits too low/.test(await pg.locator('.wpin').getAttribute('aria-label')), 'Enter keeps it: pin 1 on the page');
    assert(await pg.evaluate(() => document.activeElement.classList.contains('wpin')), 'focus goes to the pin');
    await pg.locator('.wsp').evaluate(e => { e.scrollTop = 600; }); await pg.waitForTimeout(200);
    const ob2 = await ov.boundingBox(); await ov.click({ position: { x: ob2.width * 0.6, y: 900 } }); await pg.waitForTimeout(300);
    await pg.keyboard.type('Too much space here'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(200);
    await ov.click({ position: { x: 40, y: 1200 } }); await pg.waitForTimeout(200); await pg.keyboard.type('Delete me'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(200);
    assert(await pg.locator('#wkv .wpl li').count() === 3, 'the pins are listed next to the comment box');
    const p2 = await pg.evaluate(() => wkPins[WK.v.id][1]); assert(p2.y >= 880 && p2.y <= 920 && p2.x > 0.55 && p2.x < 0.65 && p2.w > 500, 'a pin keeps its spot on the page when the pane is scrolled: ' + JSON.stringify(p2));
    await pg.getByRole('button', { name: 'Delete pin 3' }).click(); await pg.waitForTimeout(200);
    assert(await pg.locator('#wkv .wpl li').count() === 2 && await pg.locator('.wpin').count() === 2, 'Delete takes it off the list and the page');
    await pg.getByRole('button', { name: 'Edit pin 1' }).click(); await pg.waitForTimeout(400);
    const ta = pg.locator(`[data-f="wpt:${r2i.id}:0"]`); assert(await ta.evaluate(e => e === document.activeElement), 'Edit opens pin 1 note, focused');
    await ta.fill('The button sits too low, move it up'); await ta.press('Enter'); await pg.waitForTimeout(200);
    assert(/move it up/.test(await pg.locator('#wkv .wpl').textContent()), 'the edit is in the list');
    await pg.getByRole('button', { name: 'Add a note for this file' }).click(); await pg.waitForTimeout(200);
    await pg.keyboard.type('Use the brand font'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(200);
    assert(/whole file/.test(await pg.locator('#wkv .wpl li').nth(2).textContent()), 'Add a note for this file: a note without a spot');
    await shot('pins');
    await dark(true); await shot('pins-dark'); await dark(false);
    await pg.getByRole('button', { name: 'Show pin 2' }).click(); await pg.waitForTimeout(600);
    assert(await pg.locator(`[data-f="wpin:${r2i.id}:1"]`).evaluate(e => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }), 'Show scrolls the pane to the pin');
    // Send feedback with the pins only: the manager gets numbered lines
    await pg.locator('.wvf').getByRole('button', { name: 'Send feedback' }).click(); await pg.waitForTimeout(800);
    w = await work(); const got = w.items.find(i => i.id === r2i.id);
    assert(got.state === 'fb' && got.pins.length === 3, 'the server keeps the three pins with the answer');
    const msg = (await F.call('GET', '/api/feed?key=' + encodeURIComponent(F.KEY))).j.items.filter(i => i.from === 'you' && i.to === 'boss' && i.board).map(i => i.text).at(-1);
    const W = got.pins[0].w;
    assert(new RegExp(`^Feedback from You on "Landing page":\\n\\nNotes You pinned on the files \\(a spot is measured on the page as You saw it, from its top left\\):\\n1\\. mock/a/home\\.html, \\d+% from the left, 200 px from the top, at ${W} px wide: The button sits too low, move it up\\n2\\. mock/a/home\\.html, \\d+% from the left, 9\\d\\d px from the top, at ${W} px wide: Too much space here\\n3\\. mock/a/home\\.html, the whole file: Use the brand font\\n\\nRevise it`).test(msg), 'the Boss gets the pins as numbered lines:\n' + msg);
    assert(await pg.locator('.wpin.ro').count() === 2 && /Pinned notes in your last answer/.test(await pg.locator('#wkv .wpl').textContent()), 'after sending: the pins of the last answer, read only');
    await shot('pins-sent');
    // a pin on an image: x a share of its width, y px at the width it was shown at, so it scales with the image
    await pg.keyboard.press('Escape'); await pg.waitForTimeout(400);
    await pg.locator('.wi', { hasText: 'Two takes' }).locator('.wto').nth(2).click(); await pg.waitForTimeout(800);
    await pg.getByRole('button', { name: 'Comment on a spot' }).click(); await pg.waitForTimeout(600);
    assert(/A pin marks a point on the image/.test(await pg.locator('.wsp .hint').textContent()), 'on an image it says a pin marks a point on the image');
    const ib = await pg.locator('.wspc img').boundingBox(); await pg.locator('.wspo').click({ position: { x: ib.width / 2, y: ib.height / 2 } }); await pg.keyboard.type('Too dark'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(200);
    const ip = await pg.evaluate(() => wkPins[WK.v.id][0]); assert(ip.path === 'mock/shot.png' && Math.abs(ip.x - 0.5) < 0.01 && ip.w === Math.round(ib.width) && Math.abs(ip.y - ib.height / 2) < 2, 'the image pin: ' + JSON.stringify(ip));
    const pb = await pg.locator('.wpin').boundingBox(); assert(Math.abs(pb.x + pb.width / 2 - (ib.x + ib.width / 2)) < 3 && Math.abs(pb.y + pb.height / 2 - (ib.y + ib.height / 2)) < 3, 'drawn on its spot');
    await shot('pin-image');
    // 980 wide and dark
    await pg.setViewportSize({ width: 980, height: 900 }); await pg.waitForTimeout(500); await shot('pins-sent-980');
    assert(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no horizontal page scroll at 980');
    await pg.keyboard.press('Escape'); await pg.waitForTimeout(400);
    await pg.locator('.wi', { hasText: 'Two takes' }).locator('.wto').first().click(); await pg.waitForTimeout(800);
    await shot('viewer-980'); await dark(true); await shot('viewer-980-dark'); await pg.setViewportSize({ width: 1440, height: 900 }); await pg.waitForTimeout(400); await shot('viewer-dark'); await dark(false);
    assert(!errs.length, 'no console errors ' + errs.join('\n'));
    console.log('ALL OK');
  } catch (e) { console.error(e, errs); process.exitCode = 1; await shot('fail'); }
  await br.close(); F.close(); setTimeout(() => process.exit(), 100);
})();
