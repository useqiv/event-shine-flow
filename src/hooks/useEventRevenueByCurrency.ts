import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import {
  getConvenienceFeeSettings,
  getWalletTransactionsByTransactionId,
  resolveTicketPaidRevenue,
} from '@/lib/baseAmount';
import { getPaidTransactionCurrency } from '@/components/ui/currency-selector';
import { normalizeRevenueByCurrency } from '@/lib/revenueByCurrency';

type TicketRow = {
  event_id: string;
  amount_paid: number;
  net_amount: number | null;
  platform_commission: number | null;
  quantity: number;
  ticket_type_id: string;
  transaction_id: string | null;
};

export type EventTicketRevenueMetrics = {
  grossByCurrency: Record<string, number>;
  ticketsSold: number;
};

async function aggregateTicketRevenueForEvents(eventIds: string[]) {
  if (eventIds.length === 0) {
    return {} as Record<string, EventTicketRevenueMetrics>;
  }

  const { data: events } = await supabase
    .from('events')
    .select('id, currency')
    .in('id', eventIds);

  const eventCurrencyMap: Record<string, string> = {};
  events?.forEach((e) => {
    eventCurrencyMap[e.id] = ((e as { currency?: string }).currency || 'NGN').toUpperCase();
  });

  const { data: tickets, error } = await supabase
    .from('tickets')
    .select(
      'event_id, amount_paid, net_amount, platform_commission, quantity, ticket_type_id, transaction_id',
    )
    .in('event_id', eventIds);

  if (error) throw error;

  const ticketRows = (tickets || []) as TicketRow[];
  const ticketTypeIds = [...new Set(ticketRows.map((t) => t.ticket_type_id).filter(Boolean))];

  const [convenienceFeeSettings, walletTxMap, ticketTypesRes] = await Promise.all([
    getConvenienceFeeSettings(),
    getWalletTransactionsByTransactionId(ticketRows.map((t) => t.transaction_id)),
    ticketTypeIds.length > 0
      ? supabase.from('ticket_types').select('id, currency, price').in('id', ticketTypeIds)
      : Promise.resolve({ data: [] as { id: string; currency: string | null; price: number | null }[] }),
  ]);

  const ticketTypeMap = new Map<string, { currency: string; price: number }>();
  ticketTypesRes.data?.forEach((tt) => {
    ticketTypeMap.set(tt.id, {
      currency: (tt.currency || 'NGN').toUpperCase(),
      price: Number(tt.price) || 0,
    });
  });

  const result: Record<string, EventTicketRevenueMetrics> = {};
  eventIds.forEach((id) => {
    result[id] = { grossByCurrency: {}, ticketsSold: 0 };
  });

  ticketRows.forEach((t) => {
    const walletTx = t.transaction_id ? walletTxMap.get(t.transaction_id) : undefined;
    const listingCurrency = (
      ticketTypeMap.get(t.ticket_type_id)?.currency ||
      eventCurrencyMap[t.event_id] ||
      'NGN'
    ).toUpperCase();
    const paidCurrency = getPaidTransactionCurrency(
      walletTx?.currency,
      listingCurrency,
    );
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
      ticketPrice: ticketTypeMap.get(t.ticket_type_id)?.price ?? null,
      convenienceFeeSettings,
    });

    const bucket = result[t.event_id];
    if (!bucket) return;

    bucket.grossByCurrency[paidCurrency] =
      (bucket.grossByCurrency[paidCurrency] || 0) + Number(baseAmount || 0);
    bucket.ticketsSold += Number(t.quantity) || 0;
  });

  Object.values(result).forEach((entry) => {
    entry.grossByCurrency = normalizeRevenueByCurrency(entry.grossByCurrency);
  });

  return result;
}

export function useEventRevenueByCurrency(eventId: string | undefined) {
  const query = useQuery({
    queryKey: ['event-revenue-by-currency', eventId],
    queryFn: async () => {
      if (!eventId) {
        return { grossByCurrency: {} as Record<string, number>, ticketsSold: 0 };
      }
      const map = await aggregateTicketRevenueForEvents([eventId]);
      return map[eventId] || { grossByCurrency: {}, ticketsSold: 0 };
    },
    enabled: !!eventId,
  });

  return {
    grossByCurrency: query.data?.grossByCurrency || {},
    ticketsSold: query.data?.ticketsSold || 0,
    isLoading: query.isLoading,
    error: query.error,
  };
}

export function useEventsRevenueByCurrency(eventIds: string[]) {
  return useQuery({
    queryKey: ['events-revenue-by-currency', eventIds.sort().join(',')],
    queryFn: () => aggregateTicketRevenueForEvents(eventIds),
    enabled: eventIds.length > 0,
  });
}
