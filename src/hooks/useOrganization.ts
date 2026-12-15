import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';
import {
  getBaseAmountsByTransactionId,
  getWalletTransactionsByTransactionId,
  resolveVotePaidRevenue,
  resolveTicketPaidRevenue,
  getConvenienceFeeSettings,
  stripConvenienceFeeFromGross,
} from '@/lib/baseAmount';
import { getPaidTransactionCurrency } from '@/components/ui/currency-selector';
import { normalizeRevenueByCurrency } from '@/lib/revenueByCurrency';
import { voteExcludedFromContestTotals } from '@/lib/contestVotes';
import {
  fetchPlatformCommissionSettings,
  resolveOrgCommissionRates,
} from '@/lib/platformCommission';
// Types
export interface OrganizationSettings {
  id: string;
  organization_id: string;
  company_name: string | null;
  company_email: string | null;
  company_phone: string | null;
  company_address: string | null;
  bank_name: string | null;
  account_number: string | null;
  account_name: string | null;
  usdt_address: string | null;
  preferred_payout_method: string | null;
  default_currency: string;
  monthly_revenue_goal?: number | null;
  monthly_votes_goal?: number | null;
  monthly_tickets_goal?: number | null;
  monthly_donations_goal?: number | null;
  created_at: string;
  updated_at: string;
}

export interface Payout {
  id: string;
  organization_id: string;
  amount: number;
  currency: string;
  status: string;
  payment_method: string;
  bank_name: string | null;
  account_number: string | null;
  account_name: string | null;
  usdt_address: string | null;
  reference_id: string | null;
  processed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface PromoCode {
  id: string;
  organization_id: string;
  code: string;
  discount_type: string;
  discount_value: number;
  max_uses: number | null;
  current_uses: number;
  valid_from: string;
  valid_until: string | null;
  is_active: boolean;
  applicable_to: string;
  contest_id: string | null;
  event_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface SupportTicket {
  id: string;
  user_id: string;
  subject: string;
  description: string;
  category: string;
  priority: string;
  status: string;
  assigned_to: string | null;
  resolved_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface QRScanLog {
  id: string;
  ticket_id: string;
  event_id: string;
  scanned_by: string | null;
  scan_result: string;
  scanned_at: string;
}

// Organization Settings
export const useOrganizationSettings = () => {
  const { user } = useAuth();
  
  return useQuery({
    queryKey: ['organization-settings', user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('organization_settings')
        .select('*')
        .eq('organization_id', user!.id)
        .maybeSingle();
      
      if (error) throw error;
      return data as OrganizationSettings | null;
    },
    enabled: !!user,
  });
};

export const useUpdateOrganizationSettings = () => {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  
  return useMutation({
    mutationFn: async (settings: Partial<OrganizationSettings>) => {
      const { data: existing } = await supabase
        .from('organization_settings')
        .select('id')
        .eq('organization_id', user!.id)
        .maybeSingle();

      if (existing) {
        const { error } = await supabase
          .from('organization_settings')
          .update(settings)
          .eq('organization_id', user!.id);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('organization_settings')
          .insert({ ...settings, organization_id: user!.id });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['organization-settings'] });
      queryClient.invalidateQueries({ queryKey: ['org-monthly-goal-metrics'] });
      toast.success('Settings updated successfully');
    },
    onError: (error) => {
      toast.error('Failed to update settings');
      console.error(error);
    },
  });
};

// Organization Contests
export const useOrganizationContests = () => {
  const { user } = useAuth();
  
  return useQuery({
    queryKey: ['organization-contests', user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('contests')
        .select('*')
        .eq('organization_id', user!.id)
        .order('created_at', { ascending: false });
      
      if (error) throw error;
      return data;
    },
    enabled: !!user,
  });
};

// Organization Events
export const useOrganizationEvents = () => {
  const { user } = useAuth();
  
  return useQuery({
    queryKey: ['organization-events', user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('events')
        .select('*')
        .eq('organization_id', user!.id)
        .order('created_at', { ascending: false });
      
      if (error) throw error;
      return data;
    },
    enabled: !!user,
  });
};

// Organization Payouts
export const usePayouts = () => {
  const { user } = useAuth();
  
  return useQuery({
    queryKey: ['payouts', user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('payouts')
        .select('*')
        .eq('organization_id', user!.id)
        .order('created_at', { ascending: false });
      
      if (error) throw error;
      return data as Payout[];
    },
    enabled: !!user,
  });
};

export const useHasPayoutPin = () => {
  const { user } = useAuth();

  return useQuery({
    queryKey: ['org-has-payout-pin', user?.id],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('org_has_payout_pin');
      if (error) throw error;
      return data === true;
    },
    enabled: !!user,
  });
};

const getPayoutPinErrorMessage = (error: unknown, fallback: string) => {
  if (!error || typeof error !== 'object') {
    return fallback;
  }

  const { message, details, hint } = error as {
    message?: string;
    details?: string;
    hint?: string;
  };

  const combined = [details, hint, message].filter(Boolean).join(' ').trim();
  if (!combined) {
    return fallback;
  }

  if (combined.includes('row-level security')) {
    return 'Payout could not be submitted due to a permissions error. Please try again or contact support.';
  }

  return combined;
};

export const useRequestPayout = () => {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  
  return useMutation({
    mutationFn: async (payoutData: {
      amount: number;
      payment_method: string;
      currency: string;
      pin: string;
      confirmPin?: string;
    }) => {
      const { error } = await supabase.rpc('request_organization_payout', {
        p_amount: payoutData.amount,
        p_payment_method: payoutData.payment_method,
        p_currency: payoutData.currency,
        p_pin: payoutData.pin,
        p_confirm_pin: payoutData.confirmPin ?? null,
      });
      
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['payouts'] });
      queryClient.invalidateQueries({ queryKey: ['org-has-payout-pin'] });
      queryClient.invalidateQueries({ queryKey: ['organization-stats'] });
      toast.success('Payout request submitted');
    },
    onError: (error) => {
      toast.error(getPayoutPinErrorMessage(error, 'Failed to request payout'));
      console.error(error);
    },
  });
};

