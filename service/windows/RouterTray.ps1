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
$start = $menu.Items.Add('Start Router')
$stop = $menu.Items.Add('Stop Router...')
$restart = $menu.Items.Add('Restart Router...')
$replace = $menu.Items.Add('Replace Configuration...')
$quit = $menu.Items.Add('Quit Tray')

function Update-Status {
    $service = Get-Service -Name IXCRouter -ErrorAction SilentlyContinue
    $checker = Get-Service -Name IXCRouterHealth -ErrorAction SilentlyContinue
    $routerState = $service.Status
    $checkerState = $checker.Status
    $status.Text = if ($service) { "Router service $routerState" } else { 'Router service unavailable' }
    $ready = $routerState -in @('Running', 'Stopped') -and $checkerState -in @('Running', 'Stopped')
    $start.Enabled = $ready -and ($routerState -eq 'Stopped' -or $checkerState -eq 'Stopped')
    $stop.Enabled = $ready -and ($routerState -eq 'Running' -or $checkerState -eq 'Running')
    # Stay available while the router is stopped so a bad configuration can be replaced.
    $restart.Enabled = $ready
    $replace.Enabled = $ready
}

function Invoke-RouterMaintenance([string]$Action, [string]$ConfigPath) {
    # Encode the script for the elevated PowerShell; quote the file path as a literal.
    $quotedHelper = "'" + $helper.Replace("'", "''") + "'"
    $quotedPath = "'" + $ConfigPath.Replace("'", "''") + "'"
    if ($Action -notin @('start', 'stop', 'restart', 'replace')) { return }
    $arguments = if ($Action -eq 'replace') { "replace $quotedPath" } else { $Action }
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
        $start.Enabled = $false
        $stop.Enabled = $false
        $restart.Enabled = $false
        $replace.Enabled = $false
        $status.Text = 'Router maintenance in progress...'
    } catch {
        [void][Windows.Forms.MessageBox]::Show('Router maintenance requires administrator approval.', 'Spark Router')
    }
}

$start.Add_Click({ Invoke-RouterMaintenance 'start' '' })
$stop.Add_Click({
    $answer = [Windows.Forms.MessageBox]::Show(
        'The router will stay offline until you start it or this computer reboots.',
        'Stop Spark Router?',
        [Windows.Forms.MessageBoxButtons]::YesNo,
        [Windows.Forms.MessageBoxIcon]::Warning,
        [Windows.Forms.MessageBoxDefaultButton]::Button2
    )
    if ($answer -eq [Windows.Forms.DialogResult]::Yes) {
        Invoke-RouterMaintenance 'stop' ''
    }
})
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
