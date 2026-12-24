# SC panel as a normal window on any monitor (for people without a XENEON EDGE, or who want it on a second screen).
# It acts like a normal window: a click or touch gives it the keyboard and it keeps it (click back into the game);
# picking a form box also takes the keyboard, SAVE / CANCEL / Esc give it back. Chrome only draws the page: this window
# catches clicks/touches itself and forwards them to the page through the bridge (same as the Edge host, mfd-host.ps1).
# Move it by its title bar and resize it by its edges; the spot is remembered (cache\panel-window.json).
# Settings come from the customizer (Display): which screen, keep on top, how it starts.
#   powershell -ExecutionPolicy Bypass -File panel-window.ps1 [-Shortcut] [-CompileOnly]
param([string]$Url = 'http://127.0.0.1:29430/', [int]$CdpPort = 29431, [switch]$CompileOnly,
      [switch]$Shortcut)   # started from its own shortcut: show it (with a tray icon) whatever 'How it starts' says
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$logFile = Join-Path $here 'cache\panel-window.log'
function Log($m) { try { $f = Get-Item $logFile -ErrorAction SilentlyContinue; if ($f -and $f.Length -gt 200KB) { Remove-Item $logFile -Force }; Add-Content $logFile ((Get-Date -Format s) + ' ' + $m) } catch {} }
Add-Type -Name Dpi -Namespace PW -MemberDefinition '[DllImport("user32.dll")] public static extern IntPtr SetProcessDpiAwarenessContext(IntPtr v);'
try { [PW.Dpi]::SetProcessDpiAwarenessContext([IntPtr](-4)) | Out-Null } catch {}
# give the keyboard back to the window that had it (Chrome grabs it when it starts)
Add-Type -Name Fg -Namespace PW -MemberDefinition @'
[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
[DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
[DllImport("user32.dll")] static extern bool AttachThreadInput(uint a, uint b, bool f);
[DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, IntPtr p);
[DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
[DllImport("user32.dll")] static extern bool IsWindow(IntPtr h);
[DllImport("user32.dll")] static extern void SwitchToThisWindow(IntPtr h, bool altTab);
[DllImport("user32.dll")] static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
[DllImport("user32.dll")] static extern short GetAsyncKeyState(int vk);
// same three steps as the Edge Board host: attach + set, Windows' own Alt+Tab call, then a lone Alt tap (never while you hold a modifier)
public static string GiveBack(IntPtr prev, IntPtr mine1, IntPtr mine2) {
  IntPtr fg = GetForegroundWindow(); if (fg == prev) return "keyboard was not taken";
  if (fg != mine1 && fg != mine2) return "keyboard is with another window now: left alone";   // you clicked somewhere else meanwhile
  if (prev == IntPtr.Zero || !IsWindow(prev)) return "nothing to give the keyboard back to";
  uint a = GetWindowThreadProcessId(fg, IntPtr.Zero), me = GetCurrentThreadId();
  AttachThreadInput(a, me, true); SetForegroundWindow(prev); AttachThreadInput(a, me, false);
  if (GetForegroundWindow() == prev) return "keyboard given back";
  SwitchToThisWindow(prev, true); System.Threading.Thread.Sleep(150);
  if (GetForegroundWindow() == prev) return "keyboard given back (switch)";
  foreach (int vk in new[] { 0x10, 0x11, 0x12, 0x5B, 0x5C }) if ((GetAsyncKeyState(vk) & 0x8000) != 0) return "keyboard give-back refused (keys held)";
  keybd_event(0x12, 0, 0, UIntPtr.Zero); keybd_event(0x12, 0, 2, UIntPtr.Zero);
  SetForegroundWindow(prev); System.Threading.Thread.Sleep(150);
  return GetForegroundWindow() == prev ? "keyboard given back (alt)" : "keyboard give-back refused"; }
'@
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type -ReferencedAssemblies System.Windows.Forms, System.Drawing, System.Net.Http @'
using System; using System.Drawing; using System.Runtime.InteropServices; using System.Text; using System.Windows.Forms;
using System.Collections.Concurrent; using System.Collections.Generic; using System.Threading; using System.Net.Http;
public class PanelWindow : Form {
  public IntPtr Child = IntPtr.Zero; public string Api = ""; public string RectFile = "";
  public string Start = "withGame"; public bool AlwaysShow = false; public volatile bool Quit = false;
  BlockingCollection<KeyValuePair<int, string>> q = new BlockingCollection<KeyValuePair<int, string>>();
  bool down = false, touchDown = false; uint touchId = 0;
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern bool SetProp(IntPtr h, string name, IntPtr data);
  [DllImport("user32.dll")] static extern bool SetWindowFeedbackSetting(IntPtr h, int fb, uint flags, uint size, ref int val);
  // no press-and-hold right-click, no flicks, no touch visuals: a held touch must stay a held button (same as the Edge host)
  public void QuietTouch() {
    SetProp(Handle, "MicrosoftTabletPenServiceProperty", new IntPtr(0x00000001 | 0x00000008 | 0x00000100 | 0x00010000));
    int off = 0; for (int fb = 1; fb <= 11; fb++) SetWindowFeedbackSetting(Handle, fb, 0, 4, ref off);
  }
  [DllImport("user32.dll")] static extern bool GetPointerType(uint id, out uint type);
  [DllImport("user32.dll")] static extern uint GetDpiForWindow(IntPtr h);
  public PanelWindow() {
    FormBorderStyle = FormBorderStyle.Sizable; ShowInTaskbar = true; BackColor = Color.FromArgb(5, 9, 13);
    StartPosition = FormStartPosition.Manual; Text = "SC Panel"; MinimumSize = new Size(480, 240);
    var t = new Thread(() => { var http = new HttpClient(); http.DefaultRequestHeaders.Add("x-mfd", "1"); http.Timeout = TimeSpan.FromSeconds(3);
      foreach (var e in q.GetConsumingEnumerable()) {
        bool up = e.Value.Contains("type=up");
        if (!up && Environment.TickCount - e.Key > 500) continue;          // bridge slow: a late press would come long after your click
        if (e.Value.Contains("type=move") && q.Count > 0) continue;
        // a lift is tried again until it arrives: a lost one would leave a key held down in the game
        for (int n = 0; n < (up ? 4 : 1); n++) { try { using (var r = http.GetAsync(e.Value).Result) { if (r.IsSuccessStatusCode) break; } } catch { } if (up) Thread.Sleep(150); } } });
    t.IsBackground = true; t.Start();
    saveTimer = new System.Windows.Forms.Timer(); saveTimer.Interval = 800; saveTimer.Tick += (s, e) => { saveTimer.Stop(); SaveRect(); };
    var kt = new Thread(() => { foreach (var k in keyQ.GetConsumingEnumerable()) SendKey(k); });   // typed keys sent one after another, in order
    kt.IsBackground = true; kt.Start();
  }
  System.Windows.Forms.Timer saveTimer;
  public bool Ready = false;
  protected override void OnMove(EventArgs e) { base.OnMove(e); if (Ready) { saveTimer.Stop(); saveTimer.Start(); } }
  protected override void OnResize(EventArgs e) { base.OnResize(e); Fit(); if (Ready) { saveTimer.Stop(); saveTimer.Start(); } }
  void SaveRect() {
    if (WindowState != FormWindowState.Normal || RectFile == "") return;
    var b = Bounds; var scr = Screen.FromRectangle(b);
    try { System.IO.File.WriteAllText(RectFile, "{\"x\":" + b.X + ",\"y\":" + b.Y + ",\"w\":" + b.Width + ",\"h\":" + b.Height + ",\"screen\":\"" + scr.DeviceName.Replace("\\", "\\\\") + "\"}"); } catch { }
  }
  // show while the game runs (or always, if started from its own shortcut / switched on); close when the setting changes away
  bool seenMon = false; static readonly System.Text.RegularExpressions.Regex startRe = new System.Text.RegularExpressions.Regex("\"start\":\"(\\w+)\"");
  public void StartWatch() {
    var t = new Thread(() => { var http = new HttpClient(); http.Timeout = TimeSpan.FromSeconds(3); bool? last = null;
      while (!Quit) {
        string st = null, ds = null; try { st = http.GetStringAsync(Api + "/api/state").Result; ds = http.GetStringAsync(Api + "/api/display").Result; } catch { }
        if (st != null && ds != null && (st.Contains("\"gameRunning\":true") || st.Contains("\"gameRunning\":false"))) {
          bool isMon = ds.Contains("\"where\":\"monitor\"");
          if (isMon) seenMon = true;
          else if (!AlwaysShow || seenMon) { try { BeginInvoke((Action)(() => { Quit = true; Close(); })); } catch { } return; }   // switched to Edge / Stream Deck only (own shortcut: only when changed while open)
          if (!AlwaysShow) { var sm = startRe.Match(ds); if (sm.Success) Start = sm.Groups[1].Value; }   // 'How it starts' changed in the customizer
          bool run = st.Contains("\"gameRunning\":true"), always = ds.Contains("\"alwaysShow\":true") || AlwaysShow || Start != "withGame";
          bool top = !ds.Contains("\"onTop\":false");
          bool show = run || always;
          if (top != onTop) { onTop = top; try { BeginInvoke((Action)(() => SetTop(top))); } catch { } }
          if (last != show) { last = show; try { BeginInvoke((Action)(() => { if (show) ShowWindow(Handle, 4); else ShowWindow(Handle, 0); })); } catch { } }   // SW_SHOWNOACTIVATE / SW_HIDE
        }
        Thread.Sleep(1500);
      } });
    t.IsBackground = true; t.Start();
  }
  // ---- typing into a stash / refinery form: when a box is picked (or a scan filled one), this window takes the keyboard so
  // the number pad / number keys type into it; SAVE or CANCEL (the form closes) or Esc gives the keyboard back to the game.
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] static extern bool AttachThreadInput(uint a, uint b, bool f);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, IntPtr p);
  [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] static extern void SwitchToThisWindow(IntPtr h, bool altTab);
  IntPtr prevFg = IntPtr.Zero; volatile bool typing = false; public string KeyLog = "";
  public bool ClickFocus = true;   // a click in the window gives it the keyboard and it keeps it (you click back into the game)
  void ClickTakesKeys() {
    if (!ClickFocus || GetForegroundWindow() == Handle) return;
    typing = false;                                                    // you chose this window: no automatic give-back
    prevFg = GetForegroundWindow();   // remembered: SAVE / CANCEL after a picked box give the keyboard back there
    KeyLog = Fore(Handle) ? "keyboard taken by a click" : "click could not take the keyboard";
  }
  static readonly HttpClient post = new HttpClient();
  bool Fore(IntPtr h) {
    IntPtr fg = GetForegroundWindow(); if (fg == h) return true;
    uint a = GetWindowThreadProcessId(fg, IntPtr.Zero), me = GetCurrentThreadId();
    AttachThreadInput(a, me, true); SetForegroundWindow(h); AttachThreadInput(a, me, false);
    if (GetForegroundWindow() == h) return true;
    SwitchToThisWindow(h, true); Thread.Sleep(120); return GetForegroundWindow() == h;
  }
  void TakeKeys() {
    if (typing || !Visible) return;
    IntPtr fg = GetForegroundWindow(); if (fg == Handle) { typing = true; return; }
    prevFg = fg; typing = Fore(Handle); if (typing) Activate();
    KeyLog = typing ? "keyboard taken for typing" : "keyboard could not be taken";
  }
  public void GiveKeys() {
    if (!typing) return; typing = false;
    if (GetForegroundWindow() == Handle && prevFg != IntPtr.Zero && IsWindow(prevFg)) KeyLog = Fore(prevFg) ? "keyboard given back" : "keyboard give-back refused";
  }
  BlockingCollection<string> keyQ = new BlockingCollection<string>();
  void TapKey(string key) { keyQ.Add(key); }
  void SendKey(string key) {
    try { var rq = new HttpRequestMessage(HttpMethod.Post, Api + "/api/deck/tap"); rq.Headers.Add("x-mfd", "1");
      rq.Content = new StringContent("{\"key\":\"" + key + "\"}", Encoding.UTF8, "application/json");
      using (var r = post.SendAsync(rq).Result) { } } catch { }
  }
  static string KeyOf(int vk) {
    if (vk >= 0x30 && vk <= 0x39) return ((char)vk).ToString();          // 0-9
    if (vk >= 0x60 && vk <= 0x69) return ((char)('0' + vk - 0x60)).ToString();   // number pad 0-9
    if (vk == 0x6E || vk == 0xBE) return ".";
    if (vk == 0x08 || vk == 0x6D || vk == 0x2E) return "back";         // Backspace, Num -, Delete
    if (vk == 0x09 || vk == 0x6B) return "next";                      // Tab, Num +: next box
    if (vk == 0x0D) return "save";                                    // Enter / Num Enter: SAVE
    return null;
  }
  public void StartFormWatch() { IntPtr me = Handle;
    var t = new Thread(() => { var http = new HttpClient(); http.DefaultRequestHeaders.Add("x-mfd", "1"); http.Timeout = TimeSpan.FromSeconds(2); bool lastWant = false;
      var boxOn = new System.Text.RegularExpressions.Regex("\"g\":\"Boxes\",\"label\":\"[^\"]*\",\"on\":true");
      while (!Quit) {
        string j = null; try { j = http.GetStringAsync(Api + "/api/deck").Result; } catch { }
        bool form = j != null && j.Contains("\"mode\":\"form\""), want = form && boxOn.IsMatch(j);
        if (want && !lastWant) { try { BeginInvoke((Action)TakeKeys); } catch { } }      // a box was just picked: type
        if (!form && typing) { try { BeginInvoke((Action)GiveKeys); } catch { } }        // saved / cancelled: back to the game
        lastWant = want; Thread.Sleep(IsWindowVisible(me) ? 250 : 1500);   // hidden (game closed): poll slowly
      } });
    t.IsBackground = true; t.Start();
  }
  bool onTop = false; const int OFF = -9999;   // lifting far off the panel = "never mind": held keys are let go, nothing is pressed
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int hh, uint f);
  // keep on top or not, without ever activating the window (Form.TopMost would)
  public void SetTop(bool top) { onTop = top; SetWindowPos(Handle, new IntPtr(top ? -1 : -2), 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0010); }
  public void Toggle() { if (Visible) ShowWindow(Handle, 0); else ShowWindow(Handle, 4); }
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
  protected override bool ShowWithoutActivation { get { return true; } }
  protected override CreateParams CreateParams { get { var cp = base.CreateParams; cp.ExStyle |= 0x08000000 | 0x00040000; return cp; } }   // WS_EX_NOACTIVATE | WS_EX_APPWINDOW (still on the taskbar)
  // client pixels -> page pixels (Chrome draws at the screen's scaling)
  void Fwd(string type, int x, int y) {
    double s = 1; try { uint d = GetDpiForWindow(Handle); if (d > 0) s = d / 96.0; } catch { }
    q.Add(new KeyValuePair<int, string>(Environment.TickCount, Api + "/api/tap?type=" + type + "&x=" + Math.Round(x / s) + "&y=" + Math.Round(y / s)));
  }
  protected override void WndProc(ref Message m) {
    switch (m.Msg) {
      case 0x0021: m.Result = (IntPtr)3; return;                      // WM_MOUSEACTIVATE -> MA_NOACTIVATE (title bar too: moving it never takes the keyboard)
      case 0x024B: m.Result = (IntPtr)3; return;                      // WM_POINTERACTIVATE -> PA_NOACTIVATE
      case 0x0246: case 0x0245: case 0x0247: {                        // touch / pen on the page area
        uint id = (uint)((long)m.WParam & 0xFFFF); uint type;
        if (GetPointerType(id, out type) && (type == 2 || type == 3)) {
          long lp = m.LParam.ToInt64(); var sp = new Point((short)(lp & 0xFFFF), (short)((lp >> 16) & 0xFFFF)); var cp = PointToClient(sp);
          if (!ClientRectangle.Contains(cp) && m.Msg == 0x0246) break;  // on the frame: let Windows move/resize
          if (m.Msg == 0x0246) { uint t0; if (touchDown && id != touchId) { if (GetPointerType(touchId, out t0)) { m.Result = IntPtr.Zero; return; } Fwd("up", OFF, OFF); } ClickTakesKeys(); touchDown = true; touchId = id; Fwd("down", cp.X, cp.Y); }   // a second finger is ignored
          else if (id != touchId) { m.Result = IntPtr.Zero; return; }
          else if (m.Msg == 0x0245) { if (touchDown) Fwd("move", cp.X, cp.Y); }
          else { if (touchDown) { touchDown = false; Fwd("up", cp.X, cp.Y); } }
          m.Result = IntPtr.Zero; return;
        }
        break;
      }
      case 0x024C: { if (touchDown && ((uint)((long)m.WParam & 0xFFFF)) == touchId) { touchDown = false; Fwd("up", OFF, OFF); } break; }   // WM_POINTERCAPTURECHANGED: Windows took the finger (resize, gesture): lift it
      case 0x02E0: { measured = false; base.WndProc(ref m); Fit(); return; }   // WM_DPICHANGED: moved to a screen with other scaling: measure Chrome's insets again
      case 0x0201: { ClickTakesKeys(); down = true; Capture = true; var p = Pt(m.LParam); Fwd("down", p.X, p.Y); m.Result = IntPtr.Zero; return; }
      case 0x0202: { if (down) { down = false; Capture = false; var p = Pt(m.LParam); Fwd("up", p.X, p.Y); } m.Result = IntPtr.Zero; return; }
      case 0x0200: { if (down) { var p = Pt(m.LParam); Fwd("move", p.X, p.Y); } m.Result = IntPtr.Zero; return; }
      case 0x0203: { var p = Pt(m.LParam); down = true; Capture = true; Fwd("down", p.X, p.Y); m.Result = IntPtr.Zero; return; }
      case 0x0215: if (down) { down = false; Fwd("up", OFF, OFF); } break;   // WM_CAPTURECHANGED: another window (UAC, lock screen, Alt+Tab) took the mouse: the lift will never come
      case 0x007B: m.Result = IntPtr.Zero; return;
      case 0x0100: case 0x0104: {                                      // a key while this window has the keyboard (typing into a form)
        int vk = (int)m.WParam;
        if (vk == 0x1B) { GiveKeys(); m.Result = IntPtr.Zero; return; }   // Esc: back to the game
        string k = KeyOf(vk); if (k != null) { TapKey(k); m.Result = IntPtr.Zero; return; }
        break;
      }
      case 0x0102: if ((int)m.WParam == 9 || (int)m.WParam == 13 || (int)m.WParam == 8) { m.Result = IntPtr.Zero; return; } break;   // no beeps
    }
    base.WndProc(ref m);
  }
  static Point Pt(IntPtr l) { long v = l.ToInt64(); return new Point((short)(v & 0xFFFF), (short)((v >> 16) & 0xFFFF)); }
  int padL = 0, padT = 0, padR = 0, padB = 0; bool measured = false; public int TopCrop = 0;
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
  public void Refit(bool again) { if (again) measured = false; if (!measured) Fit(); }   // 2 s timer: Chrome's page area may not have existed / had its size yet
  public struct RECT { public int L, T, R, B; }
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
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
    EnableWindow(h, false);                                              // Chrome gets no input -> never takes the keyboard
    Fit();
  }
}
'@
if ($CompileOnly) { 'compiled OK'; exit 0 }

