param([switch]$AtLogin)

# The tray UI runs inside powershell.exe; give its windows their own taskbar identity.
Add-Type -TypeDefinition @'
using System.Runtime.InteropServices;

public static class SparkTaskbarIdentity {
    [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
    public static extern int SetCurrentProcessExplicitAppUserModelID(string appId);
}
'@
$taskbarResult = [SparkTaskbarIdentity]::SetCurrentProcessExplicitAppUserModelID('InnovXcare.SparkRouter')
if ($taskbarResult -ne 0) {
    [Runtime.InteropServices.Marshal]::ThrowExceptionForHR($taskbarResult)
}

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
. (Join-Path $PSScriptRoot 'RouterTheme.ps1')

$mutex = New-Object Threading.Mutex($false, 'Local\InnovXcare.SparkRouterTray')
if (-not $mutex.WaitOne(0)) {
    $mutex.Dispose()
    exit
}

$launcher = Join-Path $PSScriptRoot 'SparkRouterTray.exe'
$helper = Join-Path $PSScriptRoot 'ixc-router-control-win-x64.exe'
$menu = New-Object Windows.Forms.ContextMenuStrip
$status = $menu.Items.Add('Checking router status...')
$status.Enabled = $false
[void]$menu.Items.Add((New-Object Windows.Forms.ToolStripSeparator))
$start = $menu.Items.Add('Start Router')
$stop = $menu.Items.Add('Stop Router...')
$replace = $menu.Items.Add('Replace Configuration...')
$open = $menu.Items.Add('Open SPARK Router')
$quit = $menu.Items.Add('Quit Tray...')
$script:window = $null
$context = New-Object Windows.Forms.ApplicationContext
$script:windowButtons = @()
$script:statusLabel = $null
$script:updateLabel = $null
$script:updateActionButton = $null
$versionPath = Join-Path $PSScriptRoot 'version.txt'
$initialVersion = Get-Content -LiteralPath $versionPath -Raw -ErrorAction SilentlyContinue
$script:relaunch = $false
$script:connectivityClient = $null
$script:refreshClock = [Diagnostics.Stopwatch]::StartNew()
$script:lastManualRefresh = [hashtable]::new([StringComparer]::Ordinal)
$script:nextConnectivityCheck = [DateTime]::MinValue
$script:lastConnectivityPort = $null
$script:lastRouterInstanceId = $null
$script:routerRunning = $null
$script:lastEndpointIPAddresses = $null
$script:identityRefreshGeneration = 0
$script:connectivityRequestIdentityGeneration = 0
$script:lastModalities = @()
$script:configuredRIS = @()
$script:endpointClient = $null
$script:nextEndpointCheck = [DateTime]::MinValue

function New-WindowCard([string]$Title) {
    $card = New-Object Windows.Forms.TableLayoutPanel
    $card.ColumnCount = 1
    $card.RowCount = 3
    $card.Dock = 'Fill'
    $card.Margin = New-Object Windows.Forms.Padding(6)
    $card.Padding = New-Object Windows.Forms.Padding(16, 10, 16, 10)
    $card.BackColor = $script:RouterTheme.Surface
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
    $heading.ForeColor = $script:RouterTheme.Accent
    $heading.Font = New-Object Drawing.Font('Segoe UI', 10, [Drawing.FontStyle]::Bold)
    $card.Controls.Add($heading, 0, 0)
    return $card
}

function Add-WindowActions($Card, [int]$Count) {
    $actions = New-Object Windows.Forms.TableLayoutPanel
    $actions.ColumnCount = 3
    $actions.RowCount = 1
    $actions.Tag = $Count
    $actions.Dock = 'Top'
    $actions.Height = 34
    $actions.Padding = New-Object Windows.Forms.Padding(4, 0, 4, 0)
    if ($Count -eq 1) {
        foreach ($width in @(20, 60, 20)) {
            [void]$actions.ColumnStyles.Add((New-Object Windows.Forms.ColumnStyle('Percent', $width)))
        }
    } else {
        # Keep the middle column empty so both docked buttons leave a visible gap.
        [void]$actions.ColumnStyles.Add((New-Object Windows.Forms.ColumnStyle('Percent', 50)))
        [void]$actions.ColumnStyles.Add((New-Object Windows.Forms.ColumnStyle('Absolute', 12)))
        [void]$actions.ColumnStyles.Add((New-Object Windows.Forms.ColumnStyle('Percent', 50)))
    }
    $Card.Controls.Add($actions, 0, 1)
    return $actions
}

function Add-WindowButton($Actions, [string]$Title) {
    $button = New-Object Windows.Forms.Button
    $button.Text = $Title
    $button.Dock = 'Fill'
    Set-RouterButtonTheme $button
    $button.Margin = New-Object Windows.Forms.Padding(0, 2, 0, 2)
    $column = if ($Actions.Tag -eq 1) { 1 } else { 2 * $Actions.Controls.Count }
    $Actions.Controls.Add($button, $column, 0)
    return $button
}

function Show-Controls {
    if (-not $script:window) {
        $form = New-Object Windows.Forms.Form
        $form.Text = 'SPARK Router'
        $form.Icon = $tray.Icon
        $form.ShowIcon = $true
        $form.StartPosition = 'CenterScreen'
        $form.FormBorderStyle = 'FixedSingle'
        $form.MaximizeBox = $false
        $form.ClientSize = New-Object Drawing.Size(748, 560)
        $panel = New-Object Windows.Forms.FlowLayoutPanel
        Set-RouterFormTheme $form
        $panel.BackColor = $form.BackColor
        $panel.ForeColor = $form.ForeColor
        $panel.AutoScroll = $true
        $panel.Dock = 'Fill'
        $panel.FlowDirection = 'TopDown'
        $panel.WrapContents = $false
        $panel.Padding = New-Object Windows.Forms.Padding(18)
        $brand = New-Object Windows.Forms.FlowLayoutPanel
        $brand.Size = New-Object Drawing.Size(460, 44)
        $imagePath = Join-Path $PSScriptRoot 'SparkOrange-ui.png'
        if (Test-Path -LiteralPath $imagePath) {
            $mark = New-RouterLogo
            $mark.Size = New-Object Drawing.Size(36, 36)
            $brand.Controls.Add($mark)
        }
        $name = New-Object Windows.Forms.Label
        $name.Text = 'SPARK Router'
        $name.AutoSize = $true
        $name.Font = New-Object Drawing.Font('Segoe UI', 16, [Drawing.FontStyle]::Bold)
        $brand.Controls.Add($name)
        $installedVersion = Get-Content -LiteralPath $versionPath -Raw -ErrorAction SilentlyContinue
        $version = New-Object Windows.Forms.Label
        $version.Text = if ($installedVersion -and $installedVersion.Trim() -match '^[0-9]+\.[0-9]+\.[0-9]+(?:[-+][0-9A-Za-z.-]+)?$') {
            "Version $($installedVersion.Trim())"
        } else {
            'Version unavailable'
        }
        $version.AutoSize = $true
        $version.Margin = New-Object Windows.Forms.Padding(12, 12, 0, 0)
        $version.ForeColor = $script:RouterTheme.Accent
        $brand.Controls.Add($version)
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
        $statusRow = New-Object Windows.Forms.FlowLayoutPanel
        $statusRow.Size = New-Object Drawing.Size(706, 22)
        $statusRow.WrapContents = $false
        $label = New-Object Windows.Forms.Label
        $label.AutoSize = $true
        $statusRow.Controls.Add($label)
        $script:maintenanceProgress = New-Object Windows.Forms.ProgressBar
        $script:maintenanceProgress.Size = New-Object Drawing.Size(78, 12)
        $script:maintenanceProgress.Style = 'Marquee'
        $script:maintenanceProgress.Visible = $false
        $statusRow.Controls.Add($script:maintenanceProgress)
        $panel.Controls.Add($statusRow)
        $script:statusLabel = $label
        $script:endpointLabel = New-Object Windows.Forms.Label
        $script:endpointLabel.Size = New-Object Drawing.Size(706, 34)
        $script:endpointLabel.Text = 'Router IP: Waiting for configuration...'
        $script:endpointLabel.ForeColor = [Drawing.ColorTranslator]::FromHtml('#BEC3DC')
        $script:endpointLabel.AutoEllipsis = $true
        $script:endpointLabel.TextAlign = 'MiddleLeft'
        $script:endpointLabel.Margin = New-Object Windows.Forms.Padding(3, 0, 3, 2)
        $panel.Controls.Add($script:endpointLabel)
        $script:updateLabel = New-Object Windows.Forms.Label
        $script:updateLabel.AutoSize = $true
        $script:updateLabel.Margin = New-Object Windows.Forms.Padding(0, 8, 0, 0)
        $cards = New-Object Windows.Forms.TableLayoutPanel
        $cards.Size = New-Object Drawing.Size(706, 408)
        $cards.ColumnCount = 2
        $cards.RowCount = 3
        [void]$cards.ColumnStyles.Add((New-Object Windows.Forms.ColumnStyle('Percent', 50)))
        [void]$cards.ColumnStyles.Add((New-Object Windows.Forms.ColumnStyle('Percent', 50)))
        foreach ($height in @(94, 194, 120)) {
            [void]$cards.RowStyles.Add((New-Object Windows.Forms.RowStyle('Absolute', $height)))
        }
        $panel.Controls.Add($cards)

        $service = New-WindowCard 'Service'
        $cards.Controls.Add($service, 0, 0)
        $serviceActions = Add-WindowActions $service 2
        foreach ($entry in @(@('Start', $start), @('Stop...', $stop))) {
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
        Set-RouterGridButtonTheme $grid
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
        foreach ($column in @('Light', 'Endpoint', 'Ping', 'PingHelp', 'Status', 'StatusHelp', 'Refresh')) {
            [void]$grid.Columns.Add($column, '')
            $grid.Columns[$column].SortMode = 'NotSortable'
        }
        $grid.Columns['Light'].Width = 28
        $grid.Columns['Endpoint'].AutoSizeMode = 'Fill'
        $grid.Columns['Ping'].Width = 115
        $grid.Columns['PingHelp'].Width = 30
        $grid.Columns['Status'].Width = 135
        $grid.Columns['Status'].DefaultCellStyle.Alignment = 'MiddleRight'
        $grid.Columns['StatusHelp'].Width = 30
        $grid.Columns['Refresh'].Width = 38
        $grid.Add_CellContentClick({
            param($sender, $eventArgs)
            if ($eventArgs.ColumnIndex -lt 0 -or $eventArgs.RowIndex -lt 0) { return }
            $cell = $sender.Rows[$eventArgs.RowIndex].Cells[$eventArgs.ColumnIndex]
            if ($cell -isnot [Windows.Forms.DataGridViewButtonCell]) { return }
            if ($cell.OwningColumn.Name -eq 'Refresh') {
                Start-ConnectivityCheck -TargetName ([string]$cell.Tag) -Single
            } else {
                Show-ConnectionHelp $cell.Tag
            }
        })
        $script:connectivityGrid = $grid
        $connections.Controls.Add($grid, 0, 1)
        Show-ConnectivityRows $null

        $update = New-WindowCard 'Updates'
        $cards.Controls.Add($update, 0, 2)
        $updateActions = Add-WindowActions $update 2
        $updates = Add-WindowButton $updateActions 'Check Now'
        $updates.Add_Click({ Open-Management 'updates' })
        $script:updateActionButton = $updates
        $updateSettings = Add-WindowButton $updateActions 'Update Settings...'
        $updateSettings.Add_Click({ Open-Management 'update-settings' })
        $update.Controls.Add($script:updateLabel, 0, 2)

        $support = New-WindowCard 'Contact Support'
        $cards.Controls.Add($support, 1, 2)
        $supportActions = Add-WindowActions $support 2
        $send = Add-WindowButton $supportActions 'Send Latest Log...'
        $send.Add_Click({
            if (Show-RouterDialog 'Email the latest original router log to tech_support@innovxcare.ai?' 'Send Router Log?' 'Send Log') {
                Invoke-RouterMaintenance 'support-send' ''
            }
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
    if ($script:routerRunning) {
        Request-IdentityRefresh
        Start-EndpointCheck
    } else {
        Set-RouterStoppedDisplay
    }
}

function Show-ConnectivityRows($Snapshot, [switch]$RefreshIdentity) {
    $grid = $script:connectivityGrid
    $offline = -not $Snapshot -and -not $script:routerRunning
    $scroll = $grid.FirstDisplayedScrollingRowIndex
    $grid.Rows.Clear()
    if ($Snapshot) {
        $identity = $Snapshot.identity
        $routerName = if ($identity.routerName) { $identity.routerName } else { 'Unavailable' }
        $siteName = if ($identity.siteName) { $identity.siteName } else { 'Unavailable' }
        $orgName = if ($identity.orgName) { $identity.orgName } else { 'Unavailable' }
        if ($RefreshIdentity) {
            $script:identityLabel.Text = "Router: $routerName`r`nSite: $siteName`r`nOrganization: $orgName"
        }
        $endpoint = $Snapshot.endpoint
        if ($endpoint) {
            $addresses = @($endpoint.ipAddresses | Where-Object { $_ })
            $addressText = if ($addresses.Count) { $addresses -join ', ' } else { 'Unavailable' }
            $script:endpointLabel.Text = "Router IP: $addressText    AE Title: $($endpoint.aeTitle)    DICOM port: $($endpoint.port)"
            $script:endpointLabel.AccessibleDescription = "Router IP addresses (default route first): $addressText. AE Title: $($endpoint.aeTitle). DICOM port: $($endpoint.port)."
        }
        $script:configuredRIS = @($Snapshot.configuredRIS | Where-Object { $_ })
        $script:lastModalities = @($Snapshot.modalities)
        $rows = @($Snapshot.cloud) + $script:lastModalities
    } else {
        $detail = if ($offline) { 'Router service unavailable' } else { 'Waiting for the router' }
        $rows = @(@{ name = $null; detail = $detail })
        $rows += @($script:lastModalities | ForEach-Object { @{ name = $_.name; detail = $detail } })
    }
    foreach ($entry in $rows) {
        $name = if ($entry.name) { $entry.name } else { 'Cloud (SPARK API)' }
        $state = if ($offline) { 'Unavailable' } else { 'Not checked' }
        $color = [Drawing.Color]::LightGray
        if ($entry.connected -eq $true) {
            $state = 'Connected'
            $color = [Drawing.Color]::LightGreen
        } elseif ($entry.connected -eq $false) {
            $state = 'Connection failed'
            $color = [Drawing.Color]::LightSalmon
        }
        if ($entry.connected -eq $true -and -not $entry.name) { $state = 'Authenticated' }
        $dot = [string][char]0x25CF
        $pingText = ''
        $pingColor = [Drawing.Color]::LightGray
        if ($entry.name) {
            $dot = ''
            $pingText = if ($offline) { "$([char]0x25CF) Ping: unavailable" } else { "$([char]0x25CF) Ping: not checked" }
            if ($entry.ping.connected -eq $true) {
                $pingText = "$([char]0x25CF) Ping: reply"
                $pingColor = [Drawing.Color]::LightGreen
            } elseif ($entry.ping.connected -eq $false) {
                $pingText = "$([char]0x25CF) Ping: no reply"
                $pingColor = [Drawing.Color]::LightSalmon
            }
            $echo = if ($entry.connected -eq $true) { 'reply' } elseif ($entry.connected -eq $false) { 'failed' } elseif ($offline) { 'unavailable' } else { 'not checked' }
            $state = "$([char]0x25CF) Verify: $echo"
        }
        $index = $grid.Rows.Add($dot, $name, $pingText, '', $state)
        $grid.Rows[$index].Cells[0].Style.ForeColor = $color
        $grid.Rows[$index].Cells[2].Style.ForeColor = $pingColor
        $grid.Rows[$index].Cells['Status'].Style.ForeColor = $color
        foreach ($cell in $grid.Rows[$index].Cells) { $cell.ToolTipText = $entry.detail }
        $grid.Rows[$index].Cells[2].ToolTipText = [string]$entry.ping.detail
        if (-not $offline -and $entry.name -and $entry.ping.connected -ne $true) {
            $grid.Rows[$index].Cells['PingHelp'] = New-ConnectionHelpCell 'Ping' $name $entry.ping.detail
        }
        if (-not $offline -and $entry.connected -ne $true) {
            $check = if ($entry.name) { 'Verify' } else { 'Cloud' }
            $grid.Rows[$index].Cells['StatusHelp'] = New-ConnectionHelpCell $check $name $entry.detail
        }
        if (-not $offline) {
            $refresh = New-Object Windows.Forms.DataGridViewButtonCell
            $refresh.Value = [string][char]0x21BB
            $refresh.Tag = [string]$entry.name
            $refresh.ToolTipText = "Refresh $name"
            $grid.Rows[$index].Cells['Refresh'] = $refresh
        }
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

function Set-RouterStoppedDisplay {
    if (-not $script:window) { return }
    $script:connectivityCaption.Text = 'Router stopped; connections unavailable'
    $script:identityLabel.Text = "Router: Unavailable`r`nSite: Unavailable`r`nOrganization: Unavailable"
    $script:endpointLabel.Text = 'Router IP: Unavailable    AE Title: Unavailable    DICOM port: Unavailable'
    $script:endpointLabel.AccessibleDescription = 'Router endpoint unavailable while the service is stopped.'
    Show-ConnectivityRows $null
}

function Start-EndpointCheck {
    if ($script:endpointClient) { return }
    $script:nextEndpointCheck = [DateTime]::UtcNow.AddSeconds(10)
    $marker = Join-Path $PSScriptRoot 'update-status\connectivity-port.txt'
    $port = 0
    try {
        $savedPort = (Get-Content -LiteralPath $marker -Raw -ErrorAction Stop).Trim()
        if (-not [int]::TryParse($savedPort, [ref]$port) -or $port -lt 1 -or $port -gt 65535) { return }
        if ($null -ne $script:lastConnectivityPort -and $script:lastConnectivityPort -ne $port -and
            $script:window -and $script:window.Visible) {
            # The service writes a fresh ephemeral port on each start. Refresh cloud
            # identity now rather than waiting for the next connection-status poll.
            $script:lastRouterInstanceId = $null
            Request-IdentityRefresh
        }
        $script:lastConnectivityPort = $port
        $script:endpointClient = New-Object System.Net.WebClient
        $script:endpointClient.Proxy = $null
        $script:endpointClient.Encoding = [Text.Encoding]::UTF8
        $script:endpointClient.Headers['X-Spark-Router-UI'] = '1'
        $script:endpointTask = $script:endpointClient.DownloadStringTaskAsync("http://127.0.0.1:${port}/endpoint")
        $script:endpointDeadline = [DateTime]::UtcNow.AddSeconds(5)
    } catch {
        if ($script:endpointClient) { $script:endpointClient.Dispose() }
        $script:endpointClient = $null
    }
}

function Update-Endpoint {
    if ($script:endpointClient) {
        if (-not $script:endpointTask.IsCompleted -and [DateTime]::UtcNow -lt $script:endpointDeadline) { return }
        try {
            if (-not $script:routerRunning) { throw 'Router stopped' }
            if ($script:endpointTask.Status -ne 'RanToCompletion') { throw 'Endpoint request failed' }
            $endpoint = ConvertFrom-Json -InputObject $script:endpointTask.Result -ErrorAction Stop
            $instanceChanged = $script:lastRouterInstanceId -and $endpoint.instanceId -and
                $script:lastRouterInstanceId -ne $endpoint.instanceId
            if ($endpoint.instanceId) { $script:lastRouterInstanceId = $endpoint.instanceId }
            $addresses = @($endpoint.ipAddresses | Where-Object { $_ })
            $addressChanged = $null -ne $script:lastEndpointIPAddresses -and
                (($script:lastEndpointIPAddresses -join "`n") -ne ($addresses -join "`n"))
            $script:lastEndpointIPAddresses = $addresses
            $addressText = if ($addresses.Count) { $addresses -join ', ' } else { 'Unavailable' }
            $script:endpointLabel.Text = "Router IP: $addressText    AE Title: $($endpoint.aeTitle)    DICOM port: $($endpoint.port)"
            $script:endpointLabel.AccessibleDescription = "Router IP addresses (default route first): $addressText. AE Title: $($endpoint.aeTitle). DICOM port: $($endpoint.port)."
            if (($instanceChanged -or $addressChanged) -and $script:window -and $script:window.Visible) {
                # A service restart or IP change needs fresh cloud identity and connection lights.
                Request-IdentityRefresh
            }
        } catch {
            # Leave the last known endpoint visible while the service restarts or its IPC listener comes up.
        } finally {
            $script:endpointClient.CancelAsync()
            $script:endpointClient.Dispose()
            $script:endpointClient = $null
        }
    } elseif ($script:routerRunning -and $script:window -and $script:window.Visible -and [DateTime]::UtcNow -ge $script:nextEndpointCheck) {
        Start-EndpointCheck
    }
}

function Start-ConnectivityCheck([string]$TargetName, [switch]$Single) {
    if ($script:connectivityClient) { return }
    if ($Single) {
        $now = $script:refreshClock.Elapsed.TotalSeconds
        foreach ($key in @($script:lastManualRefresh.Keys)) {
            if ($now - $script:lastManualRefresh[$key] -ge 5) { $script:lastManualRefresh.Remove($key) }
        }
        if ($script:lastManualRefresh.ContainsKey($TargetName)) { return }
        $script:lastManualRefresh[$TargetName] = $now
    }
    $marker = Join-Path $PSScriptRoot 'update-status\connectivity-port.txt'
    $port = 0
    try {
        $savedPort = (Get-Content -LiteralPath $marker -Raw -ErrorAction Stop).Trim()
        if (-not [int]::TryParse($savedPort, [ref]$port) -or $port -lt 1 -or $port -gt 65535) {
            Set-ConnectivityUnavailable
            return
        }
        if (-not $Single) { $script:connectivityRequestIdentityGeneration = $script:identityRefreshGeneration }
        $script:refreshLabel = $null
        $url = "http://127.0.0.1:${port}/connectivity"
        if ($Single) {
            $script:refreshLabel = if ($TargetName) { $TargetName } else { 'Cloud (SPARK API)' }
            $url += '?refresh=' + [Uri]::EscapeDataString($TargetName)
        }
        $script:connectivityCaption.Text = if ($Single) { "Checking $script:refreshLabel..." } else { 'Checking SPARK API and modalities...' }
        $script:connectivityClient = New-Object System.Net.WebClient
        $script:connectivityClient.Proxy = $null
        $script:connectivityClient.Encoding = [Text.Encoding]::UTF8
        $script:connectivityClient.Headers['X-Spark-Router-UI'] = '1'
        # The WinForms timer collects the result so slow checks do not block the window.
        $script:connectivityTask = $script:connectivityClient.DownloadStringTaskAsync($url)
        $script:connectivityDeadline = [DateTime]::UtcNow.AddSeconds(42)
    } catch {
        if ($script:connectivityClient) { $script:connectivityClient.Dispose() }
        $script:connectivityClient = $null
        Set-ConnectivityUnavailable
    }
}

function Request-IdentityRefresh {
    $script:identityRefreshGeneration++
    $script:nextConnectivityCheck = [DateTime]::MinValue
    Start-ConnectivityCheck
}

function Update-Connectivity {
    if ($script:connectivityClient) {
        if (-not $script:connectivityTask.IsCompleted -and [DateTime]::UtcNow -lt $script:connectivityDeadline) { return }
        try {
            if (-not $script:routerRunning) { throw 'Router stopped' }
            if ($script:connectivityTask.Status -ne 'RanToCompletion') { throw 'Connectivity request failed' }
            $snapshot = ConvertFrom-Json -InputObject $script:connectivityTask.Result -ErrorAction Stop
            $refreshIdentity = -not $script:refreshLabel -and
                $script:connectivityRequestIdentityGeneration -eq $script:identityRefreshGeneration
            Show-ConnectivityRows $snapshot -RefreshIdentity:$refreshIdentity
            $time = [DateTimeOffset]::Parse($snapshot.checkedAt).ToLocalTime().ToString('T')
            if ($script:refreshLabel) {
                $script:connectivityCaption.Text = "Refreshed $script:refreshLabel"
            } else {
                $script:connectivityCaption.Text = "Checked $time | $(@($snapshot.modalities).Count) configured modalities"
                if ($script:connectivityRequestIdentityGeneration -lt $script:identityRefreshGeneration) {
                    $script:nextConnectivityCheck = [DateTime]::MinValue
                } else {
                    # Connection lights can tolerate a slower refresh; identity refresh is event-driven.
                    $script:nextConnectivityCheck = [DateTime]::UtcNow.AddSeconds(300)
                }
            }
        } catch {
            if (-not $script:routerRunning) { Set-RouterStoppedDisplay }
            elseif ($script:refreshLabel) { $script:connectivityCaption.Text = "Could not refresh $script:refreshLabel. Try again." }
            else { Set-ConnectivityUnavailable }
        } finally {
            $script:connectivityClient.CancelAsync()
            $script:connectivityClient.Dispose()
            $script:connectivityClient = $null
        }
    } elseif ($script:routerRunning -and $script:window -and $script:window.Visible -and [DateTime]::UtcNow -ge $script:nextConnectivityCheck) {
        Start-ConnectivityCheck
    }
}

function Get-UpdateCardState {
    $current = Get-Content -LiteralPath $versionPath -Raw -ErrorAction SilentlyContinue
    if (-not $current) { return @{ Text = 'Installed version unavailable'; Pending = $false; Available = $false } }
    $current = $current.Trim()
    try {
        $policy = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'update-policy.json') -Raw -ErrorAction Stop |
            ConvertFrom-Json -ErrorAction Stop
        if ($policy.windowsSignerSha256 -cnotmatch '^[A-Fa-f0-9]{64}$') {
            return @{ Text = 'Update signing certificate not configured'; Pending = $false; Available = $false }
        }
    } catch {
        return @{ Text = 'Update signing certificate not configured'; Pending = $false; Available = $false }
    }
    $pending = Join-Path $PSScriptRoot 'pending-update.exe'
    if (Test-Path -LiteralPath $pending) {
        $lastResult = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'update-result.txt') -Raw -ErrorAction SilentlyContinue
        if ($lastResult -match '^SPARK Router ([0-9]+\.[0-9]+\.[0-9]+) downloaded and verified\.' -and $Matches[1] -ne $current) {
            return @{ Text = "Version $($Matches[1]) downloaded; ready to install"; Pending = $true; Available = $true }
        }
    }
    try {
        $check = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'update-status\startup.json') -Raw -ErrorAction Stop |
            ConvertFrom-Json -ErrorAction Stop
        $age = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() - [double]$check.checkedAt
        if ($check.current -eq $current -and $check.checked -eq $true -and $age -ge 0 -and $age -lt 86400000) {
            if ($check.available -match '^[0-9]+\.[0-9]+\.[0-9]+$' -and $check.available -ne $current) {
                return @{ Text = "New version $($check.available) available"; Pending = $false; Available = $true }
            }
            return @{ Text = "Version $current up to date at last check"; Pending = $false; Available = $false }
        }
    } catch {
        # A missing or failed check cannot establish that the installed version is current.
    }
    return @{ Text = 'Update status unknown; check now'; Pending = $false; Available = $false }
}

function Update-Window {
    if ($script:statusLabel) {
        $script:maintenanceProgress.Visible = [bool]$script:maintenance
        $script:statusLabel.Text = $status.Text
        $script:statusLabel.ForeColor = if ($status.Text -eq 'Router service running') { [Drawing.Color]::LightGreen } else { [Drawing.Color]::White }
    }
    if ($script:updateLabel) {
        $updateState = Get-UpdateCardState
        $script:updateLabel.Text = $updateState.Text
        $script:updateLabel.ForeColor = if ($updateState.Available) { $script:RouterTheme.Accent } else { $script:RouterTheme.Text }
        $script:updateActionButton.Text = if ($updateState.Pending) { 'Install Now...' } else { 'Check Now' }
    }
    foreach ($button in $script:windowButtons) { $button.Enabled = $button.Tag.Enabled }
}

function Open-Management([string]$Mode) {
    $file = Join-Path $PSScriptRoot 'RouterManagement.ps1'
    try {
        Start-Process -FilePath "$PSHOME\powershell.exe" -WindowStyle Hidden -Verb RunAs -ArgumentList @(
            '-NoProfile', '-STA', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'RemoteSigned',
            '-File', ('"' + $file + '"'), '-Mode', $Mode
        ) -ErrorAction Stop
    } catch {
        [void](Show-RouterDialog 'Router management requires administrator approval.' 'SPARK Router')
    }
}

function Confirm-QuitTray {
    $service = Get-Service -Name IXCRouter -ErrorAction SilentlyContinue
    $message = switch ($service.Status) {
        'Running' { 'The router service will keep running in the background.' }
        'Stopped' { 'The router service is currently stopped.' }
        default { 'Quitting the tray does not change the router service state.' }
    }
    return (Show-RouterDialog "$message To bring back the tray icon, open SPARK Router from the Start menu." 'Quit SPARK Router tray?' 'Quit Tray')
}

function Update-Status {
    $service = Get-Service -Name IXCRouter -ErrorAction SilentlyContinue
    $checker = Get-Service -Name IXCRouterHealth -ErrorAction SilentlyContinue
    $routerState = $service.Status
    $checkerState = $checker.Status
    $wasRunning = $script:routerRunning
    $script:routerRunning = $routerState -eq 'Running'
    $status.Text = if ($service) { "Router service $routerState" } else { 'Router service unavailable' }
    $ready = $routerState -in @('Running', 'Stopped') -and $checkerState -in @('Running', 'Stopped')
    $start.Enabled = $ready -and ($routerState -eq 'Stopped' -or $checkerState -eq 'Stopped')
    $stop.Enabled = $ready -and ($routerState -eq 'Running' -or $checkerState -eq 'Running')
    # Stay available while the router is stopped so a bad configuration can be replaced.
    $replace.Enabled = $ready
    if (-not $script:routerRunning -and $wasRunning -ne $false) {
        Set-RouterStoppedDisplay
    } elseif ($script:routerRunning -and $wasRunning -eq $false -and $script:window -and $script:window.Visible) {
        Request-IdentityRefresh
        Start-EndpointCheck
    }
    # Tray items and window buttons share the same service state after every poll.
    Update-Window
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
    if ($Action -notin @('start', 'stop', 'replace', 'support-send')) { return }
    $arguments = if ($Action -eq 'replace') { "replace $quotedPath" } else { $Action }
    $script:maintenanceAction = $Action
    $script:maintenanceStarted = [DateTime]::UtcNow
    $folder = Join-Path $PSScriptRoot 'update-status'
    $script:maintenanceResult = Join-Path $folder ("maintenance-{0}.json" -f [guid]::NewGuid())
    $quotedResult = "'" + $script:maintenanceResult.Replace("'", "''") + "'"
    $command = @"
`$resultPath = $quotedResult
`$previous = [DateTime]::UtcNow.AddDays(-1)
Get-ChildItem -LiteralPath (Split-Path -Parent `$resultPath) -Filter 'maintenance-*.json' -File -ErrorAction SilentlyContinue |
    Where-Object { `$_.LastWriteTimeUtc -lt `$previous } | Remove-Item -ErrorAction SilentlyContinue
`$output = & $quotedHelper $arguments 2>&1
`$code = `$LASTEXITCODE
@{ code = `$code; message = (`$output -join [Environment]::NewLine) } |
    ConvertTo-Json -Compress | Set-Content -LiteralPath `$resultPath -Encoding UTF8
"@
    $encoded = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($command))
    try {
        $script:maintenance = Start-Process -FilePath "$PSHOME\powershell.exe" -WindowStyle Hidden -Verb RunAs -PassThru -ArgumentList @(
            '-NoProfile', '-NonInteractive', '-STA', '-WindowStyle', 'Hidden', '-EncodedCommand', $encoded
        ) -ErrorAction Stop
        $start.Enabled = $false
        $stop.Enabled = $false
        $replace.Enabled = $false
        if ($script:window -and $script:window.Visible) {
            $script:window.TopMost = $true
            $script:window.Activate()
        }
        Update-MaintenanceProgress
    } catch {
        [void](Show-RouterDialog 'Router maintenance requires administrator approval.' 'SPARK Router')
    }
}

function Update-MaintenanceProgress {
    $elapsed = [int]([DateTime]::UtcNow - $script:maintenanceStarted).TotalSeconds
    $message = switch ($script:maintenanceAction) {
        'start' { 'Starting router' }
        'stop' { 'Stopping router' }
        'replace' { 'Applying configuration and restarting router' }
        default { 'Sending support logs' }
    }
    $status.Text = if ($elapsed -ge 15) { "$message... ($elapsed s elapsed)" } else { "$message..." }
    Update-Window
}

function Complete-RouterMaintenance {
    $script:maintenance.Dispose()
    $script:maintenance = $null
    if ($script:window) { $script:window.TopMost = $false }
    Update-Status
    try {
        $result = Get-Content -LiteralPath $script:maintenanceResult -Raw -ErrorAction Stop | ConvertFrom-Json -ErrorAction Stop
        if ($null -eq $result.code) { throw 'Missing maintenance status' }
        $ok = $result.code -eq 0
        $message = [string]$result.message
        if ($ok -and -not $message) {
            $message = switch ($script:maintenanceAction) {
                'start' { 'The SPARK Router service started successfully.' }
                'stop' { 'The SPARK Router service stopped successfully.' }
                default { 'Router maintenance completed successfully.' }
            }
        }
        if (-not $message) { $message = 'The router maintenance command failed without returning details. Check the service status before retrying.' }
    } catch {
        $ok = $false
        $message = 'The maintenance process ended without returning a result. Check the service status before retrying.'
    }
    if ($script:window -and $script:window.Visible -and $script:maintenanceAction -eq 'replace') {
        Request-IdentityRefresh
        Start-EndpointCheck
    }
    $title = if ($ok) { 'SPARK Router' } else { 'SPARK Router Maintenance Failed' }
    [void](Show-RouterDialog $message $title '' $script:window)
}

$start.Add_Click({ Invoke-RouterMaintenance 'start' '' })
$stop.Add_Click({
    if (Show-RouterDialog 'The router will stay offline until you start it or this computer reboots.' 'Stop SPARK Router?' 'Stop Router') {
        Invoke-RouterMaintenance 'stop' ''
    }
})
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
$quit.Add_Click({
    if (Confirm-QuitTray) { $context.ExitThread() }
})

$script:shownModalitySyncFailure = $null
function Show-ModalitySyncFailure {
    try {
        $statusPath = Join-Path $PSScriptRoot 'update-status\modality-sync-failed.json'
        $failure = Get-Content -LiteralPath $statusPath -Raw -ErrorAction Stop | ConvertFrom-Json -ErrorAction Stop
    } catch { return }
    if (-not $failure.id -or $failure.id -eq $script:shownModalitySyncFailure) { return }
    $script:shownModalitySyncFailure = $failure.id
    $reason = if ($failure.reason) { "`n`nLast error: $($failure.reason)" } else { '' }
    $message = "Your modalities are saved locally. SPARK has not synced them after three attempts and will retry every 30 minutes.$reason`n`nCheck the cloud connection or contact support."
    [void](Show-RouterDialog $message 'Modality Sync Failed')
}

$timer = New-Object Windows.Forms.Timer
$timer.Interval = 3000
$timer.Add_Tick({
    # The installer replaces this script on disk. Reload it when the installed version changes.
    $version = Get-Content -LiteralPath $versionPath -Raw -ErrorAction SilentlyContinue
    if ($version -and $version -ne $initialVersion) {
        $script:relaunch = $true
        $context.ExitThread()
        return
    }
    Update-Status
    Update-Connectivity
    Update-Endpoint
    if ($script:maintenance) {
        if ($script:maintenance.HasExited) { Complete-RouterMaintenance } else { Update-MaintenanceProgress }
        return
    }
    Show-ModalitySyncFailure
})

$tray = New-Object Windows.Forms.NotifyIcon
$tray.ContextMenuStrip = $menu
$iconPath = Join-Path $PSScriptRoot 'SparkOrange.ico'
$customIcon = try {
    if (Test-Path -LiteralPath $iconPath) {
        $iconStream = [IO.MemoryStream]::new([IO.File]::ReadAllBytes($iconPath))
        try {
            $sourceIcon = [Drawing.Icon]::new($iconStream)
            try { $sourceIcon.Clone() } finally { $sourceIcon.Dispose() }
        } finally { $iconStream.Dispose() }
    }
    elseif (Test-Path -LiteralPath $launcher) { [Drawing.Icon]::ExtractAssociatedIcon($launcher) }
} catch {
    if (Test-Path -LiteralPath $launcher) { [Drawing.Icon]::ExtractAssociatedIcon($launcher) }
}
$tray.Icon = if ($customIcon) { $customIcon } else { [Drawing.SystemIcons]::Application }
$tray.Text = 'SPARK Router'
$tray.Add_DoubleClick({ Show-Controls })
$tray.Visible = $true
Update-Status
$timer.Start()
try {
    [Windows.Forms.Application]::Run($context)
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
    if ($script:window) { $script:window.Dispose() }
    if ($customIcon) { $customIcon.Dispose() }
    $context.Dispose()
}

if ($script:relaunch) {
    Start-Process -FilePath $launcher
}
