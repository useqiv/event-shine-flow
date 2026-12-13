import { supabase } from '@/integrations/supabase/client';

export type ConvenienceFeeType = 'none' | 'percentage' | 'fixed';

export interface ConvenienceFeeSettings {
  type: ConvenienceFeeType;
  value: number;
  cap: number | null;
  /** Flutterwave / card “Transaction fee/VAT” passed through to the customer. */
  paymentMethodFeePercentage?: number;
  paymentMethodFeeFixed?: number;
}

/**
 * For vote/ticket transactions, Flutterwave may charge "base amount + fees".
 * Org dashboards should report revenue based on the base amount (i.e. excluding fees).
 *
 * We store the fee-free base in `wallet_transactions.amount` and link records via `transaction_id`.
 */
export type WalletTransactionSnapshot = {
  amount: number;
  currency: string;
  /** Transaction fee/VAT recorded at checkout (payment_metadata.platform_fees). */
  platformFees: number;
  /** Converted catalog amount before or equal to the stored wallet amount. */
  paymentAmount: number | null;
};

export async function getWalletTransactionsByTransactionId(
  transactionIds: Array<string | null | undefined>,
) {
  const ids = Array.from(
    new Set(transactionIds.filter((id): id is string => typeof id === 'string' && id.length > 0)),
  );

  if (ids.length === 0) return new Map<string, WalletTransactionSnapshot>();

  // Chunk `.in()` filters — hundreds of UUIDs blow PostgREST/URL size limits
  // and cause admin revenue pages to fail with empty results.
  const CHUNK_SIZE = 100;
  const result = new Map<string, WalletTransactionSnapshot>();

  for (let i = 0; i < ids.length; i += CHUNK_SIZE) {
    const chunk = ids.slice(i, i + CHUNK_SIZE);
    const { data, error } = await supabase
      .from('wallet_transactions')
      .select('id, amount, currency, payment_metadata')
      .in('id', chunk);

    if (error) throw error;

    (data || []).forEach((t) => {
      const meta =
        t.payment_metadata && typeof t.payment_metadata === 'object'
          ? (t.payment_metadata as Record<string, unknown>)
          : {};
      const platformFees = Number(meta.platform_fees) || 0;
      const paymentAmount =
        meta.payment_amount != null && Number.isFinite(Number(meta.payment_amount))
          ? Number(meta.payment_amount)
          : null;
      result.set(t.id, {
        amount: excludeRecordedPlatformFees(Number(t.amount) || 0, platformFees, paymentAmount),
        currency: (t.currency || 'NGN').toUpperCase(),
        platformFees,
        paymentAmount,
      });
    });
  }

  return result;
}

export async function getBaseAmountsByTransactionId(transactionIds: Array<string | null | undefined>) {
  const walletTxMap = await getWalletTransactionsByTransactionId(transactionIds);
  return new Map(Array.from(walletTxMap.entries()).map(([id, tx]) => [id, tx.amount]));
}

export async function getConvenienceFeeSettings(): Promise<ConvenienceFeeSettings> {
  const { data: paymentSettingsRows, error } = await supabase
    .from('platform_settings')
    .select('setting_key, setting_value')
    .eq('category', 'payment')
    .in('setting_key', [
      'convenience_fee_type',
      'convenience_fee_value',
      'convenience_fee_cap',
      'flutterwave_fee_percentage',
      'flutterwave_fee_fixed',
    ]);

  if (error) throw error;

  const capRaw = paymentSettingsRows?.find((s) => s.setting_key === 'convenience_fee_cap')?.setting_value;
  let cap: number | null = null;
  if (capRaw != null && capRaw !== '') {
    const parsed = Number(capRaw);
    cap = Number.isFinite(parsed) ? parsed : null;
  }

  return {
    type: (paymentSettingsRows?.find((s) => s.setting_key === 'convenience_fee_type')?.setting_value ||
      'none') as ConvenienceFeeType,
    value: Number(paymentSettingsRows?.find((s) => s.setting_key === 'convenience_fee_value')?.setting_value) || 0,
    cap,
    paymentMethodFeePercentage:
      Number(paymentSettingsRows?.find((s) => s.setting_key === 'flutterwave_fee_percentage')?.setting_value) || 0,
    paymentMethodFeeFixed:
      Number(paymentSettingsRows?.find((s) => s.setting_key === 'flutterwave_fee_fixed')?.setting_value) || 0,
  };
}

