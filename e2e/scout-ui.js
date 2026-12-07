// Playwright checks for the skill scout: a lead proposes a skill from GitHub (find_skills propose, canned GitHub); Needs you lists it; its card in
// the lead's chat says where it is from and why; Read and install shows every file, then installs it into the project; a newer version shows the
// difference and Replace; Reject sends the reason; the Library says where an installed skill came from.
const fs = require('fs'), path = require('path'), { start } = require('./fixture');
const SHOTS = path.join(__dirname, 'shots'); fs.mkdirSync(SHOTS, { recursive: true });
const assert = (c, m) => { if (!c) throw new Error('FAILED: ' + m); console.log('ok -', m); };
const SK = {}, sk = (name, body, more = []) => { const t = `---\nname: ${name}\ndescription: Fill in PDF forms and check every field.\n---\n\n# ${name}\n\n${body}\n`; return { name, description: 'Fill in PDF forms and check every field.', source: 'o/r/skills/' + name, url: 'https://github.com/o/r/tree/main/skills/' + name, ref: 'main', stars: 42, license: 'MIT', pushed: '2026-11-20', files: [{ path: 'SKILL.md', size: t.length, text: t }, ...more] }; };
const scout = { search: async () => ({ items: [] }), fetch: async s => SK[s] || { error: s + ': not found on GitHub' } };
(async () => {
  const F = await start({ scout });
  const { chromium } = require('playwright');
  const br = await chromium.launch(), ctx = await br.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }), pg = await ctx.newPage();
  const errs = []; pg.on('console', m => { if (m.type() === 'error') errs.push(m.text()); }); pg.on('pageerror', e => errs.push(String(e)));
  const shot = n => pg.screenshot({ path: path.join(SHOTS, 'sc-' + n + '.png') });
  const propose = async why => (await F.call('POST', '/api/mcp', { key: F.KEY, card: 'design', tool: 'find_skills', args: { propose: 'o/r/skills/pdf-forms', why } })).j;
  const SD = path.join(F.DIR, '.claude', 'skills', 'pdf-forms');
  try {
    SK['o/r/skills/pdf-forms'] = sk('pdf-forms', 'Read the form first.', [{ path: 'ref/fields.md', size: 20, text: 'Every field, checked.' }]);
    assert(/^Sent to You for review/.test((await propose('design-copy fills in the order forms')).result), 'the lead proposes a skill from GitHub');
    await pg.goto(F.base + '/next'); await pg.evaluate(k => { localStorage.setItem('board.pane', 'board'); localStorage.setItem('board.project', k); }, F.KEY); await pg.reload();
    await pg.waitForFunction(() => document.getElementById('nyn').textContent === '1', null, { timeout: 15000 }); assert(true, 'Needs you counts it');
    await pg.click('#nyb'); const ny = pg.locator('#needs .ny', { hasText: 'proposes the skill pdf-forms' }); await ny.waitFor({ timeout: 15000 }); await shot('needs');
    assert(/design-copy fills in the order forms/.test(await ny.textContent()), 'Needs you lists it with its why');
    await ny.locator('button', { hasText: 'Review' }).click();
    const card = pg.locator('#tprop section[aria-label^="Skill pdf-forms"]'); await card.waitFor({ timeout: 15000 }); await shot('card');
    const ct = await card.textContent();
    assert(/proposes a skill from GitHub/.test(ct) && /Nothing is installed until you accept/.test(ct) && /license MIT/.test(ct) && /42 stars/.test(ct) && /2 files · updated 2026-11-20/.test(ct), 'the card says where it is from: ' + ct);
    assert(await card.locator('a').getAttribute('href') === 'https://github.com/o/r/tree/main/skills/pdf-forms' && await card.locator('a').getAttribute('rel') === 'noopener noreferrer', 'its source links to GitHub');
    // Read and install: every file, then Install
    await card.locator('[data-f^="sk:acc:"]').click(); await pg.waitForSelector('#pdlg[open]');
    assert(await pg.locator('#pdtitle').textContent() === 'Install pdf-forms from GitHub', 'the review is titled for the skill');
    assert(/^Writes \.claude\/skills\/pdf-forms in this project with 2 files from o\/r\/skills\/pdf-forms \(license MIT\)\. Agents follow a skill as instructions, so read every file first\.$/.test(await pg.locator('#pdsum').textContent()), 'the summary says what it writes and why to read it');
    assert(await pg.locator('#pdlist details').count() === 2 && /Read the form first/.test(await pg.locator('#pdlist details').first().textContent()), 'every file is there to read');
    assert(await pg.locator('#pdgo').textContent() === 'Install 2 files', 'Install names what it does'); await shot('review');
    await pg.click('#pdgo'); await pg.waitForFunction(() => !document.getElementById('pdlg').open);
    assert(fs.readFileSync(path.join(SD, 'ref', 'fields.md'), 'utf8') === 'Every field, checked.', 'installed into the project');
    await pg.waitForFunction(() => !document.querySelector('#tprop section[aria-label^="Skill pdf-forms"]'), null, { timeout: 10000 }); assert(true, 'its card goes');
    assert(/^Installed pdf-forms in \.claude\/skills\/pdf-forms\. Design lead can give it to an agent now\./.test(await pg.locator('#note').textContent()), 'a note says so: ' + await pg.locator('#note').textContent());
    // a newer version: the difference, and Back leaves the skill as it is
    SK['o/r/skills/pdf-forms'] = sk('pdf-forms', 'Read the form twice.');
    assert(/already has a skill named pdf-forms/.test((await propose('a fix for long forms')).result), 'the lead is told it would replace one');
    await card.waitFor({ timeout: 15000 }); assert(/This project already has a skill named pdf-forms/.test(await card.textContent()), 'the card warns it replaces one');
    await card.locator('[data-f^="sk:acc:"]').click(); await pg.waitForSelector('#pdlg[open]');
    assert(/^Replaces .*The project's own pdf-forms is replaced: below is the difference, and 1 file of it goes\.$/.test(await pg.locator('#pdsum').textContent()), 'Replace says what goes');
    assert(await pg.locator('#pdlist del, #pdlist ins').count() > 0 && /Deletes ref\/fields\.md/.test(await pg.locator('#pdlist').textContent()), 'the difference shows');
    assert(await pg.locator('#pdgo').textContent() === 'Replace pdf-forms', 'the button says Replace'); await shot('diff');
    await pg.click('#pdback'); await pg.waitForFunction(() => !document.getElementById('pdlg').open);
    assert(/twice/.test(fs.readFileSync(path.join(SD, 'SKILL.md'), 'utf8')) === false, 'Back installs nothing');
    // Reject with a reason
    await card.locator('[data-f^="sk:rej:"]').click(); await pg.locator('textarea[data-f^="rj:sk:"]').fill('We keep our own version.');
    await card.locator('[data-f^="sk:rjgo:"]').click(); await pg.waitForFunction(() => !document.querySelector('#tprop section[aria-label^="Skill pdf-forms"]'), null, { timeout: 10000 });
    const fd = (await F.call('GET', '/api/feed?key=' + encodeURIComponent(F.KEY))).j;
    assert(fd.items.some(i => i.to === 'design' && /You said no to the skill pdf-forms from o\/r\/skills\/pdf-forms: We keep our own version\./.test(i.text || '')), 'the lead reads the reason');
    // the Library says where it came from
    await pg.click('#libb'); await pg.waitForSelector('#lbx .lg', { timeout: 15000 });
    await pg.fill('#lbq', 'pdf-forms').catch(() => {}); await pg.waitForTimeout(300);
    const src = pg.locator('#lbx .lm', { hasText: 'Installed from GitHub' }); await src.first().waitFor({ timeout: 10000 });
    assert(/Installed from GitHub: o\/r\/skills\/pdf-forms$/.test(await src.first().textContent()), 'the Library shows the source'); await shot('library');
    await pg.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark')); await pg.waitForTimeout(200); await shot('dark');
    assert(!errs.length, 'no console errors ' + errs.join('\n'));
    console.log('ALL OK');
  } catch (e) { console.error(e); process.exitCode = 1; await shot('fail'); }
  await br.close(); F.close(); setTimeout(() => process.exit(), 100);
})();
