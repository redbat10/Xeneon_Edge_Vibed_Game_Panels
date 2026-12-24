# =====================================================================================================
#  Edge Board - installer
# =====================================================================================================
#  The Edge Board turns a small touchscreen (made for the Corsair XENEON EDGE, works on any size) into a board
#  with clock, weather, PC stats, sound/media buttons, Discord dock and a Games menu with game panels.
#
#  First it asks two questions (setup wizard):
#    A. How you want to use the Edge: our board / iCUE with our tiles / iCUE with our Discord + Games buttons /
#       just our tiles in iCUE (installs nothing at all).
#    B. (board only) Temperatures and FPS: none / LibreHardwareMonitor / LibreHardwareMonitor + PresentMon / HWiNFO.
#       Anything it would install is shown first (what, from where, admin needed) and installed only if you say yes.
#       All admin parts happen in ONE admin prompt (tools\sensors-setup.ps1, readable).
#
#  The board itself is a per-user install: no admin rights, nothing outside your own user profile.
#  What it does (and the uninstaller undoes, step by step):
#    1. Stops the Edge Board if one is running (puts Discord back first).
#    2. Copies the program to the install folder (default: %LOCALAPPDATA%\Programs\Edge Board).
#       Updating keeps your settings (config.json) and the game panels you installed or made (games\).
#    3. Start Menu folder "Edge Board": Edge Board, Settings, Game panels, Stop, Read me, Making game panels, Uninstall.
#    4. Optional: starts the board when you log in (a shortcut in your Startup folder).
#    5. Lists it in Windows Settings > Apps (a per-user entry under HKEY_CURRENT_USER).
#    6. Starts the board.
#
#  Needs: Windows 10/11, Google Chrome or Microsoft Edge (Edge comes with Windows; it only draws the board).
#  Node.js is included (runtime\node.exe), nothing to download.
#
#  Run:  double-click INSTALL.cmd
#        or: powershell -ExecutionPolicy Bypass -File install.ps1 [-InstallDir <folder>] [-Auto] [-NoStartup] [-NoLaunch]
#            [-Mode board|icue|icuebuttons|tiles] [-Sensors none|found|lhm|lhm-presentmon|hwinfo] [-DryRun]
#        -Auto answers every question with its default; -NoStartup: don't start with Windows; -NoLaunch: don't start it now;
#        -Mode/-Sensors answer the wizard; -DryRun shows what would happen and changes nothing.
# =====================================================================================================
param([string]$InstallDir = (Join-Path $env:LOCALAPPDATA 'Programs\Edge Board'),
      [switch]$Auto, [switch]$NoStartup, [switch]$NoLaunch, [ValidateSet('', 'board', 'icue', 'icuebuttons', 'tiles')][string]$Mode = '',
      [ValidateSet('', 'none', 'found', 'lhm', 'lhm-presentmon', 'hwinfo')][string]$Sensors = '', [switch]$DryRun)
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12   # older Windows PowerShell: GitHub needs TLS 1.2
# any unexpected stop: say what happened and keep the window open (INSTALL.cmd would otherwise just close)
trap { Write-Host ''; Write-Host "The installer stopped: $($_.Exception.Message)" -ForegroundColor Red; Write-Host 'Nothing is half-removed: run INSTALL.cmd again after fixing that.'; if (-not $Auto) { Read-Host 'Press Enter to close' | Out-Null }; exit 1 }
$src = Split-Path -Parent $MyInvocation.MyCommand.Path
$version = '2.0.0'
$appKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\EdgeBoard'
$menuDir = Join-Path ([Environment]::GetFolderPath('Programs')) 'Edge Board'
$startupLnk = Join-Path ([Environment]::GetFolderPath('Startup')) 'Edge Board.lnk'
# what gets copied (folders are merged, so your own game panels in games\ stay)
$items = @('server.js', 'packs.js', 'helper.ps1', 'host.ps1', 'start-board.vbs', 'stop-board.ps1', 'install.ps1', 'uninstall.ps1',
           'INSTALL.cmd', 'UNINSTALL.cmd', 'README.md', 'GAME-PANELS.md', 'LICENSE', 'CREDITS.txt', 'config.default.json',
           'board', 'templates', 'games', 'runtime', 'tools', 'vendor', 'icue-widgets')
