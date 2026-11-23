import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

function mapBostaStateToStatus(
  stateCode?: number,
  stateValue?: string
): "paid" | "cancelled" | "refunded" | "pending" {
  const val = String(stateValue || "").toLowerCase();

  // 45 = Delivered في بوسطة
  if (stateCode === 45 || val.includes("delivered")) {
    return "paid";
  }

  // 46 = Returned to business / 60 = Returned
  if (
    stateCode === 46 ||
    stateCode === 60 ||
    val.includes("return")
  ) {
    return "refunded";
  }

  // 48 = Terminated / 49 = Canceled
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
    const webhookSecret = process.env.BOSTA_WEBHOOK_SECRET;
    if (webhookSecret) {
      const authHeader =
        req.headers.get("authorization") ||
        req.headers.get("x-bosta-secret") ||
        "";
      if (!authHeader.includes(webhookSecret)) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
    }

    const body = await req.json();

    // بوسطة تبعت businessReference (رقم الأوردر في شوبيفاي) و trackingNumber
    const rawRef = String(
      body?.businessReference ||
        body?.orderNumber ||
        body?.reference ||
        ""
    ).trim();

    if (!rawRef) {
      return NextResponse.json({
        ignored: true,
        reason: "No businessReference in Bosta payload",
      });
    }

    // توحيد صيغة رقم الطلب (#1025 أو 1025)
    const cleanNum = rawRef.replace(/^#/, "");
    const possibleOrderNumbers = [`#${cleanNum}`, cleanNum];

    const stateCode =
      typeof body?.state === "number"
        ? body.state
        : Number(body?.state?.code ?? body?.stateCode ?? 0);
    const stateValue =
      typeof body?.state === "string"
        ? body.state
        : String(body?.state?.value ?? body?.stateValue ?? "");

    const newStatus = mapBostaStateToStatus(stateCode, stateValue);

    const supabaseAdmin = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );

    const { data: order, error: findErr } = await supabaseAdmin
      .from("affiliate_orders")
      .select("id, affiliate_id, total_price, status, payout_status")
      .in("order_number", possibleOrderNumbers)
      .limit(1)
      .maybeSingle();

    if (findErr) {
      return NextResponse.json({ error: findErr.message }, { status: 500 });
    }

    if (!order) {
      return NextResponse.json({
        ignored: true,
        reason: "Order does not belong to an affiliate",
        ref: rawRef,
      });
    }

    // إذا تم صرف العمولة مسبقاً لا نعيد تعديلها تلقائياً
    if (order.payout_status === "paid") {
      return NextResponse.json({
        skipped: true,
        reason: "Order commission already paid out",
      });
    }

    let commissionAmount = 0;
    if (newStatus === "paid") {
      const { data: aff } = await supabaseAdmin
        .from("affiliates")
        .select("commission_rate")
        .eq("id", order.affiliate_id)
        .single();

      const rate = Number(aff?.commission_rate ?? 0);
      commissionAmount = Number(
        ((Number(order.total_price || 0) * rate) / 100).toFixed(2)
      );
    }

    const { error: updateErr } = await supabaseAdmin
      .from("affiliate_orders")
      .update({
        status: newStatus,
        commission_amount: commissionAmount,
      })
      .eq("id", order.id);

    if (updateErr) {
      return NextResponse.json({ error: updateErr.message }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      order_number: rawRef,
      status: newStatus,
      commission_amount: commissionAmount,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Bosta webhook error" },
      { status: 500 }
    );
  }
}