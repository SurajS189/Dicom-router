# Shared by the normal tray process and the elevated management process.
$script:RouterThemeLogo = Join-Path $PSScriptRoot 'SparkOrange-ui.png'
$script:RouterTheme = @{
    Background = [Drawing.ColorTranslator]::FromHtml('#191A36')
    Surface = [Drawing.ColorTranslator]::FromHtml('#232748')
    Button = [Drawing.ColorTranslator]::FromHtml('#284D89')
    Border = [Drawing.ColorTranslator]::FromHtml('#505B84')
    Accent = [Drawing.ColorTranslator]::FromHtml('#82D9F8')
    Text = [Drawing.Color]::White
}

function Set-RouterFormTheme($Form) {
    $Form.BackColor = $script:RouterTheme.Background
    $Form.ForeColor = $script:RouterTheme.Text
}

function New-SparkRoundedPath([Drawing.Rectangle]$Bounds, [int]$Radius) {
    $path = New-Object Drawing.Drawing2D.GraphicsPath
    $diameter = [Math]::Min(2 * $Radius, [Math]::Min($Bounds.Width, $Bounds.Height))
    $right = $Bounds.Right - $diameter
    $bottom = $Bounds.Bottom - $diameter
    $path.AddArc($Bounds.Left, $Bounds.Top, $diameter, $diameter, 180, 90)
    $path.AddArc($right, $Bounds.Top, $diameter, $diameter, 270, 90)
    $path.AddArc($right, $bottom, $diameter, $diameter, 0, 90)
    $path.AddArc($Bounds.Left, $bottom, $diameter, $diameter, 90, 90)
    $path.CloseFigure()
    return $path
}

function Update-SparkButtonRegion($Button) {
    if ($Button.Width -lt 2 -or $Button.Height -lt 2) { return }
    $shape = New-SparkRoundedPath $Button.ClientRectangle 7
    try {
        $oldRegion = $Button.Region
        $Button.Region = New-Object Drawing.Region($shape)
        if ($oldRegion) { $oldRegion.Dispose() }
    } finally {
        $shape.Dispose()
    }
}

function Set-RouterGridButtonTheme($Grid) {
    # With the paint inset, a 28 px row leaves a 24 px button face.
    $Grid.RowTemplate.Height = 28
    $Grid.Add_CellPainting({
        param($sender, $eventArgs)
        if ($eventArgs.RowIndex -lt 0 -or $eventArgs.ColumnIndex -lt 0) { return }
        $cell = $sender.Rows[$eventArgs.RowIndex].Cells[$eventArgs.ColumnIndex]
        if ($cell -isnot [Windows.Forms.DataGridViewButtonCell]) { return }

        $bounds = $eventArgs.CellBounds
        $bounds.Inflate(-3, -2)
        if ($bounds.Width -lt 2 -or $bounds.Height -lt 2) { return }
        $eventArgs.PaintBackground($eventArgs.ClipBounds, $true)
        $shape = New-SparkRoundedPath $bounds 6
        $focused = $sender.Focused -and $sender.CurrentCell -eq $cell
        $outline = if ($focused) { $script:RouterTheme.Accent } else { $script:RouterTheme.Text }
        $pen = New-Object Drawing.Pen($outline)
        $previous = $eventArgs.Graphics.SmoothingMode
        try {
            $eventArgs.Graphics.SmoothingMode = 'AntiAlias'
            $eventArgs.Graphics.DrawPath($pen, $shape)
            $glyph = [string]$eventArgs.FormattedValue
            if ($glyph -eq [string][char]0x21BB) {
                # Draw a refresh arrow so its size and placement don't depend on font fallback.
                $centerX = [single]($bounds.Left + $bounds.Width / 2)
                $centerY = [single]($bounds.Top + $bounds.Height / 2)
                $radius = [single]([Math]::Min($bounds.Width, $bounds.Height) * 0.27)
                $arrowPen = New-Object Drawing.Pen($script:RouterTheme.Text, ([single]($radius / 3.5)))
                $arrowPen.StartCap = 'Round'
                $arrowPen.EndCap = 'Round'
                $arrowPen.LineJoin = 'Round'
                try {
                    $eventArgs.Graphics.DrawArc($arrowPen, ($centerX - $radius), ($centerY - $radius), (2 * $radius), (2 * $radius), 12, 296)
                    $cornerX = $centerX + 0.62 * $radius
                    $cornerY = $centerY - 0.79 * $radius
                    $head = @(
                        [Drawing.PointF]::new($cornerX, $cornerY - 0.52 * $radius)
                        [Drawing.PointF]::new($cornerX, $cornerY)
                        [Drawing.PointF]::new($cornerX - 0.52 * $radius, $cornerY)
                    )
                    $eventArgs.Graphics.DrawLines($arrowPen, [Drawing.PointF[]]$head)
                } finally {
                    $arrowPen.Dispose()
                }
            } else {
                $color = if ($cell.Style.ForeColor.IsEmpty) { $script:RouterTheme.Text } else { $cell.Style.ForeColor }
                $flags = [Windows.Forms.TextFormatFlags]'HorizontalCenter, VerticalCenter, NoPrefix, SingleLine, NoPadding'
                $font = $eventArgs.CellStyle.Font
                if ($glyph -eq '?') { $font = New-Object Drawing.Font('Segoe UI', 11, [Drawing.FontStyle]::Bold) }
                try {
                    [Windows.Forms.TextRenderer]::DrawText($eventArgs.Graphics, $glyph, $font, $bounds, $color, $flags)
                } finally {
                    if ($glyph -eq '?') { $font.Dispose() }
                }
            }
            $eventArgs.Handled = $true
        } finally {
            $eventArgs.Graphics.SmoothingMode = $previous
            $pen.Dispose()
            $shape.Dispose()
        }
    })
}

