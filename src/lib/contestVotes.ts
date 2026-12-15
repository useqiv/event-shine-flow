/**
 * Display-only "Total Votes" adjustment for a contest.
 * Real vote data (votes, contestant vote_count, contests.total_votes, revenue) is untouched;
 * new votes keep adding on top because the offset is a constant.
 */
export const getContestDisplayVotes = (
  votes: number | null | undefined,
  contest?: { total_votes_display_offset?: number | null } | null,
): number => Math.max(0, (Number(votes) || 0) + (Number(contest?.total_votes_display_offset) || 0));

/** Manual admin votes and contestant-only paid votes — contestant yes; totals/revenue/net no. */
export function voteExcludedFromContestTotals(vote: {
  payment_method?: string | null;
  exclude_from_totals?: boolean | null;
}): boolean {
  return vote.payment_method === 'admin' || vote.exclude_from_totals === true;
}
