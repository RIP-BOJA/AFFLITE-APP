import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";

function normalizeShopDomain(input: string | null): string | null {
  if (!input) return null;
  const cleaned = input
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "");

  if (!cleaned) return null;
  const domain = cleaned.endsWith(".myshopify.com")
    ? cleaned
    : `${cleaned}.myshopify.com`;

  if (!/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(domain)) {
    return null;
  }
  return domain;
}

export async function GET(req: NextRequest) {
  try {
    const shopParam = req.nextUrl.searchParams.get("shop");
    const shopDomain = normalizeShopDomain(shopParam);

    if (!shopDomain) {
      return NextResponse.json(
        { error: "صيغة نطاق المتجر غير صحيحة. مثال: my-store.myshopify.com" },
        { status: 400 }
      );
    }

    const apiKey = (process.env.SHOPIFY_API_KEY || "").trim();
    const appUrl = (process.env.SHOPIFY_APP_URL || req.nextUrl.origin)
      .trim()
      .replace(/\/$/, "");
    const scopes = (
      process.env.SHOPIFY_SCOPES || "read_orders,read_discounts"
    ).trim();

    if (!apiKey) {
      return NextResponse.json(
        { error: "SHOPIFY_API_KEY غير مضاف في متغيرات البيئة" },
        { status: 500 }
      );
    }

    const state = crypto.randomBytes(16).toString("hex");
    const redirectUri = `${appUrl}/api/shopify/callback`;

    const authorizeUrl = new URL(`https://${shopDomain}/admin/oauth/authorize`);
    authorizeUrl.searchParams.set("client_id", apiKey);
    authorizeUrl.searchParams.set("scope", scopes);
    authorizeUrl.searchParams.set("redirect_uri", redirectUri);
    authorizeUrl.searchParams.set("state", state);

    const response = NextResponse.redirect(authorizeUrl.toString());

    response.cookies.set("shopify_oauth_state", state, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 10, // 10 دقائق
    });

    response.cookies.set("shopify_oauth_shop", shopDomain, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 10,
    });

    return response;
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "فشل بدء مسار ربط Shopify" },
      { status: 500 }
    );
  }
}