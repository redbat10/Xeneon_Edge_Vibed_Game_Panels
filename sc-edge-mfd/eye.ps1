# SC Edge MFD: the picture behind GUIDE's position reader (eye.js). GPL-3.0-or-later, see LICENSE.
# On each "G" it copies ONE small piece of the screen: the top right corner of the game's window, 460 x 150 pixels, and only while
# Star Citizen is the window in front. The pixels go straight to the panel service on this PC; nothing is saved or sent anywhere.
# Ends by itself when the panel stops it.   -Proc: another program (tests)
param([string]$Proc = 'StarCitizen')
$ErrorActionPreference = 'Stop'
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System; using System.Drawing; using System.Drawing.Imaging; using System.Runtime.InteropServices;
public static class Eye {
  [StructLayout(LayoutKind.Sequential)] struct RECT { public int L, T, R, B; }
  [StructLayout(LayoutKind.Sequential)] struct PT { public int X, Y; }
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern int GetWindowThreadProcessId(IntPtr h, out int pid);
  [DllImport("user32.dll")] static extern bool GetClientRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] static extern bool ClientToScreen(IntPtr h, ref PT p);
  [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr v);
  static bool Front(IntPtr h, string proc) { int pid; GetWindowThreadProcessId(h, out pid); try { using (var p = System.Diagnostics.Process.GetProcessById(pid)) return string.Equals(p.ProcessName, proc, StringComparison.OrdinalIgnoreCase); } catch { return false; } }
  public static string Look(string proc) {
    const int W = 460, H = 150; IntPtr h = GetForegroundWindow(); if (!Front(h, proc)) return "NO front";
    RECT r; PT o = new PT(); if (!GetClientRect(h, out r) || !ClientToScreen(h, ref o) || r.R < W || r.B < H) return "NO window";
    using (var b = new Bitmap(W, H, PixelFormat.Format32bppRgb)) {
      using (var g = Graphics.FromImage(b)) g.CopyFromScreen(o.X + r.R - W, o.Y, 0, 0, new Size(W, H));
      if (GetForegroundWindow() != h) return "NO front";   // you switched windows meanwhile: throw it away
      var d = b.LockBits(new Rectangle(0, 0, W, H), ImageLockMode.ReadOnly, PixelFormat.Format32bppRgb); var a = new byte[d.Stride * H]; Marshal.Copy(d.Scan0, a, 0, a.Length); b.UnlockBits(d);
      var p = new byte[W * H]; for (int y = 0; y < H; y++) for (int x = 0; x < W; x++) { int i = y * d.Stride + x * 4; p[y * W + x] = Math.Min(a[i], Math.Min(a[i + 1], a[i + 2])); }
      return "PIX " + W + " " + H + " " + Convert.ToBase64String(p);
    }
  }
}
'@
[void][Eye]::SetProcessDpiAwarenessContext([IntPtr](-4))   # real pixels, whatever the Windows scaling
[Console]::Out.WriteLine('READY')
while ($null -ne ($l = [Console]::In.ReadLine())) { if ($l -eq 'G') { try { $o = [Eye]::Look($Proc) } catch { $o = 'NO helper' }; [Console]::Out.WriteLine($o); [Console]::Out.Flush() } }
