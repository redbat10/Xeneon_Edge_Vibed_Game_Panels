# Where is a process's main window?  powershell -File tests\winrect.ps1 [Discord]
param([string]$Name = 'Discord')
Add-Type @'
using System; using System.Runtime.InteropServices;
public static class WR { [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out R r); public struct R { public int L, T, Rr, B; }
  [DllImport("user32.dll")] public static extern bool IsZoomed(IntPtr h); }
'@
Get-Process $Name -ErrorAction SilentlyContinue | Where-Object MainWindowHandle -ne 0 | ForEach-Object {
  $r = New-Object WR+R; [WR]::GetWindowRect($_.MainWindowHandle, [ref]$r) | Out-Null
  "$Name window: $($r.L),$($r.T) to $($r.Rr),$($r.B)  maximized=$([WR]::IsZoomed($_.MainWindowHandle))" }
