import { NextRequest, NextResponse } from "next/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

function mapBostaStateToStatus(
  stateCode?: number,
  stateValue?: string
): "paid" | "cancelled" | "refunded" | "pending" {
  const val = String(stateValue || "").toLowerCase();

  if (stateCode === 45 || val.includes("delivered")) {
    return "paid";
  }
  if (stateCode === 46 || stateCode === 60 || val.includes("return")) {
    return "refunded";
  }
  if (
    stateCode === 48 ||
    stateCode === 49 ||
    val.includes("cancel") ||
    val.includes("terminat")
  ) {
    return "cancelled";
  }
  return "pending";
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

    const bostaKey = (process.env.BOSTA_API_KEY || "").trim();
    if (!bostaKey) {
      return NextResponse.json(
        { error: "BOSTA_API_KEY غير مضاف في ملف البيئة .env.local" },
        { status: 500 }
      );
    }

    const supabaseAdmin = createAdminClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );

    // جلب الأوردرات غير المسلمة أو المعلقة لمراجعتها في بوسطة
    const { data: openOrders, error: ordErr } = await supabaseAdmin
      .from("affiliate_orders")
      .select("id, order_number, affiliate_id, total_price, status, payout_status")
      .in("status", ["unfulfilled", "pending"])
      .eq("payout_status", "unpaid");

    if (ordErr) {
      return NextResponse.json({ error: ordErr.message }, { status: 500 });
    }

    if (!openOrders || openOrders.length === 0) {
      return NextResponse.json({
        success: true,
        checked: 0,
        updated: 0,
      });
    }

    const { data: affiliates } = await supabaseAdmin
      .from("affiliates")
      .select("id, commission_rate");

    const rateMap = new Map<string, number>();
    for (const a of affiliates || []) {
      rateMap.set(a.id, Number(a.commission_rate || 0));
    }

    // جلب الشحنات من بوسطة عبر البحث بـ businessReference
    let updatedCount = 0;

    for (const ord of openOrders) {
      const cleanRef = String(ord.order_number || "").replace(/^#/, "").trim();
      if (!cleanRef) continue;

      const searchRes = await fetch(
        `https://app.bosta.co/api/v2/deliveries/search?businessReference=${encodeURIComponent(
          cleanRef
        )}`,
        {
          headers: {
            Authorization: bostaKey,
            "Content-Type": "application/json",
          },
          cache: "no-store",
        }
      );

      if (!searchRes.ok) continue;

      const searchJson = await searchRes.json();
      const deliveries: any[] =
        searchJson?.data?.deliveries ||
        searchJson?.deliveries ||
        (Array.isArray(searchJson?.data) ? searchJson.data : []);

      if (!deliveries || deliveries.length === 0) continue;

      // أخذ أحدث شحنة مطابقة لرقم الطلب
      const latest = deliveries[0];
      const stateCode = Number(latest?.state?.code ?? latest?.stateCode ?? 0);
      const stateValue = String(
        latest?.state?.value ?? latest?.stateValue ?? ""
      );

      const mappedStatus = mapBostaStateToStatus(stateCode, stateValue);

      if (mappedStatus !== ord.status) {
        const rate = rateMap.get(ord.affiliate_id) || 0;
        const commissionAmount =
          mappedStatus === "paid"
            ? Number(((Number(ord.total_price || 0) * rate) / 100).toFixed(2))
            : 0;

        const { error: upErr } = await supabaseAdmin
          .from("affiliate_orders")
          .update({
            status: mappedStatus,
            commission_amount: commissionAmount,
          })
          .eq("id", ord.id);

        if (!upErr) {
          updatedCount++;
        }
      }
    }

    return NextResponse.json({
      success: true,
      checked: openOrders.length,
      updated: updatedCount,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "حدث خطأ أثناء مزامنة بوسطة" },
      { status: 500 }
    );
  }
}