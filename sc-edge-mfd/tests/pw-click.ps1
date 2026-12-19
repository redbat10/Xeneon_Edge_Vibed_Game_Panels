# Clicks inside the SC Panel window WITHOUT moving your mouse (posts the click messages to the window):
#   tests\pw-click.ps1 -SX <screen x> -SY <screen y>
param([int]$SX, [int]$SY, [string]$Title = 'SC Panel')
Add-Type -Name Dpi -Namespace PC -MemberDefinition '[DllImport("user32.dll")] public static extern IntPtr SetProcessDpiAwarenessContext(IntPtr v);'
try { [PC.Dpi]::SetProcessDpiAwarenessContext([IntPtr](-4)) | Out-Null } catch {}
Add-Type -Name W -Namespace PC -MemberDefinition @'
[DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr FindWindow(string c, string t);
[DllImport("user32.dll")] public static extern bool ScreenToClient(IntPtr h, ref POINT p);
[DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
public struct POINT { public int X, Y; }
'@
$h = [PC.W]::FindWindow([NullString]::Value, $Title); if ($h -eq [IntPtr]::Zero) { throw "window '$Title' not found" }
$p = New-Object PC.W+POINT; $p.X = $SX; $p.Y = $SY; [PC.W]::ScreenToClient($h, [ref]$p) | Out-Null
$l = [IntPtr](($p.Y -shl 16) -bor ($p.X -band 0xFFFF))
[PC.W]::PostMessage($h, 0x0201, [IntPtr]1, $l) | Out-Null; Start-Sleep -Milliseconds 120
[PC.W]::PostMessage($h, 0x0202, [IntPtr]0, $l) | Out-Null
"clicked client $($p.X),$($p.Y)"
