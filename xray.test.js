'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Core = require('../shared/xray.js');

function b64(value) { return Buffer.from(value, 'utf8').toString('base64'); }

test('parses VLESS Reality including encoded fragment and transport fields', () => {
  const uri = 'vless://11111111-1111-4111-8111-111111111111@edge.example.com:443?encryption=none&security=reality&sni=www.example.com&fp=chrome&pbk=PUBLIC_KEY&sid=1234&type=ws&path=%2Fedge&host=cdn.example.com#%D0%A2%D0%B5%D1%81%D1%82';
  const p = Core.parseUri(uri);
  assert.equal(p.type, 'vless');
  assert.equal(p.name, 'Тест');
  assert.equal(p.server, 'edge.example.com');
  assert.equal(p.port, 443);
  assert.equal(p.security, 'reality');
  assert.equal(p.publicKey, 'PUBLIC_KEY');
  assert.equal(p.network, 'ws');
  assert.equal(p.path, '/edge');
  const cfg = Core.buildXrayConfig(p, 'android', 'wlan0');
  const out = cfg.outbounds[0];
  assert.equal(out.protocol, 'vless');
  assert.equal(out.streamSettings.security, 'reality');
  assert.equal(out.streamSettings.wsSettings.path, '/edge');
  assert.equal(cfg.inbounds[0].protocol, 'tun');
  assert.equal(cfg.inbounds[0].settings.autoOutboundsInterface, 'wlan0');
});

test('parses VMess Base64 JSON', () => {
  const data = { v: '2', ps: 'VMess Office', add: 'vmess.example.net', port: '8443', id: '22222222-2222-4222-8222-222222222222', aid: '0', scy: 'auto', net: 'ws', tls: 'tls', sni: 'vmess.example.net', host: 'cdn.example.net', path: '/v2' };
  const p = Core.parseUri('vmess://' + b64(JSON.stringify(data)));
  assert.equal(p.name, 'VMess Office');
  assert.equal(p.network, 'ws');
  assert.equal(p.uuid, data.id);
  const cfg = Core.buildXrayConfig(p, 'windows-proxy');
  assert.equal(cfg.outbounds[0].protocol, 'vmess');
  assert.equal(cfg.outbounds[0].streamSettings.security, 'tls');
  assert.equal(cfg.inbounds[0].port, 10808);
  assert.equal(cfg.inbounds[1].port, 10809);
});

test('parses Trojan password URI and creates TLS outbound', () => {
  const p = Core.parseUri('trojan://topsecret@example.org:443?sni=example.org#Trojan');
  const cfg = Core.buildXrayConfig(p, 'windows-proxy');
  assert.equal(cfg.outbounds[0].protocol, 'trojan');
  assert.equal(cfg.outbounds[0].settings.servers[0].password, 'topsecret');
  assert.equal(cfg.outbounds[0].streamSettings.security, 'tls');
});

test('parses SIP002-style Shadowsocks URI', () => {
  const methodAndPassword = b64('chacha20-ietf-poly1305:secretpass');
  const p = Core.parseUri('ss://' + methodAndPassword + '@ss.example.org:8388#SS%20Node');
  assert.equal(p.type, 'ss');
  assert.equal(p.method, 'chacha20-ietf-poly1305');
  assert.equal(p.password, 'secretpass');
  const cfg = Core.buildXrayConfig(p, 'windows-proxy');
  assert.equal(cfg.outbounds[0].protocol, 'shadowsocks');
});

test('parses authenticated SOCKS link', () => {
  const p = Core.parseUri('socks5://user:pass@socks.example.org:1080#SOCKS');
  const cfg = Core.buildXrayConfig(p, 'android', 'eth0');
  assert.equal(cfg.outbounds[0].protocol, 'socks');
  assert.deepEqual(cfg.outbounds[0].settings.servers[0].users[0], { user: 'user', pass: 'pass' });
  assert.equal(cfg.inbounds[0].settings.autoOutboundsInterface, 'eth0');
});