# PresentMon (Intel, MIT licence): the exact release this was tested with, checked against Intel's published checksum
$pmUrl = 'https://github.com/GameTechDev/PresentMon/releases/download/v2.6.1/PresentMon-2.6.1-x64.exe'
$pmSha = '809C339627136CB618B1C702A330045614D90BED42A9A4C74F0D817D8142845A'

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
function UrlLnk($path, $url) { Set-Content -Path $path -Value "[InternetShortcut]`r`nURL=$url" -Encoding ASCII }
# stop whichever Edge Board answers on 29450 (any folder): Discord home first, then that copy's own stop script
function StopBoard {
  try { $h = Invoke-RestMethod 'http://127.0.0.1:29450/api/host' -TimeoutSec 2
        # Discord and a docked/tucked companion app back to the main screen, then wait (up to 15 s) until the board says nothing is docked
        if ($h.docked -or $h.app -or $h.tuck) {
          Invoke-RestMethod 'http://127.0.0.1:29450/api/act' -Method Post -Headers @{ 'x-eb' = '1' } -ContentType 'application/json' -Body '{"act":"all_home"}' | Out-Null
          for ($i = 0; $i -lt 30; $i++) { Start-Sleep -Milliseconds 500; $h = Invoke-RestMethod 'http://127.0.0.1:29450/api/host' -TimeoutSec 2; if (-not $h.docked -and -not $h.app -and -not $h.tuck) { break } } }
        Start-Sleep 3 } catch {}   # the host's own move home takes a moment
  $dirs = @()
  try { foreach ($c in Get-NetTCPConnection -LocalPort 29450 -State Listen -ErrorAction Stop) {
          $cl = (Get-CimInstance Win32_Process -Filter "ProcessId=$($c.OwningProcess)").CommandLine
          if ($cl -match '"?([^"]+)\\server\.js') { $dirs += $Matches[1] } } } catch {}
  if (Test-Path (Join-Path $InstallDir 'stop-board.ps1')) { $dirs += $InstallDir }
  foreach ($d in ($dirs | Select-Object -Unique)) {
    $stop = Join-Path $d 'stop-board.ps1'
    if (Test-Path $stop) { Write-Host "  stopping the board in $d"; & powershell -NoProfile -ExecutionPolicy Bypass -File $stop | ForEach-Object { "  $_" } }
  }
}

