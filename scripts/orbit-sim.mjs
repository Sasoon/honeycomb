// Plays many dailies with the solver bots and prints balance numbers.
//
//   npm run sim -- [--runs 300] [--styles casual,solid,expert,spinner]
import { availableParallelism } from 'node:os';
import { parseArgs } from 'node:util';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { dictionaryWords, loadGame } from '../tests/unit/load.mjs';

const dateAt = i => new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10);

function playDaily(game, lex, seed, style) {
    const turns = { count: 0, noWord: 0, passed: 0, spinBetter: 0, spinRescue: 0, spinGain: [] };
    const lengths = {};
    let goldBonus = 0;
    const run = game.playBot(seed, lex, style, 60, ({ grid, word }) => {
        const plain = game.bestWord(grid, lex);
        const spun = game.spunBoards(grid).reduce(
            (top, board) => Math.max(top, game.bestWord(board, lex)?.score.total ?? 0), 0);
        turns.count++;
        if (!plain) turns.noWord++;
        if (spun > (plain?.score.total ?? 0)) {
            turns.spinBetter++;
            if (plain) turns.spinGain.push(spun - plain.score.total);
            else turns.spinRescue++;
        }
        if (!word) {
            turns.passed++;
            return;
        }
        lengths[word.word.length] = (lengths[word.word.length] ?? 0) + 1;
        goldBonus += word.score.total - word.score.total / 2 ** word.score.gems;
    });
    return { score: run.score, waves: run.waves, turns, lengths, goldBonus };
}

async function worker() {
    const game = await loadGame();
    const lex = game.buildLexicon(dictionaryWords());
    const { jobs } = workerData;
    parentPort.postMessage(jobs.map(j => ({
        ...j,
        ...(j.style === 'targets'
            ? timedTargets(game, lex, j.seed)
            : playDaily(game, lex, j.seed, j.style)),
    })));
}

function timedTargets(game, lex, seed) {
    const start = performance.now();
    const targets = game.dailyTargets(seed, lex);
    return { targets, ms: performance.now() - start };
}

const quantile = (values, q) => [...values].sort((a, b) => a - b)[Math.round(q * (values.length - 1))];
const spread = values => [0.1, 0.25, 0.5, 0.75, 0.9].map(q => Math.round(quantile(values, q))).join(' / ');
const sum = values => values.reduce((a, b) => a + b, 0);
const pct = (a, b) => `${(100 * a / b).toFixed(1)}%`;

async function main() {
    const { values } = parseArgs({
        options: {
            runs: { type: 'string', default: '300' },
            styles: { type: 'string', default: 'casual,solid,expert,spinner' },
        },
    });
    const runs = Number(values.runs);
    const styles = values.styles.split(',');
    const jobs = Array.from({ length: runs }, (_, i) => dateAt(i))
        .flatMap(seed => [...styles, 'targets'].map(style => ({ seed, style })));
    const threads = Math.min(8, availableParallelism());
    const results = (await Promise.all(Array.from({ length: threads }, (_, t) => new Promise((resolve, reject) => {
        const w = new Worker(new URL(import.meta.url), {
            workerData: { jobs: jobs.filter((_, i) => i % threads === t) },
        });
        w.on('message', resolve);
        w.on('error', reject);
    })))).flat();

    console.log(`${runs} dailies from ${dateAt(0)}. Percentiles are p10 / p25 / p50 / p75 / p90.`);
    for (const style of styles) {
        const games = results.filter(r => r.style === style);
        const turns = key => sum(games.map(g => g.turns[key]));
        const all = turns('count');
        const gains = games.flatMap(g => g.turns.spinGain);
        const lengths = {};
        games.forEach(g => Object.entries(g.lengths).forEach(([len, n]) => { lengths[len] = (lengths[len] ?? 0) + n; }));
        const played = sum(Object.values(lengths));
        console.log(`\n${style}`);
        console.log(`  score            ${spread(games.map(g => g.score))}`);
        console.log(`  waves            ${spread(games.map(g => g.waves))}`);
        console.log(`  turns, no word   ${pct(turns('noWord'), all)} (bot passed ${pct(turns('passed'), all)})`);
        console.log(`  spin beats best  ${pct(turns('spinBetter'), all)} of turns, +points ${gains.length ? spread(gains) : '-'}, rescues ${pct(turns('spinRescue'), turns('noWord') || 1)} of no-word turns`);
        console.log(`  word length      ${Object.entries(lengths).map(([len, n]) => `${len}: ${pct(n, played)}`).join(', ')}`);
        console.log(`  gold bonus       ${pct(sum(games.map(g => g.goldBonus)), sum(games.map(g => g.score)))} of score`);
    }

    const targets = results.filter(r => r.style === 'targets');
    console.log('\ndaily targets');
    for (const medal of ['bronze', 'silver', 'gold']) {
        console.log(`  ${medal.padEnd(7)}${spread(targets.map(t => t.targets[medal]))}`);
    }
    console.log(`  ms per seed  ${spread(targets.map(t => t.ms))}`);
    for (const style of styles) {
        const share = medal => pct(targets.filter(t =>
            results.find(r => r.style === style && r.seed === t.seed).score >= t.targets[medal]).length, targets.length);
        console.log(`  ${style.padEnd(8)}reaches bronze ${share('bronze')}, silver ${share('silver')}, gold ${share('gold')}`);
    }
}

await (isMainThread ? main() : worker());
