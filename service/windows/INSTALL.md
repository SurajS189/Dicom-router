# Installing the IXC router as Windows services

This registers two services that start when the PC boots, before anyone logs in:

- **IXCRouter**: the router. Restarts it automatically if it crashes.
- **IXCRouterHealth**: the health checker. Restarts the router if it stops answering.

The installer also configures Microsoft Windows Firewall from the installed config.json:

- Inbound TCP for the configured DICOM listener (DICOM Storage and MWL), HL7 listener, and FHIR listener, scoped to the local subnet.
- Outbound TCP 80/443 for cloud and update access, configured peer ports scoped to configured peer IPs, and ICMP echo to configured peers for the ping diagnostic.

Default listener ports are DICOM **4242**, HL7 **2575**, and FHIR **3000**. For clients on routed subnets, an administrator must expand the inbound rule scope. Setup results are logged to `%ProgramData%\\SPARK\\Router\\firewall-setup.log`. Group Policy can block local firewall changes. This configures Microsoft Windows Firewall only; third-party products may need their own rules. Uninstall removes the rules created by SPARK Router.

Closing a PowerShell window does not stop them. The install does not reboot the PC, and it only changes these two services.

## Before you start

1. **Production check.** The router's config decides which cloud and database it uses. Check it first:
   ```powershell
   $c = Get-Content "$env:USERPROFILE\.spark-dicom-router\config.json" -Raw | ConvertFrom-Json
   "Cloud: " + $c.SERVER_API_URL
   "Radio DB: " + $c.RADIO_DB_HOST
   ```
2. **Stop any router you started by double-clicking.** Two routers on the same PC will conflict on the ports.
3. **Visual C++ runtime (x64)** must be installed. Check with `Test-Path "$env:SystemRoot\System32\vcruntime140.dll"`, which should print `True`.

## Install

1. Copy the whole `windows-latest` folder to `C:\IXCRouter`. It must include `WinSW-x64.exe`, the two `.xml` files, the two `.exe` files, and the two `.ps1` scripts.
2. Open PowerShell **as Administrator**:
   ```powershell
   cd C:\IXCRouter
   powershell -ExecutionPolicy Bypass -File .\install-services.ps1 -WinSwPath .\WinSW-x64.exe -InstallDir C:\IXCRouter
   ```
   Running it again is safe. It stops and re-registers only the two IXC services.

## Check

```powershell
sc.exe query IXCRouter
sc.exe query IXCRouterHealth
Invoke-WebRequest http://localhost:3500/health -UseBasicParsing | Select-Object StatusCode
```

Both services should show `RUNNING`, and the health check should return `200`.

## Test the restart (do this once, on the laptop)

1. Kill only the router process:
   ```powershell
   taskkill /F /IM ixc-router-win-x64.exe
   ```
2. Within about 10 seconds the service should start the router again. Check with `sc.exe query IXCRouter`.
3. Confirm the health checker was not affected: `sc.exe query IXCRouterHealth` should still show `RUNNING`.

## Uninstall

```powershell
cd C:\IXCRouter
powershell -ExecutionPolicy Bypass -File .\uninstall-services.ps1 -InstallDir C:\IXCRouter
```

This removes the two services. It does not delete `%USERPROFILE%\.spark-dicom-router`.

## Logs

The router writes to `%USERPROFILE%\.spark-dicom-router\logs`. The newest file there is the current log.