/** Reverse convenience fee from a gross total charged to the voter. */
export function stripConvenienceFeeFromGross(grossAmount: number, settings: ConvenienceFeeSettings): number {
  const gross = Number(grossAmount) || 0;
  if (gross <= 0) return 0;

  const feeValue = Number(settings.value) || 0;
  const cap = settings.cap != null ? Number(settings.cap) : null;

  if (settings.type === 'fixed') {
    return Math.max(0, gross - feeValue);
  }

  if (settings.type === 'percentage' && feeValue > 0) {
    const rate = feeValue / 100;

    if (cap && cap > 0) {
      const baseAtCap = cap / rate;
      const grossAtCap = baseAtCap + cap;
      if (gross > grossAtCap) {
        return Math.max(0, gross - cap);
      }
    }

    return Math.max(0, gross / (1 + rate));
  }

  return gross;
}

/**
 * Reverse customer-paid Transaction fee/VAT (Flutterwave) plus convenience fee
 * from a gross charged amount. Fees are both computed from the same base.
 */
export function stripPassedThroughFeesFromGross(
  grossAmount: number,
  settings: ConvenienceFeeSettings,
): number {
  const gross = Number(grossAmount) || 0;
  if (gross <= 0) return 0;

  const fwPct = Math.max(0, Number(settings.paymentMethodFeePercentage) || 0) / 100;
  const fwFixed = Math.max(0, Number(settings.paymentMethodFeeFixed) || 0);

  if (fwPct <= 0 && fwFixed <= 0) {
    return stripConvenienceFeeFromGross(gross, settings);
  }

  const convType = settings.type;
  const convValue = Number(settings.value) || 0;
  const cap = settings.cap != null ? Number(settings.cap) : null;
  const convRate = convType === 'percentage' && convValue > 0 ? convValue / 100 : 0;
  const convFixed = convType === 'fixed' ? convValue : 0;

  if (convType === 'percentage' && convRate > 0) {
    const uncappedBase = Math.max(0, (gross - fwFixed) / (1 + fwPct + convRate));
    const uncappedConv = uncappedBase * convRate;
    if (!cap || cap <= 0 || uncappedConv <= cap + 0.0001) {
      return uncappedBase;
    }
    return Math.max(0, (gross - fwFixed - cap) / (1 + fwPct));
  }

  if (convType === 'fixed') {
    return Math.max(0, (gross - fwFixed - convFixed) / (1 + fwPct));
  }

  return Math.max(0, (gross - fwFixed) / (1 + fwPct));
}

function firstPositiveAmount(...values: number[]): number {
  for (const value of values) {
    if (Number.isFinite(value) && value > 0) return value;
  }
  return 0;
}

function matchingWalletAmount(params: {
  transactionId?: string | null;
  walletAmount?: number | null;
  walletCurrency?: string | null;
  paidCurrency: string;
}): number | null {
  if (!params.transactionId || params.walletAmount == null) return null;
  const amount = Number(params.walletAmount);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  const walletCurrency = params.walletCurrency?.toUpperCase();
  if (walletCurrency && walletCurrency !== params.paidCurrency) return null;
  return amount;
}

/** Drop Transaction fee/VAT when the stored paid amount still equals payment_amount. */
export function excludeRecordedPlatformFees(
  recordedAmount: number,
  platformFees?: number | null,
  paymentAmount?: number | null,
): number {
  const amount = Number(recordedAmount) || 0;
  const fees = Number(platformFees) || 0;
  if (amount <= 0 || fees <= 0) return amount;

  const catalog = paymentAmount != null ? Number(paymentAmount) : NaN;
  const alreadyStripped =
    Number.isFinite(catalog) && catalog > 0 && Math.abs(amount - (catalog - fees)) <= 0.02;
  if (alreadyStripped) return amount;

  const includesFees =
    !Number.isFinite(catalog) ||
    catalog <= 0 ||
    Math.abs(amount - catalog) <= 0.02 ||
    Math.abs(amount - (catalog + fees)) <= 0.02;

  if (!includesFees) return amount;
  return Math.max(0, Math.round((amount - fees) * 100) / 100);
}

/** Line total from contest vote price or quantity-tier option (listing currency). */
export function resolveVoteCatalogLineAmount(params: {
  quantity?: number;
  voteOptionPrice?: number | null;
  contestVotePrice?: number | null;
}): number {
  const quantity = params.quantity || 1;
  const optionPrice = params.voteOptionPrice;
  if (optionPrice != null && optionPrice > 0) {
    return Number(optionPrice);
  }
  const unit = Number(params.contestVotePrice) || 0;
  return unit > 0 ? unit * quantity : 0;
}

