# =====================================================================================================
#  Edge Board - uninstaller
# =====================================================================================================
#  Undoes everything the installer did:
#    1. Puts Discord back on your main screen (if docked) and stops the board.
#    2. Removes the Startup shortcut (start with Windows).
#    3. Removes the Start Menu folder "Edge Board".
#    4. Removes the entry in Windows Settings > Apps.
#    5. Offers to keep a copy of game panels you installed or made (to Documents\Edge Board game panels).
#    6. Deletes the install folder - only if the installer made it (it holds installed-by-installer.txt),
#       so running this from an unzipped download never deletes that download.
#    (also) Offers to remove the log-in tasks the installer made for LibreHardwareMonitor / HWiNFO (one admin prompt).
#  Programs installed for temperatures/FPS (LibreHardwareMonitor, HWiNFO) stay: remove them in Settings > Apps if you like.
#  The firewall rule that keeps LibreHardwareMonitor's page off your network stays too (harmless; it protects you while LHM is there).
#  iCUE: our widgets stay in iCUE until you remove them there (iCUE doesn't let other programs do that).
#
#  Run:  Start Menu > Edge Board > Uninstall, Windows Settings > Apps, or double-click UNINSTALL.cmd
#        powershell -ExecutionPolicy Bypass -File uninstall.ps1 [-Auto] [-KeepFiles]
# =====================================================================================================
param([switch]$Auto, [switch]$KeepFiles)
$ErrorActionPreference = 'Continue'
$dir = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $env:TEMP   # don't hold the install folder open: it is deleted at the end
$appKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\EdgeBoard'
$menuDir = Join-Path ([Environment]::GetFolderPath('Programs')) 'Edge Board'
$startupLnk = Join-Path ([Environment]::GetFolderPath('Startup')) 'Edge Board.lnk'
function Step($t) { Write-Host ''; Write-Host $t -ForegroundColor Cyan }
function Gone($what, $path) { if (Test-Path $path) { Remove-Item $path -Recurse -Force; Write-Host "  removed $what" } else { Write-Host "  (no $what)" } }

# the installed folder: from the Apps entry (works even if this script runs from a downloaded copy), else this folder
$target = $dir
try { $loc = (Get-ItemProperty -Path $appKey -ErrorAction Stop).InstallLocation; if ($loc -and (Test-Path (Join-Path $loc 'installed-by-installer.txt'))) { $target = $loc } } catch {}

Write-Host 'EDGE BOARD - UNINSTALL' -ForegroundColor Cyan
if (-not $Auto) { $a = Read-Host 'Remove the Edge Board from this PC? [Y/n]'; if ($a -and -not $a.Trim().ToLower().StartsWith('y')) { 'Nothing changed.'; exit } }

Step '1. Discord back and board stopped'
$stop = Join-Path $target 'stop-board.ps1'
if (Test-Path $stop) { & powershell -NoProfile -ExecutionPolicy Bypass -File $stop -AllHome | ForEach-Object { "  $_" } } else { Write-Host '  (no stop script found)' }

Step '2. Start with Windows';  Gone 'Startup shortcut' $startupLnk
Step '3. Start Menu';          Gone 'Start Menu folder' $menuDir
Step '4. Windows Settings > Apps'; Gone 'Apps entry' $appKey

Step '4b. Log-in tasks for temperatures/FPS'
$tasks = @(Get-ScheduledTask -TaskName 'Edge Board - *' -ErrorAction SilentlyContinue)
if ($tasks.Count) {
  $tasks | ForEach-Object { Write-Host "  found: $($_.TaskName)" }
  $yes = $Auto; if (-not $Auto) { $a = Read-Host '  Remove them? LibreHardwareMonitor / HWiNFO stay installed, they just stop starting at log-in [Y/n]'; $yes = -not $a -or $a.Trim().ToLower().StartsWith('y') }
  $setup = Join-Path $target 'tools\sensors-setup.ps1'
  if ($yes -and (Test-Path $setup)) {
    $res = Join-Path $env:TEMP 'edge-board-uninstall-tasks.txt'; Remove-Item $res -ErrorAction SilentlyContinue
    try { Start-Process powershell.exe -Verb RunAs -WindowStyle Hidden -Wait -ArgumentList @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$setup`"", '-RemoveTasks', '-ResultFile', "`"$res`"")
          if (Test-Path $res) { Get-Content $res | ForEach-Object { Write-Host "  $_" } } } catch { Write-Host '  admin prompt declined: tasks kept' -ForegroundColor Yellow }
  }
} else { Write-Host '  (none)' }

Step '5. Your game panels'
$own = @(Get-ChildItem (Join-Path $target 'games') -Directory -ErrorAction SilentlyContinue | Where-Object { $_.Name -ne 'starcitizen' })
if ($own.Count -and -not $KeepFiles) {
  $keep = Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'Edge Board game panels'
  $yes = $Auto; if (-not $Auto) { $a = Read-Host "  Keep a copy of your $($own.Count) game panel(s) in $keep ? [Y/n]"; $yes = -not $a -or $a.Trim().ToLower().StartsWith('y') }
  if ($yes) { New-Item -ItemType Directory -Force $keep | Out-Null; foreach ($g in $own) { Copy-Item $g.FullName (Join-Path $keep $g.Name) -Recurse -Force; Write-Host "  kept $($g.Name)" } }
} else { Write-Host '  (none besides the built-in ones)' }

Step '6. Program files'
$marker = Join-Path $target 'installed-by-installer.txt'
if ($KeepFiles) { Write-Host "  kept (as asked): $target" }
elseif (Test-Path $marker) {
  # this script lives in the folder it deletes, so a separate hidden command waits for it to exit, then deletes the folder
  # waits until this window has closed (and the board's Chrome/Node are gone), then tries a few times
  $sys = Join-Path $env:WINDIR 'System32'   # full path: nothing else with the same name can run instead
  $t = $target.Replace("'", "''")
  $cmd = "Wait-Process -Id $PID -Timeout 3600 -ErrorAction SilentlyContinue; foreach (`$i in 1..5) { if (Test-Path -LiteralPath '$t') { Remove-Item -LiteralPath '$t' -Recurse -Force -ErrorAction SilentlyContinue; Start-Sleep 2 } }"
  Start-Process -WindowStyle Hidden -FilePath (Join-Path $sys 'WindowsPowerShell\v1.0\powershell.exe') -ArgumentList "-NoProfile -Command `"$cmd`"" -WorkingDirectory $sys
  Write-Host "  deleting $target (a few seconds after this window closes)"
} else {
  Write-Host "  This folder wasn't made by the installer, so it is left alone: $target"
  Write-Host '  Delete it yourself if you don''t need it.'
}
Write-Host ''
Write-Host 'Done. If you used our iCUE widgets: remove them in iCUE (your XENEON EDGE > widgets).' -ForegroundColor Green
if (-not $Auto) { Read-Host 'Press Enter to close' | Out-Null }
