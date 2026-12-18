/**
 * Statki (Battleship) - rozszerzona wersja
 *
 *  - ręczne rozstawianie floty (klik: postaw / przenieś, R lub PPM: obrót) + losowanie
 *  - poziomy: Łatwy, Normalny (szachownica), Trudny (mapa prawdopodobieństwa, bez oszustw), Cheater
 *  - zasady: Klasyczne (strzał po trafieniu), Bez dodatkowego ruchu, Salwa
 *  - osie A-J / 1-10, współrzędne w logu (np. D8), lista floty z ikonami
 *  - efekty (plusk, wybuch, wstrząs), kadłuby statków, dźwięk zatopienia, wibracje
 *  - sterowanie klawiaturą (strzałki + Enter) i potwierdzanie strzału na telefonie
 *  - statystyki i osiągnięcia zapisywane w store
 */

const BOARD_SIZE = 10;
const SHIPS_CONFIG = [4, 3, 3, 2, 2, 2, 1, 1, 1, 1];
const COL_LABELS = 'ABCDEFGHIJ';

const coord = (x, y) => `${COL_LABELS[x]}${y + 1}`;

// Elementy DOM
const battleshipContainer = document.getElementById('battleshipContainer');
const btnFullscreen = document.getElementById('btn-fullscreen');
const playerGrid = document.getElementById('player-grid');
const computerGrid = document.getElementById('computer-grid');
const btnRandomize = document.getElementById('btn-randomize');
const btnStart = document.getElementById('btn-start');
const btnRestart = document.getElementById('btn-restart');
const logContent = document.getElementById('game-log');
const turnStatus = document.getElementById('turn-status');
const difficultySelect = document.getElementById('difficulty-select');

// Elementy dodawane przez skrypt
let btnRotate = null;
let btnClear = null;
let rulesSelect = null;
let confirmShotEl = null;
let playerTracker = null;
let enemyTracker = null;

// Klucze zapisu
const STATS_KEY = 'endixendi:battleship:stats';
const ACH_KEY = 'endixendi:battleship:ach';
const DIFF_KEY = 'endixendi:battleship:difficulty';
const RULES_KEY = 'endixendi:battleship:rules';
const CONFIRM_KEY = 'endixendi:battleship:confirm';

const DIFFICULTIES = [
    ['easy', 'Łatwy'],
    ['medium', 'Normalny'],
    ['hard', 'Trudny'],
    ['cheater', 'Cheater']
];
const DIFF_NAMES = Object.fromEntries(DIFFICULTIES);

const RULES = [
    ['classic', 'Klasyczne'],
    ['noextra', 'Bez dodatkowego ruchu'],
    ['salvo', 'Salwa']
];

// Stan Gry
const gameState = {
    active: false,
    over: false,
    playerTurn: true,
    playerShips: [],
    computerShips: [],
    playerHits: 0,      // trafienia komputera w naszą flotę
    computerHits: 0,    // nasze trafienia we flotę komputera
    totalSegments: SHIPS_CONFIG.reduce((a, b) => a + b, 0),
    botQueue: [],
    lastHit: null,
    huntDirection: null,
    difficulty: 'easy',
    rules: 'classic',
    shotsLeft: 1
};

// Rozstawianie floty
const placement = { selected: null, horizontal: true, hover: null, preview: [] };

// Statystyki bieżącej partii
let gm = newGm();

let botTimer = null;
let aim = null;                 // pole wybrane do potwierdzenia strzału
const kbd = { x: 0, y: 0 };     // kursor klawiatury na planszy wroga

// Dźwięki
const audio = {
    music: new Audio("assets/sounds/statki/battle-bg.mp3"),
    hit: new Audio("assets/sounds/global/hit.mp3"),
    splash: new Audio("assets/sounds/global/drop.mp3"),
    win: new Audio("assets/sounds/global/success.mp3"),
    lose: new Audio("assets/sounds/global/gameover-sad.mp3"),
    sunk: new Audio("assets/sounds/global/explosion.mp3")
};
const EFFECT_KEYS = ['hit', 'splash', 'win', 'lose', 'sunk'];

// Głośność startowa pochodzi z suwaków w battleship.html (atrybut value)
const musicSlider = document.getElementById('volume-music');
const effectsSlider = document.getElementById('volume-effects');
EFFECT_KEYS.forEach(k => { audio[k].volume = effectsSlider ? parseFloat(effectsSlider.value) : 0.3; });
audio.music.loop = true;
audio.music.volume = musicSlider ? parseFloat(musicSlider.value) : 0.1;

if (musicSlider) {
    musicSlider.addEventListener('input', () => {
        audio.music.volume = musicSlider.value;
    });
}
if (effectsSlider) {
    effectsSlider.addEventListener('input', () => {
        EFFECT_KEYS.forEach(k => { audio[k].volume = effectsSlider.value; });
    });
}

/* --- ZAPIS (przez store z storage.js) --- */

function loadString(key, fallback) {
    const v = store.get(key);
    return (v === null || v === undefined || v === '') ? fallback : String(v).replace(/"/g, '');
}

const stats = Object.assign(
    { games: 0, wins: 0, losses: 0, shots: 0, hits: 0, streak: 0, bestStreak: 0, byDiff: {}, bestShots: {} },
    store.getJSON(STATS_KEY, {})
);
if (!stats.byDiff || typeof stats.byDiff !== 'object') stats.byDiff = {};
if (!stats.bestShots || typeof stats.bestShots !== 'object') stats.bestShots = {};
const achSaved = store.getJSON(ACH_KEY, []);
const unlockedAch = new Set(Array.isArray(achSaved) ? achSaved : []);

const ACHIEVEMENTS = [
    { id: 'firstWin',    icon: '⚓', name: 'Pierwsza wygrana', desc: 'Wygraj swoją pierwszą grę.' },
    { id: 'fast',        icon: '⚡', name: 'Szybka wojna',      desc: 'Wygraj w 45 strzałach lub mniej.' },
    { id: 'sniper',      icon: '🎯', name: 'Snajper',           desc: 'Wygraj z celnością co najmniej 50%.' },
    { id: 'untouchable', icon: '🛡️', name: 'Nietykalny',        desc: 'Wygraj bez straty żadnego statku.' },
    { id: 'hard',        icon: '🧠', name: 'Pogromca Trudnego', desc: 'Wygraj na poziomie Trudnym.' },
    { id: 'cheater',     icon: '😈', name: 'Pogromca Cheatera', desc: 'Wygraj na poziomie Cheater.' },
    { id: 'salvo',       icon: '💥', name: 'Mistrz Salwy',      desc: 'Wygraj grę w trybie Salwa.' },
    { id: 'streak3',     icon: '🔥', name: 'Seria zwycięstw',   desc: 'Wygraj 3 gry z rzędu.',
      goal: 3, hint: 'Najlepsza seria', progress: () => stats.bestStreak },
    { id: 'wins10',      icon: '🎖️', name: 'Admirał',           desc: 'Wygraj łącznie 10 gier.',
      goal: 10, hint: 'Wygrane', progress: () => stats.wins },
    { id: 'hitStreak7',  icon: '🏹', name: 'Pewna ręka',        desc: 'Trafij 7 razy z rzędu w jednej grze.' },
    { id: 'allLevels',   icon: '🗺️', name: 'Zdobywca poziomów', desc: 'Wygraj na wszystkich czterech poziomach trudności.',
      goal: DIFFICULTIES.length, hint: 'Poziomy', progress: () => levelsWon() },
    { id: 'veteran25',   icon: '🌊', name: 'Weteran mórz',      desc: 'Rozegraj 25 gier.',
      goal: 25, hint: 'Rozegrane gry', progress: () => stats.games }
];
const ACH_BY_ID = Object.fromEntries(ACHIEVEMENTS.map(a => [a.id, a]));

function levelsWon() {
    return DIFFICULTIES.filter(([id]) => stats.byDiff[id] && stats.byDiff[id].w > 0).length;
}

/* --- OBSŁUGA PEŁNEGO EKRANU --- */

function isFullscreenActive() {
    return GameFullscreen.isActive(battleshipContainer);
}

function updateFullscreenUI() {
    const active = isFullscreenActive();
    if (btnFullscreen) {
        btnFullscreen.textContent = active ? '✕' : '⛶';
        btnFullscreen.title = active ? 'Wyjdź z pełnego ekranu' : 'Pełny ekran';
        btnFullscreen.setAttribute('aria-label', active ? 'Wyjdź z pełnego ekranu' : 'Pełny ekran');
    }
    document.body.style.overflow = active ? 'hidden' : '';
}

function toggleFullscreen() {
    GameFullscreen.toggle(battleshipContainer, updateFullscreenUI);
}

/* --- POMOCNICZE --- */

function insertAfter(ref, el) {
    if (ref && ref.parentElement) ref.parentElement.insertBefore(el, ref.nextSibling);
}

function schedule(fn, ms) {
    clearTimeout(botTimer);
    botTimer = setTimeout(fn, ms);
}

function vibrate(ms) {
    if (navigator.vibrate) navigator.vibrate(ms);
}

function cellAt(grid, x, y) {
    return grid.children[y * BOARD_SIZE + x];
}

// Statystyki bieżącej partii (streak = trafienia z rzędu)
function newGm() {
    return { shots: 0, hits: 0, streak: 0, bestStreak: 0 };
}

function isSetupPhase() {
    return !gameState.active && !gameState.over;
}

/* --- INICJALIZACJA --- */

function initGame() {
    clearTimeout(botTimer);
    createGrid(playerGrid, 'player');
    createGrid(computerGrid, 'computer');
    resetData();
    randomizeShips(gameState.playerShips);
    placement.selected = null;
    placement.horizontal = true;
    refreshSetupUI();
    log("Witaj, Kapitanie. Rozmieść flotę (kliknij statek, aby go przenieść) i rozpocznij bitwę.", "info");
}

function resetData() {
    gameState.playerShips = createEmptyBoard();
    gameState.computerShips = createEmptyBoard();
    gameState.active = false;
    gameState.over = false;
    gameState.playerHits = 0;
    gameState.computerHits = 0;
    gameState.botQueue = [];
    gameState.lastHit = null;
    gameState.huntDirection = null;
    gameState.playerTurn = true;
    gameState.shotsLeft = 1;
    gm = newGm();
    aim = null;

    logContent.classList.remove('mode-cheater');
    difficultySelect.disabled = false;
    if (rulesSelect) rulesSelect.disabled = false;

    btnStart.style.display = 'inline-block';
    btnRestart.style.display = 'none';
    btnRandomize.disabled = false;
    computerGrid.classList.add('locked');
    battleshipContainer.classList.remove('is-playing');
    turnStatus.textContent = "Rozstawianie Floty";
    turnStatus.style.color = "";

    document.querySelectorAll('.cell').forEach(c => c.className = 'cell');
    logContent.innerHTML = '';
}

function createEmptyBoard() {
    return Array(BOARD_SIZE).fill().map(() => Array(BOARD_SIZE).fill(0));
}

function createGrid(container, owner) {
    container.innerHTML = '';
    container.setAttribute('role', 'grid');
    container.setAttribute('aria-label', owner === 'player' ? 'Twoja plansza' : 'Plansza wroga');

    for (let y = 0; y < BOARD_SIZE; y++) {
        for (let x = 0; x < BOARD_SIZE; x++) {
            const cell = document.createElement('div');
            cell.className = 'cell';
            cell.dataset.x = x;
            cell.dataset.y = y;
            cell.title = coord(x, y);
            cell.setAttribute('role', 'gridcell');
            cell.setAttribute('aria-label', coord(x, y));

            // Osie planszy (litery nad pierwszym rzędem, cyfry przy pierwszej kolumnie)
            if (y === 0) {
                const s = document.createElement('span');
                s.className = 'axis axis-x';
                s.textContent = COL_LABELS[x];
                cell.appendChild(s);
            }
            if (x === 0) {
                const s = document.createElement('span');
                s.className = 'axis axis-y';
                s.textContent = String(y + 1);
                cell.appendChild(s);
            }
            container.appendChild(cell);
        }
    }
}

/* --- ANALIZA PLANSZY (wspólna dla bota, listy floty i rysowania) --- */

// Zwraca wszystkie pola statku, do którego należy pole (x, y). Statki nie stykają się, więc
// wystarczy przejść po sąsiadach w 4 kierunkach (1 = statek, 3 = trafiony segment).
function shipCells(board, x, y) {
    const out = [];
    const seen = new Set();
    const stack = [{ x, y }];

    while (stack.length) {
        const c = stack.pop();
        const key = c.y * BOARD_SIZE + c.x;
        if (seen.has(key)) continue;
        seen.add(key);

        const v = board[c.y][c.x];
        if (v !== 1 && v !== 3) continue;
        out.push(c);

        [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dx, dy]) => {
            const nx = c.x + dx;
            const ny = c.y + dy;
            if (nx >= 0 && nx < BOARD_SIZE && ny >= 0 && ny < BOARD_SIZE) stack.push({ x: nx, y: ny });
        });
    }
    return out;
}

// sunk: klucze pól zatopionych statków, active: trafione pola niezatopionych statków,
// remaining: długości statków, które jeszcze pływają, sunkSizes: długości zatopionych
function analyzeBoard(board) {
    const seen = new Set();
    const sunk = new Set();
    const active = [];
    const remaining = [];
    const sunkSizes = [];

    for (let y = 0; y < BOARD_SIZE; y++) {
        for (let x = 0; x < BOARD_SIZE; x++) {
            const v = board[y][x];
            if ((v !== 1 && v !== 3) || seen.has(y * BOARD_SIZE + x)) continue;

            const cells = shipCells(board, x, y);
            cells.forEach(c => seen.add(c.y * BOARD_SIZE + c.x));

            if (cells.every(c => board[c.y][c.x] === 3)) {
                cells.forEach(c => sunk.add(c.y * BOARD_SIZE + c.x));
                sunkSizes.push(cells.length);
            } else {
                remaining.push(cells.length);
                cells.forEach(c => { if (board[c.y][c.x] === 3) active.push(c); });
            }
        }
    }
    return { sunk, active, remaining, sunkSizes };
}

function countAliveShips(board) {
    return analyzeBoard(board).remaining.length;
}

/* --- LOGIKA ROZMIESZCZANIA --- */

function randomizeShips(board) {
    for (let attempt = 0; attempt < 500; attempt++) {
        for (let y = 0; y < BOARD_SIZE; y++) {
            board[y].fill(0);
        }

        let allPlaced = true;
        for (const size of SHIPS_CONFIG) {
            let placed = false;
            for (let tries = 0; tries < 200 && !placed; tries++) {
                const horizontal = Math.random() < 0.5;
                const x = Math.floor(Math.random() * BOARD_SIZE);
                const y = Math.floor(Math.random() * BOARD_SIZE);

                if (canPlace(board, x, y, size, horizontal)) {
                    place(board, x, y, size, horizontal);
                    placed = true;
                }
            }
            if (!placed) { allPlaced = false; break; }
        }

        if (allPlaced) return;
    }
}

function canPlace(board, x, y, size, horizontal) {
    if (x < 0 || y < 0) return false;
    if (horizontal && x + size > BOARD_SIZE) return false;
    if (!horizontal && y + size > BOARD_SIZE) return false;

    const startX = Math.max(0, x - 1);
    const endX = Math.min(BOARD_SIZE - 1, horizontal ? x + size : x + 1);
    const startY = Math.max(0, y - 1);
    const endY = Math.min(BOARD_SIZE - 1, horizontal ? y + 1 : y + size);

    for (let i = startY; i <= endY; i++) {
        for (let j = startX; j <= endX; j++) {
            if (board[i][j] !== 0) return false;
        }
    }
    return true;
}

function place(board, x, y, size, horizontal) {
    for (let i = 0; i < size; i++) {
        if (horizontal) {
            board[y][x + i] = 1;
        } else {
            board[y + i][x] = 1;
        }
    }
}

// Długości statków, które gracz jeszcze musi postawić (malejąco)
function unplacedSizes() {
    const a = analyzeBoard(gameState.playerShips);
    const counts = {};
    a.remaining.concat(a.sunkSizes).forEach(s => { counts[s] = (counts[s] || 0) + 1; });
    const out = [];
    SHIPS_CONFIG.forEach(s => {
        if (counts[s] > 0) counts[s]--;
        else out.push(s);
    });
    return out;
}

function ensureSelection() {
    const un = unplacedSizes();
    if (!un.length) placement.selected = null;
    else if (!un.includes(placement.selected)) placement.selected = un[0];
}

// Pozycja i poprawność statku, który zostałby postawiony po kliknięciu w pole (hx, hy)
function previewCells(hx, hy) {
    const size = placement.selected;
    if (!size) return null;

    let x = hx, y = hy;
    if (placement.horizontal) x = Math.min(hx, BOARD_SIZE - size);
    else y = Math.min(hy, BOARD_SIZE - size);

    const cells = [];
    for (let i = 0; i < size; i++) {
        cells.push({ x: x + (placement.horizontal ? i : 0), y: y + (placement.horizontal ? 0 : i) });
    }
    return { x, y, size, cells, valid: canPlace(gameState.playerShips, x, y, size, placement.horizontal) };
}

function clearPreview() {
    placement.preview.forEach(i => {
        const el = playerGrid.children[i];
        if (el) {
            el.classList.remove('preview-ok');
            el.classList.remove('preview-bad');
        }
    });
    placement.preview = [];
}

function showPreview() {
    clearPreview();
    if (!isSetupPhase() || !placement.hover) return;
    const p = previewCells(placement.hover.x, placement.hover.y);
    if (!p) return;
    p.cells.forEach(c => {
        const i = c.y * BOARD_SIZE + c.x;
        const el = playerGrid.children[i];
        if (el) {
            el.classList.add(p.valid ? 'preview-ok' : 'preview-bad');
            placement.preview.push(i);
        }
    });
}

function refreshSetupUI() {
    ensureSelection();
    const setup = isSetupPhase();
    const remaining = unplacedSizes();

    renderGrid(playerGrid, gameState.playerShips, true);
    playerGrid.classList.toggle('placing', setup);

    if (setup) {
        turnStatus.textContent = remaining.length
            ? `Rozstawianie: statek ${placement.selected}-masztowy (R - obrót)`
            : 'Flota gotowa - naciśnij Start';
    }

    btnStart.disabled = remaining.length > 0;
    if (btnRotate) btnRotate.style.display = setup ? 'inline-block' : 'none';
    if (btnClear) btnClear.style.display = setup ? 'inline-block' : 'none';

    updateFleetInfo();
    showPreview();
}

function liftShip(x, y) {
    const board = gameState.playerShips;
    const cells = shipCells(board, x, y);
    if (!cells.length) return;

    cells.forEach(c => { board[c.y][c.x] = 0; });
    if (cells.length > 1) placement.horizontal = cells[0].y === cells[1].y;
    placement.selected = cells.length;
    refreshSetupUI();
}

function rotatePlacement() {
    if (!isSetupPhase()) return;
    placement.horizontal = !placement.horizontal;
    showPreview();
}

function onPlayerCellClick(e) {
    if (!isSetupPhase()) return;
    const cell = e.target.closest ? e.target.closest('.cell') : null;
    if (!cell || !playerGrid.contains(cell)) return;

    const x = parseInt(cell.dataset.x, 10);
    const y = parseInt(cell.dataset.y, 10);
    if (Number.isNaN(x) || Number.isNaN(y)) return;

    // Kliknięcie w postawiony statek = podniesienie go do ponownego ustawienia
    if (gameState.playerShips[y][x] === 1) {
        liftShip(x, y);
        return;
    }

    const p = previewCells(x, y);
    if (!p) {
        log("Wszystkie statki są rozstawione. Kliknij statek, aby go przenieść.", "info");
        return;
    }
    if (!p.valid) {
        log("Tu nie można postawić statku - statki nie mogą się stykać.", "info");
        shakeGrid(playerGrid);
        return;
    }

    place(gameState.playerShips, p.x, p.y, p.size, placement.horizontal);
    placement.hover = { x, y };
    refreshSetupUI();
}

function onPlayerCellOver(e) {
    if (!isSetupPhase()) return;
    const cell = e.target.closest ? e.target.closest('.cell') : null;
    if (!cell) return;
    placement.hover = { x: parseInt(cell.dataset.x, 10), y: parseInt(cell.dataset.y, 10) };
    showPreview();
}

/* --- TURY I ZASADY --- */

function updateStatus(extra) {
    if (!gameState.active) return;
    if (gameState.playerTurn) {
        turnStatus.textContent = gameState.rules === 'salvo'
            ? `TWÓJ RUCH - STRZAŁY: ${gameState.shotsLeft}`
            : (extra || "TWÓJ RUCH");
        turnStatus.style.color = "var(--accent)";
    } else {
        turnStatus.textContent = gameState.rules === 'salvo'
            ? `RUCH KOMPUTERA - STRZAŁY: ${gameState.shotsLeft}`
            : "RUCH KOMPUTERA";
        turnStatus.style.color = "var(--danger)";
    }
}

function startTurn(who) {
    gameState.playerTurn = (who === 'player');

    if (gameState.rules === 'salvo') {
        const board = who === 'player' ? gameState.playerShips : gameState.computerShips;
        gameState.shotsLeft = Math.max(1, countAliveShips(board));
        log(who === 'player'
            ? `Salwa: masz ${gameState.shotsLeft} strzałów.`
            : `Salwa wroga: ${gameState.shotsLeft} strzałów.`, who === 'player' ? 'player' : 'enemy');
    } else {
        gameState.shotsLeft = 1;
    }

    updateStatus();
    if (who === 'bot') schedule(botTurn, 800);
}

// Zużywa jeden strzał. Zwraca true, jeśli strzelający ma jeszcze ruch.
function continuesTurn(isHit) {
    gameState.shotsLeft--;
    if (gameState.rules === 'classic') return isHit;
    if (gameState.rules === 'noextra') return false;
    return gameState.shotsLeft > 0; // salwa
}

/* --- STRZAŁY GRACZA --- */

