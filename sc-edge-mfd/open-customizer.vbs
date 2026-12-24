' Opens the customizer without a console window flashing. Used by the "Edge MFD Customizer" shortcut.
CreateObject("WScript.Shell").Run "%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File """ & CreateObject("Scripting.FileSystemObject").GetParentFolderName(WScript.ScriptFullName) & "\open-customizer.ps1""", 0, False
