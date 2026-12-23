import { getStore } from '@netlify/blobs';
import { DeadlineError, addToIndex, compareEntries, isPlausibleEntry, updateBlob, withDeadline } from './shared/board.js';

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
    if (request.method !== 'POST') {
      return new Response(JSON.stringify({ success: false, error: 'Method not allowed' }), {
        status: 405,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    let parsed;
    try {
      parsed = await request.json();
    } catch {
      return new Response(JSON.stringify({ success: false, error: 'Invalid JSON body' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    const { playerName, score, round, totalWords, longestWord, timeSpent, date, game } = parsed;
    const stores = storeNamesFor(game);

    // Validate required fields
    if (!playerName || score === undefined || !round || !date) {
      return new Response(JSON.stringify({
        success: false,
        error: 'Missing required fields: playerName, score, round, date'
      }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    // Sanitize player name
    const sanitizedName = sanitizePlayerName(playerName);
    if (!sanitizedName) {
      return new Response(JSON.stringify({ success: false, error: 'Invalid player name' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    if (!isCurrentDailyDate(date)) {
      return new Response(JSON.stringify({ success: false, error: 'Can only submit scores for today\'s challenge' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    // Basic score validation (relaxed upper bound)
    const numericScore = parseInt(score);
    const numericRound = parseInt(round);
    if (numericScore < 0 || numericScore > 1000000 || numericRound < 1 || numericRound > 100) {
      return new Response(JSON.stringify({ success: false, error: 'Invalid score or round values' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    // Plausibility validation
    const numericTotalWords = parseInt(totalWords) || 0;
    if (!Number.isInteger(numericScore) || numericScore < 1) {
      return new Response(JSON.stringify({ success: false, error: 'Invalid submission' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }
    if (!Number.isInteger(numericTotalWords) || numericTotalWords < 0 || numericTotalWords > 500) {
      return new Response(JSON.stringify({ success: false, error: 'Invalid submission' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }
    if (!Number.isInteger(numericRound) || numericRound < 1 || numericRound > 500) {
      return new Response(JSON.stringify({ success: false, error: 'Invalid submission' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }
    // Generous per-game upper bound on average points per word
    if (numericScore > Math.max(numericTotalWords, 1) * stores.maxPointsPerWord) {
      return new Response(JSON.stringify({ success: false, error: 'Invalid submission' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }
    if (longestWord !== undefined && longestWord !== null && longestWord !== '') {
      if (typeof longestWord !== 'string' || !/^[a-zA-Z]{1,19}$/.test(longestWord)) {
        return new Response(JSON.stringify({ success: false, error: 'Invalid submission' }), {
          status: 400,
          headers: { 'Content-Type': 'application/json' }
        });
      }
    }

    const isLocal = !context.site?.id;
    const timestamp = new Date().toISOString();

    // Add dev_ prefix for local development to keep test data separate
    const keyPrefix = isLocal ? 'dev_' : '';
    const playerKey = `${keyPrefix}${date}_${sanitizedName}`;
    const allTimeKey = `${keyPrefix}${sanitizedName}`;

    const scoreEntry = {
      playerName: sanitizedName,
      score: numericScore,
      round: numericRound,
      totalWords: parseInt(totalWords) || 0,
      longestWord: longestWord || '',
      timeSpent: parseInt(timeSpent) || 0,
      date: date,
      submittedAt: timestamp
    };

    const save = async () => {
      // Use runtime-injected site context for blobs
      const dailyStore = getStore(stores.daily);
      const allTimeStore = getStore(stores.alltime);

      // Only a better score replaces the stored one. Failed reads throw
      const best = await updateBlob(dailyStore, playerKey, (current) => (
        current && current.score >= scoreEntry.score ? null : scoreEntry
      ));
      // A retry after a half-finished submission repairs the all-time entry
      const allTimeBest = await updateBlob(allTimeStore, allTimeKey, (current) => (
        current && current.score >= best.score ? null : best
      ));
      // The indexes are updated even when the score did not improve, so that a
      // resubmission repairs an earlier failed index write
      const dailyIndex = await addToIndex({
        indexStore: getStore(stores.dailyIndex),
        indexKey: `${keyPrefix}${date}`,
        rawStore: dailyStore,
        prefix: `${keyPrefix}${date}_`,
        extra: { date },
        entry: best
      });
      await addToIndex({
        indexStore: getStore(stores.alltimeIndex),
        indexKey: `${keyPrefix}all`,
        rawStore: allTimeStore,
        prefix: keyPrefix,
        entry: best
      });

      return { best, allTimeBest, dailyIndex };
    };
    const { best, allTimeBest, dailyIndex } = await withDeadline(save());
    // Judged by what is stored: a write can land and still look like a failure
    const isThisRun = (e) => e.submittedAt === timestamp && e.score === numericScore;
    const improved = isThisRun(best);
    const isPersonalBest = isThisRun(allTimeBest);

    const dailyRank = getDailyRank(dailyIndex, sanitizedName, stores.maxPointsPerWord);

    return new Response(JSON.stringify({
      success: true,
      ...(improved
        ? { scoreEntry, isPersonalBest }
        : { message: 'Score not improved', existingScore: best.score, newScore: scoreEntry.score }),
      dailyRank
    }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    });

  } catch (error) {
    console.error('Error in submit-score function:', error);

    return new Response(JSON.stringify({ success: false, error: 'Failed to submit score' }), {
      status: error instanceof DeadlineError ? 503 : 500,
      headers: { 'Content-Type': 'application/json' }
    });
  }
}

// Sanitize player name
function sanitizePlayerName(name) {
  if (!name || typeof name !== 'string') return null;

  // Remove any potentially harmful characters, keep alphanumeric and basic punctuation
  const sanitized = name.trim()
    .replace(/[^\w\s\-_.']/g, '') // Allow letters, numbers, spaces, hyphens, underscores, periods, apostrophes
    .slice(0, 20); // Limit length

  return sanitized.length >= 2 ? sanitized : null;
}

// The player's own place, ordered and filtered the same way get-leaderboard is
function getDailyRank(index, playerName, maxPointsPerWord) {
  const board = index.leaderboard.filter((e) => isPlausibleEntry(e, maxPointsPerWord)).sort(compareEntries);
  const rank = board.findIndex((e) => e.playerName === playerName) + 1;
  return rank ? { rank, totalPlayers: board.length } : undefined;
}
