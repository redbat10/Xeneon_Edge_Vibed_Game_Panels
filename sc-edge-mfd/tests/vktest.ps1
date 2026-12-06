# Same-process test: bring scratch Notepad tab to front, click into its text area, type with scan codes, then VK codes; screenshot after.
Add-Type -AssemblyName System.Drawing, System.Windows.Forms
Add-Type @'
using System; using System.Runtime.InteropServices; using System.Text; using System.Threading;
public static class V {
  [StructLayout(LayoutKind.Sequential)] struct KI { public ushort vk, sc; public uint flags, time; public IntPtr extra; }
  [StructLayout(LayoutKind.Sequential)] struct MI { public int dx, dy; public uint data, flags, time; public IntPtr extra; }
  [StructLayout(LayoutKind.Explicit)] struct U { [FieldOffset(0)] public KI k; [FieldOffset(0)] public MI m; }
  [StructLayout(LayoutKind.Sequential)] struct IN { public uint type; public U u; }
  [DllImport("user32.dll", SetLastError=true)] static extern uint SendInput(uint n, IN[] i, int size);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern void keybd_event(byte v, byte s, uint f, UIntPtr e);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  public struct RECT { public int L, T, R, B; }
  public static string Fg() { var sb = new StringBuilder(256); GetWindowText(GetForegroundWindow(), sb, 256); return sb.ToString(); }
  public static void Front(IntPtr h) { keybd_event(0x12,0,0,UIntPtr.Zero); SetForegroundWindow(h); keybd_event(0x12,0,2,UIntPtr.Zero); }
  public static uint Sc(ushort sc, bool up) { var i = new IN[1]; i[0].type = 1; i[0].u.k.sc = sc; i[0].u.k.flags = 8u | (up ? 2u : 0u); return SendInput(1, i, Marshal.SizeOf(typeof(IN))); }
  public static uint Vk(ushort vk, bool up) { var i = new IN[1]; i[0].type = 1; i[0].u.k.vk = vk; i[0].u.k.flags = up ? 2u : 0u; return SendInput(1, i, Marshal.SizeOf(typeof(IN))); }
}
'@
$scratch = Join-Path $PSScriptRoot 'keytarget.txt'
Start-Process "$env:WINDIR\System32\notepad.exe" -ArgumentList "`"$scratch`""
Start-Sleep 3
$p = Get-Process -Name Notepad | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
[V]::Front($p.MainWindowHandle); Start-Sleep 1
"front: " + [V]::Fg()
if ([V]::Fg() -notlike '*keytarget*') { 'ABORT'; exit 1 }
# scan code 'a' (0x1E) then 'b' (0x30)
foreach ($sc in 0x1E, 0x30) { "sc " + [V]::Sc($sc, $false) + [V]::Sc($sc, $true); Start-Sleep -Milliseconds 80 }
# VK 'C' 'D'
foreach ($vk in 0x43, 0x44) { "vk " + [V]::Vk($vk, $false) + [V]::Vk($vk, $true); Start-Sleep -Milliseconds 80 }
Start-Sleep 1
$r = New-Object V+RECT; [V]::GetWindowRect($p.MainWindowHandle, [ref]$r) | Out-Null
"rect: $($r.L),$($r.T) $($r.R - $r.L)x$($r.B - $r.T)"
$w = [Math]::Max(200, $r.R - $r.L); $h = [Math]::Max(150, $r.B - $r.T)
$bmp = New-Object System.Drawing.Bitmap $w, $h
$g = [System.Drawing.Graphics]::FromImage($bmp); $g.CopyFromScreen($r.L, $r.T, 0, 0, $bmp.Size)
$out = Join-Path $PSScriptRoot 'shots\notepad-after.png'; $bmp.Save($out); "shot: $out"
"front at end: " + [V]::Fg()
