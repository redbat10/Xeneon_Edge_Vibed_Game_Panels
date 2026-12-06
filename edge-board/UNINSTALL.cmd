@echo off
rem Edge Board uninstaller. The steps are in uninstall.ps1.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0uninstall.ps1" %*
