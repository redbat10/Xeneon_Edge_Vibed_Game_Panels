# Ctrl+Alt+E: jump the mouse between the main screen and the XENEON EDGE (each side remembers its spot).
# Runs hidden in the background, started at login. Only one copy runs at a time.
$ErrorActionPreference = 'Stop'
$mutex = New-Object System.Threading.Mutex($false, 'Local\EdgeCursorSwap')
if (-not $mutex.WaitOne(0)) { exit }   # already running
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type -ReferencedAssemblies System.Windows.Forms, System.Drawing @'
using System; using System.Drawing; using System.Runtime.InteropServices; using System.Windows.Forms;
public class CursorSwap : Form {
  Point lastMain = Point.Empty, lastEdge = Point.Empty;
  Timer t = new Timer();
  public CursorSwap() {
    ShowInTaskbar = false; FormBorderStyle = FormBorderStyle.None; Opacity = 0; Size = new Size(1, 1); StartPosition = FormStartPosition.Manual; Location = new Point(-32000, -32000);
    t.Interval = 60; t.Tick += (s, e) => { var c = Cursor.Position; var ed = Edge(); if (ed != Rectangle.Empty && ed.Contains(c)) lastEdge = c; else lastMain = c; }; t.Start();
  }
  protected override CreateParams CreateParams { get { var cp = base.CreateParams; cp.ExStyle |= 0x08000000 | 0x00000080; return cp; } } // no-activate, tool window
  // On/off switch from the customizer ("cursorSwap" in custom.json); when off the combo is released for other apps.
  public string CfgPath = ""; bool registered = false; Timer cfg = new Timer();
  bool Wanted() { try { return !System.Text.RegularExpressions.Regex.IsMatch(System.IO.File.ReadAllText(CfgPath), "\"cursorSwap\"\\s*:\\s*false"); } catch { return true; } }
  void Sync() { bool w = Wanted(); if (w && !registered) registered = RegisterHotKey(Handle, 1, 0x0001 | 0x0002 | 0x4000, 0x45); else if (!w && registered) { UnregisterHotKey(Handle, 1); registered = false; } }
  protected override void OnHandleCreated(EventArgs e) { base.OnHandleCreated(e); Sync(); cfg.Interval = 3000; cfg.Tick += (s, ev) => Sync(); cfg.Start(); } // Ctrl+Alt+E
  [DllImport("user32.dll")] static extern bool UnregisterHotKey(IntPtr h, int id);
  static Rectangle Edge() {
    foreach (var s in Screen.AllScreens) { var b = s.Bounds; if ((b.Width == 2560 && b.Height == 720) || (b.Width == 720 && b.Height == 2560)) return b; }
    return Rectangle.Empty; }
  protected override void WndProc(ref Message m) {
    if (m.Msg == 0x0312) {
      var ed = Edge(); var main = Screen.PrimaryScreen.Bounds; var c = Cursor.Position;
      if (ed == Rectangle.Empty) return;
      if (ed.Contains(c)) { lastEdge = c; Cursor.Position = main.Contains(lastMain) && lastMain != Point.Empty ? lastMain : new Point(main.X + main.Width / 2, main.Y + main.Height / 2); }
      else { lastMain = c; Cursor.Position = ed.Contains(lastEdge) && lastEdge != Point.Empty ? lastEdge : new Point(ed.Right - 480, ed.Y + ed.Height / 2); }
      return;
    }
    base.WndProc(ref m);
  }
  [DllImport("user32.dll")] static extern bool RegisterHotKey(IntPtr h, int id, uint mods, uint vk);
}
'@
$f = New-Object CursorSwap
$f.CfgPath = Join-Path (Split-Path -Parent $MyInvocation.MyCommand.Path) 'custom.json'
$f.Show(); $f.Hide()
[System.Windows.Forms.Application]::Run()
