# SC Edge MFD - first-time setup. Asks before every change; safe to run again any time.
#   Double-click SETUP.cmd (or: powershell -ExecutionPolicy Bypass -File setup.ps1)
# -Auto answers every question with its default (for testing); -NoDownloads skips anything from the internet;
# -NoChanges skips the steps that change Windows or game settings.
param([switch]$Auto, [switch]$NoDownloads, [switch]$NoChanges)
$Ask = -not $Auto
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $here
$node = Join-Path $here 'runtime\node.exe'; if (-not (Test-Path $node)) { $node = 'node' }
function Q($text, $default = 'y') {
  if (-not $Ask) { Write-Host "$text [$default]"; return $default -eq 'y' }
  $a = Read-Host "$text [$(if ($default -eq 'y') {'Y/n'} else {'y/N'})]"
  if ([string]::IsNullOrWhiteSpace($a)) { $a = $default }
  return $a.Trim().ToLower().StartsWith('y')
}
function Step($t) { Write-Host ''; Write-Host "== $t" -ForegroundColor Cyan }
function NodeRun { & $node @args; if ($LASTEXITCODE) { Write-Host "  (that step reported a problem, see above)" -ForegroundColor Yellow } }

Write-Host 'SC EDGE MFD - SETUP' -ForegroundColor Cyan
Write-Host 'Unofficial Star Citizen fan project, not affiliated with Cloud Imperium Games.'
Write-Host 'Nothing is changed without asking. Run this again any time.'

Step '1. Node.js (runs the panel service)'
try { $v = & $node --version; Write-Host "  OK: Node $v ($node)" } catch { Write-Host '  Node.js not found. The shared folder should contain runtime\node.exe.' -ForegroundColor Red; exit 1 }

Step '2. Star Citizen folder'
$sc = (& $node scdir.js).Trim()
$ok = (& $node -e "process.stdout.write(String(require('./scdir').ok(process.argv[1])))" $sc) -eq 'true'
if ($ok) { Write-Host "  Found: $sc" }
else {
  Write-Host "  Not found automatically." -ForegroundColor Yellow
  if ($Ask) { $sc = Read-Host '  Paste the folder that contains LIVE (for example C:\Program Files\Roberts Space Industries\StarCitizen)' }
  $ok = (& $node -e "process.stdout.write(String(require('./scdir').ok(process.argv[1])))" $sc) -eq 'true'
  if ($ok) { & $node -e "require('./scdir').saveSetting('scDir', process.argv[1])" $sc; Write-Host "  Saved: $sc" } else { Write-Host '  Still not found; the panel will keep looking each time it starts.' -ForegroundColor Yellow }
}
$channels = @(); if ($ok) { $channels = @(@('LIVE', 'PTU', 'EPTU', 'TECH-PREVIEW') | Where-Object { Test-Path (Join-Path $sc "$_\Bin64\StarCitizen.exe") }) }   # @(): one match must stay a list, not the text "LIVE"
if ($channels) { Write-Host "  Game versions: $($channels -join ', ')" }

Step '3. XENEON EDGE'
Add-Type -AssemblyName System.Windows.Forms
# real pixel sizes (otherwise a scaled main screen can look like 2560x720)
Add-Type -Namespace W -Name Dpi -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetProcessDPIAware();'; [W.Dpi]::SetProcessDPIAware() | Out-Null
$edge = [System.Windows.Forms.Screen]::AllScreens | Where-Object { ($_.Bounds.Width -eq 2560 -and $_.Bounds.Height -eq 720) -or ($_.Bounds.Width -eq 720 -and $_.Bounds.Height -eq 2560) }
if ($edge) { Write-Host "  Found as a Windows display at $($edge.Bounds.X),$($edge.Bounds.Y). The panel can show as a window on it." }
else { Write-Host '  Not seen as a Windows display. Use the iCUE widget instead (customizer > Display > iCUE widget, then Export iCUE widget).' -ForegroundColor Yellow }

