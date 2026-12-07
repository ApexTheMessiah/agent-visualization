// Playwright checks for board.json safety: an unreadable board.json while the page is open (the board restores the copy it read last and
// the page shows the notice, dismissible), the Backups list under the Rules (date, size, project count, one that does not parse marked and
// never offered), and a restore through its dialog: Escape and Cancel change nothing, Restore keeps the current board as a pre-restore backup,
// stops the running session, swaps the backup in and reloads onto the Backups with the server's notice.
const fs = require('fs'), path = require('path'), { start } = require('./fixture');
const SHOTS = path.join(__dirname, 'shots'); fs.mkdirSync(SHOTS, { recursive: true });
const assert = (c, m) => { if (!c) throw new Error('FAILED: ' + m); console.log('ok -', m); };
(async () => {
  const F = await start({ work: true }); // work: the Boss has a (fake) running session, so a restore has one to stop
  const { chromium } = require('playwright');
  const br = await chromium.launch(), pg = await (await br.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })).newPage();
  const errs = []; pg.on('console', m => { if (m.type() === 'error' && !/\/work\//.test(m.location().url) && !/origin 'null'|ERR_FAILED/.test(m.text())) errs.push(m.text()); }); pg.on('pageerror', e => errs.push(String(e)));
  const shot = n => pg.screenshot({ path: path.join(SHOTS, 'bu-' + n + '.png') });
  const BD = path.join(F.tmp, 'backups'), act = () => pg.evaluate(() => document.activeElement?.id || document.activeElement?.dataset.f || document.activeElement?.tagName);
  const dark = on => pg.evaluate(on => { if ((document.documentElement.dataset.theme === 'dark') !== on) document.getElementById('themeb').click(); }, on);
  try {
    // two older backups beside today's: one holds a kit the board does not have now, one does not parse
    const old = JSON.parse(fs.readFileSync(F.file, 'utf8')); old.kits = { 'Old kit': { skills: ['grilling'], t: 1 } };
    fs.mkdirSync(BD, { recursive: true }); const t20 = new Date(2026, 10, 20, 9, 30), t21 = new Date(2026, 10, 21, 18, 0);
    fs.writeFileSync(path.join(BD, 'board-2026-11-20.json'), JSON.stringify(old)); fs.utimesSync(path.join(BD, 'board-2026-11-20.json'), t20, t20);
    fs.writeFileSync(path.join(BD, 'board-2026-11-21.json'), '{"boards":{'); fs.utimesSync(path.join(BD, 'board-2026-11-21.json'), t21, t21);
    await pg.goto(F.base + '/next'); await pg.evaluate(k => { localStorage.setItem('board.pane', 'none'); localStorage.setItem('board.project', k); }, F.KEY); await pg.reload();
    await pg.waitForSelector('#tmsgs .fi', { timeout: 20000 }); await pg.waitForTimeout(1000);
    assert(await pg.locator('#bunote').isHidden(), 'no notice while board.json reads fine');
    // board.json goes bad under the running board (a sync tool cut it off)
    const good = fs.readFileSync(F.file, 'utf8'); fs.writeFileSync(F.file, good.slice(0, 40));
    await pg.waitForSelector('#bunote:not([hidden])', { timeout: 15000 });
    const nt = await pg.locator('#buntext').textContent();
    assert(/^board\.json was unreadable; restored the copy the board read at \d{4}-\d{2}-\d{2} \d{2}:\d{2}\. The unreadable file is kept as board\.json\.corrupt-[\dT-]+\.$/.test(nt), 'the notice says what happened and where the unreadable file is: ' + nt);
    const kept = fs.readdirSync(F.tmp).filter(n => n.startsWith('board.json.corrupt-'));
    assert(kept.length === 1 && fs.readFileSync(path.join(F.tmp, kept[0]), 'utf8') === good.slice(0, 40) && JSON.parse(fs.readFileSync(F.file, 'utf8')).boards[F.KEY], 'the unreadable file is kept aside and the board is whole again');
    assert(await pg.locator('#bunote').getAttribute('role') === 'alert' && await pg.locator('#bunx').getAttribute('aria-label') === 'Dismiss', 'the notice is announced and its close button named');
    await shot('notice');
    await dark(true); await pg.waitForTimeout(200); await shot('notice-dark'); await dark(false);
    // Backups from the notice
    await pg.locator('#bungo').click(); await pg.waitForTimeout(800);
    assert(await pg.locator('#rulesv').isVisible() && await act() === 'buh', 'Backups opens the Rules view at the Backups heading');
    const rows = pg.locator('#bul .bui'); await pg.waitForFunction(() => document.querySelectorAll('#bul .bui').length >= 3);
    const tx = await rows.allTextContents();
    assert(tx.length === 3 && /Daily · \d+ K?B · \d projects?Restore…$/.test(tx[0]) && /Does not parse/.test(tx[1]) && !/project/.test(tx[1]) && /Daily · 1 KB · 2 projectsRestore…$/.test(tx[2]), 'the list: newest first, kind, size and project count; the unreadable one has no count and no Restore: ' + JSON.stringify(tx));
    assert(await rows.nth(1).locator('button').count() === 0 && await rows.nth(2).getByRole('button', { name: /^Restore the backup from .*2026.*…$/ }).count() === 1, 'Restore… is named with its date, and only on backups that parse');
    await shot('list');
    // the dialog: what will happen; Escape and Cancel change nothing, focus comes back
    const rb = rows.nth(2).locator('button'); await rb.focus(); await pg.keyboard.press('Enter'); await pg.waitForTimeout(300);
    const dt = await pg.locator('#budlg').textContent();
    assert(await pg.locator('#budlg').evaluate(d => d.open) && /Restore the backup from/.test(dt) && /Every running session stops now/.test(dt) && /kept first, as a backup marked Before a restore/.test(dt) && /Agent files and project folders are not changed/.test(dt), 'the dialog says exactly what a restore does');
    assert(await act() === 'budback', 'focus starts on Cancel');
    await shot('dialog'); await dark(true); await pg.waitForTimeout(200); await shot('dialog-dark'); await dark(false);
    await pg.keyboard.press('Escape'); await pg.waitForTimeout(200);
    assert(!(await pg.locator('#budlg').evaluate(d => d.open)) && await act() === 'bu:board-2026-11-20.json', 'Escape closes it, focus back on its Restore…');
    await rb.click(); await pg.waitForTimeout(200); await pg.locator('#budback').click(); await pg.waitForTimeout(200);
    assert(await act() === 'bu:board-2026-11-20.json' && !fs.readdirSync(BD).some(n => n.startsWith('board-pre-restore-')), 'Cancel too; nothing restored, nothing kept');
    // restore
    await rb.click(); await pg.waitForTimeout(200);
    await Promise.all([pg.waitForEvent('load', { timeout: 20000 }), pg.locator('#budgo').click()]);
    await pg.waitForSelector('#bunote.ok:not([hidden])', { timeout: 20000 });
    assert(/^Restored the backup from 2026-11-20 09:30; every session was stopped\. The board as it was is kept as board-pre-restore-[\dT-]+\.json\.$/.test(await pg.locator('#buntext').textContent()), 'after the reload the notice says what was done');
    await pg.waitForFunction(() => document.activeElement?.id === 'buh', null, { timeout: 10000 });
    assert(await pg.locator('#rulesv').isVisible(), 'and the page is back on the Backups, focus on its heading');
    await pg.waitForFunction(() => document.querySelectorAll('#bul .bui').length >= 4);
    assert(/Before a restore/.test(await pg.locator('#bul .bui').first().textContent()), 'the board as it was is listed first, as Before a restore');
    const pre = fs.readdirSync(BD).find(n => n.startsWith('board-pre-restore-'));
    assert(pre && !JSON.parse(fs.readFileSync(path.join(BD, pre), 'utf8')).kits?.['Old kit'] && JSON.parse(fs.readFileSync(F.file, 'utf8')).kits['Old kit'], 'board.json is the backup; the pre-restore copy is the board before it');
    assert((await F.call('GET', '/api/kits')).j.kits.some(k => k.name === 'Old kit'), 'the board serves the restored state');
    assert((await F.call('GET', '/api/feed?key=' + encodeURIComponent(F.KEY))).j.items.some(i => i.kind === 'note' && /Stopped: a backup of the board was restored\./.test(i.text)), 'the running session was stopped, with a note in the feed');
    await shot('restored');
    await pg.setViewportSize({ width: 980, height: 900 }); await pg.waitForTimeout(300); await shot('980');
    await dark(true); await pg.waitForTimeout(200); await shot('980-dark'); await dark(false);
    await pg.setViewportSize({ width: 1440, height: 900 });
    // dismiss: gone here and on the server
    await pg.locator('#bunx').click(); await pg.waitForTimeout(400);
    assert(await pg.locator('#bunote').isHidden() && await act() === 'buh' && !(await F.call('GET', '/api/projects')).j.notice, 'Dismiss hides the notice for good; focus stays in the view');
    assert(!(await pg.evaluate(() => [...document.querySelectorAll('#bunote,#bul,#budlg,#buh')].some(e => ['600', '700', 'bold'].includes(getComputedStyle(e).fontWeight)))), 'weights 400 and 500 only');
    assert(!errs.length, 'no console errors ' + errs.join('\n'));
    console.log('ALL OK');
  } catch (e) { console.error(e, errs); process.exitCode = 1; await shot('fail'); }
  await br.close(); F.close(); setTimeout(() => process.exit(), 100);
})();
