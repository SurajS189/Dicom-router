#!/bin/sh
# Builds SparkRouterSetup-mac.pkg from the branch build outputs. Run from service/macos.
set -e
HERE=$(cd "$(dirname "$0")" && pwd)
BUILD="$HERE/../../build"
PAYLOAD="$BUILD/macos-pkg/payload"
rm -rf "$BUILD/macos-pkg"
mkdir -p "$PAYLOAD/usr/local/ixc" "$PAYLOAD/Library/LaunchAgents"
cp "$BUILD/ixc-router-macos-arm64" "$BUILD/ixc-router-health-checker-macos-arm64" "$PAYLOAD/usr/local/ixc/"
cp "$HERE/uninstall.sh" "$PAYLOAD/usr/local/ixc/uninstall.sh"
cp "$HERE/com.ixc.router.plist" "$HERE/com.ixc.router.health.plist" "$PAYLOAD/Library/LaunchAgents/"
pkgbuild --root "$PAYLOAD" --scripts "$HERE/scripts" --identifier com.innovxcare.sparkrouter \
    --version 1.0.0 --ownership recommended --install-location / "$BUILD/macos-pkg/SparkRouterSetup-mac.pkg"
echo "built $BUILD/macos-pkg/SparkRouterSetup-mac.pkg"