test('parses plain and Base64 multi-line subscriptions and reports rejected rows', () => {
  const text = [
    'vless://11111111-1111-4111-8111-111111111111@one.example:443?security=tls#One',
    'this-is-not-a-profile',
    'trojan://secret@two.example:443#Two'
  ].join('\n');
  const parsed = Core.parseSubscription(text);
  assert.equal(parsed.length, 2);
  assert.equal(parsed.meta.rejected, 1);
  const encoded = Core.parseSubscription(b64(text));
  assert.equal(encoded.length, 2);
  assert.equal(encoded.meta.rejected, 1);
});

test('rejects Hysteria2 rather than silently generating a wrong Xray profile', () => {
  assert.throws(() => Core.parseUri('hysteria2://password@host.example:443'), /Hysteria2/);
});

test('redaction removes secrets from config snapshots', () => {
  const p = Core.parseUri('trojan://my-secret@example.org:443#node');
  const cfg = Core.buildXrayConfig(p, 'windows-proxy');
  const redacted = Core.redactConfig(cfg);
  assert.equal(JSON.stringify(redacted).includes('my-secret'), false);
  assert.equal(JSON.stringify(redacted).includes('***'), true);
});

test('rejects unsupported transports and missing Reality public key', () => {
  const unsupported = Core.parseUri('vless://11111111-1111-4111-8111-111111111111@a.example:443?type=xhttp');
  assert.throws(() => Core.buildXrayConfig(unsupported, 'windows-proxy'), /не поддержан/);
  const missingKey = Core.parseUri('vless://11111111-1111-4111-8111-111111111111@a.example:443?security=reality');
  assert.throws(() => Core.buildXrayConfig(missingKey, 'android', 'wlan0'), /pbk/);
});

test('plain URI subscriptions still parse in WebView where Node Buffer is absent', () => {
  const originalBuffer = global.Buffer;
  try {
    global.Buffer = undefined;
    const uri = 'vless://11111111-1111-4111-8111-111111111111@webview.example:443?security=tls#WebView';
    const profiles = Core.parseSubscription(uri);
    assert.equal(profiles.length, 1);
    assert.equal(profiles[0].name, 'WebView');
    assert.equal(Core.decodeB64('not-a-base64://uri'), '');
  } finally {
    global.Buffer = originalBuffer;
  }
});


test('base64 profile QR payload round-trips UTF-8 in a WebView without Node Buffer', () => {
  const originalBuffer = global.Buffer;
  try {
    global.Buffer = undefined;
    const raw = 'vless://11111111-1111-4111-8111-111111111111@qr.example:443?security=tls#Тестовый профиль';
    const encoded = Core.encodeB64(raw);
    assert.equal(Core.decodeB64(encoded), raw);
  } finally {
    global.Buffer = originalBuffer;
  }
});

test('rejects Shadowsocks plugin options instead of silently discarding them', () => {
  const payload = b64('aes-128-gcm:password');
  assert.throws(
    () => Core.parseUri('ss://' + payload + '@ss.example:8388/?plugin=obfs-local%3Bobfs%3Dhttp'),
    /plugin-параметры/
  );
});


test('Android WebView serializes config for the Java String bridge', () => {
  const appSource = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
  const serviceSource = fs.readFileSync(path.join(__dirname, '..', 'android/app/src/main/java/com/frostlink/client/MainActivity.java'), 'utf8');
  assert.match(appSource, /native\.connect\(platform==='android'\?JSON\.stringify\(cfg\):cfg\)/);
  assert.match(serviceSource, /@JavascriptInterface public String connect\(String config\)/);
});

test('all WebView and Electron parser copies stay in sync', () => {
  const root = path.join(__dirname, '..');
  const source = fs.readFileSync(path.join(root, 'shared/xray.js'), 'utf8');
  for (const relative of ['desktop/shared/xray.js', 'desktop/ui/shared/xray.js', 'android/app/src/main/assets/web/shared/xray.js']) {
    assert.equal(fs.readFileSync(path.join(root, relative), 'utf8'), source, relative + ' must match shared/xray.js');
  }
});


