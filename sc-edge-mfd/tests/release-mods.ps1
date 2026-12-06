# Release every modifier key (in case a test left one logically held down).
Add-Type @'
using System; using System.Runtime.InteropServices;
public static class R { [DllImport("user32.dll")] public static extern void keybd_event(byte v, byte s, uint f, UIntPtr e);
  [DllImport("user32.dll")] public static extern short GetAsyncKeyState(int v); }
'@
$mods = @{ LCtrl = 0xA2; RCtrl = 0xA3; LAlt = 0xA4; RAlt = 0xA5; LShift = 0xA0; RShift = 0xA1; LWin = 0x5B; RWin = 0x5C }
foreach ($k in $mods.Keys) { $before = [R]::GetAsyncKeyState($mods[$k]) -band 0x8000; [R]::keybd_event([byte]$mods[$k], 0, 2, [UIntPtr]::Zero); "$k was down: " + [bool]$before }
