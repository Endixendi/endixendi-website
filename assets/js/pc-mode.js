/**
 * GamingOS 3.0 "Penguin Retro" - interfejs systemu (PC Mode).
 * Zależności (kolejność w HTML): storage.js -> pc-fs.js -> pc-shell.js -> pc-mode.js
 * Dane trzymane w localStorage: gamingOS_settings (ustawienia), gamingOS_fs (pliki), gamingOS_hist (historia konsoli).
 */
(function () {
    'use strict';

    const FS = window.PCFS;
    const Shell = window.PCShell;
    const store = window.store;

    /* ==========================================================================
       NARZĘDZIA
       ========================================================================== */
    const $ = (s, r) => (r || document).querySelector(s);
    const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
    const isMobile = () => window.innerWidth <= 768;
    const pad = n => String(n).padStart(2, '0');
    const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const esc = s => String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

    function h(tag, props) {
        const e = document.createElement(tag);
        if (props) {
            Object.keys(props).forEach(k => {
                const v = props[k];
                if (v === null || v === undefined || v === false) return;
                if (k === 'class') e.className = v;
                else if (k === 'text') e.textContent = v;
                else if (k === 'html') e.innerHTML = v;
                else if (k === 'style') e.style.cssText = v;
                else if (k.slice(0, 2) === 'on' && typeof v === 'function') e.addEventListener(k.slice(2), v);
                else e.setAttribute(k, v === true ? '' : v);
            });
        }
        for (let i = 2; i < arguments.length; i++) {
            const kids = [].concat(arguments[i]);
            kids.forEach(k => { if (k === null || k === undefined || k === false) return; e.append(k.nodeType ? k : document.createTextNode(String(k))); });
        }
        return e;
    }

    const bus = {};
    const on = (evt, fn) => { (bus[evt] = bus[evt] || []).push(fn); };
    const emit = (evt, a, b) => { (bus[evt] || []).forEach(fn => { try { fn(a, b); } catch (e) { console.error(e); } }); };

    const hexToRgb = hex => { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };

    /* ==========================================================================
       USTAWIENIA
       ========================================================================== */
    const WALLPAPERS = [
        { id: 'dynamic', name: 'Dynamiczna', css: 'radial-gradient(circle at 50% 60%,rgba(0,170,255,.35),transparent 60%),linear-gradient(180deg,#1456a8,#0a1030)' },
        { id: 'synthwave', name: 'Synthwave', css: 'linear-gradient(180deg,#0b0220,#3a1060)' },
        { id: 'aurora', name: 'Zorza', css: 'radial-gradient(circle at 30% 40%,#00ffaa66,transparent 60%),radial-gradient(circle at 70% 30%,#785aff66,transparent 60%),#050912' },
        { id: 'penguin', name: 'Pingwin', css: 'linear-gradient(135deg,#2c001e,#5e2750 50%,#e95420)' },
        { id: 'matrix', name: 'Matrix', css: 'linear-gradient(#000,#001a08)' },
        { id: 'midnight', name: 'Północ', css: 'linear-gradient(180deg,#02030a,#14224f)' },
        { id: 'solid', name: 'Jednolita', css: 'color-mix(in srgb, var(--os-accent) 20%, #0a0d13)' }
    ];
    const ACCENT_SWATCHES = ['#00aaff', '#39ff14', '#ff006e', '#ff9f1c', '#a855f7', '#ffe600', '#ff4d6d', '#00f5ff'];

    const DEFAULTS = {
        wallpaper: 'dynamic', wpVer: 2, wpParallax: true, accent: '#00aaff', scanlines: true, blur: true, animations: true,
        bootScreen: true, loginScreen: true, sounds: true, brightness: 100, nightLight: false,
        panel: 'bottom', iconSize: 'normal', wifi: true, ssid: 'Cyber_Grid_5G', known: ['Cyber_Grid_5G', 'Guest_Zone_Free'],
        profile: 'ultra', dnd: false, layout: 'PL', welcomed: false, filesView: 'grid'
    };

    const savedSettings = store.getJSON('gamingOS_settings', {});
    let settings = Object.assign({}, DEFAULTS, savedSettings);
    if (savedSettings.wpVer !== 2) { settings.wallpaper = 'dynamic'; settings.wpVer = 2; }   // jednorazowa migracja do nowej tapety dynamicznej
    if (!WALLPAPERS.some(w => w.id === settings.wallpaper)) settings.wallpaper = DEFAULTS.wallpaper;
    if (!/^#[0-9a-f]{6}$/i.test(settings.accent)) settings.accent = DEFAULTS.accent;
    settings.brightness = clamp(Number(settings.brightness) || 100, 20, 100);
    if (!Array.isArray(settings.known)) settings.known = DEFAULTS.known.slice();

    function saveSettings() { store.setJSON('gamingOS_settings', settings); }

    function applySettings() {
        const body = document.body;
        const rgb = hexToRgb(settings.accent);
        body.style.setProperty('--os-accent', settings.accent);
        body.style.setProperty('--os-accent-rgb', rgb.join(','));
        body.classList.toggle('os-no-crt', !settings.scanlines);
        body.classList.toggle('os-no-blur', !settings.blur);
        body.classList.toggle('os-no-anim', !settings.animations);
        body.classList.toggle('os-panel-top', settings.panel === 'top');
        body.classList.toggle('os-icons-small', settings.iconSize === 'small');
        body.classList.toggle('os-icons-large', settings.iconSize === 'large');
        $('#os-dim').style.opacity = ((100 - settings.brightness) / 100 * 0.75).toFixed(3);
        $('#os-warm').style.opacity = settings.nightLight ? '0.28' : '0';
        const wall = $('#os-wall');
        if (wall.dataset.wp !== settings.wallpaper) wall.dataset.wp = settings.wallpaper;
        if (settings.wallpaper === 'matrix') Matrix.start(); else Matrix.stop();
        if (settings.wallpaper === 'dynamic') DynWall.start(); else DynWall.stop();
        const sw = $('#tray-layout');
        if (sw) sw.textContent = settings.layout;
        updateTray();
    }

    function setSetting(key, value) {
        settings[key] = value;
        saveSettings();
        applySettings();
        emit('settings', key, value);
    }

    /* ==========================================================================
       DŹWIĘK (dźwięki systemowe + pętla "bartosz" z mikserem)
       ========================================================================== */
    const SOUND_SRC = {
        startup: 'assets/sounds/system/windows-xp-startup.mp3',
        shutdown: 'assets/sounds/system/microsoft-windows-xp-shutdown-sound.mp3',
        bartosz: 'assets/sounds/system/bartosz.mp3'
    };
    const audioCache = {};
    function getAudio(name) {
        if (!(name in audioCache)) {
            try { audioCache[name] = new Audio(SOUND_SRC[name]); audioCache[name].preload = 'none'; } catch (e) { audioCache[name] = null; }
        }
        return audioCache[name];
    }
    function playSound(name) {
        if (!settings.sounds) return Promise.resolve(false);
        const a = getAudio(name);
        if (!a) return Promise.resolve(false);
        try { a.currentTime = 0; } catch (e) { /* jeszcze nie załadowany */ }
        a.volume = 0.7;
        const p = a.play();
        return p && p.then ? p.then(() => true).catch(() => false) : Promise.resolve(true);
    }

    let volume = 0;       // 0-100; start celowo od 0 (jak w oryginale)
    let muted = false;
    function applyVolume() {
        const b = getAudio('bartosz');
        if (!b) return;
        b.loop = true;
        b.volume = muted ? 0 : volume / 100;
        if (volume > 0 && !muted) { if (b.paused) { const p = b.play(); if (p && p.catch) p.catch(() => {}); } }
        else if (!b.paused) b.pause();
        updateTray();
        emit('volume');
    }
    function setVolume(n) { volume = clamp(Math.round(n), 0, 100); applyVolume(); }
    function setMuted(m) { muted = !!m; applyVolume(); }

    /* ==========================================================================
       POWIADOMIENIA
       ========================================================================== */
    const notes = [];
    let unread = 0;
    let sessionActive = false;

    function notify(opt) {
        const n = { id: Date.now() + Math.random(), title: opt.title || '', body: opt.body || '', icon: opt.icon || '🔔', time: new Date() };
        notes.unshift(n);
        if (notes.length > 30) notes.pop();
        unread++;
        updateBell();
        emit('notes');
        if (settings.dnd || !sessionActive) return;
        const t = h('div', { class: 'os-toast' },
            h('div', { class: 'ni', text: n.icon }),
            h('div', null, h('b', { text: n.title }), n.body ? h('span', { text: n.body }) : null));
        const close = () => { t.classList.add('out'); setTimeout(() => t.remove(), 260); };
        t.addEventListener('click', close);
        $('#os-toasts').append(t);
        while ($('#os-toasts').children.length > 4) $('#os-toasts').firstChild.remove();
        setTimeout(close, opt.timeout || 5200);
    }
    function updateBell() {
        const b = $('#bell-badge');
        if (!b) return;
        b.hidden = unread === 0;
        b.textContent = unread > 9 ? '9+' : String(unread);
    }

    /* ==========================================================================
       OKNA DIALOGOWE
       ========================================================================== */
    function dialog(o) {
        return new Promise(resolve => {
            const wrap = $('#os-dialog');
            const prev = document.activeElement;
            wrap.innerHTML = '';
            const input = o.input !== undefined ? h('input', { class: 'os-input', type: 'text', value: o.input, 'aria-label': o.title, autocomplete: 'off' }) : null;
            const finish = v => { wrap.hidden = true; wrap.innerHTML = ''; document.removeEventListener('keydown', onKey, true); if (prev && prev.focus) { try { prev.focus(); } catch (e) { /* */ } } resolve(v); };
            const ok = h('button', { class: 'os-btn primary' + (o.danger ? ' danger' : ''), type: 'button', text: o.ok || 'OK', onclick: () => finish(input ? input.value : true) });
            const cancel = o.alert ? null : h('button', { class: 'os-btn', type: 'button', text: 'Anuluj', onclick: () => finish(input ? null : false) });
            const box = h('div', { class: 'os-dlg', role: 'dialog', 'aria-modal': 'true' },
                h('h4', { text: o.title || '' }), o.message ? h('p', { text: o.message }) : null, input,
                h('div', { class: 'os-dlg-actions' }, cancel, ok));
            const onKey = e => {
                if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(o.alert ? true : (input ? null : false)); }
                else if (e.key === 'Enter' && (!input || document.activeElement === input)) { e.preventDefault(); e.stopPropagation(); finish(input ? input.value : true); }
            };
            document.addEventListener('keydown', onKey, true);
            wrap.addEventListener('pointerdown', function bd(e) { if (e.target === wrap) { wrap.removeEventListener('pointerdown', bd); finish(o.alert ? true : (input ? null : false)); } });
            wrap.append(box);
            wrap.hidden = false;
            setTimeout(() => { if (input) { input.focus(); input.select(); } else ok.focus(); }, 30);
        });
    }
    const osPrompt = (title, message, value) => dialog({ title, message, input: value === undefined ? '' : value });
    const osConfirm = (title, message, okLabel, danger) => dialog({ title, message, ok: okLabel, danger });
    const osAlert = (title, message) => dialog({ title, message, alert: true });

    /* ==========================================================================
       MENU KONTEKSTOWE
       ========================================================================== */
    function hideCtx() { const c = $('#os-ctx'); c.hidden = true; c.innerHTML = ''; }
    function showCtx(x, y, items) {
        const c = $('#os-ctx');
        c.innerHTML = '';
        items.forEach(it => {
            if (!it) { c.append(h('hr')); return; }
            c.append(h('button', {
                type: 'button', class: it.danger ? 'danger' : '', disabled: it.disabled,
                onclick: () => { hideCtx(); if (it.action) setTimeout(it.action, 0); }
            }, h('span', { class: 'ci', text: it.icon || '' }), h('span', { text: it.label })));
        });
        c.hidden = false;
        c.style.left = '0px'; c.style.top = '0px';
        const r = c.getBoundingClientRect();
        c.style.left = clamp(x, 4, window.innerWidth - r.width - 4) + 'px';
        c.style.top = clamp(y, 4, window.innerHeight - r.height - 4) + 'px';
    }

    /* ==========================================================================
       TAPETA MATRIX
       ========================================================================== */
    const Matrix = (function () {
        let raf = 0, last = 0, drops = [], cols = 0, fontSize = 16;
        const canvas = () => $('#os-matrix');
        function size() {
            const c = canvas();
            const r = c.parentElement.getBoundingClientRect();
            c.width = Math.max(100, Math.floor(r.width));
            c.height = Math.max(100, Math.floor(r.height));
            cols = Math.ceil(c.width / fontSize);
            drops = Array.from({ length: cols }, () => Math.random() * -40);
        }
        function frame(ts) {
            raf = requestAnimationFrame(frame);
            if (ts - last < 55 || document.hidden) return;
            last = ts;
            const c = canvas(), g = c.getContext('2d');
            g.fillStyle = 'rgba(0, 0, 0, 0.12)';
            g.fillRect(0, 0, c.width, c.height);
            g.font = fontSize + 'px monospace';
            for (let i = 0; i < cols; i++) {
                const ch = String.fromCharCode(0x30A0 + Math.floor(Math.random() * 96));
                g.fillStyle = Math.random() > 0.96 ? '#d8ffd8' : '#1fdc4b';
                g.fillText(ch, i * fontSize, drops[i] * fontSize);
                if (drops[i] * fontSize > c.height && Math.random() > 0.975) drops[i] = 0;
                drops[i] += 1;
            }
        }
        return {
            start() { if (raf) return; size(); window.addEventListener('resize', size); raf = requestAnimationFrame(frame); },
            stop() { if (!raf) return; cancelAnimationFrame(raf); raf = 0; window.removeEventListener('resize', size); }
        };
    })();

    /* ==========================================================================
       TAPETA DYNAMICZNA (pora dnia + kolor akcentu + paralaksa za kursorem)
       ========================================================================== */
    const DynWall = (function () {
        // [godzina, góra nieba, dół nieba, widoczność gwiazd]
        const KEYS = [
            [0, '#02030a', '#0a1030', 1], [5, '#080d26', '#241e4a', 0.9], [6.5, '#142a58', '#9a5a3c', 0.4], [8, '#0e2c5e', '#245f9a', 0],
            [12, '#0b2a5c', '#1f5c9e', 0], [16.5, '#12285a', '#a0583a', 0], [18.5, '#1a1240', '#7c3560', 0.4], [20.5, '#08092a', '#1a1f4d', 0.9], [24, '#02030a', '#0a1030', 1]
        ];
        let timer = 0, raf = 0, active = false, tx = 0, ty = 0, cx = 0, cy = 0;
        const wall = () => $('#os-wall');
        const mix = (a, b, t) => { const A = hexToRgb(a), B = hexToRgb(b); return 'rgb(' + A.map((v, i) => Math.round(v + (B[i] - v) * t)).join(',') + ')'; };

        function update(forceHour) {
            const d = new Date();
            const hr = typeof forceHour === 'number' ? forceHour : d.getHours() + d.getMinutes() / 60;
            let i = 0;
            while (i < KEYS.length - 2 && hr >= KEYS[i + 1][0]) i++;
            const a = KEYS[i], b = KEYS[i + 1];
            const t = clamp((hr - a[0]) / (b[0] - a[0]), 0, 1);
            const w = wall();
            w.style.setProperty('--wp-top', mix(a[1], b[1], t));
            w.style.setProperty('--wp-bottom', mix(a[2], b[2], t));
            w.style.setProperty('--wp-stars', (a[3] + (b[3] - a[3]) * t).toFixed(2));
            const day = hr >= 6 && hr < 18;
            const p = day ? (hr - 6) / 12 : ((hr - 18 + 24) % 24) / 12;
            w.style.setProperty('--cx', (8 + 84 * p).toFixed(1) + '%');
            w.style.setProperty('--cy', (24 + 44 * Math.sin(Math.PI * p)).toFixed(1) + '%');
            const body = $('.os-wall-d', w);
            if (body) body.dataset.body = day ? 'sun' : 'moon';
        }
        function onMove(e) {
            if (!settings.wpParallax || isMobile()) return;
            tx = (0.5 - e.clientX / window.innerWidth) * 28;
            ty = (0.5 - e.clientY / window.innerHeight) * 18;
            if (!raf) raf = requestAnimationFrame(step);
        }
        function step() {
            raf = 0;
            cx += (tx - cx) * 0.12; cy += (ty - cy) * 0.12;
            const w = wall();
            w.style.setProperty('--px', cx.toFixed(2) + 'px');
            w.style.setProperty('--py', cy.toFixed(2) + 'px');
            if (Math.abs(tx - cx) > 0.05 || Math.abs(ty - cy) > 0.05) raf = requestAnimationFrame(step);
        }
        return {
            start() {
                if (active) { update(); return; }
                active = true;
                update();
                timer = setInterval(update, 60000);
                window.addEventListener('pointermove', onMove, { passive: true });
            },
            stop() {
                if (!active) return;
                active = false;
                clearInterval(timer);
                window.removeEventListener('pointermove', onMove);
                if (raf) cancelAnimationFrame(raf);
                raf = 0; tx = ty = cx = cy = 0;
                const w = wall(); w.style.removeProperty('--px'); w.style.removeProperty('--py');
            },
            update
        };
    })();

    /* ==========================================================================
       SIEĆ I ZASILANIE
       ========================================================================== */
    const NETS = [
        { ssid: 'Cyber_Grid_5G', sec: true, sig: 4, pass: 'cyber2026', ip: '192.168.1.42' },
        { ssid: 'Matrix_Mainframe', sec: true, sig: 3, pass: 'matrix', ip: '10.7.7.21' },
        { ssid: 'Guest_Zone_Free', sec: false, sig: 2, pass: '', ip: '172.16.0.15' }
    ];
    function netState() {
        const n = NETS.find(x => x.ssid === settings.ssid);
        return { connected: !!settings.wifi && !!n, ssid: n ? n.ssid : null, ip: n ? n.ip : '-' };
    }
    async function connectNet(net) {
        if (!settings.wifi) return;
        if (net.sec && !settings.known.includes(net.ssid)) {
            const pw = await osPrompt('Sieć ' + net.ssid, 'Ta sieć jest zabezpieczona. Podaj hasło:', '');
            if (pw === null) return;
            if (pw !== net.pass) { notify({ icon: '⚠️', title: 'Nie można połączyć', body: 'Nieprawidłowe hasło do ' + net.ssid + '.' }); return; }
            settings.known = settings.known.concat(net.ssid);
        }
        setSetting('ssid', net.ssid);
        notify({ icon: '📶', title: 'Połączono z siecią', body: net.ssid + ' (' + net.ip + ')' });
        emit('net');
    }
    function setWifi(on) {
        setSetting('wifi', on);
        notify({ icon: on ? '📶' : '✈️', title: on ? 'Wi-Fi włączone' : 'Wi-Fi wyłączone', body: on ? 'Łączenie z ' + settings.ssid + '…' : 'Brak połączenia z siecią.' });
        emit('net');
    }

    const battery = { level: 98, charging: false, real: false };
    if (navigator.getBattery) {
        navigator.getBattery().then(b => {
            const upd = () => { battery.level = Math.round(b.level * 100); battery.charging = b.charging; battery.real = true; updateTray(); emit('battery'); };
            upd();
            b.addEventListener('levelchange', upd);
            b.addEventListener('chargingchange', upd);
        }).catch(() => {});
    }

    function updateTray() {
        const net = $('#tray-net'), vol = $('#tray-vol'), bat = $('#tray-bat');
        if (net) net.textContent = !settings.wifi ? '✈️' : (netState().connected ? '📶' : '⚠️');
        if (vol) vol.textContent = (muted || volume === 0) ? '🔇' : volume < 34 ? '🔈' : volume < 67 ? '🔉' : '🔊';
        if (bat) bat.innerHTML = (battery.charging ? '🔌' : '🔋') + '<span class="pct">' + battery.level + '%</span>';
    }

    /* ==========================================================================
       SYMULOWANE METRYKI I PROCESY (Monitor systemu, top, ps)
       ========================================================================== */
    const bootTime = Date.now();
    FS.bootTime = bootTime;
    const HIST = 60;
    const metrics = { cpu: 6, gpu: 9, mem: 3300, down: 0, up: 0, hist: { cpu: [], mem: [], down: [], up: [], gpu: [] } };
    const MEM_TOTAL = 16384;

    const SYS_PROCS = [
        { pid: 1, user: 'root', name: 'systemd', cmd: '/sbin/init', cpu: 0.1, mem: 0.4 },
        { pid: 2, user: 'root', name: 'kthreadd', cmd: '[kthreadd]', cpu: 0, mem: 0 },
        { pid: 412, user: 'root', name: 'systemd-journald', cmd: '/lib/systemd/systemd-journald', cpu: 0.1, mem: 0.6 },
        { pid: 612, user: 'root', name: 'NetworkManager', cmd: '/usr/sbin/NetworkManager --no-daemon', cpu: 0.2, mem: 0.8 },
        { pid: 845, user: 'root', name: 'gamingos-dm', cmd: '/usr/bin/gamingos-dm', cpu: 0.3, mem: 1.1 },
        { pid: 901, user: 'root', name: 'Xorg', cmd: '/usr/lib/xorg/Xorg :0 -seat seat0', cpu: 1.6, mem: 2.4 },
        { pid: 1022, user: 'player_one', name: 'pulseaudio', cmd: '/usr/bin/pulseaudio --daemonize=no', cpu: 0.2, mem: 0.7 },
        { pid: 1200, user: 'player_one', name: 'endix-wm', cmd: '/usr/bin/endix-wm --replace', cpu: 0.9, mem: 1.9 },
        { pid: 1210, user: 'player_one', name: 'endix-panel', cmd: '/usr/bin/endix-panel', cpu: 0.4, mem: 1.2 }
    ];
    const WIN_PROC = {
        'win-files': 'endix-files', 'win-notepad': 'endix-notepad', 'win-term': 'endix-term', 'win-browser': 'endix-browser',
        'win-settings': 'endix-settings', 'win-monitor': 'endix-monitor', 'win-calc': 'endix-calc', 'win-about': 'endix-about', 'win-music': 'endix-music', 'win-video': 'endix-video', 'win-photos': 'endix-photos', 'win-virus': 'trojan.endix'
    };
    const winPid = {};
    let nextPid = 2100;
    const procJitter = {};
    function pidFor(id) { if (!winPid[id]) winPid[id] = nextPid++; return winPid[id]; }

    function procs() {
        const list = SYS_PROCS.map(p => Object.assign({}, p, { cpu: Math.max(0, p.cpu + (Math.random() - 0.5) * p.cpu * 0.6) }));
        WM.openIds().forEach(id => {
            const base = id === 'win-browser' ? 4.5 : id === 'win-monitor' ? 2.2 : id === 'win-virus' ? 12 : 1.2;
            procJitter[id] = clamp((procJitter[id] || base) + (Math.random() - 0.5) * base * 0.4, base * 0.4, base * 1.8);
            list.push({ pid: pidFor(id), user: 'player_one', name: WIN_PROC[id] || id, cmd: '/usr/bin/' + (WIN_PROC[id] || id), cpu: procJitter[id], mem: id === 'win-browser' ? 6.2 : 1.5 + (pidFor(id) % 5) * 0.4, win: id });
        });
        return list;
    }

    function tickMetrics() {
        const open = WM.openIds().length;
        const prof = { saver: 0.7, balanced: 1, ultra: 1.25 }[settings.profile] || 1;
        const target = (4 + open * 3.2 + (WM.isOpen('win-browser') ? 5 : 0)) * prof;
        metrics.cpu = clamp(metrics.cpu + (target - metrics.cpu) * 0.35 + (Math.random() - 0.5) * 5, 1, 99);
        metrics.gpu = clamp(metrics.gpu + ((6 + open * 2) - metrics.gpu) * 0.3 + (Math.random() - 0.5) * 4, 1, 99);
        const memTarget = 3200 + open * 210 + (WM.isOpen('win-browser') ? 380 : 0);
        metrics.mem = clamp(metrics.mem + (memTarget - metrics.mem) * 0.2 + (Math.random() - 0.5) * 30, 2500, MEM_TOTAL - 800);
        const online = netState().connected;
        metrics.down = online ? Math.max(0, (WM.isOpen('win-browser') ? 340 : 12) + (Math.random() - 0.4) * 80) : 0;
        metrics.up = online ? Math.max(0, 6 + Math.random() * 18) : 0;
        const push = (k, v) => { const a = metrics.hist[k]; a.push(v); if (a.length > HIST) a.shift(); };
        push('cpu', metrics.cpu); push('gpu', metrics.gpu); push('mem', metrics.mem / MEM_TOTAL * 100); push('down', metrics.down); push('up', metrics.up);
        emit('metrics');
    }

    function sysStats() {
        const net = netState();
        return {
            cpu: metrics.cpu, memUsed: metrics.mem, memTotal: MEM_TOTAL, uptime: (Date.now() - bootTime) / 1000,
            cores: navigator.hardwareConcurrency || 8, width: window.innerWidth, height: window.innerHeight,
            net: { connected: net.connected, ssid: net.ssid, ip: net.ip }
        };
    }

    /* ==========================================================================
       MENEDŻER OKIEN
       ========================================================================== */
    const WM = (function () {
        const wins = {};
        const hooks = {};
        let zTop = 100;
        let activeId = null;
        let cascade = 0;
        let order = 0;
        let hiddenByDesk = null;

        const arena = () => $('#os-windows').getBoundingClientRect();
        const ICON_FALLBACK = '🗔';

        function decorate(el) {
            const id = el.id;
            const w = { el, id, state: 'closed', max: false, prev: null, snap: null, geom: null, order: 0, title: el.dataset.title || id, icon: el.dataset.icon || ICON_FALLBACK };
            wins[id] = w;
            const btn = (cls, label, txt, fn) => h('button', { type: 'button', class: 'os-wc ' + cls, 'aria-label': label, title: label, text: txt, onclick: e => { e.stopPropagation(); fn(); } });
            const head = h('div', { class: 'window-header os-win-head' },
                h('span', { class: 'os-win-ico', text: w.icon }),
                h('span', { class: 'window-title', text: w.title }),
                h('span', { class: 'os-win-ctrls' },
                    btn('os-wc-min', 'Minimalizuj', '–', () => minimize(id)),
                    btn('os-wc-max', 'Maksymalizuj', '▢', () => toggleMax(id)),
                    btn('os-wc-close', 'Zamknij', '✕', () => close(id))));
            el.prepend(head);
            ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'].forEach(d => el.append(h('div', { class: 'os-rz', 'data-dir': d, onpointerdown: e => startResize(e, id, d) })));
            el.addEventListener('pointerdown', () => { if (wins[id].state === 'open' && activeId !== id) focus(id); }, true);
            head.addEventListener('pointerdown', e => startDrag(e, id));
            head.addEventListener('dblclick', e => { if (!e.target.closest('.os-win-ctrls') && !isMobile()) toggleMax(id); });
            el.addEventListener('keydown', e => { if (e.key === 'Escape' && e.target.closest('input, textarea')) return; });
        }

        function init() { $$('.sys-window').forEach(decorate); }

        function placeNew(w) {
            const ar = arena();
            const el = w.el;
            const minW = Number(el.dataset.minW) || 280, minH = Number(el.dataset.minH) || 180;
            let width, height, left, top;
            if (w.geom) {
                width = clamp(w.geom.w, minW, ar.width); height = clamp(w.geom.h, minH, ar.height);
                left = clamp(w.geom.l, 0, Math.max(0, ar.width - width)); top = clamp(w.geom.t, 0, Math.max(0, ar.height - height));
            } else {
                width = clamp(Number(el.dataset.w) || 520, minW, Math.max(minW, ar.width - 16));
                height = clamp(Number(el.dataset.h) || 380, minH, Math.max(minH, ar.height - 16));
                const k = cascade++ % 6;
                left = clamp((ar.width - width) / 2 + k * 26 - 50, 0, Math.max(0, ar.width - width));
                top = clamp((ar.height - height) / 2 + k * 22 - 40, 0, Math.max(0, ar.height - height));
            }
            el.style.width = width + 'px'; el.style.height = height + 'px'; el.style.left = left + 'px'; el.style.top = top + 'px';
        }

        function open(id, opts) {
            const w = wins[id];
            if (!w) return false;
            opts = opts || {};
            const hk = hooks[id] || {};
            if (hk.beforeOpen) hk.beforeOpen(opts);
            const wasClosed = w.state === 'closed';
            if (wasClosed) {
                placeNew(w);
                w.order = ++order;
                if (w.max) w.el.classList.add('os-max');
                w.el.classList.remove('os-opening'); void w.el.offsetWidth; w.el.classList.add('os-opening');
            }
            w.state = 'open';
            w.el.style.display = 'flex';
            focus(id);
            if (hk.opened) hk.opened(opts, wasClosed);
            emit('wm');
            return true;
        }

        function remember(w) {
            if (!w.max && !w.snap) w.geom = { l: w.el.offsetLeft, t: w.el.offsetTop, w: w.el.offsetWidth, h: w.el.offsetHeight };
            else if (w.prev) w.geom = Object.assign({}, w.prev);
        }

        function close(id) {
            const w = wins[id];
            if (!w || w.state === 'closed') return;
            remember(w);
            w.state = 'closed';
            w.el.style.display = 'none';
            w.el.classList.remove('os-active');
            if (hooks[id] && hooks[id].closed) hooks[id].closed();
            if (activeId === id) { activeId = null; focusTopmost(); }
            renderTasks();
            emit('wm');
        }

        function minimize(id) {
            const w = wins[id];
            if (!w || w.state !== 'open') return;
            w.state = 'min';
            w.el.style.display = 'none';
            w.el.classList.remove('os-active');
            if (activeId === id) { activeId = null; focusTopmost(); }
            renderTasks();
            emit('wm');
        }

        function focus(id) {
            const w = wins[id];
            if (!w || w.state === 'closed') return;
            if (w.state === 'min') { w.state = 'open'; w.el.style.display = 'flex'; }
            if (zTop > 8000) {
                Object.values(wins).sort((a, b) => (a.el.style.zIndex | 0) - (b.el.style.zIndex | 0)).forEach((x, i) => { x.el.style.zIndex = 100 + i; });
                zTop = 100 + Object.keys(wins).length;
            }
            w.el.style.zIndex = ++zTop;
            Object.values(wins).forEach(x => x.el.classList.toggle('os-active', x === w));
            activeId = id;
            renderTasks();
        }

        function focusTopmost() {
            const cand = Object.values(wins).filter(x => x.state === 'open').sort((a, b) => (b.el.style.zIndex | 0) - (a.el.style.zIndex | 0))[0];
            if (cand) focus(cand.id); else renderTasks();
        }

        function saveGeom(w) { if (!w.max && !w.snap) w.prev = { l: w.el.offsetLeft, t: w.el.offsetTop, w: w.el.offsetWidth, h: w.el.offsetHeight }; }
        function applyGeom(w, g) { const s = w.el.style; s.left = g.l + 'px'; s.top = g.t + 'px'; s.width = g.w + 'px'; s.height = g.h + 'px'; }

        function toggleMax(id) {
            const w = wins[id];
            if (!w || w.state === 'closed') return;
            if (w.max) {
                w.el.classList.remove('os-max');
                if (w.prev) applyGeom(w, w.prev);
                w.max = false;
            } else {
                saveGeom(w);
                w.el.classList.add('os-max');
                w.max = true;
                w.snap = null;
            }
            const mb = $('.os-wc-max', w.el);
            if (mb) mb.textContent = w.max ? '❐' : '▢';
            focus(id);
        }

        function snap(id, mode) {
            const w = wins[id];
            if (!w) return;
            if (mode === 'max') { if (!w.max) toggleMax(id); return; }
            const ar = arena();
            saveGeom(w);
            w.el.classList.remove('os-max');
            w.max = false;
            const half = Math.floor(ar.width / 2);
            applyGeom(w, mode === 'left' ? { l: 0, t: 0, w: half, h: ar.height } : { l: half, t: 0, w: ar.width - half, h: ar.height });
            w.snap = mode;
        }

        function showSnap(mode, ar) {
            const el = $('#os-snap');
            if (!mode) { el.classList.remove('on'); return; }
            const half = ar.width / 2;
            const r = mode === 'max' ? { l: 6, t: 6, w: ar.width - 12, h: ar.height - 12 } : mode === 'left' ? { l: 6, t: 6, w: half - 9, h: ar.height - 12 } : { l: half + 3, t: 6, w: half - 9, h: ar.height - 12 };
            el.style.left = r.l + 'px'; el.style.top = r.t + 'px'; el.style.width = r.w + 'px'; el.style.height = r.h + 'px';
            el.classList.add('on');
        }

        function startDrag(e, id) {
            if (isMobile() || e.button !== 0 || e.target.closest('.os-win-ctrls')) return;
            const w = wins[id];
            if (!w) return;
            const el = w.el;
            focus(id);
            const ar = arena();
            const down = { x: e.clientX, y: e.clientY };
            let moved = false, startX = down.x, startY = down.y, origL = 0, origT = 0, pending = null;

            const onMove = ev => {
                if (!moved) {
                    if (Math.hypot(ev.clientX - down.x, ev.clientY - down.y) < 4) return;
                    moved = true;
                    const restored = !!(w.max || w.snap);
                    if (restored) {
                        const rect = el.getBoundingClientRect();
                        const rel = clamp((down.x - rect.left) / Math.max(1, rect.width), 0.1, 0.9);
                        const g = w.prev || { l: 40, t: 40, w: Math.min(640, ar.width - 80), h: Math.min(440, ar.height - 80) };
                        el.classList.remove('os-max');
                        w.max = false; w.snap = null;
                        const mb = $('.os-wc-max', el); if (mb) mb.textContent = '▢';
                        applyGeom(w, { l: clamp(down.x - ar.left - g.w * rel, 0, Math.max(0, ar.width - g.w)), t: 0, w: g.w, h: g.h });
                    }
                    origL = el.offsetLeft; origT = el.offsetTop;
                    if (restored) { startX = ev.clientX; startY = ev.clientY; } else { startX = down.x; startY = down.y; }
                    document.body.classList.add('os-dragging');
                }
                const nl = clamp(origL + ev.clientX - startX, -el.offsetWidth + 90, ar.width - 90);
                const nt = clamp(origT + ev.clientY - startY, 0, ar.height - 38);
                el.style.left = nl + 'px'; el.style.top = nt + 'px';
                const px = ev.clientX - ar.left, py = ev.clientY - ar.top;
                pending = py <= 4 ? 'max' : px <= 4 ? 'left' : px >= ar.width - 5 ? 'right' : null;
                showSnap(pending, ar);
            };
            const onUp = () => {
                window.removeEventListener('pointermove', onMove);
                window.removeEventListener('pointerup', onUp);
                window.removeEventListener('pointercancel', onUp);
                document.body.classList.remove('os-dragging');
                showSnap(null, ar);
                if (moved && pending) snap(id, pending);
            };
            window.addEventListener('pointermove', onMove);
            window.addEventListener('pointerup', onUp);
            window.addEventListener('pointercancel', onUp);
        }

        function startResize(e, id, dir) {
            if (isMobile() || e.button !== 0) return;
            e.preventDefault(); e.stopPropagation();
            const w = wins[id];
            if (!w) return;
            const el = w.el;
            focus(id);
            const ar = arena();
            const s = { x: e.clientX, y: e.clientY, l: el.offsetLeft, t: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight };
            const minW = Number(el.dataset.minW) || 280, minH = Number(el.dataset.minH) || 180;
            document.body.classList.add('os-dragging');
            const onMove = ev => {
                const dx = ev.clientX - s.x, dy = ev.clientY - s.y;
                let l = s.l, t = s.t, wd = s.w, ht = s.h;
                if (dir.includes('e')) wd = Math.max(minW, s.w + dx);
                if (dir.includes('s')) ht = Math.max(minH, s.h + dy);
                if (dir.includes('w')) { wd = Math.max(minW, s.w - dx); l = s.l + s.w - wd; }
                if (dir.includes('n')) { ht = Math.max(minH, s.h - dy); t = s.t + s.h - ht; }
                if (l < 0) { wd += l; l = 0; }
                if (t < 0) { ht += t; t = 0; }
                wd = Math.min(wd, ar.width - l); ht = Math.min(ht, ar.height - t);
                applyGeom(w, { l, t, w: wd, h: ht });
                w.snap = null;
            };
            const onUp = () => {
                window.removeEventListener('pointermove', onMove);
                window.removeEventListener('pointerup', onUp);
                document.body.classList.remove('os-dragging');
            };
            window.addEventListener('pointermove', onMove);
            window.addEventListener('pointerup', onUp);
        }

        function fit() {
            const ar = arena();
            Object.values(wins).forEach(w => {
                if (w.state === 'closed' || w.max || isMobile()) return;
                const el = w.el;
                const wd = Math.min(el.offsetWidth, ar.width), ht = Math.min(el.offsetHeight, ar.height);
                el.style.width = wd + 'px'; el.style.height = ht + 'px';
                el.style.left = clamp(el.offsetLeft, 0, Math.max(0, ar.width - wd)) + 'px';
                el.style.top = clamp(el.offsetTop, 0, Math.max(0, ar.height - ht)) + 'px';
            });
        }

        function showDesktop() {
            const openNow = Object.values(wins).filter(w => w.state === 'open');
            if (openNow.length) {
                hiddenByDesk = openNow.map(w => w.id);
                openNow.forEach(w => minimize(w.id));
            } else if (hiddenByDesk) {
                hiddenByDesk.forEach(id => { if (wins[id] && wins[id].state === 'min') focus(id); });
                hiddenByDesk = null;
            }
        }

        function closeAll() { Object.keys(wins).forEach(close); }

        function renderTasks() {
            const box = $('#os-tasks');
            if (!box) return;
            box.innerHTML = '';
            Object.values(wins).filter(w => w.state !== 'closed').sort((a, b) => a.order - b.order).forEach(w => {
                const t = h('button', {
                    type: 'button', role: 'tab', title: w.title,
                    class: 'os-task' + (w.id === activeId && w.state === 'open' ? ' active' : '') + (w.state === 'min' ? ' min' : '') + (w.id === 'win-virus' ? ' alert' : ''),
                    onclick: () => { if (w.state === 'min') focus(w.id); else if (w.id === activeId) minimize(w.id); else focus(w.id); },
                    onauxclick: e => { if (e.button === 1) close(w.id); },
                    oncontextmenu: e => {
                        e.preventDefault();
                        showCtx(e.clientX, e.clientY - 120, [
                            { icon: '↗', label: w.state === 'min' ? 'Przywróć' : 'Minimalizuj', action: () => (w.state === 'min' ? focus(w.id) : minimize(w.id)) },
                            { icon: w.max ? '❐' : '▢', label: w.max ? 'Przywróć rozmiar' : 'Maksymalizuj', action: () => { focus(w.id); toggleMax(w.id); } },
                            null,
                            { icon: '✕', label: 'Zamknij', danger: true, action: () => close(w.id) }
                        ]);
                    }
                }, h('span', { text: w.icon }), h('span', { class: 't', text: w.title }));
                box.append(t);
            });
        }

        function setTitle(id, title) {
            const w = wins[id];
            if (!w) return;
            w.title = title;
            const t = $('.window-title', w.el);
            if (t) t.textContent = title;
            renderTasks();
        }

        return {
            init, open, close, minimize, focus, toggleMax, snap, fit, showDesktop, closeAll, setTitle, renderTasks,
            hook: (id, hk) => { hooks[id] = hk; },
            isOpen: id => !!wins[id] && wins[id].state !== 'closed',
            isActive: id => activeId === id && wins[id] && wins[id].state === 'open',
            activeId: () => activeId,
            openIds: () => Object.values(wins).filter(w => w.state !== 'closed').map(w => w.id),
            el: id => wins[id] && wins[id].el,
            exists: id => !!wins[id]
        };
    })();

    /* ==========================================================================
       APLIKACJE (lista) I URUCHAMIANIE
       ========================================================================== */
    const APPS = [
        { id: 'files', win: 'win-files', name: 'Pliki', icon: '📂', cat: 'System', desc: 'Menedżer plików', pin: true },
        { id: 'browser', win: 'win-browser', name: 'Przeglądarka', icon: '🌐', cat: 'Internet', desc: 'Cyber Netscape Browser', pin: true },
        { id: 'term', win: 'win-term', name: 'Konsola', icon: '💻', cat: 'Narzędzia', desc: 'Terminal systemowy (bash)', pin: true },
        { id: 'notepad', win: 'win-notepad', name: 'Notatnik', icon: '📝', cat: 'Narzędzia', desc: 'Edytor tekstu', pin: true },
        { id: 'calc', win: 'win-calc', name: 'Kalkulator', icon: '🧮', cat: 'Narzędzia', desc: 'Proste obliczenia' },
        { id: 'monitor', win: 'win-monitor', name: 'Monitor systemu', icon: '📊', cat: 'System', desc: 'Procesy i zasoby' },
        { id: 'settings', win: 'win-settings', name: 'Ustawienia', icon: '⚙️', cat: 'System', desc: 'Wygląd, dźwięk, sieć, zasilanie', pin: true },
        { id: 'about', win: 'win-about', name: 'O systemie', icon: 'ℹ️', cat: 'System', desc: 'Informacje o GamingOS' },
        { id: 'music', win: 'win-music', name: 'Odtwarzacz muzyki', icon: '🎵', cat: 'Multimedia', desc: 'MP3 i inne pliki audio, z komputera lub z systemu' },
        { id: 'video', win: 'win-video', name: 'Odtwarzacz wideo', icon: '🎬', cat: 'Multimedia', desc: 'MP4, WebM i inne filmy' },
        { id: 'photos', win: 'win-photos', name: 'Zdjęcia', icon: '🖼️', cat: 'Multimedia', desc: 'Przeglądarka zdjęć i obrazów' },
        { id: 'tetris', href: 'tetris.html', name: 'Tetris', icon: '🧱', img: 'assets/images/game/game1-icon.png', cat: 'Gry', desc: 'Klasyczna gra logiczna' },
        { id: 'battleship', href: 'battleship.html', name: 'Statki', icon: '🚢', img: 'assets/images/game/game2-icon.png', cat: 'Gry', desc: 'Gra w statki' },
        { id: 'dino', href: 'dino.html', name: 'Dino', icon: '🦖', img: 'assets/images/game/game3-icon.png', cat: 'Gry', desc: 'Zręcznościowy biegacz' },
        { id: 'shooter', href: 'shooter.html', name: 'Shooter', icon: '🔫', img: 'assets/images/game/game4-icon.png', cat: 'Gry', desc: 'Strzelanka retro' },
        { id: 'chess', href: 'chess.html', name: 'Szachy', icon: '♟️', img: 'assets/images/game/game5-icon.png', cat: 'Gry', desc: 'Klasyczne szachy' },
        { id: 'checkers', href: 'checkers.html', name: 'Warcaby', icon: '⚫', img: 'assets/images/game/game6-icon.png', cat: 'Gry', desc: 'Klasyczne warcaby' }
    ];

    function iconNode(app) {
        if (app.img) {
            const img = h('img', { src: app.img, alt: '', loading: 'lazy' });
            img.addEventListener('error', () => { img.replaceWith(document.createTextNode(app.icon)); });
            return img;
        }
        return document.createTextNode(app.icon);
    }

    function openApp(id, arg) {
        const app = APPS.find(a => a.id === id);
        if (!app) return false;
        closePops();
        if (app.href) { window.location.href = app.href; return true; }
        return WM.open(app.win, { arg });
    }

    function openFileInNotepad(path) {
        closePops();
        WM.open('win-notepad', { file: path });
    }

    // Otwiera plik w odpowiedniej aplikacji: muzyka/wideo/zdjęcia w odtwarzaczach, reszta w Notatniku
    function openFileSmart(path) {
        if (MediaApps.kindOf(path) && FS.isFile(path)) { closePops(); MediaApps.open(path); }
        else openFileInNotepad(path);
    }

    /* ==========================================================================
       OKIENKA PANELU: menu aplikacji, sieć, głośność, zasilanie, kalendarz
       ========================================================================== */
    const POP = { start: '#os-start', net: '#pop-net', vol: '#pop-vol', bat: '#pop-bat', cal: '#pop-cal' };
    const POP_BTN = { start: '#os-start-btn', net: '#tray-net', vol: '#tray-vol', bat: '#tray-bat', cal: '#tray-clock' };
    let currentPop = null;
    let calOffset = 0;

    function closePops() {
        Object.keys(POP).forEach(k => { const el = $(POP[k]); if (el) el.hidden = true; const b = $(POP_BTN[k]); if (b) b.classList.remove('on'); });
        const sb = $('#os-start-btn'); if (sb) sb.setAttribute('aria-expanded', 'false');
        currentPop = null;
    }
    function openPop(name) {
        closePops();
        hideCtx();
        const builders = { start: buildStart, net: buildNet, vol: buildVol, bat: buildBat, cal: buildCal };
        if (builders[name]) builders[name]();
        $(POP[name]).hidden = false;
        $(POP_BTN[name]).classList.add('on');
        currentPop = name;
        if (name === 'start') { $('#os-start-btn').setAttribute('aria-expanded', 'true'); const s = $('#os-search'); s.value = ''; renderStart(''); if (!isMobile()) s.focus(); }
        if (name === 'cal') { unread = 0; updateBell(); }
    }
    function togglePop(name) { if (currentPop === name) closePops(); else openPop(name); }
    function buildStart() { /* zawartość buduje renderStart */ }

    let startSel = 0;
    function launchApp(app) { closePops(); openApp(app.id); }
    function renderStart(filter) {
        const body = $('#os-start-body');
        body.innerHTML = '';
        filter = (filter || '').trim().toLowerCase();
        const row = app => {
            const b = h('button', { type: 'button', class: 'os-app-row', onclick: () => launchApp(app) },
                h('span', { class: 'ri' }, iconNode(app)), h('span', { class: 'rt' }, app.name, h('small', { text: app.desc || '' })));
            return b;
        };
        if (filter) {
            const res = APPS.filter(a => a.name.toLowerCase().includes(filter) || (a.desc || '').toLowerCase().includes(filter) || a.id.includes(filter));
            if (!res.length) body.append(h('div', { class: 'note-empty', text: 'Brak aplikacji pasujących do „' + filter + '”.' }));
            res.forEach(a => body.append(row(a)));
            startSel = 0;
            const first = $('.os-app-row', body); if (first) first.classList.add('sel');
            return;
        }
        body.append(h('h5', { text: 'Przypięte' }));
        const grid = h('div', { class: 'os-pin-grid' });
        APPS.filter(a => a.pin).forEach(a => grid.append(h('button', { type: 'button', class: 'os-tile', onclick: () => launchApp(a) }, h('span', { class: 'ti' }, iconNode(a)), h('span', { class: 'tn', text: a.name }))));
        body.append(grid);
        ['Gry', 'Multimedia', 'Internet', 'Narzędzia', 'System'].forEach(cat => {
            body.append(h('h5', { text: cat }));
            APPS.filter(a => a.cat === cat).forEach(a => body.append(row(a)));
        });
    }

    const sigBars = n => '▂▄▆█'.slice(0, n) || '▂';
    const switchEl = (checked, onChange) => {
        const input = h('input', { type: 'checkbox', checked: checked });
        input.addEventListener('change', () => onChange(input.checked));
        return h('label', { class: 'os-switch' }, input, h('i'));
    };

    function netList(container) {
        const st = netState();
        container.innerHTML = '';
        NETS.forEach(n => {
            const isCur = st.connected && st.ssid === n.ssid;
            container.append(h('button', { type: 'button', class: 'st-net' + (isCur ? ' on' : ''), disabled: !settings.wifi, onclick: () => { if (!isCur) connectNet(n); } },
                h('span', { text: n.sec ? '🔒' : '🔓' }),
                h('span', { style: 'flex:1' }, n.ssid, h('small', { style: 'display:block;color:var(--os-muted)', text: isCur ? '● Połączono · ' + n.ip : (n.sec && !settings.known.includes(n.ssid) ? 'Zabezpieczona' : 'Zapisana sieć') })),
                h('span', { text: sigBars(n.sig), style: 'color:var(--os-accent)' })));
        });
    }

    function buildNet() {
        const pop = $('#pop-net');
        pop.innerHTML = '';
        pop.append(h('h4', null, h('span', { text: '📶 Sieć' }), switchEl(settings.wifi, v => { setWifi(v); buildNet(); })));
        const st = netState();
        pop.append(h('small', { text: settings.wifi ? (st.connected ? 'Połączono z ' + st.ssid + ' · ' + st.ip : 'Brak połączenia') : 'Wi-Fi wyłączone (tryb samolotowy)' }));
        const list = h('div', { style: 'margin-top:10px' });
        pop.append(list);
        netList(list);
        pop.append(h('div', { style: 'margin-top:8px;display:flex;gap:6px' }, h('button', { type: 'button', class: 'os-btn', text: '⚙️ Ustawienia sieci', onclick: () => { closePops(); WM.open('win-settings', { page: 'net' }); } })));
    }

    function buildVol() {
        const pop = $('#pop-vol');
        pop.innerHTML = '';
        pop.append(h('h4', null, h('span', { text: '🔊 Mikser głośności' }), h('button', { type: 'button', class: 'os-btn', id: 'vol-mute', text: muted ? '🔇 Wyłączony' : '🔈 Wycisz', onclick: () => { setMuted(!muted); buildVol(); } })));
        const val = h('span', { class: 'val', text: volume + '%' });
        const slider = h('input', { type: 'range', class: 'os-range', id: 'volume-slider', min: '0', max: '100', value: String(volume), 'aria-label': 'Głośność' });
        slider.addEventListener('input', () => { setVolume(Number(slider.value)); val.textContent = volume + '%'; if (muted && volume > 0) { muted = false; applyVolume(); } });
        pop.append(h('div', { class: 'pop-row' }, slider, val));
        pop.append(h('small', { text: 'Wyjście: Wbudowane głośniki (HDA Intel). Mikser działa od 0%.' }));
    }

    function batText() {
        if (battery.charging) return 'Ładowanie · zasilanie sieciowe';
        const h2 = Math.floor(battery.level / 100 * 8), m2 = Math.floor((battery.level / 100 * 8 - h2) * 60);
        return 'Zasilanie z baterii · pozostało ' + h2 + ' godz. ' + m2 + ' min';
    }
    function buildBat() {
        const pop = $('#pop-bat');
        pop.innerHTML = '';
        pop.append(h('h4', { text: '🔋 Zasilanie' }));
        pop.append(h('div', { class: 'pop-big', text: battery.level + '%' }));
        pop.append(h('div', { class: 'pop-bar' }, h('i', { class: battery.level < 20 ? 'low' : '', style: 'width:' + battery.level + '%' })));
        pop.append(h('small', { text: batText() + (battery.real ? '' : ' (symulacja)') }));
        pop.append(h('h4', { style: 'margin-top:14px', text: 'Profil zasilania' }));
        const seg = h('div', { class: 'pop-seg' });
        [['saver', '🌱 Oszczędny'], ['balanced', '⚖️ Zrównoważony'], ['ultra', '🚀 Ultra']].forEach(p => seg.append(h('button', { type: 'button', class: settings.profile === p[0] ? 'on' : '', text: p[1], onclick: () => { setSetting('profile', p[0]); buildBat(); } })));
        pop.append(seg);
        pop.append(h('h4', { style: 'margin-top:14px', text: '☀️ Jasność ekranu' }));
        const br = h('input', { type: 'range', class: 'os-range', min: '20', max: '100', value: String(settings.brightness), 'aria-label': 'Jasność' });
        br.addEventListener('input', () => setSetting('brightness', Number(br.value)));
        pop.append(h('div', { class: 'pop-row' }, br));
        pop.append(h('div', { class: 'pop-row' }, h('span', { style: 'flex:1', text: '🌙 Światło nocne' }), switchEl(settings.nightLight, v => setSetting('nightLight', v))));
    }

    const DOW = ['Pn', 'Wt', 'Śr', 'Cz', 'Pt', 'So', 'Nd'];
    const MONTHS = ['Styczeń', 'Luty', 'Marzec', 'Kwiecień', 'Maj', 'Czerwiec', 'Lipiec', 'Sierpień', 'Wrzesień', 'Październik', 'Listopad', 'Grudzień'];
    function buildCal() {
        const pop = $('#pop-cal');
        const now = new Date();
        pop.innerHTML = '';
        pop.append(h('div', { class: 'pop-big', id: 'cal-time', text: pad(now.getHours()) + ':' + pad(now.getMinutes()) }));
        pop.append(h('small', { text: now.toLocaleDateString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) }));
        const view = new Date(now.getFullYear(), now.getMonth() + calOffset, 1);
        pop.append(h('div', { class: 'cal-head' },
            h('button', { type: 'button', 'aria-label': 'Poprzedni miesiąc', text: '◀', onclick: () => { calOffset--; buildCal(); } }),
            h('b', { text: MONTHS[view.getMonth()] + ' ' + view.getFullYear() }),
            h('button', { type: 'button', 'aria-label': 'Następny miesiąc', text: '▶', onclick: () => { calOffset++; buildCal(); } })));
        const grid = h('div', { class: 'cal-grid' });
        DOW.forEach(d => grid.append(h('div', { class: 'dow', text: d })));
        const first = (view.getDay() + 6) % 7;
        const days = new Date(view.getFullYear(), view.getMonth() + 1, 0).getDate();
        const prevDays = new Date(view.getFullYear(), view.getMonth(), 0).getDate();
        for (let i = 0; i < first; i++) grid.append(h('div', { class: 'day mute', text: prevDays - first + 1 + i }));
        for (let d = 1; d <= days; d++) {
            const today = calOffset === 0 && d === now.getDate();
            grid.append(h('div', { class: 'day' + (today ? ' today' : ''), text: d }));
        }
        const rest = (7 - ((first + days) % 7)) % 7;
        for (let i = 1; i <= rest; i++) grid.append(h('div', { class: 'day mute', text: i }));
        pop.append(grid);
        pop.append(h('h4', { style: 'margin-top:14px' }, h('span', { text: '🔔 Powiadomienia' }),
            h('button', { type: 'button', class: 'os-btn', text: 'Wyczyść', onclick: () => { notes.length = 0; buildCal(); } })));
        pop.append(h('div', { class: 'pop-row' }, h('span', { style: 'flex:1', text: '🔕 Nie przeszkadzać' }), switchEl(settings.dnd, v => setSetting('dnd', v))));
        const list = h('div', { class: 'note-list' });
        if (!notes.length) list.append(h('div', { class: 'note-empty', text: 'Brak powiadomień' }));
        notes.slice(0, 8).forEach(n => list.append(h('div', { class: 'note-item' }, h('span', { class: 'ni', text: n.icon }),
            h('div', null, h('b', { text: n.title }), n.body ? h('span', { text: n.body }) : null, h('small', { text: pad(n.time.getHours()) + ':' + pad(n.time.getMinutes()) })))));
        pop.append(list);
    }
    on('notes', () => { if (currentPop === 'cal') { buildCal(); unread = 0; updateBell(); } });
    on('net', () => { updateTray(); if (currentPop === 'net') buildNet(); });
    on('battery', () => { if (currentPop === 'bat') buildBat(); });

    /* ==========================================================================
       IKONY PULPITU
       ========================================================================== */
    const DESK = FS.HOME + '/Pulpit';
    let selectedIcon = null;
    const coarse = () => isMobile() || (window.matchMedia && window.matchMedia('(pointer: coarse)').matches);

    function launchers() {
        return [
            { key: 'home', name: 'Katalog domowy', icon: '🏠', open: () => openApp('files', FS.HOME), menu: [] },
            { key: 'trash', name: 'Kosz', icon: '🗑️', open: () => openApp('files', 'trash:'), menu: [] },
            { key: 'tetris', name: 'Tetris', app: APPS.find(a => a.id === 'tetris') },
            { key: 'battleship', name: 'Statki', app: APPS.find(a => a.id === 'battleship') },
            { key: 'dino', name: 'Dino', app: APPS.find(a => a.id === 'dino') },
            { key: 'shooter', name: 'Shooter', app: APPS.find(a => a.id === 'shooter') },
            { key: 'chess', name: 'Szachy', app: APPS.find(a => a.id === 'chess') },
            { key: 'checkers', name: 'Warcaby', app: APPS.find(a => a.id === 'checkers') }
        ];
    }

    function fsIcon(entry) {
        if (entry.type === 'dir') return '📁';
        if (entry.link) return '🔗';
        return /\.(png|jpg|jpeg|gif)$/i.test(entry.name) ? '🖼️' : /\.(mp3|wav|ogg)$/i.test(entry.name) ? '🎵' : /\.(ini|conf)$/i.test(entry.name) ? '⚙️' : entry.bin ? '📦' : '📄';
    }

    function openPath(path) {
        let st;
        try { st = FS.stat(path); } catch (e) { notify({ icon: '⚠️', title: 'Nie można otworzyć', body: FS.errText(e.code) }); return; }
        if (st.type === 'dir') openApp('files', path);
        else if (st.link) window.open(st.link, '_blank', 'noopener');
        else if (MediaApps.kindOf(st.name) && st.url) MediaApps.open(path);
        else if (st.bin) notify({ icon: '📦', title: 'Plik binarny', body: st.name + ' nie ma podglądu w tym systemie.' });
        else openFileInNotepad(path);
    }

    // Położenia ikon zapamiętujemy jako komórki siatki [kolumna, wiersz], więc przeżywają zmianę rozmiaru okna i ikon
    let iconCells = store.getJSON('gamingOS_icons', {});
    if (Array.isArray(iconCells)) iconCells = {};
    let iconDragSuppress = false;
    const saveIconCells = () => store.setJSON('gamingOS_icons', iconCells);

    function iconMetrics() {
        const box = $('#os-icons');
        const cs = getComputedStyle(box);
        const W = parseFloat(cs.getPropertyValue('--os-icon-w')) || 92;
        const H = parseFloat(cs.getPropertyValue('--os-icon-h')) || 100;
        const pad = 10, gap = 4;
        const r = box.getBoundingClientRect();
        return { W, H, pad, gap, width: r.width,
            cols: Math.max(1, Math.floor((r.width - pad * 2 + gap) / (W + gap))),
            rows: Math.max(1, Math.floor((r.height - pad * 2 + gap) / (H + gap))) };
    }

    function layoutIcons() {
        const box = $('#os-icons');
        if (!box) return;
        const m = iconMetrics();
        if (m.width < 50) return;               // pulpit jeszcze ukryty
        const els = $$('.os-icon', box);
        const taken = new Set(), pos = {};
        const free = (c, r) => c >= 0 && r >= 0 && c < m.cols && r < m.rows && !taken.has(c + ',' + r);
        els.forEach(el => {
            const cell = iconCells[el.dataset.key];
            if (cell && free(cell[0], cell[1])) { taken.add(cell[0] + ',' + cell[1]); pos[el.dataset.key] = cell; }
        });
        let c = 0, r = 0;
        els.forEach(el => {
            const k = el.dataset.key;
            if (pos[k]) return;
            while (c < m.cols && !free(c, r)) { r++; if (r >= m.rows) { r = 0; c++; } }
            if (c >= m.cols) { c = 0; r = 0; }   // brak miejsca: ikony nakładają się
            pos[k] = [c, r];
            taken.add(c + ',' + r);
        });
        els.forEach(el => {
            const cell = pos[el.dataset.key];
            el.style.left = (m.pad + cell[0] * (m.W + m.gap)) + 'px';
            el.style.top = (m.pad + cell[1] * (m.H + m.gap)) + 'px';
            el.dataset.cell = cell[0] + ',' + cell[1];
        });
    }

    function attachIconDrag(el, key) {
        el.addEventListener('pointerdown', e => {
            if (e.button !== 0) return;
            const touch = e.pointerType === 'touch';
            const sx = e.clientX, sy = e.clientY;
            const m = iconMetrics();
            const baseL = el.offsetLeft, baseT = el.offsetTop;
            const box = $('#os-icons');
            let dragging = false, ghost = null, timer = 0;
            const cellAt = (l, t) => [clamp(Math.round((l - m.pad) / (m.W + m.gap)), 0, m.cols - 1), clamp(Math.round((t - m.pad) / (m.H + m.gap)), 0, m.rows - 1)];
            const begin = () => {
                dragging = true;
                el.classList.add('drag');
                ghost = h('div', { class: 'os-icon-cell', style: 'width:' + m.W + 'px;height:' + (m.H - 4) + 'px' });
                box.append(ghost);
                if (navigator.vibrate && touch) navigator.vibrate(15);
            };
            const cleanup = () => {
                clearTimeout(timer);
                window.removeEventListener('pointermove', onMove);
                window.removeEventListener('pointerup', onUp);
                window.removeEventListener('pointercancel', onUp);
            };
            const onMove = ev => {
                const dx = ev.clientX - sx, dy = ev.clientY - sy;
                if (!dragging) {
                    const d = Math.hypot(dx, dy);
                    if (touch) { if (d > 10) cleanup(); return; }     // na telefonie przeciąganie wymaga przytrzymania
                    if (d < 5) return;
                    begin();
                }
                const l = baseL + dx, t = baseT + dy;
                el.style.left = l + 'px'; el.style.top = t + 'px';
                const cell = cellAt(l, t);
                ghost.style.left = (m.pad + cell[0] * (m.W + m.gap)) + 'px';
                ghost.style.top = (m.pad + cell[1] * (m.H + m.gap)) + 'px';
            };
            const onUp = ev => {
                const was = dragging;
                cleanup();
                if (!was) return;
                const l = baseL + (ev.clientX - sx), t = baseT + (ev.clientY - sy);
                let target = cellAt(l, t);
                const others = new Set($$('.os-icon', box).filter(x => x !== el).map(x => x.dataset.cell));
                if (others.has(target[0] + ',' + target[1])) {      // zajęte: najbliższa wolna komórka
                    let best = null, bd = Infinity;
                    for (let cc = 0; cc < m.cols; cc++) for (let rr = 0; rr < m.rows; rr++) {
                        if (others.has(cc + ',' + rr)) continue;
                        const d = (cc - target[0]) * (cc - target[0]) + (rr - target[1]) * (rr - target[1]);
                        if (d < bd) { bd = d; best = [cc, rr]; }
                    }
                    if (best) target = best;
                }
                $$('.os-icon', box).forEach(x => { if (x.dataset.cell) iconCells[x.dataset.key] = x.dataset.cell.split(',').map(Number); });   // zamroź układ pozostałych
                iconCells[key] = target;
                saveIconCells();
                el.classList.remove('drag');
                if (ghost) ghost.remove();
                layoutIcons();
                iconDragSuppress = true;
                setTimeout(() => { iconDragSuppress = false; }, 60);
            };
            window.addEventListener('pointermove', onMove);
            window.addEventListener('pointerup', onUp);
            window.addEventListener('pointercancel', onUp);
            if (touch) timer = setTimeout(begin, 380);
        });
    }

    function renderIcons() {
        const box = $('#os-icons');
        if (!box) return;
        box.innerHTML = '';
        const items = launchers().map(l => ({ kind: 'launcher', l }));
        let entries = [];
        try { entries = FS.list(DESK).filter(e => !e.hidden); } catch (e) { /* brak Pulpitu */ }
        entries.forEach(e => items.push({ kind: 'fs', e }));
        items.forEach(it => {
            const name = it.kind === 'launcher' ? it.l.name : it.e.name;
            const key = it.kind === 'launcher' ? 'l:' + it.l.key : 'f:' + it.e.path;
            const imgBox = h('div', { class: 'os-icon-img' });
            if (it.kind === 'launcher' && it.l.app) imgBox.append(iconNode(it.l.app));
            else imgBox.append(document.createTextNode(it.kind === 'launcher' ? it.l.icon : fsIcon(it.e)));
            const open = () => { if (it.kind === 'launcher') (it.l.app ? openApp(it.l.app.id) : it.l.open()); else openPath(it.e.path); };
            const el = h('div', { class: 'os-icon' + (selectedIcon === key ? ' sel' : ''), role: 'listitem', tabindex: '0', title: name, 'data-key': key }, imgBox, h('span', { class: 'os-icon-name', text: name }));
            el.addEventListener('click', e => {
                e.stopPropagation();
                if (iconDragSuppress) return;
                closePops(); hideCtx(); selectedIcon = key;
                $$('.os-icon', box).forEach(x => x.classList.toggle('sel', x === el));
                if (coarse()) open();
            });
            el.addEventListener('dblclick', () => { if (!coarse() && !iconDragSuppress) open(); });
            el.addEventListener('keydown', e => { if (e.key === 'Enter') open(); });
            el.addEventListener('contextmenu', e => {
                e.preventDefault(); e.stopPropagation(); closePops();
                selectedIcon = key; $$('.os-icon', box).forEach(x => x.classList.toggle('sel', x === el));
                const menu = [{ icon: '↗', label: 'Otwórz', action: open }];
                if (it.kind === 'fs') {
                    menu.push(null,
                        { icon: '✏️', label: 'Zmień nazwę', action: () => renameOnDesktop(it.e) },
                        { icon: '🗑️', label: 'Przenieś do kosza', danger: true, action: () => { try { FS.trash(it.e.path); } catch (er) { notify({ icon: '⚠️', title: 'Nie można usunąć', body: FS.errText(er.code) }); } } });
                }
                showCtx(e.clientX, e.clientY, menu);
            });
            attachIconDrag(el, key);
            box.append(el);
        });
        layoutIcons();
    }

    function resetIcons() { iconCells = {}; saveIconCells(); layoutIcons(); }

    async function renameOnDesktop(entry) {
        const name = await osPrompt('Zmień nazwę', 'Nowa nazwa dla „' + entry.name + '”:', entry.name);
        if (!name || name === entry.name) return;
        try { FS.rename(entry.path, DESK + '/' + name.replace(/\//g, '_')); } catch (e) { notify({ icon: '⚠️', title: 'Nie można zmienić nazwy', body: FS.errText(e.code) }); }
    }
    async function createOnDesktop(kind) {
        const def = kind === 'dir' ? 'Nowy folder' : 'Nowy plik.txt';
        const name = await osPrompt(kind === 'dir' ? 'Nowy folder' : 'Nowy plik tekstowy', 'Nazwa:', def);
        if (!name) return;
        try {
            FS.mkdir(DESK, { parents: true });
            const unique = FS.uniqueName(DESK, name.replace(/\//g, '_'));
            if (kind === 'dir') FS.mkdir(DESK + '/' + unique); else FS.write(DESK + '/' + unique, '');
        } catch (e) { notify({ icon: '⚠️', title: 'Nie można utworzyć', body: FS.errText(e.code) }); }
    }

    function desktopMenu(x, y) {
        showCtx(x, y, [
            { icon: '📁', label: 'Nowy folder', action: () => createOnDesktop('dir') },
            { icon: '📄', label: 'Nowy plik tekstowy', action: () => createOnDesktop('file') },
            null,
            { icon: '🧲', label: 'Uporządkuj ikony', action: () => resetIcons() },
            { icon: '🔄', label: 'Odśwież pulpit', action: () => renderIcons() },
            { icon: '📂', label: 'Otwórz Pulpit w Plikach', action: () => openApp('files', DESK) },
            null,
            { icon: '💻', label: 'Otwórz konsolę', action: () => openApp('term') },
            { icon: '🖼️', label: 'Zmień tło pulpitu…', action: () => WM.open('win-settings', { page: 'look' }) },
            { icon: '⚙️', label: 'Ustawienia', action: () => openApp('settings') }
        ]);
    }

    /* ==========================================================================
       POMOCNICZE FORMATOWANIE
       ========================================================================== */
    const humanSize = n => {
        if (n < 1024) return n + ' B';
        const u = ['KB', 'MB', 'GB'];
        let i = -1;
        do { n /= 1024; i++; } while (n >= 1024 && i < u.length - 1);
        return (n < 10 ? n.toFixed(1) : Math.round(n)) + ' ' + u[i];
    };
    const fmtDate = ms => { const d = new Date(ms || Date.now()); return pad(d.getDate()) + '.' + pad(d.getMonth() + 1) + '.' + d.getFullYear() + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); };
    const fsError = (title, e) => notify({ icon: '⚠️', title, body: e && e.code ? FS.errText(e.code) : String(e && e.message || e) });

    /* ==========================================================================
       NOTATNIK
       ========================================================================== */
    const Notepad = (function () {
        const ta = $('#notepad-text'), fileEl = $('#np-file'), posEl = $('#np-pos'), cntEl = $('#np-count'), statusEl = $('#notepad-status');
        const DEFAULT_FILE = FS.HOME + '/Dokumenty/notatka.txt';
        let path = null, dirty = false, loaded = false, wrap = true, fontSize = 14;

        const name = () => (path ? FS.basename(path) : 'Bez tytułu');
        function titleSet() {
            WM.setTitle('win-notepad', (dirty ? '● ' : '') + name() + ' - Notatnik');
            fileEl.textContent = (path ? path.replace(FS.HOME, '~') : 'Bez tytułu') + (dirty ? ' (zmodyfikowano)' : '');
        }
        function stats() {
            const before = ta.value.slice(0, ta.selectionStart).split('\n');
            posEl.textContent = 'Ln ' + before.length + ', Kol ' + (before[before.length - 1].length + 1);
            cntEl.textContent = ta.value.length + ' znaków';
        }
        function flash(msg) { statusEl.textContent = msg; setTimeout(() => { if (statusEl.textContent === msg) statusEl.textContent = ''; }, 1800); }
        function setDirty(d) { dirty = d; titleSet(); }
        const confirmDiscard = () => (dirty ? osConfirm('Niezapisane zmiany', 'Masz niezapisane zmiany w „' + name() + '”. Odrzucić je?', 'Odrzuć', true) : Promise.resolve(true));

        function load(p) {
            try {
                const t = FS.read(p);
                if (t === null) { notify({ icon: '📦', title: 'Plik binarny', body: FS.basename(p) + ' nie może być edytowany.' }); return false; }
                ta.value = t; path = p; dirty = false; titleSet(); stats();
                return true;
            } catch (e) { fsError('Nie można otworzyć pliku', e); return false; }
        }
        async function openFile(p) {
            if (p === path && !dirty) return;
            if (!(await confirmDiscard())) return;
            load(p);
        }
        function save() {
            if (!path) return saveAs();
            try { FS.write(path, ta.value); setDirty(false); flash('Zapisano ✓'); }
            catch (e) {
                if (e.code === 'EACCES') osAlert('Brak uprawnień', 'Nie możesz zapisać tego pliku (plik tylko do odczytu). Użyj „Zapisz jako…”.');
                else fsError('Nie można zapisać', e);
            }
        }
        async function saveAs() {
            const v = await osPrompt('Zapisz jako', 'Podaj ścieżkę pliku:', path ? path.replace(FS.HOME, '~') : '~/Dokumenty/nowy.txt');
            if (!v) return;
            const p = FS.norm(v);
            if (FS.isDir(p)) { osAlert('Błąd', 'Ta ścieżka jest katalogiem.'); return; }
            try { FS.write(p, ta.value); path = p; setDirty(false); flash('Zapisano ✓'); }
            catch (e) { fsError('Nie można zapisać', e); }
        }
        async function newDoc() {
            if (!(await confirmDiscard())) return;
            ta.value = ''; path = null; dirty = false; titleSet(); stats(); ta.focus();
        }
        async function openDialog() {
            const v = await osPrompt('Otwórz plik', 'Podaj ścieżkę pliku:', '~/Dokumenty/');
            if (!v) return;
            const p = FS.norm(v);
            if (!FS.exists(p)) { notify({ icon: '⚠️', title: 'Nie znaleziono pliku', body: v }); return; }
            if (FS.isDir(p)) { openApp('files', p); return; }
            openFile(p);
        }
        function exportTxt() {
            const blob = new Blob([ta.value], { type: 'text/plain;charset=utf-8' });
            const a = h('a', { href: URL.createObjectURL(blob), download: (path ? FS.basename(path) : 'notatka') + (/\.txt$/.test(path || '') ? '' : '.txt') });
            document.body.append(a); a.click(); a.remove();
            setTimeout(() => URL.revokeObjectURL(a.href), 2000);
            flash('Wyeksportowano ✓');
        }
        function setWrap(w) { wrap = w; ta.classList.toggle('nowrap', !w); ta.wrap = w ? 'soft' : 'off'; $('#np-wrap').classList.toggle('on', w); }
        function setFont(d) { fontSize = clamp(fontSize + d, 10, 28); ta.style.fontSize = fontSize + 'px'; }

        ta.addEventListener('input', () => { if (!dirty) setDirty(true); stats(); });
        ['keyup', 'click', 'focus'].forEach(ev => ta.addEventListener(ev, stats));
        ta.addEventListener('keydown', e => {
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); save(); }
            else if (e.key === 'Tab') { e.preventDefault(); const s = ta.selectionStart; ta.setRangeText('    ', s, ta.selectionEnd, 'end'); ta.dispatchEvent(new Event('input')); }
        });
        $('#np-toolbar').addEventListener('click', e => {
            const b = e.target.closest('[data-np]');
            if (!b) return;
            ({ new: newDoc, open: openDialog, save, saveas: saveAs, export: exportTxt, wrap: () => setWrap(!wrap), smaller: () => setFont(-1), bigger: () => setFont(1) })[b.dataset.np]();
        });
        setWrap(true);
        WM.hook('win-notepad', {
            opened(opts) {
                if (opts.file) { loaded = true; openFile(opts.file); }
                else if (!loaded) { loaded = true; if (FS.isFile(DEFAULT_FILE)) load(DEFAULT_FILE); else titleSet(); }
                setTimeout(() => ta.focus(), 30);
            }
        });
        return { save, openFile };
    })();

    /* ==========================================================================
       EKSPLORATOR PLIKÓW
       ========================================================================== */
    const Files = (function () {
        const root = $('#files-root');
        const TRASH = 'trash:';
        let cwd = FS.HOME, hist = [FS.HOME], hi = 0, sel = null, showHidden = false, clip = null, built = false;
        let view = settings.filesView === 'list' ? 'list' : 'grid';
        const els = {};
        const PLACES = [
            ['🏠', 'Katalog domowy', FS.HOME], ['🖥️', 'Pulpit', FS.HOME + '/Pulpit'], ['📄', 'Dokumenty', FS.HOME + '/Dokumenty'], ['⬇️', 'Pobrane', FS.HOME + '/Pobrane'],
            ['🖼️', 'Obrazy', FS.HOME + '/Obrazy'], ['🎵', 'Muzyka', FS.HOME + '/Muzyka'], ['🎬', 'Wideo', FS.HOME + '/Wideo'], ['🎮', 'Gry zapisane', FS.HOME + '/Gry_Zapisane'],
            ['🗑️', 'Kosz', TRASH], ['💽', 'System plików', '/']
        ];
        const inTrash = () => cwd === TRASH;

        function iconFor(e) {
            if (e.type === 'dir') return '📁';
            if (e.link) return '🔗';
            const n = e.name.toLowerCase();
            if (/\.(png|jpe?g|gif|webp)$/.test(n)) return '🖼️';
            if (/\.(mp3|wav|ogg)$/.test(n)) return '🎵';
            if (/\.(mp4|mkv|avi)$/.test(n)) return '🎬';
            if (/\.(ini|conf|cfg|yaml|yml)$/.test(n)) return '⚙️';
            if (/\.(md|txt|log)$/.test(n)) return '📄';
            if (/\.(sav|deb)$/.test(n)) return '💾';
            if (e.exec) return '⚙️';
            return e.bin ? '📦' : '📄';
        }
        const tb = (txt, title, fn) => h('button', { type: 'button', text: txt, title, 'aria-label': title, onclick: fn });

        function build() {
            if (built) return;
            built = true;
            els.back = tb('◀', 'Wstecz', () => step(-1));
            els.fwd = tb('▶', 'Dalej', () => step(1));
            els.up = tb('▲', 'Katalog nadrzędny', () => up());
            els.path = h('input', { class: 'fm-path', type: 'text', 'aria-label': 'Ścieżka', spellcheck: 'false' });
            els.path.addEventListener('keydown', e => {
                if (e.key === 'Enter') { e.preventDefault(); if (!go(els.path.value)) { els.path.classList.add('err'); setTimeout(() => els.path.classList.remove('err'), 700); } }
                else if (e.key === 'Escape') { updatePath(); els.content.focus(); }
            });
            els.view = tb('', 'Zmień widok', () => { view = view === 'grid' ? 'list' : 'grid'; settings.filesView = view; saveSettings(); render(); });
            els.hid = tb('👁', 'Pokaż ukryte pliki (Ctrl+H)', () => { showHidden = !showHidden; render(); });
            els.newDir = tb('📁＋', 'Nowy folder', () => newItem('dir'));
            els.newFile = tb('📄＋', 'Nowy plik', () => newItem('file'));
            els.empty = tb('🗑️ Opróżnij kosz', 'Opróżnij kosz', emptyTrash);
            els.places = h('div', { class: 'fm-places' });
            els.content = h('div', { class: 'fm-content', tabindex: '0' });
            els.status = h('div', { class: 'os-statusbar' }, h('span'), h('span'));
            root.append(h('div', { class: 'fm-bar' }, els.back, els.fwd, els.up, els.path, els.view, els.hid, els.newDir, els.newFile, els.empty),
                h('div', { class: 'fm-main' }, els.places, els.content), els.status);
            els.content.addEventListener('click', () => { sel = null; $$('.fm-item.sel', els.content).forEach(x => x.classList.remove('sel')); updateStatus(); });
            els.content.addEventListener('contextmenu', e => { if (e.target.closest('.fm-item')) return; e.preventDefault(); sel = null; blankMenu(e.clientX, e.clientY); });
            els.content.addEventListener('keydown', onKey);
        }

        function parentOf(p) { return FS.dirname(p); }
        function updatePath() { els.path.value = inTrash() ? 'trash:///' : cwd; }
        function updateStatus() {
            const n = $$('.fm-item', els.content).length;
            els.status.children[0].textContent = n + ' ' + (n === 1 ? 'element' : 'elementów') + (sel ? ' · zaznaczono: ' + FS.basename(sel) : '');
            els.status.children[1].textContent = inTrash() ? 'Kosz' : (FS.isWritable(cwd) ? '' : 'tylko do odczytu');
        }
        function title() { WM.setTitle('win-files', (inTrash() ? 'Kosz' : (FS.basename(cwd) || 'System plików')) + ' - Pliki'); }

        function go(p, push) {
            build();
            if (push === undefined) push = true;
            let target;
            if (p === TRASH || /^trash:/.test(p)) target = TRASH;
            else {
                const abs = FS.norm(p, inTrash() ? FS.HOME : cwd);
                if (!FS.exists(abs)) { notify({ icon: '⚠️', title: 'Nie znaleziono ścieżki', body: String(p) }); return false; }
                if (!FS.isDir(abs)) { openPath(abs); return true; }
                try { FS.list(abs); } catch (e) { fsError('Brak dostępu', e); return false; }
                target = abs;
            }
            cwd = target; sel = null;
            if (push) { hist = hist.slice(0, hi + 1); if (hist[hist.length - 1] !== cwd) hist.push(cwd); hi = hist.length - 1; }
            render();
            return true;
        }
        function step(d) { const n = hi + d; if (n < 0 || n >= hist.length) return; hi = n; go(hist[hi], false); }
        function up() { if (!inTrash() && cwd !== '/') go(parentOf(cwd)); else if (inTrash()) go(FS.HOME); }

        function entries() {
            try { return inTrash() ? FS.trashList() : FS.list(cwd).filter(e => showHidden || !e.hidden); }
            catch (e) { return []; }
        }

        function render() {
            if (!built) return;
            els.view.textContent = view === 'grid' ? '☰ Lista' : '▦ Siatka';
            els.hid.classList.toggle('on', showHidden);
            els.back.disabled = hi <= 0; els.fwd.disabled = hi >= hist.length - 1; els.up.disabled = cwd === '/';
            els.empty.hidden = !inTrash();
            els.newDir.hidden = els.newFile.hidden = inTrash();
            updatePath(); title();
            els.places.innerHTML = '';
            PLACES.forEach(pl => els.places.append(h('button', { type: 'button', class: 'fm-place' + (pl[2] === cwd ? ' on' : ''), onclick: () => go(pl[2]) }, h('span', { text: pl[0] }), h('span', { text: pl[1] }))));
            const list = entries();
            els.content.innerHTML = '';
            els.content.classList.remove('fm-grid', 'fm-list');
            if (!list.length) { els.content.append(h('div', { class: 'fm-empty', text: inTrash() ? 'Kosz jest pusty.' : 'Ten katalog jest pusty.' })); updateStatus(); return; }
            els.content.classList.add(view === 'grid' ? 'fm-grid' : 'fm-list');
            list.forEach(e => {
                const item = h('div', {
                    class: 'fm-item' + (sel === e.path ? ' sel' : '') + (clip && clip.mode === 'cut' && clip.path === e.path ? ' cut' : ''),
                    'data-path': e.path, title: e.name + (e.origin ? ' (z: ' + e.origin + ')' : '')
                }, h('span', { class: 'fi', text: iconFor(e) }), h('span', { class: 'fn', text: e.name }),
                view === 'list' ? [h('span', { class: 'fm', text: e.type === 'dir' ? '-' : humanSize(e.size) }), h('span', { class: 'fd', text: fmtDate(e.mtime) })] : null);
                item.addEventListener('click', ev => { ev.stopPropagation(); select(e.path); els.content.focus(); if (coarse()) openEntry(e); });
                item.addEventListener('dblclick', () => { if (!coarse()) openEntry(e); });
                item.addEventListener('contextmenu', ev => { ev.preventDefault(); ev.stopPropagation(); select(e.path); itemMenu(ev.clientX, ev.clientY, e); });
                els.content.append(item);
            });
            updateStatus();
        }
        function select(p) { sel = p; $$('.fm-item', els.content).forEach(x => x.classList.toggle('sel', x.dataset.path === p)); updateStatus(); }
        const selEntry = () => entries().find(e => e.path === sel) || null;

        function openEntry(e) {
            if (inTrash()) { notify({ icon: '🗑️', title: 'Plik w koszu', body: 'Przywróć „' + e.name + '”, aby go otworzyć.' }); return; }
            if (e.type === 'dir') go(e.path); else openPath(e.path);
        }

        async function renameEntry(e) {
            const n = await osPrompt('Zmień nazwę', 'Nowa nazwa dla „' + e.name + '”:', e.name);
            if (!n || n === e.name) return;
            try { FS.rename(e.path, FS.dirname(e.path) + '/' + n.replace(/\//g, '_')); sel = null; } catch (er) { fsError('Nie można zmienić nazwy', er); }
        }
        function trashEntry(e) { try { FS.trash(e.path); sel = null; } catch (er) { fsError('Nie można przenieść do kosza', er); } }
        async function deleteForever(e) {
            if (!(await osConfirm('Usuń na stałe', 'Usunąć „' + e.name + '” bezpowrotnie?', 'Usuń', true))) return;
            try { FS.trashDelete(e.name); } catch (er) { fsError('Błąd', er); }
        }
        function restore(e) { try { const d = FS.trashRestore(e.name); notify({ icon: '♻️', title: 'Przywrócono', body: d.replace(FS.HOME, '~') }); } catch (er) { fsError('Nie można przywrócić', er); } }
        async function emptyTrash() {
            if (!FS.trashList().length) return;
            if (await osConfirm('Opróżnić kosz?', 'Wszystkie elementy zostaną usunięte bezpowrotnie.', 'Opróżnij', true)) FS.trashEmpty();
        }
        async function newItem(kind) {
            if (inTrash()) return;
            const n = await osPrompt(kind === 'dir' ? 'Nowy folder' : 'Nowy plik', 'Nazwa:', kind === 'dir' ? 'Nowy folder' : 'Nowy plik.txt');
            if (!n) return;
            try {
                const u = FS.uniqueName(cwd, n.replace(/\//g, '_'));
                if (kind === 'dir') FS.mkdir(cwd + '/' + u); else FS.write(cwd + '/' + u, '');
                select(cwd + '/' + u);
            } catch (er) { fsError('Nie można utworzyć', er); }
        }
        function paste() {
            if (!clip || inTrash()) return;
            try {
                const target = cwd + '/' + FS.uniqueName(cwd, FS.basename(clip.path));
                if (clip.mode === 'cut') { FS.rename(clip.path, target); clip = null; }
                else FS.copy(clip.path, target, { recursive: true });
            } catch (er) { fsError('Nie można wkleić', er); }
        }
        function props(e) {
            osAlert('Właściwości: ' + e.name, 'Typ: ' + (e.type === 'dir' ? 'katalog' : e.link ? 'skrót internetowy' : e.bin ? 'plik binarny' : 'plik tekstowy') +
                '\nRozmiar: ' + humanSize(e.size) + '\nLokalizacja: ' + (e.origin || FS.dirname(e.path)) + '\nZmodyfikowano: ' + fmtDate(e.mtime) + '\nDostęp: ' + (FS.isWritable(e.path) ? 'odczyt i zapis' : 'tylko odczyt'));
        }

        function itemMenu(x, y, e) {
            if (inTrash()) {
                showCtx(x, y, [{ icon: '♻️', label: 'Przywróć', action: () => restore(e) }, { icon: '✕', label: 'Usuń na stałe', danger: true, action: () => deleteForever(e) }]);
                return;
            }
            showCtx(x, y, [
                { icon: '↗', label: 'Otwórz', action: () => openEntry(e) },
                e.type === 'file' && !e.link && !e.bin ? { icon: '📝', label: 'Otwórz w Notatniku', action: () => openFileInNotepad(e.path) } : null,
                null,
                { icon: '📋', label: 'Kopiuj', action: () => { clip = { mode: 'copy', path: e.path }; render(); } },
                { icon: '✂️', label: 'Wytnij', action: () => { clip = { mode: 'cut', path: e.path }; render(); } },
                { icon: '✏️', label: 'Zmień nazwę (F2)', action: () => renameEntry(e) },
                { icon: '🗑️', label: 'Przenieś do kosza (Del)', danger: true, action: () => trashEntry(e) },
                null,
                { icon: 'ℹ️', label: 'Właściwości', action: () => props(e) }
            ].filter((m, i, a) => m !== undefined && !(m === null && (i === 0 || a[i - 1] === null))));
        }
        function blankMenu(x, y) {
            if (inTrash()) { showCtx(x, y, [{ icon: '🗑️', label: 'Opróżnij kosz', danger: true, action: emptyTrash }]); return; }
            showCtx(x, y, [
                { icon: '📁', label: 'Nowy folder', action: () => newItem('dir') },
                { icon: '📄', label: 'Nowy plik tekstowy', action: () => newItem('file') },
                { icon: '📥', label: 'Wklej', disabled: !clip, action: paste },
                null,
                { icon: '🔄', label: 'Odśwież', action: render },
                { icon: showHidden ? '🙈' : '👁', label: showHidden ? 'Ukryj ukryte pliki' : 'Pokaż ukryte pliki', action: () => { showHidden = !showHidden; render(); } },
                { icon: '💻', label: 'Otwórz konsolę tutaj', action: () => { openApp('term'); Term.cd(cwd); } }
            ]);
        }

        function onKey(e) {
            const en = selEntry();
            const mod = e.ctrlKey || e.metaKey;
            if (e.key === 'Delete' && en) { e.preventDefault(); if (inTrash()) deleteForever(en); else trashEntry(en); }
            else if (e.key === 'F2' && en && !inTrash()) { e.preventDefault(); renameEntry(en); }
            else if (e.key === 'Enter' && en) { e.preventDefault(); openEntry(en); }
            else if (e.key === 'Backspace') { e.preventDefault(); up(); }
            else if (mod && e.key.toLowerCase() === 'c' && en) { e.preventDefault(); clip = { mode: 'copy', path: en.path }; render(); }
            else if (mod && e.key.toLowerCase() === 'x' && en) { e.preventDefault(); clip = { mode: 'cut', path: en.path }; render(); }
            else if (mod && e.key.toLowerCase() === 'v') { e.preventDefault(); paste(); }
            else if (mod && e.key.toLowerCase() === 'h') { e.preventDefault(); showHidden = !showHidden; render(); }
            else if (e.altKey && e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
            else if (e.altKey && e.key === 'ArrowRight') { e.preventDefault(); step(1); }
            else if (['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].includes(e.key)) {
                e.preventDefault();
                const list = entries();
                if (!list.length) return;
                const i = list.findIndex(x => x.path === sel);
                const d = (e.key === 'ArrowRight' || e.key === 'ArrowDown') ? 1 : -1;
                select(list[clamp(i + d, 0, list.length - 1)].path);
            }
        }

        FS.onChange(() => { if (WM.isOpen('win-files')) render(); });
        WM.hook('win-files', {
            beforeOpen(opts) { build(); },
            opened(opts, first) {
                if (opts.arg) go(opts.arg);
                else if (first) render();
                setTimeout(() => els.content && els.content.focus(), 40);
            }
        });
        return { go };
    })();

    /* ==========================================================================
       KONSOLA
       ========================================================================== */
    let bootLogLines = [];
    const Term = (function () {
        const out = $('#terminal-output'), input = $('#terminal-input'), promptEl = $('#terminal-prompt'), body = out.parentElement;
        let sh = null, busy = false, signal = null, histPos = -1, draft = '';
        const A = Shell.A;

        function print(text) {
            const d = document.createElement('div');
            d.className = 'os-tl';
            d.innerHTML = Shell.ansiToHtml(String(text));
            out.append(d);
            while (out.children.length > 700) out.firstChild.remove();
            out.scrollTop = out.scrollHeight;
        }
        function clear() { out.innerHTML = ''; }
        function updatePrompt() { promptEl.innerHTML = Shell.ansiToHtml(sh.prompt()); }
        function ensure() {
            if (sh) return;
            sh = Shell.create({
                os: osApi, history: store.getJSON('gamingOS_hist', []), clear,
                onHistory: hs => store.setJSON('gamingOS_hist', hs.slice(-100))
            });
            print(A.bcyan + 'GamingOS 3.0 "Penguin Retro"' + A.r + A.dim + ' (Linux 6.8.0-gamingos-retro x86_64)' + A.r);
            print('Witaj, ' + A.bgreen + 'Player_One' + A.r + "! Wpisz " + A.byellow + 'help' + A.r + ', aby zobaczyć listę komend, albo ' + A.byellow + 'neofetch' + A.r + '.');
            print(A.dim + 'Tab - uzupełnianie, ↑/↓ - historia, Ctrl+C - przerwij, Ctrl+L - wyczyść.' + A.r + '\n');
            updatePrompt();
        }

        async function submit() {
            if (busy) return;
            const line = input.value;
            input.value = ''; histPos = -1;
            print(sh.prompt() + line);
            if (!line.trim()) return;
            busy = true; body.classList.add('busy');
            signal = { aborted: false, onabort: null };
            try { await sh.run(line, { print, signal }); }
            catch (e) { print(A.red + 'błąd: ' + e.message + A.r); }
            busy = false; signal = null; body.classList.remove('busy');
            updatePrompt();
            out.scrollTop = out.scrollHeight;
            if (WM.isActive('win-term')) input.focus();
        }

        input.addEventListener('keydown', e => {
            if (!sh) return;
            if (e.key === 'Enter') { e.preventDefault(); submit(); }
            else if (e.key === 'ArrowUp') {
                e.preventDefault();
                if (!sh.history.length) return;
                if (histPos === -1) { draft = input.value; histPos = sh.history.length; }
                histPos = Math.max(0, histPos - 1);
                input.value = sh.history[histPos];
            } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                if (histPos === -1) return;
                histPos++;
                if (histPos >= sh.history.length) { histPos = -1; input.value = draft; } else input.value = sh.history[histPos];
            } else if (e.key === 'Tab') {
                e.preventDefault();
                if (busy) return;
                const r = sh.complete(input.value);
                if (r.options.length) { print(sh.prompt() + input.value); print(r.options.join('  ')); }
                input.value = r.line;
            } else if (e.ctrlKey && e.key.toLowerCase() === 'c' && !(window.getSelection && String(window.getSelection()))) {
                e.preventDefault();
                if (busy && signal) { signal.aborted = true; if (signal.onabort) signal.onabort(); }
                else { print(sh.prompt() + input.value + A.dim + '^C' + A.r); input.value = ''; }
            } else if (e.ctrlKey && e.key.toLowerCase() === 'l') { e.preventDefault(); clear(); }
        });
        out.addEventListener('click', () => { if (!(window.getSelection && String(window.getSelection()))) input.focus(); });
        WM.hook('win-term', { opened() { ensure(); setTimeout(() => input.focus(), 40); } });

        return { cd(p) { ensure(); sh.cwd = p; sh.env.PWD = p; updatePrompt(); print(A.dim + '(katalog zmieniony na ' + p + ')' + A.r); } };
    })();

    /* ==========================================================================
       PRZEGLĄDARKA (Cyber Netscape) + MINI-GRA DINO
       ========================================================================== */
    const Arcade = (function () {
        let raf = 0, game = null;
        function stop() { if (raf) cancelAnimationFrame(raf); raf = 0; game = null; }
        function start(box) {
            stop();
            const dino = $('#b-dino', box), cactus = $('#b-cactus', box), score = $('#b-score', box), over = $('#b-gameover', box);
            if (!dino) return;
            const FLOOR = 20;
            let y = 0, vy = 0, x = box.clientWidth + 40, sc = 0, speed = 6, dead = false, last = performance.now();
            game = {
                jump() { if (!dead && y <= 0.5) vy = 11.5; },
                reset() { y = 0; vy = 0; x = box.clientWidth + 40; sc = 0; speed = 6; dead = false; over.style.display = 'none'; }
            };
            const frame = now => {
                raf = requestAnimationFrame(frame);
                const dt = Math.min(0.05, (now - last) / 1000);
                last = now;
                if (dead) return;
                const f = dt * 60;
                vy -= 0.62 * f; y += vy * f;
                if (y <= 0) { y = 0; vy = 0; }
                x -= speed * f;
                if (x < -30) { x = box.clientWidth + 20 + Math.random() * 140; speed = Math.min(14, speed + 0.25); }
                sc += f * 0.15;
                dino.style.bottom = (FLOOR + y) + 'px';
                cactus.style.left = x + 'px';
                score.textContent = 'Punkty: ' + Math.floor(sc);
                if (x < 72 && x + 22 > 46 && y < 26) { dead = true; over.style.display = 'flex'; }
            };
            raf = requestAnimationFrame(frame);
        }
        return { start, stop, jump: () => game && game.jump(), reset: () => game && game.reset(), running: () => !!game };
    })();

    const Browser = (function () {
        const root = $('#browser-root');
        const SITE = 'gaming-matrix.net';
        const DISCORD = 'https://discord.com/invite/MwGVnXWUaW';
        const YOUTUBE = 'https://www.youtube.com/c/Endixendi';
        const BOOKMARKS = [['🏠 Strona główna', SITE], ['📰 Wiadomości', SITE + '/news_feed.html'], ['🕹️ Arcade', SITE + '/local_arcade'], ['🖥️ System', 'about:system']];
        let built = false, hist = [], idx = -1, current = null;
        const els = {};

        function build() {
            if (built) return;
            built = true;
            const nb = (txt, title, fn) => h('button', { type: 'button', text: txt, title, 'aria-label': title, onclick: fn });
            els.tabIcon = h('span', { class: 'br-fav', text: '🌐' });
            els.tabTitle = h('span', { class: 'br-tab-title', text: 'Nowa karta' });
            els.tab = h('div', { class: 'br-tab on' }, els.tabIcon, els.tabTitle);
            els.back = nb('⬅', 'Wstecz', () => step(-1));
            els.fwd = nb('➡', 'Dalej', () => step(1));
            els.reload = nb('⟳', 'Odśwież', () => { if (current) go(current.raw, false); });
            els.home = nb('🏠', 'Strona główna', () => go(SITE));
            els.url = h('input', { class: 'browser-url-input', type: 'text', spellcheck: 'false', 'aria-label': 'Adres', autocomplete: 'off' });
            els.url.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); go(els.url.value); els.url.blur(); } });
            els.url.addEventListener('focus', () => els.url.select());
            els.dot = h('span', { class: 'browser-indicator-dot', id: 'browser-loading-indicator' });
            els.lock = h('span', { class: 'br-lock', text: '🔒' });
            els.prog = h('div', { class: 'br-progress' });
            els.marks = h('div', { class: 'br-bookmarks' });
            BOOKMARKS.forEach(b => els.marks.append(h('button', { type: 'button', text: b[0], onclick: () => go(b[1]) })));
            els.marks.append(h('span', { class: 'br-mk-sep' }));
            els.marks.append(h('button', { type: 'button', class: 'br-mk-yt', text: '▶ Endixendi (YouTube)', onclick: () => window.open(YOUTUBE, '_blank', 'noopener') }));
            els.marks.append(h('button', { type: 'button', class: 'br-mk-discord', title: 'Dołącz do serwera Discord', text: '💬 Discord', onclick: () => window.open(DISCORD, '_blank', 'noopener') }));
            els.page = h('div', { class: 'browser-content-area', id: 'browser-web-space' });
            root.append(h('div', { class: 'br-tabs' }, els.tab), h('div', { class: 'browser-top-bar' }, els.back, els.fwd, els.reload, els.home, h('div', { class: 'br-urlwrap' }, els.lock, els.url, els.dot), els.prog), els.marks, els.page);
            els.page.addEventListener('click', e => {
                const g = e.target.closest('[data-go]');
                if (g) { go(g.dataset.go); return; }
                const x = e.target.closest('[data-ext]');
                if (x) window.open(x.dataset.ext, '_blank', 'noopener');
                const r = e.target.closest('[data-retry]');
                if (r && current) go(current.raw, false);
                if (e.target.closest('[data-search]')) {
                    const inp = $('.bw-search-input', els.page);
                    if (inp && inp.value.trim()) go(inp.value.trim());
                }
            });
            els.page.addEventListener('keydown', e => {
                if (e.key === 'Enter' && e.target.classList && e.target.classList.contains('bw-search-input')) {
                    e.preventDefault();
                    if (e.target.value.trim()) go(e.target.value.trim());
                }
            });
        }

        function parse(input) {
            let s = String(input || '').trim();
            if (!s) s = SITE;
            if (/^about:/i.test(s)) return { kind: 'about', page: s.slice(6).toLowerCase(), url: s.toLowerCase(), raw: s };
            const raw = s.replace(/^[a-z]+:\/\//i, '');
            if (!/[.:/]/.test(raw)) return { kind: 'search', q: s, url: 'search://' + encodeURIComponent(s), raw: s };
            const host = raw.split('/')[0].toLowerCase();
            let path = '/' + raw.split('/').slice(1).join('/');
            path = path.split('?')[0].split('#')[0].replace(/\/+$/, '') || '/';
            return { kind: 'web', host, path, url: 'https://' + host + (path === '/' ? '' : path), raw: s };
        }

        const card = (ic, title, sub, attr, cls) => '<button type="button" class="bw-card' + (cls ? ' ' + cls : '') + '" ' + attr + '><span class="ic">' + ic + '</span><span class="tx"><b>' + title + '</b><small>' + sub + '</small></span></button>';

        function pageHome() {
            return '<div class="bw-hero"><h3 class="web-headline-blue">Witaj w sieci przyszłości</h3>' +
                '<p class="web-subtext">Brak połączenia z zewnętrznym DNS. System działa w bezpiecznym trybie piaskownicy.</p>' +
                '<div class="bw-search"><input type="text" class="bw-search-input" placeholder="Przeszukaj archiwum lub wpisz adres…" aria-label="Szukaj" autocomplete="off" spellcheck="false">' +
                '<button type="button" class="bw-search-btn" data-search="1">Szukaj</button></div></div>' +
                '<div class="web-alert-box"><span class="bw-live"></span><span><strong>Wykryto serwer lokalny:</strong> Matrix-Node-7 jest online.</span></div>' +
                '<h4 class="bw-section">Zarchiwizowane witryny</h4><div class="bw-grid">' +
                card('📰', 'Cyber-Wiadomości', 'Neon City, wydanie wieczorne', 'data-go="' + SITE + '/news_feed.html"') +
                card('🕹️', 'Retro-Arcade', 'Ukryta minigra offline', 'data-go="' + SITE + '/local_arcade"') +
                card('🖥️', 'Panel maszyny', 'Informacje o tym komputerze', 'data-go="about:system"') +
                '</div><h4 class="bw-section">Społeczność</h4><div class="bw-grid">' +
                card('💬', 'EndiCord', 'Dołącz do serwera Discord', 'data-go="' + SITE + '/discord"', 'bw-card-discord') +
                card('▶️', 'Endixendi', 'Kanał na YouTube', 'data-ext="' + YOUTUBE + '"') +
                '</div><p class="web-subtext bw-tip">Wskazówka: wpisz w pasku adresu dowolną frazę, aby przeszukać archiwum, lub adres prawdziwej strony.</p>';
        }
        function pageDiscord() {
            return '<div class="bw-discord"><img class="bw-dc-logo" src="assets/images/logo-dc.png" alt="" onerror="this.hidden=true">' +
                '<h3 class="web-headline-blue">EndiCord - serwer Discord Endixendi</h3>' +
                '<p class="web-subtext">Dołącz do społeczności, porozmawiaj o grach i bądź na bieżąco z nowościami. Zaproszenie otworzy się w nowej karcie Twojej prawdziwej przeglądarki.</p>' +
                '<button type="button" class="bw-btn-discord" data-ext="' + DISCORD + '">💬 Dołącz do serwera</button>' +
                '<p class="bw-dc-url">discord.com/invite/MwGVnXWUaW</p></div>' +
                '<button class="web-back-btn" data-go="' + SITE + '">⬅️ Powrót</button>';
        }
        function pageNews() {
            return '<h3 class="web-headline-pink">Neon City Daily News</h3><hr class="web-news-hr">' +
                '<p class="web-news-text"><strong>[NEWS #1] Wielki wyciek konfiguracji!</strong><br> Haker posługujący się pseudonimem Player_One wykradł pliki konfiguracyjne systemu i umieścił listę cheatów w pliku <code>cheats.txt</code> w Eksploratorze (katalog <code>~/Dokumenty</code>).</p>' +
                '<p class="web-news-text"><strong>[NEWS #2] Audio systemowe podkręcone.</strong><br> Inżynierowie dodali nowy, zapętlony mikser audio działający od 0%. Nowe źródła dźwięków zostały zapisane w sekcji O Systemie.</p>' +
                '<p class="web-news-text"><strong>[NEWS #3] Pingwin w maszynie.</strong><br> GamingOS 3.0 dostał prawdziwą konsolę z potokami i przekierowaniami. Podobno wystarczy wpisać <code>sudo apt install sl</code>, aby usłyszeć parowóz.</p>' +
                '<button class="web-back-btn" data-go="' + SITE + '">⬅️ Powrót</button>';
        }
        function pageArcade() {
            return '<h3 class="web-headline-green">Mini Dino Arcade (Płynna fizyka)</h3>' +
                '<p class="dino-hint">Kliknij w obszar gry lub naciśnij <strong>SPACJĘ</strong>, aby skakać!</p>' +
                '<div id="dino-browser-container" class="dino-game-container"><div id="b-dino" class="dino-character">🦖</div><div id="b-cactus" class="dino-obstacle">🌵</div>' +
                '<div class="dino-floor-line"></div><div id="b-score" class="dino-score-board">Punkty: 0</div>' +
                '<div id="b-gameover" class="dino-gameover-overlay"><span class="dino-gameover-text">GAME OVER</span><button id="b-retry" class="dino-retry-btn">Zagraj ponownie</button></div></div>' +
                '<div class="dino-footer-bar"><button class="web-back-btn" data-go="' + SITE + '">⬅️ Powrót do menu</button><span class="dino-engine-version">Engine: requestAnimationFrame v3.0 (stałe kroki dt)</span></div>';
        }
        function pageSystem() {
            const s = sysStats();
            return '<h3 class="web-headline-blue">Panel maszyny Matrix-Node-7</h3><p class="web-subtext">Dane w czasie rzeczywistym (symulacja).</p><table class="about-table">' +
                [['Nazwa hosta', 'gamingos'], ['System', 'GamingOS 3.0 Penguin Retro'], ['Jądro', '6.8.0-gamingos-retro'], ['CPU', Math.round(s.cpu) + '%'], ['Pamięć', Math.round(s.memUsed) + ' / ' + s.memTotal + ' MiB'],
                    ['Sieć', s.net.connected ? s.net.ssid + ' (' + s.net.ip + ')' : 'brak'], ['Czas pracy', Math.floor(s.uptime / 60) + ' min']].map(r => '<tr><td>' + r[0] + '</td><td>' + esc(r[1]) + '</td></tr>').join('') +
                '</table><button class="web-back-btn" data-go="' + SITE + '">⬅️ Powrót</button>';
        }
        function pageError(icon, title, lines, extra) {
            return '<div class="web-error"><div class="big">' + icon + '</div><h3 class="web-headline-red">' + title + '</h3>' + lines.map(l => '<p>' + l + '</p>').join('') + (extra || '') + '</div>';
        }

        function render(p) {
            Arcade.stop();
            let html, title = p.url;
            const online = netState().connected;
            if (p.kind === 'about') {
                if (p.page === 'blank') { html = ''; title = 'Pusta karta'; }
                else if (p.page === 'system') { html = pageSystem(); title = 'Panel maszyny'; }
                else { html = pageError('🤔', '404 - nie ma takiej strony', ['Wewnętrzna strona <code>' + esc(p.url) + '</code> nie istnieje.'], '<button class="web-back-btn" data-go="' + SITE + '">⬅️ Strona główna</button>'); title = '404'; }
            } else if (!online) {
                html = pageError('📡', 'Brak połączenia z Internetem', ['ERR_INTERNET_DISCONNECTED', 'Włącz Wi-Fi i połącz się z siecią (ikona w zasobniku).'], '<button class="web-back-btn" data-retry="1">⟳ Spróbuj ponownie</button>');
                title = 'Brak połączenia';
            } else if (p.kind === 'search') {
                const q = p.q.toLowerCase();
                const all = [['📰 Cyber-Wiadomości Neon City', SITE + '/news_feed.html', 'wiadomości news cheats haker'], ['🕹️ Retro-Arcade Offline Center', SITE + '/local_arcade', 'arcade gra dino minigra'], ['🖥️ Panel maszyny', 'about:system', 'system maszyna cpu pamięć info'], ['💬 EndiCord (Discord)', SITE + '/discord', 'discord dc czat społeczność serwer endicord endixendi'], ['🏠 Gaming Matrix', SITE, 'matrix start główna']];
                const res = all.filter(r => (r[0] + ' ' + r[2]).toLowerCase().includes(q));
                html = '<h3 class="web-headline-blue">Wyniki dla „' + esc(p.q) + '”</h3>' +
                    (res.length ? '<ul class="web-site-list">' + res.map(r => '<li><button class="web-site-link-btn" data-go="' + r[1] + '">' + r[0] + '</button></li>').join('') + '</ul>' : '<p class="web-subtext">Nic nie znaleziono w lokalnym archiwum.</p>') +
                    '<p class="web-subtext">Chcesz poszukać w prawdziwym Internecie?</p><button class="web-back-btn" data-ext="https://www.google.com/search?q=' + encodeURIComponent(p.q) + '">🔎 Szukaj w Google (nowa karta)</button>';
                title = 'Szukaj: ' + p.q;
            } else if (p.host === SITE) {
                if (p.path === '/' || p.path === '/index.html') { html = pageHome(); title = 'Gaming Matrix'; }
                else if (p.path === '/news_feed.html') { html = pageNews(); title = 'Neon City Daily News'; }
                else if (p.path === '/local_arcade' || p.path === '/arcade') { html = pageArcade(); title = 'Mini Dino Arcade'; }
                else if (p.path === '/discord') { html = pageDiscord(); title = 'EndiCord - Discord'; }
                else { html = pageError('🚧', '404 Not Found', ['Serwer <code>nginx/1.24 (GamingOS)</code> nie znalazł <code>' + esc(p.path) + '</code>.'], '<button class="web-back-btn" data-go="' + SITE + '">⬅️ Strona główna</button>'); title = '404 Not Found'; }
            } else {
                html = pageError('🏖️', 'Piaskownica', ['Strona <strong>' + esc(p.host) + '</strong> jest poza symulowaną siecią Gaming Matrix.', 'W tym systemie nie ładujemy prawdziwych witryn, ale możesz ją otworzyć w nowej karcie swojej przeglądarki.'],
                    '<button class="web-back-btn" data-ext="https://' + esc(p.host + p.path) + '">↗ Otwórz w prawdziwej przeglądarce</button>');
                title = p.host;
            }
            els.page.innerHTML = html;
            els.page.scrollTop = 0;
            els.tabTitle.textContent = title;
            let fav = '🏖️', lock = '🏖️';
            if (p.kind === 'about') { fav = p.page === 'system' ? '🖥️' : p.page === 'blank' ? '📄' : '⚠️'; lock = 'ⓘ'; }
            else if (!online) { fav = '📡'; lock = '📡'; }
            else if (p.kind === 'search') { fav = '🔎'; lock = '🔎'; }
            else if (p.host === SITE) {
                const FAV = { '/': '🌐', '/index.html': '🌐', '/news_feed.html': '📰', '/local_arcade': '🕹️', '/arcade': '🕹️', '/discord': '💬' };
                fav = FAV[p.path] || '🚧'; lock = '🔒';
            }
            els.tabIcon.textContent = fav;
            els.lock.textContent = lock;
            els.url.value = p.url === 'about:blank' ? '' : p.url;
            const box = $('#dino-browser-container', els.page);
            if (box) {
                Arcade.start(box);
                box.addEventListener('click', () => Arcade.jump());
                $('#b-retry', box).addEventListener('click', e => { e.stopPropagation(); Arcade.reset(); });
            }
        }

        function go(input, push) {
            build();
            if (push === undefined) push = true;
            const p = parse(input);
            els.dot.classList.add('loading');
            els.prog.classList.remove('done'); els.prog.classList.add('loading');
            current = p;
            setTimeout(() => {
                els.dot.classList.remove('loading');
                els.prog.classList.remove('loading'); els.prog.classList.add('done');
                setTimeout(() => els.prog.classList.remove('done'), 380);
                render(p);
            }, 300);
            if (push) { hist = hist.slice(0, idx + 1); hist.push(input); idx = hist.length - 1; }
            els.back.disabled = idx <= 0; els.fwd.disabled = idx >= hist.length - 1;
            WM.setTitle('win-browser', 'Cyber Netscape Browser');
        }
        function step(d) {
            const n = idx + d;
            if (n < 0 || n >= hist.length) return;
            idx = n;
            go(hist[idx], false);
            els.back.disabled = idx <= 0; els.fwd.disabled = idx >= hist.length - 1;
        }

        WM.hook('win-browser', {
            beforeOpen() { build(); },
            opened(opts, first) {
                if (opts.url) go(opts.url);
                else if (first || !current) go(SITE);
            },
            closed() { Arcade.stop(); }
        });
        on('net', () => { if (WM.isOpen('win-browser') && current && built) go(current.raw, false); });
        return { go };
    })();

    /* ==========================================================================
       USTAWIENIA
       ========================================================================== */
    const Settings = (function () {
        const root = $('#settings-root');
        const PAGES = [['look', '🎨', 'Wygląd'], ['screen', '🖥️', 'Ekran'], ['sound', '🔊', 'Dźwięk'], ['net', '📶', 'Sieć'], ['power', '🔋', 'Zasilanie'], ['system', '⚙️', 'System'], ['keys', '⌨️', 'Skróty']];
        let page = 'look', selfSet = false;
        const ss = (k, v) => { selfSet = true; setSetting(k, v); selfSet = false; };
        const row = (label, sub, ctl, grow) => h('div', { class: 'st-row' }, h('div', { class: 'lbl' }, label, sub ? h('small', { text: sub }) : null), h('div', { class: 'ctl' + (grow ? ' grow' : '') }, ctl));
        const select = (opts, val, fn) => {
            const s = h('select', { class: 'os-select' }, opts.map(o => h('option', { value: o[0], text: o[1], selected: o[0] === val })));
            s.addEventListener('change', () => fn(s.value));
            return s;
        };

        function pageLook() {
            const f = document.createDocumentFragment();
            f.append(h('h3', { text: 'Wygląd' }), h('h4', { text: 'Tapeta' }));
            const walls = h('div', { class: 'st-walls' });
            WALLPAPERS.forEach(w => walls.append(h('button', { type: 'button', class: 'st-wall' + (settings.wallpaper === w.id ? ' on' : ''), style: 'background:' + w.css, title: w.name, onclick: () => { ss('wallpaper', w.id); render(); } }, h('span', { text: w.name }))));
            f.append(walls);
            f.append(row('Paralaksa tapety', 'Tapeta dynamiczna delikatnie reaguje na ruch myszy', switchEl(settings.wpParallax, v => ss('wpParallax', v))));
            f.append(h('h4', { text: 'Kolor akcentu' }));
            const sw = h('div', { class: 'st-swatches' });
            ACCENT_SWATCHES.forEach(c => sw.append(h('button', { type: 'button', class: 'st-swatch' + (settings.accent.toLowerCase() === c ? ' on' : ''), style: 'background:' + c, 'aria-label': 'Kolor ' + c, onclick: () => { ss('accent', c); render(); } })));
            const picker = h('input', { type: 'color', value: settings.accent, 'aria-label': 'Własny kolor', style: 'width:36px;height:30px;border:0;background:none;padding:0' });
            picker.addEventListener('input', () => ss('accent', picker.value));
            sw.append(picker);
            f.append(sw, h('h4', { text: 'Efekty' }));
            f.append(row('Filtr CRT (linie skanowania)', 'Retro scanlines na całym ekranie', switchEl(settings.scanlines, v => ss('scanlines', v))));
            f.append(row('Rozmycie tła okien', 'Efekt szkła; wyłącz na słabszych telefonach', switchEl(settings.blur, v => ss('blur', v))));
            f.append(row('Animacje', 'Otwieranie okien, powiadomienia', switchEl(settings.animations, v => ss('animations', v))));
            f.append(h('h4', { text: 'Pulpit' }));
            f.append(row('Rozmiar ikon', '', select([['small', 'Małe'], ['normal', 'Normalne'], ['large', 'Duże']], settings.iconSize, v => ss('iconSize', v))));
            f.append(row('Położenie panelu', 'Pasek zadań na dole lub u góry ekranu', select([['bottom', 'Na dole'], ['top', 'U góry']], settings.panel, v => { ss('panel', v); setTimeout(() => WM.fit(), 50); })));
            return f;
        }
        function pageScreen() {
            const f = document.createDocumentFragment();
            f.append(h('h3', { text: 'Ekran' }));
            const br = h('input', { type: 'range', class: 'os-range', min: '20', max: '100', value: String(settings.brightness), 'aria-label': 'Jasność' });
            br.addEventListener('input', () => ss('brightness', Number(br.value)));
            f.append(row('Jasność', 'Przyciemnia obraz systemu', br, true));
            f.append(row('Światło nocne', 'Ciepłe barwy wieczorem', switchEl(settings.nightLight, v => ss('nightLight', v))));
            f.append(row('Rozdzielczość', window.innerWidth + ' × ' + window.innerHeight + ' px (dopasowana do okna przeglądarki)', null));
            return f;
        }
        function pageSound() {
            const f = document.createDocumentFragment();
            f.append(h('h3', { text: 'Dźwięk' }));
            f.append(row('Dźwięki systemowe', 'Start i zamykanie systemu', switchEl(settings.sounds, v => ss('sounds', v))));
            const sl = h('input', { type: 'range', class: 'os-range', min: '0', max: '100', value: String(volume), 'aria-label': 'Głośność' });
            sl.addEventListener('input', () => { setVolume(Number(sl.value)); });
            f.append(row('Głośność główna', 'Mikser działa od 0%', sl, true));
            f.append(row('Wyciszenie', '', switchEl(muted, v => setMuted(v))));
            return f;
        }
        function pageNet() {
            const f = document.createDocumentFragment();
            f.append(h('h3', { text: 'Sieć' }));
            const st = netState();
            f.append(row('Wi-Fi', settings.wifi ? (st.connected ? 'Połączono z ' + st.ssid + ' · ' + st.ip : 'Brak połączenia') : 'Wyłączone', switchEl(settings.wifi, v => { setWifi(v); render(); })));
            f.append(h('h4', { text: 'Dostępne sieci' }));
            const list = h('div');
            f.append(list);
            netList(list);
            return f;
        }
        function pagePower() {
            const f = document.createDocumentFragment();
            f.append(h('h3', { text: 'Zasilanie' }));
            f.append(row('Poziom baterii', batText() + (battery.real ? '' : ' (symulacja)'), h('b', { text: battery.level + '%' })));
            const seg = h('div', { class: 'pop-seg', style: 'min-width:260px' });
            [['saver', '🌱 Oszczędny'], ['balanced', '⚖️ Zrównoważony'], ['ultra', '🚀 Ultra']].forEach(p => seg.append(h('button', { type: 'button', class: settings.profile === p[0] ? 'on' : '', text: p[1], onclick: () => { ss('profile', p[0]); render(); } })));
            f.append(row('Profil zasilania', 'Wpływa na symulowane obciążenie CPU', seg));
            return f;
        }
        function pageSystem() {
            const f = document.createDocumentFragment();
            f.append(h('h3', { text: 'System' }));
            f.append(row('Ekran startowy (boot)', 'Pokazuj BIOS, GRUB i log jądra przy uruchamianiu', switchEl(settings.bootScreen, v => ss('bootScreen', v))));
            f.append(row('Ekran logowania', 'Wymagaj kliknięcia „Zaloguj” po uruchomieniu', switchEl(settings.loginScreen, v => ss('loginScreen', v))));
            f.append(row('Układ klawiatury', 'Tylko etykieta w zasobniku', select([['PL', 'Polski (programisty)'], ['EN', 'English (US)']], settings.layout, v => ss('layout', v))));
            const s = sysStats();
            const tbl = h('table', { class: 'st-info' });
            [['Nazwa urządzenia', 'gamingos'], ['System', 'GamingOS 3.0 "Penguin Retro"'], ['Jądro', 'Linux 6.8.0-gamingos-retro'], ['Procesor', 'Endix Cyber-Core i9-9999K × ' + s.cores],
                ['Pamięć RAM', (s.memTotal / 1024) + ' GiB'], ['Karta graficzna', 'Retro RTX 9090 Ti'], ['Czas pracy', Math.floor(s.uptime / 60) + ' min']].forEach(r => tbl.append(h('tr', null, h('td', { text: r[0] }), h('td', { text: r[1] }))));
            f.append(h('h4', { text: 'Informacje' }), tbl);
            f.append(h('h4', { text: 'Akcje' }));
            f.append(h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' },
                h('button', { type: 'button', class: 'os-btn', text: 'ℹ️ O systemie', onclick: () => openApp('about') }),
                h('button', { type: 'button', class: 'os-btn', text: '🔄 Uruchom ponownie', onclick: () => reboot() }),
                h('button', { type: 'button', class: 'os-btn danger', text: '♻️ Przywróć ustawienia fabryczne', onclick: factoryReset })));
            return f;
        }
        function pageKeys() {
            const f = document.createDocumentFragment();
            f.append(h('h3', { text: 'Skróty klawiszowe' }));
            [['Ctrl + Alt + T', 'Konsola'], ['Ctrl + Alt + F', 'Pliki'], ['Ctrl + Alt + L', 'Zablokuj ekran'], ['Ctrl + Alt + D', 'Pokaż pulpit'], ['Ctrl + S', 'Zapisz w Notatniku'], ['Esc', 'Zamknij menu i okienka'], ['Przeciągnij okno do krawędzi', 'Przyciągnij do połowy ekranu lub maksymalizuj'], ['Dwuklik na belce okna', 'Maksymalizuj / przywróć']]
                .forEach(k => f.append(row(k[1], '', h('kbd', { text: k[0] }))));
            return f;
        }
        const PAGEFN = { look: pageLook, screen: pageScreen, sound: pageSound, net: pageNet, power: pagePower, system: pageSystem, keys: pageKeys };

        async function factoryReset() {
            if (!(await osConfirm('Przywrócić ustawienia fabryczne?', 'Ustawienia, pliki użytkownika i historia konsoli zostaną usunięte, a system uruchomi się ponownie.', 'Przywróć', true))) return;
            store.remove('gamingOS_settings'); store.remove('gamingOS_hist'); store.remove('gamingOS_note');
            FS.reset();
            FS.flush();
            reboot();
        }

        function render() {
            root.innerHTML = '';
            const nav = h('div', { class: 'st-nav' });
            PAGES.forEach(p => nav.append(h('button', { type: 'button', class: page === p[0] ? 'on' : '', onclick: () => { page = p[0]; render(); } }, h('span', { text: p[1] }), h('span', { class: 'tx', text: p[2] }))));
            const content = h('div', { class: 'st-page' });
            content.append(PAGEFN[page]());
            root.append(h('div', { class: 'st-layout' }, nav, content));
        }
        on('settings', () => { if (!selfSet && WM.isOpen('win-settings')) render(); });
        on('net', () => { if (WM.isOpen('win-settings') && page === 'net') render(); });
        WM.hook('win-settings', { beforeOpen(opts) { if (opts.page && PAGEFN[opts.page]) page = opts.page; }, opened() { render(); } });
        return {};
    })();

    /* ==========================================================================
       MONITOR SYSTEMU
       ========================================================================== */
    const Monitor = (function () {
        const root = $('#monitor-root');
        let tab = 'proc', selPid = null, built = false;
        const els = {};

        function spark(values, max, color) {
            const w = 240, hh = 80, step = w / (HIST - 1), n = values.length;
            const pts = values.map((v, i) => ((w - (n - 1 - i) * step).toFixed(1)) + ',' + (hh - clamp(v / max, 0, 1) * (hh - 4) - 2).toFixed(1));
            const x0 = (w - (n - 1) * step).toFixed(1);
            return '<svg viewBox="0 0 ' + w + ' ' + hh + '" preserveAspectRatio="none"><polyline fill="none" stroke="' + color + '" stroke-width="1.6" points="' + pts.join(' ') + '"/>' +
                (n > 1 ? '<polygon fill="' + color + '" opacity="0.18" points="' + x0 + ',' + hh + ' ' + pts.join(' ') + ' ' + w + ',' + hh + '"/>' : '') + '</svg>';
        }
        function build() {
            if (built) return;
            built = true;
            els.tabs = h('div', { class: 'mon-tabs' },
                h('button', { type: 'button', 'data-t': 'proc', text: '📋 Procesy' }), h('button', { type: 'button', 'data-t': 'res', text: '📈 Zasoby' }));
            els.tabs.addEventListener('click', e => { const b = e.target.closest('[data-t]'); if (b) { tab = b.dataset.t; draw(); } });
            els.body = h('div', { class: 'mon-body' });
            els.kill = h('button', { type: 'button', class: 'os-btn danger', text: '⛔ Zakończ proces', onclick: killSel });
            els.info = h('span', { class: 'sp' });
            els.foot = h('div', { class: 'mon-foot' }, els.info, els.kill);
            root.append(els.tabs, els.body, els.foot);
        }
        function killSel() {
            if (selPid === null) return;
            const res = osApi.kill(selPid);
            if (res === 'denied') notify({ icon: '⛔', title: 'Operacja niedozwolona', body: 'Nie można zakończyć procesu systemowego.' });
            selPid = null; draw();
        }
        function procRows() {
            const list = procs().sort((a, b) => b.cpu - a.cpu);
            return list.map(p => '<tr data-pid="' + p.pid + '" class="' + (p.pid === selPid ? 'sel' : '') + '"><td>' + esc(p.name) + '</td><td>' + p.user + '</td><td class="r">' + p.pid + '</td><td class="r">' + p.cpu.toFixed(1) + '%</td><td class="r">' + (p.mem * 164).toFixed(0) + ' MB</td></tr>').join('');
        }
        function draw() {
            if (!built) return;
            $$('[data-t]', els.tabs).forEach(b => b.classList.toggle('on', b.dataset.t === tab));
            els.kill.hidden = tab !== 'proc';
            if (tab === 'proc') {
                els.body.innerHTML = '<table class="mon-table"><thead><tr><th>Proces</th><th>Użytkownik</th><th class="r">PID</th><th class="r">CPU</th><th class="r">Pamięć</th></tr></thead><tbody>' + procRows() + '</tbody></table>';
                $('tbody', els.body).addEventListener('click', e => { const tr = e.target.closest('tr'); if (!tr) return; selPid = Number(tr.dataset.pid); $$('tr', tr.parentElement).forEach(x => x.classList.toggle('sel', x === tr)); });
            } else {
                els.body.innerHTML = '<div class="mon-graphs"></div>';
                paintRes();
            }
            updateInfo();
        }
        function paintRes() {
            const g = $('.mon-graphs', els.body);
            if (!g) return;
            const H = metrics.hist;
            const card = (t, val, svg, sub) => '<div class="mon-card"><h5><span>' + t + '</span><span>' + val + '</span></h5>' + svg + '<div class="sub">' + sub + '</div></div>';
            g.innerHTML = card('Procesor', Math.round(metrics.cpu) + '%', spark(H.cpu, 100, '#39ff14'), (navigator.hardwareConcurrency || 8) + ' wątków · Endix Cyber-Core i9-9999K') +
                card('Pamięć', Math.round(metrics.mem) + ' MiB', spark(H.mem, 100, '#00aaff'), 'z ' + MEM_TOTAL + ' MiB (' + Math.round(metrics.mem / MEM_TOTAL * 100) + '%)') +
                card('Sieć', '↓ ' + Math.round(metrics.down) + ' kB/s', spark(H.down, 600, '#ff9f1c'), '↑ ' + Math.round(metrics.up) + ' kB/s · ' + (netState().connected ? netState().ssid : 'brak połączenia')) +
                card('Karta graficzna', Math.round(metrics.gpu) + '%', spark(H.gpu, 100, '#ff006e'), 'Retro RTX 9090 Ti');
        }
        function updateInfo() {
            els.info.textContent = 'CPU ' + Math.round(metrics.cpu) + '% · RAM ' + Math.round(metrics.mem / MEM_TOTAL * 100) + '% · procesów: ' + procs().length;
        }
        on('metrics', () => {
            if (!built || !WM.isOpen('win-monitor') || WM.el('win-monitor').style.display === 'none') return;
            if (tab === 'proc') {
                const tb = $('tbody', els.body);
                if (tb) tb.innerHTML = procRows();
            } else paintRes();
            updateInfo();
        });
        on('wm', () => { if (built && WM.isOpen('win-monitor') && tab === 'proc') { const tb = $('tbody', els.body); if (tb) tb.innerHTML = procRows(); } });
        WM.hook('win-monitor', { beforeOpen() { build(); }, opened() { draw(); } });
        return {};
    })();

    /* ==========================================================================
       KALKULATOR
       ========================================================================== */
    const Calc = (function () {
        const root = $('#calc-root');
        let expr = '', last = '', justEval = false;
        const KEYS = [['C', 'fn'], ['⌫', 'fn'], ['%', 'op'], ['÷', 'op'], ['7'], ['8'], ['9'], ['×', 'op'], ['4'], ['5'], ['6'], ['−', 'op'], ['1'], ['2'], ['3'], ['+', 'op'], ['±'], ['0'], ['.'], ['=', 'eq']];
        let exprEl, valEl;
        function show() { exprEl.textContent = last; valEl.textContent = expr || '0'; }
        function press(k) {
            const isOp = ['+', '−', '×', '÷'].includes(k);
            if (k === 'C') { expr = ''; last = ''; justEval = false; }
            else if (k === '⌫') { expr = expr.slice(0, -1); justEval = false; }
            else if (k === '=') {
                if (!expr) return;
                try { const r = Shell.evalMath(expr.replace(/−/g, '-')); last = expr + ' ='; expr = String(r); justEval = true; }
                catch (e) { last = expr + ' ='; expr = 'Błąd'; justEval = true; }
            } else if (k === '±') {
                const m = /(-?[\d.]+)$/.exec(expr);
                if (m) expr = expr.slice(0, m.index) + (m[1][0] === '-' ? m[1].slice(1) : '-' + m[1]);
            } else {
                if (expr === 'Błąd') expr = '';
                if (justEval && !isOp && k !== '%') expr = '';
                justEval = false;
                if (isOp && !expr) { if (k === '−') expr = '-'; return show(); }
                if (isOp && /[+−×÷]$/.test(expr)) expr = expr.slice(0, -1);
                if (k === '.' && /\.\d*$/.test(expr)) return;
                expr += k;
            }
            show();
        }
        const build = () => {
            exprEl = h('div', { class: 'calc-expr' }); valEl = h('div', { class: 'calc-val' });
            const keys = h('div', { class: 'calc-keys' });
            KEYS.forEach(k => keys.append(h('button', { type: 'button', class: k[1] || '', text: k[0], onclick: () => press(k[0]) })));
            root.append(h('div', { class: 'calc-wrap' }, h('div', { class: 'calc-screen' }, exprEl, valEl), keys));
            show();
        };
        build();
        function key(e) {
            if (!WM.isActive('win-calc') || e.ctrlKey || e.altKey || e.metaKey) return false;
            const map = { '*': '×', '/': '÷', '-': '−', Enter: '=', '=': '=', Backspace: '⌫', Escape: 'C', Delete: 'C', ',': '.' };
            const k = map[e.key] || (/^[0-9.+%]$/.test(e.key) ? e.key : null);
            if (!k) return false;
            e.preventDefault(); press(k);
            return true;
        }
        return { key };
    })();

    /* ==========================================================================
       O SYSTEMIE
       ========================================================================== */
    const About = (function () {
        function fill() {
            const s = sysStats();
            const t = $('#about-table');
            t.innerHTML = '';
            [['System', 'GamingOS 3.0 "Penguin Retro"'], ['Jądro', 'Linux 6.8.0-gamingos-retro (x86_64)'], ['Procesor', 'Endix Cyber-Core i9-9999K × ' + s.cores + ' @ 5.2 GHz'], ['Pamięć', (s.memTotal / 1024) + ' GiB'],
                ['Grafika', 'Retro RTX 9090 Ti'], ['Rozdzielczość', s.width + ' × ' + s.height], ['Czas pracy', Math.floor(s.uptime / 60) + ' min'], ['Przeglądarka', (navigator.userAgent.match(/(Firefox|Edg|Chrome|Safari)\/[\d.]+/) || ['nieznana'])[0]]]
                .forEach(r => t.append(h('tr', null, h('td', { text: r[0] }), h('td', { text: r[1] }))));
        }
        WM.hook('win-about', { opened() { fill(); } });
        return {};
    })();

    /* ==========================================================================
       MULTIMEDIA: odtwarzacz muzyki, odtwarzacz wideo, zdjęcia
       Źródła: (1) pliki strony widoczne w ~/Muzyka, ~/Wideo, ~/Obrazy (manifest SITE_MEDIA w pc-fs.js),
               (2) pliki i foldery z komputera użytkownika (wybór lub przeciągnięcie) - dostępne do odświeżenia strony.
       ========================================================================== */
    const MediaApps = (function () {
        const KIND = {
            audio: /\.(mp3|wav|ogg|oga|m4a|aac|flac|opus)$/i,
            video: /\.(mp4|webm|ogv|mov|m4v|mkv)$/i,
            image: /\.(png|jpe?g|gif|webp|bmp|svg|avif)$/i
        };
        const DIRS = { audio: FS.HOME + '/Muzyka', video: FS.HOME + '/Wideo', image: FS.HOME + '/Obrazy' };
        const ACCEPT = { audio: 'audio/*,.mp3,.wav,.ogg,.m4a,.flac,.aac', video: 'video/*,.mp4,.webm,.mkv,.mov,.ogv', image: 'image/*' };
        const sess = { audio: [], video: [], image: [] };
        const extra = { audio: [], video: [], image: [] };
        let seq = 0;

        function kindOf(name, type) {
            type = type || '';
            if (type.indexOf('audio/') === 0) return 'audio';
            if (type.indexOf('video/') === 0) return 'video';
            if (type.indexOf('image/') === 0) return 'image';
            const n = String(name || '');
            return KIND.audio.test(n) ? 'audio' : KIND.video.test(n) ? 'video' : KIND.image.test(n) ? 'image' : null;
        }
        const fmtTime = s => { if (!isFinite(s) || s < 0) return '0:00'; s = Math.floor(s); return Math.floor(s / 60) + ':' + pad(s % 60); };
        const baseName = n => String(n).replace(/\.[^.]+$/, '');

        function systemItems(kind) {
            const out = [];
            (function rec(dir, depth) {
                let list;
                try { list = FS.list(dir); } catch (e) { return; }
                list.forEach(e => {
                    if (e.type === 'dir') rec(e.path, depth + 1);
                    else if (e.url && KIND[kind].test(e.name)) out.push({ id: 'v:' + e.path, name: e.name, url: e.url, size: e.size, source: 'system', path: e.path, depth });
                });
            })(DIRS[kind], 0);
            return out.sort((a, b) => a.depth - b.depth);   // najpierw pliki z głównego folderu, potem z podfolderów
        }
        function lib(kind) {
            const ids = new Set(), out = [];
            [sess[kind], systemItems(kind), extra[kind]].forEach(arr => arr.forEach(it => { if (!ids.has(it.id)) { ids.add(it.id); out.push(it); } }));
            return out;
        }
        function ensureItem(kind, item) { if (!lib(kind).some(x => x.id === item.id)) extra[kind].push(item); }

        function pick(kind, dir) {
            return new Promise(resolve => {
                const inp = h('input', { type: 'file', multiple: true, accept: dir ? '' : ACCEPT[kind], style: 'display:none' });
                if (dir) inp.setAttribute('webkitdirectory', '');
                inp.addEventListener('change', () => { resolve(Array.from(inp.files)); inp.remove(); });
                inp.addEventListener('cancel', () => { resolve([]); inp.remove(); });
                document.body.append(inp);
                inp.click();
            });
        }

        function importFiles(files, prefer) {
            const got = { audio: [], video: [], image: [] };
            files.forEach(f => {
                const k = kindOf(f.name, f.type);
                if (!k) return;
                const it = { id: 's' + (++seq), name: f.name, url: URL.createObjectURL(f), size: f.size, source: 'pc' };
                sess[k].push(it); got[k].push(it);
            });
            const names = { audio: 'utworów', video: 'filmów', image: 'zdjęć' };
            const parts = ['audio', 'video', 'image'].filter(k => got[k].length).map(k => got[k].length + ' ' + names[k]);
            if (!parts.length) { notify({ icon: '⚠️', title: 'Brak obsługiwanych plików', body: 'Obsługuję muzykę (mp3, wav, ogg…), wideo (mp4, webm…) i zdjęcia.' }); return got; }
            notify({ icon: '📥', title: 'Wczytano z komputera', body: parts.join(', ') });
            const target = (prefer && got[prefer].length) ? prefer : ['audio', 'video', 'image'].find(k => got[k].length);
            if (target === 'audio') { WM.open('win-music'); Music.play(got.audio[0].id); }
            else if (target === 'video') { WM.open('win-video'); Video.play(got.video[0].id); }
            else { WM.open('win-photos'); Photos.show(got.image[0].id); }
            Music.refresh(); Video.refresh(); Photos.refresh();
            return got;
        }

        function open(path) {
            let st;
            try { st = FS.stat(path); } catch (e) { fsError('Nie można otworzyć', e); return; }
            const kind = kindOf(st.name);
            if (!kind || !st.url) { notify({ icon: '📦', title: 'Plik binarny', body: st.name + ' nie ma podglądu w tym systemie.' }); return; }
            const item = { id: 'v:' + path, name: st.name, url: st.url, size: st.size, source: 'system', path };
            ensureItem(kind, item);
            if (kind === 'audio') { WM.open('win-music'); Music.play(item.id); }
            else if (kind === 'video') { WM.open('win-video'); Video.play(item.id); }
            else { WM.open('win-photos'); Photos.show(item.id); }
        }

        function removeSession(kind, id) {
            const i = sess[kind].findIndex(x => x.id === id);
            if (i >= 0) { try { URL.revokeObjectURL(sess[kind][i].url); } catch (e) { /* */ } sess[kind].splice(i, 1); }
            const j = extra[kind].findIndex(x => x.id === id);
            if (j >= 0) extra[kind].splice(j, 1);
        }
        function clearSession(kind) { sess[kind].slice().forEach(x => removeSession(kind, x.id)); }

        const btn = (txt, title, fn, cls) => h('button', { type: 'button', class: cls || '', title, 'aria-label': title, text: txt, onclick: fn });

        /* ---------------- ODTWARZACZ MUZYKI ---------------- */
        const Music = (function () {
            const root = $('#music-root');
            const audio = new Audio();
            audio.preload = 'metadata';
            let built = false, cur = null, shuffle = false, repeat = 'off', graph = null, raf = 0, seeking = false, accent = '#00aaff', accT = 0;
            const els = {};

            function build() {
                if (built) return;
                built = true;
                els.canvas = h('canvas', { class: 'mu-vis' });
                els.title = h('div', { class: 'mu-title', text: 'Nic nie odtwarzam' });
                els.sub = h('div', { class: 'mu-sub', text: 'Wybierz utwór z listy lub otwórz pliki z komputera' });
                els.cur = h('span', { text: '0:00' });
                els.dur = h('span', { text: '0:00' });
                els.seek = h('input', { type: 'range', class: 'os-range', min: '0', max: '1000', value: '0', 'aria-label': 'Pozycja utworu' });
                els.play = btn('▶', 'Odtwarzaj / pauza (Spacja)', toggle, 'big');
                els.shuffle = btn('🔀', 'Losowo', () => { shuffle = !shuffle; els.shuffle.classList.toggle('on', shuffle); });
                els.repeat = btn('🔁', 'Powtarzanie: wyłączone', () => {
                    repeat = repeat === 'off' ? 'all' : repeat === 'all' ? 'one' : 'off';
                    els.repeat.textContent = repeat === 'one' ? '🔂' : '🔁';
                    els.repeat.classList.toggle('on', repeat !== 'off');
                    els.repeat.title = 'Powtarzanie: ' + (repeat === 'off' ? 'wyłączone' : repeat === 'all' ? 'wszystkie' : 'jeden utwór');
                });
                els.vol = h('input', { type: 'range', class: 'os-range', min: '0', max: '100', value: '70', 'aria-label': 'Głośność odtwarzacza' });
                audio.volume = 0.7;
                els.vol.addEventListener('input', () => { audio.volume = els.vol.value / 100; });
                els.list = h('div', { class: 'mu-list' });
                els.seek.addEventListener('input', () => { seeking = true; if (isFinite(audio.duration)) els.cur.textContent = fmtTime(els.seek.value / 1000 * audio.duration); });
                els.seek.addEventListener('change', () => { if (isFinite(audio.duration)) audio.currentTime = els.seek.value / 1000 * audio.duration; seeking = false; });
                audio.addEventListener('timeupdate', () => {
                    if (seeking || !isFinite(audio.duration) || !audio.duration) return;
                    els.seek.value = String(audio.currentTime / audio.duration * 1000);
                    els.cur.textContent = fmtTime(audio.currentTime);
                });
                audio.addEventListener('loadedmetadata', () => { els.dur.textContent = fmtTime(audio.duration); });
                audio.addEventListener('play', () => { els.play.textContent = '⏸'; titleBar(); startVis(); });
                audio.addEventListener('pause', () => { els.play.textContent = '▶'; titleBar(); startVis(); });
                audio.addEventListener('ended', onEnded);
                audio.addEventListener('error', () => { const t = lib('audio').find(x => x.id === cur); if (cur) notify({ icon: '⚠️', title: 'Nie można odtworzyć', body: (t ? t.name : 'plik') + ' - nieobsługiwany format lub brak pliku.' }); });

                root.append(h('div', { class: 'mu-wrap' },
                    h('div', { class: 'mu-top' }, els.canvas, els.title, els.sub,
                        h('div', { class: 'mu-seek' }, els.cur, els.seek, els.dur),
                        h('div', { class: 'mu-btns' }, els.shuffle, btn('⏮', 'Poprzedni', () => step(-1)), els.play, btn('⏭', 'Następny', () => step(1)), els.repeat,
                            h('span', { class: 'mu-vol' }, h('span', { text: '🔊' }), els.vol))),
                    els.list,
                    h('div', { class: 'mu-foot' },
                        btn('📂 Otwórz pliki…', 'Wczytaj pliki audio z komputera', async () => { const f = await pick('audio', false); if (f.length) importFiles(f, 'audio'); }, 'os-btn'),
                        btn('📁 Otwórz folder…', 'Wczytaj cały folder z komputera', async () => { const f = await pick('audio', true); if (f.length) importFiles(f, 'audio'); }, 'os-btn'),
                        btn('🗑 Usuń wczytane z komputera', 'Usuń z listy pliki wczytane z komputera', () => { clearSession('audio'); refresh(); }, 'os-btn'))));
                refresh();
            }

            function titleBar() {
                const t = lib('audio').find(x => x.id === cur);
                WM.setTitle('win-music', t ? (audio.paused ? '⏸ ' : '▶ ') + baseName(t.name) + ' - Muzyka' : 'Odtwarzacz muzyki');
            }

            function refresh() {
                if (!built) return;
                const items = lib('audio');
                els.list.innerHTML = '';
                if (!items.length) { els.list.append(h('div', { class: 'mu-empty', text: 'Brak utworów. Otwórz pliki z komputera lub przeciągnij je na okno.' })); return; }
                items.forEach((t, i) => {
                    const row = h('div', { class: 'mu-item' + (t.id === cur ? ' cur' : ''), title: t.path ? t.path.replace(FS.HOME, '~') : t.name },
                        h('span', { class: 'mi', text: t.id === cur && !audio.paused ? '▶' : String(i + 1) }),
                        h('span', { class: 'mn', text: baseName(t.name) }),
                        h('span', { class: 'ms', text: t.source === 'pc' ? '💻 z komputera' : '🖥️ system' }),
                        t.source === 'pc' ? h('button', { class: 'mx', type: 'button', title: 'Usuń z listy', 'aria-label': 'Usuń z listy', text: '✕', onclick: e => { e.stopPropagation(); if (t.id === cur) { audio.pause(); cur = null; } removeSession('audio', t.id); refresh(); } }) : null);
                    row.addEventListener('click', () => play(t.id));
                    els.list.append(row);
                });
                const curRow = $('.mu-item.cur', els.list);
                if (curRow) curRow.scrollIntoView({ block: 'nearest' });
            }

            function now(t) {
                els.title.textContent = baseName(t.name);
                els.sub.textContent = t.source === 'pc' ? 'Wczytano z komputera' : 'System: ' + FS.dirname(t.path).replace(FS.HOME, '~');
                if ('mediaSession' in navigator && window.MediaMetadata) {
                    try {
                        navigator.mediaSession.metadata = new MediaMetadata({ title: baseName(t.name), artist: 'GamingOS', album: 'Biblioteka' });
                        navigator.mediaSession.setActionHandler('play', () => audio.play());
                        navigator.mediaSession.setActionHandler('pause', () => audio.pause());
                        navigator.mediaSession.setActionHandler('previoustrack', () => step(-1));
                        navigator.mediaSession.setActionHandler('nexttrack', () => step(1));
                    } catch (e) { /* brak wsparcia */ }
                }
            }

            function ensureGraph() {
                if (graph === null) {
                    graph = false;
                    // Na file:// pliki z assets są "cross-origin" i MediaElementSource daje ciszę - wtedy bez wizualizatora audio
                    if (location.protocol !== 'file:') {
                        try {
                            const AC = window.AudioContext || window.webkitAudioContext;
                            const ctx = new AC();
                            const src = ctx.createMediaElementSource(audio);
                            const an = ctx.createAnalyser();
                            an.fftSize = 128; an.smoothingTimeConstant = 0.8;
                            src.connect(an); an.connect(ctx.destination);
                            graph = { ctx, an, data: new Uint8Array(an.frequencyBinCount) };
                        } catch (e) { graph = false; }
                    }
                }
                if (graph && graph.ctx.state === 'suspended') graph.ctx.resume();
            }

            function play(id) {
                build();
                const t = lib('audio').find(x => x.id === id);
                if (!t) return;
                cur = id;
                audio.src = t.url;
                ensureGraph();
                const p = audio.play();
                if (p && p.catch) p.catch(e => { if (e && e.name !== 'AbortError') notify({ icon: '⚠️', title: 'Nie można odtworzyć', body: t.name }); });
                now(t); refresh(); titleBar();
            }
            function toggle() {
                build();
                if (!cur) { const first = lib('audio')[0]; if (first) play(first.id); return; }
                if (audio.paused) { ensureGraph(); audio.play().catch(() => {}); } else audio.pause();
            }
            function step(dir) {
                const items = lib('audio');
                if (!items.length) return;
                let i = items.findIndex(x => x.id === cur);
                if (shuffle && items.length > 1) { let n; do { n = Math.floor(Math.random() * items.length); } while (n === i); i = n; }
                else {
                    i += dir;
                    if (i >= items.length || i < 0) {
                        if (repeat === 'all' || dir < 0) i = (i + items.length) % items.length;
                        else { audio.pause(); audio.currentTime = 0; refresh(); return; }
                    }
                }
                play(items[i].id);
            }
            function onEnded() {
                if (repeat === 'one') { audio.currentTime = 0; audio.play().catch(() => {}); return; }
                step(1);
            }

            function visFrame(ts) {
                raf = 0;
                const w = WM.el('win-music');
                if (!built || !w || w.style.display === 'none') return;
                const c = els.canvas, dpr = window.devicePixelRatio || 1;
                const cw = c.clientWidth, ch = c.clientHeight;
                if (!cw || !ch) return;
                if (c.width !== Math.round(cw * dpr)) { c.width = Math.round(cw * dpr); c.height = Math.round(ch * dpr); }
                if (ts - accT > 800) { accent = getComputedStyle(document.body).getPropertyValue('--os-accent').trim() || accent; accT = ts; }
                const g = c.getContext('2d');
                g.setTransform(dpr, 0, 0, dpr, 0, 0);
                g.clearRect(0, 0, cw, ch);
                const N = 40, bw = cw / N, playing = !audio.paused;
                if (graph && playing) graph.an.getByteFrequencyData(graph.data);
                g.fillStyle = accent;
                for (let i = 0; i < N; i++) {
                    let v;
                    if (!playing) v = 0.04;
                    else if (graph) v = graph.data[Math.floor(i / N * graph.data.length * 0.8)] / 255;
                    else v = 0.35 + 0.3 * Math.sin(ts / 220 + i * 0.5);
                    const bh = Math.max(2, v * ch * 0.95);
                    g.globalAlpha = 0.5 + 0.5 * v;
                    g.fillRect(i * bw + 1, ch - bh, bw - 2, bh);
                }
                g.globalAlpha = 1;
                if (playing) raf = requestAnimationFrame(visFrame);
            }
            function startVis() { if (!raf && built) raf = requestAnimationFrame(visFrame); }

            function key(e) {
                const k = e.key;
                if (k === ' ') { toggle(); return true; }
                if (k === 'ArrowRight' && isFinite(audio.duration)) { audio.currentTime = Math.min(audio.duration, audio.currentTime + 5); return true; }
                if (k === 'ArrowLeft') { audio.currentTime = Math.max(0, audio.currentTime - 5); return true; }
                if (k.toLowerCase() === 'n') { step(1); return true; }
                if (k.toLowerCase() === 'p') { step(-1); return true; }
                return false;
            }

            WM.hook('win-music', {
                beforeOpen() { build(); },
                opened() { refresh(); startVis(); },
                closed() { audio.pause(); WM.setTitle('win-music', 'Odtwarzacz muzyki'); }
            });
            return { play, refresh, key, isPlaying: () => !audio.paused };
        })();

        /* ---------------- ODTWARZACZ WIDEO ---------------- */
        const Video = (function () {
            const root = $('#video-root');
            const v = h('video', { class: 'vd-video', playsinline: true, preload: 'metadata' });
            let built = false, cur = null, hideT = 0, seeking = false, sideOpen = true;
            const els = {};

            function fs() {
                const st = els.stage;
                if (document.fullscreenElement) { document.exitFullscreen(); return; }
                if (st.requestFullscreen) st.requestFullscreen().catch(() => {});
                else if (v.webkitEnterFullscreen) v.webkitEnterFullscreen();
            }
            function showCtl() {
                els.ctl.classList.remove('hide');
                clearTimeout(hideT);
                if (!v.paused && cur) hideT = setTimeout(() => els.ctl.classList.add('hide'), 2600);
            }

            function build() {
                if (built) return;
                built = true;
                els.empty = h('div', { class: 'vd-empty' }, h('div', { class: 'big', text: '🎬' }),
                    h('div', { text: 'Przeciągnij tu film albo otwórz go z komputera' }),
                    h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;justify-content:center' },
                        btn('📂 Otwórz plik wideo…', 'Wczytaj film', async () => { const f = await pick('video', false); if (f.length) importFiles(f, 'video'); }, 'os-btn primary'),
                        btn('📁 Otwórz folder…', 'Wczytaj folder z filmami', async () => { const f = await pick('video', true); if (f.length) importFiles(f, 'video'); }, 'os-btn')),
                    h('small', { text: 'Obsługa formatów zależy od przeglądarki (MP4/H.264 i WebM działają niemal wszędzie).' }));
                els.cur = h('span', { text: '0:00' });
                els.dur = h('span', { text: '0:00' });
                els.seek = h('input', { type: 'range', class: 'os-range', min: '0', max: '1000', value: '0', 'aria-label': 'Pozycja filmu' });
                els.play = btn('▶', 'Odtwarzaj / pauza (Spacja)', toggle, 'md-btn');
                els.vol = h('input', { type: 'range', class: 'os-range vol', min: '0', max: '100', value: '80', 'aria-label': 'Głośność' });
                v.volume = 0.8;
                els.vol.addEventListener('input', () => { v.volume = els.vol.value / 100; v.muted = false; });
                els.speed = h('select', { class: 'os-select', 'aria-label': 'Prędkość' }, [0.5, 0.75, 1, 1.25, 1.5, 2].map(x => h('option', { value: String(x), text: x + '×', selected: x === 1 })));
                els.speed.addEventListener('change', () => { v.playbackRate = Number(els.speed.value); });
                els.loop = btn('🔁', 'Zapętl', () => { v.loop = !v.loop; els.loop.classList.toggle('on', v.loop); }, 'md-btn');
                els.ctl = h('div', { class: 'vd-controls' },
                    h('div', { class: 'vd-row' }, els.cur, els.seek, els.dur),
                    h('div', { class: 'vd-row' }, btn('⏮', 'Poprzedni', () => step(-1), 'md-btn'), els.play, btn('⏭', 'Następny', () => step(1), 'md-btn'),
                        h('span', { style: 'flex:1' }), h('span', { text: '🔊' }), els.vol, els.speed, els.loop,
                        btn('⛶', 'Pełny ekran (F)', fs, 'md-btn'), btn('☰', 'Lista odtwarzania', () => { sideOpen = !sideOpen; els.side.hidden = !sideOpen; }, 'md-btn')));
                els.stage = h('div', { class: 'vd-stage' }, v, els.empty, els.ctl);
                els.list = h('div', { class: 'mu-list' });
                els.side = h('div', { class: 'vd-side' }, h('div', { class: 'mu-list', id: 'vd-list' }),
                    h('div', { class: 'md-foot' },
                        btn('📂 Pliki…', 'Wczytaj filmy', async () => { const f = await pick('video', false); if (f.length) importFiles(f, 'video'); }, 'os-btn'),
                        btn('📁 Folder…', 'Wczytaj folder', async () => { const f = await pick('video', true); if (f.length) importFiles(f, 'video'); }, 'os-btn'),
                        btn('🗑', 'Usuń wczytane z komputera', () => { clearSession('video'); refresh(); }, 'os-btn')));
                els.list = $('#vd-list', els.side);
                root.append(h('div', { class: 'vd-wrap' }, h('div', { class: 'vd-main' }, els.stage), els.side));

                els.seek.addEventListener('input', () => { seeking = true; if (isFinite(v.duration)) els.cur.textContent = fmtTime(els.seek.value / 1000 * v.duration); });
                els.seek.addEventListener('change', () => { if (isFinite(v.duration)) v.currentTime = els.seek.value / 1000 * v.duration; seeking = false; });
                v.addEventListener('timeupdate', () => { if (seeking || !isFinite(v.duration) || !v.duration) return; els.seek.value = String(v.currentTime / v.duration * 1000); els.cur.textContent = fmtTime(v.currentTime); });
                v.addEventListener('loadedmetadata', () => { els.dur.textContent = fmtTime(v.duration); });
                v.addEventListener('play', () => { els.play.textContent = '⏸'; showCtl(); titleBar(); });
                v.addEventListener('pause', () => { els.play.textContent = '▶'; showCtl(); titleBar(); });
                v.addEventListener('ended', () => { if (!v.loop) step(1, true); });
                v.addEventListener('error', () => { const t = lib('video').find(x => x.id === cur); if (cur) notify({ icon: '⚠️', title: 'Nie można odtworzyć filmu', body: (t ? t.name : 'plik') + ' - nieobsługiwany format lub kodek.' }); });
                v.addEventListener('click', toggle);
                v.addEventListener('dblclick', fs);
                els.stage.addEventListener('mousemove', showCtl);
                els.stage.addEventListener('touchstart', showCtl, { passive: true });
                refresh();
            }

            function titleBar() {
                const t = lib('video').find(x => x.id === cur);
                WM.setTitle('win-video', t ? (v.paused ? '⏸ ' : '▶ ') + baseName(t.name) + ' - Wideo' : 'Odtwarzacz wideo');
            }
            function refresh() {
                if (!built) return;
                const items = lib('video');
                els.list.innerHTML = '';
                if (!items.length) { els.list.append(h('div', { class: 'mu-empty', text: 'Lista jest pusta.' })); return; }
                items.forEach((t, i) => {
                    const row = h('div', { class: 'mu-item' + (t.id === cur ? ' cur' : ''), title: t.name },
                        h('span', { class: 'mi', text: String(i + 1) }), h('span', { class: 'mn', text: baseName(t.name) }),
                        t.source === 'pc' ? h('button', { class: 'mx', type: 'button', title: 'Usuń z listy', 'aria-label': 'Usuń z listy', text: '✕', onclick: e => { e.stopPropagation(); if (t.id === cur) { v.pause(); v.removeAttribute('src'); v.load(); cur = null; els.empty.hidden = false; } removeSession('video', t.id); refresh(); } }) : null);
                    row.addEventListener('click', () => play(t.id));
                    els.list.append(row);
                });
            }
            function play(id) {
                build();
                const t = lib('video').find(x => x.id === id);
                if (!t) return;
                cur = id;
                els.empty.hidden = true;
                v.src = t.url;
                v.playbackRate = Number(els.speed.value);
                const p = v.play();
                if (p && p.catch) p.catch(e => { if (e && e.name !== 'AbortError') notify({ icon: '⚠️', title: 'Nie można odtworzyć filmu', body: t.name }); });
                refresh(); titleBar();
            }
            function toggle() {
                build();
                if (!cur) { const first = lib('video')[0]; if (first) play(first.id); return; }
                if (v.paused) v.play().catch(() => {}); else v.pause();
            }
            function step(dir, auto) {
                const items = lib('video');
                if (!items.length) return;
                let i = items.findIndex(x => x.id === cur) + dir;
                if (i >= items.length || i < 0) { if (auto) return; i = (i + items.length) % items.length; }
                play(items[i].id);
            }
            function key(e) {
                const k = e.key;
                if (k === ' ') { toggle(); return true; }
                if (k === 'ArrowRight') { v.currentTime = Math.min(v.duration || 0, v.currentTime + 5); showCtl(); return true; }
                if (k === 'ArrowLeft') { v.currentTime = Math.max(0, v.currentTime - 5); showCtl(); return true; }
                if (k === 'ArrowUp') { v.volume = Math.min(1, v.volume + 0.1); els.vol.value = String(v.volume * 100); return true; }
                if (k === 'ArrowDown') { v.volume = Math.max(0, v.volume - 0.1); els.vol.value = String(v.volume * 100); return true; }
                if (k.toLowerCase() === 'f') { fs(); return true; }
                if (k.toLowerCase() === 'm') { v.muted = !v.muted; return true; }
                return false;
            }
            WM.hook('win-video', { beforeOpen() { build(); }, opened() { refresh(); }, closed() { v.pause(); WM.setTitle('win-video', 'Odtwarzacz wideo'); } });
            return { play, refresh, key };
        })();

        /* ---------------- ZDJĘCIA ---------------- */
        const Photos = (function () {
            const root = $('#photos-root');
            let built = false, items = [], idx = -1, mode = 'grid', scale = 1, tx = 0, ty = 0, rot = 0, slide = 0;
            const els = {};

            function build() {
                if (built) return;
                built = true;
                els.grid = h('div', { class: 'ph-grid' });
                els.gridBar = h('div', { class: 'os-toolbar' },
                    btn('📂 Otwórz pliki…', 'Wczytaj zdjęcia z komputera', async () => { const f = await pick('image', false); if (f.length) importFiles(f, 'image'); }),
                    btn('📁 Otwórz folder…', 'Wczytaj folder ze zdjęciami', async () => { const f = await pick('image', true); if (f.length) importFiles(f, 'image'); }),
                    btn('🗑 Usuń wczytane z komputera', 'Usuń z galerii zdjęcia wczytane z komputera', () => { clearSession('image'); refresh(); }),
                    h('span', { class: 'os-toolbar-status', id: 'ph-count' }));
                els.img = h('img', { class: 'ph-img', alt: '', draggable: 'false' });
                els.zoom = h('span', { style: 'min-width:44px;text-align:center;font-variant-numeric:tabular-nums', text: '100%' });
                els.slideBtn = btn('▶ Pokaz', 'Pokaz slajdów', toggleSlide);
                els.viewBar = h('div', { class: 'os-toolbar' },
                    btn('⊞ Galeria', 'Wróć do galerii (Esc)', () => setMode('grid')), btn('◀', 'Poprzednie', () => go(-1)), btn('▶', 'Następne', () => go(1)),
                    h('span', { class: 'os-sep' }), btn('−', 'Pomniejsz', () => zoomBy(1 / 1.25)), els.zoom, btn('+', 'Powiększ', () => zoomBy(1.25)),
                    btn('Dopasuj', 'Dopasuj do okna (0)', fit), btn('1:1', 'Rozmiar rzeczywisty', () => { scale = 1; tx = ty = 0; applyT(); }),
                    h('span', { class: 'os-sep' }), btn('↺', 'Obróć w lewo', () => rotate(-90)), btn('↻', 'Obróć w prawo (R)', () => rotate(90)),
                    h('span', { class: 'os-sep' }), els.slideBtn, btn('⛶', 'Pełny ekran (F)', fullscreen));
                els.hud = h('div', { class: 'ph-hud' }, h('span', { id: 'ph-name' }), h('span', { id: 'ph-info' }));
                els.stage = h('div', { class: 'ph-view' }, els.img, els.hud);
                els.view = h('div', { class: 'ph-wrap', hidden: true }, els.viewBar, els.stage);
                els.gridWrap = h('div', { class: 'ph-wrap' }, els.gridBar, els.grid);
                root.append(els.gridWrap, els.view);

                els.stage.addEventListener('wheel', e => { e.preventDefault(); zoomAt(e, e.deltaY < 0 ? 1.15 : 1 / 1.15); }, { passive: false });
                els.stage.addEventListener('dblclick', () => { if (Math.abs(scale - 1) < 0.01) fit(); else { scale = 1; tx = ty = 0; applyT(); } });
                els.stage.addEventListener('pointerdown', e => {
                    if (e.button !== 0) return;
                    const sx = e.clientX, sy = e.clientY, ox = tx, oy = ty;
                    els.stage.classList.add('grabbing');
                    const mv = ev => { tx = ox + ev.clientX - sx; ty = oy + ev.clientY - sy; applyT(); };
                    const up = () => { els.stage.classList.remove('grabbing'); window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); };
                    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
                });
                els.img.addEventListener('load', () => { fit(); info(); });
                new ResizeObserver(() => { if (mode === 'view' && Math.abs(scale - fitScale()) < 0.001) fit(); }).observe(els.stage);
                refresh();
            }

            function refresh() {
                if (!built) return;
                items = lib('image');
                els.grid.innerHTML = '';
                $('#ph-count', root).textContent = items.length + ' ' + (items.length === 1 ? 'zdjęcie' : 'zdjęć');
                if (!items.length) {
                    els.grid.style.display = 'block';
                    els.grid.append(h('div', { class: 'ph-empty' }, h('div', { class: 'big', text: '🖼️' }), h('div', { text: 'Brak zdjęć. Otwórz pliki lub folder z komputera, albo przeciągnij je na okno.' })));
                    return;
                }
                els.grid.style.display = '';
                items.forEach((t, i) => els.grid.append(h('button', { type: 'button', class: 'ph-thumb', title: t.name, onclick: () => { idx = i; setMode('view'); load(); } },
                    h('img', { src: t.url, alt: t.name, loading: 'lazy' }), h('span', { text: t.name }))));
                if (mode === 'view' && idx >= items.length) setMode('grid');
            }

            function setMode(m) {
                mode = m;
                els.view.hidden = m !== 'view';
                els.gridWrap.hidden = m !== 'grid';
                if (m !== 'view') stopSlide();
            }
            function load() {
                const t = items[idx];
                if (!t) return;
                rot = 0;
                els.img.style.visibility = 'hidden';
                els.img.src = t.url;
                $('#ph-name', root).textContent = t.name;
                WM.setTitle('win-photos', t.name + ' - Zdjęcia');
                info();
            }
            function info() {
                const t = items[idx];
                if (!t) return;
                const dims = els.img.naturalWidth ? els.img.naturalWidth + ' × ' + els.img.naturalHeight + ' px · ' : '';
                $('#ph-info', root).textContent = dims + (t.size ? humanSize(t.size) + ' · ' : '') + (idx + 1) + ' / ' + items.length;
            }
            function show(id) {
                build();
                refresh();
                const i = items.findIndex(x => x.id === id);
                if (i < 0) return;
                idx = i; setMode('view'); load();
            }
            function go(d) { if (!items.length) return; idx = (idx + d + items.length) % items.length; load(); }
            function fitScale() {
                const vw = els.stage.clientWidth, vh = els.stage.clientHeight, nw = els.img.naturalWidth || 1, nh = els.img.naturalHeight || 1;
                const r = Math.abs(rot) % 180 !== 0;
                return Math.min(vw / (r ? nh : nw), vh / (r ? nw : nh), 1);
            }
            function fit() { scale = fitScale(); tx = ty = 0; applyT(); els.img.style.visibility = 'visible'; }
            function applyT() {
                els.img.style.transform = 'translate(calc(-50% + ' + tx.toFixed(1) + 'px), calc(-50% + ' + ty.toFixed(1) + 'px)) rotate(' + rot + 'deg) scale(' + scale.toFixed(4) + ')';
                els.zoom.textContent = Math.round(scale * 100) + '%';
            }
            function zoomBy(f) { scale = clamp(scale * f, 0.05, 20); applyT(); }
            function zoomAt(e, f) {
                const r = els.stage.getBoundingClientRect();
                const px = e.clientX - r.left - r.width / 2, py = e.clientY - r.top - r.height / 2;
                const ns = clamp(scale * f, 0.05, 20), ratio = ns / scale;
                tx = px - (px - tx) * ratio; ty = py - (py - ty) * ratio; scale = ns; applyT();
            }
            function rotate(d) { rot = (rot + d) % 360; fit(); }
            function fullscreen() {
                if (document.fullscreenElement) { document.exitFullscreen(); return; }
                if (els.stage.requestFullscreen) els.stage.requestFullscreen().catch(() => {});
            }
            function stopSlide() { clearInterval(slide); slide = 0; if (els.slideBtn) els.slideBtn.textContent = '▶ Pokaz'; }
            function toggleSlide() {
                if (slide) { stopSlide(); return; }
                if (items.length < 2) return;
                els.slideBtn.textContent = '⏸ Pokaz';
                slide = setInterval(() => go(1), 3500);
            }
            function key(e) {
                const k = e.key;
                if (mode !== 'view') return false;
                if (k === 'ArrowRight') { go(1); return true; }
                if (k === 'ArrowLeft') { go(-1); return true; }
                if (k === '+' || k === '=') { zoomBy(1.25); return true; }
                if (k === '-') { zoomBy(1 / 1.25); return true; }
                if (k === '0') { fit(); return true; }
                if (k.toLowerCase() === 'r') { rotate(90); return true; }
                if (k.toLowerCase() === 'f') { fullscreen(); return true; }
                if (k === ' ') { toggleSlide(); return true; }
                if (k === 'Escape') { setMode('grid'); WM.setTitle('win-photos', 'Zdjęcia'); return true; }
                return false;
            }
            WM.hook('win-photos', { beforeOpen() { build(); }, opened() { refresh(); }, closed() { stopSlide(); setMode('grid'); WM.setTitle('win-photos', 'Zdjęcia'); } });
            return { show, refresh, key };
        })();

        /* ---------------- przeciąganie plików z komputera ---------------- */
        async function collect(entries, plain) {
            const files = [];
            const walk = async en => {
                if (en.isFile) files.push(await new Promise(r => en.file(r, () => r(null))));
                else if (en.isDirectory) {
                    const rd = en.createReader();
                    let batch;
                    do { batch = await new Promise(r => rd.readEntries(r, () => r([]))); for (const c of batch) await walk(c); } while (batch.length);
                }
            };
            const real = entries.filter(Boolean);
            if (!real.length) return plain;
            for (const en of real) await walk(en);
            return files.filter(Boolean);
        }

        function initDrop() {
            const zone = $('#os-drop');
            let depth = 0;
            const hasFiles = e => e.dataTransfer && Array.from(e.dataTransfer.types || []).indexOf('Files') >= 0;
            window.addEventListener('dragenter', e => { if (!sessionActive || !hasFiles(e)) return; e.preventDefault(); depth++; zone.hidden = false; });
            window.addEventListener('dragover', e => { if (hasFiles(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
            window.addEventListener('dragleave', e => { if (!hasFiles(e)) return; depth = Math.max(0, depth - 1); if (!depth) zone.hidden = true; });
            window.addEventListener('drop', async e => {
                if (!hasFiles(e)) return;
                e.preventDefault();
                depth = 0; zone.hidden = true;
                if (!sessionActive) return;
                const entries = Array.from(e.dataTransfer.items || []).map(i => (i.webkitGetAsEntry ? i.webkitGetAsEntry() : null));   // musi być synchronicznie
                const plain = Array.from(e.dataTransfer.files);
                const prefer = e.target.closest && (e.target.closest('#win-music') ? 'audio' : e.target.closest('#win-video') ? 'video' : e.target.closest('#win-photos') ? 'image' : null);
                importFiles(await collect(entries, plain), prefer);
            });
        }

        function key(e) {
            if (e.ctrlKey || e.altKey || e.metaKey) return false;
            if (e.target.closest && e.target.closest('input[type="text"], textarea, select, input[type="range"]')) return false;
            const a = WM.activeId();
            let handled = false;
            if (a === 'win-music') handled = Music.key(e);
            else if (a === 'win-video') handled = Video.key(e);
            else if (a === 'win-photos') handled = Photos.key(e);
            if (handled) e.preventDefault();
            return handled;
        }

        return { kindOf, open, importFiles, initDrop, key, lib, Music, Video, Photos };
    })();

    /* ==========================================================================
       ZASILANIE: wyłączanie, restart, blokada, wylogowanie, panika jądra
       ========================================================================== */
    let powering = false;
    let virusTimer = null;
    let loginMode = 'login';

    async function powerOff(kind) {
        if (powering) return;
        powering = true;
        closePops(); hideCtx();
        clearTimeout(virusTimer);
        const ov = $('#shutdown-screen');
        $('#shutdown-text').textContent = kind === 'reboot' ? 'Ponowne uruchamianie...' : 'Zamykanie systemu...';
        ov.classList.add('visible');
        void ov.offsetWidth;
        ov.classList.add('show');
        setMuted(true);
        FS.flush();
        playSound('shutdown');
        await sleep(kind === 'reboot' ? 2300 : 2900);
        if (kind === 'reboot') window.location.reload(); else window.location.href = 'index.html';
    }
    const shutdown = () => powerOff('shutdown');
    const reboot = () => powerOff('reboot');

    function showLogin(mode) {
        loginMode = mode;
        const box = $('#os-login');
        box.hidden = false;
        $('#login-hint').textContent = mode === 'lock' ? 'Ekran zablokowany. Wpisz dowolne hasło, aby odblokować.' : 'Zaloguj się, aby uruchomić pulpit';
        $('#login-pass').value = '';
        tickClock(true);
        setTimeout(() => { if (!isMobile() || mode === 'login') $('#login-pass').focus(); }, 60);
    }
    function lock() {
        if (!sessionActive) return;
        sessionActive = false;
        closePops(); hideCtx();
        $('#os-toasts').innerHTML = '';
        showLogin('lock');
    }
    function logout() {
        closePops(); hideCtx();
        WM.closeAll();
        sessionActive = false;
        $('#os-toasts').innerHTML = '';
        $('#os-desktop').hidden = true;
        $('#os-panel').hidden = true;
        showLogin('login');
    }
    function startSession(first) {
        $('#os-login').hidden = true;
        $('#os-desktop').hidden = false;
        $('#os-panel').hidden = false;
        sessionActive = true;
        applySettings();
        renderIcons();
        WM.renderTasks();
        if (first || loginMode === 'login') {
            playSound('startup').then(ok => {
                if (!ok && settings.sounds) document.addEventListener('pointerdown', () => playSound('startup'), { once: true });
            });
        }
        if (first) {
            if (!settings.welcomed) {
                notify({ icon: '👋', title: 'Witaj w GamingOS 3.0', body: 'Kliknij prawym przyciskiem na pulpicie, otwórz Konsolę albo zajrzyj do Ustawień.', timeout: 8000 });
                settings.welcomed = true; saveSettings();
            } else {
                notify({ icon: '🐧', title: 'Witaj z powrotem, Player_One', body: 'GamingOS 3.0 jest gotowy do pracy.' });
            }
            if (store.get('gamingOS_panic') === '1') {
                store.remove('gamingOS_panic');
                setTimeout(() => notify({ icon: '😅', title: 'Uff!', body: 'To była tylko symulacja paniki jądra - Twoje pliki są bezpieczne.', timeout: 7000 }), 1500);
            }
            clearTimeout(virusTimer);
            virusTimer = setTimeout(() => {
                if (sessionActive && !WM.isOpen('win-virus')) {
                    WM.open('win-virus');
                    notify({ icon: '💀', title: 'Alert bezpieczeństwa', body: 'Wykryto zagrożenie: Trojan.Win32.EndixMalware', timeout: 7000 });
                }
            }, 60000);
        }
    }
    function unlock() { loginMode = 'login'; $('#os-login').hidden = true; sessionActive = true; }

    async function kernelPanic() {
        if (powering) return;
        powering = true;
        closePops(); hideCtx();
        store.set('gamingOS_panic', '1');
        const p = $('#os-panic');
        p.hidden = false;
        p.textContent = '';
        const lines = ['rm: usuwanie /bin ...', 'rm: usuwanie /boot ...', 'rm: usuwanie /etc ...', 'rm: usuwanie /lib ...', 'rm: usuwanie /usr ...', 'rm: usuwanie /sbin/init ...', '',
            'BUG: unable to handle kernel NULL pointer dereference at 0000000000000008', 'IP: [<ffffffff81012345>] do_exit+0x1a/0x5f0', 'Oops: 0002 [#1] SMP PREEMPT',
            'CPU: 3 PID: 1 Comm: systemd Tainted: G        W  6.8.0-gamingos-retro #1', '',
            'Kernel panic - not syncing: Attempted to kill init! exitcode=0x00000009', 'CPU: 3 PID: 1 Comm: systemd', 'Call Trace:', ' <TASK>', ' dump_stack_lvl+0x48/0x70', ' panic+0x2f0/0x330', ' do_exit+0x4e1/0x5f0', ' </TASK>'];
        for (const l of lines) { p.textContent += l + '\n'; await sleep(l ? 140 : 300); }
        await sleep(2200);
        p.textContent += '\n---[ end Kernel panic - not syncing: Attempted to kill init! ]---\nRestartowanie systemu za 3 sekundy...';
        await sleep(3000);
        FS.flush();
        window.location.reload();
    }

    /* ==========================================================================
       API DLA POWŁOKI (Konsola)
       ========================================================================== */
    const osApi = {
        openApp: (name, arg) => openApp(name, arg),
        openFile: openFileSmart,
        editFile: openFileInNotepad,
        browse: url => { WM.open('win-browser', { url }); },
        go: href => { setTimeout(() => { window.location.href = href; }, 700); },
        notify: (title, body) => notify({ title, body }),
        shutdown, reboot, lock, logout, kernelPanic,
        exitTerminal: () => WM.close('win-term'),
        procs,
        kill(pid) {
            if (SYS_PROCS.some(p => p.pid === pid)) return 'denied';
            const id = Object.keys(winPid).find(k => winPid[k] === pid);
            if (id && WM.isOpen(id)) { WM.close(id); return 'ok'; }
            return 'nosuch';
        },
        killByName(name) {
            let n = 0;
            Object.keys(WIN_PROC).forEach(id => { if (WIN_PROC[id] === name && WM.isOpen(id)) { WM.close(id); n++; } });
            return n;
        },
        stats: sysStats,
        getSetting: k => settings[k],
        setSetting,
        wallpapers: () => WALLPAPERS.map(w => w.id),
        setVolume,
        bootLog: () => bootLogLines
    };

    /* ==========================================================================
       EKRAN STARTOWY (BIOS -> GRUB -> log jądra)
       ========================================================================== */
    const BIOS = [
        'Endixendi BIOS v2.0.26                  (C) 2026 Endixendi Systems',
        'CPU: Endix Cyber-Core i9-9999K @ 5.20GHz',
        'Memory Test: 16384 MB OK',
        'Detecting NVMe drives... nvme0 (512 GB)  [OK]',
        'Booting from UEFI: GRUB'
    ];
    const KERNEL = [
        '[    0.000000] Linux version 6.8.0-gamingos-retro (builder@endixendi) (gcc 13.2.0) #1 SMP PREEMPT_DYNAMIC',
        '[    0.000000] Command line: BOOT_IMAGE=/boot/vmlinuz-6.8.0-gamingos-retro root=/dev/nvme0n1p2 quiet splash',
        '[    0.004213] BIOS-provided physical RAM map: usable 0x0000000000100000-0x00000003ffffffff',
        '[    0.128904] CPU0: Endix Cyber-Core i9-9999K @ 5.20GHz (family: 0x6, model: 0x9f)',
        '[    0.236110] Memory: 16384MB available, 4096MB swap',
        '[    0.731204] nvme nvme0: pci function 0000:01:00.0',
        '[    0.902518] EXT4-fs (nvme0n1p2): mounted filesystem with ordered data mode',
        '[    1.120934] [drm] GPU Turbo: Active',
        '[    1.388051] usbcore: registered new interface driver usbhid',
        '[    1.702115] random: crng init done'
    ];
    const SERVICES = ['Mounted /boot/efi.', 'Started Journal Service.', 'Started Network Manager.', 'Reached target Network is Online.', 'Started Sound Service (PulseAudio).', 'Started GamingOS Display Manager.', 'Reached target Graphical Interface.'];

    async function bootSequence() {
        const box = $('#os-boot');
        box.hidden = false;
        box.innerHTML = '';
        const txt = h('div', { class: 'os-boot-text' });
        box.append(txt, h('div', { class: 'os-boot-skip', text: 'Kliknij lub naciśnij klawisz, aby pominąć' }));
        let skipped = false, skipFn;
        const skipP = new Promise(r => { skipFn = r; });
        const skip = () => { skipped = true; skipFn(); };
        box.addEventListener('click', skip);
        document.addEventListener('keydown', skip, { once: true });
        const wait = ms => (skipped ? Promise.resolve() : Promise.race([sleep(ms), skipP]));
        const add = html => { txt.insertAdjacentHTML('beforeend', html + '\n'); box.scrollTop = box.scrollHeight; };
        bootLogLines = [];

        for (const l of BIOS) { if (skipped) break; add(esc(l).replace('[OK]', '<span class="ok">[OK]</span>')); await wait(170); }
        if (!skipped) {
            await wait(200);
            txt.innerHTML = '';
            const grub = h('div', { class: 'os-grub' }, h('h4', { text: 'GNU GRUB  version 2.12' }),
                h('div', { class: 'os-grub-item sel', text: '*GamingOS (Penguin Retro)' }), h('div', { class: 'os-grub-item', text: ' Advanced options for GamingOS' }), h('div', { class: 'os-grub-item', text: ' Memory test (memtest86+)' }),
                h('div', { class: 'os-grub-hint', text: 'Zostanie uruchomiony wybrany system za 2 s…' }));
            txt.append(grub);
            await wait(1100);
            txt.innerHTML = '';
        }
        for (const l of KERNEL) {
            bootLogLines.push(l);
            if (skipped) continue;
            add('<span class="dim">' + esc(l.slice(0, 15)) + '</span>' + esc(l.slice(15)));
            await wait(55);
        }
        for (const s of SERVICES) {
            bootLogLines.push('[  OK  ] ' + s);
            if (skipped) continue;
            add('[  <span class="ok">OK</span>  ] ' + esc(s));
            await wait(110);
        }
        if (!skipped) { add('\n<span class="acc">GamingOS 3.0 "Penguin Retro"</span> gamingos tty1\n'); await wait(450); }
        box.removeEventListener('click', skip);
        document.removeEventListener('keydown', skip);
        box.hidden = true;
        box.innerHTML = '';
    }

    /* ==========================================================================
       ZEGAR I ZASOBNIK
       ========================================================================== */
    let lastClock = '';
    function tickClock(force) {
        const d = new Date();
        const t = pad(d.getHours()) + ':' + pad(d.getMinutes());
        if (t === lastClock && !force) return;
        lastClock = t;
        $('#pc-time').textContent = t;
        $('#pc-date').textContent = pad(d.getDate()) + '.' + pad(d.getMonth() + 1) + '.' + d.getFullYear();
        $('#login-time').textContent = t;
        $('#login-date').textContent = d.toLocaleDateString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long' });
        const ct = $('#cal-time'); if (ct) ct.textContent = t;
    }

    function buildPinned() {
        const box = $('#os-pinned');
        box.innerHTML = '';
        APPS.filter(a => a.pin && !a.href).forEach(a => box.append(h('button', { type: 'button', class: 'os-pin', title: a.name, 'aria-label': a.name, onclick: () => openApp(a.id) }, iconNode(a))));
    }

    function powerAction(a) {
        closePops();
        if (a === 'lock') lock();
        else if (a === 'logout') logout();
        else if (a === 'reboot') reboot();
        else if (a === 'shutdown') shutdown();
    }

    function wire() {
        $('#os-start-btn').addEventListener('click', () => togglePop('start'));
        $('#tray-net').addEventListener('click', () => togglePop('net'));
        $('#tray-vol').addEventListener('click', () => togglePop('vol'));
        $('#tray-bat').addEventListener('click', () => togglePop('bat'));
        $('#tray-clock').addEventListener('click', () => togglePop('cal'));
        $('#tray-bell').addEventListener('click', () => togglePop('cal'));
        $('#tray-desk').addEventListener('click', () => WM.showDesktop());
        $('#tray-layout').addEventListener('click', () => setSetting('layout', settings.layout === 'PL' ? 'EN' : 'PL'));
        $$('[data-power]').forEach(b => b.addEventListener('click', () => powerAction(b.dataset.power)));

        const search = $('#os-search');
        search.addEventListener('input', () => renderStart(search.value));
        search.addEventListener('keydown', e => {
            const rows = $$('.os-app-row', $('#os-start-body'));
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                if (!search.value.trim() || !rows.length) return;
                e.preventDefault();
                startSel = clamp(startSel + (e.key === 'ArrowDown' ? 1 : -1), 0, rows.length - 1);
                rows.forEach((r, i) => r.classList.toggle('sel', i === startSel));
                rows[startSel].scrollIntoView({ block: 'nearest' });
            } else if (e.key === 'Enter' && search.value.trim() && rows.length) {
                e.preventDefault();
                rows[startSel].click();
            }
        });

        $('#login-form').addEventListener('submit', e => {
            e.preventDefault();
            if (loginMode === 'lock') { unlock(); notify({ icon: '🔓', title: 'Odblokowano', body: 'Witaj z powrotem.' }); }
            else startSession(!sessionStartedOnce);
            sessionStartedOnce = true;
        });

        // zamykanie okienek i menu po kliknięciu poza nimi
        document.addEventListener('pointerdown', e => {
            if (!e.target.closest('.os-pop, .os-start, .os-tray-btn, .os-clock, #os-start-btn')) closePops();
            if (!e.target.closest('#os-ctx')) hideCtx();
        }, true);

        const desk = $('#os-desktop');
        desk.addEventListener('click', e => {
            if (e.target.closest('.os-icon, .sys-window')) return;
            selectedIcon = null;
            $$('.os-icon').forEach(x => x.classList.remove('sel'));
        });
        desk.addEventListener('contextmenu', e => {
            if (e.target.closest('.sys-window, .os-icon')) return;
            e.preventDefault();
            closePops();
            desktopMenu(e.clientX, e.clientY);
        });
        document.addEventListener('contextmenu', e => {
            if (!e.target.closest('input, textarea, .terminal-output-area, .about-body, .browser-content-area, .os-icon, .fm-item, .fm-content, .os-task, #os-desktop')) e.preventDefault();
        });

        document.addEventListener('keydown', e => {
            if (!sessionActive || !$('#os-dialog').hidden) return;
            const k = (e.key || '').toLowerCase();
            if (e.key === 'Escape') {
                if (!$('#os-ctx').hidden) { hideCtx(); return; }
                if (currentPop) { closePops(); return; }
            }
            if (e.ctrlKey && e.altKey) {
                if (k === 't') { e.preventDefault(); openApp('term'); }
                else if (k === 'f') { e.preventDefault(); openApp('files'); }
                else if (k === 'l') { e.preventDefault(); lock(); }
                else if (k === 'd') { e.preventDefault(); WM.showDesktop(); }
                return;
            }
            if (MediaApps.key(e)) return;
            if (Calc.key(e)) return;
            if (e.code === 'Space' && WM.isActive('win-browser') && Arcade.running() && !e.target.closest('input, textarea, button')) { e.preventDefault(); Arcade.jump(); }
        });

        let rsT = 0;
        window.addEventListener('resize', () => { WM.fit(); clearTimeout(rsT); rsT = setTimeout(layoutIcons, 120); });
        window.addEventListener('pagehide', () => FS.flush());
        document.addEventListener('visibilitychange', () => { if (document.hidden) FS.flush(); });
    }
    let sessionStartedOnce = false;

    /* ==========================================================================
       START
       ========================================================================== */
    async function init() {
        WM.init();
        applySettings();
        buildPinned();
        renderIcons();
        tickClock(true);
        wire();
        FS.onChange(() => renderIcons());
        MediaApps.initDrop();
        setInterval(tickClock, 1000);
        setInterval(() => { if (sessionActive) tickMetrics(); }, 1000);

        if (document.readyState !== 'complete') await new Promise(r => window.addEventListener('load', r, { once: true }));
        await sleep(400);
        if (settings.bootScreen) await bootSequence();
        if (settings.loginScreen) showLogin('login');
        else { sessionStartedOnce = true; startSession(true); }
    }

    window.OS = { open: openApp, notify, settings: () => settings, version: '3.0', wm: WM, dynWall: DynWall, media: MediaApps };
    init();
})();