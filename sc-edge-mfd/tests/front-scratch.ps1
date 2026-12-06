Add-Type @'
using System; using System.Runtime.InteropServices; using System.Text;
public static class W2 { [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern void keybd_event(byte v, byte s, uint f, UIntPtr e);
  public static string FgTitle() { var sb = new StringBuilder(256); GetWindowText(GetForegroundWindow(), sb, 256); return sb.ToString(); }
  public static void Front(IntPtr h) { keybd_event(0x12,0,0,UIntPtr.Zero); SetForegroundWindow(h); keybd_event(0x12,0,2,UIntPtr.Zero); } }
'@
$scratch = Join-Path $PSScriptRoot 'keytarget.txt'
Set-Content -Path $scratch -Value '' -NoNewline
Start-Process "$env:WINDIR\System32\notepad.exe" -ArgumentList "`"$scratch`""
Start-Sleep 3
$p = Get-Process -Name Notepad | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
[W2]::Front($p.MainWindowHandle); Start-Sleep 1
"front window: " + [W2]::FgTitle()
