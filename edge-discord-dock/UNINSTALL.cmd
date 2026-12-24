@echo off
rem Edge Discord Dock uninstaller. The steps are in uninstall.ps1 - plain text.
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "%~dp0uninstall.ps1" %*
