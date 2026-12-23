// Orbit solver: finds every word on a board, and plays whole dailies with
// bots. Pure and browser-safe; all the rules come from orbit.ts.
import type { HexCell } from '../components/HexGrid';
import {
    RING_OFFSETS,
    SEED_TILES,
    WORD_MIN,
    buildBoard,
    clearAndSettle,
    hashSeed,
    isAdjacent,
    lengthMult,
    letterValue,
    orbitFlood,
    outSpelled,
    placementRng,
    scoreWord,
    waveSize,
    waveTag,
    waveTiles,
    type WordScore,
} from './orbit';
import { createSeededRNG, type SeededRNG } from './seededRNG';

// ---------- lexicon ----------

// A trie in two flat arrays. Node 0 is the root; the children of a node sit
// next to each other in letter order. mask: bits 0-25 say which letters have
// a child, bit 26 marks the end of a word
export interface Lexicon {
    mask: Uint32Array;
    first: Uint32Array;
}

const END = 1 << 26;
const A = 97;

export function buildLexicon(words: Iterable<string>): Lexicon {
    const list: string[] = [];
    let sorted = true;
    for (const w of words) {
        if (!/^[a-z]+$/.test(w)) continue;
        if (list.length && w < list[list.length - 1]) sorted = false;
        list.push(w);
    }
    if (!sorted) list.sort();

    // In sorted order each word adds one node per letter past the prefix it
    // shares with the word before. Numbering the nodes depth by depth keeps
    // every node's children together
    const shared = new Uint8Array(list.length);
    const perDepth: number[] = [];
    let prev = '';
    list.forEach((w, i) => {
        let n = 0;
        while (n < prev.length && prev[n] === w[n]) n++;
        shared[i] = n;
        for (let d = n; d < w.length; d++) perDepth[d] = (perDepth[d] ?? 0) + 1;
        prev = w;
    });
    const next: number[] = [];
    let size = 1;
    perDepth.forEach((count, d) => { next[d] = size; size += count; });

    const mask = new Uint32Array(size);
    const first = new Uint32Array(size);
    const stack = [0];
    list.forEach((w, i) => {
        for (let d = shared[i]; d < w.length; d++) {
            const node = next[d]++;
            const parent = stack[d];
            mask[parent] |= 1 << (w.charCodeAt(d) - A);
            if (!first[parent]) first[parent] = node;
            stack[d + 1] = node;
        }
        mask[stack[w.length]] |= END;
    });
    return { mask, first };
}

