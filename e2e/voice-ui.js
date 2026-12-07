// Playwright checks for dictation in the message box, in the first column and in Split's second: the microphone beside Send (neutral, pressed
// state, Listening with a dot), provisional words marked in the box, final words at the cursor (spacing, a capital after a full stop), never
// sent by itself, Esc and Alt+M, the / menu and Ctrl+Enter beside it, the language picker (remembered), errors in plain words, drafts, the
// shortcuts sheet and the palette, and no microphone at all where the browser has no speech recognition.
// Headless Chromium has no speech service: the SpeechRecognition constructor is a stub injected here (start, results, error, end). Real
// recognition is not exercised by this script.
const fs = require('fs'), path = require('path'), { start } = require('./fixture');
const SHOTS = path.join(__dirname, 'shots'); fs.mkdirSync(SHOTS, { recursive: true });
const assert = (c, m) => { if (!c) throw new Error('FAILED: ' + m); console.log('ok -', m); };
const STUB = () => {
  window.__sr = [];
  class FakeSR { constructor() { window.__sr.push(this); this.log = []; } start() { this.log.push('start'); } stop() { this.log.push('stop'); setTimeout(() => this.onend && this.onend({}), 30); } abort() { this.log.push('abort'); setTimeout(() => this.onend && this.onend({}), 0); } }
  window.SpeechRecognition = window.webkitSpeechRecognition = FakeSR;
  window.__hear = (list, idx = 0) => { const r = window.__sr.at(-1); r.onresult({ resultIndex: idx, results: list.map(([t, f]) => Object.assign([{ transcript: t, confidence: 0.9 }], { isFinal: !!f })) }); };
  window.__fail = k => { const r = window.__sr.at(-1); r.onerror({ error: k }); r.onend({}); };
};
(async () => {
  const F = await start({});
  const say = o => F.server.runner.say(F.KEY, o);
  say({ from: 'boss', to: 'you', text: 'Hello, what shall we build?', t: Date.now() - 60000 });
  say({ from: 'design', to: 'you', text: 'Design lead here.', t: Date.now() - 50000 });
  const { chromium } = require('playwright');
  const br = await chromium.launch(), ctx = await br.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }), pg = await ctx.newPage();
  await pg.addInitScript(STUB);
  const errs = []; pg.on('console', m => { if (m.type() === 'error') errs.push(m.text()); }); pg.on('pageerror', e => errs.push(String(e)));
  const shot = n => pg.screenshot({ path: path.join(SHOTS, 'voice-' + n + '.png') });
  const feed = async () => (await F.call('GET', '/api/feed?key=' + encodeURIComponent(F.KEY))).j.items;
  const hear = (l, i) => pg.evaluate(([l, i]) => window.__hear(l, i), [l, i || 0]);
  const rec = () => pg.evaluate(() => { const r = window.__sr.at(-1); return { n: window.__sr.length, log: r.log.join(','), lang: r.lang, cont: r.continuous, int: r.interimResults }; });
  const act = () => pg.evaluate(() => document.activeElement.id || document.activeElement.className);
  const draft = () => pg.evaluate(k => localStorage.getItem('board.draft.' + k + ':boss'), F.KEY);
  const val = (s = '#ttext') => pg.inputValue(s);
  try {
    await pg.goto(F.base + '/next'); await pg.evaluate(k => { localStorage.setItem('board.pane', 'none'); localStorage.setItem('board.project', k); }, F.KEY);
    await pg.reload(); await pg.waitForSelector('#tmsgs .fi', { timeout: 30000 }); await pg.waitForTimeout(1500);
    const mic = pg.locator('#tsay .mic'), live = pg.locator('#tsay .dlive'), lang = pg.locator('#tsay .dlang');
    // the control
    assert(await mic.isVisible() && await mic.getAttribute('aria-pressed') === 'false' && await mic.getAttribute('aria-label') === 'Dictate' && /never receives audio/.test(await mic.getAttribute('title')), 'a microphone with a name, not pressed; its tooltip says where the audio goes');
    const box = async l => l.evaluate(e => { const r = e.getBoundingClientRect(); return { x: r.x, r: r.right, y: r.y + r.height / 2, bg: getComputedStyle(e).backgroundColor }; });
    const bm = await box(mic), bs = await box(pg.locator('#tgo'));
    assert(bm.r <= bs.x && bs.x - bm.r < 24 && Math.abs(bm.y - bs.y) < 4 && bm.bg !== bs.bg, 'it sits beside Send, on its line, and is not the clay colour ' + bm.bg);
    assert(await lang.isVisible() && await lang.getAttribute('aria-label') === 'Dictation language' && JSON.stringify(await lang.locator('option').evaluateAll(l => l.map(o => o.value))) === '["","en-US","tr-TR","de-DE"]' && await lang.inputValue() === '', 'a language picker: the browser\'s, English, Turkish, German');
    await shot('idle');
    // start: pressed, Listening, the note once
    const n0 = (await feed()).length;
    await mic.click(); await pg.waitForTimeout(100);
    let r = await rec();
    assert(r.n === 1 && r.log === 'start' && r.cont === true && r.int === true && r.lang === await pg.evaluate(() => navigator.language), 'pressing it starts recognition in the browser\'s language, continuous, with interim results');
    assert(await mic.getAttribute('aria-pressed') === 'true' && await mic.getAttribute('aria-label') === 'Stop dictating' && /^Listening…/.test(await live.textContent()) && await live.getAttribute('role') === 'status' && await live.locator('.ddot').isVisible(), 'pressed, with a visible Listening… status and a dot');
    assert(await live.locator('.ddot').evaluate(e => getComputedStyle(e).animationName) === 'dpulse', 'the dot pulses');
    assert(await pg.locator('#tsay .dnote').isVisible() && /browser's speech service turns speech into text\. The board never receives audio\./.test(await pg.locator('#tsay .dnote').textContent()), 'the first time it says where the audio goes');
    // interim: in the box, marked, not a draft
    await hear([['hello wor', 0]]);
    assert(await val() === 'Hello wor' && await pg.locator('#tsay .dpv').textContent() === 'Hello wor' && await pg.locator('#tsay .dmir').isVisible(), 'words still being heard show in the box, marked as provisional');
    const g = await pg.evaluate(() => { const m = document.querySelector('#tsay .dmir').getBoundingClientRect(), t = $('ttext').getBoundingClientRect(), p = document.querySelector('#tsay .dpv'); return { dx: Math.abs(m.x - t.x), dy: Math.abs(m.y - t.y), dw: Math.abs(m.width - $('ttext').clientWidth), bg: getComputedStyle(p).backgroundColor, bb: getComputedStyle(p).borderBottomStyle }; });
    assert(g.dx < 1 && g.dy < 1 && g.dw < 1 && g.bg !== 'rgba(0, 0, 0, 0)' && g.bb === 'dotted', 'the mark lies exactly under the box\'s text: a tint and a dotted line');
    assert(await draft() === null, 'provisional words are not kept as a draft');
    await shot('interim');
    await hear([['hello world', 1]]); await pg.waitForTimeout(600);
    assert(await val() === 'Hello world' && await pg.locator('#tsay .dmir').isHidden() && await draft() === 'Hello world' && (await feed()).length === n0, 'final words replace them, are kept as the draft, and nothing is sent');
    await hear([['hello world', 1], [' this is next.', 1], [' and mo', 0]], 1);
    assert(await val() === 'Hello world this is next. And mo' && await pg.locator('#tsay .dpv').textContent() === ' And mo' && await draft() === 'Hello world this is next.', 'the next result: a space between, a capital after the full stop, the rest provisional');
    await hear([['hello world', 1], [' this is next.', 1], [' and more', 1]], 2);
    assert(await val() === 'Hello world this is next. And more', 'and final');
    // at the cursor
    await pg.evaluate(() => { $('ttext').focus(); $('ttext').setSelectionRange(11, 11); }); await hear([['big', 1]]);
    assert(await val() === 'Hello world big this is next. And more' && await pg.evaluate(() => $('ttext').selectionStart) === 15, 'final words go in at the cursor, which ends up after them');
    // typing while provisional words show
    await hear([['wide', 0]]); await pg.keyboard.type('!'); assert(await pg.locator('#tsay .dmir').isHidden(), 'typing into the box takes the mark away: what shows is Yours');
    const v1 = await val(); await hear([['later', 1]]); assert(v1 === 'Hello world big! wide this is next. And more' && await val() === 'Hello world big! Later wide this is next. And more', 'and later words do not eat what You typed ' + JSON.stringify(await val()));
    // a starter chip while provisional words show
    await pg.fill('#ttext', ''); await hear([['maybe', 0]]); const chip = pg.locator('#tchips button').first(), ct = await chip.textContent(); await chip.click(); await hear([['yes', 1]]);
    assert((await val()).startsWith('Maybe') && (await val()).includes(ct) && /[Yy]es/.test(await val()), 'a starter prompt put in the box meanwhile is not garbled ' + JSON.stringify(await val()));
    // Esc stops; the last words still arrive
    await pg.fill('#ttext', 'Start'); await pg.focus('#ttext'); await pg.keyboard.press('End'); await hear([['the en', 0]]); await pg.keyboard.press('Escape');
    assert((await rec()).log === 'start,stop' && await mic.getAttribute('aria-pressed') === 'false' && await live.textContent() === '' && await pg.locator('#tsay .hint').first().isVisible() && await act() === 'ttext', 'Escape stops listening; the hint is back; focus stays in the box');
    await hear([['the end', 1]]); await pg.waitForTimeout(200); assert(await val() === 'Start the end' && await pg.evaluate(() => DI === null), 'the words heard last still arrive, then it is over');
    await hear([['ghost', 1]]).catch(() => {}); assert(await val() === 'Start the end', 'nothing lands after that');
    // Alt+M, the note only once, the / menu and Esc
    await pg.fill('#ttext', ''); await pg.focus('#ttext'); await pg.keyboard.press('Alt+m'); await pg.waitForTimeout(100);
    assert((await rec()).n === 2 && await mic.getAttribute('aria-pressed') === 'true' && await pg.locator('#tsay .dnote').isHidden(), 'Alt+M in the box starts it; the note is not repeated');
    await pg.keyboard.type('/'); assert(await pg.locator('#tslash').isVisible(), 'the / menu opens while listening');
    await pg.keyboard.press('Escape'); assert(await pg.locator('#tslash').isHidden() && await mic.getAttribute('aria-pressed') === 'true', 'Escape closes the menu first and listening goes on');
    await pg.keyboard.press('Escape'); assert(await mic.getAttribute('aria-pressed') === 'false', 'Escape again stops listening');
    await pg.waitForTimeout(100); await pg.fill('#ttext', ''); await pg.keyboard.press('Alt+m'); await pg.keyboard.press('Alt+m'); assert((await rec()).log === 'start,stop', 'Alt+M again stops it'); await pg.waitForTimeout(100);
    await pg.locator('#searchb').focus(); await pg.keyboard.press('Alt+m'); await pg.waitForTimeout(100); assert(await mic.getAttribute('aria-pressed') === 'true' && await act() === 'ttext', 'Alt+M from elsewhere on the page starts it in the first chat and puts the focus in its box');
    // Ctrl+Enter beside it: sends what shows, stops, nothing lands later
    await hear([['please start', 0]]); const nb = (await feed()).length; await pg.keyboard.press('Control+Enter'); await pg.waitForTimeout(2500);
    const f2 = await feed(); assert(f2.length > nb && f2.some(i => i.from === 'you' && i.text === 'Please start') && await val() === '' && (await rec()).log === 'start,abort' && await mic.getAttribute('aria-pressed') === 'false' && await draft() === null, 'Ctrl+Enter sends the box as it shows and ends the dictation; the box and draft are empty');
    // the keyboard: the button itself
    await mic.focus(); await pg.keyboard.press('Space'); assert(await mic.getAttribute('aria-pressed') === 'true', 'Space on the microphone starts it'); await pg.keyboard.press('Escape'); assert(await mic.getAttribute('aria-pressed') === 'false' && await act() === 'b-ghost sm mic', 'Escape on it stops it, focus stays'); await pg.waitForTimeout(100);
    // errors, in plain words
    for (const [k, re] of [['not-allowed', /microphone is blocked.*Cookies and site permissions.*Microphone/], ['audio-capture', /No microphone found/], ['network', /No network: the browser's speech service is online/], ['no-speech', /Heard nothing/]]) {
      await mic.click(); await pg.evaluate(k => window.__fail(k), k);
      assert(re.test(await pg.textContent('#terr')) && await mic.getAttribute('aria-pressed') === 'false' && await live.textContent() === '', k + ': ' + await pg.textContent('#terr'));
    }
    await shot('error');
    await mic.click(); assert(await pg.textContent('#terr') === '', 'the next start clears the error'); await pg.keyboard.press('Escape'); await pg.waitForTimeout(100);
    // the language: picked, remembered, used (a Turkish capital)
    await lang.selectOption('tr-TR'); await pg.reload(); await pg.waitForSelector('#tmsgs .fi'); await pg.waitForTimeout(1200);
    assert(await lang.inputValue() === 'tr-TR', 'the language is remembered over a reload');
    await pg.fill('#ttext', 'Tamam.'); await mic.click(); await hear([['iyi', 1]]);
    assert((await rec()).lang === 'tr-TR' && await val() === 'Tamam. İyi', 'recognition runs in it, and a capital is that language\'s');
    await lang.selectOption('de-DE'); await pg.waitForTimeout(100); r = await rec(); assert(r.lang === 'de-DE' && r.log === 'start' && await mic.getAttribute('aria-pressed') === 'true', 'changing it while listening goes on in the new language');
    // Split: the second column has its own, one listens at a time
    await pg.locator('#splitb').click(); await pg.waitForTimeout(150); await pg.keyboard.press('Enter'); await pg.waitForSelector('.talk2'); await pg.waitForTimeout(1200);
    const C2 = pg.locator('.talk2'), mic2 = C2.locator('.mic');
    assert(await mic2.isVisible() && await C2.locator('.dlang').inputValue() === 'de-DE', 'the second chat has its own microphone, the same language');
    await mic2.click(); await pg.waitForTimeout(100);
    assert(await mic.getAttribute('aria-pressed') === 'false' && await mic2.getAttribute('aria-pressed') === 'true' && /^Listening…/.test(await C2.locator('.dlive').textContent()) && await live.textContent() === '', 'starting it there stops the first: one listens at a time');
    await hear([['für die zweite', 0]]); await shot('split');
    await hear([['für die zweite spalte', 1]]);
    assert(await val('#ttext2') === 'Für die zweite spalte' && await val() === 'Tamam. İyi', 'its words go into the second box only');
    await pg.focus('#ttext2'); await pg.keyboard.press('Alt+m'); assert(await mic2.getAttribute('aria-pressed') === 'false', 'Alt+M in the second box is the second microphone'); await pg.waitForTimeout(100);
    await mic2.click(); await pg.locator('[data-f="split:x"]').click(); await pg.waitForTimeout(300); assert((await rec()).log === 'start,abort' && await pg.evaluate(() => DI === null), 'closing Split ends its dictation');
    // the shortcuts sheet and the palette
    await pg.locator('#keysb').click(); assert(await pg.locator('#keysl .kr', { hasText: 'Dictate into the message box' }).locator('kbd').allTextContents().then(k => k.join(' ') === 'Alt M'), 'Alt+M is on the shortcuts sheet'); await pg.keyboard.press('Escape');
    await pg.fill('#ttext', ''); await pg.keyboard.press('Control+k'); await pg.keyboard.type('dictate'); await pg.waitForTimeout(300); await pg.keyboard.press('Enter'); await pg.waitForTimeout(200);
    assert(await mic.getAttribute('aria-pressed') === 'true' && await act() === 'ttext', 'the palette\'s Dictate a message starts it');
    // looks
    await hear([['das ist ein vorläufiger satz', 0]]); await shot('listen-light');
    await pg.evaluate(() => $('themeb').click()); await pg.waitForTimeout(300); await shot('listen-dark');
    await pg.setViewportSize({ width: 980, height: 900 }); await pg.waitForTimeout(400); await shot('980-dark');
    await pg.evaluate(() => $('themeb').click()); await pg.waitForTimeout(300); await shot('980-light');
    await pg.emulateMedia({ reducedMotion: 'reduce' }); assert(await live.locator('.ddot').evaluate(e => getComputedStyle(e).animationName) === 'none', 'reduced motion: the dot does not pulse');
    await pg.keyboard.press('Escape');
    assert(!errs.length, 'no console errors ' + errs.join('\n'));
    // a browser without speech recognition: no microphone at all
    const ctx2 = await br.newContext({ viewport: { width: 1440, height: 900 } }), p2 = await ctx2.newPage(); const e2 = []; p2.on('pageerror', e => e2.push(String(e)));
    await p2.addInitScript(() => { delete window.SpeechRecognition; delete window.webkitSpeechRecognition; Object.defineProperty(window, 'webkitSpeechRecognition', { value: undefined }); });
    await p2.goto(F.base + '/next'); await p2.evaluate(k => { localStorage.setItem('board.pane', 'none'); localStorage.setItem('board.project', k); }, F.KEY); await p2.reload(); await p2.waitForSelector('#tmsgs .fi'); await p2.waitForTimeout(1000);
    assert(await p2.locator('.mic').count() === 0 && await p2.locator('.dlang').count() === 0 && await p2.locator('#tgo').isVisible(), 'no speech recognition: no microphone and no picker, the box as before');
    await p2.focus('#ttext'); await p2.keyboard.press('Alt+m'); await p2.fill('#ttext', 'typed'); assert(await p2.inputValue('#ttext') === 'typed' && !e2.length, 'and Alt+M does nothing there, without an error ' + e2.join());
    await p2.screenshot({ path: path.join(SHOTS, 'voice-none.png') }); await ctx2.close();
    console.log('ALL OK');
  } catch (e) { console.error(e, errs); process.exitCode = 1; await shot('fail'); }
  await br.close(); F.close(); setTimeout(() => process.exit(), 100);
})();
