import { NextResponse } from "next/server";
import { getAuthenticatedAdminShop } from "@/lib/adminShop";

const SHOPIFY_API_VERSION = "2024-10";

type ShopifyShopResponse = {
  shop?: {
    name?: string;
    domain?: string;
    myshopify_domain?: string;
    currency?: string;
    plan_name?: string;
  };
};

export async function POST() {
  const ctx = await getAuthenticatedAdminShop();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!ctx.shopId) {
    return NextResponse.json(
      { ok: false, error: "لا يوجد متجر مرتبط بالحساب بعد" },
      { status: 400 }
    );
  }

  const { data: shop } = await ctx.supabaseAdmin
    .from("shops")
    .select("id, shop_domain, access_token, store_url")
    .eq("id", ctx.shopId)
    .maybeSingle();

  if (!shop) {
    return NextResponse.json(
      { ok: false, error: "لم يتم العثور على إعدادات المتجر" },
      { status: 404 }
    );
  }

  const domain = String(shop.shop_domain || "")
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "");

  const token = String(shop.access_token || "").trim();

  if (!domain || !token) {
    const message = "أدخل نطاق المتجر و Admin API Access Token أولاً ثم احفظ الإعدادات";
    await ctx.supabaseAdmin
      .from("shops")
      .update({
        integration_status: "error",
        last_connection_at: new Date().toISOString(),
        last_connection_error: message,
      })
      .eq("id", shop.id);

    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }

  try {
    const res = await fetch(
      `https://${domain}/admin/api/${SHOPIFY_API_VERSION}/shop.json`,
      {
        headers: {
          "X-Shopify-Access-Token": token,
          "Content-Type": "application/json",
        },
        cache: "no-store",
      }
    );

    if (!res.ok) {
      const raw = await res.text();
      const message =
        res.status === 401
          ? "التوكن غير صالح أو منتهي الصلاحية (401)"
          : res.status === 404
          ? "نطاق المتجر غير صحيح أو غير متاح (404)"
          : `فشل الاتصال بـ Shopify (${res.status})`;
      await ctx.supabaseAdmin
        .from("shops")
        .update({
          integration_status: "error",
          last_connection_at: new Date().toISOString(),
          last_connection_error: `${message} ${raw}`.slice(0, 1000),
        })
        .eq("id", shop.id);

      return NextResponse.json({ ok: false, error: message }, { status: 502 });
    }

    const json = (await res.json()) as ShopifyShopResponse;
    const shopInfo = json.shop || {};
    const now = new Date().toISOString();

    const updates: Record<string, unknown> = {
      integration_status: "connected",
      last_connection_at: now,
      last_connection_error: null,
      updated_at: now,
    };

    if (shopInfo.name) updates.shop_name = shopInfo.name;
    if (!shop.store_url && shopInfo.domain) {
      updates.store_url = `https://${shopInfo.domain}`;
    }

    await ctx.supabaseAdmin.from("shops").update(updates).eq("id", shop.id);

    return NextResponse.json({
      ok: true,
      shop: {
        name: shopInfo.name || domain,
        domain: shopInfo.domain || domain,
        myshopify_domain: shopInfo.myshopify_domain || domain,
        currency: shopInfo.currency || null,
        plan_name: shopInfo.plan_name || null,
      },
      tested_at: now,
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "تعذر الاتصال بـ Shopify";
    await ctx.supabaseAdmin
      .from("shops")
      .update({
        integration_status: "error",
        last_connection_at: new Date().toISOString(),
        last_connection_error: message.slice(0, 1000),
      })
      .eq("id", shop.id);

    return NextResponse.json({ ok: false, error: message }, { status: 502 });
  }
}
