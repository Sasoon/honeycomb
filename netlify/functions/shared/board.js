// Leaderboard storage shared by submit-score and get-leaderboard. Not a
// function itself: Netlify only deploys a subfolder that has an index file.
//
// Rule for every write: never replace data we have not read. A failed read
// throws, so it can't be mistaken for "nothing there yet".

const ATTEMPTS = 8;
const BASE_DELAY_MS = 25;
const MAX_DELAY_MS = 500;

// Netlify ends a synchronous function at 10 s, and the blobs library alone can
// spend 25 s retrying one request
const DEADLINE_MS = 8000;

export class DeadlineError extends Error { }

// Stops waiting, not the work: every write is conditional and repeatable, so a
// late one does no harm and a resubmission repairs a missing one
export async function withDeadline(work) {
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new DeadlineError('Storage took too long')), DEADLINE_MS);
  });
  try {
    return await Promise.race([work, deadline]);
  } finally {
    clearTimeout(timer);
  }
}

export function compareEntries(a, b) {
  if (b.score !== a.score) return b.score - a.score;
  return new Date(a.submittedAt) - new Date(b.submittedAt);
}

// Hide implausible legacy/forged entries (average points per word too high)
export function isPlausibleEntry(entry, maxPointsPerWord) {
  if (!entry) return false;
  return entry.score <= Math.max(entry.totalWords || 0, 1) * maxPointsPerWord;
}

function addBest(byPlayer, entry) {
  const current = byPlayer[entry.playerName];
  if (!current || compareEntries(entry, current) < 0) byPlayer[entry.playerName] = entry;
}

// Compare-and-swap loop. `change` gets the stored value (null if the key does
// not exist) and returns the new value, or null to leave it alone.
export async function updateBlob(store, key, change) {
  let lastError;
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    try {
      const existing = await store.getWithMetadata(key, { type: 'json', consistency: 'strong' });
      const next = await change(existing ? existing.data : null);
      if (!next) return existing.data;
      // With an empty etag the library would drop the condition altogether
      if (existing && !existing.etag) throw new Error(`No etag for ${key}`);
      const condition = existing ? { onlyIfMatch: existing.etag } : { onlyIfNew: true };
      const body = JSON.stringify(next);
      const result = await store.set(key, body, condition);
      if (result.modified && result.etag) return next;
      // For a conditional write the library says "modified" on any status but
      // 412, errors included. Without an etag, only a re-read can tell
      if (result.modified) {
        const saved = await store.getWithMetadata(key, { type: 'json', consistency: 'strong' });
        if (saved && JSON.stringify(saved.data) === body) return next;
      }
    } catch (error) {
      lastError = error;
    }
    // Jitter keeps colliding writers from retrying in step
    const delay = Math.min(MAX_DELAY_MS, BASE_DELAY_MS * 2 ** attempt);
    await new Promise((resolve) => setTimeout(resolve, Math.random() * delay));
  }
  throw new Error(`Could not update ${key}`, { cause: lastError });
}

// Every player's best from the per-player entries, the source of truth an
// index can be rebuilt from. Any failed read aborts: a partial index would stick
export async function readRawEntries(rawStore, prefix) {
  const byPlayer = Object.create(null);
  for await (const { blobs } of rawStore.list({ prefix, paginate: true })) {
    for (const { key } of blobs) {
      // The production all-time prefix is empty, so it lists dev keys too
      if (!prefix.startsWith('dev_') && key.startsWith('dev_')) continue;
      const entry = await rawStore.get(key, { type: 'json', consistency: 'strong' });
      if (entry && entry.score !== undefined) addBest(byPlayer, entry);
    }
  }
  return Object.values(byPlayer).sort(compareEntries);
}

export function indexPayload(entries, extra) {
  return {
    ...extra,
    leaderboard: entries,
    totalEntries: entries.length,
    updatedAt: new Date().toISOString()
  };
}

// Put a player's best into an index, seeding a missing one from the raw entries
export function addToIndex({ indexStore, indexKey, rawStore, prefix, extra, entry }) {
  return updateBlob(indexStore, indexKey, async (data) => {
    const listed = Array.isArray(data?.leaderboard) ? data.leaderboard : null;
    const byPlayer = Object.create(null);
    for (const e of listed ?? await readRawEntries(rawStore, prefix)) {
      if (e?.playerName) addBest(byPlayer, e);
    }
    const current = byPlayer[entry.playerName];
    if (listed && current && compareEntries(current, entry) <= 0) return null;
    addBest(byPlayer, entry);
    return indexPayload(Object.values(byPlayer).sort(compareEntries), extra);
  });
}
