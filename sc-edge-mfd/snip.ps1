# SC Edge MFD: snapshot of the main monitor, then you draw a box with the mouse (like the Snipping Tool).
# Copyright (C) 2026 redbat10 (written with Claude). GPL-3.0-or-later: see LICENSE.
#
# Started by bridge.js when you tap SCAN on the panel. Shows a frozen, dimmed picture of the main monitor on top of
# everything; drag a box around what you want read. Enter = use the same box as last time, Esc = cancel.
# Saves only the boxed part (enlarged so the text reader does better) to -Out and prints one line of JSON.
# Nothing is sent anywhere and nothing else on the screen is kept. Uses only Windows' own .NET parts.
#   -Out   file to write (PNG)        -Last  "x,y,w,h" box from last time (for Enter)
#   -Scale enlargement (default 2)    -Rect  "x,y,w,h" take this box without showing anything (tests)
param([Parameter(Mandatory = $true)][string]$Out, [string]$Last = '', [double]$Scale = 2, [string]$Rect = '', [string]$Title = 'Drag a box around what you want read')
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type @'
using System; using System.Runtime.InteropServices;
public static class SnipWin {
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr v);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern short GetAsyncKeyState(int k);
  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
}
'@
# real pixels on every monitor, also when the game is on one with other scaling than the main one
$dpi = $false; try { $dpi = [SnipWin]::SetProcessDpiAwarenessContext([IntPtr](-4)) } catch {}
if (-not $dpi) { [void][SnipWin]::SetProcessDPIAware() }

function Done($obj) { [Console]::Out.WriteLine(($obj | ConvertTo-Json -Compress)); exit 0 }
function ParseBox($s) { if ($s -match '^\s*(\d+),(\d+),(\d+),(\d+)\s*$') { return New-Object System.Drawing.Rectangle ([int]$matches[1]), ([int]$matches[2]), ([int]$matches[3]), ([int]$matches[4]) } return $null }

