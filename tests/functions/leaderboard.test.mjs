import { beforeEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import * as blobs from './mock-blobs.mjs';

const mockUrl = new URL('./mock-blobs.mjs', import.meta.url).href;
register(`data:text/javascript,${encodeURIComponent(`
export const resolve = (specifier, context, next) => specifier === '@netlify/blobs'
    ? { url: ${JSON.stringify(mockUrl)}, shortCircuit: true }
    : next(specifier, context);
`)}`);

const { default: submitScore } = await import('../../netlify/functions/submit-score.js');
const { default: getLeaderboard } = await import('../../netlify/functions/get-leaderboard.js');
const { default: rebuildAllTime } = await import('../../netlify/functions/rebuild-alltime-index.js');

console.error = () => { };

const DATE = new Date().toISOString().slice(0, 10);
const context = { site: { id: 'test-site' } };

const submit = async (playerName, score) => {
    const res = await submitScore(new Request('http://local/api/submit-score', {
        method: 'POST',
        body: JSON.stringify({ game: 'orbit', playerName, score, round: 3, totalWords: 5, date: DATE }),
    }), context);
    return { status: res.status, ...await res.json() };
};

const board = async (type = 'daily') => {
    const res = await getLeaderboard(new Request(`http://local/api/get-leaderboard?game=orbit&type=${type}&date=${DATE}`), context);
    return { status: res.status, ...await res.json() };
};

const names = (data) => data.leaderboard.map((e) => e.playerName);
const indexNames = () => names(blobs.read('orbit-daily-index', DATE));

beforeEach(() => blobs.reset());

test('failing index writes never erase the other players of the day', async () => {
    await submit('ann', 300);
    await submit('bob', 200);
    blobs.fail('orbit-daily-index', 'set', { times: 8 });
    const res = await submit('cat', 100);
    assert.equal(res.status, 500);
    assert.equal(res.success, false);
    assert.deepEqual(indexNames(), ['ann', 'bob']);
});

test('failing index reads never erase the index, and a retry repairs it', async () => {
    await submit('ann', 300);
    blobs.fail('orbit-daily-index', 'get');
    assert.equal((await submit('bob', 200)).success, false);
    assert.deepEqual(indexNames(), ['ann']);
    blobs.heal();
    const retry = await submit('bob', 200);
    assert.deepEqual(retry.dailyRank, { rank: 2, totalPlayers: 2 });
    assert.deepEqual(names(await board('alltime')), ['ann', 'bob']);
});

test('a transient write error is retried', async () => {
    await submit('ann', 300);
    blobs.fail('orbit-daily-index', 'set', { times: 3 });
    assert.equal((await submit('bob', 200)).success, true);
    assert.deepEqual(indexNames(), ['ann', 'bob']);
});

test('concurrent submissions all reach the board', async () => {
    const players = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'];
    const results = await Promise.all(players.map((name, i) => submit(name, 100 + i)));
    assert.ok(results.every((r) => r.success));
    assert.equal((await board()).totalEntries, players.length);
});

test('a missing index is seeded from the per-player entries', async () => {
    blobs.seed('orbit-daily', `${DATE}_ann`, { playerName: 'ann', score: 300, totalWords: 5, submittedAt: '2000-01-01T00:00:00Z' });
    const res = await submit('bob', 200);
    assert.deepEqual(res.dailyRank, { rank: 2, totalPlayers: 2 });
    assert.deepEqual(indexNames(), ['ann', 'bob']);
});

test('a failed read of the stored score does not overwrite it', async () => {
    await submit('ann', 300);
    blobs.fail('orbit-daily', 'get');
    assert.equal((await submit('ann', 10)).success, false);
    assert.equal(blobs.read('orbit-daily', `${DATE}_ann`).score, 300);
});

test('a score that does not improve still returns the rank', async () => {
    await submit('ann', 300);
    await submit('bob', 200);
    const res = await submit('bob', 50);
    assert.equal(res.message, 'Score not improved');
    assert.equal(res.existingScore, 200);
    assert.deepEqual(res.dailyRank, { rank: 2, totalPlayers: 2 });
});

test('a tie ranks the player behind the earlier score, as the board does', async () => {
    await submit('ann', 300);
    await new Promise((resolve) => setTimeout(resolve, 5));
    const res = await submit('bob', 300);
    assert.equal(res.dailyRank.rank, 2);
    assert.deepEqual(names(await board()), ['ann', 'bob']);
});

test('a failed index read is an error, not an empty board', async () => {
    await submit('ann', 300);
    blobs.fail('orbit-daily-index', 'get');
    const res = await board();
    assert.equal(res.status, 500);
    assert.equal(res.success, false);
});

test('a partial rebuild is never saved', async () => {
    for (const name of ['ann', 'bob']) {
        blobs.seed('orbit-daily', `${DATE}_${name}`, { playerName: name, score: 100, totalWords: 5, submittedAt: '2000-01-01T00:00:00Z' });
    }
    blobs.fail('orbit-daily', 'get', { times: 1, match: (key) => key.endsWith('bob') });
    assert.equal((await board()).status, 500);
    assert.equal(blobs.read('orbit-daily-index', DATE), null);
    assert.equal((await board()).totalEntries, 2);
});

for (const mode of [500, 429, 401, 403]) {
    test(`a write answered with ${mode} is not reported as saved`, async () => {
        blobs.fail('orbit-daily', 'set', { mode });
        const res = await submit('ann', 300);
        assert.equal(res.success, false);
        assert.equal(blobs.read('orbit-daily', `${DATE}_ann`), null);
    });
}

test('a write that succeeds without an etag counts once', async () => {
    blobs.fail('orbit-daily', 'set', { mode: 'no-etag' });
    blobs.fail('orbit-daily-index', 'set', { mode: 'no-etag' });
    const res = await submit('ann', 300);
    assert.equal(res.success, true);
    assert.deepEqual(res.dailyRank, { rank: 1, totalPlayers: 1 });
    assert.equal(res.isPersonalBest, true);
    assert.deepEqual(indexNames(), ['ann']);
});

test('a write that lands but answers 500 is still the improved score', async () => {
    for (const store of ['orbit-daily', 'orbit-alltime', 'orbit-daily-index']) {
        blobs.fail(store, 'set', { times: 1, mode: 'lost' });
    }
    const res = await submit('ann', 300);
    assert.equal(res.success, true);
    assert.equal(res.message, undefined);
    assert.equal(res.isPersonalBest, true);
    assert.deepEqual(res.dailyRank, { rank: 1, totalPlayers: 1 });
});

// Runs `request` against a hung store and lets the deadline pass
const pastDeadline = async (request) => {
    mock.timers.enable({ apis: ['setTimeout'] });
    try {
        let done = false;
        const response = request().finally(() => { done = true; });
        for (let i = 0; i < 200; i++) await new Promise((resolve) => setImmediate(resolve));
        assert.equal(done, false);
        mock.timers.tick(8000);
        return await response;
    } finally {
        mock.timers.reset();
    }
};

for (const store of ['orbit-daily', 'orbit-alltime', 'orbit-daily-index', 'orbit-alltime-index']) {
    test(`a hung ${store} write gets a 503, and a resubmission repairs it`, async () => {
        blobs.fail(store, 'set', { mode: 'hang' });
        const res = await pastDeadline(() => submit('ann', 300));
        assert.equal(res.status, 503);
        assert.equal(res.success, false);
        blobs.heal();
        const retry = await submit('ann', 300);
        assert.deepEqual(retry.dailyRank, { rank: 1, totalPlayers: 1 });
        assert.deepEqual(names(await board()), ['ann']);
        assert.deepEqual(names(await board('alltime')), ['ann']);
    });
}

test('a hung read of the board gets a 503', async () => {
    blobs.fail('orbit-daily-index', 'get', { mode: 'hang' });
    assert.equal((await pastDeadline(() => board())).status, 503);
});

const rebuild = async () => {
    const res = await rebuildAllTime(new Request('http://local/api/rebuild-alltime-index'), {});
    return { status: res.status, ...await res.json() };
};
const stored = (playerName, score) => ({ playerName, score, totalWords: 5, submittedAt: '2000-01-01T00:00:00Z' });

test('the rebuild covers both games and keeps players it could not list', async () => {
    blobs.seed('leaderboard-alltime', 'old', stored('old', 40));
    blobs.seed('orbit-alltime', 'ann', stored('ann', 300));
    blobs.seed('orbit-alltime', 'dev_tester', stored('tester', 5));
    blobs.seed('orbit-alltime-index', 'all', { leaderboard: [stored('bob', 200)] });
    const res = await rebuild();
    assert.deepEqual(res.imported, { classic: { prod: 1, dev: 0 }, orbit: { prod: 2, dev: 1 } });
    assert.deepEqual(names(blobs.read('orbit-alltime-index', 'all')), ['ann', 'bob']);
});

test('the rebuild writes nothing after a failed read', async () => {
    blobs.seed('orbit-alltime', 'ann', stored('ann', 300));
    blobs.seed('orbit-alltime-index', 'all', { leaderboard: [stored('bob', 200)] });
    blobs.fail('orbit-alltime', 'get');
    assert.equal((await rebuild()).status, 500);
    assert.deepEqual(names(blobs.read('orbit-alltime-index', 'all')), ['bob']);
});
