# Edge Board host: shows the board on your small touchscreen (made for the XENEON EDGE, works on any size) in a frameless,
# always-on-top window that never takes focus
# (same method as the SC Edge MFD host). Chrome only draws the page; it gets no input, so it can never grab focus.
# This window catches taps itself and forwards them to the page through server.js.
# It also docks the real Discord window onto a third of the Edge when you tap Dock (and puts it back on Undock).
#   powershell -ExecutionPolicy Bypass -File host.ps1 [-CompileOnly]
param([string]$Url = 'http://127.0.0.1:29450/', [int]$CdpPort = 29451, [switch]$CompileOnly)
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
if (-not [Environment]::Is64BitProcess) { throw 'The Edge Board needs 64-bit PowerShell (start it with start-board.vbs, not a 32-bit console)' }
# real pixels on every screen, whatever its Windows scaling (125 %, 150 %...), so taps land where the finger is
Add-Type -Name Dpi -Namespace EB -MemberDefinition '[DllImport("user32.dll")] public static extern IntPtr SetProcessDpiAwarenessContext(IntPtr v);'
try { [EB.Dpi]::SetProcessDpiAwarenessContext([IntPtr](-4)) | Out-Null } catch {}
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type -ReferencedAssemblies System.Windows.Forms, System.Drawing, System.Net.Http, UIAutomationClient, UIAutomationTypes @'
using System; using System.Drawing; using System.Runtime.InteropServices; using System.Text; using System.Windows.Forms;
using System.Collections.Concurrent; using System.Collections.Generic; using System.Threading; using System.Net.Http; using System.Windows.Automation;
public class EdgeBoardHost : Form {
  public IntPtr Child = IntPtr.Zero; public int TopCrop = 0; public string Api = "";
  BlockingCollection<KeyValuePair<int, string>> q = new BlockingCollection<KeyValuePair<int, string>>();   // (when, tap url)
  bool down = false, touchDown = false; uint touchId = 0; const int OFF = -9999;   // lifting far off the board = "never mind": held keys are let go, nothing is pressed
  [DllImport("user32.dll")] static extern bool GetPointerType(uint id, out uint type);
  public EdgeBoardHost() {
    FormBorderStyle = FormBorderStyle.None; ShowInTaskbar = false; TopMost = true; BackColor = Color.Black;
    StartPosition = FormStartPosition.Manual; Text = "Edge Board Host";
    var t = new Thread(() => { var http = new HttpClient(); http.DefaultRequestHeaders.Add("x-eb", "1"); http.Timeout = TimeSpan.FromSeconds(3);
      foreach (var e in q.GetConsumingEnumerable()) {
        // if the service stalled, don't replay old taps seconds later; of several queued moves only the newest matters
        bool up = e.Value.Contains("type=up");   // a lift is always sent, and tried again until it arrives (or a press would stay stuck)
        if (!up && Environment.TickCount - e.Key > 1000) continue;
        if (e.Value.Contains("type=move") && q.Count > 0) continue;
        for (int n = 0; n < (up ? 4 : 1); n++) { try { using (var r = http.GetAsync(e.Value).Result) { if (r.IsSuccessStatusCode) break; } } catch { } if (up) Thread.Sleep(150); } } });
    t.IsBackground = true; t.Start();
  }
  public Rectangle EdgeRect, DiscordRect; public bool PointerReturn = true, HideMembers = true;
  // Ask the service every 0.7 s: master switch on? Discord docked, and on which third?
  public void StartWatch() {
    var t = new Thread(() => { var http = new HttpClient(); http.DefaultRequestHeaders.Add("x-eb", "1"); http.Timeout = TimeSpan.FromSeconds(3); bool? lastShow = null; string lastLayout = "";
      while (true) { try {
        string st = null; try { st = http.GetStringAsync(Api + "/api/host?on=" + Uri.EscapeDataString(EdgeName) + "&w=" + EdgeRect.Width + "&h=" + EdgeRect.Height).Result; } catch { }
        if (st == null) { Thread.Sleep(1500); continue; }               // service restarting: change nothing
        // which screen? "auto" or a screen name picked in settings (e.g. \\.\DISPLAY2)
        var sm = System.Text.RegularExpressions.Regex.Match(st, "\"screen\":\"((?:[^\"\\\\]|\\\\.)*)\"");
        Want = sm.Success ? System.Text.RegularExpressions.Regex.Unescape(sm.Groups[1].Value) : "auto";
        // Windows moves the screens around the desktop when the main monitor turns off/on: find it again every pass
        string name; var edge = FindEdge(Want, out name); EdgeName = edge.IsEmpty ? "" : name;
        if (edge.IsEmpty) {   // Edge unplugged / off: hide, and don't leave a docked Discord or app always-on-top over your game
          if (lastShow != false) { lastShow = false; try { BeginInvoke((Action)(() => ShowWindow(Handle, 0))); } catch { }
            foreach (var w in new[] { placed ? DiscordWindow() : IntPtr.Zero, appPlaced ? appWnd : IntPtr.Zero }) if (w != IntPtr.Zero && IsWindow(w)) SetWindowPos(w, new IntPtr(-2), 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0010 | 0x4000);
            if (placed || appPlaced) DLog("Edge screen gone: docked windows no longer kept on top");
            lastLayout = ""; placed = false; appPlaced = false; edgeWasLost = true; }
          Thread.Sleep(1500); continue; }
        if (edge != EdgeRect) { EdgeRect = edge; lastLayout = ""; lastShow = null; placed = false; }
        // show: the board is on (in iCUE mode only while the Games menu or a game panel is open). docked works either way.
        bool show = st.Contains("\"enabled\":true"), docked = st.Contains("\"docked\":true"), left = st.Contains("\"third\":\"left\""), mid = st.Contains("\"third\":\"middle\"");
        HideMembers = !st.Contains("\"hideMembers\":false"); PointerReturn = !st.Contains("\"pointerReturn\":false");
        int third = EdgeRect.Width / 3;
        var dr = new Rectangle(left ? EdgeRect.X : mid ? EdgeRect.X + third : EdgeRect.Right - third, EdgeRect.Y, third, EdgeRect.Height);
        // the board makes room for Discord at a side; with Discord in the middle third it stays full width (Discord sits on top)
        // a companion app docked on a side: a third or two thirds of the Edge, on the side away from Discord
        var am = System.Text.RegularExpressions.Regex.Match(st, "\"app\":\\{\"proc\":\"([\\w .()-]{1,60})\",\"side\":\"(left|right)\",\"size\":\"(third|two-thirds|most)\"\\}");
        // the board takes what's left after Discord (at a side) and the app; it always keeps at least a 170-px strip
        int bl = EdgeRect.X, brr = EdgeRect.Right; Rectangle ar = Rectangle.Empty;
        if (docked && !mid) { if (left) bl += third; else brr -= third; }
        if (am.Success) {
          int room = brr - bl, keep = 170, sz = am.Groups[3].Value == "third" ? third : am.Groups[3].Value == "two-thirds" ? EdgeRect.Width - third : room - keep;
          int aw = Math.Max(200, Math.Min(sz, room - keep));
          if (am.Groups[2].Value == "left") { ar = new Rectangle(bl, EdgeRect.Y, aw, EdgeRect.Height); bl += aw; }
          else { ar = new Rectangle(brr - aw, EdgeRect.Y, aw, EdgeRect.Height); brr -= aw; }
        }
        if (brr - bl < 120) { bl = EdgeRect.X; brr = EdgeRect.Right; }   // (must stay below the 170-px strip, or the strip never shows)
        var br = new Rectangle(bl, EdgeRect.Y, brr - bl, EdgeRect.Height);
        string layout = br.ToString();
        if (layout != lastLayout) { lastLayout = layout; try { BeginInvoke((Action)(() => { Bounds = br; Fit(); })); } catch { } }
        if (lastShow != show) { lastShow = show; try { BeginInvoke((Action)(() => { ShowWindow(Handle, show ? 4 : 0); if (show) SetWindowPos(Handle, new IntPtr(-1), 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0010); })); } catch { } }
        if (docked && !wasDocked) { placed = false; DLog("dock tapped"); }            // every Dock tap places Discord again
        if (!docked && wasDocked) DLog("undock tapped");
        wasDocked = docked;
        if (docked) { if (dr != DiscordRect) { DiscordRect = dr; placed = false; } DiscordToEdge(); } else DiscordHome();
        AnyDocked = docked || am.Success;
        if (am.Success) tuckedProc = "";
        if (am.Success) { if (ar != AppRect || am.Groups[1].Value != AppProc) { if (AppProc == "") AppHad = GetForegroundWindow(); AppRect = ar; AppProc = am.Groups[1].Value; appPlaced = false; } AppToEdge(); }
        else { var tk = System.Text.RegularExpressions.Regex.Match(st, "\"tuck\":\"([\\w .()-]{1,60})\"");
          if (tk.Success) AppTuck(tk.Groups[1].Value); else AppHome(); }
        edgeWasLost = false; Thread.Sleep(700);   // one pass after the Edge came back is enough
      } catch (Exception ex) { DLog("watch: " + ex.Message); Thread.Sleep(1500); } } });   // one odd moment must not end the board
    t.IsBackground = true; t.Start();
  }
  public void AllHome() { DiscordHome(); AppHome(); }   // before the host ends for good: nothing stays always-on-top on the Edge
  public string Want = "auto", EdgeName = "";
  // Which screen gets the board:
  //  1. the one picked in settings (by its Windows name, \\.\DISPLAYn), if it is connected;
  //  2. auto: a screen Windows has a touchscreen mapped to (Settings > Display > "Calibrate"/Tablet PC settings decide that),
  //     never your main screen unless it is the only one AND looks like a bar (at least 2.5 times as wide as tall);
  //  3. auto without touch info: a 2560x720 screen (XENEON EDGE), else another bar-shaped screen that isn't the main one.
  public static Rectangle FindEdge(string want, out string name) {
    name = ""; var all = Screen.AllScreens;
    if (!string.IsNullOrEmpty(want) && want != "auto") foreach (var s in all) if (s.DeviceName == want) { name = s.DeviceName; return s.Bounds; }
    var touch = TouchScreens();
    // a XENEON EDGE (2560x720 touch) first, so a touch laptop panel used as a second screen never wins over it
    foreach (var s in all) if (s.Bounds.Width == 2560 && s.Bounds.Height == 720 && touch.Contains(s.DeviceName)) { name = s.DeviceName; return s.Bounds; }
    foreach (var s in all) if (touch.Contains(s.DeviceName) && (!s.Primary || (all.Length == 1 && Bar(s.Bounds)))) { name = s.DeviceName; return s.Bounds; }
    foreach (var s in all) if (s.Bounds.Width == 2560 && s.Bounds.Height == 720) { name = s.DeviceName; return s.Bounds; }
    foreach (var s in all) if (!s.Primary && Bar(s.Bounds)) { name = s.DeviceName; return s.Bounds; }
    return Rectangle.Empty; }
  static bool Bar(Rectangle b) { return b.Width >= b.Height * 5 / 2; }
  // ---- touchscreens Windows knows about, and the screen each is mapped to
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct PDI {
    public uint orientation; public IntPtr device; public int type; public IntPtr monitor;
    public uint firstCursor; public ushort maxContacts; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 520)] public string product; }
  [DllImport("user32.dll")] static extern bool GetPointerDevices(ref uint count, [Out] PDI[] d);
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct MIX { public int cb; public RECT mon, work; public uint flags; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string dev; }
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool GetMonitorInfo(IntPtr m, ref MIX i);
  public static System.Collections.Generic.List<string> TouchScreens() {
    var r = new System.Collections.Generic.List<string>();
    try { uint n = 0; GetPointerDevices(ref n, null); if (n == 0) return r; var a = new PDI[n]; if (!GetPointerDevices(ref n, a)) return r;
      foreach (var d in a) if (d.type == 3) { var i = new MIX(); i.cb = Marshal.SizeOf(typeof(MIX)); if (GetMonitorInfo(d.monitor, ref i)) r.Add(i.dev); } } catch { }
    return r; }
  // ---- Discord dock: the real Discord window goes onto a third of the Edge; Undock puts it back where it was.
  public string HomeFile = "";
  bool placed = false; volatile bool edgeWasLost = false;   // after the Edge came back, windows Windows moved aside are not "home"
  [DllImport("user32.dll")] static extern bool IsHungAppWindow(IntPtr h);
  // restore a maximized window without leaving it the keyboard (SW_RESTORE activates it)
  void RestoreQuiet(IntPtr d) { IntPtr fg = GetForegroundWindow(); ShowWindow(d, 9); if (fg != d && fg != IntPtr.Zero && GetForegroundWindow() == d) GiveTo(fg, d); }
  // a home spot worth saving: a real window on a screen (not minimized at -32000, not a sliver, not just pushed aside by Windows)
  bool HomeOk(IntPtr d, RECT r) { return !edgeWasLost && !IsIconic(d) && r.R - r.L >= 400 && r.B - r.T >= 300; }
  void Members(IntPtr d, bool hide) {   // Discord's own "Hide/Show Member List" button, pressed through UI Automation (no mouse)
    var t = new Thread(() => { try {
      string mark = HomeFile + ".members"; if (!hide && !System.IO.File.Exists(mark)) return;
      Thread.Sleep(400); AutomationElement b = null; var root = AutomationElement.FromHandle(d);
      for (int i = 0; i < 6 && b == null; i++) {
        foreach (AutomationElement e in root.FindAll(TreeScope.Descendants, new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Button)))
          { var nm = (e.Current.Name ?? "").Trim(); if (nm == "Hide Member List" || nm == "Show Member List") { b = e; break; } }   // exactly Discord's own button, not a message button that mentions it
        if (b == null) Thread.Sleep(500); }
      if (b == null) return;   // Discord changed its layout (or no channel open): just skip
      string n = b.Current.Name;
      // pressing Discord's button makes Discord grab the keyboard: note who had it (your game) and give it straight back
      IntPtr had = GetForegroundWindow(); bool pressed = false;
      if (hide && n.StartsWith("Hide")) { ((InvokePattern)b.GetCurrentPattern(InvokePattern.Pattern)).Invoke(); System.IO.File.WriteAllText(mark, "1"); pressed = true; }
      else if (!hide) { if (n.StartsWith("Show")) { ((InvokePattern)b.GetCurrentPattern(InvokePattern.Pattern)).Invoke(); pressed = true; } System.IO.File.Delete(mark); }
      if (pressed && had != d && had != IntPtr.Zero) for (int i = 0; i < 10; i++) {   // Discord takes it a moment later: watch for 1.5 s
        Thread.Sleep(150); if (GetForegroundWindow() == d) { GiveTo(had, d); break; } }
    } catch { } });
    t.IsBackground = true; t.Start();
  }
  // Discord's main window, also when it's closed to the tray (then it's hidden and Windows reports no main window):
  // the biggest top-level Chromium window of a Discord process whose title ends in "Discord".
  static IntPtr DiscordWindow() {
    var pids = new System.Collections.Generic.HashSet<uint>(); foreach (var pr in System.Diagnostics.Process.GetProcessesByName("Discord")) using (pr) pids.Add((uint)pr.Id);
    IntPtr best = IntPtr.Zero; long bestArea = 0;
    EnumWindows((h, l) => { uint pid; GetWindowPid(h, out pid); if (!pids.Contains(pid)) return true;
      var t = new System.Text.StringBuilder(300); GetWindowText(h, t, 300); if (!t.ToString().EndsWith("Discord")) return true;
      RECT r; GetWindowRect(h, out r); long a = (long)(r.R - r.L) * (r.B - r.T);
      if (IsWindowVisible(h)) a += 1L << 40;                       // a visible window always beats a hidden one
      if (a > bestArea) { bestArea = a; best = h; } return true; }, IntPtr.Zero);
    return best; }
  // dock log (cache\dock.log, last ~200 lines): what was found and where it went, for troubleshooting
  public string LogFile = "";
  void DLog(string t) { try { System.IO.File.AppendAllText(LogFile, DateTime.Now.ToString("HH:mm:ss.fff") + " " + t + "\r\n");
      var fi = new System.IO.FileInfo(LogFile); if (fi.Length > 60000) { var l = System.IO.File.ReadAllLines(LogFile); int k = Math.Max(0, l.Length - 200);
        var keep = new string[l.Length - k]; Array.Copy(l, k, keep, 0, keep.Length); System.IO.File.WriteAllLines(LogFile, keep); } } catch { } }
  // where to put a window that goes home: right behind what you're using (your game), unless that is itself always-on-top
  // (a docked window, an overlay): inserting after a topmost window would make ours topmost again
  IntPtr Behind(IntPtr d) { IntPtr fg = GetForegroundWindow();
    if (fg == IntPtr.Zero || fg == d || fg == Handle || !IsWindow(fg) || (GetWindowLongPtr(fg, -20).ToInt64() & 0x8) != 0) return new IntPtr(-2);
    return fg; }
  // SW_SHOWMAXIMIZED activates the window: maximize, then hand the keyboard back if it took it
  void MaximizeQuiet(IntPtr d) { IntPtr fg = GetForegroundWindow(); ShowWindow(d, 3); if (fg != d && fg != IntPtr.Zero && GetForegroundWindow() == d) GiveTo(fg, d); }
  volatile int appGen = 0;   // bumped whenever the app is docked / tucked / sent home: older background fixers stop
  bool noDiscordLogged = false;
  static string R(RECT r) { return r.L + "," + r.T + " " + (r.R - r.L) + "x" + (r.B - r.T); }
  bool discordWasHidden = false, wasDocked = false;
  [DllImport("user32.dll", EntryPoint = "GetWindowThreadProcessId")] static extern uint GetWindowPid(IntPtr h, out uint pid);
  bool OnEdge(RECT r) { return EdgeRect.Contains((r.L + r.R) / 2, (r.T + r.B) / 2); }
  void DiscordToEdge() {
    IntPtr d = DiscordWindow(); if (d == IntPtr.Zero) { if (!placed && !noDiscordLogged) { DLog("dock: no Discord window found"); noDiscordLogged = true; } return; }
    noDiscordLogged = false;
    if (IsHungAppWindow(d)) return;   // busy/not responding: moving it now would freeze this loop; try next pass
    RECT r; GetWindowRect(d, out r);
    if (!placed) {
      if (!OnEdge(r)) {                               // remember the home spot (survives restarts)
        bool max = IsZoomed(d); if (max) { RestoreQuiet(d); Thread.Sleep(150); GetWindowRect(d, out r); }
        if (HomeOk(d, r)) try { System.IO.File.WriteAllText(HomeFile, r.L + "," + r.T + "," + (r.R - r.L) + "," + (r.B - r.T) + "," + (max ? 1 : 0)); } catch { }
      }
      discordWasHidden = !IsWindowVisible(d); DLog("discord " + d + " at " + R(r) + (discordWasHidden ? " (hidden in tray)" : "") + " -> Edge " + DiscordRect);
      if (IsIconic(d) || discordWasHidden) ShowWindow(d, 4);   // SW_SHOWNOACTIVATE (also out of the tray)
      PlaceVisible(d, DiscordRect, new IntPtr(-1));
      try { if (!System.IO.File.Exists(HomeFile + ".docked")) System.IO.File.WriteAllText(HomeFile + ".docked", discordWasHidden ? "hidden" : "1"); } catch { }   // we put it there (survives restarts); a re-place keeps "it was in the tray"
      if (HideMembers) Members(d, true);
      placed = true; return;
    }
    // while docked: keep it above iCUE only while it is still on the Edge (if you drag it away, leave it alone)
    if (OnEdge(r) && !IsIconic(d) && (GetWindowLongPtr(d, -20).ToInt64() & 0x8) == 0)
      SetWindowPos(d, new IntPtr(-1), 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0010);
  }
  void DiscordHome() {
    // we docked it if we remember it, or if the marker file says so (after a restart, or if our memory got reset)
    bool ours = placed || System.IO.File.Exists(HomeFile + ".docked"); if (!ours) return;
    IntPtr busy = DiscordWindow(); if (busy != IntPtr.Zero && IsHungAppWindow(busy)) return;   // not responding: moving it now would freeze this loop; try next pass
    placed = false;
    string mark = ""; try { mark = System.IO.File.ReadAllText(HomeFile + ".docked"); System.IO.File.Delete(HomeFile + ".docked"); } catch { }
    IntPtr d = DiscordWindow(); if (d == IntPtr.Zero) return;
    Members(d, false);
    RECT r; GetWindowRect(d, out r);
    IntPtr behind = Behind(d);
    SetWindowPos(d, new IntPtr(-2), 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0010);   // not topmost any more
    SetWindowPos(d, behind, 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0010);           // and behind what you're using (your game)
    DLog("discord " + d + " home from " + R(r) + (OnEdge(r) ? "" : " (not on the Edge: you moved it, left alone)"));
    if (!OnEdge(r)) return;                                                  // you already moved it yourself
    try {
      var p = System.IO.File.ReadAllText(HomeFile).Split(',');
      SetWindowPos(d, behind, int.Parse(p[0]), int.Parse(p[1]), int.Parse(p[2]), int.Parse(p[3]), 0x0010);
      if (p.Length > 4 && p[4] == "1") MaximizeQuiet(d);
      if (mark == "hidden") ShowWindow(d, 0);   // it was closed to the tray before we docked it: back to the tray
    } catch { }
  }
  // ---- companion app dock: same idea as Discord, its own home spot in <HomeFile>.app
  public Rectangle AppRect; public string AppProc = ""; bool appPlaced = false; IntPtr AppHad = IntPtr.Zero; IntPtr appWnd = IntPtr.Zero; int appFix = 0;
  // the app's real window: its biggest visible normal window. Not Windows' "main window", which can flip to a tool bar
  // the app opens (e.g. an on-screen display strip) - we must never dock that, or save its size as the app's home.
  static IntPtr AppWindow(string proc) {
    var pids = new System.Collections.Generic.HashSet<uint>();
    foreach (var pr in System.Diagnostics.Process.GetProcessesByName(proc)) using (pr) pids.Add((uint)pr.Id);
    if (pids.Count == 0) return IntPtr.Zero;
    IntPtr best = IntPtr.Zero; long bestArea = 0;
    EnumWindows((h, l) => { uint pid; GetWindowPid(h, out pid); if (!pids.Contains(pid) || !IsWindowVisible(h)) return true;
      long ex = GetWindowLongPtr(h, -20).ToInt64(); if ((ex & 0x80) != 0) return true;           // WS_EX_TOOLWINDOW: a bar/overlay, not the app
      if (GetWindow(h, 4) != IntPtr.Zero) return true;                                           // owned pop-up (dialog, menu)
      RECT r; GetWindowRect(h, out r); long a = (long)(r.R - r.L) * (r.B - r.T); if (a > bestArea) { bestArea = a; best = h; } return true; }, IntPtr.Zero);
    return best; }
  [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr h, uint cmd);
  void AppToEdge() {
    IntPtr d = AppWindow(AppProc); if (d == IntPtr.Zero) return;   // still starting: try again next pass
    if (IsHungAppWindow(d)) return;   // busy (e.g. mid scan): moving it now would freeze this loop; try next pass
    RECT r; GetWindowRect(d, out r);
    if (!appPlaced || d != appWnd) {
      appWnd = d;
      if (!OnEdge(r)) {
        bool max = IsZoomed(d); if (max) { RestoreQuiet(d); Thread.Sleep(150); GetWindowRect(d, out r); }
        if (HomeOk(d, r))   // never save a sliver / minimized / pushed-aside spot as its home; keep the old one
        try { System.IO.File.WriteAllText(HomeFile + ".app", AppProc + "," + r.L + "," + r.T + "," + (r.R - r.L) + "," + (r.B - r.T) + "," + (max ? 1 : 0)); } catch { }
      }
      appGen++;   // stop any going-home / tuck fixer still running from a quick Back
      if (IsIconic(d)) ShowWindow(d, 4);
      if (!PlaceVisible(d, AppRect, new IntPtr(-1))) DLog("app " + AppProc + ": Windows refused to move it (it may run as administrator)");
      appPlaced = true; appFix = 0; try { System.IO.File.WriteAllText(HomeFile + ".app-docked", AppProc); } catch { }
      // a program that just started grabs the keyboard: give it back to whatever you were using (your game)
      if (AppHad != IntPtr.Zero && AppHad != d && AppHad != Handle && IsWindow(AppHad)) { for (int i = 0; i < 12; i++) { if (GetForegroundWindow() == d) { GiveTo(AppHad, d); break; } Thread.Sleep(150); } }
      AppHad = IntPtr.Zero; return;
    }
    if (OnEdge(r) && !IsIconic(d) && (GetWindowLongPtr(d, -20).ToInt64() & 0x8) == 0) SetWindowPos(d, new IntPtr(-1), 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0010);
    // programs that rescale themselves when they land on a screen with other display scaling (Qt apps do) shrink right after the
    // move: check the visible frame and fit it again, a few times (then leave it, in case the program simply can't get that small)
    RECT vr; if (OnEdge(r) && appFix < 6 && DwmGetWindowAttribute(d, 9, out vr, Marshal.SizeOf(typeof(RECT))) == 0 &&
        (Math.Abs(vr.L - AppRect.X) > 8 || Math.Abs(vr.T - AppRect.Y) > 8 || Math.Abs(vr.R - AppRect.Right) > 8 || Math.Abs(vr.B - AppRect.Bottom) > 8)) {
      appFix++; PlaceVisible(d, AppRect, new IntPtr(-1)); }
  }
  // Back with "tuck behind the board": the app stays on the Edge, just below everything (the board covers it); no screen
  // change, so no rescaling and nothing to go wrong if it's busy. The Warchest button brings it to the front again.
  string tuckedProc = "";
  void AppTuck(string proc) {
    if (AppProc != "") { AppProc = ""; appPlaced = false; appWnd = IntPtr.Zero; AppHad = IntPtr.Zero; tuckedProc = ""; }
    if (tuckedProc == proc) return; tuckedProc = proc;
    IntPtr d = AppWindow(proc); if (d == IntPtr.Zero) return;
    SetWindowPos(d, new IntPtr(-2), 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0010 | 0x4000);   // not on top
    SetWindowPos(d, new IntPtr(1), 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0010 | 0x4000);    // bottom of the pile
    DLog("app " + proc + " tucked behind the board");
    int gen = ++appGen;
    var z = new Thread(() => { for (int i = 0; i < 40; i++) { Thread.Sleep(300); if (tuckedProc != proc || gen != appGen) return;   // busy app: make sure it sticks
        if ((GetWindowLongPtr(d, -20).ToInt64() & 0x8) != 0) { SetWindowPos(d, new IntPtr(-2), 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0010 | 0x4000); SetWindowPos(d, new IntPtr(1), 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0010 | 0x4000); } } });
    z.IsBackground = true; z.Start();
  }
  void AppHome() {
    tuckedProc = "";
    string proc = AppProc, marked = ""; if (proc == "" && !System.IO.File.Exists(HomeFile + ".app-docked")) return;   // idle: nothing of ours anywhere
    try { marked = System.IO.File.ReadAllText(HomeFile + ".app-docked").Trim(); } catch { }
    if (proc == "") proc = marked; if (proc == "") return;           // nothing of ours on the Edge
    AppProc = ""; appPlaced = false; appWnd = IntPtr.Zero; AppHad = IntPtr.Zero;
    try { System.IO.File.Delete(HomeFile + ".app-docked"); } catch { }
    IntPtr d = AppWindow(proc); if (d == IntPtr.Zero) return;
    RECT r; GetWindowRect(d, out r);
    IntPtr behind = Behind(d); int gen = ++appGen;
    SetWindowPos(d, new IntPtr(-2), 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0010 | 0x4000);
    SetWindowPos(d, behind, 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0010 | 0x4000);   // behind what you're using (your game), not on top of it
    var z = new Thread(() => { for (int i = 0; i < 40; i++) { Thread.Sleep(300); if (gen != appGen) return;
        if ((GetWindowLongPtr(d, -20).ToInt64() & 0x8) != 0) { SetWindowPos(d, new IntPtr(-2), 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0010 | 0x4000);
          if (behind != new IntPtr(-2)) SetWindowPos(d, behind, 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0010 | 0x4000); } } });
    z.IsBackground = true; z.Start();   // (0x4000 = don't wait for a busy app to answer)
    if (!OnEdge(r)) return;
    try { var p = System.IO.File.ReadAllText(HomeFile + ".app").Split(',');
      if (p[0] == proc) {
        int x = int.Parse(p[1]), y = int.Parse(p[2]), w = int.Parse(p[3]), h = int.Parse(p[4]); bool max = p.Length > 5 && p[5] == "1";
        SetWindowPos(d, behind, x, y, w, h, 0x0010 | 0x4000);   // 0x4000: don't wait for a busy app (e.g. mid RS scan)
        // it may rescale itself on arrival (other display scaling): put it right again, a few times
        // (it can rescale a second or two later, so keep watching ~4 s rather than stopping at the first good reading)
        var t = new Thread(() => { for (int i = 0; i < 40; i++) { Thread.Sleep(300); if (gen != appGen) return; RECT q; GetWindowRect(d, out q);
            if (!(Math.Abs(q.L - x) <= 8 && Math.Abs(q.T - y) <= 8 && Math.Abs(q.R - q.L - w) <= 8 && Math.Abs(q.B - q.T - h) <= 8))
              SetWindowPos(d, behind, x, y, w, h, 0x0010 | 0x4000); }
          if (max && gen == appGen) MaximizeQuiet(d); });
        t.IsBackground = true; t.Start();
      }
    } catch { }
  }
  [DllImport("user32.dll")] public static extern bool IsZoomed(IntPtr h);
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int a, out RECT r, int size);
  static bool PlaceVisible(IntPtr h, Rectangle t, IntPtr after) {   // visible frame (not the invisible resize border) = target; false = Windows refused
    if (!SetWindowPos(h, after, t.X, t.Y, t.Width, t.Height, 0x0010 | 0x0040)) return false;
    RECT wr, vr; GetWindowRect(h, out wr);
    if (DwmGetWindowAttribute(h, 9, out vr, Marshal.SizeOf(typeof(RECT))) != 0) return true;
    int l = vr.L - wr.L, tp = vr.T - wr.T, r = wr.R - vr.R, b = wr.B - vr.B;
    if (l == 0 && tp == 0 && r == 0 && b == 0) return true;
    return SetWindowPos(h, after, t.X - l, t.Y - tp, t.Width + l + r, t.Height + tp + b, 0x0010 | 0x0040);
  }
  public struct RECT { public int L, T, R, B; }
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int hh, uint f);
  // ---- cursor: a mouse click on the board puts the cursor straight back on the main screen (Ctrl+Alt+E lives in cursor-swap.ps1)
  Point lastMain = Point.Empty; System.Windows.Forms.Timer curTimer, liftTimer; public volatile bool AnyDocked = false;
  // Touching a docked window (Discord, a companion app) drags the pointer onto the Edge without a mouse click we could see.
  // So we listen to the touchscreen itself (copies of its reports, Raw Input, also while we're not in front): every report
  // restarts a 250 ms timer, and when the reports stop (finger lifted) a pointer left on the Edge goes back to the main screen.
  [StructLayout(LayoutKind.Sequential)] struct RAWINPUTDEVICE { public ushort page, usage; public uint flags; public IntPtr target; }
  [DllImport("user32.dll")] static extern bool RegisterRawInputDevices(RAWINPUTDEVICE[] d, uint n, uint size);
  public void StartTouchWatch() {
    liftTimer = new System.Windows.Forms.Timer(); liftTimer.Interval = 250;
    liftTimer.Tick += (s, e) => { liftTimer.Stop(); var c = Cursor.Position; if (AnyDocked && EdgeRect.Contains(c) && !Bounds.Contains(c)) ReturnCursor(); };
    var r = new RAWINPUTDEVICE[1]; r[0].page = 0x0D; r[0].usage = 0x04; r[0].flags = 0x100; r[0].target = Handle;   // digitizer / touch screen, INPUTSINK
    RegisterRawInputDevices(r, 1, (uint)Marshal.SizeOf(typeof(RAWINPUTDEVICE)));
  }
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern bool SetProp(IntPtr h, string name, IntPtr data);
  [DllImport("user32.dll")] static extern bool SetWindowFeedbackSetting(IntPtr h, int fb, uint flags, uint size, ref int val);
  public void QuietTouch() {
    SetProp(Handle, "MicrosoftTabletPenServiceProperty", new IntPtr(0x00000001 | 0x00000008 | 0x00000100 | 0x00010000)); // no press-and-hold, flicks, tap feedback
    int off = 0; for (int fb = 1; fb <= 11; fb++) SetWindowFeedbackSetting(Handle, fb, 0, 4, ref off);                   // no touch visuals
  }
  public void StartCursorHelper() {
    curTimer = new System.Windows.Forms.Timer(); curTimer.Interval = 60;
    curTimer.Tick += (s, e) => { var c = Cursor.Position; if (!EdgeRect.Contains(c)) lastMain = c; };
    curTimer.Start();
  }
  void ReturnCursor() {
    if (!PointerReturn) return; var main = Screen.PrimaryScreen.Bounds;
    Cursor.Position = (lastMain != Point.Empty && main.Contains(lastMain)) ? lastMain : new Point(main.X + main.Width / 2, main.Y + main.Height / 2);
  }
  protected override bool ShowWithoutActivation { get { return true; } }
  protected override CreateParams CreateParams { get { var cp = base.CreateParams; cp.ExStyle |= 0x08000000 | 0x00000080 | 0x00000008; return cp; } } // no-activate, tool window, topmost
  void Fwd(string type, int x, int y) { q.Add(new KeyValuePair<int, string>(Environment.TickCount, Api + "/api/tap?type=" + type + "&x=" + x + "&y=" + y)); }
  protected override void WndProc(ref Message m) {
    if (m.Msg == 0x00FF && AnyDocked && PointerReturn && liftTimer != null) { liftTimer.Stop(); liftTimer.Start(); }   // WM_INPUT: a touchscreen report
    switch (m.Msg) {
      case 0x0021: m.Result = (IntPtr)3; return;                      // WM_MOUSEACTIVATE -> MA_NOACTIVATE
      // Touch arrives as WM_POINTER messages. Handling them here stops Windows turning the touch into a mouse move,
      // so the cursor never jumps to the Edge and the game never sees a mouse movement.
      case 0x024B: m.Result = (IntPtr)3; return;                      // WM_POINTERACTIVATE -> PA_NOACTIVATE
      case 0x024C: if (touchDown && ((uint)((long)m.WParam & 0xFFFF)) == touchId) { touchDown = false; Fwd("up", OFF, OFF); } break;   // WM_POINTERCAPTURECHANGED: the lift will never come (board resized/hidden under the finger)
      case 0x0246: case 0x0245: case 0x0247: {                        // WM_POINTERDOWN / UPDATE / UP
        uint id = (uint)((long)m.WParam & 0xFFFF); uint type;
        if (GetPointerType(id, out type) && (type == 2 || type == 3)) { // PT_TOUCH, PT_PEN
          long lp = m.LParam.ToInt64(); var sp = new Point((short)(lp & 0xFFFF), (short)((lp >> 16) & 0xFFFF)); var cp = PointToClient(sp);
          // one finger at a time: a palm or second finger is ignored until the first one lifts
          if (m.Msg == 0x0246) { uint t0; if (touchDown && id != touchId) { if (GetPointerType(touchId, out t0)) { m.Result = IntPtr.Zero; return; } Fwd("up", OFF, OFF); }   // the first finger is gone but its lift got lost: end it, or touch would stay dead
            touchDown = true; touchId = id; Fwd("down", cp.X, cp.Y); }
          else if (m.Msg == 0x0245) { if (touchDown && id == touchId) Fwd("move", cp.X, cp.Y); }
          else { if (touchDown && id == touchId) { touchDown = false; Fwd("up", cp.X, cp.Y); } }
          m.Result = IntPtr.Zero; return;
        }
        break;
      }
      case 0x0201: { down = true; Capture = true; var p = Pt(m.LParam); Fwd("down", p.X, p.Y); m.Result = IntPtr.Zero; return; } // LBUTTONDOWN
      case 0x0202: { if (down) { down = false; Capture = false; var p = Pt(m.LParam); Fwd("up", p.X, p.Y); ReturnCursor(); } m.Result = IntPtr.Zero; return; }
      case 0x0200: { if (down) { var p = Pt(m.LParam); Fwd("move", p.X, p.Y); } m.Result = IntPtr.Zero; return; }
      case 0x0203: { var p = Pt(m.LParam); down = true; Capture = true; Fwd("down", p.X, p.Y); m.Result = IntPtr.Zero; return; }
      case 0x0215: if (down) { down = false; Fwd("up", OFF, OFF); } break;   // WM_CAPTURECHANGED: another window (UAC, lock screen, Alt+Tab) took the mouse: the lift will never come
      case 0x007B: m.Result = IntPtr.Zero; return;                       // WM_CONTEXTMENU: ignore
    }
    base.WndProc(ref m);
  }
  static Point Pt(IntPtr l) { long v = l.ToInt64(); return new Point((short)(v & 0xFFFF), (short)((v >> 16) & 0xFFFF)); }
  protected override void OnResize(EventArgs e) { base.OnResize(e); Fit(); }
  int padL = 0, padT = 0, padR = 0, padB = 0; bool measured = false;
  public void Fit() {
    if (Child == IntPtr.Zero) return;
    if (!measured) {
      MoveWindow(Child, 0, 0, ClientSize.Width, ClientSize.Height, true);
      IntPtr rw = FindChildByClass(Child, "Chrome_RenderWidgetHostHWND");
      if (rw != IntPtr.Zero) {
        RECT a; GetWindowRect(rw, out a); var tl = PointToClient(new Point(a.L, a.T)); var br = PointToClient(new Point(a.R, a.B));
        if (br.X - tl.X > 100 && br.Y - tl.Y > 100) { padL = tl.X; padT = tl.Y; padR = ClientSize.Width - br.X; padB = ClientSize.Height - br.Y; measured = true; }
      }
      if (!measured) { padT = TopCrop; }
    }
    MoveWindow(Child, -padL, -padT, ClientSize.Width + padL + padR, ClientSize.Height + padT + padB, true);
  }
  public string Pads() { return padL + "," + padT + "," + padR + "," + padB + (measured ? " (measured)" : " (fallback)"); }
  static IntPtr FindChildByClass(IntPtr parent, string cls) { IntPtr f = IntPtr.Zero;
    EnumChildWindows(parent, (h, l) => { var sb = new StringBuilder(128); GetClassName(h, sb, 128); if (sb.ToString() == cls) { f = h; return false; } return true; }, IntPtr.Zero); return f; }
  [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr p, EnumProc cb, IntPtr l);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool MoveWindow(IntPtr h, int x, int y, int w, int hh, bool r);
  [DllImport("user32.dll")] public static extern IntPtr SetParent(IntPtr c, IntPtr p);
  [DllImport("user32.dll")] public static extern bool EnableWindow(IntPtr h, bool e);
  [DllImport("user32.dll")] public static extern IntPtr GetWindowLongPtr(IntPtr h, int i);
  [DllImport("user32.dll")] public static extern IntPtr SetWindowLongPtr(IntPtr h, int i, IntPtr v);
  [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
  public static IntPtr FindTop(string title) { IntPtr f = IntPtr.Zero; EnumWindows((h, l) => { var sb = new StringBuilder(256); GetWindowText(h, sb, 256); if (IsWindowVisible(h) && sb.ToString() == title) { f = h; return false; } return true; }, IntPtr.Zero); return f; }
  // Chrome takes the keyboard when it starts. Once it sits inside this no-focus window, give the keyboard back to
  // whatever you were using (otherwise your first keys after logging in would go nowhere until you click something).
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] static extern bool AttachThreadInput(uint a, uint b, bool f);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, IntPtr p);
  [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
  public static IntPtr Fg() { return GetForegroundWindow(); }
  public string GiveBack(IntPtr prev) {
    IntPtr fg = GetForegroundWindow();
    if (fg != Child && fg != Handle) return "keyboard was not taken";
    if (prev == IntPtr.Zero || prev == Child || prev == Handle || !IsWindow(prev)) prev = FindTop("Program Manager");   // nothing before: the desktop
    if (prev == IntPtr.Zero) return "nothing to give the keyboard back to";
    return GiveTo(prev, fg);
  }
  // hand the keyboard from 'fg' (a window that just took it) back to 'prev'
  public static string GiveTo(IntPtr prev, IntPtr fg) {
    if (!IsWindow(prev)) return "window gone";
    uint a = GetWindowThreadProcessId(fg, IntPtr.Zero), me = GetCurrentThreadId();
    AttachThreadInput(a, me, true); SetForegroundWindow(prev); AttachThreadInput(a, me, false);
    if (GetForegroundWindow() == prev) return "keyboard given back";
    SwitchToThisWindow(prev, true); System.Threading.Thread.Sleep(150);         // Windows' own Alt+Tab call
    if (GetForegroundWindow() == prev) return "keyboard given back (switch)";
    // last resort: a lone Alt tap lifts Windows' focus lock for us. Never while you hold Ctrl/Shift/Alt/Win: it would add Alt to your combo
    foreach (int vk in new[] { 0x10, 0x11, 0x12, 0x5B, 0x5C }) if ((GetAsyncKeyState(vk) & 0x8000) != 0) return "keyboard give-back refused (keys held)";
    keybd_event(0x12, 0, 0, UIntPtr.Zero); keybd_event(0x12, 0, 2, UIntPtr.Zero);
    SetForegroundWindow(prev); System.Threading.Thread.Sleep(150);
    return GetForegroundWindow() == prev ? "keyboard given back (alt)" : "keyboard give-back refused";
  }
  [DllImport("user32.dll")] static extern void SwitchToThisWindow(IntPtr h, bool altTab);
  [DllImport("user32.dll")] static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
  [DllImport("user32.dll")] static extern short GetAsyncKeyState(int vk);
  // the board's own Chrome window: exact title AND Chrome's window class (an Explorer window named "Edge Board" must never be adopted)
  public static IntPtr FindChrome(string title) { IntPtr f = IntPtr.Zero; EnumWindows((h, l) => { if (!IsWindowVisible(h)) return true;
      var sb = new StringBuilder(256); GetWindowText(h, sb, 256); if (sb.ToString() != title) return true;
      var cb = new StringBuilder(64); GetClassName(h, cb, 64); if (cb.ToString() == "Chrome_WidgetWin_1") { f = h; return false; } return true; }, IntPtr.Zero); return f; }
  public void Adopt(IntPtr h) {
    long st = GetWindowLongPtr(h, -16).ToInt64();
    st &= ~(unchecked((long)0x80000000L) | 0x00C00000L | 0x00040000L | 0x00020000L | 0x00010000L);
    st |= 0x40000000L;                                                   // WS_CHILD
    SetWindowLongPtr(h, -16, new IntPtr(st));
    long ex = GetWindowLongPtr(h, -20).ToInt64(); ex &= ~(0x00040000L | 0x00000008L); SetWindowLongPtr(h, -20, new IntPtr(ex));
    SetParent(h, Handle); Child = h;
    EnableWindow(h, false);                                              // Chrome gets no input -> never activates; clicks fall through to us
    Fit();
  }
}
'@
if ($CompileOnly) { 'compiled OK'; exit 0 }

