# FrostLink 0.6.1 — архитектура и границы доверия

## High-level layout

- `shared/xray.js` is the shared, dependency-light parser and Xray JSON configuration builder. The Android WebView and Electron window load the same interface and shared module. Appearance preferences persist locally; subscription refresh preserves profiles imported from other sources.
- `android/` wraps the interface in a WebView. A native `VpnService` creates the OS TUN descriptor, excludes FrostLink's own application UID from its VPN route, passes the descriptor to `libv2ray`, and binds Xray's own outbound sockets to the physical network interface.
- `desktop/` launches the Windows 7 x64 Xray binary with local SOCKS5 and HTTP listeners. After both listeners are ready, it saves the current per-user WinINet proxy values and enables the system proxy. It restores the original values on disconnect, engine exit, or next launch after an interrupted session.
- `tests/` contains Node's built-in test runner checks for link parsing, subscription decoding, platform-specific config generation, unsupported features and secret redaction.

## Data flow

1. The user imports a single share link or an HTTPS subscription URL.
2. The shared parser converts recognized lines into profile objects. Invalid lines are counted and reported. Unknown protocols/transports and unsupported Shadowsocks plugin parameters are rejected rather than guessed.
3. A selected profile is converted into an Xray outbound. Android receives a `tun` inbound; Windows receives loopback-only SOCKS5 and HTTP inbounds.
4. The native shell validates and starts the engine. A successful start means the local process/tunnel started; it does not prove the remote provider endpoint is reachable.
5. QR transfer serializes one selected raw link into a prefixed Base64 payload. The current device label is identified through Android Leanback capability or the Windows desktop bridge. No cloud service is contacted. The QR therefore contains the connection secret and must be kept private.

## Platform behavior

### Android 7+ / Android TV

Minimum API is 24. The app obtains Android's VPN consent, establishes a TUN interface, applies IPv4 and IPv6 default routes and DNS servers, excludes its own UID, and passes the detached file descriptor to `libv2ray`. The Xray TUN inbound uses `autoOutboundsInterface` with the active physical interface to avoid routing the Xray uplink back into its own TUN. The native subscription fetcher enforces HTTPS on every redirect and caps a response at 2 MiB.

### Windows 7 x64

The desktop client is a per-user system-proxy client, not a full-device TUN. It starts the official Windows 7 x64 Xray build, listens only on `127.0.0.1`, and changes WinINet proxy values only after the local listeners are ready. It records the original values, verifies the new proxy values after applying them, and attempts to restore the original values on every normal or recoverable exit. If the app is interrupted, the next launch narrowly matches and stops only its own Xray process before restoring the saved proxy state. Applications that ignore the system proxy are outside this routing path.

## Security and privacy boundaries

- FrostLink does not provide VPN servers. Users must supply profiles from a provider they trust.
- Subscription URLs must use HTTPS. Redirects to HTTP are rejected. Downloads are capped at 2 MiB.
- QR codes and exported text files contain working credentials. Anyone who can read the QR/file can import the profile.
- Profile objects currently live in WebView/Electron local storage without application-level encryption. The Windows runtime config is temporary and removed after the child process exits; a crash can leave it until next-launch recovery, where FrostLink first targets only its own Xray process and then removes the stale config.
- Windows listeners are loopback-only. The Windows mode does not claim to route applications that ignore system-proxy settings.
- No kill-switch or independent leak-proof guarantee is claimed. Validate DNS, IPv4/IPv6, reconnect behavior and provider reachability on real target hardware before relying on the app.

## Engine and dependency pins

- Xray-core release: `v26.12.31`.
- Android wrapper: `2dust/AndroidLibXrayLite` release `v26.12.31`, API 24 binding, pinned SHA-256 in `android/scripts/Download-AndroidCore.ps1`.
- Windows engine: official `Xray-win7-64.zip`, pinned SHA-256 in `desktop/scripts/Download-Xray-Win7.ps1`.
- QR: JourneyApps ZXing Embedded `4.3.0` on Android and `qrcode` `1.5.4` on Electron.
- License notices and upstream project links are in `THIRD_PARTY_NOTICES.md`.

## Intentionally unsupported in 0.6

Hysteria2, Shadowsocks plugin transports, unrecognized VMess/VLESS transports, provider-specific API authentication, continuous/cloud device sync, Windows full-device TUN, per-app split routing, kill-switch, usage counters and automatic network recovery. Hysteria2 needs a separate compatible engine adapter; it is not silently converted to Xray.
