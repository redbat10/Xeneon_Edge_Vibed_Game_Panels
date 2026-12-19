' Starts the Edge Board (hidden, if not already running) and then the RSI Launcher.
' Used by the "RSI Launcher" shortcuts. No console window flashes.
Option Explicit
Dim sh, wmi, procs, here, running, p
Set sh = CreateObject("WScript.Shell")
Dim fso0
Set fso0 = CreateObject("Scripting.FileSystemObject")
here = fso0.GetParentFolderName(WScript.ScriptFullName)

' 12/05: the Edge Board now shows the SC panel when the game runs, and only moves
' Discord when you tap Dock. So this starts the board instead of the old mfd-host window (backup: .bak-2026-12-05).
Dim board
board = sh.ExpandEnvironmentStrings("%LOCALAPPDATA%") & "\Programs\Edge Board\start-board.vbs"
If Not fso0.FileExists(board) Then board = fso0.GetAbsolutePathName(here & "\..\edge-board-win\start-board.vbs")   ' 12/13: installed copy first
If fso0.FileExists(board) Then
  sh.Run "wscript.exe """ & board & """", 0, False
  ' 12/13: you also chose a window on a monitor / Stream Deck only (customizer > Display): start that too
  If fso0.FileExists(here & "\custom.json") And fso0.FileExists(here & "\start-panel.vbs") Then
    Dim cj, cjt: Set cj = fso0.OpenTextFile(here & "\custom.json", 1): cjt = cj.ReadAll: cj.Close
    Dim cre: Set cre = New RegExp: cre.Pattern = """where""\s*:\s*""(monitor|none)"""
    If cre.Test(cjt) Then sh.Run "wscript.exe """ & here & "\start-panel.vbs"" /game", 0, False
  End If
ElseIf fso0.FileExists(here & "\start-panel.vbs") Then   ' shared copy without the Edge Board: the panel the way you chose (Edge / window / Stream Deck only)
  sh.Run "wscript.exe """ & here & "\start-panel.vbs"" /game", 0, False
End If

' the RSI Launcher: usual install folder, else the path the launcher registered for uninstall
Dim fso, exe, k
Set fso = CreateObject("Scripting.FileSystemObject")
exe = sh.ExpandEnvironmentStrings("%ProgramFiles%") & "\Roberts Space Industries\RSI Launcher\RSI Launcher.exe"
If Not fso.FileExists(exe) Then
  On Error Resume Next
  For Each k In Array("HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\81bfc699-f883-50c7-b674-2483b6baae23\DisplayIcon", _
                      "HKCU\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\81bfc699-f883-50c7-b674-2483b6baae23\DisplayIcon")
    If Not fso.FileExists(exe) Then exe = fso.GetParentFolderName(Replace(sh.RegRead(k), """", "")) & "\RSI Launcher.exe"
  Next
  On Error GoTo 0
End If
If fso.FileExists(exe) Then
  sh.Run """" & exe & """", 1, False
Else
  MsgBox "RSI Launcher not found. The panel is running; start the launcher yourself.", 64, "SC Edge MFD"
End If
