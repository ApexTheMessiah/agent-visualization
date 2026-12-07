// Playwright checks for the /next Work pane, the chat's work cards and Decisions. Uses fixture.js (work: true). Screenshots in ./shots (w-*.png).
// Run: node work-ui.js     (DEC=0 skips the Decisions checks)
const fs = require('fs'), path = require('path'), { start } = require('./fixture');
const SHOTS = path.join(__dirname, 'shots'); fs.mkdirSync(SHOTS, { recursive: true });
const assert = (c, m) => { if (!c) throw new Error('FAILED: ' + m); console.log('ok -', m); };
(async () => {
  const GHF = path.join(require('os').tmpdir(), 'ab-gh-' + process.pid + '.js'); // a stand-in GitHub CLI: a pull request with two checks
  fs.writeFileSync(GHF, `const a = process.argv.slice(2); if (a[1] === 'create') console.log('https://github.com/o/r/pull/7'); else console.log(JSON.stringify({ state: 'OPEN', title: 'T', number: 7, url: 'https://github.com/o/r/pull/7', statusCheckRollup: [{ name: 'test (ubuntu)', conclusion: 'SUCCESS', detailsUrl: 'https://github.com/o/r/actions/runs/1' }, { name: 'test (windows)', status: 'IN_PROGRESS' }] }));`);
  const F = await start({ work: true, gh: [process.execPath, GHF] });
  const { chromium } = require('playwright');
  const br = await chromium.launch(), ctx = await br.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }), pg = await ctx.newPage();
  // errors of the page itself; a mockup's own (its blocked fetch) come from /work/ and are expected
  const errs = []; pg.on('console', m => { if (m.type() === 'error' && !/\/work\//.test(m.location().url) && !/origin 'null'|ERR_FAILED/.test(m.text())) errs.push(m.text()); }); pg.on('pageerror', e => errs.push(String(e)));
  const shot = n => pg.screenshot({ path: path.join(SHOTS, 'w-' + n + '.png') });
  const work = async () => (await F.call('GET', '/api/work?key=' + encodeURIComponent(F.KEY))).j;
  try {
    await pg.goto(F.base + '/next'); await pg.evaluate(() => { localStorage.setItem('board.pane', 'board'); }); await pg.reload();
    await pg.waitForSelector('.fi.k-work'); await pg.waitForTimeout(500);
    // chat: work cards and decision lines
    assert(await pg.locator('#tmsgs .fi.k-work').count() === 2, 'the chat shows both work items as cards');
    assert(await pg.locator('#tmsgs .fi.k-dec').count() === 2, 'the chat shows both decisions as lines');
    assert(/Waiting for you/.test(await pg.locator('#tmsgs .fi.k-work', { hasText: 'Landing page' }).textContent()), 'the chat card has its state');
    assert((await pg.locator('#wkn').textContent()) === '1', 'the Work tab counts one item waiting for You');
    assert((await pg.locator('#nyn').textContent()) === '2', 'Needs you counts it, and the other project\'s');
    await shot('chat');
    await pg.click('#nyb'); await pg.waitForTimeout(300);
    assert(/Boss shows you Landing page/.test(await pg.locator('#needs').textContent()), 'Needs you lists the work waiting for You'); await shot('needs');
    assert(/Shop front/.test(await pg.locator('#needs').textContent()), 'and the other project\'s work, from /api/needs');
    await pg.locator('.ny', { hasText: 'Landing page' }).getByRole('button', { name: 'Look at it' }).click(); await pg.waitForTimeout(600);
    assert(await pg.locator('#wkv').isVisible(), 'Look at it opens the viewer'); await pg.keyboard.press('Escape'); await pg.click('#nyback'); await pg.click('#pt-board'); await pg.waitForTimeout(200);
    // Activity shows them too
    await pg.click('#pt-act'); await pg.waitForTimeout(200);
    assert(await pg.locator('#list .fi.k-work').count() === 2 && await pg.locator('#list .fi.k-dec').count() === 2, 'Activity shows work cards and decisions');
    await shot('activity');
    // the chat card opens the Work pane on that item
    await pg.locator('#tmsgs .fi.k-work', { hasText: 'Landing page' }).getByRole('button', { name: 'Look and answer' }).click(); await pg.waitForTimeout(800);
    assert(await pg.locator('#wkv').isVisible() && /home\.html/.test(await pg.locator('#wvt').textContent()), 'Open goes to the viewer on its first file');
    assert(await pg.evaluate(() => document.activeElement.dataset.f) === 'wvback', 'focus is on All work');
    await pg.keyboard.press('Escape'); await pg.waitForTimeout(300);
    assert(await pg.locator('#wkg').isVisible(), 'Escape goes back to the gallery');
    // gallery: thumbnails painted
    await pg.waitForTimeout(800); await shot('gallery');
    const th = pg.frames().find(f => /mock\/a\/home\.html$/.test(f.url()));
    assert(th, 'the html thumbnail loaded its page');
    assert(await th.evaluate(() => getComputedStyle(document.querySelector('header')).backgroundColor) === 'rgb(31, 59, 115)', 'its relative CSS applied');
    assert(await th.evaluate(() => document.querySelector('header img').naturalWidth) === 64, 'its relative image loaded');
    await th.waitForFunction(() => document.body.dataset.r);
    const probe = await th.evaluate(() => document.body.dataset.r);
    assert(/^blocked:/.test(probe), 'a mockup script cannot read /api/projects: ' + probe);
    assert(await pg.locator('.wth img').first().evaluate(i => i.complete && i.naturalWidth > 0), 'image tiles painted');
    assert(await pg.locator('section[aria-label="Other files the team changed"] .wt').count() === 2, 'other files the team changed: 2 tiles');
    // viewer: open the first mockup, device widths, next by keys, reload, open in new tab
    await pg.locator('.wi', { hasText: 'Landing page' }).locator('.wto').first().click(); await pg.waitForTimeout(800);
    await shot('viewer');
    const ifr = pg.locator('.wfr iframe');
    assert(await ifr.getAttribute('sandbox') === 'allow-scripts', 'viewer frame is sandboxed with allow-scripts only');
    const wd = async () => Math.round((await ifr.boundingBox()).width);
    const d0 = await wd(); await pg.getByRole('radio', { name: 'Phone' }).click(); await pg.waitForTimeout(200);
    assert(await wd() === 390, `Phone makes the frame 390 wide (desktop was ${d0})`); await shot('viewer-phone');
    await pg.getByRole('radio', { name: 'Tablet' }).click(); await pg.waitForTimeout(200); assert(await wd() === 768 || d0 < 768, 'Tablet is 768 wide');
    await pg.getByRole('radio', { name: 'Desktop' }).click();
    assert(await pg.locator('#wkv a', { hasText: 'Open in new tab' }).getAttribute('rel') === 'noopener', 'Open in new tab is a real noopener link');
    await pg.locator('[data-f="wvback"]').focus(); await pg.keyboard.press('ArrowRight'); await pg.waitForTimeout(300);
    assert(/2 of 3/.test(await pg.locator('.wvh .pos').textContent()), 'ArrowRight moves to the next file');
    await pg.keyboard.press('ArrowRight'); await pg.waitForTimeout(400);
    assert(await pg.locator('.wimg img').count() === 1, 'the third file is the image'); await pg.locator('.wimg').click();
    assert(await pg.locator('.wimg').getAttribute('aria-pressed') === 'true', 'click zooms the image to 100%'); await shot('viewer-image');
    // compare and prefer, then send feedback without text (refused), then with
    await pg.getByRole('button', { name: 'Compare' }).click(); await pg.waitForTimeout(800);
    assert(await pg.locator('.wvs').count() === 2 && await pg.locator('.wvs select').count() === 2, 'Compare shows two sides with a picker each');
    await pg.locator('.wvs select').nth(1).selectOption({ label: 'mock/b/home.html' }); await pg.waitForTimeout(600);
    await shot('compare');
    await pg.locator('.wvf textarea').fill('');
    await pg.getByRole('button', { name: 'Send feedback' }).click(); await pg.waitForTimeout(200);
    assert(/Write what should change/.test(await pg.locator('.wvf .err').textContent()), 'feedback needs text');
    await pg.getByRole('button', { name: /^I prefer b\/home\.html$/ }).click();
    assert(/I prefer mock\/b\/home\.html/.test(await pg.locator('.wvf textarea').inputValue()), 'I prefer goes into the comment');
    await pg.locator('.wvf textarea').press('End'); await pg.keyboard.type(' Make the hero bigger.');
    await pg.getByRole('button', { name: 'Send feedback' }).click(); await pg.waitForTimeout(600);
    let w = await work(); const lp = w.items.find(i => i.title === 'Landing page');
    assert(lp.state === 'fb' && /I prefer mock\/b\/home\.html/.test(lp.fb), 'the server has the feedback: ' + lp.fb);
    assert(/Feedback sent/.test(await pg.locator('.wvf').textContent()), 'the viewer shows Feedback sent');
    assert(await pg.locator('#wkn').isHidden(), 'nothing waits for You now');
    await shot('feedback-sent');
    await pg.keyboard.press('Escape'); await pg.waitForTimeout(300);
    // approve the other item from the gallery (it went to the Boss; You may answer too)
    const bi = pg.locator('.wi', { hasText: 'Brief and pricing code' });
    await bi.locator('textarea').fill('Good, ship it.'); await bi.getByRole('button', { name: 'Approve' }).click(); await pg.waitForTimeout(600);
    w = await work(); assert(w.items.find(i => i.title === 'Brief and pricing code').state === 'ok', 'the server has the approval');
    assert(/Approved/.test(await pg.locator('.wi', { hasText: 'Brief and pricing code' }).textContent()), 'the gallery shows Approved');
    // text, code and pdf in the viewer
    await pg.locator('.wi', { hasText: 'Brief and pricing code' }).locator('.wto').first().click(); await pg.waitForTimeout(600);
    assert(/# Brief/.test(await pg.locator('.wpre').textContent()), 'the .md shows as text');
    await shot('viewer-md');
    await pg.keyboard.press('ArrowRight'); await pg.waitForTimeout(500);
    assert(/export function price/.test(await pg.locator('.wpre').textContent()), 'the .js shows as text');
    await pg.keyboard.press('ArrowRight'); await pg.waitForTimeout(300);
    assert(/can't be shown inside the board/.test(await pg.locator('.wfb').textContent()) && await pg.locator('.wfb a', { hasText: 'Open in new tab' }).count() === 1, 'the pdf gets the Open in new tab fallback');
    await shot('viewer-pdf');
    // what the pdf does in a frame of its own: Chromium headless has no PDF viewer, so this only logs what happens
    const pdfr = await F.call('GET', `/work/${w.pid}/docs/spec.pdf`); console.log('   pdf response:', pdfr.code, pdfr.h['content-type'], pdfr.h['content-security-policy']);
    await pg.keyboard.press('Escape');
    // read-only (the page's ro; /next only opens switched-on projects, so it is set here): the answer buttons are disabled with a reason
    await pg.evaluate(() => { ro = true; renderWork(); });
    await pg.locator('.wi', { hasText: 'Landing page' }).getByRole('button', { name: 'Answer again' }).click();
    assert(await pg.locator('.wi', { hasText: 'Landing page' }).getByRole('button', { name: 'Approve' }).isDisabled(), 'read-only: Approve is disabled');
    assert(/Switched off/.test(await pg.locator('.wi', { hasText: 'Landing page' }).textContent()), 'and says why'); await shot('readonly');
    await pg.evaluate(() => { ro = false; WK.ans = {}; renderWork(); });
    // empty states: a project with nothing shown yet, and no project switched on
    await pg.evaluate(() => { const k = WK.d; WK.d = { pid: k.pid, items: [], other: [] }; renderWork(); window.__k = k; });
    assert(/Nothing shown yet\. When a lead or the Boss/.test(await pg.locator('#wkg').textContent()), 'empty state says how work gets here'); await shot('empty');
    await pg.evaluate(() => { WK.d = window.__k; renderWork(); });
    await F.call('POST', '/api/projects/switch', { key: F.K2, on: false }); await F.call('POST', '/api/projects/switch', { key: F.KEY, on: false }); await pg.waitForTimeout(3800);
    assert(/No project is switched on/.test(await pg.locator('#wkg').textContent()), 'no project: says so');
    await F.call('POST', '/api/projects/switch', { key: F.KEY, on: true }); await F.call('POST', '/api/projects/switch', { key: F.K2, on: true }); await pg.waitForTimeout(4500);
    if (process.env.DEC !== '0') {
      // Decisions in Activity, and Overrule prefills the Boss's box
      await pg.click('#pt-act'); await pg.waitForTimeout(600);
      const dl = pg.locator('#decl li'); assert(await dl.count() === 2, 'Decisions lists both');
      assert(/Orange for the call to action/.test(await dl.first().textContent()), 'newest first');
      assert(await pg.locator('#list .fi.k-work .wt').count() === 6, 'Activity work cards have their tiles after a reload of the project'); await shot('decisions');
      await dl.first().getByRole('button', { name: /Overrule/ }).click(); await pg.waitForTimeout(300);
      assert((await pg.locator('#ttext').inputValue()) === 'About your decision: Orange for the call to action - I want it differently: ', 'Overrule prefills the Boss box');
      assert(await pg.evaluate(() => document.activeElement.id) === 'ttext', 'and focuses it');
      await pg.locator('#ttext').fill('');
      await pg.locator('#tmsgs .fi.k-dec').first().getByRole('button', { name: /Overrule/ }).click(); await pg.waitForTimeout(200);
      assert(/^About your decision: Kiwi as the working name/.test(await pg.locator('#ttext').inputValue()), 'the chat line has Overrule too');
      await pg.locator('#ttext').fill('');
      await pg.evaluate(() => setPane('act')); await pg.waitForTimeout(600); await pg.evaluate(() => { const k = DC; DC = { items: [], j: '[]' }; renderDec(); window.__dc = k; });
      assert(/None yet\. When the Boss decides something without asking You/.test(await pg.locator('#decx').textContent()), 'Decisions empty state'); await shot('decisions-empty');
      await pg.evaluate(() => { DC = window.__dc; renderDec(); });
      await pg.click('#decb'); assert(await pg.locator('#decx').isHidden() && await pg.locator('#decb').getAttribute('aria-expanded') === 'false', 'Decisions folds'); await pg.click('#decb');
    }
    // Needs you across projects: Look at it switches to Shop and opens its viewer
    await pg.click('#nyb'); await pg.waitForTimeout(400);
    await pg.locator('.ny', { hasText: 'Shop front' }).getByRole('button', { name: 'Look at it' }).click(); await pg.waitForTimeout(2500);
    assert(/Shop/.test(await pg.locator('#projname').textContent()) && /shop\.html/.test(await pg.locator('#wvt').textContent()), 'Look at it on another project opens its work in the viewer');
    await shot('other-project'); await pg.keyboard.press('Escape'); await pg.click('#nyback').catch(() => {});
    await pg.locator('.pick', { hasText: 'Demo' }).click(); await pg.waitForTimeout(1500);
    // 980 wide
    await pg.setViewportSize({ width: 980, height: 900 }); if (await pg.locator('#pt-work').getAttribute('aria-selected') !== 'true') await pg.click('#pt-work'); await pg.waitForTimeout(800); await shot('gallery-980');
    await pg.locator('.wi', { hasText: 'Landing page' }).locator('.wto').first().click(); await pg.waitForTimeout(800); await shot('viewer-980');
    await pg.getByRole('button', { name: 'Compare' }).click(); await pg.waitForTimeout(800); await shot('compare-980');
    assert(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no horizontal page scroll at 980');
    await pg.keyboard.press('Escape');
    // empty states: a project with nothing shown
    await pg.setViewportSize({ width: 1440, height: 900 });
    // comments on single lines of a diff in Changes: click a line or Enter on it, Ctrl+Enter adds, they go to the Boss's box together
    await pg.click('#pt-chg'); await pg.waitForSelector('#chgl .cf'); await pg.locator('#chgl .cf').first().click(); await pg.waitForSelector('#chgd pre.dv .cl');
    const act = () => pg.evaluate(() => document.activeElement?.dataset.f || document.activeElement?.tagName);
    await pg.locator('#chgd pre.dv').focus(); await pg.keyboard.press('ArrowDown'); await pg.keyboard.press('ArrowDown'); assert(await act() === 'cl:' + await pg.locator('#chgd .cl').nth(1).getAttribute('data-i'), 'Down moves between the code lines');
    await pg.keyboard.press('Enter'); await pg.waitForSelector('[data-f="cmt"]'); assert(await act() === 'cmt', 'Enter opens a comment box with the focus');
    await pg.keyboard.press('Escape'); assert(/^cl:/.test(await act()) && await pg.locator('[data-f="cmt"]').count() === 0, 'Escape closes it, back on the line');
    await pg.keyboard.press('Enter'); await pg.keyboard.type('Use the brand colour here'); await pg.waitForTimeout(3000); // a few polls: the box keeps what You type
    assert(await pg.inputValue('[data-f="cmt"]') === 'Use the brand colour here', 'the comment box survives the polls');
    await pg.keyboard.press('Control+Enter'); await pg.waitForSelector('#chgd .cmn');
    await pg.locator('#chgd .cl').nth(4).click(); await pg.fill('[data-f="cmt"]', 'Shorter, please'); await pg.click('[data-f="cmadd"]');
    assert(await pg.locator('#chgd .cmn').count() === 2 && /2 comments/.test(await pg.locator('.cmbar').textContent()), 'two comments show under their lines, counted above the diff');
    await shot('line-comments');
    await pg.click('[data-f="cmsend"]'); await pg.waitForTimeout(500);
    const box = await pg.inputValue('#ttext');
    assert(await pg.evaluate(() => tk) === 'boss' && /^Comments on the changes in the worktree:\n- \S+ line \d+(, `[^`]+`)?: Use the brand colour here\n- \S+ line \d+(, `[^`]+`)?: Shorter, please$/m.test(box), 'they go into the Boss\'s message box, nothing sent: ' + box);
    await pg.fill('#ttext', '');
    // live preview: a changed page in Changes, as it is now, at three widths; it reloads when the team changes the file
    if (await pg.locator('#pt-chg').getAttribute('aria-selected') !== 'true') await pg.click('#pt-chg'); await pg.locator('#chgl .cf', { hasText: 'mock/a/home.html' }).click(); await pg.waitForSelector('[data-f="View:pv"]');
    await pg.click('[data-f="View:pv"]'); await pg.waitForSelector('#chgd .cpv iframe');
    const src0 = await pg.locator('#chgd .cpv iframe').getAttribute('src'); const fr = pg.frameLocator('#chgd .cpv iframe');
    assert(/^\/work\/[0-9a-f]{16}\/mock\/a\/home\.html\?v=/.test(src0) && await fr.locator('body').count() === 1, 'Preview shows the page from the worktree: ' + src0);
    await pg.click('[data-f="Width:phone"]'); assert(await pg.locator('#chgd .cpv').getAttribute('data-dev') === 'phone' && Math.round((await pg.locator('#chgd .cpv iframe').boundingBox()).width) === 390, 'Phone makes it 390 wide');
    await shot('preview-phone');
    fs.appendFileSync(path.join(F.WT, 'mock', 'a', 'home.html'), '\n<p id="late">Added later</p>\n'); await pg.waitForFunction(s => document.querySelector('#chgd .cpv iframe')?.getAttribute('src') !== s, src0, { timeout: 20000 });
    await pg.waitForTimeout(800); assert(await pg.frameLocator('#chgd .cpv iframe').locator('#late').count() === 1, 'a change to the file reloads the preview');
    await pg.click('[data-f="View:diff"]'); assert(await pg.locator('#chgd pre.dv').count() === 1, 'Diff goes back to the diff');
    // pull request: without origin a plain error; with one, the branch is pushed, the PR opened, its checks listed
    await pg.click('#prgo'); await pg.waitForFunction(() => /no remote named origin/.test(document.getElementById('mgerr').textContent), null, { timeout: 15000 });
    errs.splice(0, errs.length, ...errs.filter(e => !/status of 409/.test(e))); assert(true, 'without an origin remote: a plain error, nothing pushed'); // the refusal answers 409 on purpose
    const OR = path.join(require('os').tmpdir(), 'ab-origin-' + process.pid + '.git'); require('child_process').execFileSync('git', ['init', '-q', '--bare', OR]); require('child_process').execFileSync('git', ['-C', F.DIR, 'remote', 'add', 'origin', OR]);
    await pg.fill('#mgsum', 'Landing pages'); await pg.click('#prgo'); await pg.waitForSelector('#prs:not([hidden]) .prc li', { timeout: 20000 });
    assert(/opened a pull request into/.test(await pg.locator('#mgok').textContent()) && /Landing pages/.test(require('child_process').execFileSync('git', ['--git-dir', OR, 'log', '--all', '--format=%s', '-1'], { encoding: 'utf8' })), 'the work is pushed as one commit and the pull request opened');
    assert(/Pull request #7\s*Open\s*1 passed, 1 running/.test(await pg.locator('#prs .prh').innerText()) && await pg.locator('#prs .prc li').count() === 2 && await pg.locator('#prs .prc a').getAttribute('href') === 'https://github.com/o/r/actions/runs/1', 'its state and checks show in Changes');
    await shot('pull-request'); fs.rmSync(OR, { recursive: true, force: true }); fs.rmSync(GHF, { force: true });
    assert(!errs.length, 'no console errors ' + errs.join('\n'));
    console.log('ALL OK');
  } catch (e) { console.error(e, errs); process.exitCode = 1; await shot('fail'); }
  await br.close(); F.close(); setTimeout(() => process.exit(), 100);
})();
