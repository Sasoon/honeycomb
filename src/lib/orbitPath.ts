// Path search for typed words: which tiles spell the text, if any can
import type { HexCell } from '../components/HexGrid';
import { isAdjacent } from './orbit';

// Ids of a path of touching tiles that spells `text` and begins with `fixed`.
// The most gold tiles wins; ties go to the first path in board order
export function findPath(grid: HexCell[], text: string, fixed: HexCell[] = []): string[] | null {
    const letters = text.toUpperCase();
    if (fixed.length > letters.length || fixed.some((c, i) => c.letter !== letters[i])) return null;
    const tiles = grid.filter(c => c.letter);
    const golds = tiles.filter(c => c.isGem).length;
    const path = [...fixed];
    const used = new Set(fixed.map(c => c.id));
    let best: string[] | null = null;
    let bestGold = -1;

    const walk = (gold: number) => {
        // Stop once even every unused gold tile could not beat the best
        if (golds <= bestGold) return;
        if (path.length === letters.length) {
            if (gold > bestGold) {
                best = path.map(c => c.id);
                bestGold = gold;
            }
            return;
        }
        const last = path[path.length - 1];
        for (const c of tiles) {
            if (c.letter !== letters[path.length] || used.has(c.id) || (last && !isAdjacent(last, c))) continue;
            path.push(c);
            used.add(c.id);
            walk(gold + (c.isGem ? 1 : 0));
            path.pop();
            used.delete(c.id);
        }
    };
    walk(fixed.filter(c => c.isGem).length);
    return best;
}
