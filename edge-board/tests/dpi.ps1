# Each screen: size, position and Windows display scaling. Read-only.

Add-Type @"
using System; using System.Runtime.InteropServices; using System.Collections.Generic;
public class Dpi { [DllImport("shcore.dll")] public static extern int GetDpiForMonitor(IntPtr m, int t, out uint x, out uint y);
  public delegate bool P(IntPtr m, IntPtr d, ref R r, IntPtr l); [StructLayout(LayoutKind.Sequential)] public struct R { public int L,T,Ri,B; }
  [DllImport("user32.dll")] public static extern bool EnumDisplayMonitors(IntPtr d, IntPtr c, P p, IntPtr l);
  [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr v);
  public static List<string> All() { SetProcessDpiAwarenessContext(new IntPtr(-4)); var o = new List<string>();
    EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, (IntPtr m, IntPtr d, ref R r, IntPtr l) => { uint x, y; GetDpiForMonitor(m, 0, out x, out y);
      o.Add((r.Ri - r.L) + "x" + (r.B - r.T) + " at " + r.L + "," + r.T + "  scaling " + (x * 100 / 96) + "%"); return true; }, IntPtr.Zero); return o; } }
"@
[Dpi]::All()
