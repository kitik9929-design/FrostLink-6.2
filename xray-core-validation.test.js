'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const Core = require('../shared/xray.js');

const xrayExe = path.join(__dirname, '..', 'desktop', 'vendor', 'xray', 'xray.exe');
const hasCore = fs.existsSync(xrayExe);

test('official Xray binary accepts generated Windows proxy configs', { skip: hasCore ? false : 'official Windows Xray binary is downloaded by the Windows build workflow' }, () => {
  const links = [
    'vless://11111111-1111-4111-8111-111111111111@vless.example:443?security=tls&sni=vless.example#VLESS',
    'vmess://' + Buffer.from(JSON.stringify({v:'2',ps:'VMess',add:'vmess.example',port:'443',id:'22222222-2222-4222-8222-222222222222',aid:'0',scy:'auto',net:'tcp',tls:'tls'})).toString('base64'),
    'trojan://test-password@trojan.example:443?sni=trojan.example#Trojan',
    'ss://' + Buffer.from('chacha20-ietf-poly1305:test-password').toString('base64') + '@ss.example:8388#Shadowsocks',
    'socks5://test-user:test-password@socks.example:1080#SOCKS'
  ];
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'frostlink-xray-test-'));
  try {
    links.forEach((link, index) => {
      const profile = Core.parseUri(link);
      const config = Core.buildXrayConfig(profile, 'windows-proxy');
      const file = path.join(tempDir, 'profile-' + index + '.json');
      fs.writeFileSync(file, JSON.stringify(config), 'utf8');
      const result = spawnSync(xrayExe, ['run', '-test', '-c', file], {
        cwd: path.dirname(xrayExe), encoding: 'utf8', windowsHide: true, timeout: 30000
      });
      assert.ifError(result.error);
      assert.equal(result.status, 0, 'Xray rejected ' + profile.type + ': ' + String(result.stderr || result.stdout || '').slice(-1200));
    });
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});
