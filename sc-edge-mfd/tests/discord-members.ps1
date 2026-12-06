# Finds Discord's "Show/Hide Member List" button through Windows UI Automation (no mouse, no focus change).
#   discord-members.ps1          -> report only
#   discord-members.ps1 hide     -> press it if the member list is showing
param([string]$Do = 'report')
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$p = Get-Process Discord -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne [IntPtr]::Zero } | Select-Object -First 1
if (-not $p) { 'Discord window not found'; exit 1 }
$root = [System.Windows.Automation.AutomationElement]::FromHandle($p.MainWindowHandle)
$btn = $null
for ($try = 0; $try -lt 6 -and -not $btn; $try++) {   # Chromium builds its accessibility tree on first request
  $all = $root.FindAll([System.Windows.Automation.TreeScope]::Descendants,
    (New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::Button)))
  foreach ($e in $all) { if ($e.Current.Name -match 'Member List') { $btn = $e; break } }
  if (-not $btn) { Start-Sleep -Milliseconds 500 }
}
if (-not $btn) { "button not found ($($all.Count) buttons seen)"; exit 2 }
"found: '$($btn.Current.Name)'"
if ($Do -eq 'hide' -and $btn.Current.Name -match '^Hide') {
  $btn.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke(); 'pressed: member list hidden'
}
