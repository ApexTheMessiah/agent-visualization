// Playwright checks for the accessibility audit's fixes (2026-12-01): muted text keeps 4.5:1 on every surface in both themes, the pane grip
// says its width, the pane is a section (a tabpanel may not be an aside), one landmark per name, tree twisties at least 24px, and the pane
// tabs scroll instead of running off a narrow window, a focused tab coming into view. Then the leftovers the owner asked fixed: the project name is
// the page's h1, every board line port takes clicks over 24px at any zoom and leaves the You card 24px clear, and a narrow window opens on the
// chat, its pane a drawer that Esc closes.
const { start } = require('./fixture');
const assert = (c, m) => { if (!c) throw new Error('FAILED: ' + m); console.log('ok -', m); };
(async () => {
  const F = await start({ work: true });
  const { chromium } = require('playwright');
  const br = await chromium.launch(), pg = await (await br.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })).newPage();
  const errs = []; pg.on('pageerror', e => errs.push(String(e)));
  try {
    await pg.goto(F.base + '/next'); await pg.evaluate(k => localStorage.setItem('board.project', k), F.KEY); await pg.reload(); await pg.waitForSelector('#menu .trow', { timeout: 15000 });
    for (const t of ['light', 'dark']) {
      const low = await pg.evaluate(t => {
        document.documentElement.setAttribute('data-theme', t); const cs = getComputedStyle(document.documentElement), v = n => cs.getPropertyValue(n).trim();
        const lum = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(x => x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4).reduce((s, x, i) => s + x * [.2126, .7152, .0722][i], 0);
        const cr = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
        return ['--page', '--side', '--surface', '--raised'].map(s => [s, cr(v('--muted'), v(s))]).filter(([, r]) => r < 4.5);
      }, t);
      assert(!low.length, `${t}: muted text is 4.5:1 or more on every surface ${JSON.stringify(low)}`);
    }
    await pg.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));
    assert(+(await pg.locator('#grip').getAttribute('aria-valuenow')) >= 320, 'the pane grip says its width');
    assert(await pg.evaluate(() => document.getElementById('pane').tagName === 'SECTION'), 'the pane is a section with role tabpanel');
    assert(await pg.evaluate(() => [...document.querySelectorAll('[aria-labelledby="nyh"]')].length === 1), 'one landmark named Needs you in the centre');
    const tw = await pg.locator('#menu button.tw').first().boundingBox(); assert(tw && tw.width >= 24 && tw.height >= 24, 'tree twisties are at least 24px');
    assert(await pg.evaluate(() => document.querySelector('h1:not([hidden])')?.id === 'projname' && document.getElementById('projname').closest('header')), 'the project name in the top bar is the page\'s h1');
    await pg.waitForSelector('#area .port');
    const ports = async () => pg.evaluate(() => { const cb = document.querySelector('[data-f="c:you"]').getBoundingClientRect(), yp = document.querySelector('[data-f="p:you"]').getBoundingClientRect();
      return { z: document.getElementById('zpct').textContent, small: [...document.querySelectorAll('#area .port')].map(p => p.getBoundingClientRect()).filter(r => r.width < 23.9 || r.height < 23.9).length, n: document.querySelectorAll('#area .port').length, youFree: yp.top - cb.top }; });
    let p = await ports(); assert(p.n >= 3 && !p.small && p.youFree >= 24, `board at ${p.z}: every line port takes clicks over 24px or more, the You card keeps 24px clear of its port ${JSON.stringify(p)}`);
    await pg.click('#zin'); await pg.click('#zin'); p = await ports(); assert(!p.small && p.youFree >= 24, `board at ${p.z}: the same ${JSON.stringify(p)}`);
    // a narrow window opens on the chat; a tab opens the pane as a drawer and Esc closes it, back to the tab
    const nw = await (await br.newContext({ viewport: { width: 390, height: 800 } })).newPage(); await nw.goto(F.base + '/next'); await nw.evaluate(k => { localStorage.setItem('board.project', k); localStorage.setItem('board.pane', 'board'); }, F.KEY); await nw.reload(); await nw.waitForSelector('#menu .trow', { state: 'attached', timeout: 15000 }); await nw.waitForTimeout(500);
    assert(await nw.locator('#pane').isHidden() && await nw.locator('#talk').isVisible(), '390 wide: the page opens on the chat, the pane closed');
    await nw.click('#pt-board'); await nw.waitForSelector('#pane:not([hidden])'); await nw.focus('#area'); await nw.keyboard.press('Escape');
    assert(await nw.locator('#pane').isHidden() && await nw.evaluate(() => document.activeElement.id === 'pt-board'), 'a tab opens the drawer; Esc closes it and focus goes back to the tab');
    await nw.close();
    for (const w of [768, 390]) {
      await pg.setViewportSize({ width: w, height: 800 }); await pg.waitForTimeout(300); await pg.focus('#pt-board'); await pg.focus('#pt-act');
      const r = await pg.evaluate(() => { const a = document.getElementById('pt-act').getBoundingClientRect(), w = document.getElementById('pt-work'); return { right: a.right, h: w.getBoundingClientRect().height, sw: document.documentElement.scrollWidth }; });
      assert(r.right <= w && r.sw <= w && r.h <= 32, `${w} wide: the tabs scroll, the focused Activity tab is in view, a tab keeps its badge on one line ${JSON.stringify(r)}`);
    }
    assert(!errs.length, 'no page errors ' + errs.join('\n'));
    console.log('ALL OK');
  } catch (e) { console.error(e); process.exitCode = 1; }
  await br.close(); F.close(); setTimeout(() => process.exit(), 100);
})();
