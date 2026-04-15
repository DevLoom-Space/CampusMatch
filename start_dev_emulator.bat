@echo off
setlocal

set ROOT=%~dp0

set BACKEND_PID=
for /f "tokens=5" %%P in ('netstat -aon ^| findstr /R /C:":8000 .*LISTENING"') do (
  set BACKEND_PID=%%P
)

if defined BACKEND_PID (
  echo [1/3] Backend already running on 0.0.0.0:8000 ^(PID: %BACKEND_PID%^). Skipping backend start.
) else (
  echo [1/3] Starting backend API on 0.0.0.0:8000...
  start "CampusMatch Backend" cmd /k "cd /d "%ROOT%backend" && call run_dev_server.bat"
)

echo [2/3] Configuring emulator port reverse...
call "%ROOT%run_adb_reverse.bat"
if errorlevel 1 exit /b 1

echo [3/3] Starting Expo dev client on localhost:8083...
start "CampusMatch Mobile" cmd /k "cd /d "%ROOT%campusmatch-mobile" && call run_expo_8083.bat"

echo.
echo Dev stack launched. Keep both windows open while developing.
