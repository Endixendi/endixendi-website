/**
 * Wspólne elementy gier planszowych (szachy, warcaby).
 * Osiągnięcia, statystyki, reset postępu, powiadomienia i dźwięki generowane w przeglądarce (bez plików audio).
 * Ładować PO storage.js, a PRZED plikiem danej gry.
 */
(function () {
    'use strict';

    const NS = 'endixendi:';

    // ==========================================================================
    // Powiadomienia (np. odblokowane osiągnięcie)
    // ==========================================================================
    function showToast(text) {
        // W natywnym pełnym ekranie widać tylko ten element, więc powiadomienia trafiają do niego
        const host = document.fullscreenElement || document.webkitFullscreenElement || document.body;
        let box = document.getElementById('bgToasts');
        if (!box) {
            box = document.createElement('div');
            box.id = 'bgToasts';
            box.className = 'bg-toasts';
            box.setAttribute('aria-live', 'polite');
        }
        if (box.parentNode !== host) host.appendChild(box);
        const toast = document.createElement('div');
        toast.className = 'bg-toast';
        toast.textContent = text;
        box.appendChild(toast);
        while (box.children.length > 3) box.removeChild(box.firstChild);
        setTimeout(() => { if (toast.parentNode) toast.parentNode.removeChild(toast); }, 3800);
    }

    // ==========================================================================
    // Zapamiętane wybory (poziom trudności, kolor) - tylko dozwolone wartości
    // ==========================================================================
    function loadChoice(gameKey, name, allowed, fallback) {
        const value = store.get(NS + gameKey + ':' + name, fallback);
        return allowed.indexOf(value) !== -1 ? value : fallback;
    }

    function saveChoice(gameKey, name, value) {
        store.set(NS + gameKey + ':' + name, value);
    }

    // ==========================================================================
    // Pełny ekran: przycisk w stylu pozostałych gier (assets/js/fullscreen.js ładować PRZED grą).
    // container = sekcja z grą, button = przycisk .fullscreen-btn
    // ==========================================================================
    function bindFullscreen(container, button) {
        if (!container || !button) return;
        const FS = window.GameFullscreen;
        if (!FS) { button.hidden = true; return; }

        function update() {
            const active = FS.isActive(container);
            button.textContent = active ? '✕' : '⛶';
            button.title = active ? 'Wyjdź z pełnego ekranu' : 'Pełny ekran';
            button.setAttribute('aria-label', button.title);
        }

        button.addEventListener('click', () => FS.toggle(container, update));
        document.addEventListener('fullscreenchange', update);
        document.addEventListener('webkitfullscreenchange', update);
        // Zapasowy tryb (iPhone): wyjście klawiszem Escape
        document.addEventListener('keydown', e => {
            if (e.key === 'Escape' && container.classList.contains('is-fullscreen')) {
                container.classList.remove('is-fullscreen');
                update();
            }
        });
        update();
    }

    // ==========================================================================
    // Statystyki i osiągnięcia
    // config: { key, achievements: [{ id, icon, name, desc, goal?, progress?(), hint?(value, goal) }] }
    // Zapis: endixendi:<key>:stats i endixendi:<key>:ach
    // ==========================================================================
    function createProgress(config) {
        const statsKey = NS + config.key + ':stats';
        const achKey = NS + config.key + ':ach';
        const LEVELS = ['easy', 'normal', 'hard'];

        function freshStats() {
            return { games: 0, wins: 0, losses: 0, draws: 0, winsByLevel: { easy: 0, normal: 0, hard: 0 } };
        }

        function normalize(raw) {
            const s = Object.assign(freshStats(), raw && typeof raw === 'object' ? raw : {});
            s.winsByLevel = Object.assign({ easy: 0, normal: 0, hard: 0 }, s.winsByLevel || {});
            ['games', 'wins', 'losses', 'draws'].forEach(k => { s[k] = Number(s[k]) > 0 ? Math.floor(Number(s[k])) : 0; });
            LEVELS.forEach(k => { s.winsByLevel[k] = Number(s.winsByLevel[k]) > 0 ? Math.floor(Number(s.winsByLevel[k])) : 0; });
            return s;
        }

        let stats = normalize(store.getJSON(statsKey, {}));
        const savedAch = store.getJSON(achKey, []);
        const unlocked = new Set(Array.isArray(savedAch) ? savedAch : []);

        function save() {
            store.setJSON(statsKey, stats);
            store.setJSON(achKey, Array.from(unlocked));
        }

        function render() {
            const list = document.getElementById('achievementsList');
            const progressEl = document.getElementById('achievementsProgress');
            const statsEl = document.getElementById('achievementsStats');

            if (progressEl) {
                progressEl.textContent = `Odblokowano ${unlocked.size} z ${config.achievements.length} osiągnięć.`;
            }
            if (statsEl) {
                statsEl.textContent = `Partie: ${stats.games} • Wygrane: ${stats.wins} • Porażki: ${stats.losses} • Remisy: ${stats.draws}`;
            }
            if (!list) return;

            list.innerHTML = '';
            config.achievements.forEach(a => {
                const done = unlocked.has(a.id);
                const li = document.createElement('li');
                li.className = 'achievement' + (done ? ' unlocked' : '');

                const icon = document.createElement('span');
                icon.className = 'achievement-icon';
                icon.textContent = done ? a.icon : '🔒';

                const body = document.createElement('span');
                body.className = 'achievement-body';
                const name = document.createElement('strong');
                name.textContent = a.name;
                const desc = document.createElement('small');
                desc.textContent = a.desc;
                body.appendChild(name);
                body.appendChild(desc);

                // Pasek postępu dla osiągnięć z celem liczbowym
                if (!done && a.goal && typeof a.progress === 'function') {
                    const value = Math.min(a.goal, a.progress());
                    const bar = document.createElement('span');
                    bar.className = 'achievement-bar';
                    const fill = document.createElement('span');
                    fill.className = 'achievement-bar-fill';
                    fill.style.width = Math.round((value / a.goal) * 100) + '%';
                    bar.appendChild(fill);
                    const hint = document.createElement('small');
                    hint.textContent = typeof a.hint === 'function' ? a.hint(value, a.goal) : `${value} / ${a.goal}`;
                    body.appendChild(bar);
                    body.appendChild(hint);
                }

                li.appendChild(icon);
                li.appendChild(body);
                list.appendChild(li);
            });
        }

        function unlock(id) {
            if (unlocked.has(id)) return false;
            const a = config.achievements.find(x => x.id === id);
            if (!a) return false;
            unlocked.add(id);
            save();
            render();
            showToast(`${a.icon} Osiągnięcie: ${a.name}`);
            return true;
        }

        // result: 'win' | 'loss' | 'draw'; level: 'easy' | 'normal' | 'hard'
        function recordResult(result, level) {
            stats.games++;
            if (result === 'win') {
                stats.wins++;
                if (stats.winsByLevel[level] !== undefined) stats.winsByLevel[level]++;
            } else if (result === 'loss') {
                stats.losses++;
            } else {
                stats.draws++;
            }
            save();
            render();
        }

        function reset() {
            stats = freshStats();
            unlocked.clear();
            store.remove(statsKey);
            store.remove(achKey);
            render();
        }

        // Przycisk "Wyzeruj rekord i osiągnięcia" (taki sam jak w pozostałych grach)
        function bindReset(button, confirmText, onReset) {
            if (!button) return;
            button.addEventListener('click', () => {
                if (!window.confirm(confirmText)) return;
                reset();
                if (typeof onReset === 'function') onReset();
            });
        }

        return {
            get stats() { return stats; },
            isUnlocked: id => unlocked.has(id),
            unlock, recordResult, render, reset, bindReset
        };
    }

    // ==========================================================================
    // Dźwięk: krótkie tony generowane w przeglądarce (Web Audio API), bez plików audio.
    // Każdy efekt to 1-4 tony z oscylatora (sinus / trójkąt / prostokąt) z szybkim narastaniem
    // i wygaszaniem. Głośność zapisywana w pamięci przeglądarki (endixendi:<gra>:volume).
    // ==========================================================================
    function createSound(gameKey) {
        const key = NS + gameKey + ':volume';
        const saved = parseFloat(store.get(key, '0.3'));
        let volume = isNaN(saved) ? 0.3 : Math.min(1, Math.max(0, saved));
        let ctx = null;

        function audio() {
            if (!ctx) {
                const AC = window.AudioContext || window.webkitAudioContext;
                if (!AC) return null;
                try { ctx = new AC(); } catch (e) { return null; }
            }
            if (ctx.state === 'suspended' && ctx.resume) ctx.resume();
            return ctx;
        }

        // freq: częstotliwość (Hz), start: opóźnienie (s), dur: czas trwania (s),
        // type: kształt fali, peak: względna głośność, slideTo: częstotliwość końcowa (glissando)
        function tone(freq, start, dur, type, peak, slideTo) {
            if (volume <= 0) return;
            const a = audio();
            if (!a) return;
            try {
                const t0 = a.currentTime + start;
                const osc = a.createOscillator();
                const gain = a.createGain();
                osc.type = type || 'sine';
                osc.frequency.setValueAtTime(freq, t0);
                if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
                const top = Math.max(0.0002, (peak || 0.5) * volume * 0.5);
                gain.gain.setValueAtTime(0.0001, t0);
                gain.gain.exponentialRampToValueAtTime(top, t0 + 0.01);
                gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
                osc.connect(gain);
                gain.connect(a.destination);
                osc.start(t0);
                osc.stop(t0 + dur + 0.03);
            } catch (e) { /* brak dźwięku - gra działa dalej */ }
        }

        const sounds = {
            move()    { tone(520, 0, 0.08, 'triangle', 0.7, 380); },
            capture() { tone(230, 0, 0.13, 'square', 0.5, 110); tone(340, 0.03, 0.09, 'triangle', 0.5); },
            check()   { tone(660, 0, 0.1, 'square', 0.4); tone(880, 0.11, 0.15, 'square', 0.4); },
            promote() { [440, 554, 659, 880].forEach((f, i) => tone(f, i * 0.07, 0.14, 'triangle', 0.6)); },
            win()     { [523, 659, 784, 1046].forEach((f, i) => tone(f, i * 0.12, 0.22, 'triangle', 0.7)); },
            lose()    { [392, 330, 262, 196].forEach((f, i) => tone(f, i * 0.14, 0.26, 'triangle', 0.7)); },
            draw()    { tone(440, 0, 0.2, 'triangle', 0.6); tone(440, 0.26, 0.2, 'triangle', 0.6); },
            getVolume() { return volume; },
            setVolume(v) {
                const n = parseFloat(v);
                volume = isNaN(n) ? volume : Math.min(1, Math.max(0, n));
                store.set(key, volume);
            },
            // Suwak głośności efektów (#volume-effects, jak w pozostałych grach)
            bind(range) {
                if (!range) return;
                range.value = volume;
                range.addEventListener('input', () => sounds.setVolume(range.value));
                range.addEventListener('change', () => sounds.move());
            }
        };
        return sounds;
    }

    window.BoardGames = { showToast, loadChoice, saveChoice, bindFullscreen, createProgress, createSound };
})();