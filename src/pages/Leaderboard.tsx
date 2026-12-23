import { useState, useEffect, useCallback, useRef, type Ref } from 'react';
import { Link } from 'react-router-dom';
import { RefreshCw } from 'lucide-react';
import { Button, buttonVariants } from '../components/ui/Button';
import { cn } from '../lib/utils';
import { todayStr } from '../lib/orbit';

// The most rows the API returns
const LIMIT = 100;

const LS_NAME = 'waxle-player-name';
// The name as submit-score stores it, so only the player's own key matches
const savedName = () => {
  try {
    return (localStorage.getItem(LS_NAME) ?? '').trim().replace(/[^\w\s\-_.']/g, '').slice(0, 20);
  } catch { return ''; }
};

type Tab = 'daily' | 'alltime';

const TABS: { id: Tab; label: string }[] = [
  { id: 'daily', label: 'Today' },
  { id: 'alltime', label: 'All time' },
];

interface LeaderboardEntry {
  rank: number;
  playerName: string;
  score: number;
  round: number;
  longestWord: string;
  date: string;
}

interface LeaderboardData {
  success: boolean;
  leaderboard: LeaderboardEntry[];
}

type State =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; entries: LeaderboardEntry[] };

const COLUMNS = 'grid grid-cols-[2rem_minmax(0,1fr)_2.75rem_5rem] sm:grid-cols-[2.5rem_minmax(0,1fr)_8rem_3.5rem_5rem] items-center gap-x-2 sm:gap-x-3 px-3 sm:px-4';

const shortDate = (date: string) =>
  new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

const Row = ({ entry, isMe, showDate, ref }: {
  entry: LeaderboardEntry;
  isMe: boolean;
  showDate: boolean;
  ref?: Ref<HTMLLIElement>;
}) => {
  const word = entry.longestWord ? entry.longestWord.toUpperCase() : '–';
  const date = showDate && entry.date ? shortDate(entry.date) : null;
  return (
    <li
      ref={ref}
      className={cn(COLUMNS, 'min-h-[56px] py-2', isMe && 'bg-amber/10 shadow-[inset_3px_0_0_var(--amber)]')}
      aria-current={isMe ? 'true' : undefined}
    >
      <span className={cn('text-sm font-bold tabular-nums text-center', entry.rank <= 3 ? 'text-amber' : 'text-text-muted')}>
        {entry.rank}
      </span>
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-text-primary truncate" title={entry.playerName}>{entry.playerName}</span>
          {isMe && <span className="shrink-0 text-[10px] font-semibold uppercase tracking-wider text-amber">You</span>}
        </div>
        <div className="text-xs text-text-muted truncate">
          <span className="sm:hidden">{word}{date && ' · '}</span>
          {date}
        </div>
      </div>
      <span className="hidden sm:block text-sm font-mono text-text-secondary truncate" title={word}>{word}</span>
      <span className="text-sm text-text-secondary tabular-nums text-right">{entry.round}</span>
      <span className="font-bold text-text-primary tabular-nums text-right">{entry.score.toLocaleString()}</span>
    </li>
  );
};

// Stays on screen while the player's own row is scrolled out of view. It keeps
// its height when hidden, so showing it never shifts the list
const OwnRank = ({ entry, row }: { entry: LeaderboardEntry; row: HTMLLIElement }) => {
  const [inView, setInView] = useState(true);

  useEffect(() => {
    // The margins leave out the header above and this bar below
    const observer = new IntersectionObserver(
      ([hit]) => setInView(hit.isIntersecting),
      { rootMargin: '-52px 0px -64px 0px', threshold: 0.5 }
    );
    observer.observe(row);
    return () => observer.disconnect();
  }, [row]);

  const jump = () => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    row.scrollIntoView({ block: 'center', behavior: reduced ? 'auto' : 'smooth' });
  };

  return (
    <div className={cn('sticky bottom-3', inView && 'invisible')}>
      <button
        type="button"
        onClick={jump}
        className="w-full h-12 flex items-center justify-between gap-3 px-4 rounded-xl border border-amber/40 bg-bg-secondary shadow-lg shadow-black/40 text-sm text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber/50"
      >
        <span className="font-semibold">You: <span className="text-amber">#{entry.rank}</span></span>
        <span className="font-bold tabular-nums">{entry.score.toLocaleString()}</span>
      </button>
    </div>
  );
};

