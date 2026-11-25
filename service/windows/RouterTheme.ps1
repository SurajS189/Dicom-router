# Shared by the normal tray process and the elevated management process.
$script:RouterThemeLogo = Join-Path $PSScriptRoot 'SparkOrange.png'
$script:RouterTheme = @{
    Background = [Drawing.ColorTranslator]::FromHtml('#191A36')
    Surface = [Drawing.ColorTranslator]::FromHtml('#232748')
    Button = [Drawing.ColorTranslator]::FromHtml('#303759')
    Border = [Drawing.ColorTranslator]::FromHtml('#505B84')
    Accent = [Drawing.ColorTranslator]::FromHtml('#82D9F8')
    Text = [Drawing.Color]::White
}

function Set-RouterFormTheme($Form) {
    $Form.BackColor = $script:RouterTheme.Background
    $Form.ForeColor = $script:RouterTheme.Text
}

function Set-RouterButtonTheme($Button) {
    $Button.FlatStyle = 'Flat'
    $Button.UseVisualStyleBackColor = $false
    $Button.FlatAppearance.BorderColor = $script:RouterTheme.Border
    $Button.BackColor = $script:RouterTheme.Button
    $Button.ForeColor = $script:RouterTheme.Text
}

function New-RouterDialogHeader([string]$Title) {
    $header = New-Object Windows.Forms.Panel
    $header.Dock = 'Top'
    $header.Height = 48

    $heading = New-Object Windows.Forms.Label
    $heading.Dock = 'Fill'
    $heading.Padding = New-Object Windows.Forms.Padding(36, 0, 36, 8)
    $heading.TextAlign = 'MiddleCenter'
    $heading.Text = $Title
    $heading.Font = New-Object Drawing.Font('Segoe UI', 11, [Drawing.FontStyle]::Bold)
    $header.Controls.Add($heading)

    $logo = New-Object Windows.Forms.PictureBox
    $logo.Location = New-Object Drawing.Point(0, 4)
    $logo.Size = New-Object Drawing.Size(28, 28)
    $logo.SizeMode = 'Zoom'
    $logo.ImageLocation = $script:RouterThemeLogo
    $header.Controls.Add($logo)
    $logo.BringToFront()
    return $header
}

function Show-RouterDialog([string]$Text, [string]$Title, [string]$ConfirmLabel) {
    $dialog = New-Object Windows.Forms.Form
    try {
        Set-RouterFormTheme $dialog
        $dialog.Text = $Title
        $dialog.ClientSize = New-Object Drawing.Size(510, 270)
        $dialog.AutoScaleMode = 'Font'
        $dialog.FormBorderStyle = 'FixedDialog'
        $dialog.StartPosition = 'CenterScreen'
        $dialog.ShowInTaskbar = $false
        $dialog.MaximizeBox = $false
        $dialog.MinimizeBox = $false
        $dialog.TopMost = $true
        $dialog.Padding = New-Object Windows.Forms.Padding(16)

        $message = New-Object Windows.Forms.TextBox
        $message.Multiline = $true
        $message.ReadOnly = $true
        $message.ScrollBars = 'Vertical'
        $message.Dock = 'Fill'
        $message.BackColor = $script:RouterTheme.Surface
        $message.ForeColor = $script:RouterTheme.Text
        $message.Text = $Text

        $actions = New-Object Windows.Forms.FlowLayoutPanel
        $actions.Dock = 'Bottom'
        $actions.Height = 42
        $actions.FlowDirection = 'RightToLeft'
        $actions.Padding = New-Object Windows.Forms.Padding(0, 8, 0, 0)
        if ($ConfirmLabel) {
            $confirm = New-Object Windows.Forms.Button
            $confirm.Text = $ConfirmLabel
            $confirm.AutoSize = $true
            $confirm.DialogResult = 'OK'
            Set-RouterButtonTheme $confirm
            $confirm.FlatAppearance.BorderColor = $script:RouterTheme.Accent
            $actions.Controls.Add($confirm)
        }

        $close = New-Object Windows.Forms.Button
        $close.Text = if ($ConfirmLabel) { 'Cancel' } else { 'Close' }
        $close.AutoSize = $true
        $close.DialogResult = 'Cancel'
        Set-RouterButtonTheme $close
        $actions.Controls.Add($close)
        $header = New-RouterDialogHeader $Title
        $dialog.Controls.Add($message)
        $dialog.Controls.Add($actions)
        $dialog.Controls.Add($header)
        $actions.BringToFront()
        $header.BringToFront()
        $dialog.CancelButton = $close
        $dialog.AcceptButton = $close
        $dialog.ActiveControl = $close
        return $dialog.ShowDialog() -eq [Windows.Forms.DialogResult]::OK
    } finally {
        $dialog.Dispose()
    }
}

function Show-ConnectionHelp($HelpInfo) {
    if ($HelpInfo.Check -eq 'Cloud') {
        $explanation = 'The router has not verified that it can connect and authenticate to SPARK Cloud.'
        $checklist = @'
1. Download the router configuration from SPARK CS Portal. Select the correct environment and confirm that the router username and password are current.
2. Update the computer's trusted certificates. If antivirus or TLS inspection blocks the connection, ask IT to allow HTTPS to the configured SPARK API host.
'@
    } else {
        $explanation = if ($HelpInfo.Check -eq 'Ping') {
            'The router has not received an ICMP reply. Some devices block ping even when DICOM works.'
        } else {
            'The router has not verified the DICOM connection to this modality.'
        }
        $checklist = @'
1. Confirm both machines have stable IP addresses (static or DHCP reservations). Verify the IP address, AE Title, and DICOM port configured on both sides.
2. Check the subnet mask and confirm the machines are on the same subnet or have a route between them. The first three IPv4 octets match on a /24 subnet.
3. Ask IT to allow the router’s configured DICOM listening port (4242 by default) and allow outbound traffic to the modality’s DICOM port.
4. If antivirus intrusion detection blocks DICOM, ask IT for an exception scoped to the router, modality, and DICOM port.
'@
    }
    $checklist = $checklist -replace '\r?\n', "`r`n"
    $message = (@($explanation, $HelpInfo.Detail, $checklist) | Where-Object { $_ }) -join "`r`n`r`n"
    [void](Show-RouterDialog $message "Troubleshoot $($HelpInfo.Check) - $($HelpInfo.Endpoint)")
}

function New-ConnectionHelpCell([string]$Check, [string]$Endpoint, [string]$Detail) {
    $cell = New-Object Windows.Forms.DataGridViewButtonCell
    $cell.Value = '?'
    $cell.ToolTipText = "Troubleshoot $Check - $Endpoint"
    $cell.Tag = @{ Check = $Check; Endpoint = $Endpoint; Detail = $Detail }
    return $cell
}
