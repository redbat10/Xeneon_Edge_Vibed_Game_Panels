# =====================================================================================================
#  Edge Discord Dock - installer
# =====================================================================================================
#  Per-user install: no admin rights, nothing outside your own user profile.
#  What it does (and the uninstaller undoes, step by step):
#    1. Stops an older copy of the helper if one is running (puts Discord back first).
#    2. Copies the program to the install folder (default: %LOCALAPPDATA%\Programs\Edge Discord Dock).
#    3. Start Menu folder "Edge Discord Dock": Start the dock, Widget files, Read me, Uninstall.
#    4. Optional: starts the helper with Windows (a shortcut in your Startup folder).
#    5. Lists it in Windows Settings > Apps (a per-user entry under HKEY_CURRENT_USER) so it can be
#       uninstalled from there.
#    6. Starts the helper and opens the folder with the iCUE widget files.
#
#  Run:  double-click INSTALL.cmd
#        or: powershell -ExecutionPolicy Bypass -File install.ps1 [-InstallDir <folder>] [-Auto] [-NoStartup] [-NoLaunch]
#        -Auto answers every question with its default (unattended); -NoStartup skips the Startup shortcut;
#        -NoLaunch doesn't start the helper or open folders at the end.
# =====================================================================================================
param([string]$InstallDir = (Join-Path $env:LOCALAPPDATA 'Programs\Edge Discord Dock'),
      [switch]$Auto, [switch]$NoStartup, [switch]$NoLaunch)
$ErrorActionPreference = 'Stop'
$src = Split-Path -Parent $MyInvocation.MyCommand.Path
$version = '1.0.0'
$appKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\EdgeDiscordDock'
$menuDir = Join-Path ([Environment]::GetFolderPath('Programs')) 'Edge Discord Dock'
$startupLnk = Join-Path ([Environment]::GetFolderPath('Startup')) 'Edge Discord Dock.lnk'
$items = @('dock.ps1', 'start-dock.vbs', 'install.ps1', 'uninstall.ps1', 'INSTALL.cmd', 'UNINSTALL.cmd', 'README.md', 'LICENSE',
           'build-widgets.js', 'dist', 'widgets', 'vendor', 'runtime')

function Ask($q, $def = 'y') {
  if ($Auto) { Write-Host "$q [$def]"; return $def -eq 'y' }
  $a = Read-Host "$q [$(if ($def -eq 'y') { 'Y/n' } else { 'y/N' })]"; if (-not $a) { $a = $def }
  return $a.Trim().ToLower().StartsWith('y')
}
function Step($t) { Write-Host ''; Write-Host $t -ForegroundColor Cyan }
function Lnk($path, $target, $args_, $desc, $icon) {
  $w = New-Object -ComObject WScript.Shell; $s = $w.CreateShortcut($path)
  $s.TargetPath = $target; $s.Arguments = $args_; $s.WorkingDirectory = $InstallDir; $s.Description = $desc
  if ($icon) { $s.IconLocation = $icon }; $s.Save()
}
function StopHelper {
  try { Invoke-RestMethod -Method Post -Uri 'http://127.0.0.1:29432/up' -TimeoutSec 3 | Out-Null; Start-Sleep 3 } catch {}   # Discord back first (and its member list)
  Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object { $c = $_.CommandLine; $c -and @($InstallDir, $PSScriptRoot | Where-Object { $c.IndexOf((Join-Path $_ 'dock.ps1'), [StringComparison]::OrdinalIgnoreCase) -ge 0 }).Count } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue; Write-Host "  stopped running helper (process $($_.ProcessId))" }
}

Write-Host 'EDGE DISCORD DOCK - INSTALL' -ForegroundColor Cyan
Write-Host "Version $version. Free fan tool, not affiliated with Discord, Corsair or Elgato."
Write-Host "Install folder: $InstallDir"
Write-Host 'No admin rights needed. Everything goes in your own user profile and UNINSTALL removes it all.'
if (-not (Ask 'Install now?')) { Write-Host 'Nothing changed.'; exit }

Step '1. Stopping an older copy (if running)'
StopHelper

