import { useEffect, useState } from 'react';
import { cn } from '../../lib/utils';
import { solveReview } from '../../workers/solverClient';
import type { Review } from '../../workers/review';
import { HexBoard } from './tutorial/HexBoard';
import { decodeTurn } from './turnLog';

const scrollIntoDialog = (el: HTMLElement | null) => {
    el?.scrollIntoView({
        block: 'nearest',
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    });
};

// The three turns of a finished run that left the most on the board
export function MissedWords({ records, turns }: { records: Array<string | null>; turns: number }) {
    const [review, setReview] = useState<Review | null>(null);
    const [open, setOpen] = useState<number | null>(null);
    // The records arrive as a new array on every render of the dialog
    const key = JSON.stringify(records);

    useEffect(() => {
        const list = JSON.parse(key) as Array<string | null>;
        if (!list.some(Boolean)) return;
        let live = true;
        solveReview(list).then(r => { if (live) setReview(r); });
        return () => { live = false; };
    }, [key]);

    if (!review?.reviewed) return null;

    return (
        <section className="mt-5 pt-4 border-t border-secondary/30 text-left" aria-labelledby="orbit-missed-title">
            <h3 id="orbit-missed-title" className="text-sm font-semibold text-text-primary">Words you missed</h3>
            <p className="text-xs text-text-secondary mt-0.5">
                {review.missed.length ? 'The highest-scoring word you could have made without spinning again.' : 'You played the best word on every board.'}
                {review.reviewed < turns && ` Covers ${review.reviewed} of ${turns} turns.`}
            </p>
            <ul className="mt-2 space-y-1.5">
                {review.missed.map(m => (
                    <li key={m.turn} className="rounded-xl border border-secondary/30 bg-bg-secondary">
                        <button
                            type="button"
                            onClick={() => setOpen(o => (o === m.turn ? null : m.turn))}
                            aria-expanded={open === m.turn}
                            className="w-full min-h-12 px-3 py-1.5 flex items-center justify-between gap-2 text-left"
                        >
                            <span className="min-w-0">
                                <span className="block font-mono font-semibold text-text-primary break-all">
                                    {m.word.toUpperCase()} <span className="text-amber">+{m.points}</span>
                                </span>
                                <span className="block text-xs text-text-secondary break-all">
                                    Turn {m.turn} · {m.played ? `you played ${m.played.word.toUpperCase()} +${m.played.points}` : 'you passed'}
                                </span>
                            </span>
                            <span className={cn('text-xs font-medium shrink-0', open === m.turn ? 'text-text-secondary' : 'text-amber')}>
                                {open === m.turn ? 'Hide' : 'Show'}
                            </span>
                        </button>
                        {open === m.turn && (
                            <div ref={scrollIntoDialog} className="flex justify-center pb-3">
                                <HexBoard
                                    cells={decodeTurn(m.record).grid}
                                    selected={m.path}
                                    scale={0.65}
                                    label={`Board on turn ${m.turn} with ${m.word.toUpperCase()} highlighted`}
                                />
                            </div>
                        )}
                    </li>
                ))}
            </ul>
        </section>
    );
}
