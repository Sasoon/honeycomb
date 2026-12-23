import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Share2 } from 'lucide-react';
import { Button } from '../ui/Button';
import { OrbitModal } from './OrbitModal';
import { MedalResult, MedalTargets } from './MedalViews';
import { MissedWords } from './MissedWords';
import { RecentDays } from './RecentDays';
import {
    actionStrip,
    formatCountdown,
    msUntilLocalMidnight,
    type Action,
    type DailyResult,
    type OrbitStats,
    type StatsSummary,
    type Targets,
} from '../../lib/orbit';

type ResultsModalProps = {
    onClose: () => void;
    mode: 'daily' | 'practice' | 'past';
    // The daily number of the past day being played, else null
    pastNo: number | null;
    onToday: () => void;
    onPlayPast: (date: string) => void;
    // The past day with a run in progress
    resumeDate?: string;
    openDate?: string;
    gameOver: boolean;
    score: number;
    waves: number;
    wordCount: number;
    best: string;
    actionLog: Action[];
    summary: StatsSummary;
    dailyResult?: DailyResult;
    onShare: () => void;
    onPractice: () => void;
    onNewPractice: () => void;
    onSubmitScore: (name: string) => Promise<void>;
    savedName: string;
    stats: OrbitStats;
    today: string;
    // Null in practice and while the solver has not answered
    targets: Targets | null;
    hints: number;
    turnRecords: Array<string | null>;
};

function Countdown() {
    const [ms, setMs] = useState(msUntilLocalMidnight);
    useEffect(() => {
        const t = window.setInterval(() => setMs(msUntilLocalMidnight()), 1000);
        return () => window.clearInterval(t);
    }, []);
    return (
        <p className="text-xs text-text-secondary">
            Next daily in <span className="font-semibold tabular-nums text-text-primary">{formatCountdown(ms)}</span>
        </p>
    );
}

function Stat({ value, label }: { value: number; label: string }) {
    return (
        <div className="flex flex-col items-center">
            <span className="text-2xl font-bold text-text-primary tabular-nums">{value}</span>
            <span className="text-[10px] leading-tight uppercase tracking-wide text-text-muted text-center">{label}</span>
        </div>
    );
}

