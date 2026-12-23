import { useState } from 'react';
import { RefreshCw, Sigma, Type, Waves, Scissors } from 'lucide-react';
import { Button } from '../ui/Button';
import { OrbitModal } from './OrbitModal';
import { Lesson } from './tutorial/Lesson';
import { isOnboarded } from './tutorial/onboarding';

const RULES = [
    { Icon: Type, body: 'Tap or swipe touching tiles: 3+ letters.' },
    { Icon: Sigma, body: 'Letter points, ×2 at 5–6, ×3 at 7+. Gold doubles.' },
    { Icon: Waves, body: 'NEXT drops after each turn. No room, run over.' },
    { Icon: RefreshCw, body: 'To spin, tap a tile, then drag around it. First is free; each extra spin adds 1 tile to the next drop.' },
    { Icon: Scissors, body: 'A word as long as NEXT shrinks that wave by 1.' },
];

// A new player gets the playable lesson; after that "?" opens the short card
export function HelpModal({ onClose }: { onClose: () => void }) {
    const [firstRun] = useState(() => !isOnboarded());
    const [lesson, setLesson] = useState(firstRun);

    if (lesson) {
        return <Lesson onExit={onClose} onDone={onClose} doneLabel={firstRun ? "Play today's daily" : 'Back to the game'} />;
    }

    return (
        <OrbitModal onClose={onClose} labelledBy="orbit-help-title">
            <h2 id="orbit-help-title" className="text-xl font-bold text-text-primary mb-4 text-center">
                How to play
            </h2>
            <ul className="space-y-3 text-sm text-text-secondary mb-5">
                {RULES.map(({ Icon, body }) => (
                    <li key={body} className="flex gap-3">
                        <Icon size={18} className="shrink-0 mt-px text-amber" aria-hidden="true" />
                        {body}
                    </li>
                ))}
            </ul>
            <Button onClick={onClose} className="w-full">Let's go</Button>
            <Button variant="ghost" onClick={() => setLesson(true)} className="mt-2 w-full">Replay the lesson</Button>
        </OrbitModal>
    );
}