Step '2. Copying files'
$same = (Resolve-Path $src).Path.TrimEnd('\') -eq [IO.Path]::GetFullPath($InstallDir).TrimEnd('\')
# a folder with other things in it is never used: the uninstaller removes the whole folder later
if (-not $same -and (Test-Path $InstallDir) -and -not (Test-Path (Join-Path $InstallDir 'installed-by-installer.txt')) -and @(Get-ChildItem $InstallDir -Force).Count) {
  Write-Host "  $InstallDir already has other files in it. Pick an empty or new folder (-InstallDir). Nothing was copied." -ForegroundColor Yellow
  if (-not $Auto) { Read-Host 'Press Enter to close' | Out-Null }; exit 1
}
if ($same) { Write-Host '  already running from the install folder, nothing to copy' }
else {
  New-Item -ItemType Directory -Force $InstallDir | Out-Null
  foreach ($i in $items) {
    $p = Join-Path $src $i
    # a folder is copied INTO an existing one (dist\dist): copy its contents instead, so an update replaces the old files
    if (Test-Path $p -PathType Container) { $t = Join-Path $InstallDir $i; New-Item -ItemType Directory -Force $t | Out-Null; Copy-Item (Join-Path $p '*') $t -Recurse -Force; Write-Host "  $i" }
    elseif (Test-Path $p) { Copy-Item $p (Join-Path $InstallDir $i) -Force; Write-Host "  $i" } else { Write-Host "  (missing, skipped) $i" -ForegroundColor Yellow }
  }
}
# marker: the uninstaller only deletes a folder that the installer made (never the folder you ran this from)
if (-not $same) { Get-ChildItem $InstallDir -Recurse -File -ErrorAction SilentlyContinue | Unblock-File -ErrorAction SilentlyContinue }
if (-not $same) { Set-Content (Join-Path $InstallDir 'installed-by-installer.txt') "Edge Discord Dock $version installed $(Get-Date -Format s). The uninstaller removes this folder." }

Step '3. Start Menu'
New-Item -ItemType Directory -Force $menuDir | Out-Null
$wscript = Join-Path $env:WINDIR 'System32\wscript.exe'; $ps = Join-Path $env:WINDIR 'System32\WindowsPowerShell\v1.0\powershell.exe'
Lnk (Join-Path $menuDir 'Edge Discord Dock.lnk') $wscript "`"$InstallDir\start-dock.vbs`"" 'Start the Edge Discord Dock helper (tray icon)' ''
Lnk (Join-Path $menuDir 'Widget files for iCUE.lnk') (Join-Path $InstallDir 'dist') '' 'The .icuewidget files to import into iCUE' ''
Lnk (Join-Path $menuDir 'Read me.lnk') (Join-Path $InstallDir 'README.md') '' 'How Edge Discord Dock works' ''
Lnk (Join-Path $menuDir 'Uninstall Edge Discord Dock.lnk') $ps "-NoProfile -ExecutionPolicy Bypass -File `"$InstallDir\uninstall.ps1`"" 'Remove Edge Discord Dock' ''
Write-Host "  $menuDir"

Step '4. Start with Windows'
Write-Host '  The helper only waits for the widget button until Discord is docked (see Read me).'
if (-not $NoStartup -and (Ask '  Start the helper with Windows, so the button always works?')) {
  Lnk $startupLnk $wscript "`"$InstallDir\start-dock.vbs`"" 'Edge Discord Dock helper' ''; Write-Host "  $startupLnk"
} else {
  if (Test-Path $startupLnk) { Remove-Item $startupLnk -Force }
  Write-Host '  no (start it from the Start Menu: Edge Discord Dock)'
}

Step '5. Windows Settings > Apps entry'
New-Item -Path $appKey -Force | Out-Null
$size = [int]((Get-ChildItem $InstallDir -Recurse -File | Measure-Object Length -Sum).Sum / 1KB)
$vals = @{ DisplayName = 'Edge Discord Dock'; DisplayVersion = $version; Publisher = 'Edge Discord Dock (fan project)'; InstallLocation = $InstallDir
           UninstallString = "`"$ps`" -NoProfile -ExecutionPolicy Bypass -File `"$InstallDir\uninstall.ps1`""
           QuietUninstallString = "`"$ps`" -NoProfile -ExecutionPolicy Bypass -File `"$InstallDir\uninstall.ps1`" -Auto"
           DisplayIcon = "$env:WINDIR\System32\shell32.dll,-16752"; HelpLink = ''; Comments = 'Moves Discord onto the Corsair XENEON EDGE from an iCUE widget' }
foreach ($k in $vals.Keys) { Set-ItemProperty -Path $appKey -Name $k -Value $vals[$k] }
Set-ItemProperty -Path $appKey -Name NoModify -Value 1 -Type DWord; Set-ItemProperty -Path $appKey -Name NoRepair -Value 1 -Type DWord
Set-ItemProperty -Path $appKey -Name EstimatedSize -Value $size -Type DWord
Write-Host "  listed as 'Edge Discord Dock' ($([math]::Round($size / 1024, 1)) MB)"

Step '6. Done'
if (-not $NoLaunch) {
  Start-Process $wscript "`"$InstallDir\start-dock.vbs`""
  Write-Host '  Helper started: purple chat-bubble icon in the tray (maybe under the ^ arrow).'
  Start-Process explorer.exe "`"$InstallDir\dist`""
}
Write-Host ''
Write-Host '  Now add a widget in iCUE: your XENEON EDGE > widgets > + / Import widget, and pick one of'
Write-Host '    Edge-Discord-Clock-Discord.icuewidget   (clock with the button)'
Write-Host '    Edge-Discord-Date-Discord.icuewidget    (date with the button)'
Write-Host '    Edge-Discord-Discord-Button.icuewidget  (just the button)'
Write-Host '  Then choose "Discord goes to" in the widget''s settings and tap the button.'
Write-Host '  To remove: Start Menu > Edge Discord Dock > Uninstall, or Windows Settings > Apps.'
if (-not $Auto) { Read-Host '  Press Enter to close' | Out-Null }
