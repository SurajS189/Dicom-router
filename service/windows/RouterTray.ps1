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
$open = $menu.Items.Add('Open SPARK Router')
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
$script:configuredRIS = @()

function New-WindowCard([string]$Title) {
    $card = New-Object Windows.Forms.TableLayoutPanel
    $card.ColumnCount = 1
    $card.RowCount = 3
    $card.Dock = 'Fill'
    $card.Margin = New-Object Windows.Forms.Padding(6)
    $card.Padding = New-Object Windows.Forms.Padding(16, 10, 16, 10)
    $card.BackColor = [Drawing.ColorTranslator]::FromHtml('#232748')
    [void]$card.RowStyles.Add((New-Object Windows.Forms.RowStyle('Absolute', 26)))
    [void]$card.RowStyles.Add((New-Object Windows.Forms.RowStyle('Percent', 100)))
    [void]$card.RowStyles.Add((New-Object Windows.Forms.RowStyle('AutoSize')))
    $card.Add_SizeChanged({
        param($sender, $eventArgs)
        $diameter = [Math]::Min(48, [Math]::Min($sender.Width, $sender.Height))
        if ($diameter -le 0) { return }
        $right = $sender.Width - $diameter
        $bottom = $sender.Height - $diameter
        $shape = New-Object Drawing.Drawing2D.GraphicsPath
        try {
            $shape.AddArc(0, 0, $diameter, $diameter, 180, 90)
            $shape.AddArc($right, 0, $diameter, $diameter, 270, 90)
            $shape.AddArc($right, $bottom, $diameter, $diameter, 0, 90)
            $shape.AddArc(0, $bottom, $diameter, $diameter, 90, 90)
            $shape.CloseFigure()
            $oldRegion = $sender.Region
            $sender.Region = New-Object Drawing.Region($shape)
            if ($oldRegion) { $oldRegion.Dispose() }
        } finally {
            $shape.Dispose()
        }
    })
    $heading = New-Object Windows.Forms.Label
    $heading.Text = $Title
    $heading.TextAlign = 'MiddleLeft'
    $heading.Dock = 'Fill'
    $heading.ForeColor = [Drawing.ColorTranslator]::FromHtml('#82D9F8')
    $heading.Font = New-Object Drawing.Font('Segoe UI', 10, [Drawing.FontStyle]::Bold)
    $card.Controls.Add($heading, 0, 0)
    return $card
}

function Add-WindowActions($Card, [int]$Count) {
    $actions = New-Object Windows.Forms.TableLayoutPanel
    $actions.ColumnCount = $Count
    $actions.RowCount = 1
    $actions.Tag = $Count
    $actions.Dock = 'Top'
    $actions.Height = 34
    if ($Count -eq 1) {
        $actions.ColumnCount = 3
        $widths = @(20, 60, 20)
    } else {
        $widths = @(1..$Count | ForEach-Object { 100 / $Count })
    }
    foreach ($width in $widths) {
        [void]$actions.ColumnStyles.Add((New-Object Windows.Forms.ColumnStyle('Percent', $width)))
    }
    $Card.Controls.Add($actions, 0, 1)
    return $actions
}

function Add-WindowButton($Actions, [string]$Title) {
    $button = New-Object Windows.Forms.Button
    $button.Text = $Title
    $button.Dock = 'Fill'
    $button.FlatStyle = 'Flat'
    $button.FlatAppearance.BorderColor = [Drawing.ColorTranslator]::FromHtml('#505B84')
    $button.BackColor = [Drawing.ColorTranslator]::FromHtml('#303759')
    $button.ForeColor = [Drawing.Color]::White
    $button.Margin = New-Object Windows.Forms.Padding(4, 2, 4, 2)
    $column = if ($Actions.Tag -eq 1) { 1 } else { $Actions.Controls.Count }
    $Actions.Controls.Add($button, $column, 0)
    return $button
}

