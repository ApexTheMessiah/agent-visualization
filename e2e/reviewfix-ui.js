// Playwright checks for the second review's findings on /next: each step guards one fix (the numbers are the review's).
// A plugin superp with the skill tdd is installed (plugins.json, as the CLI writes it), so a bare tdd in a file matches superp:tdd.
const fs = require('fs'), path = require('path'), { start } = require('./fixture');
const SHOTS = path.join(__dirname, 'shots'); fs.mkdirSync(SHOTS, { recursive: true });
const assert = (c, m) => { if (!c) throw new Error('FAILED: ' + m); console.log('ok -', m); };
(async () => {
  const F = await start({ tpl: true }); // tpl: a second project, Shop2
  const PL = path.join(F.tmp, 'plug'); fs.mkdirSync(path.join(PL, 'skills', 'tdd'), { recursive: true });
  fs.writeFileSync(path.join(PL, 'skills', 'tdd', 'SKILL.md'), '---\nname: tdd\ndescription: Test first.\n---\n\nBody.\n');
  fs.writeFileSync(path.join(F.tmp, 'plugins.json'), JSON.stringify({ plugins: { 'superp@mk': [{ installPath: PL }] } }));
  fs.writeFileSync(F.agentFile('design-copy'), fs.readFileSync(F.agentFile('design-copy'), 'utf8').replace('skills: house-style', 'skills: house-style, tdd')); // a bare entry
  const { chromium } = require('playwright');
  const br = await chromium.launch(), pg = await (await br.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })).newPage();
  const errs = []; pg.on('console', m => { if (m.type() === 'error') errs.push(m.text()); }); pg.on('pageerror', e => errs.push(String(e)));
  const shot = n => pg.screenshot({ path: path.join(SHOTS, 'rf-' + n + '.png') }), disk = id => fs.readFileSync(F.agentFile(id), 'utf8');
  const cell = (id, s) => pg.locator(`[data-f="${'skc:' + id + '|' + s}"]`);
  try {
    await pg.goto(F.base + '/next'); await pg.evaluate(() => { localStorage.setItem('board.pane', 'skills'); localStorage.setItem('board.paneW', '1000'); }); await pg.reload();
    await pg.waitForSelector('#skhand', { timeout: 30000 }); // staging is behind Edit skills by hand, off by default: switch it on as a user would
    assert(await pg.getAttribute('#skhand', 'aria-checked') === 'false', 'Edit skills by hand starts off'); await pg.click('#skhand');
    await pg.waitForSelector('.skg .skc', { timeout: 30000 }); await pg.waitForTimeout(800);

    // 1. a hand edit made after the page loaded survives Review and write, and the dialog says the file changed
    fs.writeFileSync(F.agentFile('design'), disk('design').replace('Lead design.', 'Lead design.\nHAND RULE: always use the grid.').replace('skills: frontend-design', 'skills: frontend-design, api-contracts'));
    await pg.waitForTimeout(3500); // a poll: it does not reload the files
    await cell('design', 'grilling').click(); await pg.waitForTimeout(200);
    await pg.click('#stgrev'); await pg.waitForSelector('#pdlg[open]', { timeout: 20000 }); await pg.waitForTimeout(300);
    const rv1 = await pg.locator('#pdlist').textContent();
    assert(/design\.md changed on disk since this page loaded; the review shows it as it is now/.test(rv1), 'the review says the file changed on disk: ' + rv1.slice(0, 200));
    await shot('1-review');
    await pg.click('#pdgo'); await pg.waitForTimeout(1000);
    const d1 = disk('design');
    assert(/HAND RULE: always use the grid\./.test(d1) && /^skills: frontend-design, api-contracts, grilling$/m.test(d1), 'the hand edit and the staged skill are both written:\n' + d1);

    // 2. staged changes stay with their project across a switch, and the switch says so
    const pick = k => pg.evaluate(k => [...document.querySelectorAll('.pick')].find(e => e.dataset.f === 'm:' + k).click(), k);
    await cell('boss', 'api-contracts').click(); await pg.waitForTimeout(200);
    assert(/1 staged skill change · Boss/.test(await pg.locator('#stgn').textContent()), 'staged on the Boss');
    await pick(F.K3); await pg.waitForTimeout(1500);
    assert(await pg.isHidden('#stg'), 'Shop2 shows no staged bar of Demo\'s');
    assert(/Kept 1 staged skill change in Demo: it shows again when you go back to it/.test(await pg.locator('#stgm').textContent()), 'the switch says what was kept: ' + await pg.locator('#stgm').textContent());
    await shot('2-switch');
    await pick(F.KEY); await pg.waitForTimeout(1500); await pg.waitForSelector('.skg .skc');
    assert(/1 staged skill change · Boss/.test(await pg.locator('#stgn').textContent()) && await cell('boss', 'api-contracts').getAttribute('data-s') === 'pend', 'back in Demo the staged change shows again');
    await pg.click('#stgdis');

    // 3. a copied bare tdd shows (and undoes) in the superp:tdd column
    await pg.click('[data-f="skm:design-icons"]'); await pg.getByRole('menuitem', { name: 'Copy skills from…' }).click(); await pg.waitForSelector('#lodlg[open]');
    await pg.selectOption('#losel', 'design-copy'); await pg.waitForTimeout(200); await pg.click('[data-f="loadd"]'); await pg.waitForTimeout(300);
    assert(/Staged for design-icons: give house-style, tdd/.test(await pg.locator('#stgm').textContent()), 'copy staged the bare tdd');
    const t3 = cell('design-icons', 'superp:tdd');
    assert(await t3.getAttribute('data-s') === 'pend' && await t3.getAttribute('aria-disabled') === null && /staged to add/.test(await t3.getAttribute('aria-label')), 'the superp:tdd cell shows the staged add: ' + await t3.getAttribute('title'));
    await shot('3-grid');
    await t3.click(); await pg.waitForTimeout(200);
    assert(await t3.getAttribute('data-s') === 'off' && /Undid the staged change of tdd on design-icons/.test(await pg.locator('#stgm').textContent()), 'clicking it undoes the staged tdd');
    await pg.click('#stgdis');

    // 4. a change staged while the review is on screen is not in it, so Write keeps it staged
    await cell('design-icons', 'grilling').click(); await pg.waitForTimeout(200);
    await pg.click('#stgrev'); await pg.waitForSelector('#pdlg[open]', { timeout: 20000 }); await pg.waitForTimeout(300);
    await pg.evaluate(() => stageSk('design-icons', 'frontend-design', true)); // the dialog is modal: stage the way a drop or a late click would
    await pg.click('#pdgo'); await pg.waitForTimeout(1000);
    const d4 = disk('design-icons');
    assert(/^skills: grilling$/m.test(d4), 'only the reviewed skill is written:\n' + d4);
    assert(/1 staged skill change · design-icons/.test(await pg.locator('#stgn').textContent()) && await cell('design-icons', 'frontend-design').getAttribute('data-s') === 'pend', 'the later change is still staged: ' + await pg.locator('#stgn').textContent());
    await pg.click('#stgdis');

    // 6. an open row menu, and the item in focus, survive a rebuild of the grid
    await pg.click('[data-f="skm:design"]'); await pg.keyboard.press('ArrowDown'); await pg.waitForTimeout(100);
    await pg.evaluate(() => { SK.key = ''; renderSkills(); }); // what a loadSU result or a new column does
    const m6 = await pg.evaluate(() => [document.querySelector('.skg .gm')?.dataset.id, document.activeElement.textContent, document.querySelector('[data-f="skm:design"]').getAttribute('aria-expanded')]);
    assert(m6[0] === 'design' && m6[1] === 'Compare with…' && m6[2] === 'true', 'the menu is open again with focus on the same item: ' + JSON.stringify(m6));
    await pg.keyboard.press('Escape'); await pg.waitForTimeout(100);
    assert(await pg.locator('.skg .gm').count() === 0 && await pg.evaluate(() => document.activeElement.dataset.f) === 'skm:design', 'Escape closes it, focus back on its button');

    // 7. at 980 wide with a pane open, the current card's name stays whole; the earlier crumbs give way, the full chain is in a title
    await pg.click('[data-f="r:design-copy"]'); await pg.setViewportSize({ width: 980, height: 900 }); await pg.waitForTimeout(500);
    const c7 = await pg.evaluate(() => { const e = document.querySelector('#tchain b'), r = e.getBoundingClientRect(), cr = document.querySelector('.crumb').getBoundingClientRect(); return { t: e.textContent, cut: e.scrollWidth > e.clientWidth + 1 || r.right > cr.right + 1 || !r.width, title: $('tchain').title }; });
    assert(c7.t === 'design-copy' && !c7.cut && c7.title === await pg.evaluate(() => ['you', 'boss', 'design', 'design-copy'].map(N).join(' › ')), 'the card name is whole at 980: ' + JSON.stringify(c7));
    await shot('7-980');
    await pg.setViewportSize({ width: 1440, height: 900 }); await pg.waitForTimeout(300);

    // 8. clay only on Send, Start project and the spinner: a Working status is neutral; 9. their labels reach 4.5:1 in both themes
    await pg.click('[data-f="r:boss"]'); await pg.waitForTimeout(300);
    const clay = () => pg.evaluate(() => { const one = v => { const e = h('i', { style: 'color:' + v }); document.body.append(e); const c = getComputedStyle(e).color; e.remove(); return c; }, k = one('var(--clay)'), kh = one('var(--clay-hover)');
      const busy = h('span', { class: 'st2 s-busy' }, 'Working'); document.body.append(busy); const out = [];
      for (const e of document.querySelectorAll('body *')) { if (!e.getClientRects().length || e.closest('#tgo,#start,.spin')) continue; const s = getComputedStyle(e);
        for (const p of ['color', 'backgroundColor', 'borderTopColor', 'outlineColor', 'fill', 'stroke']) if ([k, kh].includes(s[p]) && (p !== 'color' || e.textContent.trim() || e.matches('svg *')) && (!p.startsWith('border') || parseFloat(s.borderTopWidth)) && (p !== 'outlineColor' || s.outlineStyle !== 'none')) out.push(`${e.tagName}#${e.id}.${[...e.classList].join('.')} ${p}`); }
      busy.remove(); return out; });
    const lum = c => { const [r, g, b] = c.match(/[\d.]+/g).slice(0, 3).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
    const ratio = sel => pg.evaluate(s => { const e = document.querySelector(s), c = getComputedStyle(e); return [c.color, c.backgroundColor]; }, sel).then(([f, g]) => { const a = lum(f), z = lum(g); return (Math.max(a, z) + .05) / (Math.min(a, z) + .05); });
    for (const th of ['light', 'dark']) {
      if (th === 'dark') { await pg.click('#themeb'); await pg.waitForTimeout(300); }
      for (const p of ['board', 'work', 'team', 'skills', 'act', 'chg']) { await pg.evaluate(p => setPane(p), p); await pg.waitForTimeout(400); const c8 = await clay(); assert(!c8.length, `${th}, ${p}: no clay outside Send, Start project and the spinner ` + c8.join(', ')); }
      const busy = await pg.evaluate(() => { const e = h('span', { class: 'st2 s-busy' }, 'Working'); document.body.append(e); const c = getComputedStyle(e).color; e.remove(); return c; });
      for (const s of ['#tgo', '#start']) { const r9 = await ratio(s); assert(r9 >= 4.5, `${th}: ${s} label contrast ${r9.toFixed(2)}:1`); }
      await pg.hover('#tgo'); const r9h = await ratio('#tgo'); assert(r9h >= 4.5, `${th}: Send on hover ${r9h.toFixed(2)}:1`); await pg.mouse.move(5, 450);
      await shot('8-' + th); await pg.setViewportSize({ width: 980, height: 900 }); await pg.waitForTimeout(300); await shot('8-' + th + '-980'); await pg.setViewportSize({ width: 1440, height: 900 }); await pg.waitForTimeout(200);
      console.log(th, 'Working status colour', busy);
    }
    await pg.click('#themeb'); await pg.waitForTimeout(200);

    // 10. a kit with a skill not installed here says so in visible words and in its name, readable in both themes
    await F.call('POST', '/api/kits', { name: 'Writers', skills: ['house-style', 'grilling', 'not-here'] });
    await pg.evaluate(() => setPane('skills')); await pg.reload(); await pg.waitForSelector('.kit[data-f="kit:Writers"]', { timeout: 30000 });
    const k10 = pg.locator('.kit[data-f="kit:Writers"]');
    assert(await k10.locator('.kmiss').textContent() === '1 not installed', 'the chip shows "1 not installed": ' + await k10.textContent());
    assert(await k10.getAttribute('aria-label') === 'Writers, 3 skills, 1 not installed here', 'its name says it: ' + await k10.getAttribute('aria-label'));
    for (const th of ['light', 'dark']) { const r10 = await ratio('.kit[data-f="kit:Writers"] .kmiss'); assert(r10 >= 4.5, `${th}: the mark reads at ${r10.toFixed(2)}:1`); await k10.scrollIntoViewIfNeeded(); await pg.screenshot({ path: path.join(SHOTS, 'rf-10-' + th + '.png'), clip: { x: 0, y: 0, width: 1440, height: 300 } }); await pg.click('#themeb'); await pg.waitForTimeout(200); }

    assert(!errs.length, 'no console errors ' + errs.join('\n'));
    console.log('ALL OK');
  } catch (e) { console.error(e); process.exitCode = 1; await shot('fail'); }
  await br.close(); F.close(); setTimeout(() => process.exit(), 100);
})();
