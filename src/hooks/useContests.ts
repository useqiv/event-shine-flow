import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { queryCache, selectColumns } from '@/lib/queryConfig';

export interface Contest {
  id: string;
  title: string;
  description: string | null;
  category: string;
  image_url: string | null;
  mobile_image_url?: string | null;
  start_date: string;
  end_date: string;
  vote_amount: number;
  vote_price: number;
  vote_currency: string;
  is_free_voting: boolean;
  is_active: boolean;
  is_featured: boolean;
  total_votes: number;
  created_at: string;
  updated_at: string;
}

export interface Contestant {
  id: string;
  contest_id: string;
  name: string;
  bio: string | null;
  photo_url: string | null;
  performance: string | null;
  vote_count: number;
  is_public_votes: boolean;
  created_at: string;
  updated_at: string;
}

export interface ContestVoteOption {
  id: string;
  contest_id: string;
  vote_quantity: number;
  price: number;
  sort_order: number;
  is_active: boolean;
}

export interface Vote {
  id: string;
  user_id: string;
  contestant_id: string;
  contest_id: string;
  quantity: number;
  amount_paid: number;
  payment_method: string;
  created_at: string;
}

export const useContests = () => {
  return useQuery({
    queryKey: ['contests'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('contests')
        .select(selectColumns.contestCard)
        .eq('is_active', true)
        .gte('end_date', new Date().toISOString())
        .order('created_at', { ascending: false });
      
      if (error) throw error;
      return data as Contest[];
    },
    ...queryCache.publicListing,
  });
};

export const useFeaturedContests = () => {
  return useQuery({
    queryKey: ['featured-contests'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('contests')
        .select(selectColumns.contestCard)
        .eq('is_active', true)
        .eq('is_featured', true)
        .gte('end_date', new Date().toISOString())
        .order('created_at', { ascending: false })
        .limit(5);
      
      if (error) throw error;
      return data as Contest[];
    },
    ...queryCache.publicListing,
  });
};

export const useContest = (contestId: string) => {
  return useQuery({
    queryKey: ['contest', contestId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('contests')
        .select(selectColumns.contestDetail)
        .eq('id', contestId)
        .maybeSingle();
      
      if (error) throw error;
      return data as Contest | null;
    },
    enabled: !!contestId,
    ...queryCache.moderate,
  });
};

export const useContestants = (contestId: string) => {
  return useQuery({
    queryKey: ['contestants', contestId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('contestants')
        .select(selectColumns.contestantCard)
        .eq('contest_id', contestId)
        .order('vote_count', { ascending: false });
      
      if (error) throw error;
      return data as Contestant[];
    },
    enabled: !!contestId,
    ...queryCache.dynamic, // Vote counts change frequently
  });
};

export const useContestVoteOptions = (contestId: string) => {
  return useQuery({
    queryKey: ['contest-vote-options', contestId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('contest_vote_options')
        .select('id, contest_id, vote_quantity, price, sort_order, is_active')
        .eq('contest_id', contestId)
        .eq('is_active', true)
        .order('sort_order', { ascending: true });

      if (error) throw error;
      return data as ContestVoteOption[];
    },
    enabled: !!contestId,
    ...queryCache.moderate,
  });
};

export const useContestant = (contestantId: string) => {
  return useQuery({
    queryKey: ['contestant', contestantId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('contestants')
        .select('id, name, bio, photo_url, vote_count, contest_id, is_public_votes, performance, created_at, updated_at')
        .eq('id', contestantId)
        .single();
      
      if (error) throw error;
      return data as Contestant;
    },
    enabled: !!contestantId,
    ...queryCache.dynamic,
  });
};

export const useMyVotes = () => {
  const { user } = useAuth();

  return useQuery({
    queryKey: ['my-votes', user?.id],
    queryFn: async () => {
      if (!user?.id) return [];
      
      const { data, error } = await supabase
        .from('votes')
        .select(`
          *,
          contestant:contestants(*, category:contest_categories(*)),
          contest:contests(*)
        `)
        .eq('user_id', user.id)
        .order('created_at', { ascending: false });
      
      if (error) throw error;
      return data;
    },
    enabled: !!user?.id,
  });
};

export const useMyContestVotes = (contestId: string) => {
  const { user } = useAuth();

  return useQuery({
    queryKey: ['my-contest-votes', contestId, user?.id],
    queryFn: async () => {
      if (!user?.id) return [];
      
      const { data, error } = await supabase
        .from('votes')
        .select(`
          *,
          contestant:contestants(id, name, photo_url)
        `)
        .eq('user_id', user.id)
        .eq('contest_id', contestId)
        .order('created_at', { ascending: false });
      
      if (error) throw error;
      return data;
    },
    enabled: !!user?.id && !!contestId,
  });
};

