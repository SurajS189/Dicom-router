# SPARK Router local management

Open **SPARK Router** from Applications on macOS or the Start menu on Windows. Both windows expose service status and management. The tray can also open the window. Operations that read or change the service configuration require administrator approval.

## Modality management

Open **Configuration → Manage Modalities** to view the configured names, AE titles, IP addresses or hostnames, and ports. Add, edit or remove rows, then choose **Save and Restart**. The editor only shows modality fields. The router preserves the rest of the site's configuration. It rejects stale edits and validates every entry before stopping services. It retains the existing configuration until the router is healthy and Orthanc reports the expected modality table.

Use **Test Selected** on a saved modality to run a DICOM C-ECHO through the configured Orthanc instance. A successful echo measures the outbound DICOM association. End-to-end image transfer and inbound connectivity require their own checks.

## Cloud diagnostics

The main **SPARK Router** window lists the SPARK API and every configured DICOM modality. Checks run when the window opens and about once a minute while it is visible. The window requests results from the installed router over loopback, so operators can see the status without administrator authorization. Green means SPARK returned an access token or the modality answered its DICOM echo. Red means that check failed. Gray means a modality could not be checked, for example because Orthanc was unavailable. The window shows the check time and details.

The header shows the router, site, and organization names. Set the optional `ROUTER_NAME` in the local config to override the registered router name. The site and organization names come from the authenticated backend and display as **Unavailable** until the identity endpoint responds. Connection Status lists configured 3P RIS integrations when present. It displays their names without running RIS connectivity checks.

## Release updates

Build versioned packages with `SPARK_ROUTER_RELEASE_VERSION=x.y.z service/macos/build-pkg.sh` on macOS or `makensis -DAPP_VERSION=x.y.z SparkRouterSetup.nsi` from the NSIS directory on Windows. Use the platform's release signing process for the installers. The updater authenticates the release envelope with the pinned Ed25519 key and verifies both installers against the signed SHA-256 checksums, and checks their native package signatures before it stops either service.

Provision `update-policy.json` next to the installed maintenance helper in an administrator-controlled directory (`/usr/local/ixc` on macOS or `%ProgramFiles%\Spark Router` on Windows by default). The policy contains:

```json
{
  "manifestUrl": "https://updates.example.org/router/manifest.json",
  "publicKey": "-----BEGIN PUBLIC KEY-----\n<Ed25519 SPKI public key>\n-----END PUBLIC KEY-----\n",
  "automatic": false
}
```

The feed serves a JSON envelope with `payload` and `signature`, both Base64. Sign the exact UTF-8 payload bytes with the release private key kept outside the installers and endpoints. The signed payload contains:

```json
{
  "expires": "2026-12-31T23:59:59Z",
  "platforms": {
    "darwin-arm64": {
      "latest": { "version": "1.2.1", "url": "https://updates.example.org/router/1.2.1.pkg", "sha256": "<64 lowercase hex digits>" },
      "rollbackSafe": true,
      "rollback": {
        "1.2.0": { "version": "1.2.0", "url": "https://updates.example.org/router/1.2.0.pkg", "sha256": "<64 lowercase hex digits>" }
      }
    }
  }
}
```

Add the equivalent `win32-x64` entry with Windows installers. Use direct HTTPS URLs for the feed and packages. Publish a rollback entry only after testing that its installer can be run unattended over the candidate version and confirming the candidate makes no incompatible data migration. Use a baseline built with the new installer so the Windows package supports silent upgrade and carries its version marker.

After the installed router passes its startup health check, it checks the signed feed in the background with a five-second timeout. The management window shows any available release. Restarting the same version skips the request if it was checked in the last 24 hours. **Check for Updates** supports on-demand checks and administrator-approved installs. The installed system job checks at 03:15 local time and can install a newer release only when `automatic` is explicitly enabled, the router responds to its health endpoint, and the feed provides a compatible rollback package. The updater installs outside the running helper, checks the installed version and router health, and attempts the signed previous package if installation or startup fails. The application can show the last result.

Before enabling automatic updates at sites, verify signed upgrade, failed-start rollback, and recovery after interference from endpoint security on a disposable macOS system and a Windows VM. Verify that a manually stopped router stays stopped through an update check.

## Email router logs to support

Under **Contact Support**, **Send Latest Log** emails the most recently modified router log. **Choose Logs** lists files by modification date and filename and sends the selected files when you click **Send Selected Logs**. Both actions ask for confirmation and show the recipient before uploading. Cancel keeps the files on the computer. Confirming submits the original file bytes through the authenticated SPARK API to `tech_support@innovxcare.ai`. The operating system may require administrator authorization to read service logs. Each email supports up to ten files, 20 MiB uncompressed, and 3 MiB compressed in transit. A successful result means SPARK's mail provider accepted the request.

Deploy the worklist DICOM service's support endpoint and set `ROUTER_SUPPORT_FROM_EMAIL` to its verified SES sender before using these controls.
