# DDC/CI brightness/contrast on the XENEON EDGE through Windows' own monitor API (dxva2.dll). No install.
#   ddc.ps1                 -> read brightness + contrast (read-only)
#   ddc.ps1 -Brightness 60  -> set brightness (0-100)
param([int]$Brightness = -1, [int]$Contrast = -1)
Add-Type @'
using System; using System.Runtime.InteropServices; using System.Collections.Generic;
public static class Ddc {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] public struct PM { public IntPtr h; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string d; }
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
  delegate bool EnumProc(IntPtr m, IntPtr dc, ref RECT r, IntPtr p);
  [DllImport("user32.dll")] static extern bool EnumDisplayMonitors(IntPtr dc, IntPtr clip, EnumProc f, IntPtr p);
  [DllImport("dxva2.dll")] static extern bool GetNumberOfPhysicalMonitorsFromHMONITOR(IntPtr m, out uint n);
  [DllImport("dxva2.dll")] static extern bool GetPhysicalMonitorsFromHMONITOR(IntPtr m, uint n, [Out] PM[] a);
  [DllImport("dxva2.dll")] static extern bool DestroyPhysicalMonitors(uint n, PM[] a);
  [DllImport("dxva2.dll")] static extern bool GetVCPFeatureAndVCPFeatureReply(IntPtr h, byte code, IntPtr t, out uint cur, out uint max);
  [DllImport("dxva2.dll")] static extern bool SetVCPFeature(IntPtr h, byte code, uint v);
  [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
  public static string Run(int bright, int contrast) {
    SetProcessDPIAware(); var outp = new List<string>(); IntPtr edge = IntPtr.Zero;
    EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, (IntPtr m, IntPtr dc, ref RECT r, IntPtr p) => { if (r.R - r.L == 2560 && r.B - r.T == 720) edge = m; return true; }, IntPtr.Zero);
    if (edge == IntPtr.Zero) return "Edge (2560x720) not found";
    uint n; GetNumberOfPhysicalMonitorsFromHMONITOR(edge, out n); var a = new PM[n]; GetPhysicalMonitorsFromHMONITOR(edge, n, a);
    foreach (var pm in a) {
      uint c, mx;
      if (bright >= 0) outp.Add("set brightness " + bright + ": " + SetVCPFeature(pm.h, 0x10, (uint)bright));
      if (contrast >= 0) outp.Add("set contrast " + contrast + ": " + SetVCPFeature(pm.h, 0x12, (uint)contrast));
      bool okB = GetVCPFeatureAndVCPFeatureReply(pm.h, 0x10, IntPtr.Zero, out c, out mx); outp.Add("'" + pm.d + "' brightness: " + (okB ? c + "/" + mx : "no answer (error " + Marshal.GetLastWin32Error() + ")"));
      bool okC = GetVCPFeatureAndVCPFeatureReply(pm.h, 0x12, IntPtr.Zero, out c, out mx); outp.Add("contrast: " + (okC ? c + "/" + mx : "no answer"));
    }
    DestroyPhysicalMonitors(n, a); return string.Join("\n", outp);
  }
}
'@
[Ddc]::Run($Brightness, $Contrast)
