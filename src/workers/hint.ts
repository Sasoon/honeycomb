// The practice hint: a word on this board, else a spin that would make one
import { boardFromLetters, type BoardLetters } from '../lib/orbit';
import { findWords, spins, type FoundWord, type Lexicon } from '../lib/orbitSolver';

export type Hint =
    | { kind: 'word'; cells: string[] }
    | { kind: 'spin'; pivot: string }
    | { kind: 'none' };

// The list has no frequency data, and shorter words are likelier known
const FAMILIAR = 6;
const pick = (found: FoundWord[]): FoundWord | undefined =>
    found.find(f => f.word.length <= FAMILIAR) ?? found[0];

export function findHint(letters: BoardLetters, lex: Lexicon): Hint {
    const grid = boardFromLetters(letters);
    const word = pick(findWords(grid, lex));
    if (word) return { kind: 'word', cells: word.cells };
    let best: { pivot: string; total: number } | null = null;
    for (const { pivot, board } of spins(grid)) {
        const total = pick(findWords(board, lex))?.score.total ?? 0;
        if (total > (best?.total ?? 0)) best = { pivot, total };
    }
    return best ? { kind: 'spin', pivot: best.pivot } : { kind: 'none' };
}
