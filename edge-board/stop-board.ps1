# Stops the Edge Board: the host window, its Chrome, the service and its helper. Discord goes back home first if it was docked.
#   powershell -ExecutionPolicy Bypass -File stop-board.ps1 [-AllHome]
#   A docked or tucked companion app goes back too (always; -AllHome is still accepted)
param([switch]$AllHome)
$ErrorActionPreference = 'SilentlyContinue'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
# undock Discord through the service so the host puts it back before it stops
try {
  $s = Invoke-RestMethod 'http://127.0.0.1:29450/api/host' -TimeoutSec 2
  if ($s.docked -or $s.app -or $s.tuck) {
    Invoke-RestMethod 'http://127.0.0.1:29450/api/act' -Method Post -Headers @{ 'x-eb' = '1' } -ContentType 'application/json' -Body '{"act":"all_home"}' | Out-Null
    for ($i = 0; $i -lt 30; $i++) { Start-Sleep -Milliseconds 500; $s = Invoke-RestMethod 'http://127.0.0.1:29450/api/host' -TimeoutSec 2; if (-not $s.docked -and -not $s.app -and -not $s.tuck) { break } }
    Start-Sleep 3 }
} catch {}
# only THIS copy's processes (matched by its folder, so a copy in another folder is left alone)
$mine = @((Join-Path $here 'host.ps1'), (Join-Path $here 'helper.ps1'), (Join-Path $here 'server.js'), (Join-Path $here 'cache\chrome-board'), (Join-Path $here 'games\'), (Join-Path $here 'tools\PresentMon.exe'))
$procs = Get-CimInstance Win32_Process | Where-Object {
  $cl = $_.CommandLine
  $_.ProcessId -ne $PID -and $cl -and $_.Name -in @('powershell.exe', 'node.exe', 'chrome.exe', 'msedge.exe', 'PresentMon.exe') -and
  @($mine | Where-Object { $cl.Contains($_) }).Count -gt 0 }
$procs | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
"Edge Board stopped ($(@($procs).Count) processes)."
