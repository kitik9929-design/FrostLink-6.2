# Third-party notices

FrostLink is an independent client and does not include or operate VPN servers. Third-party runtime components are fetched from their upstream release/package sources. Keep these notices with any redistribution and review all licenses for the exact binaries you ship.

| Component | Version used by this source build | License / notice | Source |
|---|---:|---|---|
| Xray-core Windows runtime | v26.12.31 (`Xray-win7-64.zip`) | Mozilla Public License 2.0; verify notices and dependency obligations for the selected release | https://github.com/XTLS/Xray-core |
| AndroidLibXrayLite | v26.12.31 (`libv2ray.aar`) | Repository identifies LGPL-3.0; see the upstream license and source instructions | https://github.com/2dust/AndroidLibXrayLite |
| ZXing Android Embedded | 4.3.0 | Apache License 2.0 | https://github.com/journeyapps/zxing-android-embedded |
| node-qrcode | 1.5.4 | MIT | https://github.com/soldair/node-qrcode |
| Electron | 22.3.27 | MIT | https://github.com/electron/electron |
| electron-builder | 23.6.0 | MIT | https://github.com/electron-userland/electron-builder |

Xray-core's repository is marked MPL-2.0, while the Android wrapper repository identifies itself as LGPL-3.0. Native wrappers and transitive dependencies can have separate license conditions. Do not assume one license covers all included components. Obtain the exact upstream source and notices corresponding to the AAR and Xray binary before public distribution.
