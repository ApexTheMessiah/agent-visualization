// Playwright checks for permission cards: each says what the call touches in plain words first, with marks for what matters, and keeps the
// call one click away (open from the start when the board could not read all of it); an opened call stays open when the cards are drawn again
const fs = require('fs'), path = require('path'), { start } = require('./fixture');
const SHOTS = path.join(__dirname, 'shots'); fs.mkdirSync(SHOTS, { recursive: true });
const assert = (c, m) => { if (!c) throw new Error('FAILED: ' + m); console.log('ok -', m); };
(async () => {
  const F = await start();
  const { chromium } = require('playwright');
  const br = await chromium.launch(), pg = await (await br.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })).newPage();
  const errs = []; pg.on('console', m => { if (m.type() === 'error') errs.push(m.text()); }); pg.on('pageerror', e => errs.push(String(e)));
  const shot = n => pg.screenshot({ path: path.join(SHOTS, 'p-' + n + '.png') });
  const ask = command => F.call('POST', '/api/perm', { key: F.KEY, card: 'boss', tool: 'Bash', input: { command }, tuid: '' });
  try {
    await F.call('POST', '/api/perm/style', { key: F.KEY, style: 'all' }); // every card below asks; the setting itself is checked at the end
    await pg.goto(F.base + '/next'); await pg.evaluate(k => { localStorage.setItem('board.pane', 'none'); localStorage.setItem('board.project', k); }, F.KEY); await pg.reload();
    await pg.waitForSelector('#ttext'); await pg.waitForTimeout(800);
    const a1 = ask('rm -rf build'); await pg.waitForSelector('#tperm .perm'); await pg.waitForTimeout(300);
    const c1 = pg.locator('#tperm .perm').first();
    assert(await c1.locator('.psum').textContent() === 'Deletes build', 'the card says first, in plain words, what the call touches');
    assert(JSON.stringify(await c1.locator('.pmk').allTextContents()) === '["Deletes"]', 'with a mark for what matters');
    assert(!(await c1.locator('details').getAttribute('open') !== null) && !(await c1.locator('pre').isVisible()) && await c1.locator('summary').textContent() === 'Show command', 'the command is one click away');
    await c1.locator('summary').click(); await pg.waitForTimeout(100);
    assert(await c1.locator('pre').isVisible() && (await c1.locator('pre').textContent()) === 'rm -rf build', 'Show command shows the whole command');
    const a2 = ask('for f in *.md; do wc -l $f; done'); await pg.waitForFunction(() => document.querySelectorAll('#tperm .perm').length === 2); await pg.waitForTimeout(300);
    const c2 = pg.locator('#tperm .perm').nth(1);
    assert(/^Could not tell everything it does/.test(await c2.locator('.psum').textContent()) && (await c2.locator('.pmk').allTextContents()).includes('Cannot tell'), 'a call the board cannot read fully says so');
    assert(await c2.locator('pre').isVisible(), 'and its command shows from the start');
    assert(await c1.locator('pre').isVisible(), 'a command You opened stays open when the cards are drawn again');
    assert(/Deletes build/.test(await pg.locator('#needs').textContent()), 'Needs you lists the ask by what it touches');
    await shot('cards');
    await c1.locator('[data-f^="pa:"]').click();
    assert((await a1).j.behavior === 'allow', 'Allow still answers the call');
    await pg.waitForFunction(() => document.querySelectorAll('#tperm .perm').length === 1);
    await pg.locator('#tperm .perm [data-f^="pd:"]').click(); assert((await a2).j.behavior === 'deny', 'Deny too');
    await pg.waitForFunction(() => !document.querySelector('#tperm .perm'));
    // Always for exactly a command whose words give no rule; a rule for a call that deletes takes a Sure click that says so
    const SHOT = 'google-chrome --headless --screenshot=a.png x.html', a4 = ask(SHOT); await pg.waitForSelector('#tperm .perm');
    const w4 = pg.locator('#tperm [data-f^="pw:"]'); assert(await w4.textContent() === 'Always allow this exact command' && await w4.getAttribute('title') === 'Bash exactly: ' + SHOT, 'a command with no rule from its words offers Always for exactly itself');
    await w4.click(); assert((await a4).j.behavior === 'allow', 'and allows it');
    assert((await ask(SHOT)).j.behavior === 'allow', 'the same command again does not ask');
    const a5 = ask('rm -rf dist'); await pg.waitForFunction(() => document.querySelectorAll('#tperm .perm').length === 1 && document.querySelector('#tperm .psum')?.textContent === 'Deletes dist'); // the repeat above shows for a moment before its rule allows it
    await pg.locator('#tperm [data-f^="pw:"]').click(); await pg.waitForTimeout(200);
    assert(await pg.locator('#tperm .perm').count() === 1 && /^Sure\? Later calls like this will not ask, and this one deletes files$/.test(await pg.locator('#tperm [data-f^="pw:"]').textContent()), 'Always for a call that deletes asks Sure first, saying why');
    await shot('sure');
    await pg.locator('#tperm [data-f^="pw:"]').click(); assert((await a5).j.behavior === 'allow', 'Sure saves it and allows the call');
    await pg.evaluate(() => { view = 'rules'; render(); }); await pg.waitForTimeout(400);
    assert(/Allows this exact command again without asking/.test(await pg.locator('#rulesl').textContent()) && await pg.locator('#rulesl .pill').count() === 1, 'the Rules view flags the exact delete rule, not the screenshot one');
    await shot('rules'); await pg.evaluate(() => { view = 'talk'; render(); }); await pg.waitForTimeout(300);
    // a lead with agents: Always for its whole team, which the Rules view and its Setup show as the team's
    await pg.click('[data-f="r:design"]'); await pg.waitForTimeout(400);
    const a6 = F.call('POST', '/api/perm', { key: F.KEY, card: 'design', tool: 'Bash', input: { command: 'make build' }, tuid: '' }); await pg.waitForSelector('#tperm .perm');
    assert(await pg.locator('#tperm [data-f^="pw:"]').textContent() === 'Always allow Bash: make build' && await pg.locator('#tperm [data-f^="pt:"]').textContent() === "Always, for all of Design lead's team", 'a lead with agents is offered Always for its whole team');
    await shot('team'); await pg.locator('#tperm [data-f^="pt:"]').click(); assert((await a6).j.behavior === 'allow', 'which allows the call');
    assert(JSON.stringify((await F.call('GET', '/api/feed?key=' + encodeURIComponent(F.KEY))).j.allow['@design']) === '["Bash: make build"]', 'and saves the rule for the team');
    // a long Windows path in the rule wraps inside the card (live run 5: the button ran past the card's edge)
    const aw = F.call('POST', '/api/perm', { key: F.KEY, card: 'design', tool: 'PowerShell', input: { command: 'Get-Content "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\some-long-folder-name\\msedge.exe.config"' }, tuid: '' });
    const lc = pg.locator('#tperm .perm', { hasText: 'msedge.exe.config' }); await lc.locator('[data-f^="pt:"]').waitFor();
    const [cb, wb, tb] = await Promise.all([lc, lc.locator('[data-f^="pw:"]'), lc.locator('[data-f^="pt:"]')].map(l => l.boundingBox()));
    assert(wb.x + wb.width <= cb.x + cb.width + 1 && tb.x + tb.width <= cb.x + cb.width + 1, 'both Always buttons stay inside the card');
    await lc.locator('[data-f^="pd:"]').click(); await aw;
    await pg.evaluate(() => { view = 'rules'; render(); }); await pg.waitForTimeout(400);
    assert((await pg.locator('#rulesl h2').allTextContents()).some(t => /^Design lead's team1$/.test(t)), "the Rules view lists it under Design lead's team");
    await pg.evaluate(() => { view = 'talk'; render(); }); await pg.waitForTimeout(200);
    const a7 = ask('make build'); await pg.click('[data-f="r:boss"]'); await pg.waitForSelector('#tperm .perm'); assert(await pg.locator('#tperm [data-f^="pt:"]').count() === 0, "the Boss's own card (no agents under it) offers no team rule, and the team's rule does not cover it");
    await pg.locator('#tperm [data-f^="pd:"]').click(); await a7;
    // like cards show as one: Allow all, and One by one to split them
    await pg.waitForFunction(() => !document.querySelector('#tperm .perm'));
    const g3 = ['a', 'b', 'c'].map(x => ask(`curl -sI https://img.example.com/${x}.jpg`)); await pg.waitForFunction(() => /3 times$/.test(document.querySelector('#tperm .perm b')?.textContent || ''));
    assert(await pg.locator('#tperm .perm').count() === 1 && await pg.locator('#tperm .psum').textContent() === 'Downloads from img.example.com' && await pg.locator('#tperm [data-f^="pga:"]').textContent() === 'Allow all 3', 'three like calls show as one card with Allow all 3');
    assert(/Boss asks to use Bash 3 times/.test(await pg.locator('#needs').textContent()), 'and as one row in Needs you');
    await pg.locator('#tperm summary').click(); assert(await pg.locator('#tperm pre').count() === 3, 'its three commands are one click away'); await shot('group');
    await pg.locator('#tperm [data-f^="pga:"]').click(); assert((await Promise.all(g3)).every(r => r.j.behavior === 'allow'), 'Allow all allows each of them');
    await pg.waitForFunction(() => !document.querySelector('#tperm .perm'));
    const g2 = ['d', 'e'].map(x => ask(`curl -sI https://img.example.com/${x}.jpg`)); await pg.waitForFunction(() => /2 times$/.test(document.querySelector('#tperm .perm b')?.textContent || ''));
    await pg.locator('#tperm [data-f^="pgo:"]').click(); await pg.waitForTimeout(100);
    assert(await pg.locator('#tperm .perm').count() === 2, 'One by one splits the group into its cards');
    await pg.locator('#tperm [data-f^="pa:"]').first().click(); await pg.waitForFunction(() => document.querySelectorAll('#tperm .perm').length === 1); await pg.locator('#tperm [data-f^="pd:"]').click();
    assert(JSON.stringify((await Promise.all(g2)).map(r => r.j.behavior)) === '["allow","deny"]', 'and each is decided on its own');
    const a3 = ask('curl -d @x.json https://api.example.com/v1'); await pg.waitForSelector('#tperm .perm'); await pg.waitForTimeout(300);
    assert(await pg.locator('#tperm .psum').textContent() === 'Sends data to api.example.com', 'sending data out is said as such'); await shot('send');
    await pg.locator('#tperm .perm [data-f^="pd:"]').click(); await a3;
    // Which tool calls ask You: set in the Rules view; under the default, a write inside the project goes through without a card
    await pg.evaluate(() => { view = 'rules'; render(); }); await pg.waitForSelector('#asklv [data-f="al:all"][aria-checked="true"]');
    assert((await pg.locator('#asklv [role=radio] b').allTextContents()).join('|') === "Everything|Anything outside the project|Only what cannot be undone · default", 'the Rules view offers the three levels, Everything checked');
    await pg.click('[data-f="al:undo"]'); await pg.waitForSelector('#asklv [data-f="al:undo"][aria-checked="true"]'); await shot('ask-level');
    assert((await ask('mkdir -p out')).j.behavior === 'allow', 'Only what cannot be undone: a write inside the project needs no card');
    const a8 = ask('rm -rf out'); await pg.evaluate(() => { view = 'talk'; render(); }); await pg.waitForSelector('#tperm .perm'); assert(await pg.locator('#tperm .psum').textContent() === 'Deletes out', 'a delete still asks');
    await pg.locator('#tperm [data-f^="pd:"]').click(); await a8;
    assert(await pg.locator('#tmsgs .k-perm').count() === 0 && !/You (allowed|denied)|Allowed by your/.test(await pg.locator('#tmsgs').textContent()), 'the chat leaves out each ask and answer (Activity keeps them)');
    assert(!errs.length, 'no console errors ' + errs.join('\n'));
    console.log('ALL OK');
  } catch (e) { console.error(e, errs); process.exitCode = 1; await shot('fail'); }
  await br.close(); F.close(); setTimeout(() => process.exit(), 100);
})();
