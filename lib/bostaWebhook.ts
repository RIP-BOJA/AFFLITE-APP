import { NextRequest, NextResponse } from "next/server";
import { getAdminSupabase } from "@/lib/adminShop";
import { mapBostaStateToStatus, normalizeBostaReference } from "@/lib/bosta";

type BostaPayload = {
  businessReference?: string;
  orderNumber?: string;
  reference?: string;
  state?: number | string | { code?: number; value?: string };
  stateCode?: number;
  stateValue?: string;
  shopId?: string;
  shop_id?: string;
};

export async function handleBostaWebhook(req: NextRequest) {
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

    const body = (await req.json()) as BostaPayload;
    const shopParam = (req.nextUrl.searchParams.get("shop") || "")
      .trim()
      .toLowerCase();
    const shopIdParam = (req.nextUrl.searchParams.get("shop_id") || "").trim();

    const rawRef = String(
      body?.businessReference || body?.orderNumber || body?.reference || ""
    ).trim();

    if (!rawRef) {
      return NextResponse.json({
        ignored: true,
        reason: "No businessReference in Bosta payload",
      });
    }

    const possibleOrderNumbers = normalizeBostaReference(rawRef);

    const stateCode =
      typeof body?.state === "number"
        ? body.state
        : Number(
            (typeof body?.state === "object" && body.state?.code) ||
              body?.stateCode ||
              0
          );
    const stateValue =
      typeof body?.state === "string"
        ? body.state
        : String(
            (typeof body?.state === "object" && body.state?.value) ||
              body?.stateValue ||
              ""
          );

    const newStatus = mapBostaStateToStatus(stateCode, stateValue);

    const supabaseAdmin = getAdminSupabase();

    let targetShopId: string | null =
      shopIdParam || body?.shop_id || body?.shopId || null;

    if (!targetShopId && shopParam) {
      const normalizedDomain = shopParam.endsWith(".myshopify.com")
        ? shopParam
        : `${shopParam}.myshopify.com`;

      const { data: shopRow } = await supabaseAdmin
        .from("shops")
        .select("id")
        .eq("shop_domain", normalizedDomain)
        .maybeSingle();

      targetShopId = (shopRow?.id as string) ?? null;
    }

    if (!targetShopId) {
      return NextResponse.json(
        {
          error:
            "Webhook غير مربوط بمتجر. أضف ?shop=your-store.myshopify.com أو ?shop_id=<uuid> إلى رابط بوسطة.",
        },
        { status: 400 }
      );
    }

    let orderQuery = supabaseAdmin
      .from("affiliate_orders")
      .select(
        "id, shop_id, affiliate_id, total_price, commission_amount, status, payout_status"
      )
      .in("order_number", possibleOrderNumbers)
      .eq("shop_id", targetShopId);

    const { data: candidates, error: findErr } = await orderQuery.limit(2);

    if (findErr) {
      return NextResponse.json({ error: findErr.message }, { status: 500 });
    }

    if (!candidates || candidates.length === 0) {
      return NextResponse.json({
        ignored: true,
        reason: "Order does not belong to an affiliate",
        ref: rawRef,
      });
    }

    // لو رقم الأوردر متكرر بين أكثر من متجر بدون ?shop= أو ?shop_id=
    // لا نخمّن حتى لا نعدّل طلب متجر آخر.
    if (candidates.length > 1) {
      return NextResponse.json(
        {
          ignored: true,
          reason:
            "Ambiguous order reference across shops. Add ?shop= or ?shop_id= to the webhook URL.",
          ref: rawRef,
        },
        { status: 409 }
      );
    }

    const order = candidates[0];

    // بعد صرف العمولة نُجمّد الحالة المالية للطلب حتى لا تضيع سجلات
    // الصرف عند وصول تحديثات شحن متأخرة أو مكررة. أي تعديل استثنائي
    // يتم يدوياً من شاشة الأدمن.
    if (order.payout_status === "paid") {
      return NextResponse.json({
        skipped: true,
        reason: "Order commission already paid out; status frozen",
      });
    }

    let commissionAmount = 0;
    if (newStatus !== "cancelled" && newStatus !== "refunded") {
      const { data: aff } = await supabaseAdmin
        .from("affiliates")
        .select("commission_rate")
        .eq("id", order.affiliate_id)
        .eq("shop_id", order.shop_id)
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
        updated_at: new Date().toISOString(),
      })
      .eq("id", order.id)
      .eq("shop_id", order.shop_id);

    if (updateErr) {
      return NextResponse.json({ error: updateErr.message }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      order_number: rawRef,
      status: newStatus,
      commission_amount: commissionAmount,
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Bosta webhook error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
