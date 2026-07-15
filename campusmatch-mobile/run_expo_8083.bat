@echo off
setlocal

set PORT=8083
set APP_DIR=%~dp0

echo [INFO] Clearing stale Expo dev-client processes and nearby ports...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ports = 8081,8082,8083,8084; $portPids = Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object { $ports -contains $_.LocalPort } | Select-Object -ExpandProperty OwningProcess -Unique; $expoPids = Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object { $_.Name -eq 'node.exe' -and (($_.CommandLine -like '*expo*start*') -or ($_.CommandLine -like '*expo\bin\cli*')) } | Select-Object -ExpandProperty ProcessId; $allPids = @($portPids + $expoPids) | Sort-Object -Unique; if ($allPids.Count -gt 0) { $allPids | ForEach-Object { Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue }; Write-Output ('[INFO] Killed PID(s): ' + ($allPids -join ',')); } else { Write-Output '[INFO] No stale Expo processes found.' }"

cd /d "%APP_DIR%"
echo [INFO] Starting Expo dev client on localhost:%PORT%...
npx expo start --dev-client --localhost --android --clear --port %PORT%