function onEnemyCellClick(e) {
    if (!gameState.active || !gameState.playerTurn) return;

    const cell = e.target.closest ? e.target.closest('.cell') : null;
    if (!cell || !computerGrid.contains(cell)) return;

    const x = parseInt(cell.dataset.x, 10);
    const y = parseInt(cell.dataset.y, 10);
    if (Number.isNaN(x) || Number.isNaN(y)) return;
    if (gameState.computerShips[y][x] >= 2) return;

    // Na telefonie: pierwszy dotyk celuje, drugi strzela
    if (confirmShotEl && confirmShotEl.checked) {
        if (!aim || aim.x !== x || aim.y !== y) {
            setAim(x, y);
            return;
        }
    }
    fireAtEnemy(x, y);
}

function setAim(x, y) {
    clearAim();
    aim = { x, y };
    const el = cellAt(computerGrid, x, y);
    if (el) el.classList.add('aim');
}

function clearAim() {
    if (aim) {
        const el = cellAt(computerGrid, aim.x, aim.y);
        if (el) el.classList.remove('aim');
    }
    aim = null;
}

function fireAtEnemy(x, y) {
    if (!gameState.active || !gameState.playerTurn) return;
    if (gameState.computerShips[y][x] >= 2) return;
    clearAim();

    const cell = cellAt(computerGrid, x, y);
    const isHit = (gameState.computerShips[y][x] === 1);
    gameState.computerShips[y][x] = isHit ? 3 : 2;
    gm.shots++;

    updateVisuals(cell, isHit);

    if (isHit) {
        gm.hits++;
        gm.streak++;
        gm.bestStreak = Math.max(gm.bestStreak, gm.streak);
        if (gm.bestStreak >= 7) unlockAch('hitStreak7');
        gameState.computerHits++;
        const sunk = resolveSunk('computer', x, y);
        if (gameState.rules === 'classic') {
            log(`Trafienie ${coord(x, y)}! Masz dodatkowy ruch!`, "player");
        } else {
            log(`Trafienie ${coord(x, y)}!`, "player");
        }
        if (sunk) log("Zatopiony! Wokół statku nie ma już innych jednostek.", "player");
        playAudio('hit');
    } else {
        gm.streak = 0;
        log(`Pudło ${coord(x, y)}.`, "info");
        playAudio('splash');
    }

    updateFleetInfo();
    if (checkWin()) return;

    if (continuesTurn(isHit)) {
        updateStatus(isHit ? "TRAFIENIE! STRZELAJ DALEJ" : undefined);
    } else {
        startTurn('bot');
    }
}

/* --- AI (BOT) --- */

function unknownCells(board) {
    const out = [];
    for (let y = 0; y < BOARD_SIZE; y++) {
        for (let x = 0; x < BOARD_SIZE; x++) {
            if (board[y][x] < 2) out.push({ x, y });
        }
    }
    return out;
}

function pickRandom(list) {
    return list[Math.floor(Math.random() * list.length)];
}

function botChooseTarget() {
    const board = gameState.playerShips;
    const diff = gameState.difficulty;

    // Cheater: gdy nie ma trwającego polowania, często "widzi" Twój statek
    if (diff === 'cheater' && analyzeBoard(board).active.length === 0 && Math.random() < 0.7) {
        const ships = [];
        for (let y = 0; y < BOARD_SIZE; y++) {
            for (let x = 0; x < BOARD_SIZE; x++) {
                if (board[y][x] === 1) ships.push({ x, y });
            }
        }
        if (ships.length) {
            log("!!! SYSTEMY ZAKŁÓCONE: Wróg namierzył Twój sygnał !!!", "enemy");
            return pickRandom(ships);
        }
    }

    // Trudny i Cheater: mapa prawdopodobieństwa
    if (diff === 'hard' || diff === 'cheater') {
        return densityTarget();
    }

    // Łatwy i Normalny: dobijanie trafionych statków + wyszukiwanie
    while (gameState.botQueue.length > 0 &&
           board[gameState.botQueue[0].y][gameState.botQueue[0].x] >= 2) {
        gameState.botQueue.shift();
    }
    // Łatwy bot czasem "zapomina" dobić trafiony statek i strzela losowo
    const forgetful = diff === 'easy' && Math.random() < 0.35;
    if (gameState.botQueue.length > 0 && !forgetful) {
        return gameState.botQueue.shift();
    }
    if (gameState.botQueue.length === 0) {
        gameState.lastHit = null;
        gameState.huntDirection = null;
    }

    const unknown = unknownCells(board);
    if (diff === 'medium') {
        // Szachownica: każdy statek (poza jednomasztowcem) zahacza o pole tego koloru
        const parity = unknown.filter(c => (c.x + c.y) % 2 === 0 && isAreaClearForBot(c.x, c.y));
        if (parity.length) return pickRandom(parity);
    }
    return pickRandom(unknown);
}

// Dla każdego pola zlicza, w ilu ustawieniach pozostałych statków mogłoby się znaleźć.
// Gdy są trafione, niezatopione statki, liczą się tylko ustawienia je obejmujące.
function densityTarget() {
    const board = gameState.playerShips;
    const { sunk, active, remaining } = analyzeBoard(board);
    const targetMode = active.length > 0;
    const score = new Array(BOARD_SIZE * BOARD_SIZE).fill(0);

    // Pola po przekątnej od trafienia nie mogą należeć do żadnego statku (statki się nie stykają)
    const diagBlocked = new Array(BOARD_SIZE * BOARD_SIZE).fill(false);
    for (let y = 0; y < BOARD_SIZE; y++) {
        for (let x = 0; x < BOARD_SIZE; x++) {
            diagBlocked[y * BOARD_SIZE + x] = !isAreaClearForBot(x, y);
        }
    }

    remaining.forEach(size => {
        [true, false].forEach(horizontal => {
            for (let y = 0; y < BOARD_SIZE; y++) {
                for (let x = 0; x < BOARD_SIZE; x++) {
                    if (horizontal && x + size > BOARD_SIZE) continue;
                    if (!horizontal && y + size > BOARD_SIZE) continue;

                    let ok = true;
                    let hitsCovered = 0;
                    const cells = [];
                    for (let i = 0; i < size; i++) {
                        const cx = x + (horizontal ? i : 0);
                        const cy = y + (horizontal ? 0 : i);
                        const k = cy * BOARD_SIZE + cx;
                        const v = board[cy][cx];
                        if (v === 2 || sunk.has(k) || diagBlocked[k]) { ok = false; break; }
                        if (v === 3) hitsCovered++;
                        cells.push(k);
                    }
                    if (!ok) continue;
                    if (targetMode && hitsCovered === 0) continue;

                    const w = targetMode ? Math.pow(4, hitsCovered) : 1;
                    cells.forEach(k => {
                        if (board[Math.floor(k / BOARD_SIZE)][k % BOARD_SIZE] !== 3) score[k] += w;
                    });
                }
            }
        });
    });

    let best = 0;
    let picks = [];
    for (let k = 0; k < score.length; k++) {
        const v = board[Math.floor(k / BOARD_SIZE)][k % BOARD_SIZE];
        if (v >= 2) continue;
        if (score[k] > best) { best = score[k]; picks = [k]; }
        else if (score[k] === best && best > 0) picks.push(k);
    }

    if (!picks.length) return pickRandom(unknownCells(board));
    const k = pickRandom(picks);
    return { x: k % BOARD_SIZE, y: Math.floor(k / BOARD_SIZE) };
}

function botTurn() {
    if (!gameState.active || gameState.playerTurn) return;

    const target = botChooseTarget();
    if (!target) return;

    const x = target.x;
    const y = target.y;
    const board = gameState.playerShips;
    const isHit = (board[y][x] === 1);
    board[y][x] = isHit ? 3 : 2;

    updateVisuals(cellAt(playerGrid, x, y), isHit);

    if (isHit) {
        gameState.playerHits++;
        log(`Wróg trafił ${coord(x, y)}!`, "enemy");
        playAudio('hit');

        if (resolveSunk('player', x, y)) {
            log("Wróg zatopił jeden z Twoich statków!", "enemy");
            gameState.botQueue = [];
            gameState.lastHit = null;
            gameState.huntDirection = null;
        } else if (gameState.difficulty === 'easy' || gameState.difficulty === 'medium') {
            addSmartNeighbors(x, y);
            gameState.lastHit = { x, y };
        }
    } else {
        log(`Wróg spudłował (${coord(x, y)}).`, "info");
        playAudio('splash');
    }

    updateFleetInfo();
    if (checkWin()) return;

    if (continuesTurn(isHit)) {
        updateStatus();
        schedule(botTurn, gameState.rules === 'salvo' ? 700 : 1000);
    } else {
        startTurn('player');
    }
}

function addSmartNeighbors(x, y) {
    const directions = [
        { x: 0, y: -1, type: 'v' }, { x: 0, y: 1, type: 'v' },
        { x: -1, y: 0, type: 'h' }, { x: 1, y: 0, type: 'h' }
    ];

    if (gameState.lastHit) {
        if (gameState.lastHit.x === x) {
            gameState.huntDirection = 'v';
        } else if (gameState.lastHit.y === y) {
            gameState.huntDirection = 'h';
        }
    }

    if (gameState.huntDirection) {
        gameState.botQueue = gameState.botQueue.filter(q => {
            if (gameState.huntDirection === 'v') return q.x === x;
            if (gameState.huntDirection === 'h') return q.y === y;
            return true;
        });
    }

    directions.forEach(d => {
        if (gameState.huntDirection && d.type !== gameState.huntDirection) return;
        const nx = x + d.x, ny = y + d.y;
        if (nx >= 0 && nx < BOARD_SIZE && ny >= 0 && ny < BOARD_SIZE) {
            if (gameState.playerShips[ny][nx] < 2 && isAreaClearForBot(nx, ny)) {
                if (!gameState.botQueue.some(q => q.x === nx && q.y === ny)) {
                    gameState.botQueue.unshift({ x: nx, y: ny });
                }
            }
        }
    });
}

function isAreaClearForBot(x, y) {
    const diagonals = [
        { x: x - 1, y: y - 1 }, { x: x + 1, y: y - 1 },
        { x: x - 1, y: y + 1 }, { x: x + 1, y: y + 1 }
    ];

    for (let d of diagonals) {
        if (d.x >= 0 && d.x < BOARD_SIZE && d.y >= 0 && d.y < BOARD_SIZE) {
            if (gameState.playerShips[d.y][d.x] === 3) return false;
        }
    }
    return true;
}

/* --- ZATOPIENIA I LISTA FLOTY --- */

// Jeśli trafienie zatopiło statek: oznacza go i wszystkie pola wokół jako pudła. Zwraca true/false.
function resolveSunk(owner, x, y) {
    const board = owner === 'computer' ? gameState.computerShips : gameState.playerShips;
    const grid = owner === 'computer' ? computerGrid : playerGrid;
    const cells = shipCells(board, x, y);

    if (!cells.length || !cells.every(c => board[c.y][c.x] === 3)) return false;

    cells.forEach(c => {
        const el = grid.children[c.y * BOARD_SIZE + c.x];
        if (el) {
            el.classList.remove('hit');
            el.classList.add('sunk');
            fxCell(el, 'sunk');
        }
        for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
                const nx = c.x + dx;
                const ny = c.y + dy;
                if (nx < 0 || ny < 0 || nx >= BOARD_SIZE || ny >= BOARD_SIZE) continue;
                if (board[ny][nx] === 0) {
                    board[ny][nx] = 2;
                    const neighbor = grid.children[ny * BOARD_SIZE + nx];
                    if (neighbor) neighbor.classList.add('miss');
                }
            }
        }
    });

    shakeGrid(grid);
    vibrate(owner === 'player' ? [80, 40, 80] : 50);
    setTimeout(() => playAudio('sunk'), 150);
    return true;
}

function renderFleetTracker(el, board, setupMode) {
    if (!el) return;
    el.innerHTML = '';
    const a = analyzeBoard(board);
    const used = {};

    let placedCount = {};
    if (setupMode) {
        a.remaining.concat(a.sunkSizes).forEach(s => { placedCount[s] = (placedCount[s] || 0) + 1; });
    }
    const sunkCount = {};
    a.sunkSizes.forEach(s => { sunkCount[s] = (sunkCount[s] || 0) + 1; });

    let selectedMarked = false;

    SHIPS_CONFIG.forEach(size => {
        used[size] = (used[size] || 0) + 1;
        const idx = used[size];

        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'fleet-chip';
        chip.setAttribute('aria-label', `Statek ${size}-masztowy`);

        if (setupMode) {
            const isPlaced = idx <= (placedCount[size] || 0);
            if (isPlaced) {
                chip.classList.add('placed');
            } else {
                chip.classList.add('selectable');
                if (size === placement.selected && !selectedMarked) {
                    chip.classList.add('selected');
                    selectedMarked = true;
                }
                chip.addEventListener('click', () => {
                    placement.selected = size;
                    refreshSetupUI();
                });
            }
        } else if (idx <= (sunkCount[size] || 0)) {
            chip.classList.add('sunk');
        }

        for (let i = 0; i < size; i++) {
            const seg = document.createElement('span');
            seg.className = 'seg';
            chip.appendChild(seg);
        }
        el.appendChild(chip);
    });
}

function updateFleetInfo() {
    const playerInfo = document.getElementById('player-ships-info');
    const enemyInfo = document.getElementById('enemy-ships-info');
    const total = SHIPS_CONFIG.length;

    if (playerInfo) {
        playerInfo.textContent = `Twoja flota: ${countAliveShips(gameState.playerShips)}/${total}`;
    }
    if (enemyInfo) {
        const placed = gameState.computerShips.some(row => row.some(v => v === 1 || v === 3));
        enemyInfo.textContent = placed
            ? `Flota wroga: ${countAliveShips(gameState.computerShips)}/${total}`
            : 'Wróg ukryty';
    }

    renderFleetTracker(playerTracker, gameState.playerShips, isSetupPhase());
    renderFleetTracker(enemyTracker, gameState.computerShips, false);
}

/* --- RYSOWANIE I EFEKTY --- */

function fxCell(cell, type) {
    if (!cell) return;
    const span = document.createElement('span');
    span.className = `fx fx-${type}`;
    cell.appendChild(span);
    setTimeout(() => span.remove(), 800);
}

function shakeGrid(grid) {
    grid.classList.add('shake');
    setTimeout(() => grid.classList.remove('shake'), 450);
}

function updateVisuals(cell, isHit) {
    if (isHit) {
        cell.classList.add('hit');
        fxCell(cell, 'hit');
        vibrate(25);
    } else {
        cell.classList.add('miss');
        fxCell(cell, 'miss');
    }
}

// Rysuje planszę wg danych. Statki dostają klasy n-l/n-r/n-t/n-b (sąsiad po danej stronie),
// dzięki którym CSS zaokrągla tylko końce kadłuba.
function renderGrid(container, boardData, showShips) {
    const { sunk } = analyzeBoard(boardData);

    const visible = (x, y) => {
        if (x < 0 || y < 0 || x >= BOARD_SIZE || y >= BOARD_SIZE) return false;
        const v = boardData[y][x];
        return v === 3 || (v === 1 && showShips);
    };

    Array.from(container.children).forEach((cell, i) => {
        const x = i % BOARD_SIZE;
        const y = Math.floor(i / BOARD_SIZE);
        const val = boardData[y][x];

        cell.className = 'cell';
        if (val === 1 && showShips) cell.classList.add('ship');
        if (val === 2) cell.classList.add('miss');
        if (val === 3) cell.classList.add(sunk.has(y * BOARD_SIZE + x) ? 'sunk' : 'hit');

        if (visible(x, y)) {
            if (visible(x - 1, y)) cell.classList.add('n-l');
            if (visible(x + 1, y)) cell.classList.add('n-r');
            if (visible(x, y - 1)) cell.classList.add('n-t');
            if (visible(x, y + 1)) cell.classList.add('n-b');
        }
    });
}

/* --- KONIEC GRY I STATYSTYKI --- */

function checkWin() {
    if (gameState.computerHits === gameState.totalSegments) {
        endGame(true);
        return true;
    }
    if (gameState.playerHits === gameState.totalSegments) {
        endGame(false);
        return true;
    }
    return false;
}

function unlockAch(id) {
    if (unlockedAch.has(id) || !ACH_BY_ID[id]) return;
    unlockedAch.add(id);
    store.setJSON(ACH_KEY, Array.from(unlockedAch));
    log(`🏆 Osiągnięcie: ${ACH_BY_ID[id].name}`, "victory");
    renderAchievements();
}

// Osiągnięcia z postępem odblokowują się od razu, jeśli statystyki już je spełniają
// (np. wygrane sprzed dodania danego osiągnięcia)
function syncAchievements() {
    let changed = false;
    ACHIEVEMENTS.forEach(a => {
        if (a.progress && !unlockedAch.has(a.id) && a.progress() >= a.goal) {
            unlockedAch.add(a.id);
            changed = true;
        }
    });
    if (changed) store.setJSON(ACH_KEY, Array.from(unlockedAch));
}

function recordGame(playerWon) {
    const d = gameState.difficulty;
    stats.games++;
    if (stats.games >= 25) unlockAch('veteran25');
    stats.shots += gm.shots;
    stats.hits += gm.hits;
    stats.byDiff[d] = stats.byDiff[d] || { w: 0, l: 0 };

    if (playerWon) {
        stats.wins++;
        stats.streak++;
        stats.bestStreak = Math.max(stats.bestStreak, stats.streak);
        stats.byDiff[d].w++;

        const best = stats.bestShots[d];
        if (!best || gm.shots < best) stats.bestShots[d] = gm.shots;

        unlockAch('firstWin');
        if (gm.shots <= 45) unlockAch('fast');
        if (gm.shots > 0 && gm.hits / gm.shots >= 0.5) unlockAch('sniper');
        if (countAliveShips(gameState.playerShips) === SHIPS_CONFIG.length) unlockAch('untouchable');
        if (d === 'hard') unlockAch('hard');
        if (d === 'cheater') unlockAch('cheater');
        if (stats.streak >= 3) unlockAch('streak3');
        if (stats.wins >= 10) unlockAch('wins10');
        if (levelsWon() >= DIFFICULTIES.length) unlockAch('allLevels');
        if (gameState.rules === 'salvo') unlockAch('salvo');
    } else {
        stats.losses++;
        stats.streak = 0;
        stats.byDiff[d].l++;
    }

    store.setJSON(STATS_KEY, stats);
    renderAchievements();
}

function endGame(playerWon) {
    gameState.active = false;
    gameState.over = true;
    clearTimeout(botTimer);
    clearAim();

    turnStatus.textContent = playerWon ? "ZWYCIĘSTWO!" : "PORAŻKA";
    turnStatus.style.color = playerWon ? "var(--accent-2)" : "var(--danger)";

    log(playerWon ? "GRATULACJE! Wroga flota zniszczona." : "MAYDAY! Nasza flota poszła na dno.", "victory");

    const acc = gm.shots ? Math.round((gm.hits / gm.shots) * 100) : 0;
    log(`Strzały: ${gm.shots} • Celność: ${acc}% • Twoja flota: ${countAliveShips(gameState.playerShips)}/${SHIPS_CONFIG.length}`, "info");

    audio.music.pause();
    if (playerWon) playAudio('win');
    else playAudio('lose');

    btnStart.style.display = 'none';
    btnRestart.style.display = 'inline-block';
    playerGrid.classList.remove('placing');

    renderGrid(computerGrid, gameState.computerShips, true);
    updateFleetInfo();
    recordGame(playerWon);
}

function log(msg, type) {
    const div = document.createElement('div');
    div.className = `log-entry ${type}`;
    div.textContent = `> ${msg}`;
    logContent.prepend(div);
}

function playAudio(type) {
    try {
        if (audio[type]) {
            audio[type].currentTime = 0;
            audio[type].play().catch(() => {});
        }
    } catch (e) { /* brak dźwięku - gra działa dalej */ }
}

/* --- SEKCJA OSIĄGNIĘĆ (ten sam układ i klasy co w Dino) --- */

// Sekcja jest dodawana skryptem: przed "Źródłami dźwięków", a gdy jej nie ma - zaraz pod grą
function buildAchievementsSection() {
    if (document.getElementById('achievementsList')) {
        // sekcja jest już w HTML-u
        syncAchievements();
        renderAchievements();
        return;
    }

    const section = document.createElement('section');
    section.id = 'battleship-achievements';
    section.className = 'card mt-22';

    const h = document.createElement('h3');
    h.textContent = 'Osiągnięcia';
    section.appendChild(h);

    ['achievementsProgress', 'achievementsStats', 'achievementsLevels'].forEach(id => {
        const p = document.createElement('p');
        p.className = 'muted';
        p.id = id;
        section.appendChild(p);
    });

    const ul = document.createElement('ul');
    ul.id = 'achievementsList';
    ul.className = 'achievements-list';
    section.appendChild(ul);

    const actions = document.createElement('div');
    actions.className = 'achievements-actions';
    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.id = 'resetProgressBtn';
    resetBtn.className = 'ghost';
    resetBtn.textContent = 'Wyzeruj rekord i osiągnięcia';
    actions.appendChild(resetBtn);
    section.appendChild(actions);

    const credits = document.getElementById('audio-credits');
    if (credits && credits.parentElement) {
        credits.parentElement.insertBefore(section, credits);
    } else {
        const gameSection = (battleshipContainer.closest && battleshipContainer.closest('section')) || battleshipContainer;
        insertAfter(gameSection, section);
    }

    syncAchievements();
    renderAchievements();
}

// Zerowanie statystyk i osiągnięć (ta sama opcja i komunikat co w pozostałych grach)
function resetProgress() {
    if (!window.confirm('Na pewno wyzerować rekord, statystyki i osiągnięcia w Statkach?')) return;

    const removeKey = k => { try { store.remove(k); } catch (e) { /* brak zapisu */ } };

    Object.assign(stats, { games: 0, wins: 0, losses: 0, shots: 0, hits: 0, streak: 0, bestStreak: 0, byDiff: {}, bestShots: {} });
    removeKey(STATS_KEY);
    unlockedAch.clear();
    removeKey(ACH_KEY);
    renderAchievements();
}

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

        // Pasek postępu (tylko osiągnięcia liczone w czasie)
        if (!done && a.goal && a.progress) {
            const cur = Math.min(a.goal, a.progress());
            const pct = Math.round((cur / a.goal) * 100);
            const bar = document.createElement('span');
            bar.className = 'achievement-bar';
            const fill = document.createElement('span');
            fill.className = 'achievement-bar-fill';
            fill.style.width = pct + '%';
            bar.appendChild(fill);
            const hint = document.createElement('small');
            hint.textContent = `${a.hint}: ${cur} / ${a.goal}`;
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
        const acc = stats.shots ? Math.round((stats.hits / stats.shots) * 100) : 0;
        summary.textContent =
            `Rozegrane gry: ${stats.games} • Wygrane: ${stats.wins} • Porażki: ${stats.losses} • ` +
            `Celność: ${acc}% • Najlepsza seria: ${stats.bestStreak}`;
    }

    // Wyniki na poszczególnych poziomach (pokazywane dopiero po pierwszej rozegranej grze)
    const levels = document.getElementById('achievementsLevels');
    if (levels) {
        const parts = [];
        DIFFICULTIES.forEach(([id, label]) => {
            const d = stats.byDiff[id];
            if (!d) return;
            const best = stats.bestShots[id];
            parts.push(`${label}: ${d.w}W / ${d.l}P${best ? ` (najmniej strzałów: ${best})` : ''}`);
        });
        levels.textContent = parts.join(' • ');
        levels.style.display = parts.length ? '' : 'none';
    }
}