# one copy only
$me = $PID
$mine = Join-Path $here 'host.ps1'
if (Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object { $_.ProcessId -ne $me -and $_.CommandLine -and $_.CommandLine.Contains($mine) -and $_.CommandLine -notlike '*CompileOnly*' }) { 'already running'; exit 0 }
$base = $Url.TrimEnd('/')

# the service (server.js); started hidden if it isn't running
$up = $false; try { Invoke-RestMethod "$base/api/host" -TimeoutSec 2 | Out-Null; $up = $true } catch {}
if (-not $up) {
  $node = Join-Path $here 'runtime\node.exe'; if (-not (Test-Path $node)) { $node = (Get-Command node -ErrorAction Stop).Source }
  Start-Process -WindowStyle Hidden -FilePath $node -ArgumentList "`"$here\server.js`"" -WorkingDirectory $here
  for ($i = 0; $i -lt 40 -and -not $up; $i++) { Start-Sleep -Milliseconds 300; try { Invoke-RestMethod "$base/api/host" -TimeoutSec 2 | Out-Null; $up = $true } catch {} }
  if (-not $up) { throw 'Edge Board service did not start (see cache\server.log)' }
}
# which screen: settings choice or auto (touchscreen); if none is connected yet, start hidden and keep looking
$want = 'auto'; try { $want = [string](Invoke-RestMethod "$base/api/host" -TimeoutSec 2).screen } catch {}
$nm = ''; $r = [EdgeBoardHost]::FindEdge($want, [ref]$nm)
if ($r.IsEmpty) { 'No touchscreen bar found yet: the board stays hidden until one is connected (or pick a screen in settings).'; $r = New-Object System.Drawing.Rectangle 0, 0, 1280, 400 }
$X = $r.X; $Y = $r.Y; $W = $r.Width; $H = $r.Height

# Chrome (own profile, DevTools on loopback only, used to forward taps into the page)
$profileDir = Join-Path $here 'cache\chrome-board'
$prevFg = [EdgeBoardHost]::Fg()   # the window you were using before the board's Chrome starts
$cdpUp = $false; try { $pages = Invoke-RestMethod "http://127.0.0.1:$CdpPort/json" -TimeoutSec 2; $cdpUp = [bool]($pages | Where-Object { $_.type -eq 'page' -and $_.url -like "$Url*" }) } catch {}
if (-not $cdpUp) {
  Get-CimInstance Win32_Process -Filter "Name='chrome.exe' OR Name='msedge.exe'" | Where-Object { $_.CommandLine -and $_.CommandLine.Contains($profileDir) } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  Start-Sleep 1
  $chrome = @("$env:ProgramFiles\Google\Chrome\Application\chrome.exe", "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe", "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe",
             "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe", "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
  if (-not $chrome) { throw 'Google Chrome or Microsoft Edge is needed to draw the board' }
  Start-Process $chrome -ArgumentList @("--app=$Url", "--user-data-dir=`"$profileDir`"", "--remote-debugging-port=$CdpPort", "--remote-debugging-address=127.0.0.1",
    "--window-position=$X,$Y", "--window-size=$W,$H", '--no-first-run', '--no-default-browser-check', '--hide-crash-restore-bubble', '--disable-session-crashed-bubble', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-features=Translate', '--overscroll-history-navigation=0', '--autoplay-policy=no-user-gesture-required')
}
$c = [IntPtr]::Zero
for ($i = 0; $i -lt 80 -and $c -eq [IntPtr]::Zero; $i++) { Start-Sleep -Milliseconds 250; $c = [EdgeBoardHost]::FindChrome('Edge Board') }
if ($c -eq [IntPtr]::Zero) { throw 'Edge Board Chrome window did not appear' }

