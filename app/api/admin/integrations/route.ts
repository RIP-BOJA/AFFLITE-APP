import crypto from "crypto";
import { NextResponse } from "next/server";
import { getAuthenticatedAdminShop } from "@/lib/adminShop";

const SECRET_MASK = "••••••••";

function maskSecret(value: string | null | undefined): string {
  return value ? SECRET_MASK : "";
}

function resolveBaseUrl(request: Request): string {
  const configured = (
    process.env.SHOPIFY_APP_URL ||
    process.env.NEXT_PUBLIC_APP_URL ||
    ""
  )
    .trim()
    .replace(/\/$/, "");

  const usable =
    /^https?:\/\//i.test(configured) &&
    !/YOUR_|placeholder|example\.com/i.test(configured);

  if (usable) return configured;
  return new URL(request.url).origin;
}

function buildWebhookUrl(baseUrl: string, token: string | null, shopId: string) {
  return `${baseUrl}/api/webhooks/shopify/${encodeURIComponent(
    token || shopId
  )}`;
}

export async function GET(request: Request) {
  const ctx = await getAuthenticatedAdminShop();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!ctx.shopId) {
    return NextResponse.json({ shop: null, webhook_events: [] });
  }

  const { data: shop, error } = await ctx.supabaseAdmin
    .from("shops")
    .select(
      "id, owner_id, shop_domain, shop_name, store_url, access_token, webhook_secret, shopify_api_key, shopify_api_secret, webhook_token, integration_status, last_connection_at, last_connection_error, last_sync_at, last_webhook_at, bosta_api_key, bosta_api_key_legacy, bosta_api_key_current, legacy_product_keywords, default_commission_rate, is_active, created_at"
    )
    .eq("id", ctx.shopId)
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  if (!shop) {
    return NextResponse.json({ shop: null, webhook_events: [] });
  }

  // توليد توكن ويب هوك للمتاجر القديمة التي لم تحصل عليه بعد.
  let webhookToken = shop.webhook_token as string | null;
  if (!webhookToken) {
    webhookToken = crypto.randomBytes(18).toString("hex");
    await ctx.supabaseAdmin
      .from("shops")
      .update({ webhook_token: webhookToken })
      .eq("id", shop.id);
  }

  const { data: events } = await ctx.supabaseAdmin
    .from("shopify_webhook_events")
    .select(
      "id, topic, webhook_id, status, http_status, message, payload_summary, created_at"
    )
    .eq("shop_id", shop.id)
    .order("created_at", { ascending: false })
    .limit(25);

  const baseUrl = resolveBaseUrl(request);

  // لا نرجع المفاتيح السرية كنص صريح للواجهة.
  return NextResponse.json({
    shop: {
      ...shop,
      webhook_token: webhookToken,
      webhook_url: buildWebhookUrl(baseUrl, webhookToken, shop.id),
      webhook_secret_set: Boolean(shop.webhook_secret),
      access_token: maskSecret(shop.access_token),
      webhook_secret: maskSecret(shop.webhook_secret),
      shopify_api_key: maskSecret(shop.shopify_api_key),
      shopify_api_secret: maskSecret(shop.shopify_api_secret),
      bosta_api_key: maskSecret(shop.bosta_api_key),
      bosta_api_key_legacy: maskSecret(shop.bosta_api_key_legacy),
      bosta_api_key_current: maskSecret(shop.bosta_api_key_current),
    },
    webhook_events: events || [],
  });
}

