# Is the Edge Board host window there and visible?  powershell -File tests\hostvis.ps1
param([string]$Title = 'Edge Board Host')
Add-Type @'
using System; using System.Runtime.InteropServices; using System.Text;
public static class HV {
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc cb, IntPtr l);
  public static string Check(string title) { string r = "host window: not found";
    EnumWindows((h, l) => { var sb = new StringBuilder(256); GetWindowText(h, sb, 256); if (sb.ToString() == title) { r = "host window visible: " + IsWindowVisible(h); return false; } return true; }, IntPtr.Zero); return r; }
}
'@
[HV]::Check($Title)
