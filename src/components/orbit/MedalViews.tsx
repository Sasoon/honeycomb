import { Check } from 'lucide-react';
import { cn } from '../../lib/utils';
import type { Medal, Targets } from '../../lib/orbit';
import { MEDALS, MEDAL_NAME, MEDAL_TEXT, medalFor, nextMedal } from './medals';

export function MedalHex({ medal, size = 16 }: { medal: Medal; size?: number }) {
    return (
        <svg
            viewBox="0 0 70 80"
            width={size * 0.875}
            height={size}
            className={cn('shrink-0 fill-current', MEDAL_TEXT[medal])}
            aria-hidden="true"
        >
            <path d="M35 0 70 20v40L35 80 0 60V20Z" />
        </svg>
    );
}

// The quiet "what's next" line in the phone top bar, where only a few
// characters fit beside the NEXT strip
export function MedalCue({ score, targets }: { score: number; targets: Targets }) {
    const next = nextMedal(score, targets);
    return (
        <span className={cn('text-[10px] leading-3 font-semibold tabular-nums whitespace-nowrap', MEDAL_TEXT[next?.medal ?? 'gold'])}>
            {next ? `${next.medal} ${next.at}` : 'gold won'}
        </span>
    );
}

// All three targets of the day, the reached ones ticked
export function MedalTargets({ score, targets }: { score: number; targets: Targets }) {
    return (
        <ul className="flex justify-center gap-3 mt-2 text-xs tabular-nums" aria-label="Medal targets">
            {MEDALS.map(m => {
                const reached = score >= targets[m];
                return (
                    <li key={m} className="flex flex-col items-center gap-0.5">
                        <MedalHex medal={m} size={14} />
                        <span className={reached ? 'font-semibold text-text-primary' : 'text-text-secondary'}>{MEDAL_NAME[m]}</span>
                        <span className="flex items-center gap-0.5 text-text-secondary">
                            {targets[m]}
                            {reached && <Check size={12} className="text-amber" aria-label="reached" />}
                        </span>
                    </li>
                );
            })}
        </ul>
    );
}

// The medal of a finished daily and how far the next one was
export function MedalResult({ score, targets }: { score: number; targets: Targets }) {
    const medal = medalFor(score, targets);
    const next = nextMedal(score, targets);
    return (
        <p className="flex items-center justify-center gap-1.5 mt-1 text-sm text-text-secondary">
            {medal && <MedalHex medal={medal} size={20} />}
            <span className="font-semibold text-text-primary">{medal ? `${MEDAL_NAME[medal]} medal` : 'No medal'}</span>
            {next && <span>· {next.at - score} pts from {next.medal}</span>}
        </p>
    );
}
