<#
.SYNOPSIS
  Adds or removes the Windows Firewall rules used by SPARK Router.
.DESCRIPTION
  The installer runs this script elevated. Listener ports come from the same
  config.json that the service reads, so non-default router ports are covered.
  Inbound access is limited to the local subnet. Outbound network access is
  limited to HTTP(S) and the configured DICOM/HL7 peer ports.
.PARAMETER ConfigPath
  Router config.json copied for the LocalSystem service.
.PARAMETER RemoveRules
  Removes only rules created by this script.
#>
param(
    [string]$ConfigPath,
    [switch]$RemoveRules
)

$ErrorActionPreference = 'Stop'
$rulePrefix = 'SPARK Router Installer'
$logDirectory = Join-Path $env:ProgramData 'SPARK\Router'
$logPath = Join-Path $logDirectory 'firewall-setup.log'

function Write-SetupLog([string]$Message) {
    try {
        if (-not (Test-Path $logDirectory)) {
            New-Item -ItemType Directory -Path $logDirectory -Force | Out-Null
        }
        Add-Content -Path $logPath -Value "$(Get-Date -Format o) $Message"
    } catch {
        Write-Warning $Message
    }
}

function Remove-RouterFirewallRules {
    Get-NetFirewallRule -ErrorAction SilentlyContinue |
        Where-Object { $_.DisplayName -like "$rulePrefix -*" } |
        Remove-NetFirewallRule -ErrorAction SilentlyContinue
}

