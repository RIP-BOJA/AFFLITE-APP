import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getAdminSupabase } from "@/lib/adminShop";
import {
  computeOrderCommission,
  extractOrderCodes,
  mapShopifyOrderStatus,
  type ShopifyOrderLike,
} from "@/lib/shopifyOrders";

type ResolvedShop = {
  id: string;
  shop_domain: string | null;
  webhook_secret: string | null;
  shopify_api_secret?: string | null;
  is_active: boolean;
};

type WebhookEventStatus =
  | "received"
  | "processed"
  | "ignored"
  | "failed"
  | "invalid_hmac"
  | "unauthorized";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function verifyShopifyHmac(
  rawBody: string,
  hmacHeader: string | null,
  secret: string | null
): boolean {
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

/** البحث عن المتجر بواسطة توكن الويب هوك أو معرّف المتجر أو نطاقه. */
async function resolveShopByMerchantId(
  supabaseAdmin: SupabaseClient,
  merchantId: string
): Promise<ResolvedShop | null> {
  const raw = decodeURIComponent(String(merchantId || "")).trim();
  if (!raw) return null;

  const columns = "id, shop_domain, webhook_secret, shopify_api_secret, is_active";

  const byToken = await supabaseAdmin
    .from("shops")
    .select(columns)
    .eq("webhook_token", raw)
    .maybeSingle();
  if (byToken.data) return byToken.data as ResolvedShop;

  if (UUID_RE.test(raw)) {
    const byId = await supabaseAdmin
      .from("shops")
      .select(columns)
      .eq("id", raw)
      .maybeSingle();
    if (byId.data) return byId.data as ResolvedShop;
  }

  const byDomain = await supabaseAdmin
    .from("shops")
    .select(columns)
    .ilike("shop_domain", raw)
    .maybeSingle();

  return (byDomain.data as ResolvedShop | null) ?? null;
}

async function resolveShopByDomain(
  supabaseAdmin: SupabaseClient,
  shopDomain: string
): Promise<ResolvedShop | null> {
  const normalized = String(shopDomain || "").trim().toLowerCase();
  if (!normalized) return null;

  const { data } = await supabaseAdmin
    .from("shops")
    .select("id, shop_domain, webhook_secret, shopify_api_secret, is_active")
    .ilike("shop_domain", normalized)
    .maybeSingle();

  return (data as ResolvedShop | null) ?? null;
}

async function logWebhookEvent(
  supabaseAdmin: SupabaseClient,
  shopId: string,
  data: {
    topic: string;
    webhookId: string | null;
    status: WebhookEventStatus;
    httpStatus: number;
    message?: string | null;
    payloadSummary?: Record<string, unknown> | null;
  }
): Promise<void> {
  try {
    await supabaseAdmin.from("shopify_webhook_events").insert({
      shop_id: shopId,
      topic: data.topic.slice(0, 200),
      webhook_id: data.webhookId ? data.webhookId.slice(0, 200) : null,
      status: data.status,
      http_status: data.httpStatus,
      message: data.message ? data.message.slice(0, 1000) : null,
      payload_summary: data.payloadSummary ?? null,
    });
  } catch {
    // تسجيل الحدث لا يجب أن يمنع معالجة الويب هوك.
  }
}

async function touchWebhookTimestamp(
  supabaseAdmin: SupabaseClient,
  shopId: string
): Promise<void> {
  try {
    await supabaseAdmin
      .from("shops")
      .update({ last_webhook_at: new Date().toISOString() })
      .eq("id", shopId);
  } catch {
    // تجاهل أخطاء تحديث وقت آخر ويب هوك.
  }
}

async function handleShopifyOrderWebhookInternal(
  req: NextRequest,
  merchantId?: string
) {
  const supabaseAdmin = getAdminSupabase();
  const topic = (req.headers.get("x-shopify-topic") || "orders/unknown").trim();
  const webhookId =
    req.headers.get("x-shopify-webhook-id") ||
    req.headers.get("x-shopify-event-id") ||
    null;
  const shopDomainHeader = (
    req.headers.get("x-shopify-shop-domain") || ""
  )
    .trim()
    .toLowerCase();

  try {
    let shop: ResolvedShop | null = null;

    if (merchantId) {
      shop = await resolveShopByMerchantId(supabaseAdmin, merchantId);
    } else if (shopDomainHeader) {
      shop = await resolveShopByDomain(supabaseAdmin, shopDomainHeader);
    }

    if (!shop) {
      return NextResponse.json(
        { error: "Shop not registered. Use the tenant webhook URL." },
        { status: 404 }
      );
    }

    await touchWebhookTimestamp(supabaseAdmin, shop.id);

    const rawBody = await req.text();

    if (!shop.is_active) {
      await logWebhookEvent(supabaseAdmin, shop.id, {
        topic,
        webhookId,
        status: "unauthorized",
        httpStatus: 403,
        message: "المتجر غير مفعّل في النظام",
      });
      return NextResponse.json(
        { error: "Shop is inactive" },
        { status: 403 }
      );
    }

    // منع استخدام رابط ويب هوك متجر لإرسال أحداث متجر آخر.
    if (
      merchantId &&
      shopDomainHeader &&
      shop.shop_domain &&
      shopDomainHeader !== shop.shop_domain.trim().toLowerCase()
    ) {
      await logWebhookEvent(supabaseAdmin, shop.id, {
        topic,
        webhookId,
        status: "failed",
        httpStatus: 403,
        message: `نطاق المرسل (${shopDomainHeader}) لا يطابق نطاق المتجر`,
      });
      return NextResponse.json(
        { error: "Shop domain does not match this tenant" },
        { status: 403 }
      );
    }

    const secretToUse =
      shop.webhook_secret ||
      shop.shopify_api_secret ||
      process.env.SHOPIFY_API_SECRET ||
      null;
    const hmac = req.headers.get("x-shopify-hmac-sha256");

    if (!verifyShopifyHmac(rawBody, hmac, secretToUse)) {
      await logWebhookEvent(supabaseAdmin, shop.id, {
        topic,
        webhookId,
        status: "invalid_hmac",
        httpStatus: 401,
        message: "توقيع HMAC غير صحيح. راجع Webhook Secret الخاص بالمتجر.",
      });
      return NextResponse.json(
        { error: "Invalid HMAC signature" },
        { status: 401 }
      );
    }

    let order: ShopifyOrderLike;
    try {
      order = JSON.parse(rawBody) as ShopifyOrderLike;
    } catch {
      await logWebhookEvent(supabaseAdmin, shop.id, {
        topic,
        webhookId,
        status: "failed",
        httpStatus: 400,
        message: "محتوى الويب هوك ليس JSON صالحاً",
      });
      return NextResponse.json(
        { error: "Invalid JSON payload" },
        { status: 400 }
      );
    }

    const discountCodes = extractOrderCodes(order);
    const payloadSummary: Record<string, unknown> = {
      order_id: order?.id ? String(order.id) : null,
      order_name: order?.name || order?.order_number || null,
      discount_codes: discountCodes,
      financial_status: order?.financial_status ?? null,
      fulfillment_status: order?.fulfillment_status ?? null,
    };

    if (discountCodes.length === 0) {
      await logWebhookEvent(supabaseAdmin, shop.id, {
        topic,
        webhookId,
        status: "ignored",
        httpStatus: 200,
        message: "الطلب لا يحتوي على كود خصم",
        payloadSummary,
      });
      return NextResponse.json({ ignored: true, reason: "No discount code" });
    }

    const { data: affiliates, error: affError } = await supabaseAdmin
      .from("affiliates")
      .select("id, commission_rate, discount_code")
      .eq("shop_id", shop.id);

    if (affError) {
      await logWebhookEvent(supabaseAdmin, shop.id, {
        topic,
        webhookId,
        status: "failed",
        httpStatus: 500,
        message: affError.message,
        payloadSummary,
      });
      return NextResponse.json({ error: affError.message }, { status: 500 });
    }

    const codeSet = new Set(discountCodes.map((c) => c.toUpperCase()));
    const affiliate = (affiliates || []).find(
      (a) =>
        a.discount_code &&
        codeSet.has(String(a.discount_code).trim().toUpperCase())
    );

    if (!affiliate) {
      await logWebhookEvent(supabaseAdmin, shop.id, {
        topic,
        webhookId,
        status: "ignored",
        httpStatus: 200,
        message: "لا يوجد مسوّق مطابق لكود الخصم داخل هذا المتجر",
        payloadSummary,
      });
      return NextResponse.json({
        ignored: true,
        reason: "No matching affiliate",
      });
    }

    const status = mapShopifyOrderStatus(order);
    const totalPrice = parseFloat(
      String(order?.subtotal_price ?? order?.total_price ?? "0")
    );
    const safeTotal = Number.isFinite(totalPrice) ? totalPrice : 0;
    const commissionRate = Number(affiliate.commission_rate ?? 0);

    const items = (order?.line_items || []).map((item) => ({
      title: item?.title || "منتج",
      quantity: Number(item?.quantity || 1),
      price: String(item?.price ?? "0"),
    }));

    // لا نلمس الطلبات التي تم صرف عمولتها بالفعل (حفاظاً على السجل المالي).
    const { data: existingOrder } = await supabaseAdmin
      .from("affiliate_orders")
      .select("payout_status")
      .eq("shop_id", shop.id)
      .eq("shopify_order_id", String(order?.id))
      .maybeSingle();

    if (existingOrder?.payout_status === "paid") {
      await logWebhookEvent(supabaseAdmin, shop.id, {
        topic,
        webhookId,
        status: "ignored",
        httpStatus: 200,
        message: "الطلب تم صرف عمولته بالفعل ولن تتغير حالته",
        payloadSummary,
      });
      return NextResponse.json({
        skipped: true,
        reason: "Order commission already paid out",
      });
    }

    const { error } = await supabaseAdmin.from("affiliate_orders").upsert(
      {
        shop_id: shop.id,
        shopify_order_id: String(order?.id),
        order_number: String(order?.name || order?.order_number || order?.id),
        affiliate_id: affiliate.id,
        items,
        total_price: safeTotal,
        commission_amount: computeOrderCommission(
          safeTotal,
          commissionRate,
          status
        ),
        status,
        created_at: order?.created_at || new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      { onConflict: "shop_id,shopify_order_id" }
    );

    if (error) {
      await logWebhookEvent(supabaseAdmin, shop.id, {
        topic,
        webhookId,
        status: "failed",
        httpStatus: 500,
        message: error.message,
        payloadSummary,
      });
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    await logWebhookEvent(supabaseAdmin, shop.id, {
      topic,
      webhookId,
      status: "processed",
      httpStatus: 200,
      message: `تم تحديث الطلب (${status})`,
      payloadSummary,
    });

    return NextResponse.json({
      success: true,
      status,
      commission_amount: computeOrderCommission(
        safeTotal,
        commissionRate,
        status
      ),
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Webhook error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

/** الويب هوك العام (يحدد المتجر من هيدر x-shopify-shop-domain). */
export async function handleShopifyOrderWebhook(req: NextRequest) {
  return handleShopifyOrderWebhookInternal(req);
}

/** الويب هوك المخصص لكل متجر: /api/webhooks/shopify/[merchantId]. */
export async function handleShopifyOrderWebhookForMerchant(
  req: NextRequest,
  merchantId: string
) {
  return handleShopifyOrderWebhookInternal(req, merchantId);
}
