import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { RotateCw } from 'lucide-react';
import type { HexCell } from '../../HexGrid';
import { Button } from '../../ui/Button';
import { cn } from '../../../lib/utils';
import { RING_OFFSETS, isAdjacent, letterValue, scoreWord } from '../../../lib/orbit';
import { haptics } from '../../../lib/haptics';
import { sfx } from '../../../lib/sfx';
import { HexBoard } from './HexBoard';
import { PITCH_X, TILE_W, boardSize, cellX, cellY, makeBoard } from './geometry';
import { ScoreRules } from './ScoreRules';

const ROWS = [3, 4, 3];
const FIRST_WORD = 'CAT';
const SPIN_WORD = 'SPIN';
const PIVOT = 'b1';
const START = { c0: 'O', c2: 'S', b0: 'E' };
// NEXT, in the order the tiles sink: deepest free cell first
const WAVE: Array<[string, string]> = [['c1', 'N'], ['b1', 'I'], ['b2', 'T'], ['b3', 'A'], ['a0', 'R'], ['a1', 'P']];
const DRAG_THRESHOLD_PX = 8;
const TURN_MS = 180;
const ADVANCE_MS = 800;

const firstBoard = () => makeBoard(ROWS, { ...START, b1: 'C', c1: 'A', b2: 'T' });
const floodBoard = (landed: boolean) => makeBoard(ROWS, { ...START, ...(landed ? Object.fromEntries(WAVE) : null) });

const mod = (a: number, n: number) => ((a % n) + n) % n;

function ringOf(cells: HexCell[], pivotId: string): HexCell[] {
    const pivot = cells.find(c => c.id === pivotId)!;
    return RING_OFFSETS.flatMap(([dr, dc]) =>
        cells.filter(c => c.position.row === pivot.position.row + dr && c.position.col === pivot.position.col + dc));
}

const fitScale = () => {
    const { width, height } = boardSize(firstBoard());
    return Math.min(1.3, (Math.min(window.innerWidth, 440) - 32) / width, Math.max(0.7, (window.innerHeight - 340) / height));
};

type LessonProps = {
    onExit: () => void;
    onDone: () => void;
    doneLabel: string;
};

type Gesture =
    | { kind: 'swipe'; start: string; last: string; moved: boolean; path: string[] }
    | { kind: 'dial'; x: number; y: number; cx: number; cy: number; active: boolean; angle: number; accum: number };

