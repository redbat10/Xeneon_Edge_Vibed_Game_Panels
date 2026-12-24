# Shows the MFD on the XENEON EDGE in a frameless, always-on-top window that never takes focus.
# Chrome only draws the page; it gets no mouse/touch input (that is what makes Chrome grab focus).
# This host window catches taps itself and forwards them to the page through the bridge.
#   powershell -ExecutionPolicy Bypass -File mfd-host.ps1 [-DiscordWidth 960]
param([int]$DiscordWidth = 960, [int]$X = [int]::MinValue, [int]$Y = 0, [int]$W = 0, [int]$H = 0,
      [string]$Url = 'http://127.0.0.1:29430/', [int]$CdpPort = 29431,
      [switch]$AlwaysShow,   # show the MFD (with its clock standby) even when Star Citizen is closed
      [switch]$PinDiscord,   # keep the real Discord window in the space right of the MFD, above iCUE's widgets
      [switch]$CompileOnly)   # keep the real Discord window in the space right of the MFD, above iCUE's widgets
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
# real pixels on every screen whatever its Windows scaling, so the Edge is found and taps land right
Add-Type -Name Dpi -Namespace MFD -MemberDefinition '[DllImport("user32.dll")] public static extern IntPtr SetProcessDpiAwarenessContext(IntPtr v);'
try { [MFD.Dpi]::SetProcessDpiAwarenessContext([IntPtr](-4)) | Out-Null } catch {}
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type -ReferencedAssemblies System.Windows.Forms, System.Drawing, System.Net.Http, UIAutomationClient, UIAutomationTypes @'
using System; using System.Drawing; using System.Runtime.InteropServices; using System.Text; using System.Windows.Forms;
using System.Collections.Concurrent; using System.Collections.Generic; using System.Threading; using System.Net.Http; using System.Windows.Automation;
public class NoFocusHost : Form {
  public IntPtr Child = IntPtr.Zero; public int TopCrop = 0; public string Api = "";
  BlockingCollection<KeyValuePair<int, string>> q = new BlockingCollection<KeyValuePair<int, string>>();   // (when, tap url)
  bool down = false, touchDown = false; uint touchId = 0; const int OFF = -9999;   // lifting far off the panel = "never mind": held keys are let go, nothing is pressed
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] static extern bool AttachThreadInput(uint a, uint b, bool f);
  [DllImport("user32.dll", EntryPoint = "GetWindowThreadProcessId")] static extern uint WinThread(IntPtr h, IntPtr p);
  [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
  // hand the keyboard from 'from' (which just took it) back to 'to'
  static void GiveTo(IntPtr to, IntPtr from) { uint a = WinThread(from, IntPtr.Zero), me = GetCurrentThreadId();
    AttachThreadInput(a, me, true); SetForegroundWindow(to); AttachThreadInput(a, me, false); }
  [DllImport("user32.dll")] static extern bool GetPointerType(uint id, out uint type);
  public NoFocusHost() {
    FormBorderStyle = FormBorderStyle.None; ShowInTaskbar = false; TopMost = true; BackColor = Color.FromArgb(5, 9, 13);
    StartPosition = FormStartPosition.Manual; Text = "SC Edge MFD Host";
    var t = new Thread(() => { var http = new HttpClient(); http.DefaultRequestHeaders.Add("x-mfd", "1"); http.Timeout = TimeSpan.FromSeconds(3);
      foreach (var e in q.GetConsumingEnumerable()) {
        // bridge slow or restarting: drop taps older than half a second (a late press would hit a game key long after your finger left);
        // a lift is always sent; of several queued moves only the newest matters
        bool up = e.Value.Contains("type=up");
        if (!up && Environment.TickCount - e.Key > 500) continue;
        if (e.Value.Contains("type=move") && q.Count > 0) continue;
        // a lift is tried again until it arrives: a lost one would leave a key held down in the game
        for (int n = 0; n < (up ? 4 : 1); n++) { try { using (var r = http.GetAsync(e.Value).Result) { if (r.IsSuccessStatusCode) break; } } catch { } if (up) Thread.Sleep(150); } } });
    t.IsBackground = true; t.Start();
  }
  public bool AlwaysShow = false, PinDiscord = false; public Rectangle DiscordRect;
  public void StartWatch() {
    var t = new Thread(() => { var http = new HttpClient(); http.Timeout = TimeSpan.FromSeconds(3); bool? last = null;
      while (true) { try {
        string st = null; try { st = http.GetStringAsync(Api + "/api/state").Result; } catch { }
        // bridge unreachable or not sure yet -> change nothing (don't bounce Discord / hide the MFD mid-game)
        if (st == null || !(st.Contains("\"gameRunning\":true") || st.Contains("\"gameRunning\":false"))) { Thread.Sleep(1500); continue; }
        bool run = st.Contains("\"gameRunning\":true");
        // settings from the customizer (custom.json): panel width/side, Discord on/off, iCUE-widget mode, show when closed
        string ds = null; try { ds = http.GetStringAsync(Api + "/api/display").Result; } catch { }
        bool icue = false, discordOn = true, always = false;
        if (ds != null) {
          icue = ds.Contains("\"mode\":\"icue\""); discordOn = !ds.Contains("\"discord\":false"); HideMembers = !ds.Contains("\"discordHideMembers\":false"); always = ds.Contains("\"alwaysShow\":true");
          var mw = System.Text.RegularExpressions.Regex.Match(ds, "\"width\":(\\d+)"); int w = mw.Success ? int.Parse(mw.Groups[1].Value) : EdgeRect.Width;
          w = Math.Max(320, Math.Min(EdgeRect.Width, w)); bool right = ds.Contains("\"side\":\"right\"");
          var pr = new Rectangle(right ? EdgeRect.Right - w : EdgeRect.X, EdgeRect.Y, w, EdgeRect.Height);
          var dr = new Rectangle(right ? EdgeRect.X : EdgeRect.X + w, EdgeRect.Y, EdgeRect.Width - w, EdgeRect.Height);
          if (dr.Width < 200) discordOn = false;
          if (pr != Bounds) { try { BeginInvoke((Action)(() => { Bounds = pr; Fit(); })); } catch { } }
          if (dr.Width >= 200 && dr != DiscordRect) { DiscordRect = dr; if (pinnedThisSession) { pinnedThisSession = false; } }
        }
        bool show = !icue && (AlwaysShow || always || run);
        if (last != show) { last = show; try { BeginInvoke((Action)(() => { ShowWindow(Handle, show ? 4 : 0); if (show) SetWindowPos(Handle, new IntPtr(-1), 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0010); })); } catch { } }
        bool pin = PinDiscord && discordOn;   // also in iCUE-widget mode: Discord floats over the iCUE widgets
        if (pin && run) DiscordToEdge(); else DiscordHome();
        Thread.Sleep(1500);
      } catch { Thread.Sleep(1500); } } });   // one odd moment (Discord closing mid-look) must not end the panel
    t.IsBackground = true; t.Start();
  }
  // Discord: on the Edge while the game runs, back to where it was (main screen) when the game closes.
  public string HomeFile = "";
  bool pinnedThisSession = false;
  public bool HideMembers = true;   // customizer: hide Discord's member list while it is on the Edge
  // Discord's own "Hide/Show Member List" button, pressed through UI Automation (no mouse, no focus change).
  // A marker file remembers that we hid it, so it is shown again when Discord goes home (also after a restart).
  void Members(IntPtr d, bool hide) {
    var t = new Thread(() => { try {
      string mark = HomeFile + ".members"; if (!hide && !System.IO.File.Exists(mark)) return;
      Thread.Sleep(400); AutomationElement b = null; var root = AutomationElement.FromHandle(d);
      for (int i = 0; i < 6 && b == null; i++) {
        foreach (AutomationElement e in root.FindAll(TreeScope.Descendants, new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Button)))
          if ((e.Current.Name ?? "").Contains("Member List")) { b = e; break; }
        if (b == null) Thread.Sleep(500); }
      if (b == null) return;   // Discord changed its layout: just skip
      string n = b.Current.Name;
      if (hide && n.StartsWith("Hide")) { ((InvokePattern)b.GetCurrentPattern(InvokePattern.Pattern)).Invoke(); System.IO.File.WriteAllText(mark, "1"); }
      else if (!hide) { if (n.StartsWith("Show")) ((InvokePattern)b.GetCurrentPattern(InvokePattern.Pattern)).Invoke(); System.IO.File.Delete(mark); }
    } catch { } });
    t.IsBackground = true; t.Start();
  }
  // Discord's real window: its biggest visible one titled "... - Discord" (Windows' "main window" can be a call pop-out or overlay)
  [DllImport("user32.dll", EntryPoint = "GetWindowThreadProcessId")] static extern uint GetWindowPid(IntPtr h, out uint pid);
  [DllImport("user32.dll")] static extern bool IsHungAppWindow(IntPtr h);
  static IntPtr DiscordWindow() {
    var pids = new HashSet<uint>(); foreach (var pr in System.Diagnostics.Process.GetProcessesByName("Discord")) using (pr) pids.Add((uint)pr.Id);
    if (pids.Count == 0) return IntPtr.Zero; IntPtr best = IntPtr.Zero; long bestArea = 0;
    EnumWindows((h, l) => { uint pid; GetWindowPid(h, out pid); if (!pids.Contains(pid) || !IsWindowVisible(h)) return true;
      var t = new StringBuilder(300); GetWindowText(h, t, 300); if (!t.ToString().EndsWith("Discord")) return true;
      RECT r; GetWindowRect(h, out r); long a = (long)(r.R - r.L) * (r.B - r.T); if (a > bestArea) { bestArea = a; best = h; } return true; }, IntPtr.Zero);
    return best; }
  public Rectangle EdgeRect;
  bool OnEdge(RECT r) { return EdgeRect.Contains((r.L + r.R) / 2, (r.T + r.B) / 2); }
  void DiscordToEdge() {
    IntPtr d = DiscordWindow(); if (d == IntPtr.Zero) return;
    if (IsHungAppWindow(d)) return;   // not responding: moving it now would freeze this loop; try next pass
    RECT r; GetWindowRect(d, out r);
    if (!pinnedThisSession) {
      if (!OnEdge(r)) {                               // remember the home spot (survives restarts)
        IntPtr fg0 = GetForegroundWindow();
        bool max = IsZoomed(d); if (max) { ShowWindow(d, 9); Thread.Sleep(150); GetWindowRect(d, out r); if (fg0 != IntPtr.Zero && fg0 != d && GetForegroundWindow() == d) GiveTo(fg0, d); }   // restoring activates it: give the keyboard back
        if (!IsIconic(d) && r.R - r.L >= 400 && r.B - r.T >= 300) try { System.IO.File.WriteAllText(HomeFile, r.L + "," + r.T + "," + (r.R - r.L) + "," + (r.B - r.T) + "," + (max ? 1 : 0)); } catch { }
      }
      if (IsIconic(d)) ShowWindow(d, 4);              // SW_SHOWNOACTIVATE
      PlaceVisible(d, DiscordRect, new IntPtr(-1));
      if (HideMembers) Members(d, true);
      pinnedThisSession = true; return;
    }
    // during the session: keep it above iCUE only while it is still on the Edge (if you drag it away, leave it alone)
    if (OnEdge(r) && !IsIconic(d) && (GetWindowLongPtr(d, -20).ToInt64() & 0x8) == 0)
      SetWindowPos(d, new IntPtr(-1), 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0010);
  }
  public void DiscordHome() {
    if (!pinnedThisSession) return;
    IntPtr d = DiscordWindow(); if (d != IntPtr.Zero && IsHungAppWindow(d)) return;   // try next pass
    pinnedThisSession = false; if (d == IntPtr.Zero) return;
    Members(d, false);   // show the member list again if we hid it
    RECT r; GetWindowRect(d, out r);
    SetWindowPos(d, new IntPtr(-2), 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0010);   // not topmost any more
    if (!OnEdge(r)) return;                                                  // you already moved it yourself
    try {
      var p = System.IO.File.ReadAllText(HomeFile).Split(',');
      SetWindowPos(d, new IntPtr(-2), int.Parse(p[0]), int.Parse(p[1]), int.Parse(p[2]), int.Parse(p[3]), 0x0010);
      if (p.Length > 4 && p[4] == "1") { IntPtr fg0 = GetForegroundWindow(); ShowWindow(d, 3); if (fg0 != IntPtr.Zero && fg0 != d && GetForegroundWindow() == d) GiveTo(fg0, d); }   // was maximized (keyboard stays with you)
    } catch { }
  }
  [DllImport("user32.dll")] public static extern bool IsZoomed(IntPtr h);
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int a, out RECT r, int size);
  // Place a window so its *visible* frame (DWM extended frame bounds) matches target exactly.
  static void PlaceVisible(IntPtr h, Rectangle t, IntPtr after) {
    SetWindowPos(h, after, t.X, t.Y, t.Width, t.Height, 0x0010 | 0x0040);
    RECT wr, vr; GetWindowRect(h, out wr);
    if (DwmGetWindowAttribute(h, 9, out vr, Marshal.SizeOf(typeof(RECT))) != 0) return;
    int l = vr.L - wr.L, tp = vr.T - wr.T, r = wr.R - vr.R, b = wr.B - vr.B;
    if (l == 0 && tp == 0 && r == 0 && b == 0) return;
    SetWindowPos(h, after, t.X - l, t.Y - tp, t.Width + l + r, t.Height + tp + b, 0x0010 | 0x0040);
  }
  public struct RECT { public int L, T, R, B; }
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int hh, uint f);
  // ---- cursor: the Edge only touches the main screen at one corner, so the mouse can't wander down there.
  // Ctrl+Alt+E jumps the cursor between screens (each side remembers where it was); an MFD tap puts it straight back.
  Point lastMain = Point.Empty, lastEdge = Point.Empty;
  System.Windows.Forms.Timer curTimer;
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern bool SetProp(IntPtr h, string name, IntPtr data);
  [DllImport("user32.dll")] static extern bool SetWindowFeedbackSetting(IntPtr h, int fb, uint flags, uint size, ref int val);
  public void QuietTouch() {
    SetProp(Handle, "MicrosoftTabletPenServiceProperty", new IntPtr(0x00000001 | 0x00000008 | 0x00000100 | 0x00010000)); // no press-and-hold, no flicks, no tap feedback
    int off = 0; for (int fb = 1; fb <= 11; fb++) SetWindowFeedbackSetting(Handle, fb, 0, 4, ref off);                   // no touch visuals
  }
  public void StartCursorHelper() {
    // Ctrl+Alt+E itself lives in cursor-swap.ps1 (runs from login, works without the panel).
    curTimer = new System.Windows.Forms.Timer(); curTimer.Interval = 60;
    curTimer.Tick += (s, e) => { var c = Cursor.Position; if (EdgeRect.Contains(c)) lastEdge = c; else lastMain = c; };
    curTimer.Start();
  }
  Rectangle MainScreen() { return Screen.PrimaryScreen.Bounds; }
  void ReturnCursor() {
    var main = MainScreen();
    Cursor.Position = (lastMain != Point.Empty && main.Contains(lastMain)) ? lastMain : new Point(main.X + main.Width / 2, main.Y + main.Height / 2);
  }
  void SwapCursor() {
    var c = Cursor.Position;
    if (EdgeRect.Contains(c)) { lastEdge = c; ReturnCursor(); }
    else { lastMain = c; Cursor.Position = (lastEdge != Point.Empty && EdgeRect.Contains(lastEdge)) ? lastEdge : new Point(DiscordRect.X + DiscordRect.Width / 2, DiscordRect.Y + DiscordRect.Height / 2); }
  }
  [DllImport("user32.dll")] static extern bool RegisterHotKey(IntPtr h, int id, uint mods, uint vk);
  protected override bool ShowWithoutActivation { get { return true; } }
  protected override CreateParams CreateParams { get { var cp = base.CreateParams; cp.ExStyle |= 0x08000000 | 0x00000080 | 0x00000008; return cp; } }
  [DllImport("user32.dll")] static extern uint GetDpiForWindow(IntPtr h);
  // client pixels -> page pixels (Chrome draws at the screen's scaling; at 100% they are the same)
  void Fwd(string type, int x, int y) {
    double s = 1; try { uint d = GetDpiForWindow(Handle); if (d > 0) s = d / 96.0; } catch { }
    q.Add(new KeyValuePair<int, string>(Environment.TickCount, Api + "/api/tap?type=" + type + "&x=" + Math.Round(x / s) + "&y=" + Math.Round(y / s)));
  }
  protected override void WndProc(ref Message m) {
    switch (m.Msg) {
      case 0x0021: m.Result = (IntPtr)3; return;                      // WM_MOUSEACTIVATE -> MA_NOACTIVATE
      // Touch/pen arrive as WM_POINTER messages. Handling them here (not passing them on) stops Windows from turning
      // the touch into a mouse move, so the cursor never jumps to the Edge and the game never sees a mouse movement.
      case 0x024B: m.Result = (IntPtr)3; return;                      // WM_POINTERACTIVATE -> PA_NOACTIVATE
      case 0x0246: case 0x0245: case 0x0247: {                        // WM_POINTERDOWN / UPDATE / UP
        uint id = (uint)((long)m.WParam & 0xFFFF); uint type;
        if (GetPointerType(id, out type) && (type == 2 || type == 3)) { // PT_TOUCH, PT_PEN
          long lp = m.LParam.ToInt64(); var sp = new Point((short)(lp & 0xFFFF), (short)((lp >> 16) & 0xFFFF)); var cp = PointToClient(sp);
          // one finger at a time: a palm or second finger is ignored until the first one lifts (it would let go of a held button)
          if (m.Msg == 0x0246) { uint t0; if (touchDown && id != touchId) { if (GetPointerType(touchId, out t0)) { m.Result = IntPtr.Zero; return; } Fwd("up", OFF, OFF); }   // the first finger is gone but its lift got lost: end it, or touch would stay dead
            touchDown = true; touchId = id; Fwd("down", cp.X, cp.Y); }
          else if (m.Msg == 0x0245) { if (touchDown && id == touchId) Fwd("move", cp.X, cp.Y); }
          else { if (touchDown && id == touchId) { touchDown = false; Fwd("up", cp.X, cp.Y); } }
          m.Result = IntPtr.Zero; return;
        }
        break;
      }
      case 0x024C: if (touchDown && ((uint)((long)m.WParam & 0xFFFF)) == touchId) { touchDown = false; Fwd("up", OFF, OFF); } break;   // WM_POINTERCAPTURECHANGED: the lift will never come (panel resized or hidden under the finger)
      case 0x0201: { down = true; Capture = true; var p = Pt(m.LParam); Fwd("down", p.X, p.Y); m.Result = IntPtr.Zero; return; } // LBUTTONDOWN
      case 0x0202: { if (down) { down = false; Capture = false; var p = Pt(m.LParam); Fwd("up", p.X, p.Y); ReturnCursor(); } m.Result = IntPtr.Zero; return; } // LBUTTONUP
      case 0x0215: if (down) { down = false; Fwd("up", OFF, OFF); } break;   // WM_CAPTURECHANGED: another window (UAC, lock screen, Alt+Tab) took the mouse: the lift will never come
      case 0x0312: { SwapCursor(); m.Result = IntPtr.Zero; return; }        // WM_HOTKEY (Ctrl+Alt+E)
      case 0x0200: { if (down) { var p = Pt(m.LParam); Fwd("move", p.X, p.Y); } m.Result = IntPtr.Zero; return; }             // MOUSEMOVE
      case 0x0203: { var p = Pt(m.LParam); down = true; Capture = true; Fwd("down", p.X, p.Y); m.Result = IntPtr.Zero; return; }             // double-click = another down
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
$fixedSpot = $X -ne [int]::MinValue
# the service first: the iCUE widget and Stream Deck keys need it even when no XENEON EDGE screen is found below
$base = $Url.TrimEnd('/')

# bridge
$up = $false; try { Invoke-RestMethod "$base/api/state" -TimeoutSec 2 | Out-Null; $up = $true } catch {}
if (-not $up) {
  $node = Join-Path $here 'runtime\node.exe'; if (-not (Test-Path $node)) { $node = 'node' }   # bundled copy in the shared folder, else installed Node
  Start-Process -WindowStyle Hidden -FilePath $node -ArgumentList "`"$here\bridge.js`"" -WorkingDirectory $here
  for ($i = 0; $i -lt 30 -and -not $up; $i++) { Start-Sleep -Milliseconds 300; try { Invoke-RestMethod "$base/api/state" -TimeoutSec 2 | Out-Null; $up = $true } catch {} }
}

if ($X -eq [int]::MinValue) {
  $edge = [System.Windows.Forms.Screen]::AllScreens | Where-Object { $_.Bounds.Width -eq 2560 -and $_.Bounds.Height -eq 720 } | Select-Object -First 1
  if (-not $edge) { throw 'XENEON EDGE (2560x720) not found' }
  $X = $edge.Bounds.X; $Y = $edge.Bounds.Y; $W = $edge.Bounds.Width - $DiscordWidth; $H = $edge.Bounds.Height
}
# Chrome (own profile, DevTools port on loopback only). Restart it if an old MFD Chrome without the port is running.
$profileDir = Join-Path $here 'cache\chrome-mfd'
# reuse the panel's Chrome only if it still shows the panel page (it closes when an old host window is killed)
$cdpUp = $false; try { $pages = Invoke-RestMethod "http://127.0.0.1:$CdpPort/json" -TimeoutSec 2; $cdpUp = [bool]($pages | Where-Object { $_.type -eq 'page' -and $_.url -like "$Url*" }) } catch {}
if (-not $cdpUp) {
  Get-CimInstance Win32_Process -Filter "Name='chrome.exe' OR Name='msedge.exe'" | Where-Object { $_.CommandLine -like "*--user-data-dir=*\cache\chrome-mfd*" } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  Start-Sleep 1
  $chrome = @("$env:ProgramFiles\Google\Chrome\Application\chrome.exe", "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe", "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe",
             "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe", "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
  if (-not $chrome) { throw 'Google Chrome or Microsoft Edge is needed to draw the panel' }
  Start-Process $chrome -ArgumentList @("--app=$Url", "--user-data-dir=`"$profileDir`"", "--remote-debugging-port=$CdpPort", "--remote-debugging-address=127.0.0.1",
    "--window-position=$X,$Y", "--window-size=$W,$H", '--no-first-run', '--no-default-browser-check', '--disable-features=Translate', '--overscroll-history-navigation=0',
    '--hide-crash-restore-bubble', '--disable-session-crashed-bubble')   # Chrome gets no touch: a restore bubble could never be closed
}
$c = [IntPtr]::Zero
for ($i = 0; $i -lt 80 -and $c -eq [IntPtr]::Zero; $i++) { Start-Sleep -Milliseconds 250; $c = [NoFocusHost]::FindTop('SC Edge MFD') }
if ($c -eq [IntPtr]::Zero) { throw 'MFD Chrome window did not appear' }

# how tall is Chrome's own title bar? (outer - inner height of the page)
$crop = 0
try {
  $tgt = (Invoke-RestMethod "http://127.0.0.1:$CdpPort/json") | Where-Object { $_.type -eq 'page' -and $_.url -like "*29430*" } | Select-Object -First 1
  if ($tgt) {
    $ws = New-Object System.Net.WebSockets.ClientWebSocket
    if (-not $ws.ConnectAsync([Uri]$tgt.webSocketDebuggerUrl, [Threading.CancellationToken]::None).Wait(3000)) { throw 'no answer' }   # never hang here
    $msg = [Text.Encoding]::UTF8.GetBytes('{"id":1,"method":"Runtime.evaluate","params":{"expression":"window.outerHeight - window.innerHeight","returnByValue":true}}')
    if (-not $ws.SendAsync([ArraySegment[byte]]$msg, 'Text', $true, [Threading.CancellationToken]::None).Wait(3000)) { throw 'no answer' }
    $buf = New-Object byte[] 4096; $r = $ws.ReceiveAsync([ArraySegment[byte]]$buf, [Threading.CancellationToken]::None); if (-not $r.Wait(3000)) { throw 'no answer' }
    $resp = [Text.Encoding]::UTF8.GetString($buf, 0, $r.Result.Count) | ConvertFrom-Json
    $crop = [int]$resp.result.result.value
    $ws.Dispose()
  }
} catch { "title bar measure failed: $_" }

$host_ = New-Object NoFocusHost
$host_.Api = $base; $host_.TopCrop = [Math]::Max(0, $crop)
$host_.Bounds = New-Object System.Drawing.Rectangle $X, $Y, $W, $H
$host_.AlwaysShow = [bool]$AlwaysShow; $host_.PinDiscord = [bool]$PinDiscord
$host_.HomeFile = Join-Path $here 'cache\discord-home.txt'
$host_.EdgeRect = New-Object System.Drawing.Rectangle $X, $Y, ($W + $DiscordWidth), $H
$host_.DiscordRect = New-Object System.Drawing.Rectangle ($X + $W), $Y, $DiscordWidth, $H
$host_.Show()
$host_.Adopt($c)
$host_.StartWatch()
$host_.StartCursorHelper()
$host_.QuietTouch()
"MFD hosted at $X,$Y ${W}x$H (page insets $($host_.Pads())); taps forwarded, focus never taken."
$t = New-Object System.Windows.Forms.Timer; $t.Interval = 2000
$script:lost = $false; $began = Get-Date
$t.Add_Tick({ if (-not [NoFocusHost]::IsWindow($host_.Child)) { $script:lost = $true; $host_.DiscordHome(); $host_.Close() } })
$t.Start()
[System.Windows.Forms.Application]::Run($host_)
# the panel's Chrome crashed or restarted itself for an update: start again (not when it dies right after starting, over and over)
if ($script:lost -and -not $fixedSpot -and ((Get-Date) - $began).TotalSeconds -gt 60) {
  $a = "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$here\mfd-host.ps1`" -DiscordWidth $DiscordWidth -Url $Url -CdpPort $CdpPort"
  if ($AlwaysShow) { $a += ' -AlwaysShow' }; if ($PinDiscord) { $a += ' -PinDiscord' }
  Start-Process powershell.exe -WindowStyle Hidden -ArgumentList $a
}