# how tall is Chrome's own title bar? (outer - inner height of the page)
$crop = 0
try {
  $tgt = (Invoke-RestMethod "http://127.0.0.1:$CdpPort/json") | Where-Object { $_.type -eq 'page' -and $_.url -like "$Url*" } | Select-Object -First 1
  if ($tgt) {
    $ws = New-Object System.Net.WebSockets.ClientWebSocket
    $ws.ConnectAsync([Uri]$tgt.webSocketDebuggerUrl, [Threading.CancellationToken]::None).Wait()
    $msg = [Text.Encoding]::UTF8.GetBytes('{"id":1,"method":"Runtime.evaluate","params":{"expression":"window.outerHeight - window.innerHeight","returnByValue":true}}')
    $ws.SendAsync([ArraySegment[byte]]$msg, 'Text', $true, [Threading.CancellationToken]::None).Wait()
    $buf = New-Object byte[] 4096; $r = $ws.ReceiveAsync([ArraySegment[byte]]$buf, [Threading.CancellationToken]::None); $r.Wait()
    $crop = [int](([Text.Encoding]::UTF8.GetString($buf, 0, $r.Result.Count) | ConvertFrom-Json).result.result.value)
    $ws.Dispose()
  }
} catch { "title bar measure failed: $_" }

$host_ = New-Object EdgeBoardHost
$host_.Api = $base; $host_.TopCrop = [Math]::Max(0, $crop)
$host_.EdgeRect = New-Object System.Drawing.Rectangle $X, $Y, $W, $H
$host_.EdgeName = $nm; $host_.Want = $want
$host_.Bounds = $host_.EdgeRect
$host_.HomeFile = Join-Path $here 'cache\discord-home.txt'
$host_.LogFile = Join-Path $here 'cache\dock.log'
$host_.Show()
$host_.Adopt($c)
$gb = $host_.GiveBack($prevFg)
$host_.StartWatch()
$host_.StartCursorHelper(); $host_.StartTouchWatch()
$host_.QuietTouch()
"Edge Board hosted on $nm at $X,$Y ${W}x$H (page insets $($host_.Pads())); $gb; taps forwarded, focus never taken."
$t = New-Object System.Windows.Forms.Timer; $t.Interval = 2000
$script:lost = $false; $began = Get-Date
$t.Add_Tick({ if (-not [EdgeBoardHost]::IsWindow($host_.Child)) { $script:lost = $true; if (((Get-Date) - $began).TotalSeconds -le 60) { $host_.AllHome() }; $host_.Close() } })
$t.Start()
[System.Windows.Forms.Application]::Run($host_)
# the board's Chrome crashed or restarted itself for an update: start again (not when it dies right after starting, over and over)
if ($script:lost -and ((Get-Date) - $began).TotalSeconds -gt 60) {
  Start-Process powershell.exe -WindowStyle Hidden -ArgumentList "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$here\host.ps1`" -Url $Url -CdpPort $CdpPort"
}
