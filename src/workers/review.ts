// Picks the turns where the board held much more than what was played
import { decodeTurn } from '../components/orbit/turnLog';
import { scoreWord } from '../lib/orbit';
import { findWords, type FoundWord, type Lexicon } from '../lib/orbitSolver';

const SHOWN = 3;
// The list has no frequency data. Short words are the likelier familiar ones,
// so one of those shown is always this short when the run allows it
const SHORT = 5;

export interface Missed {
    turn: number;
    record: string;
    word: string;
    points: number;
    path: string[];
    played: { word: string; points: number } | null;
}

export interface Review {
    reviewed: number;
    missed: Missed[];
}

export function reviewTurns(records: Array<string | null>, lex: Lexicon): Review {
    const long: Missed[] = [];
    const short: Missed[] = [];
    let reviewed = 0;
    records.forEach((record, i) => {
        if (!record) return;
        reviewed++;
        const { grid, played } = decodeTurn(record);
        const letters = played.map(c => c.letter);
        const mine = played.length
            ? { word: letters.join('').toLowerCase(), points: scoreWord(letters, played.filter(c => c.isGem).length).total }
            : null;
        const found = findWords(grid, lex);
        const add = (list: Missed[], best: FoundWord | undefined) => {
            if (best && best.score.total > (mine?.points ?? 0)) {
                list.push({ turn: i + 1, record, word: best.word, points: best.score.total, path: best.cells, played: mine });
            }
        };
        add(long, found[0]);
        add(short, found.find(f => f.word.length <= SHORT));
    });

    const gap = (m: Missed) => m.points - (m.played?.points ?? 0);
    const byGap = (a: Missed, b: Missed) => gap(b) - gap(a) || a.turn - b.turn;
    long.sort(byGap);
    short.sort(byGap);
    const missed: Missed[] = [];
    const take = (list: Missed[], limit: number) => {
        for (const m of list) {
            if (missed.length >= limit) break;
            if (!missed.some(x => x.word === m.word || x.turn === m.turn)) missed.push(m);
        }
    };
    take(long, SHOWN - 1);
    if (!missed.some(m => m.word.length <= SHORT)) take(short, SHOWN);
    take(long, SHOWN);
    return { reviewed, missed: missed.sort(byGap) };
}
