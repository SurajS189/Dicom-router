param(
    [Parameter(Mandatory = $true)]
    [ValidateSet('modalities', 'cloud', 'updates', 'support-logs')]
    [string]$Mode
)

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$helper = Join-Path $PSScriptRoot 'ixc-router-control-win-x64.exe'

function Read-RouterResult([string]$Action, [string]$Argument = '') {
    $output = if ($Argument) { & $helper $Action $Argument 2>&1 } else { & $helper $Action 2>&1 }
    [PSCustomObject]@{ Ok = ($LASTEXITCODE -eq 0); Text = ($output -join [Environment]::NewLine) }
}

function Show-RouterMessage([string]$Text, [string]$Title) {
    [void][Windows.Forms.MessageBox]::Show($Text, $Title)
}

if ($Mode -eq 'cloud') {
    $window = New-Object Windows.Forms.Form
    $window.Text = 'Spark Router Connectivity'
    $window.StartPosition = 'CenterScreen'
    $window.ClientSize = New-Object Drawing.Size(660, 360)
    $heading = New-Object Windows.Forms.Label
    $heading.Dock = 'Top'
    $heading.Height = 32
    $heading.Text = 'Checking Spark API and configured modalities...'
    $table = New-Object Windows.Forms.DataGridView
    $table.Dock = 'Fill'
    $table.ReadOnly = $true
    $table.AllowUserToAddRows = $false
    $table.AllowUserToDeleteRows = $false
    $table.RowHeadersVisible = $false
    foreach ($column in @('Light', 'Endpoint', 'Status', 'Details')) { [void]$table.Columns.Add($column, $column) }
    $table.Columns[0].Width = 48
    $table.Columns[1].Width = 155
    $table.Columns[2].Width = 120
    $table.Columns[3].AutoSizeMode = 'Fill'

    $footer = New-Object Windows.Forms.FlowLayoutPanel
    $footer.Dock = 'Bottom'
    $footer.Height = 40
    $refresh = New-Object Windows.Forms.Button
    $refresh.Text = 'Check Again'
    $refresh.AutoSize = $true
    $footer.Controls.Add($refresh)
    $window.Controls.Add($table)
    $window.Controls.Add($footer)
    $window.Controls.Add($heading)
    $timer = New-Object Windows.Forms.Timer
    $timer.Interval = 200
    $script:probe = $null

    function Start-ConnectivityCheck {
        $refresh.Enabled = $false
        $table.Rows.Clear()
        $heading.Text = 'Checking Spark API and configured modalities...'
        $probe = New-Object Diagnostics.Process
        $probe.StartInfo.FileName = $helper
        $probe.StartInfo.Arguments = 'connectivity'
        $probe.StartInfo.UseShellExecute = $false
        $probe.StartInfo.CreateNoWindow = $true
        $probe.StartInfo.RedirectStandardOutput = $true
        $probe.StartInfo.RedirectStandardError = $true
        try {
            [void]$probe.Start()
            $script:probe = $probe
            $script:probeOutput = $probe.StandardOutput.ReadToEndAsync()
            $script:probeError = $probe.StandardError.ReadToEndAsync()
            $timer.Start()
        } catch {
            $probe.Dispose()
            $heading.Text = 'Unable to start the connectivity check.'
            $refresh.Enabled = $true
        }
    }

    $timer.Add_Tick({
        if (-not $script:probe.HasExited) { return }
        $timer.Stop()
        try {
            if ($script:probe.ExitCode -ne 0) {
                $heading.Text = 'Connectivity check failed.'
                Show-RouterMessage $script:probeError.Result 'Connectivity Check Failed'
                return
            }
            $result = ConvertFrom-Json -InputObject $script:probeOutput.Result -ErrorAction Stop
            $date = [DateTimeOffset]::Parse($result.checkedAt).ToLocalTime()
            $heading.Text = "Checked $($date.ToString('g')) | $(@($result.modalities).Count) configured modalities"
            foreach ($entry in @($result.cloud) + @($result.modalities)) {
                $name = if ($entry.name) { $entry.name } else { 'Spark API' }
                $label = 'Not checked'
                $color = [Drawing.Color]::DimGray
                if ($entry.connected -eq $true) {
                    $label = 'Connected'
                    $color = [Drawing.Color]::ForestGreen
                } elseif ($entry.connected -eq $false) {
                    $label = 'Connection failed'
                    $color = [Drawing.Color]::Firebrick
                }
                $index = $table.Rows.Add([string][char]0x25CF, $name, $label, $entry.detail)
                $table.Rows[$index].Cells[0].Style.ForeColor = $color
            }
        } catch {
            $heading.Text = 'Connectivity results could not be read.'
        } finally {
            $script:probe.Dispose()
            $script:probe = $null
            $refresh.Enabled = $true
        }
    })
    $refresh.Add_Click({ Start-ConnectivityCheck })
    $window.Add_Shown({ Start-ConnectivityCheck })
    try {
        [void]$window.ShowDialog()
    } finally {
        $timer.Dispose()
        if ($script:probe) {
            if (-not $script:probe.HasExited) { $script:probe.Kill() }
            $script:probe.Dispose()
        }
        $window.Dispose()
    }
    exit
}

