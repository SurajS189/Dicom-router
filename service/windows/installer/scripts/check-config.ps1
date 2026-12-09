# Exit code 0 when the file parses as JSON with the same parser the router uses, 1 otherwise.
param([Parameter(Mandatory = $true)][string]$Path)

if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) { exit 1 }
try {
    $configuration = Get-Content -LiteralPath $Path -Raw -ErrorAction Stop | ConvertFrom-Json -ErrorAction Stop
    if ($null -ne $configuration -and $configuration.PSObject.Properties['WINDOWS_UPDATE']) {
        $update = $configuration.WINDOWS_UPDATE
        if ($update -isnot [pscustomobject]) { exit 1 }
        foreach ($key in @('automatic', 'requireApproval')) {
            if ($update.PSObject.Properties[$key] -and $update.$key -isnot [bool]) { exit 1 }
        }
        if ($update.PSObject.Properties['updateTime'] -and
            ($update.updateTime -isnot [string] -or $update.updateTime -cnotmatch '^(?:[01][0-9]|2[0-3]):[0-5][0-9]$')) { exit 1 }
    }
    exit 0
} catch {
    exit 1
}