export const useChangePayoutPin = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (pinData: {
      currentPin: string;
      newPin: string;
      confirmNewPin: string;
    }) => {
      const { error } = await supabase.rpc('change_organization_payout_pin', {
        p_current_pin: pinData.currentPin,
        p_new_pin: pinData.newPin,
        p_confirm_new_pin: pinData.confirmNewPin,
      });

      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['org-has-payout-pin'] });
      toast.success('Payout PIN updated successfully');
    },
    onError: (error) => {
      toast.error(getPayoutPinErrorMessage(error, 'Failed to change payout PIN'));
      console.error(error);
    },
  });
};

// Promo Codes
export const usePromoCodes = () => {
  const { user } = useAuth();
  
  return useQuery({
    queryKey: ['promo-codes', user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('promo_codes')
        .select('*')
        .eq('organization_id', user!.id)
        .order('created_at', { ascending: false });
      
      if (error) throw error;
      return data as PromoCode[];
    },
    enabled: !!user,
  });
};

export const useCreatePromoCode = () => {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  
  return useMutation({
    mutationFn: async (promoData: Omit<Partial<PromoCode>, 'organization_id'>) => {
      const { error } = await supabase
        .from('promo_codes')
        .insert([{ ...promoData, organization_id: user!.id }] as any);
      
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['promo-codes'] });
      toast.success('Promo code created');
    },
    onError: (error) => {
      toast.error('Failed to create promo code');
      console.error(error);
    },
  });
};

export const useDeletePromoCode = () => {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: async (promoId: string) => {
      const { error } = await supabase
        .from('promo_codes')
        .delete()
        .eq('id', promoId);
      
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['promo-codes'] });
      toast.success('Promo code deleted');
    },
    onError: (error) => {
      toast.error('Failed to delete promo code');
      console.error(error);
    },
  });
};

// Support Tickets
export const useSupportTickets = () => {
  const { user } = useAuth();
  
  return useQuery({
    queryKey: ['support-tickets', user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('support_tickets')
        .select('*')
        .eq('user_id', user!.id)
        .order('created_at', { ascending: false });
      
      if (error) throw error;
      return data as SupportTicket[];
    },
    enabled: !!user,
  });
};

export const useCreateSupportTicket = () => {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  
  return useMutation({
    mutationFn: async (ticketData: { subject: string; description: string; category: string; priority: string }) => {
      const { error } = await supabase
        .from('support_tickets')
        .insert({ ...ticketData, user_id: user!.id });
      
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['support-tickets'] });
      toast.success('Support ticket created');
    },
    onError: (error) => {
      toast.error('Failed to create support ticket');
      console.error(error);
    },
  });
};

// QR Scan Logs
export const useQRScanLogs = (eventId?: string) => {
  const { user } = useAuth();
  
  return useQuery({
    queryKey: ['qr-scan-logs', eventId],
    queryFn: async () => {
      let query = supabase
        .from('qr_scan_logs')
        .select('*, tickets(*, ticket_types(name))')
        .order('scanned_at', { ascending: false });
      
      if (eventId) {
        query = query.eq('event_id', eventId);
      }
      
      const { data, error } = await query;
      
      if (error) throw error;
      return data;
    },
    enabled: !!user,
  });
};

