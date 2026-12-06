# Test: move Discord over one third of the Edge (left|middle|right), or put it back (restore).
#   powershell -File discord-slot.ps1 right   |   ... restore
param([string]$Slot = 'right')
Add-Type -AssemblyName System.Windows.Forms
Add-Type @'
using System; using System.Runtime.InteropServices;
public static class DW {
  public struct RECT { public int L, T, R, B; }
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] public static extern bool IsZoomed(IntPtr h);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int hh, uint f);
}
'@
[DW]::SetProcessDPIAware() | Out-Null
$save = Join-Path $PSScriptRoot '..\cache\discord-home.txt'
$p = Get-Process Discord -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne [IntPtr]::Zero } | Select-Object -First 1
if (-not $p) { 'Discord window not found'; exit 1 }
$h = $p.MainWindowHandle
if ($Slot -eq 'restore') {
  if (-not (Test-Path $save)) { 'no saved position'; exit 1 }
  $v = (Get-Content $save) -split ','
  [DW]::SetWindowPos($h, [IntPtr]1, [int]$v[0], [int]$v[1], [int]$v[2], [int]$v[3], 0x0040) | Out-Null   # back to normal z-order
  if ($v[4] -eq 'True') { [DW]::ShowWindow($h, 3) | Out-Null }
  "Discord back at $($v[0]),$($v[1]) $($v[2])x$($v[3])"; exit
}
$edge = [System.Windows.Forms.Screen]::AllScreens | Where-Object { $_.Bounds.Width -eq 2560 -and $_.Bounds.Height -eq 720 } | Select-Object -First 1
if (-not $edge) { 'Edge not found as a display'; exit 1 }
$r = New-Object DW+RECT; [DW]::GetWindowRect($h, [ref]$r) | Out-Null
if (-not (Test-Path $save)) { "$($r.L),$($r.T),$($r.R - $r.L),$($r.B - $r.T),$([DW]::IsZoomed($h))" | Set-Content $save }
$b = $edge.Bounds; $w = [int]($b.Width / 3); $i = @{ left = 0; middle = 1; right = 2 }[$Slot]
$x = $b.X + $i * $w; if ($Slot -eq 'right') { $w = $b.Right - $x }
[DW]::ShowWindow($h, 9) | Out-Null   # un-maximize
[DW]::SetWindowPos($h, [IntPtr](-1), $x, $b.Y, $w, $b.Height, 0x0040) | Out-Null   # topmost, over iCUE
$r2 = New-Object DW+RECT; [DW]::GetWindowRect($h, [ref]$r2) | Out-Null
"Discord now at $($r2.L),$($r2.T) $($r2.R - $r2.L)x$($r2.B - $r2.T) (Edge $($b.X),$($b.Y) $($b.Width)x$($b.Height))"
