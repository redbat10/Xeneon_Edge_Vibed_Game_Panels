# =====================================================================================================
#  Edge Board - admin part of the temperatures/FPS setup (run ONCE, as administrator, by install.ps1)
# =====================================================================================================
#  Only does what the installer's questions said, each switch on its own:
#    -FirewallLhm          Windows Firewall rule "Block LHM web page from network" (inbound TCP 8085). LibreHardwareMonitor
#                          otherwise shares its sensor page with your whole home network.
#    -LhmExe <path>        with -LhmAtLogin: scheduled task "Edge Board - LibreHardwareMonitor" starts it at log-in
#                          (it needs admin to read sensors, so a normal Startup shortcut would ask every time).
#                          with -StartNow: starts it now.
#    -HwInfoExe <path>     with -HwInfoAtLogin: scheduled task "Edge Board - HWiNFO" starts HWiNFO at log-in and restarts it
#                          every 11 hours (free HWiNFO switches its sensor sharing off after 12 hours; a restart resets that).
#                          Also sets HWiNFO's own settings file: sensors only, Shared Memory Support on, minimized.
#    -PerfLogUser <user>   adds that user to the Windows group "Performance Log Users", so PresentMon can read frame times
#                          without admin (sign out and in once for it to take effect).
#    -RemoveTasks          (uninstall) removes the two scheduled tasks above. Programs themselves are not touched.
#    -ResultFile <path>    writes one line per step so the installer can show what happened.
# =====================================================================================================
param([switch]$FirewallLhm, [string]$LhmExe, [switch]$LhmAtLogin, [switch]$StartNow, [string]$HwInfoExe, [switch]$HwInfoAtLogin,
      [string]$PerfLogUser, [string]$TaskUser, [string]$RestartScript, [switch]$RemoveTasks, [string]$ResultFile)
$ErrorActionPreference = 'Stop'
$out = New-Object System.Collections.Generic.List[string]
function Ok($t) { $out.Add("OK    $t") } function Bad($t) { $out.Add("FAIL  $t") }
if (-not ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  Bad 'not running as administrator'; if ($ResultFile) { $out | Set-Content $ResultFile }; exit 1 }
$who = if ($TaskUser) { $TaskUser } else { "$env:USERDOMAIN\$env:USERNAME" }

