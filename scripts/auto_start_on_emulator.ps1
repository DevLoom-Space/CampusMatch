$ErrorActionPreference = "Stop"

$repoRoot = "C:\Users\DevLoom\Desktop\campusmatch"
$launcher = Join-Path $repoRoot "start_dev_emulator.bat"

if (-not (Test-Path $launcher)) {
    exit 0
}

$emulator = Get-Process -Name "emulator","qemu-system-x86_64","qemu-system-aarch64" -ErrorAction SilentlyContinue |
    Sort-Object StartTime |
    Select-Object -First 1

$stateDir = Join-Path $env:LOCALAPPDATA "CampusMatch"
$stateFile = Join-Path $stateDir "emulator_autostart_state.json"

if (-not (Test-Path $stateDir)) {
    New-Item -ItemType Directory -Path $stateDir -Force | Out-Null
}

if (-not $emulator) {
    if (Test-Path $stateFile) {
        Remove-Item $stateFile -Force -ErrorAction SilentlyContinue
    }
    exit 0
}

$state = $null
if (Test-Path $stateFile) {
    try {
        $state = Get-Content $stateFile -Raw | ConvertFrom-Json
    } catch {
        $state = $null
    }
}

$now = Get-Date
$metroOn8083 = Get-NetTCPConnection -State Listen -LocalPort 8083 -ErrorAction SilentlyContinue
$sameEmulatorAsLastRun = $state -and ($state.emulatorPid -eq $emulator.Id)
$recentAttempt = $state -and $state.lastAttemptUtc -and (((Get-Date $state.lastAttemptUtc).ToUniversalTime().AddMinutes(2)) -gt $now.ToUniversalTime())

if ($sameEmulatorAsLastRun -and $metroOn8083) {
    exit 0
}

if ($sameEmulatorAsLastRun -and $recentAttempt) {
    exit 0
}

Start-Process -FilePath $launcher -WorkingDirectory $repoRoot

@{
    emulatorPid = $emulator.Id
    lastAttemptUtc = $now.ToUniversalTime().ToString("o")
} | ConvertTo-Json | Set-Content -Path $stateFile
