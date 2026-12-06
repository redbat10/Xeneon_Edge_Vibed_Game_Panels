Add-Type @'
using System; using System.Runtime.InteropServices; using System.Text; using System.Collections.Generic;
public static class S {
  [DllImport("user32.dll")] public static extern IntPtr GetWindowLongPtr(IntPtr h, int i);
  [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr p, EnumProc cb, IntPtr l);
  public static List<string> Dump(string part) { var o = new List<string>();
    EnumWindows((h, l) => { var sb = new StringBuilder(256); GetWindowText(h, sb, 256);
      if (IsWindowVisible(h) && sb.ToString().Contains(part)) {
        o.Add(string.Format("TOP {0} style={1:X} ex={2:X} '{3}'", h, GetWindowLongPtr(h,-16).ToInt64(), GetWindowLongPtr(h,-20).ToInt64(), sb));
        EnumChildWindows(h, (c, l2) => { var cn = new StringBuilder(128); GetClassName(c, cn, 128); o.Add(string.Format("  child {0} {1} ex={2:X}", c, cn, GetWindowLongPtr(c,-20).ToInt64())); return true; }, IntPtr.Zero); }
      return true; }, IntPtr.Zero); return o; }
}
'@
[S]::Dump('SC Edge MFD')