try {
  # the monitor the game is on (a friend may play on a second monitor); main monitor when the game isn't found
  $scr = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  $game = Get-Process -Name StarCitizen -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
  if ($game) { $scr = [System.Windows.Forms.Screen]::FromHandle($game.MainWindowHandle).Bounds }
  $shot = New-Object System.Drawing.Bitmap $scr.Width, $scr.Height
  $g = [System.Drawing.Graphics]::FromImage($shot); $g.CopyFromScreen($scr.Location, [System.Drawing.Point]::Empty, $scr.Size); $g.Dispose()

  $box = ParseBox $Rect
  if (-not $box) {
    $lastBox = ParseBox $Last
    $form = New-Object System.Windows.Forms.Form
    $form.FormBorderStyle = 'None'; $form.StartPosition = 'Manual'; $form.Bounds = $scr; $form.TopMost = $true
    $form.ShowInTaskbar = $false; $form.Cursor = [System.Windows.Forms.Cursors]::Cross; $form.KeyPreview = $true
    $form.GetType().GetProperty('DoubleBuffered', [Reflection.BindingFlags]'NonPublic,Instance').SetValue($form, $true)
    $state = @{ down = $false; a = $null; r = $null; result = $null }
    $dim = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(140, 0, 0, 0))
    $pen = New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(255, 255, 179, 71)), 2
    $lastPen = New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(200, 53, 196, 255)), 2
    $lastPen.DashStyle = 'Dash'
    $font = New-Object System.Drawing.Font 'Segoe UI', 16
    $hintBg = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(220, 5, 9, 13))
    $hint = "$Title  ·  Enter = same box as last time  ·  Esc = cancel"
    if (-not $lastBox) { $hint = "$Title  ·  Esc = cancel" }
    $form.Add_Paint({ param($s, $e)
      $gr = $e.Graphics; $gr.DrawImageUnscaled($shot, 0, 0); $gr.FillRectangle($dim, 0, 0, $scr.Width, $scr.Height)
      if ($state.r -and $state.r.Width -gt 0 -and $state.r.Height -gt 0) { $gr.DrawImage($shot, $state.r, $state.r, [System.Drawing.GraphicsUnit]::Pixel); $gr.DrawRectangle($pen, $state.r) }
      elseif ($lastBox) { $gr.DrawRectangle($lastPen, $lastBox) }
      $sz = $gr.MeasureString($hint, $font); $x = ($scr.Width - $sz.Width) / 2
      $gr.FillRectangle($hintBg, $x - 14, 18, $sz.Width + 28, $sz.Height + 12)
      $gr.DrawString($hint, $font, [System.Drawing.Brushes]::White, $x, 24) })
    $form.Add_MouseDown({ param($s, $e) if ($e.Button -eq 'Left') { $state.down = $true; $state.a = $e.Location; $state.r = $null } elseif ($e.Button -eq 'Right') { $form.Close() } })
    $form.Add_MouseMove({ param($s, $e) if ($state.down) {
      $x = [Math]::Min($state.a.X, $e.X); $y = [Math]::Min($state.a.Y, $e.Y)
      $state.r = New-Object System.Drawing.Rectangle $x, $y, ([Math]::Abs($e.X - $state.a.X)), ([Math]::Abs($e.Y - $state.a.Y)); $form.Invalidate() } })
    $form.Add_MouseUp({ param($s, $e) if ($state.down) { $state.down = $false
      if ($state.r -and $state.r.Width -ge 12 -and $state.r.Height -ge 12) { $state.result = $state.r; $form.Close() } else { $state.r = $null; $form.Invalidate() } } })
    $form.Add_KeyDown({ param($s, $e)
      if ($e.KeyCode -eq 'Escape') { $form.Close() }
      elseif ($e.KeyCode -eq 'Return' -and $lastBox) { $state.result = $lastBox; $form.Close() } })
    # a tap of Alt lets this window take the keyboard; not while you hold Shift, Ctrl, Alt or Windows (it would make a shortcut)
    $form.Add_Shown({ $modDown = @(0x10, 0x11, 0x12, 0x5B, 0x5C) | Where-Object { [SnipWin]::GetAsyncKeyState($_) -band 0x8000 }
      if (-not $modDown) { [SnipWin]::keybd_event(0x12, 0, 0, [UIntPtr]::Zero); [SnipWin]::keybd_event(0x12, 0, 2, [UIntPtr]::Zero) }
      [void][SnipWin]::SetForegroundWindow($form.Handle); $form.Activate() })
    # never left on screen: closes itself after 2 minutes
    $timer = New-Object System.Windows.Forms.Timer; $timer.Interval = 120000; $timer.Add_Tick({ $form.Close() }); $timer.Start()
    [void]$form.ShowDialog(); $timer.Stop(); $form.Dispose(); $dim.Dispose(); $pen.Dispose(); $lastPen.Dispose(); $font.Dispose(); $hintBg.Dispose()
    # hand the keyboard and mouse back to the game
    $sc = Get-Process -Name StarCitizen -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
    if ($sc) { [void][SnipWin]::SetForegroundWindow($sc.MainWindowHandle) }
    $box = $state.result
    if (-not $box) { $shot.Dispose(); Done @{ ok = $false; cancelled = $true } }
  }
  $box = [System.Drawing.Rectangle]::Intersect($box, (New-Object System.Drawing.Rectangle 0, 0, $scr.Width, $scr.Height))
  if ($box.Width -lt 4 -or $box.Height -lt 4) { $shot.Dispose(); Done @{ ok = $false; message = 'The box is outside the screen' } }
  $Scale = [Math]::Max(1, [Math]::Min(4, $Scale))
  # at most about 6 megapixels: a big box enlarged 2x is slow and heavy for the text reader
  $px = [double]$box.Width * $box.Height
  if ($px * $Scale * $Scale -gt 6e6) { $Scale = [Math]::Max(1, [Math]::Sqrt(6e6 / $px)) }
  $w = [int]($box.Width * $Scale); $h = [int]($box.Height * $Scale)
  $crop = New-Object System.Drawing.Bitmap $w, $h
  $g = [System.Drawing.Graphics]::FromImage($crop); $g.InterpolationMode = 'HighQualityBicubic'
  $g.DrawImage($shot, (New-Object System.Drawing.Rectangle 0, 0, $w, $h), $box, [System.Drawing.GraphicsUnit]::Pixel); $g.Dispose()
  $dir = Split-Path -Parent $Out; if ($dir -and -not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir | Out-Null }
  $crop.Save($Out, [System.Drawing.Imaging.ImageFormat]::Png); $crop.Dispose(); $shot.Dispose()
  Done @{ ok = $true; rect = @($box.X, $box.Y, $box.Width, $box.Height); size = @($w, $h) }
} catch { Done @{ ok = $false; message = $_.Exception.Message } }
