# Opens the SC Edge MFD customizer in its own window. Starts the panel service first if it isn't running.
#   powershell -ExecutionPolicy Bypass -File open-customizer.ps1
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$base = 'http://127.0.0.1:29430'
# Node: the copy shipped in .\runtime (shared folder) or one installed on the PC
$node = Join-Path $here 'runtime\node.exe'; if (-not (Test-Path $node)) { $node = 'node' }

$up = $false; try { Invoke-RestMethod "$base/api/state" -TimeoutSec 2 | Out-Null; $up = $true } catch {}
if (-not $up) {
  Start-Process -WindowStyle Hidden -FilePath $node -ArgumentList "`"$here\bridge.js`"" -WorkingDirectory $here
  for ($i = 0; $i -lt 40 -and -not $up; $i++) { Start-Sleep -Milliseconds 300; try { Invoke-RestMethod "$base/api/state" -TimeoutSec 2 | Out-Null; $up = $true } catch {} }
  if (-not $up) {
    Add-Type -AssemblyName System.Windows.Forms
    [System.Windows.Forms.MessageBox]::Show("The panel service did not start. See bridge.log in $here", 'SC Edge MFD') | Out-Null; exit 1
  }
}
# an app-style window (no tabs/address bar) in Chrome or Edge, with its own small profile
$browser = @("$env:ProgramFiles\Google\Chrome\Application\chrome.exe", "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe", "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe",
             "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe", "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
if ($browser) {
  Start-Process $browser -ArgumentList @("--app=$base/editor", "--user-data-dir=`"$(Join-Path $here 'cache\browser-editor')`"", '--window-size=1700,980', '--no-first-run', '--no-default-browser-check')
} else { Start-Process "$base/editor" }
