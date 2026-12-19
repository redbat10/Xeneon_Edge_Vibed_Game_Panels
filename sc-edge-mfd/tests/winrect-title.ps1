# Prints a window's rect by title (real pixels)
param([string]$Title = 'SC Panel')
Add-Type -Name Dpi -Namespace WR -MemberDefinition '[DllImport("user32.dll")] public static extern IntPtr SetProcessDpiAwarenessContext(IntPtr v);'
try { [WR.Dpi]::SetProcessDpiAwarenessContext([IntPtr](-4)) | Out-Null } catch {}
Add-Type -Name W -Namespace WR -MemberDefinition @'
[DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr FindWindow(string c, string t);
[DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
[DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
public struct RECT { public int L, T, R, B; }
'@
$h = [WR.W]::FindWindow([NullString]::Value, $Title); if ($h -eq [IntPtr]::Zero) { "not found"; exit }
$r = New-Object WR.W+RECT; [WR.W]::GetWindowRect($h, [ref]$r) | Out-Null
"$($r.L),$($r.T) $($r.R - $r.L)x$($r.B - $r.T) visible=$([WR.W]::IsWindowVisible($h))"
