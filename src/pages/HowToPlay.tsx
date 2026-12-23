import { useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, CalendarDays, Gem, History, Lightbulb, Medal, RefreshCw, Scissors, Type, Waves, type LucideIcon } from 'lucide-react';
import { Button } from '../components/ui/Button';
import { HexBoard } from '../components/orbit/tutorial/HexBoard';
import { Lesson } from '../components/orbit/tutorial/Lesson';
import { ValueChips } from '../components/orbit/tutorial/ValueChips';
import { makeBoard } from '../components/orbit/tutorial/geometry';
import { markOnboarded } from '../components/orbit/tutorial/onboarding';
import { DAILY_UNDOS, WAVE_GROWTH_EVERY, WAVE_START } from '../lib/orbit';

const ROWS = [3, 4, 3];
const WORD = makeBoard(ROWS, { b0: 'E', b1: 'C', b2: 'T', c0: 'O', c1: 'A', c2: 'S' });
const GOLD = makeBoard([3], { a0: 'S', a1: 'U', a2: 'N' }, ['a1']);
const FLOOD = makeBoard(ROWS, { b1: 'I', b2: 'T', c0: 'O', c1: 'N', c2: 'S' });
const SPIN_FROM = makeBoard([2, 3, 2], { a0: 'R', a1: 'P', b0: 'O', b1: 'I', b2: 'T', c0: 'E', c1: 'N' });
const SPIN_TO = makeBoard([2, 3, 2], { a0: 'O', a1: 'R', b0: 'E', b1: 'I', b2: 'P', c0: 'N', c1: 'T' });

const SCALE = 0.6;

function Card({ Icon, title, children }: { Icon: LucideIcon; title: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-secondary/40 bg-bg-secondary/60 p-5 flex flex-col items-center gap-3 text-center text-sm text-text-secondary">
      <h2 className="self-start text-lg font-semibold text-text-primary flex items-center gap-2">
        <Icon className="w-5 h-5 text-amber" aria-hidden="true" /> {title}
      </h2>
      {children}
    </section>
  );
}

const HowToPlay = () => {
  const [lesson, setLesson] = useState(false);
  const navigate = useNavigate();

  const finish = () => {
    markOnboarded();
    navigate('/');
  };

  return (
    <div className="page-container page-container--standard">
      <h1 className="page-title">How to Play WAXLE</h1>

      <div className="section-spacing flex flex-col items-center gap-3 text-center">
        <p className="text-text-secondary">Spell words on a honeycomb. Clear space before the flood fills it.</p>
        <Button size="lg" onClick={() => setLesson(true)}>Play the lesson</Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 section-spacing">
        <Card Icon={Type} title="Build words">
          <HexBoard cells={WORD} scale={SCALE} selected={['b1', 'c1', 'b2']} label="CAT traced across three touching tiles" />
          <p>Tap or swipe touching tiles, in order. 3+ letters, then Submit. Tiles above slide down.</p>
        </Card>

        <Card Icon={Gem} title="Score">
          <ValueChips />
          <p>
            <span className="font-semibold text-text-primary">×2</span> for 5–6 letters,{' '}
            <span className="font-semibold text-text-primary">×3</span> for 7+.
          </p>
          <HexBoard cells={GOLD} scale={SCALE} label="SUN with a gold U" />
          <p><span className="font-semibold text-gold">Gold</span> doubles a word. Two make ×4.</p>
        </Card>

        <Card Icon={Waves} title="The flood">
          <div className="flex items-center gap-1" role="img" aria-label="Next: R, A, E">
            <span className="mr-1 text-xs font-semibold tracking-wider text-amber">NEXT</span>
            {['R', 'A', 'E'].map(l => (
              <span key={l} className="flex h-7 w-7 items-center justify-center rounded-md border border-secondary/40 bg-bg-primary font-semibold text-text-primary">{l}</span>
            ))}
          </div>
          <HexBoard cells={FLOOD} scale={SCALE} label="A board with tiles settled at the bottom" />
          <p>
            After each word or <span className="font-semibold text-text-primary">Pass</span>, NEXT drops in and sinks.
            Waves start at {WAVE_START}, plus one every {WAVE_GROWTH_EVERY}. NEXT turns red when it won't fit.
            A tile with no room ends the run.
          </p>
        </Card>

        <Card Icon={RefreshCw} title="Spin">
          <div className="flex items-center gap-2">
            <HexBoard cells={SPIN_FROM} scale={0.5} pivot="b1" label="Before: the I is selected" />
            <ArrowRight className="w-5 h-5 text-amber shrink-0" aria-hidden="true" />
            <HexBoard cells={SPIN_TO} scale={0.5} pivot="b1" label="After: the ring turned one step" />
          </div>
          <p>Tap a tile, then drag around it (or scroll, or ←/→ and Enter). Spinning doesn't end your turn.</p>
          <p>First spin each turn is <span className="font-semibold text-text-primary">free</span>. Each extra spin adds 1 tile to the next drop.</p>
        </Card>

        <Card Icon={Scissors} title="Out-spell the flood">
          <p>A word at least as long as NEXT shrinks that wave by one. Nothing else does.</p>
        </Card>

        <Card Icon={Medal} title="Medals">
          <p>Each daily has bronze, silver and gold score targets. Pass one to win that medal.</p>
        </Card>

        <Card Icon={History} title="Hints and past days">
          <p><span className="font-semibold text-text-primary">Hint</span> (practice only): shows where to look. Press again to select the word.</p>
          <p><span className="font-semibold text-text-primary">Past days:</span> open Stats to play a missed daily. No medals or streak.</p>
        </Card>

        <Card Icon={CalendarDays} title="Daily & practice">
          <p><span className="font-semibold text-text-primary">Daily:</span> same board and tiles for all, one run. Share it and post your score.</p>
          <p><span className="font-semibold text-text-primary">Undo:</span> spins free; {DAILY_UNDOS} turns in the daily, same letters on replay.</p>
          <p><span className="font-semibold text-text-primary">Practice:</span> random boards, unlimited undos.</p>
        </Card>
      </div>

      <Card Icon={Lightbulb} title="Tips">
        <ul className="self-start space-y-1.5 text-left">
          <li>• Keep a path open from the top.</li>
          <li>• Endings (-S, -ED, -ING) stretch words.</li>
          <li>• Use Q, Z, J and X; don't bury them.</li>
          <li>• Keys: Enter submits, Backspace drops, Esc clears, Ctrl/⌘+Z undoes.</li>
        </ul>
      </Card>

      <div className="text-center py-6">
        <Link to="/" className="inline-flex h-12 px-8 items-center rounded-xl bg-amber text-bg-primary font-semibold">
          Play today's daily
        </Link>
      </div>

      {lesson && <Lesson onExit={() => setLesson(false)} onDone={finish} doneLabel="Play today's daily" />}
    </div>
  );
};

export default HowToPlay;
