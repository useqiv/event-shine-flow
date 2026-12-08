import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { ContestantVoteDisplay } from '@/components/contest/ContestantVoteDisplay';
import { normalizeVoteDisplayMode, type VoteDisplayMode } from '@/lib/voteDisplay';
import { cn } from '@/lib/utils';
import { Radio, User } from 'lucide-react';

interface ContestantRow {
  id: string;
  name: string;
  vote_count: number;
  photo_url?: string | null;
  is_public_votes?: boolean;
}

interface ContestLiveSwipeStripProps {
  contestants: ContestantRow[];
  voteDisplayMode?: VoteDisplayMode;
  primaryColor?: string;
  showLiveBadge?: boolean;
  className?: string;
}

export const ContestLiveSwipeStrip: React.FC<ContestLiveSwipeStripProps> = ({
  contestants,
  voteDisplayMode: voteDisplayModeProp,
  primaryColor = '#7c3aed',
  showLiveBadge = true,
  className,
}) => {
  const voteDisplayMode = normalizeVoteDisplayMode(voteDisplayModeProp);
  const [animatingVotes, setAnimatingVotes] = useState<Record<string, boolean>>({});
  const previousVotesRef = useRef<Record<string, number>>({});

  const ranked = useMemo(
    () => [...contestants].sort((a, b) => b.vote_count - a.vote_count),
    [contestants],
  );
  const maxVotes = ranked[0]?.vote_count || 1;

  useEffect(() => {
    const timers: number[] = [];

    ranked.forEach((contestant) => {
      const hasPriorVotes = contestant.id in previousVotesRef.current;
      const prevVotes = previousVotesRef.current[contestant.id] ?? contestant.vote_count;

      if (!hasPriorVotes) {
        previousVotesRef.current[contestant.id] = contestant.vote_count;
        return;
      }

      if (contestant.vote_count > prevVotes) {
        setAnimatingVotes((prev) => ({ ...prev, [contestant.id]: true }));
        timers.push(
          window.setTimeout(() => {
            setAnimatingVotes((prev) => ({ ...prev, [contestant.id]: false }));
          }, 1200),
        );
      }

      previousVotesRef.current[contestant.id] = contestant.vote_count;
    });

    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
    };
  }, [ranked]);

  if (ranked.length === 0) return null;

  return (
    <div className={cn('space-y-3', className)}>
      <div className="flex items-center justify-between gap-3">
        {showLiveBadge ? (
          <Badge className="bg-red-500 text-white animate-pulse">
            <Radio className="h-3 w-3 mr-1" />
            LIVE
          </Badge>
        ) : (
          <span className="text-sm font-medium">Live standings</span>
        )}
        <p className="text-xs text-muted-foreground">Swipe to see more</p>
      </div>

      <div className="-mx-1 overflow-x-auto overscroll-x-contain snap-x snap-mandatory scrollbar-thin pb-1">
        <div className="flex gap-3 px-1 min-w-max">
          {ranked.map((contestant, index) => {
            const isAnimating = animatingVotes[contestant.id];

            return (
              <div
                key={contestant.id}
                className={cn(
                  'relative flex w-[168px] sm:w-[188px] shrink-0 snap-start flex-col gap-2.5 rounded-xl border border-border/70 bg-card p-3',
                  isAnimating && 'ring-2 ring-green-500 bg-green-500/10',
                  index === 0 && 'border-yellow-500/40 bg-yellow-500/5',
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="relative">
                    <div className="h-12 w-12 rounded-full overflow-hidden bg-muted ring-1 ring-border/60">
                      {contestant.photo_url ? (
                        <img
                          src={contestant.photo_url}
                          alt={contestant.name}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="h-full w-full flex items-center justify-center">
                          <User className="h-5 w-5 text-muted-foreground" />
                        </div>
                      )}
                    </div>
                    <div
                      className={cn(
                        'absolute -top-1 -left-1 h-5 w-5 rounded-full flex items-center justify-center text-[10px] font-bold text-white',
                        index === 0 && 'bg-yellow-500',
                        index === 1 && 'bg-slate-400',
                        index === 2 && 'bg-amber-700',
                        index >= 3 && 'bg-muted text-muted-foreground ring-1 ring-border',
                      )}
                    >
                      {index + 1}
                    </div>
                  </div>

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
                      className="text-xs"
                    />
                  </div>
                </div>

                <p className="font-medium text-sm truncate" title={contestant.name}>
                  {contestant.name}
                </p>
                {isAnimating && (
                  <p className="text-[11px] text-green-600 font-medium">Vote surge</p>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default ContestLiveSwipeStrip;