Step '4. Icons and ship pictures'
if ($ok -and (Q '  Copy Star Citizen''s own HUD icons from your game files? (read-only, no download)')) { NodeRun tools\get-game-icons.js $channels[0] }
if (-not $NoDownloads) {
  if (Q '  Download component icons + maker badges (GitHub: Star Citizen Wikis) and vitals icons (game-icons.net, CC BY)? about 0.3 MB') { NodeRun tools\get-icons.js }
  if (Test-Path (Join-Path $PSScriptRoot 'icons\ships\index.json')) {
    if (Q '  Ship pictures are included. Check FleetYards.net for ships added since, and download only those?' 'n') { NodeRun tools\get-ships.js } }
  elseif (Q '  Download ship pictures (top + side view for each ship) from FleetYards.net? about 20 MB; without them the SHIP page has no picture') { NodeRun tools\get-ships.js }
}
NodeRun tools\clean-icons.js

if (-not $NoChanges) {
  Step '5. Game telemetry (live data: page switching, lights, vitals, ship status)'
  Write-Host '  Star Citizen only sends live data to programs on your PC when this Windows setting is on:'
  Write-Host '    GRPC_CLIENT_SERVER_ENABLED = true   (a user environment variable, removable any time)'
  if ([Environment]::GetEnvironmentVariable('GRPC_CLIENT_SERVER_ENABLED', 'User') -eq 'true') { Write-Host '  Already on.' }
  elseif (Q '  Turn it on now? (restart the RSI Launcher afterwards)') { [Environment]::SetEnvironmentVariable('GRPC_CLIENT_SERVER_ENABLED', 'true', 'User'); Write-Host '  On.' }

  Step '6. Keyboard keys for the buttons'
  Write-Host '  Buttons press keyboard keys in the game. Buttons whose action has no key get a spare one'
  Write-Host '  (Right Ctrl / Right Alt combos). Your own binds are backed up first; joystick binds are never touched.'
  Write-Host '  (Or import share-keys\layout_SC_Edge_MFD_exported.xml in game - but that REPLACES your keyboard binds.)'
  if ($channels -and (Get-Process StarCitizen -ErrorAction SilentlyContinue)) { Write-Host '  Star Citizen is running: close it and run setup again for this step.' -ForegroundColor Yellow }
  elseif ($channels -and (Q "  Add the spare keys now for $($channels -join ' and ')?")) { NodeRun tools\setup-keys.js @channels --apply }

  Step '7. Shortcuts'
  $w = New-Object -ComObject WScript.Shell
  $desk = [Environment]::GetFolderPath('Desktop'); $startup = [Environment]::GetFolderPath('Startup')
  function Lnk($file, $vbs, $desc, $icon) { $s = $w.CreateShortcut($file); $s.TargetPath = "$env:WINDIR\System32\wscript.exe"; $s.Arguments = "`"$here\$vbs`""; $s.WorkingDirectory = $here; $s.Description = $desc; if ($icon -and (Test-Path ($icon -replace ',\d+$', ''))) { $s.IconLocation = $icon }; $s.Save(); Write-Host "  Made: $file" }
  $rsiIcon = "$env:ProgramFiles\Roberts Space Industries\RSI Launcher\RSI Launcher.exe,0"
  if (Q '  Desktop shortcut "SC Edge MFD + RSI Launcher" (starts the panel, then the launcher)?') { Lnk "$desk\SC Edge MFD + RSI Launcher.lnk" 'launch-rsi-with-mfd.vbs' 'Start the Edge panel and the RSI Launcher' $rsiIcon }
  if (Q '  Desktop shortcut "Edge MFD Customizer"?') { Lnk "$desk\Edge MFD Customizer.lnk" 'open-customizer.vbs' 'Customize the SC Edge MFD panel' '' }
  if (Q '  Ctrl+Alt+E mouse jump between main screen and Edge, starting with Windows?' 'n') { Lnk "$startup\Edge Cursor Swap.lnk" 'cursor-swap.vbs' 'Ctrl+Alt+E moves the mouse to/from the Edge' ''; Start-Process wscript.exe "`"$here\cursor-swap.vbs`"" }
}

Step 'Done'
Write-Host '  Start: "SC Edge MFD + RSI Launcher" shortcut (or start-panel.cmd). Customize: "Edge MFD Customizer".'
Write-Host '  Everything is in README.md. Moving Discord, the hotkey, page switching and more can be switched off in the customizer.'
if ($Ask) { Read-Host '  Press Enter to close' | Out-Null }
