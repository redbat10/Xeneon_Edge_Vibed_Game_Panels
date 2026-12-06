# Point an RSI Launcher shortcut at launch-rsi-with-mfd.vbs (starts the Edge MFD, then the launcher).
# Backs up the original .lnk first; -Restore puts the newest backup back.
param([Parameter(Mandatory)][string]$Lnk, [switch]$Restore)
$ErrorActionPreference = 'Stop'
$proj = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$bk = Join-Path $proj 'cache\shortcut-backups'; New-Item -ItemType Directory -Force $bk | Out-Null
$tag = ($Lnk -replace '[:\\ ]', '_')
if ($Restore) {
  $b = Get-ChildItem $bk -Filter "$tag*.lnk" | Sort-Object LastWriteTime -Descending | Select-Object -First 1
  if (-not $b) { throw "no backup for $Lnk" }
  Copy-Item $b.FullName $Lnk -Force; "restored $Lnk from $($b.Name)"; exit
}
$exe = 'C:\Program Files\Roberts Space Industries\RSI Launcher\RSI Launcher.exe'
$sh = New-Object -ComObject WScript.Shell
$l = $sh.CreateShortcut($Lnk)
if ($l.TargetPath -like '*wscript.exe') { "already set: $Lnk"; exit }
Copy-Item $Lnk (Join-Path $bk ("$tag." + (Get-Date -Format 'yyyyMMdd-HHmmss') + '.lnk'))
$l.TargetPath = "$env:WINDIR\System32\wscript.exe"
$l.Arguments = '"' + (Join-Path $proj 'launch-rsi-with-mfd.vbs') + '"'
$l.IconLocation = "$exe,0"
$l.WorkingDirectory = Split-Path $exe
$l.Description = 'RSI Launcher + Edge MFD panel'
$l.Save()
$c = $sh.CreateShortcut($Lnk); "updated $Lnk -> $($c.TargetPath) $($c.Arguments) (icon $($c.IconLocation))"