const SkeletonRows = () => (
  <ul aria-label="Loading leaderboard" className="divide-y divide-line">
    {Array.from({ length: 8 }, (_, i) => (
      <li key={i} className="flex items-center gap-3 min-h-[56px] px-3 sm:px-4 motion-safe:animate-pulse">
        <span className="h-4 w-6 rounded bg-surface" />
        <span className="h-4 rounded bg-surface" style={{ width: `${30 + (i * 17) % 35}%` }} />
        <span className="ml-auto h-4 w-14 rounded bg-surface" />
      </li>
    ))}
  </ul>
);

const Leaderboard = () => {
  const [tab, setTab] = useState<Tab>('daily');
  const [state, setState] = useState<State>({ status: 'loading' });
  // Only the newest request may update the page: tabs can be switched mid-load
  const latest = useRef(0);

  const load = useCallback(async (type: Tab) => {
    const request = ++latest.current;
    setState({ status: 'loading' });
    try {
      // Daily boards follow the player's local calendar day, like the puzzle
      const params = new URLSearchParams({ type, game: 'orbit', date: todayStr(), limit: String(LIMIT), t: String(Date.now()) });
      const response = await fetch(`/api/get-leaderboard?${params}`, { cache: 'no-store' });
      const result: LeaderboardData = await response.json();
      if (!response.ok || !result.success) throw new Error('Leaderboard request failed');
      if (request === latest.current) setState({ status: 'ready', entries: result.leaderboard });
    } catch {
      if (request === latest.current) setState({ status: 'error' });
    }
  }, []);

  useEffect(() => { load(tab); }, [tab, load]);

  const me = savedName();
  const [myRow, setMyRow] = useState<HTMLLIElement | null>(null);
  const entries = state.status === 'ready' ? state.entries : [];
  const mine = entries.find((entry) => entry.playerName === me);

  return (
    <div className="flex-1 bg-bg-primary">
      <div className="max-w-2xl mx-auto px-3 sm:px-4 py-5 sm:py-8 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-text-primary">Leaderboard</h1>
            <p className="text-sm text-text-secondary">
              {tab === 'daily' ? `${shortDate(todayStr())} · same letters for everyone` : 'Best single daily scores'}
            </p>
          </div>
          <Button variant="ghost" size="icon" onClick={() => load(tab)} disabled={state.status === 'loading'} aria-label="Refresh">
            <RefreshCw className="w-4 h-4" />
          </Button>
        </div>

        <div role="tablist" aria-label="Leaderboard period" className="grid grid-cols-2 gap-1 p-1 rounded-2xl border border-line bg-surface">
          {TABS.map(({ id, label }) => (
            <Button
              key={id}
              role="tab"
              aria-selected={tab === id}
              variant={tab === id ? 'default' : 'ghost'}
              onClick={() => setTab(id)}
            >
              {label}
            </Button>
          ))}
        </div>

        <div role="tabpanel" className="rounded-2xl border border-line overflow-hidden">
          {state.status === 'loading' && <SkeletonRows />}

          {state.status === 'error' && (
            <div role="alert" className="px-4 py-12 text-center space-y-4">
              <p className="text-text-primary">Couldn't load the leaderboard.</p>
              <Button variant="secondary" onClick={() => load(tab)}>Try again</Button>
            </div>
          )}

          {state.status === 'ready' && state.entries.length === 0 && (
            <div className="px-4 py-12 text-center space-y-4">
              <p className="text-text-primary">{tab === 'daily' ? 'No scores yet today.' : 'No scores yet.'} Be the first.</p>
              <Link to="/" className={buttonVariants()}>Play</Link>
            </div>
          )}

          {state.status === 'ready' && state.entries.length > 0 && (
            <>
              <div aria-hidden className={cn(COLUMNS, 'py-2 border-b border-line bg-surface text-[11px] font-semibold uppercase tracking-wider text-text-muted')}>
                <span className="text-center">#</span>
                <span>Name</span>
                <span className="hidden sm:block">Best word</span>
                <span className="text-right">Waves</span>
                <span className="text-right">Score</span>
              </div>
              <ol className="divide-y divide-line">
                {state.entries.map((entry) => (
                  <Row
                    key={entry.playerName}
                    ref={entry === mine ? setMyRow : undefined}
                    entry={entry}
                    isMe={entry === mine}
                    showDate={tab === 'alltime'}
                  />
                ))}
              </ol>
            </>
          )}
        </div>

        {mine && myRow && <OwnRank entry={mine} row={myRow} />}

        {me && !mine && entries.length > 0 && (
          <p className="text-sm text-text-secondary text-center break-words">
            {entries.length >= LIMIT
              ? `${me} is not in the top ${LIMIT}.`
              : `No score for ${me} ${tab === 'daily' ? 'today' : 'here'} yet.`}
          </p>
        )}
      </div>
    </div>
  );
};

export default Leaderboard;
