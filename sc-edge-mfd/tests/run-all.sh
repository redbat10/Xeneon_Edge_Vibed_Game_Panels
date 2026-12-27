#!/usr/bin/env bash
# Runs every automated SC panel test and prints one result line each. Starts its OWN fresh mock bridge on 29440
# (a mock that was already running keeps old code in memory, so a test could pass against code that no longer
# exists) and stops it at the end. deck-relay-test needs a panel page open on 29440: pass --relay after opening
# http://127.0.0.1:29440/?win=1 in a browser (the run then keeps that page's bridge; deck-auto-test is run first).
cd "$(dirname "$0")/.." || exit 1
NODE="${NODE:-node}"   # set NODE=<path to node.exe> if node is not on PATH
fails=0
RELAY=0; [ "$1" = "--relay" ] && RELAY=1
powershell -NoProfile -ExecutionPolicy Bypass -File tests/stop-bridge.ps1 -Mock > /dev/null 2>&1
"$NODE" bridge.js --mock --port 29440 --cdp-port 29441 < /dev/null > /dev/null 2>&1 &
for i in $(seq 1 40); do curl -s -m 1 -o /dev/null http://127.0.0.1:29440/api/state && break; sleep 0.5; done
echo "fresh mock bridge started" 
run() { local name=$1; shift; local out; out=$("$NODE" "$@" 2>&1); local code=$?; local last; last=$(printf '%s\n' "$out" | grep -v '^\s*$' | tail -1)
  if [ $code -ne 0 ] || printf '%s' "$out" | grep -q '^FAIL'; then fails=$((fails+1)); echo "FAIL $name: $last"; printf '%s\n' "$out" | grep '^FAIL' | head -5; else echo "ok   $name: $last"; fi; }
for f in geo.js pins.js guide.js route.js eye.js bridge.js keys.js net.js places.js parts.js p4k.js deck.js deck-relay.js flags.js custom.js layout.js stash.js gamelog.js ocr-parse.js mining.js streamdeck/com.redbat10.scpanel.sdPlugin/plugin.js tools/deck-view.js tools/set-display.js tools/make-share.js tools/make-deck-profiles.js; do
  "$NODE" --check "$f" 2>/dev/null || { echo "FAIL syntax $f"; fails=$((fails+1)); }; done
python -c "import re;t=open('mfd.html',encoding='utf-8').read();open('cache/mfdcheck.js','w',encoding='utf-8').write('\n'.join(m.group(1) for m in re.finditer(r'<script>(.*?)</script>',t,re.S)))" && { "$NODE" --check cache/mfdcheck.js 2>/dev/null || { echo "FAIL syntax mfd.html"; fails=$((fails+1)); }; }
python -c "import re;t=open('editor.html',encoding='utf-8').read();open('cache/edcheck.js','w',encoding='utf-8').write('\n'.join(m.group(1) for m in re.finditer(r'<script>(.*?)</script>',t,re.S)))" && { "$NODE" --check cache/edcheck.js 2>/dev/null || { echo "FAIL syntax editor.html"; fails=$((fails+1)); }; }
echo "syntax checks done"
run gamelog tests/gamelog-test.js
run stash tests/stash-test.js
run stash-recipe tests/stash-recipe-test.js
run late-log tests/late-log-test.js
run stash-move tests/stash-move-test.js
run move-form tests/move-form-shot.js
run telemetry tests/telemetry-test.js
run mfd-drawer tests/mfd-drawer-test.js
run ship-mfd tests/ship-mfd-test.js
run rs-place tests/rs-place-test.js
run gunner-tabs tests/gunner-tabs-test.js
run hostile-name tests/hostile-name-test.js
run bad-files tests/bad-files-test.js
run eye tests/eye-test.js
run guide tests/guide-test.js
run pins tests/pins-test.js
run route tests/route-test.js
run tracked tests/tracked-test.js
run marks tests/marks-test.js
run pins-page tests/pins-page-test.js
run ocr-parse tests/ocr-parse-test.js
run haul-custom tests/haul-custom-test.js
run display-settings tests/display-settings-test.js
run flags tests/flags-test.js cache/bak-2026-12-13/mfd.html
run deck-plugin tests/deck-plugin-test.js
run deck-auto tests/deck-auto-test.js
run press tests/press-test.js
if [ $RELAY = 1 ]; then echo "open http://127.0.0.1:29440/?win=1 in a browser now, then press Enter"; read -r _; run deck-relay tests/deck-relay-test.js; else echo "skip deck-relay (run with --relay)"; fi
powershell -NoProfile -ExecutionPolicy Bypass -File tests/stop-bridge.ps1 -Mock > /dev/null 2>&1
echo "== $fails failed"
