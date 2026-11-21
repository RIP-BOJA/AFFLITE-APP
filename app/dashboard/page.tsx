"use client";

import { useEffect, useState, useMemo, useCallback } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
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
  X,
  MessageCircle,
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

type OrderItem = { title: string; quantity: number; price: string };
type AffiliateOrder = {
  id: string;
  order_number: string;
  items: OrderItem[];
  total_price: number;
  commission_amount: number;
  status: "pending" | "paid" | "cancelled" | "refunded";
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
  pending: {
    label: "قيد التوصيل",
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

function normalizePaymentMethods(info: PaymentInfo): PaymentMethodItem[] {
  if (!info) return [];
  if (Array.isArray(info)) return info.slice(0, 3);
  return [info];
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
  } | null>(null);
  const [orders, setOrders] = useState<AffiliateOrder[]>([]);
  const [bonuses, setBonuses] = useState<AffiliateBonus[]>([]);
  const [gifts, setGifts] = useState<AffiliateGift[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);

  const [fromDate, setFromDate] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
  });
  const [toDate, setToDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );

  const isInDateRange = useCallback(
    (dateStr: string) => {
      const day = dateStr.slice(0, 10);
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

  // نافذة بيانات الدفع (تفعيل حتى 3 وسائل معاً)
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

  useEffect(() => {
    async function loadData() {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return router.push("/login");

      const [
        { data: aff },
        { data: ord },
        { data: bon },
        { data: gft },
        { data: ann },
      ] = await Promise.all([
        supabase
          .from("affiliates")
          .select(
            "name, discount_code, commission_rate, payment_info, affiliate_link"
          )
          .eq("id", user.id)
          .single(),
        supabase
          .from("affiliate_orders")
          .select("*")
          .order("created_at", { ascending: false }),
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
      setOrders((ord as AffiliateOrder[]) || []);
      setBonuses((bon as AffiliateBonus[]) || []);
      setGifts((gft as AffiliateGift[]) || []);
      setAnnouncements((ann as Announcement[]) || []);
      setLoading(false);
    }
    loadData();
  }, [router, supabase, hydratePaymentForm]);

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
    return monthOrders.filter((o) => o.status === statusFilter);
  }, [monthOrders, statusFilter]);

  const stats = useMemo(() => {
    const delivered = monthOrders.filter((o) => o.status === "paid");
    const inTransit = monthOrders.filter((o) => o.status === "pending");
    const validUsage = delivered.length + inTransit.length;

    const paidComm = delivered
      .filter((o) => o.payout_status === "paid")
      .reduce((s, o) => s + Number(o.commission_amount), 0);
    const unpaidComm = delivered
      .filter((o) => o.payout_status === "unpaid")
      .reduce((s, o) => s + Number(o.commission_amount), 0);
    const pendingComm = inTransit.reduce(
      (s, o) => s + Number(o.commission_amount),
      0
    );

    const paidBonuses = monthBonuses
      .filter((b) => b.status === "paid")
      .reduce((s, b) => s + Number(b.amount), 0);
    const unpaidBonuses = monthBonuses
      .filter((b) => b.status === "unpaid")
      .reduce((s, b) => s + Number(b.amount), 0);

    return {
      usageCount: validUsage,
      deliveredCount: delivered.length,
      inTransitCount: inTransit.length,
      paidTotal: paidComm + paidBonuses,
      unpaidTotal: unpaidComm + unpaidBonuses,
      pendingComm,
    };
  }, [monthOrders, monthBonuses]);

  async function handleSavePaymentInfo(e: React.FormEvent) {
    e.preventDefault();
    const methodsToSave: PaymentMethodItem[] = [];

    if (enabledMethods.instapay) {
      if (
        !instapayData.instapay_address.trim() ||
        !instapayData.account_name.trim()
      ) {
        alert(
          "يرجى إدخال عنوان/رقم InstaPay واسم صاحب الحساب الذي يظهر لنا عند التحويل"
        );
        return;
      }
      methodsToSave.push({
        method: "instapay",
        account_name: instapayData.account_name.trim(),
        instapay_address: instapayData.instapay_address.trim(),
      });
    }

    if (enabledMethods.wallet) {
      if (
        !walletData.wallet_phone.trim() ||
        !walletData.account_name.trim()
      ) {
        alert(
          "يرجى إدخال رقم المحفظة واسم صاحب الحساب الذي يظهر لنا عند التحويل"
        );
        return;
      }
      methodsToSave.push({
        method: "wallet",
        account_name: walletData.account_name.trim(),
        wallet_phone: walletData.wallet_phone.trim(),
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

  return (
    <div dir="rtl" className="min-h-screen bg-slate-50">
      {/* Top Navbar */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <img
              src="/logo.png"
              alt="EZE-HEALTH"
              className="h-9 w-auto object-contain"
            />
            <div>
              <h1 className="text-base font-bold text-slate-900">
                أهلاً، {profile?.name}
              </h1>
              <p className="text-xs text-slate-500">
                نسبة العمولة: {profile?.commission_rate}%
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1.5 bg-green-600 hover:bg-green-700 text-white px-3 py-1.5 rounded-xl text-xs font-bold transition shadow-sm"
            >
              <MessageCircle className="w-4 h-4" />
              <span>واتساب</span>
            </a>

            <button
              onClick={() => {
                hydratePaymentForm(profile?.payment_info ?? null);
                setPayModalOpen(true);
              }}
              className="flex items-center gap-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 px-3 py-1.5 rounded-xl text-xs font-bold transition"
            >
              <CreditCard className="w-4 h-4" />
              <span className="hidden sm:inline">
                {savedPaymentMethods.length > 0
                  ? `وسائل الدفع (${savedPaymentMethods.length}/3)`
                  : "إضافة بيانات الدفع"}
              </span>
            </button>

            <div className="flex items-center gap-2 bg-slate-100 px-3 py-1.5 rounded-xl border border-slate-200 text-xs">
              <Calendar className="w-4 h-4 text-slate-500" />
              <span className="text-slate-500 font-bold">من</span>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="bg-transparent font-semibold text-slate-700 focus:outline-none"
              />
              <span className="text-slate-500 font-bold">إلى</span>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="bg-transparent font-semibold text-slate-700 focus:outline-none"
              />
            </div>

            <button
              onClick={handleLogout}
              className="p-2 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition"
              title="تسجيل الخروج"
            >
              <LogOut className="w-5 h-5" />
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        {/* Pinned Announcements Banners */}
        {announcements.length > 0 && (
          <div className="space-y-3">
            {announcements.map((ann) => (
              <div
                key={ann.id}
                className="bg-amber-50 border-2 border-amber-300 rounded-2xl p-5 flex items-start gap-4 shadow-sm"
              >
                <div className="w-10 h-10 rounded-xl bg-amber-400/20 text-amber-700 flex items-center justify-center shrink-0">
                  <Megaphone className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="font-extrabold text-amber-950 text-base">
                    {ann.title}
                  </h2>
                  <p className="text-sm text-amber-900 mt-1 whitespace-pre-line leading-relaxed">
                    {ann.message}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Discount Code & Affiliate Link Banner */}
        <div className="bg-gradient-to-l from-indigo-600 to-violet-600 rounded-2xl p-6 text-white shadow-lg shadow-indigo-500/20 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-white/15 backdrop-blur flex items-center justify-center">
              <Tag className="w-6 h-6 text-white" />
            </div>
            <div>
              <p className="text-indigo-100 text-sm">كود الخصم الخاص بك</p>
              <div className="flex items-center gap-3 mt-0.5">
                <p className="text-2xl font-extrabold tracking-wider font-mono">
                  {profile?.discount_code || "—"}
                </p>
                <span className="bg-white/20 text-white text-xs font-bold px-2.5 py-1 rounded-full">
                  تم استخدامه {stats.usageCount} مرة في الفترة المحددة
                </span>
              </div>
            </div>
          </div>

          <button
            onClick={copyCode}
            className="flex items-center gap-2 bg-white text-indigo-700 hover:bg-indigo-50 px-5 py-2.5 rounded-xl font-bold text-sm transition shadow-sm"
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
            <div className="w-full pt-4 mt-2 border-t border-white/20 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-indigo-100 text-xs">
                  رابط التسويق الخاص بك (Affiliate Link)
                </p>
                <p
                  dir="ltr"
                  className="text-sm font-mono text-white truncate max-w-md mt-0.5 text-left"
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
                className="flex items-center gap-2 bg-white/15 hover:bg-white/25 text-white px-4 py-2 rounded-xl font-bold text-xs transition"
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

        {/* Saved Payment Methods Summary */}
        {savedPaymentMethods.length > 0 && (
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3">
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
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <span className="text-sm font-medium text-slate-500">
                الطلبات المسلمة
              </span>
              <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                <ShoppingBag className="w-5 h-5" />
              </div>
            </div>
            <p className="text-3xl font-extrabold text-slate-900">
              {stats.deliveredCount}
            </p>
            {stats.inTransitCount > 0 && (
              <p className="text-xs text-amber-600 mt-1 flex items-center gap-1">
                <Truck className="w-3.5 h-3.5" />
                {stats.inTransitCount} قيد التوصيل
              </p>
            )}
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <span className="text-sm font-medium text-slate-500">
                مستحقات للدفع (عمولات + بونص)
              </span>
              <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
                <Clock className="w-5 h-5" />
              </div>
            </div>
            <p className="text-3xl font-extrabold text-amber-600">
              {stats.unpaidTotal.toLocaleString()}{" "}
              <span className="text-sm font-medium text-amber-400">ج.م</span>
            </p>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <span className="text-sm font-medium text-slate-500">
                تم صرفه (عمولات + بونص)
              </span>
              <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                <CheckCircle2 className="w-5 h-5" />
              </div>
            </div>
            <p className="text-3xl font-extrabold text-emerald-600">
              {stats.paidTotal.toLocaleString()}{" "}
              <span className="text-sm font-medium text-emerald-400">ج.م</span>
            </p>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <span className="text-sm font-medium text-slate-500">
                عمولات معلّقة (في الشحن)
              </span>
              <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                <Truck className="w-5 h-5" />
              </div>
            </div>
            <p className="text-3xl font-extrabold text-slate-700">
              {stats.pendingComm.toLocaleString()}{" "}
              <span className="text-sm font-medium text-slate-400">ج.م</span>
            </p>
          </div>
        </div>

        {/* Bonuses Section */}
        {monthBonuses.length > 0 && (
          <div className="bg-purple-50/70 rounded-2xl border border-purple-200 p-5 space-y-3">
            <div className="flex items-center gap-2 text-purple-900 font-bold">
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
                    <span className="inline-flex items-center gap-1 text-emerald-600 font-bold text-xs bg-emerald-50 px-2.5 py-1 rounded-full">
                      <CheckCircle2 className="w-3.5 h-3.5" /> تم الدفع
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-amber-600 font-bold text-xs bg-amber-50 px-2.5 py-1 rounded-full">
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
          <div className="bg-pink-50/70 rounded-2xl border border-pink-200 p-5 space-y-3">
            <div className="flex items-center gap-2 text-pink-900 font-bold">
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
                  <span className="text-xs font-bold text-pink-700 bg-pink-50 px-2.5 py-1 rounded-full">
                    هدية من EZE-HEALTH
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Orders Table */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <Package className="w-5 h-5 text-indigo-600" />
              <h2 className="font-bold text-slate-900">
                تفاصيل الطلبات خلال الفترة
              </h2>
            </div>

            <div className="flex items-center gap-2">
              {[
                { key: "all", label: "الكل" },
                { key: "paid", label: "تم التسليم" },
                { key: "pending", label: "قيد التوصيل" },
                { key: "cancelled", label: "ملغي" },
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

          <div className="overflow-x-auto">
            <table className="w-full text-sm text-right">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="p-4 font-semibold">رقم الطلب</th>
                  <th className="p-4 font-semibold">التاريخ</th>
                  <th className="p-4 font-semibold">المنتجات المشتراة</th>
                  <th className="p-4 font-semibold">مبلغ الطلب</th>
                  <th className="p-4 font-semibold">عمولتك</th>
                  <th className="p-4 font-semibold">حالة التوصيل</th>
                  <th className="p-4 font-semibold">حالة الصرف</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredOrders.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="p-12 text-center text-slate-400 font-medium"
                    >
                      لا توجد طلبات مسجلة في هذه الفترة
                    </td>
                  </tr>
                ) : (
                  filteredOrders.map((order) => (
                    <tr
                      key={order.id}
                      className="hover:bg-slate-50/70 transition"
                    >
                      <td className="p-4 font-bold text-slate-900">
                        {order.order_number}
                      </td>
                      <td className="p-4 text-slate-500">
                        {new Date(order.created_at).toLocaleDateString("ar-EG")}
                      </td>
                      <td className="p-4">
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
                      <td className="p-4 font-semibold text-slate-800">
                        {Number(order.total_price).toLocaleString()} ج.م
                      </td>
                      <td className="p-4 font-extrabold text-indigo-700">
                        {Number(order.commission_amount).toLocaleString()} ج.م
                      </td>
                      <td className="p-4">
                        <span
                          className={`inline-block px-2.5 py-1 rounded-full text-xs font-semibold border ${
                            STATUS_MAP[order.status]?.cls
                          }`}
                        >
                          {STATUS_MAP[order.status]?.label}
                        </span>
                      </td>
                      <td className="p-4">
                        {order.status !== "paid" ? (
                          <span className="text-slate-400 text-xs">—</span>
                        ) : order.payout_status === "paid" ? (
                          <span className="inline-flex items-center gap-1 text-emerald-600 font-bold text-xs">
                            <CheckCircle2 className="w-4 h-4" /> تم الدفع
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-amber-600 font-medium text-xs">
                            <Clock className="w-3.5 h-3.5" /> مستحق للدفع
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

        {/* Floating WhatsApp Button for Affiliates */}
        <a
          href={whatsappUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="تواصل معنا عبر واتساب"
          className="fixed bottom-5 left-5 z-40 flex items-center gap-2 bg-green-600 hover:bg-green-700 text-white px-4 py-3 rounded-full shadow-xl shadow-green-600/25 font-bold text-xs transition"
        >
          <MessageCircle className="w-5 h-5" />
          <span>دعم واتساب</span>
        </a>
      </main>

      {/* نافذة بيانات استلام العمولة (حتى 3 وسائل معاً) */}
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
              يمكنك تفعيل وسيلة واحدة أو أكثر (بحد أقصى 3 وسائل)، وتأكد من كتابة{" "}
              <span className="font-bold text-slate-800">
                اسم صاحب الحساب الذي يظهر لنا أثناء التحويل
              </span>{" "}
              بدقة.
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

              {/* 1. InstaPay */}
              {enabledMethods.instapay && (
                <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
                  <p className="text-xs font-extrabold text-slate-900">
                    1. بيانات InstaPay
                  </p>
                  <div>
                    <label className="text-xs font-bold text-slate-600">
                      رقم الهاتف أو لينك / عنوان InstaPay
                    </label>
                    <input
                      value={instapayData.instapay_address}
                      onChange={(e) =>
                        setInstapayData({
                          ...instapayData,
                          instapay_address: e.target.value,
                        })
                      }
                      className="w-full bg-white border border-slate-200 rounded-xl p-2.5 text-sm mt-1 focus:outline-none focus:border-emerald-500"
                      placeholder="مثلاً: 010xxxxxxxx أو name@instapay"
                    />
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

              {/* 2. Wallet */}
              {enabledMethods.wallet && (
                <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
                  <p className="text-xs font-extrabold text-slate-900">
                    2. بيانات المحفظة الإلكترونية (Wallet)
                  </p>
                  <div>
                    <label className="text-xs font-bold text-slate-600">
                      رقم المحفظة الإلكترونية (فودافون / أورانج / اتصالات / وي)
                    </label>
                    <input
                      value={walletData.wallet_phone}
                      onChange={(e) =>
                        setWalletData({
                          ...walletData,
                          wallet_phone: e.target.value,
                        })
                      }
                      className="w-full bg-white border border-slate-200 rounded-xl p-2.5 text-sm mt-1 font-mono focus:outline-none focus:border-emerald-500"
                      placeholder="010xxxxxxxx"
                    />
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

              {/* 3. Bank */}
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
                      اسم صاحب الحساب البنكي (الذي يظهر لنا عند التحويل)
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