/**
 * Szachy: partia z botem na trzech poziomach trudności.
 * Pełne zasady: roszada, bicie w przelocie, promocja, szach, mat, pat, reguła 50 ruchów,
 * trzykrotne powtórzenie i brak materiału. Bot: przeszukiwanie alfa-beta z oceną pozycji.
 * Figury to własne grafiki SVG (bez zewnętrznych plików).
 * Zapis w przeglądarce: endixendi:chess:stats, :ach, :difficulty, :color, :volume.
 * Ładować PO storage.js i boardgames.js.
 */
(function () {
    'use strict';

    // ==========================================================================
    // SILNIK SZACHOWY
    // Plansza: tablica 64 pól, indeks = rząd * 8 + kolumna, rząd 0 = 8. linia (góra), kolumna 0 = linia a.
    // Figury: białe dodatnie, czarne ujemne (1 pion, 2 skoczek, 3 goniec, 4 wieża, 5 hetman, 6 król).
    // Ruch to liczba: z | (na << 6) | (promocja << 12) | (flagi << 16).
    // ==========================================================================
    const P = 1, N = 2, B = 3, R = 4, Q = 5, K = 6;
    const WHITE = 1, BLACK = -1;
    const CR_WK = 1, CR_WQ = 2, CR_BK = 4, CR_BQ = 8;
    const F_CAP = 1, F_EP = 2, F_CASTLE = 4, F_DOUBLE = 8;
    const MATE = 30000;
    const FILES = 'abcdefgh';
    const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

    const DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [-1, 1], [1, -1], [1, 1]];
    const KNIGHT_STEPS = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];

    // Tabele sąsiedztwa liczone raz: skoczek, król i promienie hetmana/wieży/gońca
    const KNIGHT_TO = [], KING_TO = [], RAYS = [];
    for (let sq = 0; sq < 64; sq++) {
        const r = sq >> 3, c = sq & 7;
        KNIGHT_TO[sq] = [];
        KNIGHT_STEPS.forEach(([dr, dc]) => {
            const nr = r + dr, nc = c + dc;
            if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) KNIGHT_TO[sq].push(nr * 8 + nc);
        });
        KING_TO[sq] = [];
        RAYS[sq] = [];
        DIRS.forEach(([dr, dc], d) => {
            const ray = [];
            let nr = r + dr, nc = c + dc;
            while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
                ray.push(nr * 8 + nc);
                nr += dr; nc += dc;
            }
            RAYS[sq][d] = ray;
            if (ray.length) KING_TO[sq].push(ray[0]);
        });
    }

    // Maski praw do roszady: ruch z/na te pola odbiera prawo
    const CASTLE_MASK = new Array(64).fill(15);
    CASTLE_MASK[60] &= ~(CR_WK | CR_WQ);
    CASTLE_MASK[63] &= ~CR_WK;
    CASTLE_MASK[56] &= ~CR_WQ;
    CASTLE_MASK[4] &= ~(CR_BK | CR_BQ);
    CASTLE_MASK[7] &= ~CR_BK;
    CASTLE_MASK[0] &= ~CR_BQ;

    // Ocena: materiał + tablice pól (widok białych, rząd 0 = 8. linia)
    const VALUE = [0, 100, 320, 330, 500, 900, 0];
    const PST = [
        null,
        [ 0,  0,  0,  0,  0,  0,  0,  0, 50, 50, 50, 50, 50, 50, 50, 50, 10, 10, 20, 30, 30, 20, 10, 10,  5,  5, 10, 25, 25, 10,  5,  5,
          0,  0,  0, 20, 20,  0,  0,  0,  5, -5,-10,  0,  0,-10, -5,  5,  5, 10, 10,-20,-20, 10, 10,  5,  0,  0,  0,  0,  0,  0,  0,  0],
        [-50,-40,-30,-30,-30,-30,-40,-50,-40,-20,  0,  0,  0,  0,-20,-40,-30,  0, 10, 15, 15, 10,  0,-30,-30,  5, 15, 20, 20, 15,  5,-30,
         -30,  0, 15, 20, 20, 15,  0,-30,-30,  5, 10, 15, 15, 10,  5,-30,-40,-20,  0,  5,  5,  0,-20,-40,-50,-40,-30,-30,-30,-30,-40,-50],
        [-20,-10,-10,-10,-10,-10,-10,-20,-10,  0,  0,  0,  0,  0,  0,-10,-10,  0,  5, 10, 10,  5,  0,-10,-10,  5,  5, 10, 10,  5,  5,-10,
         -10,  0, 10, 10, 10, 10,  0,-10,-10, 10, 10, 10, 10, 10, 10,-10,-10,  5,  0,  0,  0,  0,  5,-10,-20,-10,-10,-10,-10,-10,-10,-20],
        [ 0,  0,  0,  0,  0,  0,  0,  0,  5, 10, 10, 10, 10, 10, 10,  5, -5,  0,  0,  0,  0,  0,  0, -5, -5,  0,  0,  0,  0,  0,  0, -5,
         -5,  0,  0,  0,  0,  0,  0, -5, -5,  0,  0,  0,  0,  0,  0, -5, -5,  0,  0,  0,  0,  0,  0, -5,  0,  0,  0,  5,  5,  0,  0,  0],
        [-20,-10,-10, -5, -5,-10,-10,-20,-10,  0,  0,  0,  0,  0,  0,-10,-10,  0,  5,  5,  5,  5,  0,-10, -5,  0,  5,  5,  5,  5,  0, -5,
          0,  0,  5,  5,  5,  5,  0, -5,-10,  5,  5,  5,  5,  5,  0,-10,-10,  0,  5,  0,  0,  0,  0,-10,-20,-10,-10, -5, -5,-10,-10,-20],
        [-30,-40,-40,-50,-50,-40,-40,-30,-30,-40,-40,-50,-50,-40,-40,-30,-30,-40,-40,-50,-50,-40,-40,-30,-30,-40,-40,-50,-50,-40,-40,-30,
         -20,-30,-30,-40,-40,-30,-30,-20,-10,-20,-20,-20,-20,-20,-20,-10, 20, 20,  0,  0,  0,  0, 20, 20, 20, 30, 10,  0,  0, 10, 30, 20]
    ];
    const KING_END = [
        -50,-40,-30,-20,-20,-30,-40,-50,-30,-20,-10,  0,  0,-10,-20,-30,-30,-10, 20, 30, 30, 20,-10,-30,-30,-10, 30, 40, 40, 30,-10,-30,
        -30,-10, 30, 40, 40, 30,-10,-30,-30,-10, 20, 30, 30, 20,-10,-30,-30,-30,  0,  0,  0,  0,-30,-30,-50,-30,-30,-30,-30,-30,-30,-50
    ];

    function sqName(sq) { return FILES[sq & 7] + (8 - (sq >> 3)); }

    class Position {
        constructor() {
            this.board = new Int8Array(64);
            this.turn = WHITE;
            this.castling = 0;
            this.ep = -1;
            this.halfmove = 0;
            this.fullmove = 1;
            this.wk = 60;
            this.bk = 4;
            this.stack = [];
        }

        static fromFEN(fen) {
            const pos = new Position();
            const parts = fen.trim().split(/\s+/);
            const rows = parts[0].split('/');
            const map = { p: P, n: N, b: B, r: R, q: Q, k: K };
            for (let r = 0; r < 8; r++) {
                let c = 0;
                for (const ch of rows[r]) {
                    if (ch >= '1' && ch <= '8') { c += Number(ch); continue; }
                    const type = map[ch.toLowerCase()];
                    const color = ch === ch.toLowerCase() ? BLACK : WHITE;
                    const sq = r * 8 + c;
                    pos.board[sq] = color * type;
                    if (type === K) { if (color === WHITE) pos.wk = sq; else pos.bk = sq; }
                    c++;
                }
            }
            pos.turn = parts[1] === 'b' ? BLACK : WHITE;
            const cr = parts[2] || '-';
            pos.castling = (cr.includes('K') ? CR_WK : 0) | (cr.includes('Q') ? CR_WQ : 0) |
                           (cr.includes('k') ? CR_BK : 0) | (cr.includes('q') ? CR_BQ : 0);
            pos.ep = parts[3] && parts[3] !== '-' ? (8 - Number(parts[3][1])) * 8 + FILES.indexOf(parts[3][0]) : -1;
            pos.halfmove = Number(parts[4]) || 0;
            pos.fullmove = Number(parts[5]) || 1;
            return pos;
        }

        // Klucz pozycji do wykrywania powtórzeń (bez liczników ruchów)
        key() {
            let s = '';
            for (let i = 0; i < 64; i++) s += String.fromCharCode(this.board[i] + 70);
            return s + this.turn + this.castling + this.ep;
        }

        isAttacked(sq, by) {
            const b = this.board;
            const r = sq >> 3, c = sq & 7;
            // piony (białe atakują w stronę mniejszych rzędów)
            const pr = by === WHITE ? r + 1 : r - 1;
            if (pr >= 0 && pr < 8) {
                const pawn = by * P;
                if (c > 0 && b[pr * 8 + c - 1] === pawn) return true;
                if (c < 7 && b[pr * 8 + c + 1] === pawn) return true;
            }
            const kn = KNIGHT_TO[sq];
            for (let i = 0; i < kn.length; i++) if (b[kn[i]] === by * N) return true;
            const kg = KING_TO[sq];
            for (let i = 0; i < kg.length; i++) if (b[kg[i]] === by * K) return true;
            for (let d = 0; d < 8; d++) {
                const ray = RAYS[sq][d];
                for (let i = 0; i < ray.length; i++) {
                    const p = b[ray[i]];
                    if (p === 0) continue;
                    if (p * by > 0) {
                        const t = p < 0 ? -p : p;
                        if (t === Q || (d < 4 ? t === R : t === B)) return true;
                    }
                    break;
                }
            }
            return false;
        }

        inCheck(color) {
            return this.isAttacked(color === WHITE ? this.wk : this.bk, -color);
        }

        // Ruchy pseudo-legalne (legalność sprawdza legalMoves). capturesOnly: bicia i promocje na hetmana
        pseudoMoves(capturesOnly) {
            const moves = [];
            const b = this.board;
            const us = this.turn;
            const add = (from, to, promo, flags) => moves.push(from | (to << 6) | (promo << 12) | (flags << 16));

            for (let sq = 0; sq < 64; sq++) {
                const p = b[sq];
                if (p === 0 || p * us < 0) continue;
                const t = p < 0 ? -p : p;

                if (t === P) {
                    const r = sq >> 3, c = sq & 7;
                    const fw = us === WHITE ? -8 : 8;
                    const promoRow = us === WHITE ? 0 : 7;
                    const startRow = us === WHITE ? 6 : 1;
                    const one = sq + fw;
                    if (b[one] === 0) {
                        if ((one >> 3) === promoRow) {
                            add(sq, one, Q, 0);
                            if (!capturesOnly) { add(sq, one, R, 0); add(sq, one, B, 0); add(sq, one, N, 0); }
                        } else if (!capturesOnly) {
                            add(sq, one, 0, 0);
                            if (r === startRow && b[one + fw] === 0) add(sq, one + fw, 0, F_DOUBLE);
                        }
                    }
                    for (let dc = -1; dc <= 1; dc += 2) {
                        const nc = c + dc;
                        if (nc < 0 || nc > 7) continue;
                        const to = one + dc;
                        const tp = b[to];
                        if (tp * us < 0) {
                            if ((to >> 3) === promoRow) {
                                add(sq, to, Q, F_CAP);
                                if (!capturesOnly) { add(sq, to, R, F_CAP); add(sq, to, B, F_CAP); add(sq, to, N, F_CAP); }
                            } else {
                                add(sq, to, 0, F_CAP);
                            }
                        } else if (tp === 0 && to === this.ep) {
                            add(sq, to, 0, F_CAP | F_EP);
                        }
                    }
                } else if (t === N || t === K) {
                    const list = t === N ? KNIGHT_TO[sq] : KING_TO[sq];
                    for (let i = 0; i < list.length; i++) {
                        const to = list[i];
                        const tp = b[to];
                        if (tp === 0) { if (!capturesOnly) add(sq, to, 0, 0); }
                        else if (tp * us < 0) add(sq, to, 0, F_CAP);
                    }
                    if (t === K && !capturesOnly) this.castleMoves(sq, add);
                } else {
                    const d0 = t === B ? 4 : 0;
                    const d1 = t === R ? 4 : 8;
                    for (let d = d0; d < d1; d++) {
                        const ray = RAYS[sq][d];
                        for (let i = 0; i < ray.length; i++) {
                            const to = ray[i];
                            const tp = b[to];
                            if (tp === 0) { if (!capturesOnly) add(sq, to, 0, 0); continue; }
                            if (tp * us < 0) add(sq, to, 0, F_CAP);
                            break;
                        }
                    }
                }
            }
            return moves;
        }

        castleMoves(sq, add) {
            const b = this.board;
            const us = this.turn;
            const enemy = -us;
            if (us === WHITE && sq === 60) {
                if ((this.castling & CR_WK) && b[61] === 0 && b[62] === 0 && b[63] === R &&
                    !this.isAttacked(60, enemy) && !this.isAttacked(61, enemy)) add(60, 62, 0, F_CASTLE);
                if ((this.castling & CR_WQ) && b[59] === 0 && b[58] === 0 && b[57] === 0 && b[56] === R &&
                    !this.isAttacked(60, enemy) && !this.isAttacked(59, enemy)) add(60, 58, 0, F_CASTLE);
            } else if (us === BLACK && sq === 4) {
                if ((this.castling & CR_BK) && b[5] === 0 && b[6] === 0 && b[7] === -R &&
                    !this.isAttacked(4, enemy) && !this.isAttacked(5, enemy)) add(4, 6, 0, F_CASTLE);
                if ((this.castling & CR_BQ) && b[3] === 0 && b[2] === 0 && b[1] === 0 && b[0] === -R &&
                    !this.isAttacked(4, enemy) && !this.isAttacked(3, enemy)) add(4, 2, 0, F_CASTLE);
            }
        }

        makeMove(m) {
            const from = m & 63, to = (m >> 6) & 63, promo = (m >> 12) & 15, flags = m >> 16;
            const b = this.board;
            const us = this.turn;
            const piece = b[from];
            const epSq = to + (us === WHITE ? 8 : -8);
            const captured = (flags & F_EP) ? b[epSq] : b[to];
            this.stack.push({ m, captured, castling: this.castling, ep: this.ep, halfmove: this.halfmove });

            b[to] = piece;
            b[from] = 0;
            if (flags & F_EP) b[epSq] = 0;
            if (promo) b[to] = us * promo;
            if (flags & F_CASTLE) {
                if (to === 62) { b[61] = b[63]; b[63] = 0; }
                else if (to === 58) { b[59] = b[56]; b[56] = 0; }
                else if (to === 6) { b[5] = b[7]; b[7] = 0; }
                else if (to === 2) { b[3] = b[0]; b[0] = 0; }
            }
            const type = piece < 0 ? -piece : piece;
            if (type === K) { if (us === WHITE) this.wk = to; else this.bk = to; }
            this.castling &= CASTLE_MASK[from] & CASTLE_MASK[to];
            this.ep = (flags & F_DOUBLE) ? (from + to) >> 1 : -1;
            this.halfmove = (type === P || captured !== 0) ? 0 : this.halfmove + 1;
            if (us === BLACK) this.fullmove++;
            this.turn = -us;
        }

        unmakeMove() {
            const rec = this.stack.pop();
            const m = rec.m;
            const from = m & 63, to = (m >> 6) & 63, promo = (m >> 12) & 15, flags = m >> 16;
            const b = this.board;
            this.turn = -this.turn;
            const us = this.turn;
            if (us === BLACK) this.fullmove--;
            const piece = promo ? us * P : b[to];
            b[from] = piece;
            if (flags & F_EP) {
                b[to] = 0;
                b[to + (us === WHITE ? 8 : -8)] = rec.captured;
            } else {
                b[to] = rec.captured;
            }
            if (flags & F_CASTLE) {
                if (to === 62) { b[63] = b[61]; b[61] = 0; }
                else if (to === 58) { b[56] = b[59]; b[59] = 0; }
                else if (to === 6) { b[7] = b[5]; b[5] = 0; }
                else if (to === 2) { b[0] = b[3]; b[3] = 0; }
            }
            if ((piece < 0 ? -piece : piece) === K) { if (us === WHITE) this.wk = from; else this.bk = from; }
            this.castling = rec.castling;
            this.ep = rec.ep;
            this.halfmove = rec.halfmove;
        }

        legalMoves(capturesOnly) {
            const us = this.turn;
            const out = [];
            const list = this.pseudoMoves(!!capturesOnly);
            for (let i = 0; i < list.length; i++) {
                this.makeMove(list[i]);
                const ksq = us === WHITE ? this.wk : this.bk;
                if (!this.isAttacked(ksq, -us)) out.push(list[i]);
                this.unmakeMove();
            }
            return out;
        }

        // Ocena z punktu widzenia strony, która ma ruch
        evaluate() {
            const b = this.board;
            let score = 0;
            let phase = 0;
            let wBishops = 0, bBishops = 0;
            for (let sq = 0; sq < 64; sq++) {
                const p = b[sq];
                if (p === 0) continue;
                const t = p < 0 ? -p : p;
                if (t === N || t === B) phase += 1;
                else if (t === R) phase += 2;
                else if (t === Q) phase += 4;
                if (t === B) { if (p > 0) wBishops++; else bBishops++; }
            }
            const endgame = phase <= 8;
            for (let sq = 0; sq < 64; sq++) {
                const p = b[sq];
                if (p === 0) continue;
                const t = p < 0 ? -p : p;
                const table = (t === K && endgame) ? KING_END : PST[t];
                if (p > 0) score += VALUE[t] + table[sq];
                else score -= VALUE[t] + table[sq ^ 56];
            }
            if (wBishops >= 2) score += 30;
            if (bBishops >= 2) score -= 30;
            return this.turn === WHITE ? score : -score;
        }
    }

    // --------------------------------------------------------------------------
    // Wyszukiwanie: negamax z alfa-beta, rozszerzenie szacha, przeszukiwanie bić
    // --------------------------------------------------------------------------
    function moveOrderScore(pos, m) {
        const b = pos.board;
        const from = m & 63, to = (m >> 6) & 63, promo = (m >> 12) & 15, flags = m >> 16;
        let s = 0;
        if (flags & F_CAP) {
            const victim = (flags & F_EP) ? P : Math.abs(b[to]);
            s += 10 * VALUE[victim] - VALUE[Math.abs(b[from])] + 1000;
        }
        if (promo) s += VALUE[promo] + 900;
        return s;
    }

    function orderMoves(pos, moves, first) {
        const scored = moves.map(m => ({ m, s: m === first ? 1e9 : moveOrderScore(pos, m) }));
        scored.sort((a, b) => b.s - a.s);
        return scored.map(x => x.m);
    }

    function quiesce(pos, alpha, beta, ctx, qd) {
        ctx.nodes++;
        if ((ctx.nodes & 1023) === 0 && ctx.canAbort && Date.now() > ctx.deadline) ctx.aborted = true;
        if (ctx.aborted) return 0;
        const stand = pos.evaluate();
        if (qd >= 6) return stand;
        if (stand >= beta) return stand;
        if (stand > alpha) alpha = stand;
        const moves = orderMoves(pos, pos.pseudoMoves(true), 0);
        const us = pos.turn;
        for (let i = 0; i < moves.length; i++) {
            pos.makeMove(moves[i]);
            const ksq = us === WHITE ? pos.wk : pos.bk;
            if (pos.isAttacked(ksq, -us)) { pos.unmakeMove(); continue; }
            const score = -quiesce(pos, -beta, -alpha, ctx, qd + 1);
            pos.unmakeMove();
            if (ctx.aborted) return 0;
            if (score >= beta) return score;
            if (score > alpha) alpha = score;
        }
        return alpha;
    }

    function search(pos, depth, alpha, beta, ply, ctx) {
        ctx.nodes++;
        if ((ctx.nodes & 1023) === 0 && ctx.canAbort && Date.now() > ctx.deadline) ctx.aborted = true;
        if (ctx.aborted) return 0;
        if (pos.halfmove >= 100) return 0;
        const inChk = pos.inCheck(pos.turn);
        if (inChk && ply < 12) depth++;
        if (depth <= 0) return ctx.quiet ? quiesce(pos, alpha, beta, ctx, 0) : pos.evaluate();

        const moves = orderMoves(pos, pos.legalMoves(), 0);
        if (moves.length === 0) return inChk ? -MATE + ply : 0;
        let best = -Infinity;
        for (let i = 0; i < moves.length; i++) {
            pos.makeMove(moves[i]);
            const score = -search(pos, depth - 1, -beta, -alpha, ply + 1, ctx);
            pos.unmakeMove();
            if (ctx.aborted) return 0;
            if (score > best) best = score;
            if (score > alpha) alpha = score;
            if (alpha >= beta) break;
        }
        return best;
    }

    // Poziomy bota: głębokość, limit czasu (ms) i losowy "szum" oceny (słabsza gra)
    // Poziomy: random = szansa na zupełnie losowy ruch, noise = losowe "zaburzenie" oceny ruchów (w setnych pionka),
    // depth = ile półruchów bot liczy naprzód, quiet = czy dokańcza serie bić.
    // easy: gra prawie losowo (ok. 70% ruchów losowych), często wystawia figury i nie pilnuje własnych
    // normal: widzi proste ciosy i odpowiedzi, ale co kilka ruchów się myli
    // hard: głębokie przeszukiwanie bez błędów (limit czasu skraca je na wolnych telefonach)
    // Za mocny bot? Zwiększ random i noise. Za słaby? Zmniejsz.
    const LEVELS = {
        easy:   { depth: 1, time: 400,  noise: 800, random: 0.70, quiet: false },
        normal: { depth: 2, time: 900,  noise: 120, random: 0.12, quiet: true },
        hard:   { depth: 5, time: 1800, noise: 0,   random: 0,    quiet: true }
    };

    function chooseMove(pos, level) {
        const cfg = LEVELS[level] || LEVELS.normal;
        let moves = pos.legalMoves();
        if (moves.length === 0) return 0;
        if (moves.length === 1) return moves[0];
        if (cfg.random && Math.random() < cfg.random) return moves[Math.floor(Math.random() * moves.length)];

        const ctx = { nodes: 0, deadline: Date.now() + cfg.time, canAbort: false, aborted: false, quiet: cfg.quiet !== false };
        let best = orderMoves(pos, moves, 0)[0];
        let bestFirst = best;

        for (let depth = 1; depth <= cfg.depth; depth++) {
            ctx.canAbort = depth > 1;
            ctx.aborted = false;
            moves = orderMoves(pos, moves, bestFirst);
            let alpha = -Infinity;
            let depthBest = moves[0];
            let depthScore = -Infinity;
            for (let i = 0; i < moves.length; i++) {
                pos.makeMove(moves[i]);
                let score = -search(pos, depth - 1, -Infinity, -alpha, 1, ctx);
                pos.unmakeMove();
                if (ctx.aborted) break;
                if (cfg.noise) score += Math.random() * cfg.noise;
                if (score > depthScore) { depthScore = score; depthBest = moves[i]; }
                if (depthScore > alpha && !cfg.noise) alpha = depthScore;
            }
            if (ctx.aborted) break;
            best = depthBest;
            bestFirst = depthBest;
            if (depthScore > MATE - 100) break;
        }
        return best;
    }

    // Liczenie wszystkich ruchów do zadanej głębokości (test poprawności generatora)
    function perft(pos, depth) {
        if (depth === 0) return 1;
        const moves = pos.legalMoves();
        if (depth === 1) return moves.length;
        let n = 0;
        for (let i = 0; i < moves.length; i++) {
            pos.makeMove(moves[i]);
            n += perft(pos, depth - 1);
            pos.unmakeMove();
        }
        return n;
    }

    // Koniec partii: mat, pat, 50 ruchów, brak materiału (powtórzenia liczy gra)
    function insufficientMaterial(pos) {
        const minors = [];
        for (let sq = 0; sq < 64; sq++) {
            const t = Math.abs(pos.board[sq]);
            if (t === 0 || t === K) continue;
            if (t === P || t === R || t === Q) return false;
            minors.push({ t, sq, color: pos.board[sq] > 0 ? WHITE : BLACK });
        }
        if (minors.length <= 1) return true;
        if (minors.length === 2 && minors[0].t === B && minors[1].t === B && minors[0].color !== minors[1].color) {
            const shade = s => ((s >> 3) + (s & 7)) & 1;
            return shade(minors[0].sq) === shade(minors[1].sq);
        }
        return false;
    }

    function gameStatus(pos) {
        const moves = pos.legalMoves();
        if (moves.length === 0) {
            return pos.inCheck(pos.turn)
                ? { over: true, reason: 'checkmate', winner: -pos.turn }
                : { over: true, reason: 'stalemate', winner: 0 };
        }
        if (pos.halfmove >= 100) return { over: true, reason: 'fifty', winner: 0 };
        if (insufficientMaterial(pos)) return { over: true, reason: 'material', winner: 0 };
        return { over: false };
    }

    // Zapis ruchu po polsku: K król, H hetman, W wieża, G goniec, S skoczek
    function toSAN(pos, m) {
        const from = m & 63, to = (m >> 6) & 63, promo = (m >> 12) & 15, flags = m >> 16;
        const letters = ['', '', 'S', 'G', 'W', 'H', 'K'];
        const type = Math.abs(pos.board[from]);
        let san;
        if (flags & F_CASTLE) {
            san = (to & 7) === 6 ? 'O-O' : 'O-O-O';
        } else {
            san = letters[type];
            if (type === P) {
                if (flags & F_CAP) san += FILES[from & 7];
            } else {
                const rivals = pos.legalMoves().filter(o => (o & 63) !== from && ((o >> 6) & 63) === to &&
                    Math.abs(pos.board[o & 63]) === type);
                if (rivals.length) {
                    const sameFile = rivals.some(o => (o & 7) === (from & 7));
                    const sameRank = rivals.some(o => ((o & 63) >> 3) === (from >> 3));
                    if (!sameFile) san += FILES[from & 7];
                    else if (!sameRank) san += (8 - (from >> 3));
                    else san += sqName(from);
                }
            }
            if (flags & F_CAP) san += 'x';
            san += sqName(to);
            if (promo) san += '=' + letters[promo];
        }
        pos.makeMove(m);
        if (pos.inCheck(pos.turn)) san += pos.legalMoves().length ? '+' : '#';
        pos.unmakeMove();
        return san;
    }

    const Engine = {
        Position, START_FEN, WHITE, BLACK, P, N, B, R, Q, K,
        F_CAP, F_EP, F_CASTLE, F_DOUBLE, LEVELS,
        chooseMove, perft, gameStatus, toSAN, sqName
    };


    // ==========================================================================
    // FIGURY: własne grafiki SVG (kolory nadaje chess.css po klasach .w / .b)
    // pf = wypełnienie, pl = obrys, pd = detal (linia), pe = oko skoczka
    // ==========================================================================
    const PIECE_SHAPES = {
        [P]: '<circle class="pf pl" cx="22.5" cy="13.6" r="5.2"/>' +
            '<path class="pf pl" d="M15.6,36.3 C15.6,29.4 18.1,24.8 20.6,22.2 C18.6,21.4 17.4,20 17.4,18.7 H27.6 C27.6,20 26.4,21.4 24.4,22.2 C26.9,24.8 29.4,29.4 29.4,36.3 Z"/>' +
            '<path class="pf pl" d="M10.5,40.5 C10.5,38 12.3,36.3 14.8,36.3 H30.2 C32.7,36.3 34.5,38 34.5,40.5 Z"/>',
        [N]: '<path class="pf pl" d="M33.2,36.3 C33.6,27.2 31.6,18.2 26,12.6 L25.6,7 L21.6,10.6 C18.4,11.9 14.4,15.6 11,22.2 L10.2,25.6 C9.8,27.8 12.3,28.8 14.3,27.7 C16.7,26.4 18.3,24.5 20.3,23.3 C17,27.5 13.6,30.8 13,36.3 Z"/>' +
            '<path class="pd" fill="none" stroke-width="1.6" d="M25.4,10 C28.6,14.4 30.6,19.4 30.6,27"/>' +
            '<circle class="pe" cx="17.6" cy="17.4" r="1.4"/>' +
            '<path class="pf pl" d="M10.5,40.5 C10.5,38 12.3,36.3 14.8,36.3 H30.2 C32.7,36.3 34.5,38 34.5,40.5 Z"/>',
        [B]: '<circle class="pf pl" cx="22.5" cy="8.4" r="2.7"/>' +
            '<path class="pf pl" d="M22.5,11.4 C27.6,15 30.2,19.6 27.9,24.5 C27.3,25.8 26.1,26.9 24.7,27.5 H20.3 C18.9,26.9 17.7,25.8 17.1,24.5 C14.8,19.6 17.4,15 22.5,11.4 Z"/>' +
            '<path class="pd" fill="none" stroke-width="1.8" d="M20,19.6 L25.4,14.6"/>' +
            '<path class="pf pl" d="M19,27.5 H26 C26.5,31.2 28.5,33.6 31,36.3 H14 C16.5,33.6 18.5,31.2 19,27.5 Z"/>' +
            '<path class="pf pl" d="M17.2,27.5 H27.8 V30 H17.2 Z"/>' +
            '<path class="pf pl" d="M10.5,40.5 C10.5,38 12.3,36.3 14.8,36.3 H30.2 C32.7,36.3 34.5,38 34.5,40.5 Z"/>',
        [R]: '<path class="pf pl" d="M12.5,9.6 H17.2 V13.4 H20.6 V9.6 H24.4 V13.4 H27.8 V9.6 H32.5 V17.2 L29.6,19.8 H15.4 L12.5,17.2 Z"/>' +
            '<path class="pf pl" d="M16.2,19.8 H28.8 L30.4,33.4 H14.6 Z"/>' +
            '<path class="pf pl" d="M13.4,33.4 H31.6 V36.3 H13.4 Z"/>' +
            '<path class="pf pl" d="M10.5,40.5 C10.5,38 12.3,36.3 14.8,36.3 H30.2 C32.7,36.3 34.5,38 34.5,40.5 Z"/>',
        [Q]: '<path class="pf pl" d="M12.6,34.2 L9.4,16.2 L14.6,25.2 L15.6,12.2 L19,24.8 L22.5,9.4 L26,24.8 L29.4,12.2 L30.4,25.2 L35.6,16.2 L32.4,34.2 Z"/>' +
            '<circle class="pf pl" cx="9.4" cy="15.2" r="2.1"/>' +
            '<circle class="pf pl" cx="15.6" cy="11.2" r="2.1"/>' +
            '<circle class="pf pl" cx="22.5" cy="8.4" r="2.2"/>' +
            '<circle class="pf pl" cx="29.4" cy="11.2" r="2.1"/>' +
            '<circle class="pf pl" cx="35.6" cy="15.2" r="2.1"/>' +
            '<path class="pf pl" d="M12.6,34.2 H32.4 V36.3 H12.6 Z"/>' +
            '<path class="pf pl" d="M10.5,40.5 C10.5,38 12.3,36.3 14.8,36.3 H30.2 C32.7,36.3 34.5,38 34.5,40.5 Z"/>',
        [K]: '<path class="pf pl" d="M21,3.6 H24 V6.8 H27.2 V9.8 H24 V13.2 H21 V9.8 H17.8 V6.8 H21 Z"/>' +
            '<path class="pf pl" d="M22.5,13.2 C28.8,13.2 33.6,16.8 34.2,22.8 C34.5,27 32.2,30.2 32.6,34.2 H12.4 C12.8,30.2 10.5,27 10.8,22.8 C11.4,16.8 16.2,13.2 22.5,13.2 Z"/>' +
            '<path class="pd" fill="none" stroke-width="1.6" d="M14.6,24.2 H30.4"/>' +
            '<path class="pf pl" d="M12.4,34.2 H32.6 V36.3 H12.4 Z"/>' +
            '<path class="pf pl" d="M10.5,40.5 C10.5,38 12.3,36.3 14.8,36.3 H30.2 C32.7,36.3 34.5,38 34.5,40.5 Z"/>'
    };
    const PIECE_SVG = {};
    function pieceSVG(type) {
        if (!PIECE_SVG[type]) {
            PIECE_SVG[type] = '<svg class="chess-svg" viewBox="2.5 1.5 40 40" aria-hidden="true" focusable="false">' +
                PIECE_SHAPES[type] + '</svg>';
        }
        return PIECE_SVG[type];
    }

    // ==========================================================================
    // INTERFEJS GRY
    // ==========================================================================
    function initUI() {
        const BG = window.BoardGames;
        const E = Engine;

        const boardEl = document.getElementById('chessBoard');
        const statusEl = document.getElementById('chessStatus');
        const movesEl = document.getElementById('chessMoves');
        const topInfoEl = document.getElementById('chessTopInfo');
        const bottomInfoEl = document.getElementById('chessBottomInfo');
        const resultEl = document.getElementById('chessResult');
        const resultTitleEl = document.getElementById('chessResultTitle');
        const resultTextEl = document.getElementById('chessResultText');
        const promoEl = document.getElementById('chessPromotion');
        const promoChoicesEl = document.getElementById('chessPromotionChoices');
        const newBtn = document.getElementById('chessNewBtn');
        const undoBtn = document.getElementById('chessUndoBtn');
        const flipBtn = document.getElementById('chessFlipBtn');
        const resignBtn = document.getElementById('chessResignBtn');
        const levelSelect = document.getElementById('levelSelect');
        const colorSelect = document.getElementById('colorSelect');

        const NAMES = ['', 'pion', 'skoczek', 'goniec', 'wieża', 'hetman', 'król'];
        const LEVEL_LABEL = { easy: 'Łatwy', normal: 'Normalny', hard: 'Trudny' };
        const LEVEL_HINT = {
            easy: 'Łatwy: bot gra prawie losowo, często wystawia figury i nie pilnuje własnych. Dobry na naukę.',
            normal: 'Normalny: bot widzi proste ciosy i Twoje odpowiedzi, ale co kilka ruchów się myli.',
            hard: 'Trudny: bot liczy kilka ruchów naprzód i prawie się nie myli. Na wolnym telefonie myśli do 2 sekund.'
        };
        const levelHintEl = document.getElementById('levelHint');
        const showLevelHint = () => { if (levelHintEl) levelHintEl.textContent = LEVEL_HINT[level] || ''; };
        const REASONS = {
            checkmate: 'Szach mat.',
            stalemate: 'Pat: brak legalnych ruchów, ale król nie jest szachowany.',
            fifty: 'Reguła 50 ruchów bez bicia i ruchu pionem.',
            material: 'Za mało materiału, żeby dać mata.',
            repetition: 'Trzykrotne powtórzenie pozycji.',
            resign: 'Poddanie partii.'
        };

        // Osiągnięcia (zapis: endixendi:chess:ach, statystyki: endixendi:chess:stats)
        const progress = BG.createProgress({
            key: 'chess',
            achievements: [
                { id: 'firstWin',  icon: '🏆', name: 'Pierwsza wygrana',   desc: 'Wygraj partię z botem.' },
                { id: 'winNormal', icon: '🎯', name: 'Rozsądny rywal',     desc: 'Wygraj na poziomie Normalnym lub Trudnym.' },
                { id: 'winHard',   icon: '👑', name: 'Mistrz szachownicy', desc: 'Wygraj na poziomie Trudnym.' },
                { id: 'castle',    icon: '🏰', name: 'Bezpieczny król',    desc: 'Wykonaj roszadę.' },
                { id: 'promote',   icon: '♛',  name: 'Nowy hetman',        desc: 'Wypromuj pionka.' },
                { id: 'enpassant', icon: '👻', name: 'W przelocie',        desc: 'Wykonaj bicie w przelocie.' },
                { id: 'fastMate',  icon: '⚡', name: 'Szybki mat',         desc: 'Wygraj matem w maksymalnie 25 ruchach.' },
                { id: 'wins10',    icon: '🎖️', name: 'Weteran',            desc: 'Wygraj 10 partii.', goal: 10,
                  progress: () => progress.stats.wins, hint: (v, g) => `Wygrane: ${v} / ${g}` }
            ]
        });
        const sound = BG.createSound('chess');

        // Stan partii
        let pos, playerColor = E.WHITE, level = 'normal', flipped = false;
        let selected = -1, targets = [], legal = [], lastMove = 0;
        let moveHistory = [], sanList = [], keyStack = [], repMap = new Map();
        let gameOver = false, thinking = false, recorded = false, token = 0;
        // Minimalny odstęp między dźwiękiem Twojego ruchu a ruchem bota (ms), żeby dźwięki nie nakładały się na siebie
        const BOT_MIN_GAP = 550;
        let lastSoundAt = 0;
        let pendingPromo = null;

        // ---- Budowa planszy (64 przyciski) ----
        const cells = [];
        for (let d = 0; d < 64; d++) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'bg-sq';
            const piece = document.createElement('span');
            piece.className = 'chess-piece';
            btn.appendChild(piece);
            let fileLabel = null, rankLabel = null;
            if (d >= 56) {
                fileLabel = document.createElement('span');
                fileLabel.className = 'bg-coord bg-coord-f';
                btn.appendChild(fileLabel);
            }
            if (d % 8 === 0) {
                rankLabel = document.createElement('span');
                rankLabel.className = 'bg-coord bg-coord-r';
                btn.appendChild(rankLabel);
            }
            btn.addEventListener('click', () => onSquare(flipped ? 63 - d : d));
            boardEl.appendChild(btn);
            cells.push({ btn, piece, fileLabel, rankLabel });
        }

        // ---- Okno wyboru figury przy promocji ----
        [E.Q, E.R, E.B, E.N].forEach(type => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'bg-promo-btn';
            b.dataset.type = type;
            b.setAttribute('aria-label', NAMES[type]);
            const g = document.createElement('span');
            g.className = 'chess-piece';
            g.innerHTML = pieceSVG(type);
            b.appendChild(g);
            b.addEventListener('click', () => choosePromotion(type));
            promoChoicesEl.appendChild(b);
        });

        // ---- Pomocnicze ----
        const playerPlies = () => (playerColor === E.WHITE ? Math.ceil(sanList.length / 2) : Math.floor(sanList.length / 2));
        const inProgress = () => !gameOver && playerPlies() > 0;

        function refreshLegal() {
            legal = pos.legalMoves();
        }

        function squareLabel(sq) {
            const p = pos.board[sq];
            const name = E.sqName(sq);
            if (!p) return name + ', puste pole';
            return `${name}, ${p > 0 ? 'biały' : 'czarny'} ${NAMES[Math.abs(p)]}`;
        }

        // ---- Rysowanie ----
        function render() {
            const b = pos.board;
            const checkSq = pos.inCheck(pos.turn) ? (pos.turn === E.WHITE ? pos.wk : pos.bk) : -1;
            const hint = new Map();
            targets.forEach(m => hint.set((m >> 6) & 63, m));
            const lastFrom = lastMove ? lastMove & 63 : -1;
            const lastTo = lastMove ? (lastMove >> 6) & 63 : -1;

            for (let d = 0; d < 64; d++) {
                const sq = flipped ? 63 - d : d;
                const cell = cells[d];
                const p = b[sq];
                const dark = ((sq >> 3) + (sq & 7)) & 1;
                let cls = 'bg-sq' + (dark ? ' dark' : '');
                if (sq === lastFrom || sq === lastTo) cls += ' last';
                if (sq === selected) cls += ' sel';
                if (sq === checkSq) cls += ' check';
                if (hint.has(sq)) cls += ' hint' + ((hint.get(sq) >> 16) & E.F_CAP ? ' cap' : '');
                cell.btn.className = cls;
                cell.btn.setAttribute('aria-label', squareLabel(sq));
                const pkey = p ? (p > 0 ? 'w' : 'b') + Math.abs(p) : '';
                if (cell.pkey !== pkey) {
                    cell.pkey = pkey;
                    cell.piece.innerHTML = p ? pieceSVG(Math.abs(p)) : '';
                    cell.piece.className = 'chess-piece' + (p > 0 ? ' w' : p < 0 ? ' b' : '');
                }
                if (cell.fileLabel) cell.fileLabel.textContent = E.sqName(sq)[0];
                if (cell.rankLabel) cell.rankLabel.textContent = 8 - (sq >> 3);
            }
            renderInfo();
            renderMoves();
            updateButtons();
        }

        function material(color) {
            const val = [0, 1, 3, 3, 5, 9, 0];
            let s = 0;
            for (let sq = 0; sq < 64; sq++) {
                const p = pos.board[sq];
                if (p * color > 0) s += val[Math.abs(p)];
            }
            return s;
        }

        function fillInfo(el, color) {
            el.innerHTML = '';
            const name = document.createElement('span');
            name.className = 'bg-player-name';
            const side = color === E.WHITE ? 'białe' : 'czarne';
            name.textContent = (color === playerColor ? 'Ty' : `Bot (${LEVEL_LABEL[level]})`) + ` · ${side}`;
            el.appendChild(name);

            // Zbite figury przeciwnika (brakujące na planszy względem pozycji startowej)
            const start = [0, 8, 2, 2, 2, 1, 0];
            const present = [0, 0, 0, 0, 0, 0, 0];
            for (let sq = 0; sq < 64; sq++) {
                const p = pos.board[sq];
                if (p * color < 0) present[Math.abs(p)]++;
            }
            const caps = document.createElement('span');
            caps.className = 'bg-captured';
            [E.Q, E.R, E.B, E.N, E.P].forEach(t => {
                const n = Math.max(0, start[t] - present[t]);
                for (let i = 0; i < n; i++) {
                    const g = document.createElement('span');
                    g.className = 'chess-cap ' + (color === E.WHITE ? 'b' : 'w');
                    g.innerHTML = pieceSVG(t);
                    caps.appendChild(g);
                }
            });
            el.appendChild(caps);

            const adv = material(color) - material(-color);
            if (adv > 0) {
                const a = document.createElement('span');
                a.className = 'bg-adv';
                a.textContent = '+' + adv;
                el.appendChild(a);
            }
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
            const chk = pos.inCheck(pos.turn);
            setStatus(chk ? 'Szach! Twój ruch.' : 'Twój ruch.', chk ? 'warn' : '');
        }

        function updateButtons() {
            undoBtn.disabled = gameOver || thinking || playerPlies() === 0;
            resignBtn.disabled = gameOver || sanList.length === 0;
        }

        // ---- Ruchy ----
        function clearSelection() {
            selected = -1;
            targets = [];
        }

        function onSquare(sq) {
            if (gameOver || thinking || pendingPromo || pos.turn !== playerColor) return;
            const p = pos.board[sq];

            if (p * playerColor > 0) {
                if (sq === selected) { clearSelection(); }
                else {
                    selected = sq;
                    targets = legal.filter(m => (m & 63) === sq);
                }
                render();
                return;
            }
            if (selected === -1) return;

            const options = targets.filter(m => ((m >> 6) & 63) === sq);
            if (options.length === 0) { clearSelection(); render(); return; }
            if (options.length > 1) { openPromotion(options); return; }
            commitMove(options[0], false);
        }

        function openPromotion(options) {
            pendingPromo = options;
            promoChoicesEl.querySelectorAll('.chess-piece').forEach(g => {
                g.className = 'chess-piece ' + (playerColor === E.WHITE ? 'w' : 'b');
            });
            promoEl.classList.remove('hidden');
        }

        function closePromotion() {
            pendingPromo = null;
            promoEl.classList.add('hidden');
        }

        function choosePromotion(type) {
            if (!pendingPromo) return;
            const m = pendingPromo.find(o => ((o >> 12) & 15) === type);
            closePromotion();
            if (m) commitMove(m, false);
        }

        function commitMove(m, byBot) {
            const san = E.toSAN(pos, m);
            const flags = m >> 16;
            const promo = (m >> 12) & 15;

            pos.makeMove(m);
            const key = pos.key();
            keyStack.push(key);
            repMap.set(key, (repMap.get(key) || 0) + 1);
            moveHistory.push(m);
            sanList.push(san);
            lastMove = m;
            clearSelection();

            if (!byBot) {
                if (flags & E.F_CASTLE) progress.unlock('castle');
                if (promo) progress.unlock('promote');
                if (flags & E.F_EP) progress.unlock('enpassant');
            }

            const status = E.gameStatus(pos);
            const givesCheck = pos.inCheck(pos.turn);
            lastSoundAt = performance.now();
            if (givesCheck && !status.over) sound.check();
            else if (promo) sound.promote();
            else if (flags & E.F_CAP) sound.capture();
            else sound.move();

            refreshLegal();
            render();

            if (status.over) { finishFromStatus(status); return; }
            if (repMap.get(key) >= 3) { finish('draw', 'repetition'); return; }

            updateStatus();
            if (pos.turn !== playerColor) botTurn();
        }

        function botTurn() {
            thinking = true;
            const myToken = token;
            updateStatus();
            updateButtons();
            // Najpierw pozwalamy przeglądarce narysować komunikat "Bot myśli…"
            requestAnimationFrame(() => setTimeout(() => {
                if (myToken !== token) return;
                const m = E.chooseMove(pos, level);
                if (myToken !== token) return;
                if (!m) { thinking = false; return; }
                // Bot odpowiada dopiero po krótkiej przerwie od dźwięku Twojego ruchu
                const wait = Math.max(0, BOT_MIN_GAP - (performance.now() - lastSoundAt));
                setTimeout(() => {
                    if (myToken !== token) return;
                    thinking = false;
                    commitMove(m, true);
                }, wait);
            }, 30));
        }

        // ---- Koniec partii ----
        function finishFromStatus(status) {
            if (status.winner === 0) finish('draw', status.reason);
            else finish(status.winner === playerColor ? 'win' : 'loss', status.reason);
        }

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
                    if (reason === 'checkmate' && playerPlies() <= 25) progress.unlock('fastMate');
                    if (progress.stats.wins >= 10) progress.unlock('wins10');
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
            closePromotion();
            resultEl.classList.add('hidden');

            pos = E.Position.fromFEN(E.START_FEN);
            const choice = colorSelect.value;
            playerColor = choice === 'white' ? E.WHITE : choice === 'black' ? E.BLACK : (Math.random() < 0.5 ? E.WHITE : E.BLACK);
            flipped = playerColor === E.BLACK;
            clearSelection();
            lastMove = 0;
            moveHistory = [];
            sanList = [];
            const key = pos.key();
            keyStack = [key];
            repMap = new Map([[key, 1]]);
            gameOver = false;
            recorded = false;
            refreshLegal();
            render();
            updateStatus();
            if (pos.turn !== playerColor) botTurn();
        }

        function undo() {
            if (gameOver || thinking || playerPlies() === 0) return;
            token++;
            closePromotion();
            do {
                pos.unmakeMove();
                sanList.pop();
                moveHistory.pop();
                const k = keyStack.pop();
                repMap.set(k, Math.max(0, (repMap.get(k) || 1) - 1));
            } while (pos.turn !== playerColor && sanList.length > 0);
            lastMove = moveHistory.length ? moveHistory[moveHistory.length - 1] : 0;
            clearSelection();
            refreshLegal();
            render();
            updateStatus();
            if (pos.turn !== playerColor) botTurn();
        }

        newBtn.addEventListener('click', () => {
            if (inProgress() && !window.confirm('Rozpocząć nową partię? Obecna zostanie przerwana (bez zapisu wyniku).')) return;
            newGame();
        });
        undoBtn.addEventListener('click', undo);
        flipBtn.addEventListener('click', () => { flipped = !flipped; render(); });
        resignBtn.addEventListener('click', () => {
            if (gameOver || sanList.length === 0) return;
            if (window.confirm('Na pewno poddać partię?')) finish('loss', 'resign');
        });
        document.getElementById('chessResultAgain').addEventListener('click', newGame);
        document.getElementById('chessResultClose').addEventListener('click', () => resultEl.classList.add('hidden'));
        document.getElementById('chessPromotionCancel').addEventListener('click', () => { closePromotion(); render(); });
        document.addEventListener('keydown', e => {
            if (e.key === 'Escape' && pendingPromo) { closePromotion(); render(); }
        });

        levelSelect.value = BG.loadChoice('chess', 'difficulty', ['easy', 'normal', 'hard'], 'normal');
        colorSelect.value = BG.loadChoice('chess', 'color', ['white', 'black', 'random'], 'white');
        level = levelSelect.value;
        showLevelHint();
        let lastColorChoice = colorSelect.value;

        levelSelect.addEventListener('change', () => {
            level = levelSelect.value;
            BG.saveChoice('chess', 'difficulty', level);
            showLevelHint();
            renderInfo();
        });
        colorSelect.addEventListener('change', () => {
            if (inProgress() && !window.confirm('Zmiana koloru rozpocznie nową partię. Kontynuować?')) {
                colorSelect.value = lastColorChoice;
                return;
            }
            lastColorChoice = colorSelect.value;
            BG.saveChoice('chess', 'color', lastColorChoice);
            newGame();
        });

        BG.bindFullscreen(document.getElementById('chess-game'), document.getElementById('chessFullscreenBtn'));
        sound.bind(document.getElementById('volume-effects'));
        progress.bindReset(document.getElementById('resetProgressBtn'),
            'Na pewno wyzerować statystyki i osiągnięcia w Szachach?', render);

        progress.render();
        newGame();
    }

    if (typeof module !== 'undefined' && module.exports) module.exports = Engine;
    if (typeof document !== 'undefined' && document.getElementById('chessBoard')) initUI();

})();