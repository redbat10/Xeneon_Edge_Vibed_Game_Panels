# Prints the window that has the keyboard right now (title + program).
#   powershell -File tests\fg.ps1
Add-Type @'
using System; using System.Runtime.InteropServices; using System.Text;
public static class FgNow { [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p); }
'@
$h = [FgNow]::GetForegroundWindow(); $sb = New-Object Text.StringBuilder 256; [FgNow]::GetWindowText($h, $sb, 256) | Out-Null
$p = 0; [FgNow]::GetWindowThreadProcessId($h, [ref]$p) | Out-Null
"'$sb' ($((Get-Process -Id $p -ErrorAction SilentlyContinue).ProcessName))"
