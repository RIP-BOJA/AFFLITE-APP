import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedAdminShop } from "@/lib/adminShop";
import { USAGE_TIER_REWARD, USAGE_TIER_STEP } from "@/lib/usageRewards";

type MonthRef = { year: number; month: number };

function monthRangeUtc(year: number, month: number) {
  const start = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0, 0));
  const end = new Date(Date.UTC(year, month, 1, 0, 0, 0, 0));
  return { start, end };
}

function monthRefsBetween(fromDate: string, toDate: string): MonthRef[] {
  const start = new Date(`${fromDate}T00:00:00Z`);
  const end = new Date(`${toDate}T00:00:00Z`);

  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return [];
  }

  const refs: MonthRef[] = [];
  const cursor = new Date(
    Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), 1)
  );
  const last = Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), 1);

  while (cursor.getTime() <= last) {
    refs.push({
      year: cursor.getUTCFullYear(),
      month: cursor.getUTCMonth() + 1,
    });
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }

  return refs;
}

export async function POST(req: NextRequest) {
  const ctx = await getAuthenticatedAdminShop();
  if (!ctx || !ctx.shopId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  const body = await req.json();
  const {
    affiliateId,
    year,
    month,
    type,
    orderIds,
    fromDate,
    toDate,
  } = body as {
    affiliateId?: string;
    year?: number;
    month?: number;
    type?: string;
    orderIds?: string[];
    fromDate?: string;
    toDate?: string;
  };

  if (!affiliateId) {
    return NextResponse.json(
      { error: "affiliateId is required" },
      { status: 400 }
    );
  }

  // التأكد أن المسوّق يتبع نفس المتجر
  const { data: affiliate } = await ctx.supabaseAdmin
    .from("affiliates")
    .select("id, commission_rate")
    .eq("id", affiliateId)
    .eq("shop_id", ctx.shopId)
    .maybeSingle();

  if (!affiliate) {
    return NextResponse.json(
      { error: "المسوّق غير موجود في متجرك" },
      { status: 404 }
    );
  }

  const paidAt = new Date().toISOString();

  if (type === "usage_reward") {
    let refs: MonthRef[] = [];
    if (fromDate && toDate) {
      refs = monthRefsBetween(fromDate, toDate);
    } else if (year && month) {
      refs = [{ year: Number(year), month: Number(month) }];
    }

    if (refs.length === 0) {
      return NextResponse.json(
        { error: "حدد الفترة (fromDate/toDate) أو الشهر (year/month)" },
        { status: 400 }
      );
    }

    let totalEarned = 0;
    let totalAlreadyPaid = 0;
    let totalPaidNow = 0;
    let totalUsage = 0;

    for (const ref of refs) {
      const { start, end } = monthRangeUtc(ref.year, ref.month);

      const { data: monthOrders, error: countErr } = await ctx.supabaseAdmin
        .from("affiliate_orders")
        .select("id, status")
        .eq("shop_id", ctx.shopId)
        .eq("affiliate_id", affiliateId)
        .gte("created_at", start.toISOString())
        .lt("created_at", end.toISOString());

      if (countErr) {
        return NextResponse.json({ error: countErr.message }, { status: 500 });
      }

      const usageCount = (monthOrders || []).filter(
        (o) => o.status !== "cancelled" && o.status !== "refunded"
      ).length;

      const earnedAmount =
        Math.floor(usageCount / USAGE_TIER_STEP) * USAGE_TIER_REWARD;

      const { data: existing } = await ctx.supabaseAdmin
        .from("affiliate_usage_payouts")
        .select("id, amount")
        .eq("shop_id", ctx.shopId)
        .eq("affiliate_id", affiliateId)
        .eq("year", ref.year)
        .eq("month", ref.month)
        .maybeSingle();

      const alreadyPaid = Number(existing?.amount || 0);
      totalUsage += usageCount;
      totalEarned += earnedAmount;
      totalAlreadyPaid += alreadyPaid;

      if (earnedAmount <= alreadyPaid) continue;

      const { error: rewardErr } = await ctx.supabaseAdmin
        .from("affiliate_usage_payouts")
        .upsert(
          {
            shop_id: ctx.shopId,
            affiliate_id: affiliateId,
            year: ref.year,
            month: ref.month,
            amount: earnedAmount,
            paid_at: paidAt,
          },
          { onConflict: "shop_id,affiliate_id,year,month" }
        );

      if (rewardErr) {
        return NextResponse.json(
          { error: rewardErr.message },
          { status: 500 }
        );
      }

      totalPaidNow += earnedAmount - alreadyPaid;
    }

    return NextResponse.json({
      success: true,
      paid: totalPaidNow > 0,
      usageCount: totalUsage,
      earnedAmount: totalEarned,
      alreadyPaidAmount: totalAlreadyPaid,
      amountPaid: totalPaidNow,
      months: refs.length,
    });
  }

  // صرف العمولات: نعتمد على IDs التي شاهدها الأدمن في الشاشة
  // حتى لا يتم صرف طلبات لم تظهر في الفترة المحددة.
  if (Array.isArray(orderIds) && orderIds.length > 0) {
    const { data: updated, error } = await ctx.supabaseAdmin
      .from("affiliate_orders")
      .update({ payout_status: "paid", paid_at: paidAt })
      .eq("shop_id", ctx.shopId)
      .eq("affiliate_id", affiliateId)
      .eq("payout_status", "unpaid")
      .eq("status", "paid")
      .in("id", orderIds)
      .select("id");

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      paidCount: updated?.length || 0,
    });
  }

  // Fallback للتوافق مع الاستدعاءات القديمة: كل ما تم تسليمه قبل نهاية الفترة
  let beforeDate: Date;
  if (toDate && /^\d{4}-\d{2}-\d{2}$/.test(toDate)) {
    beforeDate = new Date(`${toDate}T23:59:59.999Z`);
  } else {
    const safeYear = Number(year) || new Date().getFullYear();
    const safeMonth = Number(month) || new Date().getMonth() + 1;
    beforeDate = monthRangeUtc(safeYear, safeMonth).end;
  }

  const { data: updated, error } = await ctx.supabaseAdmin
    .from("affiliate_orders")
    .update({ payout_status: "paid", paid_at: paidAt })
    .eq("shop_id", ctx.shopId)
    .eq("affiliate_id", affiliateId)
    .eq("payout_status", "unpaid")
    .eq("status", "paid")
    .lt("created_at", beforeDate.toISOString())
    .select("id");

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({
    success: true,
    paidCount: updated?.length || 0,
  });
}
