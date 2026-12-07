import { NextResponse } from "next/server";
import { getAuthenticatedAdminShop } from "@/lib/adminShop";

export async function GET() {
  const ctx = await getAuthenticatedAdminShop();
  if (!ctx || !ctx.shopId) {
    return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
  }

  const { data, error } = await ctx.supabaseAdmin
    .from("affiliate_usage_payouts")
    .select("*")
    .eq("shop_id", ctx.shopId)
    .order("paid_at", { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ payouts: data || [] });
}
