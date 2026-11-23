#!/bin/sh
# Builds SparkRouterSetup-mac.pkg from the branch build outputs. Run from service/macos.
set -e
HERE=$(cd "$(dirname "$0")" && pwd)
BUILD="$HERE/../../build"
PAYLOAD="$BUILD/macos-pkg/payload"
VERSION=${SPARK_ROUTER_RELEASE_VERSION:-1.0.0}
APP="$PAYLOAD/Applications/Spark Router.app/Contents"
rm -rf "$BUILD/macos-pkg"
mkdir -p "$PAYLOAD/usr/local/ixc" "$PAYLOAD/Library/LaunchAgents" "$APP/MacOS" "$APP/Resources"
cp "$BUILD/ixc-router-macos-arm64" "$BUILD/ixc-router-health-checker-macos-arm64" "$PAYLOAD/usr/local/ixc/"
cp "$HERE/uninstall.sh" "$PAYLOAD/usr/local/ixc/uninstall.sh"
cp "$HERE/com.ixc.router.plist" "$HERE/com.ixc.router.health.plist" "$PAYLOAD/usr/local/ixc/"
printf '%s\n' "$VERSION" > "$PAYLOAD/usr/local/ixc/version.txt"
mkdir -p "$PAYLOAD/Library/LaunchDaemons"
cp "$HERE/com.ixc.router.update.plist" "$PAYLOAD/Library/LaunchDaemons/"
cp "$HERE/com.ixc.router.tray.plist" "$PAYLOAD/Library/LaunchAgents/"
cp "$BUILD/ixc-router-control-macos-arm64" "$PAYLOAD/usr/local/ixc/ixc-router-control"
cp "$HERE/RouterTray-Info.plist" "$APP/Info.plist"
cp "$HERE/resources/SparkOrange.png" "$HERE/resources/SparkOrange.icns" "$APP/Resources/"
cp "$HERE/RouterTray.swift" "$BUILD/macos-pkg/main.swift"
swiftc -swift-version 5 -target arm64-apple-macos11 "$HERE/ModalityEditor.swift" "$BUILD/macos-pkg/main.swift" -o "$APP/MacOS/ixc-router-tray"
pkgbuild --analyze --root "$PAYLOAD" "$BUILD/macos-pkg/components.plist"
plutil -replace 0.BundleIsVersionChecked -bool false "$BUILD/macos-pkg/components.plist"
plutil -replace 0.BundleIsRelocatable -bool false "$BUILD/macos-pkg/components.plist"
pkgbuild --root "$PAYLOAD" --component-plist "$BUILD/macos-pkg/components.plist" --scripts "$HERE/scripts" --identifier com.innovxcare.sparkrouter \
    --version "$VERSION" --ownership recommended --install-location / "$BUILD/macos-pkg/SparkRouterSetup-mac.pkg"
echo "built $BUILD/macos-pkg/SparkRouterSetup-mac.pkg"
