@echo off
title Install AILanguage
if not exist "%~dp0installer\install.ps1" (
  echo Please extract the whole zip file first, then open "Install AILanguage" from the extracted folder.
  pause
  exit /b 1
)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0installer\install.ps1" %*
if errorlevel 1 echo Installation did not finish. See the message above.
pause
