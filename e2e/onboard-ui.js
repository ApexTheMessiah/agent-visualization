// Playwright checks for Getting started (the card on a project with no talk: its ticks, each step's button by keyboard, hiding it and bringing it
// back, gone once there is talk), the Keyboard shortcuts sheet (? and the sidebar foot, Escape, focus back) and a sample of palette actions.
const fs = require('fs'), path = require('path'), { start } = require('./fixture');
const SHOTS = path.join(__dirname, 'shots'); fs.mkdirSync(SHOTS, { recursive: true });
const assert = (c, m) => { if (!c) throw new Error('FAILED: ' + m); console.log('ok -', m); };
(async () => {
  const F = await start({ work: true, report: true });
  // a third project with only You on its board: what a new folder looks like before anything is set up
  const ED = path.join(F.tmp, 'Empty'); fs.mkdirSync(ED);
  fs.writeFileSync(path.join(F.tmp, 'desk', 'acct', 'ws', 'local_e.json'), JSON.stringify({ sessionId: 'local_e', folderPlace: 'x', cwd: ED }));
  const EK = require('../server/projects').proj(ED), g = await F.call('GET', '/api/board?key=' + encodeURIComponent(EK));
  const sv = await F.call('POST', '/api/board', { key: EK, board: { cards: { you: 'you' }, parent: {}, pos: {} }, base: JSON.stringify(g.j.board) }); if (sv.code !== 200) throw new Error('empty board ' + JSON.stringify(sv.j));
  { const r = await F.call('POST', '/api/kits', { name: 'Design basics', skills: ['frontend-design'] }); if (r.code !== 200) throw new Error(JSON.stringify(r.j)); }
  const { chromium } = require('playwright');
  const br = await chromium.launch(), pg = await (await br.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })).newPage();
  const errs = []; pg.on('console', m => { if (m.type() === 'error' && !/\/work\//.test(m.location().url) && !/origin 'null'|ERR_FAILED/.test(m.text())) errs.push(m.text()); }); pg.on('pageerror', e => errs.push(String(e)));
  const shot = n => pg.screenshot({ path: path.join(SHOTS, 'o-' + n + '.png') });
  const act = () => pg.evaluate(() => { const a = document.activeElement; return a ? a.dataset.f || a.id || a.tagName : null; });
  const goTxt = () => pg.locator('#gs [data-f="gs:go"]').textContent();
  const pal = async (q, wait = 300) => { await pg.keyboard.press('Control+k'); await pg.waitForSelector('#pal[open]'); await pg.keyboard.type(q); await pg.waitForTimeout(wait); return pg.locator('#pall [role=option]').allTextContents(); };
  try {
    await pg.goto(F.base + '/next'); await pg.evaluate(k => { localStorage.setItem('board.pane', 'none'); localStorage.setItem('board.project', k); }, EK); await pg.reload();
    await pg.waitForSelector('#gs:not([hidden])', { timeout: 15000 }); await pg.waitForTimeout(500);
    // only You: the card stands where the empty-state line was, with the steps left and what is done
    assert(await pg.locator('#gse').isVisible() && await pg.locator('#cempty').isHidden(), 'no card is open: the card shows in place of the empty-state line');
    assert(/1 of 5 done/.test(await pg.locator('.gsh').textContent()) && /Switched on/.test(await pg.locator('.gsdone').textContent()), 'it ticks what is done: the project is on');
    assert(await pg.locator('.gsl li').count() === 4 && /Add a Boss and connect it to You/.test(await pg.locator('.gsl li.now').textContent()), 'the four steps left, the first one current');
    assert(await pg.locator('#gs button[data-f="gs:go"]').count() === 1 && await goTxt() === 'Add a Boss', 'only the current step has a button: Add a Boss');
    await shot('empty-1440');
    // each step's button, by keyboard; focus follows to the next step's button
    await pg.locator('#gs [data-f="gs:go"]').focus(); await pg.keyboard.press('Enter'); await pg.waitForTimeout(600);
    assert(await pg.evaluate(() => b.cards.boss === 'boss' && b.parent.boss === null), 'Add a Boss puts a Boss card on the board, not connected yet');
    assert(await goTxt() === 'Connect it to You' && await act() === 'gs:go', 'the step now offers Connect it to You, and has the focus');
    assert(await pg.locator('#tmsgs + #gs').isVisible(), 'the Boss is selected, so the card moved into its chat');
    await pg.keyboard.press('Enter'); await pg.waitForTimeout(800);
    assert(await pg.evaluate(() => b.parent.boss === 'you') && (await F.call('GET', '/api/board?key=' + encodeURIComponent(EK))).j.board.parent.boss === 'you', 'Connect wires the Boss to You, and it is saved');
    assert(/3 of 5 done/.test(await pg.locator('.gsh').textContent()) && await goTxt() === 'Write file…' && await act() === 'gs:go', 'the Boss is ticked (and its chat is open); next: Write file…, focused');
    await pg.keyboard.press('Enter'); await pg.waitForSelector('#fdlg[open]');
    assert(await pg.inputValue('#fddesc') !== '', 'Write file… opens the usual file dialog with the Boss defaults');
    await pg.keyboard.press('Escape'); await pg.waitForTimeout(300);
    assert(!(await pg.locator('#fdlg').getAttribute('open') !== null) && await act() === 'gs:go', 'Escape closes it and the focus is back on the step');
    await pg.keyboard.press('Enter'); await pg.waitForSelector('#fdlg[open]'); await pg.click('#fdgo'); await pg.waitForSelector('#fdreview:not([hidden])');
    assert(/Creates \.claude\/agents\/boss\.md/.test(await pg.locator('#fdsum').textContent()), 'nothing is written before the review');
    await pg.click('#fdgo'); await pg.waitForSelector('#fdlg', { state: 'hidden' }); await pg.waitForFunction(() => /4 of 5 done/.test(document.querySelector('.gsh')?.textContent || ''), null, { timeout: 8000 }).catch(() => {}); await pg.waitForTimeout(300); // under load the tick can come later than a fixed wait
    assert(fs.existsSync(path.join(ED, '.claude', 'agents', 'boss.md')), 'Write file writes boss.md through the review');
    assert(/4 of 5 done/.test(await pg.locator('.gsh').textContent()) && await goTxt() === 'Draft the first message' && await act() === 'gs:go' && /Tell the Boss what you want/.test(await pg.locator('.gsl li.now').textContent()), 'the file is ticked; the last step is telling the Boss what you want, focused');
    // Start project: back to no card selected (Activity's Show all), then the step's button
    await pg.click('#pt-act'); await pg.click('#clearsel'); await pg.click('#pclose'); await pg.waitForTimeout(400);
    assert(await pg.locator('#gse').isVisible() && await goTxt() === 'Start project' && /3 of 5 done/.test(await pg.locator('.gsh').textContent()), 'no chat open: Press Start project is open again, its button neutral');
    assert(await pg.locator('#gs [data-f="gs:go"]').evaluate(e => e.className) === 'b-sec sm', 'the step button is b-sec, not the clay of the top bar\'s Start project');
    await pg.locator('#gs [data-f="gs:go"]').focus(); await pg.keyboard.press('Enter'); await pg.waitForTimeout(500);
    assert(await act() === 'ttext' && /4 of 5 done/.test(await pg.locator('.gsh').textContent()) && /Chat with the Boss open/.test(await pg.locator('.gsdone').textContent()), 'Start project opens the Boss\'s chat with the focus in the message box');
    await pg.locator('#gs [data-f="gs:go"]').click();
    assert(await act() === 'ttext' && /^I want to make: \n\nWork out a short roadmap/.test(await pg.inputValue('#ttext')) && await pg.evaluate(() => $('ttext').selectionStart) === 16, 'Draft the first message drafts it in the box, the cursor where the aim goes; nothing is sent');
    await pg.keyboard.type('a landing page'); await pg.fill('#ttext', '');
    await shot('steps-1440');
    // dark mode from the palette, and the card at 980
    await pal('dark mode'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(300);
    assert(await pg.evaluate(() => document.documentElement.dataset.theme) === 'dark', 'the palette switches dark mode');
    await shot('steps-dark-1440'); await pg.setViewportSize({ width: 980, height: 900 }); await pg.waitForTimeout(400); await shot('steps-dark-980');
    await pal('light mode'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(300); await shot('steps-980'); await pg.setViewportSize({ width: 1440, height: 900 });
    // hide it for this project; the palette brings it back
    await pg.locator('#gs [data-f="gs:x"]').click(); await pg.waitForTimeout(200);
    assert(await pg.locator('#gs').isHidden() && await pg.evaluate(k => localStorage.getItem('board.gs.' + k), EK) === '1' && await act() === 'ttext', 'x hides it for this project, focus in the message box');
    await pg.reload(); await pg.waitForSelector('#chat:not([hidden])'); await pg.waitForTimeout(2000);
    assert(await pg.locator('#gs').isHidden(), 'it stays hidden after a reload');
    const o1 = await pal('getting'); assert(o1[0] === 'Show getting started', 'the palette offers Show getting started ' + JSON.stringify(o1));
    await pg.keyboard.press('Enter'); await pg.waitForTimeout(300);
    assert(await pg.locator('#gs').isVisible() && await act() === 'gs:go', 'it is back, the focus on its step');
    // talk makes it go
    await pg.fill('#ttext', 'Make a landing page for a small team tool.'); await pg.locator('#ttext').press('Control+Enter'); await pg.waitForTimeout(2000);
    assert(await pg.locator('#gs').isHidden() && await pg.locator('#tmsgs .fi', { hasText: 'landing page' }).count() === 1, 'once there is talk the card is gone');
    // Keyboard shortcuts: ? outside a text field, not in one; the sidebar item; Escape; focus back
    await pg.locator('#ttext').focus(); await pg.keyboard.type('?'); await pg.waitForTimeout(200);
    assert(await pg.locator('#keysdlg').getAttribute('open') === null && await pg.inputValue('#ttext') === '?', '? in the message box is just a question mark');
    await pg.fill('#ttext', ''); await pg.locator('#nsgo').evaluate(() => document.activeElement.blur());
    await pg.keyboard.press('?'); await pg.waitForSelector('#keysdlg[open]');
    assert(JSON.stringify(await pg.locator('#keysl h3').allTextContents()) === JSON.stringify(['Global', 'Chat', 'Needs you', 'Board', 'Work viewer', 'Skills grid', 'Replay', 'Timeline']) && await act() === 'keysx', '? opens the sheet, grouped, focus on Close');
    assert(await pg.locator('#keysl .kr', { hasText: 'Send the message' }).locator('kbd').allTextContents().then(k => k.join(' ') === 'Ctrl Enter'), 'Ctrl+Enter is listed for the chat');
    await shot('keys-1440');
    await pg.keyboard.press('Escape'); await pg.waitForTimeout(200); assert(await pg.locator('#keysdlg').getAttribute('open') === null, 'Escape closes it');
    await pg.locator('#keysb').focus(); await pg.keyboard.press('Enter'); await pg.waitForSelector('#keysdlg[open]');
    await pg.evaluate(() => $('themeb').click()); await shot('keys-dark-1440'); await pg.evaluate(() => $('themeb').click());
    await pg.keyboard.press('Escape'); await pg.waitForTimeout(200); assert(await act() === 'keysb', 'from the sidebar foot: Escape puts the focus back on Keyboard shortcuts');
    // the Guide: docs/GUIDE.md with its headings, pictures and Contents links; Escape back to the Guide button
    await pg.locator('#guideb').click(); await pg.waitForSelector('#guidel img');
    const gd = await pg.evaluate(async () => ({ h: [...document.querySelectorAll('#guidel h3')].map(x => x.textContent), img: [...document.querySelectorAll('#guidel img')].length, nav: document.querySelectorAll('#guidel nav a').length, tbl: document.querySelectorAll('#guidel table').length, raw: /\]\(#|!\[/.test($('guidel').textContent) }));
    assert(gd.h.includes('Every button') && gd.img === 10 && gd.nav >= 8 && gd.tbl >= 4 && !gd.raw, 'the Guide shows its sections, 10 pictures, Contents links and the button tables, with no raw Markdown: ' + JSON.stringify(gd));
    const ok = await pg.evaluate(() => Promise.all([...document.querySelectorAll('#guidel img')].map(i => i.decode().then(() => i.naturalWidth > 0, () => false))));
    assert(ok.every(Boolean), 'every guide picture loads');
    await pg.keyboard.press('Escape'); await pg.waitForTimeout(200); assert(await act() === 'guideb', 'Escape puts the focus back on Guide');
    // the palette: short, grouped and ranked; a sample of actions on Demo (work shown, a run report, a Design lead with talk)
    const o0 = await pal(''); assert(o0.length <= 20 && o0.includes('Needs you'), `without a query the list is short (${o0.length})`); await pg.keyboard.press('Escape');
    await pal('demo'); await pg.keyboard.press('Enter'); await pg.waitForSelector('#tmsgs .fi'); await pg.waitForTimeout(1500);
    assert(await pg.evaluate(k => cur === k, F.KEY) && await pg.locator('#gs').isHidden(), 'Demo has talk: no getting started there');
    let o = await pal('rules'); assert(o[0].startsWith('Rules'), 'an exact match comes first: ' + o[0]); await pg.keyboard.press('Escape');
    o = await pal('fit'); assert(o[0].startsWith('Fit board'), 'Fit board for "fit"'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(500);
    assert(await pg.evaluate(() => pane === 'board' && BZ.z === 'fit'), 'Fit board opens the Board at Fit');
    o = await pal('100'); assert(o[0].startsWith('Zoom to 100%'), 'Zoom to 100% for "100"'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(300);
    assert(await pg.evaluate(() => scale === 1), 'and zooms to 100%');
    o = await pal('look'); assert(o.some(t => t.startsWith('Look at Landing page')), 'each work item waiting for You: ' + JSON.stringify(o));
    await pg.keyboard.press('Enter'); await pg.waitForTimeout(600); assert(await pg.locator('#wkv').isVisible(), 'opens the Work viewer');
    o = await pal('report', 800); assert(o[0].startsWith('Open the newest run report'), 'the newest run report: ' + JSON.stringify(o));
    await pg.keyboard.press('Enter'); await pg.waitForTimeout(800); assert(await pg.locator('#rpv .rp').isVisible(), 'opens the report in Changes');
    await pg.evaluate(() => setPane(null)); await pg.waitForTimeout(300);
    o = await pal('split'); assert(o.some(t => t.startsWith('Split with Design lead')), 'Split with a card that has talk'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(500);
    assert(await pg.locator('.talk2').isVisible(), 'Split with opens the second chat');
    o = await pal('close the second'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(300); assert(await pg.locator('.talk2').count() === 0, 'and the palette closes it');
    o = await pal('team review'); assert(o[0].startsWith('Ask Boss for a team review'), 'Ask for a team review, for the selected manager');
    await pg.keyboard.press('Enter'); await pg.waitForTimeout(300); assert(/review your (team|leads)/i.test(await pg.inputValue('#ttext')) && await act() === 'ttext', 'it drafts the message in the box; nothing is sent');
    await pg.fill('#ttext', '');
    o = await pal('kit'); assert(o.some(t => t.startsWith('Ask Boss about kit Design basics')), 'a kit is a question to the manager: ' + JSON.stringify(o)); await pg.keyboard.press('Enter'); await pg.waitForTimeout(300);
    assert(/^Should you get kit Design basics \(.*frontend-design/.test(await pg.inputValue('#ttext')) && await pg.evaluate(() => !Object.keys(stg).length), 'it drafts the question; nothing is staged');
    await pg.fill('#ttext', '');
    o = await pal('shop'); assert(o.includes('ShopSwitch to it') || o.some(t => /^Shop/.test(t)), 'other projects by name'); await pg.keyboard.press('Escape');
    o = (await pal('switch demo off')); assert(o[0].startsWith('Switch Demo off'), 'switch this project off is offered'); await pg.keyboard.press('Escape');
    await pal(''); await shot('pal-1440'); await pg.keyboard.press('Escape');
    await pg.setViewportSize({ width: 980, height: 900 }); await pal('open'); await shot('pal-980'); await pg.keyboard.press('Escape');
    assert(!errs.length, 'no console errors ' + errs.join('\n'));
    console.log('ALL OK');
  } catch (e) { console.error(e, errs); process.exitCode = 1; await shot('fail'); }
  await br.close(); F.close(); setTimeout(() => process.exit(), 100);
})();
