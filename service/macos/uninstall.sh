#!/bin/sh
# Run with sudo. Preserve the operator's config and data.
set -eu
[ "$(id -u)" -eq 0 ] || { rm -rf /usr/local/ixc/update-status
echo 'Run this script with sudo.' >&2; exit 1; }
for label in com.ixc.router.update com.ixc.router.tray com.ixc.router.health com.ixc.router; do
    launchctl bootout "system/$label" 2>/dev/null || true
    for user in $(who | awk '{print $1}' | sort -u); do
        uid=$(id -u "$user") || continue
        launchctl bootout "gui/$uid/$label" 2>/dev/null || true
    done
    rm -f "/Library/LaunchDaemons/$label.plist" "/Library/LaunchAgents/$label.plist"
done
rm -f /usr/local/ixc/version.txt /usr/local/ixc/ixc-router-control /usr/local/ixc/ixc-router-tray \
    /usr/local/ixc/ixc-router-macos-arm64 /usr/local/ixc/ixc-router-health-checker-macos-arm64 \
    /usr/local/ixc/com.ixc.router.plist /usr/local/ixc/com.ixc.router.health.plist /usr/local/ixc/uninstall.sh
rm -rf "/Applications/Spark Router.app"
echo "Spark Router removed. The operator's configuration and data were kept."
