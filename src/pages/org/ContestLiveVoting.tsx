import React, { useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';
import OrganizationLayout from '@/components/layout/OrganizationLayout';
import { RealtimeLeaderboard } from '@/components/live/RealtimeLeaderboard';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { useContest, useContestants } from '@/hooks/useContests';
import { useRealtimeContest, useRealtimeContestants } from '@/hooks/useRealtimeContestants';
import { normalizeVoteDisplayMode } from '@/lib/voteDisplay';
import { ArrowLeft, Radio, Users, Vote } from 'lucide-react';

const ContestLiveVoting = () => {
  const { id } = useParams<{ id: string }>();
  const { data: contest, isLoading: contestLoading } = useContest(id || '');
  const { data: contestants, isLoading: contestantsLoading } = useContestants(id || '');

  useRealtimeContestants(id || '');
  useRealtimeContest(id || '');

  const rankedContestants = useMemo(
    () => [...(contestants || [])].sort((a: any, b: any) => b.vote_count - a.vote_count),
    [contestants],
  );

  const totalVotes = useMemo(
    () => rankedContestants.reduce((sum: number, c: any) => sum + (c.vote_count || 0), 0),
    [rankedContestants],
  );

  const primaryColor = (contest as any)?.brand_primary_color || '#7c3aed';
  const secondaryColor = (contest as any)?.brand_secondary_color || '#f97316';
  const voteDisplayMode = normalizeVoteDisplayMode((contest as any)?.vote_display_mode);

  if (contestLoading || contestantsLoading) {
    return (
      <OrganizationLayout>
        <div className="space-y-6">
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-72 w-full" />
        </div>
      </OrganizationLayout>
    );
  }

  if (!contest) {
    return (
      <OrganizationLayout>
        <div className="text-center py-16">
          <p className="text-muted-foreground">Contest not found</p>
          <Link to="/org/contests">
            <Button variant="link">Back to Contests</Button>
          </Link>
        </div>
      </OrganizationLayout>
    );
  }

  return (
    <OrganizationLayout>
      <div className="mx-auto w-full max-w-3xl space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-3 min-w-0">
            <Link to={`/org/contests/${id}`}>
              <Button variant="ghost" size="icon" className="shrink-0">
                <ArrowLeft className="h-5 w-5" />
              </Button>
            </Link>
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-xl sm:text-2xl font-bold truncate">{contest.title}</h1>
                <Badge className="bg-red-500 text-white animate-pulse">
                  <Radio className="h-3 w-3 mr-1" />
                  Live Voting
                </Badge>
              </div>
              <p className="text-sm text-muted-foreground">
                Real-time leaderboard — watch ranks switch as votes arrive
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Card>
            <CardContent className="pt-5 pb-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-sm text-muted-foreground">Total Votes</p>
                  <p className="text-2xl font-bold tabular-nums">{totalVotes.toLocaleString()}</p>
                </div>
                <Vote className="h-7 w-7 text-muted-foreground" />
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-5 pb-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-sm text-muted-foreground">Contestants</p>
                  <p className="text-2xl font-bold tabular-nums">{rankedContestants.length}</p>
                </div>
                <Users className="h-7 w-7 text-muted-foreground" />
              </div>
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-lg">Live Standings</CardTitle>
            <CardDescription>
              Rankings reshuffle instantly when vote counts change
            </CardDescription>
          </CardHeader>
          <CardContent>
            <RealtimeLeaderboard
              contestants={rankedContestants}
              voteDisplayMode={voteDisplayMode}
              primaryColor={primaryColor}
              secondaryColor={secondaryColor}
            />
          </CardContent>
        </Card>
      </div>
    </OrganizationLayout>
  );
};

export default ContestLiveVoting;
