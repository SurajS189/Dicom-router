Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$mutex = New-Object Threading.Mutex($false, 'Local\InnovXcare.SparkRouterTray')
if (-not $mutex.WaitOne(0)) {
    $mutex.Dispose()
    exit
}

$helper = Join-Path $PSScriptRoot 'ixc-router-control-win-x64.exe'
$menu = New-Object Windows.Forms.ContextMenuStrip
$status = $menu.Items.Add('Checking router status...')
$status.Enabled = $false
[void]$menu.Items.Add((New-Object Windows.Forms.ToolStripSeparator))
$restart = $menu.Items.Add('Restart Router...')
$replace = $menu.Items.Add('Replace Configuration...')
$quit = $menu.Items.Add('Quit Tray')

function Update-Status {
    $service = Get-Service -Name IXCRouter -ErrorAction SilentlyContinue
    $status.Text = if ($service) { "Router service $($service.Status)" } else { 'Router service unavailable' }
}

function Invoke-RouterMaintenance([string]$Action, [string]$ConfigPath) {
    # Encode the script for the elevated PowerShell; quote the file path as a literal.
    $quotedHelper = "'" + $helper.Replace("'", "''") + "'"
    $quotedPath = "'" + $ConfigPath.Replace("'", "''") + "'"
    $arguments = if ($Action -eq 'replace') { "replace $quotedPath" } else { 'restart' }
    $command = @"
Add-Type -AssemblyName System.Windows.Forms
`$output = & $quotedHelper $arguments 2>&1
if (`$LASTEXITCODE -eq 0) {
    [void][Windows.Forms.MessageBox]::Show('Router maintenance complete.', 'Spark Router')
} else {
    [void][Windows.Forms.MessageBox]::Show((`$output -join [Environment]::NewLine), 'Spark Router maintenance failed')
}
"@
    $encoded = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($command))
    try {
        $script:maintenance = Start-Process -FilePath "$PSHOME\powershell.exe" -Verb RunAs -PassThru -ArgumentList @(
            '-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-EncodedCommand', $encoded
        ) -ErrorAction Stop
        $restart.Enabled = $false
        $replace.Enabled = $false
        $status.Text = 'Router maintenance in progress...'
    } catch {
        [void][Windows.Forms.MessageBox]::Show('Router maintenance requires administrator approval.', 'Spark Router')
    }
}

$restart.Add_Click({ Invoke-RouterMaintenance 'restart' '' })
$replace.Add_Click({
    $picker = New-Object Windows.Forms.OpenFileDialog
    try {
        $picker.Title = 'Select the Spark Router configuration file'
        $picker.Filter = 'JSON configuration (*.json)|*.json|All files (*.*)|*.*'
        if ($picker.ShowDialog() -eq [Windows.Forms.DialogResult]::OK) {
            Invoke-RouterMaintenance 'replace' $picker.FileName
        }
    } finally {
        $picker.Dispose()
    }
})
$quit.Add_Click({ [Windows.Forms.Application]::Exit() })

$timer = New-Object Windows.Forms.Timer
$timer.Interval = 3000
$timer.Add_Tick({
    if ($script:maintenance -and -not $script:maintenance.HasExited) { return }
    if ($script:maintenance) {
        $script:maintenance.Dispose()
        $script:maintenance = $null
        $restart.Enabled = $true
        $replace.Enabled = $true
    }
    Update-Status
})

$tray = New-Object Windows.Forms.NotifyIcon
$tray.ContextMenuStrip = $menu
$tray.Icon = [Drawing.SystemIcons]::Application
$tray.Text = 'Spark Router'
$tray.Visible = $true
Update-Status
$timer.Start()
try {
    [Windows.Forms.Application]::Run()
} finally {
    $timer.Dispose()
    $tray.Dispose()
    $menu.Dispose()
    $mutex.ReleaseMutex()
    $mutex.Dispose()
}
