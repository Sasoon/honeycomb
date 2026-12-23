// Pins the daily itself. A failure here means players would get a different
// board for the same date: change the game, not these strings.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadGame } from './load.mjs';

const G = await loadGame();

// One character per cell, row by row: '.' empty, capital = gold
const snapshot = grid => grid.map(c => (!c.letter ? '.' : c.isGem ? c.letter : c.letter.toLowerCase())).join('');

// The opening board, then the board after each of five passed turns
function daily(seed) {
    let grid = G.openingBoard(seed);
    const boards = [snapshot(grid)];
    for (let wave = 0; wave < 5; wave++) {
        const tag = G.waveTag(wave);
        grid = G.orbitFlood(grid, G.waveTiles(seed, tag, G.waveSize(wave, 0)), G.placementRng(seed, tag)).newGrid;
        boards.push(snapshot(grid));
    }
    return boards;
}

const GOLDEN = {
    '2026-12-25': [
        '...........inNayyod',
        '.......wee.inNayyod',
        '....w.TweeminNayyod',
        'c..ewrTweeminNayyod',
        'cilewrTweeminNayyod',
        'cilewrTweeminNayyod',
    ],
    '2027-01-01': [
        '.........t..eeseRei',
        '........etuneeseRei',
        '...s.v.oetuneeseRei',
        '..osrvtoetuneeseRei',
        'yDosrvtoetuneeseRei',
        'yDosrvtoetuneeseRei',
    ],
};

for (const [date, boards] of Object.entries(GOLDEN)) {
    test(`the daily for ${date} has not changed`, () => assert.deepEqual(daily(date), boards));
}
