"use client";

import { useEffect, useState, useMemo, useCallback } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import {
  LogOut,
  Package,
  Clock,
  CheckCircle2,
  Calendar,
  Copy,
  Check,
  Gift,
  Sparkles,
  Truck,
  Megaphone,
  CreditCard,
  MapPin,
  MessageCircle,
  ArrowUpDown,
} from "lucide-react";
import { computeUsageReward } from "@/lib/usageRewards";

type OrderItem = {
  title: string;
  quantity: number;
  price: string;
};

type Order = {
  id: string;
  order_number: string;
  items: OrderItem[];
  total_price: number;
  commission_amount: number;
  status: string;
  payout_status: "unpaid" | "paid";
  paid_at: string | null;
  created_at: string;
};

type Bonus = {
  id: string;
  amount: number;
  reason: string | null;
  status: "unpaid" | "paid";
  paid_at: string | null;
  created_at: string;
};

type AffiliateGift = {
  id: string;
  description: string;
  quantity?: number;
  cost: number;
  created_at: string;
};

type UsagePayoutRecord = {
  id: string;
  amount: number;
  year?: number | null;
  month?: number | null;
  paid_at?: string | null;
  created_at?: string;
};

type PaymentMethodItem = {
  method: "instapay" | "wallet" | "bank";
  account_name: string;
  instapay_address?: string;
  wallet_phone?: string;
  bank_name?: string;
  bank_account?: string;
};

type ShippingInfo = {
  full_name: string;
  phone1: string;
  phone2: string;
  city: string;
  area?: string;
  address: string;
  landmark?: string;
};

type Profile = {
  id: string;
  shop_id?: string | null;
  name: string;
  email: string;
  discount_code: string;
  commission_rate: number;
  affiliate_link?: string | null;
  payment_info?: PaymentMethodItem[] | PaymentMethodItem | null;
  shipping_info?: ShippingInfo | null;
};

type Announcement = {
  id: string;
  title: string;
  message: string;
  is_active: boolean;
};

type OrderStatusFilter =
  | "all"
  | "paid"
  | "pending"
  | "unfulfilled"
  | "cancelled_refunded";

type OrderSortOption =
  | "date_desc"
  | "date_asc"
  | "status_delivered_first"
  | "status_shipping_first"
  | "status_cancelled_first";

const USAGE_TIER_STEP = 10;
const USAGE_TIER_REWARD = 100;

const EGYPT_GOVERNORATES = [
  "القاهرة",
  "الجيزة",
  "الإسكندرية",
  "الدقهلية",
  "البحر الأحمر",
  "البحيرة",
  "الفيوم",
  "الغربية",
  "الإسماعيلية",
  "المنوفية",
  "المنيا",
  "القليوبية",
  "الوادي الجديد",
  "السويس",
  "أسوان",
  "أسيوط",
  "بني سويف",
  "بورسعيد",
  "دمياط",
  "الشرقية",
  "جنوب سيناء",
  "كفر الشيخ",
  "مطروح",
  "الأقصر",
  "قنا",
  "شمال سيناء",
  "سوهاج",
];

function normalizeStoreBase(raw?: string | null): string {
  const value = String(raw || "").trim();
  if (!value) return "";
  const withProtocol = /^https?:\/\//i.test(value) ? value : `https://${value}`;
  try {
    return new URL(withProtocol).origin;
  } catch {
    return "";
  }
}

function buildDefaultAffiliateLink(
  code: string,
  storeBase?: string | null
): string {
  const cleanCode = code.trim().toLowerCase();
  if (!cleanCode) return "";
  const base =
    normalizeStoreBase(storeBase) ||
    normalizeStoreBase(process.env.NEXT_PUBLIC_DEFAULT_STORE_URL);
  if (!base) return "";
  return `${base}/discount/${cleanCode}`;
}

