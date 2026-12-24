# =====================================================================================================
#  Edge Discord Dock - the helper
# =====================================================================================================
#  What it does
#    Moves your real Discord window onto part of the Corsair XENEON EDGE (on top of the iCUE widgets)
#    when you tap the Discord button in an Edge Discord Dock iCUE widget, and puts it back when you tap
#    again. iCUE widgets are sandboxed and cannot move windows themselves, so they ask this helper.
#
#  What it does NOT do
#    - No internet. It only listens on 127.0.0.1:29432 (this PC) and refuses requests from websites.
#    - No admin rights, no install, no drivers, no changes to Discord or iCUE files.
#    - While Discord is NOT docked it does nothing but wait for the button (no watching of touch,
#      mouse or keyboard, no hotkey). See "Docked-only features" below.
#
#  Docked-only features (switched on when Discord goes down, off again when it goes back up)
#    - Keep Discord on top of the iCUE widgets.
#    - Pointer return: touching Discord makes Windows move the mouse pointer to your finger; after
#      your finger leaves the glass the pointer goes back to where it was on your main screen.
#      (Uses the touchscreen's own reports through Windows "Raw Input"; nothing is blocked or recorded.)
#    - Ctrl+Alt+E: mouse pointer jumps between the main screen and the Edge.
#    - Hides Discord's member list (presses Discord's own "Hide Member List" button through Windows
#      UI Automation, no mouse) and shows it again when Discord goes back.
#
#  Files it writes (in .\data): discord-home.txt (where Discord was on your main screen),
#  members-hidden.txt (exists only while it hid the member list). Nothing else.
#
#  Run:  powershell -ExecutionPolicy Bypass -File dock.ps1 [-Port 29432] [-CompileOnly]
#  Stop: tray icon (purple chat bubble) > right-click > Exit. Exit puts Discord back first.
#
#  The code below is C# compiled by PowerShell on the fly (Add-Type), so there is nothing pre-built
#  or hidden: this file IS the program.
# =====================================================================================================
param([int]$Port = 29432, [switch]$CompileOnly)
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
# real pixels on every screen whatever its Windows scaling, so the Edge is found as 2560x720 (and a scaled 5120x1440 isn't)
Add-Type -Name Dpi -Namespace EDD -MemberDefinition '[DllImport("user32.dll")] public static extern IntPtr SetProcessDpiAwarenessContext(IntPtr v);'
try { [EDD.Dpi]::SetProcessDpiAwarenessContext([IntPtr](-4)) | Out-Null } catch {}
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type -ReferencedAssemblies System.Windows.Forms, System.Drawing, UIAutomationClient, UIAutomationTypes @'
using System; using System.Drawing; using System.IO; using System.Net; using System.Net.Sockets; using System.Text;
using System.Threading; using System.Windows.Forms; using System.Runtime.InteropServices; using System.Windows.Automation;

public class Dock : Form {
  public string DataDir = ""; public int Port = 29432;

  // ---- state -------------------------------------------------------------------------------------
  NotifyIcon tray;
  bool docked = false;            // Discord is down on the Edge (docked-only features are on)
  string slot = "right";          // where Discord goes: left | middle | right | left2 | right2 | full
  bool hideMembers = false;       // off unless the widget switches it on (English Discord only). widget setting: hide Discord's member list while docked
  bool mouseBack = true;          // widget setting: pointer goes home after touching the Edge
  bool hotkeyWanted = true;       // widget setting: Ctrl+Alt+E while docked
  bool hotkeyOn = false, touchOn = false;
  Point homePointer = new Point(-1, -1);                 // last pointer spot on the main screen
  System.Windows.Forms.Timer keepTimer = new System.Windows.Forms.Timer();    // docked: keep Discord on top
  System.Windows.Forms.Timer pointerTimer = new System.Windows.Forms.Timer(); // docked: remember main-screen pointer spot
  System.Windows.Forms.Timer liftTimer = new System.Windows.Forms.Timer();    // fires when the finger has left the glass