function Set-RouterButtonTheme($Button, [switch]$IconOnly) {
    $Button.FlatStyle = 'Flat'
    $Button.UseVisualStyleBackColor = $false
    $Button.MinimumSize = New-Object Drawing.Size(0, 28)
    $Button.FlatAppearance.BorderSize = 0
    $Button.FlatAppearance.BorderColor = $script:RouterTheme.Text
    $Button.BackColor = [Drawing.Color]::Transparent
    $Button.ForeColor = $script:RouterTheme.Text
    $Button.TextAlign = 'MiddleCenter'
    $Button.FlatAppearance.MouseOverBackColor = $script:RouterTheme.Border
    if ($IconOnly) { return }

    # Let WinForms draw the label and handle input. Paint the rounded outline over it.
    $Button.Add_Paint({
        param($sender, $eventArgs)
        $bounds = $sender.ClientRectangle
        $bounds.Inflate(-1, -1)
        if ($bounds.Width -lt 2 -or $bounds.Height -lt 2) { return }
        $shape = New-SparkRoundedPath $bounds 7
        $color = if ($sender.Enabled) { $sender.FlatAppearance.BorderColor } else { [Drawing.Color]::FromArgb(115, 255, 255, 255) }
        $pen = New-Object Drawing.Pen($color)
        $previous = $eventArgs.Graphics.SmoothingMode
        try {
            $eventArgs.Graphics.SmoothingMode = 'AntiAlias'
            $eventArgs.Graphics.DrawPath($pen, $shape)
        } finally {
            $eventArgs.Graphics.SmoothingMode = $previous
            $pen.Dispose()
            $shape.Dispose()
        }
    })
    $Button.Add_SizeChanged({ param($sender, $eventArgs) Update-SparkButtonRegion $sender })
    Update-SparkButtonRegion $Button
}

