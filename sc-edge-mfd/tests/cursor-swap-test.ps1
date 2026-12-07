# Real test of the Ctrl+Alt+E helper (cursor-swap.ps1): restarts it, presses Ctrl+Alt+E and checks the mouse really
# jumps to the Edge and back, then simulates a hang and checks the watchdog starts a fresh copy that works.
# Moves your mouse; run it when nothing is in the middle of a drag.   powershell -File tests\cursor-swap-test.ps1 [-NoHang]
param([switch]$NoHang)
$here = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
Add-Type -AssemblyName System.Windows.Forms
Add-Type @"
using System; using System.Runtime.InteropServices; using System.Collections.Generic;
public class CST { [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte sc, uint f, UIntPtr e);
  public delegate bool P(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(P p, IntPtr l);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, int m, IntPtr w, IntPtr l);
  public static List<IntPtr> Of(uint pid) { var o = new List<IntPtr>(); EnumWindows((h, l) => { uint p; GetWindowThreadProcessId(h, out p); if (p == pid) o.Add(h); return true; }, IntPtr.Zero); return o; } }
"@
$fails = 0
function ok($name, $c, $x) { if (-not $c) { $script:fails++ }; '{0} {1} {2}' -f ($(if ($c) { 'PASS' } else { 'FAIL' })), $name, $x }
function helper { Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | ? { $_.CommandLine -like '*-File*cursor-swap.ps1*' } }
function press { [CST]::keybd_event(0x11,0,0,[UIntPtr]::Zero); [CST]::keybd_event(0x12,0,0,[UIntPtr]::Zero); Start-Sleep -Milliseconds 50
  [CST]::keybd_event(0x45,0,0,[UIntPtr]::Zero); Start-Sleep -Milliseconds 80; [CST]::keybd_event(0x45,0,2,[UIntPtr]::Zero)
  [CST]::keybd_event(0x12,0,2,[UIntPtr]::Zero); [CST]::keybd_event(0x11,0,2,[UIntPtr]::Zero); Start-Sleep -Milliseconds 400 }
function onEdge { $p = [System.Windows.Forms.Cursor]::Position; return ($p.Y -ge 1440 -and $p.X -lt 0) }
function swapTest($tag) { $a = onEdge; press; $b = onEdge; press; $c = onEdge
  ok "$tag Ctrl+Alt+E jumps the mouse to the other screen" ($a -ne $b) ''; ok "$tag ...and back again" ($a -eq $c) '' }

helper | % { Stop-Process -Id $_.ProcessId -Force }; Start-Sleep 1
Start-Process powershell.exe -WindowStyle Hidden -ArgumentList '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ('"' + (Join-Path $here 'cursor-swap.ps1') + '"'), '-Test'; Start-Sleep 6
$h = @(helper); ok 'one copy running' ($h.Count -eq 1) ("pids " + ($h.ProcessId -join ','))
Start-Process wscript.exe ('"' + (Join-Path $here 'cursor-swap.vbs') + '"'); Start-Sleep 5
ok 'a second start does not make a second copy' (@(helper).Count -eq 1) ''
swapTest 'fresh:'
if (-not $NoHang) {
  $old = (helper).ProcessId
  [CST]::Of([uint32]$old) | % { [void][CST]::PostMessage($_, 0x8000 + 0x52, [IntPtr]0x7E57, [IntPtr]::Zero) }
  'simulating a hang, waiting for the watchdog (two missed pings, up to 45 s)...'
  $new = $null; for ($i = 0; $i -lt 45; $i++) { Start-Sleep 1; $n = @(helper) | ? { $_.ProcessId -ne $old }; if ($n -and -not (Get-Process -Id $old -ErrorAction SilentlyContinue)) { $new = $n; break } }
  ok 'watchdog replaced the stuck copy' ($null -ne $new) ("after ~$i s")
  Start-Sleep 6; ok 'still exactly one copy' (@(helper).Count -eq 1) ''
  swapTest 'after restart:'
  $log = Get-Content (Join-Path $here 'cache\cursor-swap.log') -Tail 6; ok 'log says why' (($log -join ' ') -match 'stopped answering') ''
}
if ($fails) { "$fails FAILED" } else { 'ALL PASS' }
