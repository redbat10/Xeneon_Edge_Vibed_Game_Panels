# Edge Board helper: Windows sound (volume, mute, mic mute), media keys, game icons, the touchscreen's brightness/contrast,
# the list of screens, file pickers (installing game panels) and game key presses for game panels.
# Started by server.js; reads one JSON command per line on stdin, answers one JSON line on stdout.
# No network, no files written except the icon PNGs the server asks for (in cache\).
# Game keys: pressed ONLY when that game's own window is in front, so they can never land in Discord, a browser or chat.
$ErrorActionPreference = 'Stop'
# talk UTF-8 with Node both ways (Windows PowerShell 5.1 would use the old OEM code page and mangle names like José or Müller)
$utf8 = New-Object System.Text.UTF8Encoding $false
[Console]::InputEncoding = $utf8; [Console]::OutputEncoding = $utf8
Add-Type -Name Dpi -Namespace EBH -MemberDefinition '[DllImport("user32.dll")] public static extern IntPtr SetProcessDpiAwarenessContext(IntPtr v);'
try { [EBH.Dpi]::SetProcessDpiAwarenessContext([IntPtr](-4)) | Out-Null } catch {}   # real pixels for the screen list
Add-Type -AssemblyName System.Windows.Forms
Add-Type -ReferencedAssemblies System.Drawing, System.Windows.Forms @'
using System; using System.Runtime.InteropServices; using System.Drawing; using System.Drawing.Imaging;
using System.Text; using System.Threading; using System.Windows.Forms; using System.Collections.Generic;
public static class EB {
  // ---- Core Audio (default speakers / default microphone)
  [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDeviceEnumerator { }
  [InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid("A95664D2-9614-4F35-A746-DE8DB63617E6")]
  interface IMMDeviceEnumerator { int NotImpl1(); [PreserveSig] int GetDefaultAudioEndpoint(int flow, int role, out IMMDevice dev); }
  [InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid("D666063F-1587-4E43-81F1-B948E807363F")]
  interface IMMDevice { [PreserveSig] int Activate(ref Guid iid, int ctx, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o); }
  [InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid("5CDF2C82-841E-4546-9722-0CF74078229A")]
  interface IAudioEndpointVolume {
    int RegisterControlChangeNotify(IntPtr p); int UnregisterControlChangeNotify(IntPtr p); int GetChannelCount(out uint c);
    int SetMasterVolumeLevel(float l, Guid g); int SetMasterVolumeLevelScalar(float l, Guid g);
    int GetMasterVolumeLevel(out float l); int GetMasterVolumeLevelScalar(out float l);
    int SetChannelVolumeLevel(uint c, float l, Guid g); int SetChannelVolumeLevelScalar(uint c, float l, Guid g);
    int GetChannelVolumeLevel(uint c, out float l); int GetChannelVolumeLevelScalar(uint c, out float l);
    int SetMute([MarshalAs(UnmanagedType.Bool)] bool m, Guid g); int GetMute(out bool m);
  }
  static IAudioEndpointVolume Ep(int flow) {
    var en = (IMMDeviceEnumerator)new MMDeviceEnumerator(); IMMDevice d;
    if (en.GetDefaultAudioEndpoint(flow, 1, out d) != 0 || d == null) return null;   // role 1 = multimedia
    var iid = typeof(IAudioEndpointVolume).GUID; object o;
    if (d.Activate(ref iid, 23, IntPtr.Zero, out o) != 0) return null;
    return (IAudioEndpointVolume)o;
  }
  public static string Get() {
    string vol = "null", muted = "null", mic = "null";
    try { var s = Ep(0); if (s != null) { float l; bool m; s.GetMasterVolumeLevelScalar(out l); s.GetMute(out m); vol = ((int)Math.Round(l * 100)).ToString(); muted = m ? "true" : "false"; } } catch { }
    try { var c = Ep(1); if (c != null) { bool m; c.GetMute(out m); mic = m ? "true" : "false"; } } catch { }
    return "{\"volume\":" + vol + ",\"muted\":" + muted + ",\"mic_muted\":" + mic + "}";
  }
  public static void Step(int pct) {
    var s = Ep(0); if (s == null) return; float l; s.GetMasterVolumeLevelScalar(out l);
    float n = Math.Max(0f, Math.Min(1f, (float)Math.Round(l * 100 + pct) / 100f));
    s.SetMasterVolumeLevelScalar(n, Guid.Empty); if (pct > 0) s.SetMute(false, Guid.Empty);
  }
  public static void ToggleMute(int flow) { var s = Ep(flow); if (s == null) return; bool m; s.GetMute(out m); s.SetMute(!m, Guid.Empty); }
  // ---- media keys: go to whatever app plays media (Spotify, browser...), never to the focused window
  [DllImport("user32.dll")] static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
  public static void Media(byte vk) { keybd_event(vk, 0, 1, UIntPtr.Zero); keybd_event(vk, 0, 3, UIntPtr.Zero); }
  // ---- big icon of an exe (256 px, from Windows' own icon cache) -> PNG file
  [ComImport, Guid("bcc18b79-ba16-442f-80c4-8a59c30c463b"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IShellItemImageFactory { [PreserveSig] int GetImage(SIZE size, int flags, out IntPtr hbm); }
  [StructLayout(LayoutKind.Sequential)] struct SIZE { public int cx, cy; public SIZE(int x, int y) { cx = x; cy = y; } }
  [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = false)]
  static extern void SHCreateItemFromParsingName(string path, IntPtr pbc, [MarshalAs(UnmanagedType.LPStruct)] Guid riid, [MarshalAs(UnmanagedType.Interface)] out IShellItemImageFactory f);
  [DllImport("gdi32.dll")] static extern bool DeleteObject(IntPtr h);
  public static bool IconPng(string exe, string png) {
    IShellItemImageFactory f; SHCreateItemFromParsingName(exe, IntPtr.Zero, typeof(IShellItemImageFactory).GUID, out f);
    IntPtr hb; if (f.GetImage(new SIZE(256, 256), 0x1, out hb) != 0) return false;   // SIIGBF_BIGGERSIZEOK
    try {
      // read the 32-bit pixels (with alpha) straight from the bitmap; Image.FromHbitmap would drop the alpha
      BITMAP bm; GetObject(hb, Marshal.SizeOf(typeof(BITMAP)), out bm);
      if (bm.bmBits == IntPtr.Zero || bm.bmBitsPixel != 32) return false;
      int w = bm.bmWidth, h = Math.Abs(bm.bmHeight), stride = bm.bmWidthBytes;
      var buf = new byte[stride * h]; Marshal.Copy(bm.bmBits, buf, 0, buf.Length);
      using (var bmp = new Bitmap(w, h, PixelFormat.Format32bppArgb)) {
        var od = bmp.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.WriteOnly, PixelFormat.Format32bppArgb);
        for (int y = 0; y < h; y++) Marshal.Copy(buf, (h - 1 - y) * stride, od.Scan0 + y * od.Stride, w * 4);   // DIB rows are bottom-up
        bmp.UnlockBits(od); bmp.Save(png, ImageFormat.Png);
      }
    } finally { DeleteObject(hb); }
    return true;
  }
  [StructLayout(LayoutKind.Sequential)] struct BITMAP { public int bmType, bmWidth, bmHeight, bmWidthBytes; public ushort bmPlanes, bmBitsPixel; public IntPtr bmBits; }
  [DllImport("gdi32.dll")] static extern int GetObject(IntPtr h, int size, out BITMAP bm);
  // ---- Edge brightness/contrast: the monitor's own setting over DDC/CI, through Windows' built-in dxva2.dll
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct PM { public IntPtr h; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string d; }
  [StructLayout(LayoutKind.Sequential)] struct RECT { public int L, T, R, B; }
  delegate bool MonProc(IntPtr m, IntPtr dc, ref RECT r, IntPtr p);
  [DllImport("user32.dll")] static extern bool EnumDisplayMonitors(IntPtr dc, IntPtr clip, MonProc f, IntPtr p);
  [DllImport("user32.dll")] static extern bool GetMonitorInfo(IntPtr m, ref MONINFO i);
  [StructLayout(LayoutKind.Sequential)] struct MONINFO { public int cb; public RECT mon, work; public int flags; }
  [DllImport("dxva2.dll")] static extern bool GetNumberOfPhysicalMonitorsFromHMONITOR(IntPtr m, out uint n);
  [DllImport("dxva2.dll")] static extern bool GetPhysicalMonitorsFromHMONITOR(IntPtr m, uint n, [Out] PM[] a);
  [DllImport("dxva2.dll")] static extern bool DestroyPhysicalMonitors(uint n, PM[] a);
  [DllImport("dxva2.dll")] static extern bool GetVCPFeatureAndVCPFeatureReply(IntPtr h, byte code, IntPtr t, out uint cur, out uint max);
  [DllImport("dxva2.dll")] static extern bool SetVCPFeature(IntPtr h, byte code, uint v);
  // the board's screen (its Windows name, e.g. \\.\DISPLAY2, as the host reports it); -1 = leave as is
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct MIX { public int cb; public RECT mon, work; public uint flags; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string dev; }
  [DllImport("user32.dll", CharSet = CharSet.Unicode, EntryPoint = "GetMonitorInfoW")] static extern bool GetMonitorInfoX(IntPtr m, ref MIX i);
  public static string Screen(string dev, int bright, int contrast) {
    IntPtr edge = IntPtr.Zero;
    EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, (IntPtr m, IntPtr dc, ref RECT r, IntPtr p) => {
      var i = new MIX(); i.cb = Marshal.SizeOf(typeof(MIX)); GetMonitorInfoX(m, ref i);
      int w = i.mon.R - i.mon.L, h = i.mon.B - i.mon.T;
      if (string.IsNullOrEmpty(dev) ? (w == 2560 && h == 720) : i.dev == dev) edge = m; return true; }, IntPtr.Zero);   // no name yet: only the Edge's own size (a 32:9 main monitor must never be dimmed)
    if (edge == IntPtr.Zero) return "{\"ok\":false,\"why\":\"board screen not found\"}";
    uint n; GetNumberOfPhysicalMonitorsFromHMONITOR(edge, out n); var a = new PM[n];
    if (n == 0 || !GetPhysicalMonitorsFromHMONITOR(edge, n, a)) return "{\"ok\":false,\"why\":\"no DDC/CI\"}";
    try {
      var pm = a[0].h; uint c, mx; string b = "null", k = "null";
      if (bright >= 0) SetVCPFeature(pm, 0x10, (uint)Math.Min(100, bright));
      if (contrast >= 0) SetVCPFeature(pm, 0x12, (uint)Math.Min(100, contrast));
      if (GetVCPFeatureAndVCPFeatureReply(pm, 0x10, IntPtr.Zero, out c, out mx)) b = c.ToString();
      if (GetVCPFeatureAndVCPFeatureReply(pm, 0x12, IntPtr.Zero, out c, out mx)) k = c.ToString();
      return "{\"ok\":" + (b != "null" ? "true" : "false") + ",\"brightness\":" + b + ",\"contrast\":" + k + "}";
    } finally { DestroyPhysicalMonitors(n, a); }
  }
  // ---- screens: name, size, position, scaling, main screen?, touchscreen mapped to it?
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct PDI {
    public uint orientation; public IntPtr device; public int type; public IntPtr monitor;
    public uint firstCursor; public ushort maxContacts; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 520)] public string product; }
  [DllImport("user32.dll")] static extern bool GetPointerDevices(ref uint count, [Out] PDI[] d);
  [DllImport("shcore.dll")] static extern int GetDpiForMonitor(IntPtr m, int t, out uint x, out uint y);
  static string J(string s) { var b = new StringBuilder("\""); foreach (char c in s ?? "") { if (c == '\\' || c == '"') b.Append('\\').Append(c); else if (c < ' ') b.Append(' '); else b.Append(c); } return b.Append('"').ToString(); }   // a control character in a sensor name must not break the whole answer
  public static string Screens() {
    var touch = new List<string>();
    try { uint n = 0; GetPointerDevices(ref n, null); if (n > 0) { var a = new PDI[n]; if (GetPointerDevices(ref n, a))
      foreach (var d in a) if (d.type == 3) { var i = new MIX(); i.cb = Marshal.SizeOf(typeof(MIX)); if (GetMonitorInfoX(d.monitor, ref i)) touch.Add(i.dev); } } } catch { }
    var list = new List<string>();
    EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, (IntPtr m, IntPtr dc, ref RECT r, IntPtr p) => {
      var i = new MIX(); i.cb = Marshal.SizeOf(typeof(MIX)); GetMonitorInfoX(m, ref i); uint dx = 96, dy; try { GetDpiForMonitor(m, 0, out dx, out dy); } catch { }
      list.Add("{\"name\":" + J(i.dev) + ",\"x\":" + i.mon.L + ",\"y\":" + i.mon.T + ",\"w\":" + (i.mon.R - i.mon.L) + ",\"h\":" + (i.mon.B - i.mon.T) +
        ",\"scale\":" + (dx * 100 / 96) + ",\"primary\":" + ((i.flags & 1) != 0 ? "true" : "false") + ",\"touch\":" + (touch.Contains(i.dev) ? "true" : "false") + "}");
      return true; }, IntPtr.Zero);
    return "{\"ok\":true,\"screens\":[" + string.Join(",", list) + "]}";
  }
  // ---- Windows' own Open dialogs (installing a game panel pack, finding a game's .exe); shown on top of everything
  public static string Pick(string kind, string filter, string title) {
    string result = null;
    var t = new Thread(() => {
      using (var owner = new Form { TopMost = true, ShowInTaskbar = false, Width = 1, Height = 1, StartPosition = FormStartPosition.CenterScreen, Opacity = 0 }) {
        owner.Show(); owner.Activate();
        if (kind == "folder") { using (var d = new FolderBrowserDialog { Description = title, ShowNewFolderButton = false }) if (d.ShowDialog(owner) == DialogResult.OK) result = d.SelectedPath; }
        else { using (var d = new OpenFileDialog { Filter = filter, Title = title, CheckFileExists = true }) if (d.ShowDialog(owner) == DialogResult.OK) result = d.FileName; }
      } });
    t.SetApartmentState(ApartmentState.STA); t.Start(); t.Join();
    return result == null ? "{\"ok\":false,\"why\":\"cancelled\"}" : "{\"ok\":true,\"path\":" + J(result) + "}";
  }
  // ---- which program is in front (exe name)
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  public static string FrontExe() {
    try { uint pid; GetWindowThreadProcessId(GetForegroundWindow(), out pid); var p = System.Diagnostics.Process.GetProcessById((int)pid);
      return p.ProcessName + ".exe"; } catch { return ""; } }
  public static string Procs() {   // names of the running programs
    var h = new HashSet<string>(StringComparer.OrdinalIgnoreCase); foreach (var p in System.Diagnostics.Process.GetProcesses()) { try { h.Add(p.ProcessName); } catch { } finally { p.Dispose(); } }
    var l = new List<string>(); foreach (var n in h) l.Add(J(n)); return "{\"ok\":true,\"names\":[" + string.Join(",", l) + "]}"; }
  public static string ExePath(string exe) {   // full path of a running program (for its icon)
    string n = System.IO.Path.GetFileNameWithoutExtension(exe);
    foreach (var p in System.Diagnostics.Process.GetProcessesByName(n)) { try { return p.MainModule.FileName; } catch { } }
    return null; }
  // ---- game keys: scan codes (what games read), pressed at finger speed, only into the game's own window
  [StructLayout(LayoutKind.Sequential)] struct KEYBDINPUT { public ushort vk, scan; public uint flags, time; public IntPtr extra; }
  [StructLayout(LayoutKind.Explicit, Size = 40)] struct INPUT { [FieldOffset(0)] public uint type; [FieldOffset(8)] public KEYBDINPUT k; }   // 40 bytes on 64-bit
  [DllImport("user32.dll", SetLastError = true)] static extern uint SendInput(uint n, INPUT[] i, int size);
  static void Key(int code, bool up) {
    var i = new INPUT(); i.type = 1; i.k.scan = (ushort)(code & 0xFF);
    i.k.flags = 0x0008 | (up ? 0x0002u : 0) | ((code & 0x100) != 0 ? 0x0001u : 0);    // SCANCODE | KEYUP | EXTENDEDKEY
    SendInput(1, new[] { i }, Marshal.SizeOf(typeof(INPUT)));
  }
  // codes: low byte = scan code, 0x100 = extended key. mods go down first and come up last.
  public static string Press(string game, int[] mods, int key, int ms) {
    string front = FrontExe();
    if (!string.Equals(front, game, StringComparison.OrdinalIgnoreCase)) return "{\"ok\":false,\"why\":\"game not in front\",\"front\":" + J(front) + "}";
    bool gone = false;   // you switched to another window meanwhile: no key goes down there (letting go always happens)
    try {
      foreach (var m in mods) Key(m, false); if (mods.Length > 0) Thread.Sleep(50);
      gone = !string.Equals(FrontExe(), game, StringComparison.OrdinalIgnoreCase);
      if (!gone) Key(key, false); if (!gone) Thread.Sleep(Math.Max(30, Math.Min(1500, ms)));
    } finally {
      if (!gone) Key(key, true); if (mods.Length > 0) Thread.Sleep(40);
      for (int x = mods.Length - 1; x >= 0; x--) Key(mods[x], true);
    }
    return gone ? "{\"ok\":false,\"why\":\"game not in front\"}" : "{\"ok\":true}";
  }
  // ---- HWiNFO's shared sensor memory (Settings > Shared Memory Support). Read-only; HWiNFO itself is never touched.
  // Layout (packed): header { sig, ver, rev, poll_time(int64), sensorOff, sensorSize, sensorCount, readingOff, readingSize, readingCount }
  //   sensor  { id, instance, nameOrig[128], nameUser[128] }   reading { type, sensorIndex, id, labelOrig[128], labelUser[128], unit[16], value, min, max, avg (doubles) }
  [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)] static extern IntPtr OpenFileMapping(uint access, bool inherit, string name);
  [DllImport("kernel32.dll", SetLastError = true)] static extern IntPtr MapViewOfFile(IntPtr h, uint access, uint hi, uint lo, UIntPtr bytes);
  [DllImport("kernel32.dll")] static extern bool UnmapViewOfFile(IntPtr p);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  static string Str(IntPtr p, int n) { var b = new byte[n]; Marshal.Copy(p, b, 0, n); int z = Array.IndexOf(b, (byte)0); return Encoding.Default.GetString(b, 0, z < 0 ? n : z).Trim(); }
  static readonly string[] RTYPE = { "none", "temp", "volt", "fan", "current", "power", "clock", "usage", "other" };
  public static string HwInfo(string name) {
    IntPtr h = OpenFileMapping(4, false, string.IsNullOrEmpty(name) ? "Global\\HWiNFO_SENS_SM2" : name);   // FILE_MAP_READ
    if (h == IntPtr.Zero) return "{\"ok\":false,\"why\":\"HWiNFO shared memory is off (or HWiNFO isn't running)\"}";
    IntPtr v = MapViewOfFile(h, 4, 0, 0, UIntPtr.Zero);
    if (v == IntPtr.Zero) { CloseHandle(h); return "{\"ok\":false,\"why\":\"cannot read HWiNFO shared memory\"}"; }
    try {
      uint sig = (uint)Marshal.ReadInt32(v, 0);
      if (sig != 0x53695748) return "{\"ok\":false,\"why\":\"HWiNFO shared memory switched off (free version: 12 hours)\"}";   // "HWiS"
      long poll = Marshal.ReadInt64(v, 12);
      int sOff = Marshal.ReadInt32(v, 20), sSize = Marshal.ReadInt32(v, 24), sCount = Marshal.ReadInt32(v, 28);
      int rOff = Marshal.ReadInt32(v, 32), rSize = Marshal.ReadInt32(v, 36), rCount = Marshal.ReadInt32(v, 40);
      if (sCount < 0 || sCount > 4096 || rCount < 0 || rCount > 65536 || sSize < 264 || rSize < 316) return "{\"ok\":false,\"why\":\"unexpected HWiNFO data\"}";
      var sensors = new string[sCount];
      for (int i = 0; i < sCount; i++) { IntPtr e = new IntPtr(v.ToInt64() + sOff + (long)i * sSize); string u = Str(e + 136, 128); sensors[i] = u.Length > 0 ? u : Str(e + 8, 128); }
      var sb = new StringBuilder("{\"ok\":true,\"poll\":" + poll + ",\"readings\":[");
      for (int i = 0; i < rCount; i++) {
        IntPtr e = new IntPtr(v.ToInt64() + rOff + (long)i * rSize);
        int type = Marshal.ReadInt32(e, 0), si = Marshal.ReadInt32(e, 4);
        string lab = Str(e + 140, 128); if (lab.Length == 0) lab = Str(e + 12, 128);
        string unit = Str(e + 268, 16);
        double val = BitConverter.Int64BitsToDouble(Marshal.ReadInt64(e, 284));
        if (double.IsNaN(val) || double.IsInfinity(val)) continue;
        if (i > 0) sb.Append(',');
        sb.Append("{\"s\":" + J(si >= 0 && si < sCount ? sensors[si] : "") + ",\"l\":" + J(lab) + ",\"u\":" + J(unit) + ",\"t\":\"" + (type >= 0 && type < RTYPE.Length ? RTYPE[type] : "other") +
          "\",\"v\":" + val.ToString("R", System.Globalization.CultureInfo.InvariantCulture) + "}");
      }
      return sb.Append("]}").ToString().Replace("[,", "[");
    } finally { UnmapViewOfFile(v); CloseHandle(h); }
  }
}
'@
$vk = @{ prev = 0xB1; play = 0xB3; next = 0xB0 }
[Console]::Out.WriteLine('{"ready":true}'); [Console]::Out.Flush()
while ($null -ne ($line = [Console]::In.ReadLine())) {
  $out = '{"ok":true}'
  try {
    $c = $line | ConvertFrom-Json
    switch ($c.cmd) {
      'get'   { $out = [EB]::Get() }
      'step'  { [EB]::Step([int]$c.pct); $out = [EB]::Get() }
      'mute'  { [EB]::ToggleMute(0); $out = [EB]::Get() }
      'mic'   { [EB]::ToggleMute(1); $out = [EB]::Get() }
      'media' { if ($vk.ContainsKey([string]$c.key)) { [EB]::Media([byte]$vk[[string]$c.key]) } }
      'screen' { $out = [EB]::Screen([string]$c.dev, [int]$(if ($null -ne $c.brightness) { $c.brightness } else { -1 }), [int]$(if ($null -ne $c.contrast) { $c.contrast } else { -1 })) }
      'hwinfo'   { $out = [EB]::HwInfo([string]$c.name) }
      'procs'    { $out = [EB]::Procs() }
      'screens'  { $out = [EB]::Screens() }
      'pick'     { $out = [EB]::Pick([string]$c.kind, [string]$c.filter, [string]$c.title) }
      'exepath'  { $pth = [EB]::ExePath([string]$c.exe); $out = if ($pth) { '{"ok":true,"path":' + (ConvertTo-Json $pth) + '}' } else { '{"ok":false}' } }
      'press'    { $out = [EB]::Press([string]$c.game, [int[]]@($c.mods | ForEach-Object { [int]$_ }), [int]$c.key, [int]$c.ms) }
      'icon'  { $out = '{"ok":' + ([EB]::IconPng([string]$c.exe, [string]$c.png)).ToString().ToLower() + '}' }
      default { $out = '{"ok":false,"why":"unknown command"}' }
    }
  } catch { $out = '{"ok":false,"why":' + (ConvertTo-Json ([string]$_.Exception.Message)) + '}' }
  [Console]::Out.WriteLine(($out -replace "`r?`n", ' ')); [Console]::Out.Flush()
}
