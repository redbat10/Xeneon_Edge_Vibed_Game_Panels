' Starts the SC panel the way you chose in the customizer (Display > How you use the panel). No console window flashes.
'   where = edge    -> the panel on the XENEON EDGE (mfd-host.ps1), as before
'   where = monitor -> a normal window on a monitor you pick (panel-window.ps1)
'   where = none    -> no window, only the panel service for Stream Deck keys (bridge.js)
' Arguments: /game   = started by the game shortcut (the window only comes if 'How it starts' is 'with the game')
'            /window = its own "SC Panel window" shortcut: always the window, shown, with a tray icon
Option Explicit
Dim sh, fso, wmi, procs, here, p, where_, start_, arg, cmd
Set sh = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
here = fso.GetParentFolderName(WScript.ScriptFullName)

where_ = "edge": start_ = "withGame": arg = ""
If WScript.Arguments.Count > 0 Then arg = LCase(WScript.Arguments(0))
If fso.FileExists(here & "\custom.json") Then
  Dim f, txt, re, m
  Set f = fso.OpenTextFile(here & "\custom.json", 1): txt = f.ReadAll: f.Close
  Set re = New RegExp: re.Pattern = """where""\s*:\s*""(edge|monitor|none)"""
  Set m = re.Execute(txt)
  If m.Count > 0 Then where_ = m(0).SubMatches(0)
  re.Pattern = """start""\s*:\s*""(withGame|shortcut|manual)"""
  Set m = re.Execute(txt)
  If m.Count > 0 Then start_ = m(0).SubMatches(0)
End If
If arg = "/where" Then WScript.Echo where_ & " " & start_: WScript.Quit   ' tests
If arg = "/window" Then where_ = "window-shortcut"

Function Running(needle)
  Running = False
  Set wmi = GetObject("winmgmts:\\.\root\cimv2")
  Set procs = wmi.ExecQuery("SELECT CommandLine FROM Win32_Process WHERE Name='powershell.exe' OR Name='node.exe'")
  For Each p In procs
    If Not IsNull(p.CommandLine) Then
      If InStr(1, p.CommandLine, needle, vbTextCompare) > 0 Then Running = True
    End If
  Next
End Function

' the panel service on its own (Stream Deck keys work without any window)
Sub StartBridge()
  If Not Running(here & "\bridge.js") Then
    cmd = here & "\runtime\node.exe"
    If Not fso.FileExists(cmd) Then cmd = "node"
    sh.CurrentDirectory = here
    sh.Run """" & cmd & """ """ & here & "\bridge.js""", 0, False
  End If
End Sub

If where_ = "window-shortcut" Then
  If Not Running("panel-window.ps1") Then sh.Run "%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File """ & here & "\panel-window.ps1"" -Shortcut", 0, False
ElseIf where_ = "monitor" Then
  If arg = "/game" And start_ <> "withGame" Then StartBridge: WScript.Quit   ' you start the window yourself (own shortcut / by hand); Stream Deck keys still work
  If Not Running("panel-window.ps1") Then sh.Run "%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File """ & here & "\panel-window.ps1""", 0, False
ElseIf where_ = "none" Then
  StartBridge
Else
  If Not Running("mfd-host.ps1") Then sh.Run "%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File """ & here & "\mfd-host.ps1"" -PinDiscord", 0, False   ' Discord only moves if that is switched on in the customizer
End If
