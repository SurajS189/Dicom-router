# Shows the Windows file picker for the site's config.json and prints the chosen path.
# Prints nothing when the user cancels. Called from SparkRouterSetup.nsi.
Add-Type -AssemblyName System.Windows.Forms
$dialog = New-Object System.Windows.Forms.OpenFileDialog
$dialog.Title = 'Select the Spark Router configuration file'
$dialog.Filter = 'JSON configuration (*.json)|*.json|All files (*.*)|*.*'
$dialog.Multiselect = $false
if ($dialog.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) {
    [Console]::Out.Write($dialog.FileName)
}