export function resolveVoteBaseAmount(params: {
  transactionId?: string | null;
  walletBaseAmount?: number | null;
  amountPaid?: number | null;
  netAmount?: number | null;
  platformCommission?: number | null;
  quantity?: number;
  voteOptionPrice?: number | null;
  contestVotePrice?: number | null;
  convenienceFeeSettings: ConvenienceFeeSettings;
  /** Currency the customer paid in (votes.currency). */
  paidCurrency?: string | null;
  /** Contest listing currency (contests.vote_currency). */
  listingCurrency?: string | null;
}): number {
  const quantity = params.quantity || 1;
  const paid = (params.paidCurrency || params.listingCurrency || 'NGN').toUpperCase();
  const listing = (params.listingCurrency || params.paidCurrency || 'NGN').toUpperCase();
  const crossCurrency = paid !== listing;

  const netAmount = Number(params.netAmount);
  const platformCommission = Number(params.platformCommission);
  const settledBaseAmount =
    Number.isFinite(netAmount) && Number.isFinite(platformCommission)
      ? netAmount + platformCommission
      : 0;

  const normalizedSettledAmount = stripPassedThroughFeesFromGross(
    settledBaseAmount,
    params.convenienceFeeSettings,
  );
  const normalizedRecordedAmount = stripPassedThroughFeesFromGross(
    Number(params.amountPaid) || 0,
    params.convenienceFeeSettings,
  );

  const contestVotePrice = params.contestVotePrice || 0;
  const contestVotePriceAmount =
    contestVotePrice > 0 ? contestVotePrice * quantity : undefined;
  const catalogBase = params.voteOptionPrice ?? contestVotePriceAmount ?? null;

  let walletBase =
    params.walletBaseAmount != null && params.transactionId
      ? Number(params.walletBaseAmount)
      : null;

  // Only compare wallet to catalog when both are in the same currency
  if (
    !crossCurrency &&
    catalogBase != null &&
    walletBase != null &&
    walletBase > catalogBase + 0.01
  ) {
    walletBase = catalogBase;
  }

  // Cross-currency: prefer fee-free wallet amount (paid currency), never catalog
  if (crossCurrency) {
    return firstPositiveAmount(
      walletBase != null ? walletBase : 0,
      normalizedRecordedAmount,
      normalizedSettledAmount,
      Number(params.amountPaid) || 0,
    );
  }

  // Same currency as listing: align reported revenue with vote price / option tiers
  if (catalogBase != null && catalogBase > 0) {
    const paidAmount =
      walletBase ??
      normalizedSettledAmount ??
      normalizedRecordedAmount ??
      null;

    if (paidAmount == null || paidAmount <= 0) {
      return catalogBase;
    }

    const tolerance = Math.max(0.02, catalogBase * 0.08);
    if (paidAmount <= catalogBase + tolerance) {
      return catalogBase;
    }

    return paidAmount;
  }

  return (
    walletBase ??
    normalizedSettledAmount ??
    normalizedRecordedAmount ??
    params.voteOptionPrice ??
    contestVotePriceAmount ??
    0
  );
}

/** Revenue amount in the currency the voter paid — safe for multi-currency contests. */
export function resolveVotePaidRevenue(params: {
  paidCurrency: string;
  listingCurrency: string;
  transactionId?: string | null;
  walletAmount?: number | null;
  walletCurrency?: string | null;
  amountPaid?: number | null;
  netAmount?: number | null;
  platformCommission?: number | null;
  quantity?: number;
  voteOptionPrice?: number | null;
  contestVotePrice?: number | null;
  convenienceFeeSettings: ConvenienceFeeSettings;
}): number {
  const paid = (params.paidCurrency || 'NGN').toUpperCase();
  const listing = (params.listingCurrency || 'NGN').toUpperCase();

  const walletAmount = matchingWalletAmount({
    transactionId: params.transactionId,
    walletAmount: params.walletAmount,
    walletCurrency: params.walletCurrency,
    paidCurrency: paid,
  });

  // Other currency: wallet.amount is the fee-free paid amount. Do not use
  // amount_paid (often the charged total including Transaction fee/VAT).
  if (paid !== listing) {
    const netAmount = Number(params.netAmount);
    const platformCommission = Number(params.platformCommission);
    const settledBaseAmount =
      Number.isFinite(netAmount) && Number.isFinite(platformCommission)
        ? netAmount + platformCommission
        : 0;

    return firstPositiveAmount(
      walletAmount ?? 0,
      stripPassedThroughFeesFromGross(Number(params.amountPaid) || 0, params.convenienceFeeSettings),
      stripPassedThroughFeesFromGross(settledBaseAmount, params.convenienceFeeSettings),
      Number(params.amountPaid) || 0,
    );
  }

  return resolveVoteBaseAmount({
    transactionId: params.transactionId,
    walletBaseAmount: walletAmount,
    amountPaid: params.amountPaid,
    netAmount: params.netAmount,
    platformCommission: params.platformCommission,
    quantity: params.quantity,
    voteOptionPrice: params.voteOptionPrice,
    contestVotePrice: params.contestVotePrice,
    convenienceFeeSettings: params.convenienceFeeSettings,
    paidCurrency: paid,
    listingCurrency: listing,
  });
}