// Organization Revenue Stats
export const useOrganizationStats = () => {
  const { user } = useAuth();
  
  return useQuery({
    queryKey: ['organization-stats', user?.id],
    queryFn: async () => {
      const convenienceFeeSettings = await getConvenienceFeeSettings();

      // Get all events with their ticket types for currency info
      const { data: events } = await supabase
        .from('events')
        .select('id, is_active, event_date')
        .eq('organization_id', user!.id);
      
      const eventIds = events?.map(e => e.id) || [];
      const activeEvents = events?.filter(e => e.is_active && new Date(e.event_date) > new Date()).length || 0;
      
      // Revenue by currency for tickets
      const ticketRevenueByCurrency: Record<string, number> = {};
      let ticketsSold = 0;
      
      if (eventIds.length > 0) {
        // Get tickets with their ticket_type currency
        const { data: tickets } = await supabase
          .from('tickets')
          .select('amount_paid, net_amount, platform_commission, quantity, ticket_type_id, ticket_types(currency, price), transaction_id')
          .in('event_id', eventIds);

        const walletTxMap = await getWalletTransactionsByTransactionId(
          tickets?.map((t: any) => t.transaction_id) || [],
        );

        tickets?.forEach((t: any) => {
          const listingCurrency = (t.ticket_types?.currency || 'NGN').toUpperCase();
          const walletTx = t.transaction_id ? walletTxMap.get(t.transaction_id) : undefined;
          const paidCurrency = getPaidTransactionCurrency(walletTx?.currency, listingCurrency);
          const baseAmount = resolveTicketPaidRevenue({
            paidCurrency,
            listingCurrency,
            transactionId: t.transaction_id,
            walletAmount: walletTx?.amount,
            walletCurrency: walletTx?.currency,
            amountPaid: t.amount_paid,
            netAmount: t.net_amount,
            platformCommission: t.platform_commission,
            quantity: t.quantity,
            ticketPrice: Number(t.ticket_types?.price) || 0,
            convenienceFeeSettings,
          });
          ticketRevenueByCurrency[paidCurrency] =
            (ticketRevenueByCurrency[paidCurrency] || 0) + Number(baseAmount || 0);
          ticketsSold += t.quantity;
        });
      }
      
      // Get all contests with their currency
      const { data: contests } = await supabase
        .from('contests')
        .select('id, is_active, end_date, vote_currency, vote_price, total_votes_display_offset')
        .eq('organization_id', user!.id);

      // Display-only per-contest adjustment of Total Votes (real vote data is untouched).
      const totalVotesDisplayOffset =
        contests?.reduce((sum, c: any) => sum + (Number(c.total_votes_display_offset) || 0), 0) || 0;
      
      const contestIds = contests?.map(c => c.id) || [];
      const activeContests = contests?.filter(c => c.is_active && new Date(c.end_date) > new Date()).length || 0;
      
      // Create a map of contest_id -> vote_currency
      const contestCurrencyMap: Record<string, string> = {};
      const contestVotePriceMap: Record<string, number> = {};
      contests?.forEach(c => {
        contestCurrencyMap[c.id] = c.vote_currency || 'NGN';
        contestVotePriceMap[c.id] = Number((c as any).vote_price) || 0;
      });
      
      // Revenue by currency for votes
      const voteRevenueByCurrency: Record<string, number> = {};
      let totalVotes = 0;
      
      if (contestIds.length > 0) {
        const { data: votes } = await supabase
          .from('votes')
          .select('amount_paid, net_amount, platform_commission, quantity, contest_id, transaction_id, currency, payment_method, exclude_from_totals')
          .in('contest_id', contestIds);

        const walletTxMap = await getWalletTransactionsByTransactionId(
          votes?.map((v: any) => v.transaction_id) || [],
        );
        const { data: voteOptions } = await supabase
          .from('contest_vote_options')
          .select('contest_id, vote_quantity, price')
          .in('contest_id', contestIds);

        const voteOptionPriceMap = new Map<string, number>();
        voteOptions?.forEach((option: any) => {
          voteOptionPriceMap.set(`${option.contest_id}:${option.vote_quantity}`, Number(option.price) || 0);
        });
        
        votes?.forEach((v: any) => {
          // Admin / contestant-only votes count for contestant, not org totals/revenue
          if (voteExcludedFromContestTotals(v)) return;
          const listingCurrency = contestCurrencyMap[v.contest_id] || 'NGN';
          const walletTx = v.transaction_id ? walletTxMap.get(v.transaction_id) : undefined;
          const paidCurrency = getPaidTransactionCurrency(
            v.currency,
            walletTx?.currency,
            listingCurrency,
          );
          const baseAmount = resolveVotePaidRevenue({
            paidCurrency,
            listingCurrency,
            transactionId: v.transaction_id,
            walletAmount: walletTx?.amount,
            walletCurrency: walletTx?.currency,
            amountPaid: v.amount_paid,
            netAmount: v.net_amount,
            platformCommission: v.platform_commission,
            quantity: v.quantity,
            voteOptionPrice: voteOptionPriceMap.get(`${v.contest_id}:${v.quantity}`) ?? null,
            contestVotePrice: contestVotePriceMap[v.contest_id] || 0,
            convenienceFeeSettings,
          });
          voteRevenueByCurrency[paidCurrency] =
            (voteRevenueByCurrency[paidCurrency] || 0) + Number(baseAmount || 0);
          totalVotes += v.quantity;
        });

        Object.assign(voteRevenueByCurrency, normalizeRevenueByCurrency(voteRevenueByCurrency));
      }
      
      // Revenue by currency for campaigns (donations)
      const campaignRevenueByCurrency: Record<string, number> = {};
      let totalDonations = 0;
      
      // Get campaigns created by this organization
      const { data: campaigns } = await supabase
        .from('campaigns')
        .select('id, status, end_date')
        .eq('creator_id', user!.id);
      
      const campaignIds = campaigns?.map(c => c.id) || [];
      const activeCampaigns =
        campaigns?.filter(
          (c) =>
            c.status === 'active' &&
            (!c.end_date || new Date(c.end_date) > new Date()),
        ).length || 0;
      
      if (campaignIds.length > 0) {
        const { data: donations } = await supabase
          .from('donations')
          .select('amount, net_amount, platform_commission, currency, transaction_id')
          .in('campaign_id', campaignIds)
          .eq('status', 'completed');

        const baseAmountMap = await getBaseAmountsByTransactionId(
          donations?.map((d: any) => d.transaction_id) || []
        );
        
        donations?.forEach((d: any) => {
          const currency = d.currency || 'USD';
          const netAmount = Number(d.net_amount);
          const platformCommission = Number(d.platform_commission);
          const settledBaseAmount =
            Number.isFinite(netAmount) && Number.isFinite(platformCommission)
              ? netAmount + platformCommission
              : 0;
          const normalizedSettledAmount = stripConvenienceFeeFromGross(settledBaseAmount, convenienceFeeSettings);
          const normalizedRecordedAmount = stripConvenienceFeeFromGross(Number(d.amount) || 0, convenienceFeeSettings);
          // Never rely on raw donation amount here since it may include convenience fees.
          const baseAmount =
            baseAmountMap.get(d.transaction_id) ?? normalizedSettledAmount ?? normalizedRecordedAmount ?? 0;
          campaignRevenueByCurrency[currency] = (campaignRevenueByCurrency[currency] || 0) + Number(baseAmount || 0);
          totalDonations += 1;
        });
      }
      
      // Get payouts grouped by currency
      const { data: payouts } = await supabase
        .from('payouts')
        .select('amount, status, currency')
        .eq('organization_id', user!.id);
      
      // Calculate payouts by currency
      const pendingPayoutsByCurrency: Record<string, number> = {};
      const completedPayoutsByCurrency: Record<string, number> = {};
      
      payouts?.forEach((p: any) => {
        const currency = p.currency || 'USD';
        if (p.status === 'pending') {
          pendingPayoutsByCurrency[currency] = (pendingPayoutsByCurrency[currency] || 0) + Number(p.amount);
        } else if (p.status === 'completed') {
          completedPayoutsByCurrency[currency] = (completedPayoutsByCurrency[currency] || 0) + Number(p.amount);
        }
      });
      
      // Also keep totals for backwards compatibility
      const pendingPayouts = payouts?.filter(p => p.status === 'pending').reduce((sum, p) => sum + Number(p.amount), 0) || 0;
      const completedPayouts = payouts?.filter(p => p.status === 'completed').reduce((sum, p) => sum + Number(p.amount), 0) || 0;
      
      // Org-specific rates override platform defaults set by admin
      const [{ data: approval }, platformCommissionSettings] = await Promise.all([
        supabase
          .from('organization_approvals')
          .select('ticket_commission_rate, vote_commission_rate, special_commission_rate')
          .eq('organization_id', user!.id)
          .maybeSingle(),
        fetchPlatformCommissionSettings(),
      ]);

      const {
        ticketCommissionRate,
        voteCommissionRate,
        campaignCommissionRate,
      } = resolveOrgCommissionRates(platformCommissionSettings, approval);
      
      // Sum up raw totals (for backwards compatibility - these are mixed currencies)
      const ticketRevenue = Object.values(ticketRevenueByCurrency).reduce((a, b) => a + b, 0);
      const voteRevenue = Object.values(voteRevenueByCurrency).reduce((a, b) => a + b, 0);
      const campaignRevenue = Object.values(campaignRevenueByCurrency).reduce((a, b) => a + b, 0);
      const totalRevenue = ticketRevenue + voteRevenue + campaignRevenue;
      
      // Calculate net revenue after platform commission PER CURRENCY
      const netRevenueByCurrency: Record<string, number> = {};
      const availableBalanceByCurrency: Record<string, number> = {};
      const requestableBalanceByCurrency: Record<string, number> = {};
      
      // Get all unique currencies (including those with payouts)
      const allCurrencies = new Set([
        ...Object.keys(ticketRevenueByCurrency),
        ...Object.keys(voteRevenueByCurrency),
        ...Object.keys(campaignRevenueByCurrency),
        ...Object.keys(pendingPayoutsByCurrency),
        ...Object.keys(completedPayoutsByCurrency),
      ]);
      
      allCurrencies.forEach(currency => {
        const ticketRev = ticketRevenueByCurrency[currency] || 0;
        const voteRev = voteRevenueByCurrency[currency] || 0;
        const campaignRev = campaignRevenueByCurrency[currency] || 0;
        
        const netTicket = ticketRev * (1 - ticketCommissionRate / 100);
        const netVote = voteRev * (1 - voteCommissionRate / 100);
        const netCampaign = campaignRev * (1 - campaignCommissionRate / 100);
        
        const netRev = netTicket + netVote + netCampaign;
        netRevenueByCurrency[currency] = netRev;
        
        const pending = pendingPayoutsByCurrency[currency] || 0;
        const completed = completedPayoutsByCurrency[currency] || 0;
        // Dashboard available balance = net revenue - completed payouts.
        // This makes admin approval visibly deduct from balance at completion time.
        availableBalanceByCurrency[currency] = netRev - completed;

        // Requestable balance = net revenue - pending payouts - completed payouts.
        // This prevents over-requesting while withdrawals are still pending.
        requestableBalanceByCurrency[currency] = netRev - pending - completed;
      });
      
      // Calculate total net revenue (mixed currencies - for backwards compatibility)
      const netTicketRevenue = ticketRevenue * (1 - ticketCommissionRate / 100);
      const netVoteRevenue = voteRevenue * (1 - voteCommissionRate / 100);
      const netCampaignRevenue = campaignRevenue * (1 - campaignCommissionRate / 100);
      const netRevenue = netTicketRevenue + netVoteRevenue + netCampaignRevenue;
      const availableBalance = netRevenue - completedPayouts;
      const requestableBalance = netRevenue - completedPayouts - pendingPayouts;
      
      return {
        totalRevenue,
        ticketRevenue,
        voteRevenue,
        campaignRevenue,
        ticketsSold,
        totalVotes: Math.max(0, totalVotes + totalVotesDisplayOffset),
        totalDonations,
        pendingPayouts,
        completedPayouts,
        availableBalance,
        activeContests,
        activeEvents,
        activeCampaigns,
        // Revenue breakdown by currency
        ticketRevenueByCurrency,
        voteRevenueByCurrency,
        campaignRevenueByCurrency,
        netRevenueByCurrency,
        availableBalanceByCurrency,
        requestableBalanceByCurrency,
        pendingPayoutsByCurrency,
        completedPayoutsByCurrency,
        requestableBalance,
        ticketCommissionRate,
        voteCommissionRate,
        campaignCommissionRate,
      };
    },
    enabled: !!user,
  });
};

