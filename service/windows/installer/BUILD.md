# Building SparkRouterSetup.exe (on macOS)

The installer is built with NSIS, so it can be built on this Mac.

## One-time setup
1. Install NSIS: `brew install nsis`
2. Put `vc_redist.x64.exe` in `service/windows/installer/redist/` (download from https://aka.ms/vs/17/release/vc_redist.x64.exe). This folder is git-ignored.

## Inputs (already in place after a Windows build)
| Path | What it is |
|---|---|
| `build/windows-site/ixc-router-win-x64.exe` | the router (`pkg . --targets node24-win-x64`) |
| `build/windows-site/ixc-router-health-checker-win-x64.exe` | the health checker (`npm run health-checker:bundle` + `pkg` for `node24-win-x64`) |
| `build/windows-site/ixc-router-control-win-x64.exe` | the maintenance helper (built by `npm run pkg:win-with-health-checker`) |
| `build/windows-site/WinSW-x64.exe` | the service wrapper |
| `service/windows/*.xml`, `*.ps1` | service definitions and install scripts |

## Build
```sh
cd service/windows/installer
makensis -DAPP_VERSION=1.0.1-alpha.4 -DAPP_NUMERIC_VERSION=1.0.1.4 SparkRouterSetup.nsi
```
Output: `build/installer/SparkRouterSetup.exe`. Set `APP_VERSION` to the exact version published in the YAML. The updater verifies this version from the signed EXE metadata. Set `APP_NUMERIC_VERSION` to the corresponding four-part Windows file version.

Sign the final installer through the Windows release pipeline before publishing its SHA-512. A valid installer signature automatically provisions its signer's SHA-256 certificate fingerprint for Windows auto-update. If update packages use a different signing certificate, add `-DWINDOWS_AUTO_UPDATE_SIGNER_SHA256=<fingerprint>` at build time to pin that certificate instead. Unsigned test installers do not configure update trust.

## Test on a clean Windows PC
1. Double-click `SparkRouterSetup.exe`. Click **Yes** on the Windows prompt.
2. Click **Browse...** and pick the site's `config.json`. Click Next.
3. Wait for "SPARK Router is installed and running".
4. `sc.exe query IXCRouter` and `sc.exe query IXCRouterHealth` both show `RUNNING`.
5. `Invoke-WebRequest http://localhost:3500/health -UseBasicParsing` returns `200`.
6. Crash test: `taskkill /F /IM ixc-router-win-x64.exe`. The router is back within about 10 seconds.
7. Reboot without logging in. Repeat step 4.
8. Finish an interactive install and verify the tray appears without opening the main window or a console. Sign out and back in and verify the tray starts again. Open the main window from the tray menu or by double-clicking the tray icon. Close the window and reopen it from the tray. Verify the SPARK icon on the main window and the messages after Start and Stop. Check status, stop the router, and verify both services stay stopped. Start the router and verify the checker comes up after the router returns healthy. Stop again and verify both services start after a reboot.
9. Replace the config with malformed JSON and verify that the original remains active. On a disposable test machine, repeat with valid JSON whose Orthanc manager port conflicts with the HL7 listener. Verify that the previous configuration is restored and both services come back.
10. Uninstall from Windows Settings → Apps. The config folder stays.

## Known limits
- The Homebrew NSIS build only includes 32-bit stubs, so the installer is 32-bit. It reaches the 64-bit places it needs through `Sysnative` (config folder) and the 64-bit registry view (VC runtime check). Verify both on the test PC.
- Windows shows "protected your PC" for the unsigned file. The user clicks **More info → Run anyway**.
- The admin prompt can't be skipped. Windows requires it to install a service.
- The config is copied to `C:\Windows\System32\config\systemprofile\.spark-dicom-router\`, the folder the LocalSystem service reads.

For the management window, modality editor, diagnostics, and versioned update packages, see [local management](../../LOCAL-MANAGEMENT.md).
