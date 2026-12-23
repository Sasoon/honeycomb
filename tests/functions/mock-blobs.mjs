// In-memory stand-in for @netlify/blobs with etag conditions and injectable
// failures. No network, no real stores.
const stores = new Map();
let failures = [];
let version = 0;

export function reset() {
    stores.clear();
    failures = [];
}

// Fail the next `times` calls of `op` on `store`; `apply` decides per key
export function fail(store, op, times = Infinity, apply = () => true) {
    failures.push({ store, op, times, apply });
}

export function heal() {
    failures = [];
}

const blobs = (name) => {
    if (!stores.has(name)) stores.set(name, new Map());
    return stores.get(name);
};

export const read = (name, key) => {
    const hit = blobs(name).get(key);
    return hit ? JSON.parse(hit.value) : null;
};

export const seed = (name, key, data) =>
    blobs(name).set(key, { value: JSON.stringify(data), etag: `"${++version}"` });

export function getStore(input) {
    const name = typeof input === 'string' ? input : input.name;
    const check = async (op, key) => {
        // Yield, so that concurrent callers really interleave
        await new Promise((resolve) => setImmediate(resolve));
        const hit = failures.find((f) => f.store === name && f.op === op && f.times > 0 && f.apply(key));
        if (hit) {
            hit.times--;
            throw new Error(`injected ${op} failure`);
        }
    };
    const entry = (hit) => hit && { data: JSON.parse(hit.value), etag: hit.etag, metadata: {} };
    return {
        async get(key) {
            await check('get', key);
            return entry(blobs(name).get(key))?.data ?? null;
        },
        async getWithMetadata(key) {
            await check('get', key);
            return entry(blobs(name).get(key)) ?? null;
        },
        async set(key, value, options = {}) {
            await check('set', key);
            const current = blobs(name).get(key);
            if (options.onlyIfNew && current) return { modified: false };
            if (options.onlyIfMatch && current?.etag !== options.onlyIfMatch) return { modified: false };
            const etag = `"${++version}"`;
            blobs(name).set(key, { value, etag });
            return { modified: true, etag };
        },
        list({ prefix = '' } = {}) {
            return (async function* () {
                await check('list', prefix);
                yield { blobs: [...blobs(name).keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })) };
            })();
        },
    };
}