/* --- DODATKOWY INTERFEJS (wstrzykiwany skryptem) --- */

function makeTracker(grid, side) {
    const el = document.createElement('div');
    el.className = 'fleet-tracker ' + side;
    grid.parentElement.insertBefore(el, grid);
    return el;
}

// Elementy z HTML-a; gdy ich brakuje (starsza wersja strony), skrypt tworzy je sam
function getOrCreate(id, create) {
    let el = document.getElementById(id);
    if (!el) el = create();
    return el;
}

function fillSelect(select, items) {
    if (select.options && select.options.length === items.length) return; // opcje są już w HTML
    select.innerHTML = '';
    items.forEach(([id, name]) => {
        const opt = document.createElement('option');
        opt.value = id;
        opt.textContent = name;
        select.appendChild(opt);
    });
}

function injectUI() {
    // Przyciski obrotu i czyszczenia (obok "Losuj")
    btnRotate = getOrCreate('btn-rotate', () => {
        const b = document.createElement('button');
        b.id = 'btn-rotate';
        b.type = 'button';
        b.className = btnRandomize.className;
        b.textContent = 'Obróć (R)';
        insertAfter(btnRandomize, b);
        return b;
    });
    btnClear = getOrCreate('btn-clear', () => {
        const b = document.createElement('button');
        b.id = 'btn-clear';
        b.type = 'button';
        b.className = btnRandomize.className;
        b.textContent = 'Wyczyść';
        insertAfter(btnRotate, b);
        return b;
    });

    // Poziomy trudności
    const prevDiff = loadString(DIFF_KEY, difficultySelect.value || 'easy');
    fillSelect(difficultySelect, DIFFICULTIES);
    difficultySelect.value = DIFF_NAMES[prevDiff] ? prevDiff : 'easy';
    difficultySelect.addEventListener('change', () => store.set(DIFF_KEY, difficultySelect.value));

    // Wybór zasad
    rulesSelect = getOrCreate('rules-select', () => {
        const lbl = document.createElement('label');
        lbl.textContent = 'Zasady:';
        lbl.htmlFor = 'rules-select';
        lbl.className = 'bs-label';
        insertAfter(difficultySelect, lbl);

        const sel = document.createElement('select');
        sel.id = 'rules-select';
        sel.className = difficultySelect.className;
        insertAfter(lbl, sel);
        return sel;
    });
    fillSelect(rulesSelect, RULES);
    const prevRules = loadString(RULES_KEY, 'classic');
    rulesSelect.value = RULES.some(r => r[0] === prevRules) ? prevRules : 'classic';
    rulesSelect.addEventListener('change', () => store.set(RULES_KEY, rulesSelect.value));

    // Potwierdzanie strzału (domyślnie włączone na ekranach dotykowych)
    const coarse = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
    confirmShotEl = getOrCreate('confirm-shot', () => {
        const label = document.createElement('label');
        label.className = 'bs-check';
        const input = document.createElement('input');
        input.type = 'checkbox';
        input.id = 'confirm-shot';
        label.appendChild(input);
        const text = document.createElement('span');
        text.textContent = ' Potwierdź strzał';
        label.appendChild(text);
        insertAfter(rulesSelect, label);
        return input;
    });
    const savedConfirm = store.get(CONFIRM_KEY);
    confirmShotEl.checked = savedConfirm === null || savedConfirm === undefined
        ? coarse
        : String(savedConfirm) === '1';
    confirmShotEl.addEventListener('change', () => {
        store.set(CONFIRM_KEY, confirmShotEl.checked ? '1' : '0');
        clearAim();
    });

    // Listy floty nad planszami
    playerTracker = makeTracker(playerGrid, 'player-fleet');
    enemyTracker = makeTracker(computerGrid, 'enemy-fleet');

    // Dostępność
    turnStatus.setAttribute('aria-live', 'polite');
    computerGrid.setAttribute('tabindex', '0');

    buildAchievementsSection();
}

/* --- LISTENERY --- */

if (btnFullscreen) {
    btnFullscreen.addEventListener('click', () => {
        toggleFullscreen();
        btnFullscreen.blur();
    });
}

document.addEventListener('fullscreenchange', updateFullscreenUI);
document.addEventListener('webkitfullscreenchange', updateFullscreenUI);

window.addEventListener('keydown', (e) => {
    if (e.code === 'Escape') {
        clearAim();
        if (battleshipContainer && battleshipContainer.classList.contains('is-fullscreen')) {
            battleshipContainer.classList.remove('is-fullscreen');
            updateFullscreenUI();
        }
    }

    const t = e.target;
    if (t && t.closest && t.closest('input, select, textarea')) return;

    if (e.code === 'KeyR' && isSetupPhase()) {
        rotatePlacement();
    }
});

// Rozstawianie: klik = postaw/przenieś, PPM = obrót
playerGrid.addEventListener('click', onPlayerCellClick);
playerGrid.addEventListener('mouseover', onPlayerCellOver);
playerGrid.addEventListener('mouseleave', () => {
    placement.hover = null;
    clearPreview();
});
playerGrid.addEventListener('contextmenu', (e) => {
    if (!isSetupPhase()) return;
    e.preventDefault();
    rotatePlacement();
});

// Strzelanie
computerGrid.addEventListener('click', onEnemyCellClick);

// Sterowanie klawiaturą na planszy wroga
// Kursor klawiatury jest widoczny tylko wtedy, gdy gracz faktycznie steruje klawiaturą.
// Mysz i dotyk go ukrywają, a samo kliknięcie planszy go nie pokazuje.
let kbdActive = false;

function showKbd() {
    document.querySelectorAll('#computer-grid .kbd').forEach(c => c.classList.remove('kbd'));
    kbdActive = true;
    const el = cellAt(computerGrid, kbd.x, kbd.y);
    if (el) el.classList.add('kbd');
}

function hideKbd() {
    kbdActive = false;
    document.querySelectorAll('#computer-grid .kbd').forEach(c => c.classList.remove('kbd'));
}

// Fokus od klawisza Tab pokazuje kursor, fokus od kliknięcia myszą lub dotyku - nie
computerGrid.addEventListener('focus', () => {
    let fromKeyboard = false;
    try { fromKeyboard = computerGrid.matches(':focus-visible'); } catch (e) { /* starsza przeglądarka */ }
    if (fromKeyboard) showKbd();
});
computerGrid.addEventListener('blur', hideKbd);

// Mysz / dotyk: schowaj kursor, a klawiatura zacznie od klikniętego pola
['mousedown', 'touchstart'].forEach(type => {
    computerGrid.addEventListener(type, (e) => {
        hideKbd();
        const cell = e.target.closest ? e.target.closest('.cell') : null;
        if (cell) {
            kbd.x = parseInt(cell.dataset.x, 10) || 0;
            kbd.y = parseInt(cell.dataset.y, 10) || 0;
        }
    }, { passive: true });
});

computerGrid.addEventListener('keydown', (e) => {
    let dx = 0, dy = 0;
    if (e.code === 'ArrowLeft') dx = -1;
    else if (e.code === 'ArrowRight') dx = 1;
    else if (e.code === 'ArrowUp') dy = -1;
    else if (e.code === 'ArrowDown') dy = 1;

    if (dx || dy) {
        e.preventDefault();
        // Pierwsze naciśnięcie tylko pokazuje kursor, kolejne go przesuwają
        if (kbdActive) {
            kbd.x = Math.max(0, Math.min(BOARD_SIZE - 1, kbd.x + dx));
            kbd.y = Math.max(0, Math.min(BOARD_SIZE - 1, kbd.y + dy));
        }
        showKbd();
    } else if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        // Nie strzelamy w pole, którego gracz nie widzi
        if (!kbdActive) {
            showKbd();
            return;
        }
        fireAtEnemy(kbd.x, kbd.y);
    }
});

btnRandomize.addEventListener('click', () => {
    if (!isSetupPhase()) return;
    randomizeShips(gameState.playerShips);
    refreshSetupUI();
    log("Przegrupowano flotę.", "info");
});

window.addEventListener('load', () => {
    injectUI();

    const resetProgressBtn = document.getElementById('resetProgressBtn');
    if (resetProgressBtn) {
        resetProgressBtn.addEventListener('click', resetProgress);
    }

    btnRotate.addEventListener('click', rotatePlacement);
    btnClear.addEventListener('click', () => {
        if (!isSetupPhase()) return;
        gameState.playerShips.forEach(row => row.fill(0));
        placement.selected = null;
        refreshSetupUI();
        log("Plansza wyczyszczona. Rozstaw statki ręcznie.", "info");
    });

    btnStart.addEventListener('click', () => {
        if (!isSetupPhase()) return;

        if (unplacedSizes().length > 0) {
            log("Rozstaw wszystkie statki albo użyj Losuj.", "info");
            return;
        }

        gameState.active = true;
        battleshipContainer.classList.add('is-playing');
        gameState.difficulty = difficultySelect.value;
        gameState.rules = rulesSelect.value;
        gm = newGm();

        if (gameState.difficulty === 'cheater') {
            logContent.classList.add('mode-cheater');
        } else {
            logContent.classList.remove('mode-cheater');
        }

        randomizeShips(gameState.computerShips);
        computerGrid.classList.remove('locked');
        difficultySelect.disabled = true;
        rulesSelect.disabled = true;
        btnRandomize.disabled = true;
        btnStart.style.display = 'none';
        playerGrid.classList.remove('placing');
        clearPreview();
        if (btnRotate) btnRotate.style.display = 'none';
        if (btnClear) btnClear.style.display = 'none';
        updateFleetInfo();

        audio.music.play().catch(() => {});

        log(`Systemy bojowe aktywne (${DIFF_NAMES[gameState.difficulty]}, ${RULES.find(r => r[0] === gameState.rules)[1]}). Wybierz cel.`, "player");
        startTurn('player');
    });

    btnRestart.addEventListener('click', () => {
        audio.music.pause();
        audio.music.currentTime = 0;
        initGame();
    });

    initGame();
});

/* ==========================================================================
   WIDOK 3D (Three.js)
   To tylko inny "ekran" tej samej gry: logika, zasady, poziomy trudności, osiągnięcia
   i dźwięki zostają w kodzie powyżej. Ten blok:
    - czyta stan gry (gameState) i rysuje go jako nocne morze ze statkami,
    - klik w scenę 3D wywołuje te same obsługi zdarzeń co klik w zwykłą planszę
      (ukrytą wizualnie, ale nadal działającą - dzięki temu działa też Tab + strzałki + Enter),
    - Three.js jest ładowany dopiero po pierwszym włączeniu widoku 3D.
   ========================================================================== */
