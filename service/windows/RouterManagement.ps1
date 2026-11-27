param(
    [Parameter(Mandatory = $true)]
    [ValidateSet('modalities', 'updates', 'support-logs')]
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

function Show-RouterMessage([string]$Text, [string]$Title) {
    [void](Show-RouterDialog $Text $Title)
}

if ($Mode -eq 'updates') {
    $result = Read-RouterResult 'check-update'
    $last = Read-RouterResult 'update-status'
    $text = "$($result.Text)`r`n`r`nLast result: $($last.Text)"
    if ($result.Ok -and $result.Text -like '* is available.*') {
        if (Show-RouterDialog "$text`r`n`r`nInstall this update now?" 'SPARK Router Updates' 'Install Update') {
            $installation = Read-RouterResult 'install-update'
            Show-RouterMessage $installation.Text 'SPARK Router Updates'
        }
    } else {
        Show-RouterMessage $text 'SPARK Router Updates'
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
    Set-RouterFormTheme $picker
    $picker.Padding = New-Object Windows.Forms.Padding(16)
    $picker.Text = 'Choose Logs to Send'
    $picker.StartPosition = 'CenterScreen'
    $picker.ClientSize = New-Object Drawing.Size(600, 380)
    $header = New-RouterDialogHeader $picker.Text
    $hint = New-Object Windows.Forms.Label
    $hint.Dock = 'Top'
    $hint.Height = 34
    $hint.ForeColor = $script:RouterTheme.Accent
    $hint.Text = 'Select up to ten logs to send to tech_support@innovxcare.ai. Dates are in UTC.'
    $choices = New-Object Windows.Forms.CheckedListBox
    $choices.CheckOnClick = $true
    $choices.Dock = 'Fill'
    $choices.BackColor = $script:RouterTheme.Surface
    $choices.ForeColor = $script:RouterTheme.Text
    $choices.HorizontalScrollbar = $true
    foreach ($entry in $logs) {
        $date = ([string]$entry.modified).Split('T')[0]
        [void]$choices.Items.Add("$date    $($entry.filename)")
    }
    $actions = New-Object Windows.Forms.TableLayoutPanel
    $actions.Dock = 'Bottom'
    $actions.Height = 42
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
    $choices.Add_ItemCheck({
        param($sender, $eventArgs)
        # ItemCheck fires before the checked collection reflects the new choice.
        $count = $sender.CheckedItems.Count
        if ($eventArgs.NewValue -eq 'Checked') { $count++ } else { $count-- }
        $send.Enabled = $count -ge 1 -and $count -le 10
    })
    $picker.Controls.Add($choices)
    $picker.Controls.Add($actions)
    $picker.Controls.Add($hint)
    $picker.Controls.Add($header)
    $actions.BringToFront()
    $hint.BringToFront()
    $header.BringToFront()
    $picker.CancelButton = $cancel
    $send.Add_Click({
        $chosen = @($choices.CheckedIndices | ForEach-Object { $logs[$_].filename })
        if ($chosen.Count -lt 1 -or $chosen.Count -gt 10) {
            Show-RouterMessage 'Select between one and ten log files.' 'Router Logs'
            return
        }
        $message = ($chosen -join [Environment]::NewLine) + "`r`n`r`nEmail these original files to tech_support@innovxcare.ai?"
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
$form.MinimumSize = New-Object Drawing.Size(480, 300)

$grid = New-Object Windows.Forms.DataGridView
$grid.Dock = 'Fill'
$grid.AutoSizeColumnsMode = 'None'
$grid.ScrollBars = 'Both'
$grid.AllowUserToAddRows = $false
$grid.AllowUserToDeleteRows = $false
$grid.StandardTab = $false
$grid.EditMode = 'EditOnEnter'
$grid.SelectionMode = 'CellSelect'
$grid.MultiSelect = $false
$grid.BackgroundColor = $script:RouterTheme.Surface
$grid.GridColor = $script:RouterTheme.Border
$grid.BorderStyle = 'None'
$grid.EnableHeadersVisualStyles = $false
$grid.ColumnHeadersDefaultCellStyle.BackColor = $script:RouterTheme.Button
$grid.ColumnHeadersDefaultCellStyle.ForeColor = $script:RouterTheme.Accent
$grid.DefaultCellStyle.BackColor = $script:RouterTheme.Surface
$grid.DefaultCellStyle.ForeColor = $script:RouterTheme.Text
$grid.DefaultCellStyle.SelectionBackColor = $script:RouterTheme.Border
$grid.DefaultCellStyle.SelectionForeColor = $script:RouterTheme.Text
$grid.RowHeadersVisible = $false
$columnWidths = [ordered]@{ Name = 142; 'AE Title' = 118; 'IP or Hostname' = 181; Port = 65; Result = 100; Test = 70; Help = 44; Remove = 52 }
foreach ($column in $columnWidths.Keys) {
    [void]$grid.Columns.Add($column, $column)
    $grid.Columns[$column].Width = $columnWidths[$column]
    $grid.Columns[$column].SortMode = 'NotSortable'
}
foreach ($column in @('Result', 'Test', 'Help', 'Remove')) { $grid.Columns[$column].ReadOnly = $true }

# Keep the test and its result in view at the left edge of a narrow window.
$grid.Columns['Test'].DisplayIndex = 0
$grid.Columns['Result'].DisplayIndex = 1
$grid.Columns['Help'].DisplayIndex = 2

function Add-ModalityRow($Values) {
    $index = $grid.Rows.Add($Values[0], $Values[1], $Values[2], $Values[3])
    $row = $grid.Rows[$index]
    $testCell = New-Object Windows.Forms.DataGridViewButtonCell
    $testCell.Value = "$([char]0x21BB) Test"
    $testCell.ToolTipText = 'Test DICOM connection'
    $row.Cells['Test'] = $testCell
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
$logo = New-Object Windows.Forms.PictureBox
$logo.Dock = 'Left'
$logo.Width = 38
$logo.SizeMode = 'Zoom'
$logo.ImageLocation = Join-Path $PSScriptRoot 'SparkOrange.png'
$header.Controls.Add($logo)
$add = New-Object Windows.Forms.Button
$add.Dock = 'Right'
$add.Width = 38
$add.Text = [string][char]0x2295
$add.Font = New-Object Drawing.Font('Segoe UI Symbol', 20)
$add.AccessibleName = 'Add modality'
Set-RouterButtonTheme $add
$add.ForeColor = $script:RouterTheme.Accent
$add.FlatAppearance.BorderSize = 0
$header.Controls.Add($add)
$title.SendToBack()

$footer = New-Object Windows.Forms.TableLayoutPanel
$footer.Dock = 'Bottom'
$footer.Height = 45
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
$form.Controls.Add($grid)
$form.Controls.Add($footer)
$form.Controls.Add($header)
$header.BringToFront()
$footer.BringToFront()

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
    $eventArgs.Control.remove_TextChanged($draftChanged)
    $eventArgs.Control.add_TextChanged($draftChanged)
})
$grid.Add_CellEndEdit({ Update-ModalitySaveState })
$grid.Add_CellValueChanged({
    param($sender, $eventArgs)
    if ($eventArgs.ColumnIndex -lt 0 -or $eventArgs.ColumnIndex -ge 4 -or $eventArgs.RowIndex -lt 0) { return }
    $row = $grid.Rows[$eventArgs.RowIndex]
    $row.Cells['Result'].Value = ''
    $row.Cells['Help'] = New-Object Windows.Forms.DataGridViewTextBoxCell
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
                    $saved = Read-RouterResult 'save-and-test-modality' $prepared.Payload $id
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
                if ($result.connected -ne $true) { $row.Cells['Help'] = New-ConnectionHelpCell 'Verify' $id $result.detail }
                else { $row.Cells['Help'] = New-Object Windows.Forms.DataGridViewTextBoxCell }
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
        $saved = Read-RouterResult 'save-modalities' $prepared.Payload
        if ($saved.Ok) { $form.Close() }
        Show-RouterMessage $(if ($saved.Ok) { 'Orthanc loaded the new modality configuration.' } else { $saved.Text }) 'Save modalities'
    } finally {
        $form.UseWaitCursor = $false
    }
})
[void]$form.ShowDialog()
$form.Dispose()
