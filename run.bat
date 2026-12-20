@echo off
title Quick Launcher setup
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js isn't installed. Get the LTS version from https://nodejs.org and run this again.
  pause
  exit /b
)

if not exist "node_modules\electron\dist\electron.exe" (
  echo First run: installing the widget engine ^(about 100 MB, one time only^)...
  call npm install
  if errorlevel 1 (
    echo Install failed. Check your internet and run this again.
    pause
    exit /b
  )
)

start "" "node_modules\electron\dist\electron.exe" "%~dp0."
exit /b
