# Builds cache\test\EBKeyTarget.exe: a stand-in "game" window that logs every key it gets (scan code + up/down) to
# cache\test\keys.log. Used to prove game panels press the right keys, and only into the game's own window.
#   powershell -File tests\keytarget.ps1            (build only)
param([switch]$Run)
$root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$dir = Join-Path $root 'cache\test'; New-Item -ItemType Directory -Force $dir | Out-Null
$exe = Join-Path $dir 'EBKeyTarget.exe'
if (-not (Test-Path $exe)) {
  Add-Type -OutputAssembly $exe -OutputType WindowsApplication -ReferencedAssemblies System.Windows.Forms, System.Drawing -TypeDefinition @'
using System; using System.Windows.Forms; using System.IO;
public class T : Form {
  string log;
  public T(string l) { log = l; Text = "EB Key Target"; Width = 500; Height = 200; KeyPreview = true; TopMost = true; StartPosition = FormStartPosition.CenterScreen; }
  protected override void WndProc(ref Message m) {
    if (m.Msg == 0x100 || m.Msg == 0x101 || m.Msg == 0x104 || m.Msg == 0x105) {   // KEYDOWN/UP, SYSKEYDOWN/UP
      long lp = m.LParam.ToInt64(); int scan = (int)((lp >> 16) & 0xFF); bool ext = ((lp >> 24) & 1) == 1;
      File.AppendAllText(log, ((m.Msg == 0x100 || m.Msg == 0x104) ? "down " : "up   ") + "0x" + (scan | (ext ? 0x100 : 0)).ToString("X3") + " " + DateTime.Now.ToString("HH:mm:ss.fff") + "\r\n");
    }
    base.WndProc(ref m);
  }
  // come to the front like a game you just launched (test only): join the front window's input queue, then take focus
  [System.Runtime.InteropServices.DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [System.Runtime.InteropServices.DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, IntPtr p);
  [System.Runtime.InteropServices.DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
  [System.Runtime.InteropServices.DllImport("user32.dll")] static extern bool AttachThreadInput(uint a, uint b, bool f);
  [System.Runtime.InteropServices.DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
  protected override void OnShown(EventArgs e) { base.OnShown(e);
    uint fg = GetWindowThreadProcessId(GetForegroundWindow(), IntPtr.Zero), me = GetCurrentThreadId();
    AttachThreadInput(fg, me, true); SetForegroundWindow(Handle); Activate(); AttachThreadInput(fg, me, false); }
  [STAThread] public static void Main(string[] a) { Application.Run(new T(a.Length > 0 ? a[0] : "keys.log")); }
}
'@
}
"built $exe"
