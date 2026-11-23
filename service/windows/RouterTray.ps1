param([switch]$AtLogin)

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$reopen = New-Object Threading.EventWaitHandle($false, [Threading.EventResetMode]::AutoReset, 'Local\InnovXcare.SparkRouterOpen')
$mutex = New-Object Threading.Mutex($false, 'Local\InnovXcare.SparkRouterTray')
if (-not $mutex.WaitOne(0)) {
    if (-not $AtLogin) { [void]$reopen.Set() }
    $reopen.Dispose()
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
$open = $menu.Items.Add('Open Spark Router')
$quit = $menu.Items.Add('Quit Tray')
$script:window = $null
$script:windowButtons = @()
$script:statusLabel = $null
$script:updateLabel = $null
$versionPath = Join-Path $PSScriptRoot 'version.txt'
$initialVersion = Get-Content -LiteralPath $versionPath -Raw -ErrorAction SilentlyContinue
$script:relaunch = $false
$script:connectivityClient = $null
$script:nextConnectivityCheck = [DateTime]::MinValue
$script:lastModalities = @()

function Add-WindowSection($Panel, [string]$Title) {
    $chip = New-Object Windows.Forms.Label
    $chip.Text = $Title
    $chip.TextAlign = 'MiddleCenter'
    $chip.ForeColor = [Drawing.ColorTranslator]::FromHtml('#7DD4F7')
    $chip.BackColor = [Drawing.ColorTranslator]::FromHtml('#293B5C')
    $chip.Font = New-Object Drawing.Font('Segoe UI', 9, [Drawing.FontStyle]::Bold)
    $chip.Margin = New-Object Windows.Forms.Padding(3, 8, 3, 4)
    $chip.Add_SizeChanged({
        param($sender, $eventArgs)
        $diameter = [Math]::Min($sender.Width, $sender.Height)
        if ($diameter -le 0) { return }
        $shape = New-Object Drawing.Drawing2D.GraphicsPath
        try {
            $shape.AddArc(0, 0, $diameter, $diameter, 90, 180)
            $shape.AddArc(($sender.Width - $diameter), 0, $diameter, $diameter, 270, 180)
            $shape.CloseFigure()
            $oldRegion = $sender.Region
            $sender.Region = New-Object Drawing.Region($shape)
            if ($oldRegion) { $oldRegion.Dispose() }
        } finally {
            $shape.Dispose()
        }
    })
    $textSize = [Windows.Forms.TextRenderer]::MeasureText($Title, $chip.Font)
    $chip.Size = New-Object Drawing.Size(($textSize.Width + 20), ($textSize.Height + 8))
    $Panel.Controls.Add($chip)
    $actions = New-Object Windows.Forms.FlowLayoutPanel
    $actions.AutoSize = $true
    $actions.MaximumSize = New-Object Drawing.Size(465, 0)
    $actions.WrapContents = $true
    $Panel.Controls.Add($actions)
    return $actions
}

function Add-WindowButton($Actions, [string]$Title) {
    $button = New-Object Windows.Forms.Button
    $button.Text = $Title
    $button.AutoSize = $true
    $button.Height = 30
    $button.FlatStyle = 'Flat'
    $button.BackColor = [Drawing.ColorTranslator]::FromHtml('#292C48')
    $button.ForeColor = [Drawing.Color]::White
    $Actions.Controls.Add($button)
    return $button
}

function Show-Controls {
    if (-not $script:window) {
        $form = New-Object Windows.Forms.Form
        $form.Text = 'Spark Router'
        $form.StartPosition = 'CenterScreen'
        $form.ClientSize = New-Object Drawing.Size(640, 715)
        $panel = New-Object Windows.Forms.FlowLayoutPanel
        $navy = [Drawing.ColorTranslator]::FromHtml('#191A36')
        $form.BackColor = $navy
        $form.ForeColor = [Drawing.Color]::White
        $panel.BackColor = $navy
        $panel.ForeColor = [Drawing.Color]::White
        $panel.AutoScroll = $true
        $panel.Dock = 'Fill'
        $panel.FlowDirection = 'TopDown'
        $panel.WrapContents = $false
        $panel.Padding = New-Object Windows.Forms.Padding(18)
        $brand = New-Object Windows.Forms.FlowLayoutPanel
        $brand.Size = New-Object Drawing.Size(460, 44)
        $imagePath = Join-Path $PSScriptRoot 'SparkOrange.png'
        if (Test-Path -LiteralPath $imagePath) {
            $mark = New-Object Windows.Forms.PictureBox
            $mark.Size = New-Object Drawing.Size(36, 36)
            $mark.SizeMode = 'Zoom'
            $mark.ImageLocation = $imagePath
            $brand.Controls.Add($mark)
        }
        $name = New-Object Windows.Forms.Label
        $name.Text = 'Spark Router'
        $name.AutoSize = $true
        $name.Font = New-Object Drawing.Font('Segoe UI', 16, [Drawing.FontStyle]::Bold)
        $brand.Controls.Add($name)
        $panel.Controls.Add($brand)
        $label = New-Object Windows.Forms.Label
        $label.AutoSize = $true
        $panel.Controls.Add($label)
        $script:statusLabel = $label
        $script:updateLabel = New-Object Windows.Forms.Label
        $script:updateLabel.AutoSize = $true
        $serviceActions = Add-WindowSection $panel 'Service'
        foreach ($entry in @(@('Start', $start), @('Stop...', $stop), @('Restart...', $restart))) {
            $button = Add-WindowButton $serviceActions $entry[0]
            $button.Tag = $entry[1]
            $button.Add_Click({ param($sender, $eventArgs) $sender.Tag.PerformClick() })
            $script:windowButtons += $button
        }

        $config = Add-WindowSection $panel 'Configuration'
        $change = Add-WindowButton $config 'Change Config...'
        $change.Tag = $replace
        $script:windowButtons += $change
        $configMenu = New-Object Windows.Forms.ContextMenuStrip
        $configMenu.Items.Add('Replace Configuration File...').Add_Click({ $replace.PerformClick() })
        $configMenu.Items.Add('Manage Modalities...').Add_Click({ Open-Management 'modalities' })
        $change.ContextMenuStrip = $configMenu
        $change.Add_Click({ param($sender, $eventArgs)
            $sender.ContextMenuStrip.Show($sender, (New-Object Drawing.Point(0, $sender.Height)))
        })

        [void](Add-WindowSection $panel 'Connection Status')
        $script:connectivityCaption = New-Object Windows.Forms.Label
        $script:connectivityCaption.AutoSize = $true
        $panel.Controls.Add($script:connectivityCaption)
        $grid = New-Object Windows.Forms.DataGridView
        $grid.Size = New-Object Drawing.Size(590, 178)
        $grid.ReadOnly = $true
        $grid.AllowUserToAddRows = $false
        $grid.RowHeadersVisible = $false
        $grid.BackgroundColor = $navy
        $grid.DefaultCellStyle.BackColor = [Drawing.ColorTranslator]::FromHtml('#292C48')
        $grid.DefaultCellStyle.ForeColor = [Drawing.Color]::White
        foreach ($column in @('Light', 'Endpoint', 'Status', 'Details')) {
            [void]$grid.Columns.Add($column, $column)
            $grid.Columns[$column].SortMode = 'NotSortable'
        }
        $grid.Columns[0].Width = 48
        $grid.Columns[1].Width = 135
        $grid.Columns[2].Width = 115
        $grid.Columns[3].AutoSizeMode = 'Fill'
        $script:connectivityGrid = $grid
        $panel.Controls.Add($grid)
        Show-ConnectivityRows $null
        $updateActions = Add-WindowSection $panel 'Updates'
        $updates = Add-WindowButton $updateActions 'Check for Updates...'
        $updates.Add_Click({ Open-Management 'updates' })
        $panel.Controls.Add($script:updateLabel)

        $support = Add-WindowSection $panel 'Contact Support'
        $send = Add-WindowButton $support 'Send Logs...'
        $supportMenu = New-Object Windows.Forms.ContextMenuStrip
        $supportMenu.Items.Add('Send Latest Log...').Add_Click({
            $answer = [Windows.Forms.MessageBox]::Show(
                'Email the latest original router log to tech_support@innovxcare.ai?',
                'Send Router Log?', 'YesNo', 'Question', 'Button2'
            )
            if ($answer -eq [Windows.Forms.DialogResult]::Yes) { Invoke-RouterMaintenance 'support-send' '' }
        })
        $supportMenu.Items.Add('Choose Logs...').Add_Click({ Open-Management 'support-logs' })
        $send.ContextMenuStrip = $supportMenu
        $send.Add_Click({ param($sender, $eventArgs)
            $sender.ContextMenuStrip.Show($sender, (New-Object Drawing.Point(0, $sender.Height)))
        })
        $form.Controls.Add($panel)
        $form.Add_FormClosing({ param($sender, $eventArgs)
            if ($eventArgs.CloseReason -eq [Windows.Forms.CloseReason]::UserClosing) {
                $eventArgs.Cancel = $true
                $sender.Hide()
            }
        })
        $script:window = $form
    }
    Update-Window
    $script:window.Show()
    $script:window.Activate()
    Start-ConnectivityCheck
}

function Show-ConnectivityRows($Snapshot) {
    $grid = $script:connectivityGrid
    $scroll = $grid.FirstDisplayedScrollingRowIndex
    $grid.Rows.Clear()
    if ($Snapshot) {
        $script:lastModalities = @($Snapshot.modalities)
        $rows = @($Snapshot.cloud) + $script:lastModalities
    } else {
        $rows = @(@{ name = 'Cloud (Spark API)'; detail = 'Waiting for the router' })
        $rows += @($script:lastModalities | ForEach-Object { @{ name = $_.name; detail = 'Waiting for the router' } })
    }
    foreach ($entry in $rows) {
        $name = if ($entry.name) { $entry.name } else { 'Cloud (Spark API)' }
        $state = 'Not checked'
        $color = [Drawing.Color]::LightGray
        if ($entry.connected -eq $true) {
            $state = 'Connected'
            $color = [Drawing.Color]::LightGreen
        } elseif ($entry.connected -eq $false) {
            $state = 'Connection failed'
            $color = [Drawing.Color]::LightSalmon
        }
        $index = $grid.Rows.Add([string][char]0x25CF, $name, $state, $entry.detail)
        $grid.Rows[$index].Cells[0].Style.ForeColor = $color
    }
    $grid.ClearSelection()
    if ($scroll -ge 0 -and $scroll -lt $grid.Rows.Count) { $grid.FirstDisplayedScrollingRowIndex = $scroll }
}

function Set-ConnectivityUnavailable {
    $script:nextConnectivityCheck = [DateTime]::UtcNow.AddSeconds(10)
    $script:connectivityCaption.Text = 'Connectivity monitor unavailable'
    Show-ConnectivityRows $null
}

function Start-ConnectivityCheck {
    if ($script:connectivityClient) { return }
    $marker = Join-Path $PSScriptRoot 'update-status\connectivity-port.txt'
    $port = 0
    try {
        $savedPort = (Get-Content -LiteralPath $marker -Raw -ErrorAction Stop).Trim()
        if (-not [int]::TryParse($savedPort, [ref]$port) -or $port -lt 1 -or $port -gt 65535) {
            Set-ConnectivityUnavailable
            return
        }
        $script:connectivityCaption.Text = 'Checking Spark API and modalities...'
        $script:connectivityClient = New-Object System.Net.WebClient
        $script:connectivityClient.Proxy = $null
        $script:connectivityClient.Encoding = [Text.Encoding]::UTF8
        $script:connectivityClient.Headers['X-Spark-Router-UI'] = '1'
        $script:connectivityTask = $script:connectivityClient.DownloadStringTaskAsync("http://127.0.0.1:${port}/connectivity")
        $script:connectivityDeadline = [DateTime]::UtcNow.AddSeconds(42)
    } catch {
        if ($script:connectivityClient) { $script:connectivityClient.Dispose() }
        $script:connectivityClient = $null
        Set-ConnectivityUnavailable
    }
}

function Update-Connectivity {
    if ($script:connectivityClient) {
        if (-not $script:connectivityTask.IsCompleted -and [DateTime]::UtcNow -lt $script:connectivityDeadline) { return }
        try {
            if ($script:connectivityTask.Status -ne 'RanToCompletion') { Set-ConnectivityUnavailable; return }
            $snapshot = ConvertFrom-Json -InputObject $script:connectivityTask.Result -ErrorAction Stop
            Show-ConnectivityRows $snapshot
            $time = [DateTimeOffset]::Parse($snapshot.checkedAt).ToLocalTime().ToString('T')
            $script:connectivityCaption.Text = "Checked $time | $(@($snapshot.modalities).Count) configured modalities"
            $script:nextConnectivityCheck = [DateTime]::UtcNow.AddSeconds(60)
        } catch {
            Set-ConnectivityUnavailable
        } finally {
            $script:connectivityClient.CancelAsync()
            $script:connectivityClient.Dispose()
            $script:connectivityClient = $null
        }
    } elseif ($script:window -and $script:window.Visible -and [DateTime]::UtcNow -ge $script:nextConnectivityCheck) {
        Start-ConnectivityCheck
    }
}

function Update-Window {
    if ($script:statusLabel) {
        $script:statusLabel.Text = $status.Text
        $script:statusLabel.ForeColor = if ($status.Text -eq 'Router service running') { [Drawing.Color]::LightGreen } else { [Drawing.Color]::White }
    }
    if ($script:updateLabel) {
        $notice = ''
        try {
            $statusFile = Join-Path $PSScriptRoot 'update-status\startup.json'
            $update = Get-Content -LiteralPath $statusFile -Raw -ErrorAction Stop | ConvertFrom-Json -ErrorAction Stop
            $current = if ($initialVersion) { $initialVersion.Trim() } else { '1.0.0' }
            $age = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() - $update.checkedAt
            if ($age -ge 0 -and $age -lt 86400000 -and $update.current -eq $current -and $update.available -match '^[0-9]+\.[0-9]+\.[0-9]+$') {
                $notice = "Update available: Spark Router $($update.available)"
            }
        } catch {
            # No startup check result is a normal state.
        }
        $script:updateLabel.Text = $notice
        $script:updateLabel.Visible = $notice -ne ''
    }
    foreach ($button in $script:windowButtons) { $button.Enabled = $button.Tag.Enabled }
}

function Open-Management([string]$Mode) {
    $file = Join-Path $PSScriptRoot 'RouterManagement.ps1'
    try {
        Start-Process -FilePath "$PSHOME\powershell.exe" -Verb RunAs -ArgumentList @(
            '-NoProfile', '-STA', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'RemoteSigned',
            '-File', ('"' + $file + '"'), '-Mode', $Mode
        ) -ErrorAction Stop
    } catch {
        [void][Windows.Forms.MessageBox]::Show('Router management requires administrator approval.', 'Spark Router')
    }
}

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
    if ($script:maintenance -and -not $script:maintenance.HasExited) { return }
    if ($script:maintenance) {
        $script:maintenance.Dispose()
        $script:maintenance = $null
    }
    # Encode the script for the elevated PowerShell; quote the file path as a literal.
    $quotedHelper = "'" + $helper.Replace("'", "''") + "'"
    $quotedPath = "'" + $ConfigPath.Replace("'", "''") + "'"
    if ($Action -notin @('start', 'stop', 'restart', 'replace', 'support-send')) { return }
    $arguments = if ($Action -eq 'replace') { "replace $quotedPath" } else { $Action }
    $command = @"
Add-Type -AssemblyName System.Windows.Forms
`$output = & $quotedHelper $arguments 2>&1
if (`$LASTEXITCODE -eq 0) {
    if ('$Action' -eq 'support-send') {
        [void][Windows.Forms.MessageBox]::Show((`$output -join [Environment]::NewLine), 'Spark Router')
    } else {
        [void][Windows.Forms.MessageBox]::Show('Router maintenance complete.', 'Spark Router')
    }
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
        Update-Window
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
$open.Add_Click({ Show-Controls })
$quit.Add_Click({ [Windows.Forms.Application]::Exit() })

$timer = New-Object Windows.Forms.Timer
$timer.Interval = 3000
$timer.Add_Tick({
    # The installer replaces this script on disk. Reload it when the installed version changes.
    $version = Get-Content -LiteralPath $versionPath -Raw -ErrorAction SilentlyContinue
    if ($version -and $version -ne $initialVersion) {
        $script:relaunch = $true
        [Windows.Forms.Application]::Exit()
        return
    }
    if ($reopen.WaitOne(0)) { Show-Controls }
    Update-Connectivity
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
if (-not $AtLogin) { Show-Controls }
$timer.Start()
try {
    [Windows.Forms.Application]::Run()
} finally {
    $timer.Dispose()
    if ($script:connectivityClient) {
        $script:connectivityClient.CancelAsync()
        $script:connectivityClient.Dispose()
    }
    $tray.Dispose()
    $menu.Dispose()
    $mutex.ReleaseMutex()
    $mutex.Dispose()
    $reopen.Dispose()
    if ($script:window) { $script:window.Dispose() }
}

if ($script:relaunch) {
    Start-Process -FilePath "$PSHOME\powershell.exe" -ArgumentList @(
        '-NoProfile', '-STA', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'RemoteSigned',
        '-File', ('"' + $PSCommandPath + '"'), '-AtLogin'
    )
}
