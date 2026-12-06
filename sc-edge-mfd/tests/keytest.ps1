# Key-sending test: Notepad (with a dedicated scratch file) stands in for Star Citizen. Start the bridge as:
#   node bridge.js --keys-only --key-target notepad
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
Add-Type @'
using System; using System.Runtime.InteropServices; using System.Text;
public static class W { [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern void keybd_event(byte v, byte s, uint f, UIntPtr e);
  public static string FgTitle() { var sb = new StringBuilder(256); GetWindowText(GetForegroundWindow(), sb, 256); return sb.ToString(); }
  public static void Front(IntPtr h) { keybd_event(0x12,0,0,UIntPtr.Zero); SetForegroundWindow(h); keybd_event(0x12,0,2,UIntPtr.Zero); } }
'@
$A = [System.Windows.Automation.AutomationElement]; $T = [System.Windows.Automation.TreeScope]; $C = [System.Windows.Automation.ControlType]
function Press($a, $phase = 'tap') {
  $body = @{ a = $a; phase = $phase } | ConvertTo-Json -Compress
  Invoke-RestMethod -Method Post -Uri http://127.0.0.1:29430/api/press -ContentType 'application/json' -Body $body | ConvertTo-Json -Compress
}
$scratch = Join-Path $PSScriptRoot 'keytarget.txt'
Set-Content -Path $scratch -Value '' -NoNewline
Start-Process "$env:WINDIR\System32\notepad.exe" -ArgumentList "`"$scratch`""
Start-Sleep 3
$p = Get-Process -Name Notepad | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
[W]::Front($p.MainWindowHandle); Start-Sleep 1
$title = [W]::FgTitle()
"front window: $title"
if ($title -notlike 'keytarget*') { 'ABORT: scratch tab is not in front, not sending keys'; exit 1 }
"gear (N):      " + (Press 'v_toggle_landing_system')
"power (U):     " + (Press 'v_power_toggle')
"lights (L):    " + (Press 'v_lights')
"vtol hold (K): " + (Press 'v_vtol_toggle' 'down'); Start-Sleep -Milliseconds 300
"vtol release:  " + (Press 'v_vtol_toggle' 'up')
"flight ready (RAlt+R): " + (Press 'v_flightready')
"self destruct: " + (Press 'v_self_destruct')
"unbound emote: " + (Press 'emote_wave')
Start-Sleep 1
$root = $A::FromHandle($p.MainWindowHandle)
$doc = $root.FindFirst($T::Descendants, (New-Object System.Windows.Automation.PropertyCondition($A::ControlTypeProperty, $C::Document)))
if (-not $doc) { $doc = $root.FindFirst($T::Descendants, (New-Object System.Windows.Automation.PropertyCondition($A::ControlTypeProperty, $C::Edit))) }
"SCRATCH TEXT: [" + $doc.GetCurrentPattern([System.Windows.Automation.TextPattern]::Pattern).DocumentRange.GetText(200) + "]"
# Refusal test: put a different window in front; the panel must refuse to send keys
$other = Get-Process | Where-Object { $_.MainWindowHandle -ne 0 -and $_.ProcessName -notmatch 'Notepad' } | Select-Object -First 1
[W]::Front($other.MainWindowHandle); Start-Sleep 1
"front now: " + [W]::FgTitle() + " -> lights: " + (Press 'v_lights')
Stop-Process -Id $p.Id -Force
