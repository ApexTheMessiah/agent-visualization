#!/bin/sh
# every Playwright script, one line each
cd "$(dirname "$0")"
for f in zoom-ui.js skills-ui.js work-ui.js fire-ui.js loadout-ui.js kits-ui.js tpl-ui.js report-ui.js notify-ui.js replay-ui.js split-ui.js convo-ui.js safety-ui.js undo-ui.js market-ui.js health-ui.js workv2-ui.js onboard-ui.js reviewfix-ui.js start-ui.js perm-ui.js boss-ui.js chat-ui.js voice-ui.js demo-ui.js usage-ui.js scout-ui.js timeline-ui.js a11y-ui.js $EXTRA; do echo "$f: $(timeout 250 node $f 2>&1 | tail -1)"; done
echo "matrix-ui.js (COPY=1): $(COPY=1 timeout 250 node matrix-ui.js 2>&1 | tail -1)"
