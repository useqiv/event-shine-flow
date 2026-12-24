import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { RealtimeLeaderboard } from '@/components/live/RealtimeLeaderboard';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useContest, useContestants } from '@/hooks/useContests';
import { useRealtimeContest, useRealtimeContestants } from '@/hooks/useRealtimeContestants';
import { normalizeVoteDisplayMode } from '@/lib/voteDisplay';
import { Maximize2, Minimize2, Radio, Trophy } from 'lucide-react';

const ContestLiveVoting = () => {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const presentMode = searchParams.get('present') === '1' || Boolean(window.opener);
  const { data: contest, isLoading: contestLoading } = useContest(id || '');
  const { data: contestants, isLoading: contestantsLoading } = useContestants(id || '');

  const { initializeVoteCounts } = useRealtimeContestants(id || '');
  useRealtimeContest(id || '');

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [needsPresentClick, setNeedsPresentClick] = useState(presentMode);

  useEffect(() => {
    if (contestants && contestants.length > 0) {
      initializeVoteCounts(contestants);
    }
  }, [contestants, initializeVoteCounts]);

  useEffect(() => {
    const syncFullscreen = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
      if (document.fullscreenElement) {
        setNeedsPresentClick(false);
      }
    };
    document.addEventListener('fullscreenchange', syncFullscreen);
    return () => document.removeEventListener('fullscreenchange', syncFullscreen);
  }, []);

  const enterFullscreen = useCallback(async () => {
    try {
      await document.documentElement.requestFullscreen();
      setNeedsPresentClick(false);
    } catch {
      // Browser blocked auto-fullscreen; board still usable without it.
      setNeedsPresentClick(false);
    }
  }, []);

  const exitFullscreen = useCallback(async () => {
    if (document.fullscreenElement) {
      await document.exitFullscreen();
    }
  }, []);

  const toggleFullscreen = useCallback(async () => {
    if (document.fullscreenElement) {
      await exitFullscreen();
    } else {
      await enterFullscreen();
    }
  }, [enterFullscreen, exitFullscreen]);

  const rankedContestants = useMemo(
    () => [...(contestants || [])].sort((a: any, b: any) => b.vote_count - a.vote_count),
    [contestants],
  );

  const primaryColor = (contest as any)?.brand_primary_color || '#7c3aed';
  const secondaryColor = (contest as any)?.brand_secondary_color || '#f97316';
  const logoUrl = (contest as any)?.brand_logo_url as string | undefined;
  const voteDisplayMode = normalizeVoteDisplayMode((contest as any)?.vote_display_mode);
  const isLiveVotingEnabled = Boolean((contest as any)?.is_live_voting);
  const showContestantVotes = Boolean((contest as any)?.live_voting_show_votes);
  const pageTitle = contest?.title ? `${contest.title} · Live` : 'Live Voting';

  if (contestLoading || contestantsLoading) {
    return (
      <div className="min-h-screen bg-background p-3 sm:p-4">
        <Helmet><title>Live Voting</title></Helmet>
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
        <Helmet><title>Live Voting</title></Helmet>
        <div>
          <Trophy className="h-12 w-12 mx-auto mb-3 text-muted-foreground opacity-50" />
          <p className="text-muted-foreground">Contest not found</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <Helmet>
        <title>{pageTitle}</title>
      </Helmet>

      {needsPresentClick && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/95 p-6">
          <div className="w-full max-w-md text-center space-y-5">
            {logoUrl ? (
              <img
                src={logoUrl}
                alt={`${contest.title} logo`}
                className="mx-auto h-16 w-auto max-w-[180px] object-contain"
              />
            ) : (
              <Trophy className="mx-auto h-12 w-12 text-muted-foreground" />
            )}
            <div className="space-y-1">
              <h2 className="text-xl font-bold">{contest.title}</h2>
              <p className="text-sm text-muted-foreground">
                Start the live display to hide the browser address bar
              </p>
            </div>
            <Button
              size="lg"
              className="w-full"
              style={{ backgroundColor: primaryColor }}
              onClick={enterFullscreen}
            >
              <Maximize2 className="h-4 w-4 mr-2" />
              Present Live Leaderboard
            </Button>
          </div>
        </div>
      )}

      <div
        className="px-3 py-3 sm:px-4 text-white"
        style={{ background: `linear-gradient(135deg, ${primaryColor}, ${secondaryColor})` }}
      >
        <div className="mx-auto w-full flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {logoUrl ? (
              <img
                src={logoUrl}
                alt={`${contest.title} logo`}
                className="h-10 sm:h-12 w-auto max-w-[130px] object-contain rounded-md bg-white/15 p-1"
              />
            ) : (
              <div className="h-10 w-10 rounded-md bg-white/20 flex items-center justify-center shrink-0">
                <Trophy className="h-5 w-5" />
              </div>
            )}
            <div className="min-w-0">
              <h1 className="text-lg sm:text-xl font-bold truncate">{contest.title}</h1>
              <p className="text-xs sm:text-sm text-white/85">Live Voting Leaderboard</p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="bg-white/15 text-white hover:bg-white/25 border-0"
              onClick={toggleFullscreen}
            >
              {isFullscreen ? (
                <>
                  <Minimize2 className="h-4 w-4 sm:mr-1.5" />
                  <span className="hidden sm:inline">Exit</span>
                </>
              ) : (
                <>
                  <Maximize2 className="h-4 w-4 sm:mr-1.5" />
                  <span className="hidden sm:inline">Fullscreen</span>
                </>
              )}
            </Button>
            <Badge className="bg-red-500 text-white animate-pulse border-0">
              <Radio className="h-3 w-3 mr-1" />
              LIVE
            </Badge>
          </div>
        </div>
      </div>

      <div className="mx-auto w-full p-3 sm:p-4">
        {!isLiveVotingEnabled && (
          <div className="mb-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-800">
            Live Voting is off in contest settings. Enable <strong>Live Voting (Real-time)</strong> so public viewers also get live standings animations.
          </div>
        )}
        <RealtimeLeaderboard
          contestants={rankedContestants}
          voteDisplayMode={voteDisplayMode}
          primaryColor={primaryColor}
          secondaryColor={secondaryColor}
          showLiveBadge={false}
          hideVotes={!showContestantVotes}
          compact
        />
      </div>
    </div>
  );
};

export default ContestLiveVoting;
