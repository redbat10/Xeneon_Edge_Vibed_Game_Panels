whoami /groups | Select-String 'Mandatory Label'
"session of this shell: " + (Get-Process -Id $PID).SessionId
Get-Process Notepad, explorer -ErrorAction SilentlyContinue | Select-Object Name, Id, SessionId | Format-Table -AutoSize | Out-String
Add-Type @'
using System; using System.Runtime.InteropServices;
public static class D { [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
 [DllImport("user32.dll")] public static extern IntPtr OpenInputDesktop(uint f, bool i, uint a);
 [DllImport("user32.dll")] public static extern IntPtr GetThreadDesktop(uint t);
 [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
 [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern bool GetUserObjectInformation(IntPtr h, int i, System.Text.StringBuilder b, int n, out int need);
 public static string Name(IntPtr h){ var sb=new System.Text.StringBuilder(256); int n; GetUserObjectInformation(h,2,sb,512,out n); return sb.ToString(); } }
'@
"thread desktop: " + [D]::Name([D]::GetThreadDesktop([D]::GetCurrentThreadId()))
$inp = [D]::OpenInputDesktop(0, $false, 0x0100)
"input desktop: " + $(if ($inp -eq [IntPtr]::Zero) { 'CANNOT OPEN (locked/secure desktop or different session)' } else { [D]::Name($inp) })
