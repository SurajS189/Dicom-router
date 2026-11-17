# Exit code 0 when the file parses as JSON with the same parser the router uses, 1 otherwise.
param([Parameter(Mandatory = $true)][string]$Path)

if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) { exit 1 }
try {
    Get-Content -LiteralPath $Path -Raw | ConvertFrom-Json | Out-Null
    exit 0
} catch {
    exit 1
}
