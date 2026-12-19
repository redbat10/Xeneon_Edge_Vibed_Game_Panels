# Stops a REAL (not mock) SC panel bridge started from this folder. -Mock stops the mock one instead.
param([switch]$Mock)
$me = $PID
Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" | Where-Object { $_.ProcessId -ne $me -and $_.CommandLine -match 'bridge\.js' -and $_.CommandLine -notmatch 'Edge Board' -and (($_.CommandLine -match '--mock') -eq [bool]$Mock) } |
  ForEach-Object { "stop bridge $($_.ProcessId): $($_.CommandLine)"; Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
'done'