export async function POST(request: Request) {
  const ctx = await getAuthenticatedAdminShop();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json();
  const {
    id,
    shop_domain,
    shop_name,
    store_url,
    access_token,
    webhook_secret,
    shopify_api_key,
    shopify_api_secret,
    bosta_api_key,
    bosta_api_key_legacy,
    bosta_api_key_current,
    legacy_product_keywords,
    default_commission_rate,
  } = body;

  if (!shop_domain || !String(shop_domain).trim()) {
    return NextResponse.json(
      { error: "نطاق المتجر (Shop Domain) مطلوب" },
      { status: 400 }
    );
  }

  const normalizedDomain = String(shop_domain)
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "");

  if (!normalizedDomain) {
    return NextResponse.json(
      { error: "صيغة نطاق المتجر غير صحيحة" },
      { status: 400 }
    );
  }

  const supabaseAdmin = ctx.supabaseAdmin;

  // منع الاستيلاء على نطاق متجر يملكه مستخدم آخر.
  const { data: existingByDomain } = await supabaseAdmin
    .from("shops")
    .select("id, owner_id")
    .ilike("shop_domain", normalizedDomain)
    .maybeSingle();

  if (existingByDomain && existingByDomain.owner_id !== ctx.user.id) {
    return NextResponse.json(
      { error: "هذا النطاق مرتبط بحساب آخر بالفعل" },
      { status: 409 }
    );
  }

  const targetId = id || existingByDomain?.id || ctx.shopId || null;

  if (targetId) {
    const { data: owned } = await supabaseAdmin
      .from("shops")
      .select("id")
      .eq("id", targetId)
      .eq("owner_id", ctx.user.id)
      .maybeSingle();

    if (!owned) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }
  }

  const secretValue = (value: unknown): string | null | undefined => {
    if (value === undefined) return undefined;
    const raw = String(value).trim();
    if (raw === SECRET_MASK) return undefined;
    return raw || null;
  };

  const cleanStoreUrl = (() => {
    const raw = String(store_url || "").trim();
    if (!raw) return null;
    const withProtocol = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    try {
      return new URL(withProtocol).toString().replace(/\/$/, "");
    } catch {
      return null;
    }
  })();

  const payload: Record<string, unknown> = {
    owner_id: ctx.user.id,
    shop_domain: normalizedDomain,
    shop_name: shop_name ? String(shop_name).trim() : normalizedDomain,
    store_url: cleanStoreUrl,
    default_commission_rate:
      default_commission_rate !== undefined && default_commission_rate !== ""
        ? Number(default_commission_rate)
        : 10,
    updated_at: new Date().toISOString(),
  };

  const accessToken = secretValue(access_token);
  const webhookSecret = secretValue(webhook_secret);
  const shopifyApiKey = secretValue(shopify_api_key);
  const shopifyApiSecret = secretValue(shopify_api_secret);
  const bostaApiKey = secretValue(bosta_api_key);
  const bostaLegacy = secretValue(bosta_api_key_legacy);
  const bostaCurrent = secretValue(bosta_api_key_current);

  if (Array.isArray(legacy_product_keywords)) {
    payload.legacy_product_keywords = legacy_product_keywords
      .map((k: unknown) => String(k || "").trim())
      .filter(Boolean);
  } else if (typeof legacy_product_keywords === "string") {
    payload.legacy_product_keywords = legacy_product_keywords
      .split(",")
      .map((k) => k.trim())
      .filter(Boolean);
  }

  if (accessToken !== undefined) payload.access_token = accessToken;
  if (webhookSecret !== undefined) payload.webhook_secret = webhookSecret;
  if (shopifyApiKey !== undefined) payload.shopify_api_key = shopifyApiKey;
  if (shopifyApiSecret !== undefined)
    payload.shopify_api_secret = shopifyApiSecret;
  if (bostaApiKey !== undefined) payload.bosta_api_key = bostaApiKey;
  if (bostaLegacy !== undefined) payload.bosta_api_key_legacy = bostaLegacy;
  if (bostaCurrent !== undefined) payload.bosta_api_key_current = bostaCurrent;

  if (!targetId) {
    // عند إنشاء متجر جديد نبدأ بحالة "في انتظار الربط" حتى ينجح اختبار الاتصال.
    payload.integration_status = "pending";
    payload.webhook_token = crypto.randomBytes(18).toString("hex");
  } else if (accessToken !== undefined) {
    // تغيير التوكن يتطلب إعادة اختبار الاتصال.
    payload.integration_status = "pending";
    payload.last_connection_error = null;
  }

  const query = targetId
    ? supabaseAdmin
        .from("shops")
        .update(payload)
        .eq("id", targetId)
        .eq("owner_id", ctx.user.id)
        .select()
        .single()
    : supabaseAdmin.from("shops").insert(payload).select().single();

  const { data: savedShop, error } = await query;

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  // ربط بروفايل الأدمن بالمتجر إن لم يكن مربوطاً
  if (savedShop?.id) {
    await supabaseAdmin
      .from("affiliates")
      .update({ shop_id: savedShop.id })
      .eq("id", ctx.user.id)
      .is("shop_id", null);
  }

  const baseUrl = resolveBaseUrl(request);

  return NextResponse.json({
    shop: {
      ...savedShop,
      webhook_url: buildWebhookUrl(
        baseUrl,
        savedShop.webhook_token as string | null,
        savedShop.id
      ),
      webhook_secret_set: Boolean(savedShop.webhook_secret),
      access_token: maskSecret(savedShop.access_token),
      webhook_secret: maskSecret(savedShop.webhook_secret),
      shopify_api_key: maskSecret(savedShop.shopify_api_key),
      shopify_api_secret: maskSecret(savedShop.shopify_api_secret),
      bosta_api_key: maskSecret(savedShop.bosta_api_key),
      bosta_api_key_legacy: maskSecret(savedShop.bosta_api_key_legacy),
      bosta_api_key_current: maskSecret(savedShop.bosta_api_key_current),
    },
  });
}
