import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { createClient } from "@supabase/supabase-js";

function verifyShopifyHmac(rawBody: string, hmacHeader: string | null): boolean {
  const secret = process.env.SHOPIFY_WEBHOOK_SECRET;
  if (!hmacHeader || !secret) return false;
  const generated = crypto
    .createHmac("sha256", secret)
    .update(rawBody, "utf8")
    .digest("base64");
  const genBuf = Buffer.from(generated);
  const hdrBuf = Buffer.from(hmacHeader);
  if (genBuf.length !== hdrBuf.length) return false;
  return crypto.timingSafeEqual(genBuf, hdrBuf);
}

export async function POST(req: NextRequest) {
  const rawBody = await req.text();
  const hmac = req.headers.get("x-shopify-hmac-sha256");

  if (!verifyShopifyHmac(rawBody, hmac)) {
    return NextResponse.json({ error: "Invalid HMAC signature" }, { status: 401 });
  }

  const order = JSON.parse(rawBody);
  const discountCodes: string[] = (order.discount_codes || []).map((d: any) =>
    String(d.code).trim().toUpperCase()
  );

  if (discountCodes.length === 0) {
    return NextResponse.json({ ignored: true, reason: "No discount code" });
  }

  const supabaseAdmin = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );

  const { data: affiliate } = await supabaseAdmin
    .from("affiliates")
    .select("id, commission_rate")
    .in("discount_code", discountCodes)
    .limit(1)
    .single();

  if (!affiliate) {
    return NextResponse.json({ ignored: true, reason: "No matching affiliate" });
  }

  // التحقق من تسليم بوستا للأوردر فعلياً في شوبيفاي
  const isDelivered =
    Array.isArray(order.fulfillments) &&
    order.fulfillments.some(
      (f: any) =>
        String(f.shipment_status || "").toLowerCase() === "delivered" &&
        f.status !== "cancelled"
    );

  let status: "pending" | "paid" | "cancelled" | "refunded" = "pending";
  if (order.cancelled_at || order.financial_status === "voided") {
    status = "cancelled";
  } else if (order.financial_status === "refunded") {
    status = "refunded";
  } else if (isDelivered) {
    status = "paid";
  }

  const totalPrice = parseFloat(order.subtotal_price || order.total_price || "0");
  const commissionAmount =
    status === "cancelled" || status === "refunded"
      ? 0
      : Number(((totalPrice * Number(affiliate.commission_rate)) / 100).toFixed(2));

  const items = (order.line_items || []).map((item: any) => ({
    title: item.title,
    quantity: item.quantity,
    price: item.price,
  }));

  const { error } = await supabaseAdmin.from("affiliate_orders").upsert(
    {
      shopify_order_id: String(order.id),
      order_number: String(order.name || order.order_number),
      affiliate_id: affiliate.id,
      items,
      total_price: totalPrice,
      commission_amount: commissionAmount,
      status,
      created_at: order.created_at,
    },
    { onConflict: "shopify_order_id" }
  );

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ success: true });
}
