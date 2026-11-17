#!/bin/sh
# Stops and removes the Spark Router. Keeps the config in ~/.spark-dicom-router.
USER_NAME=$(stat -f%Su /dev/console)
USER_ID=$(id -u "$USER_NAME")
for label in com.ixc.router com.ixc.router.health; do
    launchctl bootout "gui/$USER_ID" "/Library/LaunchAgents/$label.plist" 2>/dev/null || true
    rm -f "/Library/LaunchAgents/$label.plist"
done
rm -rf /usr/local/ixc
echo "Spark Router removed. The configuration in ~/.spark-dicom-router was kept."