// Create Contest
export const useCreateContest = () => {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  
  return useMutation({
    mutationFn: async (contestData: {
      title: string;
      description: string;
      category: string;
      image_url?: string;
      mobile_image_url?: string;
      start_date: string;
      end_date: string;
      vote_price: number;
      vote_amount: number;
      vote_options?: Array<{
        vote_quantity: number;
        price: number;
      }>;
      vote_currency?: string;
      custom_slug?: string;
      brand_primary_color?: string;
      brand_secondary_color?: string;
      brand_logo_url?: string;
      contest_type?: 'single' | 'category';
      is_live_voting?: boolean;
      live_voting_show_votes?: boolean;
      vote_display_mode?: 'count' | 'progress_bar';
      is_free_voting?: boolean;
    }) => {
      const { vote_options, is_free_voting, ...contestPayload } = contestData;
      const payload = {
        ...contestPayload,
        organization_id: user!.id,
        is_free_voting: is_free_voting ?? false,
        vote_price: is_free_voting ? 0 : contestPayload.vote_price,
        vote_amount: is_free_voting ? 1 : contestPayload.vote_amount,
      };
      const { data, error } = await supabase
        .from('contests')
        .insert(payload)
        .select()
        .single();

      if (error) throw error;

      if (!is_free_voting && vote_options && vote_options.length > 0) {
        const sanitizedOptions = vote_options
          .map((option, index) => ({
            contest_id: data.id,
            vote_quantity: Math.max(1, Math.floor(Number(option.vote_quantity) || 0)),
            price: Number(option.price) || 0,
            sort_order: index,
            is_active: true,
          }))
          .filter((option) => option.price > 0);

        if (sanitizedOptions.length > 0) {
          const { error: optionsError } = await supabase
            .from('contest_vote_options')
            .insert(sanitizedOptions);

          if (optionsError) throw optionsError;
        }
      }
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['organization-contests'] });
      queryClient.invalidateQueries({ queryKey: ['contests'] });
      toast.success('Contest created successfully');
    },
    onError: (error) => {
      toast.error('Failed to create contest');
      console.error(error);
    },
  });
};

