/**
 * Warcaby polskie (10 x 10): partia z botem na trzech poziomach trudności.
 * Zasady: bicie obowiązkowe (także do tyłu), obowiązek bicia największej liczby figur,
 * damka z dowolnej odległości, remis po 3-krotnym powtórzeniu lub 25 ruchach bez bicia i ruchu pionem.
 * Bot: przeszukiwanie alfa-beta z oceną pozycji.
 * Zapis w przeglądarce: endixendi:checkers:stats, :ach, :difficulty, :color, :volume.
 * Ładować PO storage.js i boardgames.js.
 */
(function () {
    'use strict';

    // ==========================================================================
    // SILNIK WARCABÓW POLSKICH (10 x 10)
    // Plansza: tablica 100 pól, indeks = rząd * 10 + kolumna; rząd 0 = góra, grają ciemne pola ((r + c) nieparzyste).
    // Figury: 1 biały pion, 2 biała damka, -1 czarny pion, -2 czarna damka. Białe zaczynają od dołu (rzędy 6-9).
    // Zasady: bicie obowiązkowe (pionem także do tyłu), obowiązuje bicie największej liczby pionów,
    // damka porusza się i bije z dowolnej odległości, zbite figury znikają dopiero po zakończeniu ruchu,
    // pion dochodzący do ostatniego rzędu w trakcie bicia (i bijący dalej) nie zostaje damką.
    // Ruch: { path: [pole startowe, ..., pole końcowe], caps: [pola zbitych figur] }.
    // ==========================================================================
    const WHITE = 1, BLACK = -1;
    const SIZE = 10;
    const MATE = 30000;
    const FILES = 'abcdefghij';

    const DIRS = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
    const RAY = [];       // RAY[pole][kierunek] = kolejne pola w tym kierunku
    const DARK = [];      // lista ciemnych pól
    for (let sq = 0; sq < 100; sq++) {
        const r = Math.floor(sq / SIZE), c = sq % SIZE;
        if ((r + c) & 1) DARK.push(sq);
        RAY[sq] = DIRS.map(([dr, dc]) => {
            const ray = [];
            let nr = r + dr, nc = c + dc;
            while (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE) {
                ray.push(nr * SIZE + nc);
                nr += dr; nc += dc;
            }
            return ray;
        });
    }

    const captured = new Uint8Array(100);   // pola zbitych figur w trakcie szukania jednego ruchu

    function startBoard() {
        const b = new Int8Array(100);
        DARK.forEach(sq => {
            const r = Math.floor(sq / SIZE);
            if (r < 4) b[sq] = -1;
            else if (r > 5) b[sq] = 1;
        });
        return b;
    }

    function sqName(sq) { return FILES[sq % SIZE] + (SIZE - Math.floor(sq / SIZE)); }

    // Wszystkie ciągi bić zaczynające się z danego pola (damka: dowolna odległość)
    function captureSequences(board, from, side, king) {
        const results = [];
        const piece = board[from];
        board[from] = 0;                 // pionek "podniesiony" z planszy na czas liczenia
        const path = [from];
        const caps = [];

        function dfs(pos) {
            let any = false;
            for (let d = 0; d < 4; d++) {
                const ray = RAY[pos][d];
                if (!king) {
                    if (ray.length < 2) continue;
                    const mid = ray[0], land = ray[1];
                    if (board[mid] * side < 0 && !captured[mid] && board[land] === 0) {
                        any = true;
                        captured[mid] = 1; caps.push(mid); path.push(land);
                        dfs(land);
                        path.pop(); caps.pop(); captured[mid] = 0;
                    }
                } else {
                    let i = 0;
                    while (i < ray.length && board[ray[i]] === 0) i++;
                    if (i >= ray.length) continue;
                    const mid = ray[i];
                    if (!(board[mid] * side < 0) || captured[mid]) continue;
                    for (let j = i + 1; j < ray.length && board[ray[j]] === 0; j++) {
                        any = true;
                        captured[mid] = 1; caps.push(mid); path.push(ray[j]);
                        dfs(ray[j]);
                        path.pop(); caps.pop(); captured[mid] = 0;
                    }
                }
            }
            if (!any && caps.length) results.push({ path: path.slice(), caps: caps.slice() });
        }

        dfs(from);
        board[from] = piece;
        return results;
    }

    // Legalne ruchy strony: jeśli jest bicie, tylko bicia o największej liczbie zbitych figur
    function genMoves(board, side) {
        let best = 0;
        let caps = [];
        for (let k = 0; k < DARK.length; k++) {
            const sq = DARK[k];
            const p = board[sq];
            if (p * side <= 0) continue;
            const seqs = captureSequences(board, sq, side, p === 2 * side);
            for (let i = 0; i < seqs.length; i++) {
                const n = seqs[i].caps.length;
                if (n > best) { best = n; caps = []; }
                if (n === best) caps.push(seqs[i]);
            }
        }
        if (best > 0) {
            // ten sam początek, koniec i zbite figury to ten sam ruch (różne drogi damki)
            const seen = new Set();
            return caps.filter(m => {
                const key = m.path[0] + '>' + m.path[m.path.length - 1] + ':' + m.caps.slice().sort((a, b) => a - b).join(',');
                if (seen.has(key)) return false;
                seen.add(key);
                return true;
            });
        }

        const moves = [];
        const fwd = side === WHITE ? [0, 1] : [2, 3];
        for (let k = 0; k < DARK.length; k++) {
            const sq = DARK[k];
            const p = board[sq];
            if (p * side <= 0) continue;
            if (p === side) {
                for (let f = 0; f < 2; f++) {
                    const ray = RAY[sq][fwd[f]];
                    if (ray.length && board[ray[0]] === 0) moves.push({ path: [sq, ray[0]], caps: [] });
                }
            } else {
                for (let d = 0; d < 4; d++) {
                    const ray = RAY[sq][d];
                    for (let i = 0; i < ray.length && board[ray[i]] === 0; i++) {
                        moves.push({ path: [sq, ray[i]], caps: [] });
                    }
                }
            }
        }
        return moves;
    }

    function promotionRow(side) { return side === WHITE ? 0 : SIZE - 1; }

    function applyMove(board, mv) {
        const from = mv.path[0], to = mv.path[mv.path.length - 1];
        const piece = board[from];
        const side = piece > 0 ? WHITE : BLACK;
        const taken = mv.caps.map(s => board[s]);
        board[from] = 0;
        for (let i = 0; i < mv.caps.length; i++) board[mv.caps[i]] = 0;
        const promoted = Math.abs(piece) === 1 && Math.floor(to / SIZE) === promotionRow(side);
        board[to] = promoted ? 2 * side : piece;
        return { mv, from, to, piece, taken, promoted };
    }

    function undoMove(board, rec) {
        board[rec.to] = 0;
        board[rec.from] = rec.piece;
        for (let i = 0; i < rec.mv.caps.length; i++) board[rec.mv.caps[i]] = rec.taken[i];
    }

    // Ocena z punktu widzenia strony, która ma ruch
    function evaluate(board, side) {
        let score = 0;
        for (let k = 0; k < DARK.length; k++) {
            const sq = DARK[k];
            const p = board[sq];
            if (p === 0) continue;
            const r = Math.floor(sq / SIZE), c = sq % SIZE;
            const centre = (c >= 3 && c <= 6 ? 2 : 0) + (c === 0 || c === SIZE - 1 ? -1 : 0);
            if (p === 1) score += 100 + (SIZE - 1 - r) * 3 + centre + (r === SIZE - 1 ? 4 : 0);
            else if (p === -1) score -= 100 + r * 3 + centre + (r === 0 ? 4 : 0);
            else {
                const kc = 4 - Math.abs(c - 4.5) / 1.5 - Math.abs(r - 4.5) / 1.5;
                if (p === 2) score += 330 + kc; else score -= 330 + kc;
            }
        }
        return side === WHITE ? score : -score;
    }

    function search(board, side, depth, alpha, beta, ply, ctx) {
        ctx.nodes++;
        if ((ctx.nodes & 511) === 0 && ctx.canAbort && Date.now() > ctx.deadline) ctx.aborted = true;
        if (ctx.aborted) return 0;
        const moves = genMoves(board, side);
        if (moves.length === 0) return -MATE + ply;
        // bicie jest obowiązkowe, więc dokańczamy ciągi bić także na końcu głębokości
        if (depth <= 0 && !(moves[0].caps.length > 0 && ply < 40)) return evaluate(board, side);

        let best = -Infinity;
        for (let i = 0; i < moves.length; i++) {
            const rec = applyMove(board, moves[i]);
            const score = -search(board, -side, depth - 1, -beta, -alpha, ply + 1, ctx);
            undoMove(board, rec);
            if (ctx.aborted) return 0;
            if (score > best) best = score;
            if (score > alpha) alpha = score;
            if (alpha >= beta) break;
        }
        return best;
    }

    // Poziomy: random = szansa na zupełnie losowy ruch, noise = losowe "zaburzenie" oceny ruchów (100 = jeden pion),
    // depth = ile półruchów bot liczy naprzód.
    // easy: gra prawie losowo (ok. 65% ruchów losowych), nie planuje i łatwo daje się złapać
    // normal: liczy kilka półruchów, ale co kilka ruchów się myli
    // hard: głębokie przeszukiwanie bez błędów (limit czasu skraca je na wolnych telefonach)
    // Za mocny bot? Zwiększ random i noise. Za słaby? Zmniejsz.
    const LEVELS = {
        easy:   { depth: 1, time: 400,  noise: 400, random: 0.65 },
        normal: { depth: 3, time: 900,  noise: 60,  random: 0.12 },
        hard:   { depth: 9, time: 1800, noise: 0,   random: 0 }
    };

    function sameMove(a, b) {
        return a.path.length === b.path.length && a.path.every((s, i) => s === b.path[i]);
    }

    function chooseMove(board, side, level) {
        const cfg = LEVELS[level] || LEVELS.normal;
        let moves = genMoves(board, side);
        if (moves.length === 0) return null;
        if (moves.length === 1) return moves[0];
        if (cfg.random && Math.random() < cfg.random) return moves[Math.floor(Math.random() * moves.length)];

        const ctx = { nodes: 0, deadline: Date.now() + cfg.time, canAbort: false, aborted: false };
        let best = moves[0];
        for (let depth = 1; depth <= cfg.depth; depth++) {
            ctx.canAbort = depth > 1;
            ctx.aborted = false;
            // najlepszy ruch z poprzedniej iteracji sprawdzamy jako pierwszy
            moves = moves.slice().sort((x, y) => (sameMove(y, best) ? 1 : 0) - (sameMove(x, best) ? 1 : 0));
            let alpha = -Infinity;
            let depthBest = moves[0];
            let depthScore = -Infinity;
            for (let i = 0; i < moves.length; i++) {
                const rec = applyMove(board, moves[i]);
                let score = -search(board, -side, depth - 1, -Infinity, -alpha, 1, ctx);
                undoMove(board, rec);
                if (ctx.aborted) break;
                if (cfg.noise) score += Math.random() * cfg.noise;
                if (score > depthScore) { depthScore = score; depthBest = moves[i]; }
                if (!cfg.noise && depthScore > alpha) alpha = depthScore;
            }
            if (ctx.aborted) break;
            best = depthBest;
            if (depthScore > MATE - 100) break;
        }
        return best;
    }

    function perft(board, side, depth) {
        const moves = genMoves(board, side);
        if (depth === 1) return moves.length;
        let n = 0;
        for (let i = 0; i < moves.length; i++) {
            const rec = applyMove(board, moves[i]);
            n += perft(board, -side, depth - 1);
            undoMove(board, rec);
        }
        return n;
    }

    // Zapis ruchu: zwykły c3-d4, bicie c3:e5:g7 (pola, na których figura staje po kolejnych biciach)
    function moveText(mv) {
        return mv.path.map(sqName).join(mv.caps.length ? ':' : '-');
    }

    function boardKey(board, side) {
        let s = '';
        for (let k = 0; k < DARK.length; k++) s += String.fromCharCode(board[DARK[k]] + 70);
        return s + side;
    }

    function count(board) {
        const c = { wMen: 0, wKings: 0, bMen: 0, bKings: 0 };
        for (let k = 0; k < DARK.length; k++) {
            const p = board[DARK[k]];
            if (p === 1) c.wMen++; else if (p === 2) c.wKings++;
            else if (p === -1) c.bMen++; else if (p === -2) c.bKings++;
        }
        return c;
    }

    const Engine = {
        WHITE, BLACK, SIZE, LEVELS, DARK,
        startBoard, genMoves, applyMove, undoMove, chooseMove, perft,
        moveText, sqName, boardKey, count, evaluate
    };

    // ==========================================================================
    // INTERFEJS GRY
    // ==========================================================================
    function initUI() {
        const BG = window.BoardGames;
        const E = Engine;

        const boardEl = document.getElementById('checkersBoard');
        const statusEl = document.getElementById('checkersStatus');
        const movesEl = document.getElementById('checkersMoves');
        const topInfoEl = document.getElementById('checkersTopInfo');
        const bottomInfoEl = document.getElementById('checkersBottomInfo');
        const resultEl = document.getElementById('checkersResult');
        const resultTitleEl = document.getElementById('checkersResultTitle');
        const resultTextEl = document.getElementById('checkersResultText');
        const newBtn = document.getElementById('checkersNewBtn');
        const undoBtn = document.getElementById('checkersUndoBtn');
        const flipBtn = document.getElementById('checkersFlipBtn');
        const resignBtn = document.getElementById('checkersResignBtn');
        const levelSelect = document.getElementById('levelSelect');
        const colorSelect = document.getElementById('colorSelect');
        const levelHintEl = document.getElementById('levelHint');

        const LEVEL_LABEL = { easy: 'Łatwy', normal: 'Normalny', hard: 'Trudny' };
        const LEVEL_HINT = {
            easy: 'Łatwy: bot gra prawie losowo, nie planuje i łatwo daje się złapać. Dobry na naukę.',
            normal: 'Normalny: bot liczy kilka ruchów naprzód, ale co kilka ruchów się myli.',
            hard: 'Trudny: bot liczy wiele ruchów naprzód i prawie się nie myli. Na wolnym telefonie myśli do 2 sekund.'
        };
        const REASONS = {
            nomoves: 'Przeciwnik nie ma już żadnego ruchu.',
            fifty: 'Przez 25 ruchów nikt nie zbił figury ani nie ruszył pionem.',
            repetition: 'Trzykrotne powtórzenie pozycji.',
            resign: 'Poddanie partii.'
        };

        // Osiągnięcia (zapis: endixendi:checkers:ach, statystyki: endixendi:checkers:stats)
        const progress = BG.createProgress({
            key: 'checkers',
            achievements: [
                { id: 'firstWin',   icon: '🏆', name: 'Pierwsza wygrana', desc: 'Wygraj partię z botem.' },
                { id: 'winNormal',  icon: '🎯', name: 'Rozsądny rywal',   desc: 'Wygraj na poziomie Normalnym lub Trudnym.' },
                { id: 'winHard',    icon: '👑', name: 'Mistrz warcabów',  desc: 'Wygraj na poziomie Trudnym.' },
                { id: 'king',       icon: '⭐', name: 'Damka',            desc: 'Wprowadź swojego pionka do damki.' },
                { id: 'multi3',     icon: '💥', name: 'Seria bić',        desc: 'Zbij co najmniej 3 figury jednym ruchem.' },
                { id: 'kinghunter', icon: '🗡️', name: 'Łowca dam',        desc: 'Zbij damkę bota.' },
                { id: 'draw',       icon: '🤝', name: 'Remis honorowy',   desc: 'Zremisuj partię.' },
                { id: 'wins10',     icon: '🎖️', name: 'Weteran',          desc: 'Wygraj 10 partii.', goal: 10,
                  progress: () => progress.stats.wins, hint: (v, g) => `Wygrane: ${v} / ${g}` }
            ]
        });
        const sound = BG.createSound('checkers');

        // Stan partii
        let board, turn = E.WHITE, playerColor = E.WHITE, level = 'normal', flipped = false;
        let selected = -1, prefix = [], options = [], legal = [], lastMove = null;
        let history = [], sanList = [], repMap = new Map(), noProgress = 0;
        let gameOver = false, thinking = false, recorded = false, token = 0, flashTimer = null;
        // Minimalny odstęp między dźwiękiem Twojego ruchu a ruchem bota (ms), żeby dźwięki nie nakładały się na siebie
        const BOT_MIN_GAP = 550;
        let lastSoundAt = 0;

        // ---- Budowa planszy (100 pól) ----
        const cells = [];
        for (let d = 0; d < 100; d++) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'bg-sq';
            const piece = document.createElement('span');
            piece.className = 'ck-piece';
            btn.appendChild(piece);
            let fileLabel = null, rankLabel = null;
            if (d >= 90) {
                fileLabel = document.createElement('span');
                fileLabel.className = 'bg-coord bg-coord-f';
                btn.appendChild(fileLabel);
            }
            if (d % 10 === 0) {
                rankLabel = document.createElement('span');
                rankLabel.className = 'bg-coord bg-coord-r';
                btn.appendChild(rankLabel);
            }
            btn.addEventListener('click', () => onSquare(flipped ? 99 - d : d));
            boardEl.appendChild(btn);
            cells.push({ btn, piece, fileLabel, rankLabel });
        }

        // ---- Pomocnicze ----
        const playerPlies = () => history.filter(h => h.side === playerColor).length;
        const inProgress = () => !gameOver && playerPlies() > 0;
        const mustCapture = () => legal.length > 0 && legal[0].caps.length > 0;

        function squareLabel(sq) {
            const p = board[sq];
            const name = E.sqName(sq);
            if (!p) return name + ', puste pole';
            return `${name}, ${p > 0 ? 'biały' : 'czarny'} ${Math.abs(p) === 2 ? 'damka' : 'pion'}`;
        }

        // ---- Rysowanie ----
        function render() {
            const lastSet = new Set(lastMove ? lastMove.path : []);
            const trail = new Set(prefix.slice(1));
            const hints = new Map();
            options.forEach(m => {
                if (m.path.length > prefix.length) hints.set(m.path[prefix.length], m.caps.length > 0);
            });
            const playerTurn = !gameOver && !thinking && turn === playerColor;
            const movable = new Set();
            if (playerTurn && mustCapture() && selected === -1) legal.forEach(m => movable.add(m.path[0]));

            for (let d = 0; d < 100; d++) {
                const sq = flipped ? 99 - d : d;
                const cell = cells[d];
                const p = board[sq];
                const dark = ((Math.floor(sq / 10) + sq % 10) & 1) === 1;
                let cls = 'bg-sq' + (dark ? ' dark' : '');
                if (lastSet.has(sq)) cls += ' last';
                if (trail.has(sq)) cls += ' trail';
                if (sq === selected) cls += ' sel';
                if (movable.has(sq)) cls += ' must';
                if (hints.has(sq)) cls += ' hint' + (hints.get(sq) ? ' cap' : '');
                cell.btn.className = cls;
                cell.btn.disabled = !dark;
                cell.btn.setAttribute('aria-label', squareLabel(sq));
                cell.piece.className = 'ck-piece' + (p > 0 ? ' w' : p < 0 ? ' b' : '') + (Math.abs(p) === 2 ? ' king' : '');
                if (cell.fileLabel) cell.fileLabel.textContent = E.sqName(sq)[0];
                if (cell.rankLabel) cell.rankLabel.textContent = 10 - Math.floor(sq / 10);
            }
            renderInfo();
            renderMoves();
            updateButtons();
        }

        function fillInfo(el, color) {
            el.innerHTML = '';
            const c = E.count(board);
            const men = color === E.WHITE ? c.wMen : c.bMen;
            const kings = color === E.WHITE ? c.wKings : c.bKings;
            const enemy = color === E.WHITE ? c.bMen + c.bKings : c.wMen + c.wKings;

            const name = document.createElement('span');
            name.className = 'bg-player-name';
            name.textContent = (color === playerColor ? 'Ty' : `Bot (${LEVEL_LABEL[level]})`) +
                ` · ${color === E.WHITE ? 'białe' : 'czarne'}`;
            el.appendChild(name);

            const info = document.createElement('span');
            info.className = 'bg-captured';
            info.textContent = `Pionki: ${men} • Damki: ${kings} • Zbite: ${20 - enemy}`;
            el.appendChild(info);
        }

        function renderInfo() {
            const topColor = flipped ? E.WHITE : E.BLACK;
            fillInfo(topInfoEl, topColor);
            fillInfo(bottomInfoEl, -topColor);
        }

        function renderMoves() {
            movesEl.innerHTML = '';
            for (let i = 0; i < sanList.length; i += 2) {
                const li = document.createElement('li');
                const num = document.createElement('span');
                num.className = 'bg-move-num';
                num.textContent = (i / 2 + 1) + '.';
                li.appendChild(num);
                [sanList[i], sanList[i + 1]].forEach(txt => {
                    const s = document.createElement('span');
                    s.className = 'bg-move-san';
                    s.textContent = txt || '';
                    li.appendChild(s);
                });
                movesEl.appendChild(li);
            }
            movesEl.scrollTop = movesEl.scrollHeight;
        }

        function setStatus(text, cls) {
            statusEl.textContent = text;
            statusEl.className = 'bg-status' + (cls ? ' ' + cls : '');
        }

        function updateStatus() {
            if (gameOver) return;
            if (thinking) { setStatus('Bot myśli…', 'thinking'); return; }
            if (mustCapture()) setStatus('Twój ruch. Bicie jest obowiązkowe!', 'warn');
            else setStatus('Twój ruch.', '');
        }

        // Krótki komunikat (np. próba ruchu figurą, która nie może bić), potem wraca zwykły status
        function flash(text) {
            setStatus(text, 'warn');
            clearTimeout(flashTimer);
            flashTimer = setTimeout(updateStatus, 2200);
        }

        function updateButtons() {
            undoBtn.disabled = gameOver || thinking || playerPlies() === 0;
            resignBtn.disabled = gameOver || history.length === 0;
        }

        // ---- Ruchy gracza ----
        function clearSelection() {
            selected = -1;
            prefix = [];
            options = [];
        }

        function onSquare(sq) {
            if (gameOver || thinking || turn !== playerColor) return;
            const p = board[sq];

            if (p * playerColor > 0) {
                const mine = legal.filter(m => m.path[0] === sq);
                if (mine.length === 0) {
                    flash(mustCapture() ? 'Bicie jest obowiązkowe: wybierz figurę, która może bić.' : 'Ta figura nie ma ruchu.');
                    return;
                }
                if (selected === sq && prefix.length === 1) {
                    clearSelection();
                } else {
                    selected = sq;
                    prefix = [sq];
                    options = mine;
                }
                render();
                return;
            }
            if (selected === -1) return;

            // Kolejne pole bicia lub pole docelowe
            const idx = prefix.length;
            const next = options.filter(m => m.path.length > idx && m.path[idx] === sq);
            if (next.length) {
                prefix.push(sq);
                const done = next.filter(m => m.path.length === prefix.length);
                if (done.length) { commit(done[0], false); return; }
                options = next;
                render();
                return;
            }
            // Skrót: kliknięcie od razu pola końcowego serii bić (jeśli jest jednoznaczne)
            const finals = options.filter(m => m.path[m.path.length - 1] === sq);
            if (finals.length === 1) { commit(finals[0], false); return; }

            clearSelection();
            render();
        }

        function commit(mv, byBot) {
            const text = E.moveText(mv);
            const rec = E.applyMove(board, mv);
            const side = rec.piece > 0 ? E.WHITE : E.BLACK;
            const prevNoProgress = noProgress;
            noProgress = (mv.caps.length || Math.abs(rec.piece) === 1) ? 0 : noProgress + 1;

            turn = -side;
            const key = E.boardKey(board, turn);
            repMap.set(key, (repMap.get(key) || 0) + 1);
            history.push({ mv, rec, side, key, noProgress: prevNoProgress });
            sanList.push(text);
            lastMove = mv;
            clearSelection();

            if (!byBot) {
                if (rec.promoted) progress.unlock('king');
                if (mv.caps.length >= 3) progress.unlock('multi3');
                if (rec.taken.some(t => Math.abs(t) === 2)) progress.unlock('kinghunter');
            }
            lastSoundAt = performance.now();
            if (rec.promoted) sound.promote();
            else if (mv.caps.length) sound.capture();
            else sound.move();

            legal = E.genMoves(board, turn);
            render();

            if (legal.length === 0) { finish(side === playerColor ? 'win' : 'loss', 'nomoves'); return; }
            if (noProgress >= 50) { finish('draw', 'fifty'); return; }
            if (repMap.get(key) >= 3) { finish('draw', 'repetition'); return; }

            updateStatus();
            if (turn !== playerColor) botTurn();
        }

        function botTurn() {
            thinking = true;
            const myToken = token;
            updateStatus();
            updateButtons();
            render();
            // Najpierw pozwalamy przeglądarce narysować komunikat "Bot myśli…"
            requestAnimationFrame(() => setTimeout(() => {
                if (myToken !== token) return;
                const mv = E.chooseMove(board, turn, level);
                if (myToken !== token) return;
                if (!mv) { thinking = false; return; }
                // Bot odpowiada dopiero po krótkiej przerwie od dźwięku Twojego ruchu
                const wait = Math.max(0, BOT_MIN_GAP - (performance.now() - lastSoundAt));
                setTimeout(() => {
                    if (myToken !== token) return;
                    thinking = false;
                    commit(mv, true);
                }, wait);
            }, 30));
        }

        // ---- Koniec partii ----
        function finish(result, reason) {
            gameOver = true;
            thinking = false;
            token++;
            clearSelection();

            if (!recorded) {
                recorded = true;
                progress.recordResult(result, level);
                if (result === 'win') {
                    progress.unlock('firstWin');
                    if (level === 'normal' || level === 'hard') progress.unlock('winNormal');
                    if (level === 'hard') progress.unlock('winHard');
                    if (progress.stats.wins >= 10) progress.unlock('wins10');
                } else if (result === 'draw') {
                    progress.unlock('draw');
                }
            }

            const short = result === 'win' ? 'Wygrywasz' : result === 'loss' ? 'Przegrywasz' : 'Remis';
            const title = result === 'win' ? 'Wygrywasz! 🏆' : short;
            const text = (REASONS[reason] || '') +
                ` Bilans: ${progress.stats.wins} W • ${progress.stats.losses} P • ${progress.stats.draws} R.`;
            setStatus(`${short}. ${REASONS[reason] || ''}`, result === 'win' ? 'win' : result === 'loss' ? 'lose' : '');
            resultTitleEl.textContent = title;
            resultTextEl.textContent = text;
            resultEl.classList.remove('hidden');
            if (result === 'win') sound.win(); else if (result === 'loss') sound.lose(); else sound.draw();
            render();
        }

        // ---- Nowa gra, cofanie, ustawienia ----
        function newGame() {
            token++;
            thinking = false;
            clearTimeout(flashTimer);
            resultEl.classList.add('hidden');

            board = E.startBoard();
            turn = E.WHITE;
            const choice = colorSelect.value;
            playerColor = choice === 'white' ? E.WHITE : choice === 'black' ? E.BLACK : (Math.random() < 0.5 ? E.WHITE : E.BLACK);
            flipped = playerColor === E.BLACK;
            clearSelection();
            lastMove = null;
            history = [];
            sanList = [];
            noProgress = 0;
            repMap = new Map([[E.boardKey(board, turn), 1]]);
            gameOver = false;
            recorded = false;
            legal = E.genMoves(board, turn);
            render();
            updateStatus();
            if (turn !== playerColor) botTurn();
        }

        function undo() {
            if (gameOver || thinking || playerPlies() === 0) return;
            token++;
            do {
                const h = history.pop();
                E.undoMove(board, h.rec);
                noProgress = h.noProgress;
                sanList.pop();
                repMap.set(h.key, Math.max(0, (repMap.get(h.key) || 1) - 1));
                turn = h.side;
            } while (turn !== playerColor && history.length > 0);
            lastMove = history.length ? history[history.length - 1].mv : null;
            clearSelection();
            legal = E.genMoves(board, turn);
            render();
            updateStatus();
            if (turn !== playerColor) botTurn();
        }

        newBtn.addEventListener('click', () => {
            if (inProgress() && !window.confirm('Rozpocząć nową partię? Obecna zostanie przerwana (bez zapisu wyniku).')) return;
            newGame();
        });
        undoBtn.addEventListener('click', undo);
        flipBtn.addEventListener('click', () => { flipped = !flipped; render(); });
        resignBtn.addEventListener('click', () => {
            if (gameOver || history.length === 0) return;
            if (window.confirm('Na pewno poddać partię?')) finish('loss', 'resign');
        });
        document.getElementById('checkersResultAgain').addEventListener('click', newGame);
        document.getElementById('checkersResultClose').addEventListener('click', () => resultEl.classList.add('hidden'));

        levelSelect.value = BG.loadChoice('checkers', 'difficulty', ['easy', 'normal', 'hard'], 'normal');
        colorSelect.value = BG.loadChoice('checkers', 'color', ['white', 'black', 'random'], 'white');
        level = levelSelect.value;
        const showLevelHint = () => { if (levelHintEl) levelHintEl.textContent = LEVEL_HINT[level] || ''; };
        showLevelHint();
        let lastColorChoice = colorSelect.value;

        levelSelect.addEventListener('change', () => {
            level = levelSelect.value;
            BG.saveChoice('checkers', 'difficulty', level);
            showLevelHint();
            renderInfo();
        });
        colorSelect.addEventListener('change', () => {
            if (inProgress() && !window.confirm('Zmiana koloru rozpocznie nową partię. Kontynuować?')) {
                colorSelect.value = lastColorChoice;
                return;
            }
            lastColorChoice = colorSelect.value;
            BG.saveChoice('checkers', 'color', lastColorChoice);
            newGame();
        });

        BG.bindFullscreen(document.getElementById('checkers-game'), document.getElementById('checkersFullscreenBtn'));
        sound.bind(document.getElementById('volume-effects'));
        progress.bindReset(document.getElementById('resetProgressBtn'),
            'Na pewno wyzerować statystyki i osiągnięcia w Warcabach?', render);

        progress.render();
        newGame();
    }

    if (typeof module !== 'undefined' && module.exports) module.exports = Engine;
    if (typeof document !== 'undefined' && document.getElementById('checkersBoard')) initUI();

})();