# Simulate a finger tap the way the host window forwards it (down + up through the service), then report the foreground window.
#   powershell -File tests\tap.ps1 <x> <y>
param([int]$X, [int]$Y, [string]$Api = 'http://127.0.0.1:29450')
Add-Type @'
using System; using System.Runtime.InteropServices; using System.Text;
public static class Fg { [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  public static string Title() { var sb = new StringBuilder(256); GetWindowText(GetForegroundWindow(), sb, 256); return sb.ToString(); } }
'@
$before = [Fg]::Title()
$h = @{ 'x-eb' = '1' }
Invoke-RestMethod "$Api/api/tap?type=down&x=$X&y=$Y" -Headers $h | Out-Null
Start-Sleep -Milliseconds 80
Invoke-RestMethod "$Api/api/tap?type=up&x=$X&y=$Y" -Headers $h | Out-Null
Start-Sleep -Milliseconds 400
"tap $X,$Y  foreground before: '$before'  after: '$([Fg]::Title())'"
