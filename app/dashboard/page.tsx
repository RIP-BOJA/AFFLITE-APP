"use client";

import { useEffect, useState, useMemo } from "react";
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
} from "lucide-react";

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
  } | null>(null);
  const [orders, setOrders] = useState<AffiliateOrder[]>([]);
  const [bonuses, setBonuses] = useState<AffiliateBonus[]>([]);
  const [selectedMonth, setSelectedMonth] = useState(() =>
    new Date().toISOString().slice(0, 7)
  );
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadData() {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return router.push("/login");

      const [{ data: aff }, { data: ord }, { data: bon }] = await Promise.all([
        supabase
          .from("affiliates")
          .select("name, discount_code, commission_rate")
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
      ]);

      setProfile(aff);
      setOrders((ord as AffiliateOrder[]) || []);
      setBonuses((bon as AffiliateBonus[]) || []);
      setLoading(false);
    }
    loadData();
  }, [router, supabase]);

  const monthOrders = useMemo(
    () => orders.filter((o) => o.created_at.startsWith(selectedMonth)),
    [orders, selectedMonth]
  );

  const monthBonuses = useMemo(
    () => bonuses.filter((b) => b.created_at.startsWith(selectedMonth)),
    [bonuses, selectedMonth]
  );

  const filteredOrders = useMemo(() => {
    if (statusFilter === "all") return monthOrders;
    return monthOrders.filter((o) => o.status === statusFilter);
  }, [monthOrders, statusFilter]);

  const stats = useMemo(() => {
    const delivered = monthOrders.filter((o) => o.status === "paid");
    const inTransit = monthOrders.filter((o) => o.status === "pending");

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
      deliveredCount: delivered.length,
      inTransitCount: inTransit.length,
      paidTotal: paidComm + paidBonuses,
      unpaidTotal: unpaidComm + unpaidBonuses,
      pendingComm,
    };
  }, [monthOrders, monthBonuses]);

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
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center font-bold">
              {profile?.name?.charAt(0) || "E"}
            </div>
            <div>
              <h1 className="text-base font-bold text-slate-900">
                EZE-HEALTH — أهلاً، {profile?.name}
              </h1>
              <p className="text-xs text-slate-500">
                نسبة العمولة: {profile?.commission_rate}%
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 bg-slate-100 px-3 py-1.5 rounded-xl border border-slate-200">
              <Calendar className="w-4 h-4 text-slate-500" />
              <input
                type="month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="bg-transparent text-sm font-semibold text-slate-700 focus:outline-none"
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
        {/* Discount Code Banner */}
        <div className="bg-gradient-to-l from-indigo-600 to-violet-600 rounded-2xl p-6 text-white shadow-lg shadow-indigo-500/20 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-white/15 backdrop-blur flex items-center justify-center">
              <Tag className="w-6 h-6 text-white" />
            </div>
            <div>
              <p className="text-indigo-100 text-sm">كود الخصم الخاص بك</p>
              <p className="text-2xl font-extrabold tracking-wider font-mono mt-0.5">
                {profile?.discount_code || "—"}
              </p>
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
              <h2>البونص والحوافز خلال الشهر ({monthBonuses.length})</h2>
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

        {/* Orders Table */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <Package className="w-5 h-5 text-indigo-600" />
              <h2 className="font-bold text-slate-900">
                تفاصيل الطلبات خلال الشهر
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
                      لا توجد طلبات مسجلة في هذا الشهر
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
    </div>
  );
}
