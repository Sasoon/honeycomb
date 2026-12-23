// Another tab may have written since this one loaded, so every change to a
// day's result is applied on top of what is stored now
import { loadStats, saveStats, type DailyResult, type OrbitStats } from '../../lib/orbit';

export function updateResult(
    stats: OrbitStats,
    date: string,
    change: (current: DailyResult | undefined) => DailyResult | undefined
): OrbitStats {
    const results = { ...stats.results, ...loadStats().results };
    const next = change(results[date]);
    if (next) results[date] = next;
    saveStats({ results });
    return { results };
}
