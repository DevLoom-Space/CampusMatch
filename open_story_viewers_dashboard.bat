@echo off
setlocal
set DASH_URL=%1
if "%DASH_URL%"=="" set DASH_URL=http://localhost:8000/api/stories/debug-dashboard/
start "" "%DASH_URL%"
echo Opened Story Viewers Debug Dashboard: %DASH_URL%
endlocal
