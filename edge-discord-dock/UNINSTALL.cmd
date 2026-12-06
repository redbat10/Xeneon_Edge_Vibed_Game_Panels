@echo off
rem Edge Discord Dock uninstaller. The steps are in uninstall.ps1 - plain text.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0uninstall.ps1" %*
