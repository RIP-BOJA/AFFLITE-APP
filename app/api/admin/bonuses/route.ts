import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedAdminShop } from "@/lib/adminShop";

export async function GET() {
  const ctx = await getAuthenticatedAdminShop();
  if (!ctx || !ctx.shopId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  const { data, error } = await ctx.supabaseAdmin
    .from("affiliate_bonuses")
    .select("*")
    .eq("shop_id", ctx.shopId)
    .order("created_at", { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ bonuses: data || [] });
}

export async function POST(req: NextRequest) {
  const ctx = await getAuthenticatedAdminShop();
  if (!ctx || !ctx.shopId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  const { affiliate_id, amount, reason } = await req.json();
  if (!affiliate_id || !amount || Number(amount) <= 0) {
    return NextResponse.json(
      { error: "بيانات البونص غير مكتملة" },
      { status: 400 }
    );
  }

  const { data: affiliate } = await ctx.supabaseAdmin
    .from("affiliates")
    .select("id")
    .eq("id", affiliate_id)
    .eq("shop_id", ctx.shopId)
    .maybeSingle();

  if (!affiliate) {
    return NextResponse.json(
      { error: "المسوّق غير موجود في متجرك" },
      { status: 404 }
    );
  }

  const { data, error } = await ctx.supabaseAdmin
    .from("affiliate_bonuses")
    .insert({
      shop_id: ctx.shopId,
      affiliate_id,
      amount: Number(amount),
      reason: reason?.trim() || "بونص تحفيزي",
      status: "unpaid",
    })
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ bonus: data });
}

export async function PATCH(req: NextRequest) {
  const ctx = await getAuthenticatedAdminShop();
  if (!ctx || !ctx.shopId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  const { id } = await req.json();
  if (!id) {
    return NextResponse.json({ error: "Missing bonus id" }, { status: 400 });
  }

  const { error } = await ctx.supabaseAdmin
    .from("affiliate_bonuses")
    .update({ status: "paid", paid_at: new Date().toISOString() })
    .eq("id", id)
    .eq("shop_id", ctx.shopId);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ success: true });
}

export async function DELETE(req: NextRequest) {
  const ctx = await getAuthenticatedAdminShop();
  if (!ctx || !ctx.shopId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  const { id } = await req.json();
  if (!id) {
    return NextResponse.json({ error: "Missing bonus id" }, { status: 400 });
  }

  const { error } = await ctx.supabaseAdmin
    .from("affiliate_bonuses")
    .delete()
    .eq("id", id)
    .eq("shop_id", ctx.shopId);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ success: true });
}