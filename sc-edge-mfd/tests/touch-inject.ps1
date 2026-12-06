# Simulates one finger tap (real touch input, like the Edge's touchscreen) at screen X,Y and reports whether the mouse cursor moved.
param([int]$X, [int]$Y)
Add-Type -AssemblyName System.Windows.Forms
Add-Type @'
using System; using System.Runtime.InteropServices; using System.Threading;
public static class TI {
  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int x, y; }
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int l, t, r, b; }
  [StructLayout(LayoutKind.Sequential)] public struct POINTER_INFO { public uint type, id, frameId, flags; public IntPtr src, hwnd; public POINT pix, him, pixRaw, himRaw; public uint time, hist; public int inputData; public uint keys; public ulong perf; public int btn; }
  [StructLayout(LayoutKind.Sequential)] public struct POINTER_TOUCH_INFO { public POINTER_INFO pi; public uint touchFlags, touchMask; public RECT contact, contactRaw; public uint orientation, pressure; }
  [DllImport("user32.dll", SetLastError=true)] static extern bool InitializeTouchInjection(uint max, uint mode);
  [DllImport("user32.dll", SetLastError=true)] static extern bool InjectTouchInput(uint n, POINTER_TOUCH_INFO[] c);
  static bool Send(int x, int y, uint flags) {
    var c = new POINTER_TOUCH_INFO[1]; c[0].pi.type = 2; c[0].pi.id = 0; c[0].pi.pix.x = x; c[0].pi.pix.y = y; c[0].pi.flags = flags;
    c[0].touchMask = 0x7; c[0].contact.l = x - 2; c[0].contact.r = x + 2; c[0].contact.t = y - 2; c[0].contact.b = y + 2; c[0].pressure = 512; c[0].orientation = 90;
    return InjectTouchInput(1, c); }
  public static string Tap(int x, int y) {
    if (!InitializeTouchInjection(1, 1)) return "init failed " + Marshal.GetLastWin32Error();
    bool a = Send(x, y, 0x2 | 0x4 | 0x10000);           // INRANGE|INCONTACT|DOWN
    Thread.Sleep(60);
    bool b = Send(x, y, 0x2 | 0x4 | 0x20000);           // UPDATE
    Thread.Sleep(60);
    bool c = Send(x, y, 0x40000);                       // UP
    return "down=" + a + " update=" + b + " up=" + c + (a && c ? "" : " err " + Marshal.GetLastWin32Error()); }
}
'@
$before = [System.Windows.Forms.Cursor]::Position
"cursor before: $before"
[TI]::Tap($X, $Y)
Start-Sleep -Milliseconds 500
"cursor after:  " + [System.Windows.Forms.Cursor]::Position
