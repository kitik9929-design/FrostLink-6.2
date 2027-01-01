# FrostLink 0.6.1 Desktop (Windows 7 x64+)

Desktop mode runs Xray-core with local SOCKS5 and HTTP inbounds, can generate an offline QR image for the selected profile, then enables the Windows per-user system proxy. It is a real proxy mode, **not a full-device TUN VPN**: software that ignores Windows proxy settings will not be routed through it.

## Build

1. Build on Windows 10/11 with Node.js 20 and npm, or use the included GitHub Actions workflow. The packaged Electron 22 runtime is selected for Windows 7 compatibility. Xray and PowerShell helpers are unpacked from `app.asar` so Windows can launch them as real files.
2. In PowerShell run `./scripts/Download-Xray-Win7.ps1` from this folder.
3. Run `npm install` and `npm run pack:win`.
4. The installer appears in `dist/` and is intended for Windows 7 x64 and newer.

Electron 22.3.27 is pinned because this build targets Windows 7. Newer Electron lines may no longer support it. The Xray ZIP is downloaded from the official Xray-core release and checked against a pinned SHA-256 digest.

On connect, FrostLink saves the previous Windows proxy registry values, starts Xray locally, and only enables the proxy after both local ports are accepting connections. On normal disconnect it restores the previous values. If Windows or the app is killed unexpectedly, FrostLink targets its own Xray process and the backup is restored on the next app launch; `RECOVERY_DISABLE_PROXY.bat` is also included for emergency manual recovery.

## Limits

- This release does not install a Wintun driver or establish a system-wide Windows TUN.
- A running local core means the local listener is ready; it does not prove the remote server is reachable until traffic is sent.
- The Xray child process is stopped on disconnect. Windows proxy settings are restored on normal exit and the next launch after an unexpected exit; if registry restoration fails, the backup file is retained for recovery.