# one copy only
$mtx = New-Object System.Threading.Mutex($false, 'Local\SCPanelWindow')
try { if (-not $mtx.WaitOne(0)) { Log 'already running'; exit 0 } } catch [System.Threading.AbandonedMutexException] { }
$base = $Url.TrimEnd('/')

# bridge (start it if it isn't up)
$up = $false; try { Invoke-RestMethod "$base/api/state" -TimeoutSec 2 | Out-Null; $up = $true } catch {}
if (-not $up) {
  $node = Join-Path $here 'runtime\node.exe'; if (-not (Test-Path $node)) { $node = 'node' }
  Start-Process -WindowStyle Hidden -FilePath $node -ArgumentList "`"$here\bridge.js`"" -WorkingDirectory $here
  for ($i = 0; $i -lt 40 -and -not $up; $i++) { Start-Sleep -Milliseconds 300; try { Invoke-RestMethod "$base/api/state" -TimeoutSec 2 | Out-Null; $up = $true } catch {} }
  if (-not $up) { Log 'bridge did not start'; throw 'The panel service (bridge.js) did not start' }
}
$disp = Invoke-RestMethod "$base/api/display" -TimeoutSec 3

# where: the saved spot if it is still on a screen (and on the chosen screen), else the chosen / automatic screen
$rectFile = Join-Path $here 'cache\panel-window.json'
$screens = [System.Windows.Forms.Screen]::AllScreens
$pick = $null
if ($disp.monitor) { $pick = $screens | Where-Object { $_.DeviceName -eq $disp.monitor } | Select-Object -First 1 }
if (-not $pick) { $pick = $screens | Where-Object { -not $_.Primary -and -not ($_.Bounds.Width -eq 2560 -and $_.Bounds.Height -eq 720) } | Select-Object -First 1 }
if (-not $pick) { $pick = [System.Windows.Forms.Screen]::PrimaryScreen }
$rect = $null
try {
  $s = Get-Content $rectFile -Raw | ConvertFrom-Json
  $r = New-Object System.Drawing.Rectangle ([int]$s.x), ([int]$s.y), ([int]$s.w), ([int]$s.h)
  $strip = New-Object System.Drawing.Rectangle ($r.X + [int]($r.Width / 2) - 50), $r.Y, 100, 30   # the middle of the title bar must be reachable
  $onScreen = $screens | Where-Object { $_.WorkingArea.Contains($strip) -and (-not $disp.monitor -or $_.DeviceName -eq $disp.monitor) }
  if ($onScreen -and $r.Width -ge 480 -and $r.Height -ge 240) { $rect = $r }
} catch {}
if (-not $rect) {
  $wa = $pick.WorkingArea; $w = [Math]::Min(1600, [int]($wa.Width * 0.9)); $h = [Math]::Min(760, [int]($wa.Height * 0.8))
  $rect = New-Object System.Drawing.Rectangle ($wa.X + [int](($wa.Width - $w) / 2)), ($wa.Y + [int](($wa.Height - $h) / 2)), $w, $h
}

# the Edge host and this window share the panel's Chrome (the bridge sends taps to one page): you switched to the window, so close the Edge host
$me = $PID
$hostKilled = $false   # quoted path with spaces too ("C:\Users\Jim Bob\...\mfd-host.ps1")
Get-CimInstance Win32_Process -Filter "Name = 'powershell.exe'" | Where-Object { $_.ProcessId -ne $me -and $_.CommandLine -match '-File\s+("[^"]*|\S*)mfd-host\.ps1' } | ForEach-Object { Log "closing the Edge host $($_.ProcessId)"; Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue; $hostKilled = $true }
# Chrome (own profile, DevTools on loopback only): same as the Edge host
$profileDir = Join-Path $here 'cache\chrome-mfd'
$fg0 = [PW.Fg]::GetForegroundWindow()
# reuse a running panel Chrome only if it shows this window's own page (?win=1) and no Edge host was just closed (its Chrome went with it)
$cdpUp = $false; if (-not $hostKilled) { try { $pages = Invoke-RestMethod "http://127.0.0.1:$CdpPort/json" -TimeoutSec 2; $cdpUp = [bool]($pages | Where-Object { $_.type -eq 'page' -and $_.url -like "$base/?win=1*" }) } catch {} }
if (-not $cdpUp) {
  Get-CimInstance Win32_Process -Filter "Name='chrome.exe' OR Name='msedge.exe'" | Where-Object { $_.CommandLine -like "*--user-data-dir=*\cache\chrome-mfd*" } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  Start-Sleep 1
  $chrome = @("$env:ProgramFiles\Google\Chrome\Application\chrome.exe", "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe", "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe",
             "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe", "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
  if (-not $chrome) { Log 'no Chrome/Edge'; throw 'Google Chrome or Microsoft Edge is needed to draw the panel' }
  Start-Process $chrome -ArgumentList @("--app=$base/?win=1",   # win=1: the panel knows it is the window (information only unless you want the buttons)
     "--user-data-dir=`"$profileDir`"", "--remote-debugging-port=$CdpPort", "--remote-debugging-address=127.0.0.1",
    "--window-position=$($rect.X),$($rect.Y)", "--window-size=$($rect.Width),$($rect.Height)", '--no-first-run', '--no-default-browser-check', '--disable-features=Translate', '--overscroll-history-navigation=0',
    '--hide-crash-restore-bubble', '--disable-session-crashed-bubble')   # Chrome gets no clicks: a restore bubble could never be closed
}
$c = [IntPtr]::Zero
for ($i = 0; $i -lt 80 -and $c -eq [IntPtr]::Zero; $i++) { Start-Sleep -Milliseconds 250; $c = [PanelWindow]::FindTop('SC Edge MFD') }
if ($c -eq [IntPtr]::Zero) { Log 'Chrome window did not appear'; throw 'The panel''s Chrome window did not appear' }

