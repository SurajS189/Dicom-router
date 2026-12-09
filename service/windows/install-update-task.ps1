param(
    [Parameter(Mandatory = $true)][string]$InstallDir,
    [ValidatePattern('^[A-Fa-f0-9]{64}$')][string]$SigningCertificateSha256,
    [string]$InstallerPath
)

$ErrorActionPreference = 'Stop'
$errorPath = Join-Path $InstallDir 'update-task-error.txt'
try {
$policy = Join-Path $InstallDir 'update-policy.json'
$signer = $SigningCertificateSha256
if (-not $signer -and $InstallerPath) {
    $signature = Get-AuthenticodeSignature -LiteralPath $InstallerPath
    if ($signature.Status -eq 'Valid' -and $signature.SignerCertificate) {
        $hash = [Security.Cryptography.SHA256]::Create()
        try {
            $signer = [BitConverter]::ToString($hash.ComputeHash($signature.SignerCertificate.RawData)).Replace('-', '')
        } finally {
            $hash.Dispose()
        }
    }
}
if ($signer) {
    $values = @{}
    if (Test-Path -LiteralPath $policy) {
        $existing = Get-Content -LiteralPath $policy -Raw | ConvertFrom-Json
        foreach ($property in $existing.PSObject.Properties) { $values[$property.Name] = $property.Value }
    }
    $values.windowsSignerSha256 = $signer.ToUpperInvariant()
    $values | ConvertTo-Json -Compress | Set-Content -LiteralPath $policy -Encoding ASCII
}
$updateTime = '03:15'
if (Test-Path -LiteralPath $policy) {
    $legacy = Get-Content -LiteralPath $policy -Raw | ConvertFrom-Json
    if ($null -ne $legacy.updateTime) { $updateTime = $legacy.updateTime }
}
# NSIS runs as a 32-bit process on x64 Windows. Sysnative reaches the LocalSystem profile.
$systemDirectory = if ($env:PROCESSOR_ARCHITEW6432) { 'Sysnative' } else { 'System32' }
$configPath = Join-Path $env:SystemRoot "$systemDirectory\config\systemprofile\.spark-dicom-router\config.json"
if (Test-Path -LiteralPath $configPath) {
    $configuration = Get-Content -LiteralPath $configPath -Raw | ConvertFrom-Json
    if ($null -ne $configuration.WINDOWS_UPDATE -and $configuration.WINDOWS_UPDATE.PSObject.Properties['updateTime']) {
        $updateTime = $configuration.WINDOWS_UPDATE.updateTime
    }
}
if ($updateTime -isnot [string] -or $updateTime -cnotmatch '^(?:[01][0-9]|2[0-3]):[0-5][0-9]$') {
    throw 'WINDOWS_UPDATE.updateTime must be a local time in 24-hour HH:mm format.'
}

$helper = Join-Path $InstallDir 'ixc-router-control-win-x64.exe'
$action = New-ScheduledTaskAction -Execute $helper -Argument 'auto-update'
$trigger = New-ScheduledTaskTrigger -Daily -At ([DateTime]::Today.Add([TimeSpan]::ParseExact($updateTime, 'hh\:mm', [Globalization.CultureInfo]::InvariantCulture)))
$settings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew
Register-ScheduledTask -TaskName 'Spark Router Update' -Action $action -Trigger $trigger -Settings $settings -User 'SYSTEM' -RunLevel Highest -Force | Out-Null
$registered = Get-ScheduledTask -TaskName 'Spark Router Update' -ErrorAction Stop
if ($registered.State -eq 'Disabled' -or
    $registered.Actions.Count -ne 1 -or
    $registered.Actions[0].Execute -ne $helper -or
    $registered.Actions[0].Arguments -ne 'auto-update') {
    throw 'The Spark Router Update scheduled task could not be verified after registration.'
}
Remove-Item -LiteralPath $errorPath -Force -ErrorAction SilentlyContinue
} catch {
    $message = "Automatic update task setup failed: $($_.Exception.Message)"
    Set-Content -LiteralPath $errorPath -Value $message -Encoding UTF8
    Write-Error $message
    exit 1
}
