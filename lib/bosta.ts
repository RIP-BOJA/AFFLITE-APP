export type BostaShipmentStatus = "pending" | "paid" | "cancelled" | "refunded";

export type BostaShopConfig = {
  bosta_api_key?: string | null;
  bosta_api_key_legacy?: string | null;
  bosta_api_key_current?: string | null;
};

/**
 * Mapping موحّد لحالة شحنة بوسطة.
 * 45 = Delivered / 46,60 = Returned / 48,49 = Cancelled-Ternimated.
 */
export function mapBostaStateToStatus(
  stateCode?: number,
  stateValue?: string
): BostaShipmentStatus {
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

/**
 * اختيار حساب بوسطة المناسب:
 * - المنتجات القديمة فقط => الحساب القديم (legacy).
 * - منتجات جديدة أو مختلطة => الحساب الحالي/المختلط (current).
 * - لو الحساب المطلوب غير مُعد، نرجع للمفتاح الافتراضي.
 */
export function pickBostaApiKey(
  shop: BostaShopConfig | null | undefined,
  hasLegacyProductsOnly: boolean
): string | null {
  if (!shop) return null;

  const preferred = hasLegacyProductsOnly
    ? shop.bosta_api_key_legacy
    : shop.bosta_api_key_current;

  return (
    (preferred && String(preferred).trim()) ||
    (shop.bosta_api_key && String(shop.bosta_api_key).trim()) ||
    null
  );
}

/** توحيد رقم مرجع الشحنة القادم من بوسطة (#1025 / 1025). */
export function normalizeBostaReference(rawRef: string): string[] {
  const clean = String(rawRef || "").trim().replace(/^#/, "");
  if (!clean) return [];
  return [`#${clean}`, clean];
}