const bitCount = (v: number) => {
    v -= (v >>> 1) & 0x55555555;
    v = (v & 0x33333333) + ((v >>> 2) & 0x33333333);
    return Math.imul((v + (v >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24;
};

// ---------- search ----------

export interface FoundWord {
    word: string;
    cells: string[];
    score: WordScore;
}

const byValue = (a: FoundWord, b: FoundWord) =>
    b.score.total - a.score.total || b.word.length - a.word.length || (a.word < b.word ? -1 : a.word > b.word ? 1 : 0);

// Every distinct word on the board with its best-scoring path, best first
export function findWords(grid: HexCell[], lex: Lexicon): FoundWord[] {
    const tiles = grid.filter(c => c.letter);
    const neighbours = tiles.map(a => tiles.flatMap((b, i) => (isAdjacent(a, b) ? [i] : [])));
    const codes = tiles.map(c => c.letter.charCodeAt(0) - 65);
    const values = tiles.map(c => letterValue(c.letter));
    const found = new Map<number, { total: number; path: number[]; gems: number }>();
    const path: number[] = [];
    const used = tiles.map(() => false);

    const walk = (i: number, parent: number, sum: number, gems: number) => {
        const m = lex.mask[parent];
        const bit = 1 << codes[i];
        if (!(m & bit)) return;
        const node = lex.first[parent] + bitCount(m & (bit - 1));
        used[i] = true;
        path.push(i);
        const s = sum + values[i];
        const g = gems + (tiles[i].isGem ? 1 : 0);
        if (lex.mask[node] & END && path.length >= WORD_MIN) {
            const total = s * lengthMult(path.length) * 2 ** g;
            const old = found.get(node);
            if (!old || total > old.total) found.set(node, { total, path: [...path], gems: g });
        }
        for (const n of neighbours[i]) if (!used[n]) walk(n, node, s, g);
        path.pop();
        used[i] = false;
    };
    tiles.forEach((_, i) => walk(i, 0, 0, 0));

    return [...found.values()].map(({ path: p, gems }) => {
        const letters = p.map(i => tiles[i].letter);
        return {
            word: letters.join('').toLowerCase(),
            cells: p.map(i => tiles[i].id),
            score: scoreWord(letters, gems),
        };
    }).sort(byValue);
}

// Highest total, then longest, then alphabetical
export const bestWord = (grid: HexCell[], lex: Lexicon): FoundWord | null => findWords(grid, lex)[0] ?? null;

// ---------- spins ----------

// Every legal spin (same conditions as arming a pivot in the game) with its board
export function spins(grid: HexCell[]): Array<{ pivot: string; board: HexCell[] }> {
    const byPos = new Map(grid.map((c, i) => [`${c.position.row},${c.position.col}`, i]));
    const all: Array<{ pivot: string; board: HexCell[] }> = [];
    for (const pivot of grid) {
        if (!pivot.letter) continue;
        const ring = RING_OFFSETS.flatMap(([dr, dc]) => byPos.get(`${pivot.position.row + dr},${pivot.position.col + dc}`) ?? []);
        if (ring.length < 3 || new Set(ring.map(i => grid[i].letter)).size < 2) continue;
        for (let k = 1; k < ring.length; k++) {
            const board = [...grid];
            let changed = false;
            ring.forEach((src, i) => {
                const dst = ring[(i + k) % ring.length];
                const { letter, isGem, isPlaced } = grid[src];
                if (grid[dst].letter !== letter || !!grid[dst].isGem !== !!isGem) changed = true;
                board[dst] = { ...grid[dst], letter, isGem, isPlaced };
            });
            if (changed) all.push({ pivot: pivot.id, board });
        }
    }
    return all;
}

export const spunBoards = (grid: HexCell[]): HexCell[][] => spins(grid).map(s => s.board);

// ---------- bots ----------

// casual: 3-5 letters, knows part of the list, often settles for less.
// solid: up to 6 letters, knows most common lengths, has an eye for space.
// expert: the whole list, greedy on score with survival in mind.
// spinner: expert that also tries the free spin every turn (slow)
export type BotStyle = 'casual' | 'solid' | 'expert' | 'spinner';

interface Profile {
    // Percent of the words of each length (from 3 up) the bot knows. The list
    // has no frequency data, so a hash of the word stands in for "common"
    knows: number[];
    // Picks at random among this many of its best options
    choices: number;
    // Points one extra tile cleared is worth to it when the board is crowded
    survival: number;
}

const EXPERT: Profile = { knows: Array(17).fill(100), choices: 1, survival: 12 };
const PROFILES: Record<BotStyle, Profile> = {
    casual: { knows: [70, 50, 30], choices: 4, survival: 2 },
    solid: { knows: [90, 80, 60, 35], choices: 2, survival: 6 },
    expert: EXPERT,
    spinner: EXPERT,
};

// variant: the same kind of player with another vocabulary
const knows = (p: Profile, word: string, variant: number) =>
    hashSeed(`know|${variant}|${word}`) % 100 < (p.knows[word.length - WORD_MIN] ?? 0);

// The bot's ranked options on one board
function options(grid: HexCell[], lex: Lexicon, p: Profile, size: number, variant: number) {
    const filled = grid.reduce((n, c) => n + (c.letter ? 1 : 0), 0);
    // Space matters little on an open board and a lot on a crowded one
    const weight = filled >= 12 ? p.survival : filled >= 9 ? p.survival / 2 : p.survival / 6;
    return findWords(grid, lex)
        .filter(f => knows(p, f.word, variant))
        .map(f => ({
            found: f,
            value: f.score.total + weight * (f.word.length + (outSpelled(f.word.length, size) ? 1 : 0)),
        }))
        .sort((a, b) => b.value - a.value);
}

function choose(grid: HexCell[], lex: Lexicon, style: BotStyle, size: number, variant: number, rng: SeededRNG) {
    const p = PROFILES[style];
    let board = grid;
    let ranked = options(grid, lex, p, size, variant);
    if (style === 'spinner') {
        for (const spun of spunBoards(grid)) {
            const other = options(spun, lex, p, size, variant);
            if (other.length && (!ranked.length || other[0].value > ranked[0].value)) {
                board = spun;
                ranked = other;
            }
        }
    }
    const n = Math.min(p.choices, ranked.length);
    // With nothing to play the spin is pointless, so keep the board as it was
    return n ? { board, word: ranked[Math.floor(rng.next() * n)].found } : { board: grid, word: null };
}

export interface BotTurn {
    // The board and wave size the bot was looking at, before any spin
    grid: HexCell[];
    size: number;
    word: FoundWord | null;
}

export const openingBoard = (seed: string): HexCell[] =>
    orbitFlood(buildBoard(), waveTiles(seed, 'seed', SEED_TILES), placementRng(seed, 'seed')).newGrid;

// One daily from the opening board until the flood wins, turn for turn as
// OrbitGame plays it
export function playBot(
    seed: string,
    lex: Lexicon,
    style: BotStyle,
    maxWaves = 60,
    onTurn?: (turn: BotTurn) => void
): { score: number; waves: number; words: string[] } {
    return play(seed, lex, style, 0, maxWaves, onTurn);
}

function play(
    seed: string,
    lex: Lexicon,
    style: BotStyle,
    variant: number,
    maxWaves: number,
    onTurn?: (turn: BotTurn) => void
) {
    const rng = createSeededRNG(hashSeed(`${seed}|bot|${style}|${variant}`));
    let grid = openingBoard(seed);
    let score = 0;
    let waves = 0;
    const words: string[] = [];
    while (waves < maxWaves) {
        const size = waveSize(waves, 0);
        const { board, word } = choose(grid, lex, style, size, variant, rng);
        onTurn?.({ grid, size, word });
        let incoming = size;
        grid = board;
        if (word) {
            if (outSpelled(word.cells.length, size)) incoming--;
            score += word.score.total;
            words.push(word.word);
            grid = clearAndSettle(grid, word.cells).newGrid;
        }
        const tag = waveTag(waves);
        const flood = orbitFlood(grid, waveTiles(seed, tag, incoming), placementRng(seed, tag));
        grid = flood.newGrid;
        waves++;
        if (flood.unplaced.length) break;
    }
    return { score, waves, words };
}

// ---------- medal targets ----------

// Par for a seed is what casual and solid bots average on it, so an unlucky
// daily asks for less. One run is mostly luck, hence several vocabularies each
const PAR_STYLES: BotStyle[] = ['casual', 'solid'];
const PAR_VARIANTS = 6;
// Medal thresholds in tenths of par. People spin and the par bots do not,
// which is why gold sits well above them
const MEDAL_TENTHS = { bronze: 8, silver: 15, gold: 25 };

export function dailyTargets(seed: string, lex: Lexicon): { bronze: number; silver: number; gold: number } {
    let total = 0;
    for (const style of PAR_STYLES) {
        for (let v = 0; v < PAR_VARIANTS; v++) total += play(seed, lex, style, v, 60).score;
    }
    // Integer arithmetic up to the last division, so every engine agrees
    const runs = PAR_STYLES.length * PAR_VARIANTS;
    const medal = (tenths: number) => Math.max(1, Math.round((total * tenths) / (runs * 100))) * 10;
    const bronze = medal(MEDAL_TENTHS.bronze);
    const silver = Math.max(medal(MEDAL_TENTHS.silver), bronze + 10);
    return { bronze, silver, gold: Math.max(medal(MEDAL_TENTHS.gold), silver + 10) };
}