# never die silently: log anything unexpected and keep going
[System.Windows.Forms.Application]::SetUnhandledExceptionMode([System.Windows.Forms.UnhandledExceptionMode]::CatchException)
[System.Windows.Forms.Application]::add_ThreadException({ param($s, $e) Log ('error: ' + $e.Exception.Message) })
$win = New-Object PanelWindow
$win.Api = $base; $win.RectFile = $rectFile; $win.Start = $(if ($Shortcut) { 'shortcut' } else { [string]$disp.start }); $win.AlwaysShow = [bool]$Shortcut
$win.Bounds = $rect
try { $win.Icon = [System.Drawing.Icon]::ExtractAssociatedIcon((Get-Process -Id $PID).Path) } catch {}
$win.Show()
$win.SetTop($disp.onTop -ne $false)
$win.QuietTouch()
$win.Adopt($c)
# started with the game but it isn't running (yet): hide straight away instead of flashing up
$st0 = $null; try { $st0 = Invoke-RestMethod "$base/api/state" -TimeoutSec 2 } catch {}
if (-not $Shortcut -and $disp.start -eq 'withGame' -and -not $disp.alwaysShow -and $st0 -and $st0.gameRunning -eq $false) { [PanelWindow]::ShowWindow($win.Handle, 0) | Out-Null }
$win.Ready = $true
# Chrome takes the keyboard when it starts: hand it back to whatever had it (the game)
Start-Sleep -Milliseconds 300
if ($fg0 -and $fg0 -ne [IntPtr]::Zero) { Log ('focus: ' + [PW.Fg]::GiveBack($fg0, $win.Handle, $c)) }
$win.StartWatch()
$win.StartFormWatch()

