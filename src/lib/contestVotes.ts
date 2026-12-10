/**
 * Display-only "Total Votes" adjustment for a contest.
 * Real vote data (votes, contestant vote_count, contests.total_votes, revenue) is untouched;
 * new votes keep adding on top because the offset is a constant.
 */
export const getContestDisplayVotes = (
  votes: number | null | undefined,
  contest?: { total_votes_display_offset?: number | null } | null,
): number => Math.max(0, (Number(votes) || 0) + (Number(contest?.total_votes_display_offset) || 0));
