# Ctrl+Alt+E: jump the mouse between the main screen and the XENEON EDGE (each side remembers its spot).
# Runs hidden in the background, started at login. Only one copy runs at a time.
# Built to run for days: no error can stop it (they go to cache\cursor-swap.log), the screens are read fresh on every
# press, and a watchdog thread starts a fresh copy if this one ever stops answering for 5 s.
param([int]$WaitForOld = 0, [switch]$Test)   # WaitForOld: set by the watchdog's restart. Test: tests\cursor-swap-test.ps1 may simulate a hang
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$mutex = New-Object System.Threading.Mutex($false, 'Local\EdgeCursorSwap')
$got = $false
try { $got = $mutex.WaitOne($WaitForOld * 1000) } catch [System.Threading.AbandonedMutexException] { $got = $true }   # the old copy ended holding it: ours now
if (-not $got) { exit }   # already running
# real pixels on every screen whatever its Windows scaling (a 150 % Edge must still be found as 2560x720)
Add-Type -Name Dpi -Namespace CSW -MemberDefinition '[DllImport("user32.dll")] public static extern IntPtr SetProcessDpiAwarenessContext(IntPtr v);'
try { [CSW.Dpi]::SetProcessDpiAwarenessContext([IntPtr](-4)) | Out-Null } catch {}
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type -ReferencedAssemblies System.Windows.Forms, System.Drawing @'
using System; using System.Drawing; using System.Runtime.InteropServices; using System.Windows.Forms; using System.Threading; using System.Collections.Generic;
public class CursorSwap : Form {
  Point lastMain = Point.Empty, lastEdge = Point.Empty;
  System.Windows.Forms.Timer t = new System.Windows.Forms.Timer(), cfg = new System.Windows.Forms.Timer();
  public string CfgPath = "", LogPath = "", Restart = ""; public bool TestMode = false;
  bool registered = false, takenLogged = false;
  public CursorSwap() {
    ShowInTaskbar = false; FormBorderStyle = FormBorderStyle.None; Opacity = 0; Size = new Size(1, 1); StartPosition = FormStartPosition.Manual; Location = new Point(-32000, -32000);
    t.Interval = 60; t.Tick += (s, e) => Safe("track", Track); t.Start();
  }
  protected override CreateParams CreateParams { get { var cp = base.CreateParams; cp.ExStyle |= 0x08000000 | 0x00000080; return cp; } } // no-activate, tool window

