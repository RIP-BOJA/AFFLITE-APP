import { NextRequest, NextResponse } from "next/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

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

    if (res.status !== 429) {
      return res;
    }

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

function extractOrderCodes(order: any): string[] {
  const set = new Set<string>();

  if (Array.isArray(order?.discount_codes)) {
    for (const d of order.discount_codes) {
      const code = String(d?.code || "").trim().toUpperCase();
      if (code) set.add(code);
    }
  }

  if (Array.isArray(order?.discount_applications)) {
    for (const app of order.discount_applications) {
      const code = String(app?.code || app?.title || "").trim().toUpperCase();
      if (code) set.add(code);
    }
  }

  return Array.from(set);
}

async function getShopifyAdminToken(domain: string): Promise<string> {
  const clientId = (process.env.SHOPIFY_CLIENT_ID || "").trim();
  const clientSecret = (process.env.SHOPIFY_CLIENT_SECRET || "").trim();

  if (!clientId || !clientSecret) {
    throw new Error(
      "بيانات شوبيفاي (SHOPIFY_CLIENT_ID / SHOPIFY_CLIENT_SECRET) غير مضافة في ملف البيئة .env.local"
    );
  }

  const tokenRes = await fetch(`https://${domain}/admin/oauth/access_token`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      grant_type: "client_credentials",
      client_id: clientId,
      client_secret: clientSecret,
    }),
    cache: "no-store",
  });

  if (!tokenRes.ok) {
    const errText = await tokenRes.text();
    throw new Error(
      `فشل استخراج Access Token من شوبيفاي (${tokenRes.status}): ${errText}`
    );
  }

  const tokenData = await tokenRes.json();
  if (!tokenData?.access_token) {
    throw new Error("لم يتم استلام access_token من شوبيفاي");
  }

  return tokenData.access_token;
}

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "غير مصرح" }, { status: 401 });
    }

    const domain = (process.env.SHOPIFY_STORE_DOMAIN || "").trim();
    if (!domain) {
      return NextResponse.json(
        { error: "SHOPIFY_STORE_DOMAIN غير مضاف في ملف البيئة" },
        { status: 500 }
      );
    }

    const token = await getShopifyAdminToken(domain);

    const supabaseAdmin = createAdminClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );

    const { data: affiliates, error: affErr } = await supabaseAdmin
      .from("affiliates")
      .select("id, discount_code, commission_rate")
      .eq("role", "affiliate");

    if (affErr) {
      return NextResponse.json({ error: affErr.message }, { status: 500 });
    }

    const codeMap = new Map<
      string,
      { id: string; commission_rate: number }
    >();
    for (const a of affiliates || []) {
      if (a.discount_code) {
        const rate =
          a.commission_rate !== null && a.commission_rate !== undefined
            ? Number(a.commission_rate)
            : 10;
        codeMap.set(String(a.discount_code).trim().toUpperCase(), {
          id: a.id,
          commission_rate: Number.isFinite(rate) ? rate : 10,
        });
      }
    }

    async function syncDiscountCodesToAffiliates(): Promise<number> {
      const discoveredCodes = new Set<string>();
      let cursor: string | null = null;
      let hasNextPage = true;

      const graphqlUrl = `https://${domain}/admin/api/2026-10/graphql.json`;
      const query = `
        query GetDiscountCodes($cursor: String) {
          discountNodes(first: 250, after: $cursor) {
            pageInfo {
              hasNextPage
              endCursor
            }
            nodes {
              discount {
                ... on DiscountCodeBasic {
                  title
                  codes(first: 50) {
                    nodes {
                      code
                    }
                  }
                }
                ... on DiscountCodeBxgy {
                  title
                  codes(first: 50) {
                    nodes {
                      code
                    }
                  }
                }
                ... on DiscountCodeFreeShipping {
                  title
                  codes(first: 50) {
                    nodes {
                      code
                    }
                  }
                }
              }
            }
          }
        }
      `;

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
        const gqlJson = await gqlRes.json();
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

      const rowsToInsert: Record<string, any>[] = [];
      const seenUpper = new Set<string>();

      for (const rawCode of discoveredCodes) {
        const upperCode = rawCode.toUpperCase();
        if (codeMap.has(upperCode) || seenUpper.has(upperCode)) continue;
        seenUpper.add(upperCode);

        const slug = upperCode.toLowerCase().replace(/[^a-z0-9._-]/g, "");
        const tempEmail = `${slug || "affiliate"}-${Math.random().toString(36).slice(2, 6)}@pending.eze-health.com`;
        const tempPassword = `Eze#${Math.random().toString(36).slice(2, 8)}1`;
        const defaultRate = 10;

        let authUserId: string | null = null;
        try {
          const { data: authCreated } =
            await supabaseAdmin.auth.admin.createUser({
              email: tempEmail,
              password: tempPassword,
              email_confirm: true,
            });
          authUserId = authCreated?.user?.id || null;
        } catch {
          authUserId = null;
        }

        const row: Record<string, any> = {
          name: rawCode,
          email: tempEmail,
          discount_code: upperCode,
          commission_rate: defaultRate,
          role: "affiliate",
        };
        if (authUserId) row.id = authUserId;
        rowsToInsert.push(row);
      }

      if (rowsToInsert.length === 0) return 0;

      const { data: insertedAffs, error: insErr } = await supabaseAdmin
        .from("affiliates")
        .insert(rowsToInsert)
        .select("id, discount_code, commission_rate");

      if (insErr || !insertedAffs) return 0;

      for (const a of insertedAffs) {
        if (a.discount_code) {
          const rate =
            a.commission_rate !== null && a.commission_rate !== undefined
              ? Number(a.commission_rate)
              : 10;
          codeMap.set(String(a.discount_code).trim().toUpperCase(), {
            id: a.id,
            commission_rate: Number.isFinite(rate) ? rate : 10,
          });
        }
      }

      return insertedAffs.length;
    }

    const newlyImportedAffiliatesCount = await syncDiscountCodesToAffiliates();

    let nextUrl: string | null =
      `https://${domain}/admin/api/2026-10/orders.json?status=any&limit=250`;

    let totalFetched = 0;
    let syncedCount = 0;
    const unmatchedCodesCount: Record<string, number> = {};

    while (nextUrl) {
      const res: Response = await fetchShopifyWithRetry(nextUrl, token);
      await sleep(200);

      if (!res.ok) {
        const errText = await res.text();
        return NextResponse.json(
          { error: `فشل الاتصال بشوبيفاي: ${res.status} - ${errText}` },
          { status: 502 }
        );
      }

      const json = await res.json();
      const ordersList: any[] = json?.orders || [];
      totalFetched += ordersList.length;

      const batchToUpsert: any[] = [];

      for (const order of ordersList) {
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
        const status = mapOrderStatus(order);
        const totalPrice = parseFloat(
          String(order?.subtotal_price ?? order?.total_price ?? "0")
        );
        const safeTotal = Number.isFinite(totalPrice) ? totalPrice : 0;

        const commissionAmount =
          status === "paid"
            ? Number(((safeTotal * aff.commission_rate) / 100).toFixed(2))
            : 0;

        const items = (order?.line_items || []).map((item: any) => ({
          title: item?.title || "منتج",
          quantity: Number(item?.quantity || 1),
          price: String(item?.price ?? "0"),
        }));

        batchToUpsert.push({
          shopify_order_id: String(order.id),
          order_number: String(order.name || order.order_number || order.id),
          affiliate_id: aff.id,
          items,
          total_price: safeTotal,
          commission_amount: commissionAmount,
          status,
          created_at: order.created_at || new Date().toISOString(),
        });
      }

      if (batchToUpsert.length > 0) {
        const { error: upErr } = await supabaseAdmin
          .from("affiliate_orders")
          .upsert(batchToUpsert, { onConflict: "shopify_order_id" });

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

    return NextResponse.json({
      success: true,
      totalFetched,
      syncedCount,
      newlyImportedAffiliatesCount,
      unmatchedCodesCount,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "حدث خطأ أثناء المزامنة" },
      { status: 500 }
    );
  }
}