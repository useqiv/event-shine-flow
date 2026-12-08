import React, { useEffect, useMemo } from 'react';
import { useParams } from 'react-router-dom';
import { RealtimeLeaderboard } from '@/components/live/RealtimeLeaderboard';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { useContest, useContestants } from '@/hooks/useContests';
import { useRealtimeContest, useRealtimeContestants } from '@/hooks/useRealtimeContestants';
import { normalizeVoteDisplayMode } from '@/lib/voteDisplay';
import { Radio, Trophy } from 'lucide-react';

const ContestLiveVoting = () => {
  const { id } = useParams<{ id: string }>();
  const { data: contest, isLoading: contestLoading } = useContest(id || '');
  const { data: contestants, isLoading: contestantsLoading } = useContestants(id || '');

  const { initializeVoteCounts } = useRealtimeContestants(id || '');
  useRealtimeContest(id || '');

  useEffect(() => {
    if (contestants && contestants.length > 0) {
      initializeVoteCounts(contestants);
    }
  }, [contestants, initializeVoteCounts]);

  const rankedContestants = useMemo(
    () => [...(contestants || [])].sort((a: any, b: any) => b.vote_count - a.vote_count),
    [contestants],
  );

  const primaryColor = (contest as any)?.brand_primary_color || '#7c3aed';
  const secondaryColor = (contest as any)?.brand_secondary_color || '#f97316';
  const logoUrl = (contest as any)?.brand_logo_url as string | undefined;
  const voteDisplayMode = normalizeVoteDisplayMode((contest as any)?.vote_display_mode);
  const isLiveVotingEnabled = Boolean((contest as any)?.is_live_voting);

  if (contestLoading || contestantsLoading) {
    return (
      <div className="min-h-screen bg-background p-3 sm:p-4">
        <div className="mx-auto w-full space-y-6">
          <Skeleton className="h-16 w-48" />
          <Skeleton className="h-10 w-64" />
          <Skeleton className="h-[60vh] w-full" />
        </div>
      </div>
    );
  }

  if (!contest) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-8 text-center">
        <div>
          <Trophy className="h-12 w-12 mx-auto mb-3 text-muted-foreground opacity-50" />
          <p className="text-muted-foreground">Contest not found</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <div
        className="px-3 py-4 sm:px-4 text-white"
        style={{ background: `linear-gradient(135deg, ${primaryColor}, ${secondaryColor})` }}
      >
        <div className="mx-auto w-full flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            {logoUrl ? (
              <img
                src={logoUrl}
                alt={`${contest.title} logo`}
                className="h-12 sm:h-14 w-auto max-w-[140px] object-contain rounded-md bg-white/15 p-1.5"
              />
            ) : (
              <div className="h-12 w-12 rounded-md bg-white/20 flex items-center justify-center shrink-0">
                <Trophy className="h-6 w-6" />
              </div>
            )}
            <div className="min-w-0">
              <h1 className="text-lg sm:text-2xl font-bold truncate">{contest.title}</h1>
              <p className="text-sm text-white/85">Live Voting Leaderboard</p>
            </div>
          </div>
          <Badge className="bg-red-500 text-white animate-pulse shrink-0 border-0">
            <Radio className="h-3 w-3 mr-1" />
            LIVE
          </Badge>
        </div>
      </div>

      <div className="mx-auto w-full p-3 sm:p-4">
        {!isLiveVotingEnabled && (
          <div className="mb-4 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-800">
            Live Voting is off in contest settings. Enable <strong>Live Voting (Real-time)</strong> so public viewers also get live standings animations.
          </div>
        )}
        <RealtimeLeaderboard
          contestants={rankedContestants}
          voteDisplayMode={voteDisplayMode}
          primaryColor={primaryColor}
          secondaryColor={secondaryColor}
          showLiveBadge={false}
        />
      </div>
    </div>
  );
};

export default ContestLiveVoting;
