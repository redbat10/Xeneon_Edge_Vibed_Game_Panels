# Lists every screen as the board host sees it (physical pixels), its scaling, and whether Windows maps a touchscreen to it.
#   powershell -File tests\screens.ps1
Add-Type -AssemblyName System.Windows.Forms
Add-Type @'
using System; using System.Runtime.InteropServices; using System.Collections.Generic;
public static class Scr {
  [DllImport("user32.dll")] public static extern IntPtr SetProcessDpiAwarenessContext(IntPtr v);
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] public struct PDI {
    public uint displayOrientation; public IntPtr device; public int pointerDeviceType; public IntPtr monitor;
    public uint startingCursorId; public ushort maxActiveContacts; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 520)] public string productString; }
  [DllImport("user32.dll")] static extern bool GetPointerDevices(ref uint count, [Out] PDI[] d);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] public struct MIX { public int cb; public RECT mon, work; public uint flags; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string dev; }
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool GetMonitorInfo(IntPtr m, ref MIX i);
  [DllImport("shcore.dll")] static extern int GetDpiForMonitor(IntPtr m, int t, out uint x, out uint y);
  [DllImport("user32.dll")] static extern IntPtr MonitorFromPoint(POINT p, uint f);
  public struct POINT { public int X, Y; }
  public static List<string> Touch() {   // device names of screens that have a touchscreen mapped to them
    var r = new List<string>(); uint n = 0; GetPointerDevices(ref n, null); if (n == 0) return r;
    var a = new PDI[n]; if (!GetPointerDevices(ref n, a)) return r;
    foreach (var d in a) if (d.pointerDeviceType == 3) { var i = new MIX(); i.cb = Marshal.SizeOf(typeof(MIX)); if (GetMonitorInfo(d.monitor, ref i)) r.Add(i.dev + " <- " + d.productString); }
    return r; }
  public static uint Dpi(int x, int y) { var p = new POINT(); p.X = x; p.Y = y; uint dx, dy; GetDpiForMonitor(MonitorFromPoint(p, 2), 0, out dx, out dy); return dx; }
}
'@
[Scr]::SetProcessDpiAwarenessContext([IntPtr](-4)) | Out-Null
foreach ($s in [System.Windows.Forms.Screen]::AllScreens) {
  $b = $s.Bounds; $dpi = [Scr]::Dpi($b.X + 5, $b.Y + 5)
  "{0}  {1}x{2} at {3},{4}  scaling {5}%  primary={6}" -f $s.DeviceName, $b.Width, $b.Height, $b.X, $b.Y, [int]($dpi * 100 / 96), $s.Primary
}
'touch screens: ' + (([Scr]::Touch()) -join ' | ')
