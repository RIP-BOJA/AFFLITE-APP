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

function mapOrderStatus(
  order: any
): "unfulfilled" | "pending" | "paid" | "cancelled" | "refunded" {
  if (order?.cancelled_at || order?.financial_status === "voided") {
    return "cancelled";
  }
  if (order?.financial_status === "refunded") {
    return "refunded";
  }

  const fulfillments = Array.isArray(order?.fulfillments)
    ? order.fulfillments
    : [];
  const isDelivered = fulfillments.some(
    (f: any) =>
      String(f?.shipment_status || "").toLowerCase() === "delivered" &&
      f?.status !== "cancelled"
  );
  if (isDelivered) return "paid";

  if (
    order?.fulfillment_status === "fulfilled" ||
    order?.fulfillment_status === "partial" ||
    fulfillments.some((f: any) => f?.status !== "cancelled")
  ) {
    return "pending";
  }

  return "unfulfilled";
}

export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.text();
    const hmac = req.headers.get("x-shopify-hmac-sha256");

    if (!verifyShopifyHmac(rawBody, hmac)) {
      return NextResponse.json(
        { error: "Invalid HMAC signature" },
        { status: 401 }
      );
    }

    const order = JSON.parse(rawBody);
    const discountCodes: string[] = (order?.discount_codes || [])
      .map((d: any) => String(d?.code || "").trim().toUpperCase())
      .filter(Boolean);

    if (discountCodes.length === 0) {
      return NextResponse.json({ ignored: true, reason: "No discount code" });
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!supabaseUrl || !serviceRoleKey) {
      return NextResponse.json(
        { error: "Missing Supabase server configuration" },
        { status: 500 }
      );
    }

    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey);

    const { data: affiliate, error: affError } = await supabaseAdmin
      .from("affiliates")
      .select("id, commission_rate")
      .in("discount_code", discountCodes)
      .limit(1)
      .maybeSingle();

    if (affError) {
      return NextResponse.json({ error: affError.message }, { status: 500 });
    }

    if (!affiliate) {
      return NextResponse.json({
        ignored: true,
        reason: "No matching affiliate",
      });
    }

    const status = mapOrderStatus(order);
    const totalPrice = parseFloat(
      String(order?.subtotal_price ?? order?.total_price ?? "0")
    );
    const safeTotal = Number.isFinite(totalPrice) ? totalPrice : 0;
    const commissionRate = Number(affiliate.commission_rate ?? 0);

    // العمولة لا تُحتسب إلا عند التسليم الفعلي (paid)
    const commissionAmount =
      status === "paid"
        ? Number(((safeTotal * commissionRate) / 100).toFixed(2))
        : 0;

    const items = (order?.line_items || []).map((item: any) => ({
      title: item?.title || "منتج",
      quantity: Number(item?.quantity || 1),
      price: String(item?.price ?? "0"),
    }));

    const { error } = await supabaseAdmin.from("affiliate_orders").upsert(
      {
        shopify_order_id: String(order?.id),
        order_number: String(order?.name || order?.order_number || order?.id),
        affiliate_id: affiliate.id,
        items,
        total_price: safeTotal,
        commission_amount: commissionAmount,
        status,
        created_at: order?.created_at || new Date().toISOString(),
      },
      { onConflict: "shopify_order_id" }
    );

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true, status, commissionAmount });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Webhook error" },
      { status: 500 }
    );
  }
}