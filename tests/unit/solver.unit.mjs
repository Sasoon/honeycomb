import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dictionaryWords, loadGame } from './load.mjs';

const G = await loadGame();
const words = dictionaryWords();
const set = new Set(words);
const lex = G.buildLexicon(words);

// Every simple path of touching tiles, checked against the word set
function bruteForce(grid) {
    const best = new Map();
    const walk = path => {
        const word = path.map(c => c.letter).join('').toLowerCase();
        if (word.length >= G.WORD_MIN && set.has(word)) {
            const { total } = G.scoreWord(path.map(c => c.letter), path.filter(c => c.isGem).length);
            best.set(word, Math.max(total, best.get(word) ?? 0));
        }
        for (const c of grid) {
            if (c.letter && !path.includes(c) && G.canExtend(path, c)) walk([...path, c]);
        }
    };
    walk([]);
    return best;
}

function randomBoard(seed, size) {
    const rng = G.createSeededRNG(seed);
    const cells = G.buildBoard().map(c => c.id).sort(() => rng.next() - 0.5).slice(0, size);
    const letters = 'EEEAAAIIOONRRTTLSSUDGBCMPHY';
    return G.boardFromLetters(cells.map(id => {
        const letter = letters[Math.floor(rng.next() * letters.length)];
        return rng.next() < 0.15 ? [id, letter, 1] : [id, letter];
    }));
}

test('findWords matches a brute force search', () => {
    let seen = 0;
    for (let seed = 1; seed <= 40; seed++) {
        const grid = randomBoard(seed, 11);
        const byId = new Map(grid.map(c => [c.id, c]));
        const found = G.findWords(grid, lex);
        assert.deepEqual(
            new Map(found.map(f => [f.word, f.score.total]).sort()),
            new Map([...bruteForce(grid)].sort()));
        for (const f of found) {
            const path = f.cells.map(id => byId.get(id));
            assert.equal(path.map(c => c.letter).join('').toLowerCase(), f.word);
            assert.equal(new Set(f.cells).size, f.cells.length);
            path.slice(1).forEach((c, i) => assert.ok(G.isAdjacent(path[i], c)));
        }
        seen += found.length;
    }
    assert.ok(seen > 200, `only ${seen} words, the boards test too little`);
});

test('bestWord: total, then length, then alphabet', () => {
    const grid = G.boardFromLetters([['o0-0', 'T'], ['o0-1', 'A'], ['o0-2', 'B']]);
    const small = G.buildLexicon(['tab', 'bat']);
    assert.equal(G.bestWord(grid, small).word, 'bat');
    assert.equal(G.bestWord(G.buildBoard(), small), null);
});

test('buildLexicon accepts unsorted input', () => {
    const grid = randomBoard(3, 14);
    assert.deepEqual(G.findWords(grid, G.buildLexicon([...set].reverse())), G.findWords(grid, lex));
});

test('bots are deterministic and their words add up', () => {
    for (const style of ['casual', 'solid', 'expert']) {
        let score = 0;
        const run = G.playBot('2027-03-04', lex, style, 60, t => { score += t.word?.score.total ?? 0; });
        assert.equal(run.score, score);
        assert.deepEqual(G.playBot('2027-03-04', lex, style), run);
    }
    assert.equal(G.playBot('2027-03-04', lex, 'expert', 5).waves, 5);
});

test('daily targets are friendly, rising and repeatable', () => {
    const targets = G.dailyTargets('2027-03-04', lex);
    assert.ok(targets.bronze < targets.silver && targets.silver < targets.gold);
    Object.values(targets).forEach(v => assert.equal(v % 10, 0));
    assert.deepEqual(G.dailyTargets('2027-03-04', lex), targets);
});
