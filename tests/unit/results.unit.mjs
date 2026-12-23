import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dictionaryWords, loadTs } from './load.mjs';

const M = await loadTs(`
    export * from './src/lib/orbit';
    export * from './src/lib/orbitSolver';
    export * from './src/components/orbit/medals';
    export * from './src/components/orbit/turnLog';
    export * from './src/workers/review';
`);
const lex = M.buildLexicon(dictionaryWords());
const targets = { bronze: 100, silver: 200, gold: 300 };

test('medals, the next target and newly won medals', () => {
    assert.equal(M.medalFor(99, targets), null);
    assert.equal(M.medalFor(100, targets), 'bronze');
    assert.equal(M.medalFor(900, targets), 'gold');
    assert.deepEqual(M.nextMedal(272, targets), { medal: 'gold', at: 300 });
    assert.equal(M.nextMedal(300, targets), null);
    assert.equal(M.medalWon(90, 210, targets), 'silver');
    assert.equal(M.medalWon(210, 250, targets), null);
});

test('medal counts skip results without one', () => {
    const results = { a: { medal: 'gold' }, b: {}, c: { medal: 'gold' }, d: { medal: 'bronze' } };
    assert.deepEqual(M.countMedals({ results }), { bronze: 1, silver: 0, gold: 2 });
});

test('a turn record keeps board, gold tiles and the path', () => {
    const grid = M.openingBoard('2027-01-01');
    const cells = grid.filter(c => c.letter).slice(0, 3).reverse().map(c => c.id);
    const { grid: back, played } = M.decodeTurn(M.encodeTurn(grid, cells));
    assert.deepEqual(M.boardLetters(back), M.boardLetters(grid));
    assert.deepEqual(played.map(c => c.id), cells);
    assert.deepEqual(M.decodeTurn(M.encodeTurn(grid, [])).played, []);
});

test('the turn log follows undo and tolerates missing turns', () => {
    const store = new Map();
    globalThis.localStorage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
    const grid = M.openingBoard('s');
    M.logTurn('daily', 's', 2, grid, []);
    M.logTurn('daily', 's', 3, grid, []);
    assert.deepEqual(M.readTurns('daily', 's', 4).map(Boolean), [false, false, true, true]);
    assert.equal(M.readTurns('daily', 's', 3).length, 3);
    M.logTurn('daily', 's', 1, grid, []);
    assert.equal(M.readTurns('daily', 's', 9).length, 2);
    assert.deepEqual(M.readTurns('daily', 'other', 9), []);
    assert.deepEqual(M.readTurns('practice', 's', 9), []);
    delete globalThis.localStorage;
});

test('the review ranks by points left behind and includes a short word', () => {
    const records = [];
    M.playBot('2027-03-10', lex, 'casual', 60, t => records.push(M.encodeTurn(t.grid, t.word?.cells ?? [])));
    const { reviewed, missed } = M.reviewTurns([null, ...records], lex);
    assert.equal(reviewed, records.length);
    assert.equal(missed.length, 3);
    assert.ok(missed.some(m => m.word.length <= 5));
    assert.equal(new Set(missed.map(m => m.word)).size, 3);
    const gaps = missed.map(m => m.points - (m.played?.points ?? 0));
    assert.deepEqual(gaps, [...gaps].sort((a, b) => b - a));
    assert.ok(gaps.every(g => g > 0));
    assert.ok(missed.every(m => m.turn > 1));
});

test('a perfect turn is not listed', () => {
    const grid = M.openingBoard('2027-03-10');
    const best = M.bestWord(grid, lex);
    assert.deepEqual(M.reviewTurns([M.encodeTurn(grid, best.cells)], lex), { reviewed: 1, missed: [] });
});
