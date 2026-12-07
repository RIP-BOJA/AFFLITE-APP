export type OrderStatus =
  | "unfulfilled"
  | "pending"
  | "paid"
  | "cancelled"
  | "refunded";

export type ShopifyOrderLike = {
  id?: string | number;
  name?: string;
  order_number?: string | number;
  created_at?: string;
  cancelled_at?: string | null;
  financial_status?: string;
  fulfillment_status?: string | null;
  subtotal_price?: string | number;
  total_price?: string | number;
  line_items?: Array<{
    title?: string;
    quantity?: number;
    price?: string | number;
  }>;
  fulfillments?: Array<{
    status?: string;
    shipment_status?: string | null;
  }>;
  discount_codes?: Array<{ code?: string }>;
  discount_applications?: Array<{ code?: string; title?: string }>;
};

/**
 * Mapping موحّد لحالة طلب Shopify إلى حالة النظام.
 * - paid = تم التسليم فعلياً (fulfillment shipment_status=delivered)
 * - pending = تم الشحن/جاهز للتسليم
 * - unfulfilled = بانتظار الشحن (بوسطة)
 */
export function mapShopifyOrderStatus(
  order: ShopifyOrderLike | null | undefined
): OrderStatus {
  if (!order) return "unfulfilled";

  if (order.cancelled_at || order.financial_status === "voided") {
    return "cancelled";
  }

  if (order.financial_status === "refunded") {
    return "refunded";
  }

  const fulfillments = Array.isArray(order.fulfillments)
    ? order.fulfillments
    : [];

  const isDelivered = fulfillments.some(
    (f) =>
      String(f?.shipment_status || "").toLowerCase() === "delivered" &&
      f?.status !== "cancelled"
  );
  if (isDelivered) return "paid";

  const hasActiveFulfillment = fulfillments.some(
    (f) => f?.status !== "cancelled"
  );

  if (
    order.fulfillment_status === "fulfilled" ||
    order.fulfillment_status === "partial" ||
    hasActiveFulfillment
  ) {
    return "pending";
  }

  return "unfulfilled";
}

/** استخراج كل أكواد الخصم من الطلب (discount_codes + discount_applications). */
export function extractOrderCodes(
  order: ShopifyOrderLike | null | undefined
): string[] {
  if (!order) return [];
  const codes = new Set<string>();

  for (const item of order.discount_codes || []) {
    const code = String(item?.code || "").trim().toUpperCase();
    if (code) codes.add(code);
  }

  for (const item of order.discount_applications || []) {
    const code = String(item?.code || item?.title || "")
      .trim()
      .toUpperCase();
    if (code) codes.add(code);
  }

  return Array.from(codes);
}

/** العمولة المتوقعة تُحتسب لكل طلب غير ملغي/مرتجع، وتُصرف فقط بعد التسليم. */
export function computeOrderCommission(
  total: number,
  commissionRate: number,
  status: OrderStatus
): number {
  if (status === "cancelled" || status === "refunded") return 0;
  const safeTotal = Number.isFinite(total) ? total : 0;
  const safeRate = Number.isFinite(commissionRate) ? commissionRate : 0;
  return Number(((safeTotal * safeRate) / 100).toFixed(2));
}
