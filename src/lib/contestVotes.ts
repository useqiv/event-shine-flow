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

/**
 * Keep contestant vote figures from exceeding the contest Total Votes shown on a report.
 * When the counted contestant votes add up past that total, scale them down so they
 * still rank the same way and sum to the report total.
 */
export function allocateContestantVotesToTotal<T extends { votes: number }>(
  contestants: T[],
  totalVotes: number,
): T[] {
  const target = Math.max(0, Math.floor(Number(totalVotes) || 0));
  const items = contestants.map((contestant) => ({
    ...contestant,
    votes: Math.max(0, Math.floor(Number(contestant.votes) || 0)),
  }));
  const sum = items.reduce((acc, contestant) => acc + contestant.votes, 0);

  if (sum <= target) {
    return items.map((contestant) => ({
      ...contestant,
      votes: Math.min(contestant.votes, target),
    }));
  }

  if (target === 0 || sum === 0) {
    return items.map((contestant) => ({ ...contestant, votes: 0 }));
  }

  const exact = items.map((contestant) => (contestant.votes * target) / sum);
  const allocated = exact.map((value) => Math.floor(value));
  let remaining = target - allocated.reduce((acc, value) => acc + value, 0);
  const remainderOrder = exact
    .map((value, index) => ({
      index,
      fraction: value - Math.floor(value),
      votes: items[index].votes,
    }))
    .sort((a, b) => b.fraction - a.fraction || b.votes - a.votes);

  for (let i = 0; i < remainderOrder.length && remaining > 0; i += 1) {
    allocated[remainderOrder[i].index] += 1;
    remaining -= 1;
  }

  return items.map((contestant, index) => ({
    ...contestant,
    votes: Math.min(allocated[index], target),
  }));
}