try {
    if (-not (Get-Command Get-NetFirewallRule -ErrorAction SilentlyContinue)) {
        Write-SetupLog 'Windows Firewall PowerShell commands are unavailable; skipped firewall rules.'
        exit 0
    }

    # Keep rules even if the firewall is switched off now, so they take effect
    # if Windows Firewall is enabled after installation.
    $null = Get-NetFirewallProfile -ErrorAction Stop

    if ($RemoveRules) {
        Remove-RouterFirewallRules
        Write-SetupLog 'Removed SPARK Router firewall rules.'
        exit 0
    }

    if (-not $ConfigPath -or -not (Test-Path $ConfigPath)) {
        throw "Router config was not found at '$ConfigPath'."
    }

    $config = Get-Content -Path $ConfigPath -Raw | ConvertFrom-Json
    $dicomPort = if ($config.DICOM_PORT) { [int]$config.DICOM_PORT } else { 4242 }
    $hl7Port = if ($config.HL7_PORT) { [int]$config.HL7_PORT } else { 2575 }
    $fhirPort = if ($config.FHIR_PORT) { [int]$config.FHIR_PORT } else { 3000 }

    Remove-RouterFirewallRules

    # DICOM Storage and Modality Worklist use the same Orthanc DICOM listener.
    # LocalSubnet keeps these inbound rules scoped to the site LAN by default.
    $listeners = @(
        @{ Name = 'DICOM and MWL'; Port = $dicomPort },
        @{ Name = 'HL7'; Port = $hl7Port },
        @{ Name = 'FHIR'; Port = $fhirPort }
    ) | Sort-Object Port -Unique

    foreach ($listener in $listeners) {
        New-NetFirewallRule `
            -DisplayName "$rulePrefix - Inbound $($listener.Name) TCP $($listener.Port)" `
            -Direction Inbound -Action Allow -Enabled True -Protocol TCP `
            -LocalPort $listener.Port -RemoteAddress LocalSubnet -Profile Any | Out-Null
    }

    # Cloud APIs, S3, and update downloads use HTTP(S). This is still useful on
    # networks whose outbound policy blocks connections unless an allow rule exists.
    New-NetFirewallRule `
        -DisplayName "$rulePrefix - Outbound Cloud TCP 80,443" `
        -Direction Outbound -Action Allow -Enabled True -Protocol TCP `
        -RemotePort 80,443 -Profile Any | Out-Null

    # Router-to-peer operations use configured ports: DICOM Verify, HL7 peers,
    # and integrations. Scope these allow rules to the peers declared in config.
    $peerPorts = @{}
    $unscopedPeerPorts = [System.Collections.Generic.HashSet[int]]::new()
    function Add-Peer([string]$Address, $Port) {
        if (-not $Address -or -not $Port) { return }
        $parsedPort = 0
        if (-not [int]::TryParse([string]$Port, [ref]$parsedPort) -or $parsedPort -lt 1 -or $parsedPort -gt 65535) { return }
        $parsedAddress = $null
        if (-not [System.Net.IPAddress]::TryParse($Address, [ref]$parsedAddress)) { return }
        if (-not $peerPorts.ContainsKey($parsedPort)) { $peerPorts[$parsedPort] = [System.Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase) }
        [void]$peerPorts[$parsedPort].Add($parsedAddress.ToString())
    }

    # DICOM_MODALITIES is represented as [AE title, IP, port] tuples.
    if ($config.DICOM_MODALITIES) {
        foreach ($modality in $config.DICOM_MODALITIES.PSObject.Properties) {
            $value = $modality.Value
            if ($value -is [array] -and $value.Count -ge 3) {
                Add-Peer ([string]$value[1]) $value[2]
            } elseif ($value.IP -and $value.PORT) {
                Add-Peer ([string]$value.IP) $value.PORT
            }
        }
    }

    # Integration endpoints may send/receive HL7, FHIR, or DICOM on custom ports.
    foreach ($groupName in @('SOURCES', 'DESTINATIONS')) {
        foreach ($peer in @($config.CONFIGURATION_SERVICE.$groupName)) {
            if ($peer.IP -and $peer.PORT) { Add-Peer ([string]$peer.IP) $peer.PORT }
            if ($peer.API_URL) {
                try {
                    $uri = [Uri]$peer.API_URL
                    if ($uri.IsAbsoluteUri -and $uri.Port -notin @(80, 443)) {
                        # For a hostname URL, permit only its explicit TCP port;
                        # Windows Firewall rules do not reliably track DNS names.
                        [void]$unscopedPeerPorts.Add([int]$uri.Port)
                    }
                } catch {
                    Write-SetupLog 'Ignored invalid configured peer URL while building firewall rules.'
                }
            }
        }
    }

    foreach ($port in $peerPorts.Keys) {
        if ($unscopedPeerPorts.Contains([int]$port)) { continue }
        New-NetFirewallRule `
            -DisplayName "$rulePrefix - Outbound configured peers TCP $port" `
            -Direction Outbound -Action Allow -Enabled True -Protocol TCP `
            -RemotePort $port -RemoteAddress @($peerPorts[$port]) -Profile Any | Out-Null
    }

    foreach ($port in $unscopedPeerPorts) {
        New-NetFirewallRule `
            -DisplayName "$rulePrefix - Outbound configured URL TCP $port" `
            -Direction Outbound -Action Allow -Enabled True -Protocol TCP `
            -RemotePort $port -Profile Any | Out-Null
    }

    $peerAddresses = @($peerPorts.Values | ForEach-Object { $_ }) | Select-Object -Unique
    if ($peerAddresses.Count -gt 0) {
        # Ping is a separate diagnostic from DICOM Verify and uses ICMPv4 echo.
        New-NetFirewallRule `
            -DisplayName "$rulePrefix - Outbound connectivity ping" `
            -Direction Outbound -Action Allow -Enabled True -Protocol ICMPv4 `
            -IcmpType 8 -RemoteAddress $peerAddresses -Profile Any | Out-Null
    }

    $outboundPeerPortSummary = @($peerPorts.Keys) + @($unscopedPeerPorts)
    Write-SetupLog "Configured inbound ports $($listeners.Port -join ', ') and outbound TCP 80, 443 plus configured peer ports $($outboundPeerPortSummary -join ', ')."
} catch {
    # Local Group Policy or security tooling can block changes. Keep installation
    # usable, but write a diagnostic to ProgramData for the site administrator.
    Write-SetupLog "Could not configure Windows Firewall rules: $($_.Exception.Message)"
    exit 0
}
