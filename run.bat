@echo off
title Quick Launcher setup
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js isn't installed. Get the LTS version from https://nodejs.org and run this again.
  pause
  exit /b
)

set "ELECTRON=node_modules\electron\dist\electron.exe"
rem Reuse the engine Alcom desktop mate already downloaded, so there is no 100 MB download.
if not exist "%ELECTRON%" if exist "..\alcom-mate\node_modules\electron\dist\electron.exe" set "ELECTRON=..\alcom-mate\node_modules\electron\dist\electron.exe"

if not exist "%ELECTRON%" (
  echo First run: installing the widget engine ^(about 100 MB, one time only^)...
  call npm install
  if errorlevel 1 (
    echo Install failed. Check your internet and run this again.
    pause
    exit /b
  )
)

rem Close any launcher that is already running (only this launcher, never Alcom), so it always starts fresh.
powershell -NoProfile -Command "Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'electron.exe' -and $_.CommandLine -like '*%~dp0*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"
timeout /t 1 /nobreak >nul

start "" "%ELECTRON%" "%~dp0."
exit /b
