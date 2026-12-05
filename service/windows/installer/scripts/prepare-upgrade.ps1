param([Parameter(Mandatory = $true)][string]$InstallDir)

$ErrorActionPreference = 'Stop'
$logo = Join-Path $InstallDir 'SparkOrange.png'
if (-not (Test-Path -LiteralPath $logo -PathType Leaf)) { exit 0 }

function Test-LogoUnlocked {
    try {
        $file = [IO.File]::Open($logo, [IO.FileMode]::Open, [IO.FileAccess]::ReadWrite, [IO.FileShare]::None)
        $file.Dispose()
        return $true
    } catch [IO.IOException] {
        return $false
    }
}

if (Test-LogoUnlocked) { exit 0 }

# Older tray and management windows use Image.FromFile and hold the PNG open.
# Stop only those PowerShell processes running scripts from this installation.
$scripts = @('RouterTray.ps1', 'RouterManagement.ps1') | ForEach-Object {
    [regex]::Escape((Join-Path $InstallDir $_))
}
$processes = Get-CimInstance Win32_Process -Filter "Name = 'powershell.exe' OR Name = 'pwsh.exe'"
foreach ($process in $processes) {
    $command = [string]$process.CommandLine
    if (-not ($scripts | Where-Object { $command -match ('(?i)(?:^|\s)-File\s+"?' + $_ + '"?(?:\s|$)') })) { continue }
    Stop-Process -Id $process.ProcessId -Force -ErrorAction Stop
    $deadline = (Get-Date).AddSeconds(10)
    while (Get-Process -Id $process.ProcessId -ErrorAction SilentlyContinue) {
        if ((Get-Date) -ge $deadline) { throw "SPARK Router window process $($process.ProcessId) did not stop." }
        Start-Sleep -Milliseconds 100
    }
}

if (-not (Test-LogoUnlocked)) {
    throw 'SparkOrange.png is still in use after closing the SPARK Router windows.'
}
