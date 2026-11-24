import { NextRequest, NextResponse } from "next/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data: profile } = await supabase
    .from("affiliates")
    .select("role")
    .eq("id", user.id)
    .single();

  if (profile?.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { affiliateId, year, month, type, amount } = await req.json();

  if (!affiliateId) {
    return NextResponse.json({ error: "affiliateId is required" }, { status: 400 });
  }

  const paidAt = new Date().toISOString();

  // دعم صرف مكافأة كل 10 استخدامات عند إرسال type === "usage_reward"
  if (type === "usage_reward") {
    const numericAmount = Number(amount || 0);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      return NextResponse.json(
        { error: "Invalid usage reward amount" },
        { status: 400 }
      );
    }

    const supabaseAdmin = createAdminClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );

    const { error: rewardErr } = await supabaseAdmin
      .from("affiliate_usage_payouts")
      .insert({
        affiliate_id: affiliateId,
        year,
        month,
        amount: numericAmount,
        paid_at: paidAt,
      });

    if (rewardErr) {
      return NextResponse.json({ error: rewardErr.message }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  }

  const endDate = new Date(Date.UTC(year, month, 1)).toISOString();

  const supabaseAdmin = createAdminClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );

  // صرف الأوردرات المُسلّمة فقط (status === "paid") وغير المصروفة (payout_status === "unpaid")
  // حتى نهاية الشهر المحدد، بما فيها الأوردرات المتأخرة من فترات سابقة التي أصبحت مُسلّمة
  const { error } = await supabaseAdmin
    .from("affiliate_orders")
    .update({ payout_status: "paid", paid_at: paidAt })
    .eq("affiliate_id", affiliateId)
    .eq("payout_status", "unpaid")
    .eq("status", "paid")
    .lt("created_at", endDate);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ success: true });
}