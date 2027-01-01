# FrostLink 0.6.1 — acceptance checklist

## Automated checks

Run from the repository root:

```sh
node --check app.js
node --check shared/xray.js
node --check desktop/main.js
node --check desktop/preload.js
node --test tests/*.test.js
```

The current suite covers VLESS Reality + WebSocket, VMess Base64, Trojan TLS, SIP002 Shadowsocks, authenticated SOCKS, plain/Base64 subscription lists, unsupported Hysteria2, unsupported transports, missing Reality public key, redaction, WebView Base64 behavior, QR UTF-8, Android bridge contracts, parser-copy parity, Windows proxy recovery checks and ASAR unpacking. An additional test invokes the official Windows Xray executable against generated config fixtures when the binary is present (as it is in the Windows build workflow); this test is skipped on developer machines without that binary.

## Android 7 / Android TV manual acceptance

- Install the debug APK on Android API 24 and one newer Android version; grant VPN permission.
- Import a known-good VLESS Reality/WS profile and confirm the UI shows a server.
- Connect and confirm Android's VPN key/status indicator appears; stop and verify it disappears.
- Check that physical network handover does not create a routing loop; repeat with Wi-Fi and Ethernet where available.
- Check IPv4, IPv6 and DNS from a controlled test endpoint; verify DNS does not escape the tunnel.
- On the TV, generate the QR for a test profile. On the phone, scan it and confirm the imported endpoint matches. Confirm another phone can read the QR too, demonstrating that it is a transferable secret.
- Repeat using the actual Hyundai TV firmware and its remote control; inspect focus movement, text scale, memory use and resume after screen-off.

## Windows 7 x64 manual acceptance

- Install the NSIS package on a clean Windows 7 x64 machine with required system updates.
- Record initial WinINet proxy values, connect using a known-good profile and verify only local `127.0.0.1` listeners are active.
- Open a browser that honors Windows system proxy settings and test a controlled endpoint. Compare it with a program that ignores the system proxy to confirm the documented limitation.
- Disconnect and verify every original proxy value is restored. Repeat by force-closing the app and opening it again to test backup recovery.
- Generate a QR in the desktop shell and scan it with the Android FrostLink app.

## Release gate

Do not call a build production-ready until Android API 24 and the target Hyundai TV, Windows 7 x64, proxy restoration, real provider connectivity, DNS, IPv4/IPv6 and QR transfer have all passed on physical devices. A green parser test or successful Xray process start is not a substitute for those checks.