// Duplicate Contest
export const useDuplicateContest = () => {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  
  return useMutation({
    mutationFn: async (contestId: string) => {
      // Fetch the original contest
      const { data: original, error: fetchError } = await supabase
        .from('contests')
        .select('*')
        .eq('id', contestId)
        .single();
      
      if (fetchError || !original) throw fetchError || new Error('Contest not found');
      
      // Create a new contest with copied data
      const { data, error } = await supabase
        .from('contests')
        .insert({
          organization_id: user!.id,
          title: `${original.title} (Copy)`,
          description: original.description,
          category: original.category,
          image_url: original.image_url,
          mobile_image_url: original.mobile_image_url,
          start_date: original.start_date,
          end_date: original.end_date,
          vote_price: original.vote_price,
          vote_currency: original.vote_currency,
          is_free_voting: original.is_free_voting ?? false,
          custom_slug: null, // Reset slug to avoid conflicts
          brand_primary_color: original.brand_primary_color,
          brand_secondary_color: original.brand_secondary_color,
          brand_logo_url: original.brand_logo_url,
          is_active: false, // Start as inactive
          is_featured: false,
        })
        .select()
        .single();
      
      if (error) throw error;
      
      // Optionally copy contestants
      const { data: contestants } = await supabase
        .from('contestants')
        .select('name, bio, photo_url, performance, display_order')
        .eq('contest_id', contestId);
      
      if (contestants && contestants.length > 0) {
        const newContestants = contestants.map(c => ({
          ...c,
          contest_id: data.id,
          vote_count: 0,
        }));
        
        await supabase.from('contestants').insert(newContestants);
      }
      
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['organization-contests'] });
      queryClient.invalidateQueries({ queryKey: ['contests'] });
      toast.success('Contest duplicated successfully');
    },
    onError: (error) => {
      toast.error('Failed to duplicate contest');
      console.error(error);
    },
  });
};

