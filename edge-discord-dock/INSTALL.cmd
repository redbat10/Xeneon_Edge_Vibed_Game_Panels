@echo off
rem Edge Discord Dock installer (per user, no admin). The steps are in install.ps1 - plain text, read it first if you like.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install.ps1" %*
