param([int]$X, [int]$Y)
# Focus test: a stand-in "game" window is in front; we click an MFD button on the Edge with the real mouse;
# the stand-in must stay in front and the MFD must register the press.
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type @'
using System; using System.Runtime.InteropServices; using System.Text; using System.Threading;
public static class F {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern void keybd_event(byte v, byte s, uint f, UIntPtr e);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern bool GetCursorPos(out POINT p);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, int x, int y, uint d, UIntPtr e);
  public struct POINT { public int X, Y; }
  public static string Fg() { var sb = new StringBuilder(256); GetWindowText(GetForegroundWindow(), sb, 256); return sb.ToString(); }
  public static void Front(IntPtr h) { keybd_event(0x12,0,0,UIntPtr.Zero); SetForegroundWindow(h); keybd_event(0x12,0,2,UIntPtr.Zero); }
  public static void Click(int x, int y) { SetCursorPos(x, y); Thread.Sleep(120); mouse_event(2,0,0,0,UIntPtr.Zero); Thread.Sleep(90); mouse_event(4,0,0,0,UIntPtr.Zero); }
}
'@
$form = New-Object System.Windows.Forms.Form
$form.Text = 'FOCUS-TARGET (stand-in for Star Citizen)'; $form.Width = 600; $form.Height = 200; $form.StartPosition = 'Manual'; $form.Left = 200; $form.Top = 200
$form.Show(); [System.Windows.Forms.Application]::DoEvents(); Start-Sleep -Milliseconds 500
[F]::Front($form.Handle); [System.Windows.Forms.Application]::DoEvents(); Start-Sleep -Milliseconds 500
"before click, front: " + [F]::Fg()
$p = New-Object F+POINT; [F]::GetCursorPos([ref]$p) | Out-Null
[F]::Click($X, $Y)
for ($i = 0; $i -lt 10; $i++) { [System.Windows.Forms.Application]::DoEvents(); Start-Sleep -Milliseconds 100 }
"after click,  front: " + [F]::Fg()
[F]::SetCursorPos($p.X, $p.Y) | Out-Null
$form.Close()