// Delete Contest
export const useDeleteContest = () => {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: async (contestId: string) => {
      // Delete contestants first (they reference the contest)
      await supabase
        .from('contestants')
        .delete()
        .eq('contest_id', contestId);
      
      // Delete contest categories
      await supabase
        .from('contest_categories')
        .delete()
        .eq('contest_id', contestId);
      
      // Delete the contest
      const { error } = await supabase
        .from('contests')
        .delete()
        .eq('id', contestId);
      
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['organization-contests'] });
      queryClient.invalidateQueries({ queryKey: ['contests'] });
      toast.success('Contest deleted successfully');
    },
    onError: (error) => {
      toast.error('Failed to delete contest');
      console.error(error);
    },
  });
};
export const useCreateEvent = () => {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  
  return useMutation({
    mutationFn: async (eventData: {
      title: string;
      description: string;
      category: string;
      image_url?: string;
      event_date: string;
      venue: string;
      address?: string;
      custom_slug?: string;
      country?: string;
    }) => {
      const { data, error } = await supabase
        .from('events')
        .insert({ ...eventData, organization_id: user!.id })
        .select()
        .single();
      
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['organization-events'] });
      queryClient.invalidateQueries({ queryKey: ['events'] });
      toast.success('Event created successfully');
    },
    onError: (error) => {
      toast.error('Failed to create event');
      console.error(error);
    },
  });
};

// Delete Event
export const useDeleteEvent = () => {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: async (eventId: string) => {
      // Delete promo codes first (they reference the event)
      await supabase
        .from('promo_codes')
        .delete()
        .eq('event_id', eventId);
      
      // Delete ticket types (they reference the event)
      await supabase
        .from('ticket_types')
        .delete()
        .eq('event_id', eventId);
      
      // Delete event auto posts
      await supabase
        .from('event_auto_posts')
        .delete()
        .eq('event_id', eventId);
      
      // Delete influencer links
      await supabase
        .from('influencer_links')
        .delete()
        .eq('event_id', eventId);
      
      // Delete the event
      const { error } = await supabase
        .from('events')
        .delete()
        .eq('id', eventId);
      
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['organization-events'] });
      queryClient.invalidateQueries({ queryKey: ['events'] });
      toast.success('Event deleted successfully');
    },
    onError: (error) => {
      toast.error('Failed to delete event');
      console.error(error);
    },
  });
};

// Duplicate Event
export const useDuplicateEvent = () => {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  
  return useMutation({
    mutationFn: async (eventId: string) => {
      // Fetch the original event
      const { data: original, error: fetchError } = await supabase
        .from('events')
        .select('*')
        .eq('id', eventId)
        .single();
      
      if (fetchError || !original) throw fetchError || new Error('Event not found');
      
      // Create a new event with copied data
      const { data, error } = await supabase
        .from('events')
        .insert({
          organization_id: user!.id,
          title: `${original.title} (Copy)`,
          description: original.description,
          category: original.category,
          image_url: original.image_url,
          event_date: original.event_date,
          venue: original.venue,
          address: original.address,
          is_active: false, // Start as inactive
          is_featured: false,
        })
        .select()
        .single();
      
      if (error) throw error;
      
      // Copy ticket types
      const { data: ticketTypes } = await supabase
        .from('ticket_types')
        .select('name, description, price, currency, quantity_available')
        .eq('event_id', eventId);
      
      if (ticketTypes && ticketTypes.length > 0) {
        const newTicketTypes = ticketTypes.map(tt => ({
          ...tt,
          event_id: data.id,
          quantity_sold: 0,
        }));
        
        await supabase.from('ticket_types').insert(newTicketTypes);
      }
      
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['organization-events'] });
      queryClient.invalidateQueries({ queryKey: ['events'] });
      toast.success('Event duplicated successfully');
    },
    onError: (error) => {
      toast.error('Failed to duplicate event');
      console.error(error);
    },
  });
};

