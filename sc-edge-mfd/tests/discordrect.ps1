Add-Type @'
using System; using System.Runtime.InteropServices;
public static class DR { [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out R r);
  [DllImport("user32.dll")] public static extern bool IsZoomed(IntPtr h); [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetWindowLongPtr(IntPtr h, int i);
  public struct R { public int L, T, Ri, B; } }
'@
$d = Get-Process Discord -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
if (-not $d) { 'Discord window: none'; exit }
$h = $d.MainWindowHandle; $r = New-Object DR+R; [DR]::GetWindowRect($h, [ref]$r) | Out-Null
$top = ([DR]::GetWindowLongPtr($h, -20).ToInt64() -band 8) -ne 0
"Discord: $($r.L),$($r.T) $($r.Ri-$r.L)x$($r.B-$r.T) max=$([DR]::IsZoomed($h)) min=$([DR]::IsIconic($h)) topmost=$top"
