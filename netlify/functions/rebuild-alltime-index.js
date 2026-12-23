import { getStore } from '@netlify/blobs';
import { compareEntries, indexPayload, readRawEntries, updateBlob } from './shared/board.js';

// Raw store and index of each game's all-time board
const BOARDS = {
    classic: ['leaderboard-alltime', 'leaderboard-alltime-index'],
    orbit: ['orbit-alltime', 'orbit-alltime-index'],
};

export default async function handler(request, context) {
    try {
        // Fail-closed guard: in production, an admin key is mandatory (header only)
        const isLocal = !context.site?.id;
        if (!isLocal) {
            const adminKey = process.env.REBUILD_KEY;
            if (!adminKey) {
                return new Response(JSON.stringify({ success: false, error: 'Service unavailable' }), { status: 503, headers: { 'Content-Type': 'application/json' } });
            }
            const provided = request.headers.get('x-admin-key');
            if (provided !== adminKey) {
                return new Response(JSON.stringify({ success: false, error: 'Forbidden' }), { status: 403, headers: { 'Content-Type': 'application/json' } });
            }
        }

        const imported = {};
        for (const [game, [rawName, indexName]] of Object.entries(BOARDS)) {
            const rawStore = getStore(rawName);
            const indexStore = getStore(indexName);
            imported[game] = {
                prod: await rebuild(rawStore, indexStore, '', 'all'),
                dev: await rebuild(rawStore, indexStore, 'dev_', 'dev_all'),
            };
        }

        return new Response(JSON.stringify({ success: true, imported }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' }
        });
    } catch (error) {
        console.error('Error rebuilding all-time index:', error);
        return new Response(JSON.stringify({ success: false, error: 'Failed to rebuild all-time index' }), {
            status: 500,
            headers: { 'Content-Type': 'application/json' }
        });
    }
}

// A failed read aborts before anything is written. Players the listing did not
// return stay in the index, so a rebuild can add and improve but never drop
async function rebuild(rawStore, indexStore, prefix, indexKey) {
    const index = await updateBlob(indexStore, indexKey, async (data) => {
        const byPlayer = Object.create(null);
        const stored = await readRawEntries(rawStore, prefix);
        for (const entry of [...(data?.leaderboard ?? []), ...stored].sort(compareEntries)) {
            if (entry?.playerName) byPlayer[entry.playerName] ??= entry;
        }
        return indexPayload(Object.values(byPlayer).sort(compareEntries));
    });
    return index.totalEntries;
}
