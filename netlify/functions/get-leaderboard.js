import { getStore } from '@netlify/blobs';
import { DeadlineError, compareEntries, indexPayload, isPlausibleEntry, readRawEntries, withDeadline } from './shared/board.js';

// Each game keeps its own leaderboard stores, so Orbit scores never mix
// with the classic game's
const STORE_NAMES = {
  classic: {
    daily: 'leaderboard-daily',
    dailyIndex: 'leaderboard-daily-index',
    alltime: 'leaderboard-alltime',
    alltimeIndex: 'leaderboard-alltime-index',
    maxPointsPerWord: 50,
  },
  orbit: {
    daily: 'orbit-daily',
    dailyIndex: 'orbit-daily-index',
    alltime: 'orbit-alltime',
    alltimeIndex: 'orbit-alltime-index',
    // Letter values x length x gold tiles: a whole run can't average this
    maxPointsPerWord: 400,
  },
};

function storeNamesFor(game) {
  return STORE_NAMES[game] || STORE_NAMES.classic;
}

// Daily puzzles follow each player's local calendar day, so "today" is
// anywhere from UTC yesterday to UTC tomorrow depending on time zone
function isCurrentDailyDate(date) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const utcToday = Date.parse(new Date().toISOString().slice(0, 10));
  const diffDays = Math.round((Date.parse(date) - utcToday) / 86400000);
  return Math.abs(diffDays) <= 1;
}

export default async function handler(request, context) {
  try {
    const url = new URL(request.url);
    const type = url.searchParams.get('type') || 'daily';
    const limit = parseInt(url.searchParams.get('limit') || '20');
    const stores = storeNamesFor(url.searchParams.get('game'));
    // Clients ask for their own local day; anything outside the live window
    // falls back to UTC today
    const requestedDate = url.searchParams.get('date');
    const date = isCurrentDailyDate(requestedDate) ? requestedDate : new Date().toISOString().split('T')[0];

    // Validate type parameter
    if (!['daily', 'alltime'].includes(type)) {
      return new Response(
        JSON.stringify({
          success: false,
          error: 'Invalid type parameter. Must be "daily" or "alltime"'
        }),
        {
          status: 400,
          headers: { 'Content-Type': 'application/json' }
        }
      );
    }

    const maxLimit = Math.min(limit, 100); // Cap at 100 entries

    const isLocal = !context.site?.id;

    return await withDeadline(type === 'daily'
      ? getDailyLeaderboard(isLocal, context, maxLimit, stores, date)
      : getAllTimeLeaderboard(isLocal, context, maxLimit, stores));

  } catch (error) {
    console.error('Error in get-leaderboard function:', error);

    return new Response(
      JSON.stringify({
        success: false,
        error: 'Failed to fetch leaderboard'
      }),
      {
        status: error instanceof DeadlineError ? 503 : 500,
        headers: { 'Content-Type': 'application/json' }
      }
    );
  }
};

async function getDailyLeaderboard(isLocal, context, limit, stores, today) {

  try {
    const keyPrefix = isLocal ? 'dev_' : '';

    // Read from strongly-consistent daily index for instant visibility
    const indexStore = getStore({
      name: stores.dailyIndex,
      siteID: context.site?.id,
    });

    let data = await indexStore.get(`${keyPrefix}${today}`, { type: 'json', consistency: 'strong' });

    // If no index exists yet, build-on-read from raw store and persist
    if (!data || !Array.isArray(data.leaderboard)) {
      data = await buildIndex({
        siteID: context.site?.id,
        rawName: stores.daily,
        indexStore,
        indexKey: `${keyPrefix}${today}`,
        prefix: `${keyPrefix}${today}_`,
        extra: { date: today }
      });
    }

    const entries = (Array.isArray(data?.leaderboard) ? data.leaderboard : []).filter(e => isPlausibleEntry(e, stores.maxPointsPerWord));

    const sorted = [...entries].sort(compareEntries);

    // Add rank and limit results
    const rankedScores = sorted.slice(0, limit).map((score, index) => ({
      ...score,
      rank: index + 1
    }));

    return new Response(
      JSON.stringify({
        success: true,
        type: 'daily',
        date: today,
        leaderboard: rankedScores,
        totalEntries: sorted.length
      }),
      {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'no-cache, no-store, must-revalidate', // No caching for real-time updates
          'CDN-Cache-Control': 'no-cache', // Netlify CDN bypass
          'Netlify-CDN-Cache-Control': 'no-cache', // Netlify-specific bypass
          'Pragma': 'no-cache',
          'Expires': '0',
          'Vary': '*' // Prevent any caching based on request parameters
        }
      }
    );
  } catch (error) {
    console.error('Error reading daily index:', error);
    return readFailed();
  }
}

async function getAllTimeLeaderboard(isLocal, context, limit, stores) {
  try {
    const keyPrefix = isLocal ? 'dev_' : '';

    // Read from strongly-consistent all-time index
    const indexStore = getStore({
      name: stores.alltimeIndex,
      siteID: context.site?.id,
    });

    let data = await indexStore.get(`${keyPrefix}all`, { type: 'json', consistency: 'strong' });

    // Build-on-read if missing
    if (!data || !Array.isArray(data.leaderboard)) {
      data = await buildIndex({
        siteID: context.site?.id,
        rawName: stores.alltime,
        indexStore,
        indexKey: `${keyPrefix}all`,
        prefix: keyPrefix
      });
    }

    const entries = (Array.isArray(data?.leaderboard) ? data.leaderboard : []).filter(e => isPlausibleEntry(e, stores.maxPointsPerWord));

    const sorted = [...entries].sort(compareEntries);

    // Add rank and limit results
    const rankedScores = sorted.slice(0, limit).map((score, index) => ({
      ...score,
      rank: index + 1
    }));

    return new Response(
      JSON.stringify({
        success: true,
        type: 'alltime',
        leaderboard: rankedScores,
        totalEntries: sorted.length
      }),
      {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'public, max-age=30'
        }
      }
    );
  } catch (error) {
    console.error('Error reading all-time index:', error);
    return readFailed();
  }
}

// An error, never an empty board: the player must not think the scores are gone
function readFailed() {
  return new Response(JSON.stringify({ success: false, error: 'Failed to fetch leaderboard' }), {
    status: 500,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
  });
}

async function buildIndex({ siteID, rawName, indexStore, indexKey, prefix, extra }) {
  const rawStore = getStore({ name: rawName, siteID });
  const payload = indexPayload(await readRawEntries(rawStore, prefix), extra);
  // Set only if new to avoid races with concurrent writes. A failed save still
  // leaves a complete board to show
  try {
    await indexStore.set(indexKey, JSON.stringify(payload), { onlyIfNew: true });
  } catch (error) {
    console.error('Failed to save rebuilt index:', error);
  }
  return payload;
}
