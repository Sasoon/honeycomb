import { makeBoard } from './geometry';
import { HexBoard } from './HexBoard';
import { ValueChips } from './ValueChips';

const GOLD = makeBoard([1], { a0: 'A' }, ['a0']);

export function ScoreRules() {
    return (
        <div className="w-full space-y-3 text-sm text-text-secondary">
            <ValueChips />
            <div className="grid grid-cols-2 gap-2 text-center">
                <p className="rounded-xl border border-secondary/40 bg-bg-secondary py-2">
                    <span className="block text-2xl font-bold text-amber">×2</span>5–6 letters
                </p>
                <p className="rounded-xl border border-secondary/40 bg-bg-secondary py-2">
                    <span className="block text-2xl font-bold text-amber">×3</span>7+ letters
                </p>
            </div>
            <div className="flex items-center justify-center gap-3">
                <HexBoard cells={GOLD} scale={0.6} label="A gold tile" />
                <p><span className="font-semibold text-gold">Gold</span> tiles double the word.</p>
            </div>
            <p className="text-center">A word at least as long as NEXT makes that wave one tile smaller.</p>
        </div>
    );
}
