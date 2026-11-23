# Spark Router on macOS

Build the Apple silicon package with `npm run pkg:mac-with-health-checker` followed by `service/macos/build-pkg.sh`. The package is written to `build/macos-pkg/SparkRouterSetup-mac.pkg`.

For a first installation or a migration from the legacy LaunchAgents, sign in as the router operator before opening the package. Both LaunchDaemons run as that account at boot and reuse its existing `~/.spark-dicom-router` directory. A user with a home directory that requires a login to mount needs that directory available for the services to start.

The Spark Router menu bar item starts at login. Open **Spark Router** from Applications to bring up the status and maintenance controls directly, even when the menu bar item is hidden. It displays the service state and provides **Start Router**, **Stop Router**, **Restart Router**, and **Replace Configuration**. Maintenance actions require administrator authorization. A manual stop lasts until an operator starts the router or the computer reboots. Replacement checks the JSON and startup settings and waits for the new router to answer its health endpoint. If startup fails, the helper restores the previous configuration and starts both services again.

On a test Mac, verify that a package upgrade unloads both legacy agents, that both LaunchDaemons start after a reboot before login, and that the menu bar item appears after login. Exercise stop, start, restart, invalid JSON rejection, and rollback after a failed startup. Run `sudo /usr/local/ixc/uninstall.sh` to remove the services and tray while keeping operator data.

For the modality editor, connectivity checks, and administrator-provisioned updates, see [local management](../LOCAL-MANAGEMENT.md).
