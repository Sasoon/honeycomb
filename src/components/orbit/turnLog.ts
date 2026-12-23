// What each turn looked like, for the after-run review. Kept apart from the
// saved run: entries are indexed by turn number, so an undone turn is simply
// overwritten, and runs saved before the log existed just have gaps.
import type { HexCell } from '../HexGrid';
import { BOARD_CELLS, boardFromLetters, buildBoard, type BoardLetters } from '../../lib/orbit';

type Mode = 'daily' | 'practice' | 'past';

const storageKey = (mode: Mode) => `waxle-orbit-turns-${mode}-v1`;

// One char per cell ('.' empty, capital = gold), then the played cells as
// base-36 indexes in word order (none for a pass)
export function encodeTurn(grid: HexCell[], cells: string[]): string {
    const board = grid.map(c => (!c.letter ? '.' : c.isGem ? c.letter : c.letter.toLowerCase())).join('');
    return `${board}:${cells.map(id => grid.findIndex(c => c.id === id).toString(36)).join('')}`;
}

export function decodeTurn(record: string): { grid: HexCell[]; played: HexCell[] } {
    const [board, path = ''] = record.split(':');
    const ids = buildBoard().map(c => c.id);
    const letters: BoardLetters = [...board.slice(0, BOARD_CELLS)].flatMap((ch, i): BoardLetters => {
        if (ch === '.') return [];
        const upper = ch.toUpperCase();
        return [ch === upper ? [ids[i], upper, 1] : [ids[i], upper]];
    });
    const grid = boardFromLetters(letters);
    return { grid, played: [...path].map(ch => grid[parseInt(ch, 36)]) };
}

function load(mode: Mode, seed: string): Array<string | null> {
    try {
        const log = JSON.parse(localStorage.getItem(storageKey(mode)) ?? 'null');
        return log?.seed === seed && Array.isArray(log.turns) ? log.turns : [];
    } catch {
        return [];
    }
}

export function logTurn(mode: Mode, seed: string, turn: number, grid: HexCell[], cells: string[]) {
    const turns = load(mode, seed).slice(0, turn);
    turns[turn] = encodeTurn(grid, cells);
    try { localStorage.setItem(storageKey(mode), JSON.stringify({ seed, turns })); } catch { /* storage full/blocked */ }
}

export const readTurns = (mode: Mode, seed: string, count: number) => load(mode, seed).slice(0, count);
