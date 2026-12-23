import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadGame } from './load.mjs';

const G = await loadGame();

const tile = (letter, gem = false) => ({ letter, gem });
const tiles = n => Array.from({ length: n }, () => tile('A'));
const filled = grid => grid.filter(c => c.letter);
const board = letters => G.boardFromLetters(letters);
const fillRows = rows => board(G.buildBoard().filter(c => rows.includes(c.position.row)).map(c => [c.id, 'E']));

test('flood sinks each tile to the deepest reachable cell', () => {
    const { newGrid, paths, unplaced } = G.orbitFlood(G.buildBoard(), [tile('Q', true)], G.createSeededRNG(1));
    assert.equal(unplaced.length, 0);
    const [landed] = filled(newGrid);
    assert.equal(landed.position.row, G.ROW_COUNTS.length - 1);
    assert.equal(landed.letter, 'Q');
    assert.equal(landed.isGem, true);
    const byId = new Map(newGrid.map(c => [c.id, c]));
    const path = paths[landed.id].map(id => byId.get(id));
    assert.deepEqual(path.map(c => c.position.row), [0, 1, 2, 3, 4]);
    path.slice(1).forEach((c, i) => assert.ok(G.isAdjacent(path[i], c)));
});

test('a full top row lets nothing in', () => {
    const grid = fillRows([0]);
    const { newGrid, unplaced } = G.orbitFlood(grid, tiles(2), G.createSeededRNG(1));
    assert.equal(unplaced.length, 2);
    assert.equal(filled(newGrid).length, filled(grid).length);
});

test('overflowCount counts the tiles without room', () => {
    assert.equal(G.overflowCount(G.buildBoard(), G.BOARD_CELLS), 0);
    assert.equal(G.overflowCount(G.buildBoard(), G.BOARD_CELLS + 2), 2);
    assert.equal(G.overflowCount(fillRows([1, 2, 3, 4]), 5), 2);
    assert.equal(G.overflowCount(fillRows([0]), 3), 3);
});

test('clearAndSettle drops tiles and keeps them gold', () => {
    const grid = board([['o0-0', 'A', 1], ['o4-0', 'B']]);
    const { newGrid, moveSources } = G.clearAndSettle(grid, ['o4-0']);
    const [only, ...rest] = filled(newGrid);
    assert.equal(rest.length, 0);
    assert.equal(only.letter, 'A');
    assert.equal(only.isGem, true);
    assert.equal(only.position.row, G.ROW_COUNTS.length - 1);
    assert.equal(moveSources.get(only.id), 'o0-0');
    assert.equal(filled(grid).length, 2, 'the input board is untouched');
});

test('wave tiles are deterministic and prefix-stable', async () => {
    // A second module instance has its own stream cache
    const other = await loadGame();
    for (const tag of ['seed', 'w0', 'w7']) {
        const long = G.waveTiles('2027-03-04', tag, 12);
        assert.deepEqual(other.waveTiles('2027-03-04', tag, 3), long.slice(0, 3));
        assert.deepEqual(other.waveTiles('2027-03-04', tag, 12), long);
        assert.ok(long.filter(t => t.gem).length <= 1);
    }
});

test('the wave grows on schedule, spins and out-spelling change it', () => {
    assert.deepEqual([0, 3, 4, 8].map(w => G.waveSize(w, 0)), [3, 3, 4, 5]);
    assert.equal(G.waveSize(0, G.FREE_SPINS), 3);
    assert.equal(G.waveSize(0, G.FREE_SPINS + 2), 5);
    assert.equal(G.outSpelled(4, 4), true);
    assert.equal(G.outSpelled(3, 4), false);
});

test('scoreWord: letters x length bonus, doubled per gold tile', () => {
    assert.deepEqual(G.scoreWord(['C', 'A', 'T'], 0), { letters: 5, lengthMult: 1, gems: 0, total: 5 });
    assert.equal(G.scoreWord([...'QUART'], 1).total, 14 * 2 * 2);
    assert.equal(G.scoreWord([...'RATTLES'], 2).total, 7 * 3 * 4);
});

test('streaks are derived from the result dates', () => {
    const results = Object.fromEntries(
        [['2027-02-25', 10], ['2027-02-26', 40], ['2027-02-27', 20], ['2027-03-01', 30], ['2027-03-02', 50]]
            .map(([d, score]) => [d, { score }]));
    const want = { played: 5, currentStreak: 2, maxStreak: 3, best: 50, average: 30 };
    assert.deepEqual(G.summarizeStats({ results }, '2027-03-02'), want);
    assert.deepEqual(G.summarizeStats({ results }, '2027-03-03'), want);
    assert.equal(G.summarizeStats({ results }, '2027-03-04').currentStreak, 0);
});