export function Lesson({ onExit, onDone, doneLabel }: LessonProps) {
    const [step, setStep] = useState(0);
    const [cells, setCells] = useState(firstBoard);
    const [selected, setSelected] = useState<string[]>([]);
    const [dropped, setDropped] = useState(false);
    const [armed, setArmed] = useState(false);
    const [turn, setTurn] = useState(0);
    const [dragging, setDragging] = useState(false);
    const [locking, setLocking] = useState(false);
    const [spun, setSpun] = useState(false);
    const [scored, setScored] = useState(0);
    const [nudge, setNudge] = useState({ text: '', n: 0 });
    const [scale, setScale] = useState(fitScale);
    const panelRef = useRef<HTMLDivElement>(null);
    const promptRef = useRef<HTMLParagraphElement>(null);
    const gesture = useRef<Gesture | null>(null);
    const suppressClick = useRef(false);
    const timer = useRef(0);

    useEffect(() => {
        const update = () => setScale(fitScale());
        window.addEventListener('resize', update);
        return () => window.removeEventListener('resize', update);
    }, []);
    useEffect(() => () => window.clearTimeout(timer.current), []);
    useEffect(() => {
        const prev = document.activeElement as HTMLElement | null;
        return () => prev?.focus?.();
    }, []);
    // Each step announces itself and restarts keyboard order above the board
    useEffect(() => { promptRef.current?.focus(); }, [step]);

    const say = useCallback((text: string) => setNudge(v => ({ text, n: v.n + 1 })), []);

    const spinStage = step === 2 && !spun;
    const word = step === 0 ? FIRST_WORD : step === 2 && spun ? SPIN_WORD : null;
    const busy = scored > 0 || locking;
    const complete = !!word && selected.length === word.length && !busy;

    const ring = useMemo(() => (spinStage && armed ? ringOf(cells, PIVOT) : []), [spinStage, armed, cells]);

    // ---------- spelling ----------

    // Returns the new path, or why the tile can't join it
    const extend = (path: string[], cell: HexCell): string[] | string => {
        const at = path.indexOf(cell.id);
        if (at >= 0) return path.slice(0, at === path.length - 1 ? at : at + 1);
        const need = word![path.length];
        if (cell.letter !== need) {
            if (!need) return 'That spells it. Press Submit.';
            return path.length ? `Next letter: ${need}.` : `Start with ${need}.`;
        }
        const last = cells.find(c => c.id === path[path.length - 1]);
        return last && !isAdjacent(last, cell) ? 'Each tile must touch the one before.' : [...path, cell.id];
    };

    const select = (next: string[]) => {
        if (next.length > selected.length) sfx.select(next.length - 1);
        else sfx.deselect();
        haptics.select();
        setNudge(v => ({ text: '', n: v.n }));
        setSelected(next);
    };

    const submit = () => {
        if (!complete) return;
        const letters = selected.map(id => cells.find(c => c.id === id)!.letter);
        setScored(scoreWord(letters, 0).total);
        setCells(cells.map(c => (selected.includes(c.id) ? { ...c, letter: '' } : c)));
        setSelected([]);
        setNudge(v => ({ text: '', n: v.n }));
        sfx.word(letters.length, 0);
        haptics.success();
        timer.current = window.setTimeout(() => {
            setScored(0);
            if (step === 0) setCells(floodBoard(false));
            setStep(step + 1);
        }, ADVANCE_MS);
    };

    // ---------- spinning ----------

    const commit = (k: number) => {
        if (mod(k, ring.length) === 0) {
            setTurn(0);
            return;
        }
        if (mod(k, ring.length) !== 1) {
            setTurn(0);
            say('Not there yet. Turn one step clockwise.');
            return;
        }
        setTurn(k);
        setLocking(true);
        timer.current = window.setTimeout(() => {
            setCells(prev => prev.map(c => {
                const i = ring.findIndex(r => r.id === c.id);
                return i < 0 ? c : { ...c, letter: ring[mod(i - k, ring.length)].letter };
            }));
            setTurn(0);
            setArmed(false);
            setLocking(false);
            setSpun(true);
            setNudge(v => ({ text: '', n: v.n }));
            sfx.spinLock(true);
            haptics.success();
        }, window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : TURN_MS);
    };

    const onCell = (cell: HexCell) => {
        if (suppressClick.current) {
            suppressClick.current = false;
            return;
        }
        if (busy) return;
        if (spinStage) {
            if (cell.id !== PIVOT) say(armed ? 'Drag around the I, or press Turn.' : 'Tap the I in the middle.');
            else if (turn) commit(turn);
            else {
                setArmed(!armed);
                setNudge(v => ({ text: '', n: v.n }));
                sfx.select(0);
            }
            return;
        }
        if (!word) return;
        const next = extend(selected, cell);
        if (typeof next === 'string') say(next);
        else select(next);
    };

    // ---------- pointer: swipe to trace, drag to spin ----------

    const tileAt = (x: number, y: number) => cells.find(c => {
        const r = panelRef.current?.querySelector(`[data-tcell="${c.id}"]`)?.getBoundingClientRect();
        return c.letter && r && Math.hypot(x - r.x - r.width / 2, y - r.y - r.height / 2) < r.width * 0.42;
    });

    const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
        if (busy || !e.isPrimary) return;
        if (spinStage) {
            const r = panelRef.current?.querySelector(`[data-tcell="${PIVOT}"]`)?.getBoundingClientRect();
            if (!armed || !r) return;
            const cx = r.x + r.width / 2;
            const cy = r.y + r.height / 2;
            const dist = Math.hypot(e.clientX - cx, e.clientY - cy) / (r.width / TILE_W);
            if (dist < 0.55 * PITCH_X || dist > 1.7 * PITCH_X) return;
            const angle = Math.atan2(e.clientY - cy, e.clientX - cx);
            gesture.current = { kind: 'dial', x: e.clientX, y: e.clientY, cx, cy, active: false, angle, accum: turn };
        } else if (word) {
            const cell = tileAt(e.clientX, e.clientY);
            if (cell) gesture.current = { kind: 'swipe', start: cell.id, last: cell.id, moved: false, path: selected };
        }
    };

    const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
        const g = gesture.current;
        if (!g) return;
        // Released outside the board before the pointer was captured
        if (!e.buttons) {
            onPointerUp();
            return;
        }
        if (g.kind === 'swipe') {
            const cell = tileAt(e.clientX, e.clientY);
            if (!cell || cell.id === g.last) return;
            g.last = cell.id;
            let path = g.path;
            if (!g.moved) {
                g.moved = true;
                e.currentTarget.setPointerCapture(e.pointerId);
                const start = cells.find(c => c.id === g.start)!;
                if (!path.includes(start.id)) {
                    const first = extend(path, start);
                    if (typeof first !== 'string') path = first;
                }
            }
            // Sliding back one tile drops the newest; other tiles only join
            const at = path.indexOf(cell.id);
            const next = at >= 0 ? (at === path.length - 2 ? path.slice(0, -1) : path) : extend(path, cell);
            if (typeof next !== 'string' && next.join() !== g.path.join()) {
                g.path = next;
                select(next);
            }
            return;
        }
        if (!g.active) {
            if (Math.hypot(e.clientX - g.x, e.clientY - g.y) < DRAG_THRESHOLD_PX) return;
            g.active = true;
            setDragging(true);
            e.currentTarget.setPointerCapture(e.pointerId);
        }
        const angle = Math.atan2(e.clientY - g.cy, e.clientX - g.cx);
        let delta = angle - g.angle;
        if (delta > Math.PI) delta -= 2 * Math.PI;
        if (delta < -Math.PI) delta += 2 * Math.PI;
        g.angle = angle;
        const before = Math.round(g.accum);
        g.accum += delta / (Math.PI / 3);
        if (Math.round(g.accum) !== before) sfx.spinTick();
        setTurn(g.accum);
    };

    const onPointerUp = () => {
        const g = gesture.current;
        gesture.current = null;
        if (!g) return;
        const moved = g.kind === 'swipe' ? g.moved : g.active;
        if (!moved) return;
        // The click that follows a gesture (if any) fires right after pointerup;
        // it must not toggle a tile, but the next real one must get through
        suppressClick.current = true;
        window.setTimeout(() => { suppressClick.current = false; }, 0);
        if (g.kind === 'dial') {
            setDragging(false);
            commit(Math.round(g.accum));
        }
    };

    // ---------- keyboard ----------

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            const t = e.target as HTMLElement;
            const onControl = t.tagName === 'BUTTON' && !t.dataset.tcell;
            if (e.key === 'Escape') {
                e.stopPropagation();
                if (selected.length || armed) {
                    setSelected([]);
                    setArmed(false);
                    setTurn(0);
                } else onExit();
            } else if (e.key === 'Tab') {
                const items = panelRef.current!.querySelectorAll<HTMLElement>('button:not([disabled])');
                const first = items[0];
                const last = items[items.length - 1];
                const inside = panelRef.current!.contains(t) && t !== panelRef.current;
                if (e.shiftKey && (t === first || !inside)) { e.preventDefault(); last.focus(); }
                else if (!e.shiftKey && t === last) { e.preventDefault(); first.focus(); }
            } else if (ring.length && !locking && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
                e.preventDefault();
                setTurn(v => Math.round(v) + (e.key === 'ArrowRight' ? 1 : -1));
                sfx.spinTick();
            } else if (e.key === 'Enter' && turn && !locking && !onControl) {
                e.preventDefault();
                commit(turn);
            } else if (e.key === 'Enter' && complete && !onControl) {
                e.preventDefault();
                submit();
            } else if (e.key === 'Backspace' && selected.length) {
                e.preventDefault();
                setSelected(selected.slice(0, -1));
            }
        };
        window.addEventListener('keydown', onKey, true);
        return () => window.removeEventListener('keydown', onKey, true);
    });

    // ---------- view ----------

    const offsets = new Map(ring.map((c, i) => {
        const k = Math.floor(turn);
        const f = turn - k;
        const a = ring[mod(i + k, ring.length)];
        const b = ring[mod(i + k + 1, ring.length)];
        return [c.id, {
            x: cellX(a) + (cellX(b) - cellX(a)) * f - cellX(c),
            y: cellY(a) + (cellY(b) - cellY(a)) * f - cellY(c),
        }];
    }));

    const prompt = [
        `Tap or swipe to spell ${FIRST_WORD}, then submit.`,
        dropped ? 'When a tile has no room to land, the run is over.' : 'After every word, the NEXT tiles drop in.',
        spun ? `Now spell ${SPIN_WORD} and submit it.`
            : armed ? 'Drag around the I, one step clockwise.' : 'Tap the I to spin the tiles around it.',
        'Long words win.',
    ][step];

    const showNext = step === 0 || (step === 1 && !dropped);
    const spelled = selected.map(id => cells.find(c => c.id === id)!.letter).join('');

    return (
        <div className="fixed inset-0 z-50 bg-bg-primary overflow-y-auto anim-backdrop-in">
            <div
                ref={panelRef}
                role="dialog"
                aria-modal="true"
                aria-label="How to play"
                className="mx-auto flex min-h-full w-full max-w-md flex-col items-center px-4 pb-4 pt-2 md:justify-center"
            >
                <div className="flex w-full items-center justify-between">
                    <div className="flex gap-1.5" role="img" aria-label={`Step ${step + 1} of 4`}>
                        {[0, 1, 2, 3].map(i => (
                            <span key={i} className={cn('h-1.5 w-6 rounded-full', i <= step ? 'bg-amber' : 'bg-secondary/40')} />
                        ))}
                    </div>
                    <button
                        type="button"
                        onClick={onExit}
                        aria-label="Skip lesson"
                        className="h-11 min-w-11 px-3 rounded-lg text-sm font-semibold text-text-secondary hover:text-text-primary hover:bg-secondary/20"
                    >
                        Skip
                    </button>
                </div>

                <p
                    ref={promptRef}
                    tabIndex={-1}
                    className="mt-2 flex min-h-14 items-center text-center text-lg font-semibold text-text-primary outline-none"
                >
                    {prompt}
                </p>

                {step === 3 ? (
                    <>
                        <ScoreRules />
                        <Button size="lg" onClick={onDone} className="mt-5 w-full">{doneLabel}</Button>
                    </>
                ) : (
                    <>
                        <div className="my-3 flex h-8 items-center gap-1" aria-label={showNext ? `Next: ${WAVE.map(w => w[1]).join(' ')}` : undefined} role={showNext ? 'img' : undefined}>
                            {showNext && (
                                <>
                                    <span className="mr-1 text-xs font-semibold tracking-wider text-amber">NEXT</span>
                                    {WAVE.map(([id, letter]) => (
                                        <span key={id} className="flex h-7 w-7 items-center justify-center rounded-md border border-secondary/40 bg-bg-secondary text-sm font-semibold text-text-primary">
                                            {letter}
                                        </span>
                                    ))}
                                </>
                            )}
                            {step === 2 && (
                                <span className="text-xs text-text-secondary">Your first spin each turn is free.</span>
                            )}
                        </div>

                        <div className="relative">
                            <HexBoard
                                cells={cells}
                                scale={scale}
                                selected={selected}
                                ring={ring.map(c => c.id)}
                                pivot={ring.length ? PIVOT : null}
                                hint={spinStage && !armed ? PIVOT : null}
                                dropping={step === 1 && dropped ? WAVE.map(w => w[0]) : []}
                                offsets={offsets}
                                turning={dragging || turn !== 0}
                                smooth={!dragging && turn !== 0}
                                onCell={onCell}
                                onPointerDown={onPointerDown}
                                onPointerMove={onPointerMove}
                                onPointerUp={onPointerUp}
                                label="Lesson board"
                            />
                            {scored > 0 && (
                                <span className="orbit-scorefx" style={{ left: '50%', top: '30%' }}>+{scored}</span>
                            )}
                        </div>

                        <div className="mt-3 flex h-9 items-center text-lg font-bold tracking-[0.12em] text-amber" aria-live="polite">
                            {spelled && <span aria-label={`Selected ${spelled.split('').join(' ')}`}>{spelled}</span>}
                            {complete && <span className="ml-2 text-sm tracking-normal">+{spelled.split('').reduce((a, l) => a + letterValue(l), 0)}</span>}
                        </div>
                        <p className="min-h-5 text-center text-sm text-gold" aria-live="polite">
                            {/* keyed so a repeated nudge is announced and seen again */}
                            <span key={nudge.n} className="inline-block anim-chip-in">{nudge.text}</span>
                        </p>

                        <div className="mt-2 flex w-full justify-center">
                            {word && (
                                <Button size="lg" onClick={submit} disabled={!complete} className="w-48">Submit</Button>
                            )}
                            {step === 1 && (
                                <Button size="lg" onClick={() => {
                                    if (dropped) {
                                        setStep(2);
                                        return;
                                    }
                                    setCells(floodBoard(true));
                                    setDropped(true);
                                    sfx.land(0.3);
                                    promptRef.current?.focus();
                                }} className="w-48">
                                    {dropped ? 'Next' : 'Drop them'}
                                </Button>
                            )}
                            {spinStage && (
                                <Button size="lg" variant="secondary" disabled={!armed || locking} onClick={() => commit(1)} className="w-48">
                                    <RotateCw size={16} aria-hidden="true" /> Turn
                                </Button>
                            )}
                        </div>
                    </>
                )}
            </div>
        </div>
    );
}
