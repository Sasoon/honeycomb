import { useEffect, useState, type Dispatch, type SetStateAction } from 'react';
import { saveStats, type DailyResult, type OrbitStats, type Targets } from '../../lib/orbit';
import { solveTargets } from '../../workers/solverClient';
import { medalFor } from './medals';

// Lets the opening drop play before the solver asks for the word list
const START_DELAY_MS = 400;

// The medal targets of one daily, or null while unknown. Also writes them and
// the medal into that day's result once both exist
export function useDailyTargets(
    wanted: boolean,
    date: string,
    result: DailyResult | undefined,
    setStats: Dispatch<SetStateAction<OrbitStats>>
): Targets | null {
    const [solved, setSolved] = useState<{ date: string; targets: Targets } | null>(null);
    const targets = result?.targets ?? (solved?.date === date ? solved.targets : null);
    const needed = wanted && !targets;

    useEffect(() => {
        if (!needed) return;
        const timer = window.setTimeout(() => {
            solveTargets(date).then(t => { if (t) setSolved({ date, targets: t }); });
        }, START_DELAY_MS);
        return () => window.clearTimeout(timer);
    }, [needed, date]);

    useEffect(() => {
        if (!targets || !result || result.targets) return;
        const medal = medalFor(result.score, targets);
        setStats(prev => {
            const current = prev.results[date];
            if (!current) return prev;
            const next = { results: { ...prev.results, [date]: { ...current, targets, ...(medal && { medal }) } } };
            saveStats(next);
            return next;
        });
    }, [targets, result, date, setStats]);

    return targets;
}
