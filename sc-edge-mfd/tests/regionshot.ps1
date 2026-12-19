# Screenshot of a screen area (real pixels): -X -Y -W -H -Out
param([int]$X, [int]$Y, [int]$W, [int]$H, [string]$Out)
Add-Type -Name Dpi -Namespace RS -MemberDefinition '[DllImport("user32.dll")] public static extern IntPtr SetProcessDpiAwarenessContext(IntPtr v);'
try { [RS.Dpi]::SetProcessDpiAwarenessContext([IntPtr](-4)) | Out-Null } catch {}
Add-Type -AssemblyName System.Drawing
$b = New-Object System.Drawing.Bitmap $W, $H
$g = [System.Drawing.Graphics]::FromImage($b); $g.CopyFromScreen($X, $Y, 0, 0, $b.Size); $g.Dispose()
$b.Save($Out, [System.Drawing.Imaging.ImageFormat]::Png); $b.Dispose(); $Out
