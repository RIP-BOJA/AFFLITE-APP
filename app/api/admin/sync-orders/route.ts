import { NextResponse } from "next/server";
import { getAuthenticatedAdminShop } from "@/lib/adminShop";
import {
  computeOrderCommission,
  extractOrderCodes,
  mapShopifyOrderStatus,
  type ShopifyOrderLike,
} from "@/lib/shopifyOrders";

const SHOPIFY_API_VERSION = "2024-10";

export async function POST() {
  const ctx = await getAuthenticatedAdminShop();
  if (!ctx || !ctx.shopId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data: shop } = await ctx.supabaseAdmin
    .from("shops")
    .select("id, shop_domain, access_token")
    .eq("id", ctx.shopId)
    .single();

  if (!shop?.shop_domain || !shop?.access_token) {
    return NextResponse.json(
      { error: "بيانات المتجر غير مكتملة في إعدادات الربط" },
      { status: 400 }
    );
  }

  const { data: affiliates } = await ctx.supabaseAdmin
    .from("affiliates")
    .select("id, discount_code, commission_rate")
    .eq("shop_id", shop.id)
    .eq("role", "affiliate");

  const codeMap = new Map(
    (affiliates || [])
      .filter((a) => a.discount_code)
      .map((a) => [
        String(a.discount_code).trim().toUpperCase(),
        {
          id: a.id as string,
          commission_rate: Number(a.commission_rate ?? 0),
        },
      ])
  );

  // الطلبات المصروفة لا يُعاد كتابة حالتها من Shopify.
  const { data: paidOrders } = await ctx.supabaseAdmin
    .from("affiliate_orders")
    .select("shopify_order_id")
    .eq("shop_id", shop.id)
    .eq("payout_status", "paid");

  const paidOrderIds = new Set(
    (paidOrders || []).map((o) => String(o.shopify_order_id))
  );

  let nextUrl: string | null =
    `https://${shop.shop_domain}/admin/api/${SHOPIFY_API_VERSION}/orders.json?status=any&limit=250`;
  let synced = 0;

  while (nextUrl) {
    const res: Response = await fetch(nextUrl, {
      headers: { "X-Shopify-Access-Token": shop.access_token },
      cache: "no-store",
    });

    if (!res.ok) {
      return NextResponse.json(
        { error: "Failed to fetch orders from Shopify" },
        { status: res.status }
      );
    }

    const json = await res.json();
    const orders: ShopifyOrderLike[] = json?.orders || [];
    const rowsToUpsert: Record<string, unknown>[] = [];

    for (const order of orders) {
      if (paidOrderIds.has(String(order.id))) continue;

      const codes = extractOrderCodes(order);
      const matchedCode = codes.find((c) => codeMap.has(c));
      if (!matchedCode) continue;

      const affiliate = codeMap.get(matchedCode)!;
      const status = mapShopifyOrderStatus(order);
      const totalPrice = Number(
        order.subtotal_price ?? order.total_price ?? 0
      );

      rowsToUpsert.push({
        shop_id: shop.id,
        shopify_order_id: String(order.id),
        order_number: String(order.name || order.order_number || order.id),
        affiliate_id: affiliate.id,
        items: (order.line_items || []).map((i) => ({
          title: i.title,
          quantity: i.quantity,
          price: i.price,
        })),
        total_price: totalPrice,
        commission_amount: computeOrderCommission(
          totalPrice,
          affiliate.commission_rate,
          status
        ),
        status,
        created_at: order.created_at,
        updated_at: new Date().toISOString(),
      });
    }

    if (rowsToUpsert.length > 0) {
      const { error } = await ctx.supabaseAdmin
        .from("affiliate_orders")
        .upsert(rowsToUpsert, { onConflict: "shop_id,shopify_order_id" });
      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
      synced += rowsToUpsert.length;
    }

    const linkHeader: string | null = res.headers.get("link");
    const nextMatch = linkHeader ? linkHeader.match(/<([^>]+)>;\s*rel="next"/) : null;
    nextUrl = nextMatch ? nextMatch[1] : null;
  }

  const now = new Date().toISOString();
  await ctx.supabaseAdmin
    .from("shops")
    .update({
      last_sync_at: now,
      last_connection_at: now,
      integration_status: "connected",
      last_connection_error: null,
    })
    .eq("id", shop.id);

  return NextResponse.json({ synced });
}
