# Test helper: publishes a FAKE HWiNFO shared memory block (same layout as HWiNFO's) under a local name, so the board's
# HWiNFO reader can be tested on a PC without HWiNFO. Holds it for -Seconds, then exits.
#   powershell -File tests\hwinfo-fake.ps1 [-Name Local\EBTest_HWiNFO] [-Seconds 30] [-Expired]
param([string]$Name = 'Local\EBTest_HWiNFO', [int]$Seconds = 30, [switch]$Expired)
Add-Type @'
using System; using System.Runtime.InteropServices; using System.Text;
public static class FakeHw {
  [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)] static extern IntPtr CreateFileMapping(IntPtr f, IntPtr sa, uint prot, uint hi, uint lo, string name);
  [DllImport("kernel32.dll", SetLastError = true)] static extern IntPtr MapViewOfFile(IntPtr h, uint access, uint hi, uint lo, UIntPtr n);
  static void S(IntPtr p, int off, string s, int n) { var b = new byte[n]; var x = Encoding.ASCII.GetBytes(s); Array.Copy(x, b, Math.Min(x.Length, n - 1)); Marshal.Copy(b, 0, p + off, n); }
  public static IntPtr Make(string name, bool expired) {
    string[] sensors = { "CPU [#0]: AMD Ryzen 9 7900X: Enhanced", "DIMM #1 [BANK 0/Channel A] (SPD Hub)", "DIMM #2 [BANK 0/Channel B] (SPD Hub)",
                         "S.M.A.R.T.: Samsung SSD 990 PRO 2TB", "PresentMon" };
    object[][] r = {   // sensor index, type, label, unit, value
      new object[] { 0, 1, "CPU (Tctl/Tdie)", "C", 61.5 }, new object[] { 0, 1, "CPU CCD1 (Tdie)", "C", 55.25 }, new object[] { 0, 1, "CPU CCD2 (Tdie)", "C", 42.0 },
      new object[] { 0, 7, "Total CPU Usage", "%", 12.5 }, new object[] { 1, 1, "SPD Hub Temperature", "C", 38.5 }, new object[] { 2, 1, "SPD Hub Temperature", "C", 40.0 },
      new object[] { 3, 1, "Drive Temperature", "C", 44.0 }, new object[] { 4, 8, "Framerate (Presented)", "FPS", 143.7 }, new object[] { 4, 8, "Frame Time", "ms", 6.96 } };
    int sSize = 264, rSize = 316, sOff = 44, rOff = sOff + sensors.Length * sSize, total = rOff + r.Length * rSize;
    IntPtr h = CreateFileMapping(new IntPtr(-1), IntPtr.Zero, 4, 0, (uint)total, name);
    IntPtr v = MapViewOfFile(h, 2, 0, 0, UIntPtr.Zero);
    Marshal.WriteInt32(v, 0, expired ? 0x44414544 : 0x53695748); Marshal.WriteInt32(v, 4, 2); Marshal.WriteInt32(v, 8, 1); Marshal.WriteInt64(v, 12, DateTime.UtcNow.Ticks);
    Marshal.WriteInt32(v, 20, sOff); Marshal.WriteInt32(v, 24, sSize); Marshal.WriteInt32(v, 28, sensors.Length);
    Marshal.WriteInt32(v, 32, rOff); Marshal.WriteInt32(v, 36, rSize); Marshal.WriteInt32(v, 40, r.Length);
    for (int i = 0; i < sensors.Length; i++) { IntPtr e = v + sOff + i * sSize; Marshal.WriteInt32(e, 0, 0xF000 + i); S(e, 8, sensors[i], 128); }
    for (int i = 0; i < r.Length; i++) { IntPtr e = v + rOff + i * rSize;
      Marshal.WriteInt32(e, 0, (int)r[i][1]); Marshal.WriteInt32(e, 4, (int)r[i][0]); Marshal.WriteInt32(e, 8, 0x1000000 + i);
      S(e, 12, (string)r[i][2], 128); S(e, 268, (string)r[i][3], 16); Marshal.WriteInt64(e, 284, BitConverter.DoubleToInt64Bits((double)r[i][4])); }
    return h;
  }
}
'@
$h = [FakeHw]::Make($Name, $Expired)
"fake HWiNFO memory '$Name' up for $Seconds s"
Start-Sleep $Seconds
