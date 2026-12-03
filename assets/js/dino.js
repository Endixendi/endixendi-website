/**
 * Gra Dino - Cyber-Arcade
 *
 * Funkcje:
 *  - tarcza ładowana kryształami, drony, UFO (z oryginału)
 *  - pauza (P / przycisk / automatycznie po ukryciu karty)
 *  - zmienna wysokość skoku (przytrzymaj = wyżej), bufor skoku, szybkie opadanie
 *  - nowe przeszkody: grupy kaktusów, szybkie drony z ostrzeżeniem
 *  - drony latają na 3 wysokościach (wysoko = nic nie rób, środek = kucnij lub skocz, nisko = skocz)
 *  - easter eggi na niebie co 5000 pkt (UFO, UFO z paczką, meteory, rakieta, Księżyc, kosmici, złota kometa)
 *  - 7 biomów, każdy z własną mechaniką (burze piaskowe, grawitacja, kule ognia, dłuższe power-upy...)
 *  - fala dronów co 10 000 pkt (nagroda: pełna tarcza)
 *  - nowe power-upy: Dash, EMP, Lekkość
 *  - duch najlepszego biegu (włącznik), Top 3 wyników, ukryty kod, 24 osiągnięcia
 *  - płynność niezależna od odświeżania ekranu (60 / 144 / 300 Hz): stałe kroki fizyki, limit FPS w ustawieniach
 *  - power-upy: magnes, spowolnienie czasu, punkty x2
 *  - biomy zmieniające się wraz z wynikiem
 *  - cząsteczki, wstrząsy ekranu, ślad, squash & stretch, wolne tempo przy śmierci
 *  - skórki Dino odblokowywane rekordem, osiągnięcia i statystyki w localStorage
 *  - wibracje na telefonie, tapnięcie w planszę = skok
 */

const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

// Elementy UI
const dinoContainer = document.getElementById('dinoContainer');
const fullscreenBtn = document.getElementById('fullscreenBtn');
const pauseBtn = document.getElementById('pauseBtn');
const pauseMenu = document.getElementById('pauseMenu');
const resumeBtn = document.getElementById('resumeBtn');
const scoreEl = document.getElementById('score');
const highScoreEl = document.getElementById('highScore');
const menu = document.getElementById('menu');
const startBtn = document.getElementById('startBtn');
const gameOverMenu = document.getElementById('gameOverMenu');
const finalScoreEl = document.getElementById('finalScore');
const finalHighScoreEl = document.getElementById('finalHighScore');
const runStatsEl = document.getElementById('runStats');
const totalStatsEl = document.getElementById('totalStats');
const restartBtn = document.getElementById('restartBtn');
const volumeControl = document.getElementById('volume-music');
const volumeControl1 = document.getElementById('volume-effects');
const skinSelect = document.getElementById('skinSelect');
const jumpBtn = document.getElementById('jumpBtn');
const crouchBtn = document.getElementById('crouchBtn');

// Dźwięki
const bgMusic = new Audio("assets/sounds/dino/dino-bg.mp3");
const jumpSound = new Audio("assets/sounds/global/jump.mp3");
const gameOverSound = new Audio("assets/sounds/global/gameover-sad.mp3");
const milestoneSound = new Audio("assets/sounds/global/point.mp3");
const point1000Sound = new Audio("assets/sounds/global/line-clear.mp3");
const explosionSound = new Audio("assets/sounds/global/explosion.mp3");

const effectSounds = [jumpSound, gameOverSound, milestoneSound, point1000Sound, explosionSound];

bgMusic.loop = true;

// Głośność startowa zgodna z suwakami w HTML
bgMusic.volume = volumeControl ? parseFloat(volumeControl.value) : 0.3;
effectSounds.forEach(snd => {
    snd.volume = volumeControl1 ? parseFloat(volumeControl1.value) : 0.3;
});

function playSound(snd) {
    snd.currentTime = 0;
    snd.play().catch(() => {});
}

function vibrate(ms) {
    if (navigator.vibrate) navigator.vibrate(ms);
}

// --- STAŁE ---

// WIRTUALNA ROZDZIELCZOŚĆ (Stałe proporcje gry)
const V_WIDTH = 800;
const V_HEIGHT = 350;
const GROUND_MARGIN = 15;

const JUMP_BUFFER_TIME = 0.12;   // s - skok wciśnięty tuż przed lądowaniem i tak się wykona
const POWER_DURATION = 7;        // s - czas działania power-upów
const POWER_DEFS = {             // czas działania każdego power-upa (EMP działa natychmiast)
    magnet: POWER_DURATION,
    slow:   POWER_DURATION,
    double: POWER_DURATION,
    dash:   3.5,
    float:  POWER_DURATION
};
const MAX_GAME_SPEED = 820;
const MAX_PARTICLES = 350;
const START_SPEED = 350;
const MAX_STEP = 1 / 120;    // maks. krok symulacji (s) - fizyka jest taka sama na 60, 144 i 300 Hz

// Wysokości lotu dronów (y górnej krawędzi drona)
//  high - leci nad głową stojącego Dino: NIE skacz (skok = zderzenie), po prostu biegnij
//  mid  - na wysokości głowy: kucnij (S / ↓) albo przeskocz
//  low  - tuż nad ziemią: kucanie nie pomoże, trzeba skoczyć
const DRONE_LANES = {
    high: V_HEIGHT - 118,
    mid:  V_HEIGHT - 68,
    low:  V_HEIGHT - 42
};
const EGG_INTERVAL = 5000;   // co ile punktów pojawia się easter egg na niebie
const WAVE_INTERVAL = 10000; // co ile punktów nadlatuje fala dronów
const GHOST_HZ = 20;         // próbek na sekundę w nagraniu ducha
const GHOST_MAX = 6000;      // maks. długość nagrania (5 minut)

let scale = 1;

// --- ZAPIS (localStorage przez store) ---

// --- STAN GRY ---

let player = null;
let obstacles = [];
let clouds = [];
let stars = [];
let items = [];
let particles = [];
let toasts = [];
let warnings = [];
let skyEvents = [];   // aktywne easter eggi na niebie
let lastDroneLane = null;
let ambient = [];            // pył, śnieg, iskry (efekty biomów)
let gust = null;             // trwająca burza piaskowa
let nextGustIn = 8;
let spawnAcc = 0;
let wave = null;             // trwająca fala dronów
let nextWaveScore = WAVE_INTERVAL;
let flash = 0;               // biały błysk (EMP, kod)
let ghostRec = [];           // nagranie bieżącego biegu
let ghostSampleT = 0;
let konamiArmed = false;
let konamiBuf = [];

let score = 0;
let gameOver = false;
let paused = false;
let dying = false;
let deathTimer = 0;
let gameSpeed = START_SPEED;
let lastTime = 0;
let rafId = null;

let spawnTimer = 0;
let nextSpawn = 1.5;
let itemSpawnTimer = 0;
let nextItemAt = 5;
let powerSpawnTimer = 0;
let nextPowerAt = 12;
let scoreTimer = 0;
let nextSpeedMilestone = 1000;
let nextUfoScore = 5000;
let groundOffset = 0;
let shakeMag = 0;
let jumpBuffer = 0;

let highScore = parseInt(store.get("highScore"), 10) || 0;
highScoreEl.textContent = highScore;

// System tarczy (ładowanej kryształami)
let shieldEnergy = 0;

// Power-upy (pozostały czas w sekundach)
const power = { magnet: 0, slow: 0, double: 0, dash: 0, float: 0 };
const powerMax = {};   // pełny czas ostatnio zebranego power-upa (do paska)

// Statystyki jednego biegu
function createRun() {
    return {
        crystals: 0, shieldBreaks: 0, time: 0, noCrouchTime: 0, distance: 0, powerKinds: [], newAch: [],
        drones: 0, highClean: 0, crouchUnder: 0, gifts: 0, comets: 0, waves: 0, smashed: 0, empBest: 0,
        gusts: 0, maxBiome: 0, konami: false, startHigh: 0
    };
}
let run = createRun();

// Statystyki globalne i osiągnięcia
const stats = Object.assign({ games: 0, crystals: 0, distance: 0, bestTime: 0 }, store.getJSON('dinoStats', {}));
const achSaved = store.getJSON('dinoAch', []);
const unlockedAch = new Set(Array.isArray(achSaved) ? achSaved : []);

// Zobaczone easter eggi, Top 5 i duch rekordu (zapis w localStorage)
const eggsSaved = store.getJSON('dinoEggs', []);
const seenEggs = new Set(Array.isArray(eggsSaved) ? eggsSaved : []);
let top3 = store.getJSON('dinoTop3', store.getJSON('dinoTop5', []));
if (!Array.isArray(top3)) top3 = [];
top3 = top3.slice(0, 3);
let ghostBest = store.getJSON('dinoGhost', null);
if (!Array.isArray(ghostBest)) ghostBest = null;
let ghostScore = ghostBest ? (parseInt(store.get('dinoGhostScore'), 10) || 0) : 0;
let ghostOn = store.getJSON('dinoGhostOn', true) !== false;

// Monitorowanie wciśniętych klawiszy
const keys = {
    ArrowUp: false,
    Space: false,
    ArrowDown: false,
    KeyS: false,
    KeyW: false,
    JumpBtn: false
};

// --- SKÓRKI ---

const SKINS = [
    { id: 'classic', name: 'Klasyczny',   unlock: 0 },
    { id: 'gold',    name: 'Złoty',       unlock: 25000,   color: '#ffcc00' },
    { id: 'pink',    name: 'Neon różowy', unlock: 50000,   color: '#ff2fa0' },
    { id: 'emerald', name: 'Szmaragdowy', unlock: 100000,  color: '#00e676' },
    { id: 'rainbow', name: 'Tęczowy',     unlock: 250000,  effect: 'rainbow' },
    { id: 'ghost',   name: 'Widmo',       unlock: 500000,  color: '#9fd8ff', effect: 'ghost' },
    { id: 'diamond', name: 'Diament',     unlock: 1000000, effect: 'diamond' }
];

