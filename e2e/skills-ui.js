// Fixture + Playwright check for the /next skill chips and staged skill assignment.
// Run: node skills-ui.js            (runs the checks, screenshots into ./shots)
//      node skills-ui.js --serve    (just serves the fixture on :8799 for manual poking)
// Fixture: temp DATA_DIR, fake desk session -> project dir "Demo" with boss, a lead (design) and two agents written through the real
// preview/write API; personal skills dir + project .claude/skills so the Library has rows; fake spawn (no claude CLI is run).
const REPO = require('path').resolve(__dirname, '..');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'skui-')); process.env.DATA_DIR = tmp;
const { makeServer } = require(REPO + '/server/board'), { proj } = require(REPO + '/server/projects');
const SHOTS = path.join(__dirname, 'shots'); fs.mkdirSync(SHOTS, { recursive: true });
const put = (f, o) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, typeof o == 'string' ? o : JSON.stringify(o)); };
const P = { desk: path.join(tmp, 'desk'), config: path.join(tmp, 'config.json') }, file = path.join(tmp, 'board.json'), root = path.join(tmp, 'projects');
fs.mkdirSync(root); put(P.config, { lastKnownAccountUuid: 'acct' });
const DIR = path.join(tmp, 'Demo'); fs.mkdirSync(DIR);
put(path.join(P.desk, 'acct', 'ws', 'local_d.json'), { sessionId: 'local_d', folderPlace: 'x', cwd: DIR });
const KEY = proj(DIR);
const skill = (d, n, desc) => put(path.join(d, n, 'SKILL.md'), `---\nname: ${n}\ndescription: ${desc}\n---\n\n# ${n}\n\nBody of ${n}.\n`);
const SKD = path.join(tmp, 'skills');
skill(SKD, 'grilling', 'Interview the user with numbered questions. Each has a recommended answer.');
skill(SKD, 'verification-before-completion', 'Run the checks before saying it is done.');
skill(SKD, 'frontend-design', 'Make pages that look designed. Type, colour and spacing.');
skill(path.join(DIR, '.claude', 'skills'), 'house-style', 'Write in the house style of this project.');
skill(path.join(DIR, '.claude', 'skills'), 'api-contracts', 'Keep the API contracts in sync with the server.');
const spawn = (cli, args, o) => { const { EventEmitter } = require('events'), { PassThrough } = require('stream'); const p = new EventEmitter(); Object.assign(p, { args, o, stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough(), kill: () => setImmediate(() => p.emit('exit', null)) }); return p; };
const server = makeServer({ P, file, root, web: path.join(REPO, 'web'), spawn, skills: { skills: SKD, plugins: path.join(tmp, 'plugins.json') } });
const PORT = process.argv.includes('--serve') ? 8799 : 0;
let base;
const call = (method, url, body) => new Promise((res, rej) => {
  const data = body && JSON.stringify(body), u = new URL(base + url);
  const rq = http.request({ host: u.hostname, port: u.port, method, path: u.pathname + u.search, headers: { host: u.host, ...(data && { 'content-type': 'application/json' }) } }, r => { let t = ''; r.on('data', c => t += c); r.on('end', () => res({ code: r.statusCode, j: JSON.parse(t || '{}') })); });
  rq.on('error', rej); rq.end(data);
});
const agentFile = id => path.join(DIR, '.claude', 'agents', id + '.md');
async function setup() {
  const board = { cards: { you: 'you', boss: 'boss', design: 'lead', 'design-icons': 'agent', 'design-copy': 'agent' }, parent: { boss: 'you', design: 'boss', 'design-icons': 'design', 'design-copy': 'design' }, pos: {} };
  const g = await call('GET', '/api/board?key=' + encodeURIComponent(KEY));
  const s = await call('POST', '/api/board', { key: KEY, board, base: JSON.stringify(g.j.board) }); if (s.code !== 200) throw new Error('board ' + JSON.stringify(s.j));
  const F = {
    boss: { description: 'The Boss: plans and hires.', model: 'opus', tools: ['Read', 'Grep'], skills: ['grilling', 'verification-before-completion', 'house-style'], instructions: 'Lead the project.' },
    design: { description: 'Design lead.', model: 'opus', tools: ['Read'], skills: ['frontend-design'], instructions: 'Lead design.' },
    'design-icons': { description: 'Draws icons.', model: 'sonnet', tools: ['Read', 'Write'], skills: [], instructions: 'Draw icons.' },
    'design-copy': { description: 'Writes copy.', model: 'sonnet', tools: ['Read', 'Write'], skills: ['house-style'], instructions: 'Write copy.' } };
  for (const [id, fields] of Object.entries(F)) {
    const p = await call('POST', '/api/agent/preview', { key: KEY, id, fields }); if (p.code !== 200) throw new Error(id + ' preview ' + JSON.stringify(p.j));
    const w = await call('POST', '/api/agent/write', { key: KEY, id, fields, hash: p.j.hash, after: p.j.after }); if (w.code !== 200) throw new Error(id + ' write ' + JSON.stringify(w.j));
  }
}
const assert = (c, m) => { if (!c) throw new Error('FAILED: ' + m); console.log('ok -', m); };
async function run() {
  const { chromium } = require('playwright');
  const br = await chromium.launch(), ctx = await br.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }), pg = await ctx.newPage();
  const errs = []; pg.on('console', m => { if (m.type() === 'error' && !/status of 409/.test(m.text())) errs.push(m.text()); }); // the 409 is the deliberately failed write pg.on('pageerror', e => errs.push(String(e)));
  pg.on('dialog', d => d.accept());
  const shot = n => pg.screenshot({ path: path.join(SHOTS, n + '.png') });
  await pg.goto(base + '/next'); await pg.evaluate(() => { localStorage.setItem('board.skhand', '1'); localStorage.setItem('board.pane', 'board'); localStorage.setItem('board.paneW', '900'); }); await pg.reload();
  await pg.waitForSelector('.cp .cardb'); await pg.waitForTimeout(600);
  await shot('01-board');
  if (process.env.ONLY_SHOT) { console.log(await pg.evaluate(() => [...document.querySelectorAll('.cp')].map(c => [c.querySelector('.cardb').dataset.f, c.style.top, c.offsetHeight, c.querySelector('.cardb').offsetHeight]))); await br.close(); return; }
  // FEATURE 1: chips on cards (first two, +n), full list in title and for screen readers
  const boss = pg.locator('.cardb[data-f="c:boss"]');
  assert(await boss.locator('.cks').count() === 1, 'boss card has a chip row');
  const vis = await boss.locator('.cks .ck').allTextContents();
  assert(['grilling|verification-before-completion|+1', 'grilling|+2'].includes(vis.join('|')), 'boss chips are the first (two, the second only if it fits) then +n: ' + vis.join('|'));
  assert((await pg.locator('.cardb[data-f="c:design-copy"] .cks .ck').allTextContents()).join('|') === 'house-style', 'design-copy shows its one skill');
  assert(/house-style/.test(await boss.getAttribute('title')), 'boss card title lists every skill');
  assert(/Skills: grilling, verification-before-completion, house-style/.test(await boss.locator('.sr').textContent()), 'screen reader text lists every skill');
  assert(await pg.locator('.cardb[data-f="c:design-icons"] .cks').count() === 0, 'a card without skills has no chip row');
  // card profile: all chips
  await boss.click(); await pg.waitForTimeout(300);
  const prof = await pg.locator('#sel .sks .sk').allTextContents();
  assert(prof.length === 3, 'profile shows all three skills: ' + prof.join('|'));
  await shot('02-profile');
  await pg.click('#pt-team'); await pg.waitForTimeout(200);
  assert(await pg.locator('#tcard .sks .sk').count() === 3, 'the card header in the Team pane shows all skills too');
  await shot('02b-team-pane'); await pg.click('#pt-board'); await pg.waitForTimeout(200);
  if (process.env.F1) { assert(!errs.length, 'no console errors ' + errs.join('\n')); await br.close(); return; }
  // FEATURE 2: open the Library; drag a skill onto a team row in the sidebar
  await pg.click('#libb'); await pg.waitForSelector('.lr'); await pg.waitForTimeout(300);
  await shot('03-library');
  const row = pg.locator('.lr', { has: pg.locator('b', { hasText: /^api-contracts$/ }) });
  await row.dragTo(pg.locator('.row[data-f="r:design-icons"]'));
  await pg.waitForTimeout(300);
  assert(/1 staged skill change/.test(await pg.locator('#stg').textContent()), 'drag onto a sidebar row stages one change');
  // refusal: drag a skill the card already has
  const rowH = pg.locator('.lr', { has: pg.locator('b', { hasText: /^house-style$/ }) });
  await rowH.dragTo(pg.locator('.row[data-f="r:design-copy"]')); await pg.waitForTimeout(200);
  assert(/already has/.test(await pg.locator('#stgm').textContent()), 'dropping a skill the card has says why: ' + await pg.locator('#stgm').textContent());
  await shot('04-staged-drag');
  // Give to menu by keyboard: personal skill frontend-design to design-copy (an agent: the Load my setup caveat shows)
  const gb = pg.locator('.lr', { has: pg.locator('b', { hasText: /^frontend-design$/ }) }).locator('button.give');
  await gb.focus(); await pg.keyboard.press('Enter'); await pg.waitForTimeout(150);
  assert(await pg.locator('[role=menu]').count() === 1, 'Give to opens a menu');
  const foc = await pg.evaluate(() => document.activeElement.getAttribute('role'));
  assert(foc === 'menuitem', 'focus moves into the menu');
  let label = ''; for (let i = 0; i < 8 && !/design-copy/.test(label); i++) { await pg.keyboard.press('ArrowDown'); label = await pg.evaluate(() => document.activeElement.textContent); }
  assert(/design-copy/.test(label), 'arrow keys reach design-copy');
  await shot('05-menu');
  await pg.keyboard.press('Enter'); await pg.waitForTimeout(200);
  assert(/2 staged skill changes/.test(await pg.locator('#stg').textContent()), 'menu pick stages a second change');
  assert(/Load my setup/.test(await pg.locator('#stgm').textContent()), 'personal skill on an agent shows the Load my setup caveat');
  assert(await pg.evaluate(() => document.activeElement.classList.contains('give')), 'focus returns to the Give to button');
  // Escape closes the menu
  await gb.focus(); await pg.keyboard.press('Enter'); await pg.keyboard.press('Escape'); await pg.waitForTimeout(100);
  assert(await pg.locator('[role=menu]').count() === 0, 'Escape closes the menu');
  // back to the board: pending chips; remove a chip on the boss profile
  await pg.click('#pt-board'); await pg.waitForTimeout(300);
  assert(await pg.locator('.cardb[data-f="c:design-icons"] .ck.pend').count() === 1, 'pending chip on design-icons');
  await pg.locator('.cardb[data-f="c:boss"]').click(); await pg.waitForTimeout(200);
  await pg.locator('#sel button[aria-label="Remove skill grilling"]').click(); await pg.waitForTimeout(200);
  assert(await pg.locator('.cardb[data-f="c:boss"] .ck.gone').count() === 1, 'staged removal is struck through on the boss card');
  assert(/3 staged skill changes/.test(await pg.locator('#stg').textContent()), 'three staged changes');
  await shot('06-board-staged');
  // drag a skill onto a board card: open the Library, drag over the Board tab (it opens the Board), drop on the design lead
  await pg.click('#libb'); await pg.waitForSelector('.lr');
  const rowV = pg.locator('.lr', { has: pg.locator('b', { hasText: /^verification-before-completion$/ }) });
  await rowV.hover(); await pg.mouse.down();
  const tb = await pg.locator('#pt-board').boundingBox(); await pg.mouse.move(tb.x + 10, tb.y + 10, { steps: 5 }); await pg.waitForTimeout(900);
  await pg.mouse.move(tb.x + 12, tb.y + 12, { steps: 2 });
  const lb = await pg.locator('.cardb[data-f="c:design"]').boundingBox(); assert(lb, 'board opened while dragging over its tab');
  await pg.mouse.move(lb.x + lb.width / 2, lb.y + lb.height / 2, { steps: 8 }); await pg.waitForTimeout(100);
  await pg.mouse.move(lb.x + lb.width / 2 + 3, lb.y + lb.height / 2 + 2, { steps: 2 });
  assert(await pg.locator('.cardb.dok[data-f="c:design"]').count() === 1, 'the board card is outlined as a drop target');
  assert(/Drop to give verification-before-completion to Design lead/.test(await pg.locator('#stgm').textContent()), 'the staged line says what a drop does');
  await shot('07-drop-target');
  await pg.mouse.up(); await pg.waitForTimeout(300);
  assert(/4 staged skill changes/.test(await pg.locator('#stg').textContent()), 'drop on a board card stages a fourth change');
  // refusal on You: drag onto the You card shows a red target and the reason
  await pg.click('#libb'); await pg.waitForSelector('.lr');
  await rowV.hover(); await pg.mouse.down(); await pg.mouse.move(tb.x + 10, tb.y + 10, { steps: 5 }); await pg.waitForTimeout(700); await pg.mouse.move(tb.x + 12, tb.y + 12, { steps: 2 });
  const yb = await pg.locator('.cardb[data-f="c:you"]').boundingBox(); await pg.mouse.move(yb.x + 20, yb.y + 10, { steps: 6 }); await pg.mouse.move(yb.x + 22, yb.y + 11, { steps: 2 });
  assert(await pg.locator('.cardb.dno[data-f="c:you"]').count() === 1, 'You is outlined as refusing');
  await shot('07b-refuse-you');
  await pg.mouse.up(); await pg.waitForTimeout(200);
  assert(/You hold no skills/.test(await pg.locator('#stgm').textContent()) && /4 staged/.test(await pg.locator('#stgn').textContent()), 'drop on You is refused with a reason');
  await pg.click('#libb'); await pg.waitForSelector('.lr');
  // review: one dialog, one diff per touched file
  await pg.click('#stgrev'); await pg.waitForSelector('#pdlg[open]'); await pg.waitForTimeout(300);
  const heads = await pg.locator('#pdlist .pf summary').allTextContents();
  assert(heads.length === 4, 'one diff per touched file: ' + heads.join(' | '));
  await shot('08-review');
  await pg.click('#pdgo'); await pg.waitForTimeout(800);
  const t = id => fs.readFileSync(agentFile(id), 'utf8');
  assert(/^skills: api-contracts$/m.test(t('design-icons')), 'design-icons.md now has api-contracts');
  assert(/^skills: house-style, frontend-design$/m.test(t('design-copy')), 'design-copy.md has frontend-design');
  assert(/^skills: verification-before-completion, house-style$/m.test(t('boss')), 'boss.md lost grilling');
  assert(/^skills: frontend-design, verification-before-completion$/m.test(t('design')), 'design.md got verification-before-completion');
  assert(await pg.locator('#stg').isHidden(), 'nothing staged after the write');
  assert(/used by: boss, design$/.test(await pg.locator('.lr', { has: pg.locator('b', { hasText: /^verification-before-completion$/ }) }).locator('.lm').textContent()), 'the Library used-by line follows the write');
  await shot('09-written');
  // a failed write: stage on two cards, change one file on disk after the review, Write: the other is written, the changed one stays staged
  await pg.locator('.lr', { has: pg.locator('b', { hasText: /^grilling$/ }) }).dragTo(pg.locator('.row[data-f="r:design-copy"]')); await pg.waitForTimeout(150);
  await pg.locator('.lr', { has: pg.locator('b', { hasText: /^grilling$/ }) }).dragTo(pg.locator('.row[data-f="r:design"]')); await pg.waitForTimeout(150);
  await pg.click('#stgrev'); await pg.waitForSelector('#pdlg[open]'); await pg.waitForTimeout(200);
  fs.appendFileSync(agentFile('design'), '\nhand edit\n');
  await pg.click('#pdgo'); await pg.waitForTimeout(800);
  const pe = await pg.locator('#pderr').textContent();
  assert(/Wrote design-copy\.md/.test(pe) && /still staged: design\.md/.test(pe), 'a failed write says which file was written and which stays staged: ' + pe);
  assert(/1 staged skill change · Design lead/.test(await pg.locator('#stgn').textContent()), 'the failed file stays staged');
  await shot('10-partial'); await pg.click('#pdback');
  fs.writeFileSync(agentFile('design'), fs.readFileSync(agentFile('design'), 'utf8').replace('\nhand edit\n', ''));
  await pg.click('#stgdis'); await pg.waitForTimeout(200);
  // a dirty Setup draft refuses staging for that card
  await pg.locator('.row[data-f="r:design-icons"]').click(); await pg.click('#pt-setup'); await pg.waitForTimeout(200);
  await pg.fill('#tsd', 'Draws icons, edited.'); await pg.click('#libb'); await pg.waitForSelector('.lr');
  await pg.locator('.lr', { has: pg.locator('b', { hasText: /^house-style$/ }) }).dragTo(pg.locator('.row[data-f="r:design-icons"]')); await pg.waitForTimeout(150);
  assert(/Setup for design-icons has changes you have not written/.test(await pg.locator('#stgm').textContent()), 'a dirty Setup draft refuses: ' + await pg.locator('#stgm').textContent());
  await pg.click('#pt-setup'); await pg.click('#tsdis'); await pg.click('#libb'); await pg.waitForSelector('.lr');
  // discard
  await pg.locator('.lr', { has: pg.locator('b', { hasText: /^grilling$/ }) }).dragTo(pg.locator('.row[data-f="r:design-icons"]')); await pg.waitForTimeout(200);
  assert(/1 staged/.test(await pg.locator('#stg').textContent()), 'staged again');
  await pg.click('#stgdis'); await pg.waitForTimeout(200);
  assert(await pg.locator('#stg').isHidden(), 'Discard clears the staged changes');
  assert(!/grilling/.test(t('design-icons')), 'discard wrote nothing');
  // narrow window: the staged line and the menu still fit
  await pg.setViewportSize({ width: 980, height: 720 }); await pg.waitForTimeout(300);
  await pg.locator('.lr', { has: pg.locator('b', { hasText: /^grilling$/ }) }).locator('button.give').click(); await pg.locator('#gm [role=menuitem]', { hasText: 'design-icons' }).click(); await pg.waitForTimeout(200);
  await pg.locator('.lr', { has: pg.locator('b', { hasText: /^api-contracts$/ }) }).locator('button.give').click(); await pg.waitForTimeout(150);
  await shot('11-narrow'); await pg.keyboard.press('Escape');
  const ow = await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth); assert(ow, 'no horizontal scroll at 980px');
  assert(!errs.length, 'no console errors ' + errs.join('\n'));
  await br.close();
}
server.listen(PORT, '127.0.0.1', async () => {
  base = `http://127.0.0.1:${server.address().port}`;
  try { await setup(); if (PORT) { console.log('serving', base + '/next', 'data', tmp); return; } await run(); console.log('ALL OK'); }
  catch (e) { console.error(e); process.exitCode = 1; }
  if (!PORT) { server.close(); fs.rmSync(tmp, { recursive: true, force: true }); setTimeout(() => process.exit(), 100); }
});
