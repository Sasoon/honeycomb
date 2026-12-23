import type { HexCell } from '../../HexGrid';

// Same tile metrics as the game board, so lesson and diagrams look identical
export const TILE_W = 70;
export const TILE_H = 80;
export const PITCH_X = 76;
export const PITCH_Y = 65;

export const cellX = (c: HexCell) => c.position.col * PITCH_X;
export const cellY = (c: HexCell) => c.position.row * PITCH_Y;

export function boardSize(cells: HexCell[]) {
    return {
        width: Math.max(...cells.map(cellX)) + TILE_W,
        height: Math.max(...cells.map(cellY)) + TILE_H,
    };
}

// A small board from row lengths. Ids are row letter + index (a0, a1, b0...);
// `letters` fills cells by id, `gold` marks gold tiles
export function makeBoard(rows: number[], letters: Record<string, string>, gold: string[] = []): HexCell[] {
    const widest = Math.max(...rows);
    return rows.flatMap((count, row) => Array.from({ length: count }, (_, i) => {
        const id = `${String.fromCharCode(97 + row)}${i}`;
        return {
            id,
            position: { row, col: i + (widest - count) / 2 },
            letter: letters[id] ?? '',
            isGem: gold.includes(id),
            isPrePlaced: false,
            isSelected: false,
            isPlaced: !!letters[id],
        };
    }));
}