export const useVote = () => {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  return useMutation({
    mutationFn: async ({
      contestantId,
      contestId,
      quantity,
      amountPaid,
      currency,
      paymentMethod,
      guestEmail,
    }: {
      contestantId: string;
      contestId: string;
      quantity: number;
      amountPaid: number;
      currency?: string;
      paymentMethod: 'wallet' | 'card' | 'bank_transfer' | 'usdt' | 'free';
      guestEmail?: string;
    }) => {
      const isFreeVote = paymentMethod === 'free';

      if (!isFreeVote && !user?.id) {
        throw new Error('Not authenticated');
      }

      let normalizedGuestEmail: string | undefined;
      if (isFreeVote && !user?.id) {
        normalizedGuestEmail = guestEmail?.trim().toLowerCase();
        if (!normalizedGuestEmail) {
          throw new Error('Email is required to vote.');
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedGuestEmail)) {
          throw new Error('Please enter a valid email address.');
        }
      }

      // Enforce contest start_date — voting is locked until contest starts
      const { data: contestWindow, error: contestWindowError } = await supabase
        .from('contests')
        .select('start_date, end_date, is_active, title, vote_currency, is_free_voting, record_votes_after_payment')
        .eq('id', contestId)
        .maybeSingle();

      if (contestWindowError) throw contestWindowError;
      if (!contestWindow) throw new Error('Contest not found');

      const nowTs = new Date();
      const startTs = contestWindow.start_date ? new Date(contestWindow.start_date) : null;
      const endTs = contestWindow.end_date ? new Date(contestWindow.end_date) : null;

      if (startTs && nowTs < startTs) {
        throw new Error(`Voting has not started yet. Voting opens on ${startTs.toLocaleString()}.`);
      }
      if (endTs && nowTs > endTs) {
        throw new Error('Voting has ended for this contest.');
      }
      if (contestWindow.is_active === false && startTs && nowTs >= startTs) {
        throw new Error('Voting is currently closed for this contest.');
      }

      if (contestWindow.record_votes_after_payment === false) {
        throw new Error('Automatic vote recording is currently disabled for this contest.');
      }

      if (paymentMethod === 'free' && !contestWindow.is_free_voting) {
        throw new Error('This contest requires payment to vote.');
      }

      const voteQuantity = paymentMethod === 'free' ? 1 : quantity;

      const resolvedCurrency = currency || contestWindow.vote_currency || 'NGN';

      // If paying with wallet, atomically debit balance (server-side, race-safe)
      if (paymentMethod === 'wallet') {
        if (!user?.id) throw new Error('Not authenticated');

        const { data: debitResult, error: debitError } = await supabase.rpc(
          'debit_wallet_safely',
          {
            p_user_id: user.id,
            p_amount: amountPaid,
            p_currency: resolvedCurrency,
            p_type: 'vote',
            p_description: `Vote for contestant (${voteQuantity})`,
            p_reference_id: contestantId,
          }
        );

        if (debitError) throw debitError;
        const result = debitResult as { success: boolean; error?: string };
        if (!result?.success) {
          throw new Error(result?.error || 'Wallet payment failed');
        }
      }

      // Create vote record — store guest/display name so org transaction history can show it
      let voterGuestName: string | null = null;
      let voterGuestEmail: string | null = normalizedGuestEmail || null;

      if (user?.id) {
        const { data: profile } = await supabase
          .from('profiles')
          .select('full_name, email')
          .eq('id', user.id)
          .maybeSingle();

        voterGuestName = profile?.full_name?.trim() || null;
        voterGuestEmail = profile?.email || user.email || voterGuestEmail;
      }

      const voteRecord = {
        user_id: user?.id ?? null,
        contestant_id: contestantId,
        contest_id: contestId,
        quantity: voteQuantity,
        amount_paid: amountPaid,
        currency: resolvedCurrency,
        payment_method: paymentMethod,
        ...(voterGuestEmail ? { guest_email: voterGuestEmail } : {}),
        ...(voterGuestName ? { guest_name: voterGuestName } : {}),
      };

      const { data, error } = await supabase
        .from('votes')
        .insert(voteRecord)
        .select()
        .single();

      if (error) throw error;

      // Send organization transaction notification
      try {
        const { data: contest } = await supabase
          .from('contests')
          .select('organization_id, title')
          .eq('id', contestId)
          .single();

        const { data: contestant } = await supabase
          .from('contestants')
          .select('name')
          .eq('id', contestantId)
          .single();

        if (contest?.organization_id) {
          await supabase.functions.invoke('send-org-transaction-notification', {
            body: {
              type: 'vote',
              organization_id: contest.organization_id,
              amount: amountPaid,
              currency: resolvedCurrency,
              quantity: voteQuantity,
              contest_title: contest.title || 'Contest',
              contestant_name: contestant?.name || 'Contestant',
              voter_name: voterGuestName || 'Guest Voter',
              voter_email: voterGuestEmail || '',
            }
          });
        }
      } catch (notifError) {
        console.error('Failed to send org transaction notification:', notifError);
      }

      if (user?.id) {
        await supabase
          .from('notifications')
          .insert({
            user_id: user.id,
            title: 'Vote Successful!',
            message: `You have successfully cast ${voteQuantity} vote(s).`,
            type: 'vote'
          });
      }

      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['contestants'] });
      queryClient.invalidateQueries({ queryKey: ['contest'] });
      queryClient.invalidateQueries({ queryKey: ['my-votes'] });
      queryClient.invalidateQueries({ queryKey: ['wallet'] });
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });
};
