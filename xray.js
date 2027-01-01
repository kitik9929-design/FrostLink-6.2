/* FrostLink profile parser + Xray config builder. No credentials are logged. */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.FrostLinkCore = api;
}(typeof window !== 'undefined' ? window : (typeof self !== 'undefined' ? self : this), function () {
  'use strict';
  var SUPPORTED = ['vless', 'vmess', 'trojan', 'ss', 'socks', 'socks5'];

  function decodeB64(input) {
    var s = String(input || '').replace(/-/g, '+').replace(/_/g, '/').replace(/\s/g, '');
    if (!s || !/^[A-Za-z0-9+/]*={0,2}$/.test(s) || s.length % 4 === 1) return '';
    while (s.length % 4) s += '=';
    if (typeof Buffer !== 'undefined') return Buffer.from(s, 'base64').toString('utf8');
    try {
      var bin = atob(s), out = '';
      for (var i = 0; i < bin.length; i++) out += '%' + ('00' + bin.charCodeAt(i).toString(16)).slice(-2);
      try { return decodeURIComponent(out); } catch (_) { return bin; }
    } catch (_) { return ''; }
  }
  function encodeB64(input) {
    if (typeof Buffer !== 'undefined') return Buffer.from(String(input), 'utf8').toString('base64');
    return btoa(unescape(encodeURIComponent(String(input))));
  }
  function decodePart(v) { try { return decodeURIComponent(v || ''); } catch (_) { return v || ''; } }
  function intPort(v) {
    var n = Number(v);
    if (!Number.isInteger(n) || n < 1 || n > 65535) throw new Error('Порт должен быть от 1 до 65535');
    return n;
  }
  function hostFromUrl(u) { return String(u.hostname || '').replace(/^\[|\]$/g, ''); }
  function queryValue(q, names, fallback) {
    for (var i = 0; i < names.length; i++) {
      var v = q.get(names[i]);
      if (v !== null && v !== '') return v;
    }
    return fallback;
  }
  function parseVmess(raw) {
    var body = raw.slice(raw.indexOf('://') + 3).split('#')[0];
    var j;
    try { j = JSON.parse(decodeB64(body)); } catch (_) { throw new Error('Неверная VMess Base64-ссылка'); }
    var host = String(j.add || j.address || '').trim();
    if (!host) throw new Error('В VMess не указан сервер');
    return {
      id: '', name: decodePart(j.ps || '') || host, type: 'vmess', server: host,
      port: intPort(j.port), raw: raw, uuid: String(j.id || ''), alterId: Number(j.aid || 0),
      cipher: String(j.scy || j.cipher || 'auto'), network: String(j.net || 'tcp').toLowerCase(),
      tls: String(j.tls || '').toLowerCase(), sni: String(j.sni || j.host || ''),
      hostHeader: String(j.host || ''), path: String(j.path || ''),
      fingerprint: String(j.fp || ''), alpn: String(j.alpn || '')
    };
  }
  function parseShadowsocks(raw) {
    var body = raw.slice(5).split('#')[0];
    var label = decodePart((raw.split('#')[1] || '').replace(/\+/g, '%20'));
    var at = body.lastIndexOf('@');
    var auth = '', serverPart = '';
    if (at >= 0) {
      auth = body.slice(0, at);
      serverPart = body.slice(at + 1);
      if (auth.indexOf(':') < 0) {
        var decodedAuth = decodeB64(auth);
        if (decodedAuth.indexOf(':') >= 0) auth = decodedAuth;
      }
    } else {
      var decoded = decodeB64(body);
      var idx = decoded.lastIndexOf('@');
      if (idx < 0) throw new Error('Не удалось разобрать Shadowsocks ссылку');
      auth = decoded.slice(0, idx); serverPart = decoded.slice(idx + 1);
    }
    var colon = auth.indexOf(':');
    if (colon < 1) throw new Error('В Shadowsocks не указаны метод и пароль');
    var method = decodePart(auth.slice(0, colon));
    var password = decodePart(auth.slice(colon + 1));
    var u;
    try { u = new URL('ss://' + serverPart); } catch (_) { throw new Error('Неверный адрес Shadowsocks'); }
    var host = hostFromUrl(u);
    if (!host) throw new Error('В Shadowsocks не указан сервер');
    if (u.searchParams.get('plugin')) throw new Error('Shadowsocks plugin-параметры пока не поддерживаются FrostLink; профиль не импортирован, чтобы не потерять настройки.');
    return { name: label || host, type: 'ss', server: host, port: intPort(u.port), method: method, password: password, raw: raw };
  }
  function parseUri(raw) {
    var proto = raw.slice(0, raw.indexOf(':')).toLowerCase();
    if (proto === 'vmess') return parseVmess(raw);
    if (proto === 'ss') return parseShadowsocks(raw);
    if (['vless', 'trojan', 'socks', 'socks5'].indexOf(proto) < 0) {
      if (proto === 'hysteria2' || proto === 'hy2') throw new Error('Hysteria2 не поддерживается выбранным Xray-ядром. Нужен отдельный движок sing-box.');
      throw new Error('Протокол не поддерживается: ' + (proto || 'неизвестный'));
    }
    var u;
    try { u = new URL(raw); } catch (_) { throw new Error('Повреждённая ссылка'); }
    var host = hostFromUrl(u), port = intPort(u.port);
    if (!host) throw new Error('В ссылке не указан сервер');
    var name = decodePart((u.hash || '').replace(/^#/, '').replace(/\+/g, '%20')) || host;
    var user = decodePart(u.username || ''), pass = decodePart(u.password || '');
    var q = u.searchParams;
    var profile = { name: name, type: proto, server: host, port: port, raw: raw, username: user, password: pass };
    profile.network = String(queryValue(q, ['type', 'network'], 'tcp')).toLowerCase();
    profile.security = String(queryValue(q, ['security'], proto === 'trojan' ? 'tls' : 'none')).toLowerCase();
    profile.sni = String(queryValue(q, ['sni', 'servername', 'serverName'], ''));
    profile.fingerprint = String(queryValue(q, ['fp', 'fingerprint'], ''));
    profile.publicKey = String(queryValue(q, ['pbk', 'publicKey'], ''));
    profile.shortId = String(queryValue(q, ['sid', 'shortId'], ''));
    profile.spiderX = String(queryValue(q, ['spx', 'spiderX'], '/'));
    profile.alpn = String(queryValue(q, ['alpn'], ''));
    profile.path = String(queryValue(q, ['path'], ''));
    profile.hostHeader = String(queryValue(q, ['host'], ''));
    profile.serviceName = String(queryValue(q, ['serviceName', 'service_name'], profile.path));
    profile.flow = String(queryValue(q, ['flow'], ''));
    profile.encryption = String(queryValue(q, ['encryption'], 'none'));
    profile.allowInsecure = false;
    profile.method = String(queryValue(q, ['method'], ''));
    return profile;
  }
  function parseSubscription(text) {
    var raw = String(text || '').replace(/^\uFEFF/, '').trim();
    if (!raw) throw new Error('Нет данных для импорта');
    var maybe = decodeB64(raw);
    if (maybe && /(?:vless|vmess|trojan|ss|socks5?):\/\//i.test(maybe) && !/(?:vless|vmess|trojan|ss|socks5?):\/\//i.test(raw)) raw = maybe;
    var lines = raw.split(/\r?\n/), profiles = [], rejected = [];
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim();
      if (!line || line.charAt(0) === '#' || line.slice(0, 2) === '//') continue;
      try { profiles.push(parseUri(line)); }
      catch (e) { rejected.push({ line: i + 1, reason: e.message }); }
    }
    if (!profiles.length) {
      var reason = rejected.length ? rejected[0].reason : 'В источнике нет поддерживаемых ссылок';
      throw new Error(reason);
    }
    profiles.meta = { rejected: rejected.length, rejectedLines: rejected };
    return profiles;
  }
  function safeId() { return 'fl-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 9); }
  function transportFor(p) {
    var network = p.network || 'tcp', q = {};
    if (network === 'ws') {
      q.network = 'ws'; q.wsSettings = { path: p.path || '/', headers: {} };
      if (p.hostHeader) q.wsSettings.headers.Host = p.hostHeader;
    } else if (network === 'grpc') {
      q.network = 'grpc'; q.grpcSettings = { serviceName: p.serviceName || p.path || '' };
    } else if (network === 'httpupgrade') {
      q.network = 'httpupgrade'; q.httpupgradeSettings = { path: p.path || '/', host: p.hostHeader || '' };
    } else if (network === 'tcp' || network === 'raw') {
      q.network = 'tcp';
    } else {
      throw new Error('Транспорт ' + network + ' пока не поддержан в FrostLink');
    }
    if (p.security === 'reality') {
      if (!p.publicKey) throw new Error('Для Reality нужен публичный ключ pbk');
      q.security = 'reality'; q.realitySettings = {
        serverName: p.sni || p.server, fingerprint: p.fingerprint || 'chrome',
        publicKey: p.publicKey, shortId: p.shortId || '', spiderX: p.spiderX || '/',
        show: false
      };
    } else if (p.security === 'tls' || p.tls === 'tls') {
      q.security = 'tls'; q.tlsSettings = {
        serverName: p.sni || p.hostHeader || p.server,
        allowInsecure: false
      };
      if (p.alpn) q.tlsSettings.alpn = p.alpn.split(',').map(function (s) { return s.trim(); }).filter(Boolean);
      if (p.fingerprint) q.tlsSettings.fingerprint = p.fingerprint;
    } else {
      q.security = 'none';
    }
    return q;
  }
  function outboundFor(p) {
    var stream = transportFor(p), out;
    if (p.type === 'vless') {
      if (!p.username) throw new Error('В VLESS не найден UUID');
      out = { protocol: 'vless', settings: { vnext: [{ address: p.server, port: p.port, users: [{ id: p.username, encryption: p.encryption || 'none' }] }] }, streamSettings: stream };
      if (p.flow) out.settings.vnext[0].users[0].flow = p.flow;
    } else if (p.type === 'vmess') {
      if (!p.uuid) throw new Error('В VMess не найден UUID');
      out = { protocol: 'vmess', settings: { vnext: [{ address: p.server, port: p.port, users: [{ id: p.uuid, alterId: Number(p.alterId || 0), security: p.cipher || 'auto' }] }] }, streamSettings: stream };
    } else if (p.type === 'trojan') {
      if (!p.username && !p.password) throw new Error('В Trojan не найден пароль');
      out = { protocol: 'trojan', settings: { servers: [{ address: p.server, port: p.port, password: p.username || p.password }] }, streamSettings: stream };
    } else if (p.type === 'ss') {
      if (!p.method || !p.password) throw new Error('В Shadowsocks не хватает метода или пароля');
      out = { protocol: 'shadowsocks', settings: { servers: [{ address: p.server, port: p.port, method: p.method, password: p.password }] } };
    } else if (p.type === 'socks' || p.type === 'socks5') {
      var srv = { address: p.server, port: p.port };
      if (p.username) srv.users = [{ user: p.username, pass: p.password || '' }];
      out = { protocol: 'socks', settings: { servers: [srv] } };
    } else {
      throw new Error('Неизвестный тип профиля: ' + p.type);
    }
    out.tag = 'proxy';
    return out;
  }
  function buildXrayConfig(profile, platform, physicalInterface) {
    var outbound = outboundFor(profile), config = {
      log: { loglevel: 'warning' },
      inbounds: [], outbounds: [outbound, { tag: 'direct', protocol: 'freedom', settings: {} }, { tag: 'block', protocol: 'blackhole', settings: {} }],
      routing: { domainStrategy: 'AsIs', rules: [] }
    };
    if (platform === 'android') {
      config.inbounds.push({ tag: 'tun-in', port: 0, protocol: 'tun', settings: {
        name: 'frostlink0', desc: 'FrostLink Android VPN', mtu: 1500,
        autoOutboundsInterface: physicalInterface || '@ACTIVE_INTERFACE'
      } });
      config.routing.rules.push({ type: 'field', inboundTag: ['tun-in'], outboundTag: 'proxy' });
    } else if (platform === 'windows-proxy') {
      config.inbounds.push(
        { tag: 'socks-in', listen: '127.0.0.1', port: 10808, protocol: 'socks', settings: { auth: 'noauth', udp: true, ip: '127.0.0.1' } },
        { tag: 'http-in', listen: '127.0.0.1', port: 10809, protocol: 'http', settings: { allowTransparent: false } }
      );
      config.routing.rules.push({ type: 'field', inboundTag: ['socks-in', 'http-in'], outboundTag: 'proxy' });
    } else {
      throw new Error('Неизвестная платформа');
    }
    return config;
  }
  function redactConfig(config) {
    var copy = JSON.parse(JSON.stringify(config));
    function walk(o) {
      if (!o || typeof o !== 'object') return;
      Object.keys(o).forEach(function (k) {
        if (/password|id|publickey|shortid|user/i.test(k)) o[k] = '***'; else walk(o[k]);
      });
    }
    walk(copy); return copy;
  }
  return { SUPPORTED: SUPPORTED.slice(), decodeB64: decodeB64, encodeB64: encodeB64, parseUri: parseUri,
    parseSubscription: parseSubscription, safeId: safeId, buildXrayConfig: buildXrayConfig, redactConfig: redactConfig };
}));
