# Presses number-pad keys like a keyboard would (for testing numpad.ps1): -Keys 4,2,add,9,return
param([string]$Keys)
Add-Type -Name K -Namespace NP -MemberDefinition '[DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);'
$map = @{ '.' = 0x6E; 'add' = 0x6B; 'sub' = 0x6D; 'return' = 0x0D }
foreach ($k in ($Keys -split ",")) {
  $vk = if ($map.ContainsKey($k)) { $map[$k] } else { 0x60 + [int]$k }
  $ext = if ($k -eq 'return') { 1 } else { 0 }   # Num Enter is the extended Enter
  [NP.K]::keybd_event([byte]$vk, 0, $ext, [UIntPtr]::Zero); Start-Sleep -Milliseconds 40
  [NP.K]::keybd_event([byte]$vk, 0, $ext -bor 2, [UIntPtr]::Zero); Start-Sleep -Milliseconds 400
}
