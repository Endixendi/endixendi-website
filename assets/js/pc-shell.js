/**
 * PCShell - powłoka "gsh" (bash-podobna) dla Konsoli GamingOS.
 * Obsługuje potoki (|), przekierowania (>, >>), łączniki (;, &&, ||), zmienne ($VAR),
 * cudzysłowy, uzupełnianie Tab oraz kilkadziesiąt komend operujących na wirtualnym systemie plików (PCFS).
 * Nie dotyka DOM-u: wszystko co wizualne dostaje przez obiekt `host` (patrz PCShell.create).
 * Ładować PO pc-fs.js, a PRZED pc-mode.js.
 */
(function (root) {
    'use strict';

    const FS = () => root.PCFS;

    // ---------- kolory ANSI ----------
    const ESC = '\x1b[';
    const A = {
        r: ESC + '0m', b: ESC + '1m', inv: ESC + '7m', dim: ESC + '90m',
        red: ESC + '31m', green: ESC + '32m', yellow: ESC + '33m', blue: ESC + '34m', mag: ESC + '35m', cyan: ESC + '36m',
        bred: ESC + '91m', bgreen: ESC + '92m', byellow: ESC + '93m', bblue: ESC + '94m', bmag: ESC + '95m', bcyan: ESC + '96m', white: ESC + '97m'
    };
    const c = (col, s) => A[col] + s + A.r;
    const strip = s => String(s).replace(/\x1b\[[0-9;]*m/g, '');
    const escHtml = s => String(s).replace(/[&<>]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[ch]));

    function ansiToHtml(str) {
        let html = '';
        let open = false;
        const re = /\x1b\[([0-9;]*)m/g;
        let last = 0, m;
        let cls = [];
        const flush = txt => {
            if (!txt) return;
            html += cls.length ? '<span class="' + cls.join(' ') + '">' + escHtml(txt) + '</span>' : escHtml(txt);
        };
        while ((m = re.exec(str))) {
            flush(str.slice(last, m.index));
            last = re.lastIndex;
            (m[1] || '0').split(';').forEach(code => {
                const n = parseInt(code, 10);
                if (n === 0) cls = [];
                else if (n === 1) { if (!cls.includes('a-b')) cls.push('a-b'); }
                else if (n === 7) cls.push('a-inv');
                else if ((n >= 30 && n <= 37) || (n >= 90 && n <= 97)) {
                    cls = cls.filter(x => !/^a-c\d+/.test(x));
                    cls.push('a-c' + n);
                }
            });
        }
        flush(str.slice(last));
        return html;
    }

    // ---------- bezpieczny kalkulator (bez eval) ----------
    function evalMath(src) {
        const s = String(src).replace(/\s+/g, '').replace(/,/g, '.').replace(/×/g, '*').replace(/÷/g, '/');
        let i = 0;
        const fail = () => { throw new Error('błąd składni'); };
        function num() {
            const m = /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i.exec(s.slice(i));
            if (!m) fail();
            i += m[0].length;
            return parseFloat(m[0]);
        }
        function atom() {
            if (s[i] === '(') { i++; const v = expr(); if (s[i] !== ')') fail(); i++; return v; }
            const f = /^(sqrt|sin|cos|tan|ln|log|abs)\(/.exec(s.slice(i));
            if (f) {
                i += f[0].length;
                const v = expr();
                if (s[i] !== ')') fail();
                i++;
                return ({ sqrt: Math.sqrt, sin: Math.sin, cos: Math.cos, tan: Math.tan, ln: Math.log, log: Math.log10, abs: Math.abs })[f[1]](v);
            }
            if (s.startsWith('pi', i)) { i += 2; return Math.PI; }
            return num();
        }
        function unary() {
            if (s[i] === '-') { i++; return -unary(); }
            if (s[i] === '+') { i++; return unary(); }
            return power();
        }
        function power() {
            let b = atom();
            while (s[i] === '%') { i++; b = b / 100; }
            if (s[i] === '^') { i++; return Math.pow(b, unary()); }
            return b;
        }
        function term() {
            let v = unary();
            while (s[i] === '*' || s[i] === '/') {
                const op = s[i++];
                const r = unary();
                v = op === '*' ? v * r : v / r;
            }
            return v;
        }
        function expr() {
            let v = term();
            while (s[i] === '+' || s[i] === '-') {
                const op = s[i++];
                const r = term();
                v = op === '+' ? v + r : v - r;
            }
            return v;
        }
        if (!s) fail();
        const v = expr();
        if (i < s.length) fail();
        if (!isFinite(v)) throw new Error(v !== v ? 'niezdefiniowane' : 'dzielenie przez zero');
        return Math.round(v * 1e10) / 1e10;
    }

    // ---------- tokenizer ----------
    function readVar(line, i, env) {
        // line[i] === '$'
        let j = i + 1;
        if (line[j] === '{') {
            const end = line.indexOf('}', j);
            if (end < 0) return { val: '$', next: i + 1 };
            return { val: env[line.slice(j + 1, end)] || '', next: end + 1 };
        }
        if (line[j] === '?') return { val: String(env['?'] || 0), next: j + 1 };
        const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(line.slice(j));
        if (!m) return { val: '$', next: i + 1 };
        return { val: env[m[0]] || '', next: j + m[0].length };
    }

    function tokenize(line, env) {
        const out = [];
        let cur = '', has = false, q = null, i = 0;
        const push = () => { if (has) out.push({ t: 'w', v: cur }); cur = ''; has = false; };
        while (i < line.length) {
            const ch = line[i];
            if (q === "'") { if (ch === "'") q = null; else cur += ch; i++; continue; }
            if (q === '"') {
                if (ch === '"') { q = null; i++; continue; }
                if (ch === '\\' && i + 1 < line.length && '"\\$`'.includes(line[i + 1])) { cur += line[i + 1]; i += 2; continue; }
                if (ch === '$') { const r = readVar(line, i, env); cur += r.val; i = r.next; continue; }
                cur += ch; i++; continue;
            }
            if (ch === "'" || ch === '"') { q = ch; has = true; i++; continue; }
            if (ch === '\\' && i + 1 < line.length) { cur += line[i + 1]; has = true; i += 2; continue; }
            if (ch === '$') { const r = readVar(line, i, env); cur += r.val; has = true; i = r.next; continue; }
            if (/\s/.test(ch)) { push(); i++; continue; }
            if (ch === '~' && !has && (i + 1 >= line.length || /[\s/]/.test(line[i + 1]))) { cur += env.HOME; has = true; i++; continue; }
            if (ch === '|') { push(); if (line[i + 1] === '|') { out.push({ t: 'op', v: '||' }); i += 2; } else { out.push({ t: 'op', v: '|' }); i++; } continue; }
            if (ch === '&' && line[i + 1] === '&') { push(); out.push({ t: 'op', v: '&&' }); i += 2; continue; }
            if (ch === ';') { push(); out.push({ t: 'op', v: ';' }); i++; continue; }
            if (ch === '>') { push(); if (line[i + 1] === '>') { out.push({ t: 'op', v: '>>' }); i += 2; } else { out.push({ t: 'op', v: '>' }); i++; } continue; }
            if (ch === '#' && !has) break;
            cur += ch; has = true; i++;
        }
        if (q) throw new Error('niezamknięty cudzysłów');
        push();
        return out;
    }

    // Dzieli linię na polecenia rozdzielone ; && || (z poszanowaniem cudzysłowów)
    function splitSeq(line) {
        const parts = [];
        let cur = '', q = null, conn = ';';
        const push = () => { parts.push({ conn, text: cur }); cur = ''; };
        for (let i = 0; i < line.length; i++) {
            const ch = line[i];
            if (q) {
                cur += ch;
                if (ch === q) q = null;
                else if (ch === '\\' && q === '"' && i + 1 < line.length) cur += line[++i];
                continue;
            }
            if (ch === "'" || ch === '"') { q = ch; cur += ch; continue; }
            if (ch === '\\') { cur += ch + (line[++i] || ''); continue; }
            if (ch === ';') { push(); conn = ';'; continue; }
            if (ch === '&' && line[i + 1] === '&') { push(); conn = '&&'; i++; continue; }
            if (ch === '|' && line[i + 1] === '|') { push(); conn = '||'; i++; continue; }
            cur += ch;
        }
        push();
        return parts;
    }

    // ---------- dane pomocnicze ----------
    const FORTUNES = [
        'Nie ma problemu, którego nie rozwiąże jeszcze jeden restart.',
        'Najlepszy cheat to dobra ścieżka kamery i spokojne ręce.',
        'Zawsze rób backup. Zawsze. Nawet teraz.',
        'W Dino Game kaktus nigdy nie ucieka. To Ty biegniesz za wolno.',
        'Przed refaktoryzacją - commit. Po refaktoryzacji - modlitwa.',
        'Lag nie istnieje. Są tylko eksperymentalne funkcje fizyki.',
        'Każdy ekspert kiedyś wpisał "sudo rm -rf" w złym katalogu.',
        'Kto pyta o hasło do Matrix_Mainframe, ten nie czyta konfiguracji.',
        'Pamiętaj: 99 małych bugów w kodzie... naprawiasz jeden... 117 małych bugów w kodzie.',
        'Retro jest nowe. A nowe jest retro. Zrestartuj świat.'
    ];

    const PKGS = {
        sl: 'Parowóz dla literówek w ls', cowsay: 'Mówiąca krowa', fortune: 'Cytaty dnia', neofetch: 'Informacje o systemie',
        htop: 'Interaktywny podgląd procesów', nano: 'Prosty edytor tekstu', vim: 'Edytor, z którego nie da się wyjść',
        tree: 'Drzewo katalogów', git: 'System kontroli wersji', cmatrix: 'Cyfrowy deszcz z Matrixa',
        vlc: 'Odtwarzacz multimedialny', gimp: 'Edytor grafiki', firefox: 'Przeglądarka internetowa', curl: 'Klient URL', wget: 'Pobieracz plików',
        steam: 'Platforma gier (wymaga 400 GB)', discord: 'Komunikator dla graczy'
    };
    const INSTALLED_FILE = '/var/lib/gamingos/installed';

    const APP_ALIASES = {
        notepad: 'notepad', notatnik: 'notepad', gedit: 'notepad', browser: 'browser', przegladarka: 'browser', netscape: 'browser',
        files: 'files', pliki: 'files', eksplorator: 'files', nautilus: 'files', explorer: 'files',
        term: 'term', terminal: 'term', konsola: 'term', settings: 'settings', ustawienia: 'settings',
        monitor: 'monitor', 'system-monitor': 'monitor', 'gnome-system-monitor': 'monitor',
        calc: 'calc', kalkulator: 'calc', calculator: 'calc', about: 'about',
        music: 'music', muzyka: 'music', player: 'music', video: 'video', wideo: 'video', photos: 'photos', zdjecia: 'photos', galeria: 'photos'
    };
    const GAMES = { tetris: 'tetris.html', dino: 'dino.html', statki: 'battleship.html', battleship: 'battleship.html', shooter: 'shooter.html', szachy: 'chess.html', chess: 'chess.html', warcaby: 'checkers.html', checkers: 'checkers.html' };
    const ACCENTS = { blue: '#00aaff', niebieski: '#00aaff', red: '#ff4d6d', czerwony: '#ff4d6d', green: '#39ff14', zielony: '#39ff14', pink: '#ff006e', rozowy: '#ff006e', orange: '#ff9f1c', pomaranczowy: '#ff9f1c', purple: '#a855f7', fioletowy: '#a855f7', yellow: '#ffe600', zolty: '#ffe600', cyan: '#00f5ff' };

    const pad2 = n => String(n).padStart(2, '0');
    const human = n => {
        if (n < 1024) return n + '';
        const u = ['K', 'M', 'G', 'T'];
        let i = -1;
        do { n /= 1024; i++; } while (n >= 1024 && i < u.length - 1);
        return (n < 10 ? n.toFixed(1) : Math.round(n)) + u[i];
    };
    const fmtDateShort = ms => {
        const d = new Date(ms || Date.now());
        const mon = ['sty', 'lut', 'mar', 'kwi', 'maj', 'cze', 'lip', 'sie', 'wrz', 'paź', 'lis', 'gru'][d.getMonth()];
        return mon + ' ' + String(d.getDate()).padStart(2, ' ') + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
    };
    const sleepMs = (ms, io) => new Promise((resolve, reject) => {
        const t = setTimeout(() => { if (io.signal.aborted) reject(new Error('^C')); else resolve(); }, ms);
        io.signal.onabort = () => { clearTimeout(t); reject(new Error('^C')); };
    });

    class ShellErr extends Error {}

    // ---------- parser opcji ----------
    function parseArgs(args, valueFlags) {
        valueFlags = valueFlags || [];
        const f = new Set(), v = {}, rest = [];
        for (let i = 0; i < args.length; i++) {
            const a = args[i];
            if (a === '--') { rest.push(...args.slice(i + 1)); break; }
            if (/^-\d+$/.test(a)) { v.n = a.slice(1); continue; }
            if (a.startsWith('--') && a.length > 2) {
                const eq = a.indexOf('=');
                if (eq > 0) v[a.slice(2, eq)] = a.slice(eq + 1); else f.add(a.slice(2));
                continue;
            }
            if (a[0] === '-' && a.length > 1) {
                for (let j = 1; j < a.length; j++) {
                    const ch = a[j];
                    if (valueFlags.includes(ch)) {
                        const val = a.slice(j + 1) || args[++i];
                        v[ch] = val;
                        break;
                    }
                    f.add(ch);
                }
                continue;
            }
            rest.push(a);
        }
        return { f, v, rest };
    }

    const lines = s => { const a = String(s).split('\n'); if (a.length && a[a.length - 1] === '') a.pop(); return a; };

    // ---------- fabryka powłoki ----------
    function create(host) {
        const os = host.os || {};
        const sh = {
            cwd: FS().HOME,
            prevDir: FS().HOME,
            history: Array.isArray(host.history) ? host.history.slice() : [],
            env: {
                USER: 'player_one', LOGNAME: 'player_one', HOME: FS().HOME, SHELL: '/bin/gsh', TERM: 'xterm-256color',
                LANG: 'pl_PL.UTF-8', HOSTNAME: 'gamingos', DISPLAY: ':0', PATH: '/usr/local/bin:/usr/bin:/bin', '?': '0',
                XDG_SESSION_TYPE: 'x11', EDITOR: 'nano'
            },
            startedAt: Date.now()
        };
        sh.env.PWD = sh.cwd;

        const COMMANDS = {};
        const ALIASES = { ll: 'ls -l', la: 'ls -la', l: 'ls -CF', cls: 'clear', dir: 'ls', md: 'mkdir', quit: 'exit', logout: 'logout' };

        function reg(names, desc, usage, fn) {
            (Array.isArray(names) ? names : [names]).forEach((n, i) => {
                COMMANDS[n] = { name: n, desc, usage: usage || n, fn, alias: i > 0 };
            });
        }

        const fsOpts = ctx => ({ cwd: sh.cwd, sudo: ctx.sudo });
        const abs = p => FS().norm(p, sh.cwd);
        const pathFor = p => FS().norm(p, sh.cwd);

        const installed = () => {
            try { return lines(FS().read(INSTALLED_FILE, { sudo: true })).map(s => s.trim()).filter(Boolean); } catch (e) { return []; }
        };
        const isInstalled = n => installed().includes(n);

        const promptPath = () => {
            const home = FS().HOME;
            if (sh.cwd === home) return '~';
            if (sh.cwd.startsWith(home + '/')) return '~' + sh.cwd.slice(home.length);
            return sh.cwd;
        };
        sh.prompt = () => A.bgreen + 'player_one@gamingos' + A.r + ':' + A.bblue + promptPath() + A.r + '$ ';
        sh.promptPlain = () => 'player_one@gamingos:' + promptPath() + '$ ';

        // ===== POMOC =====
        reg('help', 'Wyświetla listę komend', 'help [komenda]', ctx => {
            if (ctx.args[0] && COMMANDS[ctx.args[0]]) {
                const cm = COMMANDS[ctx.args[0]];
                return c('b', cm.name) + ' - ' + cm.desc + '\nUżycie: ' + cm.usage;
            }
            const groups = [
                ['Pliki i katalogi', 'ls cd pwd cat mkdir touch rm rmdir cp mv tree find stat du head tail wc grep sort uniq echo'],
                ['System', 'neofetch uname uptime date cal free df lscpu lsblk ps top htop kill killall whoami id hostname env history clear'],
                ['Sieć i pakiety', 'ping curl wget ip systemctl apt dmesg'],
                ['Aplikacje', 'open play notepad browser files settings monitor calc about nano'],
                ['Multimedia', 'music video photos play (np. play ~/Muzyka/Dzwieki_systemowe/bartosz.mp3)'],
                ['Gry', 'tetris dino statki shooter szachy warcaby'],
                ['Wygląd i dźwięk', 'wallpaper accent volume brightness matrix'],
                ['Zasilanie', 'lock logout reboot shutdown poweroff exit'],
                ['Zabawa', 'cowsay fortune sl (po instalacji: sudo apt install sl)']
            ];
            let out = c('bcyan', 'GamingOS gsh 5.2') + ' - powłoka kompatybilna z bash.\n' +
                A.dim + 'Potoki (|), przekierowania (>, >>), Tab - uzupełnianie, strzałki - historia, Ctrl+C / Ctrl+L.' + A.r + '\n\n';
            groups.forEach(g => { out += c('byellow', g[0] + ':') + '\n  ' + g[1] + '\n'; });
            out += '\n' + A.dim + "Wpisz 'help <komenda>' lub '<komenda> --help', aby poznać szczegóły." + A.r;
            return out;
        });
        reg('man', 'Podręcznik komendy', 'man <komenda>', ctx => {
            const n = ctx.args[0];
            if (!n) throw new ShellErr('Jaką stronę podręcznika chcesz zobaczyć?');
            const cm = COMMANDS[n];
            if (!cm) throw new ShellErr("Brak wpisu podręcznika dla " + n);
            return c('b', 'NAZWA') + '\n    ' + cm.name + ' - ' + cm.desc + '\n\n' + c('b', 'SKŁADNIA') + '\n    ' + cm.usage + '\n';
        });

        // ===== PLIKI =====
        reg('pwd', 'Pokazuje bieżący katalog', 'pwd', () => sh.cwd);

        reg('cd', 'Zmienia katalog', 'cd [katalog]', ctx => {
            let target = ctx.args[0];
            if (!target) target = FS().HOME;
            else if (target === '-') { target = sh.prevDir; }
            const p = pathFor(target);
            const n = FS().exists(p, fsOpts(ctx));
            if (!n) throw new ShellErr('cd: ' + target + ': Nie ma takiego pliku ani katalogu');
            if (!FS().isDir(p)) throw new ShellErr('cd: ' + target + ': To nie jest katalog');
            try { FS().list(p, fsOpts(ctx)); } catch (e) { throw new ShellErr('cd: ' + target + ': Brak dostępu'); }
            sh.prevDir = sh.cwd;
            sh.cwd = p;
            sh.env.PWD = p;
            sh.env.OLDPWD = sh.prevDir;
            if (target === '-') return p;
        });

        const modeStr = e => (e.type === 'dir' ? 'd' : '-') + (e.type === 'dir' || e.exec ? 'rwxr-xr-x' : 'rw-r--r--');
        const colorName = e => {
            if (e.type === 'dir') return c('bblue', e.name);
            if (e.link) return c('bcyan', e.name);
            if (e.exec) return c('bgreen', e.name);
            if (/\.(png|jpg|gif)$/.test(e.name)) return c('bmag', e.name);
            if (/\.(mp3|wav|ogg)$/.test(e.name)) return c('cyan', e.name);
            return e.name;
        };

        reg(['ls', 'dir'], 'Wypisuje zawartość katalogu', 'ls [-a] [-l] [-h] [ścieżka...]', ctx => {
            const { f, rest } = parseArgs(ctx.args);
            const all = f.has('a') || f.has('A') || f.has('all');
            const long = f.has('l');
            const hum = f.has('h');
            const targets = rest.length ? rest : ['.'];
            const out = [];
            targets.forEach((t, idx) => {
                const p = pathFor(t);
                if (!FS().exists(p, fsOpts(ctx))) { ctx.err("ls: nie można uzyskać dostępu do '" + t + "': Nie ma takiego pliku ani katalogu"); return; }
                let entries;
                if (FS().isDir(p)) {
                    try { entries = FS().list(p, fsOpts(ctx)); } catch (e) { ctx.err("ls: nie można otworzyć katalogu '" + t + "': Brak dostępu"); return; }
                    if (all && !f.has('A')) entries = [{ name: '.', type: 'dir', size: 4096, mtime: Date.now() }, { name: '..', type: 'dir', size: 4096, mtime: Date.now() }].concat(entries);
                } else {
                    const st = FS().stat(p, fsOpts(ctx));
                    entries = [{ name: t, type: st.type, size: st.size, mtime: st.mtime, link: st.link, exec: st.exec }];
                }
                if (!all) entries = entries.filter(e => !e.hidden && e.name[0] !== '.');
                if (targets.length > 1) out.push((idx ? '\n' : '') + t + ':');
                if (long) {
                    out.push('razem ' + entries.length * 4);
                    entries.forEach(e => {
                        const sz = hum ? human(e.size) : String(e.size);
                        out.push(modeStr(e) + ' ' + (e.type === 'dir' ? '2' : '1') + ' player_one player_one ' + sz.padStart(8) + ' ' + fmtDateShort(e.mtime) + ' ' + colorName(e) + (e.link ? ' -> ' + e.link : ''));
                    });
                } else if (f.has('1')) {
                    entries.forEach(e => out.push(colorName(e)));
                } else if (entries.length) {
                    out.push(entries.map(colorName).join('  '));
                }
            });
            return out.join('\n');
        });

        reg('cat', 'Wyświetla zawartość plików', 'cat [-n] [plik...]', ctx => {
            const { f, rest } = parseArgs(ctx.args);
            const parts = [];
            if (!rest.length) parts.push(ctx.stdin || '');
            rest.forEach(t => {
                try {
                    const txt = FS().read(pathFor(t), fsOpts(ctx));
                    parts.push(txt === null ? A.dim + '[plik binarny - nie można go wyświetlić]' + A.r : txt);
                } catch (e) { ctx.err('cat: ' + t + ': ' + FS().errText(e.code)); }
            });
            let out = parts.join('');
            if (f.has('n')) out = lines(out).map((l, i) => String(i + 1).padStart(6) + '  ' + l).join('\n');
            return out;
        });

        reg('echo', 'Wypisuje tekst', 'echo [-n] [tekst]', ctx => {
            const a = ctx.args.slice();
            let interp = false;
            while (a.length && /^-[neE]+$/.test(a[0])) { if (a[0].includes('e')) interp = true; a.shift(); }
            let t = a.join(' ');
            if (interp) t = t.replace(/\\n/g, '\n').replace(/\\t/g, '\t');
            return t;
        });

        reg('mkdir', 'Tworzy katalogi', 'mkdir [-p] katalog...', ctx => {
            const { f, rest } = parseArgs(ctx.args);
            if (!rest.length) throw new ShellErr('mkdir: brak operandu');
            rest.forEach(t => {
                try { FS().mkdir(pathFor(t), { parents: f.has('p'), sudo: ctx.sudo }); }
                catch (e) { ctx.err("mkdir: nie można utworzyć katalogu '" + t + "': " + FS().errText(e.code)); }
            });
        });

        reg('touch', 'Tworzy pusty plik / aktualizuje datę', 'touch plik...', ctx => {
            if (!ctx.args.length) throw new ShellErr('touch: brak operandu');
            ctx.args.forEach(t => {
                try { FS().touch(pathFor(t), { sudo: ctx.sudo }); }
                catch (e) { ctx.err("touch: nie można wykonać touch na '" + t + "': " + FS().errText(e.code)); }
            });
        });

        reg('rm', 'Usuwa pliki i katalogi', 'rm [-r] [-f] plik...', ctx => {
            const { f, rest } = parseArgs(ctx.args);
            const rec = f.has('r') || f.has('R') || f.has('recursive');
            const force = f.has('f');
            if (!rest.length) { if (force) return; throw new ShellErr('rm: brak operandu'); }
            rest.forEach(t => {
                const p = pathFor(t);
                if (p === '/' || t === '/*') {
                    if (ctx.sudo && f.has('no-preserve-root') || (ctx.sudo && t === '/*' && rec)) { os.kernelPanic && os.kernelPanic(); return; }
                    ctx.err("rm: bardzo niebezpieczne jest operowanie rekurencyjnie na '/'\nrm: użyj --no-preserve-root, aby zignorować to zabezpieczenie");
                    return;
                }
                try { FS().remove(p, { recursive: rec, sudo: ctx.sudo }); }
                catch (e) {
                    if (force && e.code === 'ENOENT') return;
                    ctx.err("rm: nie można usunąć '" + t + "': " + (e.code === 'EISDIR' ? 'Jest katalogiem (użyj -r)' : FS().errText(e.code)));
                }
            });
        });

        reg('rmdir', 'Usuwa puste katalogi', 'rmdir katalog...', ctx => {
            ctx.args.forEach(t => {
                try { FS().remove(pathFor(t), { rmdir: true, sudo: ctx.sudo }); }
                catch (e) { ctx.err("rmdir: nie udało się usunąć '" + t + "': " + FS().errText(e.code)); }
            });
        });

        reg('cp', 'Kopiuje pliki', 'cp [-r] źródło cel', ctx => {
            const { f, rest } = parseArgs(ctx.args);
            if (rest.length < 2) throw new ShellErr('cp: brak operandu docelowego');
            const dest = rest[rest.length - 1];
            rest.slice(0, -1).forEach(s => {
                try { FS().copy(pathFor(s), pathFor(dest), { recursive: f.has('r') || f.has('R'), sudo: ctx.sudo }); }
                catch (e) { ctx.err("cp: nie można skopiować '" + s + "': " + (e.code === 'EISDIR' ? 'pominięto katalog (użyj -r)' : FS().errText(e.code))); }
            });
        });

        reg('mv', 'Przenosi / zmienia nazwę', 'mv źródło cel', ctx => {
            if (ctx.args.length < 2) throw new ShellErr('mv: brak operandu docelowego');
            const dest = ctx.args[ctx.args.length - 1];
            ctx.args.slice(0, -1).forEach(s => {
                try { FS().rename(pathFor(s), pathFor(dest), { sudo: ctx.sudo }); }
                catch (e) { ctx.err("mv: nie można przenieść '" + s + "': " + FS().errText(e.code)); }
            });
        });

        reg('stat', 'Informacje o pliku', 'stat plik', ctx => {
            if (!ctx.args[0]) throw new ShellErr('stat: brak operandu');
            try {
                const s = FS().stat(pathFor(ctx.args[0]), fsOpts(ctx));
                return '  Plik: ' + s.name + '\n Rozmiar: ' + s.size + '\n   Typ: ' + (s.type === 'dir' ? 'katalog' : 'zwykły plik') +
                    '\nDostęp: (' + (s.type === 'dir' ? '0755/drwxr-xr-x' : '0644/-rw-r--r--') + ')  Uid: (1000/player_one)\nZmiana: ' + new Date(s.mtime).toLocaleString('pl-PL');
            } catch (e) { throw new ShellErr("stat: nie można wykonać stat na '" + ctx.args[0] + "': " + FS().errText(e.code)); }
        });

        reg('du', 'Rozmiar plików i katalogów', 'du [-s] [-h] [ścieżka]', ctx => {
            const { f, rest } = parseArgs(ctx.args);
            const t = rest[0] || '.';
            let total = 0;
            try { FS().walk(pathFor(t), (p, n) => { if (n.type === 'file') total += n.size; }, fsOpts(ctx)); }
            catch (e) { throw new ShellErr("du: nie można uzyskać dostępu do '" + t + "': " + FS().errText(e.code)); }
            return (f.has('h') ? human(total) : Math.ceil(total / 1024)) + '\t' + t;
        });

        reg('tree', 'Drzewo katalogów', 'tree [katalog]', ctx => {
            const root = ctx.args[0] || '.';
            const p = pathFor(root);
            if (!FS().isDir(p)) throw new ShellErr(root + ' [nie ma takiego katalogu]');
            let dirs = 0, files = 0;
            const out = [c('bblue', root)];
            (function rec(path, prefix) {
                let entries;
                try { entries = FS().list(path, fsOpts(ctx)).filter(e => !e.hidden); } catch (e) { return; }
                entries.forEach((e, i) => {
                    const last = i === entries.length - 1;
                    out.push(prefix + (last ? '└── ' : '├── ') + colorName(e));
                    if (e.type === 'dir') { dirs++; rec(e.path, prefix + (last ? '    ' : '│   ')); } else files++;
                });
            })(p, '');
            out.push('\n' + dirs + ' katalogów, ' + files + ' plików');
            return out.join('\n');
        });

        reg('find', 'Szuka plików', 'find [ścieżka] [-name wzorzec] [-type f|d]', ctx => {
            let start = '.', name = null, type = null;
            const a = ctx.args;
            for (let i = 0; i < a.length; i++) {
                if (a[i] === '-name') name = a[++i];
                else if (a[i] === '-iname') name = a[++i];
                else if (a[i] === '-type') type = a[++i];
                else if (a[i][0] !== '-') start = a[i];
            }
            const re = name ? new RegExp('^' + name.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$', 'i') : null;
            const out = [];
            const base = pathFor(start);
            try {
                FS().walk(base, (p, n) => {
                    const nm = p.slice(p.lastIndexOf('/') + 1);
                    if (re && !re.test(nm)) return;
                    if (type === 'f' && n.type !== 'file') return;
                    if (type === 'd' && n.type !== 'dir') return;
                    out.push(start === '.' ? '.' + p.slice(sh.cwd.length) || '.' : p.replace(base, start));
                }, fsOpts(ctx));
            } catch (e) { throw new ShellErr("find: '" + start + "': " + FS().errText(e.code)); }
            return out.map(s => (s === '' ? '.' : s)).join('\n');
        });

        reg('grep', 'Szuka wzorca w tekście', 'grep [-i] [-n] [-v] [-c] [-r] wzorzec [plik...]', ctx => {
            const { f, rest } = parseArgs(ctx.args);
            if (!rest.length) throw new ShellErr('grep: brak wzorca');
            const pat = rest[0];
            let re;
            try { re = new RegExp(pat, f.has('i') ? 'i' : ''); } catch (e) { re = new RegExp(pat.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), f.has('i') ? 'i' : ''); }
            const out = [];
            const scan = (text, label) => {
                let cnt = 0;
                lines(text).forEach((l, i) => {
                    const hit = re.test(l);
                    if (hit !== f.has('v')) {
                        cnt++;
                        if (!f.has('c')) {
                            const body = f.has('v') ? l : l.replace(new RegExp(re.source, re.flags.includes('i') ? 'gi' : 'g'), m => A.bred + m + A.r);
                            out.push((label ? c('mag', label) + ':' : '') + (f.has('n') ? c('green', String(i + 1)) + ':' : '') + body);
                        }
                    }
                });
                if (f.has('c')) out.push((label ? label + ':' : '') + cnt);
            };
            const files = rest.slice(1);
            if (!files.length) scan(ctx.stdin || '', '');
            else {
                const rec = f.has('r') || f.has('R');
                files.forEach(t => {
                    const p = pathFor(t);
                    try {
                        if (FS().isDir(p)) {
                            if (!rec) { ctx.err('grep: ' + t + ': Jest katalogiem'); return; }
                            FS().walk(p, (fp, n) => { if (n.type === 'file' && !n.bin) { try { scan(FS().read(fp, fsOpts(ctx)) || '', fp.replace(sh.cwd + '/', '')); } catch (e) { /* pomiń */ } } }, fsOpts(ctx));
                        } else {
                            const txt = FS().read(p, fsOpts(ctx));
                            if (txt !== null) scan(txt, files.length > 1 ? t : '');
                        }
                    } catch (e) { ctx.err('grep: ' + t + ': ' + FS().errText(e.code)); }
                });
            }
            return out.join('\n');
        });

        const inputText = (ctx, files) => {
            if (!files.length) return ctx.stdin || '';
            return files.map(t => {
                try { return FS().read(pathFor(t), fsOpts(ctx)) || ''; } catch (e) { ctx.err(ctx.name + ': ' + t + ': ' + FS().errText(e.code)); return ''; }
            }).join('');
        };

        reg('head', 'Pierwsze linie', 'head [-n N] [plik]', ctx => {
            const { v, rest } = parseArgs(ctx.args, ['n']);
            return lines(inputText(ctx, rest)).slice(0, parseInt(v.n || 10, 10)).join('\n');
        });
        reg('tail', 'Ostatnie linie', 'tail [-n N] [plik]', ctx => {
            const { v, rest } = parseArgs(ctx.args, ['n']);
            return lines(inputText(ctx, rest)).slice(-parseInt(v.n || 10, 10)).join('\n');
        });
        reg('wc', 'Liczy linie, słowa, bajty', 'wc [-l] [-w] [-c] [plik]', ctx => {
            const { f, rest } = parseArgs(ctx.args);
            const t = inputText(ctx, rest);
            const l = lines(t).length, w = (t.trim() ? t.trim().split(/\s+/).length : 0), b = t.length;
            const only = f.has('l') || f.has('w') || f.has('c');
            const res = [];
            if (!only || f.has('l')) res.push(l);
            if (!only || f.has('w')) res.push(w);
            if (!only || f.has('c')) res.push(b);
            return res.join(' ') + (rest[0] ? ' ' + rest[0] : '');
        });
        reg('sort', 'Sortuje linie', 'sort [-r] [-n] [plik]', ctx => {
            const { f, rest } = parseArgs(ctx.args);
            const arr = lines(inputText(ctx, rest));
            arr.sort(f.has('n') ? (a, b) => parseFloat(a) - parseFloat(b) : (a, b) => a.localeCompare(b, 'pl'));
            if (f.has('r')) arr.reverse();
            return arr.join('\n');
        });
        reg('uniq', 'Usuwa sąsiednie duplikaty', 'uniq [plik]', ctx => {
            const arr = lines(inputText(ctx, parseArgs(ctx.args).rest));
            return arr.filter((l, i) => i === 0 || l !== arr[i - 1]).join('\n');
        });

        // ===== SYSTEM =====
        const st = () => (os.stats ? os.stats() : { cpu: 5, memUsed: 3900, memTotal: 16384, uptime: (Date.now() - sh.startedAt) / 1000, cores: 8, width: 1366, height: 768, net: { connected: true, ssid: 'Cyber_Grid_5G', ip: '192.168.1.42' } });

        reg('whoami', 'Nazwa użytkownika', 'whoami', () => 'player_one');
        reg('id', 'Identyfikatory użytkownika', 'id', () => 'uid=1000(player_one) gid=1000(player_one) grupy=1000(player_one),27(sudo),29(audio),44(video),100(users)');
        reg('groups', 'Grupy użytkownika', 'groups', () => 'player_one sudo audio video users');
        reg('who', 'Zalogowani użytkownicy', 'who', () => 'player_one  tty7         ' + new Date(Date.now() - st().uptime * 1000).toLocaleString('pl-PL') + ' (:0)');
        reg('hostname', 'Nazwa komputera', 'hostname', () => 'gamingos');
        reg('hostnamectl', 'Informacje o hoście', 'hostnamectl', () =>
            ' Static hostname: gamingos\n       Icon name: computer-desktop\n  Operating System: GamingOS 3.0 Penguin Retro\n            Kernel: Linux 6.8.0-gamingos-retro\n      Architecture: x86-64\n   Hardware Vendor: Endixendi\n    Hardware Model: Cyber-PC Ultra');
        reg('lsb_release', 'Informacje o dystrybucji', 'lsb_release -a', () =>
            'Distributor ID:\tGamingOS\nDescription:\tGamingOS 3.0 Penguin Retro\nRelease:\t3.0\nCodename:\tpenguin-retro');

        reg('uname', 'Informacje o systemie', 'uname [-a] [-r] [-s] [-m]', ctx => {
            const { f } = parseArgs(ctx.args);
            if (f.has('a')) return 'Linux gamingos 6.8.0-gamingos-retro #1 SMP PREEMPT_DYNAMIC x86_64 GNU/Linux';
            if (f.has('r')) return '6.8.0-gamingos-retro';
            if (f.has('m')) return 'x86_64';
            if (f.has('n')) return 'gamingos';
            return 'Linux';
        });

        reg('uptime', 'Czas działania systemu', 'uptime [-p]', ctx => {
            const s = Math.floor(st().uptime);
            const m = Math.floor(s / 60), h = Math.floor(m / 60);
            const up = h ? h + ' godz. ' + (m % 60) + ' min' : m + ' min';
            if (parseArgs(ctx.args).f.has('p')) return 'up ' + up;
            const now = new Date();
            return ' ' + pad2(now.getHours()) + ':' + pad2(now.getMinutes()) + ':' + pad2(now.getSeconds()) + ' up ' + up + ',  1 użytkownik,  obciążenie: 0,12, 0,08, 0,03';
        });

        reg('date', 'Data i godzina', 'date [+format]', ctx => {
            const d = new Date();
            const fmt = ctx.args.find(a => a[0] === '+');
            if (fmt) {
                const days = ['niedziela', 'poniedziałek', 'wtorek', 'środa', 'czwartek', 'piątek', 'sobota'];
                const months = ['stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca', 'lipca', 'sierpnia', 'września', 'października', 'listopada', 'grudnia'];
                return fmt.slice(1).replace(/%([a-zA-Z%])/g, (m, k) => ({
                    H: pad2(d.getHours()), M: pad2(d.getMinutes()), S: pad2(d.getSeconds()), d: pad2(d.getDate()), m: pad2(d.getMonth() + 1),
                    Y: d.getFullYear(), y: String(d.getFullYear()).slice(2), A: days[d.getDay()], B: months[d.getMonth()], F: d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()),
                    T: pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds()), s: Math.floor(d.getTime() / 1000), '%': '%'
                }[k] ?? m));
            }
            return d.toLocaleString('pl-PL', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' }) + ' CET';
        });

        reg('cal', 'Kalendarz miesiąca', 'cal', () => {
            const now = new Date();
            const y = now.getFullYear(), mo = now.getMonth();
            const names = ['Styczeń', 'Luty', 'Marzec', 'Kwiecień', 'Maj', 'Czerwiec', 'Lipiec', 'Sierpień', 'Wrzesień', 'Październik', 'Listopad', 'Grudzień'];
            const title = names[mo] + ' ' + y;
            let out = ' '.repeat(Math.max(0, Math.floor((20 - title.length) / 2))) + c('b', title) + '\n' + c('byellow', 'Pn Wt Śr Cz Pt So Nd') + '\n';
            const first = (new Date(y, mo, 1).getDay() + 6) % 7;
            const days = new Date(y, mo + 1, 0).getDate();
            let line = '   '.repeat(first);
            for (let d = 1; d <= days; d++) {
                const cell = String(d).padStart(2, ' ');
                line += (d === now.getDate() ? A.inv + cell + A.r : cell) + ' ';
                if ((first + d) % 7 === 0) { out += line.trimEnd() + '\n'; line = ''; }
            }
            return out + line.trimEnd();
        });

        reg('free', 'Użycie pamięci', 'free [-h] [-m]', ctx => {
            const { f } = parseArgs(ctx.args);
            const s = st();
            const total = s.memTotal, used = Math.round(s.memUsed), free = total - used;
            const fmt = mb => (f.has('h') ? (mb / 1024).toFixed(1) + 'Gi' : String(mb * 1024));
            const row = (n, a, b, cc, d, e, g) => n.padEnd(8) + [a, b, cc, d, e, g].map(x => String(x).padStart(12)).join('');
            return row('', 'razem', 'użyte', 'wolne', 'dzielone', 'bufor/cache', 'dostępne') + '\n' +
                row('Pamięć:', fmt(total), fmt(used), fmt(free), f.has('h') ? '312Mi' : '319488', f.has('h') ? '2.3Gi' : '2411520', fmt(free + 800)) + '\n' +
                row('Wymiana:', f.has('h') ? '4.0Gi' : '4194300', f.has('h') ? '0B' : '0', f.has('h') ? '4.0Gi' : '4194300', '', '', '');
        });

        reg('df', 'Użycie dysków', 'df [-h]', () =>
            'System plików  Rozm. Użyte Dost. %uż. Zamont. na\n/dev/nvme0n1p2  512G   127G  359G  27% /\ntmpfs           7,8G   1,2M  7,8G   1% /dev/shm\n/dev/nvme0n1p1  512M   6,1M  506M   2% /boot/efi');
        reg('lsblk', 'Urządzenia blokowe', 'lsblk', () =>
            'NAME        MAJ:MIN RM   SIZE RO TYPE MOUNTPOINTS\nnvme0n1     259:0    0 476,9G  0 disk\n├─nvme0n1p1 259:1    0   512M  0 part /boot/efi\n└─nvme0n1p2 259:2    0 476,4G  0 part /');
        reg('lscpu', 'Informacje o procesorze', 'lscpu', () => {
            const n = st().cores || 8;
            return 'Architektura:            x86_64\nTryby pracy CPU:         32-bit, 64-bit\nCPU(s):                  ' + n + '\nNazwa modelu:            Endix Cyber-Core i9-9999K @ 5.20GHz\nMaks. MHz CPU:           5200,0000\nWątków na rdzeń:         2\nPamięć podręczna L3:     36 MiB\nWirtualizacja:           Endix-VT';
        });

        const procTable = () => (os.procs ? os.procs() : [{ pid: 1, user: 'root', cpu: 0.1, mem: 0.3, name: 'systemd', cmd: '/sbin/init' }]);

        reg('ps', 'Lista procesów', 'ps [aux]', ctx => {
            const full = ctx.args.some(a => /a|u|x/.test(a.replace(/^-/, '')));
            const list = procTable();
            if (!full) {
                return '    PID TTY          TIME CMD\n' + list.filter(p => p.user === 'player_one').slice(0, 4).map(p => String(p.pid).padStart(7) + ' pts/0    00:00:0' + (p.pid % 9) + ' ' + p.name).join('\n');
            }
            return 'USER         PID %CPU %MEM    VSZ   RSS TTY      STAT START   TIME POLECENIE\n' +
                list.map(p => p.user.padEnd(10) + String(p.pid).padStart(6) + ' ' + p.cpu.toFixed(1).padStart(4) + ' ' + p.mem.toFixed(1).padStart(4) + ' ' +
                    String(Math.round(p.mem * 1500)).padStart(7) + ' ' + String(Math.round(p.mem * 400)).padStart(5) + ' ?        Ssl  08:00   0:0' + (p.pid % 9) + ' ' + p.cmd).join('\n');
        });

        const topLike = (ctx, colorful) => {
            const s = st();
            const list = procTable().slice().sort((a, b) => b.cpu - a.cpu).slice(0, 14);
            const now = new Date();
            const hdr = 'top - ' + pad2(now.getHours()) + ':' + pad2(now.getMinutes()) + ':' + pad2(now.getSeconds()) + ' up ' + Math.floor(s.uptime / 60) + ' min,  1 użytkownik,  obciążenie: ' + (s.cpu / 100 * 2).toFixed(2) + ', 0,08, 0,03\n' +
                'Zadania: ' + procTable().length + ' razem,   1 działa, ' + (procTable().length - 1) + ' śpi,   0 zatrzymanych\n' +
                '%CPU: ' + s.cpu.toFixed(1) + ' us,  1,2 sy,  0,0 ni, ' + (98 - s.cpu).toFixed(1) + ' id\n' +
                'MiB Mem: ' + s.memTotal + ' razem, ' + (s.memTotal - Math.round(s.memUsed)) + ' wolne, ' + Math.round(s.memUsed) + ' użyte\n\n';
            const head = '    PID UŻYTKOWNIK   %CPU %PAM POLECENIE';
            const rows = list.map(p => String(p.pid).padStart(7) + ' ' + p.user.padEnd(10) + ' ' + p.cpu.toFixed(1).padStart(5) + ' ' + p.mem.toFixed(1).padStart(4) + ' ' + p.name);
            return hdr + (colorful ? c('inv', head) : head) + '\n' + rows.join('\n') + '\n\n' + A.dim + '(migawka - w tej wersji top nie odświeża się na żywo; użyj aplikacji Monitor systemu)' + A.r;
        };
        reg('top', 'Procesy (migawka)', 'top', ctx => topLike(ctx, false));
        reg('htop', 'Procesy (migawka, kolorowa)', 'htop', ctx => topLike(ctx, true));

        reg('kill', 'Kończy proces', 'kill PID', ctx => {
            const pids = ctx.args.filter(a => a[0] !== '-');
            if (!pids.length) throw new ShellErr('kill: użycie: kill [-s sigspec] pid');
            pids.forEach(a => {
                const pid = parseInt(a, 10);
                const res = os.kill ? os.kill(pid) : 'nosuch';
                if (res === 'denied') ctx.err('kill: (' + a + ') - Operacja niedozwolona');
                else if (res === 'nosuch') ctx.err('kill: (' + a + ') - Nie ma takiego procesu');
            });
        });
        reg(['killall', 'pkill'], 'Kończy procesy po nazwie', 'killall nazwa', ctx => {
            const n = ctx.args.filter(a => a[0] !== '-')[0];
            if (!n) throw new ShellErr('brak nazwy procesu');
            const cnt = os.killByName ? os.killByName(n) : 0;
            if (!cnt) ctx.err(n + ': nie znaleziono procesu');
        });

        reg('env', 'Zmienne środowiskowe', 'env', () => Object.keys(sh.env).filter(k => k !== '?').sort().map(k => k + '=' + sh.env[k]).join('\n'));
        reg('printenv', 'Zmienne środowiskowe', 'printenv [ZMIENNA]', ctx => (ctx.args[0] ? (sh.env[ctx.args[0]] || '') : Object.keys(sh.env).filter(k => k !== '?').sort().map(k => k + '=' + sh.env[k]).join('\n')));
        reg('export', 'Ustawia zmienną', 'export NAZWA=wartość', ctx => {
            ctx.args.forEach(a => { const i = a.indexOf('='); if (i > 0) sh.env[a.slice(0, i)] = a.slice(i + 1); });
        });
        reg('which', 'Lokalizacja polecenia', 'which polecenie', ctx => {
            const n = ctx.args[0];
            if (!n) return;
            if (COMMANDS[n] && !(n === 'sl' && !isInstalled('sl'))) return '/usr/bin/' + n;
            throw new ShellErr('');
        });
        reg('history', 'Historia poleceń', 'history', () => sh.history.map((h, i) => String(i + 1).padStart(5) + '  ' + h).join('\n'));
        reg('clear', 'Czyści ekran', 'clear', () => { host.clear && host.clear(); });
        reg('exit', 'Zamyka konsolę', 'exit', () => { os.exitTerminal && os.exitTerminal(); });
        reg('sleep', 'Czeka podaną liczbę sekund', 'sleep N', async ctx => {
            const n = Math.min(parseFloat(ctx.args[0]) || 0, 30);
            await ctx.sleep(n * 1000);
        });

        reg('chmod', 'Zmienia uprawnienia (symulacja)', 'chmod tryb plik', () => {});
        reg('chown', 'Zmienia właściciela (symulacja)', 'chown użytkownik plik', () => {});

        // ===== NEOFETCH =====
        const ART = [
            '        .--.        ',
            '       |o_o |       ',
            '       |:_/ |       ',
            '      //   \\ \\      ',
            '     (|     | )     ',
            '    /\'\\_   _/`\\     ',
            '    \\___)=(___/     ',
            '                    '
        ];
        reg('neofetch', 'Informacje o systemie z logo', 'neofetch', () => {
            const s = st();
            const acc = (os.getSetting && os.getSetting('accent')) || '#00aaff';
            const info = [
                c('bcyan', 'player_one') + '@' + c('bcyan', 'gamingos'),
                '-------------------',
                c('bcyan', 'System') + ': GamingOS 3.0 Penguin Retro x86_64',
                c('bcyan', 'Host') + ': Endixendi Cyber-PC Ultra',
                c('bcyan', 'Jądro') + ': 6.8.0-gamingos-retro',
                c('bcyan', 'Czas pracy') + ': ' + Math.floor(s.uptime / 60) + ' min',
                c('bcyan', 'Pakiety') + ': ' + (installed().length + 612) + ' (dpkg)',
                c('bcyan', 'Powłoka') + ': gsh 5.2',
                c('bcyan', 'Rozdzielczość') + ': ' + s.width + 'x' + s.height,
                c('bcyan', 'Pulpit') + ': Endix-WM (motyw ' + acc + ')',
                c('bcyan', 'Terminal') + ': endix-term',
                c('bcyan', 'CPU') + ': Endix Cyber-Core i9-9999K (' + (s.cores || 8) + ') @ 5.20GHz',
                c('bcyan', 'GPU') + ': Retro RTX 9090 Ti',
                c('bcyan', 'Pamięć') + ': ' + Math.round(s.memUsed) + 'MiB / ' + s.memTotal + 'MiB',
                '',
                A.red + '███' + A.green + '███' + A.yellow + '███' + A.blue + '███' + A.mag + '███' + A.cyan + '███' + A.white + '███' + A.r
            ];
            const out = [];
            for (let i = 0; i < Math.max(ART.length, info.length); i++) {
                out.push((i < ART.length ? c('byellow', ART[i]) : ' '.repeat(20)) + '  ' + (info[i] || ''));
            }
            return out.join('\n');
        });

        // ===== SIEĆ =====
        const net = () => st().net || { connected: true, ssid: 'Cyber_Grid_5G', ip: '192.168.1.42' };
        reg('ip', 'Konfiguracja sieci', 'ip [a]', () => {
            const n = net();
            return '1: lo: <LOOPBACK,UP,LOWER_UP> mtu 65536\n    inet 127.0.0.1/8 scope host lo\n2: wlan0: <BROADCAST,MULTICAST' + (n.connected ? ',UP,LOWER_UP' : '') + '> mtu 1500 state ' + (n.connected ? 'UP' : 'DOWN') + '\n    link/ether 4c:ed:fb:12:34:56 brd ff:ff:ff:ff:ff:ff' +
                (n.connected ? '\n    inet ' + n.ip + '/24 brd 192.168.1.255 scope global dynamic wlan0\n    # sieć: ' + n.ssid : '');
        });
        reg('ifconfig', 'Konfiguracja sieci', 'ifconfig', ctx => COMMANDS.ip.fn(ctx));

        const KNOWN_HOSTS = { localhost: '127.0.0.1', 'gaming-matrix.net': '10.7.7.7', 'matrix-node-7': '192.168.1.7', 'youtube.com': '142.250.74.46', 'google.com': '142.250.186.78', '8.8.8.8': '8.8.8.8', '1.1.1.1': '1.1.1.1', '127.0.0.1': '127.0.0.1' };
        reg('ping', 'Sprawdza łączność z hostem', 'ping [-c N] host', async ctx => {
            const { v, rest } = parseArgs(ctx.args, ['c']);
            const host = rest[0];
            if (!host) throw new ShellErr('ping: brak adresu docelowego');
            const local = host === 'localhost' || host === '127.0.0.1';
            if (!net().connected && !local) throw new ShellErr('ping: connect: Sieć jest niedostępna');
            const ip = KNOWN_HOSTS[host];
            if (!ip) throw new ShellErr('ping: ' + host + ': Tymczasowy błąd rozwiązywania nazwy');
            const count = Math.min(parseInt(v.c || 4, 10) || 4, 10);
            ctx.print('PING ' + host + ' (' + ip + ') 56(84) bajtów danych.');
            const times = [];
            for (let i = 0; i < count; i++) {
                await ctx.sleep(local ? 250 : 650);
                const t = local ? 0.03 + Math.random() * 0.03 : 8 + Math.random() * 14;
                times.push(t);
                ctx.print('64 bajtów z ' + (local ? 'localhost' : host + ' (' + ip + ')') + ': icmp_seq=' + (i + 1) + ' ttl=' + (local ? 64 : 57) + ' czas=' + t.toFixed(local ? 3 : 1) + ' ms');
            }
            const mn = Math.min(...times), mx = Math.max(...times), av = times.reduce((a, b) => a + b, 0) / times.length;
            return '\n--- ' + host + ' statystyki ping ---\n' + count + ' pakietów wysłanych, ' + count + ' odebranych, 0% utraconych\nrtt min/avg/max = ' + mn.toFixed(3) + '/' + av.toFixed(3) + '/' + mx.toFixed(3) + ' ms';
        });

        const PAGE = '<!DOCTYPE html>\n<html><head><title>Gaming Matrix</title></head>\n<body>\n  <h1>Witaj w sieci przyszłości</h1>\n  <p>Brak połączenia z zewnętrznym DNS. System działa w bezpiecznym trybie piaskownicy.</p>\n</body></html>';
        const fetchLike = (ctx, save) => {
            const url = ctx.args.filter(a => a[0] !== '-')[0];
            if (!url) throw new ShellErr(ctx.name + ': brak adresu URL');
            if (!net().connected) throw new ShellErr(ctx.name + ': (6) Nie można rozwiązać nazwy hosta (brak sieci)');
            const host = url.replace(/^https?:\/\//, '').split('/')[0];
            if (host !== 'gaming-matrix.net') throw new ShellErr(ctx.name + ': (6) Nie można rozwiązać nazwy hosta: ' + host + ' (system działa w piaskownicy)');
            if (save) {
                const file = url.split('/').filter(Boolean).pop() === host ? 'index.html' : url.split('/').pop() || 'index.html';
                try { FS().write(pathFor(file), PAGE + '\n', fsOpts(ctx)); } catch (e) { throw new ShellErr(file + ': ' + FS().errText(e.code)); }
                return "'" + file + "' zapisano [" + PAGE.length + ' B]';
            }
            return PAGE;
        };
        reg('curl', 'Pobiera adres URL', 'curl adres', ctx => fetchLike(ctx, false));
        reg('wget', 'Pobiera plik z sieci', 'wget adres', ctx => fetchLike(ctx, true));

        reg('systemctl', 'Zarządzanie usługami', 'systemctl status|reboot|poweroff [usługa]', ctx => {
            const sub = ctx.args[0], svc = (ctx.args[1] || '').replace(/\.service$/, '');
            if (sub === 'reboot') { os.reboot && os.reboot(); return 'Ponowne uruchamianie...'; }
            if (sub === 'poweroff') { os.shutdown && os.shutdown(); return 'Wyłączanie...'; }
            if (sub !== 'status') throw new ShellErr('Nieznane polecenie systemctl: ' + (sub || ''));
            const services = {
                ssh: ['OpenBSD Secure Shell server', true, 911], NetworkManager: ['Network Manager', true, 612], cron: ['Regular background program processing daemon', true, 703],
                'gamingos-dm': ['GamingOS Display Manager', true, 845], pulseaudio: ['Sound Service', true, 1022], bluetooth: ['Bluetooth service', false, 0]
            };
            const s = services[svc];
            if (!s) throw new ShellErr('Unit ' + svc + '.service could not be found.');
            const dot = s[1] ? c('bgreen', '●') : c('b', '○');
            return dot + ' ' + svc + '.service - ' + s[0] + '\n     Loaded: loaded (/lib/systemd/system/' + svc + '.service; enabled)\n     Active: ' + (s[1] ? c('bgreen', 'active (running)') + ' od 08:00:01' : 'inactive (dead)') + (s[1] ? '\n   Main PID: ' + s[2] : '');
        });

        reg('dmesg', 'Komunikaty jądra', 'dmesg', () => (os.bootLog ? os.bootLog().join('\n') : '[    0.000000] Linux version 6.8.0-gamingos-retro'));

        // ===== PAKIETY =====
        reg(['apt', 'apt-get'], 'Menedżer pakietów', 'sudo apt update|upgrade|install|remove|list|search [pakiet]', async ctx => {
            const sub = ctx.args[0];
            const names = ctx.args.slice(1).filter(a => a[0] !== '-');
            if (!sub) return 'apt 2.8.0 (GamingOS)\nUżycie: apt update | upgrade | install <pakiet> | remove <pakiet> | list --installed | search <fraza>';
            if (sub === 'list') return installed().map(n => c('bgreen', n) + '/stabilny,now 1.0 amd64 [zainstalowany]').join('\n');
            if (sub === 'search') {
                const q = (names[0] || '').toLowerCase();
                return Object.keys(PKGS).filter(n => n.includes(q) || PKGS[n].toLowerCase().includes(q)).map(n => c('bgreen', n) + '/stabilny 1.0 amd64\n  ' + PKGS[n]).join('\n\n') || 'Nic nie znaleziono.';
            }
            if (!ctx.sudo) {
                throw new ShellErr('E: Nie można uzyskać blokady /var/lib/dpkg/lock-frontend - open (13: Brak dostępu)\nE: Czy jesteś rootem? Spróbuj: sudo apt ' + ctx.args.join(' '));
            }
            if (sub === 'update') {
                ctx.print('Pobieranie:1 http://repo.gamingos.local stabilny InRelease [48,2 kB]');
                await ctx.sleep(500);
                ctx.print('Pobieranie:2 http://repo.gamingos.local stabilny/main amd64 Packages [1 204 kB]');
                await ctx.sleep(600);
                return 'Pobrano 1 252 kB w 1s (1 410 kB/s)\nWczytywanie list pakietów... Gotowe\nWszystkie pakiety są aktualne.';
            }
            if (sub === 'upgrade') { await ctx.sleep(600); return 'Wczytywanie list pakietów... Gotowe\n0 uaktualnionych, 0 nowo zainstalowanych, 0 do usunięcia i 0 nieuaktualnionych.'; }
            if (sub === 'install' || sub === 'remove') {
                if (!names.length) throw new ShellErr('E: Nie podano pakietu');
                for (const n of names) {
                    if (!PKGS[n]) throw new ShellErr('E: Nie można znaleźć pakietu ' + n);
                    if (sub === 'install') {
                        if (isInstalled(n)) { ctx.print(n + ' jest już najnowszą wersją (1.0).'); continue; }
                        ctx.print('Czytanie list pakietów... Gotowe\nZostaną zainstalowane następujące NOWE pakiety:\n  ' + n);
                        await ctx.sleep(500);
                        ctx.print('Pobieranie:1 http://repo.gamingos.local stabilny/main amd64 ' + n + ' 1.0 [' + (40 + n.length * 13) + ' kB]');
                        await ctx.sleep(600);
                        ctx.print('Rozpakowywanie ' + n + ' (1.0) ...');
                        await ctx.sleep(500);
                        FS().write(INSTALLED_FILE, n + '\n', { sudo: true, append: true });
                        ctx.print('Konfigurowanie ' + n + ' (1.0) ...\n' + c('bgreen', '✔') + ' Zainstalowano: ' + n + ' - ' + PKGS[n]);
                    } else {
                        if (!isInstalled(n)) { ctx.print('Pakiet ' + n + ' nie jest zainstalowany.'); continue; }
                        FS().write(INSTALLED_FILE, installed().filter(x => x !== n).join('\n') + '\n', { sudo: true });
                        ctx.print('Usuwanie ' + n + ' (1.0) ...\nUsunięto: ' + n);
                    }
                }
                return;
            }
            throw new ShellErr("E: Nieprawidłowa operacja " + sub);
        });

        reg('sudo', 'Uruchamia polecenie jako administrator', 'sudo polecenie', async ctx => {
            if (!ctx.args.length) throw new ShellErr('użycie: sudo polecenie');
            ctx.print('[sudo] hasło użytkownika player_one: ' + A.dim + '(dowolne hasło jest poprawne)' + A.r);
            await ctx.sleep(350);
            return ctx.runAgain(ctx.args, true);
        });
        reg('su', 'Zmiana użytkownika', 'su', () => { throw new ShellErr('su: Uwierzytelnianie nie powiodło się'); });

        // ===== APLIKACJE I GRY =====
        reg(['open', 'xdg-open'], 'Otwiera aplikację, plik lub adres', 'open <aplikacja|plik|adres>', ctx => {
            const t = ctx.args[0];
            if (!t) throw new ShellErr('open: podaj aplikację, plik lub adres');
            const app = APP_ALIASES[t.toLowerCase()];
            if (app && os.openApp && os.openApp(app)) return 'Otwieranie: ' + t;
            if (GAMES[t.toLowerCase()]) return COMMANDS[t.toLowerCase()] ? COMMANDS[t.toLowerCase()].fn(ctx) : undefined;
            if (/^https?:\/\//.test(t) || (/^[\w-]+(\.[\w-]+)*\.(net|com|pl|org|io|dev|eu)(\/.*)?$/i.test(t) && !FS().exists(pathFor(t)))) { os.browse && os.browse(t); return 'Otwieranie w przeglądarce: ' + t; }
            const p = pathFor(t);
            if (!FS().exists(p, fsOpts(ctx))) throw new ShellErr(t + ': Nie ma takiego pliku ani katalogu');
            if (FS().isDir(p)) { os.openApp && os.openApp('files', p); return 'Otwieranie katalogu: ' + t; }
            os.openFile && os.openFile(p);
            return 'Otwieranie w Notatniku: ' + t;
        });
        Object.keys(APP_ALIASES).forEach(a => {
            if (!COMMANDS[a]) {
                reg(a, 'Uruchamia aplikację: ' + APP_ALIASES[a], a, ctx => {
                    if (APP_ALIASES[a] === 'notepad' && ctx.args[0]) { os.openFile && os.openFile(pathFor(ctx.args[0])); return 'Otwieranie: ' + ctx.args[0]; }
                    if (APP_ALIASES[a] === 'browser' && ctx.args[0]) { os.browse && os.browse(ctx.args[0]); return 'Otwieranie: ' + ctx.args[0]; }
                    if (['music', 'video', 'photos'].includes(APP_ALIASES[a]) && ctx.args[0]) { os.openFile && os.openFile(pathFor(ctx.args[0])); return 'Otwieranie: ' + ctx.args[0]; }
                    if (APP_ALIASES[a] === 'files' && ctx.args[0]) { os.openApp && os.openApp('files', pathFor(ctx.args[0])); return 'Otwieranie katalogu: ' + ctx.args[0]; }
                    os.openApp && os.openApp(APP_ALIASES[a]);
                    return a === 'notepad' || a === 'browser' || a === 'about' ? { notepad: 'Uruchamianie Notatnika...', browser: 'Uruchamianie Cyber Netscape Browser...', about: 'Otwieranie okna informacji o systemie...' }[a] : 'Uruchamianie: ' + a;
                });
            }
        });
        reg('play', 'Odtwarza plik audio, wideo lub pokazuje zdjęcie', 'play plik', ctx => {
            const t = ctx.args[0];
            if (!t) throw new ShellErr('play: podaj plik (np. play ~/Muzyka/Dzwieki_systemowe/bartosz.mp3)');
            const p = pathFor(t);
            if (!FS().exists(p, fsOpts(ctx))) throw new ShellErr(t + ': Nie ma takiego pliku ani katalogu');
            if (FS().isDir(p)) throw new ShellErr(t + ': To jest katalog (podaj plik multimedialny)');
            os.openFile && os.openFile(p);
            return 'Odtwarzanie: ' + t;
        });
        reg(['nano', 'vim', 'vi', 'edit', 'code'], 'Edytuje plik w Notatniku', 'nano plik', ctx => {
            const f = ctx.args.filter(a => a[0] !== '-')[0];
            if (ctx.name === 'vim' || ctx.name === 'vi') ctx.print(A.dim + 'Zamiast vima otwieram Notatnik. (Sposób na wyjście z vima: do dziś nieznany.)' + A.r);
            if (f) {
                const p = pathFor(f);
                if (!FS().exists(p)) { try { FS().write(p, '', fsOpts(ctx)); } catch (e) { throw new ShellErr(f + ': ' + FS().errText(e.code)); } }
                (os.editFile || os.openFile) && (os.editFile || os.openFile)(p);
            } else {
                os.openApp && os.openApp('notepad');
            }
        });
        Object.keys(GAMES).forEach(g => {
            reg(g, 'Uruchamia grę ' + g, g, ctx => {
                os.go && os.go(GAMES[g]);
                return 'Uruchamianie gry: ' + g + '...';
            });
        });

        // ===== WYGLĄD I DŹWIĘK =====
        reg('wallpaper', 'Zmienia tapetę', 'wallpaper [nazwa]', ctx => {
            const list = (os.wallpapers && os.wallpapers()) || [];
            if (!ctx.args[0]) return 'Dostępne tapety: ' + list.join(', ') + '\nAktualna: ' + (os.getSetting ? os.getSetting('wallpaper') : '?');
            if (!list.includes(ctx.args[0])) throw new ShellErr('wallpaper: nieznana tapeta "' + ctx.args[0] + '". Dostępne: ' + list.join(', '));
            os.setSetting('wallpaper', ctx.args[0]);
            return 'Ustawiono tapetę: ' + ctx.args[0];
        });
        reg('accent', 'Zmienia kolor akcentu', 'accent <#rrggbb|nazwa>', ctx => {
            const a = (ctx.args[0] || '').toLowerCase();
            if (!a) return 'Dostępne nazwy: ' + Object.keys(ACCENTS).filter(k => !/^[a-z]+$/.test(k) || true).join(', ') + ' lub kod #rrggbb';
            const hex = ACCENTS[a] || (/^#[0-9a-f]{6}$/.test(a) ? a : null);
            if (!hex) throw new ShellErr('accent: nieprawidłowy kolor "' + a + '"');
            os.setSetting('accent', hex);
            return 'Ustawiono kolor akcentu: ' + hex;
        });
        reg('volume', 'Ustawia głośność (0-100)', 'volume N', ctx => {
            const n = parseInt(ctx.args[0], 10);
            if (isNaN(n) || n < 0 || n > 100) throw new ShellErr('volume: podaj wartość 0-100');
            os.setVolume && os.setVolume(n);
            return 'Głośność: ' + n + '%';
        });
        reg('brightness', 'Ustawia jasność ekranu (20-100)', 'brightness N', ctx => {
            const n = parseInt(ctx.args[0], 10);
            if (isNaN(n) || n < 20 || n > 100) throw new ShellErr('brightness: podaj wartość 20-100');
            os.setSetting('brightness', n);
            return 'Jasność: ' + n + '%';
        });
        reg('matrix', 'Włącza tapetę Matrix', 'matrix', () => { os.setSetting('wallpaper', 'matrix'); return 'Obudź się, Player_One...'; });
        reg('cmatrix', 'Cyfrowy deszcz (po instalacji)', 'cmatrix', () => {
            if (!isInstalled('cmatrix')) throw new ShellErr('nie znaleziono polecenia. Zainstaluj: sudo apt install cmatrix');
            os.setSetting('wallpaper', 'matrix');
            return 'Tapeta Matrix włączona.';
        });

        // ===== ZASILANIE =====
        reg(['shutdown', 'poweroff', 'halt'], 'Wyłącza system', 'shutdown [now]', ctx => {
            ctx.print('Inicjowanie sekwencji wyłączania...');
            setTimeout(() => os.shutdown && os.shutdown(), 900);
        });
        reg('reboot', 'Uruchamia system ponownie', 'reboot', ctx => {
            ctx.print('Ponowne uruchamianie systemu...');
            setTimeout(() => os.reboot && os.reboot(), 900);
        });
        reg('lock', 'Blokuje ekran', 'lock', () => { setTimeout(() => os.lock && os.lock(), 150); });
        reg('logout', 'Wylogowuje użytkownika', 'logout', () => { setTimeout(() => os.logout && os.logout(), 150); });

        // ===== ZABAWA =====
        reg('cowsay', 'Mówiąca krowa', 'cowsay tekst', ctx => {
            const t = (ctx.args.join(' ') || ctx.stdin || 'Muuu!').trim().split('\n')[0];
            const bar = '-'.repeat(t.length + 2);
            return ' ' + '_'.repeat(t.length + 2) + '\n< ' + t + ' >\n ' + bar + '\n        \\   ^__^\n         \\  (oo)\\_______\n            (__)\\       )\\/\\\n                ||----w |\n                ||     ||';
        });
        reg('fortune', 'Losowy cytat', 'fortune', () => FORTUNES[Math.floor(Math.random() * FORTUNES.length)]);
        reg('sl', 'Parowóz', 'sl', () => {
            if (!isInstalled('sl')) throw new ShellErr('nie znaleziono polecenia');
            return c('byellow', '      ====        ________                ___________\n  _D _|  |_______/        \\__I_I_____===__|_________|\n   |(_)---  |   H\\________/ |   |        =|___ ___|\n   /     |  |   H  |  |     |   |         ||_| |_||\n  |      |  |   H  |__--------------------| [___] |\n  | ________|___H__/__|_____/[][]~\\_______|       |\n  |/ |   |-----------I_____I [][] []  D   |=======|__\n__/ =| o |=-~~\\  /~~\\  /~~\\  /~~\\ ____Y___________|__\n |/-=|___|=O=====O=====O=====O   |_____/~\\___/\n  \\_/      \\__/  \\__/  \\__/  \\__/      \\_/') + '\n\n' + A.dim + 'Tuu-tuu! Następnym razem wpisz poprawnie: ls' + A.r;
        });

        // ===== WYKONANIE =====
        const run = async (line, io) => {
            line = String(line);
            const trimmed = line.trim();
            if (!trimmed) return;
            if (sh.history[sh.history.length - 1] !== trimmed) sh.history.push(trimmed);
            if (sh.history.length > 200) sh.history.shift();
            host.onHistory && host.onHistory(sh.history);
            io.signal = io.signal || { aborted: false };
            const seq = splitSeq(trimmed);
            let status = 0;
            for (const item of seq) {
                if (item.conn === '&&' && status !== 0) continue;
                if (item.conn === '||' && status === 0) continue;
                if (!item.text.trim()) continue;
                let toks;
                try { toks = tokenize(item.text, sh.env); }   // zmienne rozwijamy tuż przed wykonaniem
                catch (e) { io.print(A.red + 'gsh: ' + e.message + A.r); status = 2; continue; }
                if (!toks.length) continue;
                status = await execPipeline(toks, io);
                sh.env['?'] = String(status);
                if (io.signal.aborted) break;
            }
        };

        async function execPipeline(toks, io) {
            // podział na etapy po '|'
            const stages = [[]];
            toks.forEach(t => { if (t.t === 'op' && t.v === '|') stages.push([]); else stages[stages.length - 1].push(t); });
            let stdin = '';
            let status = 0;
            for (let i = 0; i < stages.length; i++) {
                const final = i === stages.length - 1;
                const words = [];
                let redirect = null;
                const st2 = stages[i];
                for (let j = 0; j < st2.length; j++) {
                    const t = st2[j];
                    if (t.t === 'op' && (t.v === '>' || t.v === '>>')) {
                        const target = st2[j + 1];
                        if (!target || target.t !== 'w') { io.print(A.red + 'gsh: błąd składni przy przekierowaniu' + A.r); return 1; }
                        redirect = { append: t.v === '>>', target: target.v };
                        j++;
                    } else if (t.t === 'w') words.push(t.v);
                }
                if (!words.length) { io.print(A.red + 'gsh: błąd składni: puste polecenie' + A.r); return 1; }
                const res = await runStage(words, stdin, final, final ? redirect : null, io, false);
                stdin = res.text;
                status = res.status;
                if (io.signal.aborted) break;
            }
            return status;
        }

        async function runStage(words, stdin, final, redirect, io, sudo) {
            let name = words[0];
            let args = words.slice(1);
            const al = ALIASES[name];
            if (al) { const parts = al.split(' '); name = parts[0]; args = parts.slice(1).concat(args); }
            const chunks = [];
            const stream = final && !redirect;
            let failed = false;
            const norm1 = t => String(t).replace(/\n$/, '');
            const ctx = {
                name, args, stdin, sudo, io,
                print(text) { if (text === undefined || text === null) return; const t = norm1(text); chunks.push(t); if (stream) io.print(t); },
                err(text) { failed = true; io.print(A.red + text + A.r); },
                sleep: ms => sleepMs(ms, io),
                runAgain: async (w, asSudo) => {
                    // sudo: uruchom ponownie z uprawnieniami
                    const r = await runStage(w, '', final, redirect, io, asSudo);
                    failed = r.status !== 0;
                    chunks.length = 0;
                    if (r.text) chunks.push(r.text);
                    return undefined;
                }
            };
            const cm = COMMANDS[name] || null;
            if (!cm) {
                const hint = name === 'sl' ? '\n' + A.dim + "Polecenie 'sl' można zainstalować poleceniem: sudo apt install sl" + A.r : '';
                io.print(A.red + 'gsh: ' + name + ': nie znaleziono polecenia' + A.r + hint);
                return { text: '', status: 127 };
            }
            if (args.includes('--help') && name !== 'echo' && name !== 'sudo') {
                io.print(c('b', cm.name) + ' - ' + cm.desc + '\nUżycie: ' + cm.usage);
                return { text: '', status: 0 };
            }
            try {
                const ret = await cm.fn(ctx);
                if (typeof ret === 'string' && ret.length) ctx.print(ret);
            } catch (e) {
                failed = true;
                if (e && e.message === '^C') { io.print(A.dim + '^C' + A.r); io.signal.aborted = true; }
                else if (e instanceof ShellErr) { if (e.message) io.print(A.red + (e.message.startsWith(name + ':') || /^(gsh|E:|cd:|ping)/.test(e.message) ? e.message : name + ': ' + e.message) + A.r); }
                else if (e && e.code) io.print(A.red + name + ': ' + FS().errText(e.code) + A.r);
                else io.print(A.red + name + ': błąd wewnętrzny (' + (e && e.message) + ')' + A.r);
            }
            let text = chunks.join('\n');
            if (!stream) text = strip(text);
            if (redirect) {
                try { FS().write(pathFor(redirect.target), text + (text ? '\n' : ''), { cwd: sh.cwd, sudo, append: redirect.append }); }
                catch (e) { io.print(A.red + 'gsh: ' + redirect.target + ': ' + FS().errText(e.code) + A.r); failed = true; }
                text = '';
            }
            return { text: stream ? '' : text + (text ? '\n' : ''), status: failed ? 1 : 0 };
        }

        sh.run = run;
        sh.commandNames = () => Object.keys(COMMANDS).filter(n => !(n === 'sl' && !isInstalled('sl'))).sort();

        // ===== UZUPEŁNIANIE TAB =====
        sh.complete = line => {
            const m = /(\S*)$/.exec(line);
            const word = m[1];
            const before = line.slice(0, line.length - word.length);
            const isCmd = !before.trim() || /[|;&]\s*$/.test(before) || /^\s*sudo\s+$/.test(before);
            let cands;
            if (isCmd) cands = sh.commandNames().concat(Object.keys(ALIASES)).filter(n => n.startsWith(word));
            else cands = FS().complete(word, sh.cwd, /^\s*cd\s/.test(before));
            cands = Array.from(new Set(cands)).sort();
            if (!cands.length) return { line, options: [] };
            if (cands.length === 1) {
                const done = cands[0];
                return { line: before + done + (done.endsWith('/') ? '' : ' '), options: [] };
            }
            let prefix = cands[0];
            cands.forEach(cn => { while (!cn.startsWith(prefix)) prefix = prefix.slice(0, -1); });
            return { line: before + prefix, options: cands };
        };

        return sh;
    }

    root.PCShell = { create, ansiToHtml, strip, evalMath, A };
    if (typeof module !== 'undefined' && module.exports) module.exports = root.PCShell;
})(typeof window !== 'undefined' ? window : globalThis);