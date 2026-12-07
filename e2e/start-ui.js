// Playwright checks for starting a project with one message: New project pre-fills the folder with the separator its root uses, lists the
// project itself (no Claude Desktop), commits it as the board, opens the Boss chat and sends the goal as the first message; Add a folder
// checks the folder, asks for the git init tick, opens the Boss chat and offers the starter Boss file through the review; a made project
// whose folder is gone drops out with a quiet line. Light and dark, 1440 and 980.
const fs = require('fs'), os = require('os'), path = require('path'), { execFileSync } = require('child_process'), { start } = require('./fixture');
const SHOTS = path.join(__dirname, 'shots'); fs.mkdirSync(SHOTS, { recursive: true });
const assert = (c, m) => { if (!c) throw new Error('FAILED: ' + m); console.log('ok -', m); };
(async () => {
  const F = await start(), { proj } = require('../server/projects'), OUT = fs.mkdtempSync(path.join(os.tmpdir(), 'start-ui-')); // OUT: not in the board's data folder, which Add a folder refuses
  const OLD = path.join(OUT, 'Old App'), MSG = 'New project recipe-site: A recipe site for my family';
  fs.mkdirSync(OLD); fs.writeFileSync(path.join(OLD, 'notes.txt'), 'old notes\n');
  const { chromium } = require('playwright');
  const br = await chromium.launch(), pg = await (await br.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })).newPage();
  const errs = []; pg.on('console', m => { if (m.type() === 'error' && !/status of (400|409)/.test(m.text())) errs.push(m.text()); /* the refused folders above answer 400 and 409 on purpose */ }); pg.on('pageerror', e => errs.push(String(e)));
  const shot = n => pg.screenshot({ path: path.join(SHOTS, 'st-' + n + '.png') });
  const act = () => pg.evaluate(() => { const a = document.activeElement; return a ? a.dataset.f || a.id || a.tagName : null; });
  const theme = async t => { await pg.keyboard.press('Control+k'); await pg.waitForSelector('#pal[open]'); await pg.keyboard.type(t + ' mode'); await pg.waitForTimeout(300); await pg.keyboard.press('Enter'); await pg.waitForTimeout(300); };
  try {
    await pg.goto(F.base + '/next'); await pg.evaluate(() => localStorage.setItem('board.pane', 'none')); await pg.reload(); await pg.waitForSelector('#chat:not([hidden]), #cempty', { timeout: 15000 }); await pg.waitForTimeout(800);
    // New project: the folder follows the root's own separator (a fixed \ made "<root>\<name>" one folder name on Linux, and Create failed)
    await pg.click('#newb'); await pg.waitForSelector('#newf:not([hidden])');
    assert(await pg.locator('#foldf').isHidden() && await pg.locator('#newp').getAttribute('aria-label') === 'New project', 'New project shows its own form');
    await pg.fill('#npname', 'recipe-site'); await pg.waitForTimeout(300);
    const root = (await F.call('GET', '/api/newproject')).j.root;
    assert(await pg.inputValue('#npfolder') === path.join(root, 'recipe-site'), 'the folder is pre-filled as ' + await pg.inputValue('#npfolder'));
    assert(!/\\/.test(await pg.inputValue('#npfolder')) || process.platform === 'win32', 'no backslash in a Linux path');
    await pg.fill('#npgoal', 'A recipe site for my family');
    assert(/The Boss gets this as your first message/.test(await pg.locator('#npgoalh').textContent()) && await pg.locator('#npgoal').getAttribute('aria-describedby') === 'npgoalh', 'the dialog says the goal is the first message to the Boss, tied to the field');
    assert(/commits it[\s\S]*Then the Boss chat opens with your goal sent/.test(await pg.locator('#npnote').textContent()) && !(await pg.locator('#npcreate').isDisabled()), 'the note says what Create does; Create is enabled');
    await shot('new-1440');
    // Create: no Desktop detour, no Start project click: the Boss chat opens with the goal sent through the normal send
    await pg.click('#npcreate');
    await pg.waitForSelector('#talk:not([hidden]) #chat:not([hidden])', { timeout: 20000 });
    await pg.waitForSelector(`#tmsgs .fi:has-text("${MSG}")`, { timeout: 20000 });
    const ps = (await F.call('GET', '/api/projects')).j.projects, me = ps.find(p => p.name === 'recipe-site'), dir = me && me.dir;
    assert(me && me.made === true && me.on === true && me.key === proj(dir), 'the board lists the project itself, switched on');
    assert(await pg.locator('#projname').textContent() === 'recipe-site' && await pg.evaluate(() => tk) === 'boss' && /Boss/.test(await pg.locator('#ttitle').textContent()), 'the new project is selected and the Boss chat is open');
    const said = await pg.locator('#tmsgs .fi', { hasText: 'recipe-site' }).first().textContent();
    assert(/What do you think of it\? Let's work out the roadmap first, then hire and build\./.test(said), 'the goal arrives as the first message, leading into the roadmap: ' + said.slice(0, 160));
    assert(await pg.inputValue('#ttext') === '' && await pg.locator('#terr').textContent() === '', 'the message box is empty and there is no error: it was sent');
    assert(await pg.locator('#npresult').textContent().then(t => !/Claude Desktop/.test(t)), 'nothing tells the owner to open it in Claude Desktop');
    const log = execFileSync('git', ['log', '--format=%an|%s'], { cwd: dir, encoding: 'utf8' }).trim();
    assert(log === 'Agent Board|Start recipe-site', 'the project has its first commit, by the board: ' + log);
    const wt = JSON.parse(fs.readFileSync(F.file, 'utf8')).wt?.[me.key];
    assert(wt && fs.existsSync(wt.dir) && /board-/.test(wt.dir), 'the first turn made a board worktree, so the team works there from the start');
    assert(fs.existsSync(path.join(dir, '.claude', 'agents', 'boss.md')), 'the starter Boss file was written with the project');
    await pg.waitForTimeout(800); await shot('chat-1440');
    // Add a folder: refused folders say why; a folder that is no repo asks for the tick; then the Boss chat and the starter file's review
    await pg.click('#addfb'); await pg.waitForSelector('#foldf:not([hidden])');
    assert(await pg.locator('#newf').isHidden() && await act() === 'affolder' && await pg.locator('#afgo').isDisabled(), 'Add a folder opens its form, focus in the folder field, Add disabled while empty');
    await pg.keyboard.press('Escape'); await pg.waitForTimeout(300);
    assert(await pg.locator('#newp').isHidden() && await act() === 'addfb', 'Escape closes it, the focus back on Add a folder');
    await pg.keyboard.press('Enter'); await pg.waitForSelector('#foldf:not([hidden])');
    for (const [f, re] of [[os.homedir(), /home folder/], [path.parse(OUT).root, /drive root/], [path.resolve(__dirname, '..'), /board's own folder/], ['relative/x', /full path/]]) {
      await pg.fill('#affolder', f); await pg.click('#afgo'); await pg.waitForTimeout(500);
      assert(re.test(await pg.locator('#aferr').textContent()), `${f} is refused: ${await pg.locator('#aferr').textContent()}`);
    }
    await pg.fill('#affolder', OLD); await pg.click('#afgo'); await pg.waitForTimeout(500);
    assert(/not a git repository yet/.test(await pg.locator('#aferr').textContent()) && await act() === 'afinit' && !fs.existsSync(path.join(OLD, '.git')), 'a folder that is no repo asks for the tick (focused); nothing is run');
    await shot('add-1440');
    await theme('dark'); await shot('add-dark-1440'); await pg.setViewportSize({ width: 980, height: 900 }); await pg.waitForTimeout(300); await shot('add-dark-980'); await theme('light'); await shot('add-980'); await pg.setViewportSize({ width: 1440, height: 900 });
    await pg.check('#afinit'); await pg.click('#afgo');
    await pg.waitForSelector('#fdlg[open]', { timeout: 20000 });
    assert(fs.existsSync(path.join(OLD, '.git')) && await pg.locator('#projname').textContent() === 'Old App' && await pg.evaluate(() => tk) === 'boss', 'with the tick: git init, the folder is listed and opened on its Boss chat');
    assert(await pg.inputValue('#fddesc') !== '' && !fs.existsSync(path.join(OLD, '.claude', 'agents', 'boss.md')), 'it offers the starter Boss file in the usual dialog; nothing is written yet');
    await pg.click('#fdgo'); await pg.waitForSelector('#fdreview:not([hidden])'); await pg.click('#fdgo'); await pg.waitForSelector('#fdlg', { state: 'hidden' }); await pg.waitForTimeout(800);
    assert(fs.existsSync(path.join(OLD, '.claude', 'agents', 'boss.md')), 'written after the review');
    assert((await F.call('GET', '/api/projects')).j.projects.filter(p => p.name === 'Old App').length === 1, 'listed once');
    await pg.click('#addfb'); await pg.fill('#affolder', OLD); await pg.click('#afgo'); await pg.waitForTimeout(1500);
    assert(await pg.locator('#newp').isHidden() && await pg.locator('#fdlg[open]').count() === 0 && (await F.call('GET', '/api/projects')).j.projects.filter(p => p.name === 'Old App').length === 1, 'adding it again just opens it');
    // a made project whose folder is gone: out of the list, with a quiet line
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }); await pg.waitForSelector('#menu .mgone', { state: 'attached', timeout: 15000 }); // not a fixed wait: the list's next poll is slower on Windows
    assert(await pg.locator('#menu .pick', { hasText: 'recipe-site' }).count() === 0 && /recipe-site: not found at/.test(await pg.locator('#menu .mgone').textContent()), 'a gone folder drops out of the list with a note');
    await pg.click('#menu .pick:has-text("Old App")').catch(() => {}); await pg.waitForTimeout(500); await shot('gone-1440');
    await theme('dark'); await shot('gone-dark-1440'); await theme('light');
    // Rename and Archive, from the row's More menu: a name for the list only, then archived (off, listed apart) and restored
    const ok = (await F.call('GET', '/api/projects')).j.projects.find(p => p.name === 'Old App').key, mf = k => `[data-f=${JSON.stringify(k + ":" + ok)}]`;
    await pg.locator(mf('pm')).focus(); await pg.keyboard.press('Enter'); await pg.waitForSelector('.gm.pop');
    assert(JSON.stringify(await pg.locator('.gm.pop [role=menuitem]').allInnerTexts()).includes('Rename'), 'More opens a menu with Rename and Archive');
    await pg.keyboard.press('Enter'); await pg.waitForSelector(mf('mr')); assert(await act() === 'mr:' + ok, 'Rename puts the name in a box with the focus');
    await pg.keyboard.press('Escape'); assert(await act() === 'pm:' + ok && await pg.locator(mf('mr')).count() === 0, 'Escape cancels, back on More');
    await pg.keyboard.press('Enter'); await pg.keyboard.press('Enter'); await pg.waitForSelector(mf('mr')); await pg.fill(mf('mr'), 'Family recipes'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(800);
    assert(await pg.locator('#projname').textContent() === 'Family recipes' && fs.existsSync(OLD) && (await F.call('GET', '/api/projects')).j.projects.find(p => p.key === ok).folder === 'Old App', 'Enter renames it in the list and top bar; the folder keeps its name');
    await shot('renamed-1440');
    await pg.locator(mf('pm')).click(); await pg.click('.gm.pop [role=menuitem]:has-text("Archive")'); await pg.waitForTimeout(1000);
    const pa = (await F.call('GET', '/api/projects')).j.projects.find(p => p.key === ok);
    assert(pa.archived && !pa.on && await pg.locator('#menu details.parch summary').textContent() === 'Archived (1)' && await pg.locator(mf('m')).count() === 0, 'Archive switches it off and lists it under Archived');
    await pg.click('#menu details.parch summary'); await shot('archived-1440'); await pg.click(mf('pa')); await pg.waitForTimeout(1000);
    assert(!(await F.call('GET', '/api/projects')).j.projects.find(p => p.key === ok).archived && await pg.locator(mf('s')).getAttribute('aria-checked') === 'false', 'Restore lists it again, still off');
    await pg.click(mf('s')); await pg.waitForTimeout(800);
    assert(!errs.length, 'no console errors ' + JSON.stringify(errs));
    console.log('ALL OK');
  } catch (e) { await shot('fail').catch(() => {}); console.error(e.message); process.exitCode = 1; }
  finally { await br.close(); F.close(); fs.rmSync(OUT, { recursive: true, force: true }); }
})();