  // ---- errors never stop it: log them (small file) and carry on
  public void Log(string s) { try { if (LogPath == "") return; var fi = new System.IO.FileInfo(LogPath); if (fi.Exists && fi.Length > 50000) fi.Delete();
      System.IO.File.AppendAllText(LogPath, DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss") + " " + s + "\r\n"); } catch { } }
  string lastErr = ""; DateTime lastErrAt = DateTime.MinValue;
  void Safe(string what, Action a) { try { a(); } catch (Exception e) {
      var m = what + ": " + e.GetType().Name + " " + e.Message;   // a repeating error (every 60 ms tick) is logged once a minute
      if (m != lastErr || (DateTime.Now - lastErrAt).TotalSeconds > 60) { Log(m); lastErr = m; lastErrAt = DateTime.Now; } } }

  // ---- screens, read fresh every time (Windows can report the Edge as the only screen while the main one sleeps)
  [StructLayout(LayoutKind.Sequential)] struct RECT { public int L, T, R, B; }
  [StructLayout(LayoutKind.Sequential)] struct MONITORINFO { public int cbSize; public RECT rcMonitor, rcWork; public uint dwFlags; }
  delegate bool MonProc(IntPtr m, IntPtr dc, ref RECT r, IntPtr d);
  [DllImport("user32.dll")] static extern bool EnumDisplayMonitors(IntPtr dc, IntPtr clip, MonProc f, IntPtr d);
  [DllImport("user32.dll")] static extern bool GetMonitorInfo(IntPtr m, ref MONITORINFO mi);
  static void Screens(out Rectangle edge, out Rectangle main) {
    var list = new List<KeyValuePair<Rectangle, bool>>();
    EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, (IntPtr m, IntPtr dc, ref RECT r, IntPtr d) => {
      var mi = new MONITORINFO(); mi.cbSize = Marshal.SizeOf(typeof(MONITORINFO));
      if (GetMonitorInfo(m, ref mi)) list.Add(new KeyValuePair<Rectangle, bool>(Rectangle.FromLTRB(mi.rcMonitor.L, mi.rcMonitor.T, mi.rcMonitor.R, mi.rcMonitor.B), (mi.dwFlags & 1) != 0));
      return true; }, IntPtr.Zero);
    edge = Rectangle.Empty; main = Rectangle.Empty;
    foreach (var s in list) { var b = s.Key; if ((b.Width == 2560 && b.Height == 720) || (b.Width == 720 && b.Height == 2560)) { edge = b; break; } }
    foreach (var s in list) if (s.Key != edge && s.Value) main = s.Key;   // the primary screen, unless that is the Edge
    if (main == Rectangle.Empty) foreach (var s in list) if (s.Key != edge && s.Key.Width * s.Key.Height > main.Width * main.Height) main = s.Key;   // else the biggest other one
  }
  [StructLayout(LayoutKind.Sequential)] struct POINT { public int X, Y; }
  [DllImport("user32.dll")] static extern bool GetCursorPos(out POINT p);
  [DllImport("user32.dll", SetLastError = true)] static extern bool SetCursorPos(int x, int y);
  static bool Where(out Point c) { POINT p; bool ok = GetCursorPos(out p); c = new Point(p.X, p.Y); return ok; }   // false on the lock screen / admin prompts

  Rectangle cEdge, cMain; int cAt = 0; bool cStale = true;   // screens cached for the 60 ms tracker (refreshed every 2 s and on display changes)
  void Track() { Point c; if (!Where(out c)) return;
    if (cStale || unchecked(Environment.TickCount - cAt) > 2000) { Screens(out cEdge, out cMain); cAt = Environment.TickCount; cStale = false; }   // safe after 25+ days of uptime too
    Rectangle ed = cEdge, main = cMain;
    if (ed != Rectangle.Empty && ed.Contains(c)) lastEdge = c; else if (main.Contains(c)) lastMain = c; }
  void Swap() {
    Rectangle ed, main; Screens(out ed, out main); Point c;
    if (ed == Rectangle.Empty || main == Rectangle.Empty || !Where(out c)) { Log("swap skipped: " + (ed == Rectangle.Empty ? "no Edge screen" : main == Rectangle.Empty ? "no main screen" : "mouse not readable (lock screen?)")); return; }
    Point to;
    if (ed.Contains(c)) { lastEdge = c; to = main.Contains(lastMain) && lastMain != Point.Empty ? lastMain : new Point(main.X + main.Width / 2, main.Y + main.Height / 2); }
    else { lastMain = c; to = ed.Contains(lastEdge) && lastEdge != Point.Empty ? lastEdge : new Point(ed.Right - 480, ed.Y + ed.Height / 2); }
    if (!SetCursorPos(to.X, to.Y)) Log("swap: Windows refused to move the mouse (error " + Marshal.GetLastWin32Error() + ")");
  }

  // ---- on/off switch from the customizer ("cursorSwap" in custom.json); when off the combo is released for other apps
  bool Wanted() { try { return !System.Text.RegularExpressions.Regex.IsMatch(System.IO.File.ReadAllText(CfgPath), "\"cursorSwap\"\\s*:\\s*false"); } catch { return true; } }
  void Sync() { bool w = Wanted();
    if (w && !registered) { registered = RegisterHotKey(Handle, 1, 0x0001 | 0x0002 | 0x4000, 0x45);
      if (!registered && !takenLogged) { Log("Ctrl+Alt+E is taken by another program (will keep trying quietly)"); takenLogged = true; } if (registered) takenLogged = false; }
    else if (!w && registered) { UnregisterHotKey(Handle, 1); registered = false; } }
  protected override void OnHandleCreated(EventArgs e) { base.OnHandleCreated(e); Safe("start", Sync); cfg.Interval = 3000; cfg.Tick += (s, ev) => Safe("settings", Sync); cfg.Start(); StartWatchdog(); }
  [DllImport("user32.dll")] static extern bool RegisterHotKey(IntPtr h, int id, uint mods, uint vk);
  [DllImport("user32.dll")] static extern bool UnregisterHotKey(IntPtr h, int id);

  // ---- watchdog: a second thread pings the window every 10 s; no answer within 5 s = stuck -> start a fresh copy, end this one
  const int WM_PING = 0x8000 + 0x51, WM_TEST_HANG = 0x8000 + 0x52;
  [DllImport("user32.dll")] static extern IntPtr SendMessageTimeout(IntPtr h, int msg, IntPtr w, IntPtr l, uint flags, uint timeout, out IntPtr result);
  void StartWatchdog() {
    IntPtr h = Handle;
    var th = new Thread(() => {
      int missed = 0;
      while (true) {
        Thread.Sleep(10000);
        IntPtr r; if (SendMessageTimeout(h, WM_PING, IntPtr.Zero, IntPtr.Zero, 0x0002, 5000, out r) != IntPtr.Zero && r.ToInt64() == 0x51) { missed = 0; continue; }   // SMTO_ABORTIFHUNG
        if (++missed < 2) continue;   // one miss can be a sleep/resume or a busy PC: act only on two in a row
        Log("stopped answering: starting a fresh copy");
        bool started = false;
        try { if (Restart != "") { System.Diagnostics.Process.Start("wscript.exe", "\"" + Restart + "\" restart"); started = true; } } catch (Exception e) { Log("restart failed: " + e.Message); }
        if (started) Environment.Exit(3);   // if the fresh copy couldn't be started, stay: a stuck helper may still recover
        missed = 0;
      } });
    th.IsBackground = true; th.Start();
  }
  protected override void WndProc(ref Message m) {
    if (m.Msg == WM_PING) { m.Result = new IntPtr(0x51); return; }
    if (m.Msg == 0x007E) cStale = true;   // WM_DISPLAYCHANGE: re-read the screens on the next tick
    if (m.Msg == WM_TEST_HANG && TestMode && m.WParam.ToInt64() == 0x7E57) { Log("test: simulating a hang"); Thread.Sleep(30000); return; }   // tests\cursor-swap-test.ps1
    if (m.Msg == 0x0312) { Safe("swap", Swap); return; }
    base.WndProc(ref m);
  }
}
'@
[System.Windows.Forms.Application]::SetUnhandledExceptionMode([System.Windows.Forms.UnhandledExceptionMode]::CatchException)
$f = New-Object CursorSwap
$f.CfgPath = Join-Path $here 'custom.json'
$f.LogPath = Join-Path $here 'cache\cursor-swap.log'
$f.Restart = Join-Path $here 'cursor-swap.vbs'
$f.TestMode = [bool]$Test
[System.Windows.Forms.Application]::add_ThreadException({ param($s, $e) $f.Log('error: ' + $e.Exception.Message) })   # never the "unhandled exception" box
$f.Log('started')
$f.Show(); $f.Hide()
[System.Windows.Forms.Application]::Run()