function New-RouterLogo {
    $logo = New-Object Windows.Forms.Panel
    if (-not (Test-Path -LiteralPath $script:RouterThemeLogo)) { return $logo }

    # Keep an in-memory copy so the image file can be replaced during an update.
    $stream = New-Object IO.MemoryStream(,[IO.File]::ReadAllBytes($script:RouterThemeLogo))
    try {
        $image = [Drawing.Image]::FromStream($stream)
        try {
            $logo.Tag = [Drawing.Bitmap]::new($image)
        } finally {
            $image.Dispose()
        }
    } finally {
        $stream.Dispose()
    }
    $logo.Add_Paint({
        param($sender, $eventArgs)
        $size = [Math]::Min($sender.ClientSize.Width, $sender.ClientSize.Height)
        $bounds = New-Object Drawing.Rectangle(0, 0, $size, $size)
        $eventArgs.Graphics.InterpolationMode = 'HighQualityBicubic'
        $eventArgs.Graphics.PixelOffsetMode = 'HighQuality'
        $eventArgs.Graphics.DrawImage($sender.Tag, $bounds)
    })
    $logo.Add_Disposed({ param($sender, $eventArgs) $sender.Tag.Dispose() })
    return $logo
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

    $logo = New-RouterLogo
    $logo.Location = New-Object Drawing.Point(0, 4)
    $logo.Size = New-Object Drawing.Size(28, 28)
    $header.Controls.Add($logo)
    $logo.BringToFront()
    return $header
}

function Set-RouterTextScroll($State, [int]$Offset) {
    $State.Offset = [Math]::Max(0, [Math]::Min($State.Maximum, $Offset))
    $State.Message.Top = -$State.Offset
    $State.Track.Invalidate()
}

function Get-RouterScrollThumb($State) {
    $height = $State.Track.ClientSize.Height
    if ($State.Maximum -le 0 -or $height -le 1) { return [Drawing.Rectangle]::Empty }
    $thumbHeight = [int][Math]::Min($height, [Math]::Max(20, $height * $height / $State.Message.Height))
    $top = [int](($height - $thumbHeight) * $State.Offset / $State.Maximum)
    return [Drawing.Rectangle]::new(2, $top, $State.Track.ClientSize.Width - 4, $thumbHeight)
}