function Show-Controls {
    if (-not $script:window) {
        $form = New-Object Windows.Forms.Form
        $form.Text = 'SPARK Router'
        $form.StartPosition = 'CenterScreen'
        $form.FormBorderStyle = 'FixedSingle'
        $form.MaximizeBox = $false
        $form.ClientSize = New-Object Drawing.Size(748, 520)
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
        $name.Text = 'SPARK Router'
        $name.AutoSize = $true
        $name.Font = New-Object Drawing.Font('Segoe UI', 16, [Drawing.FontStyle]::Bold)
        $brand.Controls.Add($name)
        $header = New-Object Windows.Forms.Panel
        $header.Size = New-Object Drawing.Size(706, 52)
        $brand.Location = New-Object Drawing.Point(0, 0)
        $header.Controls.Add($brand)
        $script:identityLabel = New-Object Windows.Forms.Label
        $script:identityLabel.Location = New-Object Drawing.Point(410, 0)
        $script:identityLabel.Size = New-Object Drawing.Size(296, 52)
        $script:identityLabel.TextAlign = 'TopRight'
        $script:identityLabel.AutoEllipsis = $true
        $script:identityLabel.Text = "Router: Unavailable`r`nSite: Unavailable`r`nOrganization: Unavailable"
        $header.Controls.Add($script:identityLabel)
        $script:identityLabel.BringToFront()
        $panel.Controls.Add($header)
        $label = New-Object Windows.Forms.Label
        $label.AutoSize = $true
        $panel.Controls.Add($label)
        $script:statusLabel = $label
        $script:updateLabel = New-Object Windows.Forms.Label
        $script:updateLabel.AutoSize = $true
        $cards = New-Object Windows.Forms.TableLayoutPanel
        $cards.Size = New-Object Drawing.Size(706, 398)
        $cards.ColumnCount = 2
        $cards.RowCount = 3
        [void]$cards.ColumnStyles.Add((New-Object Windows.Forms.ColumnStyle('Percent', 50)))
        [void]$cards.ColumnStyles.Add((New-Object Windows.Forms.ColumnStyle('Percent', 50)))
        foreach ($height in @(94, 194, 110)) {
            [void]$cards.RowStyles.Add((New-Object Windows.Forms.RowStyle('Absolute', $height)))
        }
        $panel.Controls.Add($cards)

        $service = New-WindowCard 'Service'
        $cards.Controls.Add($service, 0, 0)
        $serviceActions = Add-WindowActions $service 3
        foreach ($entry in @(@('Start', $start), @('Stop...', $stop), @('Restart...', $restart))) {
            $button = Add-WindowButton $serviceActions $entry[0]
            $button.Tag = $entry[1]
            $button.Add_Click({ param($sender, $eventArgs) $sender.Tag.PerformClick() })
            $script:windowButtons += $button
        }

        $config = New-WindowCard 'Configuration'
        $cards.Controls.Add($config, 1, 0)
        $configActions = Add-WindowActions $config 2
        $change = Add-WindowButton $configActions 'Change Config...'
        $change.Tag = $replace
        $change.Add_Click({ $replace.PerformClick() })
        $script:windowButtons += $change
        $modalities = Add-WindowButton $configActions 'Manage Modalities...'
        $modalities.Add_Click({ Open-Management 'modalities' })

        $connections = New-WindowCard 'Connection Status'
        $cards.Controls.Add($connections, 0, 1)
        $cards.SetColumnSpan($connections, 2)
        $script:connectivityCaption = New-Object Windows.Forms.Label
        $script:connectivityCaption.AutoSize = $true
        $script:connectivityCaption.ForeColor = [Drawing.ColorTranslator]::FromHtml('#BEC3DC')
        $connections.Controls.Add($script:connectivityCaption, 0, 2)
        $grid = New-Object Windows.Forms.DataGridView
        $grid.Dock = 'Fill'
        $grid.ReadOnly = $true
        $grid.AllowUserToAddRows = $false
        $grid.RowHeadersVisible = $false
        $grid.ColumnHeadersVisible = $false
        $grid.CellBorderStyle = 'SingleHorizontal'
        $grid.BorderStyle = 'None'
        $grid.GridColor = [Drawing.ColorTranslator]::FromHtml('#3A4269')
        $grid.BackgroundColor = $connections.BackColor
        $grid.DefaultCellStyle.BackColor = $connections.BackColor
        $grid.DefaultCellStyle.ForeColor = [Drawing.Color]::White
        $grid.DefaultCellStyle.SelectionBackColor = $connections.BackColor
        foreach ($column in @('Light', 'Endpoint', 'Status')) {
            [void]$grid.Columns.Add($column, $column)
            $grid.Columns[$column].SortMode = 'NotSortable'
        }
        $grid.Columns[0].Width = 28
        $grid.Columns[1].AutoSizeMode = 'Fill'
        $grid.Columns[2].Width = 145
        $grid.Columns[2].DefaultCellStyle.Alignment = 'MiddleRight'
        $script:connectivityGrid = $grid
        $connections.Controls.Add($grid, 0, 1)
        Show-ConnectivityRows $null

        $update = New-WindowCard 'Updates'
        $cards.Controls.Add($update, 0, 2)
        $updateActions = Add-WindowActions $update 1
        $updates = Add-WindowButton $updateActions 'Check for Updates...'
        $updates.Add_Click({ Open-Management 'updates' })
        $update.Controls.Add($script:updateLabel, 0, 2)

        $support = New-WindowCard 'Contact Support'
        $cards.Controls.Add($support, 1, 2)
        $supportActions = Add-WindowActions $support 2
        $send = Add-WindowButton $supportActions 'Send Latest Log...'
        $send.Add_Click({
            $answer = [Windows.Forms.MessageBox]::Show(
                'Email the latest original router log to tech_support@innovxcare.ai?',
                'Send Router Log?', 'YesNo', 'Question', 'Button2'
            )
            if ($answer -eq [Windows.Forms.DialogResult]::Yes) { Invoke-RouterMaintenance 'support-send' '' }
        })
        $choose = Add-WindowButton $supportActions 'Choose Logs...'
        $choose.Add_Click({ Open-Management 'support-logs' })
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
        $identity = $Snapshot.identity
        $routerName = if ($identity.routerName) { $identity.routerName } else { 'Unavailable' }
        $siteName = if ($identity.siteName) { $identity.siteName } else { 'Unavailable' }
        $orgName = if ($identity.orgName) { $identity.orgName } else { 'Unavailable' }
        $script:identityLabel.Text = "Router: $routerName`r`nSite: $siteName`r`nOrganization: $orgName"
        $script:configuredRIS = @($Snapshot.configuredRIS | Where-Object { $_ })
        $script:lastModalities = @($Snapshot.modalities)
        $rows = @($Snapshot.cloud) + $script:lastModalities
    } else {
        $rows = @(@{ name = 'Cloud (SPARK API)'; detail = 'Waiting for the router' })
        $rows += @($script:lastModalities | ForEach-Object { @{ name = $_.name; detail = 'Waiting for the router' } })
    }
    foreach ($entry in $rows) {
        $name = if ($entry.name) { $entry.name } else { 'Cloud (SPARK API)' }
        $state = 'Not checked'
        $color = [Drawing.Color]::LightGray
        if ($entry.connected -eq $true) {
            $state = 'Connected'
            $color = [Drawing.Color]::LightGreen
        } elseif ($entry.connected -eq $false) {
            $state = 'Connection failed'
            $color = [Drawing.Color]::LightSalmon
        }
        if ($entry.connected -eq $true -and -not $entry.name) { $state = 'Authenticated' }
        $index = $grid.Rows.Add([string][char]0x25CF, $name, $state)
        $grid.Rows[$index].Cells[0].Style.ForeColor = $color
        $grid.Rows[$index].Cells[2].Style.ForeColor = $color
        foreach ($cell in $grid.Rows[$index].Cells) { $cell.ToolTipText = $entry.detail }
    }
    if ($script:configuredRIS.Count) {
        [void]$grid.Rows.Add('', ('3P RIS - ' + ($script:configuredRIS -join ', ')), '')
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
        $script:connectivityCaption.Text = 'Checking SPARK API and modalities...'
        $script:connectivityClient = New-Object System.Net.WebClient
        $script:connectivityClient.Proxy = $null
        $script:connectivityClient.Encoding = [Text.Encoding]::UTF8
        $script:connectivityClient.Headers['X-Spark-Router-UI'] = '1'
        # The WinForms timer collects the result so slow checks do not block the window.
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
                $notice = "Update available: SPARK Router $($update.available)"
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
        [void][Windows.Forms.MessageBox]::Show('Router management requires administrator approval.', 'SPARK Router')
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
        [void][Windows.Forms.MessageBox]::Show((`$output -join [Environment]::NewLine), 'SPARK Router')
    } else {
        [void][Windows.Forms.MessageBox]::Show('Router maintenance complete.', 'SPARK Router')
    }
} else {
    [void][Windows.Forms.MessageBox]::Show((`$output -join [Environment]::NewLine), 'SPARK Router maintenance failed')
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
        [void][Windows.Forms.MessageBox]::Show('Router maintenance requires administrator approval.', 'SPARK Router')
    }
}

$start.Add_Click({ Invoke-RouterMaintenance 'start' '' })
$stop.Add_Click({
    $answer = [Windows.Forms.MessageBox]::Show(
        'The router will stay offline until you start it or this computer reboots.',
        'Stop SPARK Router?',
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
        $picker.Title = 'Select the SPARK Router configuration file'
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
$tray.Text = 'SPARK Router'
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
