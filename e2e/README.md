# Browser checks for /next

These scripts drive the `/next` page in a real browser against a temporary fixture (a fake project, fake sessions, no real `claude`). They are a development aid, not part of the app: the app itself still needs no dependencies.

They need Playwright with Chromium (`npm i -D playwright` somewhere Node can find it; nothing is added to this repo).

- `sh e2e/all.sh` runs every script and prints one line each (`ALL OK` or the first failure).
- `node e2e/<name>-ui.js` runs one; screenshots go to `e2e/shots/` (git-ignored).
- `node e2e/eval.js` is the behaviour scorecard: real sessions and real usage (see the main README); `--dry` runs it with a scripted stand-in instead.
- `node e2e/fixture.js --serve` serves the fixture at http://127.0.0.1:8799/next to click through by hand (options such as `--fire`, `--work` seed more data; see the top of the file).

What they do not cover: anything that needs a real session (see "Not yet tried with real sessions" in the main README).
