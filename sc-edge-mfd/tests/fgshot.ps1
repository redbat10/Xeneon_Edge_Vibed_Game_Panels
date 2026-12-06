# Screenshot of the current foreground window only (to see dialogs), plus its title/process.
Add-Type -AssemblyName System.Drawing
Add-Type @'
using System; using System.Runtime.InteropServices; using System.Text;
public static class FG { [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out R r);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
  public struct R { public int L, T, Ri, B; } }
'@
$h = [FG]::GetForegroundWindow(); $r = New-Object FG+R; [FG]::GetWindowRect($h, [ref]$r) | Out-Null
$sb = New-Object Text.StringBuilder 256; [FG]::GetWindowText($h, $sb, 256) | Out-Null
$procId = 0; [FG]::GetWindowThreadProcessId($h, [ref]$procId) | Out-Null
"title: " + $sb + " | process: " + (Get-Process -Id $procId).ProcessName + " | rect: $($r.L),$($r.T) $($r.Ri-$r.L)x$($r.B-$r.T)"
$w = [Math]::Max(50, $r.Ri - $r.L); $hh = [Math]::Max(50, $r.B - $r.T)
$bmp = New-Object Drawing.Bitmap $w, $hh; $g = [Drawing.Graphics]::FromImage($bmp); $g.CopyFromScreen($r.L, $r.T, 0, 0, $bmp.Size)
$out = Join-Path $PSScriptRoot 'shots\foreground.png'; $bmp.Save($out); $out
