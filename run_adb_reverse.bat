@echo off
setlocal

set DEFAULT_SDK=C:\Users\DevLoom\AppData\Local\Android\Sdk
if defined ANDROID_SDK_ROOT (
  set SDK_ROOT=%ANDROID_SDK_ROOT%
) else if defined ANDROID_HOME (
  set SDK_ROOT=%ANDROID_HOME%
) else (
  set SDK_ROOT=%DEFAULT_SDK%
)

set ADB_EXE=%SDK_ROOT%\platform-tools\adb.exe

if not exist "%ADB_EXE%" (
  echo [ERROR] adb not found at "%ADB_EXE%"
  echo Set ANDROID_SDK_ROOT or ANDROID_HOME, or update DEFAULT_SDK in run_adb_reverse.bat.
  exit /b 1
)

echo [INFO] Using adb: %ADB_EXE%
"%ADB_EXE%" start-server >nul
"%ADB_EXE%" reverse tcp:8083 tcp:8083 >nul
"%ADB_EXE%" reverse tcp:8081 tcp:8081 >nul
"%ADB_EXE%" reverse tcp:19000 tcp:19000 >nul
"%ADB_EXE%" reverse tcp:8000 tcp:8000 >nul

echo [INFO] Active reverse rules:
"%ADB_EXE%" reverse --list
