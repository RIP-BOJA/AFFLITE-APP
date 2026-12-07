import { NextResponse } from "next/server";
import { getAuthenticatedAdminShop } from "@/lib/adminShop";
import {
  computeOrderCommission,
  extractOrderCodes,
  mapShopifyOrderStatus,
  type ShopifyOrderLike,
} from "@/lib/shopifyOrders";

const SHOPIFY_API_VERSION = "2024-10";

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchShopifyWithRetry(
  url: string,
  token: string,
  retries = 3
): Promise<Response> {
  for (let attempt = 0; attempt <= retries; attempt++) {
    const res = await fetch(url, {
      headers: {
        "X-Shopify-Access-Token": token,
        "Content-Type": "application/json",
      },
      cache: "no-store",
    });

    if (res.status !== 429) return res;

    const retryAfterHeader = res.headers.get("retry-after");
    const waitMs = retryAfterHeader
      ? Math.max(800, Number(retryAfterHeader) * 1000)
      : 1000 * (attempt + 1);
    await sleep(waitMs);
  }

  return fetch(url, {
    headers: {
      "X-Shopify-Access-Token": token,
      "Content-Type": "application/json",
    },
    cache: "no-store",
  });
}

export async function POST() {
  try {
    const ctx = await getAuthenticatedAdminShop();
    if (!ctx || !ctx.shopId) {
      return NextResponse.json(
        { error: "غير مصرح أو لم يتم إعداد المتجر" },
        { status: 403 }
      );
    }

    const { data: shop, error: shopErr } = await ctx.supabaseAdmin
      .from("shops")
      .select(
        "id, shop_domain, access_token, default_commission_rate, is_active"
      )
      .eq("id", ctx.shopId)
      .maybeSingle();

    if (shopErr || !shop) {
      return NextResponse.json(
        { error: "لم يتم العثور على متجر مرتبط بحسابك." },
        { status: 404 }
      );
    }

    const domain = String(shop.shop_domain || "")
      .trim()
      .toLowerCase();
    const token = String(shop.access_token || "").trim();
    const defaultRate =
      shop.default_commission_rate !== null &&
      shop.default_commission_rate !== undefined
        ? Number(shop.default_commission_rate)
        : 10;

    if (!domain || !token) {
      return NextResponse.json(
        {
          error:
            "بيانات الربط غير مكتملة. أدخل Shop Domain و Shopify Access Token في إعدادات الربط.",
        },
        { status: 400 }
      );
    }

    const { data: affiliates, error: affErr } = await ctx.supabaseAdmin
      .from("affiliates")
      .select("id, discount_code, commission_rate")
      .eq("shop_id", shop.id)
      .eq("role", "affiliate");

    if (affErr) {
      return NextResponse.json({ error: affErr.message }, { status: 500 });
    }

    const codeMap = new Map<
      string,
      { id: string; commission_rate: number }
    >();

    // الطلبات التي تم صرف عمولتها لا يُعاد كتابة حالتها من Shopify.
    const { data: paidOrders } = await ctx.supabaseAdmin
      .from("affiliate_orders")
      .select("shopify_order_id")
      .eq("shop_id", shop.id)
      .eq("payout_status", "paid");

    const paidOrderIds = new Set(
      (paidOrders || []).map((o) => String(o.shopify_order_id))
    );

    for (const a of affiliates || []) {
      if (!a.discount_code) continue;
      const rate =
        a.commission_rate !== null && a.commission_rate !== undefined
          ? Number(a.commission_rate)
          : defaultRate;
      codeMap.set(String(a.discount_code).trim().toUpperCase(), {
        id: a.id as string,
        commission_rate: Number.isFinite(rate) ? rate : defaultRate,
      });
    }

    const syncDiscountCodesToAffiliates = async (): Promise<number> => {
      const discoveredCodes = new Set<string>();
      let cursor: string | null = null;
      let hasNextPage = true;

      const graphqlUrl = `https://${domain}/admin/api/${SHOPIFY_API_VERSION}/graphql.json`;
      const query = `
        query GetDiscountCodes($cursor: String) {
          discountNodes(first: 250, after: $cursor) {
            pageInfo { hasNextPage endCursor }
            nodes {
              discount {
                ... on DiscountCodeBasic {
                  title
                  codes(first: 50) { nodes { code } }
                }
                ... on DiscountCodeBxgy {
                  title
                  codes(first: 50) { nodes { code } }
                }
                ... on DiscountCodeFreeShipping {
                  title
                  codes(first: 50) { nodes { code } }
                }
              }
            }
          }
        }
      `;

      type DiscountNode = {
        discount?: {
          codes?: { nodes?: Array<{ code?: string }> };
        };
      };
      type DiscountNodesResponse = {
        data?: {
          discountNodes?: {
            pageInfo?: { hasNextPage?: boolean; endCursor?: string | null };
            nodes?: DiscountNode[];
          } | null;
        };
      };

      while (hasNextPage) {
        const gqlRes: Response = await fetch(graphqlUrl, {
          method: "POST",
          headers: {
            "X-Shopify-Access-Token": token,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ query, variables: { cursor } }),
          cache: "no-store",
        });

        if (!gqlRes.ok) break;
        const gqlJson = (await gqlRes.json()) as DiscountNodesResponse;
        const conn = gqlJson?.data?.discountNodes;
        if (!conn) break;

        for (const n of conn.nodes || []) {
          const codeNodes = n?.discount?.codes?.nodes || [];
          for (const cn of codeNodes) {
            const raw = String(cn?.code || "").trim();
            if (raw) discoveredCodes.add(raw);
          }
        }

        hasNextPage = Boolean(conn.pageInfo?.hasNextPage);
        cursor = conn.pageInfo?.endCursor || null;
      }

      const rowsToInsert: Record<string, unknown>[] = [];
      const seenUpper = new Set<string>();

      for (const rawCode of Array.from(discoveredCodes)) {
        const upperCode = rawCode.toUpperCase();
        if (codeMap.has(upperCode) || seenUpper.has(upperCode)) continue;
        seenUpper.add(upperCode);

        const slug = upperCode.toLowerCase().replace(/[^a-z0-9._-]/g, "");
        const tempEmail = `${slug || "affiliate"}-${String(shop.id).slice(
          0,
          6
        )}-${Math.random().toString(36).slice(2, 6)}@pending.affiliate-app.local`;
        const tempPassword = `Aff#${Math.random().toString(36).slice(2, 8)}1`;

        const { data: authCreated, error: createErr } =
          await ctx.supabaseAdmin.auth.admin.createUser({
            email: tempEmail,
            password: tempPassword,
            email_confirm: true,
          });

        if (createErr || !authCreated?.user) continue;

        rowsToInsert.push({
          id: authCreated.user.id,
          shop_id: shop.id,
          name: rawCode,
          email: tempEmail,
          discount_code: upperCode,
          commission_rate: defaultRate,
          role: "affiliate",
          plain_password: tempPassword,
        });
      }

      if (rowsToInsert.length === 0) return 0;

      const { data: insertedAffs, error: insErr } = await ctx.supabaseAdmin
        .from("affiliates")
        .insert(rowsToInsert)
        .select("id, discount_code, commission_rate");

      if (insErr || !insertedAffs) return 0;

      for (const a of insertedAffs) {
        if (!a.discount_code) continue;
        const rate =
          a.commission_rate !== null && a.commission_rate !== undefined
            ? Number(a.commission_rate)
            : defaultRate;
        codeMap.set(String(a.discount_code).trim().toUpperCase(), {
          id: a.id as string,
          commission_rate: Number.isFinite(rate) ? rate : defaultRate,
        });
      }

      return insertedAffs.length;
    };

    const newlyImportedAffiliatesCount = await syncDiscountCodesToAffiliates();

    let nextUrl: string | null =
      `https://${domain}/admin/api/${SHOPIFY_API_VERSION}/orders.json?status=any&limit=250`;

    let totalFetched = 0;
    let syncedCount = 0;
    const unmatchedCodesCount: Record<string, number> = {};

    while (nextUrl) {
      const res = await fetchShopifyWithRetry(nextUrl, token);
      await sleep(200);

      if (!res.ok) {
        const errText = await res.text();
        return NextResponse.json(
          { error: `فشل الاتصال بشوبيفاي: ${res.status} - ${errText}` },
          { status: 502 }
        );
      }

      const json = await res.json();
      const ordersList: ShopifyOrderLike[] = json?.orders || [];
      totalFetched += ordersList.length;

      const batchToUpsert: Record<string, unknown>[] = [];

      for (const order of ordersList) {
        if (paidOrderIds.has(String(order.id))) continue;

        const codes = extractOrderCodes(order);
        if (codes.length === 0) continue;

        const matchedCode = codes.find((c) => codeMap.has(c));
        if (!matchedCode) {
          for (const c of codes) {
            unmatchedCodesCount[c] = (unmatchedCodesCount[c] || 0) + 1;
          }
          continue;
        }

        const aff = codeMap.get(matchedCode)!;
        const status = mapShopifyOrderStatus(order);
        const totalPrice = parseFloat(
          String(order?.subtotal_price ?? order?.total_price ?? "0")
        );
        const safeTotal = Number.isFinite(totalPrice) ? totalPrice : 0;
        const commissionAmount = computeOrderCommission(
          safeTotal,
          aff.commission_rate,
          status
        );

        const items = (order?.line_items || []).map((item) => ({
          title: item?.title || "منتج",
          quantity: Number(item?.quantity || 1),
          price: String(item?.price ?? "0"),
        }));

        batchToUpsert.push({
          shop_id: shop.id,
          shopify_order_id: String(order.id),
          order_number: String(order.name || order.order_number || order.id),
          affiliate_id: aff.id,
          items,
          total_price: safeTotal,
          commission_amount: commissionAmount,
          status,
          created_at: order.created_at || new Date().toISOString(),
          updated_at: new Date().toISOString(),
        });
      }

      if (batchToUpsert.length > 0) {
        const { error: upErr } = await ctx.supabaseAdmin
          .from("affiliate_orders")
          .upsert(batchToUpsert, {
            onConflict: "shop_id,shopify_order_id",
          });

        if (upErr) {
          return NextResponse.json({ error: upErr.message }, { status: 500 });
        }
        syncedCount += batchToUpsert.length;
      }

      const linkHeader = res.headers.get("link");
      nextUrl = null;
      if (linkHeader) {
        const match = linkHeader.match(/<([^>]+)>;\s*rel="next"/);
        if (match) nextUrl = match[1];
      }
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

    return NextResponse.json({
      success: true,
      totalFetched,
      syncedCount,
      newlyImportedAffiliatesCount,
      unmatchedCodesCount,
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "حدث خطأ أثناء المزامنة";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