function toCairoDateStr(dateInput: string | Date): string {
  const d = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  if (Number.isNaN(d.getTime())) {
    return typeof dateInput === "string" ? dateInput.slice(0, 10) : "";
  }
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Cairo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

function getCairoTodayString(): string {
  return toCairoDateStr(new Date());
}

function getCairoMonthStartString(): string {
  const today = getCairoTodayString();
  return `${today.slice(0, 7)}-01`;
}

function createEmptyPaymentMethod(): PaymentMethodItem {
  return {
    method: "instapay",
    account_name: "",
    instapay_address: "",
    wallet_phone: "",
    bank_name: "",
    bank_account: "",
  };
}

function normalizePaymentMethods(
  info: Profile["payment_info"]
): PaymentMethodItem[] {
  if (!info) return [];
  if (Array.isArray(info)) return info.slice(0, 3);
  return [info];
}

export default function AffiliateDashboard() {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);

  const [profile, setProfile] = useState<Profile | null>(null);
  const [shopBrand, setShopBrand] = useState("System Affiliate Dashboard");
  const [storeBase, setStoreBase] = useState("");
  const [orders, setOrders] = useState<Order[]>([]);
  const [bonuses, setBonuses] = useState<Bonus[]>([]);
  const [gifts, setGifts] = useState<AffiliateGift[]>([]);
  const [usagePayouts, setUsagePayouts] = useState<UsagePayoutRecord[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);

  const [fromDate, setFromDate] = useState(() => getCairoMonthStartString());
  const [toDate, setToDate] = useState(() => getCairoTodayString());

  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [loading, setLoading] = useState(true);

  const [orderFilter, setOrderFilter] = useState<OrderStatusFilter>("all");
  const [orderSort, setOrderSort] = useState<OrderSortOption>("date_desc");

  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethodItem[]>([
    createEmptyPaymentMethod(),
  ]);
  const [savingPayment, setSavingPayment] = useState(false);

  const [shippingModalOpen, setShippingModalOpen] = useState(false);
  const [shippingForm, setShippingForm] = useState<ShippingInfo>({
    full_name: "",
    phone1: "",
    phone2: "",
    city: "",
    area: "",
    address: "",
    landmark: "",
  });
  const [savingShipping, setSavingShipping] = useState(false);

  const isInDateRange = useCallback(
    (dateStr: string) => {
      const day = toCairoDateStr(dateStr);
      return (!fromDate || day >= fromDate) && (!toDate || day <= toDate);
    },
    [fromDate, toDate]
  );

  const loadData = useCallback(async () => {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      router.push("/login");
      return;
    }

    const { data: prof } = await supabase
      .from("affiliates")
      .select("*")
      .eq("id", user.id)
      .single();

    if (prof) {
      const p = prof as Profile;
      setProfile(p);

      if (p.shop_id) {
        const { data: shopRow } = await supabase
          .from("shops")
          .select("shop_name, shop_domain, store_url")
          .eq("id", p.shop_id)
          .maybeSingle();
        if (shopRow) {
          setShopBrand(
            (shopRow.shop_name as string) || "System Affiliate Dashboard"
          );
          setStoreBase(
            (shopRow.store_url as string) ||
              (shopRow.shop_domain as string) ||
              ""
          );
        }
      }

      const existingMethods = normalizePaymentMethods(p.payment_info ?? null);
      setPaymentMethods(
        existingMethods.length > 0
          ? existingMethods
          : [createEmptyPaymentMethod()]
      );
      setShippingForm({
        full_name: p.shipping_info?.full_name || p.name || "",
        phone1: p.shipping_info?.phone1 || "",
        phone2: p.shipping_info?.phone2 || "",
        city: p.shipping_info?.city || "",
        area: p.shipping_info?.area || "",
        address: p.shipping_info?.address || "",
        landmark: p.shipping_info?.landmark || "",
      });
    }

    let allOrders: Order[] = [];
    let from = 0;
    const step = 1000;
    while (true) {
      const { data: batch, error: ordErr } = await supabase
        .from("affiliate_orders")
        .select("*")
        .eq("affiliate_id", user.id)
        .order("created_at", { ascending: false })
        .range(from, from + step - 1);

      if (ordErr || !batch || batch.length === 0) break;
      allOrders = allOrders.concat(batch as Order[]);
      if (batch.length < step) break;
      from += step;
    }
    setOrders(allOrders);

    const [bonusRes, giftRes, usagePayRes, annRes] = await Promise.all([
      fetch("/api/affiliate/bonuses")
        .then((r) => (r.ok ? r.json() : { bonuses: [] }))
        .catch(() => ({ bonuses: [] })),
      fetch("/api/affiliate/gifts")
        .then((r) => (r.ok ? r.json() : { gifts: [] }))
        .catch(() => ({ gifts: [] })),
      fetch("/api/affiliate/usage-payouts")
        .then((r) => (r.ok ? r.json() : { payouts: [] }))
        .catch(() => ({ payouts: [] })),
      fetch("/api/announcements")
        .then((r) => (r.ok ? r.json() : { announcements: [] }))
        .catch(() => ({ announcements: [] })),
    ]);

    setBonuses((bonusRes.bonuses as Bonus[]) || []);
    setGifts((giftRes.gifts as AffiliateGift[]) || []);
    setUsagePayouts(
      (usagePayRes.payouts as UsagePayoutRecord[]) ||
        (usagePayRes.usagePayouts as UsagePayoutRecord[]) ||
        []
    );
    setAnnouncements((annRes.announcements as Announcement[]) || []);
    setLoading(false);
  }, [router, supabase]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  function updatePaymentMethodField<K extends keyof PaymentMethodItem>(
    index: number,
    field: K,
    value: PaymentMethodItem[K]
  ) {
    setPaymentMethods((prev) =>
      prev.map((item, idx) =>
        idx === index ? { ...item, [field]: value } : item
      )
    );
  }

  function addPaymentMethodRow() {
    setPaymentMethods((prev) =>
      prev.length >= 3 ? prev : [...prev, createEmptyPaymentMethod()]
    );
  }

  function removePaymentMethodRow(index: number) {
    setPaymentMethods((prev) => {
      if (prev.length <= 1) return [createEmptyPaymentMethod()];
      return prev.filter((_, idx) => idx !== index);
    });
  }

  async function handleSavePayment(e: React.FormEvent) {
    e.preventDefault();
    setSavingPayment(true);
    try {
      const cleanedMethods = paymentMethods.slice(0, 3).map((m) => ({
        method: m.method,
        account_name: m.account_name.trim(),
        instapay_address: m.instapay_address?.trim() || "",
        wallet_phone: m.wallet_phone?.trim() || "",
        bank_name: m.bank_name?.trim() || "",
        bank_account: m.bank_account?.trim() || "",
      }));

      const res = await fetch("/api/affiliate/payment-info", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ payment_info: cleanedMethods }),
      });
      const data = await res.json();
      if (res.ok) {
        setProfile((prev) =>
          prev ? { ...prev, payment_info: cleanedMethods } : prev
        );
        setPaymentModalOpen(false);
        alert("تم حفظ بيانات استلام العمولة بنجاح!");
      } else {
        alert(data.error || "حدث خطأ أثناء الحفظ");
      }
    } finally {
      setSavingPayment(false);
    }
  }

  async function handleSaveShipping(e: React.FormEvent) {
    e.preventDefault();
    setSavingShipping(true);
    try {
      const cleanedShipping: ShippingInfo = {
        full_name: shippingForm.full_name.trim(),
        phone1: shippingForm.phone1.trim(),
        phone2: shippingForm.phone2.trim(),
        city: shippingForm.city.trim(),
        area: shippingForm.area?.trim() || "",
        address: shippingForm.address.trim(),
        landmark: shippingForm.landmark?.trim() || "",
      };

      const res = await fetch("/api/affiliate/shipping-info", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ shipping_info: cleanedShipping }),
      });
      const data = await res.json();
      if (res.ok) {
        setProfile((prev) =>
          prev ? { ...prev, shipping_info: cleanedShipping } : prev
        );
        setShippingModalOpen(false);
        alert("تم حفظ بيانات شحن الهدايا بنجاح!");
      } else {
        alert(data.error || "حدث خطأ أثناء الحفظ");
      }
    } finally {
      setSavingShipping(false);
    }
  }

  const rangeOrders = useMemo(
    () => orders.filter((o) => isInDateRange(o.created_at)),
    [orders, isInDateRange]
  );

  const rangeBonuses = useMemo(
    () => bonuses.filter((b) => isInDateRange(b.created_at)),
    [bonuses, isInDateRange]
  );

  const rangeGifts = useMemo(
    () => gifts.filter((g) => isInDateRange(g.created_at)),
    [gifts, isInDateRange]
  );

  const stats = useMemo(() => {
    const totalOrdersCount = rangeOrders.length;
    const usage = computeUsageReward(
      rangeOrders,
      usagePayouts,
      fromDate,
      toDate
    );
    const usageRewardAmount = usage.remaining;
    const completedTiers = usage.completedTiers;
    const remainingToNextTier = usage.remainingToNextTier;

    const delivered = rangeOrders.filter((o) => o.status === "paid");
    const shipping = rangeOrders.filter((o) => o.status === "pending");
    const unfulfilled = rangeOrders.filter((o) => o.status === "unfulfilled");
    const cancelledOrRefunded = rangeOrders.filter(
      (o) => o.status === "cancelled" || o.status === "refunded"
    );

    const unpaidComm = delivered
      .filter((o) => o.payout_status === "unpaid")
      .reduce((s, o) => s + Number(o.commission_amount), 0);

    const paidComm = delivered
      .filter((o) => o.payout_status === "paid")
      .reduce((s, o) => s + Number(o.commission_amount), 0);

    const expectedComm = [...shipping, ...unfulfilled].reduce(
      (s, o) => s + Number(o.commission_amount),
      0
    );

    const unpaidBonus = rangeBonuses
      .filter((b) => b.status === "unpaid")
      .reduce((s, b) => s + Number(b.amount), 0);

    const paidBonus = rangeBonuses
      .filter((b) => b.status === "paid")
      .reduce((s, b) => s + Number(b.amount), 0);

    const paidUsageReward = usage.paid;

    const totalPaidOut = paidComm + paidBonus + paidUsageReward;
    const grandTotal = usageRewardAmount + unpaidComm + unpaidBonus;

    return {
      totalOrdersCount,
      completedTiers,
      usageRewardAmount,
      usageEarned: usage.earned,
      usagePaid: usage.paid,
      usageCompletedTiers: usage.completedTiers,
      usageRemainingToNextTier: usage.remainingToNextTier,
      remainingToNextTier,
      deliveredCount: delivered.length,
      shippingCount: shipping.length,
      unfulfilledCount: unfulfilled.length,
      inTransitCount: shipping.length + unfulfilled.length,
      cancelledOrRefundedCount: cancelledOrRefunded.length,
      unpaidComm,
      paidComm,
      expectedComm,
      unpaidBonus,
      paidBonus,
      paidUsageReward,
      totalPaidOut,
      grandTotal,
      giftsCount: rangeGifts.reduce((s, g) => s + Number(g.quantity || 1), 0),
      giftsCost: rangeGifts.reduce((s, g) => s + Number(g.cost), 0),
    };
  }, [
    rangeOrders,
    rangeBonuses,
    rangeGifts,
    usagePayouts,
    fromDate,
    toDate,
  ]);

  const visibleOrders = useMemo(() => {
    let list = rangeOrders;
    if (orderFilter === "paid") {
      list = rangeOrders.filter((o) => o.status === "paid");
    } else if (orderFilter === "pending") {
      list = rangeOrders.filter((o) => o.status === "pending");
    } else if (orderFilter === "unfulfilled") {
      list = rangeOrders.filter((o) => o.status === "unfulfilled");
    } else if (orderFilter === "cancelled_refunded") {
      list = rangeOrders.filter(
        (o) => o.status === "cancelled" || o.status === "refunded"
      );
    }

    const sorted = [...list];
    if (orderSort === "date_asc") {
      sorted.sort((a, b) => a.created_at.localeCompare(b.created_at));
    } else if (orderSort === "date_desc") {
      sorted.sort((a, b) => b.created_at.localeCompare(a.created_at));
    } else if (orderSort === "status_delivered_first") {
      const rank: Record<string, number> = {
        paid: 1,
        pending: 2,
        unfulfilled: 3,
        cancelled: 4,
        refunded: 5,
      };
      sorted.sort(
        (a, b) => (rank[a.status] ?? 9) - (rank[b.status] ?? 9)
      );
    } else if (orderSort === "status_shipping_first") {
      const rank: Record<string, number> = {
        pending: 1,
        unfulfilled: 2,
        paid: 3,
        cancelled: 4,
        refunded: 5,
      };
      sorted.sort(
        (a, b) => (rank[a.status] ?? 9) - (rank[b.status] ?? 9)
      );
    } else if (orderSort === "status_cancelled_first") {
      const rank: Record<string, number> = {
        cancelled: 1,
        refunded: 2,
        pending: 3,
        unfulfilled: 4,
        paid: 5,
      };
      sorted.sort(
        (a, b) => (rank[a.status] ?? 9) - (rank[b.status] ?? 9)
      );
    }
    return sorted;
  }, [rangeOrders, orderFilter, orderSort]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-slate-500 font-medium">
        جاري تحميل لوحة المسوّق...
      </div>
    );
  }

  const savedMethodsCount = normalizePaymentMethods(
    profile?.payment_info ?? null
  ).length;
  const hasShippingInfo = Boolean(profile?.shipping_info?.address);
  const affiliateShareLink =
    profile?.affiliate_link ||
    buildDefaultAffiliateLink(profile?.discount_code || "", storeBase);

  return (
    <div dir="rtl" className="min-h-screen bg-slate-50 overflow-x-hidden">
      {/* Header */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-10">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="/logo.svg"
              alt={shopBrand}
              className="h-8 sm:h-9 w-auto object-contain shrink-0"
            />
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-extrabold text-slate-900 truncate">
                أهلاً، {profile?.name}
              </h1>
              <p className="text-[11px] text-slate-500 font-semibold">
                نسبة العمولة: {profile?.commission_rate}%
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto justify-between sm:justify-end">
            <a
              href="https://wa.me/201025688894"
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 rounded-xl text-xs font-bold transition shadow-sm"
            >
              <MessageCircle className="w-3.5 h-3.5 shrink-0" />
              <span>واتساب</span>
            </a>

            <button
              onClick={() => {
                const existing = normalizePaymentMethods(
                  profile?.payment_info ?? null
                );
                setPaymentMethods(
                  existing.length > 0
                    ? existing
                    : [createEmptyPaymentMethod()]
                );
                setPaymentModalOpen(true);
              }}
              className="flex items-center gap-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 px-3 py-1.5 rounded-xl text-xs font-bold transition"
            >
              <CreditCard className="w-3.5 h-3.5 shrink-0" />
              <span>بيانات الدفع ({savedMethodsCount}/3)</span>
            </button>

            <button
              onClick={() => setShippingModalOpen(true)}
              className="flex items-center gap-1.5 bg-pink-50 hover:bg-pink-100 text-pink-700 border border-pink-200 px-3 py-1.5 rounded-xl text-xs font-bold transition"
            >
              <MapPin className="w-3.5 h-3.5 shrink-0" />
              <span>
                بيانات الشحن {hasShippingInfo ? "✓" : ""}
              </span>
            </button>

            <div className="flex items-center gap-1.5 bg-slate-100 px-2.5 py-1.5 rounded-xl border border-slate-200 text-[11px] sm:text-xs">
              <Calendar className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              <span className="text-slate-500 font-bold">من</span>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="bg-transparent font-semibold text-slate-700 focus:outline-none w-[102px] sm:w-auto"
              />
              <span className="text-slate-500 font-bold">إلى</span>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="bg-transparent font-semibold text-slate-700 focus:outline-none w-[102px] sm:w-auto"
              />
            </div>

            <button
              onClick={async () => {
                await supabase.auth.signOut();
                router.push("/login");
              }}
              className="p-2 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition shrink-0"
              title="تسجيل الخروج"
            >
              <LogOut className="w-5 h-5" />
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
        {/* إعلانات الإدارة المثبّتة */}
        {announcements.length > 0 && (
          <div className="space-y-2.5">
            {announcements.map((ann) => (
              <div
                key={ann.id}
                className="bg-gradient-to-l from-amber-50 to-orange-50 border-2 border-amber-300 rounded-2xl p-4 shadow-sm flex items-start gap-3.5"
              >
                <div className="w-10 h-10 rounded-xl bg-amber-400/25 text-amber-800 flex items-center justify-center shrink-0 mt-0.5">
                  <Megaphone className="w-5 h-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-extrabold bg-amber-400/30 text-amber-950 px-2 py-0.5 rounded-full">
                      إعلان من الإدارة
                    </span>
                    <h2 className="font-extrabold text-amber-950 text-sm sm:text-base">
                      {ann.title}
                    </h2>
                  </div>
                  <p className="text-xs sm:text-sm text-amber-900 mt-1 whitespace-pre-line leading-relaxed">
                    {ann.message}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Discount Code & Affiliate Link Banner */}
        <div className="bg-gradient-to-l from-indigo-600 to-violet-600 rounded-2xl p-5 sm:p-6 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-md">
          <div className="space-y-2 min-w-0">
            <p className="text-indigo-100 text-xs sm:text-sm font-medium">
              كود الخصم الخاص بك
            </p>
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="text-2xl sm:text-3xl font-extrabold font-mono tracking-wider bg-white/15 px-4 py-1.5 rounded-xl">
                {profile?.discount_code}
              </span>
              <span className="text-xs bg-white/15 px-3 py-1 rounded-full font-semibold">
                إجمالي الأوردرات: {stats.totalOrdersCount} أوردر
              </span>
            </div>

            {affiliateShareLink && (
              <div className="pt-1 flex flex-wrap items-center gap-2 text-xs">
                <span className="text-indigo-100 font-semibold">
                  رابط التسويق الخاص بك (Affiliate Link):
                </span>
                <span
                  dir="ltr"
                  className="font-mono bg-black/20 px-2.5 py-1 rounded-lg text-white break-all"
                >
                  {affiliateShareLink}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(affiliateShareLink);
                    setCopiedLink(true);
                    setTimeout(() => setCopiedLink(false), 2000);
                  }}
                  className="inline-flex items-center gap-1 bg-white/15 hover:bg-white/25 text-white px-2.5 py-1 rounded-lg text-[11px] font-bold transition"
                >
                  {copiedLink ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>تم نسخ الرابط</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>نسخ الرابط</span>
                    </>
                  )}
                </button>
              </div>
            )}
          </div>

          <button
            onClick={() => {
              navigator.clipboard.writeText(profile?.discount_code || "");
              setCopiedCode(true);
              setTimeout(() => setCopiedCode(false), 2000);
            }}
            className="flex items-center justify-center gap-2 bg-white text-indigo-700 hover:bg-indigo-50 px-4 py-2.5 rounded-xl font-bold text-sm transition shadow-sm shrink-0 self-start sm:self-center"
          >
            {copiedCode ? (
              <Check className="w-4 h-4" />
            ) : (
              <Copy className="w-4 h-4" />
            )}
            <span>{copiedCode ? "تم نسخ الكود" : "نسخ الكود"}</span>
          </button>
        </div>

        {/* Orders Status Breakdown Bar */}
        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-slate-900 text-sm sm:text-base">
              ملخص حالات الأوردرات ({fromDate} إلى {toDate})
            </h2>
            <span className="text-xs font-semibold text-slate-500">
              الإجمالي الكلي: {stats.totalOrdersCount} أوردر
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
              <span className="text-xs font-semibold text-slate-500">
                الإجمالي الكلي
              </span>
              <p className="text-xl font-extrabold text-slate-900 mt-1">
                {stats.totalOrdersCount}
              </p>
            </div>

            <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-3">
              <span className="text-xs font-semibold text-emerald-700">
                تم التسليم
              </span>
              <p className="text-xl font-extrabold text-emerald-700 mt-1">
                {stats.deliveredCount}
              </p>
            </div>

            <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-3">
              <span className="text-xs font-semibold text-amber-700">
                في الشحن
              </span>
              <p className="text-xl font-extrabold text-amber-700 mt-1">
                {stats.inTransitCount}
              </p>
            </div>

            <div className="bg-rose-50/70 border border-rose-200 rounded-xl p-3">
              <span className="text-xs font-semibold text-rose-700">
                ملغي / مرتجع
              </span>
              <p className="text-xl font-extrabold text-rose-700 mt-1">
                {stats.cancelledOrRefundedCount}
              </p>
            </div>
          </div>
        </div>

        {/* الكروت الستة الأساسية بالترتيب المطلوب */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
          {/* 1. الطلبات */}
          <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <span className="text-sm font-medium text-slate-500">
                الطلبات (الطلبات المسلمة)
              </span>
              <Package className="w-5 h-5 text-indigo-600" />
            </div>
            <p className="text-2xl sm:text-3xl font-extrabold text-slate-900">
              {stats.deliveredCount}
            </p>
            {stats.inTransitCount > 0 && (
              <p className="text-xs text-amber-600 mt-1.5 flex items-center gap-1">
                <Truck className="w-3.5 h-3.5 shrink-0" />
                <span>{stats.inTransitCount} في الشحن</span>
              </p>
            )}
          </div>

          {/* 2. العمولة */}
          <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <span className="text-sm font-medium text-slate-500">
                العمولة (مستحقات العمولات)
              </span>
              <Clock className="w-5 h-5 text-amber-500" />
            </div>
            <p className="text-2xl sm:text-3xl font-extrabold text-amber-600">
              {stats.unpaidComm.toLocaleString()}{" "}
              <span className="text-sm font-medium text-amber-400">ج.م</span>
            </p>
          </div>

          {/* 3. البونص */}
          <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <span className="text-sm font-medium text-slate-500">
                البونص (مستحقات البونص)
              </span>
              <Gift className="w-5 h-5 text-purple-600" />
            </div>
            <p className="text-2xl sm:text-3xl font-extrabold text-purple-600">
              {stats.unpaidBonus.toLocaleString()}{" "}
              <span className="text-sm font-medium text-purple-400">ج.م</span>
            </p>
          </div>

          {/* 4. مكافأة كل 10 */}
          <div className="bg-white p-5 sm:p-6 rounded-2xl border border-violet-200 shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <span className="text-sm font-bold text-violet-900">
                مكافأة كل 10 استخدامات
              </span>
              <Sparkles className="w-5 h-5 text-violet-600" />
            </div>
            <p className="text-2xl sm:text-3xl font-extrabold text-violet-700">
              {stats.usageRewardAmount.toLocaleString()}{" "}
              <span className="text-sm font-medium text-violet-400">ج.م</span>
            </p>
            <p className="text-xs text-violet-700 mt-1.5 font-semibold">
              {stats.usageCompletedTiers} شريحة مكتملة • باقي{" "}
              <span className="font-extrabold">
                {stats.usageRemainingToNextTier}
              </span>{" "}
              استخدام للشريحة الجاية (+100 ج.م)
            </p>
            <p className="text-[11px] text-violet-600/80 mt-1 font-semibold">
              المستحق: {stats.usageEarned.toLocaleString()} ج.م • تم صرفه:{" "}
              {stats.usagePaid.toLocaleString()} ج.م
            </p>
          </div>

          {/* 5. الإجمالي */}
          <div className="bg-white p-5 sm:p-6 rounded-2xl border-2 border-indigo-200 shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <span className="text-sm font-extrabold text-indigo-900">
                الإجمالي (مكافأة 10 + عمولات + بونص)
              </span>
              <Sparkles className="w-5 h-5 text-indigo-600" />
            </div>
            <p className="text-2xl sm:text-3xl font-extrabold text-indigo-700">
              {stats.grandTotal.toLocaleString()}{" "}
              <span className="text-sm font-medium text-indigo-400">ج.م</span>
            </p>
            <p className="text-[11px] text-slate-600 mt-1.5 font-semibold">
              مكافأة 10: {stats.usageRewardAmount.toLocaleString()} + عمولات:{" "}
              {stats.unpaidComm.toLocaleString()} + بونص:{" "}
              {stats.unpaidBonus.toLocaleString()}
            </p>
          </div>

          {/* 6. عمولات تم صرفها + تفصيل إيه اللي اتصرف من الأدمن */}
          <div className="bg-white p-5 sm:p-6 rounded-2xl border border-emerald-200 shadow-sm space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-slate-800">
                إجمالي ما تم صرفه (عمولات + بونص + مكافآت)
              </span>
              <CheckCircle2 className="w-5 h-5 text-emerald-600" />
            </div>
            <p className="text-2xl sm:text-3xl font-extrabold text-emerald-600">
              {stats.totalPaidOut.toLocaleString()}{" "}
              <span className="text-sm font-medium text-emerald-400">ج.م</span>
            </p>
            <div className="pt-2 border-t border-slate-100 text-xs space-y-1 text-slate-600 font-semibold">
              <div className="flex items-center justify-between">
                <span>• مستحقات العمولات المصروفة:</span>
                <span className="font-extrabold text-emerald-700">
                  {stats.paidComm.toLocaleString()} ج.م
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span>• مستحقات البونص المصروفة:</span>
                <span className="font-extrabold text-purple-700">
                  {stats.paidBonus.toLocaleString()} ج.م
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span>• مكافأة كل 10 استخدامات المصروفة:</span>
                <span className="font-extrabold text-violet-700">
                  {stats.paidUsageReward.toLocaleString()} ج.م
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* عمولات متوقعة (قبل التسليم) في الآخر خالص */}
        <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <span className="text-sm font-medium text-slate-500">
              عمولات متوقعة (قبل التسليم)
            </span>
            <Truck className="w-5 h-5 text-sky-600" />
          </div>
          <p className="text-2xl sm:text-3xl font-extrabold text-sky-700">
            {stats.expectedComm.toLocaleString()}{" "}
            <span className="text-sm font-medium text-sky-400">ج.م</span>
          </p>
        </div>

        {/* الهدايا المستلمة خلال الفترة */}
        {rangeGifts.length > 0 && (
          <div className="bg-pink-50/60 border border-pink-200 rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold text-pink-900">
                <Gift className="w-5 h-5 text-pink-600" />
                <h3>هداياك خلال الفترة ({stats.giftsCount} هدية)</h3>
              </div>
              <span className="text-sm font-extrabold text-pink-700">
                إجمالي القيمة: {stats.giftsCost.toLocaleString()} ج.م
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {rangeGifts.map((g) => (
                <div
                  key={g.id}
                  className="bg-white border border-pink-100 rounded-xl p-3 flex items-center justify-between text-sm"
                >
                  <div>
                    <span className="font-bold text-slate-800">
                      {g.description}
                    </span>
                    <span className="text-xs bg-pink-100 text-pink-800 font-bold px-2 py-0.5 rounded-full mx-1.5">
                      ×{g.quantity || 1}
                    </span>
                    <span className="text-xs text-slate-400">
                      ({new Date(g.created_at).toLocaleDateString("ar-EG")})
                    </span>
                  </div>
                  <span className="font-extrabold text-pink-600">
                    {Number(g.cost).toLocaleString()} ج.م
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* البونصات */}
        {rangeBonuses.length > 0 && (
          <div className="bg-purple-50/50 border border-purple-200 rounded-2xl p-5 space-y-3">
            <div className="flex items-center gap-2 font-bold text-purple-900">
              <Gift className="w-5 h-5 text-purple-600" />
              <h3>البونصات الإضافية</h3>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {rangeBonuses.map((b) => (
                <div
                  key={b.id}
                  className="bg-white border border-purple-100 rounded-xl p-3.5 flex items-center justify-between"
                >
                  <div>
                    <p className="font-extrabold text-purple-700 text-base">
                      +{Number(b.amount).toLocaleString()} ج.م
                    </p>
                    <p className="text-xs text-slate-600 mt-0.5">{b.reason}</p>
                  </div>
                  {b.status === "paid" ? (
                    <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2.5 py-1 rounded-full whitespace-nowrap inline-block">
                      تم الصرف
                    </span>
                  ) : (
                    <span className="text-xs font-bold text-amber-600 bg-amber-50 px-2.5 py-1 rounded-full whitespace-nowrap inline-block">
                      مستحق
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* جدول الطلبات */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm max-w-full overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-200 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-bold text-slate-900">
                الطلبات ({visibleOrders.length} / {rangeOrders.length})
              </h2>

              <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5">
                <ArrowUpDown className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                <select
                  value={orderSort}
                  onChange={(e) =>
                    setOrderSort(e.target.value as OrderSortOption)
                  }
                  className="bg-transparent text-xs font-bold text-slate-700 focus:outline-none"
                >
                  <option value="date_desc">الترتيب: الأحدث أولاً</option>
                  <option value="date_asc">الترتيب: الأقدم أولاً</option>
                  <option value="status_delivered_first">
                    تم التسليم أولاً
                  </option>
                  <option value="status_shipping_first">
                    في الشحن أولاً
                  </option>
                  <option value="status_cancelled_first">
                    الملغي / المرتجع أولاً
                  </option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {[
                {
                  key: "all" as const,
                  label: `الكل (${stats.totalOrdersCount})`,
                },
                {
                  key: "paid" as const,
                  label: `تم التسليم (${stats.deliveredCount})`,
                },
                {
                  key: "pending" as const,
                  label: `في الشحن (${stats.shippingCount})`,
                },
                {
                  key: "unfulfilled" as const,
                  label: `بانتظار بوسطة (${stats.unfulfilledCount})`,
                },
                {
                  key: "cancelled_refunded" as const,
                  label: `ملغي / مرتجع (${stats.cancelledOrRefundedCount})`,
                },
              ].map((tab) => (
                <button
                  key={tab.key}
                  onClick={() => setOrderFilter(tab.key)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap ${
                    orderFilter === tab.key
                      ? "bg-indigo-600 text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="w-full max-w-full overflow-x-auto">
            <table className="w-full min-w-[600px] text-sm text-right">
              <thead className="bg-slate-50 text-slate-500 text-xs border-b border-slate-200">
                <tr>
                  <th className="p-3.5 font-semibold whitespace-nowrap">
                    رقم الطلب
                  </th>
                  <th className="p-3.5 font-semibold whitespace-nowrap">
                    التاريخ
                  </th>
                  <th className="p-3.5 font-semibold">المنتجات</th>
                  <th className="p-3.5 font-semibold whitespace-nowrap">
                    عمولتك
                  </th>
                  <th className="p-3.5 font-semibold whitespace-nowrap">
                    حالة الطلب
                  </th>
                  <th className="p-3.5 font-semibold whitespace-nowrap">
                    حالة الصرف
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleOrders.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="p-10 text-center text-slate-400"
                    >
                      لا توجد طلبات مطابقة لهذا الفلتر في الفترة المحددة
                    </td>
                  </tr>
                ) : (
                  visibleOrders.map((o) => (
                    <tr key={o.id} className="hover:bg-slate-50/60">
                      <td className="p-3.5 font-mono font-bold text-slate-900 whitespace-nowrap">
                        {o.order_number}
                      </td>
                      <td className="p-3.5 text-slate-500 text-xs whitespace-nowrap">
                        {new Date(o.created_at).toLocaleDateString("ar-EG", {
                          timeZone: "Africa/Cairo",
                        })}
                      </td>
                      <td className="p-3.5 text-xs text-slate-600 max-w-xs">
                        {(o.items || [])
                          .map((i) => `${i.title} (×${i.quantity})`)
                          .join("، ")}
                      </td>
                      <td className="p-3.5 font-bold text-indigo-600 whitespace-nowrap">
                        {Number(o.commission_amount).toLocaleString()} ج.م
                      </td>
                      <td className="p-3.5 text-xs whitespace-nowrap">
                        {o.status === "paid" ? (
                          <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-700 font-bold whitespace-nowrap inline-block">
                            تم التسليم
                          </span>
                        ) : o.status === "pending" ? (
                          <span className="px-2.5 py-1 rounded-full bg-amber-100 text-amber-700 font-bold whitespace-nowrap inline-block">
                            في الشحن (اتشحن)
                          </span>
                        ) : o.status === "unfulfilled" ? (
                          <span className="px-2.5 py-1 rounded-full bg-sky-100 text-sky-700 font-bold whitespace-nowrap inline-block">
                            بانتظار بوسطة
                          </span>
                        ) : o.status === "cancelled" ? (
                          <span className="px-2.5 py-1 rounded-full bg-rose-100 text-rose-700 font-bold whitespace-nowrap inline-block">
                            ملغي
                          </span>
                        ) : (
                          <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 font-bold whitespace-nowrap inline-block">
                            مرتجع
                          </span>
                        )}
                      </td>
                      <td className="p-3.5 text-xs whitespace-nowrap">
                        {o.status !== "paid" ? (
                          <span className="text-slate-400">—</span>
                        ) : o.payout_status === "paid" ? (
                          <span className="text-emerald-600 font-bold whitespace-nowrap inline-block">
                            تم الصرف
                          </span>
                        ) : (
                          <span className="text-amber-600 font-bold whitespace-nowrap inline-block">
                            بانتظار الصرف
                          </span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </main>

      {/* Modal: بيانات استلام العمولة (حتى 3 وسائل) */}
      {paymentModalOpen && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-lg text-slate-900">
                بيانات استلام العمولة ({paymentMethods.length}/3)
              </h3>
              <button
                onClick={() => setPaymentModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 text-sm font-bold"
              >
                إغلاق
              </button>
            </div>

            <form onSubmit={handleSavePayment} className="space-y-4">
              {paymentMethods.map((pm, idx) => (
                <div
                  key={idx}
                  className="border border-slate-200 rounded-2xl p-4 space-y-3 bg-slate-50/60"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-indigo-700">
                      وسيلة الدفع #{idx + 1}
                    </span>
                    {paymentMethods.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removePaymentMethodRow(idx)}
                        className="text-xs font-bold text-rose-600 hover:underline"
                      >
                        حذف
                      </button>
                    )}
                  </div>

                  <div>
                    <label className="text-xs font-bold text-slate-600">
                      طريقة الاستلام
                    </label>
                    <select
                      value={pm.method}
                      onChange={(e) =>
                        updatePaymentMethodField(
                          idx,
                          "method",
                          e.target.value as PaymentMethodItem["method"]
                        )
                      }
                      className="w-full border border-slate-200 bg-white rounded-xl p-2.5 text-sm mt-1 focus:outline-none focus:border-indigo-500"
                    >
                      <option value="instapay">InstaPay</option>
                      <option value="wallet">
                        محفظة إلكترونية (Wallet Cash)
                      </option>
                      <option value="bank">حساب بنكي</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-xs font-bold text-slate-600">
                      اسم صاحب الحساب
                    </label>
                    <input
                      required
                      value={pm.account_name}
                      onChange={(e) =>
                        updatePaymentMethodField(
                          idx,
                          "account_name",
                          e.target.value
                        )
                      }
                      className="w-full border border-slate-200 bg-white rounded-xl p-2.5 text-sm mt-1 focus:outline-none focus:border-indigo-500"
                      placeholder="الاسم الثلاثي كما هو مسجل"
                    />
                  </div>

                  {pm.method === "instapay" && (
                    <div>
                      <label className="text-xs font-bold text-slate-600">
                        عنوان InstaPay أو رقم الموبايل
                      </label>
                      <input
                        required
                        dir="ltr"
                        value={pm.instapay_address || ""}
                        onChange={(e) =>
                          updatePaymentMethodField(
                            idx,
                            "instapay_address",
                            e.target.value
                          )
                        }
                        className="w-full border border-slate-200 bg-white rounded-xl p-2.5 text-sm mt-1 font-mono text-left focus:outline-none focus:border-indigo-500"
                        placeholder="username@instapay أو 01xxxxxxxxx"
                      />
                    </div>
                  )}

                  {pm.method === "wallet" && (
                    <div>
                      <label className="text-xs font-bold text-slate-600">
                        رقم المحفظة الإلكترونية
                      </label>
                      <input
                        required
                        dir="ltr"
                        value={pm.wallet_phone || ""}
                        onChange={(e) =>
                          updatePaymentMethodField(
                            idx,
                            "wallet_phone",
                            e.target.value
                          )
                        }
                        className="w-full border border-slate-200 bg-white rounded-xl p-2.5 text-sm mt-1 font-mono text-left focus:outline-none focus:border-indigo-500"
                        placeholder="01xxxxxxxxx"
                      />
                    </div>
                  )}

                  {pm.method === "bank" && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="text-xs font-bold text-slate-600">
                          اسم البنك
                        </label>
                        <input
                          required
                          value={pm.bank_name || ""}
                          onChange={(e) =>
                            updatePaymentMethodField(
                              idx,
                              "bank_name",
                              e.target.value
                            )
                          }
                          className="w-full border border-slate-200 bg-white rounded-xl p-2.5 text-sm mt-1 focus:outline-none focus:border-indigo-500"
                          placeholder="البنك الأهلي / CIB..."
                        />
                      </div>
                      <div>
                        <label className="text-xs font-bold text-slate-600">
                          رقم الحساب أو IBAN
                        </label>
                        <input
                          required
                          dir="ltr"
                          value={pm.bank_account || ""}
                          onChange={(e) =>
                            updatePaymentMethodField(
                              idx,
                              "bank_account",
                              e.target.value
                            )
                          }
                          className="w-full border border-slate-200 bg-white rounded-xl p-2.5 text-sm mt-1 font-mono text-left focus:outline-none focus:border-indigo-500"
                        />
                      </div>
                    </div>
                  )}
                </div>
              ))}

              {paymentMethods.length < 3 && (
                <button
                  type="button"
                  onClick={addPaymentMethodRow}
                  className="w-full border border-dashed border-indigo-300 text-indigo-700 hover:bg-indigo-50 py-2 rounded-xl text-xs font-bold transition"
                >
                  + إضافة وسيلة دفع أخرى ({paymentMethods.length}/3)
                </button>
              )}

              <button
                disabled={savingPayment}
                className="w-full bg-indigo-600 hover:bg-indigo-700 text-white py-2.5 rounded-xl font-bold text-sm transition disabled:opacity-50"
              >
                {savingPayment ? "جاري الحفظ..." : "حفظ بيانات الدفع"}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Modal: بيانات شحن الهدايا */}
      {shippingModalOpen && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-lg text-slate-900">
                بيانات شحن الهدايا
              </h3>
              <button
                onClick={() => setShippingModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 text-sm font-bold"
              >
                إغلاق
              </button>
            </div>

            <form onSubmit={handleSaveShipping} className="space-y-3">
              <div>
                <label className="text-xs font-bold text-slate-600">
                  الاسم الكامل للمستلم
                </label>
                <input
                  required
                  value={shippingForm.full_name}
                  onChange={(e) =>
                    setShippingForm({
                      ...shippingForm,
                      full_name: e.target.value,
                    })
                  }
                  className="w-full border border-slate-200 rounded-xl p-2.5 text-sm mt-1 focus:outline-none focus:border-pink-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-600">
                    رقم الموبايل الأساسي (هاتف 1)
                  </label>
                  <input
                    required
                    dir="ltr"
                    value={shippingForm.phone1}
                    onChange={(e) =>
                      setShippingForm({
                        ...shippingForm,
                        phone1: e.target.value,
                      })
                    }
                    className="w-full border border-slate-200 rounded-xl p-2.5 text-sm mt-1 font-mono text-left focus:outline-none focus:border-pink-500"
                    placeholder="01xxxxxxxxx"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-600">
                    رقم موبايل إضافي (هاتف 2)
                  </label>
                  <input
                    required
                    dir="ltr"
                    value={shippingForm.phone2}
                    onChange={(e) =>
                      setShippingForm({
                        ...shippingForm,
                        phone2: e.target.value,
                      })
                    }
                    className="w-full border border-slate-200 rounded-xl p-2.5 text-sm mt-1 font-mono text-left focus:outline-none focus:border-pink-500"
                    placeholder="01xxxxxxxxx"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-600">
                    المحافظة
                  </label>
                  <select
                    required
                    value={shippingForm.city}
                    onChange={(e) =>
                      setShippingForm({ ...shippingForm, city: e.target.value })
                    }
                    className="w-full border border-slate-200 rounded-xl p-2.5 text-sm mt-1 bg-white focus:outline-none focus:border-pink-500"
                  >
                    <option value="">اختر المحافظة</option>
                    {EGYPT_GOVERNORATES.map((gov) => (
                      <option key={gov} value={gov}>
                        {gov}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-600">
                    المنطقة / الحي
                  </label>
                  <input
                    value={shippingForm.area || ""}
                    onChange={(e) =>
                      setShippingForm({ ...shippingForm, area: e.target.value })
                    }
                    className="w-full border border-slate-200 rounded-xl p-2.5 text-sm mt-1 focus:outline-none focus:border-pink-500"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-600">
                  العنوان بالتفصيل
                </label>
                <textarea
                  required
                  rows={2}
                  value={shippingForm.address}
                  onChange={(e) =>
                    setShippingForm({
                      ...shippingForm,
                      address: e.target.value,
                    })
                  }
                  className="w-full border border-slate-200 rounded-xl p-2.5 text-sm mt-1 focus:outline-none focus:border-pink-500"
                  placeholder="الشارع، رقم العقار، الدور، الشقة..."
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-600">
                  علامة مميزة (اختياري)
                </label>
                <input
                  value={shippingForm.landmark || ""}
                  onChange={(e) =>
                    setShippingForm({
                      ...shippingForm,
                      landmark: e.target.value,
                    })
                  }
                  className="w-full border border-slate-200 rounded-xl p-2.5 text-sm mt-1 focus:outline-none focus:border-pink-500"
                />
              </div>

              <button
                disabled={savingShipping}
                className="w-full bg-pink-600 hover:bg-pink-700 text-white py-2.5 rounded-xl font-bold text-sm transition disabled:opacity-50"
              >
                {savingShipping ? "جاري الحفظ..." : "حفظ بيانات الشحن"}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}