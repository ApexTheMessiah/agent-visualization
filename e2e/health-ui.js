// Playwright checks for Team health: why each card is in its state (sidebar row titles, the card profile, the Setup/Team/History header), the
// Team health section in the Team pane (per manager and its agents, with what was not measured left out), and the prompts that fill a message box.
// Uses fixture.js (work: true); work answers go through the real /api/work, usage and skill use are seeded into board.json (only real sessions make them).
const fs = require('fs'), path = require('path'), { start } = require('./fixture');
const SHOTS = path.join(__dirname, 'shots'); fs.mkdirSync(SHOTS, { recursive: true });
const assert = (c, m) => { if (!c) throw new Error('FAILED: ' + m); console.log('ok -', m); };
(async () => {
  const F = await start({ work: true });
  const { chromium } = require('playwright');
  const br = await chromium.launch(), ctx = await br.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }), pg = await ctx.newPage();
  const errs = []; pg.on('console', m => { if (m.type() === 'error' && !/\/work\//.test(m.location().url) && !/origin 'null'|ERR_FAILED/.test(m.text())) errs.push(m.text()); }); pg.on('pageerror', e => errs.push(String(e)));
  const shot = n => pg.screenshot({ path: path.join(SHOTS, 'h-' + n + '.png') });
  const ok = async (r, m) => { if (r.code !== 200) throw new Error(m + ' ' + JSON.stringify(r.j)); return r.j; };
  try {
    // work: the Boss's Landing page gets feedback, round 2 is approved; then a Pricing table waits. The design lead's brief (to the Boss) stays open
    const items = async () => (await F.call('GET', '/api/work?key=' + encodeURIComponent(F.KEY))).j.items, land = (await items()).find(i => i.title === 'Landing page');
    await ok(await F.call('POST', '/api/work', { key: F.KEY, id: land.id, ok: false, text: 'Bigger logo.' }), 'feedback');
    await F.M('boss', 'show_work', { title: 'Landing page', files: ['mock/a/home.html'], note: 'Round two.' });
    await ok(await F.call('POST', '/api/work', { key: F.KEY, id: (await items()).find(i => i.title === 'Landing page' && i.round === 2).id, ok: true }), 'approve');
    await F.call('POST', '/api/session/stop', { key: F.KEY, id: 'boss' }); // the fake session never ends its turn: stopped, it is not Working
    await F.M('boss', 'show_work', { title: 'Pricing table', files: ['mock/extra.html'] });
    const day = new Date().toLocaleDateString('sv'), since = Date.now() - 2 * 864e5;
    F.edit(d => { d.usage = { [F.KEY]: { boss: { tok: 412345, cost: 3.1, turns: 7, day, dtok: 1000, dcost: 0.01 } } }; // the design lead never had a turn: no usage, so none shown
      d.skuse = { [F.KEY]: { since, use: { 'design-copy': { grilling: { n: 1, t: Date.now() }, 'house-style': { n: 2, t: Date.now() } } }, calls: { 'design-copy': 4 } } }; });
    await pg.goto(F.base + '/next'); await pg.evaluate(k => { localStorage.setItem('board.pane', 'team'); localStorage.setItem('board.project', k); }, F.KEY); await pg.reload();
    await pg.waitForSelector('#thealth .hl', { timeout: 15000 }); await pg.waitForTimeout(1500);
    // (a) why lines
    const title = async id => pg.locator(`#menu .row[data-f="r:${id}"]`).getAttribute('title');
    assert(/^Boss: Waiting for You: work "Pricing table"/.test(await title('boss')), 'the Boss row title says it waits for You and on what: ' + await title('boss'));
    assert(await title('design') === 'Design lead: No session yet: it starts when the Boss assigns it work', 'a lead under the Boss: ' + await title('design'));
    assert(await title('design-icons') === "design-icons: Runs inside Design lead's session", 'an agent runs inside its lead\'s session');
    assert(/^Waiting for You: work "Pricing table"/.test(await pg.locator('#twhy').textContent()), 'the card header in the Team pane says it too');
    // (b) the health section
    const grp = n => pg.locator('#thealth .hl', { has: pg.locator('.hlh b', { hasText: new RegExp('^' + n + '$') }) });
    const boss = await grp('Boss').textContent(), des = await grp('Design lead').textContent();
    assert(await pg.locator('#thealth .hl').count() === 2 && /^Boss/.test(await pg.locator('#thealth .hl').first().textContent()), 'one row per manager, the Boss first');
    assert(/1 lead · 0 agents/.test(boss) && /2 agents/.test(des), 'agents per manager (and leads for the Boss)');
    assert(/Skills3 skills, ~\d+ tokens each turn/.test(boss) && /Skills1 skill, ~\d+ tokens each turn/.test(des), 'skill weight per turn: ' + boss);
    assert(/Work shown3 · 1 approved · 1 sent back · 2 rounds on average until approval/.test(boss), 'work shown, answered, and rounds until approval');
    assert(/Work shown1 · 0 approved · 0 sent back/.test(des) && !/round/.test(des), 'nothing approved: no rounds figure, not 0');
    assert(/Usage7 turns · 412k tokens · \$3\.10 all time, its agents included/.test(boss), 'turns, tokens and cost, its agents included');
    assert(!/Usage/.test(des) && !/turns/.test(des), 'no turns measured for the design lead: no usage line, not 0');
    assert(/Never calleddesign-icons \(since /.test(des), 'an agent never called, and since when');
    assert(/last spoke/.test(boss), 'when the Boss last spoke (its work in the feed)');
    const copy = await grp('Design lead').locator('.hla li', { hasText: 'design-copy' }).textContent(), icons = await grp('Design lead').locator('.hla li', { hasText: 'design-icons' }).textContent();
    assert(/4 calls · ~\d+ tokens of skills per call · picked up on demand: grilling/.test(copy), 'an agent: calls, weight per call, picked up on demand: ' + copy);
    assert(/never called · no skills in its file/.test(icons) && !/picked up/.test(icons), 'an agent never called: nothing about what it picked up');
    assert(!/unused|not used|remove/i.test(boss + des.replace('no reason to remove it', '')), 'skills never loaded on demand are not offered as a reason to remove anything');
    await shot('team');
    // (c) prompts fill a box, never sent
    const before = (await F.call('GET', '/api/feed?key=' + encodeURIComponent(F.KEY))).j.last;
    await pg.getByRole('button', { name: 'Ask for a team review from Design lead…' }).click(); await pg.waitForTimeout(500);
    assert(/^Review your team\. For each agent: what it did well and where it fell short\..*use find_skills.*Send a proposal if you have a case\.$/.test(await pg.locator('#ttext').inputValue()), 'Ask for a team review fills the lead\'s box');
    assert(await pg.evaluate(() => document.activeElement.id) === 'ttext' && /Design lead/.test(await pg.locator('#ttitle').textContent()), 'in the lead\'s chat, with focus in the box');
    await pg.locator('#ttext').fill('');
    await pg.getByRole('button', { name: 'Suggest skills for design-copy… (asks Design lead)' }).click(); await pg.waitForTimeout(400);
    assert(/^Suggest skills for design-copy: .*find_skills/.test(await pg.locator('#ttext').inputValue()) && /Design lead/.test(await pg.locator('#ttitle').textContent()), 'Suggest skills fills its lead\'s box');
    await pg.locator('#ttext').fill(''); // the box is one for every card (as before): what is in it stays when another card opens
    await pg.getByRole('button', { name: 'Ask for a team review from Boss…' }).click(); await pg.waitForTimeout(400);
    assert(/^Review your leads\. For each lead: .*aim.*Send a proposal if you have a case\.$/.test(await pg.locator('#ttext').inputValue()), 'the Boss\'s wording is about its leads and their aim');
    assert((await F.call('GET', '/api/feed?key=' + encodeURIComponent(F.KEY))).j.last === before, 'nothing was sent');
    // the profile on the Board, and Working since once the Boss has a turn
    await pg.locator('#ttext').fill('');
    await ok(await F.call('POST', '/api/session/send', { key: F.KEY, id: 'boss', text: 'Go on' }), 'send');
    await pg.click('#pt-board'); await pg.waitForTimeout(2500);
    assert(/^Working since \d/.test(await pg.locator('#selwhy').textContent()), 'the card profile says Working since: ' + await pg.locator('#selwhy').textContent());
    assert(/^Boss: Working since/.test(await title('boss')), 'and the row title');
    await shot('profile');
    await pg.click('#pt-team'); await pg.waitForTimeout(800);
    // keyboard: the review button is reachable and shows its focus
    const fb = pg.getByRole('button', { name: 'Ask for a team review from Design lead…' }); await fb.focus(); await pg.keyboard.press('Shift+Tab'); await pg.keyboard.press('Tab');
    assert(await pg.evaluate(() => document.activeElement.dataset.f) === 'hlr:design' && await pg.evaluate(() => getComputedStyle(document.activeElement).outlineStyle !== 'none' || getComputedStyle(document.activeElement).boxShadow !== 'none'), 'keyboard focus reaches it, visibly');
    await shot('team-light');
    await pg.evaluate(() => { document.documentElement.dataset.theme = 'dark'; }); await pg.waitForTimeout(300); await shot('team-dark');
    await pg.setViewportSize({ width: 980, height: 900 }); await pg.waitForTimeout(600); await shot('team-dark-980');
    await pg.evaluate(() => { document.documentElement.dataset.theme = 'light'; }); await pg.waitForTimeout(300); await shot('team-980');
    assert(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no sideways scroll at 980');
    assert(!errs.length, 'no console errors ' + errs.join('\n'));
    console.log('ALL OK');
  } catch (e) { console.error(e); process.exitCode = 1; await shot('fail'); }
  await br.close(); F.close(); setTimeout(() => process.exit(), 100);
})();