if ($Mode -eq 'updates') {
    $result = Read-RouterResult 'check-update'
    $last = Read-RouterResult 'update-status'
    $text = "$($result.Text)`r`n`r`nLast result: $($last.Text)"
    if ($result.Ok -and $result.Text -like '* is available.*') {
        $answer = [Windows.Forms.MessageBox]::Show("$text`r`n`r`nInstall this update now?", 'Spark Router Updates', 'YesNo', 'Question', 'Button2')
        if ($answer -eq [Windows.Forms.DialogResult]::Yes) {
            $installation = Read-RouterResult 'install-update'
            Show-RouterMessage $installation.Text 'Spark Router Updates'
        }
    } else {
        Show-RouterMessage $text 'Spark Router Updates'
    }
    exit
}

if ($Mode -eq 'support-logs') {
    $result = Read-RouterResult 'support-list'
    if (-not $result.Ok) {
        Show-RouterMessage $result.Text 'Could not list logs'
        exit 1
    }
    $logs = @(ConvertFrom-Json -InputObject $result.Text)
    if ($logs.Count -eq 0) {
        Show-RouterMessage 'No local router log files were found.' 'Router Logs'
        exit
    }
    $picker = New-Object Windows.Forms.Form
    $picker.Text = 'Choose Logs to Send'
    $picker.StartPosition = 'CenterScreen'
    $picker.ClientSize = New-Object Drawing.Size(555, 310)
    $hint = New-Object Windows.Forms.Label
    $hint.Dock = 'Top'
    $hint.Height = 26
    $hint.Text = 'Select up to ten logs to send to tech_support@innovxcare.ai. Dates are in UTC.'
    $choices = New-Object Windows.Forms.CheckedListBox
    $choices.CheckOnClick = $true
    $choices.Dock = 'Fill'
    foreach ($entry in $logs) {
        $date = ([string]$entry.modified).Split('T')[0]
        [void]$choices.Items.Add("$date    $($entry.filename)")
    }
    $actions = New-Object Windows.Forms.FlowLayoutPanel
    $actions.Dock = 'Bottom'
    $actions.Height = 36
    $send = New-Object Windows.Forms.Button
    $send.Text = 'Send Selected Logs'
    $send.AutoSize = $true
    $cancel = New-Object Windows.Forms.Button
    $cancel.Text = 'Cancel'
    $cancel.DialogResult = 'Cancel'
    $actions.Controls.Add($send)
    $actions.Controls.Add($cancel)
    $picker.Controls.Add($choices)
    $picker.Controls.Add($actions)
    $picker.Controls.Add($hint)
    $picker.CancelButton = $cancel
    $send.Add_Click({
        $chosen = @($choices.CheckedIndices | ForEach-Object { $logs[$_].filename })
        if ($chosen.Count -lt 1 -or $chosen.Count -gt 10) {
            Show-RouterMessage 'Select between one and ten log files.' 'Router Logs'
            return
        }
        $answer = [Windows.Forms.MessageBox]::Show(
            (($chosen -join [Environment]::NewLine) + [Environment]::NewLine + [Environment]::NewLine +
                'Email these original files to tech_support@innovxcare.ai?'),
            'Send Router Logs?', 'YesNo', 'Question', 'Button2'
        )
        if ($answer -ne [Windows.Forms.DialogResult]::Yes) { return }
        $send.Enabled = $false
        $picker.UseWaitCursor = $true
        try {
            $sent = Read-RouterResult 'support-send' ($chosen -join ',')
            Show-RouterMessage $sent.Text 'Router Support'
            if ($sent.Ok) { $picker.Close() }
        } finally {
            $send.Enabled = $true
            $picker.UseWaitCursor = $false
        }
    })
    [void]$picker.ShowDialog()
    $picker.Dispose()
    exit
}

