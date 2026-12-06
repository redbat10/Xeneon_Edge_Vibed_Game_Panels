#!/usr/bin/env bash
# Discord pin test with mock data: "game running" -> Discord on the Edge; "game closed" -> back home.
cd "$(dirname "$0")/.."
killbridge() { for p in $(netstat -ano | grep LISTENING | grep ':29430' | awk '{print $5}'); do taskkill /PID $p /F >/dev/null; done; }
killhost() { powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \"Name='powershell.exe'\" | ? { \$_.CommandLine -like '*mfd-host.ps1*' } | % { Stop-Process -Id \$_.ProcessId -Force }"; }
dr() { powershell -NoProfile -ExecutionPolicy Bypass -File tests/discordrect.ps1; }
if tasklist | grep -qi starcitizen; then echo "Star Citizen is running - not testing"; exit 1; fi
echo "[start]"; dr
killhost; killbridge; (node bridge.js --mock > tests/mock-bridge.out 2>&1 &); sleep 3
(powershell -NoProfile -ExecutionPolicy Bypass -File mfd-host.ps1 -PinDiscord > tests/host.out 2>&1 &); sleep 16
echo "[game running]"; dr; powershell -NoProfile -ExecutionPolicy Bypass -File tests/hostvis.ps1
killbridge; (node bridge.js --mock --mock-idle > tests/mock-bridge.out 2>&1 &); sleep 9
echo "[game closed]"; dr; powershell -NoProfile -ExecutionPolicy Bypass -File tests/hostvis.ps1
echo "home file: $(cat cache/discord-home.txt 2>/dev/null)"
cat tests/host.out
