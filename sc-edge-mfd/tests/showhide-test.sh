#!/usr/bin/env bash
# Auto show/hide test: bridge says "game closed" -> MFD host hidden; "game running" -> shown.
cd "$(dirname "$0")/.."
killbridge() { for p in $(netstat -ano | grep LISTENING | grep ':29430' | awk '{print $5}'); do taskkill /PID $p /F >/dev/null; done; }
vis() { powershell -NoProfile -ExecutionPolicy Bypass -File tests/hostvis.ps1; }
powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \"Name='powershell.exe'\" | ? { \$_.CommandLine -like '*mfd-host.ps1*' } | % { Stop-Process -Id \$_.ProcessId -Force }"
killbridge; (node bridge.js --mock --mock-idle > tests/mock-bridge.out 2>&1 &); sleep 3
(powershell -NoProfile -ExecutionPolicy Bypass -File mfd-host.ps1 > tests/host.out 2>&1 &); sleep 14
echo "[game closed]"; vis
killbridge; (node bridge.js --mock > tests/mock-bridge.out 2>&1 &); sleep 9
echo "[game running]"; vis
