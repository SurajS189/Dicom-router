param(
    [Parameter(Mandatory = $true)]
    [ValidateSet('modalities', 'updates', 'update-settings', 'support-logs')]
    [string]$Mode
)

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
. (Join-Path $PSScriptRoot 'RouterTheme.ps1')
$helper = Join-Path $PSScriptRoot 'ixc-router-control-win-x64.exe'

function Read-RouterResult([string]$Action, [string]$Argument = '', [string]$Target = '') {
    $arguments = @($Action)
    if ($Argument) { $arguments += $Argument }
    if ($Target) { $arguments += $Target }
    $output = & $helper @arguments 2>&1
    [PSCustomObject]@{ Ok = ($LASTEXITCODE -eq 0); Text = ($output -join [Environment]::NewLine) }
}

function Read-RouterResultWithProgress($Owner, [string]$Action, [string]$Argument, [string]$Target) {
    try {
        $job = Start-Job -ScriptBlock {
            param($exe, $action, $argument, $target)
            $arguments = @($action, $argument)
            if ($target) { $arguments += $target }
            $output = & $exe @arguments 2>&1
            [PSCustomObject]@{ Ok = ($LASTEXITCODE -eq 0); Text = ($output -join [Environment]::NewLine) }
        } -ArgumentList $helper, $Action, $Argument, $Target -ErrorAction Stop
    } catch {
        return [PSCustomObject]@{ Ok = $false; Text = 'Could not start the router maintenance process. The configuration has not been changed.' }
    }
    $dialog = New-Object Windows.Forms.Form
    $timer = New-Object Windows.Forms.Timer
    try {
        Set-RouterFormTheme $dialog
        $dialog.Text = 'Restarting Router'
        $dialog.FormBorderStyle = 'FixedDialog'
        $dialog.StartPosition = 'CenterParent'
        $dialog.ClientSize = New-Object Drawing.Size(430, 142)
        $dialog.ControlBox = $false
        $dialog.ShowInTaskbar = $false
        $header = New-RouterDialogHeader $dialog.Text
        $label = New-Object Windows.Forms.Label
        $label.Location = New-Object Drawing.Point(16, 66)
        $label.Size = New-Object Drawing.Size(398, 24)
        $label.Text = 'Applying configuration and restarting the router...'
        $progress = New-Object Windows.Forms.ProgressBar
        $progress.Location = New-Object Drawing.Point(16, 98)
        $progress.Size = New-Object Drawing.Size(398, 13)
        $progress.Style = 'Marquee'
        $dialog.Controls.AddRange(@($header, $label, $progress))
        $started = [DateTime]::UtcNow
        $timer.Interval = 400
        $timer.Add_Tick({
            if ($job.State -notin @('NotStarted', 'Running')) {
                $timer.Stop()
                $dialog.Close()
                return
            }
            $elapsed = [int]([DateTime]::UtcNow - $started).TotalSeconds
            if ($elapsed -ge 15) { $label.Text = "Waiting for the router ($elapsed s elapsed)..." }
        })
        $timer.Start()
        [void]$dialog.ShowDialog($Owner)
        $result = Receive-Job -Job $job -ErrorAction SilentlyContinue | Select-Object -Last 1
        if ($result -and $null -ne $result.Ok) { return $result }
        return [PSCustomObject]@{ Ok = $false; Text = 'Maintenance ended without a result. Check router service status before trying again.' }
    } finally {
        $timer.Dispose()
        $dialog.Dispose()
        Remove-Job -Job $job -ErrorAction SilentlyContinue
    }
}

function Show-RouterMessage([string]$Text, [string]$Title) {
    [void](Show-RouterDialog $Text $Title '' $form)
}

