"use client";

import { useEffect, useState, useMemo, useCallback } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import {
  Download,
  Upload,
  CheckCircle2,
  LogOut,
  Users,
  DollarSign,
  Clock,
  Calendar,
  FileSpreadsheet,
  Plus,
  Pencil,
  Trash2,
  Copy,
  Check,
  X,
  Gift,
  Eye,
  Truck,
  Search,
  ArrowUpDown,
  Megaphone,
  CreditCard,
  Package,
} from "lucide-react";
import { exportToCsv } from "@/lib/exportCsv";

type PaymentMethodItem = {
  method: "instapay" | "wallet" | "bank";
  account_name: string;
  instapay_address?: string;
  wallet_phone?: string;
  bank_name?: string;
  bank_account?: string;
};

type PaymentInfo = PaymentMethodItem[] | PaymentMethodItem | null;

type Affiliate = {
  id: string;
  name: string;
  email: string;
  discount_code: string;
  commission_rate: number;
  affiliate_link?: string | null;
  payment_info?: PaymentInfo;
};

type Order = {
  id: string;
  order_number: string;
  affiliate_id: string;
  items: { title: string; quantity: number; price: string }[];
  total_price: number;
  commission_amount: number;
  status: string;
  payout_status: "unpaid" | "paid";
  paid_at: string | null;
  created_at: string;
};

type Bonus = {
  id: string;
  affiliate_id: string;
  amount: number;
  reason: string | null;
  status: "unpaid" | "paid";
  paid_at: string | null;
  created_at: string;
};

type AffiliateGift = {
  id: string;
  affiliate_id: string;
  description: string;
  quantity?: number;
  cost: number;
  created_at: string;
};

type Announcement = {
  id: string;
  title: string;
  message: string;
  is_active: boolean;
};

type SortOption =
  | "default"
  | "usage_desc"
  | "usage_asc"
  | "comm_desc"
  | "comm_asc"
  | "sales_desc"
  | "sales_asc";

function normalizePaymentMethods(info: PaymentInfo): PaymentMethodItem[] {
  if (!info) return [];
  if (Array.isArray(info)) return info.slice(0, 3);
  return [info];
}

