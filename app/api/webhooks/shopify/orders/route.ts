import { NextResponse } from "next/server";
import crypto from "crypto";
import { createClient } from "@supabase/supabase-js";

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

function verifyShopifyWebhook(rawBody: string, hmacHeader: string | null) {
  const secret = process.env.SHOPIFY_WEBHOOK_SECRET;
  if (!secret || !hmacHeader) return false;
  const hash = crypto
    .createHmac("sha256", secret)
    .update(rawBody, "utf8")
    .digest("base64");
  const a = Buffer.from(hash);
  const b = Buffer.from(hmacHeader);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * خريطة حالات الأوردر:
 * - cancelled: ملغي في شوبيفاي
 * - refunded: مرتجع
 * - paid: تم التسليم فعلياً (الحالة الوحيدة التي تستحق العمولة)
 * - pending: الأوردر موجود في شوبيفاي (سواء unfulfilled بانتظار بوسطة أو fulfilled قيد التوصيل)
 */
function mapShopifyOrderStatus(
  order: any
): "pending" | "paid" | "cancelled" | "refunded" {
  if (order?.cancelled_at) return "cancelled";
  if (order?.financial_status === "refunded") return "refunded";
  if (order?.fulfillment_status === "fulfilled") return "paid";
  return "pending";
}

export async function POST(req: Request) {
  try {
    const rawBody = await req.text();
    const hmacHeader = req.headers.get("x-shopify-hmac-sha256");

    if (!verifyShopifyWebhook(rawBody, hmacHeader)) {
      return NextResponse.json(
        { error: "Invalid webhook signature" },
        { status: 401 }
      );
    }

    const order = JSON.parse(rawBody);
    const discountCodes: Array<{ code?: string }> = order?.discount_codes || [];
    const matchedCode = discountCodes
      .map((d) => (d?.code || "").trim().toUpperCase())
      .find(Boolean);

    if (!matchedCode) {
      return NextResponse.json(
        { message: "Order has no discount code" },
        { status: 200 }
      );
    }

    const { data: affiliate, error: affError } = await supabaseAdmin
      .from("affiliates")
      .select("id, commission_rate")
      .ilike("discount_code", matchedCode)
      .maybeSingle();

    if (affError) {
      return NextResponse.json({ error: affError.message }, { status: 500 });
    }

    if (!affiliate) {
      return NextResponse.json(
        { message: "No matching affiliate for code", code: matchedCode },
        { status: 200 }
      );
    }

    const totalPrice = Number(
      order?.total_price ?? order?.current_total_price ?? 0
    );
    const commissionRate = Number(affiliate.commission_rate ?? 0);
    const status = mapShopifyOrderStatus(order);

    // العمولة لا تُحتسب إلا عند التسليم الفعلي (status === "paid")
    const commissionAmount =
      status === "paid"
        ? Number(((totalPrice * commissionRate) / 100).toFixed(2))
        : 0;

    const orderNumber = String(
      order?.order_number ?? order?.name ?? order?.id
    );

    const items = (order?.line_items || []).map((item: any) => ({
      title: item?.title || "منتج",
      quantity: Number(item?.quantity || 1),
      price: String(item?.price ?? "0"),
    }));

    const payload = {
      order_number: orderNumber,
      affiliate_id: affiliate.id,
      items,
      total_price: totalPrice,
      commission_amount: commissionAmount,
      status,
      created_at: order?.created_at || new Date().toISOString(),
    };

    const { error } = await supabaseAdmin
      .from("affiliate_orders")
      .upsert(payload, { onConflict: "order_number" });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json(
      { success: true, orderNumber, code: matchedCode, status, commissionAmount },
      { status: 200 }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Webhook error" },
      { status: 500 }
    );
  }
}