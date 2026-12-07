import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedAdminShop } from "@/lib/adminShop";

export async function GET() {
  const ctx = await getAuthenticatedAdminShop();
  if (!ctx || !ctx.shopId) {
    return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
  }

  const { data, error } = await ctx.supabaseAdmin
    .from("affiliate_gifts")
    .select("*")
    .eq("shop_id", ctx.shopId)
    .order("created_at", { ascending: false });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ gifts: data || [] });
}

export async function POST(req: NextRequest) {
  const ctx = await getAuthenticatedAdminShop();
  if (!ctx || !ctx.shopId) {
    return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
  }

  const { affiliate_id, description, quantity, unit_cost } = await req.json();
  if (!affiliate_id || !description) {
    return NextResponse.json({ error: "البيانات ناقصة" }, { status: 400 });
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

  const qty = Math.max(1, Number(quantity) || 1);
  const unitPrice = Math.max(0, Number(unit_cost) || 0);
  const totalCost = qty * unitPrice;

  const { data, error } = await ctx.supabaseAdmin
    .from("affiliate_gifts")
    .insert({
      shop_id: ctx.shopId,
      affiliate_id,
      description: String(description).trim(),
      quantity: qty,
      cost: totalCost,
      status: "pending",
    })
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ gift: data });
}

/**
 * تحديث حالة الهدايا بعد تصدير شيت بوسطة أو شحنها.
 * status: "exported" | "shipped" | "pending" | "cancelled"
 */
export async function PATCH(req: NextRequest) {
  const ctx = await getAuthenticatedAdminShop();
  if (!ctx || !ctx.shopId) {
    return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
  }

  const { ids, status, bosta_account, tracking_number } = await req.json();
  const allowed = ["exported", "shipped", "pending", "cancelled"];

  if (!Array.isArray(ids) || ids.length === 0 || !allowed.includes(status)) {
    return NextResponse.json({ error: "بيانات غير صالحة" }, { status: 400 });
  }

  const patch: Record<string, unknown> = {
    status,
    updated_at: new Date().toISOString(),
  };

  if (bosta_account !== undefined) patch.bosta_account = bosta_account;
  if (tracking_number !== undefined) patch.tracking_number = tracking_number;
  if (status === "exported") patch.exported_at = new Date().toISOString();
  if (status === "shipped") patch.shipped_at = new Date().toISOString();

  let updateQuery = ctx.supabaseAdmin
    .from("affiliate_gifts")
    .update(patch)
    .eq("shop_id", ctx.shopId)
    .in("id", ids);

  // منع إعادة تصدير هدية تم تصديرها/شحنها بالفعل.
  if (status === "exported") {
    updateQuery = updateQuery.or("status.eq.pending,status.is.null");
  }

  const { data, error } = await updateQuery.select("id, status");

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ updated: data?.length || 0, gifts: data || [] });
}

export async function DELETE(req: NextRequest) {
  const ctx = await getAuthenticatedAdminShop();
  if (!ctx || !ctx.shopId) {
    return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
  }

  const { id } = await req.json();
  const { error } = await ctx.supabaseAdmin
    .from("affiliate_gifts")
    .delete()
    .eq("id", id)
    .eq("shop_id", ctx.shopId);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ success: true });
}