Write-Host 'EDGE BOARD - INSTALL' -ForegroundColor Cyan
Write-Host "Version $version. Free fan tool (public domain), not affiliated with Corsair, Elgato, Discord or any game maker."
Write-Host "Install folder: $InstallDir"
Write-Host 'No admin rights needed. Everything goes in your own user profile and UNINSTALL removes it all.'
$browser = @("$env:ProgramFiles\Google\Chrome\Application\chrome.exe", "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe", "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe",
             "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe", "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $browser) { Write-Host 'Google Chrome or Microsoft Edge is needed to draw the board and neither was found.' -ForegroundColor Red; if (-not $Auto) { Read-Host 'Press Enter to close' | Out-Null }; exit 1 }
Write-Host "Draws with: $browser"
if (-not (Test-Path (Join-Path $src 'runtime\node.exe'))) { Write-Host 'runtime\node.exe is missing from this download (it should be in the zip).' -ForegroundColor Red; exit 1 }

# ----------------------------------------------------------------------------------------------- setup wizard
function Choose($q, $options, $def) {   # numbered choice; returns the key
  Write-Host ''; Write-Host $q -ForegroundColor Cyan
  for ($i = 0; $i -lt $options.Count; $i++) { Write-Host ("  {0}. {1}" -f ($i + 1), $options[$i][1]) }
  $d = [array]::IndexOf(@($options | ForEach-Object { $_[0] }), $def) + 1
  if ($Auto) { Write-Host "  -> $d"; return $def }
  while ($true) { $a = Read-Host "  Pick 1-$($options.Count) [$d]"; if (-not $a) { return $def }
    $n = 0; if ([int]::TryParse($a, [ref]$n) -and $n -ge 1 -and $n -le $options.Count) { return $options[$n - 1][0] } }
}
$existing = $null; try { $existing = Get-Content (Join-Path $InstallDir 'config.json') -Raw | ConvertFrom-Json } catch {}
if (-not $Mode) {
  $Mode = Choose 'A. How do you want to use the Edge?' @(
    @('board', 'Edge Board: our board is the screen (clock, weather, PC stats, buttons, Discord dock that makes room, Games menu)'),
    @('icue', "iCUE + our tiles: keep iCUE, put our board's tiles in it; the Edge Board only shows for the Games menu and game panels"),
    @('icuebuttons', 'iCUE + our buttons: keep your iCUE layout, add our Discord + Games buttons'),
    @('tiles', 'Just our tiles in iCUE (clock/weather, CPU, GPU, System): installs nothing, only opens the widget files')
  ) $(if ($existing -and $existing.mode -eq 'icue') { 'icue' } else { 'board' })
}
$widgetDir = Join-Path $src 'icue-widgets\dist'
if ($Mode -eq 'tiles') {
  Write-Host ''; Write-Host 'Nothing to install. In iCUE: your XENEON EDGE > widgets > + > Import, and pick any of these:' -ForegroundColor Green
  Get-ChildItem $widgetDir -Filter *.icuewidget | Where-Object { $_.Name -match 'Clock-and-Weather|CPU|GPU|System' } | ForEach-Object { Write-Host "  $($_.Name)" }
  Write-Host '  (They read temperatures and FPS from iCUE itself and the weather from open-meteo.com. Set your town in the clock''s settings.)'
  if (-not $DryRun -and -not $NoLaunch) { Start-Process explorer.exe "`"$widgetDir`"" }
  if (-not $Auto) { Read-Host 'Press Enter to close' | Out-Null }; exit
}
# what's already on this PC
# (known install places first; a copy that happens to be running from somewhere else comes last)
$lhmExe = @((Get-ChildItem "$env:LOCALAPPDATA\Microsoft\WinGet\Packages\LibreHardwareMonitor*\LibreHardwareMonitor.exe" -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty FullName),
            "$env:ProgramFiles\LibreHardwareMonitor\LibreHardwareMonitor.exe",
            (Get-Process LibreHardwareMonitor -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty Path)) | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
$hwExe = @((Get-Process HWiNFO64 -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty Path),
           "$env:ProgramFiles\HWiNFO64\HWiNFO64.EXE", "${env:ProgramFiles(x86)}\HWiNFO64\HWiNFO64.EXE") | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
if ($Mode -ne 'board') { $Sensors = 'none' }   # in iCUE modes iCUE shows temperatures and FPS itself
if (-not $Sensors) {
  $found = @(); if ($lhmExe) { $found += 'LibreHardwareMonitor' }; if ($hwExe) { $found += 'HWiNFO' }
  Write-Host ''; Write-Host 'B. Temperatures and FPS (optional)' -ForegroundColor Cyan
  Write-Host '  Windows only lets programs read CPU/RAM/SSD temperatures with admin rights and a driver, so the board reads them from a'
  Write-Host '  hardware monitor. GPU temperature (NVIDIA) and CPU load work without one. FPS needs one too.'
  if ($found) { Write-Host "  Already on this PC: $($found -join ', ')" -ForegroundColor Green }
  $opts = @()   # (each option is a pair; the leading comma keeps PowerShell from flattening the pairs)
  if ($found) { $opts += , @('found', "Use what's already here ($($found -join ' / ')), nothing new installed") }
  $opts += , @('none', 'None: no extra programs (CPU/RAM/SSD temps show n/a)')
  $opts += , @('lhm', 'LibreHardwareMonitor: temperatures. Free, open source. Installs it + its PawnIO sensor driver (official, needs admin)')
  $opts += , @('lhm-presentmon', 'LibreHardwareMonitor + PresentMon: temperatures + FPS. PresentMon is Intel''s free, open-source frame counter (no overlay)')
  $opts += , @('hwinfo', 'HWiNFO: temperatures + FPS in one program. Free for personal use (not open source); needs admin; free version needs a restart every 12 h (handled)')
  $Sensors = Choose '  Which?' $opts $(if ($found) { 'found' } else { 'none' })
}
if ($Sensors -eq 'found') { $Sensors = if ($lhmExe) { 'lhm' } elseif ($hwExe) { 'hwinfo' } else { 'none' } }
$wantPM = $Sensors -eq 'lhm-presentmon'; $wantLhm = $Sensors -like 'lhm*'; $wantHw = $Sensors -eq 'hwinfo'
# say exactly what will happen, before anything happens
$plan = @("Edge Board -> $InstallDir (your user profile, no admin)")
if ($wantLhm -and -not $lhmExe) { $plan += 'Install LibreHardwareMonitor + PawnIO driver: winget install --id LibreHardwareMonitor.LibreHardwareMonitor --exact  (from the official GitHub release; admin prompt)' }
if ($wantLhm) { $plan += 'LibreHardwareMonitor: its local web page on (127.0.0.1:8085) + a firewall rule so only this PC sees it (admin)' }
if ($wantPM) { $plan += "Download PresentMon 2.6.1 from Intel's GitHub ($pmUrl), check its checksum and Intel signature -> $InstallDir\tools\PresentMon.exe" }
if ($wantHw -and -not $hwExe) { $plan += 'Install HWiNFO: winget install --id REALiX.HWiNFO --exact  (from hwinfo.com''s download mirror; admin prompt)' }
if ($wantHw) { $plan += 'HWiNFO: sensors-only + Shared Memory Support on (its settings file; admin)' }
Write-Host ''; Write-Host 'This will:' -ForegroundColor Cyan; $plan | ForEach-Object { Write-Host "  - $_" }
if ($DryRun) { Write-Host ''; Write-Host "(dry run: mode=$Mode sensors=$Sensors - nothing changed)" -ForegroundColor Yellow; exit }
if (-not (Ask 'Install now?')) { Write-Host 'Nothing changed.'; exit }

Step '1. Stopping the Edge Board (if running)'
StopBoard

Step '2. Copying files'
$same = (Resolve-Path $src).Path.TrimEnd('\') -eq [IO.Path]::GetFullPath($InstallDir).TrimEnd('\')
if ($same) { Write-Host '  already running from the install folder, nothing to copy' }
else {
  # ours to delete later only if it's new, empty or already ours: never a folder you had other things in
  $ownFolder = -not (Test-Path $InstallDir) -or (Test-Path (Join-Path $InstallDir 'installed-by-installer.txt')) -or @(Get-ChildItem $InstallDir -Force).Count -eq 0
  New-Item -ItemType Directory -Force $InstallDir | Out-Null
  foreach ($i in $items) {
    $p = Join-Path $src $i; $t = Join-Path $InstallDir $i
    if (-not (Test-Path $p)) { Write-Host "  (not in this download, skipped) $i" -ForegroundColor DarkGray; continue }
    if ((Get-Item $p).PSIsContainer) { New-Item -ItemType Directory -Force $t | Out-Null; Copy-Item (Join-Path $p '*') $t -Recurse -Force }
    else { Copy-Item $p $t -Force }
    Write-Host "  $i"
  }
}
# files from a downloaded zip carry Windows' "came from the internet" mark: clear it, or start-board.vbs can ask at every log-in
if (-not $same) { Get-ChildItem $InstallDir -Recurse -File -ErrorAction SilentlyContinue | Unblock-File -ErrorAction SilentlyContinue }
# marker: the uninstaller only deletes a folder that the installer made (never the unzipped download you ran this from)
if (-not $same -and $ownFolder) { Set-Content (Join-Path $InstallDir 'installed-by-installer.txt') "Edge Board $version installed $(Get-Date -Format s). The uninstaller removes this folder." }

Step '2b. Your choices'
$cfgPath = Join-Path $InstallDir 'config.json'
$cfg = [pscustomobject]@{}
if (Test-Path $cfgPath) { try { $cfg = Get-Content $cfgPath -Raw | ConvertFrom-Json } catch { Write-Host '  your old config.json could not be read: starting from the defaults' -ForegroundColor Yellow } }
function SetCfg($obj, $k, $v) { if ($obj.PSObject.Properties[$k]) { $obj.$k = $v } else { $obj | Add-Member -NotePropertyName $k -NotePropertyValue $v } }
SetCfg $cfg 'mode' $(if ($Mode -eq 'board') { 'board' } else { 'icue' })
if (-not $cfg.PSObject.Properties['sensors']) { SetCfg $cfg 'sensors' ([pscustomobject]@{ source = 'auto'; fps = 'auto'; lhm_url = 'http://127.0.0.1:8085/data.json'; presentmon = '' }) }
$admin = @{}   # switches for the one admin step
if ($wantLhm) {
  if (-not $lhmExe -and -not (Get-Command winget -ErrorAction SilentlyContinue)) { Write-Host '  winget (App Installer) is not on this PC: install LibreHardwareMonitor yourself, then run this again' -ForegroundColor Yellow }
  elseif (-not $lhmExe) {
    Write-Host '  Installing LibreHardwareMonitor (Windows will ask for admin)...'
    winget install --id LibreHardwareMonitor.LibreHardwareMonitor --exact --accept-package-agreements --accept-source-agreements --silent | Out-Host
    $lhmExe = Get-ChildItem "$env:LOCALAPPDATA\Microsoft\WinGet\Packages\LibreHardwareMonitor*\LibreHardwareMonitor.exe" -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty FullName
  }
  if ($lhmExe) {
    # its settings file next to it: web page on for this PC, start minimized to the tray (other settings kept)
    $lc = Join-Path (Split-Path $lhmExe) 'LibreHardwareMonitor.config'
    [xml]$x = if (Test-Path $lc) { Get-Content $lc -Raw } else { '<?xml version="1.0" encoding="utf-8"?><configuration><appSettings /></configuration>' }
    $as = $x.configuration.SelectSingleNode('appSettings'); if (-not $as) { $as = $x.configuration.AppendChild($x.CreateElement('appSettings')) }
    foreach ($kv in @(@('runWebServerMenuItem', 'true'), @('listenerIp', '127.0.0.1'), @('listenerPort', '8085'), @('startMinMenuItem', 'true'), @('minTrayMenuItem', 'true'), @('minCloseMenuItem', 'true'))) {
      $n = $as.SelectSingleNode("add[@key='$($kv[0])']"); if (-not $n) { $n = $as.AppendChild($x.CreateElement('add')); $n.SetAttribute('key', $kv[0]) }; $n.SetAttribute('value', $kv[1]) }
    if (-not (Get-Process LibreHardwareMonitor -ErrorAction SilentlyContinue)) {
      try { $x.Save($lc); Write-Host "  LibreHardwareMonitor settings: web page on 127.0.0.1:8085" }
      catch { Write-Host "  could not save LibreHardwareMonitor's settings ($($_.Exception.Message)): turn on Options > Remote Web Server > Run yourself" -ForegroundColor Yellow } }
    else { Write-Host '  LibreHardwareMonitor is running: turn on Options > Remote Web Server > Run yourself (settings are only read at its start)' -ForegroundColor Yellow }
    $admin.FirewallLhm = $true; $admin.LhmExe = $lhmExe; $admin.StartNow = $true
    if (Ask '  Start LibreHardwareMonitor when you log in? (a scheduled task, because it needs admin)') { $admin.LhmAtLogin = $true }
    SetCfg $cfg.sensors 'source' 'auto'
  } else { Write-Host '  LibreHardwareMonitor not found after install: skipped' -ForegroundColor Yellow }
}
if ($wantPM) {
  $pm = Join-Path $InstallDir 'tools\PresentMon.exe'
  if (-not (Test-Path $pm) -or (Get-FileHash $pm -Algorithm SHA256).Hash -ne $pmSha) {
    Write-Host "  Downloading PresentMon from $pmUrl"
    $tmp = "$pm.download"; try { Invoke-WebRequest -Uri $pmUrl -OutFile $tmp -UseBasicParsing } catch { Write-Host "  PresentMon download failed ($($_.Exception.Message)): skipped, FPS can be set up later" -ForegroundColor Yellow }
    if (Test-Path $tmp) {
    $h = (Get-FileHash $tmp -Algorithm SHA256).Hash; $sig = Get-AuthenticodeSignature $tmp
    if ($h -ne $pmSha) { Remove-Item $tmp; Write-Host "  PresentMon checksum does not match Intel's ($h): NOT installed" -ForegroundColor Red }
    elseif ($sig.Status -ne 'Valid' -or $sig.SignerCertificate.Subject -notmatch 'Intel') { Remove-Item $tmp; Write-Host "  PresentMon is not signed by Intel ($($sig.Status)): NOT installed" -ForegroundColor Red }
    else { Move-Item $tmp $pm -Force; Write-Host '  PresentMon checked (Intel signature + checksum) and saved' }
    }
  }
  if (Test-Path $pm) {
    SetCfg $cfg.sensors 'presentmon' $pm; SetCfg $cfg.sensors 'fps' 'auto'
    Write-Host '  PresentMon reads frame timing from Windows, which needs admin, or you in the "Performance Log Users" group.'
    if (Ask '  Add you to "Performance Log Users"? (sign out and in once afterwards)') { $admin.PerfLogUser = "$env:USERDOMAIN\$env:USERNAME" }
  }
}
if ($wantHw) {
  if (-not $hwExe -and -not (Get-Command winget -ErrorAction SilentlyContinue)) { Write-Host '  winget (App Installer) is not on this PC: install HWiNFO yourself, then run this again' -ForegroundColor Yellow }
  elseif (-not $hwExe) {
    Write-Host '  Installing HWiNFO (Windows will ask for admin)...'
    winget install --id REALiX.HWiNFO --exact --accept-package-agreements --accept-source-agreements --silent | Out-Host
    $hwExe = @("$env:ProgramFiles\HWiNFO64\HWiNFO64.EXE", "${env:ProgramFiles(x86)}\HWiNFO64\HWiNFO64.EXE") | Where-Object { Test-Path $_ } | Select-Object -First 1
  }
  if ($hwExe) {
    $admin.HwInfoExe = $hwExe; $admin.StartNow = $true; $admin.RestartScript = Join-Path $InstallDir 'tools\restart-hwinfo.ps1'
    Write-Host '  Free HWiNFO stops sharing its sensors after 12 hours; a scheduled task can start it at log-in and restart it every 11 hours.'
    # the task runs as admin: only for a copy in Program Files, which other programs can't swap for something else
    if (-not @($env:ProgramFiles, ${env:ProgramFiles(x86)} | Where-Object { $_ -and $hwExe.StartsWith($_ + '\', [StringComparison]::OrdinalIgnoreCase) }).Count) { Write-Host '  Your HWiNFO is not in Program Files, so no admin task is made for it: start it yourself, or install it with winget and run this again.' -ForegroundColor Yellow }
    elseif (Ask '  Set that up?') { $admin.HwInfoAtLogin = $true }
    SetCfg $cfg.sensors 'source' 'hwinfo'; SetCfg $cfg.sensors 'fps' 'hwinfo'
  } else { Write-Host '  HWiNFO not found after install: skipped' -ForegroundColor Yellow }
}
# UTF-8 without a BOM (Windows PowerShell's -Encoding UTF8 adds one)
[IO.File]::WriteAllText($cfgPath, ($cfg | ConvertTo-Json -Depth 8), (New-Object Text.UTF8Encoding $false))
Write-Host "  settings: mode $($cfg.mode), temperatures from $($cfg.sensors.source), FPS from $($cfg.sensors.fps)"
if ($admin.Count) {
  Write-Host '  One admin prompt for the steps above (tools\sensors-setup.ps1)...'
  $res = Join-Path $env:TEMP 'edge-board-sensors-setup.txt'; Remove-Item $res -ErrorAction SilentlyContinue
  $a = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$InstallDir\tools\sensors-setup.ps1`"", '-ResultFile', "`"$res`"", '-TaskUser', "`"$env:USERDOMAIN\$env:USERNAME`"")
  foreach ($k in $admin.Keys) { if ($admin[$k] -is [bool]) { $a += "-$k" } else { $a += "-$k"; $a += "`"$($admin[$k])`"" } }
  try { Start-Process powershell.exe -Verb RunAs -WindowStyle Hidden -ArgumentList $a -Wait; if (Test-Path $res) { Get-Content $res | ForEach-Object { Write-Host "  $_" } } }
  catch { Write-Host '  Admin prompt declined: those steps were skipped (run the installer again any time).' -ForegroundColor Yellow }
}

Step '3. Start Menu'
New-Item -ItemType Directory -Force $menuDir | Out-Null
$wscript = Join-Path $env:WINDIR 'System32\wscript.exe'; $ps = Join-Path $env:WINDIR 'System32\WindowsPowerShell\v1.0\powershell.exe'
$ico = "$env:WINDIR\System32\shell32.dll,-16752"
Lnk (Join-Path $menuDir 'Edge Board.lnk') $wscript "`"$InstallDir\start-board.vbs`"" 'Start the Edge Board on your touchscreen' $ico
Lnk (Join-Path $menuDir 'Stop Edge Board.lnk') $ps "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$InstallDir\stop-board.ps1`"" 'Stop the Edge Board (Discord goes back first)' ''
UrlLnk (Join-Path $menuDir 'Edge Board settings.url') 'http://127.0.0.1:29450/settings'
UrlLnk (Join-Path $menuDir 'Game panels (install, make, share).url') 'http://127.0.0.1:29450/games'
Lnk (Join-Path $menuDir 'iCUE widgets.lnk') (Join-Path $InstallDir 'icue-widgets\dist') '' 'Our widgets to import in iCUE' ''
Lnk (Join-Path $menuDir 'Read me.lnk') (Join-Path $InstallDir 'README.md') '' 'How the Edge Board works' ''
Lnk (Join-Path $menuDir 'Making game panels.lnk') (Join-Path $InstallDir 'GAME-PANELS.md') '' 'How to make and share game panels' ''
Lnk (Join-Path $menuDir 'Uninstall Edge Board.lnk') $ps "-NoProfile -ExecutionPolicy Bypass -File `"$InstallDir\uninstall.ps1`"" 'Remove the Edge Board' ''
Write-Host "  $menuDir"

Step '4. Start with Windows'
Write-Host '  The board runs while you are logged in: one small service (127.0.0.1 only), a helper for sound/keys, and a browser window on the touchscreen.'
if (-not $NoStartup -and (Ask '  Start the Edge Board when you log in?')) {
  Lnk $startupLnk $wscript "`"$InstallDir\start-board.vbs`"" 'Edge Board' $ico; Write-Host "  $startupLnk"
} else {
  if (Test-Path $startupLnk) { Remove-Item $startupLnk -Force }
  Write-Host '  no (start it from the Start Menu: Edge Board)'
}

Step '5. Windows Settings > Apps entry'
New-Item -Path $appKey -Force | Out-Null
$size = [int]((Get-ChildItem $InstallDir -Recurse -File | Measure-Object Length -Sum).Sum / 1KB)
$vals = @{ DisplayName = 'Edge Board'; DisplayVersion = $version; Publisher = 'Edge Board (fan project)'; InstallLocation = $InstallDir
           UninstallString = "`"$ps`" -NoProfile -ExecutionPolicy Bypass -File `"$InstallDir\uninstall.ps1`""
           QuietUninstallString = "`"$ps`" -NoProfile -ExecutionPolicy Bypass -File `"$InstallDir\uninstall.ps1`" -Auto"
           DisplayIcon = $ico; Comments = 'Board and game panels for a small touchscreen (XENEON EDGE and others)' }
foreach ($k in $vals.Keys) { Set-ItemProperty -Path $appKey -Name $k -Value $vals[$k] }
Set-ItemProperty -Path $appKey -Name NoModify -Value 1 -Type DWord; Set-ItemProperty -Path $appKey -Name NoRepair -Value 1 -Type DWord
Set-ItemProperty -Path $appKey -Name EstimatedSize -Value $size -Type DWord
Write-Host "  listed as 'Edge Board' ($([math]::Round($size / 1024, 1)) MB)"

if ($Mode -ne 'board') {
  Write-Host ''; Write-Host '  In iCUE: your XENEON EDGE > widgets > + > Import, and pick from Start Menu > Edge Board > iCUE widgets:' -ForegroundColor Green
  Write-Host $(if ($Mode -eq 'icue') { '    our tiles (Clock and Weather, CPU, GPU, System) + Discord + Games (or Clock + Discord + Games), Button row' } else { '    Discord + Games, or Clock + Discord + Games' })
  if (-not $NoLaunch) { Start-Process explorer.exe "`"$InstallDir\icue-widgets\dist`"" }
}
Step '6. Done'
if (-not $NoLaunch) { Start-Process $wscript "`"$InstallDir\start-board.vbs`""; Write-Host '  Edge Board started: it appears on your touchscreen in a few seconds.' }
Write-Host ''
Write-Host '  Settings (town for the weather, which screen, every switch):  Start Menu > Edge Board > Edge Board settings'
Write-Host '  Game panels: tap Games on the board, then + Install games (or Start Menu > Game panels).'
Write-Host '  Wrong screen? Settings > Touchscreen. Touch lands on the wrong screen? Windows: Control Panel > Tablet PC Settings > Setup.'
Write-Host '  To remove: Start Menu > Edge Board > Uninstall, or Windows Settings > Apps.'
if (-not $Auto) { Read-Host '  Press Enter to close' | Out-Null }
