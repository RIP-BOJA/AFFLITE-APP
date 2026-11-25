"use client";

import { useEffect, useState, useMemo, useCallback } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { BOSTA_GOVERNORATES } from "@/lib/bostaGovernorates";
import {
  Copy,
  Check,
  LogOut,
  ShoppingBag,
  Clock,
  CheckCircle2,
  Calendar,
  Tag,
  Package,
  Gift,
  Truck,
  Megaphone,
  CreditCard,
  MapPin,
  X,
  MessageCircle,
  Sparkles,
} from "lucide-react";

type PaymentMethodItem = {
  method: "instapay" | "wallet" | "bank";
  account_name: string;
  instapay_address?: string;
  wallet_phone?: string;
  bank_name?: string;
  bank_account?: string;
};

type PaymentInfo = PaymentMethodItem[] | PaymentMethodItem | null;

type ShippingInfo = {
  full_name: string;
  phone1: string;
  phone2: string;
  city: string;
  area?: string;
  address: string;
  landmark?: string;
};

type OrderItem = { title: string; quantity: number; price: string };
type AffiliateOrder = {
  id: string;
  order_number: string;
  items: OrderItem[];
  total_price: number;
  commission_amount: number;
  status: "unfulfilled" | "pending" | "paid" | "cancelled" | "refunded";
  payout_status: "unpaid" | "paid";
  created_at: string;
};

