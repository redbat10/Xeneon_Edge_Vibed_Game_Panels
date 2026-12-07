# Monitor mode: show the MFD on the XENEON EDGE as a window that never takes focus from the game.
# Leaves the right-hand part of the Edge free for Discord (default 960 px = 4:3 at 720 high).
#   powershell -ExecutionPolicy Bypass -File start-monitor-mode.ps1 [-DiscordWidth 960] [-PlaceDiscord]
param([int]$DiscordWidth = 960, [switch]$PlaceDiscord, [string]$Url = 'http://127.0.0.1:29430/')
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
# real pixels on every screen whatever its Windows scaling (a 150 % Edge must still be found as 2560x720)
Add-Type -Name Dpi -Namespace SMM -MemberDefinition '[DllImport("user32.dll")] public static extern IntPtr SetProcessDpiAwarenessContext(IntPtr v);'
try { [SMM.Dpi]::SetProcessDpiAwarenessContext([IntPtr](-4)) | Out-Null } catch {}
Add-Type -AssemblyName System.Windows.Forms
Add-Type @'
using System; using System.Runtime.InteropServices; using System.Text;
public static class Win {
  [DllImport("user32.dll")] public static extern IntPtr GetWindowLongPtr(IntPtr h, int i);
  [DllImport("user32.dll")] public static extern IntPtr SetWindowLongPtr(IntPtr h, int i, IntPtr v);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int hh, uint f);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
  public static IntPtr Find(string titlePart, string pidList) {
    IntPtr found = IntPtr.Zero; var pids = "," + pidList + ",";
    EnumWindows((h, l) => { if (!IsWindowVisible(h)) return true; uint pid; GetWindowThreadProcessId(h, out pid);
      var sb = new StringBuilder(256); GetWindowText(h, sb, 256);
      if (sb.ToString().Contains(titlePart) && (pidList == "" || pids.Contains("," + pid + ","))) { found = h; return false; } return true; }, IntPtr.Zero);
    return found; }
  public static void MakePanel(IntPtr h, int x, int y, int w, int hh) {
    const int GWL_STYLE = -16, GWL_EXSTYLE = -20;
    long st = GetWindowLongPtr(h, GWL_STYLE).ToInt64();
    st &= ~(0x00C00000L | 0x00040000L | 0x00020000L | 0x00010000L); // no caption, sizing frame, min/max boxes
    st |= unchecked((long)0x80000000L);                              // WS_POPUP
    SetWindowLongPtr(h, GWL_STYLE, new IntPtr(st));
    long ex = GetWindowLongPtr(h, GWL_EXSTYLE).ToInt64();
    ex |= 0x08000000L | 0x00000080L | 0x00000008L;                    // WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW | WS_EX_TOPMOST
    ex &= ~0x00040000L;                                               // not WS_EX_APPWINDOW (keeps it off the taskbar / Alt-Tab)
    SetWindowLongPtr(h, GWL_EXSTYLE, new IntPtr(ex));
    SetWindowPos(h, new IntPtr(-1), x, y, w, hh, 0x0010 | 0x0020 | 0x0040); // HWND_TOPMOST, NOACTIVATE|FRAMECHANGED|SHOWWINDOW
  }
  public static void Place(IntPtr h, int x, int y, int w, int hh) { ShowWindow(h, 9); SetWindowPos(h, IntPtr.Zero, x, y, w, hh, 0x0004 | 0x0010 | 0x0040); }
}
'@

# 1. find the Edge (2560x720 or 720x2560)
$edge = [System.Windows.Forms.Screen]::AllScreens | Where-Object { ($_.Bounds.Width -eq 2560 -and $_.Bounds.Height -eq 720) -or ($_.Bounds.Width -eq 720 -and $_.Bounds.Height -eq 2560) } | Select-Object -First 1
if (-not $edge) { throw 'XENEON EDGE not found as a monitor (is it in iCUE widget mode?).' }
$b = $edge.Bounds
$mfdW = $b.Width - $DiscordWidth
"Edge at $($b.X),$($b.Y) $($b.Width)x$($b.Height) -> MFD ${mfdW}x$($b.Height), Discord ${DiscordWidth}x$($b.Height)"

# 2. bridge running?
$up = $false; try { Invoke-RestMethod ($Url.TrimEnd("/") + "/api/state") -TimeoutSec 2 | Out-Null; $up = $true } catch {}
if (-not $up) {
  Start-Process -WindowStyle Hidden -FilePath node -ArgumentList "`"$here\bridge.js`"" -WorkingDirectory $here
  for ($i = 0; $i -lt 30 -and -not $up; $i++) { Start-Sleep -Milliseconds 300; try { Invoke-RestMethod ($Url.TrimEnd("/") + "/api/state") -TimeoutSec 2 | Out-Null; $up = $true } catch {} }
  if (-not $up) { throw 'Bridge did not start; see bridge.log' }
}

# 3. Chrome app window with its own profile
$chrome = @("$env:ProgramFiles\Google\Chrome\Application\chrome.exe", "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe", "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $chrome) { throw 'Chrome not found' }
$profileDir = Join-Path $here 'cache\chrome-mfd'
$h = [Win]::Find('SC Edge MFD', '')
if ($h -eq [IntPtr]::Zero) {
  Start-Process $chrome -ArgumentList @("--app=$Url", "--user-data-dir=`"$profileDir`"", "--window-position=$($b.X),$($b.Y)", "--window-size=$mfdW,$($b.Height)",
    '--no-first-run', '--no-default-browser-check', '--disable-translate', '--disable-features=Translate,TouchpadOverscrollHistoryNavigation', '--overscroll-history-navigation=0', '--disable-pinch')
  for ($i = 0; $i -lt 40 -and $h -eq [IntPtr]::Zero; $i++) { Start-Sleep -Milliseconds 250; $h = [Win]::Find('SC Edge MFD', '') }
}
if ($h -eq [IntPtr]::Zero) { throw 'MFD window did not appear' }
[Win]::MakePanel($h, $b.X, $b.Y, $mfdW, $b.Height)
"MFD window placed (no-focus, always on top)."

# 4. optional: put Discord in the remaining space
if ($PlaceDiscord) {
  $dpids = (Get-Process Discord -ErrorAction SilentlyContinue | ForEach-Object { $_.Id }) -join ','
  $d = [Win]::Find('Discord', $dpids)
  if ($d -ne [IntPtr]::Zero) { [Win]::Place($d, $b.X + $mfdW, $b.Y, $DiscordWidth, $b.Height); 'Discord placed.' } else { 'Discord window not found (open Discord first).' }
}
