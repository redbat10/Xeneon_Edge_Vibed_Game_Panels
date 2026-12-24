# =====================================================================================================
#  Edge Discord Dock - uninstaller
# =====================================================================================================
#  Undoes everything the installer did:
#    1. Puts Discord back on your main screen and stops the helper.
#    2. Removes the Startup shortcut (start with Windows).
#    3. Removes the Start Menu folder "Edge Discord Dock".
#    4. Removes the entry in Windows Settings > Apps.
#    5. Deletes the install folder - only if the installer made it (it holds installed-by-installer.txt),
#       so running this from an unzipped download never deletes that download.
#  It cannot remove the widget from iCUE for you (iCUE doesn't allow that): remove it in iCUE yourself.
#
#  Run:  Start Menu > Edge Discord Dock > Uninstall, Windows Settings > Apps, or double-click UNINSTALL.cmd
#        powershell -ExecutionPolicy Bypass -File uninstall.ps1 [-Auto] [-KeepFiles]
# =====================================================================================================
param([switch]$Auto, [switch]$KeepFiles)
$ErrorActionPreference = 'Continue'
$dir = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $env:TEMP   # don't hold the install folder open: it is deleted at the end
$appKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\EdgeDiscordDock'
$menuDir = Join-Path ([Environment]::GetFolderPath('Programs')) 'Edge Discord Dock'
$startupLnk = Join-Path ([Environment]::GetFolderPath('Startup')) 'Edge Discord Dock.lnk'
function Step($t) { Write-Host ''; Write-Host $t -ForegroundColor Cyan }
function Gone($what, $path) { if (Test-Path $path) { Remove-Item $path -Recurse -Force; Write-Host "  removed $what" } else { Write-Host "  (no $what)" } }

# the installed folder: from the Apps entry (works even if this script runs from a downloaded copy), else this folder
$target = $dir
try { $loc = (Get-ItemProperty -Path $appKey -ErrorAction Stop).InstallLocation; if ($loc -and (Test-Path (Join-Path $loc 'installed-by-installer.txt'))) { $target = $loc } } catch {}

Write-Host 'EDGE DISCORD DOCK - UNINSTALL' -ForegroundColor Cyan
if (-not $Auto) { $a = Read-Host 'Remove Edge Discord Dock from this PC? [Y/n]'; if ($a -and -not $a.Trim().ToLower().StartsWith('y')) { 'Nothing changed.'; exit } }

Step '1. Discord back and helper stopped'
try { Invoke-RestMethod -Method Post -Uri 'http://127.0.0.1:29432/up' -TimeoutSec 3 | Out-Null; Write-Host '  Discord put back'; Start-Sleep 3 } catch { Write-Host '  (helper was not running)' }   # let it show the member list again
Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object { $c = $_.CommandLine; $c -and @($target, $dir | Where-Object { $c.IndexOf((Join-Path $_ 'dock.ps1'), [StringComparison]::OrdinalIgnoreCase) -ge 0 }).Count } |
  ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue; Write-Host "  stopped helper (process $($_.ProcessId))" }

Step '2. Start with Windows';  Gone 'Startup shortcut' $startupLnk
Step '3. Start Menu';          Gone 'Start Menu folder' $menuDir
Step '4. Windows Settings > Apps'; Gone 'Apps entry' $appKey

Step '5. Program files'
$marker = Join-Path $target 'installed-by-installer.txt'
if ($KeepFiles) { Write-Host "  kept (as asked): $target" }
elseif (Test-Path $marker) {
  # this script lives in the folder it deletes, so a separate hidden command waits for it to exit, then deletes the folder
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
Write-Host 'Done. Last step, in iCUE: remove the Edge Discord widget from your XENEON EDGE page.' -ForegroundColor Green
if (-not $Auto) { Read-Host 'Press Enter to close' | Out-Null }
