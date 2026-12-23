import { useState } from 'react';
import { cn } from '../../lib/utils';
import { DAILY_EPOCH, addDays, dayNumber, type OrbitStats } from '../../lib/orbit';
import { MedalHex } from './MedalViews';
import { MEDALS, MEDAL_NAME, MEDAL_TEXT, countMedals } from './medals';

const DAYS = 14;
const BAR_PX = 40;

const shortDate = (date: string) =>
    new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

type RecentDaysProps = {
    stats: OrbitStats;
    today: string;
    resumeDate?: string;
    // An earlier daily still being played for real, so not a missed one
    openDate?: string;
    onPlay: (date: string) => void;
};

// Medal totals and the last two weeks as score bars. A letter under each bar
// names its medal, so colour is never the only signal. The bars are too thin
// to tap, so missed days are offered as their own buttons
export function RecentDays({ stats, today, resumeDate, openDate, onPlay }: RecentDaysProps) {
    const [picking, setPicking] = useState(false);
    const counts = countMedals(stats);
    const days = Array.from({ length: DAYS }, (_, i) => {
        const date = addDays(today, i - DAYS + 1);
        return { date, result: stats.results[date] };
    });
    const top = Math.max(1, ...days.map(d => d.result?.score ?? 0));
    const missed = days.filter(d => !d.result && d.date !== today && d.date !== openDate && d.date >= DAILY_EPOCH).reverse();

    return (
        <section className="mb-5" aria-label="Recent days">
            <ul className="flex justify-center gap-4 mb-3" aria-label="Medals won">
                {[...MEDALS].reverse().map(m => (
                    <li key={m} className="flex items-center gap-1.5 text-sm text-text-secondary">
                        <MedalHex medal={m} />
                        <span className="font-bold text-text-primary tabular-nums">{counts[m]}</span>
                        <span className="text-xs">{m}</span>
                    </li>
                ))}
            </ul>
            <div className="flex items-end gap-1" aria-hidden="true">
                {days.map(({ date, result }) => (
                    <div
                        key={date}
                        className="flex-1 flex flex-col items-center justify-end gap-0.5"
                        title={`${shortDate(date)}: ${result ? `${result.score} pts` : 'not played'}`}
                    >
                        {result ? (
                            <div
                                className={cn('w-full rounded-sm bg-current', result.medal ? MEDAL_TEXT[result.medal] : 'text-secondary')}
                                style={{ height: Math.max(4, Math.round((result.score / top) * BAR_PX)) }}
                            />
                        ) : (
                            <div className="w-full h-px bg-secondary/40" />
                        )}
                        <span className="h-3 text-[9px] leading-3 font-bold text-text-secondary">
                            {result?.medal ? MEDAL_NAME[result.medal][0] : ''}
                        </span>
                        <span className={cn('h-0.5 w-full rounded-full', date === today && 'bg-amber')} />
                    </div>
                ))}
            </div>
            <div className="flex justify-between text-[10px] text-text-muted mt-1" aria-hidden="true">
                <span>{shortDate(days[0].date)}</span>
                <span className="text-amber">Today</span>
            </div>
            <ul className="sr-only" aria-label={`Scores of the last ${DAYS} days`}>
                {days.map(({ date, result }) => (
                    <li key={date}>
                        {date === today ? 'Today' : shortDate(date)}: {result
                            ? `${result.score} points${result.medal ? `, ${result.medal} medal` : ''}`
                            : 'not played'}
                    </li>
                ))}
            </ul>
            {missed.length > 0 && (
                <div className="mt-3">
                    <button
                        onClick={() => setPicking(p => !p)}
                        aria-expanded={picking}
                        className="w-full h-10 rounded-xl bg-secondary/25 text-sm font-semibold text-text-primary hover:bg-secondary/40 transition-colors"
                    >
                        Play a missed day
                    </button>
                    {picking && (
                        <ul className="grid grid-cols-3 gap-2 mt-2">
                            {missed.map(({ date }) => (
                                <li key={date}>
                                    <button
                                        onClick={() => onPlay(date)}
                                        className={cn(
                                            'w-full min-h-10 py-1 rounded-lg border text-xs leading-4 text-text-secondary hover:text-text-primary transition-colors',
                                            date === resumeDate ? 'border-amber' : 'border-secondary/40'
                                        )}
                                    >
                                        <span className="block font-bold text-text-primary">#{dayNumber(date)}</span>
                                        {date === resumeDate ? 'resume' : shortDate(date)}
                                    </button>
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
            )}
        </section>
    );
}
