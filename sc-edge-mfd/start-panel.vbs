' Starts the Edge MFD panel (hidden, if not already running). No console window flashes.
Option Explicit
Dim sh, wmi, procs, here, running, p
Set sh = CreateObject("WScript.Shell")
here = CreateObject("Scripting.FileSystemObject").GetParentFolderName(WScript.ScriptFullName)

running = False
Set wmi = GetObject("winmgmts:\\.\root\cimv2")
Set procs = wmi.ExecQuery("SELECT CommandLine FROM Win32_Process WHERE Name='powershell.exe'")
For Each p In procs
  If Not IsNull(p.CommandLine) Then
    If InStr(1, p.CommandLine, "mfd-host.ps1", vbTextCompare) > 0 Then running = True
  End If
Next

If Not running Then
  sh.Run "powershell.exe -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File """ & here & "\mfd-host.ps1"" -PinDiscord", 0, False   ' Discord only moves if that is switched on in the customizer
End If

