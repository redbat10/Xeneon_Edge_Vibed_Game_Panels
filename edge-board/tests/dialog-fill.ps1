# Test helper: waits for the board's Open dialog (by title), types a path into its file name box and presses Open,
# all through UI Automation (no mouse, no typing into other windows).
#   powershell -File tests\dialog-fill.ps1 -Title "Pick a game panel pack (.zip)" -Path C:\x\pack.zip
param([string]$Title, [string]$Path, [int]$WaitSec = 20)
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$root = [System.Windows.Automation.AutomationElement]::RootElement
$cond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::NameProperty, $Title)
$dlg = $null
for ($i = 0; $i -lt $WaitSec * 4 -and -not $dlg; $i++) { $dlg = $root.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $cond); if (-not $dlg) { Start-Sleep -Milliseconds 250 } }
if (-not $dlg) { 'dialog not found'; exit 1 }
# the "File name" box is the Edit inside the combo box with control id 1148 (NOT the search box at the top)
$combo = $dlg.FindFirst([System.Windows.Automation.TreeScope]::Descendants, (New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::AutomationIdProperty, '1148')))
if (-not $combo) { 'file name box not found'; exit 1 }
$box = $combo.FindFirst([System.Windows.Automation.TreeScope]::Descendants, (New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::Edit)))
if (-not $box) { $box = $combo }
$box.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern).SetValue($Path)
# press Enter in the file name box (the same as clicking Open); focus goes to the box first, inside the dialog
$box.SetFocus(); Start-Sleep -Milliseconds 200
$fw = [System.Windows.Automation.AutomationElement]::FocusedElement
if ($fw.Current.ProcessId -ne $dlg.Current.ProcessId) { 'focus is not in the dialog: not pressing Enter'; exit 1 }
Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait('{ENTER}')
"filled '$Title' with $Path"
