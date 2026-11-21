import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export async function POST(req: NextRequest) {
  const secret = req.headers.get("x-admin-secret");
  if (!secret || secret !== process.env.ADMIN_SECRET) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const domain = process.env.SHOPIFY_STORE_DOMAIN;
  const token = process.env.SHOPIFY_ADMIN_ACCESS_TOKEN;

  if (!domain || !token) {
    return NextResponse.json(
      { error: "Missing SHOPIFY_STORE_DOMAIN or SHOPIFY_ADMIN_ACCESS_TOKEN" },
      { status: 400 }
    );
  }

  const res = await fetch(
    `https://${domain}/admin/api/2024-10/orders.json?status=any&limit=250`,
    { headers: { "X-Shopify-Access-Token": token } }
  );

  if (!res.ok) {
    return NextResponse.json(
      { error: "Failed to fetch orders from Shopify" },
      { status: res.status }
    );
  }

  const { orders } = await res.json();
  const supabaseAdmin = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );

  const { data: affiliates } = await supabaseAdmin
    .from("affiliates")
    .select("id, discount_code, commission_rate");

  const codeMap = new Map(
    (affiliates || [])
      .filter((a) => a.discount_code)
      .map((a) => [String(a.discount_code).toUpperCase(), a])
  );

  const rowsToUpsert = [];
  for (const order of orders || []) {
    const codes: string[] = (order.discount_codes || []).map((d: any) =>
      String(d.code).trim().toUpperCase()
    );
    const matchedCode = codes.find((c) => codeMap.has(c));
    if (!matchedCode) continue;

    const affiliate = codeMap.get(matchedCode)!;
    let status: "pending" | "paid" | "cancelled" | "refunded" = "pending";
    if (order.cancelled_at) status = "cancelled";
    else if (order.financial_status === "refunded") status = "refunded";
    else if (order.financial_status === "paid") status = "paid";

    const totalPrice = parseFloat(order.subtotal_price || order.total_price || "0");
    const commissionAmount =
      status === "cancelled" || status === "refunded"
        ? 0
        : Number(((totalPrice * Number(affiliate.commission_rate)) / 100).toFixed(2));

    rowsToUpsert.push({
      shopify_order_id: String(order.id),
      order_number: String(order.name || order.order_number),
      affiliate_id: affiliate.id,
      items: (order.line_items || []).map((i: any) => ({
        title: i.title,
        quantity: i.quantity,
        price: i.price,
      })),
      total_price: totalPrice,
      commission_amount: commissionAmount,
      status,
      created_at: order.created_at,
    });
  }

  if (rowsToUpsert.length > 0) {
    const { error } = await supabaseAdmin
      .from("affiliate_orders")
      .upsert(rowsToUpsert, { onConflict: "shopify_order_id" });
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
  }

  return NextResponse.json({ synced: rowsToUpsert.length });
}