if ($Mode -eq 'updates') {
    $result = Read-RouterResult 'check-update'
    $last = Read-RouterResult 'update-status'
    $text = "$($result.Text)`r`n`r`nLast result: $($last.Text)"
    if ($result.Ok -and $result.Text -match '^SPARK Router (\S+) is available\.') {
        $approvedVersion = $Matches[1]
        if (Show-RouterDialog "$text`r`n`r`nInstall this update now?" 'SPARK Router Updates' 'Install Update') {
            $installation = Read-RouterResult 'install-update' $approvedVersion
            Show-RouterMessage $installation.Text 'SPARK Router Updates'
        }
    } else {
        Show-RouterMessage $text 'SPARK Router Updates'
    }
    exit
}

if ($Mode -eq 'update-settings') {
    $result = Read-RouterResult 'update-settings'
    if (-not $result.Ok) {
        Show-RouterMessage $result.Text 'Update Settings'
        exit
    }
    $settings = $result.Text | ConvertFrom-Json
    $dialog = New-Object Windows.Forms.Form
    $dialog.Text = 'Update Settings'
    $dialog.StartPosition = 'CenterScreen'
    $dialog.FormBorderStyle = 'FixedDialog'
    $dialog.MaximizeBox = $false
    $dialog.MinimizeBox = $false
    $dialog.ClientSize = New-Object Drawing.Size(420, 326)
    $dialog.Padding = New-Object Windows.Forms.Padding(16)
    Set-RouterFormTheme $dialog

    $header = New-RouterDialogHeader 'Update Settings'
    $modeLabel = New-Object Windows.Forms.Label
    $modeLabel.Text = 'Update mode'
    $modeLabel.Location = New-Object Drawing.Point(16, 69)
    $modeLabel.AutoSize = $true
    $updateModes = New-Object Windows.Forms.Panel
    $updateModes.Location = New-Object Drawing.Point(151, 63)
    $updateModes.Size = New-Object Drawing.Size(253, 78)
    $modeLabels = [ordered]@{
        automatic = 'Install automatically'
        approval = 'Download and require approval'
        disabled = 'Disable scheduled updates'
    }
    $activeMode = if (-not $settings.automatic) { 'disabled' } elseif ($settings.requireApproval) { 'approval' } else { 'automatic' }
    foreach ($key in $modeLabels.Keys) {
        $option = New-Object Windows.Forms.RadioButton
        $option.Text = $modeLabels[$key]
        $option.Tag = $key
        $option.Location = New-Object Drawing.Point(0, (26 * $updateModes.Controls.Count))
        $option.AutoSize = $true
        $option.ForeColor = $script:RouterTheme.Text
        $updateModes.Controls.Add($option)
        $option.Checked = $key -eq $activeMode
    }

    $timeLabel = New-Object Windows.Forms.Label
    $timeLabel.Text = 'Local time (HH:mm)'
    $timeLabel.Location = New-Object Drawing.Point(16, 158)
    $timeLabel.AutoSize = $true
    $time = New-Object Windows.Forms.TextBox
    $time.Location = New-Object Drawing.Point(9, 6)
    $time.Width = 63
    $time.BorderStyle = 'None'
    $time.MaxLength = 5
    $time.BackColor = $script:RouterTheme.Surface
    $time.ForeColor = $script:RouterTheme.Text
    $time.Text = $settings.updateTime

    $timeField = New-Object Windows.Forms.Panel
    $timeField.Location = New-Object Drawing.Point(151, 151)
    $timeField.Size = New-Object Drawing.Size(82, 27)
    $timeField.Add_Paint({
        param($sender, $eventArgs)
        $bounds = $sender.ClientRectangle
        $bounds.Inflate(-1, -1)
        $shape = New-SparkRoundedPath $bounds 6
        $fill = New-Object Drawing.SolidBrush($script:RouterTheme.Surface)
        $pen = New-Object Drawing.Pen([Drawing.ColorTranslator]::FromHtml('#A8ADBD'))
        try {
            $eventArgs.Graphics.SmoothingMode = 'AntiAlias'
            $eventArgs.Graphics.FillPath($fill, $shape)
            $eventArgs.Graphics.DrawPath($pen, $shape)
        } finally {
            $pen.Dispose()
            $fill.Dispose()
            $shape.Dispose()
        }
    })
    $timeField.Controls.Add($time)

    $hint = New-Object Windows.Forms.Label
    $hint.Location = New-Object Drawing.Point(16, 199)
    $hint.Size = New-Object Drawing.Size(388, 31)
    $hint.Text = 'Approval mode waits for Install Update in Check for Updates.'

    $readiness = New-Object Windows.Forms.Label
    $readiness.Location = New-Object Drawing.Point(16, 233)
    $readiness.Size = New-Object Drawing.Size(388, 45)
    $readiness.Text = $settings.readinessMessage
    $readiness.ForeColor = if ($settings.ready -or -not $settings.automatic) { $script:RouterTheme.Text } else { [Drawing.Color]::DarkOrange }

    $cancel = New-Object Windows.Forms.Button
    $cancel.Location = New-Object Drawing.Point(16, 282)
    $cancel.Text = 'Cancel'
    $cancel.DialogResult = 'Cancel'
    Set-RouterButtonTheme $cancel
    $save = New-Object Windows.Forms.Button
    $save.Location = New-Object Drawing.Point(282, 282)
    $save.Width = 122
    $save.Text = 'Save Settings'
    Set-RouterButtonTheme $save
    $save.BackColor = $script:RouterTheme.Accent
    $save.ForeColor = $script:RouterTheme.Background
    $save.Add_Click({
        if ($time.Text -cnotmatch '^(?:[01][0-9]|2[0-3]):[0-5][0-9]$') {
            Show-RouterMessage 'Enter a local time in 24-hour HH:mm format, for example 22:30.' 'Update Settings'
            $time.Focus() | Out-Null
            return
        }
        $selectedMode = ($updateModes.Controls | Where-Object { $_.Checked }).Tag
        $saved = Read-RouterResult 'save-update-settings' $selectedMode $time.Text
        if ($saved.Ok) {
            $dialog.DialogResult = 'OK'
        } else {
            Show-RouterMessage $saved.Text 'Could not save update settings'
        }
    })
    $dialog.Controls.AddRange(@($header, $modeLabel, $updateModes, $timeLabel, $timeField, $hint, $readiness, $cancel, $save))
    $dialog.AcceptButton = $save
    $dialog.CancelButton = $cancel
    try {
        [void]$dialog.ShowDialog()
    } finally {
        $dialog.Dispose()
    }
    exit
}

