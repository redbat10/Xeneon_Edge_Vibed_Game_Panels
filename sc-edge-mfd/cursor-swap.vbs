' Starts cursor-swap.ps1 hidden (no console flash). Used by the Startup-folder shortcut.
' With the argument "restart" (from the helper's own watchdog) the new copy waits up to 15 s for the stuck one to go away.
Dim extra: extra = ""
If WScript.Arguments.Count > 0 Then If WScript.Arguments(0) = "restart" Then extra = " -WaitForOld 15"
CreateObject("WScript.Shell").Run "%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File """ & CreateObject("Scripting.FileSystemObject").GetParentFolderName(WScript.ScriptFullName) & "\cursor-swap.ps1""" & extra, 0, False
