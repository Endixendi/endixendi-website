/**
 * PCFS - wirtualny system plików GamingOS.
 * Drzewo katalogów trzymane jest w pamięci i zapisywane w localStorage (klucz gamingOS_fs),
 * dzięki czemu pliki z Notatnika, Eksploratora i Konsoli przetrwają odświeżenie strony.
 * Ładować PO storage.js, a PRZED pc-shell.js i pc-mode.js.
 */
(function (root) {
    'use strict';

    const HOME = '/home/player_one';
    const TRASH = HOME + '/.local/share/Trash/files';
    const KEY = 'gamingOS_fs';
    const VERSION = 3;

    // Zapas, gdyby storage.js nie był załadowany (np. testy)
    const mem = {};
    const st = root.store || {
        get: k => (k in mem ? mem[k] : null),
        set: (k, v) => { mem[k] = String(v); },
        remove: k => { delete mem[k]; },
        getJSON: (k, f) => { try { const v = JSON.parse(mem[k]); return v && typeof v === 'object' ? v : f; } catch (e) { return f; } },
        setJSON: (k, v) => { mem[k] = JSON.stringify(v); }
    };

    const ERR_TEXT = {
        ENOENT: 'Nie ma takiego pliku ani katalogu',
        EISDIR: 'Jest katalogiem',
        ENOTDIR: 'To nie jest katalog',
        EACCES: 'Brak dostępu',
        EEXIST: 'Plik już istnieje',
        ENOTEMPTY: 'Katalog nie jest pusty',
        EINVAL: 'Nieprawidłowy argument'
    };

    class FSError extends Error {
        constructor(code, path) {
            super(code + ': ' + path);
            this.code = code;
            this.path = path;
        }
    }

    const api = {
        HOME, TRASH, FSError,
        bootTime: Date.now(),
        errText: code => ERR_TEXT[code] || code
    };

    // ---------- pliki dynamiczne (liczone przy odczycie) ----------
    const DYN = {
        version: () => 'Linux version 6.8.0-gamingos-retro (builder@endixendi) (gcc 13.2.0) #1 SMP PREEMPT_DYNAMIC\n',
        uptime: () => {
            const s = (Date.now() - api.bootTime) / 1000;
            return s.toFixed(2) + ' ' + (s * 0.93).toFixed(2) + '\n';
        },
        meminfo: () => {
            const total = 16384 * 1024;
            const used = Math.round(total * (0.24 + Math.random() * 0.02));
            return 'MemTotal:       ' + total + ' kB\nMemFree:        ' + (total - used) + ' kB\nMemAvailable:   ' +
                   (total - used + 800000) + ' kB\nBuffers:         212480 kB\nCached:         2048000 kB\nSwapTotal:      4194300 kB\nSwapFree:       4194300 kB\n';
        },
        cpuinfo: () => {
            const n = (root.navigator && root.navigator.hardwareConcurrency) || 8;
            let out = '';
            for (let i = 0; i < Math.min(n, 16); i++) {
                out += 'processor\t: ' + i + '\nvendor_id\t: EndixIntel\nmodel name\t: Endix Cyber-Core i9-9999K @ 5.20GHz\ncpu MHz\t\t: 5200.000\ncache size\t: 36864 KB\n\n';
            }
            return out;
        },
        dino: () => {
            const hs = parseInt(st.get('highScore'), 10) || 0;
            const ach = st.getJSON('dinoAch', []);
            const top = st.getJSON('dinoTop3', []);
            let out = '=== DINO GAME - zapis gry ===\n\nRekord: ' + hs + ' pkt\nOsiągnięcia: ' + (Array.isArray(ach) ? ach.length : 0) + ' / 24\n';
            if (Array.isArray(top) && top.length) {
                out += '\nNajlepsze wyniki:\n';
                top.forEach((e, i) => { out += ' ' + (i + 1) + '. ' + e.score + '\n'; });
            }
            return out + '\n(Plik odczytuje prawdziwe dane z gry Dino.)\n';
        }
    };

    // ---------- media, które ma strona (widoczne w Muzyka / Obrazy / Wideo i otwierane w odtwarzaczach) ----------
    // Aby dodać kolejny plik: dopisz wiersz { dir, name, url, sz }. "dir" jest względem katalogu domowego.
    // Wideo: np. { dir: 'Wideo', name: 'film.mp4', url: 'assets/video/film.mp4', sz: 12345678 }
    const SITE_MEDIA = [
        { dir: 'Muzyka/Dzwieki_systemowe', name: 'bartosz.mp3', url: 'assets/sounds/system/bartosz.mp3', sz: 412160 },
        { dir: 'Muzyka/Dzwieki_systemowe', name: 'windows-xp-startup.mp3', url: 'assets/sounds/system/windows-xp-startup.mp3', sz: 262144 },
        { dir: 'Muzyka/Dzwieki_systemowe', name: 'windows-xp-shutdown.mp3', url: 'assets/sounds/system/microsoft-windows-xp-shutdown-sound.mp3', sz: 196608 },
        { dir: 'Muzyka/Efekty_gier', name: 'drop.mp3', url: 'assets/sounds/global/drop.mp3', sz: 16384 },
        { dir: 'Muzyka/Efekty_gier', name: 'explosion.mp3', url: 'assets/sounds/global/explosion.mp3', sz: 40960 },
        { dir: 'Muzyka/Efekty_gier', name: 'gameover-retro.mp3', url: 'assets/sounds/global/gameover-retro.mp3', sz: 49152 },
        { dir: 'Muzyka/Efekty_gier', name: 'gameover-sad.mp3', url: 'assets/sounds/global/gameover-sad.mp3', sz: 49152 },
        { dir: 'Muzyka/Efekty_gier', name: 'hit.mp3', url: 'assets/sounds/global/hit.mp3', sz: 16384 },
        { dir: 'Muzyka/Efekty_gier', name: 'jump.mp3', url: 'assets/sounds/global/jump.mp3', sz: 16384 },
        { dir: 'Muzyka/Efekty_gier', name: 'laser.mp3', url: 'assets/sounds/global/laser.mp3', sz: 16384 },
        { dir: 'Muzyka/Efekty_gier', name: 'line-clear.mp3', url: 'assets/sounds/global/line-clear.mp3', sz: 24576 },
        { dir: 'Muzyka/Efekty_gier', name: 'point.mp3', url: 'assets/sounds/global/point.mp3', sz: 20480 },
        { dir: 'Muzyka/Efekty_gier', name: 'rotate.mp3', url: 'assets/sounds/global/rotate.mp3', sz: 16384 },
        { dir: 'Muzyka/Efekty_gier', name: 'success.mp3', url: 'assets/sounds/global/success.mp3', sz: 24576 },
        { dir: 'Muzyka/Muzyka_z_gier', name: 'battle-bg.mp3', url: 'assets/sounds/statki/battle-bg.mp3', sz: 2097152 },
        { dir: 'Muzyka/Muzyka_z_gier', name: 'shooter-bg.mp3', url: 'assets/sounds/shooter/shooter-bg.mp3', sz: 2097152 },
        { dir: 'Muzyka/Muzyka_z_gier', name: 'stealth-aakash-gandhi.mp3', url: 'assets/sounds/dino/dino-bg.mp3', sz: 3407872 },
        { dir: 'Muzyka/Muzyka_z_gier', name: 'tetris-bg.mp3', url: 'assets/sounds/tetris/tetris-bg.mp3', sz: 2097152 },
        { dir: 'Obrazy', name: 'logo-endixendi.png', url: 'assets/images/logo-kolo.png', sz: 98304 },
        { dir: 'Obrazy/Ikony_gier', name: 'tetris.png', url: 'assets/images/game/game1-icon.png', sz: 32768 },
        { dir: 'Obrazy/Ikony_gier', name: 'statki.png', url: 'assets/images/game/game2-icon.png', sz: 32768 },
        { dir: 'Obrazy/Ikony_gier', name: 'dino.png', url: 'assets/images/game/game3-icon.png', sz: 32768 },
        { dir: 'Obrazy/Ikony_gier', name: 'shooter.png', url: 'assets/images/game/game4-icon.png', sz: 32768 },
        { dir: 'Obrazy/Ikony_gier', name: 'szachy.png', url: 'assets/images/game/game5-icon.png', sz: 32768 },
        { dir: 'Obrazy/Ikony_gier', name: 'warcaby.png', url: 'assets/images/game/game6-icon.png', sz: 32768 }
    ];
    const MEDIA_VER = 3;
    const LEGACY_FAKE = ['Muzyka/stealth.mp3', 'Obrazy/tapeta_neon.png', 'Obrazy/screenshot_2026-01-12.png'];
    const MOVED = ['Muzyka/bartosz.mp3', 'Muzyka/stealth-aakash-gandhi.mp3'];   // przeniesione do podfolderów

    function seedMedia(root) {
        // usuń zmyślone pliki z poprzedniej wersji, dodaj prawdziwe media strony (nie nadpisuje usuniętych później przez użytkownika)
        const home = root.c.home && root.c.home.c.player_one;
        if (!home) return;
        LEGACY_FAKE.forEach(rel => {
            const parts = rel.split('/');
            const dir = home.c[parts[0]];
            if (dir && dir.c && dir.c[parts[1]] && !dir.c[parts[1]].url && dir.c[parts[1]].bin) delete dir.c[parts[1]];
        });
        MOVED.forEach(rel => {
            const parts = rel.split('/');
            const dir = home.c[parts[0]];
            if (dir && dir.c && dir.c[parts[1]]) delete dir.c[parts[1]];
        });
        SITE_MEDIA.forEach(m => {
            let cur = home;
            m.dir.split('/').forEach(seg => {
                if (!cur.c[seg]) cur.c[seg] = { t: 'd', c: {}, m: Date.now() };
                cur = cur.c[seg];
            });
            if (cur.t === 'd') cur.c[m.name] = { t: 'f', d: '', bin: true, sz: m.sz, url: m.url, m: Date.now() };
        });
    }

    // ---------- domyślne drzewo ----------
    const NEWS_CHEATS = [
        '=== GAMINGOS RETRO CHEATS CORNER ===', '',
        '[TETRIS]', '- noclip     : klocki przenikaja przez siebie', '- lives99    : nieskonczone szanse', '- slowmo     : spowolnienie czasu o 50%', '',
        '[DINO]', '- godmode    : niesmiertelnosc na kaktusy', '- superjump  : wysoki skok (klawisz Space)', '',
        '[SHOOTER]', '- laser_mega : zmienia podstawowy pistolet w laser', '- noreload   : brak przeladowania', ''
    ].join('\n');

    const KONFIG = [
        '[System]', 'Version=3.0', 'Theme=CyberRetro_Neon', 'SoundFX=Enabled', 'BootMode=GUI', 'OverclockMode=ULTRA', '',
        '[Hardware]', 'CPU_Allocation=98%', 'GPU_Turbo=Active', 'VRAM_Leak_Fix=True', 'CrtFilterIntensity=0.45', '',
        '[User]', 'Username=Player_One', 'Privileges=Root_Access', ''
    ].join('\n');

    function defaultTreeRaw() {
        const t = Date.now();
        const d = c => ({ t: 'd', c: c || {}, m: t });
        const f = (data, extra) => Object.assign({ t: 'f', d: data, m: t }, extra || {});
        const dyn = (name, extra) => Object.assign({ t: 'f', d: '', dyn: name, ro: true, m: t }, extra || {});
        const bin = (sz, extra) => Object.assign({ t: 'f', d: '', bin: true, sz: sz, m: t }, extra || {});
        const exe = (sz) => bin(sz, { x: true, ro: true });

        return d({
            bin: d({ gsh: exe(1183448), ls: exe(142088), cat: exe(35280), grep: exe(203152), nano: exe(280112) }),
            boot: d({
                grub: d({ 'grub.cfg': f('set default=0\nset timeout=2\nmenuentry "GamingOS (Penguin Retro)" {\n  linux /boot/vmlinuz-6.8.0-gamingos-retro root=/dev/nvme0n1p2 quiet splash\n}\n', { ro: true }) }),
                'vmlinuz-6.8.0-gamingos-retro': bin(14217728, { ro: true })
            }),
            dev: d({ null: f('', { ro: true }), tty: f('', { ro: true }), nvme0n1: bin(0, { ro: true }) }),
            etc: d({
                hostname: f('gamingos\n', { ro: true }),
                hosts: f('127.0.0.1\tlocalhost\n127.0.1.1\tgamingos\n192.168.1.7\tmatrix-node-7\n', { ro: true }),
                issue: f('GamingOS 3.0 "Penguin Retro" \\n \\l\n', { ro: true }),
                motd: f('Witaj w GamingOS 3.0 - nostalgiczny system w klimacie retro cyberpunk.\n', { ro: true }),
                'os-release': f('NAME="GamingOS"\nVERSION="3.0 (Penguin Retro)"\nID=gamingos\nID_LIKE=debian\nPRETTY_NAME="GamingOS 3.0 Penguin Retro"\nVERSION_ID="3.0"\nHOME_URL="https://www.youtube.com/c/Endixendi"\n', { ro: true }),
                passwd: f('root:x:0:0:root:/root:/bin/gsh\nplayer_one:x:1000:1000:Player One,,,:/home/player_one:/bin/gsh\nwww-data:x:33:33:www-data:/var/www:/usr/sbin/nologin\n', { ro: true }),
                fstab: f('# <file system>   <mount point>  <type>  <options>        <dump> <pass>\n/dev/nvme0n1p2    /              ext4    errors=remount-ro 0     1\n/dev/nvme0n1p1    /boot/efi      vfat    umask=0077        0     1\n', { ro: true }),
                timezone: f('Europe/Warsaw\n', { ro: true }),
                netplan: d({ 'wifi.yaml': f('network:\n  version: 2\n  wifis:\n    wlan0:\n      access-points:\n        "Cyber_Grid_5G":\n          password: "cyber2026"\n        "Matrix_Mainframe":\n          password: "matrix"\n', { ro: true, root: true }) })
            }),
            home: d({
                player_one: d({
                    Pulpit: d({}),
                    Dokumenty: d({
                        'notatka.txt': f(''),
                        'README.md': f('# Witaj w GamingOS 3.0\n\nTo jest Twój katalog domowy. Wszystko, co tu zapiszesz (Notatnik, Eksplorator, Konsola),\nzostaje w przeglądarce, więc po odświeżeniu strony pliki nadal tu będą.\n\nWypróbuj w Konsoli: help, neofetch, ls, tree, cat README.md, sudo apt install sl\n\nMiłej zabawy!\n'),
                        'cheats.txt': f(NEWS_CHEATS),
                        'konfiguracja.ini': f(KONFIG)
                    }),
                    Pobrane: d({ 'gamingos-installer.deb': bin(48234496) }),
                    Obrazy: d({
                        'fotki_z_wakacji': { t: 'f', d: '', link: 'https://www.youtube.com/watch?v=jNQXAC9IVRw', m: t }
                    }),
                    Muzyka: d({}),
                    Wideo: d({}),
                    Gry_Zapisane: d({
                        'dino_rekord.txt': dyn('dino'),
                        'tetris.sav': bin(2048),
                        'statki.sav': bin(1024)
                    }),
                    '.bashrc': f('# ~/.bashrc\nexport PS1="\\u@\\h:\\w\\$ "\nalias ll="ls -l"\nalias la="ls -a"\n'),
                    '.profile': f('# ~/.profile\n'),
                    '.config': d({ gamingos: d({ 'desktop.conf': f('[Desktop]\nWallpaper=synthwave\nPanel=bottom\n') }) }),
                    '.local': d({ share: d({ Trash: d({ files: d({}) }) }) })
                })
            }),
            opt: d({}),
            proc: d({
                version: dyn('version'), uptime: dyn('uptime'), meminfo: dyn('meminfo'), cpuinfo: dyn('cpuinfo')
            }),
            root: { t: 'd', c: {}, m: t, priv: true },
            tmp: d({}),
            usr: d({
                bin: d({ python3: exe(5904680), sudo: exe(232416), apt: exe(18448) }),
                share: d({ doc: d({ 'gamingos-release.txt': f('GamingOS 3.0 "Penguin Retro"\nBudowa: 2026-01\n', { ro: true }) }) })
            }),
            var: d({
                lib: d({ gamingos: d({ installed: f('cowsay\nfortune\nneofetch\nnano\nhtop\n', { ro: true }) }) }),
                log: d({
                    syslog: f('Jan 12 08:00:01 gamingos systemd[1]: Started GamingOS Display Manager.\nJan 12 08:00:03 gamingos NetworkManager[612]: <info> device (wlan0): state change: connected\nJan 12 08:00:05 gamingos kernel: [drm] GPU Turbo: Active\n', { ro: true }),
                    'boot.log': f('[  OK  ] Reached target Graphical Interface.\n', { ro: true })
                })
            })
        });
    }

    function defaultTree() { const r = defaultTreeRaw(); seedMedia(r); return r; }

    let tree = null;
    let mediaSeeded = 0;
    const listeners = [];
    let saveTimer = null;

    function load() {
        const saved = st.getJSON(KEY, null);
        if (saved && saved.v === VERSION && saved.root && saved.root.t === 'd') {
            tree = saved.root;
            mediaSeeded = saved.mv || 0;
            if (mediaSeeded !== MEDIA_VER) { seedMedia(tree); mediaSeeded = MEDIA_VER; }
        } else {
            mediaSeeded = MEDIA_VER;
            tree = defaultTree();
        }
        // Wersje dynamiczne i pliki systemowe zawsze świeże z kodu
        refreshSystem();
        // Migracja starej notatki z Notatnika (klucz gamingOS_note)
        const legacy = st.get('gamingOS_note');
        const note = getNode(HOME + '/Dokumenty/notatka.txt');
        if (legacy !== null && note && note.t === 'f' && !note.d && !(saved && saved.mig)) {
            note.d = legacy;
            note.m = Date.now();
        }
        scheduleSave(true);
    }

    function refreshSystem() {
        const fresh = defaultTree();
        ['bin', 'boot', 'dev', 'etc', 'proc', 'usr'].forEach(k => { tree.c[k] = fresh.c[k]; });
        ['var'].forEach(k => {
            if (!tree.c[k]) tree.c[k] = fresh.c[k];
            else {
                // zostawiamy listę zainstalowanych pakietów i logi użytkownika, resztę odświeżamy
                const keep = tree.c[k].c.lib && tree.c[k].c.lib.c.gamingos ? tree.c[k].c.lib.c.gamingos.c.installed : null;
                tree.c[k] = fresh.c[k];
                if (keep) tree.c[k].c.lib.c.gamingos.c.installed = keep;
            }
        });
        ['root', 'tmp', 'opt', 'home'].forEach(k => { if (!tree.c[k]) tree.c[k] = fresh.c[k]; });
        // brakujące katalogi domowe
        const home = getNode(HOME);
        if (home) {
            const fh = fresh.c.home.c.player_one;
            Object.keys(fh.c).forEach(k => { if (!home.c[k]) home.c[k] = fh.c[k]; });
            const docs = home.c.Dokumenty;
            if (docs && docs.t === 'd') {
                const fd = fh.c.Dokumenty.c;
                Object.keys(fd).forEach(k => { if (!docs.c[k]) docs.c[k] = fd[k]; });
            }
            const gs = home.c.Gry_Zapisane;
            if (gs && gs.t === 'd') gs.c['dino_rekord.txt'] = fh.c.Gry_Zapisane.c['dino_rekord.txt'];
        }
    }

    function scheduleSave(now) {
        clearTimeout(saveTimer);
        const run = () => {
            try { st.setJSON(KEY, { v: VERSION, mig: 1, mv: mediaSeeded, root: tree }); } catch (e) { /* brak miejsca - pliki zostaną tylko w pamięci */ }
        };
        if (now) run(); else saveTimer = setTimeout(run, 250);
    }

    function emit(info) {
        scheduleSave();
        listeners.forEach(fn => { try { fn(info); } catch (e) { /* listener */ } });
    }

    // ---------- ścieżki ----------
    function norm(path, cwd) {
        path = String(path == null ? '' : path).trim();
        if (!path) path = cwd || HOME;
        if (path === '~' || path.startsWith('~/')) path = HOME + path.slice(1);
        if (path[0] !== '/') path = (cwd || HOME) + '/' + path;
        const out = [];
        path.split('/').forEach(seg => {
            if (!seg || seg === '.') return;
            if (seg === '..') out.pop(); else out.push(seg);
        });
        return '/' + out.join('/');
    }
    function dirname(abs) { const i = abs.lastIndexOf('/'); return i <= 0 ? '/' : abs.slice(0, i); }
    function basename(abs) { return abs.slice(abs.lastIndexOf('/') + 1); }

    function getNode(abs) {
        let n = tree;
        const segs = abs.split('/').filter(Boolean);
        for (let i = 0; i < segs.length; i++) {
            if (!n || n.t !== 'd') return null;
            n = n.c[segs[i]];
        }
        return n || null;
    }

    function writable(abs) {
        return abs === HOME || abs.startsWith(HOME + '/') || abs === '/tmp' || abs.startsWith('/tmp/');
    }

    function inPriv(abs) { return abs === '/root' || abs.startsWith('/root/'); }

    function need(abs, sudo, forWrite) {
        if (inPriv(abs) && !sudo) throw new FSError('EACCES', abs);
        if (forWrite && !sudo && !writable(abs)) throw new FSError('EACCES', abs);
    }

    function content(n) {
        if (n.dyn && DYN[n.dyn]) return DYN[n.dyn]();
        return n.d || '';
    }
    function sizeOf(n) {
        if (n.t === 'd') return 4096;
        if (n.bin) return n.sz || 0;
        const s = content(n);
        return typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(s).length : s.length;
    }

    // ---------- API ----------
    api.norm = norm;
    api.dirname = dirname;
    api.basename = basename;
    api.onChange = fn => { listeners.push(fn); };
    api.reload = () => load();
    api.flush = () => scheduleSave(true);   // natychmiastowy zapis (np. przy zamknięciu strony)

    api.exists = (p, o) => !!getNode(norm(p, o && o.cwd));
    api.isDir = (p, o) => { const n = getNode(norm(p, o && o.cwd)); return !!n && n.t === 'd'; };
    api.isFile = (p, o) => { const n = getNode(norm(p, o && o.cwd)); return !!n && n.t === 'f'; };
    api.isWritable = (p, o) => writable(norm(p, o && o.cwd));

    api.stat = (p, o) => {
        const abs = norm(p, o && o.cwd);
        const n = getNode(abs);
        if (!n) throw new FSError('ENOENT', abs);
        need(abs, o && o.sudo, false);
        return {
            path: abs, name: basename(abs) || '/', type: n.t === 'd' ? 'dir' : 'file',
            size: sizeOf(n), mtime: n.m || 0, link: n.link || null, url: n.url || null, bin: !!n.bin, exec: !!n.x,
            ro: !!n.ro || !writable(abs), origin: n.o || null
        };
    };

    api.list = (p, o) => {
        const abs = norm(p, o && o.cwd);
        const n = getNode(abs);
        if (!n) throw new FSError('ENOENT', abs);
        if (n.t !== 'd') throw new FSError('ENOTDIR', abs);
        need(abs, o && o.sudo, false);
        return Object.keys(n.c).map(name => {
            const c = n.c[name];
            return {
                name, path: (abs === '/' ? '' : abs) + '/' + name, type: c.t === 'd' ? 'dir' : 'file',
                size: sizeOf(c), mtime: c.m || 0, link: c.link || null, url: c.url || null, bin: !!c.bin, exec: !!c.x,
                hidden: name[0] === '.', origin: c.o || null
            };
        }).sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name, 'pl', { sensitivity: 'base' }) : a.type === 'dir' ? -1 : 1));
    };

    api.read = (p, o) => {
        const abs = norm(p, o && o.cwd);
        const n = getNode(abs);
        if (!n) throw new FSError('ENOENT', abs);
        if (n.t === 'd') throw new FSError('EISDIR', abs);
        need(abs, o && o.sudo, false);
        if (n.root && !(o && o.sudo)) throw new FSError('EACCES', abs);
        if (n.bin) return null;
        return content(n);
    };

    api.write = (p, data, o) => {
        o = o || {};
        const abs = norm(p, o.cwd);
        if (abs === '/') throw new FSError('EISDIR', abs);
        const parent = getNode(dirname(abs));
        if (!parent) throw new FSError('ENOENT', dirname(abs));
        if (parent.t !== 'd') throw new FSError('ENOTDIR', dirname(abs));
        const ex = parent.c[basename(abs)];
        if (ex && ex.t === 'd') throw new FSError('EISDIR', abs);
        need(abs, o.sudo, true);
        if (ex && (ex.ro || ex.dyn || ex.bin) && !(o.sudo && !ex.dyn)) throw new FSError('EACCES', abs);
        data = String(data == null ? '' : data);
        if (ex) {
            ex.d = o.append ? (ex.d || '') + data : data;
            ex.m = Date.now();
        } else {
            parent.c[basename(abs)] = { t: 'f', d: data, m: Date.now() };
            parent.m = Date.now();
        }
        emit({ type: 'write', path: abs });
        return abs;
    };

    api.touch = (p, o) => {
        o = o || {};
        const abs = norm(p, o.cwd);
        const n = getNode(abs);
        if (n) { need(abs, o.sudo, true); n.m = Date.now(); emit({ type: 'touch', path: abs }); return abs; }
        return api.write(abs, '', o);
    };

    api.mkdir = (p, o) => {
        o = o || {};
        const abs = norm(p, o.cwd);
        if (getNode(abs)) {
            if (o.parents && getNode(abs).t === 'd') return abs;
            throw new FSError('EEXIST', abs);
        }
        const segs = abs.split('/').filter(Boolean);
        let cur = tree, curPath = '';
        for (let i = 0; i < segs.length; i++) {
            curPath += '/' + segs[i];
            let nxt = cur.c[segs[i]];
            if (!nxt) {
                if (i < segs.length - 1 && !o.parents) throw new FSError('ENOENT', curPath);
                need(curPath, o.sudo, true);
                nxt = { t: 'd', c: {}, m: Date.now() };
                cur.c[segs[i]] = nxt;
            } else if (nxt.t !== 'd') {
                throw new FSError('ENOTDIR', curPath);
            }
            cur = nxt;
        }
        emit({ type: 'mkdir', path: abs });
        return abs;
    };

    api.remove = (p, o) => {
        o = o || {};
        const abs = norm(p, o.cwd);
        if (abs === '/') throw new FSError('EACCES', abs);
        const parent = getNode(dirname(abs));
        const n = parent && parent.c ? parent.c[basename(abs)] : null;
        if (!n) throw new FSError('ENOENT', abs);
        need(abs, o.sudo, true);
        if (n.ro && !o.sudo) throw new FSError('EACCES', abs);
        if (n.t === 'd' && !o.recursive) {
            if (o.rmdir) { if (Object.keys(n.c).length) throw new FSError('ENOTEMPTY', abs); }
            else throw new FSError('EISDIR', abs);
        }
        delete parent.c[basename(abs)];
        emit({ type: 'remove', path: abs });
        return abs;
    };

    function clone(n) { return JSON.parse(JSON.stringify(n)); }

    api.copy = (from, to, o) => {
        o = o || {};
        const a = norm(from, o.cwd);
        let b = norm(to, o.cwd);
        const n = getNode(a);
        if (!n) throw new FSError('ENOENT', a);
        need(a, o.sudo, false);
        if (n.t === 'd' && !o.recursive) throw new FSError('EISDIR', a);
        const dest = getNode(b);
        if (dest && dest.t === 'd') b = (b === '/' ? '' : b) + '/' + basename(a);
        if (b === a || b.startsWith(a + '/')) throw new FSError('EINVAL', b);
        const parent = getNode(dirname(b));
        if (!parent) throw new FSError('ENOENT', dirname(b));
        if (parent.t !== 'd') throw new FSError('ENOTDIR', dirname(b));
        need(b, o.sudo, true);
        const copy = clone(n);
        delete copy.o; delete copy.ro;
        copy.m = Date.now();
        parent.c[basename(b)] = copy;
        emit({ type: 'copy', path: b });
        return b;
    };

    api.rename = (from, to, o) => {
        o = o || {};
        const a = norm(from, o.cwd);
        let b = norm(to, o.cwd);
        const pa = getNode(dirname(a));
        const n = pa && pa.c ? pa.c[basename(a)] : null;
        if (!n) throw new FSError('ENOENT', a);
        need(a, o.sudo, true);
        if (n.ro && !o.sudo) throw new FSError('EACCES', a);
        const dest = getNode(b);
        if (dest && dest.t === 'd') b = (b === '/' ? '' : b) + '/' + basename(a);
        if (b === a) return b;
        if (b.startsWith(a + '/')) throw new FSError('EINVAL', b);
        const pb = getNode(dirname(b));
        if (!pb) throw new FSError('ENOENT', dirname(b));
        if (pb.t !== 'd') throw new FSError('ENOTDIR', dirname(b));
        need(b, o.sudo, true);
        const existing = pb.c[basename(b)];
        if (existing && existing.t === 'd' && Object.keys(existing.c).length) throw new FSError('ENOTEMPTY', b);
        delete pa.c[basename(a)];
        pb.c[basename(b)] = n;
        n.m = Date.now();
        emit({ type: 'rename', path: b, from: a });
        return b;
    };

    api.walk = (p, fn, o) => {
        const abs = norm(p, o && o.cwd);
        const n = getNode(abs);
        if (!n) throw new FSError('ENOENT', abs);
        need(abs, o && o.sudo, false);
        (function rec(path, node) {
            fn(path, node.t === 'd' ? { type: 'dir', size: 4096 } : { type: 'file', size: sizeOf(node), bin: !!node.bin });
            if (node.t === 'd') Object.keys(node.c).sort().forEach(k => rec((path === '/' ? '' : path) + '/' + k, node.c[k]));
        })(abs, n);
    };

    api.uniqueName = (dirPath, name) => {
        const abs = norm(dirPath);
        const dir = getNode(abs);
        if (!dir || dir.t !== 'd' || !dir.c[name]) return name;
        const dot = name.lastIndexOf('.');
        const base = dot > 0 ? name.slice(0, dot) : name;
        const ext = dot > 0 ? name.slice(dot) : '';
        let i = 2;
        while (dir.c[base + ' (' + i + ')' + ext]) i++;
        return base + ' (' + i + ')' + ext;
    };

    // ---------- kosz ----------
    api.trash = p => {
        const abs = norm(p);
        const parent = getNode(dirname(abs));
        const n = parent && parent.c ? parent.c[basename(abs)] : null;
        if (!n) throw new FSError('ENOENT', abs);
        need(abs, false, true);
        if (n.ro) throw new FSError('EACCES', abs);
        api.mkdir(TRASH, { parents: true });
        const name = api.uniqueName(TRASH, basename(abs));
        delete parent.c[basename(abs)];
        n.o = abs;
        getNode(TRASH).c[name] = n;
        emit({ type: 'trash', path: abs });
        return name;
    };
    api.trashList = () => { api.mkdir(TRASH, { parents: true }); return api.list(TRASH); };
    api.trashRestore = name => {
        const tr = getNode(TRASH);
        const n = tr && tr.c[name];
        if (!n) throw new FSError('ENOENT', name);
        let dest = n.o || (HOME + '/' + name);
        const dir = dirname(dest);
        api.mkdir(dir, { parents: true });
        const unique = api.uniqueName(dir, basename(dest));
        dest = (dir === '/' ? '' : dir) + '/' + unique;
        delete tr.c[name];
        delete n.o;
        getNode(dir).c[unique] = n;
        emit({ type: 'restore', path: dest });
        return dest;
    };
    api.trashDelete = name => {
        const tr = getNode(TRASH);
        if (!tr || !tr.c[name]) throw new FSError('ENOENT', name);
        delete tr.c[name];
        emit({ type: 'trashdelete', path: name });
    };
    api.trashEmpty = () => {
        const tr = getNode(TRASH);
        if (tr) tr.c = {};
        emit({ type: 'trashempty' });
    };

    // ---------- uzupełnianie ścieżek (Tab) ----------
    api.complete = (word, cwd, onlyDirs) => {
        const slash = word.lastIndexOf('/');
        const dirPart = slash >= 0 ? word.slice(0, slash + 1) : '';
        const namePart = slash >= 0 ? word.slice(slash + 1) : word;
        let entries;
        try { entries = api.list(dirPart || '.', { cwd }); } catch (e) { return []; }
        return entries
            .filter(e => e.name.startsWith(namePart) && (namePart || e.name[0] !== '.') && (!onlyDirs || e.type === 'dir'))
            .map(e => dirPart + e.name + (e.type === 'dir' ? '/' : ''));
    };

    api.reset = () => {
        tree = defaultTree();
        scheduleSave(true);
        emit({ type: 'reset' });
    };

    load();
    root.PCFS = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);