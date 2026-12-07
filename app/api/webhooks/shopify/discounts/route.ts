import { NextResponse } from "next/server";
import crypto from "crypto";
import { createClient } from "@supabase/supabase-js";

function getSupabaseAdmin() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } }
  );
}

function verifyShopifyWebhook(
  rawBody: string,
  hmacHeader: string | null,
  secret: string | null
) {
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

export async function POST(req: Request) {
  try {
    const rawBody = await req.text();
    const hmacHeader = req.headers.get("x-shopify-hmac-sha256");
    const shopDomainHeader = (req.headers.get("x-shopify-shop-domain") || "")
      .trim()
      .toLowerCase();

    if (!shopDomainHeader) {
      return NextResponse.json(
        { error: "Missing x-shopify-shop-domain header" },
        { status: 400 }
      );
    }

    const supabaseAdmin = getSupabaseAdmin();

    const { data: shop } = await supabaseAdmin
      .from("shops")
      .select(
        "id, shop_domain, store_url, webhook_secret, shopify_api_secret, default_commission_rate, is_active"
      )
      .eq("shop_domain", shopDomainHeader)
      .maybeSingle();

    if (!shop || !shop.is_active) {
      return NextResponse.json(
        { error: "Shop not registered or inactive" },
        { status: 404 }
      );
    }

    const secretToUse =
      shop.webhook_secret ||
      shop.shopify_api_secret ||
      process.env.SHOPIFY_API_SECRET ||
      null;

    if (!verifyShopifyWebhook(rawBody, hmacHeader, secretToUse)) {
      return NextResponse.json(
        { error: "Invalid webhook signature" },
        { status: 401 }
      );
    }

    const data = JSON.parse(rawBody);
    const rawCode = (data.title || "").trim();

    if (!rawCode) {
      return NextResponse.json(
        { message: "No discount code title found" },
        { status: 200 }
      );
    }

    const discountCode = rawCode.toUpperCase();
    const storeBase = shop.store_url || `https://${shop.shop_domain}`;
    const affiliateLink = `${String(storeBase).replace(
      /\/$/,
      ""
    )}/discount/${discountCode}`;

    const { data: existing } = await supabaseAdmin
      .from("affiliates")
      .select("id")
      .eq("shop_id", shop.id)
      .ilike("discount_code", discountCode)
      .maybeSingle();

    if (existing) {
      return NextResponse.json(
        { message: "Affiliate already exists" },
        { status: 200 }
      );
    }

    const emailSlug =
      discountCode.toLowerCase().replace(/[^a-z0-9]/g, "") || `aff${Date.now()}`;
    const tempEmail = `${emailSlug}-${shop.id.slice(0, 6)}@pending.affiliate-app.local`;
    const tempPassword = `Aff#${Math.random().toString(36).slice(2, 10)}1`;

    const { data: authUser, error: authError } =
      await supabaseAdmin.auth.admin.createUser({
        email: tempEmail,
        password: tempPassword,
        email_confirm: true,
      });

    if (authError || !authUser.user) {
      return NextResponse.json(
        { error: authError?.message || "Failed to create auth user" },
        { status: 500 }
      );
    }

    const { error: dbError } = await supabaseAdmin.from("affiliates").insert({
      id: authUser.user.id,
      shop_id: shop.id,
      name: discountCode,
      email: tempEmail,
      role: "affiliate",
      discount_code: discountCode,
      commission_rate: Number(shop.default_commission_rate ?? 10),
      affiliate_link: affiliateLink,
      plain_password: tempPassword,
    });

    if (dbError) {
      await supabaseAdmin.auth.admin.deleteUser(authUser.user.id);
      return NextResponse.json({ error: dbError.message }, { status: 500 });
    }

    return NextResponse.json(
      { success: true, discountCode, tempEmail, affiliateLink },
      { status: 200 }
    );
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}