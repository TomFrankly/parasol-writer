#!/bin/bash
# Builds the phone app, signs it with your own Apple team and puts it on a connected iPhone.
# Your team and app id stay out of the repo: put them in .env.local (git-ignored):
#   IOS_TEAM_ID=ABCDE12345          (Xcode › Settings › Accounts, or developer.apple.com › Membership)
#   CAPACITOR_APP_ID=com.you.parasolwriter
# The iPhone needs Developer Mode on (Settings › Privacy & Security), a cable or the same Wi-Fi, and to be unlocked.
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; [ -f .env.local ] && . ./.env.local; set +a
: "${IOS_TEAM_ID:?Set IOS_TEAM_ID in .env.local}"
: "${CAPACITOR_APP_ID:?Set CAPACITOR_APP_ID in .env.local}"
export CAPACITOR_APP_ID

# Release is what a person would have: a debug build's own code runs several times slower. IOS_CONFIG=Debug lets Safari inspect the page.
config="${IOS_CONFIG:-Release}"

npm run build
npx cap sync ios
# Notes to put on the phone, once, as a folder (BlockTree.bringPack): {id, folder, notes: [{id, title, at, body}]}.
[ -z "${IOS_BRING_IN:-}" ] || cp "$IOS_BRING_IN" ios/App/App/public/bring-in.json
xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration "$config" \
	-destination 'generic/platform=iOS' -derivedDataPath ios/build \
	-allowProvisioningUpdates DEVELOPMENT_TEAM="$IOS_TEAM_ID" APP_BUNDLE_ID="$CAPACITOR_APP_ID" build \
	| grep -E "error:|warning: .*[Pp]rovision|BUILD (SUCCEEDED|FAILED)" || true
app=ios/build/Build/Products/$config-iphoneos/App.app
[ -d "$app" ] || { echo "The build failed: run the xcodebuild line above without the grep to see why."; exit 1; }

# The first paired iPhone that is reachable, or the one named in IOS_DEVICE.
device="${IOS_DEVICE:-$(xcrun devicectl list devices 2>/dev/null | awk '/iPhone/ && /available \(paired\)|connected/ {for (i = 1; i <= NF; i++) if ($i ~ /^[0-9A-F-]{36}$/) {print $i; exit}}')}"
[ -n "$device" ] || { echo "Built, but no iPhone is reachable. Unlock it, connect it, and run this again."; exit 1; }
xcrun devicectl device install app --device "$device" "$app"
xcrun devicectl device process launch --device "$device" "$CAPACITOR_APP_ID" || echo "Installed. Open Parasol Writer on the iPhone (the first time: Settings › General › VPN & Device Management › trust your developer certificate)."
