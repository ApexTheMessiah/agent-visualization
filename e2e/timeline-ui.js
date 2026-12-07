// Playwright checks for the Activity timeline: the List / Timeline switch (kept), lanes in tree order, stretches, tool ticks, marks with their
// text on hover and focus, an ask's wait, the range switch, the now line while the Boss works, arrow keys between marks, a mark opening its
// line in the chat and shown work in its viewer, the lane summaries for screen readers. Older talk is seeded with set times through the
// runner (say returns the live item, so its time can be moved back); the work fixture adds the shown work and decisions of now.
const fs = require('fs'), path = require('path'), { start } = require('./fixture');
const SHOTS = path.join(__dirname, 'shots'); fs.mkdirSync(SHOTS, { recursive: true });
const assert = (c, m) => { if (!c) throw new Error('FAILED: ' + m); console.log('ok -', m); };
(async () => {
  const F = await start({ work: true });
  const { chromium } = require('playwright');
  const br = await chromium.launch(), ctx = await br.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }), pg = await ctx.newPage();
  const errs = []; pg.on('console', m => { if (m.type() === 'error' && !/\/work\//.test(m.location().url) && !/origin 'null'|ERR_FAILED/.test(m.text())) errs.push(m.text()); }); pg.on('pageerror', e => errs.push(String(e)));
  const shot = n => pg.screenshot({ path: path.join(SHOTS, 'tl-' + n + '.png') });
  const M = 60e3, now = Date.now(), say = (m, o) => { const it = F.server.runner.say(F.KEY, o); it.t = now - m * M; return it; };
  try {
    say(50, { from: 'design', kind: 'tool', text: 'Read brief.md' }); say(49, { from: 'design', kind: 'tool', text: 'Write mock/a/home.html' }); say(48.5, { from: 'design', to: 'design-icons', text: 'Draw the logo' });
    say(48, { from: 'design-icons', kind: 'tool', text: 'Write logo.svg' });
    const ask = say(47, { from: 'design-icons', to: 'you', kind: 'perm', pq: true, text: 'Asks to use Bash: rm old-logo.svg' }); say(44, { from: 'board', to: 'design-icons', kind: 'note', pq: true, text: 'You allowed Bash: rm old-logo.svg' });
    say(30, { from: 'design', kind: 'tool', text: 'Edit mock/b/home.html' }); const msg = say(29, { from: 'design', to: 'you', text: 'Both takes are ready for you to compare.' });
    say(100, { from: 'boss', to: 'you', text: 'An old line, before the last hour.' });
    await pg.goto(F.base + '/next'); await pg.evaluate(k => { localStorage.setItem('board.pane', 'act'); localStorage.setItem('board.project', k); localStorage.removeItem('board.fv'); }, F.KEY); await pg.reload();
    await pg.waitForSelector('#list .fi', { timeout: 15000 });
    assert(await pg.locator('#fv-list').getAttribute('aria-pressed') === 'true' && await pg.locator('#tl').isHidden(), 'the List is the default view');
    await pg.click('#fv-tl'); await pg.waitForSelector('#tl .tln'); await pg.waitForTimeout(300); await shot('hour');
    assert(await pg.locator('#list').isHidden() && await pg.locator('[data-f="tlr:3600000"]').getAttribute('aria-pressed') === 'true', 'Timeline shows; the last hour is the default range');
    const lanes = await pg.locator('#tl .tln .tll span').allTextContents();
    assert(JSON.stringify(lanes.slice(0, 4)) === JSON.stringify(['Boss', 'Design lead', 'design-copy', 'design-icons']) || JSON.stringify(lanes.slice(0, 4)) === JSON.stringify(['Boss', 'Design lead', 'design-icons', 'design-copy']), 'lanes: the Boss, then the lead with its agents: ' + lanes.join(', '));
    const dl = pg.locator('#tl .tln', { has: pg.locator('.tll span', { hasText: /^Design lead$/ }) });
    assert(await dl.locator('.tls').count() === 2, 'Design lead worked 2 stretches in the hour (50 to 48.5 and 30 to 29 minutes ago): ' + await dl.locator('.tls').count());
    assert(await dl.locator('.tlk').count() === 3, 'a tick for each of its tool calls');
    assert(/^Design lead: worked 2 stretches, 3 minutes, 3 tool calls, showed 1 piece of work\.$/.test(await dl.getAttribute('aria-label')), 'the lane says it in words: ' + await dl.getAttribute('aria-label'));
    const bl = pg.locator('#tl .tln').first();
    assert(await bl.locator('.tls.live').count() === 1 && await pg.locator('#tl .tlnow').count() === 1, 'the Boss works now: a live stretch and a now line');
    assert(await bl.locator('.tlm.k-dec').count() === 2 && await bl.locator('.tlm.k-work').count() === 1, 'the Boss lane marks its 2 decisions and its shown work');
    // the ask: its wait on hover and focus
    const am = pg.locator(`#tl [data-f="tlm:${ask.n}"]`); await am.hover();
    assert(/^design-icons · .* · Asked to use a tool \(waited 3 min\): Asks to use Bash: rm old-logo\.svg$/.test(await pg.locator('#tlh').textContent()), 'hover shows the ask and how long it waited: ' + await pg.locator('#tlh').textContent());
    assert(/waited 3 min/.test(await am.getAttribute('aria-label')), 'the mark carries the same words for a screen reader');
    // keys: Right moves along the lane, Up to the lane above, Enter opens
    const mm = pg.locator(`#tl [data-f="tlm:${msg.n}"]`); await mm.focus(); assert(/Design lead · .* · To You: Both takes are ready/.test(await pg.locator('#tlh').textContent()), 'focus shows a message to You');
    await pg.keyboard.press('ArrowRight'); assert(await pg.evaluate(() => document.activeElement.classList.contains('k-work') && document.activeElement.dataset.lane === 'design'), 'Right: the next mark in the lane (its shown work)');
    await pg.keyboard.press('ArrowUp'); assert(await pg.evaluate(() => document.activeElement.dataset.lane === 'boss'), 'Up: the nearest mark in the lane above');
    await pg.keyboard.press('ArrowDown'); await pg.keyboard.press('ArrowLeft');
    assert(await pg.evaluate(n => document.activeElement.dataset.f === 'tlm:' + n, msg.n), 'back on the message');
    await pg.keyboard.press('Enter'); await pg.waitForSelector(`#tmsgs .fi[data-n="${msg.n}"].hl`, { timeout: 10000 }); assert(true, 'Enter opens the line in Design lead\'s chat'); await shot('jump');
    // the range switch, kept on reload
    await pg.click('[data-f="tlr:900000"]'); await pg.waitForTimeout(200);
    assert(await dl.locator('.tls').count() === 0 && !(await pg.locator(`#tl [data-f="tlm:${ask.n}"]`).count()), 'the last 15 minutes: older stretches and marks drop out'); await shot('15');
    await pg.click('[data-f="tlr:0"]'); await pg.waitForTimeout(200);
    assert(/^Boss: worked/.test(await bl.getAttribute('aria-label')) && await bl.locator('.tlm.k-you').count() === 1, 'Everything: the line from before the hour is there');
    assert(await pg.evaluate(() => { const x = document.querySelector('#tl .tlx'); return x.scrollWidth > x.clientWidth && x.scrollLeft > 0; }), 'Everything is wider than the pane: it scrolls, starting at the newest end');
    await pg.reload(); await pg.waitForSelector('#tl .tln', { timeout: 15000 });
    assert(await pg.locator('[data-f="tlr:0"]').getAttribute('aria-pressed') === 'true' && await pg.locator('#fv-tl').getAttribute('aria-pressed') === 'true', 'the view and the range are kept');
    await pg.click('[data-f="tlr:3600000"]'); await pg.waitForTimeout(200);
    // a work mark opens the viewer
    await dl.locator('.tlm.k-work').click(); await pg.waitForSelector('#wkv:not([hidden])', { timeout: 10000 }); assert(/Brief and pricing code/.test(await pg.locator('#wkv').textContent()), 'a work mark opens the work viewer');
    await pg.evaluate(() => setPane('act')); await pg.waitForSelector('#tl .tln');
    // redraws only when something changed
    await pg.waitForFunction(() => Date.now() % 60e3 < 55e3, null, { timeout: 10000 }); // it redraws each minute on purpose (the now line moves)
    const before = await pg.evaluate(() => { window.__tl = document.querySelector('#tl .tlx'); return true; }); await pg.waitForTimeout(2500);
    assert(before && await pg.evaluate(() => window.__tl === document.querySelector('#tl .tlx')), 'polls that bring nothing leave it as it is');
    await pg.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark')); await pg.waitForTimeout(200); await shot('dark');
    await pg.setViewportSize({ width: 980, height: 900 }); await pg.waitForTimeout(1500); await shot('980');
    assert(await pg.evaluate(() => document.documentElement.scrollWidth <= 980), 'no page scroll at 980 wide');
    await pg.click('#fv-list'); assert(await pg.locator('#list').isVisible() && await pg.locator('#tl').isHidden(), 'List comes back');
    assert(!errs.length, 'no console errors ' + errs.join('\n'));
    console.log('ALL OK');
  } catch (e) { console.error(e); process.exitCode = 1; await shot('fail'); }
  await br.close(); F.close(); setTimeout(() => process.exit(), 100);
})();
