# FrostLink 0.6.0

- Replaced the earlier design-only connection stub with platform bridges for Android VpnService/Xray and Windows Xray local proxy.
- Added common Xray profile parsing and configuration generation.
- Added pinned download scripts for the official Android AAR and Windows 7 x64 Xray core, each with SHA-256 verification.
- Added tests for VLESS Reality, VMess, Trojan, Shadowsocks, SOCKS, Base64 subscriptions, platform-specific configs and redaction.
- Fixed subscription URL persistence so Refresh can fetch the saved source; keep the selected endpoint when it remains present after refresh.
- Corrected Android gomobile callback method signatures to Java long return values.
- Added offline QR generation on Android/Windows and Android QR scanning for one-way profile transfer. QR payloads contain the selected profile secret; anyone who scans the code can import it.
- Clearly documented that QR is profile transfer, not live device pairing or a remote sync service.

- QR UI now labels the supported feature accurately as an offline single-profile transfer from TV/PC to Android phone; corrected the transfer direction in the instructions.
- Android subscription fetching now validates every redirect and rejects HTTPS-to-HTTP downgrade redirects.
- Shadowsocks profiles with plugin options are explicitly rejected until a compatible adapter is added, instead of silently dropping plugin settings.
- Fixed desktop shutdown wait and explicitly packaged QRCode runtime dependencies.
- Expanded regression tests for UTF-8 QR payload encoding, unsupported Shadowsocks plugin options and Android/Electron integration contracts.
- Windows proxy backup now fails closed if the registry snapshot cannot be read; runtime config cleanup is tied to Xray exit and app startup/shutdown.


## Engineering follow-up (0.6.1 source patch)

- Fixed the Android WebView-to-Java bridge to serialize Xray JSON into a Java `String`; the Electron bridge continues to receive a structured object.
- Synced the parser copies used by the Electron main process, Electron WebView and Android WebView so that unsupported Base64/Shadowsocks options behave consistently.
- Added post-write verification for the Windows system-proxy values before FrostLink reports the proxy as enabled.
- Added preflight checks for both local listener ports (10808 and 10809).
- Added a narrowly scoped Windows recovery script that terminates only the packaged FrostLink Xray executable when its command line references FrostLink's own runtime config; it then restores proxy values and removes stale runtime config on next launch.
- Included the PowerShell recovery scripts in the Electron package file list.
- Automated parser/QR tests remain separate from physical-device acceptance; no APK, installer or live tunnel is claimed as tested here.
