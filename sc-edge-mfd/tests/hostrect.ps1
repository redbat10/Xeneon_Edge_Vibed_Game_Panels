# Prints the panel host window's position/size and whether it is visible (read-only).
Add-Type @'
using System; using System.Runtime.InteropServices; using System.Text;
public static class HR {
  public struct RECT { public int L, T, R, B; }
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr FindWindow(string c, string t);
}
'@
$h = [HR]::FindWindow($null, 'SC Edge MFD Host')
if ($h -eq [IntPtr]::Zero) { 'host window: not found'; exit }
$r = New-Object HR+RECT; [HR]::GetWindowRect($h, [ref]$r) | Out-Null
"host visible=$([HR]::IsWindowVisible($h)) x=$($r.L) y=$($r.T) w=$($r.R - $r.L) h=$($r.B - $r.T)"
