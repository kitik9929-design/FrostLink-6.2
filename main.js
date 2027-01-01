'use strict';
const { app, BrowserWindow, ipcMain, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const net = require('net');
const http = require('http');
const https = require('https');
const { spawn, spawnSync, execFileSync } = require('child_process');
const Core = require('./shared/xray');
const QRCode = require('qrcode');

let win = null;
let engine = null;
let state = 'stopped';
let proxyBackup = null;
let activeConfigPath = null;
const SETTINGS_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings';
const PROXY_VALUES = ['ProxyEnable', 'ProxyServer', 'ProxyOverride', 'AutoConfigURL', 'AutoDetect'];


function externalResource(relativePath) {
  const packagedPath = path.join(__dirname, relativePath);
  // Executables and PowerShell scripts cannot be launched directly from app.asar.
  return packagedPath.replace(/app\.asar([\\/])/, 'app.asar.unpacked$1');
}

function userDataDir() {
  const dir = path.join(app.getPath('userData'), 'runtime');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}
function cleanupRuntimeConfig() {
  const target = activeConfigPath || path.join(userDataDir(), 'xray-runtime.json');
  try { if (fs.existsSync(target)) fs.unlinkSync(target); } catch (_) {}
  if (activeConfigPath === target) activeConfigPath = null;
}
function emitState(value, detail) {
  state = value;
  if (win && !win.isDestroyed()) win.webContents.send('frostlink:status-event', { state: value, detail: detail || '' });
}
function snapshotProxyValues() {
  // Query the key once so a registry access error cannot be mistaken for five missing values.
  const out = execFileSync('reg.exe', ['query', SETTINGS_KEY], { encoding: 'utf8', windowsHide: true });
  const backup = {};
  PROXY_VALUES.forEach(name => {
    const line = out.split(/\r?\n/).filter(x => new RegExp('\\s' + name + '\\s+REG_').test(x))[0];
    if (!line) { backup[name] = { exists: false }; return; }
    const m = line.trim().match(/^\S+\s+(REG_\w+)\s+(.*)$/);
    if (!m) throw new Error('Не удалось прочитать исходное значение реестра: ' + name);
    backup[name] = { exists: true, type: m[1], value: m[2].trim() };
  });
  return backup;
}
function regAdd(name, item) {
  if (!item || !item.exists) {
    try { execFileSync('reg.exe', ['delete', SETTINGS_KEY, '/v', name, '/f'], { stdio: 'ignore', windowsHide: true }); } catch (_) {}
    return;
  }
  execFileSync('reg.exe', ['add', SETTINGS_KEY, '/v', name, '/t', item.type, '/d', item.value, '/f'], { stdio: 'ignore', windowsHide: true });
}
function notifyInternetSettings() {
  const ps = externalResource(path.join('scripts', 'Refresh-InternetSettings.ps1'));
  try { spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ps], { windowsHide: true, timeout: 8000 }); } catch (_) {}
}
function saveProxyBackup() {
  const file = path.join(userDataDir(), 'proxy-backup.json');
  const temp = file + '.tmp';
  const backup = snapshotProxyValues();
  fs.writeFileSync(temp, JSON.stringify(backup, null, 2), 'utf8');
  fs.renameSync(temp, file);
  proxyBackup = backup;
}
function isValidProxyBackup(value) {
  if (!value || typeof value !== 'object') return false;
  return PROXY_VALUES.every(name => {
    const item = value[name];
    if (!item || typeof item.exists !== 'boolean') return false;
    if (!item.exists) return true;
    return (item.type === 'REG_SZ' || item.type === 'REG_DWORD' || item.type === 'REG_EXPAND_SZ') && typeof item.value === 'string';
  });
}
function snapshotsEqual(a, b) {
  return PROXY_VALUES.every(name => {
    const left = a[name], right = b[name];
    return !!left && !!right && left.exists === right.exists &&
      (!left.exists || (left.type === right.type && left.value === right.value));
  });
}
function restoreProxy() {
  const file = path.join(userDataDir(), 'proxy-backup.json');
  let backup = proxyBackup;
  if (!backup && fs.existsSync(file)) {
    try { backup = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { backup = null; }
  }
  if (!backup) return;
  if (!isValidProxyBackup(backup)) {
    proxyBackup = null;
    emitState('error', 'Резервная копия прокси повреждена. FrostLink не менял настройки автоматически; файл сохранён для ручной проверки.');
    return;
  }
  let restored = true;
  PROXY_VALUES.forEach(name => { try { regAdd(name, backup[name]); } catch (_) { restored = false; } });
  try { if (!snapshotsEqual(backup, snapshotProxyValues())) restored = false; } catch (_) { restored = false; }
  notifyInternetSettings();
  if (restored) {
    proxyBackup = null;
    try { fs.unlinkSync(file); } catch (_) {}
  } else {
    proxyBackup = backup;
    emitState('error', 'Не удалось подтвердить восстановление всех исходных настроек прокси. Резервная копия сохранена.');
  }
}
function enableSystemProxy() {
  saveProxyBackup();
  try {
    regAdd('ProxyEnable', { exists: true, type: 'REG_DWORD', value: '1' });
    regAdd('ProxyServer', { exists: true, type: 'REG_SZ', value: 'http=127.0.0.1:10809;https=127.0.0.1:10809' });
    regAdd('ProxyOverride', { exists: true, type: 'REG_SZ', value: 'localhost;127.*;<local>' });
    regAdd('AutoConfigURL', { exists: false });
    const current = snapshotProxyValues();
    if (current.ProxyEnable.value !== '0x1' && current.ProxyEnable.value !== '1') throw new Error('Windows не подтвердил включение прокси.');
    if (current.ProxyServer.value !== 'http=127.0.0.1:10809;https=127.0.0.1:10809') throw new Error('Windows не сохранил адрес локального прокси.');
    if (current.ProxyOverride.value !== 'localhost;127.*;<local>') throw new Error('Windows не сохранил список исключений прокси.');
    if (current.AutoConfigURL.exists) throw new Error('Windows не отключил старый URL автонастройки прокси.');
    notifyInternetSettings();
  } catch (e) {
    restoreProxy();
    throw e;
  }
}
function portIsOpen(port, timeoutMs = 700) {
  return new Promise(resolve => {
    const s = net.createConnection({ host: '127.0.0.1', port });
    const done = value => { try { s.destroy(); } catch (_) {} resolve(value); };
    s.setTimeout(timeoutMs);
    s.once('connect', () => done(true));
    s.once('error', () => done(false));
    s.once('timeout', () => done(false));
  });
}
function runXrayTest(exe, configPath) {
  const result = spawnSync(exe, ['run', '-test', '-c', configPath], { cwd: path.dirname(exe), encoding: 'utf8', windowsHide: true, timeout: 15000 });
  if (result.error) throw new Error('Не удалось запустить Xray: ' + result.error.message);
  if (result.status !== 0) {
    const details = String(result.stderr || result.stdout || 'Проверка конфигурации не пройдена').slice(-1200);
    throw new Error('Xray отклонил конфигурацию: ' + details);
  }
}
async function connect(config) {
  if (process.platform !== 'win32') throw new Error('Эта сборка предназначена для Windows.');
  if (engine) await disconnect();
  const exe = externalResource(path.join('vendor', 'xray', 'xray.exe'));
  if (!fs.existsSync(exe)) throw new Error('Не найден Xray-core. Запусти desktop/scripts/Download-Xray-Win7.ps1.');
  if (await portIsOpen(10809) || await portIsOpen(10808)) throw new Error('Порт 10808 или 10809 уже занят. Закрой другое прокси-приложение и повтори попытку.');
  if (!config || !Array.isArray(config.inbounds) || !config.outbounds) throw new Error('Получена некорректная конфигурация.');
  const cfg = JSON.parse(JSON.stringify(config));
  cfg.inbounds = cfg.inbounds.filter(x => x.tag === 'socks-in' || x.tag === 'http-in');
  if (cfg.inbounds.length !== 2) throw new Error('В конфигурации отсутствуют локальные HTTP/SOCKS-входы.');
  const configPath = path.join(userDataDir(), 'xray-runtime.json');
  activeConfigPath = configPath;
  fs.writeFileSync(configPath, JSON.stringify(cfg, null, 2), { encoding: 'utf8', mode: 0o600 });
  try { runXrayTest(exe, configPath); } catch (e) { cleanupRuntimeConfig(); throw e; }
  emitState('starting', 'Запуск Xray-core…');
  const child = spawn(exe, ['run', '-c', configPath], { cwd: path.dirname(exe), windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  engine = child;
  let output = '';
  child.stdout.on('data', chunk => { output = (output + chunk.toString()).slice(-4000); });
  child.stderr.on('data', chunk => { output = (output + chunk.toString()).slice(-4000); });
  child.once('error', err => { if (engine === child) { engine = null; restoreProxy(); cleanupRuntimeConfig(); emitState('error', err.message); } });
  child.once('exit', (code) => {
    if (engine === child) {
      engine = null;
      restoreProxy();
      cleanupRuntimeConfig();
      emitState('stopped', code === 0 ? 'Ядро остановлено.' : 'Ядро завершилось с кодом ' + code + '.');
    }
  });
  const deadline = Date.now() + 12000;
  let ready = false;
  while (Date.now() < deadline && engine === child) {
    if (child.exitCode !== null) break;
    if (await portIsOpen(10809) && await portIsOpen(10808)) { ready = true; break; }
    await new Promise(r => setTimeout(r, 250));
  }
  if (!ready) {
    try { child.kill(); } catch (_) {}
    engine = null;
    child.once('exit', cleanupRuntimeConfig);
    if (child.exitCode !== null) cleanupRuntimeConfig();
    throw new Error('Xray не открыл локальные порты. ' + output.slice(-500));
  }
  try { enableSystemProxy(); }
  catch (e) {
    try { child.kill(); } catch (_) {}
    engine = null;
    restoreProxy();
    child.once('exit', cleanupRuntimeConfig);
    if (child.exitCode !== null) cleanupRuntimeConfig();
    throw new Error('Не удалось включить системный прокси Windows: ' + e.message);
  }
  emitState('connected', 'Системный прокси работает на 127.0.0.1:10809. Не все программы используют прокси Windows.');
  return { ok: true, detail: 'Прокси запущен. Удалённый сервер проверится при передаче трафика.' };
}
async function disconnect() {
  restoreProxy();
  const child = engine;
  engine = null;
  if (child) {
    try { child.kill(); } catch (_) {}
    await new Promise(resolve => {
      if (child.exitCode !== null) return resolve();
      const timer = setTimeout(resolve, 2500);
      child.once('exit', () => { clearTimeout(timer); resolve(); });
    });
    if (child.exitCode !== null) cleanupRuntimeConfig();
    else child.once('exit', cleanupRuntimeConfig);
  } else {
    cleanupRuntimeConfig();
  }
  emitState('stopped', 'Отключено. Исходные настройки системного прокси восстановлены.');
  return { ok: true };
}
function fetchText(urlText, redirects = 0) {
  return new Promise((resolve, reject) => {
    let url;
    try { url = new URL(urlText); } catch (_) { reject(new Error('Некорректный URL подписки.')); return; }
    if (url.protocol !== 'https:') { reject(new Error('Для защиты данных подписки используй HTTPS-ссылку.')); return; }
    if (redirects > 5) { reject(new Error('Слишком много перенаправлений.')); return; }
    const lib = url.protocol === 'https:' ? https : http;
    const req = lib.get(url, { headers: { 'User-Agent': 'FrostLink/0.6', 'Accept': 'text/plain, */*' }, timeout: 20000 }, res => {
      if ([301,302,303,307,308].includes(res.statusCode) && res.headers.location) {
        res.resume(); resolve(fetchText(new URL(res.headers.location, url).toString(), redirects + 1)); return;
      }
      if (res.statusCode < 200 || res.statusCode >= 300) { res.resume(); reject(new Error('Сервер подписки вернул HTTP ' + res.statusCode)); return; }
      const chunks = []; let size = 0;
      res.on('data', chunk => { size += chunk.length; if (size > 2 * 1024 * 1024) { req.destroy(new Error('Подписка больше 2 МБ.')); } else chunks.push(chunk); });
      res.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(new Error('Превышено время ожидания подписки.')));
    req.on('error', reject);
  });
}
function createWindow() {
  win = new BrowserWindow({ width: 1320, height: 860, minWidth: 900, minHeight: 620, backgroundColor: '#0a0d19', title: 'FrostLink', autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: false }
  });
  win.loadFile(path.join(__dirname, 'ui', 'index.html'));
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/i.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.on('closed', () => { win = null; });
}

ipcMain.handle('frostlink:connect', (_event, cfg) => connect(cfg));
ipcMain.handle('frostlink:disconnect', () => disconnect());
ipcMain.handle('frostlink:status', () => ({ state }));
ipcMain.handle('frostlink:fetch-subscription', (_event, url) => fetchText(String(url || '')));
ipcMain.handle('frostlink:make-qr', async (_event, payload) => {
  const text = String(payload || '');
  if (!text || text.length > 1800) throw new Error('Профиль слишком большой для QR-переноса.');
  return QRCode.toDataURL(text, { errorCorrectionLevel: 'M', margin: 2, width: 640 });
});

function recoverOrphanXray() {
  if (process.platform !== 'win32') return;
  const exe = externalResource(path.join('vendor', 'xray', 'xray.exe'));
  const config = path.join(userDataDir(), 'xray-runtime.json');
  const script = externalResource(path.join('scripts', 'Recover-Orphan-Xray.ps1'));
  if (!fs.existsSync(script) || !fs.existsSync(exe)) return;
  try {
    spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, '-XrayExe', exe, '-RuntimeConfig', config], { windowsHide: true, timeout: 7000 });
  } catch (_) {}
}

app.whenReady().then(() => {
  // Kill only this installation's orphaned Xray process, then recover user proxy settings.
  recoverOrphanXray();
  restoreProxy();
  cleanupRuntimeConfig();
  createWindow();
});
app.on('before-quit', () => {
  restoreProxy();
  const child = engine;
  engine = null;
  if (child) {
    child.once('exit', cleanupRuntimeConfig);
    try { child.kill(); } catch (_) {}
    if (child.exitCode !== null) cleanupRuntimeConfig();
  } else {
    cleanupRuntimeConfig();
  }
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
