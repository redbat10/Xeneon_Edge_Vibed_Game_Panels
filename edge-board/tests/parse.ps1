# Syntax-checks every PowerShell script in the Edge Board folder (no code runs).
#   powershell -File tests\parse.ps1
$root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
foreach ($f in @(Get-ChildItem $root -Filter *.ps1 -File) + @(Get-ChildItem (Join-Path $root "tools") -Filter *.ps1 -File)) {
  $err = $null; [System.Management.Automation.Language.Parser]::ParseFile($f.FullName, [ref]$null, [ref]$err) | Out-Null
  '{0,-20} {1}' -f $f.Name, $(if ($err.Count) { 'ERRORS: ' + ($err | ForEach-Object { "line $($_.Extent.StartLineNumber): $($_.Message)" }) -join '; ' } else { 'ok' })
}