// Create Contestant
export const useCreateContestant = () => {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: async (contestantData: {
      contest_id: string;
      name: string;
      bio?: string;
      photo_url?: string;
      performance?: string;
      category_id?: string | null;
    }) => {
      const { error } = await supabase
        .from('contestants')
        .insert(contestantData);
      
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['contestants'] });
      toast.success('Contestant added');
    },
    onError: (error) => {
      toast.error('Failed to add contestant');
      console.error(error);
    },
  });
};

// Update Contestant
export const useUpdateContestant = () => {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: async ({ id, ...updateData }: { 
      id: string; 
      name?: string;
      bio?: string;
      photo_url?: string;
      performance?: string;
      category_id?: string | null;
    }) => {
      const { error } = await supabase
        .from('contestants')
        .update(updateData)
        .eq('id', id);
      
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['contestants'] });
      toast.success('Contestant updated');
    },
    onError: (error) => {
      toast.error('Failed to update contestant');
      console.error(error);
    },
  });
};

// Delete Contestant
export const useDeleteContestant = () => {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: async (contestantId: string) => {
      const { error } = await supabase
        .from('contestants')
        .delete()
        .eq('id', contestantId);
      
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['contestants'] });
      toast.success('Contestant deleted');
    },
    onError: (error) => {
      toast.error('Failed to delete contestant');
      console.error(error);
    },
  });
};

// Bulk Delete Contestants
export const useBulkDeleteContestants = () => {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: async (contestantIds: string[]) => {
      const { error } = await supabase
        .from('contestants')
        .delete()
        .in('id', contestantIds);
      
      if (error) throw error;
    },
    onSuccess: (_, contestantIds) => {
      queryClient.invalidateQueries({ queryKey: ['contestants'] });
      toast.success(`${contestantIds.length} contestant(s) deleted`);
    },
    onError: (error) => {
      toast.error('Failed to delete contestants');
      console.error(error);
    },
  });
};

// Reorder Contestants
export const useReorderContestants = () => {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: async (updates: { id: string; display_order: number }[]) => {
      // Update each contestant's display_order
      for (const update of updates) {
        const { error } = await supabase
          .from('contestants')
          .update({ display_order: update.display_order })
          .eq('id', update.id);
        
        if (error) throw error;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['contestants'] });
      toast.success('Order updated');
    },
    onError: (error) => {
      toast.error('Failed to update order');
      console.error(error);
    },
  });
};


// Create Ticket Type
export const useCreateTicketType = () => {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: async (ticketTypeData: {
      event_id: string;
      name: string;
      price: number;
      currency?: string;
      quantity_available: number;
      description?: string;
    }) => {
      const { error } = await supabase
        .from('ticket_types')
        .insert(ticketTypeData);
      
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['ticket-types'] });
      toast.success('Ticket type added');
    },
    onError: (error) => {
      toast.error('Failed to add ticket type');
      console.error(error);
    },
  });
};

// Update Ticket Type
export const useUpdateTicketType = () => {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: async ({ id, ...updateData }: { 
      id: string; 
      name?: string;
      price?: number;
      currency?: string;
      quantity_available?: number;
      description?: string;
    }) => {
      const { error } = await supabase
        .from('ticket_types')
        .update(updateData)
        .eq('id', id);
      
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['ticket-types'] });
      toast.success('Ticket type updated');
    },
    onError: (error) => {
      toast.error('Failed to update ticket type');
      console.error(error);
    },
  });
};

// Delete Ticket Type
export const useDeleteTicketType = () => {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: async (ticketTypeId: string) => {
      const { error } = await supabase
        .from('ticket_types')
        .delete()
        .eq('id', ticketTypeId);
      
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['ticket-types'] });
      toast.success('Ticket type deleted');
    },
    onError: (error) => {
      toast.error('Failed to delete ticket type. It may have tickets sold.');
      console.error(error);
    },
  });
};


