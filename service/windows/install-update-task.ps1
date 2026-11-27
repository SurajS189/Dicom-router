param(
    [Parameter(Mandatory = $true)][string]$InstallDir,
    [ValidatePattern('^[A-Fa-f0-9]{64}$')][string]$SigningCertificateSha256
)

$ErrorActionPreference = 'Stop'
# Provision only on first install. Upgrades preserve the site's auto-update setting.
$policy = Join-Path $InstallDir 'update-policy.json'
if ($SigningCertificateSha256 -and -not (Test-Path -LiteralPath $policy)) {
    @{ automatic = $true; windowsSignerSha256 = $SigningCertificateSha256 } |
        ConvertTo-Json -Compress | Set-Content -LiteralPath $policy -Encoding ASCII
}
$helper = Join-Path $InstallDir 'ixc-router-control-win-x64.exe'
$action = New-ScheduledTaskAction -Execute $helper -Argument 'auto-update'
$trigger = New-ScheduledTaskTrigger -Daily -At '03:15'
$settings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew
Register-ScheduledTask -TaskName 'Spark Router Update' -Action $action -Trigger $trigger -Settings $settings -User 'SYSTEM' -RunLevel Highest -Force | Out-Null
