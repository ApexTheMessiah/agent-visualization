// Playwright checks for Find more skills in the Library: a fake catalog on "this PC" (a marketplace with an installed plugin, Desktop's directory
// cache with a Verified and a Community plugin), search with its empty, short, no-result and error states, Copy install command, the Ask menu by
// keyboard filling the manager's box (never sent), and an installed result's Show in Library and Give to.
const fs = require('fs'), path = require('path'), { start } = require('./fixture');
const SHOTS = path.join(__dirname, 'shots'); fs.mkdirSync(SHOTS, { recursive: true });
const assert = (c, m) => { if (!c) throw new Error('FAILED: ' + m); console.log('ok -', m); };
const put = (f, o) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, typeof o == 'string' ? o : JSON.stringify(o)); };
(async () => {
  const F = await start({});
  // market() reads next to plugins.json (the fixture's skills.plugins): marketplaces/<name>/.claude-plugin/marketplace.json and plugin-directory-cache-v2.json
  const PI = path.join(F.tmp, 'plugin-icons');
  put(path.join(PI, 'skills', 'icon-draw', 'SKILL.md'), '---\nname: icon-draw\ndescription: Draw icons on a 24 px grid.\n---\nx\n');
  put(path.join(F.tmp, 'plugins.json'), { plugins: { 'icon-studio@kit-mk': [{ installPath: PI }] } });
  put(path.join(F.tmp, 'marketplaces', 'kit-mk', '.claude-plugin', 'marketplace.json'), { plugins: [{ name: 'pdf-kit', description: 'Read, split and fill PDF files.' }, { name: 'icon-studio', description: 'Icon sets and an icon drawing skill.' }] });
  put(path.join(F.tmp, 'plugin-directory-cache-v2.json'), { entryNames: { a: 'pdf-pro', b: 'pdf-lite' }, listings: [
    { id: 'a', summary: 'PDF tools reviewed for teams', source: { repository: { url: 'https://github.com/o/pdf-pro.git' } }, checks: { review: { state: 'done' } } },
    { id: 'b', summary: 'A small PDF reader', source: { repository: { url: 'https://github.com/x/pdf-lite' } }, checks: { review: { state: 'none' } } }] });
  const { chromium } = require('playwright');
  const br = await chromium.launch(), ctx = await br.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }); await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: F.base });
  const pg = await ctx.newPage();
  const errs = []; pg.on('console', m => { if (m.type() === 'error' && !/status of 500/.test(m.text())) errs.push(m.text()); }); pg.on('pageerror', e => errs.push(String(e))); // the 500 is the error state below, on purpose
  const shot = n => pg.screenshot({ path: path.join(SHOTS, 'market-' + n + '.png') });
  const act = () => pg.evaluate(() => document.activeElement.dataset.f || document.activeElement.id || document.activeElement.getAttribute('role'));
  const row = n => pg.locator('#mkx .lr', { has: pg.locator('b', { hasText: new RegExp('^' + n.replace(/[.*+?^${}()|[\]\\@]/g, '\\$&') + '$') }) });
  // fill the box and wait for the debounced search's answer to be drawn
  const search = async q => { const w = pg.waitForResponse(r => r.url().includes('/api/market') && new URL(r.url()).searchParams.get('q') === q, { timeout: 20000 }); await pg.fill('#mkq', q); await w; await pg.waitForFunction(() => document.getElementById('mkspin').hidden && !/Searching/.test(document.getElementById('mks').textContent), null, { timeout: 15000 }); await pg.waitForTimeout(150); };
  try {
    await pg.goto(F.base + '/next'); await pg.evaluate(k => { localStorage.setItem('board.skhand', '1'); localStorage.setItem('board.pane', 'none'); localStorage.setItem('board.project', k); }, F.KEY); await pg.reload();
    await pg.waitForSelector('#libb'); await pg.waitForTimeout(1200);
    await pg.click('#libb'); await pg.waitForSelector('#lbx .lg', { timeout: 15000 });
    assert(await pg.locator('#mkw').isVisible() && await pg.locator('#mkbody').isHidden() && await pg.locator('#mkb').getAttribute('aria-expanded') === 'false', 'the Library shows Find more skills, collapsed');
    await pg.locator('#mkb').focus(); await pg.keyboard.press('Enter'); await pg.waitForTimeout(150);
    assert(await act() === 'mkq' && await pg.locator('#mkb').getAttribute('aria-expanded') === 'true', 'Search… opens it by keyboard, focus in the search box');
    assert(/at least 2 characters/.test(await pg.locator('#mks').textContent()) && /permission card/.test(await pg.locator('#mkbody').textContent()) && /catalogs on this PC/.test(await pg.locator('#mkbody').textContent()), 'empty state, and it says installs run on this PC through a permission card, results from its catalogs');
    await shot('empty');
    // debounced: one character asks for more and calls nothing
    let calls = 0; pg.on('request', r => { if (r.url().includes('/api/market')) calls++; });
    await pg.type('#mkq', 'p'); await pg.waitForTimeout(600);
    assert(calls === 0 && /Type at least 2 characters/.test(await pg.locator('#mks').textContent()), 'one character: no search, it asks for two');
    await pg.type('#mkq', 'df', { delay: 30 }); await pg.waitForTimeout(900); await search('pdf');
    assert(calls <= 2, 'typing is debounced: ' + calls + ' searches');
    const names = await pg.locator('#mkx .lr1 b').allTextContents();
    assert(['pdf-kit@kit-mk', 'pdf-pro', 'pdf-lite'].every(n => names.includes(n)), 'results from the catalog and the directory: ' + names.join(', '));
    const lab = async n => (await row(n).locator('.mkl').textContent()).trim();
    assert(await lab('pdf-pro') === 'Verified' && await lab('pdf-lite') === 'Community' && await lab('pdf-kit@kit-mk') === 'Catalog kit-mk', 'labels: Verified, Community, and the catalog on this PC');
    assert(/Read, split and fill PDF files\./.test(await row('pdf-kit@kit-mk').textContent()) && await row('pdf-kit@kit-mk').locator('pre').textContent() === 'claude plugin install pdf-kit@kit-mk', 'the one-line description and the install command');
    assert(/^\d+ results?, best match first\.$/.test(await pg.locator('#mks').textContent()), 'the status counts them');
    // Copy install command
    await row('pdf-kit@kit-mk').getByRole('button', { name: 'Copy install command' }).click(); await pg.waitForTimeout(300);
    assert(await pg.evaluate(() => navigator.clipboard.readText()) === 'claude plugin install pdf-kit@kit-mk' && /Copied/.test(await row('pdf-kit@kit-mk').locator('.mkm').textContent()), 'Copy install command copies it and says so');
    // a directory plugin: two steps, each copied alone (the second keeps the placeholder to fill in)
    assert(await row('pdf-pro').getByRole('button', { name: 'Copy step 1' }).count() === 1 && /Two steps/.test(await row('pdf-pro').textContent()), 'a directory plugin has two steps');
    await row('pdf-pro').getByRole('button', { name: 'Copy step 1' }).click(); await pg.waitForTimeout(200);
    assert(await pg.evaluate(() => navigator.clipboard.readText()) === 'claude plugin marketplace add o/pdf-pro', 'Copy step 1 copies the marketplace command alone');
    await shot('results');
    // Ask a manager by keyboard: the menu lists the managers that reach You
    await pg.fill('#ttext', '').catch(() => {});
    const ask = pg.locator('[data-f="mkask:pdf-kit@kit-mk"]'); await ask.focus(); await pg.keyboard.press('Enter'); await pg.waitForTimeout(150);
    const items = await pg.locator('#mkx .gm [role=menuitem]').allTextContents();
    assert(await pg.evaluate(() => document.activeElement.getAttribute('role')) === 'menuitem' && await ask.getAttribute('aria-expanded') === 'true', 'Enter opens the menu, focus on its first item');
    assert(items.length === 2 && /^Boss/.test(items[0]) && /Design lead/.test(items[1]), 'it lists the Boss and the Design lead: ' + items.join(' | '));
    await shot('askmenu');
    await pg.keyboard.press('Escape'); await pg.waitForTimeout(100);
    assert(await act() === 'mkask:pdf-kit@kit-mk' && await pg.locator('#mkx .gm').count() === 0 && await pg.locator('#lib').isVisible(), 'Escape closes the menu (not the Library), focus back on its button');
    await pg.keyboard.press('Enter'); await pg.keyboard.press('ArrowDown'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(500);
    const msg = 'Install the skill pdf-kit@kit-mk (claude plugin install pdf-kit@kit-mk) and propose it for whoever on your team needs it.';
    assert(await act() === 'ttext' && await pg.inputValue('#ttext') === msg, 'the Design lead\'s box is filled and focused: ' + await pg.inputValue('#ttext'));
    assert(await pg.evaluate(() => tk) === 'design', 'the chat is the Design lead\'s');
    await pg.waitForTimeout(800);
    const fd = (await F.call('GET', '/api/feed?key=' + encodeURIComponent(F.KEY))).j.items || [];
    assert(!fd.some(i => /pdf-kit/.test(i.text || '')), 'nothing was sent');
    await shot('filled');
    await pg.fill('#ttext', '');
    // installed: a skill (Show in Library, Give to) and a plugin (Show in Library opens its group)
    await pg.locator('#mkq').focus(); await search('pages designed');
    assert(await lab('frontend-design') === 'Installed' && await row('frontend-design').getByRole('button', { name: 'Copy install command' }).count() === 0, 'an installed skill is labelled Installed, with no install command');
    const gv = pg.locator('[data-f="mkgv:frontend-design"]'); await gv.focus(); await pg.keyboard.press('Enter'); await pg.waitForTimeout(150);
    const gi = await pg.locator('#mkx .gm [role=menuitem]').allTextContents();
    assert(gi.some(t => /design-icons/i.test(t)) && gi.some(t => /Design lead.*has it/.test(t)), 'Give to… lists the cards, the Design lead greyed as has it: ' + gi.join(' | '));
    await pg.locator('#mkx .gm [role=menuitem]', { hasText: /icons/i }).click(); await pg.waitForTimeout(400);
    assert(/1 staged skill change/.test(await pg.locator('#stgn').textContent()), 'giving it stages it for review: ' + await pg.locator('#stgn').textContent());
    await row('frontend-design').getByRole('button', { name: 'Show in Library' }).click(); await pg.waitForTimeout(300);
    assert(await pg.inputValue('#lbq') === 'frontend-design' && await act() === 'ld:frontend-design', 'Show in Library filters to it and focuses its row');
    await pg.locator('#mkq').focus(); await search('icon');
    assert(await lab('icon-studio@kit-mk') === 'Installed' && await lab('icon-studio:icon-draw') === 'Installed', 'an installed plugin and its skill are Installed');
    await row('icon-studio@kit-mk').getByRole('button', { name: 'Show in Library' }).click(); await pg.waitForTimeout(300);
    assert(/^lg:\d+$/.test(await act()) && /icon-studio/.test(await pg.evaluate(() => document.activeElement.getAttribute('aria-label'))) && await pg.inputValue('#lbq') === '', 'Show in Library on a plugin opens its group: ' + await act());
    // no result, short words, error
    await pg.locator('#mkq').focus(); await search('zzqqxx');
    assert(/^Nothing matched "zzqqxx"\. Try other words\.$/.test(await pg.locator('#mks').textContent()) && await pg.locator('#mkx .lr').count() === 0, 'no-result state');
    await search('ui');
    assert(/Only words of 3 or more letters/.test(await pg.locator('#mks').textContent()), 'two letters: it says why nothing can match');
    await pg.route('**/api/market*', r => r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'The search failed.' }) }));
    await search('tests');
    assert(await pg.locator('#mke').textContent() === 'The search failed.' && await pg.locator('#mkx .lr').count() === 0, 'error state shows the server\'s error');
    await pg.unroute('**/api/market*');
    // Escape: clears the box, then closes the search back to its button; the Library stays
    await pg.locator('#mkq').focus(); await pg.keyboard.press('Escape'); await pg.waitForTimeout(100);
    assert(await pg.inputValue('#mkq') === '' && await pg.locator('#lib').isVisible() && await pg.locator('#mke').textContent() === '', 'Escape clears the search');
    await pg.keyboard.press('Escape'); await pg.waitForTimeout(100);
    assert(await act() === 'mkb' && await pg.locator('#mkbody').isHidden() && await pg.locator('#lib').isVisible(), 'Escape on an empty box closes the search, focus on its button');
    // looks: results at 1440 and 980, light and dark
    await pg.click('#mkb'); await search('pdf');
    await shot('1440-light');
    await pg.click('#themeb'); await pg.waitForTimeout(200); await shot('1440-dark');
    await pg.locator('[data-f="mkask:pdf-kit@kit-mk"]').click(); await pg.waitForTimeout(150); await shot('1440-dark-menu'); await pg.keyboard.press('Escape');
    await pg.setViewportSize({ width: 980, height: 900 }); await pg.waitForTimeout(300); await shot('980-dark');
    await pg.click('#themeb'); await pg.waitForTimeout(200); await shot('980-light');
    // adding to a card's Setup: only installed skills go there, so the search hides
    await pg.evaluate(() => openLib({ id: 'design-copy', have: () => [], put: () => {} })); await pg.waitForTimeout(300);
    assert(await pg.locator('#mkw').isHidden(), 'hidden while adding to a Setup');
    assert(!errs.length, 'no console errors ' + errs.join('\n'));
    console.log('ALL OK');
  } catch (e) { console.error(e, errs); process.exitCode = 1; await shot('fail'); }
  await br.close(); F.close(); setTimeout(() => process.exit(), 100);
})();
