# Restarts the SC Panel Stream Deck plugin (Stream Deck starts it again by itself within a few seconds)
$me = $PID
Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" | Where-Object { $_.ProcessId -ne $me -and $_.CommandLine -match 'scpanel\.sdPlugin' } |
  ForEach-Object { "restart plugin $($_.ProcessId)"; Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
'done'