let currentSkin = String(store.get('dinoSkin') || 'classic').replace(/"/g, '');

function refreshSkinOptions() {
    if (!skinSelect) return;
    const cur = SKINS.find(s => s.id === currentSkin);
    if (!cur || highScore < cur.unlock) currentSkin = 'classic';

    skinSelect.innerHTML = '';
    SKINS.forEach(s => {
        const opt = document.createElement('option');
        const locked = highScore < s.unlock;
        opt.value = s.id;
        opt.disabled = locked;
        opt.textContent = locked ? `🔒 ${s.name} (rekord ${s.unlock.toLocaleString('pl-PL')})` : s.name;
        skinSelect.appendChild(opt);
    });
    skinSelect.value = currentSkin;
}

function getSkin() {
    return SKINS.find(sk => sk.id === currentSkin) || SKINS[0];
}

function getSkinColor() {
    const skin = getSkin();
    const t = performance.now();
    if (skin.effect === 'rainbow') return `hsl(${Math.floor(t / 8) % 360}, 100%, 60%)`;
    if (skin.effect === 'diamond') return `hsl(190, 100%, ${Math.round(75 + Math.sin(t / 180) * 15)}%)`;
    return skin.color || getAccentColor('#00aaff');
}

// --- BIOMY ---

const BIOMES = [
    { from: 0,     name: 'Neonowe Miasto',  hint: '',                          top: [15, 17, 21], bottom: [22, 28, 42],   ground: [255, 255, 255], stars: 0.5 },
    { from: 2500,  name: 'Pustynia',        hint: 'uwaga na burze piaskowe',   top: [40, 22, 14], bottom: [100, 54, 26],  ground: [255, 190, 120], stars: 0.35, effect: 'sand' },
    { from: 5000,  name: 'Kryształowy Las', hint: 'kryształy 2x częściej',     top: [8, 28, 24],  bottom: [14, 68, 54],   ground: [120, 255, 210], stars: 0.5,  mods: { crystalInterval: 0.5 } },
    { from: 8000,  name: 'Kosmos',          hint: 'niska grawitacja',          top: [0, 0, 6],    bottom: [20, 4, 44],    ground: [200, 160, 255], stars: 1,    mods: { gravity: 0.82 } },
    { from: 12000, name: 'Lodowa Kraina',   hint: 'power-upy trwają dłużej',   top: [10, 24, 44], bottom: [44, 92, 136],  ground: [210, 240, 255], stars: 0.3,  effect: 'snow', mods: { powerMul: 1.5 } },
    { from: 16000, name: 'Wulkan',          hint: 'uwaga na kule ognia',       top: [30, 6, 4],   bottom: [104, 22, 8],   ground: [255, 120, 60],  stars: 0.2,  effect: 'embers' },
    { from: 20000, name: 'Neonowy Zmierzch', hint: 'więcej power-upów',        top: [26, 4, 48],  bottom: [128, 22, 112], ground: [255, 80, 200],  stars: 0.6,  mods: { powerInterval: 0.6 } }
];
const BIOME_BLEND = 500; // ile punktów trwa płynne przejście

function lerp(a, b, t) { return a + (b - a) * t; }
function lerpColor(a, b, t) { return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; }
function rgb(c, a) {
    const base = `${Math.round(c[0])}, ${Math.round(c[1])}, ${Math.round(c[2])}`;
    return a === undefined ? `rgb(${base})` : `rgba(${base}, ${a})`;
}

function getBiomeState(sc) {
    let idx = 0;
    for (let i = BIOMES.length - 1; i >= 0; i--) {
        if (sc >= BIOMES[i].from) { idx = i; break; }
    }
    const cur = BIOMES[idx];
    const base = { idx, name: cur.name, hint: cur.hint || '', mods: cur.mods || {}, effect: cur.effect || null };
    if (idx === 0) {
        return Object.assign(base, { top: cur.top, bottom: cur.bottom, ground: cur.ground, stars: cur.stars });
    }
    const prev = BIOMES[idx - 1];
    const t = Math.min(1, (sc - cur.from) / BIOME_BLEND);
    const e = t * t * (3 - 2 * t);
    return Object.assign(base, {
        top: lerpColor(prev.top, cur.top, e),
        bottom: lerpColor(prev.bottom, cur.bottom, e),
        ground: lerpColor(prev.ground, cur.ground, e),
        stars: lerp(prev.stars, cur.stars, e)
    });
}

// Modyfikator rozgrywki z aktualnego biomu (np. grawitacja, czas power-upów)
function biomeMod(key, def = 1) {
    const v = currentBiome && currentBiome.mods ? currentBiome.mods[key] : undefined;
    return v === undefined ? def : v;
}

let currentBiome = getBiomeState(0);
let biomeScore = 0;          // wynik, dla którego policzono biom (biom liczymy tylko przy zmianie wyniku)
let bgGrad = null;           // zbuforowany gradient tła
let shownScore = -1;         // wynik aktualnie wpisany w DOM
let shakeX = 0, shakeY = 0, shakeT = 0;
let frameLimit = Number(store.getJSON('dinoFps', 0)) || 0;   // 0 = tyle klatek, ile ma ekran
let rafPrev = 0;
let frameEst = 1000 / 60;    // szacowany czas klatki ekranu (ms)
let currentBiomeIdx = 0;

// --- OSIĄGNIĘCIA ---

const ACHIEVEMENTS = [
    { id: 'score1000',  icon: '🔥', name: 'Rozgrzewka',     desc: 'Zdobądź 1000 punktów w jednej grze.',               goal: 1000,  test: () => score >= 1000 },
    { id: 'score5000',  icon: '🏃', name: 'Maratończyk',    desc: 'Zdobądź 5000 punktów w jednej grze.',               goal: 5000,  test: () => score >= 5000 },
    { id: 'score10000', icon: '👑', name: 'Legenda',        desc: 'Zdobądź 10 000 punktów w jednej grze.',             goal: 10000, test: () => score >= 10000 },
    { id: 'crystals10', icon: '💎', name: 'Kolekcjoner',    desc: 'Zbierz 10 kryształów w jednej grze.',                test: () => run.crystals >= 10 },
    { id: 'shield3',    icon: '🛡️', name: 'Niezniszczalny', desc: 'Przetrwaj 3 uderzenia dzięki tarczy w jednej grze.', test: () => run.shieldBreaks >= 3 },
    { id: 'noCrouch60', icon: '🦖', name: 'Bez kucania',    desc: 'Biegnij 60 sekund z rzędu bez kucania.',             test: () => run.noCrouchTime >= 60 },
    { id: 'powers3',    icon: '⚡', name: 'Władca mocy',    desc: 'Zbierz 3 różne power-upy w jednej grze.', test: () => run.powerKinds.length >= 3 },
    { id: 'time180',    icon: '⏱️', name: 'Wytrwały',       desc: 'Przetrwaj 3 minuty w jednej grze.',                  test: () => run.time >= 180 },
    { id: 'drones15',    icon: '🛸', name: 'Pogromca dronów',  desc: 'Ominij 15 dronów w jednej grze.',                              test: () => run.drones >= 15 },
    { id: 'crouch5',     icon: '🙇', name: 'Pod radarem',      desc: 'Przejdź w kucaniu pod 5 dronami w jednej grze.',               test: () => run.crouchUnder >= 5 },
    { id: 'highClean5',  icon: '😎', name: 'Zimna krew',       desc: 'Przebiegnij pod 5 wysokimi dronami bez skoku w jednej grze.',  test: () => run.highClean >= 5 },
    { id: 'gift',        icon: '🎁', name: 'Listonosz',        desc: 'Złap paczkę zrzuconą przez UFO.',                              test: () => run.gifts >= 1 },
    { id: 'comet',       icon: '☄️', name: 'Łowca komet',      desc: 'Złap złotą kometę skokiem.',                                   test: () => run.comets >= 1 },
    { id: 'allEggs',     icon: '🔭', name: 'Obserwator nieba', desc: 'Zobacz wszystkie easter eggi na niebie.',                      test: () => seenEggs.size >= SKY_EVENTS.length },
    { id: 'wave1',       icon: '🌊', name: 'Fala pokonana',    desc: 'Przetrwaj falę dronów (10 000 pkt).',                          test: () => run.waves >= 1 },
    { id: 'dash3',       icon: '💥', name: 'Taranowanie',      desc: 'Rozbij 3 przeszkody Dashem w jednej grze.',                    test: () => run.smashed >= 3 },
    { id: 'emp4',        icon: '📡', name: 'Impuls',           desc: 'Zniszcz 4 przeszkody jednym EMP.',                             test: () => run.empBest >= 4 },
    { id: 'powers5',     icon: '🔋', name: 'Mistrz mocy',      desc: 'Zbierz 5 różnych power-upów w jednej grze.',                   test: () => run.powerKinds.length >= 5 },
    { id: 'sandstorm',   icon: '🌪️', name: 'Piaskowy tułacz',  desc: 'Przetrwaj 2 burze piaskowe w jednej grze.',                    test: () => run.gusts >= 2 },
    { id: 'iceland',     icon: '❄️', name: 'Zimny start',      desc: 'Dotrzyj do Lodowej Krainy.',                                   test: () => run.maxBiome >= 4 },
    { id: 'volcano',     icon: '🌋', name: 'Ogniomistrz',      desc: 'Dotrzyj do Wulkanu.',                                          test: () => run.maxBiome >= 5 },
    { id: 'synthwave',   icon: '🌆', name: 'Retrofalowiec',    desc: 'Dotrzyj do Neonowego Zmierzchu.',                              test: () => run.maxBiome >= 6 },
    { id: 'konami',      icon: '🎮', name: 'Sekretny kod',     desc: 'Wpisz tajny kod z lat 80. (podpowiedź: strzałki oraz B i A).', test: () => run.konami },
    { id: 'recordBreak', icon: '🏅', name: 'Pogromca rekordu', desc: 'Pobij własny rekord (min. 1000 pkt).',                         test: () => run.startHigh >= 1000 && score > run.startHigh }
];

function checkAchievements() {
    let unlockedNow = false;
    ACHIEVEMENTS.forEach(a => {
        if (!unlockedAch.has(a.id) && a.test()) {
            unlockedAch.add(a.id);
            run.newAch.push(a.name);
            store.setJSON('dinoAch', Array.from(unlockedAch));
            showToast(`🏆 Osiągnięcie: ${a.name}`, '#ffd000');
            unlockedNow = true;
        }
    });
    if (unlockedNow) renderAchievements();
}

// Osiągnięcia za wynik odblokowują się od razu, jeśli rekord już je spełnia (np. rekord sprzed ich dodania)
function syncAchievementsWithHighScore() {
    let changed = false;
    ACHIEVEMENTS.forEach(a => {
        if (a.goal && highScore >= a.goal && !unlockedAch.has(a.id)) {
            unlockedAch.add(a.id);
            changed = true;
        }
    });
    if (changed) store.setJSON('dinoAch', Array.from(unlockedAch));
}

// Lista osiągnięć widoczna na stronie (sekcja #dino-achievements)
function renderAchievements() {
    const list = document.getElementById('achievementsList');
    if (!list) return;

    list.innerHTML = '';
    ACHIEVEMENTS.forEach(a => {
        const done = unlockedAch.has(a.id);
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

        // Pasek postępu na podstawie rekordu (tylko osiągnięcia za wynik)
        if (!done && a.goal) {
            const pct = Math.min(100, Math.round((highScore / a.goal) * 100));
            const bar = document.createElement('span');
            bar.className = 'achievement-bar';
            const fill = document.createElement('span');
            fill.className = 'achievement-bar-fill';
            fill.style.width = pct + '%';
            bar.appendChild(fill);
            const hint = document.createElement('small');
            hint.textContent = `Rekord: ${highScore.toLocaleString('pl-PL')} / ${a.goal.toLocaleString('pl-PL')}`;
            body.appendChild(bar);
            body.appendChild(hint);
        }

        li.appendChild(icon);
        li.appendChild(body);
        list.appendChild(li);
    });

    const progress = document.getElementById('achievementsProgress');
    if (progress) progress.textContent = `Odblokowano: ${unlockedAch.size} / ${ACHIEVEMENTS.length}`;

    const summary = document.getElementById('achievementsStats');
    if (summary) {
        summary.textContent =
            `Rozegrane gry: ${stats.games} • Kryształy: ${stats.crystals} • ` +
            `Dystans: ${Math.round(stats.distance)} m • Najdłuższy bieg: ${stats.bestTime} s`;
    }
}

// Zerowanie rekordu, statystyk i osiągnięć (ta sama opcja i komunikat co w pozostałych grach)
function resetProgress() {
    if (player && !gameOver && !dying && !paused) setPaused(true);
    if (!window.confirm('Na pewno wyzerować rekord, statystyki i osiągnięcia w Dino?')) return;

    const removeKey = k => { try { store.remove(k); } catch (e) { /* brak zapisu */ } };

    highScore = 0;
    removeKey('highScore');
    highScoreEl.textContent = 0;
    if (finalHighScoreEl) finalHighScoreEl.textContent = 0;

    Object.assign(stats, { games: 0, crystals: 0, distance: 0, bestTime: 0 });
    removeKey('dinoStats');

    unlockedAch.clear();
    removeKey('dinoAch');

    seenEggs.clear();
    removeKey('dinoEggs');
    top3 = [];
    removeKey('dinoTop3');
    removeKey('dinoTop5');
    ghostBest = null;
    ghostScore = 0;
    removeKey('dinoGhost');
    removeKey('dinoGhostScore');
    renderTop3();

    // Skórki odblokowuje rekord, więc po wyzerowaniu wraca Klasyczny
    refreshSkinOptions();
    store.set('dinoSkin', currentSkin);
    redrawIdle();
    renderAchievements();
}

function showToast(text, color = '#ffffff') {
    toasts.push({ text, color, t: 0, dur: 3 });
    if (toasts.length > 3) toasts.shift();
}

// --- EKRAN / SKALOWANIE ---

function isFullscreenActive() {
    return GameFullscreen.isActive(dinoContainer);
}

function resizeCanvas() {
    const container = canvas.parentElement;
    if (!container) return;

    const styles = getComputedStyle(container);
    const padX = parseFloat(styles.paddingLeft || 0) + parseFloat(styles.paddingRight || 0);
    const padY = parseFloat(styles.paddingTop || 0) + parseFloat(styles.paddingBottom || 0);

    const innerW = Math.max(100, container.clientWidth - padX);
    const innerH = Math.max(50, container.clientHeight - padY);

    const aspect = V_WIDTH / V_HEIGHT;
    let targetWidth = innerW;
    let targetHeight = targetWidth / aspect;

    if (targetHeight > innerH) {
        targetHeight = innerH;
        targetWidth = targetHeight * aspect;
    }

    // Ostry obraz na ekranach HiDPI (rozmiar CSS ustala stylesheet, tu tylko rozdzielczość płótna)
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    scale = (targetWidth * dpr) / V_WIDTH;
    canvas.width = Math.floor(targetWidth * dpr);
    canvas.height = Math.floor(targetHeight * dpr);
}

// Po zmianie rozmiaru płótno się czyści - odrysuj ostatnią klatkę (pauza / game over)
function redrawIdle() {
    if (player) {
        if (!rafId) render();
    } else {
        ctx.fillStyle = '#0f1115';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
}

// Wynik i rekord (#scoreBoard) leżą poza kontenerem gry, więc w pełnym ekranie nie byłyby widoczne.
// Na czas pełnego ekranu przenosimy je na planszę (dino.css ustawia je w rogu), potem wracają na miejsce.
const scoreBoardEl = document.getElementById('scoreBoard');
const scoreBoardHome = scoreBoardEl
    ? { parent: scoreBoardEl.parentNode, next: scoreBoardEl.nextSibling }
    : null;

function moveScoreBoard(active) {
    if (!scoreBoardEl || !scoreBoardHome || !scoreBoardHome.parent) return;
    const board = canvas.parentElement;
    if (active) {
        if (board && scoreBoardEl.parentNode !== board) board.appendChild(scoreBoardEl);
    } else if (scoreBoardEl.parentNode !== scoreBoardHome.parent) {
        const next = scoreBoardHome.next && scoreBoardHome.next.parentNode === scoreBoardHome.parent
            ? scoreBoardHome.next
            : null;
        scoreBoardHome.parent.insertBefore(scoreBoardEl, next);
    }
}

function updateFullscreenState() {
    const active = isFullscreenActive();
    moveScoreBoard(active);
    if (fullscreenBtn) {
        fullscreenBtn.textContent = active ? '✕' : '⛶';
        fullscreenBtn.title = active ? 'Wyjdź z pełnego ekranu' : 'Pełny ekran';
    }
    document.body.style.overflow = active ? 'hidden' : '';

    setTimeout(() => {
        resizeCanvas();
        redrawIdle();
    }, 50);
}

function toggleFullscreen() {
    GameFullscreen.toggle(dinoContainer, updateFullscreenState);
}

// Kolor akcentu jest buforowany, odświeża się tylko po zmianie motywu (klasy body)
let accentCache = null;
new MutationObserver(() => { accentCache = null; })
    .observe(document.body, { attributes: true, attributeFilter: ['class'] });

function getAccentColor(fallback) {
    if (!accentCache) {
        accentCache = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();
    }
    return accentCache || fallback;
}

// --- CZĄSTECZKI ---

class Particle {
    constructor(x, y, vx, vy, life, size, color, gravity = 0) {
        this.x = x;
        this.y = y;
        this.vx = vx;
        this.vy = vy;
        this.life = life;
        this.maxLife = life;
        this.size = size;
        this.color = color;
        this.gravity = gravity;
    }

    update(dt) {
        this.life -= dt;
        this.vy += this.gravity * dt;
        this.x += this.vx * dt;
        this.y += this.vy * dt;
    }

    draw() {
        ctx.globalAlpha = Math.max(0, this.life / this.maxLife);
        ctx.fillStyle = this.color;
        ctx.fillRect(this.x - this.size / 2, this.y - this.size / 2, this.size, this.size);
    }
}

function burst(x, y, count, color, opts = {}) {
    const { speed = 180, gravity = 400, life = 0.5, size = 3, half = false } = opts;
    for (let i = 0; i < count; i++) {
        const angle = half ? -Math.random() * Math.PI : Math.random() * Math.PI * 2;
        const s = speed * (0.3 + Math.random() * 0.7);
        particles.push(new Particle(
            x, y,
            Math.cos(angle) * s, Math.sin(angle) * s,
            life * (0.6 + Math.random() * 0.6),
            size * (0.6 + Math.random() * 0.8),
            color,
            gravity
        ));
    }
    if (particles.length > MAX_PARTICLES) {
        particles.splice(0, particles.length - MAX_PARTICLES);
    }
}

// --- KLASY I OBIEKTY ---

class Dino {
    constructor() {
        this.normalHeight = 44;
        this.crouchHeight = 22;
        this.width = 44;
        this.height = this.normalHeight;

        this.x = 60;
        this.groundY = V_HEIGHT - this.normalHeight - GROUND_MARGIN;
        this.y = this.groundY;

        this.vy = 0;
        this.gravity = 1600;
        this.jumpForce = -520;
        this.isJumping = false;
        this.isCrouching = false;

        this.hasShield = false;
        this.squash = 0;
        this.trailTimer = 0;
    }

    // Zwraca true, jeśli skok się wykonał
    jump() {
        if (this.isJumping) return false;

        if (this.isCrouching) {
            this.isCrouching = false;
            this.height = this.normalHeight;
        }
        this.y = V_HEIGHT - this.height - GROUND_MARGIN;
        this.vy = this.jumpForce;
        this.isJumping = true;

        playSound(jumpSound);
        burst(this.x + this.width / 2, V_HEIGHT - GROUND_MARGIN, 5,
            'rgba(255, 255, 255, 0.5)', { speed: 90, gravity: 250, life: 0.3, size: 3, half: true });
        return true;
    }

    land(impact) {
        this.squash = Math.min(0.35, impact / 1800);
        burst(this.x + this.width / 2, V_HEIGHT - GROUND_MARGIN, impact > 700 ? 12 : 6,
            'rgba(255, 255, 255, 0.55)', { speed: 110, gravity: 250, life: 0.35, size: 3, half: true });
        if (impact > 800) shakeMag = Math.max(shakeMag, 4);
    }

    update(dt) {
        const down = keys.ArrowDown || keys.KeyS;
        const jumpHeld = keys.Space || keys.ArrowUp || keys.KeyW || keys.JumpBtn;

        if (down && !this.isJumping) {
            if (!this.isCrouching) {
                this.isCrouching = true;
                this.height = this.crouchHeight;
                this.y = V_HEIGHT - this.crouchHeight - GROUND_MARGIN;
            }
        } else if (this.isCrouching) {
            this.isCrouching = false;
            this.height = this.normalHeight;
            this.y = V_HEIGHT - this.normalHeight - GROUND_MARGIN;
        }

        if (!this.isCrouching) {
            let g = this.gravity * biomeMod('gravity') * (power.float > 0 ? 0.62 : 1);
            if (this.isJumping) {
                if (down) g *= 2.6;                          // szybkie opadanie
                else if (this.vy < 0 && !jumpHeld) g *= 1.8; // puszczony klawisz = krótki skok
            }

            this.y += this.vy * dt + 0.5 * g * dt * dt;   // dokładnie dla stałej grawitacji w kroku
            this.vy += g * dt;

            const ground = V_HEIGHT - this.height - GROUND_MARGIN;
            if (this.y >= ground) {
                const wasInAir = this.isJumping;
                const impact = Math.abs(this.vy);
                this.y = ground;
                this.vy = 0;
                this.isJumping = false;

                if (wasInAir) {
                    this.land(impact);
                    if (jumpBuffer > 0) {
                        jumpBuffer = 0;
                        this.jump();
                    }
                }
            }
        }

        this.squash = Math.max(0, this.squash - dt * 3);

        // Ślad przy dużej prędkości lub tęczowej skórce
        this.trailTimer += dt;
        if (this.trailTimer >= 0.03) {
            this.trailTimer = 0;
            const skin = getSkin();
            if (skin.effect === 'diamond' && Math.random() < 0.6) {
                particles.push(new Particle(
                    this.x + Math.random() * this.width, this.y + Math.random() * this.height,
                    -20 + Math.random() * 40, -30 - Math.random() * 30, 0.5, 2, '#ffffff', 0
                ));
            }
            if (gameSpeed >= 520 || power.dash > 0 || skin.effect === 'rainbow' || skin.effect === 'diamond') {
                particles.push(new Particle(
                    this.x + 2, this.y + Math.random() * this.height,
                    -gameSpeed * 0.25, 0, 0.35, 4, getSkinColor(), 0
                ));
            }
        }
    }

    draw() {
        ctx.save();
        const cx = this.x + this.width / 2;

        if (this.hasShield) {
            const pulse = 1 + Math.sin(performance.now() / 120) * 0.04;
            ctx.strokeStyle = 'rgba(0, 255, 100, 0.8)';
            ctx.lineWidth = 3;
            ctx.shadowBlur = 10;
            ctx.shadowColor = '#00ff64';
            ctx.beginPath();
            ctx.arc(cx, this.y + this.height / 2, this.width * 0.9 * pulse, 0, Math.PI * 2);
            ctx.stroke();
        }

        if (power.dash > 0) {
            ctx.strokeStyle = 'rgba(255, 61, 242, 0.9)';
            ctx.lineWidth = 3;
            ctx.shadowBlur = 14;
            ctx.shadowColor = '#ff3df2';
            ctx.beginPath();
            ctx.arc(cx, this.y + this.height / 2, this.width * 0.95, 0, Math.PI * 2);
            ctx.stroke();
        }

        // Squash & stretch (zakotwiczone przy stopach)
        let sx = 1, sy = 1;
        if (this.isJumping) {
            const st = Math.min(Math.abs(this.vy) / 1500, 0.2);
            sx = 1 - st * 0.6;
            sy = 1 + st;
        }
        if (this.squash > 0) {
            sx = 1 + this.squash * 0.5;
            sy = 1 - this.squash * 0.5;
        }

        const color = getSkinColor();
        if (getSkin().effect === 'ghost') {
            ctx.globalAlpha = 0.6 + Math.sin(performance.now() / 200) * 0.15;
        }
        ctx.translate(cx, this.y + this.height);
        ctx.scale(sx, sy);

        ctx.fillStyle = color;
        ctx.shadowBlur = this.isCrouching ? 0 : 5;
        ctx.shadowColor = color;
        ctx.beginPath();
        ctx.roundRect(-this.width / 2, -this.height, this.width, this.height, this.isCrouching ? 4 : 8);
        ctx.fill();

        // Oko
        ctx.shadowBlur = 0;
        const eyeTop = -this.height + (this.isCrouching ? 4 : 8);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(this.width / 2 - 17, eyeTop, 10, 10);
        ctx.fillStyle = '#0f1115';
        ctx.fillRect(this.width / 2 - 12, eyeTop + 3, 5, 5);

        ctx.restore();
    }
}

class Obstacle {
    // typy: 'ground', 'group', 'drone', 'fastDrone'
    constructor(type, laneY = DRONE_LANES.mid) {
        this.type = type;
        this.speedMul = 1;
        this.x = V_WIDTH;

        if (type === 'ground') {
            this.width = 18 + Math.random() * 16;
            this.height = 35 + Math.random() * 25;
            this.y = V_HEIGHT - this.height - GROUND_MARGIN;
            this.color = "#ff4d6d";
        } else if (type === 'group') {
            const n = Math.random() < 0.6 ? 2 : 3;
            this.parts = [];
            let px = 0;
            for (let i = 0; i < n; i++) {
                const w = 14 + Math.random() * 8;
                const h = 30 + Math.random() * 28;
                this.parts.push({ x: px, w, h });
                px += w + 6;
            }
            this.width = px - 6;
            this.height = Math.max(...this.parts.map(p => p.h));
            this.y = V_HEIGHT - this.height - GROUND_MARGIN;
            this.color = "#ff4d6d";
        } else if (type === 'fireball') {
            // Kula ognia leci ukosem z nieba w stronę tułowia Dino (kucnij albo skocz)
            this.width = 18;
            this.height = 18;
            this.x = V_WIDTH - 40;
            this.y = -20;
            this.color = '#ff6a00';
            const travel = Math.max(0.5, (this.x - 60) / gameSpeed);
            this.vy = (292 - this.y) / travel;
            this.trailIn = 0;
        } else {
            this.width = 30;
            this.height = 20;
            this.y = laneY;
            this.baseY = laneY;
            this.lane = laneY === DRONE_LANES.high ? 'high' : laneY === DRONE_LANES.low ? 'low' : 'mid';
            this.color = type === 'fastDrone' ? "#ffe600" : "#00f5ff";
            this.speedMul = type === 'fastDrone' ? 1.35 : 1;
            this.hoverTime = Math.random() * 10;
        }
    }

    isDrone() {
        return this.type === 'drone' || this.type === 'fastDrone';
    }

    update(dt) {
        this.x -= gameSpeed * this.speedMul * dt;
        if (this.type === 'fireball') {
            this.y += this.vy * dt;
            this.trailIn -= dt;
            if (this.trailIn <= 0) {
                this.trailIn = 0.03;
                particles.push(new Particle(this.x + 12, this.y + 9, 30 + Math.random() * 40, (Math.random() - 0.5) * 30,
                    0.35, 3, Math.random() < 0.5 ? '#ffb300' : '#ff4d00', 0));
            }
        }
        if (this.isDrone()) {
            this.hoverTime += dt * 5;
            this.y = this.baseY + Math.sin(this.hoverTime) * 4; // lekkie falowanie wokół swojej wysokości
        }
    }

    draw() {
        ctx.save();
        ctx.fillStyle = this.color;
        ctx.shadowBlur = 8;
        ctx.shadowColor = this.color;

        ctx.beginPath();
        if (this.type === 'ground') {
            ctx.roundRect(this.x, this.y, this.width, this.height, 5);
        } else if (this.type === 'group') {
            this.parts.forEach(p => {
                ctx.roundRect(this.x + p.x, V_HEIGHT - GROUND_MARGIN - p.h, p.w, p.h, 4);
            });
        } else if (this.type === 'fireball') {
            ctx.arc(this.x + 9, this.y + 9, 9, 0, Math.PI * 2);
        } else {
            ctx.roundRect(this.x, this.y, this.width, this.height, 4);
            ctx.fillRect(this.x - 4, this.y + 6, this.width + 8, 4);
        }
        ctx.fill();
        ctx.restore();
    }
}

const PICKUP_TYPES = {
    crystal: { color: '#bd00ff' },
    magnet:  { color: '#00d4ff', label: 'M',  name: 'MAGNES' },
    slow:    { color: '#ffd000', label: 'S',  name: 'SPOWOLNIENIE' },
    double:  { color: '#ff8c00', label: 'x2', name: 'PUNKTY x2' },
    dash:    { color: '#ff3df2', label: 'D',  name: 'DASH' },
    emp:     { color: '#4d7cff', label: 'E',  name: 'EMP' },
    float:   { color: '#8affc1', label: 'L',  name: 'LEKKOŚĆ' }
};

class PickupItem {
    constructor(kind = 'crystal') {
        this.kind = kind;
        const big = kind !== 'crystal';
        this.width = big ? 24 : 16;
        this.height = big ? 24 : 16;
        this.x = V_WIDTH + 20;
        this.y = V_HEIGHT - 40 - Math.random() * 80;
        this.bounceTime = Math.random() * 5;
    }

    update(dt) {
        this.x -= gameSpeed * dt;
        this.bounceTime += dt * 4;
    }

    draw() {
        ctx.save();
        const info = PICKUP_TYPES[this.kind];
        const hoverOffset = Math.sin(this.bounceTime) * 3;

        ctx.shadowBlur = 10;
        ctx.fillStyle = info.color;
        ctx.shadowColor = info.color;

        if (this.kind === 'crystal') {
            ctx.beginPath();
            ctx.moveTo(this.x + this.width / 2, this.y + hoverOffset);
            ctx.lineTo(this.x + this.width, this.y + this.height / 2 + hoverOffset);
            ctx.lineTo(this.x + this.width / 2, this.y + this.height + hoverOffset);
            ctx.lineTo(this.x, this.y + this.height / 2 + hoverOffset);
            ctx.closePath();
            ctx.fill();
        } else {
            const cx = this.x + this.width / 2;
            const cy = this.y + this.height / 2 + hoverOffset;
            ctx.lineWidth = 3;
            ctx.strokeStyle = info.color;
            ctx.beginPath();
            ctx.arc(cx, cy, this.width / 2, 0, Math.PI * 2);
            ctx.stroke();

            ctx.shadowBlur = 0;
            ctx.fillStyle = '#ffffff';
            ctx.font = 'bold 11px sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(info.label, cx, cy + 1);
        }

        ctx.restore();
    }
}

class Cloud {
    constructor(startX = null) {
        this.x = startX !== null ? startX : V_WIDTH + Math.random() * 150;
        this.y = 30 + Math.random() * 65;
        this.speed = 25 + Math.random() * 15;

        this.circles = [];
        const baseRadius = 12 + Math.random() * 8;
        const numCircles = 3 + Math.floor(Math.random() * 2);

        let currentOffset = 0;
        for (let i = 0; i < numCircles; i++) {
            this.circles.push({
                offsetX: currentOffset,
                offsetY: (Math.random() - 0.5) * (baseRadius * 0.4),
                radius: baseRadius * (0.7 + Math.random() * 0.5)
            });
            currentOffset += baseRadius * (0.5 + Math.random() * 0.4);
        }
        this.width = currentOffset + baseRadius;
        this.pulseTime = Math.random() * 100;
        this.pulseSpeed = 1 + Math.random() * 1.5;
    }

    update(dt) {
        this.x -= this.speed * dt;
        this.pulseTime += dt * this.pulseSpeed;

        if (this.x + this.width < -50) {
            this.x = V_WIDTH + Math.random() * 150;
            this.y = 30 + Math.random() * 65;
        }
    }

    draw() {
        ctx.save();
        const scalePulse = 1 + Math.sin(this.pulseTime) * 0.05;
        ctx.shadowColor = 'rgba(255, 255, 255, 0.05)';
        ctx.shadowBlur = 10;
        ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';

        this.circles.forEach(circle => {
            ctx.beginPath();
            ctx.arc(this.x + circle.offsetX, this.y + circle.offsetY, circle.radius * scalePulse, 0, Math.PI * 2);
            ctx.fill();
        });
        ctx.restore();
    }
}

class Star {
    constructor(startX = null) {
        this.x = startX !== null ? startX : V_WIDTH + Math.random() * 50;
        this.y = Math.random() * (V_HEIGHT - 60);
        this.size = 1 + Math.random() * 1.5;
        this.alpha = 0.3 + Math.random() * 0.7;
        this.blinkSpeed = 1 + Math.random() * 2;
        this.speed = (Math.random() * 0.3 + 0.1) * 60;
        this.spawnThreshold = Math.random() * 6000;
    }

    update(dt) {
        this.x -= this.speed * dt;
        if (this.x < 0) {
            this.x = V_WIDTH + this.size;
            this.y = Math.random() * (V_HEIGHT - 60);
        }

        this.alpha += this.blinkSpeed * dt;
        if (this.alpha > 1 || this.alpha < 0.2) {
            this.blinkSpeed = -this.blinkSpeed;
        }
    }

    draw() {
        if (score >= this.spawnThreshold) {
            const a = Math.max(0, Math.min(1, this.alpha)) * currentBiome.stars;
            ctx.fillStyle = `rgba(255, 255, 255, ${a})`;
            ctx.fillRect(this.x, this.y, this.size, this.size);
        }
    }
}

class UFO {
    constructor() {
        this.x = V_WIDTH + 60;
        this.y = 35 + Math.random() * 30;
        this.width = 45;
        this.speed = 180;
        this.lightTimer = 0;
    }

    update(dt) {
        this.x -= this.speed * dt;
        this.lightTimer += dt * 8;
    }

    draw() {
        ctx.save();
        ctx.shadowBlur = 15;
        ctx.shadowColor = '#00ffcc';

        ctx.fillStyle = 'rgba(0, 255, 200, 0.6)';
        ctx.beginPath();
        ctx.arc(this.x, this.y - 2, 9, Math.PI, 0);
        ctx.fill();

        ctx.fillStyle = '#8e9aaf';
        ctx.beginPath();
        ctx.ellipse(this.x, this.y + 4, 22, 7, 0, 0, Math.PI * 2);
        ctx.fill();

        const lightToggle = Math.floor(this.lightTimer) % 2 === 0;
        ctx.shadowBlur = 5;

        ctx.fillStyle = lightToggle ? '#ff0055' : '#ffe600';
        ctx.beginPath();
        ctx.arc(this.x - 12, this.y + 5, 2, 0, Math.PI * 2);
        ctx.arc(this.x + 12, this.y + 5, 2, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = lightToggle ? '#ffe600' : '#ff0055';
        ctx.beginPath();
        ctx.arc(this.x, this.y + 7, 2, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
    }
}

// --- EASTER EGGI NA NIEBIE ---
// Pierwszy (5000 pkt) to zawsze klasyczne UFO, kolejne są losowe i nigdy nie powtarzają się dwa razy z rzędu.
// Wszystkie rysują się za przeszkodami i nie zabijają - część daje drobny bonus.

UFO.prototype.isDone = function () { return this.x < -60; };

// UFO, które zrzuca paczkę z losowym power-upem (na wysokości osiągalnej zwykłym skokiem)
class GiftUFO extends UFO {
    constructor() {
        super();
        this.speed = 150;
        this.dropped = false;
    }

    update(dt) {
        super.update(dt);
        if (!this.dropped && this.x < V_WIDTH * 0.85) {
            this.dropped = true;
            const gift = new PickupItem(randomPowerKind());
            gift.x = this.x - 12;
            gift.y = V_HEIGHT - 115;
            gift.fromGift = true;
            items.push(gift);
            burst(this.x, this.y + 10, 14, '#ffd000', { speed: 120, gravity: 200, life: 0.5, size: 3 });
            showToast('🎁 UFO zrzuciło paczkę!', '#ffd000');
        }
    }

    draw() {
        super.draw();
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 208, 0, 0.9)';
        ctx.shadowBlur = 12;
        ctx.shadowColor = '#ffd000';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(this.x, this.y + 4, 26, 10, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
    }
}

// Krótki deszcz meteorów
class MeteorShower {
    constructor() {
        this.t = 0;
        this.dur = 5;
        this.spawnIn = 0;
        this.meteors = [];
    }

    update(dt) {
        this.t += dt;
        this.spawnIn -= dt;
        if (this.t < this.dur && this.spawnIn <= 0) {
            this.spawnIn = 0.15 + Math.random() * 0.25;
            this.meteors.push({
                x: 250 + Math.random() * (V_WIDTH + 100),
                y: -10,
                vx: -(250 + Math.random() * 150),
                vy: 220 + Math.random() * 120,
                life: 1.2
            });
        }
        this.meteors.forEach(m => { m.x += m.vx * dt; m.y += m.vy * dt; m.life -= dt; });
        this.meteors = this.meteors.filter(m => m.life > 0 && m.y < V_HEIGHT - 80);
    }

    draw() {
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineWidth = 2;
        ctx.shadowBlur = 8;
        ctx.shadowColor = '#9fd8ff';
        this.meteors.forEach(m => {
            const tx = m.x - m.vx * 0.12;
            const ty = m.y - m.vy * 0.12;
            const g = ctx.createLinearGradient(m.x, m.y, tx, ty);
            g.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
            g.addColorStop(1, 'rgba(255, 255, 255, 0)');
            ctx.strokeStyle = g;
            ctx.beginPath();
            ctx.moveTo(m.x, m.y);
            ctx.lineTo(tx, ty);
            ctx.stroke();
        });
        ctx.restore();
    }

    isDone() { return this.t >= this.dur && this.meteors.length === 0; }
}

// Rakieta z płomieniem przelatująca przez niebo
class Rocket {
    constructor() {
        this.x = V_WIDTH + 40;
        this.y = 45 + Math.random() * 45;
        this.speed = 300;
        this.t = 0;
        this.trailIn = 0;
    }

    update(dt) {
        this.x -= this.speed * dt;
        this.t += dt;
        this.trailIn -= dt;
        if (this.trailIn <= 0) {
            this.trailIn = 0.04;
            particles.push(new Particle(
                this.x + 24, this.y + (Math.random() - 0.5) * 5,
                40 + Math.random() * 40, (Math.random() - 0.5) * 20,
                0.45, 3, Math.random() < 0.5 ? '#ffb300' : '#ff6b3d', 0
            ));
        }
    }

    draw() {
        ctx.save();
        ctx.translate(this.x, this.y + Math.sin(this.t * 4) * 3);
        ctx.shadowBlur = 10;
        ctx.shadowColor = '#ff6b6b';

        ctx.fillStyle = '#e8ecf5';
        ctx.beginPath();
        ctx.moveTo(-22, 0);
        ctx.quadraticCurveTo(-10, -8, 14, -7);
        ctx.lineTo(14, 7);
        ctx.quadraticCurveTo(-10, 8, -22, 0);
        ctx.fill();

        ctx.fillStyle = '#ff4d6d';
        ctx.beginPath();
        ctx.moveTo(8, -7); ctx.lineTo(18, -14); ctx.lineTo(18, -7);
        ctx.moveTo(8, 7);  ctx.lineTo(18, 14);  ctx.lineTo(18, 7);
        ctx.fill();

        ctx.shadowBlur = 0;
        ctx.fillStyle = '#00d4ff';
        ctx.beginPath();
        ctx.arc(-4, 0, 3.5, 0, Math.PI * 2);
        ctx.fill();

        const f = 10 + Math.sin(performance.now() / 45) * 2.5;   // migotanie płomienia zależne od czasu, nie od klatek
        ctx.fillStyle = '#ffb300';
        ctx.beginPath();
        ctx.moveTo(14, -4); ctx.lineTo(14 + f, 0); ctx.lineTo(14, 4);
        ctx.fill();
        ctx.restore();
    }

    isDone() { return this.x < -60; }
}

// Powoli płynący Księżyc
class Moon {
    constructor() {
        this.r = 34;
        this.x = V_WIDTH + this.r + 20;
        this.y = 75;
        this.speed = 70;
        this.craters = [[-10, -8, 7], [9, 6, 9], [-6, 14, 5], [12, -14, 4]];
    }

    update(dt) { this.x -= this.speed * dt; }

    draw() {
        ctx.save();
        ctx.shadowBlur = 30;
        ctx.shadowColor = 'rgba(255, 250, 220, 0.6)';
        ctx.fillStyle = 'rgba(255, 248, 220, 0.9)';
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.r, 0, Math.PI * 2);
        ctx.fill();

        ctx.shadowBlur = 0;
        ctx.fillStyle = 'rgba(170, 160, 130, 0.45)';
        this.craters.forEach(([dx, dy, cr]) => {
            ctx.beginPath();
            ctx.arc(this.x + dx, this.y + dy, cr, 0, Math.PI * 2);
            ctx.fill();
        });
        ctx.restore();
    }

    isDone() { return this.x < -this.r - 20; }
}

// Szereg retro kosmitów (ukłon w stronę Space Invaders)
const INVADER_FRAMES = [
    ['00100000100', '00010001000', '00111111100', '01101110110', '11111111111', '10111111101', '10100000101', '00011011000'],
    ['00100000100', '10010001001', '10111111101', '11101110111', '11111111111', '01111111110', '00100000100', '01000000010']
];

class InvaderRow {
    constructor() {
        this.x = V_WIDTH + 20;
        this.y = 30 + Math.random() * 40;
        this.speed = 110;
        this.count = 5;
        this.gap = 34;
        this.t = 0;
    }

    update(dt) {
        this.x -= this.speed * dt;
        this.t += dt;
    }

    draw() {
        const bmp = INVADER_FRAMES[Math.floor(this.t * 2) % 2];
        ctx.save();
        ctx.globalAlpha = 0.85;
        ctx.fillStyle = '#7dff7d';
        ctx.shadowBlur = 6;
        ctx.shadowColor = '#7dff7d';
        ctx.beginPath();
        for (let n = 0; n < this.count; n++) {
            const ox = this.x + n * this.gap;
            const oy = this.y + Math.sin(this.t * 2 + n) * 3;
            for (let r = 0; r < bmp.length; r++) {
                for (let c = 0; c < bmp[r].length; c++) {
                    if (bmp[r][c] === '1') ctx.rect(ox + c * 2, oy + r * 2, 2, 2);
                }
            }
        }
        ctx.fill();
        ctx.restore();
    }

    isDone() { return this.x + this.count * this.gap < -10; }
}

// Złota kometa: leci ukosem w dół i mija Dino na wysokości, którą da się złapać skokiem (+500 pkt)
class Comet {
    constructor() {
        this.x = V_WIDTH + 30;
        this.y = 110;
        this.r = 9;
        this.vx = gameSpeed * 0.85;
        this.done = false;
        const travel = (this.x - 70) / this.vx;
        this.vy = (250 - this.y) / travel;
        this.trailIn = 0;
    }

    update(dt) {
        this.x -= this.vx * dt;
        this.y += this.vy * dt;
        this.trailIn -= dt;
        if (this.trailIn <= 0) {
            this.trailIn = 0.03;
            particles.push(new Particle(this.x + 6, this.y, 30 + Math.random() * 30, (Math.random() - 0.5) * 30,
                0.5, 3, '#ffd000', 0));
        }

        const box = { x: this.x - this.r, y: this.y - this.r, width: this.r * 2, height: this.r * 2 };
        if (!this.done && !dying && player && checkCollision(player, box)) {
            this.done = true;
            score += 500;
            run.comets++;
            showToast('☄️ Złota kometa! +500', '#ffd000');
            burst(this.x, this.y, 18, '#ffd000', { speed: 200, gravity: 150, life: 0.6, size: 3 });
            vibrate(20);
            playSound(milestoneSound);
        }
    }

    draw() {
        const len = Math.hypot(this.vx, this.vy) || 1;
        const tx = this.x + (this.vx / len) * 46;
        const ty = this.y - (this.vy / len) * 46;
        ctx.save();
        const g = ctx.createLinearGradient(this.x, this.y, tx, ty);
        g.addColorStop(0, 'rgba(255, 220, 80, 0.9)');
        g.addColorStop(1, 'rgba(255, 220, 80, 0)');
        ctx.strokeStyle = g;
        ctx.lineWidth = 6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(this.x, this.y);
        ctx.lineTo(tx, ty);
        ctx.stroke();

        ctx.shadowBlur = 16;
        ctx.shadowColor = '#ffd000';
        ctx.fillStyle = '#fff4b0';
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }

    isDone() { return this.done || this.x < -60; }
}

const SKY_EVENTS = [
    { id: 'ufo',      make: () => new UFO() },
    { id: 'gift',     make: () => new GiftUFO() },
    { id: 'meteors',  make: () => new MeteorShower(), toast: ['☄️ Deszcz meteorów!', '#9fd8ff'] },
    { id: 'rocket',   make: () => new Rocket(),       toast: ['🚀 Rakieta w drodze na Marsa!', '#ffb300'] },
    { id: 'moon',     make: () => new Moon(),         toast: ['🌕 Pełnia Księżyca', '#fff4c2'] },
    { id: 'invaders', make: () => new InvaderRow(),   toast: ['👾 Najeźdźcy z kosmosu!', '#7dff7d'] },
    { id: 'comet',    make: () => new Comet(),        toast: ['☄️ Złota kometa - złap ją skokiem!', '#ffd000'] }
];

let eggCount = 0;
let lastEggId = null;

function triggerSkyEvent() {
    let ev = SKY_EVENTS[0];   // pierwszy easter egg to zawsze klasyczne UFO
    if (eggCount > 0) {
        const pool = SKY_EVENTS.filter(e => e.id !== lastEggId);
        ev = pool[Math.floor(Math.random() * pool.length)];
    }
    eggCount++;
    lastEggId = ev.id;
    seenEggs.add(ev.id);
    store.setJSON('dinoEggs', Array.from(seenEggs));
    skyEvents.push(ev.make());
    if (ev.toast) showToast(ev.toast[0], ev.toast[1]);
}

// --- HUD ---

function drawShieldBar() {
    ctx.save();
    const barWidth = 100;
    const barHeight = 10;
    const x = V_WIDTH - barWidth - 20;
    const y = 20;

    ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.beginPath();
    ctx.roundRect(x, y, barWidth, barHeight, 3);
    ctx.fill();

    if (shieldEnergy > 0) {
        ctx.fillStyle = player && player.hasShield ? '#00ff64' : '#bd00ff';
        ctx.shadowBlur = player && player.hasShield ? 8 : 4;
        ctx.shadowColor = ctx.fillStyle;

        ctx.beginPath();
        ctx.roundRect(x, y, (shieldEnergy / 100) * barWidth, barHeight, 3);
        ctx.fill();
    }

    ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(player && player.hasShield ? 'TARCZA AKTYWNA' : `ENERGIA: ${shieldEnergy}%`, x + barWidth, y - 5);
    ctx.restore();
}

function drawPowerBars() {
    const defs = ['magnet', 'slow', 'double', 'dash', 'float'];
    const x = V_WIDTH - 120;
    let y = 52;

    defs.forEach(k => {
        if (power[k] <= 0) return;
        const info = PICKUP_TYPES[k];

        ctx.save();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
        ctx.beginPath();
        ctx.roundRect(x, y, 100, 7, 3);
        ctx.fill();

        ctx.fillStyle = info.color;
        ctx.shadowBlur = 6;
        ctx.shadowColor = info.color;
        ctx.beginPath();
        ctx.roundRect(x, y, 100 * Math.min(1, power[k] / (powerMax[k] || POWER_DURATION)), 7, 3);
        ctx.fill();

        ctx.shadowBlur = 0;
        ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
        ctx.font = '9px sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText(`${info.name} ${Math.ceil(power[k])}s`, x + 100, y - 3);
        ctx.restore();

        y += 22;
    });
}

function drawToasts() {
    toasts.forEach((t, i) => {
        const fadeIn = Math.min(1, t.t / 0.25);
        const fadeOut = Math.min(1, (t.dur - t.t) / 0.5);
        const alpha = Math.max(0, Math.min(fadeIn, fadeOut));

        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.font = 'bold 14px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        const w = ctx.measureText(t.text).width + 28;
        const y = 70 + i * 28;
        ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
        ctx.beginPath();
        ctx.roundRect(V_WIDTH / 2 - w / 2, y - 12, w, 24, 12);
        ctx.fill();

        ctx.fillStyle = t.color;
        ctx.fillText(t.text, V_WIDTH / 2, y + 1);
        ctx.restore();
    });
}

function drawWarnings() {
    warnings.forEach(w => {
        if (Math.floor(w.t * 10) % 2 !== 0) return;
        ctx.save();
        ctx.strokeStyle = w.color;
        ctx.fillStyle = w.color;
        ctx.shadowBlur = 8;
        ctx.shadowColor = w.color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(V_WIDTH - 22, w.y + 10, 12, 0, Math.PI * 2);
        ctx.stroke();
        ctx.font = 'bold 16px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('!', V_WIDTH - 22, w.y + 11);
        ctx.restore();
    });
}

// --- FALA DRONÓW, EMP, ŚLEDZENIE UNIKÓW ---

function startWave() {
    wave = { remaining: Math.min(10, 5 + run.waves), nextIn: 1.5 };
    showToast('⚠️ FALA DRONÓW!', '#ff4d6d');
}

function updateWave(dt) {
    if (!wave || dying) return;

    if (wave.remaining > 0) {
        wave.nextIn -= dt;
        if (wave.nextIn <= 0) {
            const laneY = pickDroneLane();
            warnings.push({ type: 'drone', t: 0, delay: 0.7, laneY, y: laneY, wave: true, color: '#00f5ff' });
            wave.remaining--;
            wave.nextIn = Math.max(0.85, 1.1 - run.waves * 0.05);   // równe odstępy w czasie, kolejne fale gęstsze
        }
    } else if (!warnings.some(w => w.wave) && !obstacles.some(o => o.wave)) {
        run.waves++;
        player.hasShield = true;
        shieldEnergy = 100;
        showToast('🛡️ Fala pokonana! Pełna tarcza', '#00ff64');
        burst(player.x + player.width / 2, player.y + player.height / 2, 22, '#00ff64',
            { speed: 220, gravity: 100, life: 0.6, size: 3 });
        playSound(point1000Sound);
        wave = null;
        spawnTimer = 0;
        nextSpawn = 1.6;
    }
}

function fireEMP() {
    const n = obstacles.length;
    obstacles.forEach(o => {
        burst(o.x + o.width / 2, o.y + o.height / 2, 14, o.color, { speed: 240, gravity: 300, life: 0.5, size: 3 });
    });
    obstacles = [];
    score += n * 50;
    run.empBest = Math.max(run.empBest, n);
    flash = 1;
    shakeMag = Math.max(shakeMag, 8);
    vibrate(40);
    playSound(explosionSound);
    if (n > 0) showToast(`⚡ EMP: zniszczono ${n}`, '#4d7cff');
}

// Liczy miniętych dronów i sprawdza, czy gracz kucał / skakał, gdy dron go mijał
function trackObstacle(obs) {
    if (obs.passed) return;
    if (obs.isDrone()) {
        const near = obs.x < player.x + player.width + 8 && obs.x + obs.width > player.x - 8;
        if (near) {
            if (player.isCrouching) obs.crouched = true;
            if (player.isJumping) obs.jumped = true;
        }
    }
    if (obs.x + obs.width < player.x) {
        obs.passed = true;
        if (obs.isDrone()) {
            run.drones++;
            if (obs.lane === 'high' && !obs.jumped) run.highClean++;
            if (obs.lane === 'mid' && obs.crouched) run.crouchUnder++;
        }
    }
}

// --- EFEKTY BIOMÓW (pył, śnieg, iskry, burze piaskowe) ---

function makeAmbient(kind) {
    const r = Math.random();
    if (kind === 'snow') {
        return { kind, x: r * (V_WIDTH + 60), y: -5, vx: -(30 + gameSpeed * 0.1 + Math.random() * 20),
                 vy: 40 + Math.random() * 40, size: 1.5 + Math.random() * 1.5, life: 9 };
    }
    if (kind === 'embers') {
        return { kind, x: r * V_WIDTH, y: V_HEIGHT - 12, vx: -(20 + gameSpeed * 0.1 + Math.random() * 40),
                 vy: -(30 + Math.random() * 60), size: 1.5 + Math.random() * 1.5, life: 3 };
    }
    if (kind === 'streak') {
        return { kind, x: V_WIDTH + 10, y: Math.random() * (V_HEIGHT - 25), vx: -(500 + Math.random() * 300),
                 vy: Math.random() * 30, size: 14 + Math.random() * 18, life: 1.6 };
    }
    return { kind: 'dust', x: V_WIDTH + 5, y: V_HEIGHT - 20 - Math.random() * 10, vx: -(gameSpeed * 0.5 + Math.random() * 40),
             vy: -Math.random() * 6, size: 2, life: 3 };
}

function updateAmbient(dt) {
    const fx = currentBiome.effect;

    // Burza piaskowa (tylko Pustynia): ok. 3,5 s co 8-12 s
    if (fx === 'sand' && !dying) {
        if (gust) {
            gust.t += dt;
            if (gust.t >= gust.dur) {
                run.gusts++;
                gust = null;
                nextGustIn = 8 + Math.random() * 4;
            }
        } else {
            nextGustIn -= dt;
            if (nextGustIn <= 0) {
                gust = { t: 0, dur: 3.5 };
                showToast('🌪️ Burza piaskowa!', '#ffbe78');
            }
        }
    } else if (gust && fx !== 'sand') {
        gust = null;
    }

    let rate = 0;
    let kind = null;
    if (fx === 'snow') { rate = 18; kind = 'snow'; }
    else if (fx === 'embers') { rate = 14; kind = 'embers'; }
    else if (fx === 'sand') { rate = gust ? 60 : 4; kind = gust ? 'streak' : 'dust'; }

    if (kind) {
        spawnAcc += rate * dt;
        while (spawnAcc >= 1) {
            spawnAcc -= 1;
            if (ambient.length < 90) ambient.push(makeAmbient(kind));
        }
    } else {
        spawnAcc = 0;
    }

    for (let i = ambient.length - 1; i >= 0; i--) {
        const a = ambient[i];
        a.life -= dt;
        a.x += a.vx * dt;
        a.y += a.vy * dt;
        if (a.life <= 0 || a.x < -40 || a.y < -20 || a.y > V_HEIGHT) ambient.splice(i, 1);
    }
}

function drawAmbient() {
    ctx.save();
    ambient.forEach(a => {
        if (a.kind === 'snow') {
            ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
            ctx.fillRect(a.x, a.y, a.size, a.size);
        } else if (a.kind === 'embers') {
            ctx.fillStyle = `rgba(255, ${120 + Math.round(a.life * 30)}, 40, ${Math.min(1, a.life / 1.5)})`;
            ctx.fillRect(a.x, a.y, a.size, a.size);
        } else if (a.kind === 'streak') {
            ctx.strokeStyle = 'rgba(240, 200, 140, 0.45)';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(a.x + a.size, a.y - a.vy * 0.02);
            ctx.stroke();
        } else {
            ctx.fillStyle = 'rgba(240, 200, 140, 0.35)';
            ctx.fillRect(a.x, a.y, a.size, a.size);
        }
    });

    if (gust) {
        const env = Math.sin(Math.PI * Math.min(1, gust.t / gust.dur));
        ctx.fillStyle = `rgba(210, 160, 90, ${0.28 * env})`;
        ctx.fillRect(-20, -20, V_WIDTH + 40, V_HEIGHT + 40);
    }

    if (flash > 0) {
        ctx.fillStyle = `rgba(255, 255, 255, ${Math.min(0.7, flash * 0.7)})`;
        ctx.fillRect(-20, -20, V_WIDTH + 40, V_HEIGHT + 40);
    }
    ctx.restore();
}

// Retro słońce w Neonowym Zmierzchu
function drawSynthSun() {
    const cx = V_WIDTH * 0.72;
    const cy = V_HEIGHT - 95;
    const r = 70;
    ctx.save();
    const g = ctx.createLinearGradient(0, cy - r, 0, cy + r);
    g.addColorStop(0, 'rgba(255, 230, 80, 0.4)');
    g.addColorStop(1, 'rgba(255, 60, 160, 0.4)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = rgb(currentBiome.bottom);
    for (let i = 0; i < 5; i++) {
        ctx.fillRect(cx - r, cy + 8 + i * 13, r * 2, 3 + i);
    }
    ctx.restore();
}

// --- DUCH REKORDU ---

// Duch jest rysowany z gotowych bitmap (poświata i napis są wyrenderowane raz), a jego pozycję
// interpolujemy między próbkami nagrania - dzięki temu płynnie porusza się na 60 / 144 / 300 Hz.
let ghostSprites = null;
let ghostSpriteScale = 0;

function buildGhostSprites() {
    ghostSpriteScale = scale;
    const pad = 6, label = 12;
    const make = (h, r) => {
        const w = player.width + pad * 2;
        const ht = h + pad * 2 + label;
        const c = document.createElement('canvas');
        c.width = Math.ceil(w * scale);
        c.height = Math.ceil(ht * scale);
        const g = c.getContext('2d');
        g.scale(scale, scale);
        g.fillStyle = 'rgba(159, 216, 255, 0.2)';              // poświata
        g.beginPath();
        g.roundRect(pad - 3, pad + label - 3, player.width + 6, h + 6, r + 3);
        g.fill();
        g.fillStyle = 'rgba(159, 216, 255, 0.95)';             // ciało
        g.beginPath();
        g.roundRect(pad, pad + label, player.width, h, r);
        g.fill();
        g.fillStyle = 'rgba(255, 255, 255, 0.95)';             // podpis
        g.font = '9px sans-serif';
        g.textAlign = 'center';
        g.fillText('DUCH', pad + player.width / 2, pad + label - 5);
        return { c, w, h: ht, pad, label };
    };
    ghostSprites = { stand: make(player.normalHeight, 8), crouch: make(player.crouchHeight, 4) };
}

function drawGhost() {
    if (!ghostOn || !ghostBest || !player || dying || gameOver) return;
    const f = run.time * GHOST_HZ;
    const i = Math.floor(f);
    if (i >= ghostBest.length) return;

    if (!ghostSprites || ghostSpriteScale !== scale) buildGhostSprites();

    const a = ghostBest[i];
    const b = ghostBest[Math.min(i + 1, ghostBest.length - 1)];
    const ya = Math.floor(a / 2);
    const y = ya + (Math.floor(b / 2) - ya) * (f - i);
    const sp = a % 2 === 1 ? ghostSprites.crouch : ghostSprites.stand;

    const prevAlpha = ctx.globalAlpha;
    ctx.globalAlpha = 0.45;
    ctx.drawImage(sp.c, player.x - 54 - sp.pad, y - sp.pad - sp.label, sp.w, sp.h);
    ctx.globalAlpha = prevAlpha;
}

// --- TOP 3 WYNIKÓW (jedna kompaktowa linia w sekcji Osiągnięcia) ---

function renderTop3() {
    const el = document.getElementById('top3Line');
    if (!el) return;
    if (!top3.length) {
        el.textContent = 'Najlepsze wyniki: zagraj, aby zapisać pierwszy.';
        return;
    }
    const medals = ['🥇', '🥈', '🥉'];
    el.textContent = 'Najlepsze wyniki: ' +
        top3.map((e, i) => `${medals[i]} ${Number(e.score).toLocaleString('pl-PL')}`).join('  •  ');
}

// --- UKRYTY KOD ---

const KONAMI = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'KeyB', 'KeyA'];

function handleKonami(e) {
    if (e.repeat) return;
    konamiBuf.push(e.code);
    if (konamiBuf.length > KONAMI.length) konamiBuf.shift();
    if (konamiBuf.length === KONAMI.length && konamiBuf.every((c, i) => c === KONAMI[i])) {
        konamiBuf = [];
        const inRun = Boolean(player) && !gameOver && !dying;
        if (inRun) {
            if (!run.konami) giveKonami();
        } else {
            konamiArmed = true;      // bonus dostaniesz na starcie następnej gry
            playSound(point1000Sound);
        }
    }
}

function giveKonami() {
    run.konami = true;
    player.hasShield = true;
    shieldEnergy = 100;
    flash = 0.6;
    showToast('🎮 KONAMI! Pełna tarcza', '#7dff7d');
    burst(player.x + player.width / 2, player.y + player.height / 2, 24, '#7dff7d',
        { speed: 240, gravity: 100, life: 0.7, size: 3 });
    playSound(point1000Sound);
}

// --- SILNIK ROZGRYWKI ---

function initGame() {
    resizeCanvas();
    player = new Dino();
    obstacles = [];
    items = [];
    particles = [];
    toasts = [];
    warnings = [];
    ambient = [];
    gust = null;
    nextGustIn = 8;
    spawnAcc = 0;
    wave = null;
    nextWaveScore = WAVE_INTERVAL;
    flash = 0;
    ghostRec = [];
    ghostSampleT = 0;
    skyEvents = [];
    eggCount = 0;
    lastEggId = null;
    lastDroneLane = null;
    run = createRun();

    score = 0;
    shieldEnergy = 0;
    gameOver = false;
    paused = false;
    dying = false;
    deathTimer = 0;
    gameSpeed = START_SPEED;

    spawnTimer = 0;
    nextSpawn = 1.5;
    itemSpawnTimer = 0;
    nextItemAt = 4 + Math.random() * 2;
    powerSpawnTimer = 0;
    nextPowerAt = 10 + Math.random() * 6;
    scoreTimer = 0;
    nextSpeedMilestone = 1000;
    nextUfoScore = EGG_INTERVAL;
    groundOffset = 0;
    shakeMag = 0;
    jumpBuffer = 0;
    Object.keys(power).forEach(k => { power[k] = 0; });

    currentBiome = getBiomeState(0);
    currentBiomeIdx = 0;
    biomeScore = 0;
    bgGrad = null;
    shownScore = 0;

    scoreEl.textContent = score;
    if (pauseMenu) pauseMenu.classList.add('hidden');
    updatePauseBtn();

    clouds = [
        new Cloud(V_WIDTH / 3),
        new Cloud(V_WIDTH / 1.5),
        new Cloud(V_WIDTH)
    ];

    stars = [];
    for (let i = 0; i < 50; i++) {
        let initialStar = new Star();
        initialStar.x = Math.random() * V_WIDTH;
        stars.push(initialStar);
    }

    run.startHigh = highScore;
    if (konamiArmed) {
        konamiArmed = false;
        giveKonami();
    }

    bgMusic.currentTime = 0;
    bgMusic.play().catch(() => {});
}

function checkCollision(rect1, rect2) {
    return rect1.x < rect2.x + rect2.width &&
           rect1.x + rect1.width > rect2.x &&
           rect1.y < rect2.y + rect2.height &&
           rect1.y + rect1.height > rect2.y;
}

// Nieco łagodniejsze hitboxy - kolizja "na styk" nie zabija
function playerBox(p) {
    return { x: p.x + 5, y: p.y + 4, width: p.width - 10, height: p.height - 6 };
}
function obstacleBox(o) {
    return { x: o.x + 2, y: o.y + 2, width: o.width - 4, height: o.height - 3 };
}

function pickObstacleType() {
    const r = Math.random();
    if (currentBiome.idx >= 5 && r < 0.2) return 'fireball';
    if (score >= 3000 && r < 0.12) return 'fastDrone';
    if (score >= 300 && r < 0.30) return 'drone';
    if (score >= 800 && r < 0.55) return 'group';
    return 'ground';
}

// Losuje wysokość drona; ta sama wysokość dwa razy z rzędu zdarza się rzadziej
function pickDroneLane() {
    const names = Object.keys(DRONE_LANES);
    let pool = names;
    if (lastDroneLane && Math.random() < 0.7) pool = names.filter(n => n !== lastDroneLane);
    lastDroneLane = pool[Math.floor(Math.random() * pool.length)];
    return DRONE_LANES[lastDroneLane];
}

function spawnObstacle() {
    const type = pickObstacleType();
    if (type === 'drone' || type === 'fastDrone') {
        // Ostrzeżenie przed dronem (na jego wysokości), potem właściwe pojawienie się
        const laneY = pickDroneLane();
        warnings.push({
            type,
            t: 0,
            delay: 0.7,
            laneY,
            y: laneY,
            color: type === 'fastDrone' ? '#ffe600' : '#00f5ff'
        });
    } else if (type === 'fireball') {
        warnings.push({ type, t: 0, delay: 0.7, laneY: 36, y: 36, color: '#ff6a00' });
    } else {
        obstacles.push(new Obstacle(type));
    }
}

function computeSpawnInterval() {
    return Math.max(0.9, 2.2 - (gameSpeed / 400)) * (1 + Math.random() * 0.5);
}

function randomPowerKind() {
    const kinds = ['magnet', 'slow', 'double', 'dash', 'emp', 'float'];
    return kinds[Math.floor(Math.random() * kinds.length)];
}

function startDying() {
    dying = true;
    updatePauseBtn();
    deathTimer = 0;
    shakeMag = 14;
    burst(player.x + player.width / 2, player.y + player.height / 2, 40, getSkinColor(),
        { speed: 300, gravity: 500, life: 0.9, size: 5 });
    playSound(explosionSound);
    bgMusic.pause();
    vibrate(80);
}

function update(realDt) {
    // Czas gry: wolniejszy przy śmierci i po zebraniu "spowolnienia"
    let dt = realDt;
    if (dying) dt *= 0.25;
    else if (power.slow > 0) dt *= 0.6;

    if (!dying) {
        Object.keys(power).forEach(k => { power[k] = Math.max(0, power[k] - realDt); });
        run.time += realDt;
        if (player.isCrouching) run.noCrouchTime = 0;
        else run.noCrouchTime += realDt;
        run.distance += (gameSpeed * dt) / 50;

        // Nagrywanie biegu dla ducha rekordu
        ghostSampleT += realDt;
        while (ghostSampleT >= 1 / GHOST_HZ) {
            ghostSampleT -= 1 / GHOST_HZ;
            if (ghostRec.length < GHOST_MAX) ghostRec.push(Math.round(player.y) * 2 + (player.isCrouching ? 1 : 0));
        }
    }

    jumpBuffer = Math.max(0, jumpBuffer - realDt);
    flash = Math.max(0, flash - 2.5 * realDt);
    shakeMag = Math.max(0, shakeMag - 45 * realDt);
    groundOffset += gameSpeed * dt;

    // Biom
    if (score !== biomeScore) {
        biomeScore = score;
        currentBiome = getBiomeState(score);
        bgGrad = null;
    }
    if (currentBiome.idx !== currentBiomeIdx) {
        currentBiomeIdx = currentBiome.idx;
        run.maxBiome = Math.max(run.maxBiome, currentBiome.idx);
        showToast(`🌍 ${currentBiome.name}${currentBiome.hint ? ' - ' + currentBiome.hint : ''}`, '#ffffff');
    }

    updateAmbient(dt);

    // Tło
    stars.forEach(star => star.update(dt));
    skyEvents.forEach(ev => ev.update(dt));
    skyEvents = skyEvents.filter(ev => !ev.isDone());
    clouds.forEach(cloud => cloud.update(dt));

    if (!dying) player.update(dt);

    // Kryształy (ładują tarczę)
    if (!dying && !player.hasShield) {
        itemSpawnTimer += dt;
        if (itemSpawnTimer > nextItemAt) {
            items.push(new PickupItem('crystal'));
            itemSpawnTimer = 0;
            nextItemAt = (4 + Math.random() * 2) * biomeMod('crystalInterval');
        }
    }

    // Power-upy
    if (!dying) {
        powerSpawnTimer += dt;
        if (powerSpawnTimer > nextPowerAt) {
            items.push(new PickupItem(randomPowerKind()));
            powerSpawnTimer = 0;
            nextPowerAt = (10 + Math.random() * 6) * biomeMod('powerInterval');
        }
    }

    for (let i = items.length - 1; i >= 0; i--) {
        const it = items[i];
        it.update(dt);

        // Magnes przyciąga pickupy
        if (!dying && power.magnet > 0) {
            const dx = (player.x + player.width / 2) - (it.x + it.width / 2);
            const dy = (player.y + player.height / 2) - (it.y + it.height / 2);
            const dist = Math.hypot(dx, dy);
            if (dist < 200 && dist > 1) {
                const pull = 650 * dt;
                it.x += (dx / dist) * pull;
                it.y += (dy / dist) * pull;
            }
        }

        if (!dying && checkCollision(player, it)) {
            const info = PICKUP_TYPES[it.kind];
            if (it.kind === 'crystal') {
                shieldEnergy += 25;
                if (shieldEnergy >= 100) {
                    shieldEnergy = 100;
                    player.hasShield = true;
                }
                run.crystals++;
            } else {
                if (!run.powerKinds.includes(it.kind)) run.powerKinds.push(it.kind);
                showToast(info.name, info.color);
                if (it.kind === 'emp') {
                    fireEMP();
                } else {
                    const dur = POWER_DEFS[it.kind] * biomeMod('powerMul');
                    power[it.kind] = dur;
                    powerMax[it.kind] = dur;
                }
            }
            if (it.fromGift) run.gifts++;

            burst(it.x + it.width / 2, it.y + it.height / 2, 10, info.color,
                { speed: 140, gravity: 100, life: 0.4, size: 3 });
            vibrate(15);
            playSound(milestoneSound);
            items.splice(i, 1);
            continue;
        }

        if (it.x + it.width < 0) items.splice(i, 1);
    }

    // Ostrzeżenia -> drony
    for (let i = warnings.length - 1; i >= 0; i--) {
        const w = warnings[i];
        w.t += dt;
        if (w.t >= w.delay) {
            if (!dying) {
                const o = new Obstacle(w.type, w.laneY);
                if (w.wave) o.wave = true;
                obstacles.push(o);
            }
            warnings.splice(i, 1);
        }
    }

    updateWave(dt);

    // Przeszkody
    if (!dying && !wave) {
        spawnTimer += dt;
        if (spawnTimer > nextSpawn) {
            spawnObstacle();
            spawnTimer = 0;
            nextSpawn = computeSpawnInterval();
        }
    }

    for (let i = obstacles.length - 1; i >= 0; i--) {
        const obs = obstacles[i];
        obs.update(dt);
        if (!dying) trackObstacle(obs);

        if (!dying && checkCollision(playerBox(player), obstacleBox(obs))) {
            if (power.dash > 0) {
                // Dash: niewrażliwość + rozbijanie przeszkód
                burst(obs.x + obs.width / 2, obs.y + obs.height / 2, 20, obs.color,
                    { speed: 260, gravity: 400, life: 0.5, size: 4 });
                shakeMag = Math.max(shakeMag, 5);
                score += 50;
                run.smashed++;
                vibrate(20);
                playSound(explosionSound);
                obstacles.splice(i, 1);
                continue;
            }
            if (player.hasShield) {
                player.hasShield = false;
                shieldEnergy = 0;
                run.shieldBreaks++;
                burst(obs.x + obs.width / 2, obs.y + obs.height / 2, 24, obs.color,
                    { speed: 260, gravity: 400, life: 0.6, size: 4 });
                shakeMag = Math.max(shakeMag, 7);
                vibrate(30);
                playSound(explosionSound);
                obstacles.splice(i, 1);
                continue;
            } else {
                startDying();
            }
        }

        if (obs.x + obs.width < -10) {
            obstacles.splice(i, 1);
        }
    }

    // Cząsteczki i powiadomienia
    for (let i = particles.length - 1; i >= 0; i--) {
        particles[i].update(dt);
        if (particles[i].life <= 0) particles.splice(i, 1);
    }
    for (let i = toasts.length - 1; i >= 0; i--) {
        toasts[i].t += realDt;
        if (toasts[i].t >= toasts[i].dur) toasts.splice(i, 1);
    }

    // Punkty (liczone w czasie rzeczywistym, więc spowolnienie nie zabiera punktów)
    if (!dying) {
        scoreTimer += realDt;
        const mult = power.double > 0 ? 2 : 1;
        while (scoreTimer >= 0.05) {
            scoreTimer -= 0.05;
            score += 5 * mult;
        }
        if (score !== shownScore) {
            shownScore = score;
            scoreEl.textContent = score;
        }

        let milestoneHit = false;
        while (score >= nextSpeedMilestone) {
            nextSpeedMilestone += 1000;
            gameSpeed = Math.min(MAX_GAME_SPEED, gameSpeed + 40);
            milestoneHit = true;
        }
        if (milestoneHit) playSound(point1000Sound);

        if (score >= nextUfoScore) {
            nextUfoScore += EGG_INTERVAL;
            triggerSkyEvent();
        }

        if (score >= nextWaveScore) {
            nextWaveScore += WAVE_INTERVAL;
            if (!wave) startWave();
        }

        checkAchievements();
    }

    // Wolna śmierć -> game over
    if (dying) {
        deathTimer += realDt;
        if (deathTimer >= 0.8) endGame();
    }
}

function render() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    ctx.save();
    ctx.scale(scale, scale);

    if (shakeMag > 0) {
        const now = performance.now();
        if (now - shakeT > 16) {
            shakeT = now;
            shakeX = (Math.random() - 0.5) * shakeMag;
            shakeY = (Math.random() - 0.5) * shakeMag;
        }
        ctx.translate(shakeX, shakeY);
    }

    // Tło (gradient danego biomu)
    const b = currentBiome;
    if (!bgGrad) {
        bgGrad = ctx.createLinearGradient(0, 0, 0, V_HEIGHT);
        bgGrad.addColorStop(0, rgb(b.top));
        bgGrad.addColorStop(1, rgb(b.bottom));
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(-20, -20, V_WIDTH + 40, V_HEIGHT + 40);

    stars.forEach(star => star.draw());
    if (currentBiome.idx >= 6) drawSynthSun();
    skyEvents.forEach(ev => ev.draw());
    clouds.forEach(cloud => cloud.draw());

    // Podłoże + przesuwające się kreski dla poczucia prędkości
    ctx.strokeStyle = rgb(b.ground, 0.15);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-20, V_HEIGHT - GROUND_MARGIN);
    ctx.lineTo(V_WIDTH + 20, V_HEIGHT - GROUND_MARGIN);
    ctx.stroke();

    ctx.fillStyle = rgb(b.ground, 0.12);
    const spacing = 60;
    for (let x = -(groundOffset % spacing); x < V_WIDTH + spacing; x += spacing) {
        ctx.fillRect(x, V_HEIGHT - 9, 14, 2);
        ctx.fillRect(x + 31, V_HEIGHT - 5, 6, 2);
    }

    items.forEach(it => it.draw());
    obstacles.forEach(obs => obs.draw());
    drawWarnings();

    drawGhost();
    if (player && !dying && !gameOver) player.draw();

    ctx.save();
    particles.forEach(p => p.draw());
    ctx.restore();

    drawAmbient();
    drawShieldBar();
    drawPowerBars();
    drawToasts();

    ctx.restore();
}

function animate(timestamp) {
    rafId = null;
    if (gameOver || paused) return;
    if (!lastTime) lastTime = timestamp;

    // Szacunek czasu klatki ekranu (60 / 144 / 300 Hz...) - potrzebny do limitu FPS
    const raw = timestamp - rafPrev;
    rafPrev = timestamp;
    if (raw > 1 && raw < 50) frameEst = frameEst * 0.9 + raw * 0.1;

    // Opcjonalny limit klatek: pomijamy klatki ekranu, aż minie odpowiedni czas
    if (frameLimit > 0 && timestamp - lastTime < 1000 / frameLimit - frameEst * 0.5) {
        rafId = requestAnimationFrame(animate);
        return;
    }

    let dt = (timestamp - lastTime) / 1000;
    lastTime = timestamp;
    if (dt > 0.1) dt = 0.1;

    // Symulacja w równych krokach <= MAX_STEP: ta sama fizyka i kolizje na każdym ekranie,
    // a przy lagu (np. telefon) szybkie obiekty nie "przeskakują" przez Dino
    if (dt > 0) {
        const steps = Math.max(1, Math.ceil(dt / MAX_STEP - 1e-6));
        const step = dt / steps;
        for (let i = 0; i < steps && !gameOver; i++) update(step);
    }
    render();

    if (!gameOver) rafId = requestAnimationFrame(animate);
}

function startLoop() {
    if (rafId) cancelAnimationFrame(rafId);
    lastTime = performance.now();
    rafPrev = lastTime;
    rafId = requestAnimationFrame(animate);
}

// Przycisk pauzy: aktywny tylko w trakcie biegu (nie przed startem, w czasie animacji śmierci ani po Game Over),
// tak samo jak w pozostałych grach. Ikonę (pauza / wznów) rysuje CSS po klasie .is-paused.
function updatePauseBtn() {
    if (!pauseBtn) return;
    pauseBtn.disabled = !player || gameOver || dying;
    pauseBtn.textContent = paused ? '▶' : '⏸';
    pauseBtn.classList.toggle('is-paused', paused);
    pauseBtn.title = paused ? 'Wznów (P)' : 'Pauza (P)';
    pauseBtn.setAttribute('aria-label', paused ? 'Wznów grę' : 'Pauza');
}

function setPaused(value) {
    if (!player || gameOver || dying || value === paused) return;
    paused = value;

    if (paused) {
        if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
        bgMusic.pause();
        // Puszczone klawisze podczas pauzy nie powinny zostać "przyklejone"
        Object.keys(keys).forEach(k => { keys[k] = false; });
    } else {
        bgMusic.play().catch(() => {});
        startLoop();
    }

    if (pauseMenu) pauseMenu.classList.toggle('hidden', !paused);
    updatePauseBtn();
}

function endGame() {
    gameOver = true;
    dying = false;
    updatePauseBtn();
    bgMusic.pause();
    playSound(gameOverSound);

    const previousHigh = highScore;
    const newRecord = score > highScore;
    if (newRecord) {
        highScore = score;
        store.set("highScore", highScore);
        highScoreEl.textContent = highScore;
    }

    if (score > 0) {
        top3.push({ score, date: Date.now() });
        top3.sort((a, b) => b.score - a.score);
        top3 = top3.slice(0, 3);
        store.setJSON('dinoTop3', top3);
        renderTop3();
    }

    // Duch = nagranie najlepszego biegu. Powstaje od pierwszej ukończonej gry po aktualizacji
    // (nawet jeśli rekord pochodzi sprzed niej) i jest podmieniany, gdy pobijesz jego wynik.
    if (score > ghostScore && ghostRec.length >= GHOST_HZ) {
        ghostBest = ghostRec.slice();
        ghostScore = score;
        // Zapis odkładamy na chwilę, żeby nie robić zacięcia w momencie Game Over
        const toSave = ghostBest, scoreToSave = ghostScore;
        setTimeout(() => {
            try {
                store.setJSON('dinoGhost', toSave);
                store.set('dinoGhostScore', scoreToSave);
            } catch (e) { /* brak zapisu */ }
        }, 500);
    }

    // Skórki odblokowane w tym biegu
    const newSkins = SKINS.filter(s => s.unlock > previousHigh && s.unlock <= highScore);
    refreshSkinOptions();

    // Statystyki globalne
    stats.games += 1;
    stats.crystals += run.crystals;
    stats.distance += run.distance;
    stats.bestTime = Math.max(stats.bestTime, Math.round(run.time));
    store.setJSON('dinoStats', stats);
    renderAchievements();

    finalScoreEl.textContent = score;
    finalHighScoreEl.textContent = highScore;

    if (runStatsEl) {
        let line = `Czas: ${Math.round(run.time)} s • Dystans: ${Math.round(run.distance)} m • Kryształy: ${run.crystals}`;
        if (newRecord && previousHigh > 0) line += ' • 🏆 Nowy rekord!';
        if (run.newAch.length) line += ` • Osiągnięcia: ${run.newAch.join(', ')}`;
        if (newSkins.length) line += ` • 🔓 Nowa skórka: ${newSkins.map(s => s.name).join(', ')}`;
        runStatsEl.textContent = line;
    }
    if (totalStatsEl) {
        totalStatsEl.textContent =
            `Łącznie: ${stats.games} gier • ${stats.crystals} kryształów • ${Math.round(stats.distance)} m • ` +
            `osiągnięcia ${unlockedAch.size}/${ACHIEVEMENTS.length}`;
    }

    vibrate(120);
    gameOverMenu.classList.remove("hidden");
}

function startGame() {
    menu.classList.add("hidden");
    gameOverMenu.classList.add("hidden");
    initGame();
    startLoop();
}

// --- STEROWANIE ---

function tryJump() {
    if (!player.jump()) jumpBuffer = JUMP_BUFFER_TIME;
}

function pressJump() {
    if (!player || gameOver || dying || paused) return;
    keys.JumpBtn = true;
    tryJump();
}

function releaseJump() {
    keys.JumpBtn = false;
}

window.addEventListener("load", () => {
    window.addEventListener("resize", () => {
        resizeCanvas();
        redrawIdle();
    });
    resizeCanvas();
    redrawIdle();
    updatePauseBtn();
    refreshSkinOptions();
    syncAchievementsWithHighScore();
    renderAchievements();
    renderTop3();

    const fpsSelect = document.getElementById('fpsSelect');
    if (fpsSelect) {
        fpsSelect.value = String(frameLimit);
        fpsSelect.addEventListener('change', () => {
            frameLimit = Number(fpsSelect.value) || 0;
            store.setJSON('dinoFps', frameLimit);
            fpsSelect.blur();   // klawisze gry nie mogą zmieniać wyboru
        });
    }

    const ghostToggle = document.getElementById('ghostToggle');
    if (ghostToggle) {
        ghostToggle.checked = ghostOn;
        ghostToggle.addEventListener('change', () => {
            ghostOn = ghostToggle.checked;
            store.setJSON('dinoGhostOn', ghostOn);
            ghostToggle.blur(); // spacja nie może przełączać pola w trakcie gry
            redrawIdle();
        });
    }

    if (fullscreenBtn) {
        fullscreenBtn.addEventListener('click', () => {
            toggleFullscreen();
            fullscreenBtn.blur(); // spacja nie może ponownie "klikać" przycisku
        });
    }

    if (pauseBtn) {
        pauseBtn.addEventListener('click', () => {
            setPaused(!paused);
            pauseBtn.blur();
        });
    }

    if (resumeBtn) {
        resumeBtn.addEventListener('click', () => setPaused(false));
    }

    const resetProgressBtn = document.getElementById('resetProgressBtn');
    if (resetProgressBtn) {
        resetProgressBtn.addEventListener('click', resetProgress);
    }

    if (skinSelect) {
        skinSelect.addEventListener('change', () => {
            currentSkin = skinSelect.value;
            store.set('dinoSkin', currentSkin);
            skinSelect.blur(); // klawisze gry nie mogą zmieniać wyboru
            redrawIdle();
        });
    }

    document.addEventListener('fullscreenchange', updateFullscreenState);
    document.addEventListener('webkitfullscreenchange', updateFullscreenState);

    if (volumeControl) {
        volumeControl.addEventListener("input", () => {
            bgMusic.volume = volumeControl.value;
        });
    }

    if (volumeControl1) {
        volumeControl1.addEventListener('input', () => {
            const vol = volumeControl1.value;
            effectSounds.forEach(snd => {
                snd.volume = vol;
            });
        });
    }

    window.addEventListener("keydown", e => {
        if (e.code === "Escape" && dinoContainer && dinoContainer.classList.contains('is-fullscreen')) {
            dinoContainer.classList.remove('is-fullscreen');
            updateFullscreenState();
        }
        // Nie przechwytuj klawiszy w polach formularza (suwaki głośności używają strzałek)
        if (e.target.closest && e.target.closest('input, select, textarea')) return;

        handleKonami(e);

        if (e.code === "KeyP") {
            if (!e.repeat && player && !gameOver) setPaused(!paused);
            return;
        }

        const playing = Boolean(player) && !gameOver && !dying && !paused;

        if (e.code === "Space" || e.code === "ArrowUp" || e.code === "KeyW") {
            if (playing) e.preventDefault();
            keys[e.code] = true;
            // e.repeat ignorowane, żeby przytrzymanie klawisza nie robiło "bunny hop"
            if (playing && !e.repeat) tryJump();
        }
        if (e.code === "ArrowDown" || e.code === "KeyS") {
            if (playing) e.preventDefault();
            keys[e.code] = true;
        }
    });

    // Po utracie fokusu okna nie zostawiaj "przyklejonych" klawiszy
    window.addEventListener("blur", () => {
        Object.keys(keys).forEach(k => { keys[k] = false; });
    });

    // Ukrycie karty = automatyczna pauza
    document.addEventListener("visibilitychange", () => {
        if (document.hidden) {
            if (player && !gameOver && !dying) setPaused(true);
            else bgMusic.pause();
        }
    });

    window.addEventListener("keyup", e => {
        if (e.code === "Space" || e.code === "ArrowUp" || e.code === "ArrowDown" || e.code === "KeyS" || e.code === "KeyW") {
            keys[e.code] = false;
        }
    });

    if (jumpBtn) {
        const handleJump = (e) => {
            e.preventDefault();
            pressJump();
        };
        const handleRelease = (e) => {
            e.preventDefault();
            releaseJump();
        };
        jumpBtn.addEventListener("touchstart", handleJump, { passive: false });
        jumpBtn.addEventListener("touchend", handleRelease, { passive: false });
        jumpBtn.addEventListener("touchcancel", handleRelease, { passive: false });
        jumpBtn.addEventListener("mousedown", handleJump);
        jumpBtn.addEventListener("mouseup", handleRelease);
        jumpBtn.addEventListener("mouseleave", handleRelease);
    }

    // Tapnięcie w planszę = skok (przytrzymanie = wyższy skok)
    canvas.addEventListener("touchstart", (e) => {
        e.preventDefault();
        pressJump();
    }, { passive: false });
    canvas.addEventListener("touchend", (e) => {
        e.preventDefault();
        releaseJump();
    }, { passive: false });
    canvas.addEventListener("touchcancel", releaseJump);

    if (crouchBtn) {
        const startCrouch = (e) => {
            e.preventDefault();
            keys.ArrowDown = true;
        };
        const endCrouch = (e) => {
            e.preventDefault();
            keys.ArrowDown = false;
        };
        crouchBtn.addEventListener("touchstart", startCrouch, { passive: false });
        crouchBtn.addEventListener("touchend", endCrouch, { passive: false });
        crouchBtn.addEventListener("touchcancel", endCrouch, { passive: false });
        crouchBtn.addEventListener("mousedown", startCrouch);
        crouchBtn.addEventListener("mouseup", endCrouch);
        crouchBtn.addEventListener("mouseleave", endCrouch);
    }

    if (startBtn) {
        startBtn.addEventListener("click", startGame);
    }

    if (restartBtn) {
        restartBtn.addEventListener("click", startGame);
    }
});