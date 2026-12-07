#!/bin/sh
# Builds SparkRouterSetup-mac.pkg from the branch build outputs. Run from service/macos.
set -e
HERE=$(cd "$(dirname "$0")" && pwd)
BUILD="$HERE/../../build"
PAYLOAD="$BUILD/macos-pkg/payload"
VERSION=${SPARK_ROUTER_RELEASE_VERSION:-$(node -p 'require(process.argv[1]).version' "$HERE/../../package.json")}
APP="$PAYLOAD/Applications/Spark Router.app/Contents"
rm -rf "$BUILD/macos-pkg"
mkdir -p "$PAYLOAD/usr/local/ixc" "$PAYLOAD/Library/LaunchAgents" "$APP/MacOS" "$APP/Resources"
cp "$BUILD/ixc-router-macos-arm64" "$BUILD/ixc-router-health-checker-macos-arm64" "$PAYLOAD/usr/local/ixc/"
cp "$HERE/uninstall.sh" "$PAYLOAD/usr/local/ixc/uninstall.sh"
cp "$HERE/com.ixc.router.plist" "$HERE/com.ixc.router.health.plist" "$PAYLOAD/usr/local/ixc/"
printf '%s\n' "$VERSION" > "$PAYLOAD/usr/local/ixc/version.txt"
cp "$HERE/com.ixc.router.tray.plist" "$PAYLOAD/Library/LaunchAgents/"
cp "$BUILD/ixc-router-control-macos-arm64" "$PAYLOAD/usr/local/ixc/ixc-router-control"
# Pin the SPARK Developer ID Installer certificate (leaf SHA-256 fingerprint) that in-app updates must be signed with.
if [ -n "${MAC_AUTO_UPDATE_SIGNER_SHA256:-}" ]; then
    if ! printf '%s' "$MAC_AUTO_UPDATE_SIGNER_SHA256" | grep -Eq '^[A-Fa-f0-9]{64}$'; then
        echo "MAC_AUTO_UPDATE_SIGNER_SHA256 must be a 64-character SHA-256 fingerprint." >&2
        exit 1
    fi
    printf '%s\n' "$MAC_AUTO_UPDATE_SIGNER_SHA256" > "$PAYLOAD/usr/local/ixc/mac-update-signer.sha256"
fi
cp "$HERE/RouterTray-Info.plist" "$APP/Info.plist"
cp "$HERE/resources/SparkOrange.png" "$HERE/resources/SparkOrange.icns" "$APP/Resources/"
cp "$HERE/RouterTray.swift" "$BUILD/macos-pkg/main.swift"
swiftc -swift-version 5 -target arm64-apple-macos11 "$HERE/RouterTheme.swift" "$HERE/ModalityEditor.swift" "$BUILD/macos-pkg/main.swift" -o "$APP/MacOS/ixc-router-tray"
pkgbuild --analyze --root "$PAYLOAD" "$BUILD/macos-pkg/components.plist"
plutil -replace 0.BundleIsVersionChecked -bool false "$BUILD/macos-pkg/components.plist"
plutil -replace 0.BundleIsRelocatable -bool false "$BUILD/macos-pkg/components.plist"
pkgbuild --root "$PAYLOAD" --component-plist "$BUILD/macos-pkg/components.plist" --scripts "$HERE/scripts" --identifier com.innovxcare.sparkrouter \
    --version "$VERSION" --ownership recommended --install-location / "$BUILD/macos-pkg/SparkRouterSetup-mac.pkg"
echo "built $BUILD/macos-pkg/SparkRouterSetup-mac.pkg"
