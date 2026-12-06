# Read-only: list Notepad tabs and the active tab's text (no keys are sent).
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$A = [System.Windows.Automation.AutomationElement]; $T = [System.Windows.Automation.TreeScope]; $C = [System.Windows.Automation.ControlType]
$p = Get-Process -Name Notepad -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
if (-not $p) { 'NOTEPAD NOT RUNNING'; exit }
$root = $A::FromHandle($p.MainWindowHandle)
"WINDOW: " + $root.Current.Name
$tabs = $root.FindAll($T::Descendants, (New-Object System.Windows.Automation.PropertyCondition($A::ControlTypeProperty, $C::TabItem)))
foreach ($t in $tabs) { "TAB: " + $t.Current.Name }
$doc = $root.FindFirst($T::Descendants, (New-Object System.Windows.Automation.PropertyCondition($A::ControlTypeProperty, $C::Document)))
if (-not $doc) { $doc = $root.FindFirst($T::Descendants, (New-Object System.Windows.Automation.PropertyCondition($A::ControlTypeProperty, $C::Edit))) }
$text = $doc.GetCurrentPattern([System.Windows.Automation.TextPattern]::Pattern).DocumentRange.GetText(-1)
"LENGTH: " + $text.Length
$text | Set-Content -Encoding UTF8 "$PSScriptRoot\notepad-active-tab.txt"
