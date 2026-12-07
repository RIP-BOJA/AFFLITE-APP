export const USAGE_TIER_STEP = 10;
export const USAGE_TIER_REWARD = 100;

export type UsageOrderLike = {
  created_at: string;
  status: string;
};

export type UsagePayoutLike = {
  amount?: number | null;
  year?: number | null;
  month?: number | null;
  paid_at?: string | null;
  created_at?: string | null;
};

export type UsageRewardSummary = {
  usageCount: number;
  completedTiers: number;
  earned: number;
  paid: number;
  remaining: number;
  remainingToNextTier: number;
};

function monthKeyFromDate(dateStr: string | null | undefined): string | null {
  if (!dateStr) return null;
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return null;
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(
    2,
    "0"
  )}`;
}

function payoutMonthKey(payout: UsagePayoutLike): string | null {
  if (payout.year && payout.month) {
    return `${payout.year}-${String(payout.month).padStart(2, "0")}`;
  }
  return (
    monthKeyFromDate(payout.paid_at) ||
    monthKeyFromDate(payout.created_at) ||
    null
  );
}

function monthsInRange(fromDate: string, toDate: string): Set<string> | null {
  if (!fromDate || !toDate) return null;
  const start = new Date(`${fromDate}T00:00:00Z`);
  const end = new Date(`${toDate}T00:00:00Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return null;
  }

  const months = new Set<string>();
  const cursor = new Date(
    Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), 1)
  );
  const last = Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), 1);

  while (cursor.getTime() <= last) {
    months.add(
      `${cursor.getUTCFullYear()}-${String(cursor.getUTCMonth() + 1).padStart(
        2,
        "0"
      )}`
    );
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }

  return months;
}

/**
 * حساب مكافأة الاستخدام (كل 10 استخدامات = 100 ج.م) عن فترة محددة،
 * مع خصم ما تم صرفه بالفعل من دفتر affiliate_usage_payouts.
 * يتم تجاهل الطلبات الملغية والمرتجعة لأنها لا تُحتسب كاستخدام.
 */
export function computeUsageReward(
  orders: UsageOrderLike[],
  payouts: UsagePayoutLike[],
  fromDate: string,
  toDate: string
): UsageRewardSummary {
  const rangeMonths = monthsInRange(fromDate, toDate);

  const countable = orders.filter(
    (o) => o.status !== "cancelled" && o.status !== "refunded"
  );

  const ordersByMonth = new Map<string, number>();
  for (const order of countable) {
    const key = monthKeyFromDate(order.created_at);
    if (!key) continue;
    if (rangeMonths && !rangeMonths.has(key)) continue;
    ordersByMonth.set(key, (ordersByMonth.get(key) || 0) + 1);
  }

  let earned = 0;
  let usageCount = 0;
  for (const count of Array.from(ordersByMonth.values())) {
    usageCount += count;
    earned += Math.floor(count / USAGE_TIER_STEP) * USAGE_TIER_REWARD;
  }

  let paid = 0;
  for (const payout of payouts) {
    const key = payoutMonthKey(payout);
    if (!key) continue;
    if (rangeMonths && !rangeMonths.has(key)) continue;
    paid += Number(payout.amount || 0);
  }

  const remaining = Math.max(0, earned - paid);
  const completedTiers = Math.floor(usageCount / USAGE_TIER_STEP);
  const remainder = usageCount % USAGE_TIER_STEP;

  return {
    usageCount,
    completedTiers,
    earned,
    paid,
    remaining,
    remainingToNextTier:
      remainder === 0 ? USAGE_TIER_STEP : USAGE_TIER_STEP - remainder,
  };
}
