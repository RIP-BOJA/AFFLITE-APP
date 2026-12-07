import { NextResponse } from "next/server";
import { getAuthenticatedAdminShop } from "@/lib/adminShop";

function generatePassword(length = 10) {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!@#";
  let pass = "";
  for (let i = 0; i < length; i++) {
    pass += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return pass;
}

export async function POST() {
  const ctx = await getAuthenticatedAdminShop();
  if (!ctx || !ctx.shopId) {
    return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
  }

  const { data: missingAffs, error } = await ctx.supabaseAdmin
    .from("affiliates")
    .select("id, email, discount_code, plain_password")
    .eq("shop_id", ctx.shopId)
    .eq("role", "affiliate")
    .or("plain_password.is.null,plain_password.eq.");

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  let updatedCount = 0;
  for (const aff of missingAffs || []) {
    const newPass = generatePassword(10);

    const { error: authErr } = await ctx.supabaseAdmin.auth.admin.updateUserById(
      aff.id,
      { password: newPass }
    );

    if (!authErr) {
      const { error: dbErr } = await ctx.supabaseAdmin
        .from("affiliates")
        .update({ plain_password: newPass })
        .eq("id", aff.id)
        .eq("shop_id", ctx.shopId);

      if (!dbErr) updatedCount++;
    }
  }

  return NextResponse.json({ success: true, updatedCount });
}