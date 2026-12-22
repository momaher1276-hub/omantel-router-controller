/**
 * Multi-vendor Omantel 5G/4G CPE Router Driver Layer
 * Supports: Huawei HiLink XML API, ZTE goform JSON API, Nokia FastMile CGI API,
 * and Generic/GreenPacket/TP-Link fallback through the native AndroidRouterBridge.
 */
(function (global) {
  'use strict';

  // ---------------- Pure-JS SHA-256 (works offline & on HTTP/file:// origins) ----------------
  function sha256Hex(ascii) {
    const rightRotate = (value, amount) => (value >>> amount) | (value << (32 - amount));
    const maxWord = Math.pow(2, 32);
    const words = [];
    const bytes = [];
    for (let i = 0; i < ascii.length; i++) {
      let c = ascii.charCodeAt(i);
      if (c < 0x80) bytes.push(c);
      else if (c < 0x800) bytes.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
      else bytes.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
    }
    const bitLen = bytes.length * 8;
    const hash = [
      0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
      0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19
    ];
    const k = [
      0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
      0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
      0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
      0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
      0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
      0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
      0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
      0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
    ];
    bytes.push(0x80);
    while (bytes.length % 64 !== 56) bytes.push(0);
    for (let i = 0; i < 4; i++) bytes.push(0);
    bytes.push((bitLen >>> 24) & 0xff, (bitLen >>> 16) & 0xff, (bitLen >>> 8) & 0xff, bitLen & 0xff);
    for (let i = 0; i < bytes.length; i += 4) {
      words.push((bytes[i] << 24) | (bytes[i + 1] << 16) | (bytes[i + 2] << 8) | bytes[i + 3]);
    }
    for (let j = 0; j < words.length; j += 16) {
      const w = words.slice(j, j + 16);
      for (let i = 16; i < 64; i++) {
        const s0 = rightRotate(w[i - 15], 7) ^ rightRotate(w[i - 15], 18) ^ (w[i - 15] >>> 3);
        const s1 = rightRotate(w[i - 2], 17) ^ rightRotate(w[i - 2], 19) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
      }
      let [a, b, c, d, e, f, g, h] = hash;
      for (let i = 0; i < 64; i++) {
        const S1 = rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25);
        const ch = (e & f) ^ (~e & g);
        const temp1 = (h + S1 + ch + k[i] + w[i]) | 0;
        const S0 = rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22);
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const temp2 = (S0 + maj) | 0;
        h = g; g = f; f = e; e = (d + temp1) | 0;
        d = c; c = b; b = a; a = (temp1 + temp2) | 0;
      }
      hash[0] = (hash[0] + a) | 0; hash[1] = (hash[1] + b) | 0;
      hash[2] = (hash[2] + c) | 0; hash[3] = (hash[3] + d) | 0;
      hash[4] = (hash[4] + e) | 0; hash[5] = (hash[5] + f) | 0;
      hash[6] = (hash[6] + g) | 0; hash[7] = (hash[7] + h) | 0;
    }
    return hash.map((v) => ((v >>> 0) + maxWord).toString(16).slice(1)).join('');
  }

  function b64(str) {
    try { return btoa(unescape(encodeURIComponent(str))); } catch (_) { return btoa(str); }
  }

  function xmlTag(xml, tag) {
    const re = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, 'i');
    const m = String(xml || '').match(re);
    return m ? m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').trim() : '';
  }

  function xmlBlocks(xml, tag) {
    const re = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, 'gi');
    const out = [];
    let m;
    while ((m = re.exec(String(xml || ''))) !== null) out.push(m[1]);
    return out;
  }

  function xmlEsc(str) {
    return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function parseDb(raw) {
    const m = String(raw || '').match(/-?\d+(\.\d+)?/);
    return m ? parseFloat(m[0]) : null;
  }

  // ---------------- Native Bridge Transport ----------------
  const nativeCallbacks = { http: {}, probe: {}, ping: {} };
  let reqCounter = 1;

  window.__nativeHttpCallback = (id, res) => {
    const fn = nativeCallbacks.http[id];
    if (fn) { delete nativeCallbacks.http[id]; fn(res); }
  };
  window.__nativeProbeCallback = (id, res) => {
    const fn = nativeCallbacks.probe[id];
    if (fn) { delete nativeCallbacks.probe[id]; fn(res); }
  };
  window.__nativePingCallback = (id, res) => {
    const fn = nativeCallbacks.ping[id];
    if (fn) { delete nativeCallbacks.ping[id]; fn(res); }
  };

  const hasAndroidBridge = () => typeof window.AndroidRouterBridge !== 'undefined';

  function nativeHttp(method, url, headers, body, trustLocalSelfSigned, timeoutMs) {
    if (hasAndroidBridge()) {
      return new Promise((resolve) => {
        const id = 'h' + (reqCounter++);
        nativeCallbacks.http[id] = resolve;
        window.AndroidRouterBridge.httpRequest(
          id, method || 'GET', url, JSON.stringify(headers || {}), body || '',
          !!trustLocalSelfSigned, timeoutMs || 8000
        );
        setTimeout(() => {
          if (nativeCallbacks.http[id]) {
            delete nativeCallbacks.http[id];
            resolve({ ok: false, status: 0, body: '', error: 'انتهت مهلة الاتصال بالراوتر', durationMs: timeoutMs || 8000 });
          }
        }, (timeoutMs || 8000) + 2500);
      });
    }
    // Browser fallback (subject to CORS when opened outside Android APK)
    const t0 = Date.now();
    return fetch(url, {
      method: method || 'GET',
      headers: headers || {},
      body: body || undefined,
      mode: 'cors',
      credentials: 'include'
    }).then(async (resp) => ({
      ok: resp.ok,
      status: resp.status,
      body: await resp.text(),
      headers: {},
      durationMs: Date.now() - t0
    })).catch((err) => ({
      ok: false,
      status: 0,
      body: '',
      error: err.message || 'CORS / تعذر الوصول من المتصفح',
      durationMs: Date.now() - t0
    }));
  }

  function nativeProbe(extraIps) {
    if (hasAndroidBridge()) {
      return new Promise((resolve) => {
        const id = 'p' + (reqCounter++);
        nativeCallbacks.probe[id] = resolve;
        window.AndroidRouterBridge.probeRouters(id, JSON.stringify(extraIps || []));
        setTimeout(() => {
          if (nativeCallbacks.probe[id]) {
            delete nativeCallbacks.probe[id];
            resolve({ ok: false, routers: [], error: 'انتهت مهلة الفحص' });
          }
        }, 7000);
      });
    }
    return Promise.resolve({
      ok: false,
      routers: [],
      browserOnly: true,
      error: 'الفحص التلقائي للشبكة المحلية متاح بالكامل داخل تطبيق الأندرويد (APK).'
    });
  }

  function nativePing(host, port, count) {
    if (hasAndroidBridge()) {
      return new Promise((resolve) => {
        const id = 'g' + (reqCounter++);
        nativeCallbacks.ping[id] = resolve;
        window.AndroidRouterBridge.tcpPing(id, host, port || 80, count || 4);
        setTimeout(() => {
          if (nativeCallbacks.ping[id]) {
            delete nativeCallbacks.ping[id];
            resolve({ ok: false, host, error: 'انتهت مهلة الاختبار' });
          }
        }, 12000);
      });
    }
    return Promise.resolve({ ok: false, host, browserOnly: true, error: 'Ping TCP المباشر يتطلب تطبيق الأندرويد' });
  }

  function getWifiInfo() {
    if (hasAndroidBridge()) {
      try { return JSON.parse(window.AndroidRouterBridge.getWifiInfo()); } catch (_) {}
    }
    return { enabled: false, browserOnly: true };
  }

  // Omantel LTE band bitmasks for Huawei HiLink API
  const LTE_BAND_BITS = {
    B1: 0x1n, B3: 0x4n, B7: 0x40n, B8: 0x80n, B20: 0x80000n,
    B28: 0x8000000n, B38: 0x2000000000n, B40: 0x8000000000n, B41: 0x10000000000n
  };

  function calcHuaweiLteMask(bands) {
    if (!bands || !bands.length) return '7FFFFFFFFFFFFFF';
    let mask = 0n;
    bands.forEach((b) => { if (LTE_BAND_BITS[b]) mask |= LTE_BAND_BITS[b]; });
    return mask > 0n ? mask.toString(16).toUpperCase() : '7FFFFFFFFFFFFFF';
  }

  function decodeHuaweiLteMask(hex) {
    try {
      const m = BigInt('0x' + String(hex || '0').replace(/^0x/i, ''));
      return Object.entries(LTE_BAND_BITS).filter(([, bit]) => (m & bit) !== 0n).map(([name]) => name);
    } catch (_) {
      return [];
    }
  }

  // ---------------- Huawei HiLink Driver ----------------
  class HuaweiDriver {
    constructor(cfg) {
      this.cfg = cfg;
      this.baseUrl = `${cfg.scheme || 'http'}://${cfg.ip}`;
      this.token = '';
      this.cookie = '';
      this.loggedIn = false;
      this.name = 'Huawei HiLink CPE';
    }

    async refreshToken() {
      const res = await nativeHttp('GET', `${this.baseUrl}/api/webserver/SesTokInfo`, {}, '', this.cfg.trustSsl, 5000);
      if (res.ok && res.body.includes('<TokInfo>')) {
        this.token = xmlTag(res.body, 'TokInfo');
        this.cookie = xmlTag(res.body, 'SesInfo');
        return true;
      }
      const res2 = await nativeHttp('GET', `${this.baseUrl}/api/webserver/token`, {}, '', this.cfg.trustSsl, 4000);
      if (res2.ok && res2.body.includes('<token>')) {
        this.token = xmlTag(res2.body, 'token').slice(32) || xmlTag(res2.body, 'token');
        return true;
      }
      return false;
    }

    headers(isPost) {
      const h = { 'X-Requested-With': 'XMLHttpRequest' };
      if (this.token) h['__RequestVerificationToken'] = this.token;
      if (isPost) h['Content-Type'] = 'application/xml; charset=UTF-8';
      return h;
    }

    async get(path) {
      return nativeHttp('GET', `${this.baseUrl}${path}`, this.headers(false), '', this.cfg.trustSsl, 7000);
    }

    async post(path, xmlBody) {
      if (!this.token) await this.refreshToken();
      const res = await nativeHttp('POST', `${this.baseUrl}${path}`, this.headers(true), xmlBody, this.cfg.trustSsl, 8000);
      const nextTok = res.headers && (res.headers['__requestverificationtokenone'] || res.headers['__requestverificationtoken']);
      if (nextTok) this.token = String(nextTok).split('#')[0];
      return res;
    }

    async login() {
      await this.refreshToken();
      if (!this.cfg.password) {
        this.loggedIn = false;
        return { ok: false, error: 'يرجى إدخال كلمة مرور الراوتر لتسجيل الدخول' };
      }
      const user = this.cfg.username || 'admin';
      const pwdHash = b64(sha256Hex(this.cfg.password));
      const fullPass = b64(sha256Hex(user + pwdHash + this.token));
      const body4 = `<?xml version="1.0" encoding="UTF-8"?><request><Username>${xmlEsc(user)}</Username><Password>${fullPass}</Password><password_type>4</password_type></request>`;
      let res = await this.post('/api/user/login', body4);
      if (res.ok && xmlTag(res.body, 'response') === 'OK') {
        this.loggedIn = true;
        return { ok: true };
      }
      // Legacy base64 fallback for older B315 firmware
      await this.refreshToken();
      const body0 = `<?xml version="1.0" encoding="UTF-8"?><request><Username>${xmlEsc(user)}</Username><Password>${b64(this.cfg.password)}</Password></request>`;
      res = await this.post('/api/user/login', body0);
      if (res.ok && xmlTag(res.body, 'response') === 'OK') {
        this.loggedIn = true;
        return { ok: true };
      }
      const code = xmlTag(res.body, 'code');
      return { ok: false, error: code ? `فشل تسجيل الدخول (رمز Huawei: ${code})` : (res.error || 'تعذر تسجيل الدخول للراوتر') };
    }

    async fetchStatus() {
      const [st, sig, tr, info] = await Promise.all([
        this.get('/api/monitoring/status'),
        this.get('/api/device/signal'),
        this.get('/api/monitoring/traffic-statistics'),
        this.get('/api/device/information')
      ]);
      const data = {};
      if (st.ok && st.body.includes('<response>')) {
        const netType = xmlTag(st.body, 'CurrentNetworkType');
        data.networkType = netType === '111' || netType === '1011' ? '5G NSA' : (netType === '19' ? '4G LTE' : (netType || '4G/5G'));
        data.signalIcon = Number(xmlTag(st.body, 'SignalIcon') || 0);
        data.wanIp = xmlTag(st.body, 'WanIPAddress') || '';
        data.dns1 = xmlTag(st.body, 'PrimaryDns') || '';
        data.dns2 = xmlTag(st.body, 'SecondaryDns') || '';
        data.connStatus = xmlTag(st.body, 'ConnectionStatus') === '901' ? 'متصل' : 'غير متصل';
      }
      if (sig.ok && sig.body.includes('<response>')) {
        data.rsrp = parseDb(xmlTag(sig.body, 'rsrp'));
        data.rsrq = parseDb(xmlTag(sig.body, 'rsrq'));
        data.sinr = parseDb(xmlTag(sig.body, 'sinr'));
        data.rssi = parseDb(xmlTag(sig.body, 'rssi'));
        data.nrRsrp = parseDb(xmlTag(sig.body, 'nrrsrp'));
        data.nrRsrq = parseDb(xmlTag(sig.body, 'nrrsrq'));
        data.nrSinr = parseDb(xmlTag(sig.body, 'nrsinr'));
        data.cellId = xmlTag(sig.body, 'cell_id');
        data.pci = xmlTag(sig.body, 'pci');
        data.band = xmlTag(sig.body, 'band');
        data.earfcn = xmlTag(sig.body, 'dlfrequency');
        data.nrBand = xmlTag(sig.body, 'nrulbandwidth') || '';
        if (data.nrRsrp !== null) data.networkType = '5G NSA';
      }
      if (tr.ok && tr.body.includes('<response>')) {
        data.dlRateMbps = +(Number(xmlTag(tr.body, 'CurrentDownloadRate') || 0) * 8 / 1e6).toFixed(2);
        data.ulRateMbps = +(Number(xmlTag(tr.body, 'CurrentUploadRate') || 0) * 8 / 1e6).toFixed(2);
        data.monthDownloadGb = +(Number(xmlTag(tr.body, 'TotalDownload') || 0) / 1e9).toFixed(2);
        data.monthUploadGb = +(Number(xmlTag(tr.body, 'TotalUpload') || 0) / 1e9).toFixed(2);
        data.uptimeSec = Number(xmlTag(tr.body, 'CurrentConnectTime') || 0);
      }
      if (info.ok && info.body.includes('<response>')) {
        data.model = xmlTag(info.body, 'DeviceName') || 'Huawei CPE';
        data.imei = xmlTag(info.body, 'Imei') || '';
        data.fw = xmlTag(info.body, 'SoftwareVersion') || '';
        data.hw = xmlTag(info.body, 'HardwareVersion') || '';
        data.serial = xmlTag(info.body, 'SerialNumber') || '';
      }
      return { ok: st.ok || sig.ok, data, error: st.ok || sig.ok ? '' : (st.error || 'تعذرت قراءة حالة Huawei') };
    }

    async fetchDevices() {
      const res = await this.get('/api/wlan/host-list');
      if (!res.ok) return { ok: false, devices: [] };
      const blocks = xmlBlocks(res.body, 'Host');
      const devices = blocks.map((b, i) => ({
        id: 'hw_' + i,
        name: xmlTag(b, 'HostName') || `جهاز ${i + 1}`,
        ip: xmlTag(b, 'IpAddress'),
        mac: xmlTag(b, 'MacAddress'),
        interfaceType: xmlTag(b, 'InterfaceType') || 'Wi-Fi',
        band: (xmlTag(b, 'AssociatedSsid') || '').includes('5') ? '5GHz' : '2.4GHz',
        blocked: false,
        dlMbps: 0,
        ulMbps: 0,
        rssi: -58,
        speedLimitMbps: 0,
        priority: 'normal'
      }));
      return { ok: true, devices };
    }

    async fetchSms() {
      const body = `<?xml version="1.0" encoding="UTF-8"?><request><PageIndex>1</PageIndex><ReadCount>20</ReadCount><BoxType>1</BoxType><SortType>0</SortType><Ascending>0</Ascending><UnreadPreferred>0</UnreadPreferred></request>`;
      const res = await this.post('/api/sms/sms-list', body);
      if (!res.ok || !res.body.includes('<Message>')) return { ok: res.ok, messages: [] };
      const messages = xmlBlocks(res.body, 'Message').map((b) => ({
        id: xmlTag(b, 'Index'),
        from: xmlTag(b, 'Phone'),
        body: xmlTag(b, 'Content'),
        date: xmlTag(b, 'Date'),
        unread: xmlTag(b, 'Smstat') === '0',
        box: 'inbox'
      }));
      return { ok: true, messages };
    }

    async sendSms(phone, content) {
      const d = new Date().toISOString().slice(0, 19).replace('T', ' ');
      const body = `<?xml version="1.0" encoding="UTF-8"?><request><Index>-1</Index><Phones><Phone>${xmlEsc(phone)}</Phone></Phones><Sca></Sca><Content>${xmlEsc(content)}</Content><Length>${content.length}</Length><Reserved>1</Reserved><Date>${d}</Date></request>`;
      const res = await this.post('/api/sms/send-sms', body);
      return { ok: res.ok && xmlTag(res.body, 'response') === 'OK', error: res.error || xmlTag(res.body, 'code') };
    }

    async sendUssd(code) {
      const body = `<?xml version="1.0" encoding="UTF-8"?><request><content>${xmlEsc(code)}</content><codeType>CodeType</codeType><timeout></timeout></request>`;
      const res = await this.post('/api/ussd/send', body);
      if (!res.ok) return { ok: false, response: 'تعذر إرسال كود USSD عبر الراوتر' };
      // Wait briefly and poll result
      await new Promise((r) => setTimeout(r, 1800));
      const getRes = await this.get('/api/ussd/get');
      const content = xmlTag(getRes.body, 'content');
      return { ok: true, response: content || 'تم الإرسال — راجع صندوق الرسائل أو حاول مجدداً' };
    }

    async setBands(networkMode, lteBands) {
      const modeMap = { auto: '00', '5g_sa': '08', '5g_nsa': '0308', '4g': '03', '3g': '02' };
      const nw = modeMap[networkMode] || '00';
      const lteHex = calcHuaweiLteMask(lteBands);
      const body = `<?xml version="1.0" encoding="UTF-8"?><request><NetworkMode>${nw}</NetworkMode><NetworkBand>3FFFFFFF</NetworkBand><LTEBand>${lteHex}</LTEBand></request>`;
      const res = await this.post('/api/net/net-mode', body);
      return { ok: res.ok && xmlTag(res.body, 'response') === 'OK', lteMask: lteHex, error: res.error || xmlTag(res.body, 'code') };
    }

    async setMobileData(enabled) {
      const body = `<?xml version="1.0" encoding="UTF-8"?><request><dataswitch>${enabled ? 1 : 0}</dataswitch></request>`;
      const res = await this.post('/api/dialup/mobile-dataswitch', body);
      return { ok: res.ok && xmlTag(res.body, 'response') === 'OK', error: res.error };
    }

    async setLed(enabled) {
      const body = `<?xml version="1.0" encoding="UTF-8"?><request><ledSwitch>${enabled ? 1 : 0}</ledSwitch></request>`;
      const res = await this.post('/api/led/circle-switch', body);
      return { ok: res.ok && xmlTag(res.body, 'response') === 'OK', error: res.error };
    }

    async setWifiBasic(ssid, password, enable, hidden) {
      const body = `<?xml version="1.0" encoding="UTF-8"?><request><WifiSsid>${xmlEsc(ssid)}</WifiSsid><WifiWpaPreSharedKey>${xmlEsc(password)}</WifiWpaPreSharedKey><WifiEnable>${enable ? 1 : 0}</WifiEnable><WifiHide>${hidden ? 1 : 0}</WifiHide></request>`;
      const res = await this.post('/api/wlan/basic-settings', body);
      return { ok: res.ok && xmlTag(res.body, 'response') === 'OK', error: res.error || xmlTag(res.body, 'code') };
    }

    async setFirewall(enabled) {
      const body = `<?xml version="1.0" encoding="UTF-8"?><request><FirewallMainSwitch>${enabled ? 1 : 0}</FirewallMainSwitch></request>`;
      const res = await this.post('/api/security/firewall-switch', body);
      return { ok: res.ok && xmlTag(res.body, 'response') === 'OK', error: res.error };
    }

    async reboot() {
      const body = `<?xml version="1.0" encoding="UTF-8"?><request><Control>1</Control></request>`;
      const res = await this.post('/api/device/control', body);
      return { ok: res.ok && xmlTag(res.body, 'response') === 'OK', error: res.error };
    }

    async factoryReset() {
      const body = `<?xml version="1.0" encoding="UTF-8"?><request><Control>2</Control></request>`;
      const res = await this.post('/api/device/control', body);
      return { ok: res.ok && xmlTag(res.body, 'response') === 'OK', error: res.error };
    }
  }

  // ---------------- ZTE goform Driver (MC801A / MC888 / G5TS) ----------------
  class ZteDriver {
    constructor(cfg) {
      this.cfg = cfg;
      this.baseUrl = `${cfg.scheme || 'http'}://${cfg.ip}`;
      this.loggedIn = false;
      this.name = 'ZTE 5G CPE (goform)';
    }

    headers(isPost) {
      const h = {
        'Referer': `${this.baseUrl}/index.html`,
        'X-Requested-With': 'XMLHttpRequest'
      };
      if (isPost) h['Content-Type'] = 'application/x-www-form-urlencoded; charset=UTF-8';
      return h;
    }

    async cmdGet(cmds) {
      const q = encodeURIComponent(Array.isArray(cmds) ? cmds.join(',') : cmds);
      const res = await nativeHttp('GET', `${this.baseUrl}/goform/goform_get_cmd_process?isTest=false&multi_data=1&cmd=${q}`, this.headers(false), '', this.cfg.trustSsl, 7000);
      if (!res.ok) return { ok: false, data: {}, error: res.error };
      try { return { ok: true, data: JSON.parse(res.body) }; } catch (_) { return { ok: false, data: {}, error: 'استجابة JSON غير صالحة من ZTE' }; }
    }

    async cmdSet(params) {
      const body = Object.entries({ isTest: 'false', ...params })
        .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
      const res = await nativeHttp('POST', `${this.baseUrl}/goform/goform_set_cmd_process`, this.headers(true), body, this.cfg.trustSsl, 8000);
      try {
        const j = JSON.parse(res.body || '{}');
        return { ok: j.result === 'success' || j.result === '0', raw: j, error: j.result !== 'success' ? j.result : '' };
      } catch (_) {
        return { ok: res.ok, error: res.error };
      }
    }

    async login() {
      const ldRes = await this.cmdGet(['LD', 'wa_inner_version', 'cr_version']);
      const ld = ldRes.data && ldRes.data.LD ? ldRes.data.LD : '';
      const pass = ld
        ? sha256Hex(sha256Hex(this.cfg.password || '').toUpperCase() + ld).toUpperCase()
        : b64(this.cfg.password || '');
      const res = await this.cmdSet({ goformId: 'LOGIN', password: pass });
      this.loggedIn = res.ok;
      return res.ok ? { ok: true } : { ok: false, error: 'فشل تسجيل الدخول لراوتر ZTE' };
    }

    async fetchStatus() {
      const r = await this.cmdGet([
        'network_type', 'lte_rsrp', 'lte_rsrq', 'lte_snr', 'lte_rssi',
        'Z5g_rsrp', 'Z5g_rsrq', 'Z5g_SINR', 'Z5g_CELL_ID', 'cell_id', 'pci',
        'wan_active_band', 'nr5g_action_band', 'realtime_rx_thrpt', 'realtime_tx_thrpt',
        'monthly_rx_bytes', 'monthly_tx_bytes', 'wan_ipaddr', 'ppp_status', 'wa_inner_version'
      ]);
      if (!r.ok) return { ok: false, data: {}, error: r.error };
      const d = r.data;
      return {
        ok: true,
        data: {
          model: 'ZTE 5G CPE',
          fw: d.wa_inner_version || '',
          networkType: d.network_type || '5G NSA',
          rsrp: parseDb(d.lte_rsrp),
          rsrq: parseDb(d.lte_rsrq),
          sinr: parseDb(d.lte_snr),
          rssi: parseDb(d.lte_rssi),
          nrRsrp: parseDb(d.Z5g_rsrp),
          nrRsrq: parseDb(d.Z5g_rsrq),
          nrSinr: parseDb(d.Z5g_SINR),
          cellId: d.Z5g_CELL_ID || d.cell_id || '',
          pci: d.pci || '',
          band: d.wan_active_band || '',
          nrBand: d.nr5g_action_band || '',
          wanIp: d.wan_ipaddr || '',
          connStatus: String(d.ppp_status || '').includes('connected') ? 'متصل' : 'غير متصل',
          dlRateMbps: +(Number(d.realtime_rx_thrpt || 0) * 8 / 1e6).toFixed(2),
          ulRateMbps: +(Number(d.realtime_tx_thrpt || 0) * 8 / 1e6).toFixed(2),
          monthDownloadGb: +(Number(d.monthly_rx_bytes || 0) / 1e9).toFixed(2),
          monthUploadGb: +(Number(d.monthly_tx_bytes || 0) / 1e9).toFixed(2)
        }
      };
    }

    async fetchDevices() {
      const r = await this.cmdGet(['station_list']);
      const list = (r.data && r.data.station_list) || [];
      if (!Array.isArray(list)) return { ok: r.ok, devices: [] };
      return {
        ok: true,
        devices: list.map((d, i) => ({
          id: 'zte_' + i,
          name: d.hostname || `جهاز ${i + 1}`,
          ip: d.ip_addr || '',
          mac: d.mac_addr || '',
          interfaceType: 'Wi-Fi',
          band: '5GHz',
          blocked: false,
          dlMbps: 0,
          ulMbps: 0,
          rssi: -55,
          speedLimitMbps: 0,
          priority: 'normal'
        }))
      };
    }

    async fetchSms() { return { ok: true, messages: [] }; }
    async sendSms(phone, content) {
      return this.cmdSet({ goformId: 'SEND_SMS', Number: phone, MessageBody: content, encode_type: 'UNICODE' });
    }
    async sendUssd(code) {
      const r = await this.cmdSet({ goformId: 'USSD_PROCESS', USSD_operator: 'ussd_send', USSD_send_number: code });
      return { ok: r.ok, response: r.ok ? 'تم إرسال كود USSD إلى راوتر ZTE' : 'تعذر الإرسال' };
    }
    async setBands(networkMode, lteBands, nrBands) {
      const modeMap = { auto: 'WL_AND_5G', '5g_sa': '5G_Only', '5g_nsa': 'LTE_AND_5G', '4g': 'Only_LTE', '3g': 'Only_WCDMA' };
      const r1 = await this.cmdSet({ goformId: 'SET_BEARER_PREFERENCE', BearerPreference: modeMap[networkMode] || 'WL_AND_5G' });
      const lteMask = '0x' + calcHuaweiLteMask(lteBands);
      const r2 = await this.cmdSet({ goformId: 'BAND_SELECT', is_gw_band: '0', gw_band_mask: '0', is_lte_band: '1', lte_band_mask: lteMask, nr5g_band_mask: (nrBands || []).join(',') });
      return { ok: r1.ok || r2.ok, error: r2.error || r1.error };
    }
    async setMobileData(enabled) {
      return this.cmdSet({ goformId: enabled ? 'CONNECT_NETWORK' : 'DISCONNECT_NETWORK' });
    }
    async setLed(enabled) {
      return this.cmdSet({ goformId: 'INDICATOR_LIGHT_SETTING', indicator_light_switch: enabled ? '1' : '0' });
    }
    async setWifiBasic(ssid, password, enable, hidden) {
      return this.cmdSet({
        goformId: 'SET_WIFI_INFO',
        wifiEnabled: enable ? '1' : '0',
        SSID: ssid,
        broadcast: hidden ? '1' : '0',
        passphrase: password
      });
    }
    async setFirewall(enabled) {
      return this.cmdSet({ goformId: 'SET_FIREWALL_INFO', firewall_switch: enabled ? '1' : '0' });
    }
    async reboot() { return this.cmdSet({ goformId: 'REBOOT_DEVICE' }); }
    async factoryReset() { return this.cmdSet({ goformId: 'RESTORE_FACTORY_SETTINGS' }); }
  }

  // ---------------- Nokia FastMile Driver ----------------
  class NokiaDriver {
    constructor(cfg) {
      this.cfg = cfg;
      this.baseUrl = `${cfg.scheme || 'http'}://${cfg.ip}`;
      this.name = 'Nokia FastMile 5G/4G';
    }
    async login() {
      const res = await nativeHttp('GET', `${this.baseUrl}/fastmile_radio_status_web_app.cgi`, {}, '', this.cfg.trustSsl, 5000);
      return { ok: res.ok, error: res.ok ? '' : 'تعذر الوصول لواجهة Nokia FastMile' };
    }
    async fetchStatus() {
      const res = await nativeHttp('GET', `${this.baseUrl}/fastmile_radio_status_web_app.cgi`, {}, '', this.cfg.trustSsl, 6000);
      if (!res.ok) return { ok: false, data: {}, error: res.error };
      try {
        const j = JSON.parse(res.body);
        const lte = (j.cell_LTE_stats_cfg && j.cell_LTE_stats_cfg[0] && j.cell_LTE_stats_cfg[0].stat) || {};
        const nr = (j.cell_5G_stats_cfg && j.cell_5G_stats_cfg[0] && j.cell_5G_stats_cfg[0].stat) || {};
        return {
          ok: true,
          data: {
            model: 'Nokia FastMile',
            networkType: nr.RSRPCurrent !== undefined ? '5G NSA' : '4G LTE',
            rsrp: parseDb(lte.RSRPCurrent),
            rsrq: parseDb(lte.RSRQCurrent),
            sinr: parseDb(lte.SNRCurrent),
            rssi: parseDb(lte.RSSICurrent),
            nrRsrp: parseDb(nr.RSRPCurrent),
            nrRsrq: parseDb(nr.RSRQCurrent),
            nrSinr: parseDb(nr.SNRCurrent),
            pci: lte.PhysicalCellID || '',
            band: lte.Band || '',
            nrBand: nr.Band || '',
            connStatus: 'متصل'
          }
        };
      } catch (_) {
        return { ok: false, data: {}, error: 'صيغة استجابة غير متوقعة من Nokia' };
      }
    }
    async fetchDevices() { return { ok: true, devices: [] }; }
    async fetchSms() { return { ok: true, messages: [] }; }
    async sendSms() { return { ok: false, error: 'بعض موديلات Nokia لا توفر إرسال SMS عبر الويب' }; }
    async sendUssd() { return { ok: false, response: 'خدمة USSD غير مدعومة في هذا الإصدار من Nokia FastMile' }; }
    async setBands() { return { ok: false, error: 'تثبيت الترددات مقفل غالباً في سوفتوير المشغل Nokia FastMile' }; }
    async setMobileData() { return { ok: false, error: 'يتطلب فتح واجهة الويب الرسمية لراوتر Nokia' }; }
    async setLed() { return { ok: false, error: 'غير متاح عبر CGI' }; }
    async setWifiBasic() { return { ok: false, error: 'استخدم زر فتح صفحة الراوتر لتعديل واي فاي Nokia' }; }
    async setFirewall() { return { ok: false, error: 'غير متاح عبر CGI' }; }
    async reboot() {
      const res = await nativeHttp('POST', `${this.baseUrl}/reboot_web_app.cgi`, {}, '', this.cfg.trustSsl, 5000);
      return { ok: res.ok, error: res.error };
    }
    async factoryReset() { return { ok: false, error: 'يرجى استخدام زر Reset الفعلي أو صفحة الويب الرسمية' }; }
  }

  // ---------------- Generic / GreenPacket / TP-Link Driver ----------------
  class GenericDriver {
    constructor(cfg) {
      this.cfg = cfg;
      this.baseUrl = `${cfg.scheme || 'http'}://${cfg.ip}`;
      this.name = 'Omantel Generic / GreenPacket / TP-Link';
    }
    async login() {
      const res = await nativeHttp('GET', `${this.baseUrl}/`, {}, '', this.cfg.trustSsl, 4500);
      return { ok: res.status > 0 && res.status < 500, error: res.ok ? '' : (res.error || `HTTP ${res.status}`) };
    }
    async fetchStatus() {
      const res = await nativeHttp('GET', `${this.baseUrl}/`, {}, '', this.cfg.trustSsl, 4500);
      return {
        ok: res.status > 0 && res.status < 500,
        data: { model: `راوتر عمانتل (${this.cfg.ip})`, connStatus: res.status > 0 ? 'متصل محلياً' : 'غير متصل' },
        error: res.error || ''
      };
    }
    async fetchDevices() { return { ok: false, devices: [] }; }
    async fetchSms() { return { ok: false, messages: [] }; }
    async sendSms() { return { ok: false, error: 'هذا الموديل يتطلب واجهة Huawei أو ZTE أو صفحة الويب الرسمية' }; }
    async sendUssd() { return { ok: false, response: 'غير مدعوم عبر الواجهة العامة لهذا الموديل' }; }
    async setBands() { return { ok: false, error: 'تثبيت الترددات متاح مباشرة لموديلات Huawei و ZTE' }; }
    async setMobileData() { return { ok: false, error: 'افتح واجهة الراوتر الرسمية لتنفيذ الإجراء' }; }
    async setLed() { return { ok: false, error: 'غير مدعوم في الوضع العام' }; }
    async setWifiBasic() { return { ok: false, error: 'افتح واجهة الراوتر الرسمية لتطبيق التعديل' }; }
    async setFirewall() { return { ok: false, error: 'افتح واجهة الراوتر الرسمية لتطبيق التعديل' }; }
    async reboot() { return { ok: false, error: 'افتح واجهة الراوتر الرسمية لإعادة التشغيل' }; }
    async factoryReset() { return { ok: false, error: 'افتح واجهة الراوتر الرسمية لضبط المصنع' }; }
  }

  function createDriver(cfg) {
    const v = (cfg.vendor || 'auto').toLowerCase();
    if (v === 'huawei') return new HuaweiDriver(cfg);
    if (v === 'zte') return new ZteDriver(cfg);
    if (v === 'nokia') return new NokiaDriver(cfg);
    return new GenericDriver(cfg);
  }

  global.RouterDrivers = {
    createDriver,
    nativeHttp,
    nativeProbe,
    nativePing,
    getWifiInfo,
    hasAndroidBridge,
    calcHuaweiLteMask,
    decodeHuaweiLteMask,
    sha256Hex
  };
})(window);
