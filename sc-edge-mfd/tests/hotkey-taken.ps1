# Is Ctrl+Alt+E registered by some program? Tries to register it briefly, then releases it. Read-only otherwise.
Add-Type -Namespace T -Name HK -MemberDefinition @'
[DllImport("user32.dll")] public static extern bool RegisterHotKey(System.IntPtr h, int id, uint mods, uint vk);
[DllImport("user32.dll")] public static extern bool UnregisterHotKey(System.IntPtr h, int id);
'@
$ok = [T.HK]::RegisterHotKey([IntPtr]::Zero, 77, 0x0001 -bor 0x0002 -bor 0x4000, 0x45)
if ($ok) { [T.HK]::UnregisterHotKey([IntPtr]::Zero, 77) | Out-Null; 'Ctrl+Alt+E: free' } else { 'Ctrl+Alt+E: taken (cursor swap is active)' }