$result = Read-RouterResult 'modalities'
if (-not $result.Ok) {
    Show-RouterMessage $result.Text 'Could not open modalities'
    exit 1
}
$snapshot = ConvertFrom-Json -InputObject $result.Text
$original = @{}
$form = New-Object Windows.Forms.Form
$form.Text = 'Spark Router DICOM Modalities'
$form.StartPosition = 'CenterScreen'
$form.Size = New-Object Drawing.Size(670, 420)

$grid = New-Object Windows.Forms.DataGridView
$grid.Dock = 'Fill'
$grid.AutoSizeColumnsMode = 'Fill'
$grid.SelectionMode = 'FullRowSelect'
$grid.MultiSelect = $false
foreach ($column in @('Name', 'AE Title', 'IP or Hostname', 'Port')) {
    [void]$grid.Columns.Add($column, $column)
}
foreach ($entry in $snapshot.entries.PSObject.Properties) {
    $original[$entry.Name] = $entry.Value
    [void]$grid.Rows.Add($entry.Name, $entry.Value[0], $entry.Value[1], $entry.Value[2])
}
$form.Controls.Add($grid)

$buttons = New-Object Windows.Forms.FlowLayoutPanel
$buttons.Dock = 'Bottom'
$buttons.Height = 44
foreach ($name in @('Remove Selected', 'Test Selected', 'Save and Restart', 'Cancel')) {
    $button = New-Object Windows.Forms.Button
    $button.Text = $name
    $button.AutoSize = $true
    $buttons.Controls.Add($button)
}
$form.Controls.Add($buttons)
$buttons.BringToFront()

$buttons.Controls[0].Add_Click({
    if ($grid.CurrentRow -and -not $grid.CurrentRow.IsNewRow) {
        $grid.Rows.Remove($grid.CurrentRow)
    }
})
$buttons.Controls[1].Add_Click({
    if (-not $grid.CurrentRow -or $grid.CurrentRow.IsNewRow) { return }
    [void]$grid.EndEdit()
    $cells = $grid.CurrentRow.Cells
    $id = [string]$cells[0].Value
    $saved = $original[$id]
    if (-not $saved -or $saved[0] -cne [string]$cells[1].Value -or
        $saved[1] -cne [string]$cells[2].Value -or [string]$saved[2] -ne [string]$cells[3].Value) {
        Show-RouterMessage 'Save the change before testing this modality.' 'DICOM connectivity'
        return
    }
    $form.UseWaitCursor = $true
    try {
        $echo = Read-RouterResult 'echo' $id
        Show-RouterMessage $echo.Text 'DICOM connectivity'
    } finally {
        $form.UseWaitCursor = $false
    }
})
$buttons.Controls[2].Add_Click({
    [void]$grid.EndEdit()
    $entries = @{}
    foreach ($row in $grid.Rows) {
        if ($row.IsNewRow) { continue }
        $id = ([string]$row.Cells[0].Value).Trim()
        $port = 0
        if (-not $id -or $entries.ContainsKey($id) -or -not [int]::TryParse([string]$row.Cells[3].Value, [ref]$port)) {
            Show-RouterMessage 'Enter a unique name and a numeric port for every modality.' 'Invalid modality'
            return
        }
        $entries[$id] = @(([string]$row.Cells[1].Value).Trim(), ([string]$row.Cells[2].Value).Trim(), $port)
    }
    $json = @{ revision = $snapshot.revision; DICOM_MODALITIES = $entries } | ConvertTo-Json -Depth 5 -Compress
    $payload = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($json))
    if ($payload.Length -gt 28000) {
        Show-RouterMessage 'This modality table exceeds the installer tool input limit.' 'Could not save modalities'
        return
    }
    $form.UseWaitCursor = $true
    try {
        $saved = Read-RouterResult 'save-modalities' $payload
        if ($saved.Ok) { $form.Close() }
        Show-RouterMessage $(if ($saved.Ok) { 'Orthanc loaded the new modality configuration.' } else { $saved.Text }) 'Save modalities'
    } finally {
        $form.UseWaitCursor = $false
    }
})
$buttons.Controls[3].Add_Click({ $form.Close() })
[void]$form.ShowDialog()
$form.Dispose()