  // ---- Windows functions used (user32 / dwmapi) ----------------------------------------------------
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
  [StructLayout(LayoutKind.Sequential)] struct RAWINPUTDEVICE { public ushort page, usage; public uint flags; public IntPtr target; }
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int hh, uint f);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] static extern IntPtr GetWindowLongPtr(IntPtr h, int i);
  [DllImport("user32.dll")] static extern bool RegisterHotKey(IntPtr h, int id, uint mods, uint vk);
  [DllImport("user32.dll")] static extern bool UnregisterHotKey(IntPtr h, int id);
  [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] static extern bool RegisterRawInputDevices(RAWINPUTDEVICE[] d, uint n, uint size);
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int a, out RECT r, int size);
  static readonly IntPtr TOPMOST = new IntPtr(-1), NOT_TOPMOST = new IntPtr(-2);
  const uint NOSIZE = 0x1, NOMOVE = 0x2, NOACTIVATE = 0x10, SHOWWINDOW = 0x40;

  public Dock() {
    SetProcessDPIAware();   // real pixel coordinates on scaled screens
    // an invisible 1x1 window: it only exists to receive the hotkey and touchscreen messages
    ShowInTaskbar = false; FormBorderStyle = FormBorderStyle.None; Opacity = 0; Size = new Size(1, 1);
    StartPosition = FormStartPosition.Manual; Location = new Point(-32000, -32000);

    tray = new NotifyIcon(); tray.Text = "Edge Discord Dock"; tray.Icon = MakeIcon(); tray.Visible = true;
    var menu = new ContextMenuStrip();
    menu.Items.Add("Discord down to the Edge", null, (s, e) => Down(slot));
    menu.Items.Add("Discord back up", null, (s, e) => Up());
    menu.Items.Add(new ToolStripSeparator());
    menu.Items.Add("Exit (puts Discord back)", null, (s, e) => { Up(); var mt = membersThread; if (mt != null) mt.Join(4500); tray.Visible = false; Application.Exit(); });   // let it show the member list again first
    tray.ContextMenuStrip = menu;
    tray.DoubleClick += (s, e) => { if (docked) Up(); else Down(slot); };

    keepTimer.Interval = 1500; keepTimer.Tick += (s, e) => KeepOnTop();
    pointerTimer.Interval = 150; pointerTimer.Tick += (s, e) => { var p = Cursor.Position; if (!EdgeBounds().Contains(p)) homePointer = p; };
    liftTimer.Interval = 250; liftTimer.Tick += (s, e) => { liftTimer.Stop(); PointerHome(); };
  }
  // tool window: not shown in Alt+Tab. Start the little web server once the window exists.
  protected override CreateParams CreateParams { get { var cp = base.CreateParams; cp.ExStyle |= 0x80; return cp; } }
  protected override void OnHandleCreated(EventArgs e) { base.OnHandleCreated(e); var t = new Thread(Serve); t.IsBackground = true; t.Start(); }

  // ==== screens and the Discord window =============================================================
  static Rectangle EdgeBounds() {   // the XENEON EDGE = the 2560x720 display
    foreach (var s in Screen.AllScreens) if (s.Bounds.Width == 2560 && s.Bounds.Height == 720) return s.Bounds;
    return Rectangle.Empty;
  }
  static Rectangle SlotRect(Rectangle e, string slot) {   // iCUE lays the Edge out in thirds
    int t = e.Width / 3;
    switch (slot) {
      case "left":   return new Rectangle(e.X, e.Y, t, e.Height);
      case "middle": return new Rectangle(e.X + t, e.Y, t, e.Height);
      case "left2":  return new Rectangle(e.X, e.Y, 2 * t, e.Height);
      case "right2": return new Rectangle(e.X + t, e.Y, e.Width - t, e.Height);
      case "full":   return e;
      default:       return new Rectangle(e.X + 2 * t, e.Y, e.Width - 2 * t, e.Height);   // right
    }
  }
  delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", EntryPoint = "GetWindowThreadProcessId")] static extern uint GetWindowPid(IntPtr h, out uint pid);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsHungAppWindow(IntPtr h);
  [DllImport("user32.dll")] static extern short GetAsyncKeyState(int vk);
  // Discord's main window, also when it is closed to the tray (then it is hidden): its biggest window whose title ends in
  // "Discord". Windows' own "main window" is nothing in the tray, and can be a call pop-out or the overlay.
  static IntPtr DiscordWindow() {
    var pids = new System.Collections.Generic.HashSet<uint>(); foreach (var p in System.Diagnostics.Process.GetProcessesByName("Discord")) using (p) pids.Add((uint)p.Id);
    if (pids.Count == 0) return IntPtr.Zero; IntPtr best = IntPtr.Zero; long bestArea = 0;
    EnumWindows((h, l) => { uint pid; GetWindowPid(h, out pid); if (!pids.Contains(pid)) return true;
      var t = new StringBuilder(300); GetWindowText(h, t, 300); if (!t.ToString().EndsWith("Discord")) return true;
      RECT r; GetWindowRect(h, out r); long a = (long)(r.R - r.L) * (r.B - r.T);
      if (IsWindowVisible(h)) a += 1L << 40;   // a visible window always beats a hidden one
      if (a > bestArea) { bestArea = a; best = h; } return true; }, IntPtr.Zero);
    return best;
  }
  bool wasInTray = false;   // it was closed to the tray before we docked it: back to the tray afterwards
  static bool OnEdge(IntPtr d) { var e = EdgeBounds(); if (e.IsEmpty || d == IntPtr.Zero) return false; RECT r; GetWindowRect(d, out r); return e.Contains((r.L + r.R) / 2, (r.T + r.B) / 2); }
  // place a window so its VISIBLE frame matches the target (Windows adds invisible resize borders)
  static void Place(IntPtr h, Rectangle t, IntPtr z) {
    SetWindowPos(h, z, t.X, t.Y, t.Width, t.Height, SHOWWINDOW | NOACTIVATE);
    RECT w, v; GetWindowRect(h, out w);
    if (DwmGetWindowAttribute(h, 9, out v, Marshal.SizeOf(typeof(RECT))) == 0) {
      int l = v.L - w.L, tp = v.T - w.T, r = w.R - v.R, b = w.B - v.B;
      if (l != 0 || tp != 0 || r != 0 || b != 0) SetWindowPos(h, z, t.X - l, t.Y - tp, t.Width + l + r, t.Height + tp + b, SHOWWINDOW | NOACTIVATE);
    }
  }

  // ==== Discord down / up ===========================================================================
  string HomeFile { get { return Path.Combine(DataDir, "discord-home.txt"); } }
  string MembersFile { get { return Path.Combine(DataDir, "members-hidden.txt"); } }

  public string Down(string where) {
    slot = where;
    var e = EdgeBounds(); if (e.IsEmpty) return "no-edge";
    IntPtr d = DiscordWindow(); if (d == IntPtr.Zero) return "no-discord";
    if (IsHungAppWindow(d)) return "busy";   // Discord isn't responding: moving it now would freeze this helper too
    if (!docked) wasInTray = !IsWindowVisible(d);
    IntPtr fg = GetForegroundWindow();   // restoring a window activates it: hand the keyboard back afterwards
    if (!OnEdge(d)) {   // remember where Discord lives on the main screen (and if it was maximized)
      bool max = IsZoomed(d); if (max) { ShowWindow(d, 9); Thread.Sleep(150); }
      RECT r; GetWindowRect(d, out r);
      // minimized it sits at -32000 in a tiny box: that is not a home (keep the old one)
      if (!IsIconic(d) && r.R - r.L >= 400 && r.B - r.T >= 300) try { File.WriteAllText(HomeFile, r.L + "," + r.T + "," + (r.R - r.L) + "," + (r.B - r.T) + "," + (max ? 1 : 0)); } catch { }
    }
    if (IsIconic(d) || !IsWindowVisible(d)) ShowWindow(d, 4); else if (IsZoomed(d)) ShowWindow(d, 9);   // un-minimize / un-maximize
    if (fg != IntPtr.Zero && fg != d && GetForegroundWindow() == d) GiveBack(fg, d);   // ...without keeping the keyboard
    Place(d, SlotRect(e, slot), TOPMOST);   // "always on top" so it sits above iCUE's widget screen
    if (hideMembers) Members(d, true);
    StartDockedFeatures();
    return "down";
  }
  public string Up() {
    IntPtr d = DiscordWindow();
    if (d != IntPtr.Zero && IsHungAppWindow(d)) { SetWindowPos(d, NOT_TOPMOST, 0, 0, 0, 0, NOSIZE | NOMOVE | NOACTIVATE | 0x4000); return "busy"; }   // 0x4000: don't wait for it; tap again when it answers
    StopDockedFeatures();
    if (d == IntPtr.Zero) return "no-discord";
    Members(d, false);                                              // show the member list again if we hid it
    SetWindowPos(d, NOT_TOPMOST, 0, 0, 0, 0, NOSIZE | NOMOVE | NOACTIVATE);
    if (!OnEdge(d)) return "up";                                    // you already moved it yourself
    try {
      var p = File.ReadAllText(HomeFile).Split(','); var home = new Rectangle(int.Parse(p[0]), int.Parse(p[1]), int.Parse(p[2]), int.Parse(p[3]));
      bool seen = false; foreach (var s in Screen.AllScreens) { var i = Rectangle.Intersect(s.WorkingArea, home); if (s.Bounds != EdgeBounds() && i.Width > 150 && i.Height > 100) seen = true; }
      if (!seen) throw new Exception("that screen is gone");   // unplugged or rearranged: use the biggest other screen below
      SetWindowPos(d, NOT_TOPMOST, int.Parse(p[0]), int.Parse(p[1]), int.Parse(p[2]), int.Parse(p[3]), NOACTIVATE);
      if (p.Length > 4 && p[4] == "1") { IntPtr fg = GetForegroundWindow(); ShowWindow(d, 3); if (fg != IntPtr.Zero && fg != d && GetForegroundWindow() == d) GiveBack(fg, d); }   // it was maximized (without taking the keyboard)
    } catch {   // no saved spot yet: centre it on the biggest other screen
      var w = BiggestOtherScreen(); SetWindowPos(d, NOT_TOPMOST, w.X + w.Width / 6, w.Y + w.Height / 8, w.Width * 2 / 3, w.Height * 3 / 4, NOACTIVATE);
    }
    if (wasInTray) { ShowWindow(d, 0); wasInTray = false; }
    return "up";
  }
  void KeepOnTop() {   // runs every 1.5 s, only while docked
    IntPtr d = DiscordWindow(); if (d == IntPtr.Zero) { StopDockedFeatures(); wasInTray = false; return; }   // Discord was closed: nothing is docked any more
    if (IsHungAppWindow(d)) return;   // not responding: try again next time
    if (!OnEdge(d)) { StopDockedFeatures(); SetWindowPos(d, NOT_TOPMOST, 0, 0, 0, 0, NOSIZE | NOMOVE | NOACTIVATE); return; }   // you dragged it off the Edge: leave it alone
    if (!IsIconic(d) && (GetWindowLongPtr(d, -20).ToInt64() & 0x8) == 0) SetWindowPos(d, TOPMOST, 0, 0, 0, 0, NOSIZE | NOMOVE | NOACTIVATE);
  }
  // Discord's own "Hide Member List" / "Show Member List" button, pressed through Windows UI Automation
  // (the accessibility interface screen readers use): no mouse movement. Pressing it makes Discord grab the keyboard a
  // moment later, so whoever had the keyboard (your game) gets it straight back. If Discord renames the button, this does nothing.
  readonly object membersLock = new object(); Thread membersThread;   // one at a time: a quick down + up must not end with the list hidden
  void Members(IntPtr d, bool hide) {
    var t = new Thread(() => { lock (membersLock) try {
      if (!hide && !File.Exists(MembersFile)) return;   // only re-show it if WE hid it
      Thread.Sleep(400); AutomationElement b = null; var root = AutomationElement.FromHandle(d);
      for (int i = 0; i < 6 && b == null; i++) {        // Discord builds its accessibility tree on first request
        foreach (AutomationElement x in root.FindAll(TreeScope.Descendants, new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Button)))
          { var nm = (x.Current.Name ?? "").Trim(); if (nm == "Hide Member List" || nm == "Show Member List") { b = x; break; } }   // exactly Discord's own button, not a message button that mentions it
        if (b == null) Thread.Sleep(500); }
      if (b == null) return;
      string n = b.Current.Name; IntPtr had = GetForegroundWindow(); bool pressed = false;
      if (hide && n.StartsWith("Hide")) { ((InvokePattern)b.GetCurrentPattern(InvokePattern.Pattern)).Invoke(); File.WriteAllText(MembersFile, "1"); pressed = true; }
      else if (!hide) { if (n.StartsWith("Show")) { ((InvokePattern)b.GetCurrentPattern(InvokePattern.Pattern)).Invoke(); pressed = true; } File.Delete(MembersFile); }
      if (pressed && had != d && had != IntPtr.Zero) for (int i = 0; i < 10; i++) { Thread.Sleep(150); if (GetForegroundWindow() == d) { GiveBack(had, d); break; } }
    } catch { } });
    t.IsBackground = true; membersThread = t; t.Start();
  }

  // hand the keyboard back from 'from' (Discord, which just took it) to 'to' (what you were using)
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] static extern bool AttachThreadInput(uint a, uint b, bool f);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, IntPtr p);
  [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] static extern void SwitchToThisWindow(IntPtr h, bool altTab);
  [DllImport("user32.dll")] static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
  [DllImport("user32.dll")] static extern bool IsWindow(IntPtr h);
  static void GiveBack(IntPtr to, IntPtr from) {
    if (!IsWindow(to)) return;
    uint a = GetWindowThreadProcessId(from, IntPtr.Zero), me = GetCurrentThreadId();
    AttachThreadInput(a, me, true); SetForegroundWindow(to); AttachThreadInput(a, me, false);
    if (GetForegroundWindow() == to) return;
    SwitchToThisWindow(to, true); Thread.Sleep(150); if (GetForegroundWindow() == to) return;
    foreach (int vk in new[] { 0x10, 0x11, 0x12, 0x5B, 0x5C }) if ((GetAsyncKeyState(vk) & 0x8000) != 0) return;   // you hold Shift/Ctrl/Alt/Win: an Alt tap would join your combo
    keybd_event(0x12, 0, 0, UIntPtr.Zero); keybd_event(0x12, 0, 2, UIntPtr.Zero); SetForegroundWindow(to);   // a lone Alt tap lifts Windows' focus lock
  }

  // ==== docked-only features: on when Discord goes down, off when it goes up ========================
  void StartDockedFeatures() {
    docked = true;
    var p = Cursor.Position; if (!EdgeBounds().Contains(p)) homePointer = p;
    keepTimer.Start(); pointerTimer.Start();
    // touchscreen reports (HID usage page 0x0D "Digitizer", usage 0x04 "Touch Screen"); INPUTSINK (0x100) = also when
    // this invisible window is not in front. This only receives copies; touch keeps working normally everywhere.
    if (mouseBack && !touchOn) touchOn = RawTouch(0x100, Handle);
    if (hotkeyWanted && !hotkeyOn) hotkeyOn = RegisterHotKey(Handle, 1, 0x0001 | 0x0002 | 0x4000, 0x45);   // Ctrl+Alt+E. Fails quietly if another app owns it.
  }
  void StopDockedFeatures() {
    docked = false;
    keepTimer.Stop(); pointerTimer.Stop(); liftTimer.Stop();
    if (touchOn) { RawTouch(0x1, IntPtr.Zero); touchOn = false; }   // 0x1 = RIDEV_REMOVE: stop receiving touch reports
    if (hotkeyOn) { UnregisterHotKey(Handle, 1); hotkeyOn = false; }
  }
  bool RawTouch(uint flags, IntPtr target) {
    var r = new RAWINPUTDEVICE[1]; r[0].page = 0x0D; r[0].usage = 0x04; r[0].flags = flags; r[0].target = target;
    return RegisterRawInputDevices(r, 1, (uint)Marshal.SizeOf(typeof(RAWINPUTDEVICE)));
  }
  // Touching Discord moves the pointer to your finger but sends no mouse click, so we go by the touchscreen:
  // every report restarts a 250 ms timer; when the reports stop, the finger is off the glass.
  void PointerHome() {
    var e = EdgeBounds(); if (e.IsEmpty || !e.Contains(Cursor.Position)) return;
    var h = homePointer.X != -1 ? homePointer : Centre(BiggestOtherScreen());
    SetCursorPos(h.X, h.Y);   // keyboard focus stays in Discord, so you can still type
  }
  static Rectangle BiggestOtherScreen() {
    var e = EdgeBounds(); Rectangle best = Rectangle.Empty;
    foreach (var s in Screen.AllScreens) if (s.Bounds != e && s.Bounds.Width * s.Bounds.Height > best.Width * best.Height) best = s.WorkingArea;
    return best.IsEmpty ? Screen.PrimaryScreen.WorkingArea : best;
  }
  static Point Centre(Rectangle r) { return new Point(r.X + r.Width / 2, r.Y + r.Height / 2); }
  protected override void WndProc(ref Message m) {
    if (m.Msg == 0x00FF && docked && mouseBack) { liftTimer.Stop(); liftTimer.Start(); }   // WM_INPUT: a touchscreen report (only registered while docked)
    if (m.Msg == 0x0312 && m.WParam.ToInt32() == 1) {                                        // WM_HOTKEY: Ctrl+Alt+E
      var e = EdgeBounds(); var p = Cursor.Position;
      if (!e.IsEmpty && e.Contains(p)) { var h = homePointer.X != -1 ? homePointer : Centre(BiggestOtherScreen()); SetCursorPos(h.X, h.Y); }
      else if (!e.IsEmpty) SetCursorPos(e.X + e.Width / 2, e.Y + e.Height / 2);
    }
    base.WndProc(ref m);
  }

  // ==== the tiny web server the widgets talk to (127.0.0.1 only) ====================================
  //   GET  /status            -> {"ok":true,"down":...,"discord":...,"edge":...}
  //   POST /toggle | /down | /up
  //   query: slot=left|middle|right|left2|right2|full  members=0|1  mouseback=0|1  hotkey=0|1
  void Serve() {
    TcpListener l;
    try { l = new TcpListener(IPAddress.Loopback, Port); l.Start(); }   // Loopback = reachable from this PC only
    catch { RunOnUi(() => { MessageBox.Show("Edge Discord Dock is already running (or port " + Port + " is in use).", "Edge Discord Dock"); tray.Visible = false; Application.Exit(); }); return; }
    while (true) { try { var c = l.AcceptTcpClient(); var t = new Thread(() => Answer(c)); t.IsBackground = true; t.Start(); } catch { } }
  }
  string RunOnUi(Func<string> f) { for (int i = 0; i < 50 && !IsHandleCreated; i++) Thread.Sleep(100); return (string)Invoke(f); }
  void RunOnUi(Action a) { for (int i = 0; i < 50 && !IsHandleCreated; i++) Thread.Sleep(100); try { BeginInvoke(a); } catch { } }
  static string Q(string query, string k) {
    foreach (var part in query.TrimStart('?').Split('&')) { var kv = part.Split('='); if (kv.Length == 2 && kv[0] == k) return Uri.UnescapeDataString(kv[1]); }
    return null;
  }
  void Answer(TcpClient c) {
    using (c) try {
      c.ReceiveTimeout = 3000; var s = c.GetStream(); var buf = new byte[16384]; int n = 0, end = -1;
      while (end < 0 && n < buf.Length) { int k = s.Read(buf, n, buf.Length - n); if (k <= 0) return; n += k; end = Encoding.ASCII.GetString(buf, 0, n).IndexOf("\r\n\r\n"); }
      if (end < 0) return;   // the headers must be complete: a website could push the ones that give it away past the end
      var lines = Encoding.ASCII.GetString(buf, 0, end).Split(new[] { "\r\n" }, StringSplitOptions.None);
      var first = lines[0].Split(' '); if (first.Length < 2) return;
      string method = first[0], target = first[1], origin = "", host = "", brand = "", agent = "";
      var seen = new System.Collections.Generic.HashSet<string>();   // only real headers (never the message body, which a website can fill in), each one once
      for (int li = 1; li < lines.Length; li++) { var ln = lines[li]; var i = ln.IndexOf(':'); if (i < 0) continue; var k = ln.Substring(0, i).Trim().ToLower(); var v = ln.Substring(i + 1).Trim();
        if ((k == "origin" || k == "host" || k == "sec-ch-ua" || k == "user-agent") && !seen.Add(k)) return;
        if (k == "origin") origin = v; else if (k == "host") host = v; else if (k == "sec-ch-ua") brand = v; else if (k == "user-agent") agent = v; }
      string path = target, query = ""; int qi = target.IndexOf('?'); if (qi >= 0) { path = target.Substring(0, qi); query = target.Substring(qi); }

      // Safety: websites open in your browser could also try to call 127.0.0.1. They always send an
      // http(s) Origin; iCUE widgets don't. Refuse web origins, and refuse odd Host names (DNS rebinding).
      bool webOrigin = (origin.StartsWith("http://") || origin.StartsWith("https://")) && !System.Text.RegularExpressions.Regex.IsMatch(origin, @"^http://(127\.0\.0\.1|localhost)(:\d+)?$");   // exact: not http://127.0.0.1.evil.com
      // a website can hide behind "Origin: null" (a sandboxed frame) but the usual browsers say who they are (a plain unbranded Chromium doesn't); iCUE's web engine names none of these
      if ((origin != "" || method != "GET") && (System.Text.RegularExpressions.Regex.IsMatch(brand, "Google Chrome|Microsoft Edge|Brave|Opera|Vivaldi") || System.Text.RegularExpressions.Regex.IsMatch(agent, @"Firefox/|Edg/|OPR/|Version/[\d.]+ .*Safari/"))) webOrigin = true;
      bool hostOk = System.Text.RegularExpressions.Regex.IsMatch(host, @"^(127\.0\.0\.1|localhost):\d+$");
      string body; int code = 200;
      if (!hostOk || webOrigin) { code = 403; body = "{\"ok\":false}"; }
      else {
        string sl = Q(query, "slot") ?? slot; if (Array.IndexOf(new[] { "left", "middle", "right", "left2", "right2", "full" }, sl) < 0) sl = "right";
        string v;
        bool acts = method == "POST" && (path == "/down" || path == "/up" || path == "/toggle");
        if (acts) {   // settings only with a tap (POST): a plain GET, which any web page can make, only reads
          if ((v = Q(query, "members")) != null) hideMembers = v != "0";
          if ((v = Q(query, "mouseback")) != null) mouseBack = v != "0";
          if ((v = Q(query, "hotkey")) != null) hotkeyWanted = v != "0"; }
        string r = "ok";   // window and hotkey work happens on the UI thread
        if (method == "POST" && path == "/down") r = RunOnUi(() => Down(sl));
        else if (method == "POST" && path == "/up") r = RunOnUi(() => Up());
        else if (method == "POST" && path == "/toggle") r = RunOnUi(() => docked && OnEdge(DiscordWindow()) ? Up() : Down(sl));
        else if (path != "/status") { code = 404; r = "not-found"; }
        body = "{\"ok\":" + (code == 200 ? "true" : "false") + ",\"result\":\"" + r + "\",\"down\":" + (docked ? "true" : "false")
             + ",\"discord\":" + (DiscordWindow() != IntPtr.Zero ? "true" : "false") + ",\"edge\":" + (!EdgeBounds().IsEmpty ? "true" : "false")
             + ",\"slot\":\"" + slot + "\",\"touchWatch\":" + (touchOn ? "true" : "false") + ",\"hotkey\":" + (hotkeyOn ? "true" : "false") + "}";
      }
      var bytes = Encoding.UTF8.GetBytes(body);
      var head = "HTTP/1.1 " + code + (code == 200 ? " OK" : " Error") + "\r\nContent-Type: application/json\r\nCache-Control: no-store\r\nAccess-Control-Allow-Origin: *\r\nContent-Length: " + bytes.Length + "\r\nConnection: close\r\n\r\n";
      var hb = Encoding.ASCII.GetBytes(head); s.Write(hb, 0, hb.Length); s.Write(bytes, 0, bytes.Length);
    } catch { }
  }

  static Icon MakeIcon() {   // purple chat bubble, drawn here so no image file is needed
    var b = new Bitmap(32, 32); using (var g = Graphics.FromImage(b)) { g.SmoothingMode = System.Drawing.Drawing2D.SmoothingMode.AntiAlias;
      g.FillEllipse(new SolidBrush(Color.FromArgb(88, 101, 242)), 1, 1, 30, 30);
      g.FillRectangle(Brushes.White, 8, 11, 16, 9); g.FillPolygon(Brushes.White, new[] { new Point(11, 20), new Point(16, 20), new Point(11, 25) }); }
    return Icon.FromHandle(b.GetHicon());
  }
}
'@
if ($CompileOnly) { 'compiled OK'; return }
$data = Join-Path $here 'data'; New-Item -ItemType Directory -Force $data | Out-Null
$f = New-Object Dock; $f.DataDir = $data; $f.Port = $Port
[System.Windows.Forms.Application]::Run($f)
