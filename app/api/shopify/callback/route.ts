import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

function verifyCallbackHmac(
  query: URLSearchParams,
  secret: string
): boolean {
  const hmac = query.get("hmac");
  if (!hmac) return false;

  const entries: string[] = [];
  query.forEach((value, key) => {
    if (key !== "hmac" && key !== "signature") {
      entries.push(`${key}=${value}`);
    }
  });

  entries.sort((a, b) => a.localeCompare(b));
  const message = entries.join("&");

  const digest = crypto
    .createHmac("sha256", secret)
    .update(message, "utf8")
    .digest("hex");

  const a = Buffer.from(digest, "utf8");
  const b = Buffer.from(hmac, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function GET(req: NextRequest) {
  try {
    const query = req.nextUrl.searchParams;
    const shopDomain = (query.get("shop") || "").trim().toLowerCase();
    const code = (query.get("code") || "").trim();
    const state = (query.get("state") || "").trim();

    const cookieState = req.cookies.get("shopify_oauth_state")?.value || "";
    const cookieShop = (req.cookies.get("shopify_oauth_shop")?.value || "")
      .trim()
      .toLowerCase();

    const apiKey = (process.env.SHOPIFY_API_KEY || "").trim();
    const apiSecret = (process.env.SHOPIFY_API_SECRET || "").trim();
    const appUrl = (process.env.SHOPIFY_APP_URL || req.nextUrl.origin)
      .trim()
      .replace(/\/$/, "");

    if (!apiKey || !apiSecret) {
      return NextResponse.json(
        { error: "SHOPIFY_API_KEY أو SHOPIFY_API_SECRET غير مضاف" },
        { status: 500 }
      );
    }

    if (!shopDomain || !code || !state) {
      return NextResponse.json(
        { error: "بيانات Callback ناقصة من Shopify" },
        { status: 400 }
      );
    }

    if (!cookieState || state !== cookieState) {
      return NextResponse.json(
        { error: "فشل التحقق من state (CSRF check failed)" },
        { status: 401 }
      );
    }

    if (cookieShop && cookieShop !== shopDomain) {
      return NextResponse.json(
        { error: "عدم تطابق نطاق المتجر مع جلسة الربط" },
        { status: 400 }
      );
    }

    if (!verifyCallbackHmac(query, apiSecret)) {
      return NextResponse.json(
        { error: "توقيع HMAC غير صحيح" },
        { status: 401 }
      );
    }

    // تبادل code مقابل access_token الرسمي
    const tokenRes = await fetch(
      `https://${shopDomain}/admin/oauth/access_token`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          client_id: apiKey,
          client_secret: apiSecret,
          code,
        }),
        cache: "no-store",
      }
    );

    if (!tokenRes.ok) {
      const errText = await tokenRes.text();
      return NextResponse.json(
        { error: `فشل الحصول على Access Token: ${tokenRes.status} - ${errText}` },
        { status: 502 }
      );
    }

    const tokenJson = await tokenRes.json();
    const accessToken = String(tokenJson?.access_token || "").trim();
    const grantedScopes = String(tokenJson?.scope || "").trim();

    if (!accessToken) {
      return NextResponse.json(
        { error: "لم يتم استلام access_token من Shopify" },
        { status: 502 }
      );
    }

    // جلب اسم المتجر من Shopify API (اختياري لتحسين العرض)
    let shopName = shopDomain;
    try {
      const infoRes = await fetch(
        `https://${shopDomain}/admin/api/2024-10/shop.json`,
        {
          headers: { "X-Shopify-Access-Token": accessToken },
          cache: "no-store",
        }
      );
      if (infoRes.ok) {
        const infoJson = await infoRes.json();
        if (infoJson?.shop?.name) {
          shopName = String(infoJson.shop.name);
        }
      }
    } catch {
      // نكتفي بـ shopDomain إذا تعذر جلب الاسم
    }

    // ربط المتجر بالمستخدم المسجل حالياً إن وجد
    const supabaseServer = await createClient();
    const {
      data: { user },
    } = await supabaseServer.auth.getUser();

    const supabaseAdmin = createAdminClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );

    let ownerId: string | null = user?.id ?? null;

    if (!ownerId) {
      const { data: existingShop } = await supabaseAdmin
        .from("shops")
        .select("owner_id")
        .eq("shop_domain", shopDomain)
        .maybeSingle();

      ownerId = existingShop?.owner_id ?? null;
    }

    if (!ownerId) {
      // لو التثبيت بدأ من Shopify مباشرة قبل تسجيل الدخول في السيستم، نوجهه لصفحة الدخول مع حفظ المتجر لاحقاً
      const loginRedirect = new URL(`${appUrl}/login`);
      loginRedirect.searchParams.set("shop", shopDomain);
      loginRedirect.searchParams.set("connected", "1");
      const res = NextResponse.redirect(loginRedirect.toString());
      res.cookies.delete("shopify_oauth_state");
      res.cookies.delete("shopify_oauth_shop");
      return res;
    }

    const { data: existingShop } = await supabaseAdmin
      .from("shops")
      .select("id, owner_id")
      .ilike("shop_domain", shopDomain)
      .maybeSingle();

    if (
      existingShop?.owner_id &&
      user?.id &&
      existingShop.owner_id !== user.id
    ) {
      return NextResponse.json(
        {
          error:
            "هذا النطاق مرتبط بحساب آخر بالفعل. سجّل الدخول بالحساب المالك أو استخدم نطاقاً مختلفاً.",
        },
        { status: 409 }
      );
    }

    let shopId: string | null = existingShop?.id ?? null;

    if (shopId) {
      const { error: updateErr } = await supabaseAdmin
        .from("shops")
        .update({
          owner_id: ownerId,
          shop_domain: shopDomain,
          shop_name: shopName,
          access_token: accessToken,
          webhook_secret: apiSecret,
          shopify_api_key: apiKey,
          shopify_api_secret: apiSecret,
          integration_status: "connected",
          last_connection_at: new Date().toISOString(),
          last_connection_error: null,
          is_active: true,
          updated_at: new Date().toISOString(),
        })
        .eq("id", shopId);

      if (updateErr) {
        return NextResponse.json({ error: updateErr.message }, { status: 500 });
      }
    } else {
      const { data: insertedShop, error: insertErr } = await supabaseAdmin
        .from("shops")
        .insert({
          owner_id: ownerId,
          shop_domain: shopDomain,
          shop_name: shopName,
          access_token: accessToken,
          webhook_secret: apiSecret,
          shopify_api_key: apiKey,
          shopify_api_secret: apiSecret,
          integration_status: "connected",
          last_connection_at: new Date().toISOString(),
          is_active: true,
          updated_at: new Date().toISOString(),
        })
        .select("id")
        .single();

      if (insertErr) {
        return NextResponse.json({ error: insertErr.message }, { status: 500 });
      }
      shopId = insertedShop?.id ?? null;
    }

    // ربط بروفايل الأدمن/المستخدم بالـ shop_id إن كان موجوداً
    if (shopId) {
      await supabaseAdmin
        .from("affiliates")
        .update({ shop_id: shopId })
        .eq("id", ownerId);
    }

    const redirectUrl = new URL(`${appUrl}/admin`);
    redirectUrl.searchParams.set("shopify_connected", "1");
    redirectUrl.searchParams.set("shop", shopDomain);

    const response = NextResponse.redirect(redirectUrl.toString());
    response.cookies.delete("shopify_oauth_state");
    response.cookies.delete("shopify_oauth_shop");

    if (grantedScopes) {
      response.headers.set("X-Shopify-Granted-Scopes", grantedScopes);
    }

    return response;
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "حدث خطأ أثناء إتمام ربط Shopify" },
      { status: 500 }
    );
  }
}