test('Electron unpacks executable and external scripts from app.asar', () => {
  const root = path.join(__dirname, '..');
  const mainSource = fs.readFileSync(path.join(root, 'desktop/main.js'), 'utf8');
  const packageJson = JSON.parse(fs.readFileSync(path.join(root, 'desktop/package.json'), 'utf8'));
  assert.match(mainSource, /function externalResource\(relativePath\)/);
  assert.match(mainSource, /app\.asar\.unpacked/);
  assert.deepEqual(packageJson.build.asarUnpack, ['vendor/xray/**', 'scripts/**']);
});


test('Windows proxy restoration validates the complete backup before writing', () => {
  const mainSource = fs.readFileSync(path.join(__dirname, '..', 'desktop/main.js'), 'utf8');
  assert.match(mainSource, /function isValidProxyBackup\(value\)/);
  assert.match(mainSource, /if \(!isValidProxyBackup\(backup\)\)/);
  assert.match(mainSource, /snapshotsEqual\(backup, snapshotProxyValues\(\)\)/);
});

test('Android VPN service stops after a failed start', () => {
  const serviceSource = fs.readFileSync(path.join(__dirname, '..', 'android/app/src/main/java/com/frostlink/client/FrostVpnService.java'), 'utf8');
  assert.match(serviceSource, /private void fail\(String detail\)[\s\S]*?stopForeground\(true\);\s*stopSelf\(\);/);
});


test('Android VPN refuses to chain through another VPN interface', () => {
  const serviceSource = fs.readFileSync(path.join(__dirname, '..', 'android/app/src/main/java/com/frostlink/client/FrostVpnService.java'), 'utf8');
  assert.match(serviceSource, /NetworkCapabilities\.TRANSPORT_VPN/);
  assert.match(serviceSource, /не может использовать активный VPN как физическую сеть/);
});

test('Windows config validation runs beside the Xray executable', () => {
  const mainSource = fs.readFileSync(path.join(__dirname, '..', 'desktop/main.js'), 'utf8');
  assert.match(mainSource, /spawnSync\(exe, \['run', '-test', '-c', configPath\], \{ cwd: path\.dirname\(exe\)/);
});


test('Android closes an unclaimed detached TUN descriptor through ParcelFileDescriptor', () => {
  const serviceSource = fs.readFileSync(path.join(__dirname, '..', 'android/app/src/main/java/com/frostlink/client/FrostVpnService.java'), 'utf8');
  assert.match(serviceSource, /ParcelFileDescriptor\.adoptFd\(detachedFd\)\.close\(\)/);
  assert.doesNotMatch(serviceSource, /Os\.close\(detachedFd\)/);
});


test('subscription refresh preserves profiles imported from other sources', () => {
  const appSource = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
  assert.match(appSource, /var retained=configs\.filter\(function\(p\)\{return p\.sourceName!==sourceName;\}\)/);
  assert.match(appSource, /configs=retained\.concat\(fresh\)/);
  assert.match(appSource, /sourceUrl\?name:'Импорт'/);
});

test('visual preferences survive app reload and device label is native-aware', () => {
  const appSource = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
  const androidSource = fs.readFileSync(path.join(__dirname, '..', 'android/app/src/main/java/com/frostlink/client/MainActivity.java'), 'utf8');
  const preloadSource = fs.readFileSync(path.join(__dirname, '..', 'desktop/preload.js'), 'utf8');
  assert.match(appSource, /function loadPreferences\(\)/);
  assert.match(appSource, /savePreference\('tv',on\)/);
  assert.match(androidSource, /FEATURE_LEANBACK/);
  assert.match(preloadSource, /getDeviceName: \(\) => 'Windows ПК'/);
});
