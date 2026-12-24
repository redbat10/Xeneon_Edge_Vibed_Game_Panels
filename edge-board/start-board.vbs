' Starts the Edge Board (hidden, no console window). Does nothing if it is already running.
' Used by the Startup shortcut that install.ps1 makes, or double-click it by hand.
Option Explicit
Dim sh, wmi, p, here, running
Set sh = CreateObject("WScript.Shell")
here = CreateObject("Scripting.FileSystemObject").GetParentFolderName(WScript.ScriptFullName)
running = False
Set wmi = GetObject("winmgmts:\\.\root\cimv2")
For Each p In wmi.ExecQuery("SELECT CommandLine FROM Win32_Process WHERE Name='powershell.exe'")
  If Not IsNull(p.CommandLine) Then
    If InStr(1, p.CommandLine, here & "\host.ps1", vbTextCompare) > 0 Then running = True   ' this copy's host (by its folder)
  End If
Next
If Not running Then sh.Run "%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File """ & here & "\host.ps1""", 0, False