function New-RouterDialogText([string]$Text) {
    $viewport = New-Object Windows.Forms.Panel
    $viewport.Dock = 'Fill'
    $viewport.BackColor = $script:RouterTheme.Surface

    $message = New-Object Windows.Forms.TextBox
    $message.Multiline = $true
    $message.ReadOnly = $true
    $message.BorderStyle = 'None'
    $message.ScrollBars = 'None'
    $message.BackColor = $script:RouterTheme.Surface
    $message.ForeColor = $script:RouterTheme.Text
    $message.Text = if ([string]::IsNullOrWhiteSpace($Text)) { 'No additional details were returned.' } else { $Text }

    $track = New-Object Windows.Forms.Panel
    $track.Dock = 'Right'
    $track.Width = 11
    $track.TabStop = $false
    $track.Visible = $false
    $track.BackColor = $viewport.BackColor
    $state = @{ Message = $message; Track = $track; Offset = 0; Maximum = 0; GrabY = $null }
    $viewport.Tag = $state
    $message.Tag = $state
    $track.Tag = $state
    $viewport.Controls.Add($message)
    $viewport.Controls.Add($track)
    $track.BringToFront()

    $viewport.Add_SizeChanged({
        param($sender, $eventArgs)
        $state = $sender.Tag
        $height = $sender.ClientSize.Height
        $width = $sender.ClientSize.Width
        if ($width -lt 1 -or $height -lt 1) { return }
        $flags = [Windows.Forms.TextFormatFlags]'WordBreak, TextBoxControl, NoPrefix'
        # Measure at full width first so the scrollbar's own gutter cannot cause overflow.
        $size = [Windows.Forms.TextRenderer]::MeasureText($state.Message.Text, $state.Message.Font, [Drawing.Size]::new($width, 0), $flags)
        $overflow = $size.Height -gt $height
        $state.Track.Visible = $overflow
        $contentHeight = $height
        if ($overflow) {
            $width = [Math]::Max(1, $width - $state.Track.Width - 2)
            $size = [Windows.Forms.TextRenderer]::MeasureText($state.Message.Text, $state.Message.Font, [Drawing.Size]::new($width, 0), $flags)
            $contentHeight = $size.Height + 4
        }
        $state.Maximum = $contentHeight - $height
        $state.Message.Size = [Drawing.Size]::new($width, $contentHeight)
        Set-RouterTextScroll $state $state.Offset
    })
    $wheel = [Windows.Forms.MouseEventHandler]{
        param($sender, $eventArgs)
        $state = $sender.Tag
        $step = [int]($state.Message.Font.Height * 3 * $eventArgs.Delta / 120)
        Set-RouterTextScroll $state ($state.Offset - $step)
        if ($eventArgs -is [Windows.Forms.HandledMouseEventArgs]) { $eventArgs.Handled = $true }
    }
    $viewport.Add_MouseWheel($wheel)
    $message.Add_MouseWheel($wheel)
    $track.Add_MouseWheel($wheel)
    $message.Add_KeyDown({
        param($sender, $eventArgs)
        $state = $sender.Tag
        $offset = switch ($eventArgs.KeyCode) {
            'PageUp' { $state.Offset - $state.Track.Height }
            'PageDown' { $state.Offset + $state.Track.Height }
            default { return }
        }
        Set-RouterTextScroll $state $offset
        $eventArgs.SuppressKeyPress = $true
    })
    $track.Add_Paint({
        param($sender, $eventArgs)
        $thumb = Get-RouterScrollThumb $sender.Tag
        if ($thumb.IsEmpty) { return }
        $shape = New-SparkRoundedPath $thumb 4
        $brush = New-Object Drawing.SolidBrush([Drawing.ColorTranslator]::FromHtml('#868999'))
        try {
            $eventArgs.Graphics.SmoothingMode = 'AntiAlias'
            $eventArgs.Graphics.FillPath($brush, $shape)
        } finally {
            $brush.Dispose()
            $shape.Dispose()
        }
    })
    $track.Add_MouseDown({
        param($sender, $eventArgs)
        if ($eventArgs.Button -ne 'Left') { return }
        $state = $sender.Tag
        $thumb = Get-RouterScrollThumb $state
        if ($thumb.IsEmpty) { return }
        if ($thumb.Contains($eventArgs.Location)) {
            $state.GrabY = $eventArgs.Y - $thumb.Top
            $sender.Capture = $true
        } else {
            $step = if ($eventArgs.Y -lt $thumb.Top) { -$sender.Height } else { $sender.Height }
            Set-RouterTextScroll $state ($state.Offset + $step)
        }
    })
    $track.Add_MouseMove({
        param($sender, $eventArgs)
        $state = $sender.Tag
        if (-not $sender.Capture -or $null -eq $state.GrabY) { return }
        $thumb = Get-RouterScrollThumb $state
        $travel = $sender.ClientSize.Height - $thumb.Height
        if ($travel -gt 0) {
            Set-RouterTextScroll $state ([int](($eventArgs.Y - $state.GrabY) * $state.Maximum / $travel))
        }
    })
    $track.Add_MouseCaptureChanged({ param($sender, $eventArgs) if (-not $sender.Capture) { $sender.Tag.GrabY = $null } })
    $track.Add_MouseUp({ param($sender, $eventArgs) $sender.Capture = $false })
    return $viewport
}

function Show-RouterDialog([string]$Text, [string]$Title, [string]$ConfirmLabel, $Owner) {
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

        # Give the header, text, and buttons separate rows so none can obscure the body.
        $layout = New-Object Windows.Forms.TableLayoutPanel
        $layout.Dock = 'Fill'
        $layout.ColumnCount = 1
        $layout.RowCount = 3
        [void]$layout.RowStyles.Add((New-Object Windows.Forms.RowStyle('Absolute', 48)))
        [void]$layout.RowStyles.Add((New-Object Windows.Forms.RowStyle('Percent', 100)))
        [void]$layout.RowStyles.Add((New-Object Windows.Forms.RowStyle('Absolute', 54)))

        $message = New-RouterDialogText $Text

        $actions = New-Object Windows.Forms.FlowLayoutPanel
        $actions.Dock = 'Fill'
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
        $header.Dock = 'Fill'
        $layout.Controls.Add($header, 0, 0)
        $layout.Controls.Add($message, 0, 1)
        $layout.Controls.Add($actions, 0, 2)
        $dialog.Controls.Add($layout)
        $dialog.CancelButton = $close
        $dialog.AcceptButton = $close
        $dialog.ActiveControl = $close
        $answer = if ($Owner -and $Owner.Visible) { $dialog.ShowDialog($Owner) } else { $dialog.ShowDialog() }
        return $answer -eq [Windows.Forms.DialogResult]::OK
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