export default function AdminDashboard() {
  const router = useRouter();
  const supabase = createClient();

  const [affiliates, setAffiliates] = useState<Affiliate[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [bonuses, setBonuses] = useState<Bonus[]>([]);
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

  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState<SortOption>("default");

  const [payingId, setPayingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [importing, setImporting] = useState(false);

  // نافذة إضافة / تعديل مسوّق
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Affiliate | null>(null);
  const [form, setForm] = useState({
    name: "",
    email: "",
    discount_code: "",
    commission_rate: "10",
    affiliate_link: "",
    password: "",
  });
  const [saving, setSaving] = useState(false);

  // نافذة الإعلانات الثابتة (بحد أقصى 5)
  const [annModalOpen, setAnnModalOpen] = useState(false);
  const [annForm, setAnnForm] = useState({ title: "", message: "" });
  const [savingAnn, setSavingAnn] = useState(false);

  // نافذة عرض بيانات الدخول بعد الإضافة
  const [newCreds, setNewCreds] = useState<{
    email: string;
    password: string;
    discount_code: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  // نافذة تقرير المسوّق + البونص + الهدايا
  const [reportAffiliate, setReportAffiliate] = useState<Affiliate | null>(
    null
  );
  const [bonusForm, setBonusForm] = useState({ amount: "", reason: "" });
  const [savingBonus, setSavingBonus] = useState(false);
  const [payingBonusId, setPayingBonusId] = useState<string | null>(null);

  const [giftForm, setGiftForm] = useState({
    description: "",
    quantity: "1",
    unit_cost: "",
  });
  const [savingGift, setSavingGift] = useState(false);

  const fetchAll = useCallback(async () => {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return router.push("/login");

    const [{ data: affs }, { data: ords }, bonusRes, giftRes, annRes] =
      await Promise.all([
        supabase
          .from("affiliates")
          .select("*")
          .eq("role", "affiliate")
          .order("created_at", { ascending: false }),
        supabase
          .from("affiliate_orders")
          .select("*")
          .order("created_at", { ascending: false }),
        fetch("/api/admin/bonuses")
          .then((r) => r.json())
          .catch(() => ({ bonuses: [] })),
        fetch("/api/admin/gifts")
          .then((r) => r.json())
          .catch(() => ({ gifts: [] })),
        fetch("/api/admin/announcements")
          .then((r) => r.json())
          .catch(() => ({ announcements: [] })),
      ]);

    setAffiliates((affs as Affiliate[]) || []);
    setOrders((ords as Order[]) || []);
    setBonuses((bonusRes.bonuses as Bonus[]) || []);
    setGifts((giftRes.gifts as AffiliateGift[]) || []);
    setAnnouncements((annRes.announcements as Announcement[]) || []);
    setLoading(false);
  }, [router, supabase]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const monthOrders = useMemo(
    () =>
      orders.filter(
        (o) =>
          isInDateRange(o.created_at) &&
          o.status !== "cancelled" &&
          o.status !== "refunded"
      ),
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

  const summary = useMemo(() => {
    return affiliates.map((aff) => {
      const affOrders = monthOrders.filter((o) => o.affiliate_id === aff.id);
      const deliveredOrders = affOrders.filter((o) => o.status === "paid");
      const pendingDeliveryOrders = affOrders.filter(
        (o) => o.status === "pending"
      );

      const totalSales = deliveredOrders.reduce(
        (s, o) => s + Number(o.total_price),
        0
      );
      const totalCommission = deliveredOrders.reduce(
        (s, o) => s + Number(o.commission_amount),
        0
      );
      const unpaidCommission = deliveredOrders
        .filter((o) => o.payout_status === "unpaid")
        .reduce((s, o) => s + Number(o.commission_amount), 0);

      const affBonuses = monthBonuses.filter((b) => b.affiliate_id === aff.id);
      const unpaidBonuses = affBonuses
        .filter((b) => b.status === "unpaid")
        .reduce((s, b) => s + Number(b.amount), 0);
      const paidBonuses = affBonuses
        .filter((b) => b.status === "paid")
        .reduce((s, b) => s + Number(b.amount), 0);

      const affGifts = monthGifts.filter((g) => g.affiliate_id === aff.id);
      const giftsCount = affGifts.reduce(
        (s, g) => s + Number(g.quantity || 1),
        0
      );
      const giftsCost = affGifts.reduce((s, g) => s + Number(g.cost), 0);

      return {
        ...aff,
        paymentMethods: normalizePaymentMethods(aff.payment_info ?? null),
        usageCount: affOrders.length,
        ordersCount: deliveredOrders.length,
        pendingOrdersCount: pendingDeliveryOrders.length,
        totalSales,
        totalCommission,
        unpaidCommission,
        unpaidBonuses,
        paidBonuses,
        totalBonuses: unpaidBonuses + paidBonuses,
        giftsCount,
        giftsCost,
        isFullyPaid: deliveredOrders.length > 0 && unpaidCommission === 0,
      };
    });
  }, [affiliates, monthOrders, monthBonuses, monthGifts]);

  const filteredAndSortedSummary = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let list = summary;
    if (q) {
      list = list.filter(
        (r) =>
          (r.discount_code || "").toLowerCase().includes(q) ||
          (r.name || "").toLowerCase().includes(q) ||
          (r.email || "").toLowerCase().includes(q)
      );
    }

    const sorted = [...list];
    switch (sortBy) {
      case "usage_desc":
        sorted.sort((a, b) => b.usageCount - a.usageCount);
        break;
      case "usage_asc":
        sorted.sort((a, b) => a.usageCount - b.usageCount);
        break;
      case "comm_desc":
        sorted.sort((a, b) => b.totalCommission - a.totalCommission);
        break;
      case "comm_asc":
        sorted.sort((a, b) => a.totalCommission - b.totalCommission);
        break;
      case "sales_desc":
        sorted.sort((a, b) => b.totalSales - a.totalSales);
        break;
      case "sales_asc":
        sorted.sort((a, b) => a.totalSales - b.totalSales);
        break;
      default:
        break;
    }
    return sorted;
  }, [summary, searchQuery, sortBy]);

  const totals = useMemo(() => {
    return {
      sales: summary.reduce((s, r) => s + r.totalSales, 0),
      unpaid: summary.reduce(
        (s, r) => s + r.unpaidCommission + r.unpaidBonuses,
        0
      ),
      paid: summary.reduce(
        (s, r) => s + (r.totalCommission - r.unpaidCommission) + r.paidBonuses,
        0
      ),
      giftsCount: summary.reduce((s, r) => s + r.giftsCount, 0),
      giftsCost: summary.reduce((s, r) => s + r.giftsCost, 0),
    };
  }, [summary]);

  const reportData = useMemo(() => {
    if (!reportAffiliate) return null;
    const currentAff =
      affiliates.find((a) => a.id === reportAffiliate.id) || reportAffiliate;
    const affOrders = orders.filter(
      (o) =>
        o.affiliate_id === currentAff.id && isInDateRange(o.created_at)
    );
    const affBonuses = monthBonuses.filter(
      (b) => b.affiliate_id === currentAff.id
    );
    const affGifts = monthGifts.filter((g) => g.affiliate_id === currentAff.id);

    const delivered = affOrders.filter((o) => o.status === "paid");
    const inTransit = affOrders.filter((o) => o.status === "pending");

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

    const paidBonus = affBonuses
      .filter((b) => b.status === "paid")
      .reduce((s, b) => s + Number(b.amount), 0);
    const unpaidBonus = affBonuses
      .filter((b) => b.status === "unpaid")
      .reduce((s, b) => s + Number(b.amount), 0);

    return {
      affiliate: currentAff,
      paymentMethods: normalizePaymentMethods(currentAff.payment_info ?? null),
      orders: affOrders,
      bonuses: affBonuses,
      gifts: affGifts,
      giftsCount: affGifts.reduce((s, g) => s + Number(g.quantity || 1), 0),
      giftsCost: affGifts.reduce((s, g) => s + Number(g.cost), 0),
      deliveredCount: delivered.length,
      inTransitCount: inTransit.length,
      totalPaid: paidComm + paidBonus,
      totalUnpaid: unpaidComm + unpaidBonus,
      pendingComm,
    };
  }, [
    reportAffiliate,
    affiliates,
    orders,
    monthBonuses,
    monthGifts,
    isInDateRange,
  ]);

  async function handleSaveAnnouncement(e: React.FormEvent) {
    e.preventDefault();
    setSavingAnn(true);
    try {
      const res = await fetch("/api/admin/announcements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: annForm.title,
          message: annForm.message,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setAnnForm({ title: "", message: "" });
        await fetchAll();
      } else {
        alert(data.error || "حدث خطأ أثناء حفظ الإعلان");
      }
    } finally {
      setSavingAnn(false);
    }
  }

  async function handleDeleteAnnouncement(id: string) {
    if (!confirm("هل تريد حذف هذا الإعلان نهائياً من حسابات المسوّقين؟")) return;
    const res = await fetch("/api/admin/announcements", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
    if (res.ok) {
      await fetchAll();
    }
  }

  async function handleAddBonus(e: React.FormEvent) {
    e.preventDefault();
    if (!reportAffiliate || !bonusForm.amount) return;
    setSavingBonus(true);
    try {
      const res = await fetch("/api/admin/bonuses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          affiliate_id: reportAffiliate.id,
          amount: Number(bonusForm.amount),
          reason: bonusForm.reason,
        }),
      });
      if (res.ok) {
        setBonusForm({ amount: "", reason: "" });
        await fetchAll();
      } else {
        alert("حدث خطأ أثناء إضافة البونص");
      }
    } finally {
      setSavingBonus(false);
    }
  }

  async function handlePayBonus(bonusId: string) {
    if (!confirm("هل أنت متأكد من تأكيد دفع هذا البونص؟")) return;
    setPayingBonusId(bonusId);
    try {
      const res = await fetch("/api/admin/bonuses", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: bonusId }),
      });
      if (res.ok) await fetchAll();
      else alert("حدث خطأ أثناء تحديث البونص");
    } finally {
      setPayingBonusId(null);
    }
  }

  async function handleDeleteBonus(bonusId: string) {
    if (!confirm("هل تريد حذف هذا البونص؟")) return;
    const res = await fetch("/api/admin/bonuses", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: bonusId }),
    });
    if (res.ok) await fetchAll();
  }

  async function handleAddGift(e: React.FormEvent) {
    e.preventDefault();
    if (!reportAffiliate || !giftForm.description) return;
    setSavingGift(true);
    try {
      const res = await fetch("/api/admin/gifts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          affiliate_id: reportAffiliate.id,
          description: giftForm.description,
          quantity: Number(giftForm.quantity) || 1,
          unit_cost: Number(giftForm.unit_cost) || 0,
        }),
      });
      if (res.ok) {
        setGiftForm({ description: "", quantity: "1", unit_cost: "" });
        await fetchAll();
      } else {
        alert("حدث خطأ أثناء إضافة الهدية");
      }
    } finally {
      setSavingGift(false);
    }
  }

  async function handleDeleteGift(giftId: string) {
    if (!confirm("هل تريد حذف هذه الهدية؟")) return;
    const res = await fetch("/api/admin/gifts", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: giftId }),
    });
    if (res.ok) await fetchAll();
  }

  async function handleImportCsv(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    try {
      const text = await file.text();
      const lines = text.split(/\r?\n/).filter((l) => l.trim());
      const headers = lines[0]
        .replace(/^\uFEFF/, "")
        .split(",")
        .map((h) => h.trim().replace(/^"|"$/g, "").toLowerCase());

      const rows = lines.slice(1).map((line) => {
        const cols = line.split(",").map((c) => c.trim().replace(/^"|"$/g, ""));
        const obj: Record<string, string> = {};
        headers.forEach((h, idx) => (obj[h] = cols[idx] || ""));
        return {
          name: obj.name,
          email: obj.email,
          discount_code: obj.discount_code,
          commission_rate: Number(obj.commission_rate) || 10,
          password: obj.password,
        };
      });

      const res = await fetch("/api/admin/import-affiliates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows }),
      });
      const data = await res.json();
      if (res.ok) {
        alert(
          `تم استيراد ${data.created} مسوّق بنجاح!` +
            (data.errors?.length
              ? `\nأخطاء (${data.errors.length}):\n${data.errors
                  .slice(0, 5)
                  .join("\n")}`
              : "")
        );
        await fetchAll();
      } else {
        alert(data.error || "حدث خطأ أثناء الاستيراد");
      }
    } finally {
      setImporting(false);
      e.target.value = "";
    }
  }

  function openAddModal() {
    setEditing(null);
    setForm({
      name: "",
      email: "",
      discount_code: "",
      commission_rate: "10",
      affiliate_link: "",
      password: "",
    });
    setModalOpen(true);
  }

  function openEditModal(aff: Affiliate) {
    setEditing(aff);
    setForm({
      name: aff.name,
      email: aff.email,
      discount_code: aff.discount_code || "",
      commission_rate: String(aff.commission_rate ?? 10),
      affiliate_link: aff.affiliate_link || "",
      password: "",
    });
    setModalOpen(true);
  }

  async function handleSaveAffiliate(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/admin/affiliates", {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          editing
            ? {
                id: editing.id,
                name: form.name,
                email: form.email,
                discount_code: form.discount_code,
                commission_rate: Number(form.commission_rate),
                affiliate_link: form.affiliate_link,
                password: form.password || undefined,
              }
            : {
                name: form.name,
                email: form.email,
                discount_code: form.discount_code,
                commission_rate: Number(form.commission_rate),
                affiliate_link: form.affiliate_link,
              }
        ),
      });
      const data = await res.json();
      if (!res.ok) {
        alert(data.error || "حدث خطأ أثناء الحفظ");
        return;
      }
      setModalOpen(false);
      if (!editing && data.credentials) {
        setNewCreds(data.credentials);
      }
      await fetchAll();
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(aff: Affiliate) {
    if (
      !confirm(
        `هل أنت متأكد من حذف المسوّق "${aff.name}" (${aff.discount_code}) نهائياً؟`
      )
    ) {
      return;
    }
    const res = await fetch("/api/admin/affiliates", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: aff.id }),
    });
    if (res.ok) {
      await fetchAll();
    } else {
      alert("حدث خطأ أثناء حذف المسوّق");
    }
  }

  async function handleMarkAsPaid(
    affiliateId: string,
    name: string,
    amount: number
  ) {
    if (
      !confirm(
        `هل أنت متأكد من تأكيد دفع عمولة "${name}" بمبلغ ${amount.toLocaleString()} ج.م عن الفترة (${fromDate} إلى ${toDate})؟`
      )
    ) {
      return;
    }

    setPayingId(affiliateId);
    const [year, month] = fromDate.split("-").map(Number);

    const res = await fetch("/api/admin/payout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ affiliateId, year, month }),
    });

    if (res.ok) {
      await fetchAll();
    } else {
      alert("حدث خطأ أثناء تحديث حالة الدفع");
    }
    setPayingId(null);
  }

  function handleExportSummary() {
    const headers = [
      "اسم المسوّق",
      "البريد الإلكتروني",
      "كود الخصم",
      "نسبة العمولة %",
      "مرات استخدام الكود",
      "طلبات تم تسليمها",
      "طلبات قيد الشحن",
      "إجمالي المبيعات",
      "إجمالي العمولة",
      "إجمالي البونص",
      "عدد الهدايا",
      "تكلفة الهدايا",
      "المتبقي للدفع (عمولات)",
      "المتبقي للدفع (بونص)",
    ];
    const rows = filteredAndSortedSummary.map((s) => [
      s.name,
      s.email,
      s.discount_code,
      s.commission_rate,
      s.usageCount,
      s.ordersCount,
      s.pendingOrdersCount,
      s.totalSales,
      s.totalCommission,
      s.totalBonuses,
      s.giftsCount,
      s.giftsCost,
      s.unpaidCommission,
      s.unpaidBonuses,
    ]);
    exportToCsv(`affiliates-summary-${fromDate}_to_${toDate}`, headers, rows);
  }

  function handleExportDetailedOrders() {
    const affMap = new Map(affiliates.map((a) => [a.id, a]));
    const headers = [
      "رقم الطلب",
      "التاريخ",
      "اسم المسوّق",
      "كود الخصم",
      "المنتجات",
      "مبلغ الطلب",
      "العمولة",
      "حالة التوصيل",
      "حالة الصرف",
    ];
    const rows = monthOrders.map((o) => {
      const aff = affMap.get(o.affiliate_id);
      const products = (o.items || [])
        .map((i) => `${i.title} (x${i.quantity})`)
        .join(" | ");
      return [
        o.order_number,
        new Date(o.created_at).toLocaleDateString("ar-EG"),
        aff?.name || "",
        aff?.discount_code || "",
        products,
        o.total_price,
        o.commission_amount,
        o.status === "paid" ? "تم التسليم" : "قيد التوصيل",
        o.payout_status === "paid" ? "تم الدفع" : "لم يتم الدفع",
      ];
    });
    exportToCsv(`affiliate-orders-${fromDate}_to_${toDate}`, headers, rows);
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-slate-500 font-medium">
        جاري تحميل لوحة الإدارة...
      </div>
    );
  }

  return (
    <div dir="rtl" className="min-h-screen bg-slate-50">
      <header className="bg-white border-b border-slate-200 sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <img
              src="/logo.png"
              alt="EZE-HEALTH"
              className="h-9 w-auto object-contain"
            />
            <h1 className="text-lg font-extrabold text-slate-900">
              لوحة إدارة EZE-HEALTH
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <button
              onClick={() => {
                setAnnForm({ title: "", message: "" });
                setAnnModalOpen(true);
              }}
              className="flex items-center gap-2 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 px-3 py-1.5 rounded-xl text-xs font-bold transition"
            >
              <Megaphone className="w-4 h-4" />
              إدارة الإعلانات ({announcements.length}/5)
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
              onClick={async () => {
                await supabase.auth.signOut();
                router.push("/login");
              }}
              className="p-2 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition"
              title="تسجيل الخروج"
            >
              <LogOut className="w-5 h-5" />
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        {/* Top KPIs */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm font-medium text-slate-500">
                إجمالي المبيعات المسلمة
              </span>
              <DollarSign className="w-5 h-5 text-indigo-600" />
            </div>
            <p className="text-2xl font-extrabold text-slate-900">
              {totals.sales.toLocaleString()}{" "}
              <span className="text-xs font-medium text-slate-400">ج.م</span>
            </p>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm font-medium text-slate-500">
                مستحقات للدفع (عمولات + بونص)
              </span>
              <Clock className="w-5 h-5 text-amber-600" />
            </div>
            <p className="text-2xl font-extrabold text-amber-600">
              {totals.unpaid.toLocaleString()}{" "}
              <span className="text-xs font-medium text-amber-400">ج.م</span>
            </p>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm font-medium text-slate-500">
                تم صرفه (عمولات + بونص)
              </span>
              <CheckCircle2 className="w-5 h-5 text-emerald-600" />
            </div>
            <p className="text-2xl font-extrabold text-emerald-600">
              {totals.paid.toLocaleString()}{" "}
              <span className="text-xs font-medium text-emerald-400">ج.م</span>
            </p>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm font-medium text-slate-500">
                هدايا المسوّقين ({totals.giftsCount} هدية)
              </span>
              <Package className="w-5 h-5 text-pink-600" />
            </div>
            <p className="text-2xl font-extrabold text-pink-600">
              {totals.giftsCost.toLocaleString()}{" "}
              <span className="text-xs font-medium text-pink-400">ج.م</span>
            </p>
          </div>
        </div>

        {/* Actions & Table */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-5 border-b border-slate-200 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <Users className="w-5 h-5 text-indigo-600" />
                <h2 className="font-bold text-slate-900">
                  ملخص المسوّقين ({filteredAndSortedSummary.length} /{" "}
                  {affiliates.length})
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={openAddModal}
                  className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-xl text-xs font-bold transition"
                >
                  <Plus className="w-4 h-4" />
                  إضافة مسوّق جديد
                </button>

                <label className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer">
                  <Upload className="w-4 h-4" />
                  {importing ? "جاري الاستيراد..." : "استيراد (CSV)"}
                  <input
                    type="file"
                    accept=".csv"
                    onChange={handleImportCsv}
                    disabled={importing}
                    className="hidden"
                  />
                </label>

                <button
                  onClick={handleExportSummary}
                  className="flex items-center gap-2 bg-slate-900 hover:bg-slate-800 text-white px-4 py-2 rounded-xl text-xs font-bold transition"
                >
                  <Download className="w-4 h-4" />
                  تصدير الملخص
                </button>

                <button
                  onClick={handleExportDetailedOrders}
                  className="flex items-center gap-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 px-4 py-2 rounded-xl text-xs font-bold transition"
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  تصدير الطلبات
                </button>
              </div>
            </div>

            {/* Search & Sort Bar */}
            <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100">
              <div className="relative flex-1 min-w-[220px]">
                <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="ابحث بكود الخصم أو اسم المسوّق..."
                  className="w-full pr-9 pl-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5">
                <ArrowUpDown className="w-4 h-4 text-slate-500" />
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortOption)}
                  className="bg-transparent text-xs font-bold text-slate-700 focus:outline-none"
                >
                  <option value="default">الترتيب الافتراضي (الأحدث)</option>
                  <option value="usage_desc">الأعلى استخداماً للكود</option>
                  <option value="usage_asc">الأقل استخداماً للكود</option>
                  <option value="comm_desc">الأعلى عمولة</option>
                  <option value="comm_asc">الأقل عمولة</option>
                  <option value="sales_desc">الأعلى مبيعات</option>
                  <option value="sales_asc">الأقل مبيعات</option>
                </select>
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm text-right">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="p-4 font-semibold">المسوّق (اضغط للتقرير)</th>
                  <th className="p-4 font-semibold">الكود</th>
                  <th className="p-4 font-semibold">الاستخدام</th>
                  <th className="p-4 font-semibold">الطلبات</th>
                  <th className="p-4 font-semibold">المبيعات</th>
                  <th className="p-4 font-semibold">العمولة</th>
                  <th className="p-4 font-semibold">البونص</th>
                  <th className="p-4 font-semibold">الهدايا</th>
                  <th className="p-4 font-semibold">المتبقي</th>
                  <th className="p-4 font-semibold">الصرف</th>
                  <th className="p-4 font-semibold">إدارة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredAndSortedSummary.length === 0 ? (
                  <tr>
                    <td
                      colSpan={11}
                      className="p-8 text-center text-slate-400 font-medium"
                    >
                      لا توجد نتائج مطابقة للبحث
                    </td>
                  </tr>
                ) : (
                  filteredAndSortedSummary.map((row) => (
                    <tr
                      key={row.id}
                      className="hover:bg-slate-50/70 transition"
                    >
                      <td className="p-4">
                        <button
                          onClick={() => setReportAffiliate(row)}
                          className="text-right group"
                        >
                          <div className="font-bold text-indigo-700 group-hover:underline flex items-center gap-1.5">
                            {row.name}
                            {row.paymentMethods.length > 0 && (
                              <span
                                title={`مسجل ${row.paymentMethods.length} وسيلة دفع`}
                                className="text-emerald-600 inline-flex items-center gap-0.5 text-[11px] font-extrabold"
                              >
                                <CreditCard className="w-3.5 h-3.5" />
                                ({row.paymentMethods.length})
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-500">
                            {row.email} • {row.commission_rate}%
                          </div>
                        </button>
                      </td>
                      <td className="p-4">
                        <span className="px-2.5 py-1 bg-slate-100 rounded-lg font-mono font-bold text-xs text-slate-800">
                          {row.discount_code}
                        </span>
                      </td>
                      <td className="p-4 font-extrabold text-slate-900">
                        {row.usageCount} مرة
                      </td>
                      <td className="p-4">
                        <div className="font-semibold text-slate-900">
                          {row.ordersCount} مسلّم
                        </div>
                        {row.pendingOrdersCount > 0 && (
                          <div className="text-xs text-amber-600 flex items-center gap-1">
                            <Truck className="w-3 h-3" />
                            {row.pendingOrdersCount} شحن
                          </div>
                        )}
                      </td>
                      <td className="p-4 font-semibold">
                        {row.totalSales.toLocaleString()} ج.م
                      </td>
                      <td className="p-4 font-bold text-slate-900">
                        {row.totalCommission.toLocaleString()} ج.م
                      </td>
                      <td className="p-4 font-bold text-purple-600">
                        {row.totalBonuses > 0
                          ? `${row.totalBonuses.toLocaleString()} ج.م`
                          : "—"}
                      </td>
                      <td className="p-4 text-xs">
                        {row.giftsCount > 0 ? (
                          <div>
                            <span className="font-bold text-pink-600">
                              {row.giftsCount} هدية
                            </span>
                            <div className="text-slate-500">
                              ({row.giftsCost.toLocaleString()} ج.م)
                            </div>
                          </div>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="p-4 font-extrabold text-amber-600">
                        {(
                          row.unpaidCommission + row.unpaidBonuses
                        ).toLocaleString()}{" "}
                        ج.م
                      </td>
                      <td className="p-4">
                        {row.unpaidCommission > 0 ? (
                          <button
                            disabled={payingId === row.id}
                            onClick={() =>
                              handleMarkAsPaid(
                                row.id,
                                row.name,
                                row.unpaidCommission
                              )
                            }
                            className="bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 rounded-xl text-xs font-bold transition shadow-sm disabled:opacity-50"
                          >
                            {payingId === row.id ? "..." : "صرف العمولة"}
                          </button>
                        ) : row.isFullyPaid ? (
                          <span className="inline-flex items-center gap-1 text-emerald-600 text-xs font-bold">
                            <CheckCircle2 className="w-4 h-4" /> تم الصرف
                          </span>
                        ) : (
                          <span className="text-slate-400 text-xs">—</span>
                        )}
                      </td>
                      <td className="p-4">
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => setReportAffiliate(row)}
                            className="p-1.5 text-slate-500 hover:text-purple-600 hover:bg-purple-50 rounded-lg transition"
                            title="تقرير المسوّق والبونص والهدايا"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => openEditModal(row)}
                            className="p-1.5 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition"
                            title="تعديل البيانات والعمولة والباسورد"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleDelete(row)}
                            className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition"
                            title="حذف المسوّق"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </main>

      {/* نافذة إدارة الإعلانات الثابتة (بحد أقصى 5) */}
      {annModalOpen && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-6 space-y-5 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-lg text-slate-900 flex items-center gap-2">
                <Megaphone className="w-5 h-5 text-amber-600" />
                إدارة الإعلانات المثبّتة ({announcements.length}/5)
              </h3>
              <button
                onClick={() => setAnnModalOpen(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {announcements.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-bold text-slate-500">
                  الإعلانات الظاهرة حالياً للمسوّقين:
                </p>
                {announcements.map((ann) => (
                  <div
                    key={ann.id}
                    className="bg-amber-50 border border-amber-200 rounded-xl p-3 flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-amber-950 text-sm">
                        {ann.title}
                      </p>
                      <p className="text-xs text-amber-900 mt-0.5 whitespace-pre-line">
                        {ann.message}
                      </p>
                    </div>
                    <button
                      onClick={() => handleDeleteAnnouncement(ann.id)}
                      className="p-1.5 text-rose-500 hover:bg-rose-100 rounded-lg transition shrink-0"
                      title="حذف الإعلان"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {announcements.length < 5 ? (
              <form
                onSubmit={handleSaveAnnouncement}
                className="space-y-3 pt-3 border-t border-slate-200"
              >
                <p className="text-xs font-bold text-slate-700">
                  إضافة إعلان جديد:
                </p>
                <div>
                  <label className="text-xs font-bold text-slate-600">
                    عنوان الإعلان
                  </label>
                  <input
                    required
                    value={annForm.title}
                    onChange={(e) =>
                      setAnnForm({ ...annForm, title: e.target.value })
                    }
                    className="w-full border border-slate-200 rounded-xl p-2.5 text-sm mt-1 focus:outline-none focus:border-amber-500"
                    placeholder="مثلاً: مسابقة بونص نهاية الشهر!"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-600">
                    نص الرسالة
                  </label>
                  <textarea
                    required
                    rows={3}
                    value={annForm.message}
                    onChange={(e) =>
                      setAnnForm({ ...annForm, message: e.target.value })
                    }
                    className="w-full border border-slate-200 rounded-xl p-2.5 text-sm mt-1 focus:outline-none focus:border-amber-500"
                    placeholder="أكتر 10 أكواد هتحقق أوردرات الشهر ده هيكون ليها بونص إضافي..."
                  />
                </div>
                <button
                  disabled={savingAnn}
                  className="w-full bg-amber-600 hover:bg-amber-700 text-white py-2.5 rounded-xl font-bold text-sm transition disabled:opacity-50"
                >
                  {savingAnn ? "جاري النشر..." : "+ نشر إعلان جديد"}
                </button>
              </form>
            ) : (
              <p className="text-xs text-rose-600 font-bold text-center bg-rose-50 p-3 rounded-xl">
                وصلت للحد الأقصى (5 إعلانات). احذف إعلاناً عشان تقدر تضيف غيره.
              </p>
            )}
          </div>
        </div>
      )}

      {/* نافذة التقرير الكامل للمسوّق + بيانات الدفع + البونص + الهدايا */}
      {reportAffiliate && reportData && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl w-full max-w-4xl max-h-[90vh] overflow-y-auto p-6 space-y-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-4">
              <div>
                <h3 className="text-xl font-extrabold text-slate-900">
                  تقرير المسوّق: {reportData.affiliate.name}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  كود الخصم:{" "}
                  <span className="font-mono font-bold">
                    {reportData.affiliate.discount_code}
                  </span>{" "}
                  — الفترة: {fromDate} إلى {toDate}
                </p>
              </div>
              <button
                onClick={() => setReportAffiliate(null)}
                className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-xl"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* بيانات استلام العمولة (عرض كل الوسائل المسجلة حتى 3) */}
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
              <div className="flex items-center gap-2 font-bold text-slate-800">
                <CreditCard className="w-4 h-4 text-emerald-600" />
                <span>
                  وسائل استلام العمولة المسجلة ({reportData.paymentMethods.length}/3):
                </span>
              </div>
              {reportData.paymentMethods.length > 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {reportData.paymentMethods.map((pm, idx) => (
                    <div
                      key={`${pm.method}-${idx}`}
                      className="bg-white border border-slate-200 rounded-xl p-3.5 text-xs space-y-1.5"
                    >
                      <div className="font-extrabold text-emerald-700">
                        {pm.method === "instapay"
                          ? "InstaPay"
                          : pm.method === "wallet"
                          ? "محفظة إلكترونية (Wallet Cash)"
                          : "حساب بنكي"}
                      </div>
                      <div className="text-slate-700">
                        <span className="text-slate-400">
                          اسم صاحب الحساب:{" "}
                        </span>
                        <span className="font-bold">{pm.account_name}</span>
                      </div>
                      {pm.method === "instapay" && (
                        <div className="text-slate-700">
                          <span className="text-slate-400">إنستاباي: </span>
                          <span className="font-mono font-bold" dir="ltr">
                            {pm.instapay_address}
                          </span>
                        </div>
                      )}
                      {pm.method === "wallet" && (
                        <div className="text-slate-700">
                          <span className="text-slate-400">رقم المحفظة: </span>
                          <span className="font-mono font-bold" dir="ltr">
                            {pm.wallet_phone}
                          </span>
                        </div>
                      )}
                      {pm.method === "bank" && (
                        <div className="text-slate-700 space-y-0.5">
                          <div>
                            <span className="text-slate-400">البنك: </span>
                            <span className="font-bold">{pm.bank_name}</span>
                          </div>
                          <div>
                            <span className="text-slate-400">الحساب: </span>
                            <span className="font-mono font-bold" dir="ltr">
                              {pm.bank_account}
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-400">
                  لم يقم المسوّق بإضافة بيانات استلام العمولة بعد.
                </p>
              )}
            </div>

            {/* كروت ملخص المسوّق */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                <span className="text-xs text-slate-500">أوردرات الفترة</span>
                <p className="text-lg font-extrabold text-slate-900 mt-1">
                  {reportData.deliveredCount} مسلّم
                </p>
                <span className="text-xs text-amber-600">
                  {reportData.inTransitCount} قيد الشحن
                </span>
              </div>
              <div className="bg-emerald-50 p-4 rounded-xl border border-emerald-200">
                <span className="text-xs text-emerald-700">
                  تم دفعه (عمولات + بونص)
                </span>
                <p className="text-lg font-extrabold text-emerald-700 mt-1">
                  {reportData.totalPaid.toLocaleString()} ج.م
                </p>
              </div>
              <div className="bg-amber-50 p-4 rounded-xl border border-amber-200">
                <span className="text-xs text-amber-700">
                  مستحق للدفع الآن
                </span>
                <p className="text-lg font-extrabold text-amber-700 mt-1">
                  {reportData.totalUnpaid.toLocaleString()} ج.م
                </p>
              </div>
              <div className="bg-pink-50 p-4 rounded-xl border border-pink-200">
                <span className="text-xs text-pink-700">
                  الهدايا ({reportData.giftsCount} هدية)
                </span>
                <p className="text-lg font-extrabold text-pink-700 mt-1">
                  {reportData.giftsCost.toLocaleString()} ج.م
                </p>
              </div>
            </div>

            {/* قسم البونص */}
            <div className="bg-purple-50/60 border border-purple-200 rounded-2xl p-4 space-y-4">
              <div className="flex items-center gap-2 font-bold text-purple-900">
                <Gift className="w-5 h-5 text-purple-600" />
                <h4>إدارة البونص للمسوّق</h4>
              </div>

              <form onSubmit={handleAddBonus} className="flex flex-wrap gap-2">
                <input
                  type="number"
                  required
                  min="1"
                  step="any"
                  placeholder="مبلغ البونص (ج.م)"
                  value={bonusForm.amount}
                  onChange={(e) =>
                    setBonusForm({ ...bonusForm, amount: e.target.value })
                  }
                  className="w-40 bg-white border border-purple-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-purple-500"
                />
                <input
                  type="text"
                  placeholder="السبب (مثلاً: تحقيق تارجت الشهر)"
                  value={bonusForm.reason}
                  onChange={(e) =>
                    setBonusForm({ ...bonusForm, reason: e.target.value })
                  }
                  className="flex-1 min-w-[200px] bg-white border border-purple-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-purple-500"
                />
                <button
                  disabled={savingBonus}
                  className="bg-purple-600 hover:bg-purple-700 text-white px-4 py-2 rounded-xl text-sm font-bold transition disabled:opacity-50"
                >
                  {savingBonus ? "..." : "+ إضافة بونص"}
                </button>
              </form>

              {reportData.bonuses.length > 0 && (
                <div className="space-y-2">
                  {reportData.bonuses.map((b) => (
                    <div
                      key={b.id}
                      className="bg-white p-3 rounded-xl border border-purple-100 flex items-center justify-between gap-3 text-sm"
                    >
                      <div>
                        <span className="font-extrabold text-purple-700">
                          {Number(b.amount).toLocaleString()} ج.م
                        </span>
                        <span className="text-slate-600 mx-2">
                          - {b.reason}
                        </span>
                        <span className="text-xs text-slate-400">
                          ({new Date(b.created_at).toLocaleDateString("ar-EG")})
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        {b.status === "unpaid" ? (
                          <button
                            disabled={payingBonusId === b.id}
                            onClick={() => handlePayBonus(b.id)}
                            className="bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1 rounded-lg text-xs font-bold"
                          >
                            {payingBonusId === b.id ? "..." : "تأكيد الدفع"}
                          </button>
                        ) : (
                          <span className="text-emerald-600 text-xs font-bold flex items-center gap-1">
                            <CheckCircle2 className="w-4 h-4" /> تم الدفع
                          </span>
                        )}
                        <button
                          onClick={() => handleDeleteBonus(b.id)}
                          className="p-1 text-slate-400 hover:text-rose-600"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* قسم الهدايا (اسم الهدية × العدد × سعر القطعة) */}
            <div className="bg-pink-50/60 border border-pink-200 rounded-2xl p-4 space-y-4">
              <div className="flex items-center gap-2 font-bold text-pink-900">
                <Package className="w-5 h-5 text-pink-600" />
                <h4>إدارة الهدايا للمسوّق</h4>
              </div>

              <form
                onSubmit={handleAddGift}
                className="flex flex-wrap items-center gap-2"
              >
                <input
                  type="text"
                  required
                  placeholder="اسم الهدية (مثلاً: بوكس منتجات)"
                  value={giftForm.description}
                  onChange={(e) =>
                    setGiftForm({ ...giftForm, description: e.target.value })
                  }
                  className="flex-1 min-w-[180px] bg-white border border-pink-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-pink-500"
                />
                <input
                  type="number"
                  required
                  min="1"
                  placeholder="العدد"
                  value={giftForm.quantity}
                  onChange={(e) =>
                    setGiftForm({ ...giftForm, quantity: e.target.value })
                  }
                  className="w-20 bg-white border border-pink-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-pink-500"
                />
                <input
                  type="number"
                  required
                  min="0"
                  step="any"
                  placeholder="سعر القطعة (ج.م)"
                  value={giftForm.unit_cost}
                  onChange={(e) =>
                    setGiftForm({ ...giftForm, unit_cost: e.target.value })
                  }
                  className="w-36 bg-white border border-pink-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-pink-500"
                />
                <button
                  disabled={savingGift}
                  className="bg-pink-600 hover:bg-pink-700 text-white px-4 py-2 rounded-xl text-sm font-bold transition disabled:opacity-50"
                >
                  {savingGift
                    ? "..."
                    : `+ إضافة (${(
                        (Number(giftForm.quantity) || 1) *
                        (Number(giftForm.unit_cost) || 0)
                      ).toLocaleString()} ج.م)`}
                </button>
              </form>

              {reportData.gifts.length > 0 && (
                <div className="space-y-2">
                  {reportData.gifts.map((g) => (
                    <div
                      key={g.id}
                      className="bg-white p-3 rounded-xl border border-pink-100 flex items-center justify-between gap-3 text-sm"
                    >
                      <div>
                        <span className="font-bold text-slate-800">
                          {g.description}
                        </span>
                        <span className="text-xs bg-pink-100 text-pink-800 font-bold px-2 py-0.5 rounded-full mx-1.5">
                          ×{g.quantity || 1}
                        </span>
                        <span className="text-pink-700 font-extrabold mx-1">
                          (الإجمالي: {Number(g.cost).toLocaleString()} ج.م)
                        </span>
                        <span className="text-xs text-slate-400">
                          {new Date(g.created_at).toLocaleDateString("ar-EG")}
                        </span>
                      </div>
                      <button
                        onClick={() => handleDeleteGift(g.id)}
                        className="p-1 text-slate-400 hover:text-rose-600"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* جدول أوردرات المسوّق */}
            <div className="space-y-2">
              <h4 className="font-bold text-slate-900">
                أوردرات المسوّق خلال الفترة ({reportData.orders.length})
              </h4>
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-xs text-right">
                  <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="p-3">رقم الطلب</th>
                      <th className="p-3">التاريخ</th>
                      <th className="p-3">قيمة الطلب</th>
                      <th className="p-3">العمولة</th>
                      <th className="p-3">حالة الشحن (بوستا)</th>
                      <th className="p-3">حالة الصرف</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {reportData.orders.length === 0 ? (
                      <tr>
                        <td
                          colSpan={6}
                          className="p-6 text-center text-slate-400"
                        >
                          لا توجد أوردرات في هذه الفترة
                        </td>
                      </tr>
                    ) : (
                      reportData.orders.map((o) => (
                        <tr key={o.id}>
                          <td className="p-3 font-mono font-bold">
                            {o.order_number}
                          </td>
                          <td className="p-3 text-slate-500">
                            {new Date(o.created_at).toLocaleDateString("ar-EG")}
                          </td>
                          <td className="p-3 font-semibold">
                            {Number(o.total_price).toLocaleString()} ج.م
                          </td>
                          <td className="p-3 font-bold text-indigo-700">
                            {Number(o.commission_amount).toLocaleString()} ج.م
                          </td>
                          <td className="p-3">
                            {o.status === "paid" ? (
                              <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 font-bold">
                                تم التسليم
                              </span>
                            ) : o.status === "pending" ? (
                              <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 font-bold">
                                قيد التوصيل
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 font-bold">
                                ملغي / مرتجع
                              </span>
                            )}
                          </td>
                          <td className="p-3">
                            {o.status !== "paid" ? (
                              <span className="text-slate-400">—</span>
                            ) : o.payout_status === "paid" ? (
                              <span className="text-emerald-600 font-bold">
                                تم الدفع
                              </span>
                            ) : (
                              <span className="text-amber-600 font-bold">
                                لم يُدفع بعد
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
          </div>
        </div>
      )}

      {/* نافذة إضافة / تعديل مسوّق */}
      {modalOpen && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl w-full max-w-md p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-lg text-slate-900">
                {editing ? "تعديل بيانات المسوّق" : "إضافة مسوّق جديد"}
              </h3>
              <button
                onClick={() => setModalOpen(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveAffiliate} className="space-y-3">
              <div>
                <label className="text-xs font-bold text-slate-600">
                  اسم المسوّق
                </label>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full border border-slate-200 rounded-xl p-2.5 text-sm mt-1 focus:outline-none focus:border-indigo-500"
                  placeholder="مثلاً: كريم أحمد"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-600">
                  البريد الإلكتروني
                </label>
                <input
                  required
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="w-full border border-slate-200 rounded-xl p-2.5 text-sm mt-1 focus:outline-none focus:border-indigo-500"
                  placeholder="karim10@eze-health.com"
                />
              </div>

              {editing && (
                <div>
                  <label className="text-xs font-bold text-slate-600">
                    كلمة مرور جديدة (اختياري — اتركها فارغة للإبقاء على الحالية)
                  </label>
                  <input
                    type="text"
                    value={form.password}
                    onChange={(e) =>
                      setForm({ ...form, password: e.target.value })
                    }
                    className="w-full border border-slate-200 rounded-xl p-2.5 text-sm mt-1 font-mono focus:outline-none focus:border-indigo-500"
                    placeholder="اكتب باسورد جديد لتغييره"
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-600">
                    كود الخصم
                  </label>
                  <input
                    required
                    value={form.discount_code}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        discount_code: e.target.value.toUpperCase(),
                      })
                    }
                    className="w-full border border-slate-200 rounded-xl p-2.5 text-sm mt-1 font-mono focus:outline-none focus:border-indigo-500"
                    placeholder="KARIM10"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-600">
                    نسبة العمولة (%)
                  </label>
                  <input
                    required
                    type="number"
                    step="0.5"
                    min="0"
                    max="100"
                    value={form.commission_rate}
                    onChange={(e) =>
                      setForm({ ...form, commission_rate: e.target.value })
                    }
                    className="w-full border border-slate-200 rounded-xl p-2.5 text-sm mt-1 focus:outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-600">
                  لينك التسويق (Affiliate Link)
                </label>
                <input
                  type="url"
                  dir="ltr"
                  value={form.affiliate_link}
                  onChange={(e) =>
                    setForm({ ...form, affiliate_link: e.target.value })
                  }
                  className="w-full border border-slate-200 rounded-xl p-2.5 text-sm mt-1 focus:outline-none focus:border-indigo-500 text-left"
                  placeholder="https://eze-health.com/?ref=KARIM10"
                />
              </div>

              <button
                disabled={saving}
                className="w-full bg-indigo-600 hover:bg-indigo-700 text-white py-2.5 rounded-xl font-bold text-sm transition disabled:opacity-50"
              >
                {saving
                  ? "جاري الحفظ..."
                  : editing
                  ? "حفظ التعديلات"
                  : "إنشاء الحساب وتوليد الباسورد"}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* نافذة عرض بيانات الدخول للمسوّق الجديد */}
      {newCreds && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl w-full max-w-md p-6 space-y-4 shadow-xl">
            <div className="flex items-center gap-2 text-emerald-600 font-bold">
              <CheckCircle2 className="w-6 h-6" />
              <h3>تم إنشاء حساب المسوّق بنجاح!</h3>
            </div>
            <p className="text-xs text-slate-500">
              انسخ البيانات دي وابعتها للمسوّق عشان يقدر يسجل دخول فوراً:
            </p>
            <div
              dir="ltr"
              className="bg-slate-50 p-4 rounded-xl space-y-2 text-sm font-mono border border-slate-200 text-left"
            >
              <div>
                <span className="text-slate-400">Email:</span> {newCreds.email}
              </div>
              <div>
                <span className="text-slate-400">Password:</span>{" "}
                {newCreds.password}
              </div>
              <div>
                <span className="text-slate-400">Code:</span>{" "}
                {newCreds.discount_code}
              </div>
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => {
                  navigator.clipboard.writeText(
                    `بيانات الدخول لـ EZE-HEALTH:\nالإيميل: ${newCreds.email}\nكلمة المرور: ${newCreds.password}\nكود الخصم: ${newCreds.discount_code}`
                  );
                  setCopied(true);
                  setTimeout(() => setCopied(false), 2000);
                }}
                className="flex-1 flex items-center justify-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white py-2.5 rounded-xl text-sm font-bold transition"
              >
                {copied ? (
                  <Check className="w-4 h-4" />
                ) : (
                  <Copy className="w-4 h-4" />
                )}
                {copied ? "تم النسخ!" : "نسخ البيانات"}
              </button>
              <button
                onClick={() => setNewCreds(null)}
                className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 rounded-xl text-sm font-bold text-slate-700 transition"
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}