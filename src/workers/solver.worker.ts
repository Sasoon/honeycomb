// The solver off the main thread. It reads the same word list as the game, so
// the second request is served from the browser cache
import { buildLexicon, dailyTargets, type Lexicon } from '../lib/orbitSolver';
import { reviewTurns } from './review';

export type SolverRequest =
    | { kind: 'targets'; seed: string }
    | { kind: 'review'; records: Array<string | null> };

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
        const result = data.kind === 'targets' ? dailyTargets(data.seed, lex) : reviewTurns(data.records, lex);
        self.postMessage({ id: data.id, result });
    } catch {
        self.postMessage({ id: data.id, result: null });
    }
};