export function resolveTicketBaseAmount(params: {
  transactionId?: string | null;
  walletBaseAmount?: number | null;
  amountPaid?: number | null;
  netAmount?: number | null;
  platformCommission?: number | null;
  quantity?: number;
  ticketPrice?: number | null;
  convenienceFeeSettings: ConvenienceFeeSettings;
}): number {
  const quantity = params.quantity || 1;
  const netAmount = Number(params.netAmount);
  const platformCommission = Number(params.platformCommission);
  const settledBaseAmount =
    Number.isFinite(netAmount) && Number.isFinite(platformCommission)
      ? netAmount + platformCommission
      : 0;

  const normalizedSettledAmount = stripPassedThroughFeesFromGross(
    settledBaseAmount,
    params.convenienceFeeSettings
  );
  const normalizedRecordedAmount = stripPassedThroughFeesFromGross(
    Number(params.amountPaid) || 0,
    params.convenienceFeeSettings
  );

  const ticketPriceAmount =
    params.ticketPrice != null && params.ticketPrice > 0
      ? params.ticketPrice * quantity
      : undefined;

  let walletBase =
    params.walletBaseAmount != null && params.transactionId
      ? Number(params.walletBaseAmount)
      : null;

  if (ticketPriceAmount != null && walletBase != null && walletBase > ticketPriceAmount + 0.01) {
    walletBase = ticketPriceAmount;
  }

  return (
    walletBase ??
    ticketPriceAmount ??
    normalizedSettledAmount ??
    normalizedRecordedAmount ??
    0
  );
}

/** Ticket revenue in the currency the buyer paid — excludes Transaction fee/VAT. */
export function resolveTicketPaidRevenue(params: {
  paidCurrency: string;
  listingCurrency: string;
  transactionId?: string | null;
  walletAmount?: number | null;
  walletCurrency?: string | null;
  amountPaid?: number | null;
  netAmount?: number | null;
  platformCommission?: number | null;
  quantity?: number;
  ticketPrice?: number | null;
  convenienceFeeSettings: ConvenienceFeeSettings;
}): number {
  const paid = (params.paidCurrency || 'NGN').toUpperCase();
  const listing = (params.listingCurrency || 'NGN').toUpperCase();

  const walletAmount = matchingWalletAmount({
    transactionId: params.transactionId,
    walletAmount: params.walletAmount,
    walletCurrency: params.walletCurrency,
    paidCurrency: paid,
  });

  if (paid !== listing) {
    const netAmount = Number(params.netAmount);
    const platformCommission = Number(params.platformCommission);
    const settledBaseAmount =
      Number.isFinite(netAmount) && Number.isFinite(platformCommission)
        ? netAmount + platformCommission
        : 0;

    return firstPositiveAmount(
      walletAmount ?? 0,
      stripPassedThroughFeesFromGross(Number(params.amountPaid) || 0, params.convenienceFeeSettings),
      stripPassedThroughFeesFromGross(settledBaseAmount, params.convenienceFeeSettings),
      Number(params.amountPaid) || 0,
    );
  }

  return resolveTicketBaseAmount({
    transactionId: params.transactionId,
    walletBaseAmount: walletAmount,
    amountPaid: params.amountPaid,
    netAmount: params.netAmount,
    platformCommission: params.platformCommission,
    quantity: params.quantity,
    ticketPrice: params.ticketPrice,
    convenienceFeeSettings: params.convenienceFeeSettings,
  });
}
