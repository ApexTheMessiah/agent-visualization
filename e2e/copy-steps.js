// Copy skills from / Compare with, run from matrix-ui.js with COPY=1 (after its own review has written)
const fs = require('fs');
module.exports = async (pg, F, { assert, shot, cell }) => {
  // the row menu by keyboard
  await pg.locator('[data-f="skm:qa-a1"]').focus(); await pg.keyboard.press('Enter'); await pg.waitForTimeout(100);
  assert(await pg.evaluate(() => document.activeElement.getAttribute('role')) === 'menuitem', 'the row menu opens with focus inside');
  assert(await pg.locator('[data-f="skm:qa-a1"]').getAttribute('aria-expanded') === 'true', 'its button is expanded');
  await shot('rowmenu');
  await pg.keyboard.press('Escape'); assert(await pg.evaluate(() => document.activeElement.dataset.f) === 'skm:qa-a1' && await pg.locator('.skg .gm').count() === 0, 'Escape closes it, focus back on its button');
  await pg.keyboard.press('Enter'); await pg.keyboard.press('Enter'); await pg.waitForSelector('#lodlg[open]');
  assert(/Copy skills to qa-a1/.test(await pg.locator('#lotitle').textContent()), 'Copy skills from… opens the dialog');
  await pg.locator('#losel').selectOption('qa'); await pg.waitForTimeout(100);
  assert(/Qa lead has 2 skills that qa-a1 lacks: skill-00-review, skill-03-perf/.test(await pg.locator('#lobody').textContent()), 'it says what qa-a1 lacks: ' + await pg.locator('#lobody').textContent());
  await shot('copy');
  await pg.getByRole('button', { name: /^Match exactly: add 2, remove 1$/ }).click(); await pg.waitForTimeout(200);
  assert(!(await pg.locator('#lodlg').getAttribute('open') !== null), 'the dialog closes');
  assert(await pg.evaluate(() => document.activeElement.dataset.f) === 'skm:qa-a1', 'focus returns to the row menu button');
  assert(await cell('qa-a1', 'skill-00-review').getAttribute('data-s') === 'pend' && await cell('qa-a1', 'skill-07-docs').getAttribute('data-s') === 'gone', 'copy staged two adds and one removal in the matrix');
  // Compare from the card profile: design-icons (no skills) with design-copy
  await pg.evaluate(() => { openTalk('design-icons', false); setPane('board'); }); await pg.waitForTimeout(400);
  await pg.locator('#sel [data-f="lo:cmp"]').click(); await pg.waitForSelector('#lodlg[open]');
  await pg.locator('#losel').selectOption('design-copy'); await pg.waitForTimeout(100);
  const cols = await pg.locator('.lol section h3').allTextContents();
  assert(cols.join('|') === 'Only design-icons · 0|Both · 0|Only design-copy · 2', 'three columns: ' + cols.join('|'));
  await shot('compare');
  await pg.getByRole('button', { name: 'Take house-style for design-icons' }).click(); await pg.waitForTimeout(200);
  assert(/Both · 1/.test(await pg.locator('.lol').textContent()) && /staged/.test(await pg.locator('.lol section').nth(1).textContent()), 'Take stages it and it moves to Both, marked staged');
  assert(await pg.evaluate(() => document.getElementById('lodlg').contains(document.activeElement)), 'focus stays in the dialog');
  await pg.click('#lodone');
  assert(/3 staged skill changes|4 staged skill changes/.test(await pg.locator('#stgn').textContent()), 'the staged bar counts them: ' + await pg.locator('#stgn').textContent());
  await pg.click('#stgrev'); await pg.waitForSelector('#pdlg[open]'); await pg.click('#pdgo'); await pg.waitForTimeout(1000);
  const a1 = fs.readFileSync(F.agentFile('qa-a1'), 'utf8'), di = fs.readFileSync(F.agentFile('design-icons'), 'utf8');
  assert(/^skills: skill-00-review, skill-03-perf$/m.test(a1), 'qa-a1.md now matches the Qa lead exactly');
  assert(/^skills: house-style$/m.test(di), 'design-icons.md took house-style');
  await pg.setViewportSize({ width: 980, height: 900 }); await pg.locator('#sel [data-f="lo:cmp"]').click(); await pg.waitForSelector('#lodlg[open]'); await pg.locator('#losel').selectOption('boss'); await shot('compare-980'); await pg.click('#lodone');
  await pg.setViewportSize({ width: 1440, height: 900 }); await pg.evaluate(() => setPane('skills')); await pg.waitForTimeout(300);
};
