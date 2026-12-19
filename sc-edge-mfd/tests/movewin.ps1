# Moves/resizes a window by title (test helper): -Title 'SC Panel' -X -Y -W -H
param([string]$Title = 'SC Panel', [int]$X, [int]$Y, [int]$W, [int]$H)
Add-Type -Name Dpi -Namespace MV -MemberDefinition '[DllImport("user32.dll")] public static extern IntPtr SetProcessDpiAwarenessContext(IntPtr v);'
try { [MV.Dpi]::SetProcessDpiAwarenessContext([IntPtr](-4)) | Out-Null } catch {}
Add-Type -Name W -Namespace MV -MemberDefinition @'
[DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr FindWindow(string c, string t);
[DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int w, int hh, uint f);
'@
$hw = [MV.W]::FindWindow([NullString]::Value, $Title); if ($hw -eq [IntPtr]::Zero) { throw "window '$Title' not found" }
[MV.W]::SetWindowPos($hw, [IntPtr]::Zero, $X, $Y, $W, $H, 0x14) | Out-Null; "moved"
