import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { ContestantVoteDisplay } from '@/components/contest/ContestantVoteDisplay';
import { normalizeVoteDisplayMode, type VoteDisplayMode } from '@/lib/voteDisplay';
import { cn } from '@/lib/utils';
import { ArrowDown, ArrowUp, Radio, User, Zap } from 'lucide-react';

interface ContestantRow {
  id: string;
  name: string;
  vote_count: number;
  photo_url?: string | null;
  is_public_votes?: boolean;
}

interface VoteSurge {
  contestantId: string;
  contestantName: string;
  votes: number;
  timestamp: number;
}

interface RealtimeLeaderboardProps {
  contestants: ContestantRow[];
  voteDisplayMode?: VoteDisplayMode;
  primaryColor?: string;
  secondaryColor?: string;
  showLiveBadge?: boolean;
  hideVotes?: boolean;
  compact?: boolean;
  className?: string;
}

type RankDelta = 'up' | 'down' | 'same' | 'new';

export const RealtimeLeaderboard: React.FC<RealtimeLeaderboardProps> = ({
  contestants,
  voteDisplayMode: voteDisplayModeProp,
  primaryColor = '#7c3aed',
  secondaryColor = '#f97316',
  showLiveBadge = true,
  hideVotes = false,
  compact = false,
  className,
}) => {
  const voteDisplayMode = normalizeVoteDisplayMode(voteDisplayModeProp);
  const [recentSurges, setRecentSurges] = useState<VoteSurge[]>([]);
  const [animatingVotes, setAnimatingVotes] = useState<Record<string, boolean>>({});
  const [rankDeltas, setRankDeltas] = useState<Record<string, RankDelta>>({});

  const previousVotesRef = useRef<Record<string, number>>({});
  const previousRanksRef = useRef<Record<string, number>>({});
  const rowRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const previousRectsRef = useRef<Map<string, { top: number; left: number }>>(new Map());
  const animationTimersRef = useRef<number[]>([]);

  const ranked = useMemo(
    () => [...contestants].sort((a, b) => b.vote_count - a.vote_count),
    [contestants],
  );
  const rankingSignature = useMemo(
    () => ranked.map((c) => `${c.id}:${c.vote_count}`).join('|'),
    [ranked],
  );
  const maxVotes = ranked[0]?.vote_count || 1;

  // Detect vote surges + rank changes
  useEffect(() => {
    const nextRanks: Record<string, number> = {};
    const nextDeltas: Record<string, RankDelta> = {};
    const surges: VoteSurge[] = [];

    ranked.forEach((contestant, index) => {
      const rank = index + 1;
      nextRanks[contestant.id] = rank;

      const hasPriorVotes = contestant.id in previousVotesRef.current;
      const prevVotes = previousVotesRef.current[contestant.id] ?? contestant.vote_count;
      const prevRank = previousRanksRef.current[contestant.id];

      if (!hasPriorVotes) {
        previousVotesRef.current[contestant.id] = contestant.vote_count;
        nextDeltas[contestant.id] = prevRank === undefined ? 'new' : 'same';
        return;
      }

      if (contestant.vote_count > prevVotes) {
        const voteDiff = contestant.vote_count - prevVotes;
        surges.push({
          contestantId: contestant.id,
          contestantName: contestant.name,
          votes: voteDiff,
          timestamp: Date.now(),
        });

        setAnimatingVotes((prev) => ({ ...prev, [contestant.id]: true }));
        const timer = window.setTimeout(() => {
          setAnimatingVotes((prev) => ({ ...prev, [contestant.id]: false }));
        }, 1200);
        animationTimersRef.current.push(timer);
      }

      if (prevRank === undefined) {
        nextDeltas[contestant.id] = 'new';
      } else if (rank < prevRank) {
        nextDeltas[contestant.id] = 'up';
      } else if (rank > prevRank) {
        nextDeltas[contestant.id] = 'down';
      } else {
        nextDeltas[contestant.id] = 'same';
      }

      previousVotesRef.current[contestant.id] = contestant.vote_count;
    });

    previousRanksRef.current = nextRanks;
    setRankDeltas(nextDeltas);

    if (surges.length > 0) {
      setRecentSurges((prev) => [...surges, ...prev].slice(0, 8));
    }

    // Clear transient rank delta highlights
    const changedIds = Object.entries(nextDeltas)
      .filter(([, delta]) => delta === 'up' || delta === 'down')
      .map(([id]) => id);

    if (changedIds.length === 0) return;

    const timeout = window.setTimeout(() => {
      setRankDeltas((prev) => {
        const cleared = { ...prev };
        changedIds.forEach((id) => {
          cleared[id] = 'same';
        });
        return cleared;
      });
    }, 2500);

    return () => {
      window.clearTimeout(timeout);
      animationTimersRef.current.forEach((t) => window.clearTimeout(t));
      animationTimersRef.current = [];
    };
  }, [rankingSignature, ranked]);

  // FLIP animation when cards re-order across the grid
  useLayoutEffect(() => {
    const nextRects = new Map<string, { top: number; left: number }>();

    ranked.forEach((contestant) => {
      const el = rowRefs.current.get(contestant.id);
      if (!el) return;

      const rect = el.getBoundingClientRect();
      nextRects.set(contestant.id, { top: rect.top, left: rect.left });

      const prev = previousRectsRef.current.get(contestant.id);
      if (!prev) return;

      const deltaX = prev.left - rect.left;
      const deltaY = prev.top - rect.top;
      if (Math.abs(deltaX) < 1 && Math.abs(deltaY) < 1) return;

      el.style.transition = 'none';
      el.style.transform = `translate(${deltaX}px, ${deltaY}px)`;

      // Force reflow, then animate back
      void el.offsetHeight;
      el.style.transition = 'transform 450ms cubic-bezier(0.22, 1, 0.36, 1)';
      el.style.transform = 'translate(0, 0)';
    });

    previousRectsRef.current = nextRects;
  }, [rankingSignature, ranked]);

  return (
    <div className={cn(compact ? 'space-y-2' : 'space-y-4', className)}>
      {showLiveBadge ? (
        <div className="flex items-center justify-between gap-3">
          <Badge className="bg-red-500 text-white animate-pulse">
            <Radio className="h-3 w-3 mr-1" />
            LIVE
          </Badge>
          <p className="text-xs text-muted-foreground">
            Positions update as votes come in
          </p>
        </div>
      ) : (
        <p className={cn('text-muted-foreground', compact ? 'text-[11px]' : 'text-xs')}>
          Positions update as votes come in
        </p>
      )}

      {ranked.length === 0 ? (
        <div className="rounded-lg border border-dashed p-10 text-center text-muted-foreground">
          No contestants yet
        </div>
      ) : (
        <div
          className={
            compact
              ? 'grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-6 gap-1.5 sm:gap-2'
              : 'grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3'
          }
        >
          {ranked.map((contestant, index) => {
            const delta = rankDeltas[contestant.id] || 'same';
            const isAnimating = animatingVotes[contestant.id];
            const isLeader = index === 0;

            return (
              <div
                key={contestant.id}
                ref={(el) => {
                  if (el) rowRefs.current.set(contestant.id, el);
                  else rowRefs.current.delete(contestant.id);
                }}
                className={cn(
                  'relative flex flex-col items-center text-center will-change-transform',
                  compact
                    ? 'gap-1 rounded-lg border border-border/60 bg-card px-1.5 py-2'
                    : 'gap-3 rounded-xl border border-border/60 bg-card p-4',
                  isAnimating && 'ring-2 ring-green-500/70 bg-green-500/5',
                  delta === 'up' && 'ring-2 ring-emerald-500/40',
                  delta === 'down' && 'ring-2 ring-rose-500/30',
                )}
                style={
                  isLeader
                    ? {
                        borderColor: `${primaryColor}66`,
                        backgroundColor: `${primaryColor}10`,
                        boxShadow: `inset 0 0 0 1px ${primaryColor}33`,
                      }
                    : undefined
                }
              >
                <span
                  className={cn(
                    'absolute rounded-full flex items-center justify-center font-bold text-white',
                    compact
                      ? 'top-1.5 left-1.5 w-5 h-5 text-[10px]'
                      : 'top-3 left-3 w-7 h-7 text-xs',
                  )}
                  style={{
                    backgroundColor:
                      index === 0
                        ? primaryColor
                        : index === 1
                          ? secondaryColor
                          : index === 2
                            ? `${primaryColor}99`
                            : 'hsl(var(--muted-foreground))',
                  }}
                >
                  {index + 1}
                </span>

                {(delta === 'up' || delta === 'down') && (
                  <span
                    className={cn(
                      'absolute inline-flex items-center gap-0.5 font-semibold',
                      compact ? 'top-1.5 right-1.5 text-[10px]' : 'top-3 right-3 text-[11px]',
                      delta === 'up' ? 'text-emerald-600' : 'text-rose-600',
                    )}
                  >
                    {delta === 'up' ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />}
                    {delta === 'up' ? 'Up' : 'Down'}
                  </span>
                )}

                <div
                  className={cn(
                    'rounded-full bg-muted overflow-hidden ring-1 ring-border/50',
                    compact ? 'h-11 w-11 mt-0.5' : 'h-16 w-16 mt-1',
                  )}
                >
                  {contestant.photo_url ? (
                    <img
                      src={contestant.photo_url}
                      alt={contestant.name}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="h-full w-full flex items-center justify-center">
                      <User className={cn('text-muted-foreground', compact ? 'h-5 w-5' : 'h-7 w-7')} />
                    </div>
                  )}
                </div>

                <div className={cn('min-w-0 w-full', compact ? 'space-y-0.5' : 'space-y-1')}>
                  <p
                    className={cn(
                      'font-semibold px-0.5',
                      compact ? 'text-[11px] leading-tight line-clamp-2 min-h-[2.1em]' : 'truncate px-1',
                    )}
                    title={contestant.name}
                  >
                    {contestant.name}
                  </p>
                  {isAnimating && (
                    <p className={cn('text-green-600 font-medium', compact ? 'text-[10px]' : 'text-[11px]')}>
                      Vote surge
                    </p>
                  )}
                </div>

                {!hideVotes && (
                  <div
                    className={cn(
                      'transition-transform duration-300',
                      isAnimating && 'scale-105',
                    )}
                  >
                    <ContestantVoteDisplay
                      mode={voteDisplayMode}
                      voteCount={contestant.vote_count}
                      maxVotes={maxVotes}
                      isPublicVotes={contestant.is_public_votes !== false}
                      primaryColor={primaryColor}
                      compact={compact}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {!hideVotes && recentSurges.length > 0 && (
        <div className="rounded-lg border border-border/70 bg-secondary/20 p-3 space-y-2">
          <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
            <Zap className="h-4 w-4 text-amber-500" />
            Live vote feed
          </div>
          <div className="space-y-1.5 max-h-40 overflow-y-auto">
            {recentSurges.map((surge) => (
              <div
                key={`${surge.contestantId}-${surge.timestamp}`}
                className="flex items-center justify-between gap-2 text-xs rounded-md bg-background/80 px-2.5 py-2 animate-in fade-in slide-in-from-top-1 duration-300"
              >
                <span className="truncate font-medium">{surge.contestantName}</span>
                <Badge variant="secondary" className="text-green-700 bg-green-100 shrink-0">
                  +{surge.votes} vote{surge.votes > 1 ? 's' : ''}
                </Badge>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default RealtimeLeaderboard;
