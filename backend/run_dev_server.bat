@echo off
setlocal

set SCRIPT_DIR=%~dp0
set PYTHON_EXE=%SCRIPT_DIR%.venv\Scripts\python.exe

if not exist "%PYTHON_EXE%" (
  echo [ERROR] Could not find virtualenv python at "%PYTHON_EXE%"
  echo Create the venv first, then try again.
  exit /b 1
)

cd /d "%SCRIPT_DIR%"
"%PYTHON_EXE%" manage.py runserver 0.0.0.0:8000
