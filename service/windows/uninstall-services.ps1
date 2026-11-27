<#
.SYNOPSIS
  Stops and removes the IXC router services. Does not delete any data.
.DESCRIPTION
  Run as Administrator. Leaves %USERPROFILE%\.spark-dicom-router untouched.
.PARAMETER InstallDir
  Folder holding the WinSW copies made by install-services.ps1.
#>
param([Parameter(Mandatory = $true)][string]$InstallDir)

$ErrorActionPreference = 'Stop'
foreach ($svc in @('IXCRouterHealth', 'IXCRouter')) {
    $target = Join-Path $InstallDir "$svc.exe"
    if (Get-Service -Name $svc -ErrorAction SilentlyContinue) {
        & $target stop | Out-Null
        & $target uninstall
    }
}