function SubmitScore({ result, onSubmit, savedName }: {
    result: DailyResult;
    onSubmit: (name: string) => Promise<void>;
    savedName: string;
}) {
    const [name, setName] = useState(savedName);
    const [status, setStatus] = useState<'idle' | 'sending' | 'error'>('idle');
    const [error, setError] = useState('');

    if (result.submitted) {
        const { rank, total } = result.submitted;
        return (
            <p className="text-sm text-text-secondary">
                {rank ? <>Ranked <span className="font-bold text-amber">#{rank}</span>{total ? ` of ${total}` : ''} today · </> : 'Submitted · '}
                <Link to="/leaderboard" className="text-amber underline underline-offset-2">Leaderboard</Link>
            </p>
        );
    }

    const trimmed = name.trim();
    const submit = async (e: FormEvent) => {
        e.preventDefault();
        if (trimmed.length < 2 || status === 'sending') return;
        setStatus('sending');
        try {
            await onSubmit(trimmed);
            setStatus('idle');
        } catch (err) {
            // Surface the server's reason (e.g. a rejected name) when it gave one
            const msg = err instanceof Error ? err.message : '';
            setError(/failed|fetch|network|json/i.test(msg) || !msg ? "Couldn't reach the leaderboard. Try again?" : msg);
            setStatus('error');
        }
    };

    return (
        <form onSubmit={submit} className="space-y-1.5">
            <div className="flex gap-2">
                <input
                    value={name}
                    onChange={e => { setName(e.target.value); setStatus('idle'); }}
                    maxLength={20}
                    placeholder="Your name"
                    aria-label="Name for the leaderboard"
                    className="flex-1 min-w-0 h-10 px-3 rounded-xl bg-bg-secondary border border-secondary/40 text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-amber/50"
                />
                <Button type="submit" variant="secondary" disabled={trimmed.length < 2 || status === 'sending'}>
                    {status === 'sending' ? 'Sending…' : 'Post score'}
                </Button>
            </div>
            {status === 'error' && (
                <p className="text-xs text-red-400">{error}</p>
            )}
        </form>
    );
}

export function ResultsModal(props: ResultsModalProps) {
    const { mode, gameOver, score, waves, wordCount, best, actionLog, summary, dailyResult, targets } = props;
    const isDaily = mode === 'daily';
    const isPast = mode === 'past';
    const strip = actionStrip(actionLog);

    return (
        <OrbitModal onClose={props.onClose} labelledBy="orbit-results-title" className="text-center">
            {gameOver ? (
                <>
                    <h2 id="orbit-results-title" className="text-xl font-bold text-text-primary">
                        The board is full
                    </h2>
                    <p className="text-3xl font-bold text-amber tabular-nums mt-1">
                        {score} <span className="text-sm text-text-secondary font-medium">pts</span>
                    </p>
                    {targets && <MedalResult score={score} targets={targets} />}
                    {isPast && (
                        <p className="text-xs text-text-secondary mt-1">
                            Daily #{props.pastNo}, a past day. No medals or streak.
                        </p>
                    )}
                    <p className="text-text-secondary text-sm mt-1">
                        {waves} {waves === 1 ? 'wave' : 'waves'} · {wordCount} {wordCount === 1 ? 'word' : 'words'}
                        {best && <> · best <span className="font-mono font-semibold text-text-primary">{best.toUpperCase()}</span></>}
                        {props.hints > 0 && <> · {props.hints} {props.hints === 1 ? 'hint' : 'hints'}</>}
                    </p>
                </>
            ) : (
                <h2 id="orbit-results-title" className="text-xl font-bold text-text-primary">Daily stats</h2>
            )}

            {targets && <MedalTargets score={score} targets={targets} />}

            {!gameOver && <Button onClick={props.onClose} className="w-full mt-4">Back to the game</Button>}
            <div className="flex gap-3 justify-center mt-4">
                {gameOver && (
                    <Button onClick={props.onShare} variant="secondary" className="flex-1">
                        <Share2 size={16} /> Share
                    </Button>
                )}
                {isDaily && <Button onClick={props.onPractice} variant={gameOver ? 'default' : 'secondary'} className="flex-1">Practice</Button>}
                {isPast && <Button onClick={props.onToday} variant={gameOver ? 'default' : 'secondary'} className="flex-1">Today's daily</Button>}
                {mode === 'practice' && gameOver && <Button onClick={props.onNewPractice} className="flex-1">Play again</Button>}
            </div>

            {isDaily && dailyResult && (
                <div className="mt-3"><Countdown /></div>
            )}

            {isDaily && gameOver && dailyResult && dailyResult.score > 0 && (
                <div className="mt-4">
                    <SubmitScore result={dailyResult} onSubmit={props.onSubmitScore} savedName={props.savedName} />
                </div>
            )}

            {gameOver && strip && (
                <div className="mt-4">
                    <p className="text-sm leading-5 tracking-wide whitespace-pre-line" aria-label="Turn history">
                        {strip}
                    </p>
                    <p className="text-[11px] text-text-muted mt-1">
                        {/* Hard spaces keep each square on the line of its meaning */}
                        One square per turn: ⬛&nbsp;pass · 🟨&nbsp;3–4&nbsp;letters · 🟩&nbsp;5–6 · 🟪&nbsp;7+
                    </p>
                </div>
            )}

            <div className="grid grid-cols-4 gap-2 my-4 py-4 border-y border-secondary/30">
                <Stat value={summary.played} label="Played" />
                <Stat value={summary.currentStreak} label="Streak" />
                <Stat value={summary.maxStreak} label="Max streak" />
                <Stat value={summary.best} label="Best" />
            </div>

            <RecentDays stats={props.stats} today={props.today} resumeDate={props.resumeDate} openDate={props.openDate} onPlay={props.onPlayPast} />

            {gameOver && <MissedWords records={props.turnRecords} turns={actionLog.length} />}
        </OrbitModal>
    );
}
