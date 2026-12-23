// The real @netlify/blobs library against an in-memory fetch, so that status
// codes, internal retries and etags behave as in production. No network.

// Cuts the library's pause between its own retries from 5 s to 1 ms
process.env.NODE_ENV = 'test';
const { getStore: realGetStore } = await import('../../node_modules/@netlify/blobs/dist/main.js');

const blobs = new Map();
let failures = [];
let version = 0;

export function reset() {
    blobs.clear();
    failures = [];
}

// Break the next `times` requests of `op` on `store`. `mode` is an HTTP status
// (nothing is stored), 'hang' (no answer), 'lost' (stored, answered with 500)
// or 'no-etag' (stored, answered without an etag). 403 is the default because
// the library does not retry it
export function fail(store, op, { times = Infinity, mode = 403, match = () => true } = {}) {
    failures.push({ store, op, times, mode, match });
}

export function heal() {
    failures = [];
}

const put = (id, value) => {
    const etag = `"${++version}"`;
    blobs.set(id, { value, etag });
    return etag;
};

export const read = (store, key) => {
    const hit = blobs.get(`${store}/${key}`);
    return hit ? JSON.parse(hit.value) : null;
};

export const seed = (store, key, data) => { put(`${store}/${key}`, JSON.stringify(data)); };

async function fakeFetch(input, { method, headers = {}, body }) {
    const url = new URL(input);
    const [, , scoped, ...rest] = url.pathname.split('/').map(decodeURIComponent);
    const store = scoped.replace(/^site:/, '');
    const key = rest.join('/');
    const op = method === 'put' ? 'set' : key ? 'get' : 'list';
    // Yield, so that concurrent callers really interleave
    await new Promise((resolve) => setImmediate(resolve));

    const hit = failures.find((f) => f.store === store && f.op === op && f.times > 0 && f.match(key));
    if (hit) {
        hit.times--;
        if (hit.mode === 'hang') return new Promise(() => { });
        if (typeof hit.mode === 'number') return new Response('', { status: hit.mode });
    }

    const id = `${store}/${key}`;
    if (op === 'list') {
        const prefix = `${id}${url.searchParams.get('prefix') ?? ''}`;
        const keys = [...blobs.keys()].filter((k) => k.startsWith(prefix));
        return Response.json({ blobs: keys.map((k) => ({ key: k.slice(id.length), etag: blobs.get(k).etag })) });
    }
    const current = blobs.get(id);
    if (op === 'get') {
        return current
            ? new Response(current.value, { headers: { etag: current.etag } })
            : new Response('', { status: 404 });
    }
    if ((headers['if-none-match'] === '*' && current) || (headers['if-match'] && current?.etag !== headers['if-match'])) {
        return new Response('', { status: 412 });
    }
    const etag = put(id, body);
    if (hit?.mode === 'lost') return new Response('', { status: 500 });
    return new Response('', hit?.mode === 'no-etag' ? {} : { headers: { etag } });
}

export function getStore(input) {
    return realGetStore({
        name: typeof input === 'string' ? input : input.name,
        siteID: 'test-site',
        token: 'test',
        edgeURL: 'http://blobs.invalid',
        uncachedEdgeURL: 'http://blobs.invalid',
        fetch: fakeFetch,
    });
}
