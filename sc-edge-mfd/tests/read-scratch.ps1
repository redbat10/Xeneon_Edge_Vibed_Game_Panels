# Read the scratch tab's text (only if the front Notepad tab is keytarget.txt), then close Notepad.
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$A = [System.Windows.Automation.AutomationElement]; $T = [System.Windows.Automation.TreeScope]; $C = [System.Windows.Automation.ControlType]
$p = Get-Process -Name Notepad | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
$root = $A::FromHandle($p.MainWindowHandle)
"window title: " + $root.Current.Name
if ($root.Current.Name -like 'keytarget*') {
  $docs = $root.FindAll($T::Descendants, (New-Object System.Windows.Automation.PropertyCondition($A::ControlTypeProperty, $C::Document)))
  $i = 0; foreach ($d in $docs) { $i++; try { "doc $i text: [" + $d.GetCurrentPattern([System.Windows.Automation.TextPattern]::Pattern).DocumentRange.GetText(100) + "]" } catch { "doc ${i} no text pattern" } }
  $edits = $root.FindAll($T::Descendants, (New-Object System.Windows.Automation.PropertyCondition($A::ControlTypeProperty, $C::Edit)))
  $i = 0; foreach ($d in $edits) { $i++; try { "edit $i text: [" + $d.GetCurrentPattern([System.Windows.Automation.TextPattern]::Pattern).DocumentRange.GetText(100) + "]" } catch { try { "edit $i value: [" + $d.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern).Current.Value + "]" } catch { "edit ${i} unreadable" } } }
}
Stop-Process -Id $p.Id -Force
