# Restarts HWiNFO (used by the "Edge Board - HWiNFO" scheduled task at log-in and every 11 hours): free HWiNFO switches its
# Shared Memory Support off after 12 hours of running, and a fresh start turns it back on. Readings blink for a few seconds.
#   powershell -File restart-hwinfo.ps1 -Exe "C:\Program Files\HWiNFO64\HWiNFO64.EXE"
param([Parameter(Mandatory)][string]$Exe)
Get-Process HWiNFO64, HWiNFO32 -ErrorAction SilentlyContinue | ForEach-Object { $_.CloseMainWindow() | Out-Null }
Start-Sleep 3
Get-Process HWiNFO64, HWiNFO32 -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep 1
if (Test-Path $Exe) { Start-Process $Exe -WorkingDirectory (Split-Path $Exe) }
