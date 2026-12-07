# SPARK Router local management

Open **SPARK Router** from Applications on macOS or the Start menu on Windows. Both windows expose service status and management. The tray can also open the window. Operations that read or change the service configuration require administrator approval.

Choose **Quit Tray** to close the tray and its window. The confirmation shows the router service state and how to reopen the tray. The router service continues in its current state. Closing just the window leaves the tray available.

## Modality management

Open **Configuration → Manage Modalities** to view the configured names, AE titles, IP addresses or hostnames, and ports. Add, edit or remove rows, then choose **Save and Restart**. The editor only shows modality fields. The router preserves the rest of the site's configuration. It rejects stale edits and validates every entry before stopping services. It retains the existing configuration until the router is healthy and Orthanc reports the expected modality table.

Use the test icon to run DICOM C-ECHO through Orthanc. Testing a new or edited row asks to save all pending changes and restart the router first. The result appears in the same row. A successful echo measures the outbound DICOM association. End-to-end image transfer and inbound connectivity require their own checks.

Changes saved in **Manage Modalities** take effect locally first. After the router restarts and verifies the configuration, it queues the additions, edits, and removals for the authenticated SPARK API. A failed sync is retried every 30 minutes, up to three attempts in total. If the third attempt fails, the tray shows **Modality Sync Failed**, and the queued changes are kept on disk for recovery. The local settings stay active. Edits to the same named device preserve its OEM value, and devices created from the router use **Other**. Renaming a device removes the old name and adds the new one.

## Cloud diagnostics

The main **SPARK Router** window lists the SPARK API and every configured DICOM modality. Checks run when the window opens and about once a minute while it is visible. The window requests results from the installed router over loopback, so operators can see the status without administrator authorization. Cloud shows SPARK API authentication. Each modality shows separate Ping and Verify results in the same row. Green means the check succeeded, red means it failed, and gray means it could not run. A device or firewall can block Ping even when the Verify check (DICOM C-ECHO) succeeds. Use the refresh icon to retest Cloud or rerun both checks for one modality.

The header shows the router, site, and organization names. Set the optional `ROUTER_NAME` in the local config to override the registered router name. The site and organization names come from the authenticated backend and display as **Unavailable** until the identity endpoint responds. Connection Status lists configured 3P RIS integrations when present. It displays their names without running RIS connectivity checks.

## DICOM cloud uploads

Set `"DICOM_CLOUD_UPLOAD_MODE": "sr-only"` in the router's `config.json` and restart the router. This sends only verified DICOM Structured Report instances to the cloud. Images and ultrasound PNG previews are skipped. Orthanc local storage and retention and worklist synchronization continue as configured.

The default is `"all"`, including when the setting is absent. The SR-only mode requires the current Orthanc Lua script to identify individual instances. Older queued exports without an instance ID are skipped while the mode is enabled.

## Release updates

On Windows, the updater reads `https://api.my-spark.ai/prd/builds/latest-dicom-win-x86.yml` over HTTPS. The feed must point to the Windows x64 installer. Publish the YAML after signing the final EXE with the SPARK Authenticode certificate and computing its SHA-512. Restrict publishing to the release pipeline.

On Windows, open **Updates → Update Settings** and choose the update mode and local time. Windows asks for administrator approval to open the settings. **Save Settings** updates the schedule while the router keeps running. The preferences are stored in the router's `config.json`:

```json
{
  "WINDOWS_UPDATE": {
    "automatic": true,
    "requireApproval": false,
    "updateTime": "03:15"
  }
}
```

`updateTime` is local time in 24-hour `HH:mm` format. Use **Change Config** to apply an updated file and refresh the schedule. Each preference in `WINDOWS_UPDATE` takes precedence over its legacy equivalent in `update-policy.json`. During installation, upgrade, or **Change Config**, the router writes any missing fields into the installed configuration. It migrates legacy values when available and otherwise uses the defaults shown above.

The installer provisions the certificate fingerprint in the administrator-controlled installation directory when built with `-DWINDOWS_AUTO_UPDATE_SIGNER_SHA256=<fingerprint>`. The router uses this installed fingerprint to verify release signatures independently of the site configuration.

With a valid signing certificate configured, the scheduled update defaults to automatic installation at 03:15 local time. Set `requireApproval` to `true` to have the scheduled task download and verify the newer installer without stopping the router. An administrator can then open **Check for Updates** and approve **Install Update** for the displayed version. The updater checks the feed again and uses the cached installer when its checksum still matches. Set `automatic` to `false` to disable scheduled downloads and installation. Changes to the update mode take effect on the next scheduled run.

The updater checks the installer checksum, Authenticode signature, pinned certificate, signed product name, and version. Installation requires a healthy running router. Review the latest result in the router window. If installation fails without a rollback package, recover manually.

On macOS, the updater reads `https://api.my-spark.ai/prd/builds/latest-dicom-mac-arm64.yml` over HTTPS. It uses the same format as the Windows feed, with a same-directory `.pkg` filename:

```yaml
version: 1.0.3
path: SparkRouterSetup-mac.pkg
sha512: <base64-encoded SHA-512 of the signed, notarized PKG>
```

Sign the final PKG with the SPARK Developer ID Installer certificate, notarize and staple it, then compute its SHA-512 and publish the YAML last. To pin that certificate, build the package with `MAC_AUTO_UPDATE_SIGNER_SHA256=<leaf SHA-256 fingerprint> service/macos/build-pkg.sh`. Postinstall merges it into the root-owned `/usr/local/ixc/update-policy.json` as `macSignerSha256`. Without the pin, **Check for Updates** reports that the signing certificate is not configured. The earlier Ed25519 `manifestUrl` and `publicKey` fields are no longer used.

macOS updates remain manual. The router checks the feed after startup (at most once every 24 hours) and shows the result in the router window. To install, open **Updates → Check for Updates** and choose **Install Update**. The updater checks the SHA-512 checksum, Gatekeeper's install assessment (`spctl`), the pinned signer fingerprint, and that the package identifier is `com.innovxcare.sparkrouter` with a version matching the feed. No rollback package is required. If installation fails, the router and health checker restart on the installed files, and a failed install needs manual recovery. Installing this version removes the old scheduled macOS updater.

## Email router logs to support

Under **Contact Support**, **Send Latest Log** emails the most recently modified router log. **Choose Logs** lists files by modification date and filename and sends the selected files when you click **Send Selected Logs**. Both actions ask for confirmation and show the recipient before uploading. Cancel keeps the files on the computer. Confirming submits the original file bytes through the authenticated SPARK API to `tech_support@innovxcare.ai`. The operating system may require administrator authorization to read service logs. Each email supports up to ten files and 3 MB (3,000,000 bytes) total in original attachments. The compressed upload also has a 3 MiB transport limit. A successful result means SPARK's mail provider accepted the request.

On Windows, the tray sends the confirmed filenames to the LocalSystem router service over its loopback connectivity listener. A per-start token is protected so only LocalSystem and Administrators can read it. The service validates that each name refers to an existing router log and performs the authenticated SPARK API upload itself; the tray does not read or receive the router API credentials.

Deploy the worklist DICOM service's support endpoint and set `ROUTER_SUPPORT_FROM_EMAIL` to its verified SES sender before using these controls.
