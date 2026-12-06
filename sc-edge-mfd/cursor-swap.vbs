' Starts cursor-swap.ps1 hidden (no console flash). Used by the Startup-folder shortcut.
CreateObject("WScript.Shell").Run "powershell.exe -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File """ & CreateObject("Scripting.FileSystemObject").GetParentFolderName(WScript.ScriptFullName) & "\cursor-swap.ps1""", 0, False