if ($RemoveTasks) {
  foreach ($n in 'Edge Board - LibreHardwareMonitor', 'Edge Board - HWiNFO') {
    try { if (Get-ScheduledTask -TaskName $n -ErrorAction SilentlyContinue) { Unregister-ScheduledTask -TaskName $n -Confirm:$false; Ok "removed task $n" } } catch { Bad "remove task ${n}: $($_.Exception.Message)" } }
  $pf = Join-Path $env:ProgramFiles 'Edge Board'
  if (Test-Path $pf) { try { Get-Process LibreHardwareMonitor -ErrorAction SilentlyContinue | Where-Object { $_.Path -like "$pf\*" } | Stop-Process -Force; Start-Sleep 1   # our copy runs from there
           Remove-Item $pf -Recurse -Force; Ok "removed $pf" } catch { Bad "remove ${pf}: $($_.Exception.Message)" } }
}
if ($FirewallLhm) {
  try { if (-not (Get-NetFirewallRule -DisplayName 'Block LHM web page from network' -ErrorAction SilentlyContinue)) {
          New-NetFirewallRule -DisplayName 'Block LHM web page from network' -Direction Inbound -LocalPort 8085 -Protocol TCP -Action Block -Profile Any | Out-Null }
        Ok 'firewall rule: LibreHardwareMonitor page blocked from the network' } catch { Bad "firewall rule: $($_.Exception.Message)" }
}
if ($LhmExe -and $LhmAtLogin) {
  try { # the task runs it as admin, so it must run from a folder only admins can change (Program Files), not your user folder:
        # otherwise any program could swap the exe and get admin at your next log-in. A copy of LHM (and its settings) goes there.
        $lhmSafe = Join-Path $env:ProgramFiles 'Edge Board\LibreHardwareMonitor'
        New-Item -ItemType Directory -Force $lhmSafe | Out-Null
        if ((Split-Path $LhmExe).TrimEnd('\') -ne $lhmSafe) { Copy-Item (Join-Path (Split-Path $LhmExe) '*') $lhmSafe -Recurse -Force }   # already that copy: nothing to do
        $LhmExe = Join-Path $lhmSafe (Split-Path $LhmExe -Leaf)
        Ok "LibreHardwareMonitor copied to $lhmSafe (the log-in task starts this copy)"
        $a = New-ScheduledTaskAction -Execute $LhmExe -WorkingDirectory (Split-Path $LhmExe)
        $t = New-ScheduledTaskTrigger -AtLogOn -User $who
        $p = New-ScheduledTaskPrincipal -UserId $who -LogonType Interactive -RunLevel Highest
        $s = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero)
        Register-ScheduledTask -TaskName 'Edge Board - LibreHardwareMonitor' -Action $a -Trigger $t -Principal $p -Settings $s -Force `
          -Description 'Starts LibreHardwareMonitor at log-in for the Edge Board temperatures (set up by the Edge Board installer).' | Out-Null
        Ok 'LibreHardwareMonitor starts at log-in' } catch { Bad "LibreHardwareMonitor at log-in: $($_.Exception.Message)" }
}
if ($LhmExe -and $StartNow) {
  try { if (-not (Get-Process LibreHardwareMonitor -ErrorAction SilentlyContinue)) { Start-Process $LhmExe -WorkingDirectory (Split-Path $LhmExe) -WindowStyle Minimized }; Ok 'LibreHardwareMonitor started' }
  catch { Bad "start LibreHardwareMonitor: $($_.Exception.Message)" }
}
if ($HwInfoExe) {
  # HWiNFO's own settings file sits next to it; only edit it while HWiNFO is closed
  try { $ini = Join-Path (Split-Path $HwInfoExe) ([IO.Path]::GetFileNameWithoutExtension($HwInfoExe) + '.INI')
        Get-Process HWiNFO64, HWiNFO32 -ErrorAction SilentlyContinue | Stop-Process -Force; Start-Sleep 1
        $lines = New-Object System.Collections.Generic.List[string]
        if (Test-Path $ini) { $lines.AddRange([string[]]@(Get-Content $ini)) }
        if (-not ($lines | Where-Object { $_ -match '^\[Settings\]' })) { $lines.Insert(0, '[Settings]') }
        foreach ($kv in @('SensorsOnly=1', 'SensorsSM=1', 'MinimalizeMainWnd=1')) {
          $k = $kv.Split('=')[0]; $at = -1
          for ($i = 0; $i -lt $lines.Count; $i++) { if ($lines[$i] -match "^$k=") { $at = $i } }
          if ($at -ge 0) { $lines[$at] = $kv }                                                   # change the existing value
          else { $s0 = 0; for ($i = 0; $i -lt $lines.Count; $i++) { if ($lines[$i] -match '^\[Settings\]') { $s0 = $i } }; $lines.Insert($s0 + 1, $kv) }   # or add it under [Settings]
        }
        Set-Content $ini -Value $lines -Encoding ASCII
        Ok 'HWiNFO set to: sensors only, Shared Memory Support on, minimized' } catch { Bad "HWiNFO settings: $($_.Exception.Message)" }
  if ($HwInfoAtLogin -and $RestartScript) {
    try { $ps = Join-Path $env:WINDIR 'System32\WindowsPowerShell\v1.0\powershell.exe'
          # the task runs as admin, so its script must sit where only admins can change it (Program Files), not in your user folder
          $pf = Join-Path $env:ProgramFiles 'Edge Board'; New-Item -ItemType Directory -Force $pf | Out-Null
          $safe = Join-Path $pf 'restart-hwinfo.ps1'; Copy-Item $RestartScript $safe -Force
          $a = New-ScheduledTaskAction -Execute $ps -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$safe`" -Exe `"$HwInfoExe`""
          $t1 = New-ScheduledTaskTrigger -AtLogOn -User $who
          $t2 = New-ScheduledTaskTrigger -Once -At (Get-Date).AddHours(11) -RepetitionInterval (New-TimeSpan -Hours 11)
          $p = New-ScheduledTaskPrincipal -UserId $who -LogonType Interactive -RunLevel Highest
          $s = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 2)   # catch up a run missed while asleep
          Register-ScheduledTask -TaskName 'Edge Board - HWiNFO' -Action $a -Trigger @($t1, $t2) -Principal $p -Settings $s -Force `
            -Description 'Starts HWiNFO at log-in and restarts it every 11 hours so its free sensor sharing never times out (set up by the Edge Board installer).' | Out-Null
          Ok 'HWiNFO starts at log-in and restarts every 11 hours' } catch { Bad "HWiNFO task: $($_.Exception.Message)" }
  }
  if ($StartNow) { try { Start-Process $HwInfoExe -WorkingDirectory (Split-Path $HwInfoExe); Ok 'HWiNFO started' } catch { Bad "start HWiNFO: $($_.Exception.Message)" } }
}
if ($PerfLogUser) {
  try { $g = Get-LocalGroup -SID 'S-1-5-32-559'
        if (Get-LocalGroupMember -Group $g -ErrorAction SilentlyContinue | Where-Object { $_.Name -eq $PerfLogUser }) { Ok "$PerfLogUser already in $($g.Name)" }
        else { Add-LocalGroupMember -Group $g -Member $PerfLogUser; Ok "$PerfLogUser added to $($g.Name) (sign out and in once)" } }
  catch { Bad "Performance Log Users: $($_.Exception.Message)" }
}
if ($ResultFile) { $out | Set-Content $ResultFile } else { $out }
