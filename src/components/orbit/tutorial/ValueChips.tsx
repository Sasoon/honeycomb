import { letterValue } from '../../../lib/orbit';

const GROUPS = ['AEIOULNRST', 'DG', 'BCMP', 'FHVWY', 'K', 'JX', 'QZ'];

export function ValueChips() {
    return (
        <ul className="flex flex-wrap justify-center gap-1" aria-label="Letter values">
            {GROUPS.map(letters => (
                <li key={letters} className="rounded-lg border border-secondary/40 bg-bg-secondary px-1.5 py-1 text-center">
                    <span className="block font-mono text-xs text-text-secondary">{letters}</span>
                    <span className="block text-sm font-bold text-amber tabular-nums">{letterValue(letters[0])}</span>
                </li>
            ))}
        </ul>
    );
}