(function () {
    'use strict';

    // Najpierw CDN, potem lokalna kopia (wrzuć three.min.js r128 do assets/js/, jeśli chcesz działać offline)
    const THREE_SOURCES = [
        'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js',
        'assets/js/three.min.js'
    ];
    const VIEW_KEY = 'endixendi:battleship:view';
    const CAM_KEY = 'endixendi:battleship:autocam';
    const CINE_KEY = 'endixendi:battleship:cine';
    const QUAL_KEY = 'endixendi:battleship:quality';
    const TOD_KEY = 'endixendi:battleship:tod';
    const WX_KEY = 'endixendi:battleship:weather';
    const SKIN_KEY = 'endixendi:battleship:skin';
    const SND_KEY = 'endixendi:battleship:sound';

    // Pory dnia (kolory nieba, mgły, świateł, wody, ciała niebieskiego)
    const TODS = {
        night: { hor: 0x0b1a33, zen: 0x02040a, fog: 0x0b1a33, hemiS: 0x4f6c9c, hemiG: 0x050b14, hemiI: 0.55, dirC: 0xa9c4f0, dirI: 0.6, dirPos: [-14, 22, -10], water: 0x052a47, spec: 0x0f2f4c, stars: 1, cel: 0xe6efff, celPos: [-38, 26, -70], celK: 1, glowC: 0x9fbfff, lights: 1, beam: 1 },
        dawn: { hor: 0xf4a77c, zen: 0x24376b, fog: 0x7b6a86, hemiS: 0xffc7a0, hemiG: 0x2a3050, hemiI: 0.85, dirC: 0xffb68a, dirI: 1.0, dirPos: [20, 7, -18], water: 0x0d3d5e, spec: 0xffb68a, stars: 0.12, cel: 0xffd9a8, celPos: [44, 9, -70], celK: 1.5, glowC: 0xffb070, lights: 0.6, beam: 0.5 },
        day: { hor: 0xa5d3f2, zen: 0x2d74c4, fog: 0xa5cbe4, hemiS: 0xc4deff, hemiG: 0x2c4d6b, hemiI: 0.8, dirC: 0xfff3dc, dirI: 0.95, dirPos: [10, 26, 6], water: 0x0a4a70, spec: 0x5a7890, stars: 0, cel: 0xfff6d8, celPos: [14, 42, -70], celK: 1.7, glowC: 0xffeeb0, lights: 0, beam: 0.05 },
        dusk: { hor: 0xff8b4e, zen: 0x2b1b4d, fog: 0x80506a, hemiS: 0xffa57a, hemiG: 0x1c1c36, hemiI: 0.75, dirC: 0xff9a5c, dirI: 1.0, dirPos: [-20, 6, -18], water: 0x0b3552, spec: 0xff9a5c, stars: 0.3, cel: 0xffc08a, celPos: [-44, 8, -70], celK: 1.6, glowC: 0xff8a40, lights: 0.85, beam: 0.8 }
    };
    // Pogoda: przyciemnienie, odbarwienie, mgła (blisko/daleko), deszcz, fale, pioruny
    const WX = {
        clear: { dark: 1, desat: 0, dirK: 1, fogN: 38, fogF: 90, rain: 0, amp: 1, bolt: false, cel: 1, stars: 1, mist: 0 },
        mist: { dark: 0.9, desat: 0.5, dirK: 0.8, fogN: 6, fogF: 42, rain: 0, amp: 1, bolt: false, cel: 0.35, stars: 0.4, mist: 1 },
        rain: { dark: 0.74, desat: 0.55, dirK: 0.55, fogN: 12, fogF: 60, rain: 1, amp: 1.5, bolt: false, cel: 0, stars: 0.05, mist: 0 },
        storm: { dark: 0.62, desat: 0.65, dirK: 0.4, fogN: 8, fogF: 50, rain: 1.5, amp: 2.0, bolt: true, cel: 0, stars: 0, mist: 0 }
    };

    const N = 10;                       // rozmiar planszy (jak BOARD_SIZE)
    const OFF = 7;                      // przesunięcie plansz względem środka sceny
    const FLIGHT = 0.55;                // czas lotu pocisku (s)
    const SIDE_X = { player: -OFF, enemy: OFF };

    const container = document.getElementById('battleshipContainer');
    const gridEl = { player: document.getElementById('player-grid'), enemy: document.getElementById('computer-grid') };
    const statusEl = document.getElementById('turn-status');
    const boardsEl = container ? container.querySelector('.boards-container') : null;
    if (!container || !gridEl.player || !gridEl.enemy || !boardsEl) return;

    let btnView = document.getElementById('btn-view');
    const G = () => (typeof gameState !== 'undefined' ? gameState : null);
    const PL = () => (typeof placement !== 'undefined' ? placement : null);
    const now = () => performance.now() / 1000;
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    const idx = (x, y) => y * N + x;

    function load(key, fallback) {
        try {
            const v = typeof store !== 'undefined' ? store.get(key) : null;
            return (v === null || v === undefined || v === '') ? fallback : String(v).replace(/"/g, '');
        } catch (e) { return fallback; }
    }
    function save(key, val) {
        try { if (typeof store !== 'undefined') store.set(key, val); } catch (e) { /* brak zapisu */ }
    }
    function say(msg) {
        if (typeof log === 'function') log(msg, 'info');
    }

    let mode = '2d';
    let active = false;
    let sceneReady = false;

    /* ---------- ładowanie Three.js ---------- */

    function loadThree() {
        if (window.THREE) return Promise.resolve();
        return new Promise((resolve, reject) => {
            let i = 0;
            const next = () => {
                if (i >= THREE_SOURCES.length) { reject(new Error('Nie udało się wczytać Three.js')); return; }
                const s = document.createElement('script');
                s.src = THREE_SOURCES[i++];
                s.onload = () => (window.THREE ? resolve() : next());
                s.onerror = () => { s.remove(); next(); };
                document.head.appendChild(s);
            };
            next();
        });
    }

    /* ---------- przełącznik widoku ---------- */

    function updateBtn() {
        if (!btnView) return;
        btnView.disabled = false;
        btnView.textContent = mode === '3d' ? '▦ Widok 2D' : '🧊 Widok 3D';
        btnView.title = mode === '3d' ? 'Wróć do klasycznej planszy 2D' : 'Przełącz na widok 3D';
    }

    function setMode(m) {
        if (m === '3d') {
            btnView.disabled = true;
            btnView.textContent = 'Ładowanie 3D…';
            loadThree()
                .then(() => {
                    if (!sceneReady) { initScene(); sceneReady = true; }
                    mode = '3d';
                    save(VIEW_KEY, '3d');
                    activate();
                    updateBtn();
                })
                .catch(() => {
                    say('Widok 3D niedostępny (brak Three.js lub WebGL) - wracam do widoku 2D.');
                    mode = '2d';
                    save(VIEW_KEY, '2d');
                    deactivate();
                    updateBtn();
                });
        } else {
            mode = '2d';
            save(VIEW_KEY, '2d');
            deactivate();
            updateBtn();
        }
    }

    function ensureButton() {
        if (btnView) return;
        btnView = document.createElement('button');
        btnView.id = 'btn-view';
        btnView.type = 'button';
        btnView.className = 'ghost';
        const bar = container.querySelector('.game-controls-bar .buttons');
        const fs = document.getElementById('btn-fullscreen');
        if (bar) bar.insertBefore(btnView, fs || null);
    }

    /* ==========================================================================
       Wszystko poniżej wymaga Three.js i powstaje dopiero przy pierwszym włączeniu 3D
       ========================================================================== */

    let renderer, scene, camera, canvas, wrap, hoverLabel, autoBtn, cineBtn, qualBtn, toastEl;
    let lockBtn, bridgeBtn, panelEl, panelBtn, todSel, wxSel, skinSel, qualSel, soundChk, flashEl;
    let hemi, sunL, skyMesh, celestial, celGlow, starsPts, waterMat, rainObj, boltObj;
    let coarse = false;
    let water, wBase, plates = {}, tiles = [];
    let raf = 0, visible = true, last = 0, dirty = true, shake = 0;
    let colAccent, colDanger;
    const B = {};
    const timers = [];
    const particles = [];
    const waves = [];
    const shots = [];
    const smoke = [];
    let ghost = null;
    const cam = { theta: 0, phi: 0.9, r: 22, tx: 0, tz: 0 };
    const goal = { theta: 0, phi: 0.9, r: 22, tx: 0, tz: 0 };
    const flashes = [];
    const rockets = [];
    const cine = { active: false, until: 0, restore: null };
    const fps = { t0: 0, n: 0, low: 0 };
    let cineOn = true;
    let qualMode = 'auto';
    let qual = 'high';
    let Q = { pr: 1, parts: 1, smoke: true, foam: true, beam: true, rainK: 1 };
    let lighthouse = null;
    let camLock = false, bridge = null, bridgeOn = false, bridgeK = 0, bridgeYaw = 0, bridgePitch = 0;
    let todMode = 'night', wxMode = 'clear', skin = 'modern', soundOn = true;
    let waveAmp = 1, waterOff = 0, flashI = 0, nextBolt = 0, boltUntil = 0, lastTodCheck = 0, lastTod = '', nextSnd = 0;
    let lastShot = null;
    let env = null, envT = null, envMoving = false;
    let viewName = 'all';
    let autoCam = true;
    let hover = null;
    let lastTurnKey = '';
    const shakeSeen = { player: false, enemy: false };

    const angDiff = (a, b) => ((a - b + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;

    const waveH = (x, z, t) =>
        waveAmp * (Math.sin(x * 0.55 + t * 1.1) * 0.03 + Math.cos(z * 0.7 + t * 0.9) * 0.025 + Math.sin((x + z) * 0.3 + t * 0.6) * 0.015);

    function later(sec, fn) { timers.push({ at: now() + sec, fn }); }

    function cssColor(name, fallback) {
        try {
            const v = getComputedStyle(document.body).getPropertyValue(name).trim();
            return new THREE.Color(v || fallback);
        } catch (e) { return new THREE.Color(fallback); }
    }

    /* ---------- dźwięki syntezowane (WebAudio) - tylko te, których gra nie ma w plikach ---------- */

    const Snd = (function () {
        let ctx = null, master = null, noise = null, amb = null, ok = false, enabled = false, lastPop = 0;

        const sliderVal = () => {
            const el = document.getElementById('volume-effects');
            const v = el ? parseFloat(el.value) : 0.3;
            return isNaN(v) ? 0.3 : clamp(v, 0, 1);
        };
        const synthVol = () => clamp(sliderVal() * 3, 0, 1.4);
        const ready = () => ok && !!ctx && ctx.state === 'running';
        const live = () => enabled && ready();

        function unlock() {
            try {
                if (!ctx) {
                    const AC = window.AudioContext || window.webkitAudioContext;
                    if (!AC) return false;
                    ctx = new AC();
                    master = ctx.createGain();
                    master.gain.value = 1;
                    master.connect(ctx.destination);
                    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
                    const d = noise.getChannelData(0);
                    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
                    ok = true;
                }
                if (ctx.state === 'suspended') ctx.resume();
            } catch (e) { ok = false; return false; }
            return true;
        }

        // gain -> (stereo pan wg pozycji x na scenie) -> master
        function route(node, x, gain) {
            const g = ctx.createGain();
            g.gain.value = gain;
            node.connect(g);
            let out = g;
            if (ctx.createStereoPanner) {
                const p = ctx.createStereoPanner();
                p.pan.value = clamp(x / 14, -1, 1);
                g.connect(p);
                out = p;
            }
            out.connect(master);
            return g;
        }

        function noiseBurst(x, dur, type, f0, f1, q, peak, delay) {
            const t0 = ctx.currentTime + (delay || 0);
            const s = ctx.createBufferSource();
            s.buffer = noise;
            const f = ctx.createBiquadFilter();
            f.type = type;
            f.frequency.setValueAtTime(f0, t0);
            f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
            f.Q.value = q || 0.8;
            s.connect(f);
            const g = route(f, x, 0.0001);
            g.gain.setValueAtTime(0.0001, t0);
            g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak * synthVol()), t0 + 0.02);
            g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
            s.start(t0, Math.random() * 1.5, dur + 0.05);
        }

        function tone(x, type, f0, f1, dur, peak, delay) {
            const t0 = ctx.currentTime + (delay || 0);
            const o = ctx.createOscillator();
            o.type = type;
            o.frequency.setValueAtTime(f0, t0);
            o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
            const g = route(o, x, 0.0001);
            g.gain.setValueAtTime(0.0001, t0);
            g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak * synthVol()), t0 + 0.015);
            g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
            o.start(t0);
            o.stop(t0 + dur + 0.05);
        }

        function startAmbient() {
            if (amb || !ready()) return;
            const mkN = (type, freq, q) => {
                const s = ctx.createBufferSource();
                s.buffer = noise;
                s.loop = true;
                const f = ctx.createBiquadFilter();
                f.type = type;
                f.frequency.value = freq;
                f.Q.value = q;
                const g = ctx.createGain();
                g.gain.value = 0;
                s.connect(f);
                f.connect(g);
                g.connect(master);
                s.start(0, Math.random() * 1.5);
                return { s, f, g };
            };
            const lfo = (target, rate, depth) => {
                const o = ctx.createOscillator();
                o.frequency.value = rate;
                const gg = ctx.createGain();
                gg.gain.value = depth;
                o.connect(gg);
                gg.connect(target);
                o.start();
                return o;
            };
            amb = { sea: mkN('lowpass', 420, 0.7), wind: mkN('bandpass', 600, 0.6), rain: mkN('highpass', 1800, 0.7) };
            amb.lfos = [lfo(amb.sea.g.gain, 0.11, 0.04), lfo(amb.wind.f.frequency, 0.07, 200), lfo(amb.wind.g.gain, 0.05, 0.015)];
        }

        function stopAmbient() {
            if (!amb) return;
            const a = amb;
            amb = null;
            try {
                a.sea.g.gain.setTargetAtTime(0, ctx.currentTime, 0.15);
                a.wind.g.gain.setTargetAtTime(0, ctx.currentTime, 0.15);
                a.rain.g.gain.setTargetAtTime(0, ctx.currentTime, 0.15);
                setTimeout(() => {
                    [a.sea, a.wind, a.rain].forEach(n => { try { n.s.stop(); } catch (e) { /* już zatrzymane */ } });
                    a.lfos.forEach(o => { try { o.stop(); } catch (e) { /* już zatrzymane */ } });
                }, 900);
            } catch (e) { /* brak kontekstu */ }
        }

        return {
            unlock, ready,
            sync(on) {
                enabled = !!on;
                if (on && ready()) startAmbient(); else stopAmbient();
            },
            update(rain, amp) {
                if (!live()) return;
                if (!amb) startAmbient();
                if (!amb) return;
                const v = synthVol();
                const t = ctx.currentTime;
                amb.sea.g.gain.setTargetAtTime(v * (0.13 + 0.1 * (amp - 1)), t, 0.5);
                amb.wind.g.gain.setTargetAtTime(v * (0.04 + 0.09 * (amp - 1) + 0.03 * rain), t, 0.6);
                amb.rain.g.gain.setTargetAtTime(v * 0.1 * clamp(rain, 0, 1.6), t, 0.6);
            },
            cannon(x) {
                if (!live()) return;
                tone(x, 'sine', 150, 45, 0.25, 0.9);
                noiseBurst(x, 0.28, 'lowpass', 1400, 260, 0.7, 0.7);
            },
            thunder(x) {
                if (!live()) return;
                noiseBurst(x, 3.2, 'lowpass', 260, 70, 0.6, 1.0);
                noiseBurst(x, 1.6, 'lowpass', 500, 100, 0.5, 0.7, 0.35);
                tone(x, 'sine', 48, 32, 2.6, 0.8);
            },
            pop(x) {
                if (!live()) return;
                const t = now();
                if (t - lastPop < 0.08) return;
                lastPop = t;
                noiseBurst(x, 0.22, 'bandpass', 2600, 900, 1.2, 0.35);
                noiseBurst(x, 0.15, 'bandpass', 3400, 1500, 1.2, 0.2, 0.09);
            },
            // Tonięcie: szum wody, bulgot pęcherzy i jęk poszycia (trwa tyle co animacja zatapiania)
            sinking(x) {
                if (!live()) return;
                noiseBurst(x, 2.4, 'bandpass', 1000, 220, 0.8, 0.5);
                noiseBurst(x, 1.6, 'lowpass', 500, 120, 0.6, 0.35, 0.5);
                for (let i = 0; i < 12; i++) {
                    const f0 = 280 + Math.random() * 520;
                    tone(x + (Math.random() - 0.5) * 2, 'sine', f0, f0 * 1.9, 0.07 + Math.random() * 0.04, 0.16, 0.15 + i * 0.17 + Math.random() * 0.1);
                }
                tone(x, 'sawtooth', 75, 38, 2.2, 0.22);
                tone(x, 'triangle', 190, 85, 1.4, 0.1, 0.3);
            },
            siren(x) {
                if (!live()) return;
                const t0 = ctx.currentTime;
                const o = ctx.createOscillator();
                o.type = 'sawtooth';
                const f = ctx.createBiquadFilter();
                f.type = 'lowpass';
                f.frequency.value = 1600;
                o.connect(f);
                const g = route(f, x, 0.0001);
                for (let i = 0; i < 6; i++) o.frequency.setTargetAtTime(i % 2 ? 840 : 600, t0 + i * 0.45, 0.06);
                const pk = Math.max(0.0002, 0.15 * synthVol());
                g.gain.setValueAtTime(0.0001, t0);
                g.gain.exponentialRampToValueAtTime(pk, t0 + 0.1);
                g.gain.setValueAtTime(pk, t0 + 2.3);
                g.gain.exponentialRampToValueAtTime(0.0001, t0 + 2.9);
                o.start(t0);
                o.stop(t0 + 3);
            },
            horn(x) {
                if (!live()) return;
                const t0 = ctx.currentTime;
                const f = ctx.createBiquadFilter();
                f.type = 'lowpass';
                f.frequency.value = 380;
                [98, 147].forEach(fr => {
                    const o = ctx.createOscillator();
                    o.type = 'sawtooth';
                    o.frequency.value = fr;
                    o.connect(f);
                    o.start(t0);
                    o.stop(t0 + 2.2);
                });
                const g = route(f, x, 0.0001);
                const pk = Math.max(0.0002, 0.17 * synthVol());
                g.gain.setValueAtTime(0.0001, t0);
                g.gain.exponentialRampToValueAtTime(pk, t0 + 0.12);
                g.gain.setValueAtTime(pk, t0 + 1.1);
                g.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.9);
            }
        };
    })();

    function initScene() {
        colAccent = cssColor('--accent', '#00aaff');
        colDanger = cssColor('--danger', '#ff4d6d');
        loadPrefs();

        // Kontener sceny + nakładka z przyciskami
        wrap = document.createElement('div');
        wrap.className = 'bs3d-wrap';
        wrap.hidden = true;
        canvas = document.createElement('canvas');
        canvas.className = 'bs3d-canvas';
        canvas.setAttribute('role', 'img');
        canvas.setAttribute('aria-label', 'Widok 3D pola bitwy. Sterowanie klawiaturą działa na ukrytej planszy wroga (Tab, strzałki, Enter).');
        wrap.appendChild(canvas);

        const bar = document.createElement('div');
        bar.className = 'bs3d-toolbar';
        const grpL = document.createElement('div');
        grpL.className = 'bs3d-grp';
        const grpR = document.createElement('div');
        grpR.className = 'bs3d-grp bs3d-right';
        bar.append(grpL, grpR);
        const mk = (txt, title, fn, right) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'bs3d-btn';
            b.textContent = txt;
            b.title = title;
            b.setAttribute('aria-label', title);
            b.addEventListener('click', () => { fn(); b.blur(); });
            (right ? grpR : grpL).appendChild(b);
            return b;
        };
        lockBtn = mk('Całość', 'Widok całego pola bitwy. Kliknij, aby zablokować kamerę; kliknij ponownie, aby odblokować', toggleLock);
        mk('Ty', 'Twoja plansza', () => userView('player'));
        mk('Wróg', 'Plansza wroga', () => userView('enemy'));
        mk('🌅', 'Panorama: horyzont, wysepki i latarnia', () => userView('pano'));
        bridgeBtn = mk('🧭', 'Widok z mostka Twojego okrętu (kliknij ponownie, aby wrócić)', toggleBridge);
        autoBtn = mk('Auto', 'Kamera sama przełącza się między planszami przy zmianie tury', () => {
            autoCam = !autoCam;
            save(CAM_KEY, autoCam ? '1' : '0');
            if (autoCam && camLock) { camLock = false; paintLock(); }
            paintAuto();
            if (autoCam) applyAutoView();
        });
        mk('+', 'Przybliż', () => zoom(0.8));
        mk('−', 'Oddal', () => zoom(1.25));
        cineBtn = mk('🎥', 'Kamera filmowa: najazd na strzały i zatopienia', () => {
            cineOn = !cineOn;
            save(CINE_KEY, cineOn ? '1' : '0');
            if (!cineOn && cine.active) cine.until = 0;
            paintCine();
        }, true);
        mk('🔁', 'Powtórka ostatniego strzału lub zatopienia (zwolnione tempo)', replayLast, true);
        mk('📷', 'Zapisz zrzut ekranu sceny', snap, true);
        panelBtn = mk('☰', 'Ustawienia sceny: pora dnia, pogoda, flota, jakość, dźwięk', () => {
            panelEl.hidden = !panelEl.hidden;
            panelBtn.classList.toggle('on', !panelEl.hidden);
        }, true);
        wrap.appendChild(bar);
        buildPanel();

        hoverLabel = document.createElement('div');
        hoverLabel.className = 'bs3d-hover';
        wrap.appendChild(hoverLabel);

        const hint = document.createElement('div');
        hint.className = 'bs3d-hint';
        hint.textContent = 'Przeciągnij: obrót • Ctrl + kółko lub +/−: zoom • Całość: klik = blokada kamery • ☰ ustawienia • klik w wodę: strzał / ustawienie';
        wrap.appendChild(hint);
        toastEl = document.createElement('div');
        toastEl.className = 'bs3d-toast';
        wrap.appendChild(toastEl);
        flashEl = document.createElement('div');
        flashEl.className = 'bs3d-flash';
        wrap.appendChild(flashEl);
        boardsEl.appendChild(wrap);

        // Renderer, scena, kamera
        renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
        coarse = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
        scene = new THREE.Scene();
        scene.background = new THREE.Color(0x0b1a33);
        scene.fog = new THREE.Fog(0x0b1a33, 38, 90);
        camera = new THREE.PerspectiveCamera(45, 1, 0.1, 200);

        // Światła: księżyc + poświata nieba
        hemi = new THREE.HemisphereLight(0x4f6c9c, 0x050b14, 0.55);
        scene.add(hemi);
        sunL = new THREE.DirectionalLight(0xa9c4f0, 0.6);
        sunL.position.set(-14, 22, -10);
        scene.add(sunL);
        const rim = new THREE.DirectionalLight(0x3355aa, 0.12);
        rim.position.set(12, 8, 16);
        scene.add(rim);

        // Niebo: kopuła z gradientem, księżyc z poświatą, gwiazdy
        const skyGeo = new THREE.SphereGeometry(150, 32, 16);
        const skyCol = [];
        const hc = new THREE.Color(0x0b1a33), zc = new THREE.Color(0x02040a), tmp = new THREE.Color();
        const skyPos = skyGeo.attributes.position;
        for (let i = 0; i < skyPos.count; i++) {
            tmp.copy(hc).lerp(zc, Math.pow(clamp(skyPos.getY(i) / 150, 0, 1), 0.45));
            skyCol.push(tmp.r, tmp.g, tmp.b);
        }
        skyGeo.setAttribute('color', new THREE.Float32BufferAttribute(skyCol, 3));
        const sky = new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
        sky.renderOrder = -10;
        scene.add(sky);
        skyMesh = sky;

        const moonMesh = new THREE.Mesh(new THREE.SphereGeometry(2.2, 20, 14), new THREE.MeshBasicMaterial({ color: 0xe6efff, fog: false }));
        moonMesh.position.set(-38, 26, -70);
        scene.add(moonMesh);
        celestial = moonMesh;
        const glowTex = canvasTex(128, 128, g => {
            const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
            gr.addColorStop(0, 'rgba(210,225,255,0.95)');
            gr.addColorStop(0.25, 'rgba(150,185,255,0.35)');
            gr.addColorStop(1, 'rgba(100,140,255,0)');
            g.fillStyle = gr;
            g.fillRect(0, 0, 128, 128);
        });
        const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false }));
        glow.position.copy(moonMesh.position);
        glow.scale.set(36, 36, 1);
        scene.add(glow);
        celGlow = glow;

        const starPos = [];
        for (let i = 0; i < 360; i++) {
            const a = Math.random() * Math.PI * 2;
            const e = 0.12 + Math.random() * 1.0;
            const r = 95;
            starPos.push(Math.cos(a) * r * Math.cos(e) * 0.9, 6 + Math.sin(e) * r * 0.6, -Math.abs(Math.sin(a)) * r * Math.cos(e) - 10);
        }
        const sg = new THREE.BufferGeometry();
        sg.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
        starsPts = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xcfe0ff, size: 0.45, sizeAttenuation: true, fog: false, transparent: true }));
        scene.add(starsPts);

        // Morze
        buildWater(60, 38);

        // Wysepki i latarnia morska na horyzoncie
        const rockMat = new THREE.MeshPhongMaterial({ color: 0x141d2b, flatShading: true, shininess: 4 });
        const isle = (x, z, k) => {
            const g = new THREE.Group();
            const a1 = new THREE.Mesh(new THREE.ConeGeometry(5 * k, 3.4 * k, 7), rockMat);
            a1.position.y = 0.9 * k;
            const b1 = new THREE.Mesh(new THREE.ConeGeometry(3 * k, 4.6 * k, 6), rockMat);
            b1.position.set(2.2 * k, 1.5 * k, 0.8 * k);
            g.add(a1, b1);
            g.position.set(x, -0.2, z);
            scene.add(g);
            return g;
        };
        isle(-22, -25, 1.1);
        isle(34, -31, 1.5);
        isle(9, -44, 1.0);
        isle(-52, -8, 0.9);

        const lh = new THREE.Group();
        const stripe = (y, c) => {
            const m = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.65, 1.7, 10), new THREE.MeshPhongMaterial({ color: c, flatShading: true }));
            m.position.y = y;
            lh.add(m);
        };
        stripe(0.85, 0xdfe6ee);
        stripe(2.55, 0xc0392b);
        stripe(4.25, 0xdfe6ee);
        const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.7, 10), new THREE.MeshBasicMaterial({ color: 0xffe9a0, fog: false }));
        lamp.position.y = 5.45;
        const cap = new THREE.Mesh(new THREE.ConeGeometry(0.62, 0.7, 10), new THREE.MeshPhongMaterial({ color: 0x8a1f1f, flatShading: true }));
        cap.position.y = 6.15;
        lh.add(lamp, cap);
        const pivot = new THREE.Group();
        pivot.position.y = 5.45;
        const bg = new THREE.ConeGeometry(3.4, 24, 14, 1, true);
        bg.rotateZ(Math.PI / 2);
        bg.translate(12, 0, 0);
        const bpos = bg.attributes.position;
        const bcol = [];
        for (let i = 0; i < bpos.count; i++) {
            const kk = clamp(1 - bpos.getX(i) / 24, 0, 1);
            bcol.push(kk, kk, kk);
        }
        bg.setAttribute('color', new THREE.Float32BufferAttribute(bcol, 3));
        const beam = new THREE.Mesh(bg, new THREE.MeshBasicMaterial({ color: 0xfff0b8, vertexColors: true, transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false, fog: false }));
        pivot.add(beam);
        lh.add(pivot);
        const lglow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xffe3a0, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false }));
        lglow.position.y = 5.45;
        lglow.scale.set(5, 5, 1);
        lh.add(lglow);
        lh.position.set(-22.5, 2.6, -25);
        scene.add(lh);
        lighthouse = { pivot, beam, glow: lglow };
        buildWeather();

        buildBoard('player', colAccent);
        buildBoard('enemy', colDanger);

        // Podświetlenia pól (kursor, celowanie, podgląd ustawiania statków)
        const tg = new THREE.PlaneGeometry(0.94, 0.94);
        tg.rotateX(-Math.PI / 2);
        for (let i = 0; i < 8; i++) {
            const m = new THREE.Mesh(tg, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.4, depthWrite: false, fog: false }));
            m.visible = false;
            m.renderOrder = 5;
            scene.add(m);
            tiles.push(m);
        }

        initShared();
        B.player = newSide('player');
        B.enemy = newSide('enemy');

        autoCam = load(CAM_KEY, '') === '' ? null : load(CAM_KEY, '1') === '1';
        cineOn = load(CINE_KEY, '1') === '1';
        qualMode = load(QUAL_KEY, 'auto');
        if (['auto', 'high', 'low'].indexOf(qualMode) < 0) qualMode = 'auto';
        qual = qualMode === 'auto' ? (load(QUAL_KEY + ':auto', '') === 'low' ? 'low' : 'high') : qualMode;
        bindInput();

        const ro = new ResizeObserver(resize);
        ro.observe(wrap);
        if (typeof IntersectionObserver === 'function') {
            new IntersectionObserver(es => { visible = es[0].isIntersecting; }).observe(wrap);
        }
        document.addEventListener('visibilitychange', () => { if (!document.hidden && active) kick(); });
        observeGame();
        applyQuality();
        paintCine();
        initEnv();
        paintLock();
    }

    function canvasTex(w, h, draw) {
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        draw(c.getContext('2d'), w, h);
        return new THREE.CanvasTexture(c);
    }

    function buildWater(sx, sz) {
        const wg = new THREE.PlaneGeometry(110, 70, sx, sz);
        wg.rotateX(-Math.PI / 2);
        const wp = wg.attributes.position;
        wBase = new Float32Array(wp.count * 2);
        for (let i = 0; i < wp.count; i++) { wBase[i * 2] = wp.getX(i); wBase[i * 2 + 1] = wp.getZ(i); }
        if (!water) {
            water = new THREE.Mesh(wg, new THREE.MeshPhongMaterial({
                color: 0x052a47, specular: 0x0f2f4c, shininess: 45, flatShading: true, transparent: true, opacity: 0.94
            }));
            scene.add(water);
            waterMat = water.material;
        } else {
            water.geometry.dispose();
            water.geometry = wg;
        }
    }

    function buildBoard(side, color) {
        const cx = SIDE_X[side];
        const plate = new THREE.Mesh(
            new THREE.PlaneGeometry(10, 10).rotateX(-Math.PI / 2),
            new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.1, depthWrite: false, fog: false })
        );
        plate.position.set(cx, 0.09, 0);
        plate.renderOrder = 1;
        scene.add(plate);
        plates[side] = plate;

        const pts = [];
        for (let i = 0; i <= N; i++) {
            const o = i - 5;
            pts.push(cx - 5, 0.1, o, cx + 5, 0.1, o, cx + o, 0.1, -5, cx + o, 0.1, 5);
        }
        const lg = new THREE.BufferGeometry();
        lg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
        const lines = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.45, depthWrite: false, fog: false }));
        lines.renderOrder = 2;
        scene.add(lines);

        const fr = new THREE.BufferGeometry();
        fr.setAttribute('position', new THREE.Float32BufferAttribute([cx - 5, 0.11, -5, cx + 5, 0.11, -5, cx + 5, 0.11, 5, cx - 5, 0.11, 5], 3));
        const frame = new THREE.LineLoop(fr, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.95, depthWrite: false, fog: false }));
        frame.renderOrder = 3;
        scene.add(frame);

        // Osie A-J / 1-10
        for (let i = 0; i < N; i++) {
            addLabel('ABCDEFGHIJ'[i], cx + i - 4.5, -5.8);
            addLabel(String(i + 1), cx - 5.8, i - 4.5);
        }
    }

    function addLabel(text, x, z) {
        const c = document.createElement('canvas');
        c.width = c.height = 64;
        const g = c.getContext('2d');
        g.font = 'bold 40px sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillStyle = '#d4e2f2';
        g.fillText(text, 32, 34);
        const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, opacity: 0.85, fog: false }));
        s.position.set(x, 0.18, z);
        s.scale.set(0.7, 0.7, 1);
        scene.add(s);
    }

    /* ---------- współdzielone geometrie i materiały efektów ---------- */

    let fx = {};
    function initShared() {
        const basic = (c, o) => new THREE.MeshBasicMaterial({ color: c, transparent: o !== undefined, opacity: o === undefined ? 1 : o });
        fx = {
            coneA: new THREE.ConeGeometry(0.17, 0.5, 8),
            coneB: new THREE.ConeGeometry(0.1, 0.32, 8),
            fireA: basic(0xff6a1a, 0.92),
            fireB: basic(0xffd24a, 0.95),
            part: new THREE.SphereGeometry(0.07, 6, 5),
            pFire: basic(0xffb000), pRed: basic(0xff4020), pWater: basic(0xcfeaff), pDark: basic(0x2a2f38),
            ring: new THREE.RingGeometry(0.16, 0.24, 20).rotateX(-Math.PI / 2),
            wave: new THREE.RingGeometry(0.3, 0.38, 32).rotateX(-Math.PI / 2),
            ball: new THREE.SphereGeometry(0.13, 10, 8),
            ballMat: basic(0xffe6b0),
            smokeGeo: new THREE.SphereGeometry(0.12, 6, 5),
            smokeMats: [0.34, 0.2, 0.1].map(o => new THREE.MeshBasicMaterial({ color: 0x59606b, transparent: true, opacity: o, depthWrite: false })),
            last: new THREE.RingGeometry(0.4, 0.48, 28).rotateX(-Math.PI / 2),
            frag: new THREE.BoxGeometry(0.7, 0.2, 0.7),
            fragMat: new THREE.MeshPhongMaterial({ color: 0x3b2c30, emissive: 0x3a0a10, flatShading: true })
        };
        fx.unit = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
        fx.disc = new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2);
        fx.unit.userData.shared = true;
        fx.disc.userData.shared = true;
        fx.foamTex = canvasTex(128, 128, g => {
            const gr = g.createRadialGradient(64, 64, 10, 64, 64, 64);
            gr.addColorStop(0, 'rgba(255,255,255,0)');
            gr.addColorStop(0.55, 'rgba(235,248,255,0.55)');
            gr.addColorStop(0.78, 'rgba(235,248,255,0.22)');
            gr.addColorStop(1, 'rgba(235,248,255,0)');
            g.fillStyle = gr;
            g.fillRect(0, 0, 128, 128);
        });
        fx.wakeTex = canvasTex(256, 128, (g, w, h) => {
            const lg = g.createLinearGradient(w, 0, 0, 0);
            lg.addColorStop(0, 'rgba(235,248,255,0.85)');
            lg.addColorStop(1, 'rgba(235,248,255,0)');
            g.strokeStyle = lg;
            g.lineWidth = 7;
            g.lineCap = 'round';
            g.beginPath(); g.moveTo(w, h / 2); g.lineTo(0, h * 0.1); g.stroke();
            g.beginPath(); g.moveTo(w, h / 2); g.lineTo(0, h * 0.9); g.stroke();
            g.lineWidth = 3;
            g.beginPath(); g.moveTo(w, h / 2); g.lineTo(0, h * 0.5); g.stroke();
        });
        fx.bubbleMats = [0.55, 0.35, 0.15].map(o => new THREE.MeshBasicMaterial({ color: 0xcfeaff, transparent: true, opacity: o, depthWrite: false }));
        fx.flashGeo = new THREE.SphereGeometry(0.16, 8, 6);
        fx.flashMat = new THREE.MeshBasicMaterial({ color: 0xffd27a });
        fx.sparkMats = [0xffd24a, 0xff4d6d, 0x3ad8ff, 0x6dff9b, 0xff6bf0, 0xffffff].map(c => new THREE.MeshBasicMaterial({ color: c }));
        fx.flagGeo = new THREE.PlaneGeometry(0.26, 0.16).translate(0.13, 0, 0);
        fx.flagGeo.userData.shared = true;
        const flagMat = draw => new THREE.MeshBasicMaterial({ map: canvasTex(64, 40, draw), side: THREE.DoubleSide });
        const skull = (g, bg) => {
            g.fillStyle = bg;
            g.fillRect(0, 0, 64, 40);
            g.strokeStyle = '#e8e8e8';
            g.lineWidth = 3;
            g.beginPath(); g.moveTo(20, 28); g.lineTo(44, 36); g.moveTo(44, 28); g.lineTo(20, 36); g.stroke();
            g.fillStyle = '#f2f2f2';
            g.beginPath(); g.arc(32, 17, 9, 0, Math.PI * 2); g.fill();
            g.fillStyle = bg;
            g.beginPath(); g.arc(28, 16, 2.4, 0, Math.PI * 2); g.arc(36, 16, 2.4, 0, Math.PI * 2); g.fill();
        };
        fx.flagMats = {
            pl: flagMat(g => { g.fillStyle = '#ffffff'; g.fillRect(0, 0, 64, 20); g.fillStyle = '#dc143c'; g.fillRect(0, 20, 64, 20); }),
            en: flagMat(g => { g.fillStyle = '#b3122a'; g.fillRect(0, 0, 64, 40); g.fillStyle = '#111'; g.fillRect(0, 16, 64, 8); g.fillRect(28, 0, 8, 40); }),
            pirate: flagMat(g => skull(g, '#111111')),
            pirateEn: flagMat(g => skull(g, '#7a1020')),
            holoPl: new THREE.MeshBasicMaterial({ color: colAccent, transparent: true, opacity: 0.75, side: THREE.DoubleSide }),
            holoEn: new THREE.MeshBasicMaterial({ color: colDanger, transparent: true, opacity: 0.75, side: THREE.DoubleSide })
        };
        fx.lightGeo = new THREE.SphereGeometry(0.03, 6, 5);
        fx.lightGeo.userData.shared = true;
        fx.lightG = new THREE.MeshBasicMaterial({ color: 0x2bff6a });
        fx.lightR = new THREE.MeshBasicMaterial({ color: 0xff2b2b });
        fx.lightW = new THREE.MeshBasicMaterial({ color: 0xffffff });
    }

    /* ---------- statki ---------- */

    function makeMats(enemy, sk) {
        const neonC = enemy ? colDanger : colAccent;
        if (sk === 'pirate') {
            return {
                hull: new THREE.MeshPhongMaterial({ color: enemy ? 0x4a2d26 : 0x5f4024, flatShading: true, shininess: 8 }),
                deck: new THREE.MeshPhongMaterial({ color: enemy ? 0x7a4c40 : 0x9a7648, flatShading: true, shininess: 6 }),
                dark: new THREE.MeshPhongMaterial({ color: 0x1d140d, flatShading: true }),
                neon: new THREE.MeshBasicMaterial({ color: enemy ? 0xc9573f : 0xd9a441 }),
                sail: new THREE.MeshPhongMaterial({ color: enemy ? 0xc79a92 : 0xece3c8, emissive: enemy ? 0x4a2c28 : 0x4f4838, flatShading: true, side: THREE.DoubleSide, shininess: 2 })
            };
        }
        if (sk === 'scifi') {
            return {
                hull: new THREE.MeshPhongMaterial({ color: enemy ? 0x3a2030 : 0x1f3045, flatShading: true, shininess: 90, specular: 0x8899bb }),
                deck: new THREE.MeshPhongMaterial({ color: enemy ? 0x55303f : 0x2f4a68, flatShading: true, shininess: 70 }),
                dark: new THREE.MeshPhongMaterial({ color: 0x0c1118, flatShading: true, shininess: 60 }),
                neon: new THREE.MeshBasicMaterial({ color: neonC }),
                glass: new THREE.MeshPhongMaterial({ color: enemy ? 0xff8aa0 : 0x7fe9ff, transparent: true, opacity: 0.6, shininess: 100, emissive: 0x112233 })
            };
        }
        return {
            hull: new THREE.MeshPhongMaterial({ color: enemy ? 0x6b4f57 : 0x56677d, flatShading: true, shininess: 30 }),
            deck: new THREE.MeshPhongMaterial({ color: enemy ? 0x8a6a72 : 0x8ea0b8, flatShading: true, shininess: 20 }),
            dark: new THREE.MeshPhongMaterial({ color: 0x232a35, flatShading: true }),
            neon: new THREE.MeshBasicMaterial({ color: neonC })
        };
    }

    function hullGeo(L, W, H, bow, bevel) {
        const sh = new THREE.Shape();
        sh.moveTo(-L / 2, -W / 2);
        sh.lineTo(L / 2 - bow, -W / 2);
        sh.quadraticCurveTo(L / 2 - bow * 0.1, -W * 0.46, L / 2, 0);
        sh.quadraticCurveTo(L / 2 - bow * 0.1, W * 0.46, L / 2 - bow, W / 2);
        sh.lineTo(-L / 2, W / 2);
        sh.lineTo(-L / 2, -W / 2);
        const hg = new THREE.ExtrudeGeometry(sh, { depth: H, bevelEnabled: true, bevelSize: bevel || 0.03, bevelThickness: 0.03, bevelSegments: 1, curveSegments: 6 });
        hg.rotateX(-Math.PI / 2);
        hg.translate(0, -0.1, 0);
        return hg;
    }

    const kBox = (g, w, h, d, x, y, z, mat) => {
        const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
        b.position.set(x, y, z);
        g.add(b);
        return b;
    };
    const kCyl = (g, rt, rb, h, x, y, z, mat, axis) => {
        const c = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, 10), mat);
        c.position.set(x, y, z);
        if (axis === 'x') c.rotation.z = Math.PI / 2;
        if (axis === 'z') c.rotation.x = Math.PI / 2;
        g.add(c);
        return c;
    };

    function addTurret(g, m, x, top, scale, tip) {
        const tg = new THREE.Group();
        tg.position.set(x, top, 0);
        tg.scale.setScalar(scale || 1);
        const base = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.08, 10), m.dark);
        base.position.y = 0.08;
        const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.36, 6), m.dark);
        barrel.rotation.z = Math.PI / 2;
        barrel.position.set(0.2, 0.12, 0);
        tg.add(base, barrel);
        if (tip) {
            const t = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), m.neon);
            t.position.set(0.4, 0.12, 0);
            tg.add(t);
        }
        tg.userData.tgt = 0;
        g.add(tg);
        g.userData.turrets.push(tg);
        return tg;
    }

    function addFlag(g, o, x, y, z, kind) {
        if (o.ghost) return;
        kCyl(g, 0.008, 0.008, 0.3, x, y + 0.15, z, g.userData.poleMat || o.poleMat);
        const f = new THREE.Mesh(fx.flagGeo, fx.flagMats[kind]);
        f.position.set(x, y + 0.23, z);
        g.add(f);
        g.userData.flags.push(f);
    }

    function flagKind(o) {
        return o.skin === 'pirate' ? (o.enemy ? 'pirateEn' : 'pirate') : o.skin === 'scifi' ? (o.enemy ? 'holoEn' : 'holoPl') : (o.enemy ? 'en' : 'pl');
    }

    function addNavLights(g, o, L, W, y, mx, my) {
        if (o.ghost) return;
        const mk = (mat, x, yy, z) => {
            const l = new THREE.Mesh(fx.lightGeo, mat);
            l.position.set(x, yy, z);
            g.add(l);
            g.userData.lights.push(l);
        };
        mk(fx.lightG, L * 0.15, y, W * 0.5);
        mk(fx.lightR, L * 0.15, y, -W * 0.5);
        if (my) mk(fx.lightW, mx, my, 0);
    }

    function buildModern(g, size, m, o, v) {
        const names = { 4: ['Pancernik'], 3: ['Krążownik', 'Niszczyciel'], 2: ['Korweta', 'Okręt podwodny'], 1: ['Kuter', 'Motorówka'] };
        const vv = v % names[size].length;
        g.userData.name = names[size][vv];
        const L = size - 0.2;
        const top = 0.19;
        if (size === 2 && vv === 1) { buildSub(g, L, m, o); return; }
        const dest = size === 3 && vv === 1;
        const W = size === 4 ? 0.72 : size === 1 ? 0.5 : dest ? 0.5 : 0.62;
        const bow = Math.min(dest ? 0.95 : 0.7, L * 0.45);
        g.add(new THREE.Mesh(hullGeo(L, W, 0.26, bow), m.hull));
        kBox(g, L * 0.78, 0.04, W * 0.82, -L * 0.04, top + 0.01, 0, m.deck);
        kBox(g, 0.025 + L * 0.7, 0.015, 0.025, -L * 0.02, top + 0.035, W * 0.38, m.neon);
        kBox(g, 0.025 + L * 0.7, 0.015, 0.025, -L * 0.02, top + 0.035, -W * 0.38, m.neon);
        let mastX = -L * 0.12, mastY = 0;
        if (size === 1 && vv === 0) {
            kBox(g, 0.3, 0.16, 0.28, -0.05, top + 0.1, 0, m.deck);
            kCyl(g, 0.012, 0.012, 0.32, -0.05, top + 0.34, 0, m.dark);
            mastX = -0.05; mastY = top + 0.52;
        } else if (size === 1) {
            kBox(g, 0.3, 0.1, 0.26, -0.06, top + 0.07, 0, m.deck);
            const ws = kBox(g, 0.03, 0.12, 0.24, 0.1, top + 0.14, 0, m.glass || m.dark);
            ws.rotation.z = -0.5;
            kBox(g, 0.1, 0.1, 0.18, -L / 2 + 0.06, top + 0.06, 0, m.dark);
            kCyl(g, 0.01, 0.01, 0.22, -0.1, top + 0.28, 0, m.dark);
            mastX = -0.1; mastY = top + 0.4;
        } else if (size === 4) {
            kBox(g, L * 0.26, 0.2, W * 0.7, -L * 0.08, top + 0.12, 0, m.deck);
            kBox(g, L * 0.12, 0.3, W * 0.46, -L * 0.08, top + 0.37, 0, m.dark);
            kBox(g, L * 0.16, 0.06, W * 0.6, -L * 0.08, top + 0.55, 0, m.deck);
            kCyl(g, 0.08, 0.09, 0.26, -L * 0.24, top + 0.32, 0, m.dark);
            kCyl(g, 0.08, 0.09, 0.22, -L * 0.34, top + 0.3, 0, m.dark);
            kCyl(g, 0.014, 0.014, 0.5, -L * 0.08, top + 0.83, 0, m.dark);
            kBox(g, 0.12, 0.03, 0.08, -L * 0.08, top + 0.62, 0, m.dark);
            addTurret(g, m, L * 0.33, top, 1.15);
            addTurret(g, m, L * 0.16, top, 1.15);
            addTurret(g, m, -L * 0.4, top, 1.0);
            mastX = -L * 0.08; mastY = top + 1.1;
        } else if (dest) {
            kBox(g, L * 0.22, 0.14, W * 0.6, -L * 0.04, top + 0.1, 0, m.deck);
            kBox(g, L * 0.12, 0.16, W * 0.5, L * 0.12, top + 0.22, 0, m.dark);
            kCyl(g, 0.09, 0.1, 0.28, -L * 0.14, top + 0.3, 0, m.dark);
            kCyl(g, 0.035, 0.035, W * 0.9, -L * 0.28, top + 0.08, 0, m.dark, 'z');
            kCyl(g, 0.014, 0.014, 0.55, L * 0.12, top + 0.55, 0, m.dark);
            kCyl(g, 0.09, 0.09, 0.012, L * 0.12, top + 0.8, 0, m.dark);
            addTurret(g, m, L * 0.34, top, 1.0);
            addTurret(g, m, -L * 0.4, top, 0.85);
            mastX = L * 0.12; mastY = top + 0.86;
        } else {
            kBox(g, L * 0.3, 0.2, W * 0.62, -L * 0.12, top + 0.12, 0, m.deck);
            kBox(g, L * 0.14, 0.14, W * 0.5, -L * 0.12, top + 0.29, 0, m.dark);
            addTurret(g, m, size === 3 ? L * 0.3 : L * 0.3, top, 1);
            if (size >= 3) {
                kCyl(g, 0.07, 0.08, 0.24, -L * 0.32, top + 0.3, 0, m.dark);
                kCyl(g, 0.014, 0.014, 0.5, -L * 0.12, top + 0.62, 0, m.dark);
                mastY = top + 0.9;
            }
        }
        if (mastY) {
            const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), m.neon);
            bulb.position.set(mastX, mastY - 0.02, 0);
            g.add(bulb);
        }
        g.userData.poleMat = m.dark;
        addFlag(g, o, -L / 2 + 0.08, top + 0.03, 0, flagKind(o));
        addNavLights(g, o, L, W, top + 0.06, mastX, mastY || 0);
    }

    function buildSub(g, L, m, o) {
        g.userData.name = 'Okręt podwodny';
        const R = 0.17;
        const body = new THREE.Mesh(new THREE.CylinderGeometry(R, R, L - 2 * R, 12), m.hull);
        body.rotation.z = Math.PI / 2;
        body.position.y = 0.03;
        g.add(body);
        [-1, 1].forEach(d => {
            const c = new THREE.Mesh(new THREE.SphereGeometry(R, 12, 8), m.hull);
            c.position.set(d * (L / 2 - R), 0.03, 0);
            g.add(c);
        });
        kBox(g, 0.3, 0.2, 0.14, -0.1, 0.22, 0, m.deck);
        kCyl(g, 0.01, 0.01, 0.26, -0.05, 0.44, 0, m.dark);
        kBox(g, L * 0.6, 0.012, 0.03, 0.05, 0.2, 0, m.neon);
        g.userData.poleMat = m.dark;
        addFlag(g, o, -L / 2 + 0.2, 0.18, 0, flagKind(o));
        addNavLights(g, o, L, 0.3, 0.2, -0.05, 0.46);
    }

    function buildPirate(g, size, m, o) {
        g.userData.name = { 4: 'Galeon', 3: 'Fregata', 2: 'Szkuner', 1: 'Łódź' }[size];
        const L = size - 0.2;
        const W = size === 1 ? 0.5 : 0.64;
        const top = 0.21;
        g.add(new THREE.Mesh(hullGeo(L, W, 0.28, Math.min(0.55, L * 0.4)), m.hull));
        kBox(g, L * 0.8, 0.04, W * 0.84, -L * 0.04, top + 0.01, 0, m.deck);
        kBox(g, L * 0.8, 0.02, 0.03, -L * 0.02, top - 0.02, W * 0.46, m.neon);
        kBox(g, L * 0.8, 0.02, 0.03, -L * 0.02, top - 0.02, -W * 0.46, m.neon);
        if (size >= 2) {
            kBox(g, L * 0.26, 0.16, W * 0.82, -L * 0.32, top + 0.1, 0, m.hull);
            kBox(g, L * 0.18, 0.1, W * 0.7, L * 0.3, top + 0.07, 0, m.hull);
            const n = size * 2;
            for (let i = 0; i < n; i++) {
                const x = -L * 0.12 + i * (L * 0.5 / n);
                kBox(g, 0.06, 0.05, 0.02, x, top - 0.06, W / 2 + 0.01, m.dark);
                kBox(g, 0.06, 0.05, 0.02, x, top - 0.06, -W / 2 - 0.01, m.dark);
            }
        }
        const nM = size === 4 ? 3 : size >= 2 ? 2 : 1;
        const xs = nM === 3 ? [L * 0.22, -L * 0.05, -L * 0.3] : nM === 2 ? [L * 0.15, -L * 0.2] : [0];
        let mainX = 0, mainTop = 0;
        xs.forEach((x, i) => {
            const h = (0.7 + size * 0.12) * (i === 0 || nM === 1 ? 1 : 0.85);
            g.userData.poleMat = m.dark;
            kCyl(g, 0.018, 0.024, h, x, top + h / 2, 0, m.dark);
            kBox(g, 0.03, h * 0.55, W * 1.1, x + 0.04, top + h * 0.5, 0, m.sail);
            kCyl(g, 0.011, 0.011, W * 1.2, x + 0.04, top + h * 0.5 + h * 0.275, 0, m.dark, 'z');
            kCyl(g, 0.05, 0.06, 0.05, x, top + h, 0, m.dark);
            if (i === 0) { mainX = x; mainTop = top + h; }
        });
        if (size >= 2) addTurret(g, m, L * 0.22, top, 0.8);
        addFlag(g, o, mainX, mainTop + 0.02, 0, flagKind(o));
        addNavLights(g, o, L, W, top + 0.05, mainX, mainTop + 0.04);
    }

    function buildSciFi(g, size, m, o) {
        g.userData.name = { 4: 'Lotniskowiec', 3: 'Krążownik', 2: 'Fregata', 1: 'Dron' }[size];
        const L = size - 0.2;
        const W = size === 1 ? 0.46 : 0.6;
        const top = 0.12;
        g.add(new THREE.Mesh(hullGeo(L, W, 0.15, Math.min(0.9, L * 0.5), 0.02), m.hull));
        kBox(g, L * 0.8, 0.03, W * 0.8, -L * 0.04, top + 0.01, 0, m.deck);
        kBox(g, L * 0.7, 0.015, 0.04, -L * 0.02, top + 0.03, 0, m.neon);
        kBox(g, L * 0.7, 0.012, 0.02, -L * 0.02, top + 0.02, W * 0.36, m.neon);
        kBox(g, L * 0.7, 0.012, 0.02, -L * 0.02, top + 0.02, -W * 0.36, m.neon);
        const dome = new THREE.Mesh(new THREE.SphereGeometry(0.13 + size * 0.025, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), m.glass);
        dome.position.set(-L * 0.12, top + 0.02, 0);
        dome.scale.set(1.3, 1, 1);
        g.add(dome);
        [-1, 1].forEach(d => {
            kCyl(g, 0.06, 0.07, 0.18, -L / 2, top - 0.02, d * W * 0.28, m.dark, 'x');
            const e = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), m.neon);
            e.position.set(-L / 2 - 0.1, top - 0.02, d * W * 0.28);
            g.add(e);
        });
        if (size >= 3) {
            [-1, 1].forEach(d => {
                kBox(g, L * 0.3, 0.06, 0.1, -L * 0.1, top - 0.02, d * (W / 2 + 0.05), m.deck);
                kBox(g, 0.05, 0.05, 0.11, L * 0.05, top - 0.02, d * (W / 2 + 0.05), m.neon);
            });
        }
        if (size === 4) kBox(g, L * 0.35, 0.012, W * 0.7, L * 0.12, top + 0.04, 0, m.neon);
        if (size >= 2) addTurret(g, m, L * 0.3, top - 0.05, 0.9, true);
        if (size === 4) addTurret(g, m, L * 0.1, top - 0.05, 0.9, true);
        g.userData.hover = 0.12;
        g.userData.poleMat = m.dark;
        addFlag(g, o, -L / 2 + 0.1, top + 0.02, 0, flagKind(o));
        addNavLights(g, o, L, W, top + 0.05, -L * 0.12, top + 0.28);
        if (!o.ghost) {
            const disc = new THREE.Mesh(fx.unit, new THREE.MeshBasicMaterial({ color: o.enemy ? colDanger : colAccent, transparent: true, opacity: 0.22, depthWrite: false }));
            disc.scale.set(L * 1.15, 1, W * 1.5);
            disc.position.y = -0.1;
            g.add(disc);
            g.userData.mats = [disc.material];
        }
    }

    function buildShip(size, m, o) {
        o = o || {};
        m = Object.assign({ sail: m.deck, glass: m.deck }, m);
        const g = new THREE.Group();
        g.userData.turrets = [];
        g.userData.flags = [];
        g.userData.lights = [];
        g.userData.hover = 0;
        g.userData.name = '';
        const sk = o.skin || 'modern';
        if (sk === 'pirate') buildPirate(g, size, m, o);
        else if (sk === 'scifi') buildSciFi(g, size, m, o);
        else buildModern(g, size, m, o, o.variant || 0);
        return g;
    }

    function findShips(d) {
        const seen = new Set();
        const out = [];
        for (let y = 0; y < N; y++) {
            for (let x = 0; x < N; x++) {
                const v = d[y][x];
                if ((v !== 1 && v !== 3) || seen.has(idx(x, y))) continue;
                const cells = [];
                const st = [[x, y]];
                while (st.length) {
                    const [cx, cy] = st.pop();
                    if (cx < 0 || cy < 0 || cx >= N || cy >= N || seen.has(idx(cx, cy))) continue;
                    const cv = d[cy][cx];
                    if (cv !== 1 && cv !== 3) continue;
                    seen.add(idx(cx, cy));
                    cells.push({ x: cx, y: cy });
                    st.push([cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]);
                }
                const minx = Math.min(...cells.map(p => p.x));
                const miny = Math.min(...cells.map(p => p.y));
                const horiz = cells.length < 2 || cells[0].y === cells[1].y;
                out.push({
                    cells, size: cells.length, minx, miny, horiz,
                    key: `${cells.length}:${minx},${miny},${horiz ? 'h' : 'v'}`,
                    allHit: cells.every(p => d[p.y][p.x] === 3)
                });
            }
        }
        return out;
    }

    function createEntry(side, c) {
        const enemy = side === 'enemy';
        const mats = makeMats(enemy, skin);
        const variant = (c.minx * 3 + c.miny * 5 + c.size) & 1;
        const body = buildShip(c.size, mats, { skin, variant, enemy });
        const root = new THREE.Group();
        root.add(body);
        const cx = c.cells.reduce((a, p) => a + p.x, 0) / c.size;
        const cy = c.cells.reduce((a, p) => a + p.y, 0) / c.size;
        root.position.set(SIDE_X[side] + cx - 4.5, 0, cy - 4.5);
        const flip = ((c.minx * 7 + c.miny * 13 + c.size) & 1) === 1;
        root.rotation.y = (c.horiz ? 0 : -Math.PI / 2) + (flip ? Math.PI : 0);
        const L = c.size - 0.2;
        const W = c.size === 1 ? 0.5 : 0.62;
        const foam = new THREE.Mesh(fx.unit, new THREE.MeshBasicMaterial({ map: fx.foamTex, transparent: true, opacity: 0.45, depthWrite: false }));
        foam.scale.set(L + 0.8, 1, W + 0.8);
        foam.position.y = 0.105;
        foam.renderOrder = 2;
        const wake = new THREE.Mesh(fx.unit, new THREE.MeshBasicMaterial({ map: fx.wakeTex, transparent: true, opacity: 0.3, depthWrite: false }));
        wake.scale.set(L * 0.9 + 0.6, 1, W * 2.1);
        wake.position.set(-L / 2 - (L * 0.9 + 0.6) / 2 + 0.1, 0.1, 0);
        wake.renderOrder = 2;
        const slick = new THREE.Mesh(fx.disc, new THREE.MeshBasicMaterial({ color: 0x03050a, transparent: true, opacity: 0, depthWrite: false }));
        slick.scale.set(L * 0.55 + 0.25, 1, W * 1.2 + 0.15);
        slick.position.y = 0.095;
        slick.renderOrder = 2;
        slick.visible = false;
        root.add(foam, wake, slick);
        scene.add(root);
        return {
            key: c.key, root, body, mats, cells: c.cells, base: root.position.clone(), foam, wake, slick,
            extra: [foam.material, wake.material, slick.material].concat(body.userData.mats || []),
            flags: body.userData.flags, lights: body.userData.lights, hover: body.userData.hover || 0, name: body.userData.name,
            sunk: false, sinkAt: Infinity, showAt: 0, dropAt: null, ph: Math.random() * 6.28, recoil: null, nextBub: 0
        };
    }

    function removeEntry(e) {
        scene.remove(e.root);
        e.root.traverse(o => { if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose(); });
        Object.values(e.mats).forEach(m => m.dispose());
        (e.extra || []).forEach(m => m.dispose());
    }

    function tintSunk(e) {
        ['hull', 'deck', 'dark', 'sail', 'glass'].forEach(k => { if (e.mats[k] && e.mats[k].emissive) e.mats[k].emissive.setHex(0x5a0d18); });
        e.mats.neon.color.setHex(0x3a0a10);
        e.lights.forEach(l => { l.visible = false; });
    }

    /* ---------- efekty ---------- */

    const cellPos = (side, x, y, h) => new THREE.Vector3(SIDE_X[side] + x - 4.5, h || 0, y - 4.5);

    function burst(pos, kind, n, speed, up, life) {
        n = Math.max(3, Math.round(n * Q.parts));
        const mat = { fire: [fx.pFire, fx.pRed], water: [fx.pWater, fx.pWater], dark: [fx.pDark, fx.pFire] }[kind];
        for (let i = 0; i < n; i++) {
            const m = new THREE.Mesh(fx.part, mat[i % 2]);
            m.position.copy(pos);
            const a = Math.random() * Math.PI * 2;
            const s = speed * (0.3 + Math.random() * 0.7);
            const l = life * (0.6 + Math.random() * 0.5);
            particles.push({ m, v: new THREE.Vector3(Math.cos(a) * s, up * (0.5 + Math.random()), Math.sin(a) * s), life: l, max: l });
            scene.add(m);
        }
    }

    function ripple(pos, color, maxScale, dur) {
        const m = new THREE.Mesh(fx.wave, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide }));
        m.position.set(pos.x, 0.12, pos.z);
        m.renderOrder = 6;
        scene.add(m);
        waves.push({ m, t0: now(), dur, max: maxScale });
    }

    function boom(pos, big) {
        burst(pos, 'fire', big ? 34 : 16, big ? 3.2 : 2.2, big ? 4.2 : 3, big ? 1.0 : 0.7);
        if (big) burst(pos, 'dark', 12, 1.6, 2.5, 1.2);
        ripple(pos, 0xffa040, big ? 4 : 2.2, big ? 0.9 : 0.6);
        shake = Math.max(shake, big ? 0.5 : 0.18);
    }

    function addFire(b, x, y, h) {
        const i = idx(x, y);
        if (b.fires.has(i)) return;
        const g = new THREE.Group();
        const a = new THREE.Mesh(fx.coneA, fx.fireA);
        a.position.y = 0.25;
        const c = new THREE.Mesh(fx.coneB, fx.fireB);
        c.position.y = 0.17;
        g.add(a, c);
        g.position.copy(cellPos(b.side, x, y, h));
        g.userData = { a, c, ph: Math.random() * 6.28 };
        scene.add(g);
        b.fires.set(i, g);
    }

    function addFrag(b, x, y) {
        const i = idx(x, y);
        if (b.frags.has(i)) return;
        const m = new THREE.Mesh(fx.frag, fx.fragMat);
        m.position.copy(cellPos(b.side, x, y, 0.04));
        m.rotation.y = (x * 31 + y * 17) % 6 * 0.2 - 0.5;
        scene.add(m);
        b.frags.set(i, m);
    }

    function addMark(b, x, y, soft) {
        const i = idx(x, y);
        if (b.marks.has(i)) return;
        const m = new THREE.Mesh(fx.ring, new THREE.MeshBasicMaterial({ color: 0x9fd4ff, transparent: true, opacity: soft ? 0.35 : 0.8, depthWrite: false, side: THREE.DoubleSide }));
        m.position.copy(cellPos(b.side, x, y, 0.12));
        m.renderOrder = 4;
        scene.add(m);
        b.marks.set(i, m);
    }

    function dropMap(map, i) {
        const o = map.get(i);
        if (!o) return;
        scene.remove(o);
        if (o.material && o.material.dispose && map.dispose) o.material.dispose();
        map.delete(i);
    }

    function sparkBurst(pos, mat, n, speed) {
        n = Math.max(6, Math.round(n * Q.parts));
        for (let i = 0; i < n; i++) {
            const m = new THREE.Mesh(fx.part, mat);
            m.position.copy(pos);
            const u = Math.random() * 2 - 1;
            const a = Math.random() * Math.PI * 2;
            const r = Math.sqrt(1 - u * u);
            const sp = speed * (0.7 + Math.random() * 0.3);
            const l = 1.0 + Math.random() * 0.6;
            particles.push({ m, v: new THREE.Vector3(r * Math.cos(a) * sp, u * sp, r * Math.sin(a) * sp), life: l, max: l, g: 2.4, sz: 1.7 });
            scene.add(m);
        }
    }

    function puff(pos, n) {
        for (let i = 0; i < n; i++) {
            const m = new THREE.Mesh(fx.smokeGeo, fx.smokeMats[0]);
            m.position.set(pos.x + (Math.random() - 0.5) * 0.15, pos.y, pos.z + (Math.random() - 0.5) * 0.15);
            scene.add(m);
            smoke.push({ m, life: 1.2, max: 1.2, s0: 0.35, grow: 1.3, rise: 0.35 });
        }
    }

    function muzzleFlash(pos) {
        const m = new THREE.Mesh(fx.flashGeo, fx.flashMat);
        m.position.copy(pos);
        scene.add(m);
        flashes.push({ m, t0: now(), dur: 0.16 });
        burst(pos, 'fire', 7, 1.4, 1.2, 0.35);
        if (Q.smoke) puff(pos, 2);
        shake = Math.max(shake, 0.06);
    }

    function aimShot(s) {
        if (s.shooter === 'player') {
            const alive = [];
            B.player.ships.forEach(e => { if (!e.sunk && e.root.visible) alive.push(e); });
            if (alive.length) {
                const e = alive[(Math.random() * alive.length) | 0];
                const dx = s.end.x - e.base.x;
                const dz = s.end.z - e.base.z;
                const tur = e.body.userData.turrets || [];
                const tgt = Math.atan2(-dz, dx) - e.root.rotation.y;
                tur.forEach(tg => { tg.userData.tgt = tgt; });
                s.ship = e;
                s.turret = tur.length ? tur[(Math.random() * tur.length) | 0] : null;
                s.dir = new THREE.Vector3(dx, 0, dz).normalize();
            }
        }
        cineFocus(s.end.x, s.end.z, 0.8, Math.max(0, s.t0 - now()) + s.flight + 1.0, s.end.x > 0 ? -0.2 : 0.2, s.replay);
    }

    function fireShot(s, t) {
        let start;
        if (s.ship) {
            start = new THREE.Vector3();
            if (s.turret) s.turret.getWorldPosition(start); else s.ship.root.getWorldPosition(start);
            start.addScaledVector(s.dir, s.turret ? 0.55 : 0.3);
            start.y += 0.14;
            s.ship.recoil = { t0: t, dx: s.dir.x, dz: s.dir.z };
        } else {
            start = new THREE.Vector3(SIDE_X.enemy + (Math.random() - 0.5) * 6, 0.9, -8.5);
        }
        s.start = start;
        s.apex = 2.2 + start.distanceTo(s.end) * 0.12;
        muzzleFlash(start);
        Snd.cannon(start.x);
    }

    /* ---------- stan: strona gracza / wroga ---------- */

    function newSide(side) {
        const shown = [];
        for (let y = 0; y < N; y++) shown.push(new Array(N).fill(-1));
        const ring = new THREE.Mesh(fx.last, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide }));
        ring.visible = false;
        ring.renderOrder = 6;
        scene.add(ring);
        return { side, ring, shown, ships: new Map(), fires: new Map(), frags: new Map(), marks: new Map(), sunkKeys: new Set(), sunkCells: new Set(), landAt: 0, gen: 0, fresh: true };
    }

    function clearSide(b) {
        b.ships.forEach(removeEntry);
        b.ships.clear();
        [b.fires, b.frags].forEach(m => { m.forEach(o => scene.remove(o)); m.clear(); });
        b.marks.forEach(o => { scene.remove(o); o.material.dispose(); });
        b.marks.clear();
        b.sunkKeys.clear();
        b.sunkCells = new Set();
        b.landAt = 0;
        b.ring.visible = false;
        b.gen++;
        b.fresh = true;
        for (let y = 0; y < N; y++) b.shown[y].fill(-1);
    }

    function refreshSide(side) {
        const gs = G();
        if (!gs) return;
        const b = B[side];
        const data = side === 'player' ? gs.playerShips : gs.computerShips;
        if (!data) return;
        const t = now();

        // Reset gry (cofnięcie pól 2/3) = wyczyść scenę tej strony
        let reset = false;
        for (let y = 0; y < N && !reset; y++) {
            for (let x = 0; x < N; x++) {
                if (b.shown[y][x] >= 2 && data[y][x] < b.shown[y][x]) { reset = true; break; }
            }
        }
        if (reset) clearSide(b);
        const first = b.fresh;
        const revealAll = side === 'player' || gs.over;
        const gen = b.gen;

        const comps = findShips(data);
        const sunkCells = new Set();
        const newlySunk = [];
        comps.forEach(c => {
            if (!c.allHit) return;
            c.cells.forEach(p => sunkCells.add(idx(p.x, p.y)));
            if (!b.sunkKeys.has(c.key)) { b.sunkKeys.add(c.key); newlySunk.push(c); }
        });
        const newlySunkIdx = new Set();
        newlySunk.forEach(c => c.cells.forEach(p => newlySunkIdx.add(idx(p.x, p.y))));
        b.sunkCells = sunkCells;
        b.revealAll = revealAll;

        // Nowe strzały
        const loud = [];
        const soft = [];
        for (let y = 0; y < N; y++) {
            for (let x = 0; x < N; x++) {
                const cur = data[y][x];
                const prev = b.shown[y][x];
                const kind = cur === 2 && prev !== 2 ? 'miss' : cur === 3 && prev !== 3 ? 'hit' : null;
                if (!kind) continue;
                if (first) {
                    if (kind === 'miss') addMark(b, x, y, false);
                    else if (!sunkCells.has(idx(x, y))) {
                        addFire(b, x, y, side === 'player' ? 0.3 : 0.15);
                        if (side === 'enemy' && !revealAll) addFrag(b, x, y);
                    }
                    continue;
                }
                const near = kind === 'miss' && newlySunk.some(c => c.cells.some(p => Math.abs(p.x - x) <= 1 && Math.abs(p.y - y) <= 1));
                (near ? soft : loud).push({ x, y, kind });
            }
        }
        loud.forEach((ev, i) => shoot(b, ev, i * 0.2, gen));
        if (loud.length) {
            const lv = loud[loud.length - 1];
            lastShot = { side, x: lv.x, y: lv.y, kind: lv.kind, gen, sunkKey: newlySunk.length ? newlySunk[newlySunk.length - 1].key : null };
        }
        soft.forEach(ev => {
            later(Math.max(0, b.landAt - t) + 0.25, () => { if (b.gen === gen) addMark(b, ev.x, ev.y, true); });
        });

        // Modele statków
        const wanted = new Map();
        comps.forEach(c => { if (revealAll || c.allHit) wanted.set(c.key, c); });
        b.ships.forEach((e, k) => { if (!wanted.has(k)) { removeEntry(e); b.ships.delete(k); } });
        const gameRunning = gs.active || gs.over;
        wanted.forEach((c, k) => {
            let e = b.ships.get(k);
            if (!e) {
                e = createEntry(side, c);
                b.ships.set(k, e);
                if (!first && side === 'player' && !gameRunning) e.dropAt = t;
            }
            if (c.allHit && !e.sunk) {
                e.sunk = true;
                tintSunk(e);
                if (first) {
                    e.sinkAt = t - 10;
                } else {
                    const d = Math.max(0, b.landAt - t) + 0.15;
                    e.sinkAt = t + d;
                    e.showAt = t + d;
                    const mid = e.root.position.clone();
                    later(d, () => { if (b.gen === gen) { boom(mid, true); sinkSfx(side, mid.x); cineFocus(mid.x, mid.z, 0.55, 2.6, 0.5); } });
                }
            }
        });

        // Ogień i odłamki, które nie powinny już istnieć
        b.fires.forEach((o, i) => {
            const x = i % N, y = (i / N) | 0;
            if (data[y][x] !== 3) { dropMap(b.fires, i); return; }
            if (sunkCells.has(i) && !newlySunkIdx.has(i)) dropMap(b.fires, i);
        });
        b.frags.forEach((o, i) => {
            const x = i % N, y = (i / N) | 0;
            if (data[y][x] !== 3 || revealAll || (sunkCells.has(i) && !newlySunkIdx.has(i))) dropMap(b.frags, i);
        });
        if (newlySunk.length && !first) {
            const d = Math.max(0, b.landAt - t) + 0.15;
            later(d, () => {
                if (b.gen !== gen) return;
                newlySunkIdx.forEach(i => { dropMap(b.fires, i); dropMap(b.frags, i); });
            });
        }

        for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) b.shown[y][x] = data[y][x];
        b.fresh = false;
    }

    function shoot(b, ev, delay, gen, opt) {
        const shooter = b.side === 'enemy' ? 'player' : 'enemy';
        const end = cellPos(b.side, ev.x, ev.y, 0.15);
        const aimAt = now() + delay;
        const t0 = aimAt + (shooter === 'player' ? 0.28 : 0.12);
        const flight = (opt && opt.flight) || FLIGHT;
        b.landAt = Math.max(b.landAt, t0 + flight);
        const m = new THREE.Mesh(fx.ball, fx.ballMat);
        m.visible = false;
        scene.add(m);
        shots.push({ m, start: null, end, t0, aimAt, apex: 0, b, ev, gen, shooter, flight, replay: !!(opt && opt.replay), aimed: false, fired: false, ship: null, turret: null, dir: null });
    }

    function land(s) {
        const { b, ev, gen } = s;
        if (b.gen !== gen) return;
        const pos = cellPos(b.side, ev.x, ev.y, 0.12);
        const i = idx(ev.x, ev.y);
        b.ring.position.copy(cellPos(b.side, ev.x, ev.y, 0.13));
        b.ring.material.color.setHex(ev.kind === 'miss' ? 0xbfe3ff : 0xffa040);
        b.ring.visible = true;
        if (ev.kind === 'miss') {
            burst(pos, 'water', 12, 1.1, 3.2, 0.8);
            ripple(pos, 0xbfe3ff, 1.8, 0.7);
            addMark(b, ev.x, ev.y, false);
        } else {
            boom(pos, false);
            if (!b.sunkCells.has(i)) {
                addFire(b, ev.x, ev.y, b.side === 'player' ? 0.3 : 0.15);
                if (b.side === 'enemy' && !b.revealAll) addFrag(b, ev.x, ev.y);
            }
        }
    }

    // Dodatkowy dźwięk przy zatopieniu (dźwięki trafień/wybuchów gra oryginalnie Twoja gra)
    function sinkSfx(side, x) {
        Snd.sinking(x);
        if (side === 'player') Snd.siren(x); else Snd.horn(x);
    }

    function refresh() {
        const gs = G();
        if (!gs || !sceneReady) return;
        refreshSide('player');
        refreshSide('enemy');

        const key = gs.over ? 'over' : !gs.active ? 'setup' : gs.playerTurn ? 'p' : 'b';
        if (key !== lastTurnKey) {
            const prevKey = lastTurnKey;
            lastTurnKey = key;
            if (autoCam) applyAutoView();
            if (key === 'over' && prevKey !== '') endShow(gs.computerShips.every(r => r.every(v => v !== 1)));
        }
    }

    /* ---------- kamera filmowa, jakość, pokaz końcowy ---------- */

    function paintCine() {
        if (!cineBtn) return;
        cineBtn.classList.toggle('on', cineOn);
        cineBtn.setAttribute('aria-pressed', cineOn ? 'true' : 'false');
    }

    function cineFocus(x, z, scale, dur, thOff, force) {
        if ((!cineOn && !force) || !active || camLock || bridgeOn) return;
        if (!cine.active) cine.restore = { theta: goal.theta, phi: goal.phi, r: goal.r, tx: goal.tx, tz: goal.tz, view: viewName };
        const r0 = cine.restore;
        cine.active = true;
        cine.until = now() + dur;
        goal.tx = x * 0.85;
        goal.tz = z * 0.6;
        goal.r = clamp(r0.r * scale, 8, 60);
        goal.phi = Math.max(0.55, r0.phi - 0.12);
        goal.theta = r0.theta + (thOff || 0);
        viewName = null;
    }

    function toast(msg) {
        if (!toastEl) return;
        toastEl.textContent = msg;
        toastEl.classList.add('show');
        clearTimeout(toast.t);
        toast.t = setTimeout(() => toastEl.classList.remove('show'), 3200);
    }

    function paintQual() {
        if (!qualSel) return;
        qualSel.value = qualMode;
        qualSel.options[0].textContent = qualMode === 'auto' && qual === 'low' ? 'Auto (niska)' : 'Auto';
    }

    function applyQuality() {
        const low = qual === 'low';
        Q = low
            ? { pr: 1, parts: 0.5, smoke: false, foam: false, beam: false, rainK: 0.4, wx: 30, wz: 19 }
            : { pr: Math.min(window.devicePixelRatio || 1, coarse ? 1.5 : 2), parts: 1, smoke: true, foam: true, beam: true, rainK: 1, wx: 60, wz: 38 };
        renderer.setPixelRatio(Q.pr);
        buildWater(Q.wx, Q.wz);
        resize();
        paintQual();
    }

    function setQualityMode(v) {
        qualMode = v;
        save(QUAL_KEY, qualMode);
        qual = qualMode === 'auto' ? (load(QUAL_KEY + ':auto', '') === 'low' ? 'low' : 'high') : qualMode;
        fps.t0 = now() + 1.5;
        fps.n = 0;
        fps.low = 0;
        applyQuality();
        toast('Jakość 3D: ' + { auto: 'Auto', high: 'Wysoka', low: 'Niska' }[qualMode]);
    }

    function launchRocket() {
        if (!active) return;
        const x = (Math.random() - 0.5) * 30;
        const z = -4 - Math.random() * 12;
        const m = new THREE.Mesh(fx.part, fx.sparkMats[5]);
        m.position.set(x, 0.3, z);
        scene.add(m);
        rockets.push({ m, t0: now(), dur: 0.9 + Math.random() * 0.3, x, z, h: 7 + Math.random() * 5, mat: fx.sparkMats[(Math.random() * 5) | 0] });
    }

    function endShow(win) {
        cine.active = false;
        if (win) {
            later(1.6, () => { if (active && !camLock && !bridgeOn) setView('pano'); });
            for (let i = 0; i < 18; i++) later(1.4 + i * 0.5 + Math.random() * 0.2, launchRocket);
        } else {
            shake = Math.max(shake, 0.5);
        }
    }

    /* ---------- blokada kamery, mostek, powtórka, zrzut ekranu ---------- */

    function paintLock() {
        if (lockBtn) {
            lockBtn.textContent = camLock ? '🔒 Całość' : 'Całość';
            lockBtn.classList.toggle('on', camLock);
            lockBtn.setAttribute('aria-pressed', camLock ? 'true' : 'false');
        }
        if (bridgeBtn) bridgeBtn.classList.toggle('on', bridgeOn);
    }

    // Wybór widoku ręcznie zwalnia blokadę i wychodzi z mostka
    function userView(name) {
        camLock = false;
        if (bridgeOn) leaveBridge(false);
        setView(name);
        paintLock();
    }

    function toggleLock() {
        if (camLock) {
            camLock = false;
            toast('Kamera odblokowana');
        } else {
            if (bridgeOn) leaveBridge(false);
            camLock = true;
            setView('all');
            toast('Kamera zablokowana. Kliknij „Całość”, aby odblokować.');
        }
        paintLock();
    }

    function leaveBridge(restore) {
        bridgeOn = false;
        if (restore) setView('all');
        paintLock();
    }

    function toggleBridge() {
        if (bridgeOn) { leaveBridge(true); return; }
        let best = null;
        B.player.ships.forEach(e => { if (!e.sunk && (!best || e.cells.length > best.cells.length)) best = e; });
        if (!best) { toast('Nie masz żywych okrętów.'); return; }
        camLock = false;
        bridge = best;
        bridgeOn = true;
        bridgeYaw = 0;
        bridgePitch = 0;
        viewName = null;
        cine.active = false;
        paintLock();
        toast('Widok z mostka: ' + (best.name || 'okręt') + '. Przeciągnij, aby się rozejrzeć.');
    }

    function replayLast() {
        if (!active) return;
        if (!lastShot) { toast('Nie było jeszcze strzału do powtórki.'); return; }
        const ls = lastShot;
        const b = B[ls.side];
        const fl = FLIGHT * 1.8;
        shoot(b, { x: ls.x, y: ls.y, kind: ls.kind }, 0, b.gen, { replay: true, flight: fl });
        const e = ls.sunkKey ? b.ships.get(ls.sunkKey) : null;
        if (e) {
            const d = 0.28 + fl + 0.2;
            e.sinkAt = now() + d;
            e.nextBub = 0;
            const mid = e.root.position.clone();
            later(d, () => { boom(mid, true); sinkSfx(ls.side, mid.x); });
        }
        toast('Powtórka');
    }

    function snap() {
        if (!active) return;
        renderer.render(scene, camera);
        const d = new Date();
        const p2 = n => String(n).padStart(2, '0');
        const name = `statki-3d-${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}.png`;
        const a = document.createElement('a');
        a.href = canvas.toDataURL('image/png');
        a.download = name;
        document.body.appendChild(a);
        a.click();
        a.remove();
        toast('Zapisano zrzut ekranu: ' + name);
    }

    /* ---------- pora dnia, pogoda, otoczenie ---------- */

    function loadPrefs() {
        cineOn = load(CINE_KEY, '1') === '1';
        qualMode = load(QUAL_KEY, 'auto');
        if (['auto', 'high', 'low'].indexOf(qualMode) < 0) qualMode = 'auto';
        qual = qualMode === 'auto' ? (load(QUAL_KEY + ':auto', '') === 'low' ? 'low' : 'high') : qualMode;
        todMode = load(TOD_KEY, 'night');
        if (!TODS[todMode] && todMode !== 'auto') todMode = 'night';
        wxMode = load(WX_KEY, 'clear');
        if (!WX[wxMode]) wxMode = 'clear';
        skin = load(SKIN_KEY, 'modern');
        if (['modern', 'pirate', 'scifi'].indexOf(skin) < 0) skin = 'modern';
        soundOn = load(SND_KEY, '1') === '1';
    }

    function resolveTod() {
        if (todMode !== 'auto') return todMode;
        const h = new Date().getHours();
        return h >= 5 && h < 7 ? 'dawn' : h >= 7 && h < 18 ? 'day' : h >= 18 && h < 20 ? 'dusk' : 'night';
    }

    function newEnv() {
        const C = () => new THREE.Color();
        return {
            hor: C(), zen: C(), fog: C(), hemiS: C(), hemiG: C(), dirC: C(), water: C(), spec: C(), cel: C(), glowC: C(),
            hemiI: 0, dirI: 0, stars: 0, celK: 1, celVis: 1, lights: 0, beam: 0, fogN: 38, fogF: 90, rain: 0, amp: 1, bolt: false,
            dirPos: new THREE.Vector3(), celPos: new THREE.Vector3()
        };
    }

    const ENV_COLORS = ['hor', 'zen', 'fog', 'hemiS', 'hemiG', 'dirC', 'water', 'spec', 'cel', 'glowC'];
    const ENV_NUMS = ['hemiI', 'dirI', 'stars', 'celK', 'celVis', 'lights', 'beam', 'fogN', 'fogF', 'rain', 'amp'];

    function computeEnvTarget() {
        const tod = resolveTod();
        lastTod = tod;
        const T = TODS[tod], W = WX[wxMode], e = envT;
        const gray = new THREE.Color();
        const tint = (dst, hex) => {
            dst.setHex(hex);
            const l = dst.r * 0.3 + dst.g * 0.59 + dst.b * 0.11;
            dst.lerp(gray.setRGB(l, l, l), W.desat);
            dst.multiplyScalar(W.dark);
        };
        tint(e.hor, T.hor); tint(e.zen, T.zen); tint(e.fog, T.fog); tint(e.hemiS, T.hemiS); tint(e.hemiG, T.hemiG);
        tint(e.dirC, T.dirC); tint(e.water, T.water); tint(e.spec, T.spec);
        e.cel.setHex(T.cel);
        e.glowC.setHex(T.glowC);
        e.hemiI = T.hemiI * (0.55 + 0.45 * W.dark);
        e.dirI = T.dirI * W.dirK;
        e.stars = T.stars * W.stars;
        e.celK = T.celK;
        e.celVis = W.cel;
        e.lights = Math.max(T.lights, W.rain ? 0.7 : 0);
        e.beam = Math.max(T.beam, W.rain ? 0.7 : 0, W.mist ? 0.6 : 0);
        e.fogN = W.fogN; e.fogF = W.fogF; e.rain = W.rain; e.amp = W.amp; e.bolt = W.bolt;
        e.dirPos.set(T.dirPos[0], T.dirPos[1], T.dirPos[2]);
        e.celPos.set(T.celPos[0], T.celPos[1], T.celPos[2]);
    }

    function initEnv() {
        env = newEnv();
        envT = newEnv();
        computeEnvTarget();
        ENV_COLORS.forEach(n => env[n].copy(envT[n]));
        ENV_NUMS.forEach(n => { env[n] = envT[n]; });
        env.bolt = envT.bolt;
        env.dirPos.copy(envT.dirPos);
        env.celPos.copy(envT.celPos);
        applyEnv(true);
    }

    function applyEnv(recolorSky) {
        scene.fog.color.copy(env.fog);
        scene.fog.near = env.fogN;
        scene.fog.far = env.fogF;
        scene.background.copy(env.fog);
        hemi.color.copy(env.hemiS);
        hemi.groundColor.copy(env.hemiG);
        hemi.intensity = env.hemiI + flashI * 1.6;
        sunL.color.copy(env.dirC);
        sunL.intensity = env.dirI + flashI * 0.8;
        sunL.position.copy(env.dirPos);
        waterMat.color.copy(env.water);
        waterMat.specular.copy(env.spec);
        celestial.material.color.copy(env.cel);
        celestial.position.copy(env.celPos);
        celestial.scale.setScalar(Math.max(0.001, env.celK * env.celVis));
        celestial.visible = env.celVis > 0.03;
        celGlow.material.color.copy(env.glowC);
        celGlow.material.opacity = clamp(env.celVis, 0, 1);
        celGlow.position.copy(env.celPos);
        celGlow.scale.setScalar(36 * Math.max(0.6, env.celK));
        celGlow.visible = celestial.visible;
        starsPts.material.opacity = clamp(env.stars, 0, 1);
        starsPts.visible = env.stars > 0.02;
        waveAmp = env.amp;
        waterOff = -(env.amp - 1) * 0.07;
        water.position.y = waterOff;
        if (recolorSky) {
            const tmp = new THREE.Color();
            const pos = skyMesh.geometry.attributes.position;
            const col = skyMesh.geometry.attributes.color;
            for (let i = 0; i < pos.count; i++) {
                tmp.copy(env.hor).lerp(env.zen, Math.pow(clamp(pos.getY(i) / 150, 0, 1), 0.45));
                col.setXYZ(i, tmp.r, tmp.g, tmp.b);
            }
            col.needsUpdate = true;
        }
    }

    function updateEnv(dt, t) {
        if (todMode === 'auto' && t - lastTodCheck > 30) {
            lastTodCheck = t;
            if (resolveTod() !== lastTod) computeEnvTarget();
        }
        const k = 1 - Math.exp(-dt * 1.6);
        let moving = false;
        ENV_COLORS.forEach(n => {
            const a = env[n], b = envT[n];
            if (Math.abs(a.r - b.r) + Math.abs(a.g - b.g) + Math.abs(a.b - b.b) > 0.002) moving = true;
            a.lerp(b, k);
        });
        ENV_NUMS.forEach(n => {
            if (Math.abs(env[n] - envT[n]) > 0.002) moving = true;
            env[n] += (envT[n] - env[n]) * k;
        });
        env.bolt = envT.bolt;
        env.dirPos.lerp(envT.dirPos, k);
        env.celPos.lerp(envT.celPos, k);
        if (moving || envMoving || flashI > 0.01) applyEnv(moving || envMoving);
        envMoving = moving;
    }

    function setTod(v) {
        todMode = v;
        save(TOD_KEY, v);
        computeEnvTarget();
        toast('Pora dnia: ' + { night: 'noc', dawn: 'świt', day: 'dzień', dusk: 'zachód', auto: 'auto (zegar)' }[v]);
    }

    function setWeather(v) {
        wxMode = v;
        save(WX_KEY, v);
        computeEnvTarget();
        nextBolt = now() + 2;
        toast('Pogoda: ' + { clear: 'pogodnie', mist: 'mgła', rain: 'deszcz', storm: 'burza' }[v]);
    }

    function setSkin(v) {
        skin = v;
        save(SKIN_KEY, v);
        disposeGhost();
        [B.player, B.enemy].forEach(clearSide);
        dirty = true;
        kick();
        toast('Flota: ' + { modern: 'nowoczesna', pirate: 'piraci', scifi: 'sci-fi' }[v]);
    }

    function resetDrop(pos, vel, i, anywhere) {
        const o = i * 6;
        const x = (Math.random() - 0.5) * 60;
        const z = -26 + Math.random() * 48;
        const y = anywhere ? Math.random() * 26 : 26 + Math.random() * 3;
        vel[i] = 22 + Math.random() * 8;
        pos[o] = x; pos[o + 1] = y; pos[o + 2] = z;
        pos[o + 3] = x; pos[o + 4] = y + 0.8; pos[o + 5] = z;
    }

    function buildWeather() {
        const n = 900;
        const pos = new Float32Array(n * 6);
        const vel = new Float32Array(n);
        for (let i = 0; i < n; i++) resetDrop(pos, vel, i, true);
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        g.setDrawRange(0, 0);
        const lines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xb4cdea, transparent: true, opacity: 0.3, depthWrite: false, fog: false }));
        lines.frustumCulled = false;
        lines.visible = false;
        lines.renderOrder = 8;
        scene.add(lines);
        rainObj = { lines, pos, vel, n };

        const bg = new THREE.BufferGeometry();
        bg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(80 * 6), 3));
        bg.setDrawRange(0, 0);
        const bolt = new THREE.LineSegments(bg, new THREE.LineBasicMaterial({ color: 0xeaf2ff, transparent: true, opacity: 1, fog: false, depthWrite: false }));
        bolt.frustumCulled = false;
        bolt.visible = false;
        bolt.renderOrder = 9;
        scene.add(bolt);
        boltObj = { bolt };
    }

    function updateRain(dt) {
        const o = rainObj;
        const act = Math.floor(o.n * clamp(env.rain / 1.5, 0, 1) * Q.rainK);
        o.lines.visible = act > 0;
        if (!act) return;
        o.lines.geometry.setDrawRange(0, act * 2);
        o.lines.material.opacity = 0.2 + 0.12 * clamp(env.rain, 0, 1.5);
        const wind = 3.5 * env.amp;
        const pos = o.pos;
        for (let i = 0; i < act; i++) {
            const q = i * 6;
            const sp = o.vel[i];
            pos[q + 1] -= sp * dt;
            pos[q] += wind * dt;
            if (pos[q + 1] < 0) { resetDrop(pos, o.vel, i, false); continue; }
            pos[q + 3] = pos[q] - wind * 0.035;
            pos[q + 4] = pos[q + 1] + sp * 0.035;
            pos[q + 5] = pos[q + 2];
        }
        o.lines.geometry.attributes.position.needsUpdate = true;
    }

    function makeBolt() {
        const arr = boltObj.bolt.geometry.attributes.position.array;
        let n = 0;
        const put = (a, b) => {
            if (n >= 78) return;
            arr[n * 6] = a[0]; arr[n * 6 + 1] = a[1]; arr[n * 6 + 2] = a[2];
            arr[n * 6 + 3] = b[0]; arr[n * 6 + 4] = b[1]; arr[n * 6 + 5] = b[2];
            n++;
        };
        let x = (Math.random() - 0.5) * 50;
        let z = -26 + Math.random() * 16;
        const bx = x;
        let y = 42;
        const segs = 14;
        const pts = [[x, y, z]];
        for (let i = 0; i < segs; i++) {
            x += (Math.random() - 0.5) * 3.2;
            z += (Math.random() - 0.5) * 1.2;
            y -= 42 / segs;
            pts.push([x, Math.max(y, 0.1), z]);
        }
        for (let i = 0; i < segs; i++) put(pts[i], pts[i + 1]);
        const m = 4 + ((Math.random() * 5) | 0);
        let bp = pts[m];
        const dir = Math.random() < 0.5 ? -1 : 1;
        for (let i = 0; i < 5; i++) {
            const nx = [bp[0] + dir * (0.8 + Math.random() * 1.6), bp[1] - 2.2, bp[2] + (Math.random() - 0.5)];
            put(bp, nx);
            bp = nx;
        }
        boltObj.bolt.geometry.setDrawRange(0, n * 2);
        boltObj.bolt.geometry.attributes.position.needsUpdate = true;
        return bx;
    }

    function updateLightning(t, dt) {
        if (env.bolt && t > nextBolt) {
            nextBolt = t + 3 + Math.random() * 6;
            const bx = makeBolt();
            flashI = 1;
            boltUntil = t + 0.22;
            later(0.12, () => { flashI = Math.max(flashI, 0.8); });
            later(0.5 + Math.random() * 2.2, () => Snd.thunder(bx));
        }
        boltObj.bolt.visible = t < boltUntil;
        if (boltObj.bolt.visible) boltObj.bolt.material.opacity = 0.6 + Math.random() * 0.4;
        if (flashI > 0.005) {
            flashI *= Math.exp(-dt * 7);
            flashEl.style.opacity = (flashI * 0.3).toFixed(3);
        } else if (flashI !== 0) {
            flashI = 0;
            flashEl.style.opacity = '0';
            applyEnv(false);
        }
    }

    /* ---------- panel ustawień ---------- */

    function buildPanel() {
        panelEl = document.createElement('div');
        panelEl.className = 'bs3d-panel';
        panelEl.hidden = true;
        const row = (label, el) => {
            const l = document.createElement('label');
            l.className = 'bs3d-row';
            const sp = document.createElement('span');
            sp.textContent = label;
            l.append(sp, el);
            panelEl.appendChild(l);
            return el;
        };
        const sel = (opts, val, fn) => {
            const e = document.createElement('select');
            e.className = 'bs3d-sel';
            opts.forEach(o => {
                const op = document.createElement('option');
                op.value = o[0];
                op.textContent = o[1];
                e.appendChild(op);
            });
            e.value = val;
            e.addEventListener('change', () => fn(e.value));
            return e;
        };
        todSel = row('Pora dnia', sel([['night', 'Noc'], ['dawn', 'Świt'], ['day', 'Dzień'], ['dusk', 'Zachód'], ['auto', 'Auto (zegar)']], todMode, setTod));
        wxSel = row('Pogoda', sel([['clear', 'Pogodnie'], ['mist', 'Mgła'], ['rain', 'Deszcz'], ['storm', 'Burza']], wxMode, setWeather));
        skinSel = row('Flota', sel([['modern', 'Nowoczesna'], ['pirate', 'Piraci'], ['scifi', 'Sci-fi']], skin, setSkin));
        qualSel = row('Jakość', sel([['auto', 'Auto'], ['high', 'Wysoka'], ['low', 'Niska']], qualMode, setQualityMode));
        soundChk = document.createElement('input');
        soundChk.type = 'checkbox';
        soundChk.checked = soundOn;
        soundChk.addEventListener('change', () => {
            soundOn = soundChk.checked;
            save(SND_KEY, soundOn ? '1' : '0');
            Snd.unlock();
            Snd.sync(soundOn && active);
            toast(soundOn ? 'Dźwięki 3D włączone' : 'Dźwięki 3D wyłączone');
        });
        row('Dźwięki 3D', soundChk);
        wrap.appendChild(panelEl);
    }

    /* ---------- kamera ---------- */

    function fitR(width, height) {
        const t = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
        return clamp(Math.max(width / (2 * t * Math.min(camera.aspect, 3)), height / (2 * t)) * 1.02, 9, 60);
    }

    function setView(name) {
        viewName = name;
        goal.theta = 0;
        goal.phi = name === 'pano' ? 1.3 : name === 'all' ? 0.85 : 0.8;
        goal.tx = name === 'player' ? -OFF : name === 'enemy' ? OFF : 0;
        goal.tz = name === 'pano' ? -12 : 0;
        cine.active = false;
        goal.r = name === 'pano' ? fitR(camera.aspect < 1 ? 20 : 44, 10) : name === 'all' ? fitR(33, 13) : fitR(13, 11);
    }

    function applyAutoView() {
        if (camLock || bridgeOn) return;
        const gs = G();
        if (!gs) return;
        if (gs.over) setView('all');
        else if (!gs.active) setView('player');
        else setView(gs.playerTurn ? 'enemy' : 'player');
    }

    function zoom(f) {
        if (bridgeOn) {
            camera.fov = clamp(camera.fov * f, 25, 70);
            camera.updateProjectionMatrix();
            return;
        }
        viewName = null;
        cine.active = false;
        goal.r = clamp(goal.r * f, 7, 60);
    }

    function paintAuto() {
        autoBtn.classList.toggle('on', !!autoCam);
        autoBtn.setAttribute('aria-pressed', autoCam ? 'true' : 'false');
    }

    const camP = { v: null, l: null };

    function updateCamera(dt) {
        if (!camP.v) { camP.v = new THREE.Vector3(); camP.l = new THREE.Vector3(); }
        const k = 1 - Math.exp(-dt * 6);
        let dth = goal.theta - cam.theta;
        dth = ((dth + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
        cam.theta += dth * k;
        cam.phi += (goal.phi - cam.phi) * k;
        cam.r += (goal.r - cam.r) * k;
        cam.tx += (goal.tx - cam.tx) * k;
        cam.tz += (goal.tz - cam.tz) * k;
        const sp = Math.sin(cam.phi);
        const pos = camP.v.set(cam.tx + cam.r * sp * Math.sin(cam.theta), cam.r * Math.cos(cam.phi), cam.tz + cam.r * sp * Math.cos(cam.theta));
        const look = camP.l.set(cam.tx, 0, cam.tz);

        // Widok z mostka: płynne przejście z kamery orbitalnej do oczu kapitana
        bridgeK += ((bridgeOn ? 1 : 0) - bridgeK) * (1 - Math.exp(-dt * 3.5));
        if (bridge && (bridgeOn || bridgeK > 0.01)) {
            if (bridgeOn && (!B.player.ships.has(bridge.key) || bridge.sunk)) {
                leaveBridge(true);
                toast('Ten okręt zatonął - wracam do widoku z góry.');
            } else {
                const rp = bridge.root.position;
                const ex = rp.x, ey = 2.4 + bridge.body.position.y * 0.5, ez = rp.z;
                const dx = SIDE_X.enemy - ex, dz = -ez;
                const yaw = Math.atan2(dx, dz) + bridgeYaw;
                const pitch = -Math.atan2(ey, Math.hypot(dx, dz)) * 1.2 + bridgePitch;
                const lx = ex + Math.sin(yaw) * Math.cos(pitch) * 10;
                const ly = ey + Math.sin(pitch) * 10;
                const lz = ez + Math.cos(yaw) * Math.cos(pitch) * 10;
                pos.x += (ex - pos.x) * bridgeK; pos.y += (ey - pos.y) * bridgeK; pos.z += (ez - pos.z) * bridgeK;
                look.x += (lx - look.x) * bridgeK; look.y += (ly - look.y) * bridgeK; look.z += (lz - look.z) * bridgeK;
            }
        }
        if (!bridgeOn && bridgeK < 0.02) {
            bridge = null;
            if (camera.fov !== 45) { camera.fov = 45; camera.updateProjectionMatrix(); }
        }
        camera.position.copy(pos);
        if (shake > 0.001) {
            camera.position.x += (Math.random() - 0.5) * shake;
            camera.position.y += (Math.random() - 0.5) * shake;
            shake *= Math.exp(-dt * 7);
        }
        camera.lookAt(look);
    }

    function resize() {
        if (!renderer) return;
        const w = Math.max(1, wrap.clientWidth);
        const h = Math.max(1, wrap.clientHeight);
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        if (viewName) setView(viewName);
    }

    /* ---------- wejście: mysz, dotyk, klawiatura ---------- */

    let raycaster, plane, hitPoint;

    function pick(clientX, clientY) {
        const r = canvas.getBoundingClientRect();
        const ndc = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
        raycaster.setFromCamera(ndc, camera);
        if (!raycaster.ray.intersectPlane(plane, hitPoint)) return null;
        for (const side of ['player', 'enemy']) {
            const lx = Math.floor(hitPoint.x - SIDE_X[side] + 5);
            const ly = Math.floor(hitPoint.z + 5);
            if (lx >= 0 && lx < N && ly >= 0 && ly < N) return { side, x: lx, y: ly };
        }
        return null;
    }

    const domCell = (side, x, y) => gridEl[side].children[idx(x, y)];

    function sendHover(h) {
        const was = hover;
        hover = h;
        const sameCell = was && h && was.side === h.side && was.x === h.x && was.y === h.y;
        if (sameCell) return;
        const gs = G();
        const setup = gs && !gs.active && !gs.over;
        if (setup && h && h.side === 'player') {
            const c = domCell('player', h.x, h.y);
            if (c) c.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
        } else if (was && was.side === 'player') {
            gridEl.player.dispatchEvent(new MouseEvent('mouseleave'));
        }
        if (h && typeof coord === 'function') {
            hoverLabel.textContent = hoverText(h);
            hoverLabel.style.opacity = '1';
        } else {
            hoverLabel.style.opacity = '0';
        }
    }

    function hoverText(h) {
        const s0 = `${h.side === 'player' ? 'Ty' : 'Wróg'} ${coord(h.x, h.y)}`;
        let nm = '';
        B[h.side].ships.forEach(e => { if (!nm && e.name && e.cells.some(p => p.x === h.x && p.y === h.y)) nm = e.name; });
        return nm ? s0 + ' · ' + nm : s0;
    }

    function clickCell(h) {
        const c = domCell(h.side, h.x, h.y);
        if (!c) return;
        if (h.side === 'enemy') c.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
        c.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    }

    function bindInput() {
        raycaster = new THREE.Raycaster();
        plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.1);
        hitPoint = new THREE.Vector3();

        const pointers = new Map();
        let drag = null;
        let pinch = 0;

        canvas.addEventListener('pointerdown', e => {
            canvas.setPointerCapture(e.pointerId);
            pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
            drag = { x: e.clientX, y: e.clientY, moved: pointers.size > 1, button: e.button };
            if (pointers.size === 2) {
                const [a, b] = [...pointers.values()];
                pinch = Math.hypot(a.x - b.x, a.y - b.y);
            }
        });

        canvas.addEventListener('pointermove', e => {
            const p = pointers.get(e.pointerId);
            if (p) {
                const dx = e.clientX - p.x;
                const dy = e.clientY - p.y;
                p.x = e.clientX;
                p.y = e.clientY;
                if (pointers.size === 2) {
                    const [a, b] = [...pointers.values()];
                    const d = Math.hypot(a.x - b.x, a.y - b.y);
                    if (pinch) zoom(pinch / d);
                    pinch = d;
                } else if (drag) {
                    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 6) drag.moved = true;
                    if (drag.moved) {
                        if (bridgeOn) {
                            bridgeYaw = clamp(bridgeYaw - dx * 0.004, -1.6, 1.6);
                            bridgePitch = clamp(bridgePitch - dy * 0.003, -0.5, 0.45);
                        } else {
                            viewName = null;
                            cine.active = false;
                            goal.theta -= dx * 0.006;
                            goal.phi = clamp(goal.phi - dy * 0.005, 0.3, 1.4);
                        }
                    }
                }
            }
            if (e.pointerType === 'mouse' && !(drag && drag.moved)) sendHover(pick(e.clientX, e.clientY));
        });

        const finish = e => {
            const wasDrag = drag;
            pointers.delete(e.pointerId);
            if (pointers.size < 2) pinch = 0;
            if (pointers.size === 0) drag = null;
            if (e.type === 'pointerup' && wasDrag && !wasDrag.moved && e.button === 0) {
                const h = pick(e.clientX, e.clientY);
                if (h) clickCell(h);
            }
        };
        canvas.addEventListener('pointerup', finish);
        canvas.addEventListener('pointercancel', finish);
        canvas.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') sendHover(null); });

        canvas.addEventListener('wheel', e => {
            if (!e.ctrlKey && !e.metaKey) return;      // zwykłe kółko przewija stronę
            e.preventDefault();
            zoom(Math.exp(e.deltaY * 0.0015));
        }, { passive: false });

        // PPM podczas ustawiania floty = obrót statku (jak na planszy 2D)
        canvas.addEventListener('contextmenu', e => {
            e.preventDefault();
            gridEl.player.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
        });
    }

    /* ---------- obserwacja gry ---------- */

    function observeGame() {
        const mo = new MutationObserver(records => {
            records.forEach(r => {
                ['player', 'enemy'].forEach(side => {
                    if (r.target === gridEl[side]) {
                        const has = gridEl[side].classList.contains('shake');
                        if (has && !shakeSeen[side]) shake = Math.max(shake, 0.35);
                        shakeSeen[side] = has;
                    }
                });
            });
            dirty = true;
            kick();
        });
        const opts = { attributes: true, attributeFilter: ['class'], subtree: true, childList: true };
        mo.observe(gridEl.player, opts);
        mo.observe(gridEl.enemy, opts);
        if (statusEl) mo.observe(statusEl, { childList: true, characterData: true, subtree: true });
    }

    /* ---------- pętla renderowania ---------- */

    function disposeGhost() {
        if (!ghost) return;
        scene.remove(ghost.root);
        ghost.root.traverse(o => { if (o.geometry) o.geometry.dispose(); });
        ghost.mat.dispose();
        ghost = null;
    }

    function updateGhost(w, t) {
        if (!w) { if (ghost) ghost.root.visible = false; return; }
        const key = `${w.size}:${w.horiz}:${skin}`;
        if (!ghost || ghost.key !== key) {
            disposeGhost();
            const mat = new THREE.MeshBasicMaterial({ color: colAccent, transparent: true, opacity: 0.45, depthWrite: false });
            const body = buildShip(w.size, { hull: mat, deck: mat, dark: mat, neon: mat }, { skin, variant: 0, ghost: true, poleMat: mat });
            const root = new THREE.Group();
            root.add(body);
            root.rotation.y = w.horiz ? 0 : -Math.PI / 2;
            root.renderOrder = 7;
            scene.add(root);
            ghost = { key, root, mat, body };
        }
        ghost.mat.color.copy(w.bad ? colDanger : colAccent);
        const cx = w.x + (w.horiz ? (w.size - 1) / 2 : 0);
        const cy = w.y + (w.horiz ? 0 : (w.size - 1) / 2);
        ghost.root.position.set(SIDE_X.player + cx - 4.5, 0, cy - 4.5);
        ghost.body.position.y = 0.16 + Math.sin(t * 4) * 0.025;
        ghost.root.visible = true;
    }

    function updateHighlights(t) {
        let n = 0;
        const gs = G();
        const pl = PL();
        const put = (side, x, y, col, op) => {
            if (n >= tiles.length) return;
            const m = tiles[n++];
            m.visible = true;
            m.position.set(SIDE_X[side] + x - 4.5, 0.115, y - 4.5);
            m.material.color.copy(col);
            m.material.opacity = op;
        };
        tiles.forEach(m => { m.visible = false; });
        if (!gs) return;

        let want = null;
        if (!gs.active && !gs.over && pl && pl.preview && pl.preview.length) {
            let bad = false;
            pl.preview.forEach(i => {
                const el = gridEl.player.children[i];
                if (!el) return;
                const b = el.classList.contains('preview-bad');
                bad = bad || b;
                put('player', i % N, (i / N) | 0, b ? colDanger : colAccent, 0.3);
            });
            const f = pl.preview[0];
            want = { size: pl.preview.length, horiz: pl.horizontal, x: f % N, y: (f / N) | 0, bad };
        }
        updateGhost(want, t);
        const pulse = 0.35 + Math.sin(t * 6) * 0.1;
        if (hover && hover.side === 'enemy' && gs.active && gs.playerTurn && gs.computerShips[hover.y][hover.x] < 2) {
            put('enemy', hover.x, hover.y, colAccent, 0.45);
        }
        const aim = gridEl.enemy.querySelector('.aim');
        if (aim) put('enemy', +aim.dataset.x, +aim.dataset.y, colAccent, 0.6 + Math.sin(t * 8) * 0.15);
        const kbd = gridEl.enemy.querySelector('.kbd');
        if (kbd) put('enemy', +kbd.dataset.x, +kbd.dataset.y, colAccent, pulse);

        // Plansza wroga jasna tylko wtedy, gdy możesz strzelać
        const hot = gs.active && gs.playerTurn;
        plates.enemy.material.opacity += ((hot ? 0.16 : 0.06) - plates.enemy.material.opacity) * 0.1;
        plates.player.material.opacity += (((gs.active && !gs.playerTurn) ? 0.18 : 0.09) - plates.player.material.opacity) * 0.1;
    }

    function frame() {
        raf = requestAnimationFrame(frame);
        if (!active || document.hidden || !visible) return;
        const t = now();
        const gap = t - (last || t);
        const dt = Math.min(0.05, gap);
        last = t;
        if (gap > 0.4) { fps.t0 = t + 1; fps.n = 0; fps.low = 0; }

        if (dirty) { dirty = false; refresh(); }

        for (let i = timers.length - 1; i >= 0; i--) {
            if (t >= timers[i].at) { const f = timers[i].fn; timers.splice(i, 1); f(); }
        }

        updateEnv(dt, t);
        updateRain(dt);
        updateLightning(t, dt);
        if (t > nextSnd) { nextSnd = t + 0.4; Snd.update(env.rain, env.amp); }

        // Morze
        const wp = water.geometry.attributes.position;
        for (let i = 0; i < wp.count; i++) wp.setY(i, waveH(wBase[i * 2], wBase[i * 2 + 1], t));
        wp.needsUpdate = true;

        // Statki: kołysanie, zatapianie, wpadanie na planszę
        ['player', 'enemy'].forEach(side => {
            B[side].ships.forEach(e => {
                const p = e.base;
                let ox = 0, oz = 0;
                if (e.recoil) {
                    const rk = t - e.recoil.t0;
                    if (rk > 0.6) e.recoil = null;
                    else if (rk >= 0) {
                        const off = 0.1 * Math.exp(-rk * 7) * Math.min(1, rk * 40);
                        ox = -e.recoil.dx * off;
                        oz = -e.recoil.dz * off;
                    }
                }
                e.root.position.set(p.x + ox, 0, p.z + oz);
                const tur = e.body.userData.turrets;
                if (tur) tur.forEach(tg => { tg.rotation.y += angDiff(tg.userData.tgt, tg.rotation.y) * Math.min(1, dt * 9); });
                let y = waveH(p.x, p.z, t) + 0.04 + waterOff;
                let roll = Math.sin(t * 0.9 + e.ph) * 0.03;
                let pitch = Math.cos(t * 0.7 + e.ph) * 0.02;
                if (e.sunk) {
                    const k = clamp((t - e.sinkAt) / 1.8, 0, 1);
                    const s = k * k * (3 - 2 * k);
                    y -= 0.17 * s;
                    roll += 0.3 * s;
                    pitch += 0.1 * s;
                }
                if (e.dropAt !== null) {
                    const k = clamp((t - e.dropAt) / 0.4, 0, 1);
                    y += Math.pow(1 - k, 3) * 1.4;
                    if (k >= 1) e.dropAt = null;
                }
                e.body.position.y = y + (e.hover ? e.hover + Math.sin(t * 1.7 + e.ph) * 0.02 : 0) * (1 - (e.sunk ? clamp((t - e.sinkAt) / 1.0, 0, 1) : 0));
                if (e.flags.length) e.flags.forEach((f, i) => { f.rotation.y = Math.sin(t * 4 + e.ph + i) * 0.35; });
                if (e.lights.length) {
                    const lon = env.lights > 0.35 && !e.sunk;
                    e.lights.forEach(l => { l.visible = lon; });
                }
                e.body.rotation.x = roll;
                e.body.rotation.z = pitch;
                e.root.visible = t >= e.showAt;
                const sk = e.sunk ? clamp((t - e.sinkAt) / 1.5, 0, 1) : 0;
                e.foam.visible = e.wake.visible = Q.foam && sk < 0.98;
                e.foam.material.opacity = (0.42 + Math.sin(t * 2.2 + e.ph) * 0.1) * (1 - sk);
                e.wake.material.opacity = (0.15 + Math.sin(t * 1.6 + e.ph) * 0.05) * (1 - sk);
                const so = e.sunk ? 0.5 * clamp((t - e.sinkAt) / 2.5, 0, 1) : 0;
                e.slick.material.opacity = so;
                e.slick.visible = so > 0.01;
                if (e.sunk && t > e.sinkAt && t < e.sinkAt + 2.2 && t > e.nextBub && smoke.length < 220) {
                    e.nextBub = t + 0.07;
                    const c = e.cells[(Math.random() * e.cells.length) | 0];
                    const bp = cellPos(side, c.x, c.y, 0.08);
                    bp.x += (Math.random() - 0.5) * 0.5;
                    bp.z += (Math.random() - 0.5) * 0.5;
                    const bm = new THREE.Mesh(fx.part, fx.bubbleMats[0]);
                    bm.position.copy(bp);
                    scene.add(bm);
                    smoke.push({ m: bm, life: 0.9, max: 0.9, s0: 0.4, grow: 0.7, rise: 0.8, drift: 0, mats: fx.bubbleMats });
                }
            });
            B[side].fires.forEach(f => {
                const u = f.userData;
                const s = Math.sin(t * 14 + u.ph);
                u.a.scale.set(1 + s * 0.1, 0.85 + s * 0.3, 1 + s * 0.1);
                u.c.scale.set(1, 0.8 + Math.sin(t * 19 + u.ph) * 0.3, 1);
                if (Q.smoke && t > (u.nextSmoke || 0) && smoke.length < 140) {
                    u.nextSmoke = t + 0.28 + Math.random() * 0.2;
                    const m = new THREE.Mesh(fx.smokeGeo, fx.smokeMats[0]);
                    m.position.set(f.position.x + (Math.random() - 0.5) * 0.12, f.position.y + 0.45, f.position.z + (Math.random() - 0.5) * 0.12);
                    scene.add(m);
                    smoke.push({ m, life: 1.8, max: 1.8 });
                }
            });
            const ring = B[side].ring;
            if (ring.visible) {
                ring.scale.setScalar(1 + Math.sin(t * 5) * 0.1);
                ring.material.opacity = 0.55 + Math.sin(t * 5) * 0.25;
            }
            B[side].marks.forEach(m => { m.scale.setScalar(1 + Math.sin(t * 2 + m.position.x) * 0.06); });
        });

        // Pociski: celowanie wież, wystrzał (błysk, odrzut), lot, trafienie
        for (let i = shots.length - 1; i >= 0; i--) {
            const sh = shots[i];
            if (!sh.aimed && t >= sh.aimAt) { sh.aimed = true; aimShot(sh); }
            if (t < sh.t0) continue;
            if (!sh.fired) { sh.fired = true; fireShot(sh, t); }
            const k = (t - sh.t0) / sh.flight;
            if (k >= 1) { scene.remove(sh.m); shots.splice(i, 1); land(sh); continue; }
            sh.m.visible = true;
            sh.m.position.lerpVectors(sh.start, sh.end, k);
            sh.m.position.y += 4 * sh.apex * k * (1 - k);
        }
        for (let i = flashes.length - 1; i >= 0; i--) {
            const f = flashes[i];
            const k = (t - f.t0) / f.dur;
            if (k >= 1) { scene.remove(f.m); flashes.splice(i, 1); continue; }
            f.m.scale.setScalar(k < 0.35 ? 0.6 + (k / 0.35) * 1.2 : 1.8 * (1 - k) / 0.65);
        }
        for (let i = rockets.length - 1; i >= 0; i--) {
            const r = rockets[i];
            const k = (t - r.t0) / r.dur;
            if (k >= 1) {
                const pos = r.m.position.clone();
                scene.remove(r.m);
                rockets.splice(i, 1);
                Snd.pop(pos.x);
                sparkBurst(pos, r.mat, 54, 4.6);
                later(0.22, () => sparkBurst(pos, fx.sparkMats[5], 20, 2.2));
                continue;
            }
            r.m.position.set(r.x, 0.3 + r.h * (1 - (1 - k) * (1 - k)), r.z);
            if (particles.length < 700) {
                const tm = new THREE.Mesh(fx.part, fx.sparkMats[0]);
                tm.position.copy(r.m.position);
                scene.add(tm);
                particles.push({ m: tm, v: new THREE.Vector3(0, -0.3, 0), life: 0.3, max: 0.3, g: 0 });
            }
        }

        // Cząstki i fale uderzeniowe
        for (let i = particles.length - 1; i >= 0; i--) {
            const p = particles[i];
            p.life -= dt;
            if (p.life <= 0) { scene.remove(p.m); particles.splice(i, 1); continue; }
            p.v.y -= (p.g === undefined ? 7 : p.g) * dt;
            p.m.position.addScaledVector(p.v, dt);
            p.m.scale.setScalar(Math.max(0.05, p.life / p.max) * (p.sz || 1));
        }
        for (let i = smoke.length - 1; i >= 0; i--) {
            const sm = smoke[i];
            sm.life -= dt;
            if (sm.life <= 0) { scene.remove(sm.m); smoke.splice(i, 1); continue; }
            const age = 1 - sm.life / sm.max;
            sm.m.position.y += (sm.rise === undefined ? 0.55 : sm.rise) * dt;
            sm.m.position.x += (sm.drift === undefined ? 0.18 : sm.drift) * dt;
            sm.m.scale.setScalar((sm.s0 === undefined ? 0.6 : sm.s0) + age * (sm.grow === undefined ? 2.4 : sm.grow));
            sm.m.material = (sm.mats || fx.smokeMats)[age < 0.4 ? 0 : age < 0.75 ? 1 : 2];
        }
        for (let i = waves.length - 1; i >= 0; i--) {
            const w = waves[i];
            const k = (t - w.t0) / w.dur;
            if (k >= 1) { scene.remove(w.m); w.m.material.dispose(); waves.splice(i, 1); continue; }
            w.m.scale.setScalar(0.3 + k * w.max);
            w.m.material.opacity = 0.9 * (1 - k);
        }

        if (lighthouse) {
            const on = Q.beam && env.beam > 0.03;
            lighthouse.beam.visible = lighthouse.glow.visible = on;
            if (on) {
                lighthouse.pivot.rotation.y = t * 0.6;
                lighthouse.beam.material.opacity = 0.18 * env.beam;
                lighthouse.glow.material.opacity = (0.75 + Math.sin(t * 3) * 0.15) * Math.min(1, env.beam + 0.2);
            }
        }
        if (cine.active && t > cine.until) {
            const r = cine.restore;
            cine.active = false;
            goal.theta = r.theta; goal.phi = r.phi; goal.r = r.r; goal.tx = r.tx; goal.tz = r.tz;
            viewName = r.view;
        }
        // Auto-jakość: jeśli animacja chodzi wolno, obniż szczegółowość
        if (qualMode === 'auto' && qual === 'high' && t >= fps.t0) {
            fps.n++;
            if (t - fps.t0 >= 2.5) {
                const f = fps.n / (t - fps.t0);
                fps.t0 = t;
                fps.n = 0;
                fps.low = f < 38 ? fps.low + 1 : 0;
                if (fps.low >= 2) {
                    qual = 'low';
                    save(QUAL_KEY + ':auto', 'low');
                    applyQuality();
                    toast('Obniżono jakość 3D, bo animacja chodziła wolno. Zmienisz to przyciskiem ⚙.');
                }
            }
        }

        updateHighlights(t);
        updateCamera(dt);
        renderer.render(scene, camera);
    }

    function kick() {
        if (active && !raf) raf = requestAnimationFrame(frame);
    }

    /* ---------- włączanie / wyłączanie ---------- */

    function activate() {
        active = true;
        container.classList.add('view-3d');
        wrap.hidden = false;
        [B.player, B.enemy].forEach(clearSide);
        timers.length = 0;
        if (autoCam === null) autoCam = canvas.clientWidth / Math.max(1, canvas.clientHeight) < 1.25;
        paintAuto();
        resize();
        const gs = G();
        lastTurnKey = '';
        if (autoCam && gs) applyAutoView(); else setView('all');
        cam.theta = goal.theta; cam.phi = goal.phi; cam.r = goal.r; cam.tx = goal.tx; cam.tz = goal.tz;
        cine.active = false;
        fps.t0 = now() + 1.5;
        fps.n = 0;
        fps.low = 0;
        dirty = true;
        last = 0;
        kick();
        Snd.sync(soundOn);
    }

    function deactivate() {
        active = false;
        timers.length = 0;
        cine.active = false;
        if (ghost) ghost.root.visible = false;
        Snd.sync(false);
        if (raf) { cancelAnimationFrame(raf); raf = 0; }
        container.classList.remove('view-3d');
        if (wrap) wrap.hidden = true;
        if (sceneReady) sendHover(null);
    }

    /* ---------- start ---------- */

    function init() {
        ensureButton();
        if (!btnView) return;
        updateBtn();
        btnView.addEventListener('click', () => {
            Snd.unlock();
            setMode(mode === '3d' ? '2d' : '3d');
        });
        const gesture = () => {
            if (active && soundOn) { Snd.unlock(); Snd.sync(true); }
        };
        ['pointerdown', 'keydown', 'touchend'].forEach(ev => window.addEventListener(ev, gesture, { passive: true }));
        if (load(VIEW_KEY, '2d') === '3d') setMode('3d');
    }

    if (document.readyState === 'complete') init();
    else window.addEventListener('load', init);
})();