# tray icon when started from its own shortcut: show/hide, customize, quit
if ($Shortcut -or $disp.start -eq 'shortcut') {
  $tray = New-Object System.Windows.Forms.NotifyIcon
  $tray.Icon = $win.Icon; $tray.Text = 'SC Panel'; $tray.Visible = $true
  $menu = New-Object System.Windows.Forms.ContextMenuStrip
  [void]$menu.Items.Add('Show / hide', $null, { $win.Toggle() })
  [void]$menu.Items.Add('Customize', $null, { Start-Process wscript.exe "`"$here\open-customizer.vbs`"" })
  [void]$menu.Items.Add('Quit', $null, { $win.Quit = $true; $win.Close() })
  $tray.ContextMenuStrip = $menu
  $tray.Add_MouseClick({ param($s, $e) if ($e.Button -eq 'Left') { $win.Toggle() } })
  $win.Add_FormClosed({ $tray.Visible = $false; $tray.Dispose() })
}
Log "window at $($rect.X),$($rect.Y) $($rect.Width)x$($rect.Height) start=$($disp.start) onTop=$($disp.onTop)"
$t = New-Object System.Windows.Forms.Timer; $t.Interval = 2000
$script:ticks = 0; $script:lost = $false; $began = Get-Date
$t.Add_Tick({ if (-not [PanelWindow]::IsWindow($win.Child)) { $script:lost = $true; $win.Quit = $true; $win.Close() }; $script:ticks++; $win.Refit($script:ticks -eq 2); if ($win.KeyLog) { Log ('typing: ' + $win.KeyLog); $win.KeyLog = '' } })
$t.Start()
[System.Windows.Forms.Application]::Run($win)
# its Chrome crashed or restarted itself for an update: open the window again (not when it dies right after starting, over and over)
if ($script:lost -and ((Get-Date) - $began).TotalSeconds -gt 60) {
  Start-Process powershell.exe -WindowStyle Hidden -ArgumentList ("-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$here\panel-window.ps1`"" + $(if ($Shortcut) { ' -Shortcut' } else { '' })); exit }
# closing the window closes its Chrome too (the bridge keeps running for Stream Deck keys)
Get-CimInstance Win32_Process -Filter "Name='chrome.exe' OR Name='msedge.exe'" | Where-Object { $_.CommandLine -like "*--user-data-dir=*\cache\chrome-mfd*" } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
