param([Parameter(Mandatory = $true)][string]$InstallDir)

$ErrorActionPreference = 'Stop'
$launcher = Join-Path $InstallDir 'SparkRouterTray.exe'
if (-not (Test-Path -LiteralPath $launcher -PathType Leaf)) { exit 1 }

# Ask the interactive desktop's Explorer to launch the tray under the signed-in user.
# Launching directly here would inherit the elevated installer's token.
try {
    $shell = New-Object -ComObject Shell.Application
    $windows = $shell.Windows()
    [object]$location = $null
    [object]$root = $null
    [int]$handle = 0
    $desktop = $windows.FindWindowSW([ref]$location, [ref]$root, 8, [ref]$handle, 1)
    if (-not $desktop) { exit 1 }
    [void]$desktop.Document.Application.ShellExecute($launcher, '', $InstallDir, 'open', 1)
} catch {
    # The common Startup shortcut can still launch the tray at the next sign-in.
    exit 1
}
