# SPARK Router local management

Open **SPARK Router** from Applications on macOS or the Start menu on Windows. Both windows expose service status and management. The tray can also open the window. Operations that read or change the service configuration require administrator approval.

Choose **Quit Tray** to close the tray and its window. The confirmation shows the router service state and how to reopen the tray. The router service continues in its current state. Closing just the window leaves the tray available.

## Modality management

Open **Configuration → Manage Modalities** to view the configured names, AE titles, IP addresses or hostnames, and ports. Add, edit or remove rows, then choose **Save and Restart**. The editor only shows modality fields. The router preserves the rest of the site's configuration. It rejects stale edits and validates every entry before stopping services. It retains the existing configuration until the router is healthy and Orthanc reports the expected modality table.

Use the test icon to run DICOM C-ECHO through Orthanc. Testing a new or edited row asks to save all pending changes and restart the router first. The result appears in the same row. A successful echo measures the outbound DICOM association. End-to-end image transfer and inbound connectivity require their own checks.

## Cloud diagnostics

The main **SPARK Router** window lists the SPARK API and every configured DICOM modality. Checks run when the window opens and about once a minute while it is visible. The window requests results from the installed router over loopback, so operators can see the status without administrator authorization. Cloud shows SPARK API authentication. Each modality shows separate Ping and Verify results in the same row. Green means the check succeeded, red means it failed, and gray means it could not run. A device or firewall can block Ping even when the Verify check (DICOM C-ECHO) succeeds. Use the refresh icon to retest Cloud or rerun both checks for one modality.

The header shows the router, site, and organization names. Set the optional `ROUTER_NAME` in the local config to override the registered router name. The site and organization names come from the authenticated backend and display as **Unavailable** until the identity endpoint responds. Connection Status lists configured 3P RIS integrations when present. It displays their names without running RIS connectivity checks.

## Release updates

On Windows, the updater reads `https://api.my-spark.ai/prd/builds/latest-dicom-win-x86.yml` over HTTPS. The feed must point to the Windows x64 installer. Publish the YAML after signing the final EXE with the SPARK Authenticode certificate and computing its SHA-512. Restrict publishing to the release pipeline.

On a Windows test machine, provision `update-policy.json` next to the installed maintenance helper in the administrator-controlled installation directory:

```json
{
  "automatic": true,
  "windowsSignerSha256": "<64 hexadecimal characters from the expected signing certificate>"
}
```

For new installations the Windows build can provision this file with `-DWINDOWS_AUTO_UPDATE_SIGNER_SHA256=<fingerprint>`. Existing policy is preserved on upgrade. Use the certificate's SHA-256 fingerprint from the signing pipeline. The updater checks the download against the feed checksum, verifies Authenticode and the pinned certificate, and checks the signed product name and version before stopping services. It installs a newer release at the scheduled 03:15 check only if the running router passes its health check. Review the result in the router window. If installation fails without a rollback package, recover manually.

macOS uses manual updates. Install the new package directly. Installing this version removes the old scheduled macOS updater.

## Email router logs to support

Under **Contact Support**, **Send Latest Log** emails the most recently modified router log. **Choose Logs** lists files by modification date and filename and sends the selected files when you click **Send Selected Logs**. Both actions ask for confirmation and show the recipient before uploading. Cancel keeps the files on the computer. Confirming submits the original file bytes through the authenticated SPARK API to `tech_support@innovxcare.ai`. The operating system may require administrator authorization to read service logs. Each email supports up to ten files, 20 MiB uncompressed, and 3 MiB compressed in transit. A successful result means SPARK's mail provider accepted the request.

Deploy the worklist DICOM service's support endpoint and set `ROUTER_SUPPORT_FROM_EMAIL` to its verified SES sender before using these controls.