type AffiliateBonus = {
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

type Announcement = {
  id: string;
  title: string;
  message: string;
};

const WHATSAPP_NUMBER = "201270187529";
const WHATSAPP_DEFAULT_TEXT = encodeURIComponent(
  "مرحباً بفريق دعم EZE-HEALTH، أحتاج مساعدة بخصوص حساب المسوّق."
);

const USAGE_TIER_STEP = 10;
const USAGE_TIER_REWARD = 100;

const EGYPTIAN_BANKS = [
  "البنك الأهلي المصري (NBE)",
  "بنك مصر (Banque Misr)",
  "البنك التجاري الدولي (CIB)",
  "بنك قطر الوطني الأهلي (QNB)",
  "بنك القاهرة (Banque du Caire)",
  "بنك الإسكندرية (ALEXBANK)",
  "البنك العربي الأفريقي الدولي (AAIB)",
  "بنك أبو ظبي الأول مصر (FABMISR)",
  "مصرف أبو ظبي الإسلامي (ADIB)",
  "بنك HSBC مصر",
  "بنك المشرق (Mashreq)",
  "بنك كريدي أجريكول مصر",
  "بنك الإمارات دبي الوطني (Emirates NBD)",
  "بنك فيصل الإسلامي المصري",
  "البنك العربي (Arab Bank)",
  "بنك سايب (saib)",
  "بنك التعمير والإسكان (HDB)",
  "بنك قناة السويس",
  "المصرف المتحد (The United Bank)",
  "بنك البركة مصر",
  "بنك الكويت الوطني مصر (NBK)",
  "البنك الأهلي الكويتي مصر (ABK)",
  "البنك المصري لتنمية الصادرات (EBank)",
  "البريد المصري (Egypt Post)",
  "بنك آخر",
];

const STATUS_MAP: Record<string, { label: string; cls: string }> = {
  unfulfilled: {
    label: "في الشحن (اتشحن)",
    cls: "bg-amber-50 text-amber-700 border-amber-200",
  },
  pending: {
    label: "في الشحن (اتشحن)",
    cls: "bg-amber-50 text-amber-700 border-amber-200",
  },
  paid: {
    label: "تم التسليم",
    cls: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  cancelled: {
    label: "ملغي",
    cls: "bg-rose-50 text-rose-700 border-rose-200",
  },
  refunded: {
    label: "مرتجع",
    cls: "bg-slate-100 text-slate-600 border-slate-200",
  },
};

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

function normalizePaymentMethods(info: PaymentInfo): PaymentMethodItem[] {
  if (!info) return [];
  if (Array.isArray(info)) return info.slice(0, 3);
  return [info];
}

function isValidElevenDigitPhone(value: string): boolean {
  return /^\d{11}$/.test(value.trim());
}

export default function AffiliateDashboard() {
  const router = useRouter();
  const supabase = createClient();

  const [profile, setProfile] = useState<{
    name: string;
    discount_code: string;
    commission_rate: number;
    affiliate_link?: string | null;
    payment_info?: PaymentInfo;
    shipping_info?: ShippingInfo | null;
  } | null>(null);
  const [orders, setOrders] = useState<AffiliateOrder[]>([]);
  const [bonuses, setBonuses] = useState<AffiliateBonus[]>([]);
  const [gifts, setGifts] = useState<AffiliateGift[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);

  const [fromDate, setFromDate] = useState(() => getCairoMonthStartString());
  const [toDate, setToDate] = useState(() => getCairoTodayString());

  const isInDateRange = useCallback(
    (dateStr: string) => {
      const day = toCairoDateStr(dateStr);
      return (!fromDate || day >= fromDate) && (!toDate || day <= toDate);
    },
    [fromDate, toDate]
  );

  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [copied, setCopied] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [loading, setLoading] = useState(true);

  const effectiveAffiliateLink =
    profile?.affiliate_link ||
    (profile?.discount_code
      ? `https://eze-health.com/discount/${profile.discount_code}`
      : "");

  const savedPaymentMethods = useMemo(
    () => normalizePaymentMethods(profile?.payment_info ?? null),
    [profile?.payment_info]
  );

  const [payModalOpen, setPayModalOpen] = useState(false);
  const [enabledMethods, setEnabledMethods] = useState<{
    instapay: boolean;
    wallet: boolean;
    bank: boolean;
  }>({
    instapay: true,
    wallet: false,
    bank: false,
  });
  const [instapayData, setInstapayData] = useState({
    account_name: "",
    instapay_address: "",
  });
  const [walletData, setWalletData] = useState({
    account_name: "",
    wallet_phone: "",
  });
  const [bankData, setBankData] = useState({
    account_name: "",
    bank_name: EGYPTIAN_BANKS[0],
    bank_account: "",
  });
  const [savingPay, setSavingPay] = useState(false);

  const [shipModalOpen, setShipModalOpen] = useState(false);
  const [shipForm, setShipForm] = useState<ShippingInfo>({
    full_name: "",
    phone1: "",
    phone2: "",
    city: BOSTA_GOVERNORATES[0],
    area: "",
    address: "",
    landmark: "",
  });
  const [savingShip, setSavingShip] = useState(false);

  const hydratePaymentForm = useCallback((info: PaymentInfo) => {
    const list = normalizePaymentMethods(info);
    const insta = list.find((m) => m.method === "instapay");
    const wallet = list.find((m) => m.method === "wallet");
    const bank = list.find((m) => m.method === "bank");

    setInstapayData({
      account_name: insta?.account_name || "",
      instapay_address: insta?.instapay_address || "",
    });
    setWalletData({
      account_name: wallet?.account_name || "",
      wallet_phone: wallet?.wallet_phone || "",
    });
    setBankData({
      account_name: bank?.account_name || "",
      bank_name: bank?.bank_name || EGYPTIAN_BANKS[0],
      bank_account: bank?.bank_account || "",
    });

    if (list.length > 0) {
      setEnabledMethods({
        instapay: Boolean(insta),
        wallet: Boolean(wallet),
        bank: Boolean(bank),
      });
    } else {
      setEnabledMethods({ instapay: true, wallet: false, bank: false });
    }
  }, []);

  const hydrateShippingForm = useCallback(
    (ship: ShippingInfo | null | undefined, fallbackName?: string) => {
      const matchedCity =
        ship?.city && BOSTA_GOVERNORATES.includes(ship.city)
          ? ship.city
          : BOSTA_GOVERNORATES[0];

      setShipForm({
        full_name: ship?.full_name || fallbackName || "",
        phone1: ship?.phone1 || "",
        phone2: ship?.phone2 || "",
        city: matchedCity,
        area: ship?.area || "",
        address: ship?.address || "",
        landmark: ship?.landmark || "",
      });
    },
    []
  );

  useEffect(() => {
    async function loadData() {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return router.push("/login");

      let allOrders: AffiliateOrder[] = [];
      let from = 0;
      const step = 1000;
      while (true) {
        const { data: batch, error: ordErr } = await supabase
          .from("affiliate_orders")
          .select("*")
          .order("created_at", { ascending: false })
          .range(from, from + step - 1);

        if (ordErr || !batch || batch.length === 0) break;
        allOrders = allOrders.concat(batch as AffiliateOrder[]);
        if (batch.length < step) break;
        from += step;
      }

      const [{ data: aff }, { data: bon }, { data: gft }, { data: ann }] =
        await Promise.all([
          supabase
            .from("affiliates")
            .select(
              "name, discount_code, commission_rate, payment_info, shipping_info, affiliate_link"
            )
            .eq("id", user.id)
            .single(),
          supabase
            .from("affiliate_bonuses")
            .select("*")
            .eq("affiliate_id", user.id)
            .order("created_at", { ascending: false }),
          supabase
            .from("affiliate_gifts")
            .select("*")
            .eq("affiliate_id", user.id)
            .order("created_at", { ascending: false }),
          supabase
            .from("announcements")
            .select("id, title, message")
            .eq("is_active", true)
            .order("updated_at", { ascending: false })
            .limit(5),
        ]);

      setProfile(aff);
      hydratePaymentForm(aff?.payment_info ?? null);
      hydrateShippingForm(aff?.shipping_info, aff?.name);
      setOrders(allOrders);
      setBonuses((bon as AffiliateBonus[]) || []);
      setGifts((gft as AffiliateGift[]) || []);
      setAnnouncements((ann as Announcement[]) || []);
      setLoading(false);
    }
    loadData();
  }, [router, supabase, hydratePaymentForm, hydrateShippingForm]);

  const monthOrders = useMemo(
    () => orders.filter((o) => isInDateRange(o.created_at)),
    [orders, isInDateRange]
  );

  const monthBonuses = useMemo(
    () => bonuses.filter((b) => isInDateRange(b.created_at)),
    [bonuses, isInDateRange]
  );

  const monthGifts = useMemo(
    () => gifts.filter((g) => isInDateRange(g.created_at)),
    [gifts, isInDateRange]
  );

  const filteredOrders = useMemo(() => {
    if (statusFilter === "all") return monthOrders;
    if (statusFilter === "shipping") {
      return monthOrders.filter(
        (o) => o.status === "pending" || o.status === "unfulfilled"
      );
    }
    if (statusFilter === "cancelled_refunded") {
      return monthOrders.filter(
        (o) => o.status === "cancelled" || o.status === "refunded"
      );
    }
    return monthOrders.filter((o) => o.status === statusFilter);
  }, [monthOrders, statusFilter]);

  const stats = useMemo(() => {
    const delivered = monthOrders.filter((o) => o.status === "paid");
    const inTransit = monthOrders.filter(
      (o) => o.status === "pending" || o.status === "unfulfilled"
    );
    const cancelledOrRefunded = monthOrders.filter(
      (o) => o.status === "cancelled" || o.status === "refunded"
    );

    const paidComm = delivered
      .filter((o) => o.payout_status === "paid")
      .reduce((s, o) => s + Number(o.commission_amount), 0);
    const unpaidComm = delivered
      .filter((o) => o.payout_status === "unpaid")
      .reduce((s, o) => s + Number(o.commission_amount), 0);

    const rate = Number(profile?.commission_rate || 0);
    const pendingComm = inTransit.reduce(
      (s, o) => s + Number(((Number(o.total_price) * rate) / 100).toFixed(2)),
      0
    );

    const paidBonuses = monthBonuses
      .filter((b) => b.status === "paid")
      .reduce((s, b) => s + Number(b.amount), 0);
    const unpaidBonuses = monthBonuses
      .filter((b) => b.status === "unpaid")
      .reduce((s, b) => s + Number(b.amount), 0);

    const usageCount = monthOrders.length;
    const completedTiers = Math.floor(usageCount / USAGE_TIER_STEP);
    const usageReward = completedTiers * USAGE_TIER_REWARD;
    const remainderInTier = usageCount % USAGE_TIER_STEP;
    const remainingForNextTier =
      remainderInTier === 0 ? USAGE_TIER_STEP : USAGE_TIER_STEP - remainderInTier;
    const totalUnpaidDue = usageReward + unpaidComm + unpaidBonuses;

    return {
      usageCount,
      completedTiers,
      usageReward,
      remainingForNextTier,
      totalUnpaidDue,
      deliveredCount: delivered.length,
      inTransitCount: inTransit.length,
      cancelledOrRefundedCount: cancelledOrRefunded.length,
      paidComm,
      unpaidComm,
      paidBonuses,
      unpaidBonuses,
      pendingComm,
    };
  }, [monthOrders, monthBonuses, profile?.commission_rate]);

  async function handleSavePaymentInfo(e: React.FormEvent) {
    e.preventDefault();
    const methodsToSave: PaymentMethodItem[] = [];

    if (enabledMethods.instapay) {
      const addr = instapayData.instapay_address.trim();
      if (!addr || !instapayData.account_name.trim()) {
        alert(
          "يرجى إدخال عنوان/رقم InstaPay واسم صاحب الحساب الذي يظهر لنا عند التحويل"
        );
        return;
      }
      if (/^\d+$/.test(addr) && !isValidElevenDigitPhone(addr)) {
        alert(
          `⚠️ رقم هاتف InstaPay غير صحيح (أدخلت ${addr.length} رقم).\nيرجى التأكد أن رقم الهاتف مكون من 11 رقم بالضبط.`
        );
        return;
      }
      methodsToSave.push({
        method: "instapay",
        account_name: instapayData.account_name.trim(),
        instapay_address: addr,
      });
    }

    if (enabledMethods.wallet) {
      const walletPhone = walletData.wallet_phone.trim();
      if (!walletPhone || !walletData.account_name.trim()) {
        alert(
          "يرجى إدخال رقم المحفظة واسم صاحب الحساب الذي يظهر لنا عند التحويل"
        );
        return;
      }
      if (!isValidElevenDigitPhone(walletPhone)) {
        alert(
          `⚠️ رقم المحفظة الإلكترونية غير صحيح (أدخلت ${walletPhone.length} رقم).\nيرجى التأكد أن رقم المحفظة مكون من 11 رقم بالضبط.`
        );
        return;
      }
      methodsToSave.push({
        method: "wallet",
        account_name: walletData.account_name.trim(),
        wallet_phone: walletPhone,
      });
    }

    if (enabledMethods.bank) {
      if (
        !bankData.bank_account.trim() ||
        !bankData.account_name.trim()
      ) {
        alert(
          "يرجى إدخال رقم الحساب البنكي واسم صاحب الحساب الذي يظهر لنا عند التحويل"
        );
        return;
      }
      methodsToSave.push({
        method: "bank",
        account_name: bankData.account_name.trim(),
        bank_name: bankData.bank_name,
        bank_account: bankData.bank_account.trim(),
      });
    }

    if (methodsToSave.length === 0) {
      alert("اختر وسيلة استلام واحدة على الأقل (حتى 3 وسائل)");
      return;
    }

    setSavingPay(true);
    try {
      const res = await fetch("/api/affiliate/payment-info", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ payment_info: methodsToSave }),
      });
      if (res.ok) {
        setProfile((prev) =>
          prev ? { ...prev, payment_info: methodsToSave } : prev
        );
        setPayModalOpen(false);
        alert("تم حفظ وسائل استلام العمولة بنجاح!");
      } else {
        alert("حدث خطأ أثناء الحفظ");
      }
    } finally {
      setSavingPay(false);
    }
  }

  async function handleSaveShippingInfo(e: React.FormEvent) {
    e.preventDefault();
    const p1 = shipForm.phone1.trim();
    const p2 = shipForm.phone2.trim();
    const areaTrimmed = (shipForm.area || "").trim();

    if (
      !shipForm.full_name.trim() ||
      !p1 ||
      !p2 ||
      !shipForm.city.trim() ||
      !areaTrimmed ||
      !shipForm.address.trim()
    ) {
      alert(
        "يرجى إدخال الاسم ورقمين الهاتف والمدينة والمنطقة والعنوان بالتفصيل"
      );
      return;
    }

    if (!isValidElevenDigitPhone(p1)) {
      alert(
        `⚠️ رقم الهاتف الأول غير صحيح (أدخلت ${p1.length} رقم).\nيرجى التأكد أن رقم الهاتف مكون من 11 رقم بالضبط.`
      );
      return;
    }

    if (!isValidElevenDigitPhone(p2)) {
      alert(
        `⚠️ رقم الهاتف الثاني غير صحيح (أدخلت ${p2.length} رقم).\nيرجى التأكد أن رقم الهاتف مكون من 11 رقم بالضبط.`
      );
      return;
    }

    setSavingShip(true);
    try {
      const payload: ShippingInfo = {
        full_name: shipForm.full_name.trim(),
        phone1: p1,
        phone2: p2,
        city: shipForm.city.trim(),
        area: areaTrimmed,
        address: shipForm.address.trim(),
        landmark: (shipForm.landmark || "").trim(),
      };
      const res = await fetch("/api/affiliate/shipping-info", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ shipping_info: payload }),
      });
      const data = await res.json();
      if (res.ok) {
        setProfile((prev) => (prev ? { ...prev, shipping_info: payload } : prev));
        setShipModalOpen(false);
        alert("تم حفظ بيانات شحن الهدايا بنجاح!");
      } else {
        alert(data.error || "حدث خطأ أثناء حفظ بيانات الشحن");
      }
    } finally {
      setSavingShip(false);
    }
  }

  function copyCode() {
    if (!profile?.discount_code) return;
    navigator.clipboard.writeText(profile.discount_code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  async function handleLogout() {
    await supabase.auth.signOut();
    router.push("/login");
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-slate-500 font-medium">
        جاري تحميل بياناتك...
      </div>
    );
  }

  const whatsappUrl = `https://wa.me/${WHATSAPP_NUMBER}?text=${WHATSAPP_DEFAULT_TEXT}`;
  const ship = profile?.shipping_info;

  return (
    <div dir="rtl" className="min-h-screen bg-slate-50 pb-20 sm:pb-8">
      {/* Top Navbar */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-3 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="/logo.png"
              alt="EZE-HEALTH"
              className="h-8 sm:h-9 w-auto object-contain shrink-0"
            />
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                أهلاً، {profile?.name}
              </h1>
              <p className="text-[11px] sm:text-xs text-slate-500">
                نسبة العمولة: {profile?.commission_rate}%
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 w-full sm:w-auto sm:flex sm:flex-wrap sm:items-center sm:justify-end">
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-center gap-1.5 bg-green-600 hover:bg-green-700 text-white px-3 py-1.5 rounded-xl text-xs font-bold transition shadow-sm"
            >
              <MessageCircle className="w-4 h-4 shrink-0" />
              <span>واتساب</span>
            </a>

            <button
              onClick={() => {
                hydrateShippingForm(profile?.shipping_info, profile?.name);
                setShipModalOpen(true);
              }}
              className="flex items-center justify-center gap-1.5 bg-pink-50 hover:bg-pink-100 text-pink-700 border border-pink-200 px-3 py-1.5 rounded-xl text-xs font-bold transition"
            >
              <MapPin className="w-4 h-4 shrink-0" />
              <span>{ship?.address ? "عنوان الهدايا" : "بيانات الشحن"}</span>
            </button>

            <button
              onClick={() => {
                hydratePaymentForm(profile?.payment_info ?? null);
                setPayModalOpen(true);
              }}
              className="flex items-center justify-center gap-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 px-3 py-1.5 rounded-xl text-xs font-bold transition"
            >
              <CreditCard className="w-4 h-4 shrink-0" />
              <span>
                {savedPaymentMethods.length > 0
                  ? `الدفع (${savedPaymentMethods.length}/3)`
                  : "بيانات الدفع"}
              </span>
            </button>

            <button
              onClick={handleLogout}
              className="flex items-center justify-center gap-1 text-slate-500 hover:text-rose-600 hover:bg-rose-50 border border-slate-200 sm:border-0 px-3 py-1.5 sm:p-2 rounded-xl transition shrink-0 text-xs font-bold"
              title="تسجيل الخروج"
            >
              <LogOut className="w-4 h-4 sm:w-5 sm:h-5" />
              <span className="sm:hidden">خروج</span>
            </button>

            <div className="col-span-2 sm:col-span-1 flex items-center gap-1.5 bg-slate-100 px-2.5 py-1.5 rounded-xl border border-slate-200 text-[11px] sm:text-xs w-full sm:w-auto justify-between sm:justify-start">
              <div className="flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                <span className="text-slate-500 font-bold">من</span>
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="bg-transparent font-semibold text-slate-700 focus:outline-none w-[104px] sm:w-auto"
                />
              </div>
              <div className="flex items-center gap-1">
                <span className="text-slate-500 font-bold">إلى</span>
                <input
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="bg-transparent font-semibold text-slate-700 focus:outline-none w-[104px] sm:w-auto"
                />
              </div>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-5 sm:py-8 space-y-5 sm:space-y-6">
        {/* Pinned Announcements Banners */}
        {announcements.length > 0 && (
          <div className="space-y-3">
            {announcements.map((ann) => (
              <div
                key={ann.id}
                className="bg-amber-50 border-2 border-amber-300 rounded-2xl p-4 sm:p-5 flex items-start gap-3 sm:gap-4 shadow-sm"
              >
                <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-amber-400/20 text-amber-700 flex items-center justify-center shrink-0">
                  <Megaphone className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="font-extrabold text-amber-950 text-sm sm:text-base">
                    {ann.title}
                  </h2>
                  <p className="text-xs sm:text-sm text-amber-900 mt-1 whitespace-pre-line leading-relaxed">
                    {ann.message}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Discount Code & Affiliate Link Banner */}
        <div className="bg-gradient-to-l from-indigo-600 to-violet-600 rounded-2xl p-4 sm:p-6 text-white shadow-lg shadow-indigo-500/20 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3 sm:gap-4 min-w-0">
            <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl bg-white/15 backdrop-blur flex items-center justify-center shrink-0">
              <Tag className="w-5 h-5 sm:w-6 sm:h-6 text-white" />
            </div>
            <div className="min-w-0">
              <p className="text-indigo-100 text-xs sm:text-sm">
                كود الخصم الخاص بك
              </p>
              <div className="flex flex-wrap items-center gap-2 mt-0.5">
                <p className="text-xl sm:text-2xl font-extrabold tracking-wider font-mono">
                  {profile?.discount_code || "—"}
                </p>
                <span className="bg-white/20 text-white text-[11px] sm:text-xs font-bold px-2.5 py-1 rounded-full">
                  إجمالي الأوردرات: {stats.usageCount} أوردر
                </span>
              </div>
            </div>
          </div>

          <button
            onClick={copyCode}
            className="w-full sm:w-auto flex items-center justify-center gap-2 bg-white text-indigo-700 hover:bg-indigo-50 px-5 py-2.5 rounded-xl font-bold text-sm transition shadow-sm"
          >
            {copied ? (
              <>
                <Check className="w-4 h-4 text-emerald-600" />
                تم النسخ بنجاح
              </>
            ) : (
              <>
                <Copy className="w-4 h-4" />
                نسخ الكود
              </>
            )}
          </button>

          {effectiveAffiliateLink && (
            <div className="w-full pt-4 mt-2 border-t border-white/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-indigo-100 text-xs">
                  رابط التسويق الخاص بك (Affiliate Link)
                </p>
                <p
                  dir="ltr"
                  className="text-xs sm:text-sm font-mono text-white break-all sm:truncate max-w-md mt-0.5 text-left"
                >
                  {effectiveAffiliateLink}
                </p>
              </div>
              <button
                onClick={() => {
                  navigator.clipboard.writeText(effectiveAffiliateLink);
                  setCopiedLink(true);
                  setTimeout(() => setCopiedLink(false), 2000);
                }}
                className="w-full sm:w-auto flex items-center justify-center gap-2 bg-white/15 hover:bg-white/25 text-white px-4 py-2 rounded-xl font-bold text-xs transition shrink-0"
              >
                {copiedLink ? (
                  <Check className="w-4 h-4 text-emerald-300" />
                ) : (
                  <Copy className="w-4 h-4" />
                )}
                {copiedLink ? "تم نسخ الرابط" : "نسخ الرابط"}
              </button>
            </div>
          )}
        </div>

        {/* Orders Status Breakdown Bar */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-bold text-slate-900 text-sm sm:text-base">
              ملخص حالات الأوردرات ({fromDate} إلى {toDate})
            </h2>
            <span className="text-xs font-bold text-slate-500">
              الإجمالي الكلي: {stats.usageCount} أوردر
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
              <span className="text-[11px] font-semibold text-slate-500">
                الإجمالي الكلي
              </span>
              <p className="text-xl font-extrabold text-slate-900 mt-0.5">
                {stats.usageCount}
              </p>
            </div>

            <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-3">
              <span className="text-[11px] font-semibold text-emerald-800">
                تم التسليم
              </span>
              <p className="text-xl font-extrabold text-emerald-700 mt-0.5">
                {stats.deliveredCount}
              </p>
            </div>

            <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-3">
              <span className="text-[11px] font-semibold text-amber-800">
                في الشحن
              </span>
              <p className="text-xl font-extrabold text-amber-700 mt-0.5">
                {stats.inTransitCount}
              </p>
            </div>

            <div className="bg-rose-50/70 border border-rose-200 rounded-xl p-3">
              <span className="text-[11px] font-semibold text-rose-800">
                ملغي / مرتجع
              </span>
              <p className="text-xl font-extrabold text-rose-700 mt-0.5">
                {stats.cancelledOrRefundedCount}
              </p>
            </div>
          </div>
        </div>

        {/* Saved Shipping Info Summary */}
        {ship?.address && (
          <div className="bg-white rounded-2xl border border-pink-200 p-4 sm:p-5 shadow-sm space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold text-slate-900 text-sm">
                <MapPin className="w-4 h-4 text-pink-600" />
                <span>بيانات شحن الهدايا المسجلة</span>
              </div>
              <button
                onClick={() => {
                  hydrateShippingForm(profile?.shipping_info, profile?.name);
                  setShipModalOpen(true);
                }}
                className="text-xs font-bold text-pink-700 hover:underline"
              >
                تعديل العنوان
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs text-slate-700 pt-1">
              <div>
                <span className="text-slate-400">الاسم: </span>
                <span className="font-bold">{ship.full_name}</span>
              </div>
              <div>
                <span className="text-slate-400">الهاتف 1: </span>
                <span className="font-mono font-bold" dir="ltr">
                  {ship.phone1}
                </span>
              </div>
              <div>
                <span className="text-slate-400">الهاتف 2: </span>
                <span className="font-mono font-bold" dir="ltr">
                  {ship.phone2}
                </span>
              </div>
              <div>
                <span className="text-slate-400">المحافظة / المنطقة: </span>
                <span className="font-bold">
                  {ship.city}
                  {ship.area ? ` — ${ship.area}` : ""}
                </span>
              </div>
              <div className="sm:col-span-2 lg:col-span-3">
                <span className="text-slate-400">العنوان بالتفصيل: </span>
                <span className="font-bold">{ship.address}</span>
              </div>
              {ship.landmark && (
                <div>
                  <span className="text-slate-400">علامة مميزة: </span>
                  <span className="font-bold">{ship.landmark}</span>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Saved Payment Methods Summary */}
        {savedPaymentMethods.length > 0 && (
          <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold text-slate-900 text-sm">
                <CreditCard className="w-4 h-4 text-emerald-600" />
                <span>
                  وسائل استلام العمولة المسجلة ({savedPaymentMethods.length}/3)
                </span>
              </div>
              <button
                onClick={() => {
                  hydratePaymentForm(profile?.payment_info ?? null);
                  setPayModalOpen(true);
                }}
                className="text-xs font-bold text-emerald-700 hover:underline"
              >
                تعديل الوسائل
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {savedPaymentMethods.map((item, idx) => (
                <div
                  key={`${item.method}-${idx}`}
                  className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 text-xs space-y-1"
                >
                  <p className="font-extrabold text-slate-900">
                    {item.method === "instapay"
                      ? "InstaPay"
                      : item.method === "wallet"
                      ? "محفظة إلكترونية"
                      : "حساب بنكي"}
                  </p>
                  <p className="text-slate-600">
                    اسم صاحب الحساب:{" "}
                    <span className="font-bold">{item.account_name}</span>
                  </p>
                  {item.method === "instapay" && (
                    <p className="font-mono text-slate-700" dir="ltr">
                      {item.instapay_address}
                    </p>
                  )}
                  {item.method === "wallet" && (
                    <p className="font-mono text-slate-700" dir="ltr">
                      {item.wallet_phone}
                    </p>
                  )}
                  {item.method === "bank" && (
                    <p className="text-slate-700">
                      {item.bank_name} —{" "}
                      <span className="font-mono">{item.bank_account}</span>
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs sm:text-sm font-medium text-slate-500">
                الطلبات المسلمة
              </span>
              <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                <ShoppingBag className="w-5 h-5" />
              </div>
            </div>
            <p className="text-2xl sm:text-3xl font-extrabold text-slate-900">
              {stats.deliveredCount}
            </p>
            {stats.inTransitCount > 0 && (
              <p className="text-xs text-amber-600 mt-1 flex items-center gap-1">
                <Truck className="w-3.5 h-3.5" />
                {stats.inTransitCount} في الشحن
              </p>
            )}
          </div>

          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs sm:text-sm font-medium text-slate-500">
                مكافأة كل 10 استخدامات
              </span>
              <div className="w-9 h-9 rounded-xl bg-violet-50 text-violet-600 flex items-center justify-center">
                <Sparkles className="w-5 h-5" />
              </div>
            </div>
            <p className="text-2xl sm:text-3xl font-extrabold text-violet-700">
              {stats.usageReward.toLocaleString()}{" "}
              <span className="text-sm font-medium text-violet-400">ج.م</span>
            </p>
            <p className="text-[11px] text-slate-500 mt-1">
              {stats.completedTiers} شريحة مكتملة • باقي{" "}
              <span className="font-bold text-violet-700">
                {stats.remainingForNextTier}
              </span>{" "}
              استخدام للشريحة الجاية (+100 ج.م)
            </p>
          </div>

          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs sm:text-sm font-medium text-slate-500">
                مستحقات العمولات
              </span>
              <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
                <Clock className="w-5 h-5" />
              </div>
            </div>
            <p className="text-2xl sm:text-3xl font-extrabold text-amber-600">
              {stats.unpaidComm.toLocaleString()}{" "}
              <span className="text-sm font-medium text-amber-400">ج.م</span>
            </p>
          </div>

          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs sm:text-sm font-medium text-slate-500">
                مستحقات البونص
              </span>
              <div className="w-9 h-9 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center">
                <Gift className="w-5 h-5" />
              </div>
            </div>
            <p className="text-2xl sm:text-3xl font-extrabold text-purple-600">
              {stats.unpaidBonuses.toLocaleString()}{" "}
              <span className="text-sm font-medium text-purple-400">ج.م</span>
            </p>
            {stats.paidBonuses > 0 && (
              <p className="text-xs text-emerald-600 font-bold mt-1">
                تم صرف بونص: {stats.paidBonuses.toLocaleString()} ج.م
              </p>
            )}
          </div>

          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-indigo-200 shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs sm:text-sm font-medium text-slate-500">
                إجمالي (مكافأة 10 + عمولات + بونص)
              </span>
              <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                <Sparkles className="w-5 h-5" />
              </div>
            </div>
            <p className="text-2xl sm:text-3xl font-extrabold text-indigo-700">
              {stats.totalUnpaidDue.toLocaleString()}{" "}
              <span className="text-sm font-medium text-indigo-400">ج.م</span>
            </p>
            <p className="text-[11px] text-slate-500 mt-1">
              مكافأة 10: {stats.usageReward.toLocaleString()} + عمولات:{" "}
              {stats.unpaidComm.toLocaleString()} + بونص:{" "}
              {stats.unpaidBonuses.toLocaleString()}
            </p>
          </div>

          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs sm:text-sm font-medium text-slate-500">
                عمولات تم صرفها
              </span>
              <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                <CheckCircle2 className="w-5 h-5" />
              </div>
            </div>
            <p className="text-2xl sm:text-3xl font-extrabold text-emerald-600">
              {stats.paidComm.toLocaleString()}{" "}
              <span className="text-sm font-medium text-emerald-400">ج.م</span>
            </p>
          </div>

          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-sm sm:col-span-2 lg:col-span-3">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs sm:text-sm font-medium text-slate-500">
                عمولات متوقعة (قبل التسليم)
              </span>
              <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                <Truck className="w-5 h-5" />
              </div>
            </div>
            <p className="text-2xl sm:text-3xl font-extrabold text-slate-700">
              {stats.pendingComm.toLocaleString()}{" "}
              <span className="text-sm font-medium text-slate-400">ج.م</span>
            </p>
          </div>
        </div>

        {/* Bonuses Section */}
        {monthBonuses.length > 0 && (
          <div className="bg-purple-50/70 rounded-2xl border border-purple-200 p-4 sm:p-5 space-y-3">
            <div className="flex items-center gap-2 text-purple-900 font-bold text-sm sm:text-base">
              <Gift className="w-5 h-5 text-purple-600" />
              <h2>البونص والحوافز خلال الفترة ({monthBonuses.length})</h2>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {monthBonuses.map((b) => (
                <div
                  key={b.id}
                  className="bg-white p-4 rounded-xl border border-purple-100 flex items-center justify-between gap-3"
                >
                  <div>
                    <p className="font-extrabold text-purple-700 text-base">
                      +{Number(b.amount).toLocaleString()} ج.م
                    </p>
                    <p className="text-xs text-slate-600 mt-0.5">
                      {b.reason || "بونص تحفيزي"} •{" "}
                      {new Date(b.created_at).toLocaleDateString("ar-EG")}
                    </p>
                  </div>
                  {b.status === "paid" ? (
                    <span className="inline-flex items-center gap-1 text-emerald-600 font-bold text-xs bg-emerald-50 px-2.5 py-1 rounded-full shrink-0">
                      <CheckCircle2 className="w-3.5 h-3.5" /> تم الدفع
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-amber-600 font-bold text-xs bg-amber-50 px-2.5 py-1 rounded-full shrink-0">
                      <Clock className="w-3.5 h-3.5" /> مستحق للدفع
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Gifts Section */}
        {monthGifts.length > 0 && (
          <div className="bg-pink-50/70 rounded-2xl border border-pink-200 p-4 sm:p-5 space-y-3">
            <div className="flex items-center gap-2 text-pink-900 font-bold text-sm sm:text-base">
              <Package className="w-5 h-5 text-pink-600" />
              <h2>
                الهدايا المرسلة لك خلال الفترة (
                {monthGifts.reduce((s, g) => s + Number(g.quantity || 1), 0)})
              </h2>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {monthGifts.map((g) => (
                <div
                  key={g.id}
                  className="bg-white p-4 rounded-xl border border-pink-100 flex items-center justify-between gap-3"
                >
                  <div>
                    <p className="font-bold text-slate-900 text-sm">
                      {g.description}
                      <span className="text-xs bg-pink-100 text-pink-800 font-bold px-2 py-0.5 rounded-full mx-2">
                        ×{g.quantity || 1}
                      </span>
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {new Date(g.created_at).toLocaleDateString("ar-EG")}
                    </p>
                  </div>
                  <span className="text-xs font-bold text-pink-700 bg-pink-50 px-2.5 py-1 rounded-full shrink-0">
                    هدية من EZE-HEALTH
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Orders Table */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm">
          <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Package className="w-5 h-5 text-indigo-600" />
              <h2 className="font-bold text-slate-900 text-sm sm:text-base">
                تفاصيل الطلبات خلال الفترة ({filteredOrders.length} /{" "}
                {monthOrders.length})
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              {[
                { key: "all", label: `الكل (${stats.usageCount})` },
                { key: "paid", label: `تم التسليم (${stats.deliveredCount})` },
                {
                  key: "shipping",
                  label: `في الشحن (${stats.inTransitCount})`,
                },
                {
                  key: "cancelled_refunded",
                  label: `ملغي / مرتجع (${stats.cancelledOrRefundedCount})`,
                },
              ].map((tab) => (
                <button
                  key={tab.key}
                  onClick={() => setStatusFilter(tab.key)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                    statusFilter === tab.key
                      ? "bg-indigo-600 text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="w-full overflow-x-auto lg:overflow-visible">
            <table className="w-full min-w-[640px] lg:min-w-0 table-auto text-xs text-right">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="p-2.5 sm:p-3 font-semibold">رقم الطلب</th>
                  <th className="p-2.5 sm:p-3 font-semibold">التاريخ</th>
                  <th className="p-2.5 sm:p-3 font-semibold">المنتجات</th>
                  <th className="p-2.5 sm:p-3 font-semibold">عمولتك</th>
                  <th className="p-2.5 sm:p-3 font-semibold">حالة الطلب</th>
                  <th className="p-2.5 sm:p-3 font-semibold">حالة الصرف</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredOrders.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="p-12 text-center text-slate-400 font-medium"
                    >
                      لا توجد طلبات مسجلة في هذه الفترة أو الفلتر
                    </td>
                  </tr>
                ) : (
                  filteredOrders.map((order) => {
                    const expectedComm = Number(
                      (
                        (Number(order.total_price) *
                          Number(profile?.commission_rate || 0)) /
                        100
                      ).toFixed(2)
                    );
                    return (
                      <tr
                        key={order.id}
                        className="hover:bg-slate-50/70 transition"
                      >
                        <td className="p-2.5 sm:p-3 font-bold text-slate-900 whitespace-nowrap">
                          {order.order_number}
                        </td>
                        <td className="p-2.5 sm:p-3 text-slate-500 whitespace-nowrap">
                          {new Date(order.created_at).toLocaleDateString(
                            "ar-EG",
                            { timeZone: "Africa/Cairo" }
                          )}
                        </td>
                        <td className="p-2.5 sm:p-3 break-words">
                          <ul className="space-y-1">
                            {(order.items || []).map((item, idx) => (
                              <li key={idx} className="text-xs text-slate-700">
                                - {item.title}{" "}
                                <span className="text-slate-400 font-semibold">
                                  (×{item.quantity})
                                </span>
                              </li>
                            ))}
                          </ul>
                        </td>
                        <td className="p-2.5 sm:p-3 font-extrabold text-indigo-700 whitespace-nowrap">
                          {order.status === "paid" ? (
                            `${Number(order.commission_amount).toLocaleString()} ج.م`
                          ) : order.status === "cancelled" ||
                            order.status === "refunded" ? (
                            <span className="text-slate-400 font-normal">
                              0 ج.م
                            </span>
                          ) : (
                            <span className="text-slate-500 font-semibold">
                              {expectedComm.toLocaleString()} ج.م (عند التسليم)
                            </span>
                          )}
                        </td>
                        <td className="p-2.5 sm:p-3 whitespace-nowrap">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                              STATUS_MAP[order.status]?.cls ||
                              "bg-slate-100 text-slate-700 border-slate-200"
                            }`}
                          >
                            {STATUS_MAP[order.status]?.label || order.status}
                          </span>
                        </td>
                        <td className="p-2.5 sm:p-3 whitespace-nowrap">
                          {order.status !== "paid" ? (
                            <span className="text-slate-400 text-xs">—</span>
                          ) : order.payout_status === "paid" ? (
                            <span className="inline-flex items-center gap-1 text-emerald-600 font-bold text-xs">
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />{" "}
                              تم الدفع
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-amber-600 font-medium text-xs">
                              <Clock className="w-3.5 h-3.5 shrink-0" /> مستحق
                              للدفع
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Floating WhatsApp Button for Affiliates */}
        <a
          href={whatsappUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="تواصل معنا عبر واتساب"
          className="fixed bottom-4 left-4 z-40 flex items-center gap-2 bg-green-600 hover:bg-green-700 text-white px-4 py-3 rounded-full shadow-xl shadow-green-600/25 font-bold text-xs transition"
        >
          <MessageCircle className="w-5 h-5" />
          <span>دعم واتساب</span>
        </a>
      </main>

      {/* نافذة بيانات شحن الهدايا */}
      {shipModalOpen && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-lg text-slate-900 flex items-center gap-2">
                <MapPin className="w-5 h-5 text-pink-600" />
                بيانات شحن الهدايا (بوسطة)
              </h3>
              <button
                onClick={() => setShipModalOpen(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-900 font-semibold">
              ملاحظة: يجب أن يكون كل رقم هاتف مكون من{" "}
              <span className="font-extrabold underline">11 رقم فقط</span>.
            </div>

            <form onSubmit={handleSaveShippingInfo} className="space-y-3">
              <div>
                <label className="text-xs font-bold text-slate-600">
                  الاسم بالكامل *
                </label>
                <input
                  required
                  value={shipForm.full_name}
                  onChange={(e) =>
                    setShipForm({ ...shipForm, full_name: e.target.value })
                  }
                  className="w-full border border-slate-200 rounded-xl p-2.5 text-sm mt-1 focus:outline-none focus:border-pink-500"
                  placeholder="الاسم الثلاثي / الكامل للمستلم"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-600">
                    رقم الهاتف الأول (11 رقم) *
                  </label>
                  <input
                    required
                    type="tel"
                    inputMode="numeric"
                    value={shipForm.phone1}
                    onChange={(e) =>
                      setShipForm({
                        ...shipForm,
                        phone1: e.target.value.replace(/\D/g, ""),
                      })
                    }
                    className={`w-full border rounded-xl p-2.5 text-sm mt-1 font-mono focus:outline-none ${
                      shipForm.phone1.length > 11
                        ? "border-rose-500 bg-rose-50/40"
                        : "border-slate-200 focus:border-pink-500"
                    }`}
                    placeholder="01xxxxxxxxx"
                  />
                  <p
                    className={`text-[11px] mt-1 font-semibold ${
                      shipForm.phone1.length === 11
                        ? "text-emerald-600"
                        : shipForm.phone1.length > 11
                        ? "text-rose-600"
                        : "text-slate-400"
                    }`}
                  >
                    {shipForm.phone1.length}/11 رقم
                    {shipForm.phone1.length > 11
                      ? " — الرقم أطول من 11 رقم!"
                      : ""}
                  </p>
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-600">
                    رقم الهاتف الثاني (11 رقم) *
                  </label>
                  <input
                    required
                    type="tel"
                    inputMode="numeric"
                    value={shipForm.phone2}
                    onChange={(e) =>
                      setShipForm({
                        ...shipForm,
                        phone2: e.target.value.replace(/\D/g, ""),
                      })
                    }
                    className={`w-full border rounded-xl p-2.5 text-sm mt-1 font-mono focus:outline-none ${
                      shipForm.phone2.length > 11
                        ? "border-rose-500 bg-rose-50/40"
                        : "border-slate-200 focus:border-pink-500"
                    }`}
                    placeholder="01xxxxxxxxx"
                  />
                  <p
                    className={`text-[11px] mt-1 font-semibold ${
                      shipForm.phone2.length === 11
                        ? "text-emerald-600"
                        : shipForm.phone2.length > 11
                        ? "text-rose-600"
                        : "text-slate-400"
                    }`}
                  >
                    {shipForm.phone2.length}/11 رقم
                    {shipForm.phone2.length > 11
                      ? " — الرقم أطول من 11 رقم!"
                      : ""}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-600">
                    المحافظة *
                  </label>
                  <select
                    required
                    value={shipForm.city}
                    onChange={(e) =>
                      setShipForm({ ...shipForm, city: e.target.value })
                    }
                    className="w-full bg-white border border-slate-200 rounded-xl p-2.5 text-sm mt-1 focus:outline-none focus:border-pink-500"
                  >
                    {BOSTA_GOVERNORATES.map((gov) => (
                      <option key={gov} value={gov}>
                        {gov}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-600">
                    المنطقة *
                  </label>
                  <input
                    required
                    value={shipForm.area || ""}
                    onChange={(e) =>
                      setShipForm({ ...shipForm, area: e.target.value })
                    }
                    className="w-full border border-slate-200 rounded-xl p-2.5 text-sm mt-1 focus:outline-none focus:border-pink-500"
                    placeholder="مثلاً: مدينة نصر، المعادي"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-600">
                  العنوان بالتفصيل *
                </label>
                <textarea
                  required
                  rows={2}
                  value={shipForm.address}
                  onChange={(e) =>
                    setShipForm({ ...shipForm, address: e.target.value })
                  }
                  className="w-full border border-slate-200 rounded-xl p-2.5 text-sm mt-1 focus:outline-none focus:border-pink-500"
                  placeholder="اسم الشارع، رقم العمارة، الدور، رقم الشقة"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-600">
                  علامة مميزة (اختياري)
                </label>
                <input
                  value={shipForm.landmark || ""}
                  onChange={(e) =>
                    setShipForm({ ...shipForm, landmark: e.target.value })
                  }
                  className="w-full border border-slate-200 rounded-xl p-2.5 text-sm mt-1 focus:outline-none focus:border-pink-500"
                  placeholder="مثلاً: بجوار مسجد كذا أو سوبر ماركت كذا"
                />
              </div>

              <button
                disabled={savingShip}
                className="w-full bg-pink-600 hover:bg-pink-700 text-white py-2.5 rounded-xl font-bold text-sm transition disabled:opacity-50"
              >
                {savingShip ? "جاري الحفظ..." : "حفظ بيانات الشحن"}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* نافذة بيانات استلام العمولة */}
      {payModalOpen && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-lg text-slate-900 flex items-center gap-2">
                <CreditCard className="w-5 h-5 text-emerald-600" />
                بيانات استلام العمولة (حتى 3 وسائل)
              </h3>
              <button
                onClick={() => setPayModalOpen(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-slate-500 leading-relaxed">
              يمكنك تفعيل وسيلة واحدة أو أكثر (بحد أقصى 3 وسائل). في حال إدخال
              رقم هاتف يجب أن يكون{" "}
              <span className="font-bold text-slate-800">11 رقم فقط</span>، مع
              كتابة اسم صاحب الحساب بدقة.
            </p>

            <form onSubmit={handleSavePaymentInfo} className="space-y-4">
              <div className="grid grid-cols-3 gap-2">
                {[
                  { key: "instapay" as const, label: "InstaPay" },
                  { key: "wallet" as const, label: "محفظة كاش" },
                  { key: "bank" as const, label: "حساب بنكي" },
                ].map((m) => {
                  const active = enabledMethods[m.key];
                  return (
                    <button
                      type="button"
                      key={m.key}
                      onClick={() =>
                        setEnabledMethods((prev) => ({
                          ...prev,
                          [m.key]: !prev[m.key],
                        }))
                      }
                      className={`py-2 px-2 rounded-xl text-xs font-bold border transition ${
                        active
                          ? "bg-emerald-600 text-white border-emerald-600"
                          : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      {active ? "✓ " : "+ "}
                      {m.label}
                    </button>
                  );
                })}
              </div>

              {enabledMethods.instapay && (
                <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
                  <p className="text-xs font-extrabold text-slate-900">
                    1. بيانات InstaPay
                  </p>
                  <div>
                    <label className="text-xs font-bold text-slate-600">
                      رقم الهاتف (11 رقم) أو عنوان InstaPay
                    </label>
                    <input
                      value={instapayData.instapay_address}
                      onChange={(e) =>
                        setInstapayData({
                          ...instapayData,
                          instapay_address: e.target.value,
                        })
                      }
                      className={`w-full bg-white border rounded-xl p-2.5 text-sm mt-1 focus:outline-none ${
                        /^\d+$/.test(instapayData.instapay_address.trim()) &&
                        instapayData.instapay_address.trim().length > 11
                          ? "border-rose-500 bg-rose-50/40"
                          : "border-slate-200 focus:border-emerald-500"
                      }`}
                      placeholder="مثلاً: 010xxxxxxxx (11 رقم) أو name@instapay"
                    />
                    <p
                      className={`text-[11px] mt-1 font-semibold ${
                        /^\d+$/.test(instapayData.instapay_address.trim()) &&
                        instapayData.instapay_address.trim().length > 11
                          ? "text-rose-600"
                          : "text-slate-400"
                      }`}
                    >
                      {/^\d+$/.test(instapayData.instapay_address.trim())
                        ? `${instapayData.instapay_address.trim().length}/11 رقم${
                            instapayData.instapay_address.trim().length > 11
                              ? " — رقم الهاتف يجب أن يكون 11 رقم فقط!"
                              : ""
                          }`
                        : "رقم الهاتف 11 رقم فقط، أو عنوان InstaPay"}
                    </p>
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-600">
                      اسم صاحب الحساب (الذي يظهر لنا عند التحويل)
                    </label>
                    <input
                      value={instapayData.account_name}
                      onChange={(e) =>
                        setInstapayData({
                          ...instapayData,
                          account_name: e.target.value,
                        })
                      }
                      className="w-full bg-white border border-slate-200 rounded-xl p-2.5 text-sm mt-1 focus:outline-none focus:border-emerald-500"
                      placeholder="اكتب الاسم كما يظهر في InstaPay أثناء التحويل"
                    />
                  </div>
                </div>
              )}

              {enabledMethods.wallet && (
                <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
                  <p className="text-xs font-extrabold text-slate-900">
                    2. بيانات المحفظة الإلكترونية (Wallet)
                  </p>
                  <div>
                    <label className="text-xs font-bold text-slate-600">
                      رقم المحفظة الإلكترونية (11 رقم فقط)
                    </label>
                    <input
                      type="tel"
                      inputMode="numeric"
                      value={walletData.wallet_phone}
                      onChange={(e) =>
                        setWalletData({
                          ...walletData,
                          wallet_phone: e.target.value.replace(/\D/g, ""),
                        })
                      }
                      className={`w-full bg-white border rounded-xl p-2.5 text-sm mt-1 font-mono focus:outline-none ${
                        walletData.wallet_phone.length > 11
                          ? "border-rose-500 bg-rose-50/40"
                          : "border-slate-200 focus:border-emerald-500"
                      }`}
                      placeholder="010xxxxxxxx"
                    />
                    <p
                      className={`text-[11px] mt-1 font-semibold ${
                        walletData.wallet_phone.length === 11
                          ? "text-emerald-600"
                          : walletData.wallet_phone.length > 11
                          ? "text-rose-600"
                          : "text-slate-400"
                      }`}
                    >
                      {walletData.wallet_phone.length}/11 رقم
                      {walletData.wallet_phone.length > 11
                        ? " — الرقم أطول من 11 رقم!"
                        : ""}
                    </p>
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-600">
                      اسم صاحب المحفظة (الذي يظهر لنا عند التحويل)
                    </label>
                    <input
                      value={walletData.account_name}
                      onChange={(e) =>
                        setWalletData({
                          ...walletData,
                          account_name: e.target.value,
                        })
                      }
                      className="w-full bg-white border border-slate-200 rounded-xl p-2.5 text-sm mt-1 focus:outline-none focus:border-emerald-500"
                      placeholder="اكتب اسم صاحب المحفظة الذي يظهر أثناء التحويل"
                    />
                  </div>
                </div>
              )}

              {enabledMethods.bank && (
                <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
                  <p className="text-xs font-extrabold text-slate-900">
                    3. بيانات الحساب البنكي
                  </p>
                  <div>
                    <label className="text-xs font-bold text-slate-600">
                      اختر البنك
                    </label>
                    <select
                      value={bankData.bank_name}
                      onChange={(e) =>
                        setBankData({
                          ...bankData,
                          bank_name: e.target.value,
                        })
                      }
                      className="w-full bg-white border border-slate-200 rounded-xl p-2.5 text-sm mt-1 focus:outline-none focus:border-emerald-500"
                    >
                      {EGYPTIAN_BANKS.map((bank) => (
                        <option key={bank} value={bank}>
                          {bank}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-600">
                      رقم الحساب البنكي (أو الـ IBAN)
                    </label>
                    <input
                      value={bankData.bank_account}
                      onChange={(e) =>
                        setBankData({
                          ...bankData,
                          bank_account: e.target.value,
                        })
                      }
                      className="w-full bg-white border border-slate-200 rounded-xl p-2.5 text-sm mt-1 font-mono focus:outline-none focus:border-emerald-500"
                      placeholder="اكتب رقم الحساب البنكي"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-600">
                      اسم صاحب الحساب البنكي (الذي يظهر عند التحويل)
                    </label>
                    <input
                      value={bankData.account_name}
                      onChange={(e) =>
                        setBankData({
                          ...bankData,
                          account_name: e.target.value,
                        })
                      }
                      className="w-full bg-white border border-slate-200 rounded-xl p-2.5 text-sm mt-1 focus:outline-none focus:border-emerald-500"
                      placeholder="الاسم بالكامل كما يظهر في الحساب البنكي"
                    />
                  </div>
                </div>
              )}

              <button
                disabled={savingPay}
                className="w-full bg-emerald-600 hover:bg-emerald-700 text-white py-2.5 rounded-xl font-bold text-sm transition disabled:opacity-50"
              >
                {savingPay ? "جاري الحفظ..." : "حفظ وسائل الدفع"}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}