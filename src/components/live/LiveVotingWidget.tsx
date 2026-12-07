import React, { useState, useEffect, useRef } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Activity, Users, Zap, Trophy, User } from 'lucide-react';
import { cn } from '@/lib/utils';
import { normalizeVoteDisplayMode, type VoteDisplayMode } from '@/lib/voteDisplay';

interface VoteSurge {
  contestantId: string;
  contestantName: string;
  votes: number;
  timestamp: number;
}

interface LiveVotingWidgetProps {
  contestId: string;
  totalVotes: number;
  contestants: Array<{
    id: string;
    name: string;
    vote_count: number;
    photo_url?: string;
  }>;
  isLive?: boolean;
  voteDisplayMode?: VoteDisplayMode;
  onVoteSurge?: (surge: VoteSurge) => void;
}

export const LiveVotingWidget: React.FC<LiveVotingWidgetProps> = ({
  contestId,
  totalVotes,
  contestants,
  isLive = true,
  voteDisplayMode: voteDisplayModeProp,
  onVoteSurge,
}) => {
  const voteDisplayMode = normalizeVoteDisplayMode(voteDisplayModeProp);
  const [recentSurges, setRecentSurges] = useState<VoteSurge[]>([]);
  const [animatingVotes, setAnimatingVotes] = useState<Record<string, boolean>>({});
  const [displayedTotalVotes, setDisplayedTotalVotes] = useState(totalVotes);
  const previousVotesRef = useRef<Record<string, number>>({});
  const previousTotalRef = useRef(totalVotes);

  // Animate total votes counter
  useEffect(() => {
    if (totalVotes !== previousTotalRef.current) {
      const diff = totalVotes - previousTotalRef.current;
      const steps = Math.min(Math.abs(diff), 20);
      const stepValue = diff / steps;
      let current = previousTotalRef.current;
      
      const interval = setInterval(() => {
        current += stepValue;
        if ((diff > 0 && current >= totalVotes) || (diff < 0 && current <= totalVotes)) {
          setDisplayedTotalVotes(totalVotes);
          clearInterval(interval);
        } else {
          setDisplayedTotalVotes(Math.round(current));
        }
      }, 50);

      previousTotalRef.current = totalVotes;
      return () => clearInterval(interval);
    }
  }, [totalVotes]);

  // Detect vote surges (skip first snapshot so existing totals don't animate on page load)
  useEffect(() => {
    contestants.forEach((contestant) => {
      const hasPriorCount = contestant.id in previousVotesRef.current;
      const prevCount = previousVotesRef.current[contestant.id] ?? contestant.vote_count;
      const newCount = contestant.vote_count;

      if (!hasPriorCount) {
        previousVotesRef.current[contestant.id] = newCount;
        return;
      }

      if (newCount > prevCount) {
        const voteDiff = newCount - prevCount;
        
        setAnimatingVotes(prev => ({ ...prev, [contestant.id]: true }));
        setTimeout(() => {
          setAnimatingVotes(prev => ({ ...prev, [contestant.id]: false }));
        }, 1000);

        const surge: VoteSurge = {
          contestantId: contestant.id,
          contestantName: contestant.name,
          votes: voteDiff,
          timestamp: Date.now(),
        };
        
        setRecentSurges(prev => [surge, ...prev].slice(0, 5));
        onVoteSurge?.(surge);
      }
      
      previousVotesRef.current[contestant.id] = newCount;
    });
  }, [contestants, onVoteSurge]);

  const maxVotes = Math.max(...contestants.map(c => c.vote_count), 1);
  const rankedContestants = [...contestants].sort((a, b) => b.vote_count - a.vote_count);

  return (
    <Card className="overflow-hidden border border-border/80 shadow-sm">
      <CardHeader className="pb-3 space-y-0">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <CardTitle className="flex items-center gap-2 text-base sm:text-lg">
              <Activity className="h-4 w-4 sm:h-5 sm:w-5 text-primary animate-pulse shrink-0" />
              Live Voting
            </CardTitle>
            <p className="text-xs sm:text-sm text-muted-foreground mt-1">
              {displayedTotalVotes.toLocaleString()} total vote{displayedTotalVotes === 1 ? '' : 's'}
            </p>
          </div>
          {isLive && (
            <Badge className="bg-red-500 text-white animate-pulse shrink-0">
              <span className="mr-1.5 h-2 w-2 rounded-full bg-white inline-block" />
              LIVE
            </Badge>
          )}
        </div>
      </CardHeader>

      <CardContent className="space-y-4 pt-0">
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-medium">
              <Trophy className="h-4 w-4 text-amber-500" />
              Top Contestants
            </div>
            <span className="text-xs text-muted-foreground">
              Ranked by votes
            </span>
          </div>

          <div className="rounded-xl border border-border/70 bg-secondary/20 divide-y divide-border/60 overflow-hidden">
            {rankedContestants.map((contestant, index) => {
              const percentage = (contestant.vote_count / maxVotes) * 100;
              const isAnimating = animatingVotes[contestant.id];
              const isTopThree = index < 3;

              return (
                <div
                  key={contestant.id}
                  className={cn(
                    "relative px-3 py-3 sm:px-4 transition-colors",
                    isAnimating && "bg-green-500/10",
                    index === 0 && "bg-amber-500/5"
                  )}
                >
                  <div className="flex items-center gap-3">
                    <div
                      className={cn(
                        "h-7 w-7 sm:h-8 sm:w-8 rounded-full flex items-center justify-center text-xs sm:text-sm font-bold shrink-0",
                        index === 0 && "bg-yellow-500 text-white",
                        index === 1 && "bg-slate-400 text-white",
                        index === 2 && "bg-amber-700 text-white",
                        !isTopThree && "bg-muted text-muted-foreground"
                      )}
                    >
                      {index + 1}
                    </div>

                    <div className="h-10 w-10 sm:h-11 sm:w-11 rounded-full overflow-hidden bg-muted shrink-0 ring-1 ring-border/60">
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

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-medium text-sm sm:text-base truncate">
                          {contestant.name}
                        </p>
                        <span
                          className={cn(
                            "text-sm font-semibold tabular-nums shrink-0 transition-all",
                            isAnimating && "text-green-600 scale-105"
                          )}
                        >
                          {voteDisplayMode === 'progress_bar'
                            ? `${Math.round(percentage)}%`
                            : contestant.vote_count.toLocaleString()}
                        </span>
                      </div>

                      <div className="mt-1.5">
                        {voteDisplayMode === 'progress_bar' ? (
                          <Progress
                            value={percentage}
                            className={cn(
                              "h-2",
                              isAnimating && "bg-green-200"
                            )}
                          />
                        ) : (
                          <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                            <div
                              className={cn(
                                "h-full rounded-full transition-all duration-500",
                                index === 0 ? "bg-yellow-500" : "bg-primary/70",
                                isAnimating && "bg-green-500"
                              )}
                              style={{ width: `${Math.max(percentage, 4)}%` }}
                            />
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {recentSurges.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
              <Zap className="h-4 w-4 text-yellow-500" />
              Recent Activity
            </div>
            <div className="space-y-1.5 max-h-32 overflow-y-auto">
              {recentSurges.map((surge, index) => (
                <div
                  key={`${surge.contestantId}-${surge.timestamp}`}
                  className={cn(
                    "flex items-center justify-between gap-2 text-xs p-2.5 rounded-lg bg-secondary/50 animate-in fade-in duration-300",
                    index === 0 && "bg-green-500/10"
                  )}
                  style={{ animationDelay: `${index * 50}ms` }}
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

        <div className="flex items-center justify-center gap-2 text-xs text-muted-foreground pt-1 border-t border-border/60">
          <Users className="h-3 w-3" />
          <span>Updates live as votes come in</span>
        </div>
      </CardContent>
    </Card>
  );
};

export default LiveVotingWidget;
