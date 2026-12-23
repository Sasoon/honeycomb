// The solver off the main thread. It reads the same word list as the game, so
// the second request is served from the browser cache
import { buildLexicon, dailyTargets, type Lexicon } from '../lib/orbitSolver';
import { findHint } from './hint';
import { reviewTurns } from './review';
import type { BoardLetters } from '../lib/orbit';

export type SolverRequest =
    | { kind: 'targets'; seed: string }
    | { kind: 'review'; records: Array<string | null> }
    | { kind: 'hint'; letters: BoardLetters };

let lexicon: Promise<Lexicon> | null = null;

function loadLexicon() {
    lexicon ??= fetch('/dictionary.txt')
        .then(res => {
            if (!res.ok) throw new Error(`dictionary fetch failed: ${res.status}`);
            return res.text();
        })
        .then(text => buildLexicon(text.split('\n').map(w => w.trim()).filter(Boolean)))
        .catch(err => {
            lexicon = null;
            throw err;
        });
    return lexicon;
}

self.onmessage = async ({ data }: MessageEvent<SolverRequest & { id: number }>) => {
    try {
        const lex = await loadLexicon();
        const result = data.kind === 'targets' ? dailyTargets(data.seed, lex)
            : data.kind === 'review' ? reviewTurns(data.records, lex)
            : findHint(data.letters, lex);
        self.postMessage({ id: data.id, result });
    } catch {
        self.postMessage({ id: data.id, result: null });
    }
};
