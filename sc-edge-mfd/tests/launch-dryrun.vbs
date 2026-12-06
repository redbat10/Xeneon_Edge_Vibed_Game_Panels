' Starts the Edge MFD panel (hidden, if not already running) and then the RSI Launcher.
' Used by the "RSI Launcher" shortcuts. No console window flashes.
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
  WScript.Echo "would start host": If False Then sh.Run "powershell.exe -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File """ & here & "\mfd-host.ps1"" -PinDiscord", 0, False
End If

WScript.Echo "host already running: " & running
