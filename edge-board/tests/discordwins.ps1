# List Discord's top-level windows (visible ones). Read-only test helper.

Add-Type @"
using System; using System.Runtime.InteropServices; using System.Text; using System.Collections.Generic;
public class DW { public delegate bool P(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(P p, IntPtr l);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [StructLayout(LayoutKind.Sequential)] public struct R { public int L,T,Ri,B; }
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out R r);
  [DllImport("user32.dll")] static extern IntPtr GetWindowLongPtr(IntPtr h, int i);
  public static List<string> List(HashSet<uint> pids) { var o = new List<string>();
    EnumWindows((h, l) => { uint p; GetWindowThreadProcessId(h, out p); if (!pids.Contains(p)) return true;
      var t = new StringBuilder(200); GetWindowText(h, t, 200); var c = new StringBuilder(200); GetClassName(h, c, 200); R r; GetWindowRect(h, out r);
      o.Add(String.Format("{0} pid {1} vis={2} ex=0x{3:X} [{4}] '{5}' {6},{7} {8}x{9}", h, p, IsWindowVisible(h), GetWindowLongPtr(h,-20).ToInt64(), c, t, r.L, r.T, r.Ri-r.L, r.B-r.T)); return true; }, IntPtr.Zero); return o; } }
"@
$pids = New-Object 'System.Collections.Generic.HashSet[uint32]'; Get-Process Discord | % { [void]$pids.Add([uint32]$_.Id) }
"MainWindowHandle per process: " + ((Get-Process Discord | ? { $_.MainWindowHandle -ne 0 } | % { "$($_.Id)->$($_.MainWindowHandle) '$($_.MainWindowTitle)'" }) -join ' | ')
[DW]::List($pids) | ? { $_ -match 'vis=True' }