if ($Mode -eq 'support-logs') {
    $result = Read-RouterResult 'support-list'
    if (-not $result.Ok) {
        Show-RouterMessage $result.Text 'Could not list logs'
        exit 1
    }
    try {
        # Read the array as an object property so Windows PowerShell 5 preserves each log entry.
        $response = ConvertFrom-Json -InputObject ('{"items":' + $result.Text + '}') -ErrorAction Stop
        $logs = @($response.items | Where-Object { $_.filename })
    } catch {
        Show-RouterMessage 'The router returned an unreadable log list.' 'Could not list logs'
        exit 1
    }
    if ($logs.Count -eq 0) {
        Show-RouterMessage 'No local router log files were found.' 'Router Logs'
        exit
    }
    $picker = New-Object Windows.Forms.Form
    Set-RouterFormTheme $picker
    $picker.Padding = New-Object Windows.Forms.Padding(16)
    $picker.Text = 'Choose Logs to Send'
    $picker.StartPosition = 'CenterScreen'
    $picker.ClientSize = New-Object Drawing.Size(600, 380)
    $header = New-RouterDialogHeader $picker.Text
    $hint = New-Object Windows.Forms.Label
    $hint.Dock = 'Fill'
    $hint.ForeColor = $script:RouterTheme.Accent
    $hint.Text = 'Select up to ten logs (3 MB compressed total) to send to tech_support@innovxcare.ai.'
    $choices = New-Object Windows.Forms.FlowLayoutPanel
    $choices.Dock = 'Fill'
    $choices.FlowDirection = 'TopDown'
    $choices.WrapContents = $false
    $choices.AutoScroll = $true
    $choices.BackColor = $script:RouterTheme.Surface
    $choices.Padding = New-Object Windows.Forms.Padding(8)
    foreach ($entry in $logs) {
        $date = ([datetimeoffset]$entry.modified).UtcDateTime.ToString('yyyy-MM-dd')
        $choice = New-Object Windows.Forms.CheckBox
        $choice.Text = "$date    $($entry.filename)"
        $choice.Tag = [string]$entry.filename
        $choice.ForeColor = $script:RouterTheme.Text
        $choice.BackColor = $script:RouterTheme.Surface
        $choice.FlatStyle = 'Flat'
        $choice.Appearance = 'Button'
        $choice.AutoSize = $true
        $choice.Padding = New-Object Windows.Forms.Padding(20, 3, 4, 3)
        $choice.Add_Paint({
            param($sender, $eventArgs)
            # Retain native checkbox keyboard and accessibility behavior while drawing a flat check.
            $graphics = $eventArgs.Graphics
            $background = New-Object Drawing.SolidBrush($sender.BackColor)
            try {
                $graphics.FillRectangle($background, $sender.ClientRectangle)
            } finally {
                $background.Dispose()
            }
            $size = [Math]::Round(13 * $graphics.DpiX / 96)
            $top = [Math]::Floor(($sender.ClientSize.Height - $size) / 2)
            $graphics.DrawRectangle([Drawing.Pens]::White, 1, $top, $size, $size)
            if ($sender.Checked) {
                $graphics.DrawLine([Drawing.Pens]::White, 3, ($top + $size * 0.50), (1 + $size * 0.42), ($top + $size * 0.76))
                $graphics.DrawLine([Drawing.Pens]::White, (1 + $size * 0.42), ($top + $size * 0.76), (1 + $size * 0.84), ($top + $size * 0.26))
            }
            $left = $size + 9
            $labelBounds = New-Object Drawing.Rectangle($left, 0, ($sender.ClientSize.Width - $left), $sender.ClientSize.Height)
            $flags = [Windows.Forms.TextFormatFlags]'Left, VerticalCenter, SingleLine, NoPrefix, NoPadding'
            [Windows.Forms.TextRenderer]::DrawText($graphics, $sender.Text, $sender.Font, $labelBounds, $sender.ForeColor, $flags)
            if ($sender.Focused) { [Windows.Forms.ControlPaint]::DrawFocusRectangle($graphics, $labelBounds, $sender.ForeColor, $sender.BackColor) }
        })
        $choice.Add_CheckedChanged({
            $count = @($choices.Controls | Where-Object { $_.Checked }).Count
            $send.Enabled = $count -ge 1 -and $count -le 10
        })
        $choices.Controls.Add($choice)
    }
    $actions = New-Object Windows.Forms.TableLayoutPanel
    $actions.Dock = 'Bottom'
    $actions.ColumnCount = 2
    [void]$actions.ColumnStyles.Add((New-Object Windows.Forms.ColumnStyle('Percent', 50)))
    [void]$actions.ColumnStyles.Add((New-Object Windows.Forms.ColumnStyle('Percent', 50)))
    $actions.Padding = New-Object Windows.Forms.Padding(0, 8, 0, 0)
    $send = New-Object Windows.Forms.Button
    $send.Text = 'Send Selected Logs'
    $send.AutoSize = $true
    $cancel = New-Object Windows.Forms.Button
    $cancel.Text = 'Cancel'
    $cancel.DialogResult = 'Cancel'
    Set-RouterButtonTheme $send
    Set-RouterButtonTheme $cancel
    $send.BackColor = $script:RouterTheme.Accent
    $send.ForeColor = $script:RouterTheme.Background
    $send.Anchor = 'Right'
    $send.Enabled = $false
    $cancel.Anchor = 'Left'
    $actions.Controls.Add($cancel, 0, 0)
    $actions.Controls.Add($send, 1, 0)
    $layout = New-Object Windows.Forms.TableLayoutPanel
    $layout.Dock = 'Fill'
    $layout.ColumnCount = 1
    $layout.RowCount = 4
    foreach ($height in @(48, 32)) {
        [void]$layout.RowStyles.Add((New-Object Windows.Forms.RowStyle('Absolute', $height)))
    }
    [void]$layout.RowStyles.Add((New-Object Windows.Forms.RowStyle('Percent', 100)))
    [void]$layout.RowStyles.Add((New-Object Windows.Forms.RowStyle('Absolute', 54)))
    $header.Dock = 'Fill'
    $actions.Dock = 'Fill'
    $layout.Controls.Add($header, 0, 0)
    $layout.Controls.Add($hint, 0, 1)
    $layout.Controls.Add($choices, 0, 2)
    $layout.Controls.Add($actions, 0, 3)
    $picker.Controls.Add($layout)
    $picker.CancelButton = $cancel
    $send.Add_Click({
        $chosen = @($choices.Controls | Where-Object { $_.Checked } | ForEach-Object { [string]$_.Tag })
        if ($chosen.Count -lt 1 -or $chosen.Count -gt 10) {
            Show-RouterMessage 'Select between one and ten log files.' 'Router Logs'
            return
        }
        $message = ($chosen -join [Environment]::NewLine) + "`r`n`r`nEmail these compressed log files to tech_support@innovxcare.ai?"
        if (-not (Show-RouterDialog $message 'Send Router Logs?' 'Send Logs')) { return }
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
Set-RouterFormTheme $form
$form.Padding = New-Object Windows.Forms.Padding(16)
$form.Text = 'DICOM Connections'
$form.StartPosition = 'CenterScreen'
$form.Size = New-Object Drawing.Size(812, 430)
$form.MinimumSize = New-Object Drawing.Size(690, 300)

$grid = New-Object Windows.Forms.DataGridView
Set-RouterGridButtonTheme $grid
$grid.Dock = 'Fill'
$grid.AutoSizeColumnsMode = 'Fill'
$grid.ScrollBars = 'Vertical'
$grid.AllowUserToAddRows = $false
$grid.AllowUserToDeleteRows = $false
$grid.StandardTab = $false
$grid.EditMode = 'EditOnEnter'
$grid.SelectionMode = 'CellSelect'
$grid.MultiSelect = $false
$grid.BackgroundColor = $script:RouterTheme.Surface
$grid.GridColor = $script:RouterTheme.Border
$grid.BorderStyle = 'None'
$grid.CellBorderStyle = 'SingleHorizontal'
$grid.ColumnHeadersBorderStyle = 'None'
$grid.EnableHeadersVisualStyles = $false
$grid.ColumnHeadersDefaultCellStyle.BackColor = $script:RouterTheme.Button
$grid.ColumnHeadersDefaultCellStyle.ForeColor = $script:RouterTheme.Accent
$grid.DefaultCellStyle.BackColor = $script:RouterTheme.Surface
$grid.DefaultCellStyle.ForeColor = $script:RouterTheme.Text
$grid.DefaultCellStyle.SelectionBackColor = $script:RouterTheme.Border
$grid.DefaultCellStyle.SelectionForeColor = $script:RouterTheme.Text
$grid.ColumnHeadersDefaultCellStyle.SelectionForeColor = $script:RouterTheme.Accent
$grid.ColumnHeadersDefaultCellStyle.SelectionBackColor = $script:RouterTheme.Button
$grid.RowHeadersVisible = $false
$columnSizing = [ordered]@{
    Name = @(125, 155)
    'AE Title' = @(86, 100)
    'IP or Hostname' = @(116, 170)
    Port = @(46, 54)
    Result = @(83, 100)
    Test = @(45, 58)
    Help = @(40, 48)
    Remove = @(55, 62)
}
foreach ($column in $columnSizing.Keys) {
    [void]$grid.Columns.Add($column, $column)
    $grid.Columns[$column].MinimumWidth = $columnSizing[$column][0]
    $grid.Columns[$column].FillWeight = $columnSizing[$column][1]
    $grid.Columns[$column].Resizable = 'False'
    $grid.Columns[$column].SortMode = 'NotSortable'
}
foreach ($column in @('Result', 'Test', 'Help', 'Remove')) { $grid.Columns[$column].ReadOnly = $true }

function Add-ModalityRow($Values) {
    $index = $grid.Rows.Add($Values[0], $Values[1], $Values[2], $Values[3])
    $row = $grid.Rows[$index]
    $testCell = New-Object Windows.Forms.DataGridViewButtonCell
    $testCell.Value = 'Test'
    $testCell.ToolTipText = 'Test DICOM connection'
    $row.Cells['Test'] = $testCell
    $row.Cells['Help'] = New-ConnectionHelpCell 'Verify' $Values[0] ''
    $trash = New-Object Windows.Forms.DataGridViewButtonCell
    $trash.Value = [char]::ConvertFromUtf32(0x1F5D1) + [char]0xFE0E
    $trash.Style.ForeColor = [Drawing.Color]::LightSalmon
    $trash.Style.SelectionForeColor = [Drawing.Color]::LightSalmon
    $trash.ToolTipText = 'Remove modality'
    $row.Cells['Remove'] = $trash
    return $row
}

foreach ($entry in $snapshot.entries.PSObject.Properties) {
    $original[$entry.Name] = $entry.Value
    [void](Add-ModalityRow @($entry.Name, $entry.Value[0], $entry.Value[1], $entry.Value[2]))
}

$header = New-Object Windows.Forms.Panel
$header.Dock = 'Top'
$header.Height = 54
$title = New-Object Windows.Forms.Label
$title.Text = 'DICOM Connections'
$title.Font = New-Object Drawing.Font('Segoe UI', 15, [Drawing.FontStyle]::Bold)
$title.TextAlign = 'MiddleCenter'
$title.Dock = 'Fill'
$header.Controls.Add($title)
$logo = New-RouterLogo
$logo.Dock = 'Left'
$logo.Width = 38
$header.Controls.Add($logo)
$add = New-Object Windows.Forms.Button
$add.Dock = 'Right'
$add.Width = 38
$add.AccessibleName = 'Add modality'
Set-RouterButtonTheme $add -IconOnly
$add.ForeColor = $script:RouterTheme.Accent
$add.Add_Paint({
    param($sender, $eventArgs)
    $graphics = $eventArgs.Graphics
    $centerX = [single]($sender.ClientSize.Width / 2)
    $centerY = [single]($sender.ClientSize.Height / 2)
    $radius = [single]([Math]::Min($centerX, $centerY) * 0.67)
    $arm = [single]($radius * 0.43)
    $pen = New-Object Drawing.Pen($sender.ForeColor, ([single]1.5))
    try {
        $graphics.SmoothingMode = 'AntiAlias'
        $graphics.DrawEllipse($pen, ($centerX - $radius), ($centerY - $radius), (2 * $radius), (2 * $radius))
        $graphics.DrawLine($pen, ($centerX - $arm), $centerY, ($centerX + $arm), $centerY)
        $graphics.DrawLine($pen, $centerX, ($centerY - $arm), $centerX, ($centerY + $arm))
    } finally {
        $pen.Dispose()
    }
})
$header.Controls.Add($add)
$title.SendToBack()

$footer = New-Object Windows.Forms.TableLayoutPanel
$footer.Dock = 'Bottom'
$footer.ColumnCount = 2
[void]$footer.ColumnStyles.Add((New-Object Windows.Forms.ColumnStyle('Percent', 50)))
[void]$footer.ColumnStyles.Add((New-Object Windows.Forms.ColumnStyle('Percent', 50)))
$cancel = New-Object Windows.Forms.Button
$cancel.Text = 'Cancel'
$cancel.DialogResult = 'Cancel'
$cancel.Anchor = 'Left'
Set-RouterButtonTheme $cancel
$footer.Controls.Add($cancel, 0, 0)
$save = New-Object Windows.Forms.Button
$save.Text = 'Save and Restart'
$save.AutoSize = $true
$save.Anchor = 'Right'
Set-RouterButtonTheme $save
$save.BackColor = $script:RouterTheme.Accent
$save.ForeColor = $script:RouterTheme.Background
$save.Enabled = $false
$footer.Controls.Add($save, 1, 0)
$form.CancelButton = $cancel
$layout = New-Object Windows.Forms.TableLayoutPanel
$layout.Dock = 'Fill'
$layout.ColumnCount = 1
$layout.RowCount = 3
[void]$layout.RowStyles.Add((New-Object Windows.Forms.RowStyle('Absolute', 54)))
[void]$layout.RowStyles.Add((New-Object Windows.Forms.RowStyle('Percent', 100)))
[void]$layout.RowStyles.Add((New-Object Windows.Forms.RowStyle('Absolute', 54)))
$header.Dock = 'Fill'
$footer.Dock = 'Fill'
$layout.Controls.Add($header, 0, 0)
$layout.Controls.Add($grid, 0, 1)
$layout.Controls.Add($footer, 0, 2)
$form.Controls.Add($layout)

function Test-SavedModality($Row) {
    $cells = $Row.Cells
    $id = [string]$cells[0].Value
    $saved = $original[$id]
    return [bool]($saved -and $cells[0].Value -cin @($original.Keys) -and
        $saved[0] -ceq [string]$cells[1].Value -and $saved[1] -ceq [string]$cells[2].Value -and
        [string]$saved[2] -ceq [string]$cells[3].Value)
}

function Update-ModalitySaveState {
    $names = [System.Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal)
    $edited = $grid.Rows.Count -ne $original.Count
    foreach ($row in $grid.Rows) {
        if (-not $names.Add([string]$row.Cells[0].Value) -or -not (Test-SavedModality $row)) { $edited = $true; break }
    }
    $save.Enabled = $edited
}

$add.Add_Click({
    [void]$grid.EndEdit()
    $row = Add-ModalityRow @('', '', '', '104')
    $grid.CurrentCell = $row.Cells[0]
    [void]$grid.BeginEdit($true)
    Update-ModalitySaveState
})
$draftChanged = [System.EventHandler]{
    param($sender, $eventArgs)
    Update-ModalitySaveState
    if ($grid.CurrentCell -and $sender.Text -cne [string]$grid.CurrentCell.Value) { $save.Enabled = $true }
}
$grid.Add_EditingControlShowing({
    param($sender, $eventArgs)
    if ($eventArgs.Control -is [Windows.Forms.TextBox]) {
        $eventArgs.CellStyle.BackColor = $script:RouterTheme.Surface
        $eventArgs.CellStyle.ForeColor = $script:RouterTheme.Text
        $eventArgs.Control.BorderStyle = 'None'
        $eventArgs.Control.BackColor = $script:RouterTheme.Surface
        $eventArgs.Control.ForeColor = $script:RouterTheme.Text
        $eventArgs.Control.remove_TextChanged($draftChanged)
        $eventArgs.Control.add_TextChanged($draftChanged)
    }
})
$grid.Add_CellEndEdit({ Update-ModalitySaveState })
$grid.Add_CellValueChanged({
    param($sender, $eventArgs)
    if ($eventArgs.ColumnIndex -lt 0 -or $eventArgs.ColumnIndex -ge 4 -or $eventArgs.RowIndex -lt 0) { return }
    $row = $grid.Rows[$eventArgs.RowIndex]
    $row.Cells['Result'].Value = ''
    $row.Cells['Help'] = New-ConnectionHelpCell 'Verify' ([string]$row.Cells[0].Value) ''
    Update-ModalitySaveState
})
function Get-ModalityPayload {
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
    return @{ Payload = $payload; Entries = $entries }
}

$grid.Add_CellContentClick({
    param($sender, $eventArgs)
    if ($eventArgs.RowIndex -lt 0 -or $eventArgs.ColumnIndex -lt 4) { return }
    [void]$grid.EndEdit()
    $row = $grid.Rows[$eventArgs.RowIndex]
    $cell = $row.Cells[$eventArgs.ColumnIndex]
    if ($cell -isnot [Windows.Forms.DataGridViewButtonCell]) { return }
    switch ($cell.OwningColumn.Name) {
        'Remove' {
            $grid.Rows.Remove($row)
            Update-ModalitySaveState
        }
        'Help' { Show-ConnectionHelp $cell.Tag }
        'Test' {
            $id = [string]$row.Cells[0].Value
            $draft = -not (Test-SavedModality $row)
            $prepared = $null
            if ($draft) {
                if (-not (Show-RouterDialog 'This saves all pending modality changes and restarts the router before testing the selected row.' 'Save and test this modality?' 'Save, Restart and Test')) { return }
                $prepared = Get-ModalityPayload
                if (-not $prepared) { return }
                $id = $id.Trim()
            }
            $form.UseWaitCursor = $true
            try {
                if ($draft) {
                    $saved = Read-RouterResultWithProgress $form 'save-and-test-modality' $prepared.Payload $id
                    if (-not $saved.Ok) {
                        Show-RouterMessage $saved.Text 'Could Not Save Modalities'
                        return
                    }
                    $response = ConvertFrom-Json -InputObject $saved.Text
                    if (-not $response.revision) {
                        $form.Close()
                        Show-RouterMessage $response.result.detail 'Modalities Saved'
                        return
                    }
                    $snapshot.revision = $response.revision
                    $original.Clear()
                    foreach ($entry in $prepared.Entries.GetEnumerator()) { $original[$entry.Key] = $entry.Value }
                    foreach ($savedRow in $grid.Rows) {
                        $name = ([string]$savedRow.Cells[0].Value).Trim()
                        $savedRow.Cells[0].Value = $name
                        for ($column = 1; $column -lt 4; $column++) {
                            $savedRow.Cells[$column].Value = [string]$original[$name][$column - 1]
                        }
                    }
                    Update-ModalitySaveState
                    $result = $response.result
                } else {
                    $echo = Read-RouterResult 'echo-result' $id
                    $result = if ($echo.Ok) { ConvertFrom-Json -InputObject $echo.Text } else { @{ connected = $null; detail = $echo.Text } }
                }
                $outcome = if ($result.connected -eq $true) { 'Passed' } elseif ($result.connected -eq $false) { 'Failed' } else { 'Unavailable' }
                $status = $row.Cells['Result']
                $status.Value = "$([char]0x25CF) $outcome"
                $status.ToolTipText = $result.detail
                $status.Style.ForeColor = if ($result.connected -eq $true) { [Drawing.Color]::LightGreen } elseif ($result.connected -eq $false) { [Drawing.Color]::LightSalmon } else { [Drawing.Color]::LightGray }
                $row.Cells['Help'] = New-ConnectionHelpCell 'Verify' $id $result.detail
            } finally {
                $form.UseWaitCursor = $false
            }
        }
    }
})

$save.Add_Click({
    $prepared = Get-ModalityPayload
    if (-not $prepared) { return }
    $form.UseWaitCursor = $true
    try {
        $saved = Read-RouterResultWithProgress $form 'save-modalities' $prepared.Payload ''
        if ($saved.Ok) { $form.Close() }
        Show-RouterMessage $(if ($saved.Ok) { 'Orthanc loaded the new modality configuration.' } else { $saved.Text }) 'Save modalities'
    } finally {
        $form.UseWaitCursor = $false
    }
})
[void]$form.ShowDialog()
$form.Dispose()
