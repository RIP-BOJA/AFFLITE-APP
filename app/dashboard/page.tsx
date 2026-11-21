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
} from "lucide-react";

type PaymentInfo = {
  method: "instapay" | "wallet" | "bank";
  account_name: string;
  instapay_address?: string;
  wallet_phone?: string;
  bank_name?: string;
  bank_account?: string;
};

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

export default function AffiliateDashboard() {
  const router = useRouter();
  const supabase = createClient();

  const [profile, setProfile] = useState<{
    name: string;
    discount_code: string;
    commission_rate: number;
    affiliate_link?: string | null;
    payment_info?: PaymentInfo | null;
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

  const [payModalOpen, setPayModalOpen] = useState(false);
  const [payForm, setPayForm] = useState<PaymentInfo>({
    method: "instapay",
    account_name: "",
    instapay_address: "",
    wallet_phone: "",
    bank_name: EGYPTIAN_BANKS[0],
    bank_account: "",
  });
  const [savingPay, setSavingPay] = useState(false);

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
          .select("name, discount_code, commission_rate, payment_info, affiliate_link")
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
      if (aff?.payment_info) {
        setPayForm({
          method: aff.payment_info.method || "instapay",
          account_name: aff.payment_info.account_name || "",
          instapay_address: aff.payment_info.instapay_address || "",
          wallet_phone: aff.payment_info.wallet_phone || "",
          bank_name: aff.payment_info.bank_name || EGYPTIAN_BANKS[0],
          bank_account: aff.payment_info.bank_account || "",
        });
      }
      setOrders((ord as AffiliateOrder[]) || []);
      setBonuses((bon as AffiliateBonus[]) || []);
      setGifts((gft as AffiliateGift[]) || []);
      setAnnouncements((ann as Announcement[]) || []);
      setLoading(false);
    }
    loadData();
  }, [router, supabase]);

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
    setSavingPay(true);
    try {
      const res = await fetch("/api/affiliate/payment-info", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ payment_info: payForm }),
      });
      if (res.ok) {
        setProfile((prev) =>
          prev ? { ...prev, payment_info: payForm } : prev
        );
        setPayModalOpen(false);
        alert("تم حفظ بيانات استلام العمولة بنجاح!");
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
            <button
              onClick={() => setPayModalOpen(true)}
              className="flex items-center gap-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 px-3 py-1.5 rounded-xl text-xs font-bold transition"
            >
              <CreditCard className="w-4 h-4" />
              <span className="hidden sm:inline">
                {profile?.payment_info ? "تعديل بيانات الدفع" : "إضافة بيانات الدفع"}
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
      </main>

      {/* نافذة بيانات استلام العمولة */}
      {payModalOpen && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl w-full max-w-md p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-lg text-slate-900 flex items-center gap-2">
                <CreditCard className="w-5 h-5 text-emerald-600" />
                بيانات استلام العمولة
              </h3>
              <button
                onClick={() => setPayModalOpen(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSavePaymentInfo} className="space-y-4">
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: "instapay", label: "InstaPay" },
                  { id: "wallet", label: "محفظة كاش" },
                  { id: "bank", label: "حساب بنكي" },
                ].map((m) => (
                  <button
                    type="button"
                    key={m.id}
                    onClick={() =>
                      setPayForm({
                        ...payForm,
                        method: m.id as PaymentInfo["method"],
                      })
                    }
                    className={`py-2 px-2 rounded-xl text-xs font-bold border transition ${
                      payForm.method === m.id
                        ? "bg-emerald-600 text-white border-emerald-600"
                        : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              {payForm.method === "instapay" && (
                <div>
                  <label className="text-xs font-bold text-slate-600">
                    رقم الهاتف أو لينك / عنوان InstaPay
                  </label>
                  <input
                    required
                    value={payForm.instapay_address || ""}
                    onChange={(e) =>
                      setPayForm({
                        ...payForm,
                        instapay_address: e.target.value,
                      })
                    }
                    className="w-full border border-slate-200 rounded-xl p-2.5 text-sm mt-1 focus:outline-none focus:border-emerald-500"
                    placeholder="مثلاً: 010xxxxxxxx أو name@instapay"
                  />
                </div>
              )}

              {payForm.method === "wallet" && (
                <div>
                  <label className="text-xs font-bold text-slate-600">
                    رقم المحفظة الإلكترونية (فودافون / أورانج / اتصالات / وي)
                  </label>
                  <input
                    required
                    value={payForm.wallet_phone || ""}
                    onChange={(e) =>
                      setPayForm({ ...payForm, wallet_phone: e.target.value })
                    }
                    className="w-full border border-slate-200 rounded-xl p-2.5 text-sm mt-1 font-mono focus:outline-none focus:border-emerald-500"
                    placeholder="010xxxxxxxx"
                  />
                </div>
              )}

              {payForm.method === "bank" && (
                <>
                  <div>
                    <label className="text-xs font-bold text-slate-600">
                      اختر البنك
                    </label>
                    <select
                      value={payForm.bank_name || EGYPTIAN_BANKS[0]}
                      onChange={(e) =>
                        setPayForm({ ...payForm, bank_name: e.target.value })
                      }
                      className="w-full border border-slate-200 rounded-xl p-2.5 text-sm mt-1 bg-white focus:outline-none focus:border-emerald-500"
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
                      required
                      value={payForm.bank_account || ""}
                      onChange={(e) =>
                        setPayForm({ ...payForm, bank_account: e.target.value })
                      }
                      className="w-full border border-slate-200 rounded-xl p-2.5 text-sm mt-1 font-mono focus:outline-none focus:border-emerald-500"
                      placeholder="اكتب رقم الحساب البنكي"
                    />
                  </div>
                </>
              )}

              <div>
                <label className="text-xs font-bold text-slate-600">
                  اسم صاحب الحساب / المحفظة
                </label>
                <input
                  required
                  value={payForm.account_name}
                  onChange={(e) =>
                    setPayForm({ ...payForm, account_name: e.target.value })
                  }
                  className="w-full border border-slate-200 rounded-xl p-2.5 text-sm mt-1 focus:outline-none focus:border-emerald-500"
                  placeholder="الاسم بالكامل"
                />
              </div>

              <button
                disabled={savingPay}
                className="w-full bg-emerald-600 hover:bg-emerald-700 text-white py-2.5 rounded-xl font-bold text-sm transition disabled:opacity-50"
              >
                {savingPay ? "جاري الحفظ..." : "حفظ بيانات الدفع"}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}