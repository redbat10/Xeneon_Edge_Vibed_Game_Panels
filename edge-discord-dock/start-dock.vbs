' Starts the Edge Discord Dock helper (tray icon) without a console window. Does nothing if it is already running.
Option Explicit
Dim sh, here, p, running
Set sh = CreateObject("WScript.Shell")
here = CreateObject("Scripting.FileSystemObject").GetParentFolderName(WScript.ScriptFullName)
running = False
For Each p In GetObject("winmgmts:\\.\root\cimv2").ExecQuery("SELECT CommandLine FROM Win32_Process WHERE Name='powershell.exe'")
  If Not IsNull(p.CommandLine) Then
    If InStr(1, p.CommandLine, here & "\dock.ps1", vbTextCompare) > 0 Then running = True   ' this copy only
  End If
Next
If Not running Then sh.Run "%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File """ & here & "\dock.ps1""", 0, False
