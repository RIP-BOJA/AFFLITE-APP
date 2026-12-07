import { NextResponse } from "next/server";
import { getAuthenticatedShopUser } from "@/lib/adminShop";

export async function GET() {
  const ctx = await getAuthenticatedShopUser();
  if (!ctx) {
    return NextResponse.json({ error: "غير مصرح" }, { status: 401 });
  }

  if (!ctx.shopId) {
    return NextResponse.json({ announcements: [] });
  }

  const { data, error } = await ctx.supabaseAdmin
    .from("announcements")
    .select("*")
    .eq("shop_id", ctx.shopId)
    .eq("is_active", true)
    .order("updated_at", { ascending: false })
    .limit(5);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ announcements: data || [] });
}