// Update Contest
export const useUpdateContest = () => {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: async ({ id, ...updateData }: { id: string; [key: string]: any }) => {
      const { data, error, count } = await supabase
        .from('contests')
        .update(updateData)
        .eq('id', id)
        .select()
        .single();
      
      if (error) throw error;
      if (!data) throw new Error('Contest not found or you do not have permission to update it');
      return id;
    },
    onSuccess: (contestId) => {
      // Invalidate all contest-related queries to ensure fresh data across the app
      queryClient.invalidateQueries({ queryKey: ['organization-contests'] });
      queryClient.invalidateQueries({ queryKey: ['contests'] });
      queryClient.invalidateQueries({ queryKey: ['contest', contestId] });
      queryClient.invalidateQueries({ queryKey: ['admin-contests'] });
      queryClient.invalidateQueries({ queryKey: ['admin-all-contests'] });
      queryClient.invalidateQueries({ queryKey: ['admin-contest-detail', contestId] });
      queryClient.invalidateQueries({ queryKey: ['featured-contests'] });
      queryClient.invalidateQueries({ queryKey: ['contestants', contestId] });
      queryClient.invalidateQueries({ queryKey: ['contest-vote-options', contestId] });
      toast.success('Contest updated successfully');
    },
    onError: (error: any) => {
      toast.error(error?.message || 'Failed to update contest');
      console.error('Update contest error:', error);
    },
  });
};

// Update Event
export const useUpdateEvent = () => {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: async ({ id, ...updateData }: { id: string; [key: string]: any }) => {
      const { error } = await supabase
        .from('events')
        .update(updateData)
        .eq('id', id);
      
      if (error) throw error;
    },
    onSuccess: (_, variables) => {
      // Invalidate all event-related queries to ensure fresh data across the app
      queryClient.invalidateQueries({ queryKey: ['organization-events'] });
      queryClient.invalidateQueries({ queryKey: ['events'] });
      queryClient.invalidateQueries({ queryKey: ['event', variables.id] });
      queryClient.invalidateQueries({ queryKey: ['admin-events'] });
      queryClient.invalidateQueries({ queryKey: ['admin-all-events'] });
      queryClient.invalidateQueries({ queryKey: ['admin-event-detail', variables.id] });
      queryClient.invalidateQueries({ queryKey: ['featured-events'] });
      toast.success('Event updated');
    },
    onError: (error) => {
      toast.error('Failed to update event');
      console.error(error);
    },
  });
};

// Get contestants for a contest (organization view)
export const useContestContestants = (contestId: string) => {
  return useQuery({
    queryKey: ['contestants', contestId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('contestants')
        .select('*')
        .eq('contest_id', contestId)
        .order('vote_count', { ascending: false });
      
      if (error) throw error;
      return data;
    },
    enabled: !!contestId,
  });
};

// Get tickets for an event (organization view)
export const useEventTickets = (eventId: string) => {
  return useQuery({
    queryKey: ['event-tickets', eventId],
    queryFn: async () => {
      // Fetch tickets with ticket_types
      const { data: tickets, error } = await supabase
        .from('tickets')
        .select('*, ticket_types(name, price, currency), transaction_id')
        .eq('event_id', eventId)
        .order('created_at', { ascending: false });
      
      if (error) throw error;
      if (!tickets || tickets.length === 0) return [];

      const convenienceFeeSettings = await getConvenienceFeeSettings();
      const walletTxMap = await getWalletTransactionsByTransactionId(tickets.map((t: any) => t.transaction_id));

      // Fetch profiles for all user_ids
      const userIds = [...new Set(tickets.map(t => t.user_id))];
      const { data: profiles } = await supabase
        .from('profiles')
        .select('id, full_name, email')
        .in('id', userIds);
      
      const profileMap = new Map(profiles?.map(p => [p.id, p]) || []);

      // Merge profiles into tickets - prioritize guest_name/guest_email from ticket
      return tickets.map(ticket => {
        const profile = profileMap.get(ticket.user_id);
        const walletTx = (ticket as any).transaction_id
          ? walletTxMap.get((ticket as any).transaction_id)
          : undefined;
        const listingCurrency = ((ticket as any).ticket_types?.currency || 'NGN').toUpperCase();
        const paidCurrency = getPaidTransactionCurrency(walletTx?.currency, listingCurrency);
        const baseAmount = resolveTicketPaidRevenue({
          paidCurrency,
          listingCurrency,
          transactionId: (ticket as any).transaction_id,
          walletAmount: walletTx?.amount,
          walletCurrency: walletTx?.currency,
          amountPaid: (ticket as any).amount_paid,
          netAmount: (ticket as any).net_amount,
          platformCommission: (ticket as any).platform_commission,
          quantity: (ticket as any).quantity,
          ticketPrice: Number((ticket as any).ticket_types?.price) || 0,
          convenienceFeeSettings,
        });
        return {
          ...ticket,
          base_amount: baseAmount,
          paid_currency: paidCurrency,
          profiles: {
            full_name: ticket.guest_name || profile?.full_name || null,
            email: ticket.guest_email || profile?.email || null,
          },
        };
      });
    },
    enabled: !!eventId,
  });
};

// Get ticket types for an event
export const useEventTicketTypes = (eventId: string) => {
  return useQuery({
    queryKey: ['ticket-types', eventId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('ticket_types')
        .select('*')
        .eq('event_id', eventId)
        .order('price', { ascending: true });
      
      if (error) throw error;
      return data;
    },
    enabled: !!eventId,
  });
};
