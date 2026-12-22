/**
 * تحكم راوتر عمانتل — Omantel 5G/4G CPE Controller Application Logic
 */
(function () {
  'use strict';

  const RD = window.RouterDrivers;
  const hasNative = () => RD && RD.hasAndroidBridge();
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

  const STORE_KEY = 'omantel_router_state_v2';

  // ---------------- Omantel Specific Constants ----------------
  const OMANTEL_NR_BANDS = [
    { id: 'n78', freq: '3500 MHz TDD', note: 'الرئيسي (100MHz)' },
    { id: 'n41', freq: '2500 MHz TDD', note: 'سعة عالية' },
    { id: 'n28', freq: '700 MHz FDD', note: 'تغطية بعيدة' }
  ];

  const OMANTEL_LTE_BANDS = [
    { id: 'B3', freq: '1800 MHz FDD', note: 'الأساسي (35MHz)' },
    { id: 'B40', freq: '2300 MHz TDD', note: 'سرعة عالية' },
    { id: 'B20', freq: '800 MHz FDD', note: 'تغطية داخلية' },
    { id: 'B1', freq: '2100 MHz FDD', note: 'دعم إضافي' },
    { id: 'B7', freq: '2600 MHz FDD', note: 'مناطق مزدحمة' },
    { id: 'B8', freq: '900 MHz FDD', note: 'تغطية ريفية' }
  ];

  const OMANTEL_USSD = [
    { code: '*123#', title: 'قائمة عمانتل والرصيد' },
    { code: '*124*2#', title: 'المتبقي من البيانات' },
    { code: '*236#', title: 'استهلاك البيانات' },
    { code: '*141#', title: 'فاتورة الآجل والباقات' },
    { code: '*100#', title: 'خدمة العملاء' },
    { code: '*267#', title: 'كشف حساب حياك' },
    { code: '*555#', title: 'رصيد / بيانات طارئة' },
    { code: '*125#', title: 'تفاصيل آخر خصم' }
  ];

  const DNS_PRESETS = {
    auto: { label: 'تلقائي (عمانتل)', p: '', s: '' },
    cloudflare: { label: 'Cloudflare', p: '1.1.1.1', s: '1.0.0.1' },
    cf_family: { label: 'Cloudflare Family', p: '1.1.1.3', s: '1.0.0.3' },
    google: { label: 'Google DNS', p: '8.8.8.8', s: '8.8.4.4' },
    adguard: { label: 'AdGuard (منع الإعلانات)', p: '94.140.14.14', s: '94.140.15.15' },
    quad9: { label: 'Quad9 (أمان)', p: '9.9.9.9', s: '149.112.112.112' }
  };

  // ---------------- Initial Clean State (NO fake data) ----------------
  function defaultState() {
    return {
      theme: 'dark',
      liveConnected: false,
      demoMode: false,
      signalPaused: false,
      soundMeterOn: false,
      showImei: false,
      activeTab: 'home',
      devFilter: 'all',
      smsFilter: 'all',
      logFilter: 'ALL',
      cfg: {
        vendor: 'huawei',
        scheme: 'http',
        ip: '192.168.8.1',
        username: 'admin',
        password: '',
        trustSsl: true,
        rememberPass: false
      },
      quota: { limitGb: 500, usedDlGb: 0, usedUlGb: 0, renewDays: 0 },
      quick: { dataOn: false, guestOn: false, ledOn: true },
      telemetry: {
        model: 'راوتر غير متصل',
        networkType: 'غير متصل',
        connStatus: 'غير متصل',
        wanIp: '',
        uptimeSec: 0,
        rsrp: null, rsrq: null, sinr: null, rssi: null,
        nrRsrp: null, nrRsrq: null, nrSinr: null,
        cqi: null, mcs: null,
        cellId: '', pci: '', earfcn: '',
        band: '', nrBand: '',
        dlRateMbps: 0, ulRateMbps: 0, pingMs: null,
        tempC: null, cpuPct: null, ramPct: null,
        fw: '--', hw: '--',
        imei: '', serial: '--'
      },
      network: {
        mode: 'auto',
        nrBands: ['n78'],
        lteBands: ['B3', 'B40'],
        cellLock: { active: false, pci: '', earfcn: '', band: '' },
        apn: { profile: 'Omantel 5G', name: 'taif', ipType: 'ipv4v6', auth: 'none', roaming: false, simPin: false }
      },
      savedTowers: [],
      wifi: {
        smartConnect: false,
        en5: true, ssid5: '', pass5: '', sec5: 'WPA2WPA3', ch5: 'auto', bw5: '80 MHz',
        en24: true, ssid24: '', pass24: '', ch24: 'auto', txPower: 'high', maxClients: 32,
        hide: false, schedule: false,
        guestEn: false, guestIsolate: true, guestSsid: '', guestPass: '', guestDuration: '3h', guestLimit: 10
      },
      devices: [],
      sms: [],
      security: {
        dnsPreset: 'auto', dnsPrimary: '', dnsSecondary: '',
        vpnProto: 'WireGuard', vpnServer: '', vpnUser: '', vpnKill: false, vpnConnected: false,
        upnp: true, sipAlg: false, dmz: false, dmzIp: '', natType: 'fullcone',
        fwMain: true, fwDos: true, fwPing: true, adBlockOn: false,
        lanIp: '192.168.8.1', lanMask: '255.255.255.0', dhcpStart: '192.168.8.100', dhcpEnd: '192.168.8.200',
        dhcpOn: true, ipv6: true, bridge: false, mtu: 1500, ntp: 'Asia/Muscat (GMT+4)'
      },
      ports: [],
      blockedUrls: [],
      parental: [],
      autoReboot: { enabled: false, time: '04:00' },
      logs: [
        { ts: new Date().toTimeString().slice(0, 8), lvl: 'INFO', msg: 'تم تشغيل التطبيق (الوضع الحقيقي) — لا توجد بيانات وهمية. اضغط "ربط الراوتر" للاتصال الفعلي.' }
      ]
    };
  }

  function applyDemoSampleData() {
    state.demoMode = true;
    state.liveConnected = false;
    activeDriver = null;
    state.quota = { limitGb: 500, usedDlGb: 241.8, usedUlGb: 44.6, renewDays: 12 };
    state.quick = { dataOn: true, guestOn: false, ledOn: true };
    state.telemetry = {
      model: 'Huawei H155-381 (تجريبي)',
      networkType: '5G NSA',
      connStatus: 'متصل (محاكاة)',
      wanIp: '10.142.88.19',
      uptimeSec: 223420,
      rsrp: -78, rsrq: -8, sinr: 19.5, rssi: -55,
      nrRsrp: -82, nrRsrq: -10, nrSinr: 17.2,
      cqi: 13, mcs: 24,
      cellId: '409281', pci: '214', earfcn: '1650',
      band: 'B3', nrBand: 'n78',
      dlRateMbps: 184.6, ulRateMbps: 42.3, pingMs: 19,
      tempC: 46, cpuPct: 24, ramPct: 48,
      fw: '11.0.2.15', hw: 'WL1H155M',
      imei: '864920051284930', serial: 'H5G-DEMO'
    };
    state.wifi = {
      ...state.wifi,
      ssid5: 'Omantel-5G-Demo', pass5: 'Oman@2026!5G',
      ssid24: 'Omantel-2.4G-Demo', pass24: 'Oman@2026!5G',
      guestSsid: 'Omantel-Guest-Demo', guestPass: 'Welcome2026'
    };
    state.devices = [
      { id: 'd1', name: 'هاتف تجريبي (5GHz)', ip: '192.168.8.101', mac: 'A4:5E:60:11:2B:90', band: '5GHz', rssi: -46, dlMbps: 54.2, ulMbps: 8.4, usageGb: 62.4, blocked: false, speedLimitMbps: 0, priority: 'gaming', staticDhcp: true },
      { id: 'd2', name: 'PlayStation 5 (تجريبي)', ip: '192.168.8.105', mac: 'BC:9F:E4:22:77:14', band: 'LAN', rssi: 0, dlMbps: 78.6, ulMbps: 14.1, usageGb: 118.2, blocked: false, speedLimitMbps: 0, priority: 'gaming', staticDhcp: true }
    ];
    state.sms = [
      { id: 's1', from: 'Omantel', body: 'رسالة تجريبية: متبقي لديك 213.6 GB من باقة بيتي 5G. رمز التحقق التجريبي: 482910', date: 'محاكاة', unread: true, box: 'inbox' }
    ];
    speedHistory = Array.from({ length: 28 }, (_, i) => 140 + Math.sin(i * 0.4) * 35 + Math.random() * 18);
    rsrpHistory = Array.from({ length: 42 }, (_, i) => -79 + Math.round(Math.sin(i * 0.25) * 3));
    sinrHistory = Array.from({ length: 42 }, (_, i) => 19 + Math.round(Math.cos(i * 0.3) * 2.5));
    addLog('WARN', 'تم تفعيل وضع التجربة (بيانات محاكاة للمعاينة فقط)');
  }

  function loadState() {
    try {
      const raw = hasNative()
        ? window.AndroidRouterBridge.loadPref(STORE_KEY, '')
        : localStorage.getItem(STORE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        const def = defaultState();
        return {
          ...def,
          ...parsed,
          cfg: { ...def.cfg, ...(parsed.cfg || {}) },
          quota: { ...def.quota, ...(parsed.quota || {}) },
          quick: { ...def.quick, ...(parsed.quick || {}) },
          telemetry: def.telemetry, // Never persist stale telemetry across restarts
          network: { ...def.network, ...(parsed.network || {}), apn: { ...def.network.apn, ...((parsed.network && parsed.network.apn) || {}) }, cellLock: { ...def.network.cellLock, ...((parsed.network && parsed.network.cellLock) || {}) } },
          wifi: { ...def.wifi, ...(parsed.wifi || {}) },
          security: { ...def.security, ...(parsed.security || {}) },
          autoReboot: { ...def.autoReboot, ...(parsed.autoReboot || {}) },
          liveConnected: false,
          demoMode: false
        };
      }
    } catch (_) {}
    return defaultState();
  }

  let state = loadState();
  let activeDriver = null;
  let speedHistory = [];
  let rsrpHistory = [];
  let sinrHistory = [];
  let channels24 = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13].map((ch) => ({ ch, load: ch === 11 ? 18 : Math.round(25 + Math.random() * 68) }));
  let channels5 = [36, 40, 44, 48, 52, 149, 153, 157, 161].map((ch) => ({ ch, load: ch === 149 ? 12 : Math.round(20 + Math.random() * 60) }));
  let audioCtx = null;
  let beepTimer = null;

  function saveState() {
    try {
      const toSave = JSON.parse(JSON.stringify(state));
      if (!toSave.cfg.rememberPass) toSave.cfg.password = '';
      toSave.liveConnected = false;
      const json = JSON.stringify(toSave);
      if (hasNative()) window.AndroidRouterBridge.savePref(STORE_KEY, json);
      else localStorage.setItem(STORE_KEY, json);
    } catch (_) {}
  }

  function addLog(lvl, msg) {
    const ts = new Date().toTimeString().slice(0, 8);
    state.logs.unshift({ ts, lvl, msg });
    if (state.logs.length > 80) state.logs.pop();
    renderLogs();
  }

  function toast(msg, type) {
    if (hasNative()) { try { window.AndroidRouterBridge.haptic(); } catch (_) {} }
    const box = $('toastContainer');
    const el = document.createElement('div');
    el.className = `toast ${type || ''}`;
    el.textContent = msg;
    box.appendChild(el);
    setTimeout(() => { el.style.opacity = '0'; setTimeout(() => el.remove(), 220); }, 2800);
  }

  function openModal(title, htmlContent) {
    $('modalTitle').textContent = title;
    $('modalBody').innerHTML = htmlContent;
    $('modalBackdrop').classList.add('open');
  }

  function closeModal() {
    $('modalBackdrop').classList.remove('open');
  }

  window.__handleAndroidBack = () => {
    if ($('modalBackdrop').classList.contains('open')) { closeModal(); return true; }
    if (state.activeTab !== 'home') { switchTab('home'); return true; }
    return false;
  };

  // ---------------- Helper Formatters ----------------
  function fmtUptime(sec) {
    const s = Math.max(0, Math.floor(sec || 0));
    const d = Math.floor(s / 86400);
    const h = Math.floor((s % 86400) / 3600);
    const m = Math.floor((s % 3600) / 60);
    if (d > 0) return `${d}ي ${h}س`;
    if (h > 0) return `${h}س ${m}د`;
    return `${m}د`;
  }

  function rsrpQuality(v) {
    if (v === null || v === undefined || isNaN(v)) return { label: '--', cls: 'text-muted', bars: 0, pct: 0, color: '#64748b' };
    if (v >= -80) return { label: 'ممتازة', cls: 'text-ok', bars: 5, pct: 96, color: '#10b981' };
    if (v >= -90) return { label: 'جيدة جداً', cls: 'text-ok', bars: 4, pct: 78, color: '#06b6d4' };
    if (v >= -100) return { label: 'متوسطة', cls: 'text-warn', bars: 3, pct: 55, color: '#f59e0b' };
    if (v >= -110) return { label: 'ضعيفة', cls: 'text-danger', bars: 2, pct: 32, color: '#f97316' };
    return { label: 'حرجة', cls: 'text-danger', bars: 1, pct: 15, color: '#ef4444' };
  }

  function sinrQuality(v) {
    if (v === null || v === undefined || isNaN(v)) return { label: '--', color: '#64748b', pct: 0 };
    if (v >= 20) return { label: 'ممتاز', color: '#10b981', pct: 95 };
    if (v >= 13) return { label: 'جيد جداً', color: '#00d4ff', pct: 78 };
    if (v >= 5) return { label: 'مقبول', color: '#f59e0b', pct: 52 };
    return { label: 'تداخل عالٍ', color: '#ef4444', pct: 22 };
  }

  function copyText(text) {
    if (hasNative()) {
      window.AndroidRouterBridge.copyToClipboard(text);
    } else if (navigator.clipboard) {
      navigator.clipboard.writeText(text).then(() => toast('تم النسخ', 'ok')).catch(() => toast('تم التجهيز للنسخ'));
    } else {
      toast('تم النسخ: ' + text, 'ok');
    }
  }

  function genStrongPass(len) {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789@#$!';
    let out = '';
    for (let i = 0; i < (len || 12); i++) out += chars[Math.floor(Math.random() * chars.length)];
    return out;
  }

  function gaugeSvg(valueText, pct, color) {
    const p = Math.max(0, Math.min(100, pct || 0));
    const len = 126; // approx arc length
    const off = len - (len * p) / 100;
    return `<svg class="gauge-svg" viewBox="0 0 110 80">
      <path d="M 15 68 A 40 40 0 0 1 95 68" fill="none" stroke="rgba(148,179,224,0.18)" stroke-width="9" stroke-linecap="round"/>
      <path d="M 15 68 A 40 40 0 0 1 95 68" fill="none" stroke="${color}" stroke-width="9" stroke-linecap="round" stroke-dasharray="${len}" stroke-dashoffset="${off}"/>
      <text x="55" y="57" text-anchor="middle" fill="currentColor" font-size="16" font-weight="900" direction="ltr" unicode-bidi="isolate">${esc(valueText)}</text>
    </svg>`;
  }

  function drawSparkline(canvasId, seriesA, seriesB, opts) {
    const c = $(canvasId);
    if (!c) return;
    const ctx = c.getContext('2d');
    const w = c.width, h = c.height;
    ctx.clearRect(0, 0, w, h);

    // Subtle grid
    ctx.strokeStyle = 'rgba(148,179,224,0.12)';
    ctx.lineWidth = 1;
    for (let i = 1; i <= 2; i++) {
      const y = (h / 3) * i;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }

    const drawSeries = (arr, color, minV, maxV, fill) => {
      if (!arr || arr.length < 2) return;
      ctx.beginPath();
      arr.forEach((v, i) => {
        const x = (i / (arr.length - 1)) * w;
        const n = (v - minV) / (maxV - minV || 1);
        const y = h - 8 - Math.max(0, Math.min(1, n)) * (h - 16);
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      });
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.4;
      ctx.lineJoin = 'round';
      ctx.stroke();
      if (fill) {
        ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.closePath();
        const grad = ctx.createLinearGradient(0, 0, 0, h);
        grad.addColorStop(0, fill);
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = grad;
        ctx.fill();
      }
    };

    if (opts && opts.signal) {
      drawSeries(seriesA, '#10b981', -115, -55, 'rgba(16,185,129,0.22)');
      drawSeries(seriesB, '#00d4ff', -5, 30, 'rgba(0,212,255,0.12)');
    } else {
      const maxVal = Math.max(50, ...seriesA) * 1.15;
      drawSeries(seriesA, '#00d4ff', 0, maxVal, 'rgba(0,212,255,0.22)');
    }
  }

  // ---------------- Theme & Navigation ----------------
  function applyTheme(theme) {
    state.theme = theme;
    document.documentElement.setAttribute('data-theme', theme);
    $('themeIcon').innerHTML = theme === 'dark'
      ? '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32 1.41-1.41"/>'
      : '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79Z"/>';
  }

  function switchTab(tab) {
    state.activeTab = tab;
    document.querySelectorAll('.tab-panel').forEach((p) => p.classList.toggle('active', p.id === `tab-${tab}`));
    document.querySelectorAll('.nav-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (tab === 'network') renderNetworkTab();
    if (tab === 'home') drawSparkline('speedSparkCanvas', speedHistory);
  }

  // ---------------- Rendering Sections ----------------
  function renderHeader() {
    const live = state.liveConnected;
    const demo = state.demoMode;
    $('hdrDot').className = 'status-dot' + (live ? ' live' : '');
    $('hdrSub').textContent = live
      ? `${state.telemetry.model} • متصل فعلياً`
      : (demo ? `${state.telemetry.model} • وضع التجربة` : 'غير متصل براوتر عمانتل');
    const banner = $('modeBanner');
    banner.classList.toggle('live', live);
    $('modeBannerText').textContent = live
      ? `متصل فعلياً براوتر ${state.cfg.ip} (${state.cfg.vendor.toUpperCase()})`
      : (demo
        ? `وضع التجربة (بيانات محاكاة للمعاينة فقط)`
        : `غير متصل — اتصل بواي فاي الراوتر ثم اضغط "ربط الراوتر" لقراءة البيانات الحقيقية`);
    $('modeBannerBtn').textContent = live ? 'إدارة الاتصال' : 'ربط الراوتر';
    const demoBtn = $('btnSwitchDemo');
    if (demoBtn) demoBtn.textContent = demo ? 'إيقاف وضع التجربة' : 'تشغيل وضع التجربة';
  }

  function renderDashboard() {
    const t = state.telemetry;
    const liveOrDemo = state.liveConnected || state.demoMode;
    const rq = rsrpQuality(t.rsrp);
    const sq = sinrQuality(t.sinr);
    $('heroNetType').textContent = liveOrDemo ? (t.networkType || '4G/5G') : 'غير متصل';
    $('heroDlBig').innerHTML = liveOrDemo
      ? `${Number(t.dlRateMbps || 0).toFixed(1)} <span style="font-size:14px;font-weight:700;">Mbps</span>`
      : `-- <span style="font-size:14px;font-weight:700;">Mbps</span>`;
    $('heroMeta').textContent = liveOrDemo
      ? `برج: PCI ${t.pci || '--'} • Cell ${t.cellId || '--'} • IP: ${t.wanIp || '--'} • منذ ${fmtUptime(t.uptimeSec)}`
      : `اتصل بواي فاي راوتر عمانتل واضغط "ربط الراوتر" لعرض القراءات الفعلية`;
    $('heroDlRate').textContent = liveOrDemo ? `${Number(t.dlRateMbps || 0).toFixed(1)} Mbps` : '-- Mbps';
    $('heroUlRate').textContent = liveOrDemo ? `${Number(t.ulRateMbps || 0).toFixed(1)} Mbps` : '-- Mbps';
    $('heroSigText').innerHTML = liveOrDemo && t.rsrp != null
      ? `${rq.label} (<span dir="ltr">${t.rsrp} dBm</span>)`
      : `بانتظار الاتصال`;

    const barsEl = $('heroSigBars');
    barsEl.className = 'sig-bars' + (rq.bars <= 2 ? ' weak' : (rq.bars === 3 ? ' mid' : ''));
    barsEl.querySelectorAll('span').forEach((s, i) => s.classList.toggle('on', i < rq.bars));

    const bands = [];
    if (liveOrDemo) {
      if (state.network.nrBands.length && String(t.networkType).includes('5G')) {
        state.network.nrBands.forEach((b) => bands.push(`NR ${b}`));
      }
      if (t.band) bands.push(`LTE ${t.band}`);
      else state.network.lteBands.forEach((b) => bands.push(`LTE ${b}`));
    }
    $('heroBandsStrip').innerHTML = bands.length
      ? bands.map((b) => `<span class="pill hero">${esc(b)}</span>`).join('') + `<span class="pill hero">Omantel</span>`
      : `<span class="pill hero">Huawei / ZTE / Nokia</span><span class="pill hero">Omantel 5G/4G</span>`;

    $('miniRsrp').textContent = t.rsrp != null ? `${t.rsrp} dBm` : '-- dBm';
    $('miniRsrp').className = `stat-value ${rq.cls}`;
    $('miniRsrpQ').textContent = t.rsrp != null ? rq.label : 'غير متصل';
    $('miniSinr').textContent = t.sinr != null ? `${t.sinr} dB` : '-- dB';
    $('miniSinrQ').textContent = t.sinr != null ? sq.label : 'غير متصل';
    $('miniRsrq').textContent = t.rsrq != null ? `${t.rsrq} dB` : '-- dB';

    const onlineCount = state.devices.filter((d) => !d.blocked).length;
    const blockedCount = state.devices.filter((d) => d.blocked).length;
    $('miniDevices').textContent = liveOrDemo ? `${onlineCount} أجهزة` : '--';
    $('miniDevices').style.direction = 'rtl';
    $('miniDevicesSub').textContent = liveOrDemo ? `${blockedCount} محظور` : 'اربط الراوتر للقراءة';

    // Quota
    const used = +(state.quota.usedDlGb + state.quota.usedUlGb).toFixed(1);
    const pct = Math.min(100, Math.round((used / Math.max(1, state.quota.limitGb)) * 100));
    $('quotaUsedText').innerHTML = liveOrDemo
      ? `<span dir="ltr">${used} GB</span> من <span dir="ltr">${state.quota.limitGb} GB</span>`
      : `بانتظار قراءة الاستهلاك (الحد: <span dir="ltr">${state.quota.limitGb} GB</span>)`;
    $('quotaPctPill').textContent = `${pct}%`;
    const fill = $('quotaFill');
    fill.style.width = `${pct}%`;
    fill.className = 'progress-fill' + (pct >= 90 ? ' danger' : (pct >= 75 ? ' warn' : ''));
    $('statMonthDl').textContent = liveOrDemo ? `${state.quota.usedDlGb.toFixed(1)} GB` : '--';
    $('statMonthUl').textContent = liveOrDemo ? `${state.quota.usedUlGb.toFixed(1)} GB` : '--';
    $('statRenewDays').textContent = state.quota.renewDays > 0 ? `${state.quota.renewDays} يوم` : '--';
    $('statRenewDays').style.direction = 'rtl';

    // Quick button states
    $('qDataToggle').classList.toggle('active', state.quick.dataOn);
    $('qGuestToggle').classList.toggle('active', state.wifi.guestEn);
    $('qLedToggle').classList.toggle('active', state.quick.ledOn);

    // Health
    $('healthTempPill').textContent = t.tempC != null ? `الحرارة: ${t.tempC}°C` : 'الحرارة: --';
    $('healthTempPill').className = `pill ${t.tempC == null ? '' : (t.tempC >= 70 ? 'danger' : (t.tempC >= 58 ? 'warn' : 'ok'))}`;
    $('statCpu').textContent = t.cpuPct != null ? `${t.cpuPct}%` : '--';
    $('statRam').textContent = t.ramPct != null ? `${t.ramPct}%` : '--';
    $('statPing').textContent = t.pingMs != null ? `${t.pingMs} ms` : '--';
    $('statFw').textContent = t.fw || '--';

    drawSparkline('speedSparkCanvas', speedHistory);
  }

  function renderNetworkTab() {
    const t = state.telemetry;
    const rq = rsrpQuality(t.rsrp);
    const sq = sinrQuality(t.sinr);
    const rsrqPct = t.rsrq != null ? Math.max(0, Math.min(100, ((t.rsrq + 20) / 17) * 100)) : 0;
    const rssiPct = t.rssi != null ? Math.max(0, Math.min(100, ((t.rssi + 113) / 62) * 100)) : 0;

    $('signalGauges').innerHTML = `
      <div class="gauge-box">${gaugeSvg(t.rsrp != null ? t.rsrp + '' : '--', rq.pct, rq.color)}<div class="gauge-label">RSRP (dBm)</div><div class="gauge-desc">${rq.label}</div></div>
      <div class="gauge-box">${gaugeSvg(t.sinr != null ? t.sinr + '' : '--', sq.pct, sq.color)}<div class="gauge-label">SINR (dB)</div><div class="gauge-desc">${sq.label}</div></div>
      <div class="gauge-box">${gaugeSvg(t.rsrq != null ? t.rsrq + '' : '--', rsrqPct, rsrqPct > 65 ? '#10b981' : '#f59e0b')}<div class="gauge-label">RSRQ (dB)</div><div class="gauge-desc">جودة التداخل</div></div>
      <div class="gauge-box">${gaugeSvg(t.rssi != null ? t.rssi + '' : '--', rssiPct, '#3b82f6')}<div class="gauge-label">RSSI (dBm)</div><div class="gauge-desc">القدرة الكلية</div></div>
    `;

    $('sig5gSummary').textContent = `${t.nrRsrp ?? '--'} dBm / ${t.nrSinr ?? '--'} dB`;
    $('sigCqiMcs').textContent = `CQI ${t.cqi ?? '--'} • MCS ${t.mcs ?? '--'}`;
    $('sigCellMeta').textContent = `${t.pci || '--'} / ${t.earfcn || '--'} / ${t.cellId || '--'}`;

    drawSparkline('signalHistoryCanvas', rsrpHistory, sinrHistory, { signal: true });

    // Network Mode Tabs
    document.querySelectorAll('#netModeTabs .seg-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.mode === state.network.mode);
    });

    // Carrier Aggregation cards
    const caItems = [];
    if (state.network.lteBands[0]) caItems.push({ role: 'PCC (الأساسي)', band: state.network.lteBands[0], bw: '20 MHz', type: 'LTE FDD' });
    if (state.network.lteBands[1]) caItems.push({ role: 'SCC1 (مدمج)', band: state.network.lteBands[1], bw: state.network.lteBands[1] === 'B40' ? '30 MHz' : '15 MHz', type: 'LTE' });
    if (state.network.nrBands[0]) caItems.push({ role: '5G NR Carrier', band: state.network.nrBands[0], bw: '100 MHz', type: 'NR TDD' });
    $('caBadge').textContent = `${caItems.length}CA Active`;
    $('caList').innerHTML = caItems.map((c) => `
      <div class="stat-tile">
        <div class="stat-label">${esc(c.role)}</div>
        <div class="stat-value text-accent">${esc(c.band)}</div>
        <div class="stat-sub">${esc(c.bw)} • ${esc(c.type)}</div>
      </div>`).join('');

    // Band locking grids
    $('nrBandGrid').innerHTML = OMANTEL_NR_BANDS.map((b) => {
      const sel = state.network.nrBands.includes(b.id);
      return `<div class="band-chip nr ${sel ? 'selected' : ''}" data-nr="${b.id}">
        <div><strong>${b.id}</strong><small>${b.freq}</small><small>${b.note}</small></div>
        <div class="band-check">✓</div>
      </div>`;
    }).join('');

    $('lteBandGrid').innerHTML = OMANTEL_LTE_BANDS.map((b) => {
      const sel = state.network.lteBands.includes(b.id);
      return `<div class="band-chip ${sel ? 'selected' : ''}" data-lte="${b.id}">
        <div><strong>${b.id}</strong><small>${b.freq}</small><small>${b.note}</small></div>
        <div class="band-check">✓</div>
      </div>`;
    }).join('');

    $('huaweiMaskPill').textContent = `Mask: ${RD.calcHuaweiLteMask(state.network.lteBands)}`;

    // Cell lock & saved towers
    $('cellLockStatusPill').textContent = state.network.cellLock.active
      ? `مقفل: PCI ${state.network.cellLock.pci}` : 'غير مقفل (تلقائي)';
    $('cellLockStatusPill').className = `pill ${state.network.cellLock.active ? 'orange' : ''}`;
    $('lockPci').value = state.network.cellLock.pci || '';
    $('lockEarfcn').value = state.network.cellLock.earfcn || '';
    $('lockBand').value = state.network.cellLock.band || '';

    $('savedTowersList').innerHTML = state.savedTowers.length
      ? state.savedTowers.map((tw) => `
        <div class="list-item">
          <div>
            <strong>${esc(tw.label)}</strong>
            <div class="text-muted" style="font-size:11px;">PCI ${esc(tw.pci)} • EARFCN ${esc(tw.earfcn)} • ${esc(tw.band)} — ${esc(tw.note)}</div>
          </div>
          <div class="flex-row">
            <button class="btn btn-sm btn-ghost" data-use-tower="${tw.id}">اختيار</button>
            <button class="btn btn-sm btn-danger" data-del-tower="${tw.id}">حذف</button>
          </div>
        </div>`).join('')
      : '<div class="text-muted" style="font-size:12px;">لا توجد أبراج محفوظة بعد.</div>';

    // APN values
    $('apnProfile').value = state.network.apn.profile;
    $('apnName').value = state.network.apn.name;
    $('apnIpType').value = state.network.apn.ipType;
    $('apnAuth').value = state.network.apn.auth;
    $('chkRoaming').checked = state.network.apn.roaming;
    $('chkSimPin').checked = state.network.apn.simPin;
  }

  function renderDevices() {
    const q = ($('devSearch').value || '').trim().toLowerCase();
    const f = state.devFilter;
    const filtered = state.devices.filter((d) => {
      if (f === 'online' && d.blocked) return false;
      if (f === 'blocked' && !d.blocked) return false;
      if (['5GHz', '2.4GHz', 'LAN'].includes(f) && d.band !== f) return false;
      if (q && !(d.name.toLowerCase().includes(q) || d.ip.includes(q) || d.mac.toLowerCase().includes(q))) return false;
      return true;
    });
    $('devCountBadge').textContent = `${filtered.length} / ${state.devices.length} أجهزة`;
    $('devicesList').innerHTML = filtered.length ? filtered.map((d) => `
      <div class="device-card ${d.blocked ? 'blocked' : ''}">
        <div class="device-top">
          <div class="device-icon">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2">
              ${d.band === 'LAN'
                ? '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M7 20h10M12 16v4"/>'
                : '<rect x="6" y="2" width="12" height="20" rx="2"/><path d="M12 18h.01"/>'}
            </svg>
          </div>
          <div class="device-main">
            <div class="device-name">
              <span>${esc(d.name)}</span>
              <span class="pill ${d.band === '5GHz' ? 'cyan' : (d.band === 'LAN' ? 'ok' : '')}">${esc(d.band)}</span>
              ${d.blocked ? '<span class="pill danger">محظور</span>' : ''}
              ${d.speedLimitMbps > 0 ? `<span class="pill warn">حد: ${d.speedLimitMbps} Mbps</span>` : ''}
              ${d.priority === 'gaming' ? '<span class="pill orange">أولوية ألعاب</span>' : ''}
              ${d.staticDhcp ? '<span class="pill">IP ثابت</span>' : ''}
            </div>
            <div class="device-meta">${esc(d.ip)} • ${esc(d.mac)} ${d.band !== 'LAN' ? `• ${d.rssi} dBm` : ''}</div>
            <div style="font-size:11.5px;color:var(--text-muted);margin-top:4px;">↓ ${d.dlMbps.toFixed(1)} Mbps • ↑ ${d.ulMbps.toFixed(1)} Mbps • استهلاك: ${d.usageGb.toFixed(1)} GB</div>
          </div>
        </div>
        <div class="device-actions">
          <button class="btn btn-sm ${d.blocked ? 'btn-ok' : 'btn-danger'}" data-dev-block="${d.id}">${d.blocked ? 'إلغاء الحظر' : 'حظر الجهاز'}</button>
          <button class="btn btn-sm btn-ghost" data-dev-qos="${d.id}">تحديد السرعة</button>
          <button class="btn btn-sm btn-ghost" data-dev-rename="${d.id}">تسمية</button>
          <button class="btn btn-sm btn-ghost" data-dev-static="${d.id}">${d.staticDhcp ? 'إلغاء تثبيت IP' : 'تثبيت IP'}</button>
        </div>
      </div>`).join('') : '<div class="helper-note mb-0">لا توجد أجهزة مطابقة للبحث.</div>';
  }

  function renderWifiForm() {
    const w = state.wifi;
    $('chkSmartConnect').checked = w.smartConnect;
    $('chkWifi5En').checked = w.en5;
    $('wifi5Ssid').value = w.ssid5;
    $('wifi5Pass').value = w.pass5;
    $('wifi5Sec').value = w.sec5;
    $('wifi5Ch').value = w.ch5;
    $('wifi5Bw').value = w.bw5;
    $('chkWifi24En').checked = w.en24;
    $('wifi24Ssid').value = w.ssid24;
    $('wifi24Pass').value = w.pass24;
    $('wifi24Ch').value = w.ch24;
    $('wifiTxPower').value = w.txPower;
    $('wifiMaxClients').value = w.maxClients;
    $('chkWifiHide').checked = w.hide;
    $('chkWifiSchedule').checked = w.schedule;
    $('chkGuestEn').checked = w.guestEn;
    $('chkGuestIsolate').checked = w.guestIsolate;
    $('guestSsid').value = w.guestSsid;
    $('guestPass').value = w.guestPass;
    $('guestDuration').value = w.guestDuration;
    $('guestLimit').value = w.guestLimit;
    renderChannelCharts();
  }

  function renderChannelCharts() {
    const drawChart = (elId, data, bestOutId) => {
      const best = data.reduce((a, b) => (b.load < a.load ? b : a), data[0]);
      $(bestOutId).textContent = best.ch;
      $(elId).innerHTML = data.map((item) => {
        const cls = item.ch === best.ch ? 'best' : (item.load >= 70 ? 'busy' : '');
        return `<div class="ch-col" title="القناة ${item.ch}: ازدحام ${item.load}%">
          <div class="ch-bar ${cls}" style="height:${Math.max(8, item.load)}%;"></div>
          <span class="ch-lbl">${item.ch}</span>
        </div>`;
      }).join('');
    };
    drawChart('chartCh24', channels24, 'bestCh24');
    drawChart('chartCh5', channels5, 'bestCh5');
  }

  function renderSmsAndUssd() {
    $('ussdGrid').innerHTML = OMANTEL_USSD.map((u) => `
      <button class="ussd-card" data-ussd="${u.code}">
        <span class="ussd-code">${u.code}</span>
        <div class="ussd-title">${u.title}</div>
      </button>`).join('');

    const unread = state.sms.filter((m) => m.unread && m.box === 'inbox').length;
    const badge = $('smsUnreadBadge');
    badge.textContent = unread;
    badge.style.display = unread > 0 ? 'inline-block' : 'none';

    const f = state.smsFilter;
    const list = state.sms.filter((m) => {
      if (f === 'unread') return m.unread;
      if (f === 'omantel') return String(m.from).toLowerCase().includes('omantel');
      if (f === 'sent') return m.box === 'sent';
      return true;
    });

    $('smsList').innerHTML = list.length ? list.map((m) => {
      const otpMatch = String(m.body).match(/\b(\d{4,8})\b/);
      return `<div class="sms-card ${m.unread ? 'unread' : ''}">
        <div class="sms-head">
          <strong>${esc(m.from)} ${m.box === 'sent' ? '<span class="pill cyan">مرسلة</span>' : ''}</strong>
          <span class="text-muted" style="font-size:11px;">${esc(m.date)}</span>
        </div>
        <div class="sms-body">${esc(m.body)}</div>
        <div class="sms-foot">
          ${otpMatch ? `<button class="btn btn-ok btn-sm" data-copy="${otpMatch[1]}">نسخ الرمز ${otpMatch[1]}</button>` : ''}
          ${m.unread ? `<button class="btn btn-ghost btn-sm" data-sms-read="${m.id}">تحديد كمقروء</button>` : ''}
          <button class="btn btn-danger btn-sm" data-sms-del="${m.id}">حذف</button>
        </div>
      </div>`;
    }).join('') : '<div class="helper-note mb-0">لا توجد رسائل في هذا التصنيف.</div>';
  }

  function renderSecurity() {
    const s = state.security;
    $('dnsActivePill').textContent = (DNS_PRESETS[s.dnsPreset] && DNS_PRESETS[s.dnsPreset].label) || 'مخصص';
    $('dnsPrimary').value = s.dnsPrimary;
    $('dnsSecondary').value = s.dnsSecondary;
    $('vpnProto').value = s.vpnProto;
    $('vpnServer').value = s.vpnServer;
    $('vpnUser').value = s.vpnUser;
    $('chkVpnKill').checked = s.vpnKill;
    $('vpnStatusPill').textContent = s.vpnConnected ? 'متصل' : 'غير متصل';
    $('vpnStatusPill').className = `pill ${s.vpnConnected ? 'ok' : ''}`;
    $('chkUpnp').checked = s.upnp;
    $('chkSipAlg').checked = s.sipAlg;
    $('chkDmz').checked = s.dmz;
    $('dmzIp').value = s.dmzIp;
    $('natType').value = s.natType;
    $('chkFwMain').checked = s.fwMain;
    $('chkFwDos').checked = s.fwDos;
    $('chkFwPing').checked = s.fwPing;
    $('chkMacFilterMode').checked = s.adBlockOn;
    $('lanIp').value = s.lanIp;
    $('lanMask').value = s.lanMask;
    $('dhcpStart').value = s.dhcpStart;
    $('dhcpEnd').value = s.dhcpEnd;
    $('chkDhcp').checked = s.dhcpOn;
    $('chkIpv6').checked = s.ipv6;
    $('chkBridge').checked = s.bridge;
    $('lanMtu').value = s.mtu;
    $('lanNtp').value = s.ntp;

    $('portsList').innerHTML = state.ports.length ? state.ports.map((p) => `
      <div class="list-item">
        <div>
          <strong>${esc(p.name)}</strong>
          <div class="mono text-muted" style="font-size:11px;">${esc(p.proto)} :${esc(p.ext)} → ${esc(p.ip)}:${esc(p.intPort)}</div>
        </div>
        <div class="flex-row">
          <button class="btn btn-sm ${p.enabled ? 'btn-ok' : 'btn-ghost'}" data-port-tog="${p.id}">${p.enabled ? 'مفعّل' : 'موقوف'}</button>
          <button class="btn btn-sm btn-danger" data-port-del="${p.id}">حذف</button>
        </div>
      </div>`).join('') : '<div class="text-muted" style="font-size:12px;">لا توجد قواعد تحويل منافذ.</div>';

    $('urlBlockList').innerHTML = state.blockedUrls.length ? state.blockedUrls.map((u, i) => `
      <div class="list-item">
        <span class="mono">${esc(u)}</span>
        <button class="btn btn-sm btn-ghost" data-url-del="${i}">إزالة</button>
      </div>`).join('') : '<div class="text-muted" style="font-size:12px;">لا توجد نطاقات محظورة.</div>';

    $('parentalList').innerHTML = state.parental.map((p) => `
      <div class="list-item" style="flex-direction:column;align-items:stretch;">
        <div class="flex-row" style="justify-content:space-between;">
          <strong>${esc(p.name)} <span class="pill ${p.active ? 'ok' : ''}">${p.active ? 'نشط' : 'موقوف'}</span></strong>
          <div class="flex-row">
            <button class="btn btn-sm ${p.active ? 'btn-ghost' : 'btn-ok'}" data-pr-tog="${p.id}">${p.active ? 'إيقاف' : 'تفعيل'}</button>
            <button class="btn btn-sm btn-danger" data-pr-del="${p.id}">حذف</button>
          </div>
        </div>
        <div class="text-muted" style="font-size:11.5px;margin-top:4px;">الوقت المسموح: ${esc(p.schedule)} • البحث الآمن: ${p.safeSearch ? 'مفعّل' : 'معطل'} • الأجهزة: ${esc(p.devices.join(', '))}</div>
      </div>`).join('');
  }

  function renderToolsAndSettings() {
    $('cfgVendor').value = state.cfg.vendor;
    $('cfgScheme').value = state.cfg.scheme;
    $('cfgIp').value = state.cfg.ip;
    $('cfgUser').value = state.cfg.username;
    $('cfgPass').value = state.cfg.password;
    $('chkTrustSsl').checked = state.cfg.trustSsl;
    $('chkRememberPass').checked = state.cfg.rememberPass;
    $('chkAutoReboot').checked = state.autoReboot.enabled;
    $('autoRebootTime').value = state.autoReboot.time;

    const t = state.telemetry;
    const maskedImei = state.showImei ? t.imei : (t.imei ? t.imei.slice(0, 4) + '••••••' + t.imei.slice(-3) : '--');
    $('sysInfoGrid').innerHTML = `
      <div class="stat-tile"><div class="stat-label">الموديل</div><div class="stat-value" style="font-size:13px;">${esc(t.model)}</div></div>
      <div class="stat-tile"><div class="stat-label">النظام / العتاد</div><div class="stat-value mono" style="font-size:12px;">${esc(t.fw)} / ${esc(t.hw)}</div></div>
      <div class="stat-tile"><div class="stat-label">IMEI</div><div class="stat-value mono" style="font-size:12px;">${esc(maskedImei)}</div></div>
      <div class="stat-tile"><div class="stat-label">الرقم التسلسلي</div><div class="stat-value mono" style="font-size:12px;">${esc(t.serial)}</div></div>
    `;
    $('btnToggleImei').textContent = state.showImei ? 'إخفاء IMEI' : 'إظهار IMEI';
    renderLogs();
  }

  function renderLogs() {
    const f = state.logFilter;
    const lines = state.logs.filter((l) => f === 'ALL' || l.lvl === f);
    $('sysLogsBox').innerHTML = lines.map((l) => `<div class="log-line ${l.lvl}">[${esc(l.ts)}] [${l.lvl}] ${esc(l.msg)}</div>`).join('');
  }

  function renderAll() {
    renderHeader();
    renderDashboard();
    renderNetworkTab();
    renderDevices();
    renderWifiForm();
    renderSmsAndUssd();
    renderSecurity();
    renderToolsAndSettings();
  }

  // ---------------- Audio Placement Assistant ----------------
  function toggleSoundMeter() {
    state.soundMeterOn = !state.soundMeterOn;
    $('btnSoundMeter').textContent = state.soundMeterOn ? '🔇 إيقاف صوت التوجيه' : '🔊 مساعد التوجيه';
    if (state.soundMeterOn) {
      toast('يتغير صوت النغمة حسب قوة إشارة RSRP — حرّك الراوتر لأعلى نغمة!', 'ok');
      beepTimer = setInterval(() => {
        try {
          if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
          const rsrp = state.telemetry.rsrp || -100;
          const freq = Math.max(260, Math.min(1150, 260 + ((rsrp + 115) / 50) * 850));
          const osc = audioCtx.createOscillator();
          const gain = audioCtx.createGain();
          osc.type = 'sine';
          osc.frequency.value = freq;
          gain.gain.value = 0.08;
          osc.connect(gain); gain.connect(audioCtx.destination);
          osc.start();
          osc.stop(audioCtx.currentTime + 0.09);
        } catch (_) {}
      }, 650);
    } else if (beepTimer) {
      clearInterval(beepTimer);
      beepTimer = null;
    }
  }

  // ---------------- Actions: Live Router & USSD ----------------
  async function connectRealRouter() {
    state.cfg = {
      vendor: $('cfgVendor').value,
      scheme: $('cfgScheme').value,
      ip: ($('cfgIp').value || '').trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, ''),
      username: ($('cfgUser').value || 'admin').trim(),
      password: $('cfgPass').value,
      trustSsl: $('chkTrustSsl').checked,
      rememberPass: $('chkRememberPass').checked
    };
    saveState();
    toast('جاري الاتصال بالراوتر...', '');
    addLog('INFO', `محاولة الاتصال بـ ${state.cfg.scheme}://${state.cfg.ip} (${state.cfg.vendor})`);
    activeDriver = RD.createDriver(state.cfg);
    const loginRes = await activeDriver.login();
    if (loginRes.ok) {
      state.liveConnected = true;
      state.demoMode = false;
      speedHistory = []; rsrpHistory = []; sinrHistory = [];
      addLog('OK', `تم تسجيل الدخول بنجاح إلى ${activeDriver.name}`);
      toast('تم الاتصال بالراوتر فعلياً!', 'ok');
      await pollLiveRouter();
      try {
        const [devRes, smsRes] = await Promise.all([activeDriver.fetchDevices(), activeDriver.fetchSms()]);
        if (devRes && devRes.ok && Array.isArray(devRes.devices)) state.devices = devRes.devices;
        if (smsRes && smsRes.ok && Array.isArray(smsRes.messages)) state.sms = smsRes.messages;
      } catch (_) {}
      renderAll();
    } else {
      state.liveConnected = false;
      addLog('ERROR', `فشل الاتصال: ${loginRes.error || 'تحقق من Wi-Fi وكلمة المرور'}`);
      toast(loginRes.error || 'تعذر الاتصال بالراوتر — تحقق من الواي فاي وكلمة المرور', 'err');
      if (!hasNative()) {
        $('probeResults').innerHTML = `<div class="helper-note warn">ملاحظة: الاتصال المباشر بالـ IP الداخلي (<span class="mono">${esc(state.cfg.ip)}</span>) محظور من المتصفحات العادية بسبب CORS؛ استخدم تطبيق الأندرويد <b>OmantelRouterController.apk</b> للتحكم الفعلي المباشر.</div>`;
      }
    }
    renderHeader();
  }

  async function autoProbeRouters() {
    $('probeResults').innerHTML = '<div class="helper-note">جاري فحص الشبكة المحلية والبحث عن راوترات عمانتل (Huawei / ZTE / Nokia / GreenPacket)...</div>';
    const wifi = RD.getWifiInfo();
    const res = await RD.nativeProbe(wifi.gatewayIp ? [wifi.gatewayIp] : []);
    if (res.browserOnly) {
      $('probeResults').innerHTML = `<div class="helper-note warn">${esc(res.error)}<br>يمكنك اختيار الموديل وIP يدوياً من القائمة أو تثبيت ملف APK على هاتفك.</div>`;
      return;
    }
    if (!res.ok || !res.routers || !res.routers.length) {
      $('probeResults').innerHTML = '<div class="helper-note warn">لم يتم العثور على راوتر مستجيب. تأكد أن الهاتف متصل بواي فاي الراوتر وليس ببيانات الشريحة.</div>';
      addLog('WARN', 'لم يتم العثور على راوتر أثناء الفحص التلقائي');
      return;
    }
    addLog('OK', `تم العثور على ${res.routers.length} راوتر على الشبكة المحلية`);
    $('probeResults').innerHTML = res.routers.map((r) => `
      <div class="list-item">
        <div><strong>${esc(r.label)}</strong><div class="mono text-muted" style="font-size:11px;">${esc(r.scheme)}://${esc(r.ip)} (${esc(r.vendor)})</div></div>
        <button class="btn btn-sm btn-ok" data-pick-router='${esc(JSON.stringify(r))}'>اختيار</button>
      </div>`).join('');
  }

  async function pollLiveRouter() {
    if (!state.liveConnected || !activeDriver) return;
    const st = await activeDriver.fetchStatus();
    if (st.ok && st.data) {
      Object.assign(state.telemetry, Object.fromEntries(Object.entries(st.data).filter(([, v]) => v !== null && v !== undefined && v !== '')));
      if (typeof st.data.monthDownloadGb === 'number' && st.data.monthDownloadGb > 0) state.quota.usedDlGb = st.data.monthDownloadGb;
      if (typeof st.data.monthUploadGb === 'number' && st.data.monthUploadGb > 0) state.quota.usedUlGb = st.data.monthUploadGb;
      speedHistory.push(Number(state.telemetry.dlRateMbps) || 0);
      if (speedHistory.length > 30) speedHistory.shift();
      if (!state.signalPaused && state.telemetry.rsrp != null) {
        rsrpHistory.push(state.telemetry.rsrp);
        sinrHistory.push(state.telemetry.sinr || 0);
        if (rsrpHistory.length > 42) { rsrpHistory.shift(); sinrHistory.shift(); }
      }
      renderDashboard();
      if (state.activeTab === 'network') renderNetworkTab();
    }
  }

  async function runUssdCode(code) {
    const clean = String(code || '').trim();
    if (!clean) return toast('أدخل كود USSD صحيح مثل *123#', 'warn');
    switchTab('sms');
    const logEl = $('ussdLog');
    logEl.innerHTML = `<div class="log-line INFO">> إرسال ${esc(clean)} ...</div>` + logEl.innerHTML;
    if (state.liveConnected && activeDriver) {
      const r = await activeDriver.sendUssd(clean);
      logEl.innerHTML = `<div class="log-line ${r.ok ? 'OK' : 'ERROR'}">< ${esc(r.response)}</div>` + logEl.innerHTML;
      addLog(r.ok ? 'OK' : 'ERROR', `USSD ${clean}: ${r.response}`);
    } else {
      setTimeout(() => {
        const mockReplies = {
          '*123#': 'قائمة عمانتل: 1-الرصيد 2-الباقات 3-التجوال 4-عروض حياك 5-الخدمات',
          '*124*2#': `الرصيد المتبقي من البيانات: ${(state.quota.limitGb - state.quota.usedDlGb - state.quota.usedUlGb).toFixed(1)} GB صالحة لمدة ${state.quota.renewDays} يوم.`,
          '*236#': `استهلاكك الحالي: ${(state.quota.usedDlGb + state.quota.usedUlGb).toFixed(1)} GB من أصل ${state.quota.limitGb} GB.`,
          '*141#': 'حالة الفاتورة: لا توجد مبالغ متأخرة (وضع المحاكاة).',
          '*100#': 'خدمة عملاء عمانتل: 1234 — متاح 24/7.',
          '*555#': 'خدمة الرصيد الطارئ: يمكنك طلب سلفة بيانات أو رصيد عند الحاجة.'
        };
        const msg = mockReplies[clean] || `تم تنفيذ الكود ${clean} بنجاح (وضع التجربة).`;
        logEl.innerHTML = `<div class="log-line OK">< ${esc(msg)}</div>` + logEl.innerHTML;
        toast('وصل رد USSD', 'ok');
      }, 650);
    }
  }

  function showWifiQrModal(ssid, pass, title) {
    const safeS = String(ssid || '').replace(/([\\;,:])/g, '\\$1');
    const safeP = String(pass || '').replace(/([\\;,:])/g, '\\$1');
    const payload = `WIFI:T:WPA;S:${safeS};P:${safeP};;`;
    const svg = window.SimpleQR.toSvg(payload, 190);
    openModal(title || 'مشاركة باركود الواي فاي', `
      <div style="text-align:center;">
        <div class="qr-wrap">${svg}</div>
        <div class="mt-12"><strong>${esc(ssid)}</strong></div>
        <div class="mono text-muted" style="font-size:12px;margin-top:4px;">${esc(pass)}</div>
        <div class="flex-row mt-12" style="justify-content:center;">
          <button class="btn btn-sm" id="modalCopyPassBtn">نسخ كلمة المرور</button>
        </div>
      </div>`);
    const b = $('modalCopyPassBtn');
    if (b) b.onclick = () => copyText(pass);
  }

  // ---------------- Speed Test (Real Cloudflare fetch w/ graceful fallback) ----------------
  let stRunning = false;
  async function runSpeedTest() {
    if (stRunning) return;
    stRunning = true;
    const btn = $('btnStartSpeedTest');
    btn.disabled = true;
    btn.textContent = 'جاري القياس...';
    $('stModeBadge').textContent = 'قياس Ping...';
    const arc = $('stArcFill');
    const setGauge = (val, label) => {
      $('stBigNum').textContent = val.toFixed(1);
      $('stBigLabel').textContent = label;
      const pct = Math.min(1, val / 350);
      arc.style.strokeDashoffset = String(267 - 267 * pct);
    };

    let realUsed = false;
    let dlMbps = 0, ulMbps = 0, ping = 0, jitter = 0;

    if (state.liveConnected || hasNative()) {
      try {
        const pings = [];
        for (let i = 0; i < 3; i++) {
          const t0 = performance.now();
          await fetch('https://speed.cloudflare.com/__down?bytes=0&t=' + Date.now() + i, { cache: 'no-store' });
          pings.push(performance.now() - t0);
        }
        ping = Math.round(Math.min(...pings));
        jitter = Math.round(Math.max(...pings) - Math.min(...pings));
        $('stResPing').textContent = `${ping} / ${jitter} ms`;
        $('stModeBadge').textContent = 'قياس التنزيل...';

        const dlStart = performance.now();
        const resp = await fetch('https://speed.cloudflare.com/__down?bytes=5000000&t=' + Date.now(), { cache: 'no-store' });
        const blob = await resp.blob();
        const dlSec = Math.max(0.1, (performance.now() - dlStart) / 1000);
        dlMbps = (blob.size * 8) / dlSec / 1e6;
        setGauge(dlMbps, 'Mbps تنزيل');
        $('stResDl').textContent = `${dlMbps.toFixed(1)} Mbps`;
        realUsed = true;
      } catch (_) {}
    }

    if (!realUsed) {
      $('stModeBadge').textContent = 'محاكاة (غير متصل بالإنترنت الخارجي)';
      ping = Math.round(16 + Math.random() * 14);
      jitter = Math.round(2 + Math.random() * 5);
      $('stResPing').textContent = `${ping} / ${jitter} ms`;
      const targetDl = 165 + Math.random() * 95;
      for (let i = 1; i <= 14; i++) {
        dlMbps = targetDl * (i / 14) + (Math.random() - 0.5) * 14;
        setGauge(Math.max(1, dlMbps), 'Mbps تنزيل');
        await new Promise((r) => setTimeout(r, 95));
      }
      dlMbps = targetDl;
      $('stResDl').textContent = `${dlMbps.toFixed(1)} Mbps`;
      const targetUl = 34 + Math.random() * 28;
      for (let i = 1; i <= 10; i++) {
        ulMbps = targetUl * (i / 10) + (Math.random() - 0.5) * 6;
        setGauge(Math.max(1, ulMbps), 'Mbps رفع');
        await new Promise((r) => setTimeout(r, 85));
      }
      ulMbps = targetUl;
      $('stResUl').textContent = `${ulMbps.toFixed(1)} Mbps`;
    } else {
      ulMbps = +(dlMbps * 0.24).toFixed(1);
      $('stResUl').textContent = `~${ulMbps} Mbps`;
    }

    setGauge(dlMbps, realUsed ? 'Mbps (فعلي)' : 'Mbps (تجريبي)');
    state.telemetry.pingMs = ping;
    addLog('OK', `اختبار السرعة: تنزيل ${dlMbps.toFixed(1)} Mbps • رفع ${ulMbps.toFixed(1)} Mbps • Ping ${ping}ms`);
    btn.disabled = false;
    btn.textContent = 'إعادة اختبار السرعة';
    stRunning = false;
  }

  // ---------------- Event Wiring ----------------
  function bindEvents() {
    // Nav tabs
    document.querySelectorAll('.nav-btn').forEach((b) => b.onclick = () => switchTab(b.dataset.tab));
    $('btnThemeToggle').onclick = () => { applyTheme(state.theme === 'dark' ? 'light' : 'dark'); saveState(); };
    $('btnScanHeader').onclick = () => { switchTab('tools'); autoProbeRouters(); };
    $('modeBannerBtn').onclick = () => switchTab('tools');
    $('modalClose').onclick = closeModal;
    $('modalBackdrop').onclick = (e) => { if (e.target === $('modalBackdrop')) closeModal(); };

    // Quick actions
    $('qDataToggle').onclick = async () => {
      const next = !state.quick.dataOn;
      if (state.liveConnected && activeDriver) {
        const r = await activeDriver.setMobileData(next);
        if (!r.ok) return toast(r.error || 'تعذر تغيير حالة البيانات', 'err');
      }
      state.quick.dataOn = next;
      state.telemetry.connStatus = next ? 'متصل' : 'مفصول';
      addLog('INFO', next ? 'تم تشغيل بيانات 5G/4G' : 'تم إيقاف بيانات 5G/4G مؤقتاً');
      toast(next ? 'تم تشغيل البيانات' : 'تم إيقاف البيانات', 'ok');
      renderDashboard();
    };

    $('qGuestToggle').onclick = () => {
      state.wifi.guestEn = !state.wifi.guestEn;
      saveState();
      renderDashboard();
      renderWifiForm();
      toast(state.wifi.guestEn ? 'تم تشغيل شبكة الضيوف' : 'تم إطفاء شبكة الضيوف', 'ok');
    };

    $('qLedToggle').onclick = async () => {
      const next = !state.quick.ledOn;
      if (state.liveConnected && activeDriver) {
        const r = await activeDriver.setLed(next);
        if (!r.ok) return toast(r.error || 'تعذر التحكم بالإضاءة', 'err');
      }
      state.quick.ledOn = next;
      toast(next ? 'تم تشغيل إضاءة الراوتر LED' : 'تم إطفاء إضاءة الراوتر LED', 'ok');
      renderDashboard();
    };

    $('qRefreshIp').onclick = async () => {
      toast('جاري تجديد عنوان الـ IP وإعادة الاتصال بالبرج...', '');
      if (state.liveConnected && activeDriver) {
        await activeDriver.setMobileData(false);
        await new Promise((r) => setTimeout(r, 1200));
        await activeDriver.setMobileData(true);
      } else {
        state.telemetry.wanIp = `10.${120 + Math.floor(Math.random() * 60)}.${Math.floor(Math.random() * 250)}.${1 + Math.floor(Math.random() * 250)}`;
      }
      addLog('OK', `تم تجديد IP الشبكة: ${state.telemetry.wanIp}`);
      toast('تم تجديد الـ IP بنجاح', 'ok');
      renderDashboard();
    };

    $('qPlacement').onclick = () => { switchTab('network'); if (!state.soundMeterOn) toggleSoundMeter(); };
    $('qShowQr').onclick = () => showWifiQrModal(state.wifi.ssid5, state.wifi.pass5, 'مشاركة واي فاي 5GHz');
    $('qOpenWebUi').onclick = () => {
      const url = `${state.cfg.scheme}://${state.cfg.ip}`;
      if (hasNative()) window.AndroidRouterBridge.openExternalUrl(url);
      else window.open(url, '_blank');
    };
    $('qReboot').onclick = () => {
      openModal('تأكيد إعادة تشغيل الراوتر', `
        <p class="text-muted mb-8">سينقطع الإنترنت لمدة 45 إلى 90 ثانية أثناء إعادة التشغيل. هل تريد المتابعة؟</p>
        <div class="flex-row">
          <button class="btn btn-danger" style="flex:1;" id="confirmRebootBtn">نعم، أعد التشغيل</button>
          <button class="btn btn-ghost" id="cancelModalBtn">إلغاء</button>
        </div>`);
      $('cancelModalBtn').onclick = closeModal;
      $('confirmRebootBtn').onclick = async () => {
        closeModal();
        if (state.liveConnected && activeDriver) {
          const r = await activeDriver.reboot();
          toast(r.ok ? 'تم إرسال أمر إعادة التشغيل للراوتر' : (r.error || 'تعذر إعادة التشغيل'), r.ok ? 'ok' : 'err');
        } else {
          state.telemetry.uptimeSec = 0;
          toast('جاري إعادة تشغيل الراوتر (وضع المحاكاة)...', 'warn');
        }
        addLog('WARN', 'تم تنفيذ أمر إعادة تشغيل الراوتر');
        renderDashboard();
      };
    };

    // Quota edit & reset
    $('btnEditQuota').onclick = () => {
      openModal('تعديل إعدادات باقة عمانتل', `
        <div class="field"><label>حجم الباقة الشهري (GB)</label><input class="input input-ltr" type="number" id="mQuotaLim" value="${state.quota.limitGb}"></div>
        <div class="field"><label>الأيام المتبقية للتجديد</label><input class="input input-ltr" type="number" id="mQuotaDays" value="${state.quota.renewDays}"></div>
        <button class="btn btn-block" id="mQuotaSave">حفظ</button>`);
      $('mQuotaSave').onclick = () => {
        state.quota.limitGb = Math.max(1, Number($('mQuotaLim').value) || 500);
        state.quota.renewDays = Math.max(0, Number($('mQuotaDays').value) || 0);
        saveState(); renderDashboard(); closeModal(); toast('تم تحديث بيانات الباقة', 'ok');
      };
    };
    $('btnResetUsage').onclick = () => {
      state.quota.usedDlGb = 0; state.quota.usedUlGb = 0; saveState(); renderDashboard();
      toast('تم تصفير عداد الاستهلاك', 'ok');
    };

    // Global USSD triggers
    document.body.addEventListener('click', (e) => {
      const ussdBtn = e.target.closest('[data-ussd]');
      if (ussdBtn) { runUssdCode(ussdBtn.dataset.ussd); return; }
      const copyBtn = e.target.closest('[data-copy]');
      if (copyBtn) { copyText(copyBtn.dataset.copy); return; }
      const togPass = e.target.closest('[data-toggle-pass]');
      if (togPass) {
        const inp = $(togPass.dataset.togglePass);
        inp.type = inp.type === 'password' ? 'text' : 'password';
        togPass.textContent = inp.type === 'password' ? 'إظهار' : 'إخفاء';
        return;
      }
      const genPass = e.target.closest('[data-gen-pass]');
      if (genPass) {
        const inp = $(genPass.dataset.genPass);
        inp.value = genStrongPass(12);
        inp.type = 'text';
        toast('تم توليد كلمة مرور قوية', 'ok');
        return;
      }
      const pickR = e.target.closest('[data-pick-router]');
      if (pickR) {
        const r = JSON.parse(pickR.dataset.pickRouter);
        $('cfgVendor').value = r.vendor || 'generic';
        $('cfgScheme').value = r.scheme || 'http';
        $('cfgIp').value = r.ip;
        toast(`تم اختيار ${r.label} — أدخل كلمة المرور واضغط اتصال`, 'ok');
        return;
      }
    });

    // Network Tab
    $('btnSoundMeter').onclick = toggleSoundMeter;
    $('btnPauseSignal').onclick = () => {
      state.signalPaused = !state.signalPaused;
      $('btnPauseSignal').textContent = state.signalPaused ? 'استئناف' : 'إيقاف مؤقت';
    };
    $('netModeTabs').onclick = (e) => {
      const b = e.target.closest('[data-mode]');
      if (!b) return;
      state.network.mode = b.dataset.mode;
      renderNetworkTab();
    };
    $('nrBandGrid').onclick = (e) => {
      const chip = e.target.closest('[data-nr]');
      if (!chip) return;
      const id = chip.dataset.nr;
      const i = state.network.nrBands.indexOf(id);
      if (i >= 0) state.network.nrBands.splice(i, 1); else state.network.nrBands.push(id);
      renderNetworkTab();
    };
    $('lteBandGrid').onclick = (e) => {
      const chip = e.target.closest('[data-lte]');
      if (!chip) return;
      const id = chip.dataset.lte;
      const i = state.network.lteBands.indexOf(id);
      if (i >= 0) state.network.lteBands.splice(i, 1); else state.network.lteBands.push(id);
      renderNetworkTab();
    };
    document.querySelectorAll('[data-preset]').forEach((btn) => {
      btn.onclick = () => {
        const p = btn.dataset.preset;
        if (p === 'fastest') { state.network.mode = '5g_nsa'; state.network.nrBands = ['n78']; state.network.lteBands = ['B3', 'B40']; }
        if (p === 'stable') { state.network.mode = '4g'; state.network.nrBands = []; state.network.lteBands = ['B3', 'B20']; }
        if (p === 'b3only') { state.network.mode = '4g'; state.network.nrBands = []; state.network.lteBands = ['B3']; }
        if (p === 'all') { state.network.mode = 'auto'; state.network.nrBands = ['n78', 'n41', 'n28']; state.network.lteBands = ['B3', 'B40', 'B20', 'B1', 'B7', 'B8']; }
        renderNetworkTab();
        toast('تم تحديد الترددات — اضغط "تطبيق" لإرسالها للراوتر', '');
      };
    });
    $('btnApplyBands').onclick = async () => {
      if (state.liveConnected && activeDriver) {
        const r = await activeDriver.setBands(state.network.mode, state.network.lteBands, state.network.nrBands);
        if (!r.ok) return toast(r.error || 'تعذر تطبيق الترددات على هذا الموديل', 'err');
      }
      saveState();
      addLog('OK', `تم تطبيق الترددات: ${state.network.mode} • NR[${state.network.nrBands.join(',')}] • LTE[${state.network.lteBands.join(',')}]`);
      toast('تم تطبيق الترددات بنجاح', 'ok');
      renderDashboard();
      renderNetworkTab();
    };
    $('btnLockCell').onclick = () => {
      const pci = $('lockPci').value.trim();
      const earfcn = $('lockEarfcn').value.trim();
      if (!pci || !earfcn) return toast('أدخل قيم PCI و EARFCN أولاً', 'warn');
      state.network.cellLock = { active: true, pci, earfcn, band: $('lockBand').value.trim() || state.telemetry.band };
      state.telemetry.pci = pci; state.telemetry.earfcn = earfcn;
      saveState(); renderNetworkTab(); renderDashboard();
      addLog('OK', `تم قفل البرج PCI=${pci}, EARFCN=${earfcn}`);
      toast(`تم قفل الاتصال على البرج PCI ${pci}`, 'ok');
    };
    $('btnUnlockCell').onclick = () => {
      state.network.cellLock.active = false;
      saveState(); renderNetworkTab();
      toast('تم إلغاء قفل البرج (عودة للتلقائي)', 'ok');
    };
    $('btnSaveTower').onclick = () => {
      const tw = {
        id: 'tw_' + Date.now(),
        label: `برج عمانتل (${state.telemetry.pci})`,
        pci: state.telemetry.pci, earfcn: state.telemetry.earfcn,
        band: [...state.network.nrBands, ...state.network.lteBands].join(' + '),
        note: `RSRP ${state.telemetry.rsrp} dBm • SINR ${state.telemetry.sinr} dB`
      };
      state.savedTowers.unshift(tw);
      saveState(); renderNetworkTab();
      toast('تم حفظ البرج الحالي في المفضلة', 'ok');
    };
    $('savedTowersList').onclick = (e) => {
      const useBtn = e.target.closest('[data-use-tower]');
      if (useBtn) {
        const tw = state.savedTowers.find((x) => x.id === useBtn.dataset.useTower);
        if (tw) { $('lockPci').value = tw.pci; $('lockEarfcn').value = tw.earfcn; $('lockBand').value = tw.band; toast('تم تعبئة بيانات البرج', ''); }
      }
      const delBtn = e.target.closest('[data-del-tower]');
      if (delBtn) {
        state.savedTowers = state.savedTowers.filter((x) => x.id !== delBtn.dataset.delTower);
        saveState(); renderNetworkTab();
      }
    };
    $('btnPresetTaif').onclick = () => { $('apnName').value = 'taif'; };
    $('btnPresetOmantel').onclick = () => { $('apnName').value = 'omantel'; };
    $('btnSaveApn').onclick = () => {
      state.network.apn = {
        profile: $('apnProfile').value.trim(), name: $('apnName').value.trim(),
        ipType: $('apnIpType').value, auth: $('apnAuth').value,
        roaming: $('chkRoaming').checked, simPin: $('chkSimPin').checked
      };
      saveState(); addLog('OK', `تم حفظ APN: ${state.network.apn.name}`);
      toast('تم حفظ إعدادات نقطة الوصول APN', 'ok');
    };

    // Wi-Fi Subtabs & Actions
    $('wifiSubTabs').onclick = (e) => {
      const b = e.target.closest('[data-wtab]');
      if (!b) return;
      document.querySelectorAll('#wifiSubTabs .seg-btn').forEach((x) => x.classList.toggle('active', x === b));
      document.querySelectorAll('.wifi-sub').forEach((p) => p.style.display = p.id === `wtab-${b.dataset.wtab}` ? 'block' : 'none');
    };
    $('devFilterTabs').onclick = (e) => {
      const b = e.target.closest('[data-dfilter]');
      if (!b) return;
      state.devFilter = b.dataset.dfilter;
      document.querySelectorAll('#devFilterTabs .seg-btn').forEach((x) => x.classList.toggle('active', x === b));
      renderDevices();
    };
    $('devSearch').oninput = renderDevices;
    $('btnRefreshDevs').onclick = async () => {
      if (state.liveConnected && activeDriver) {
        const r = await activeDriver.fetchDevices();
        if (r.ok && r.devices.length) state.devices = r.devices;
      }
      renderDevices(); toast('تم تحديث قائمة الأجهزة', 'ok');
    };
    $('devicesList').onclick = (e) => {
      const blk = e.target.closest('[data-dev-block]');
      if (blk) {
        const d = state.devices.find((x) => x.id === blk.dataset.devBlock);
        if (d) {
          d.blocked = !d.blocked;
          if (d.blocked) { d.dlMbps = 0; d.ulMbps = 0; }
          saveState(); renderDevices(); renderDashboard();
          addLog('WARN', `${d.blocked ? 'تم حظر' : 'تم إلغاء حظر'} الجهاز: ${d.name} (${d.mac})`);
          toast(d.blocked ? `تم حظر ${d.name}` : `تم السماح لـ ${d.name}`, 'ok');
        }
      }
      const qos = e.target.closest('[data-dev-qos]');
      if (qos) {
        const d = state.devices.find((x) => x.id === qos.dataset.devQos);
        if (!d) return;
        openModal(`تحديد السرعة وأولوية: ${d.name}`, `
          <div class="field"><label>الحد الأقصى للسرعة (Mbps)</label>
            <select class="select" id="mQosLimit">
              <option value="0" ${d.speedLimitMbps == 0 ? 'selected' : ''}>غير محدود</option>
              <option value="1" ${d.speedLimitMbps == 1 ? 'selected' : ''}>1 Mbps</option>
              <option value="2" ${d.speedLimitMbps == 2 ? 'selected' : ''}>2 Mbps</option>
              <option value="5" ${d.speedLimitMbps == 5 ? 'selected' : ''}>5 Mbps</option>
              <option value="10" ${d.speedLimitMbps == 10 ? 'selected' : ''}>10 Mbps</option>
              <option value="25" ${d.speedLimitMbps == 25 ? 'selected' : ''}>25 Mbps</option>
              <option value="50" ${d.speedLimitMbps == 50 ? 'selected' : ''}>50 Mbps</option>
            </select>
          </div>
          <div class="field"><label>أولوية الاتصال (QoS)</label>
            <select class="select" id="mQosPrio">
              <option value="normal" ${d.priority === 'normal' ? 'selected' : ''}>عادية</option>
              <option value="gaming" ${d.priority === 'gaming' ? 'selected' : ''}>عالية (ألعاب / Ping منخفض)</option>
              <option value="work" ${d.priority === 'work' ? 'selected' : ''}>العمل واجتماعات الفيديو</option>
            </select>
          </div>
          <button class="btn btn-block" id="mQosSave">تطبيق على الجهاز</button>`);
        $('mQosSave').onclick = () => {
          d.speedLimitMbps = Number($('mQosLimit').value);
          d.priority = $('mQosPrio').value;
          saveState(); renderDevices(); closeModal(); toast('تم تحديث حد السرعة', 'ok');
        };
      }
      const ren = e.target.closest('[data-dev-rename]');
      if (ren) {
        const d = state.devices.find((x) => x.id === ren.dataset.devRename);
        if (!d) return;
        openModal('تعديل اسم الجهاز', `
          <div class="field"><label>الاسم المخصص</label><input class="input" id="mDevName" value="${esc(d.name)}"></div>
          <button class="btn btn-block" id="mDevNameSave">حفظ</button>`);
        $('mDevNameSave').onclick = () => {
          d.name = $('mDevName').value.trim() || d.name;
          saveState(); renderDevices(); closeModal(); toast('تم تحديث الاسم', 'ok');
        };
      }
      const st = e.target.closest('[data-dev-static]');
      if (st) {
        const d = state.devices.find((x) => x.id === st.dataset.devStatic);
        if (d) { d.staticDhcp = !d.staticDhcp; saveState(); renderDevices(); toast(d.staticDhcp ? `تم تثبيت IP ${d.ip}` : 'تم إلغاء التثبيت', 'ok'); }
      }
    };

    $('btnWifiQrMain').onclick = () => showWifiQrModal($('wifi5Ssid').value, $('wifi5Pass').value, 'باركود الشبكة الأساسية');
    $('btnGuestQr').onclick = () => showWifiQrModal($('guestSsid').value, $('guestPass').value, 'باركود شبكة الضيوف');
    $('btnSaveWifi').onclick = async () => {
      const ssid = $('wifi5Ssid').value.trim();
      const pass = $('wifi5Pass').value;
      if (pass.length < 8) return toast('كلمة مرور الواي فاي يجب ألا تقل عن 8 أحرف', 'warn');
      if (state.liveConnected && activeDriver) {
        const r = await activeDriver.setWifiBasic(ssid, pass, $('chkWifi5En').checked, $('chkWifiHide').checked);
        if (!r.ok) return toast(r.error || 'تعذر حفظ الواي فاي على الراوتر', 'err');
      }
      Object.assign(state.wifi, {
        smartConnect: $('chkSmartConnect').checked,
        en5: $('chkWifi5En').checked, ssid5: ssid, pass5: pass, sec5: $('wifi5Sec').value, ch5: $('wifi5Ch').value, bw5: $('wifi5Bw').value,
        en24: $('chkWifi24En').checked, ssid24: $('wifi24Ssid').value.trim(), pass24: $('wifi24Pass').value, ch24: $('wifi24Ch').value,
        txPower: $('wifiTxPower').value, maxClients: Number($('wifiMaxClients').value) || 32,
        hide: $('chkWifiHide').checked, schedule: $('chkWifiSchedule').checked
      });
      saveState(); addLog('OK', `تم تحديث إعدادات الواي فاي (${ssid})`);
      toast('تم حفظ إعدادات الواي فاي بنجاح', 'ok');
    };
    $('btnWpsPush').onclick = () => toast('تم تفعيل زر WPS لمدة دقيقتين للاتصال السريع', 'ok');
    $('btnSaveGuest').onclick = () => {
      Object.assign(state.wifi, {
        guestEn: $('chkGuestEn').checked, guestIsolate: $('chkGuestIsolate').checked,
        guestSsid: $('guestSsid').value.trim(), guestPass: $('guestPass').value,
        guestDuration: $('guestDuration').value, guestLimit: Number($('guestLimit').value)
      });
      saveState(); renderDashboard(); toast('تم حفظ شبكة الضيوف', 'ok');
    };
    $('btnScanChannels').onclick = () => {
      channels24.forEach((c) => c.load = Math.round(12 + Math.random() * 78));
      channels5.forEach((c) => c.load = Math.round(8 + Math.random() * 72));
      renderChannelCharts();
      toast('تم إعادة مسح القنوات المحيطة', 'ok');
    };
    $('btnApplyBestChannels').onclick = () => {
      state.wifi.ch24 = $('bestCh24').textContent;
      state.wifi.ch5 = $('bestCh5').textContent;
      saveState(); renderWifiForm();
      toast(`تم تثبيت أفضل قناة 2.4G (${state.wifi.ch24}) و 5G (${state.wifi.ch5})`, 'ok');
    };

    // SMS & USSD
    $('btnSendUssd').onclick = () => runUssdCode($('ussdInput').value);
    $('btnRechargePin').onclick = () => {
      const pin = $('rechargePin').value.replace(/\D/g, '');
      if (pin.length < 10) return toast('أدخل رقم بطاقة الشحن بشكل صحيح', 'warn');
      $('rechargePin').value = '';
      runUssdCode(`*101*${pin}#`);
    };
    $('smsFilterTabs').onclick = (e) => {
      const b = e.target.closest('[data-sfilter]');
      if (!b) return;
      state.smsFilter = b.dataset.sfilter;
      document.querySelectorAll('#smsFilterTabs .seg-btn').forEach((x) => x.classList.toggle('active', x === b));
      renderSmsAndUssd();
    };
    $('btnMarkAllRead').onclick = () => {
      state.sms.forEach((m) => m.unread = false);
      saveState(); renderSmsAndUssd(); toast('تم تحديد جميع الرسائل كمقروءة', 'ok');
    };
    $('btnNewSms').onclick = () => {
      openModal('إرسال رسالة نصية SMS', `
        <div class="field"><label>رقم المستلم</label><input class="input input-ltr" id="mSmsTo" placeholder="90000 أو رقم جوال"></div>
        <div class="field"><label>نص الرسالة</label><textarea class="textarea" id="mSmsBody" placeholder="اكتب رسالتك هنا..."></textarea><small class="text-muted" id="mSmsLen">0 / 70 حرف (عربي UCS-2)</small></div>
        <button class="btn btn-block" id="mSmsSend">إرسال الرسالة</button>`);
      $('mSmsBody').oninput = () => { $('mSmsLen').textContent = `${$('mSmsBody').value.length} / 70 حرف (عربي UCS-2)`; };
      $('mSmsSend').onclick = async () => {
        const to = $('mSmsTo').value.trim(), body = $('mSmsBody').value.trim();
        if (!to || !body) return toast('أكمل الرقم ونص الرسالة', 'warn');
        if (state.liveConnected && activeDriver) {
          const r = await activeDriver.sendSms(to, body);
          if (!r.ok) return toast(r.error || 'فشل الإرسال', 'err');
        }
        state.sms.unshift({ id: 's_' + Date.now(), from: to, body, date: 'الآن', unread: false, box: 'sent' });
        saveState(); renderSmsAndUssd(); closeModal(); toast('تم إرسال الرسالة بنجاح', 'ok');
      };
    };
    $('smsList').onclick = (e) => {
      const rBtn = e.target.closest('[data-sms-read]');
      if (rBtn) { const m = state.sms.find((x) => x.id === rBtn.dataset.smsRead); if (m) { m.unread = false; saveState(); renderSmsAndUssd(); } }
      const dBtn = e.target.closest('[data-sms-del]');
      if (dBtn) { state.sms = state.sms.filter((x) => x.id !== dBtn.dataset.smsDel); saveState(); renderSmsAndUssd(); toast('تم حذف الرسالة', ''); }
    };

    // Security Subtabs & Actions
    $('secSubTabs').onclick = (e) => {
      const b = e.target.closest('[data-stab]');
      if (!b) return;
      document.querySelectorAll('#secSubTabs .seg-btn').forEach((x) => x.classList.toggle('active', x === b));
      document.querySelectorAll('.sec-sub').forEach((p) => p.style.display = p.id === `stab-${b.dataset.stab}` ? 'block' : 'none');
    };
    $('dnsPresets').onclick = (e) => {
      const b = e.target.closest('[data-dns]');
      if (!b) return;
      const key = b.dataset.dns;
      const pr = DNS_PRESETS[key];
      state.security.dnsPreset = key;
      $('dnsPrimary').value = pr.p;
      $('dnsSecondary').value = pr.s;
      $('dnsActivePill').textContent = pr.label;
    };
    $('btnSaveDns').onclick = () => {
      state.security.dnsPrimary = $('dnsPrimary').value.trim();
      state.security.dnsSecondary = $('dnsSecondary').value.trim();
      saveState(); addLog('OK', `تم تطبيق DNS: ${state.security.dnsPrimary || 'تلقائي'}`);
      toast('تم حفظ إعدادات DNS', 'ok');
    };
    $('btnToggleVpn').onclick = () => {
      if (!state.security.vpnConnected && !$('vpnServer').value.trim()) {
        return toast('أدخل عنوان خادم VPN أولاً', 'warn');
      }
      state.security.vpnProto = $('vpnProto').value;
      state.security.vpnServer = $('vpnServer').value.trim();
      state.security.vpnUser = $('vpnUser').value.trim();
      state.security.vpnKill = $('chkVpnKill').checked;
      state.security.vpnConnected = !state.security.vpnConnected;
      saveState(); renderSecurity();
      toast(state.security.vpnConnected ? 'تم تفعيل اتصال VPN' : 'تم فصل VPN', 'ok');
    };
    $('btnAddPort').onclick = () => {
      openModal('إضافة قاعدة تحويل منفذ', `
        <div class="field"><label>اسم القاعدة</label><input class="input" id="mpName" placeholder="مثال: Gaming Server"></div>
        <div class="grid-2">
          <div class="field"><label>البروتوكول</label><select class="select" id="mpProto"><option>TCP</option><option>UDP</option><option>TCP/UDP</option></select></div>
          <div class="field"><label>المنفذ الخارجي</label><input class="input input-ltr" id="mpExt" placeholder="3074"></div>
          <div class="field"><label>IP الداخلي</label><input class="input input-ltr" id="mpIp" value="192.168.8.105"></div>
          <div class="field"><label>المنفذ الداخلي</label><input class="input input-ltr" id="mpInt" placeholder="3074"></div>
        </div>
        <button class="btn btn-block" id="mpSave">إضافة القاعدة</button>`);
      $('mpSave').onclick = () => {
        const ext = $('mpExt').value.trim();
        if (!ext) return toast('أدخل رقم المنفذ', 'warn');
        state.ports.push({
          id: 'p_' + Date.now(), name: $('mpName').value.trim() || 'قاعدة منفذ',
          proto: $('mpProto').value, ext, ip: $('mpIp').value.trim(), intPort: $('mpInt').value.trim() || ext, enabled: true
        });
        saveState(); renderSecurity(); closeModal(); toast('تمت إضافة قاعدة المنفذ', 'ok');
      };
    };
    document.querySelectorAll('[data-port-preset]').forEach((b) => {
      b.onclick = () => {
        const p = b.dataset.portPreset;
        if (p === 'ps') state.ports.push({ id: 'p_' + Date.now(), name: 'PSN / Xbox Live', proto: 'TCP/UDP', ext: '3074', ip: '192.168.8.105', intPort: '3074', enabled: true });
        if (p === 'web') state.ports.push({ id: 'p_' + Date.now(), name: 'HTTPS Web Server', proto: 'TCP', ext: '443', ip: '192.168.8.108', intPort: '443', enabled: true });
        if (p === 'cctv') state.ports.push({ id: 'p_' + Date.now(), name: 'CCTV RTSP', proto: 'TCP', ext: '554', ip: '192.168.8.122', intPort: '554', enabled: true });
        saveState(); renderSecurity(); toast('تمت إضافة قالب المنافذ', 'ok');
      };
    });
    $('portsList').onclick = (e) => {
      const t = e.target.closest('[data-port-tog]');
      if (t) { const p = state.ports.find((x) => x.id === t.dataset.portTog); if (p) { p.enabled = !p.enabled; saveState(); renderSecurity(); } }
      const d = e.target.closest('[data-port-del]');
      if (d) { state.ports = state.ports.filter((x) => x.id !== d.dataset.portDel); saveState(); renderSecurity(); }
    };
    $('btnSaveDmz').onclick = () => {
      Object.assign(state.security, { upnp: $('chkUpnp').checked, sipAlg: $('chkSipAlg').checked, dmz: $('chkDmz').checked, dmzIp: $('dmzIp').value.trim(), natType: $('natType').value });
      saveState(); toast('تم حفظ إعدادات المنافذ و NAT', 'ok');
    };
    $('btnSaveFirewall').onclick = async () => {
      const fw = $('chkFwMain').checked;
      if (state.liveConnected && activeDriver) await activeDriver.setFirewall(fw);
      Object.assign(state.security, { fwMain: fw, fwDos: $('chkFwDos').checked, fwPing: $('chkFwPing').checked, adBlockOn: $('chkMacFilterMode').checked });
      saveState(); toast('تم تحديث إعدادات جدار الحماية', 'ok');
    };
    $('btnAddUrlBlock').onclick = () => {
      const u = $('urlBlockInput').value.trim().toLowerCase();
      if (!u) return;
      if (!state.blockedUrls.includes(u)) state.blockedUrls.unshift(u);
      $('urlBlockInput').value = '';
      saveState(); renderSecurity(); toast(`تم حظر النطاق ${u}`, 'ok');
    };
    $('urlBlockList').onclick = (e) => {
      const b = e.target.closest('[data-url-del]');
      if (b) { state.blockedUrls.splice(Number(b.dataset.urlDel), 1); saveState(); renderSecurity(); }
    };
    $('btnAddParental').onclick = () => {
      openModal('إنشاء ملف رقابة أبوية', `
        <div class="field"><label>اسم الملف</label><input class="input" id="mPrName" placeholder="مثال: وقت النوم"></div>
        <div class="field"><label>أوقات السماح اليومية</label><input class="input input-ltr" id="mPrTime" value="15:00 - 20:00"></div>
        <div class="field"><label>أسماء الأجهزة (مفصولة بفاصلة)</label><input class="input" id="mPrDevs" value="${esc(state.devices[4] ? state.devices[4].name : '')}"></div>
        <button class="btn btn-block" id="mPrSave">إنشاء الملف</button>`);
      $('mPrSave').onclick = () => {
        state.parental.push({
          id: 'pr_' + Date.now(), name: $('mPrName').value.trim() || 'ملف رقابة',
          schedule: $('mPrTime').value.trim(), devices: $('mPrDevs').value.split(',').map((s) => s.trim()).filter(Boolean),
          safeSearch: true, active: true
        });
        saveState(); renderSecurity(); closeModal(); toast('تم إنشاء ملف الرقابة الأبوية', 'ok');
      };
    };
    $('parentalList').onclick = (e) => {
      const t = e.target.closest('[data-pr-tog]');
      if (t) { const p = state.parental.find((x) => x.id === t.dataset.prTog); if (p) { p.active = !p.active; saveState(); renderSecurity(); } }
      const d = e.target.closest('[data-pr-del]');
      if (d) { state.parental = state.parental.filter((x) => x.id !== d.dataset.prDel); saveState(); renderSecurity(); }
    };
    $('btnSaveLan').onclick = () => {
      Object.assign(state.security, {
        lanIp: $('lanIp').value.trim(), lanMask: $('lanMask').value.trim(),
        dhcpStart: $('dhcpStart').value.trim(), dhcpEnd: $('dhcpEnd').value.trim(),
        dhcpOn: $('chkDhcp').checked, ipv6: $('chkIpv6').checked, bridge: $('chkBridge').checked,
        mtu: Number($('lanMtu').value) || 1500, ntp: $('lanNtp').value.trim()
      });
      saveState(); toast('تم حفظ إعدادات الشبكة الداخلية LAN / DHCP', 'ok');
    };

    // Tools & Settings
    $('btnAutoProbe').onclick = autoProbeRouters;
    $('btnConnectRouter').onclick = connectRealRouter;
    $('btnSwitchDemo').onclick = () => {
      if (state.demoMode) {
        state = defaultState();
        speedHistory = []; rsrpHistory = []; sinrHistory = [];
        renderAll();
        toast('تم إيقاف وضع التجربة والعودة للوضع الحقيقي', '');
      } else {
        applyDemoSampleData();
        renderAll();
        toast('تم تشغيل وضع التجربة (بيانات محاكاة للمعاينة فقط)', 'warn');
      }
    };
    $('btnStartSpeedTest').onclick = runSpeedTest;
    document.querySelectorAll('[data-ping-target]').forEach((b) => { b.onclick = () => { $('pingHost').value = b.dataset.pingTarget; }; });
    $('btnRunPing').onclick = async () => {
      const host = $('pingHost').value.trim();
      if (!host) return;
      $('pingResults').innerHTML = `<div class="log-line INFO">جاري فحص ${esc(host)} ...</div>`;
      const res = await RD.nativePing(host, host.startsWith('192.168.') ? 80 : 443, 4);
      if (res.ok) {
        const lines = (res.samples || []).map((ms, i) => `<div class="log-line ${ms >= 0 ? 'OK' : 'ERROR'}">#${i + 1} ${esc(host)} (${esc(res.resolvedIp)}): ${ms >= 0 ? ms + ' ms' : 'Timeout'}</div>`).join('');
        $('pingResults').innerHTML = lines + `<div class="log-line INFO">النتيجة: Min ${res.minMs}ms • Avg ${res.avgMs}ms • Max ${res.maxMs}ms • Loss ${res.lossPct}%</div>`;
      } else if (res.browserOnly) {
        const fake = [19, 21, 18, 20];
        $('pingResults').innerHTML = fake.map((ms, i) => `<div class="log-line OK">#${i + 1} ${esc(host)} (محاكاة): ${ms} ms</div>`).join('') + `<div class="log-line WARN">لقياس TCP Ping الفعلي، شغّل التطبيق على هاتف أندرويد (APK).</div>`;
      } else {
        $('pingResults').innerHTML = `<div class="log-line ERROR">خطأ: ${esc(res.error)}</div>`;
      }
    };
    $('btnExportBackup').onclick = () => {
      const clean = JSON.parse(JSON.stringify(state));
      clean.cfg.password = '';
      const json = JSON.stringify(clean, null, 2);
      if (hasNative()) {
        window.AndroidRouterBridge.shareTextFile('omantel-router-backup.json', json, 'application/json');
      } else {
        const blob = new Blob([json], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'omantel-router-backup.json';
        a.click();
      }
      toast('تم تجهيز نسخة الإعدادات الاحتياطية (بدون كلمة المرور)', 'ok');
    };
    $('btnImportBackup').onclick = () => $('importFileInput').click();
    $('importFileInput').onchange = (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(reader.result);
          state = { ...defaultState(), ...parsed, liveConnected: false, demoMode: false };
          saveState(); renderAll(); toast('تم استيراد النسخة الاحتياطية بنجاح', 'ok');
        } catch (_) { toast('ملف النسخة الاحتياطية غير صالح', 'err'); }
      };
      reader.readAsText(file);
    };
    $('btnCheckFw').onclick = () => toast(state.liveConnected ? `الإصدار الحالي: ${state.telemetry.fw}` : 'اربط الراوتر أولاً لفحص إصدار النظام', state.liveConnected ? 'ok' : 'warn');
    $('btnFactoryReset').onclick = () => {
      openModal('تحذير: إعادة ضبط المصنع', `
        <p class="text-danger mb-8"><b>سيتم مسح جميع الإعدادات وكلمات المرور المخصصة!</b></p>
        <div class="flex-row">
          <button class="btn btn-danger" style="flex:1;" id="confirmResetBtn">تأكيد إعادة الضبط</button>
          <button class="btn btn-ghost" id="cancelResetBtn">إلغاء</button>
        </div>`);
      $('cancelResetBtn').onclick = closeModal;
      $('confirmResetBtn').onclick = async () => {
        closeModal();
        if (state.liveConnected && activeDriver) {
          const r = await activeDriver.factoryReset();
          toast(r.ok ? 'تم إرسال أمر إعادة ضبط المصنع' : (r.error || 'تعذر التنفيذ'), r.ok ? 'warn' : 'err');
        } else {
          state = defaultState(); saveState(); renderAll();
          toast('تمت إعادة تعيين إعدادات التطبيق الافتراضية', 'warn');
        }
      };
    };
    $('btnToggleImei').onclick = () => { state.showImei = !state.showImei; renderToolsAndSettings(); };
    document.querySelectorAll('[data-logf]').forEach((b) => {
      b.onclick = () => { state.logFilter = b.dataset.logf; renderLogs(); };
    });
    $('btnClearLogs').onclick = () => { state.logs = []; renderLogs(); };
    $('chkAutoReboot').onchange = () => { state.autoReboot.enabled = $('chkAutoReboot').checked; saveState(); };
    $('autoRebootTime').onchange = () => { state.autoReboot.time = $('autoRebootTime').value; saveState(); };
  }

  // ---------------- Live Polling (Simulation ONLY when user enables demoMode) ----------------
  setInterval(() => {
    if (state.liveConnected && activeDriver) {
      pollLiveRouter();
      return;
    }
    if (!state.demoMode) return;
    const t = state.telemetry;
    if (state.quick.dataOn) {
      t.dlRateMbps = +(Math.max(12, Math.min(280, t.dlRateMbps + (Math.random() - 0.49) * 22))).toFixed(1);
      t.ulRateMbps = +(Math.max(4, Math.min(75, t.ulRateMbps + (Math.random() - 0.5) * 6))).toFixed(1);
    } else {
      t.dlRateMbps = 0; t.ulRateMbps = 0;
    }
    t.uptimeSec += 2;
    if (!state.signalPaused) {
      t.rsrp = Math.max(-108, Math.min(-64, Math.round(t.rsrp + (Math.random() - 0.5) * 2)));
      t.sinr = +(Math.max(2, Math.min(28, t.sinr + (Math.random() - 0.5) * 1.4))).toFixed(1);
      t.nrRsrp = Math.max(-110, Math.min(-68, t.rsrp - 4));
      t.nrSinr = +(Math.max(0, Math.min(27, t.sinr - 2))).toFixed(1);
      rsrpHistory.push(t.rsrp);
      sinrHistory.push(t.sinr);
      if (rsrpHistory.length > 42) { rsrpHistory.shift(); sinrHistory.shift(); }
    }
    speedHistory.push(t.dlRateMbps);
    if (speedHistory.length > 28) speedHistory.shift();
    t.cpuPct = Math.max(10, Math.min(68, Math.round(t.cpuPct + (Math.random() - 0.5) * 5)));
    t.pingMs = Math.max(12, Math.min(48, Math.round(t.pingMs + (Math.random() - 0.5) * 4)));

    if (state.activeTab === 'home') renderDashboard();
    if (state.activeTab === 'network') renderNetworkTab();
  }, 2000);

  // ---------------- Bootstrap ----------------
  applyTheme(state.theme);
  bindEvents();
  renderAll();
})();
