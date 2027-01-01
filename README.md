# FrostLink 0.6.1 Android / Android TV

This source targets Android 7.0+ (minSdk 24). It wraps the shared FrostLink interface in a WebView and uses Xray's Android `CoreController` from `libv2ray.aar` with Android `VpnService` and a TUN file descriptor.

## Prepare and build

1. Install Android Studio with Android SDK Platform 34 and a compatible JDK (17).
2. Run PowerShell `./scripts/Download-AndroidCore.ps1` from this folder. The script downloads the official `2dust/AndroidLibXrayLite` release AAR and verifies SHA-256.
3. Open this `android/` directory in Android Studio and build `app` (debug APK).
4. Install on Android 7+ phone or Android TV. Grant the VPN permission when Android asks.

The Android bridge initializes the gomobile runtime context before creating the controller. The application uses the TUN interface for Android system traffic. Its own application UID is excluded from the VPN route to prevent the Xray uplink from looping back into its own tunnel. The active physical interface is set on the Xray TUN inbound.

## Notes

- The AAR is a native dependency; it is intentionally fetched separately rather than silently copied from an unverified mirror.
- Android 7 / API 24 is the minimum supported target here. Devices with broken/old vendor WebView implementations may need a system WebView update.
- The QR feature provides a one-way offline transfer of the selected profile: a TV or PC displays the QR, and the Android phone scans and imports it. It is not a live device-pairing service. The QR contains the profile access secret.
- Subscription imports are HTTPS-only in the native Android bridge. Device testing is still required, especially on the Hyundai Android TV firmware and its Wi-Fi/Ethernet interface naming.
