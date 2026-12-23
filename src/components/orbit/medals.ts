import type { Medal, OrbitStats, Targets } from '../../lib/orbit';

export const MEDALS: Medal[] = ['bronze', 'silver', 'gold'];
export const MEDAL_NAME: Record<Medal, string> = { bronze: 'Bronze', silver: 'Silver', gold: 'Gold' };
export const MEDAL_EMOJI: Record<Medal, string> = { bronze: '🥉', silver: '🥈', gold: '🥇' };
export const MEDAL_TEXT: Record<Medal, string> = {
    bronze: 'text-[#D08C5B]',
    silver: 'text-[#C3CFE0]',
    gold: 'text-gold',
};

export const medalFor = (score: number, targets: Targets): Medal | null =>
    [...MEDALS].reverse().find(m => score >= targets[m]) ?? null;

export function nextMedal(score: number, targets: Targets): { medal: Medal; at: number } | null {
    const medal = MEDALS.find(m => score < targets[m]);
    return medal ? { medal, at: targets[medal] } : null;
}

// The medal a turn earned, if it took the score past a new target
export function medalWon(before: number, after: number, targets: Targets): Medal | null {
    const medal = medalFor(after, targets);
    return medal !== medalFor(before, targets) ? medal : null;
}

export function countMedals(stats: OrbitStats): Record<Medal, number> {
    const counts = { bronze: 0, silver: 0, gold: 0 };
    for (const { medal } of Object.values(stats.results)) {
        if (medal && medal in counts) counts[medal]++;
    }
    return counts;
}
