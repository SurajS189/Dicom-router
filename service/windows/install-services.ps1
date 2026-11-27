<#
.SYNOPSIS
  Registers the IXC router and its health checker as Windows services that start at boot.
.DESCRIPTION
  Run as Administrator. Idempotent: re-running stops and re-registers the services.
  Never touches %USERPROFILE%\.spark-dicom-router (config and the local database).
.PARAMETER WinSwPath
  Path to WinSW.exe (third-party wrapper, not bundled with this repo).
.PARAMETER InstallDir
  Folder holding the router and health-checker executables.
#>
param(
    [string]$WinSwPath,
    [string]$InstallDir,
    [switch]$StopOnly
)

$ErrorActionPreference = 'Stop'
$services = @('IXCRouter', 'IXCRouterHealth')
if (-not $StopOnly -and (-not $WinSwPath -or -not $InstallDir)) {
    throw 'WinSwPath and InstallDir are required to install the services.'
}

# Stop the checker first so it cannot restart the router during an upgrade.
foreach ($svc in @('IXCRouterHealth', 'IXCRouter')) {
    $service = Get-Service -Name $svc -ErrorAction SilentlyContinue
    if (-not $service) { continue }

    Stop-Service -InputObject $service
    $service.WaitForStatus('Stopped', [TimeSpan]::FromSeconds(40))
    $service.Dispose()
    if (-not $StopOnly) {
        & sc.exe delete $svc | Out-Null
        if ($LASTEXITCODE -notin @(0, 1072)) { throw "Could not remove the existing $svc service." }
        # SCM defers deletion until all service handles are closed.
        $deletion = [Diagnostics.Stopwatch]::StartNew()
        while ($pending = Get-Service -Name $svc -ErrorAction SilentlyContinue) {
            $pending.Dispose()
            if ($deletion.Elapsed.TotalSeconds -ge 30) { throw "Timed out waiting for $svc to be removed." }
            Start-Sleep -Milliseconds 250
        }
    }
}

if ($StopOnly) { exit 0 }

foreach ($svc in $services) {
    $xml = Join-Path $PSScriptRoot "$svc.xml"
    $target = Join-Path $InstallDir "$svc.exe"

    # WinSW expects <id>.exe and <id>.xml side by side.
    if ([IO.Path]::GetFullPath($WinSwPath) -ne [IO.Path]::GetFullPath($target)) {
        Copy-Item -Force $WinSwPath $target
    }
    $xmlTarget = Join-Path $InstallDir "$svc.xml"
    # Skip the copy when the files are already in the install folder (running from C:\IXCRouter itself).
    if ([IO.Path]::GetFullPath($xml) -ne [IO.Path]::GetFullPath($xmlTarget)) {
        Copy-Item -Force $xml $xmlTarget
    }
    & $target install
    if ($LASTEXITCODE -ne 0) { throw "Could not install $svc." }
    # Restart the service after a crash: 5s, 10s, then 30s. Reset the failure count after a day.
    & sc.exe failure $svc reset= 86400 actions= restart/5000/restart/10000/restart/30000 | Out-Null
    & $target start
    if ($LASTEXITCODE -ne 0) { throw "Could not start $svc." }
}

# A service can sit in StartPending for a few seconds after "start" returns, so wait for Running
# before deciding. The installer reads this exit code to show success or failure to the site user.
$deadline = (Get-Date).AddSeconds(60)
do {
    $notRunning = @(Get-Service -Name $services | Where-Object { $_.Status -ne 'Running' })
    if ($notRunning.Count -eq 0) { break }
    Start-Sleep -Seconds 2
} while ((Get-Date) -lt $deadline)

$notRunning = @(Get-Service -Name $services | Where-Object { $_.Status -ne 'Running' })
Get-Service -Name $services | Format-Table Name, Status, StartType

if ($notRunning.Count -gt 0) {
    exit 1
}
