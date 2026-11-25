"use client";

import { useEffect, useState, useMemo, useCallback } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import ExcelJS from "exceljs";
import {
  Download,
  ArrowDownToLine,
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
  EyeOff,
  Truck,
  Search,
  ArrowUpDown,
  Megaphone,
  CreditCard,
  Package,
  RefreshCw,
  ShoppingBag,
  FileText,
  ListOrdered,
  KeyRound,
  Mail,
  ShieldCheck,
  AlertCircle,
  MapPin,
} from "lucide-react";
import { exportToCsv } from "@/lib/exportCsv";
import { exportBostaGiftsXlsx, type BostaGiftRow } from "@/lib/exportBostaGifts";
import { BOSTA_GOVERNORATES } from "@/lib/bostaGovernorates";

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

type Affiliate = {
  id: string;
  name: string;
  email: string;
  discount_code: string;
  commission_rate: number;
  affiliate_link?: string | null;
  plain_password?: string | null;
  payment_info?: PaymentInfo;
  shipping_info?: ShippingInfo | null;
};

type AdminAccount = {
  id: string;
  name: string;
  email: string;
  admin_password?: string | null;
};

type Order = {
  id: string;
  order_number: string;
  affiliate_id: string;
  items: { title: string; quantity: number; price: string }[] | string;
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

type ReportOrderStatusFilter =
  | "all"
  | "paid"
  | "pending"
  | "cancelled_refunded";

type ReportOrderSort =
  | "date_desc"
  | "date_asc"
  | "status_delivered_first"
  | "status_shipping_first"
  | "status_cancelled_first";

const USAGE_TIER_STEP = 10;
const USAGE_TIER_REWARD = 100;
const CARRYOVER_START_DATE = "2026-11-01";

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

function isValidElevenDigitPhone(value: string): boolean {
  return /^\d{11}$/.test(value.trim());
}

function calcUsageTierReward(usageCount: number): number {
  return (
    Math.floor(Math.max(0, usageCount) / USAGE_TIER_STEP) * USAGE_TIER_REWARD
  );
}

function buildDefaultAffiliateLink(code: string): string {
  const cleanCode = code.trim().toLowerCase();
  if (!cleanCode) return "";
  return `https://eze-health.com/discount/${cleanCode}`;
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

function normalizePaymentMethods(info: PaymentInfo): PaymentMethodItem[] {
  if (!info) return [];
  if (Array.isArray(info)) return info.slice(0, 3);
  return [info];
}

function parseOrderItems(
  rawItems: Order["items"]
): { title: string; quantity: number; price?: string }[] {
  if (Array.isArray(rawItems)) return rawItems;
  if (typeof rawItems === "string" && rawItems.trim()) {
    try {
      const parsed = JSON.parse(rawItems);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

function escapeHtml(str: string | number): string {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export default function AdminDashboard() {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);

  const [adminAccount, setAdminAccount] = useState<AdminAccount | null>(null);
  const [showAdminPassword, setShowAdminPassword] = useState(false);
  const [adminCredModalOpen, setAdminCredModalOpen] = useState(false);
  const [adminCredForm, setAdminCredForm] = useState({
    email: "",
    password: "",
  });
  const [savingAdminCred, setSavingAdminCred] = useState(false);

  const [affiliates, setAffiliates] = useState<Affiliate[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [bonuses, setBonuses] = useState<Bonus[]>([]);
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

  const isCarryoverBeforeFromDate = useCallback(
    (dateStr: string) => {
      if (!fromDate) return false;
      const day = toCairoDateStr(dateStr);
      return Boolean(day && day >= CARRYOVER_START_DATE && day < fromDate);
    },
    [fromDate]
  );

  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState<SortOption>("default");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [copiedRowId, setCopiedRowId] = useState<string | null>(null);

  const [payingKey, setPayingKey] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [importing, setImporting] = useState(false);
  const [exportingBosta, setExportingBosta] = useState(false);
  const [exportingCreds, setExportingCreds] = useState(false);
  const [syncingShopify, setSyncingShopify] = useState(false);

  // نافذة إضافة / تعديل مسوّق (الأساسية + الشحن + الدفع)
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

  const [editShipEnabled, setEditShipEnabled] = useState(false);
  const [editShipForm, setEditShipForm] = useState<ShippingInfo>({
    full_name: "",
    phone1: "",
    phone2: "",
    city: BOSTA_GOVERNORATES[0],
    area: "",
    address: "",
    landmark: "",
  });

  const [editPayEnabledMethods, setEditPayEnabledMethods] = useState({
    instapay: false,
    wallet: false,
    bank: false,
  });
  const [editInstapay, setEditInstapay] = useState({
    account_name: "",
    instapay_address: "",
  });
  const [editWallet, setEditWallet] = useState({
    account_name: "",
    wallet_phone: "",
  });
  const [editBank, setEditBank] = useState({
    account_name: "",
    bank_name: EGYPTIAN_BANKS[0],
    bank_account: "",
  });

  const [saving, setSaving] = useState(false);

  const [annModalOpen, setAnnModalOpen] = useState(false);
  const [annForm, setAnnForm] = useState({ title: "", message: "" });
  const [savingAnn, setSavingAnn] = useState(false);

  const [newCreds, setNewCreds] = useState<{
    email: string;
    password: string;
    discount_code: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  const [reportAffiliate, setReportAffiliate] = useState<Affiliate | null>(
    null
  );
  const [reportOrderFilter, setReportOrderFilter] =
    useState<ReportOrderStatusFilter>("all");
  const [reportOrderSort, setReportOrderSort] =
    useState<ReportOrderSort>("date_desc");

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
    if (!user) {
      router.push("/login");
      return;
    }

    let allOrders: Order[] = [];
    let from = 0;
    const step = 1000;
    while (true) {
      const { data: batch, error: ordErr } = await supabase
        .from("affiliate_orders")
        .select("*")
        .order("created_at", { ascending: false })
        .range(from, from + step - 1);

      if (ordErr || !batch || batch.length === 0) break;
      allOrders = allOrders.concat(batch as Order[]);
      if (batch.length < step) break;
      from += step;
    }

    const [
      { data: selfProfile },
      { data: affs },
      bonusRes,
      giftRes,
      annRes,
    ] = await Promise.all([
      supabase
        .from("affiliates")
        .select("id, name, email, admin_password")
        .eq("id", user.id)
        .single(),
      supabase
        .from("affiliates")
        .select("*")
        .eq("role", "affiliate")
        .order("created_at", { ascending: false }),
      fetch("/api/admin/bonuses")
        .then((r) => (r.ok ? r.json() : { bonuses: [] }))
        .catch(() => ({ bonuses: [] })),
      fetch("/api/admin/gifts")
        .then((r) => (r.ok ? r.json() : { gifts: [] }))
        .catch(() => ({ gifts: [] })),
      fetch("/api/admin/announcements")
        .then((r) => (r.ok ? r.json() : { announcements: [] }))
        .catch(() => ({ announcements: [] })),
    ]);

    setAdminAccount({
      id: selfProfile?.id || user.id,
      name: selfProfile?.name || "الأدمن",
      email: selfProfile?.email || user.email || "",
      admin_password: selfProfile?.admin_password ?? null,
    });
    setAffiliates((affs as Affiliate[]) || []);
    setOrders(allOrders);
    setBonuses((bonusRes.bonuses as Bonus[]) || []);
    setGifts((giftRes.gifts as AffiliateGift[]) || []);
    setAnnouncements((annRes.announcements as Announcement[]) || []);
    setLoading(false);
  }, [router, supabase]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  function openAffiliateReport(aff: Affiliate) {
    setReportOrderFilter("all");
    setReportOrderSort("date_desc");
    setReportAffiliate(aff);
  }

  function closeAffiliateReport() {
    setReportAffiliate(null);
    setSearchQuery("");
  }

  function openAdminCredModal() {
    setAdminCredForm({
      email: adminAccount?.email || "",
      password: adminAccount?.admin_password || "",
    });
    setAdminCredModalOpen(true);
  }

  async function handleSaveAdminCredentials(e: React.FormEvent) {
    e.preventDefault();
    setSavingAdminCred(true);
    try {
      const payload: { email?: string; password?: string } = {};
      if (adminCredForm.email.trim()) {
        payload.email = adminCredForm.email.trim();
      }
      if (adminCredForm.password.trim()) {
        payload.password = adminCredForm.password.trim();
      }

      const res = await fetch("/api/admin/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        alert(data.error || "حدث خطأ أثناء تحديث بيانات الأدمن");
        return;
      }

      setAdminAccount((prev) => ({
        id: prev?.id || "",
        name: prev?.name || "الأدمن",
        email: data.email || adminCredForm.email.trim(),
        admin_password:
          data.password !== undefined
            ? data.password
            : adminCredForm.password.trim() || prev?.admin_password || null,
      }));
      setAdminCredModalOpen(false);
      alert("تم تحديث بيانات حساب الأدمن بنجاح!");
    } finally {
      setSavingAdminCred(false);
    }
  }

  const allRangeOrders = useMemo(
    () => orders.filter((o) => isInDateRange(o.created_at)),
    [orders, isInDateRange]
  );

  const priorUnpaidDeliveredOrders = useMemo(
    () =>
      orders.filter(
        (o) =>
          isCarryoverBeforeFromDate(o.created_at) &&
          o.status === "paid" &&
          o.payout_status === "unpaid"
      ),
    [orders, isCarryoverBeforeFromDate]
  );

  const monthBonuses = useMemo(
    () => bonuses.filter((b) => isInDateRange(b.created_at)),
    [bonuses, isInDateRange]
  );

  const monthGifts = useMemo(
    () => gifts.filter((g) => isInDateRange(g.created_at)),
    [gifts, isInDateRange]
  );

  const orderStats = useMemo(() => {
    const total = allRangeOrders.length;
    const delivered = allRangeOrders.filter((o) => o.status === "paid").length;
    const inShipping = allRangeOrders.filter(
      (o) => o.status === "pending"
    ).length;
    const awaitingBosta = allRangeOrders.filter(
      (o) => o.status === "unfulfilled"
    ).length;
    const cancelledOrRefunded = allRangeOrders.filter(
      (o) => o.status === "cancelled" || o.status === "refunded"
    ).length;

    return {
      total,
      delivered,
      inShipping,
      awaitingBosta,
      totalInTransit: inShipping + awaitingBosta,
      cancelledOrRefunded,
    };
  }, [allRangeOrders]);

  const summary = useMemo(() => {
    const ordersByAff = new Map<string, Order[]>();
    for (const o of allRangeOrders) {
      const list = ordersByAff.get(o.affiliate_id) || [];
      list.push(o);
      ordersByAff.set(o.affiliate_id, list);
    }

    const priorUnpaidByAff = new Map<string, Order[]>();
    for (const o of priorUnpaidDeliveredOrders) {
      const list = priorUnpaidByAff.get(o.affiliate_id) || [];
      list.push(o);
      priorUnpaidByAff.set(o.affiliate_id, list);
    }

    const bonusesByAff = new Map<string, Bonus[]>();
    for (const b of monthBonuses) {
      const list = bonusesByAff.get(b.affiliate_id) || [];
      list.push(b);
      bonusesByAff.set(b.affiliate_id, list);
    }

    const giftsByAff = new Map<string, AffiliateGift[]>();
    for (const g of monthGifts) {
      const list = giftsByAff.get(g.affiliate_id) || [];
      list.push(g);
      giftsByAff.set(g.affiliate_id, list);
    }

    return affiliates.map((aff) => {
      const affOrders = ordersByAff.get(aff.id) || [];
      const deliveredOrders = affOrders.filter((o) => o.status === "paid");
      const pendingDeliveryOrders = affOrders.filter(
        (o) => o.status === "pending"
      );

      const priorUnpaidOrders = priorUnpaidByAff.get(aff.id) || [];
      const priorUnpaidCommission = priorUnpaidOrders.reduce(
        (s, o) => s + Number(o.commission_amount),
        0
      );

      const totalSales = deliveredOrders.reduce(
        (s, o) => s + Number(o.total_price),
        0
      );
      const periodCommission = deliveredOrders.reduce(
        (s, o) => s + Number(o.commission_amount),
        0
      );
      const periodUnpaidCommission = deliveredOrders
        .filter((o) => o.payout_status === "unpaid")
        .reduce((s, o) => s + Number(o.commission_amount), 0);

      const totalCommission = periodCommission + priorUnpaidCommission;
      const unpaidCommission = periodUnpaidCommission + priorUnpaidCommission;

      const affBonuses = bonusesByAff.get(aff.id) || [];
      const unpaidBonusItems = affBonuses.filter((b) => b.status === "unpaid");
      const unpaidBonuses = unpaidBonusItems.reduce(
        (s, b) => s + Number(b.amount),
        0
      );
      const paidBonuses = affBonuses
        .filter((b) => b.status === "paid")
        .reduce((s, b) => s + Number(b.amount), 0);
      const totalBonuses = unpaidBonuses + paidBonuses;

      const affGifts = giftsByAff.get(aff.id) || [];
      const giftsCount = affGifts.reduce(
        (s, g) => s + Number(g.quantity || 1),
        0
      );
      const giftsCost = affGifts.reduce((s, g) => s + Number(g.cost), 0);

      const usageCount = affOrders.length;
      const usageReward = calcUsageTierReward(usageCount);
      const grandTotal = totalCommission + totalBonuses + usageReward;

      const hasCommission =
        Number(aff.commission_rate ?? 0) > 0 && totalCommission > 0;
      const hasPaidOutAnything =
        periodCommission - periodUnpaidCommission > 0 || paidBonuses > 0;

      return {
        ...aff,
        paymentMethods: normalizePaymentMethods(aff.payment_info ?? null),
        affGiftsList: affGifts,
        unpaidBonusIds: unpaidBonusItems.map((b) => b.id),
        priorUnpaidOrders,
        priorUnpaidCount: priorUnpaidOrders.length,
        priorUnpaidCommission,
        usageCount,
        usageReward,
        grandTotal,
        ordersCount: deliveredOrders.length,
        pendingOrdersCount: pendingDeliveryOrders.length,
        totalSales,
        totalCommission,
        unpaidCommission,
        unpaidBonuses,
        paidBonuses,
        totalBonuses,
        giftsCount,
        giftsCost,
        hasCommission,
        hasPaidOutAnything,
        isFullyPaid:
          hasCommission &&
          deliveredOrders.length > 0 &&
          unpaidCommission === 0,
      };
    });
  }, [
    affiliates,
    allRangeOrders,
    priorUnpaidDeliveredOrders,
    monthBonuses,
    monthGifts,
  ]);

  const overdueSummary = useMemo(
    () => summary.filter((s) => s.priorUnpaidCount > 0),
    [summary]
  );

  const overdueTotals = useMemo(
    () => ({
      ordersCount: priorUnpaidDeliveredOrders.length,
      commissionAmount: priorUnpaidDeliveredOrders.reduce(
        (s, o) => s + Number(o.commission_amount),
        0
      ),
      affiliatesCount: overdueSummary.length,
    }),
    [priorUnpaidDeliveredOrders, overdueSummary]
  );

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

  const rankMap = useMemo(() => {
    const map = new Map<string, number>();
    filteredAndSortedSummary.forEach((row, index) => {
      map.set(row.id, index + 1);
    });
    return map;
  }, [filteredAndSortedSummary]);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  function toggleRowSelection(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  function selectTopN(count: number) {
    const topIds = filteredAndSortedSummary.slice(0, count).map((r) => r.id);
    setSelectedIds(topIds);
  }

  function clearSelection() {
    setSelectedIds([]);
  }

  function handleDownloadAffiliatePdf(row: (typeof summary)[number]) {
    const printWin = window.open("", "_blank", "width=800,height=720");
    if (!printWin) {
      alert("يرجى السماح بفتح النوافذ المنبثقة (Pop-ups) لتحميل ملف PDF.");
      return;
    }

    printWin.document.write(`
      <!DOCTYPE html>
      <html lang="ar" dir="rtl">
      <head>
        <meta charset="UTF-8" />
        <title>تقرير ${escapeHtml(row.name)} - EZE-HEALTH</title>
        <style>
          * { box-sizing: border-box; font-family: Tahoma, Arial, sans-serif; }
          body { margin: 28px; color: #0f172a; background: #ffffff; }
          .header { border-bottom: 2px solid #1e1b4b; padding-bottom: 14px; margin-bottom: 22px; display: flex; justify-content: space-between; align-items: flex-start; }
          .title { font-size: 20px; font-weight: 800; color: #1e1b4b; margin: 0 0 6px; }
          .sub { font-size: 13px; color: #475569; line-height: 1.7; }
          .code { font-family: monospace; background: #eef2ff; color: #3730a3; padding: 2px 8px; border-radius: 6px; font-weight: 700; }
          table { width: 100%; border-collapse: collapse; margin-top: 10px; font-size: 14px; }
          th, td { border: 1px solid #e2e8f0; padding: 12px 14px; text-align: right; }
          th { background: #f8fafc; color: #334155; font-weight: 700; width: 55%; }
          td { font-weight: 800; color: #0f172a; }
          .total-row th { background: #1e1b4b; color: #ffffff; font-size: 15px; }
          .total-row td { background: #eef2ff; color: #1e1b4b; font-size: 16px; }
          .footer { margin-top: 24px; font-size: 12px; color: #64748b; text-align: center; }
        </style>
      </head>
      <body>
        <div class="header">
          <div>
            <h1 class="title">كشف حساب المسوّق — EZE-HEALTH</h1>
            <div class="sub">
              الاسم: <strong>${escapeHtml(row.name)}</strong> • كود الخصم: <span class="code">${escapeHtml(row.discount_code)}</span><br>
              الفترة: <strong>من ${escapeHtml(fromDate)}</strong> <strong>إلى ${escapeHtml(toDate)}</strong>
            </div>
          </div>
          <div class="sub" style="text-align: left;">
            تاريخ الإصدار: <strong>${escapeHtml(getCairoTodayString())}</strong>
          </div>
        </div>

        <table>
          <tbody>
            <tr>
              <th>إجمالي مرات الاستخدام</th>
              <td>${row.usageCount.toLocaleString()} مرة</td>
            </tr>
            <tr>
              <th>إجمالي العمولات</th>
              <td>${row.totalCommission.toLocaleString()} ج.م</td>
            </tr>
            <tr>
              <th>إجمالي البونص</th>
              <td>${row.totalBonuses.toLocaleString()} ج.م</td>
            </tr>
            <tr>
              <th>إجمالي مكافأة كل 10</th>
              <td>${row.usageReward.toLocaleString()} ج.م</td>
            </tr>
            <tr class="total-row">
              <th>الإجمالي الكلي</th>
              <td>${row.grandTotal.toLocaleString()} ج.م</td>
            </tr>
          </tbody>
        </table>

        <div class="footer">EZE-HEALTH Affiliate Statement</div>
        <script>
          window.onload = function () {
            setTimeout(function () {
              window.print();
            }, 250);
          };
        </script>
      </body>
      </html>
    `);
    printWin.document.close();
  }

  function handleDownloadSelectedPdf() {
    const chosen = filteredAndSortedSummary.filter((r) =>
      selectedSet.has(r.id)
    );
    if (chosen.length === 0) {
      alert("اختر مسوّقاً واحداً أو أكثر بالـ Checkbox أولاً لتحميل ملف PDF.");
      return;
    }

    const sortLabelMap: Record<SortOption, string> = {
      default: "الترتيب الافتراضي",
      usage_desc: "الأعلى استخداماً للكود",
      usage_asc: "الأقل استخداماً للكود",
      comm_desc: "الأعلى عمولة",
      comm_asc: "الأقل عمولة",
      sales_desc: "الأعلى مبيعات",
      sales_asc: "الأقل مبيعات",
    };

    const printWin = window.open("", "_blank", "width=950,height=750");
    if (!printWin) {
      alert("يرجى السماح بفتح النوافذ المنبثقة (Pop-ups) لتصدير PDF.");
      return;
    }

    const rowsHtml = chosen
      .map((row, idx) => {
        const currentRank = rankMap.get(row.id) ?? idx + 1;
        return `
          <tr>
            <td class="rank">#${currentRank}</td>
            <td><strong>${escapeHtml(row.name)}</strong><br><span class="sub">${escapeHtml(row.email)}</span></td>
            <td class="code">${escapeHtml(row.discount_code)}</td>
            <td class="num"><strong>${row.usageCount}</strong> مرة</td>
            <td class="num">${row.usageReward.toLocaleString()} ج.م</td>
            <td class="num">${row.ordersCount} مسلّم</td>
            <td class="num">${row.totalSales.toLocaleString()} ج.م</td>
            <td class="num">${row.totalCommission.toLocaleString()} ج.م</td>
            <td class="num">${row.totalBonuses.toLocaleString()} ج.م</td>
            <td class="num"><strong>${row.grandTotal.toLocaleString()} ج.م</strong></td>
          </tr>
        `;
      })
      .join("");

    const totalUsage = chosen.reduce((s, r) => s + r.usageCount, 0);
    const totalUsageReward = chosen.reduce((s, r) => s + r.usageReward, 0);
    const totalSales = chosen.reduce((s, r) => s + r.totalSales, 0);
    const totalComm = chosen.reduce((s, r) => s + r.totalCommission, 0);
    const totalBonus = chosen.reduce((s, r) => s + r.totalBonuses, 0);

    printWin.document.write(`
      <!DOCTYPE html>
      <html lang="ar" dir="rtl">
      <head>
        <meta charset="UTF-8" />
        <title>تقرير المسوّقين - EZE-HEALTH</title>
        <style>
          * { box-sizing: border-box; font-family: Tahoma, Arial, sans-serif; }
          body { margin: 24px; color: #0f172a; background: #ffffff; }
          .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #e2e8f0; padding-bottom: 14px; margin-bottom: 18px; }
          .title { font-size: 20px; font-weight: 800; margin: 0 0 4px; color: #1e1b4b; }
          .meta { font-size: 12px; color: #475569; line-height: 1.6; }
          .summary-box { display: flex; gap: 12px; margin-bottom: 18px; }
          .card { flex: 1; border: 1px solid #e2e8f0; border-radius: 10px; padding: 10px 12px; background: #f8fafc; }
          .card-label { font-size: 11px; color: #64748b; }
          .card-val { font-size: 16px; font-weight: 800; color: #0f172a; margin-top: 4px; }
          table { width: 100%; border-collapse: collapse; font-size: 12px; }
          th { background: #1e1b4b; color: #ffffff; padding: 9px 8px; text-align: right; font-weight: 700; }
          td { padding: 8px; border-bottom: 1px solid #e2e8f0; vertical-align: middle; }
          tr:nth-child(even) td { background: #f8fafc; }
          .rank { font-weight: 800; color: #4f46e5; text-align: center; width: 48px; }
          .code { font-family: monospace; font-weight: 700; background: #eef2ff; color: #3730a3; padding: 3px 6px; border-radius: 5px; display: inline-block; }
          .num { font-weight: 700; white-space: nowrap; }
          .sub { font-size: 10px; color: #64748b; }
          .footer { margin-top: 18px; font-size: 11px; color: #64748b; text-align: center; }
          @media print {
            body { margin: 10px; }
          }
        </style>
      </head>
      <body>
        <div class="header">
          <div>
            <h1 class="title">تقرير المسوّقين — EZE-HEALTH</h1>
            <div class="meta">
              الفترة: <strong>${escapeHtml(fromDate)}</strong> إلى <strong>${escapeHtml(toDate)}</strong><br>
              الترتيب: <strong>${escapeHtml(sortLabelMap[sortBy])}</strong> • عدد المحددين: <strong>${chosen.length}</strong>
            </div>
          </div>
          <div class="meta" style="text-align: left;">
            تاريخ التقرير: <strong>${escapeHtml(getCairoTodayString())}</strong>
          </div>
        </div>

        <div class="summary-box">
          <div class="card">
            <div class="card-label">إجمالي مرات الاستخدام</div>
            <div class="card-val">${totalUsage.toLocaleString()} مرة</div>
          </div>
          <div class="card">
            <div class="card-label">مكافأة كل 10</div>
            <div class="card-val">${totalUsageReward.toLocaleString()} ج.م</div>
          </div>
          <div class="card">
            <div class="card-label">إجمالي المبيعات المسلمة</div>
            <div class="card-val">${totalSales.toLocaleString()} ج.م</div>
          </div>
          <div class="card">
            <div class="card-label">إجمالي العمولات</div>
            <div class="card-val">${totalComm.toLocaleString()} ج.م</div>
          </div>
          <div class="card">
            <div class="card-label">إجمالي البونص</div>
            <div class="card-val">${totalBonus.toLocaleString()} ج.م</div>
          </div>
        </div>

        <table>
          <thead>
            <tr>
              <th style="text-align:center;">#</th>
              <th>المسوّق</th>
              <th>كود الخصم</th>
              <th>الاستخدام</th>
              <th>مكافأة كل 10</th>
              <th>الطلبات</th>
              <th>المبيعات</th>
              <th>العمولة</th>
              <th>البونص</th>
              <th>الإجمالي</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>

        <div class="footer">تم إنشاء التقرير من لوحة إدارة EZE-HEALTH</div>
        <script>
          window.onload = function () {
            setTimeout(function () {
              window.print();
            }, 250);
          };
        </script>
      </body>
      </html>
    `);
    printWin.document.close();
  }

  const totals = useMemo(() => {
    const unpaidComm = summary.reduce((s, r) => s + r.unpaidCommission, 0);
    const unpaidBonus = summary.reduce((s, r) => s + r.unpaidBonuses, 0);
    const paidComm = summary.reduce(
      (s, r) => s + (r.totalCommission - r.unpaidCommission),
      0
    );
    const paidBonus = summary.reduce((s, r) => s + r.paidBonuses, 0);
    const usageRewardTotal = summary.reduce((s, r) => s + r.usageReward, 0);

    return {
      sales: summary.reduce((s, r) => s + r.totalSales, 0),
      unpaidComm,
      unpaidBonus,
      paidComm,
      paidBonus,
      usageRewardTotal,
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
    const affPriorUnpaidOrders = priorUnpaidDeliveredOrders.filter(
      (o) => o.affiliate_id === currentAff.id
    );
    const affBonuses = monthBonuses.filter(
      (b) => b.affiliate_id === currentAff.id
    );
    const affGifts = monthGifts.filter((g) => g.affiliate_id === currentAff.id);

    const delivered = affOrders.filter((o) => o.status === "paid");
    const shipping = affOrders.filter((o) => o.status === "pending");
    const cancelledOrRefunded = affOrders.filter(
      (o) => o.status === "cancelled" || o.status === "refunded"
    );

    const paidComm = delivered
      .filter((o) => o.payout_status === "paid")
      .reduce((s, o) => s + Number(o.commission_amount), 0);
    const periodUnpaidComm = delivered
      .filter((o) => o.payout_status === "unpaid")
      .reduce((s, o) => s + Number(o.commission_amount), 0);
    const pendingComm = shipping.reduce(
      (s, o) => s + Number(o.commission_amount),
      0
    );

    const priorUnpaidComm = affPriorUnpaidOrders.reduce(
      (s, o) => s + Number(o.commission_amount),
      0
    );
    const unpaidComm = periodUnpaidComm + priorUnpaidComm;

    const paidBonus = affBonuses
      .filter((b) => b.status === "paid")
      .reduce((s, b) => s + Number(b.amount), 0);
    const unpaidBonus = affBonuses
      .filter((b) => b.status === "unpaid")
      .reduce((s, b) => s + Number(b.amount), 0);

    const usageReward = calcUsageTierReward(affOrders.length);

    let visibleOrders = affOrders;
    if (reportOrderFilter === "paid") {
      visibleOrders = affOrders.filter((o) => o.status === "paid");
    } else if (reportOrderFilter === "pending") {
      visibleOrders = affOrders.filter((o) => o.status === "pending");
    } else if (reportOrderFilter === "cancelled_refunded") {
      visibleOrders = affOrders.filter(
        (o) => o.status === "cancelled" || o.status === "refunded"
      );
    }

    const sortedOrders = [...visibleOrders];
    if (reportOrderSort === "date_asc") {
      sortedOrders.sort((a, b) => a.created_at.localeCompare(b.created_at));
    } else if (reportOrderSort === "date_desc") {
      sortedOrders.sort((a, b) => b.created_at.localeCompare(a.created_at));
    } else if (reportOrderSort === "status_delivered_first") {
      const rank: Record<string, number> = {
        paid: 1,
        pending: 2,
        cancelled: 3,
        refunded: 4,
      };
      sortedOrders.sort(
        (a, b) => (rank[a.status] ?? 9) - (rank[b.status] ?? 9)
      );
    } else if (reportOrderSort === "status_shipping_first") {
      const rank: Record<string, number> = {
        pending: 1,
        paid: 2,
        cancelled: 3,
        refunded: 4,
      };
      sortedOrders.sort(
        (a, b) => (rank[a.status] ?? 9) - (rank[b.status] ?? 9)
      );
    } else if (reportOrderSort === "status_cancelled_first") {
      const rank: Record<string, number> = {
        cancelled: 1,
        refunded: 2,
        pending: 3,
        paid: 4,
      };
      sortedOrders.sort(
        (a, b) => (rank[a.status] ?? 9) - (rank[b.status] ?? 9)
      );
    }

    return {
      affiliate: currentAff,
      paymentMethods: normalizePaymentMethods(currentAff.payment_info ?? null),
      shipping: currentAff.shipping_info ?? null,
      orders: affOrders,
      priorUnpaidOrders: affPriorUnpaidOrders,
      priorUnpaidCount: affPriorUnpaidOrders.length,
      priorUnpaidComm,
      visibleOrders: sortedOrders,
      bonuses: affBonuses,
      gifts: affGifts,
      giftsCount: affGifts.reduce((s, g) => s + Number(g.quantity || 1), 0),
      giftsCost: affGifts.reduce((s, g) => s + Number(g.cost), 0),
      totalCount: affOrders.length,
      usageReward,
      deliveredCount: delivered.length,
      shippingCount: shipping.length,
      cancelledOrRefundedCount: cancelledOrRefunded.length,
      inTransitCount: shipping.length,
      paidComm,
      unpaidComm,
      paidBonus,
      unpaidBonus,
      pendingComm,
    };
  }, [
    reportAffiliate,
    affiliates,
    orders,
    priorUnpaidDeliveredOrders,
    monthBonuses,
    monthGifts,
    isInDateRange,
    reportOrderFilter,
    reportOrderSort,
  ]);

  async function handleSyncShopify() {
    setSyncingShopify(true);
    try {
      const res = await fetch("/api/admin/sync-shopify", { method: "POST" });
      const data = await res.json();
      if (res.ok) {
        alert(
          `تمت المزامنة مع شوبيفاي بنجاح!\nتم فحص ${data.totalFetched} طلب وتحديث ${data.syncedCount} طلب مرتبط بالمسوّقين.`
        );
        await fetchAll();
      } else {
        alert(data.error || "حدث خطأ أثناء المزامنة مع شوبيفاي");
      }
    } finally {
      setSyncingShopify(false);
    }
  }

  async function handleExportBostaGifts() {
    const giftedAffiliates = summary.filter((s) => s.giftsCount > 0);
    if (giftedAffiliates.length === 0) {
      alert("لا يوجد مسوّقين لديهم هدايا في الفترة المحددة.");
      return;
    }

    const missingInfo = giftedAffiliates.filter(
      (s) =>
        !s.shipping_info?.phone1 ||
        !s.shipping_info?.phone2 ||
        !s.shipping_info?.city ||
        !s.shipping_info?.area ||
        !s.shipping_info?.address
    );

    const rows: BostaGiftRow[] = giftedAffiliates.map((s) => {
      const sh = s.shipping_info;
      const desc =
        s.affGiftsList
          .map((g) => `${g.description} (x${g.quantity || 1})`)
          .join(" + ") || "هدية مسوّق";

      return {
        fullName: sh?.full_name || s.name,
        phone1: sh?.phone1 || "",
        phone2: sh?.phone2 || "",
        city: sh?.city || "",
        area: sh?.area || "",
        address: sh?.address || "",
        landmark: sh?.landmark || "",
        notes: `كود: ${s.discount_code} — هدية مسوّق EZE-HEALTH`,
        itemsCount: s.giftsCount,
        packageDescription: desc,
        packageValue: s.giftsCost > 0 ? s.giftsCost : 100,
        orderReference: `GIFT-${s.discount_code}`,
      };
    });

    setExportingBosta(true);
    try {
      await exportBostaGiftsXlsx(`bosta-gifts-${fromDate}_to_${toDate}`, rows);

      if (missingInfo.length > 0) {
        alert(
          `تم تحميل الشيت، لكن لاحظ أن هناك (${missingInfo.length}) مسوّق لم يكتمل لديه رقم الهاتف الثاني أو المنطقة أو العنوان:\n` +
            missingInfo.map((m) => `- ${m.name} (${m.discount_code})`).join("\n")
        );
      }
    } catch (err: any) {
      console.error("BOSTA EXPORT ERROR:", err);
      alert(
        `حصل إيرور أثناء تصدير شيت بوسطة:\n${err?.message || String(err)}`
      );
    } finally {
      setExportingBosta(false);
    }
  }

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
        if (data.announcement) {
          setAnnouncements((prev) => [data.announcement, ...prev].slice(0, 5));
        } else {
          await fetchAll();
        }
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
      setAnnouncements((prev) => prev.filter((a) => a.id !== id));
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
      const data = await res.json();
      if (res.ok) {
        setBonusForm({ amount: "", reason: "" });
        if (data.bonus) {
          setBonuses((prev) => [data.bonus, ...prev]);
        } else {
          await fetchAll();
        }
      } else {
        alert(data.error || "حدث خطأ أثناء إضافة البونص");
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
      if (res.ok) {
        setBonuses((prev) =>
          prev.map((b) =>
            b.id === bonusId
              ? { ...b, status: "paid", paid_at: new Date().toISOString() }
              : b
          )
        );
      } else {
        alert("حدث خطأ أثناء تحديث البونص");
      }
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
    if (res.ok) {
      setBonuses((prev) => prev.filter((b) => b.id !== bonusId));
    }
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
      const data = await res.json();
      if (res.ok) {
        setGiftForm({ description: "", quantity: "1", unit_cost: "" });
        if (data.gift) {
          setGifts((prev) => [data.gift, ...prev]);
        } else {
          await fetchAll();
        }
      } else {
        alert(data.error || "حدث خطأ أثناء إضافة الهدية");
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
    if (res.ok) {
      setGifts((prev) => prev.filter((g) => g.id !== giftId));
    }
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
        const parsedRate =
          obj.commission_rate !== undefined && obj.commission_rate !== ""
            ? Number(obj.commission_rate)
            : 10;
        return {
          name: obj.name,
          email: obj.email,
          discount_code: obj.discount_code,
          commission_rate: Number.isFinite(parsedRate) ? parsedRate : 10,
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

  function hydrateShippingAndPaymentInEditModal(aff: Affiliate | null) {
    const sh = aff?.shipping_info;
    const hasExistingShip = Boolean(
      sh && (sh.address || sh.phone1 || sh.phone2 || sh.area)
    );
    const matchedCity =
      sh?.city && BOSTA_GOVERNORATES.includes(sh.city)
        ? sh.city
        : BOSTA_GOVERNORATES[0];

    setEditShipEnabled(hasExistingShip);
    setEditShipForm({
      full_name: sh?.full_name || aff?.name || "",
      phone1: sh?.phone1 || "",
      phone2: sh?.phone2 || "",
      city: matchedCity,
      area: sh?.area || "",
      address: sh?.address || "",
      landmark: sh?.landmark || "",
    });

    const list = normalizePaymentMethods(aff?.payment_info ?? null);
    const insta = list.find((m) => m.method === "instapay");
    const wallet = list.find((m) => m.method === "wallet");
    const bank = list.find((m) => m.method === "bank");

    setEditInstapay({
      account_name: insta?.account_name || "",
      instapay_address: insta?.instapay_address || "",
    });
    setEditWallet({
      account_name: wallet?.account_name || "",
      wallet_phone: wallet?.wallet_phone || "",
    });
    setEditBank({
      account_name: bank?.account_name || "",
      bank_name: bank?.bank_name || EGYPTIAN_BANKS[0],
      bank_account: bank?.bank_account || "",
    });
    setEditPayEnabledMethods({
      instapay: Boolean(insta),
      wallet: Boolean(wallet),
      bank: Boolean(bank),
    });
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
    hydrateShippingAndPaymentInEditModal(null);
    setModalOpen(true);
  }

  function openEditModal(aff: Affiliate) {
    const code = aff.discount_code || "";
    setEditing(aff);
    setForm({
      name: aff.name,
      email: aff.email,
      discount_code: code,
      commission_rate: String(
        aff.commission_rate !== null && aff.commission_rate !== undefined
          ? aff.commission_rate
          : 10
      ),
      affiliate_link: aff.affiliate_link || buildDefaultAffiliateLink(code),
      password: aff.plain_password || "",
    });
    hydrateShippingAndPaymentInEditModal(aff);
    setModalOpen(true);
  }

  async function handleSaveAffiliate(e: React.FormEvent) {
    e.preventDefault();

    let shippingPayload: ShippingInfo | null | undefined = undefined;
    if (editShipEnabled) {
      const p1 = editShipForm.phone1.trim();
      const p2 = editShipForm.phone2.trim();
      const areaTrimmed = (editShipForm.area || "").trim();

      if (
        !editShipForm.full_name.trim() ||
        !p1 ||
        !p2 ||
        !editShipForm.city.trim() ||
        !areaTrimmed ||
        !editShipForm.address.trim()
      ) {
        alert(
          "يرجى إدخال الاسم ورقمين الهاتف والمدينة والمنطقة والعنوان بالتفصيل في بيانات الشحن"
        );
        return;
      }

      if (!isValidElevenDigitPhone(p1) || !isValidElevenDigitPhone(p2)) {
        alert("يجب أن يكون كل رقم هاتف في بيانات الشحن مكون من 11 رقم بالضبط.");
        return;
      }

      shippingPayload = {
        full_name: editShipForm.full_name.trim(),
        phone1: p1,
        phone2: p2,
        city: editShipForm.city.trim(),
        area: areaTrimmed,
        address: editShipForm.address.trim(),
        landmark: (editShipForm.landmark || "").trim(),
      };
    } else if (editing) {
      shippingPayload = editing.shipping_info ?? null;
    }

    const paymentMethodsToSave: PaymentMethodItem[] = [];
    if (editPayEnabledMethods.instapay) {
      const addr = editInstapay.instapay_address.trim();
      if (!addr || !editInstapay.account_name.trim()) {
        alert("يرجى إدخال عنوان/رقم InstaPay واسم صاحب الحساب");
        return;
      }
      if (/^\d+$/.test(addr) && !isValidElevenDigitPhone(addr)) {
        alert("رقم هاتف InstaPay يجب أن يكون 11 رقم بالضبط.");
        return;
      }
      paymentMethodsToSave.push({
        method: "instapay",
        account_name: editInstapay.account_name.trim(),
        instapay_address: addr,
      });
    }

    if (editPayEnabledMethods.wallet) {
      const phone = editWallet.wallet_phone.trim();
      if (!phone || !editWallet.account_name.trim()) {
        alert("يرجى إدخال رقم المحفظة واسم صاحب الحساب");
        return;
      }
      if (!isValidElevenDigitPhone(phone)) {
        alert("رقم المحفظة الإلكترونية يجب أن يكون 11 رقم بالضبط.");
        return;
      }
      paymentMethodsToSave.push({
        method: "wallet",
        account_name: editWallet.account_name.trim(),
        wallet_phone: phone,
      });
    }

    if (editPayEnabledMethods.bank) {
      if (!editBank.bank_account.trim() || !editBank.account_name.trim()) {
        alert("يرجى إدخال رقم الحساب البنكي واسم صاحب الحساب");
        return;
      }
      paymentMethodsToSave.push({
        method: "bank",
        account_name: editBank.account_name.trim(),
        bank_name: editBank.bank_name,
        bank_account: editBank.bank_account.trim(),
      });
    }

    const anyPaySelected =
      editPayEnabledMethods.instapay ||
      editPayEnabledMethods.wallet ||
      editPayEnabledMethods.bank;

    const paymentPayload: PaymentMethodItem[] | null | undefined = anyPaySelected
      ? paymentMethodsToSave
      : editing
      ? editing.payment_info
        ? normalizePaymentMethods(editing.payment_info)
        : null
      : undefined;

    setSaving(true);
    try {
      const parsedRate =
        form.commission_rate.trim() === "" ? 0 : Number(form.commission_rate);
      const safeRate = Number.isFinite(parsedRate) ? parsedRate : 0;
      const rateChanged =
        editing !== null && Number(editing.commission_rate) !== safeRate;

      const finalAffiliateLink =
        form.affiliate_link.trim() ||
        buildDefaultAffiliateLink(form.discount_code);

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
                commission_rate: safeRate,
                affiliate_link: finalAffiliateLink,
                password: form.password || undefined,
                shipping_info: shippingPayload,
                payment_info: paymentPayload,
              }
            : {
                name: form.name,
                email: form.email,
                discount_code: form.discount_code,
                commission_rate: safeRate,
                affiliate_link: finalAffiliateLink,
                shipping_info: shippingPayload,
                payment_info: paymentPayload,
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

      if (rateChanged) {
        setSyncingShopify(true);
        try {
          await fetch("/api/admin/sync-shopify", { method: "POST" });
        } finally {
          setSyncingShopify(false);
        }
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
      setAffiliates((prev) => prev.filter((a) => a.id !== aff.id));
    } else {
      alert("حدث خطأ أثناء حذف المسوّق");
    }
  }

  async function payCommissionOnly(
    affiliateId: string,
    name: string,
    amount: number,
    skipConfirm = false
  ): Promise<boolean> {
    if (
      !skipConfirm &&
      !confirm(
        `هل أنت متأكد من تأكيد صرف عمولة "${name}" بمبلغ ${amount.toLocaleString()} ج.م عن الفترة (${fromDate} إلى ${toDate})؟`
      )
    ) {
      return false;
    }

    const [year, month] = fromDate.split("-").map(Number);
    const res = await fetch("/api/admin/payout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ affiliateId, year, month }),
    });

    if (!res.ok) {
      alert("حدث خطأ أثناء صرف العمولة");
      return false;
    }
    return true;
  }

  async function payBonusOnly(
    bonusIds: string[],
    name: string,
    amount: number,
    skipConfirm = false
  ): Promise<boolean> {
    if (bonusIds.length === 0) return true;
    if (
      !skipConfirm &&
      !confirm(
        `هل أنت متأكد من تأكيد صرف بونص "${name}" بمبلغ ${amount.toLocaleString()} ج.م؟`
      )
    ) {
      return false;
    }

    const results = await Promise.all(
      bonusIds.map((id) =>
        fetch("/api/admin/bonuses", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id }),
        })
      )
    );

    if (results.some((r) => !r.ok)) {
      alert("حدث خطأ أثناء صرف البونص");
      return false;
    }
    return true;
  }

  async function payUsageRewardOnly(
    affiliateId: string,
    name: string,
    amount: number,
    skipConfirm = false
  ): Promise<boolean> {
    if (amount <= 0) return true;
    if (
      !skipConfirm &&
      !confirm(
        `هل أنت متأكد من تأكيد صرف مكافأة كل 10 استخدامات لـ "${name}" بمبلغ ${amount.toLocaleString()} ج.م عن الفترة (${fromDate} إلى ${toDate})؟`
      )
    ) {
      return false;
    }

    const [year, month] = fromDate.split("-").map(Number);
    const res = await fetch("/api/admin/payout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        affiliateId,
        year,
        month,
        type: "usage_reward",
        amount,
      }),
    });

    if (!res.ok) {
      alert("حدث خطأ أثناء صرف مكافأة كل 10 استخدامات");
      return false;
    }
    return true;
  }

  async function handlePayoutAction(
    mode: "commission" | "bonus" | "usage_reward" | "all",
    row: {
      id: string;
      name: string;
      unpaidCommission: number;
      unpaidBonuses: number;
      unpaidBonusIds: string[];
      usageReward: number;
    }
  ) {
    if (mode === "all") {
      const parts: string[] = [];
      if (row.unpaidCommission > 0) {
        parts.push(`العمولة (${row.unpaidCommission.toLocaleString()} ج.م)`);
      }
      if (row.unpaidBonuses > 0) {
        parts.push(`البونص (${row.unpaidBonuses.toLocaleString()} ج.م)`);
      }
      if (row.usageReward > 0) {
        parts.push(`مكافأة 10 (${row.usageReward.toLocaleString()} ج.م)`);
      }

      if (
        !confirm(
          `هل أنت متأكد من صرف ${parts.join(" و")} لـ "${row.name}"؟`
        )
      ) {
        return;
      }

      setPayingKey(`${row.id}:all`);
      try {
        if (row.unpaidCommission > 0) {
          const commOk = await payCommissionOnly(
            row.id,
            row.name,
            row.unpaidCommission,
            true
          );
          if (!commOk) return;
        }
        if (row.unpaidBonuses > 0) {
          const bonusOk = await payBonusOnly(
            row.unpaidBonusIds,
            row.name,
            row.unpaidBonuses,
            true
          );
          if (!bonusOk) return;
        }
        if (row.usageReward > 0) {
          const rewardOk = await payUsageRewardOnly(
            row.id,
            row.name,
            row.usageReward,
            true
          );
          if (!rewardOk) return;
        }
        await fetchAll();
      } finally {
        setPayingKey(null);
      }
      return;
    }

    if (mode === "commission") {
      setPayingKey(`${row.id}:commission`);
      try {
        const ok = await payCommissionOnly(
          row.id,
          row.name,
          row.unpaidCommission
        );
        if (ok) await fetchAll();
      } finally {
        setPayingKey(null);
      }
      return;
    }

    if (mode === "bonus") {
      setPayingKey(`${row.id}:bonus`);
      try {
        const ok = await payBonusOnly(
          row.unpaidBonusIds,
          row.name,
          row.unpaidBonuses
        );
        if (ok) await fetchAll();
      } finally {
        setPayingKey(null);
      }
      return;
    }

    setPayingKey(`${row.id}:usage_reward`);
    try {
      const ok = await payUsageRewardOnly(
        row.id,
        row.name,
        row.usageReward
      );
      if (ok) await fetchAll();
    } finally {
      setPayingKey(null);
    }
  }

  async function handleExportAffiliatesCredentialsXlsx() {
    if (filteredAndSortedSummary.length === 0) {
      alert("لا يوجد مسوّقين لتصدير بياناتهم.");
      return;
    }

    setExportingCreds(true);
    try {
      const hasMissingPasswords = filteredAndSortedSummary.some(
        (s) => !s.plain_password || !s.plain_password.trim()
      );

      let latestPasswordsMap = new Map<string, string>();

      if (hasMissingPasswords) {
        const genRes = await fetch("/api/admin/generate-missing-passwords", {
          method: "POST",
        });
        if (genRes.ok) {
          const { data: freshAffs } = await supabase
            .from("affiliates")
            .select("id, plain_password")
            .eq("role", "affiliate");

          for (const a of freshAffs || []) {
            if (a.plain_password) {
              latestPasswordsMap.set(a.id, a.plain_password);
            }
          }
          await fetchAll();
        }
      }

      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet("Affiliates Credentials", {
        views: [{ rightToLeft: true }],
      });

      sheet.columns = [
        { header: "#", key: "rank", width: 8 },
        { header: "اسم المسوّق", key: "name", width: 26 },
        { header: "كود الخصم", key: "discount_code", width: 18 },
        { header: "البريد الإلكتروني", key: "email", width: 34 },
        { header: "كلمة المرور", key: "password", width: 22 },
        { header: "لينك التسويق", key: "affiliate_link", width: 38 },
        { header: "نسبة العمولة %", key: "commission_rate", width: 16 },
        { header: "مكافأة كل 10", key: "usage_reward", width: 18 },
      ];

      const headerRow = sheet.getRow(1);
      headerRow.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 11 };
      headerRow.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FF1E1B4B" },
      };
      headerRow.alignment = { vertical: "middle", horizontal: "center" };
      headerRow.height = 24;

      filteredAndSortedSummary.forEach((s, idx) => {
        const resolvedPass =
          latestPasswordsMap.get(s.id) || s.plain_password || "—";

        const row = sheet.addRow({
          rank: idx + 1,
          name: s.name,
          discount_code: s.discount_code,
          email: s.email,
          password: resolvedPass,
          affiliate_link:
            s.affiliate_link || buildDefaultAffiliateLink(s.discount_code),
          commission_rate: `${s.commission_rate}%`,
          usage_reward: `${s.usageReward.toLocaleString()} ج.م`,
        });
        row.alignment = { vertical: "middle", horizontal: "right" };
      });

      const buffer = await workbook.xlsx.writeBuffer();
      const blob = new Blob([buffer], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `affiliates-credentials-${getCairoTodayString()}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setExportingCreds(false);
    }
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
      "حالة الطلب",
      "حالة الصرف",
    ];
    const rows = allRangeOrders.map((o) => {
      const aff = affMap.get(o.affiliate_id);
      const products = parseOrderItems(o.items)
        .map((i) => `${i.title} (x${i.quantity})`)
        .join(" | ");
      const stLabel =
        o.status === "paid"
          ? "تم التسليم"
          : o.status === "pending"
          ? "في الشحن (اتشحن)"
          : o.status === "cancelled"
          ? "ملغي"
          : "مرتجع";
      return [
        o.order_number,
        new Date(o.created_at).toLocaleDateString("ar-EG", {
          timeZone: "Africa/Cairo",
        }),
        aff?.name || "",
        aff?.discount_code || "",
        products,
        o.total_price,
        o.commission_amount,
        stLabel,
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
        <div className="w-full max-w-full mx-auto px-3 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="/logo.png"
              alt="EZE-HEALTH"
              className="h-8 sm:h-9 w-auto object-contain shrink-0"
            />
            <h1 className="text-base sm:text-lg font-extrabold text-slate-900 truncate">
              لوحة إدارة EZE-HEALTH
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto justify-between sm:justify-end">
            <button
              disabled={syncingShopify}
              onClick={handleSyncShopify}
              className="flex items-center gap-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 px-3 py-1.5 rounded-xl text-xs font-bold transition disabled:opacity-50"
            >
              <RefreshCw
                className={`w-4 h-4 shrink-0 ${
                  syncingShopify ? "animate-spin" : ""
                }`}
              />
              <span>
                {syncingShopify ? "جاري المزامنة..." : "مزامنة شوبيفاي"}
              </span>
            </button>

            <button
              onClick={() => {
                setAnnForm({ title: "", message: "" });
                setAnnModalOpen(true);
              }}
              className="flex items-center gap-1.5 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 px-3 py-1.5 rounded-xl text-xs font-bold transition"
            >
              <Megaphone className="w-4 h-4 shrink-0" />
              <span>الإعلانات ({announcements.length}/5)</span>
            </button>

            <div className="flex items-center gap-1.5 bg-slate-100 px-2.5 py-1.5 rounded-xl border border-slate-200 text-[11px] sm:text-xs">
              <Calendar className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              <span className="text-slate-500 font-bold">من</span>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="bg-transparent font-semibold text-slate-700 focus:outline-none w-[105px] sm:w-auto"
              />
              <span className="text-slate-500 font-bold">إلى</span>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="bg-transparent font-semibold text-slate-700 focus:outline-none w-[105px] sm:w-auto"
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

      <main className="w-full max-w-full mx-auto px-3 sm:px-6 py-5 sm:py-7 space-y-5">
        {/* تنبيه الأوردرات المتأخرة (من 2026-11-01 حتى قبل بداية الفترة) المضافة على إجمالي العمولة */}
        {overdueTotals.ordersCount > 0 && (
          <div className="bg-amber-50 border-2 border-amber-300 rounded-2xl p-4 sm:p-5 shadow-sm space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-amber-400/20 text-amber-800 flex items-center justify-center shrink-0 mt-0.5">
                  <AlertCircle className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="font-extrabold text-amber-950 text-sm sm:text-base">
                    أوردرات متأخرة (من 01-11-2026 حتى قبل {fromDate}) تم تسليمها
                    وعمولتها مضافة على إجمالي العمولة
                  </h2>
                  <p className="text-xs text-amber-900 mt-1 leading-relaxed">
                    يوجد{" "}
                    <span className="font-extrabold">
                      {overdueTotals.ordersCount}
                    </span>{" "}
                    أوردر مُسلّم (`paid`) وغير مصروف (`unpaid`) لـ{" "}
                    <span className="font-extrabold">
                      {overdueTotals.affiliatesCount}
                    </span>{" "}
                    مسوّق بإجمالي عمولات متأخرة{" "}
                    <span className="font-extrabold">
                      {overdueTotals.commissionAmount.toLocaleString()} ج.م
                    </span>
                    . تم إضافتها على إجمالي العمولة وعمود الإجمالي، ولم تُصرف
                    مع عمولة الشهر السابق.
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              {overdueSummary.map((ov) => (
                <button
                  key={ov.id}
                  type="button"
                  onClick={() => openAffiliateReport(ov)}
                  className="bg-white hover:bg-amber-100/70 border border-amber-300 text-amber-950 px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5"
                >
                  <span>{ov.name}</span>
                  <span className="font-mono text-[11px] bg-amber-100 px-1.5 py-0.5 rounded">
                    {ov.discount_code}
                  </span>
                  <span className="text-amber-700">
                    (+{ov.priorUnpaidCommission.toLocaleString()} ج.م من{" "}
                    {ov.priorUnpaidCount} أوردر متأخر لم يُصرف مع الشهر السابق)
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* بيانات حساب الأدمن وإمكانية تعديلها في أي وقت */}
        <div className="bg-white rounded-2xl border border-indigo-200 p-4 sm:p-5 shadow-sm flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-4 sm:gap-6 min-w-0">
            <div className="flex items-center gap-2 text-indigo-900 font-extrabold text-sm">
              <ShieldCheck className="w-5 h-5 text-indigo-600 shrink-0" />
              <span>بيانات حساب الأدمن</span>
            </div>

            <div className="flex items-center gap-2 text-xs bg-slate-50 border border-slate-200 px-3 py-2 rounded-xl">
              <Mail className="w-4 h-4 text-slate-400 shrink-0" />
              <span className="text-slate-500 font-semibold">الإيميل:</span>
              <span className="font-mono font-bold text-slate-900" dir="ltr">
                {adminAccount?.email || "—"}
              </span>
            </div>

            <div className="flex items-center gap-2 text-xs bg-slate-50 border border-slate-200 px-3 py-2 rounded-xl">
              <KeyRound className="w-4 h-4 text-slate-400 shrink-0" />
              <span className="text-slate-500 font-semibold">
                كلمة المرور:
              </span>
              <span className="font-mono font-bold text-slate-900" dir="ltr">
                {adminAccount?.admin_password
                  ? showAdminPassword
                    ? adminAccount.admin_password
                    : "••••••••"
                  : "غير محفوظة (اضغط تعديل لتعيينها)"}
              </span>
              {adminAccount?.admin_password && (
                <button
                  type="button"
                  onClick={() => setShowAdminPassword((prev) => !prev)}
                  className="text-slate-500 hover:text-indigo-600 transition"
                  title={showAdminPassword ? "إخفاء" : "إظهار"}
                >
                  {showAdminPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={openAdminCredModal}
            className="flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-xl text-xs font-bold transition shadow-sm"
          >
            <Pencil className="w-3.5 h-3.5 shrink-0" />
            <span>تغيير الإيميل أو كلمة المرور</span>
          </button>
        </div>

        {/* Financial KPIs */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 sm:gap-4">
          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs sm:text-sm font-medium text-slate-500">
                إجمالي المبيعات المسلمة
              </span>
              <DollarSign className="w-5 h-5 text-indigo-600" />
            </div>
            <p className="text-xl sm:text-2xl font-extrabold text-slate-900">
              {totals.sales.toLocaleString()}{" "}
              <span className="text-xs font-medium text-slate-400">ج.م</span>
            </p>
          </div>

          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs sm:text-sm font-medium text-slate-500">
                مكافأة كل 10
              </span>
              <RefreshCw className="w-5 h-5 text-violet-600" />
            </div>
            <p className="text-xl sm:text-2xl font-extrabold text-violet-700">
              {totals.usageRewardTotal.toLocaleString()}{" "}
              <span className="text-xs font-medium text-violet-400">ج.م</span>
            </p>
          </div>

          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs sm:text-sm font-medium text-slate-500">
                مستحقات العمولات
              </span>
              <Clock className="w-5 h-5 text-amber-600" />
            </div>
            <p className="text-xl sm:text-2xl font-extrabold text-amber-600">
              {totals.unpaidComm.toLocaleString()}{" "}
              <span className="text-xs font-medium text-amber-400">ج.م</span>
            </p>
          </div>

          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs sm:text-sm font-medium text-slate-500">
                مستحقات البونص
              </span>
              <Gift className="w-5 h-5 text-purple-600" />
            </div>
            <p className="text-xl sm:text-2xl font-extrabold text-purple-600">
              {totals.unpaidBonus.toLocaleString()}{" "}
              <span className="text-xs font-medium text-purple-400">ج.م</span>
            </p>
          </div>

          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs sm:text-sm font-medium text-slate-500">
                تم صرفه (عمولات / بونص)
              </span>
              <CheckCircle2 className="w-5 h-5 text-emerald-600" />
            </div>
            <p className="text-xl sm:text-2xl font-extrabold text-emerald-600">
              {totals.paidComm.toLocaleString()}{" "}
              <span className="text-xs font-medium text-emerald-400">ج.م</span>
            </p>
            <p className="text-[11px] font-bold text-purple-600 mt-1">
              بونص مصروف: {totals.paidBonus.toLocaleString()} ج.م
            </p>
          </div>

          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs sm:text-sm font-medium text-slate-500">
                هدايا المسوّقين ({totals.giftsCount} هدية)
              </span>
              <Package className="w-5 h-5 text-pink-600" />
            </div>
            <p className="text-xl sm:text-2xl font-extrabold text-pink-600">
              {totals.giftsCost.toLocaleString()}{" "}
              <span className="text-xs font-medium text-pink-400">ج.م</span>
            </p>
          </div>
        </div>

        {/* Orders Overview Summary Bar */}
        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShoppingBag className="w-5 h-5 text-indigo-600" />
              <h2 className="font-bold text-slate-900 text-sm sm:text-base">
                إحصائيات أوردرات الفترة ({fromDate} إلى {toDate})
              </h2>
            </div>
            <span className="text-xs font-bold text-slate-500">
              كل الأكواد مجتمعة
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5">
              <span className="text-xs font-semibold text-slate-500">
                إجمالي الأوردرات الكلي
              </span>
              <p className="text-2xl font-extrabold text-slate-900 mt-1">
                {orderStats.total.toLocaleString()}{" "}
                <span className="text-xs font-medium text-slate-400">أوردر</span>
              </p>
            </div>

            <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-3.5">
              <span className="text-xs font-semibold text-emerald-800">
                تم التسليم
              </span>
              <div className="flex items-baseline gap-2 mt-1">
                <p className="text-2xl font-extrabold text-emerald-700">
                  {orderStats.delivered.toLocaleString()}
                </p>
                {orderStats.total > 0 && (
                  <span className="text-xs font-bold text-emerald-600">
                    (
                    {Math.round(
                      (orderStats.delivered / orderStats.total) * 100
                    )}
                    %)
                  </span>
                )}
              </div>
            </div>

            <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-3.5">
              <span className="text-xs font-semibold text-amber-800">
                في الشحن / بانتظار بوسطة
              </span>
              <p className="text-2xl font-extrabold text-amber-700 mt-1">
                {orderStats.totalInTransit.toLocaleString()}
              </p>
              <p className="text-[11px] text-amber-700 mt-0.5">
                {orderStats.inShipping} اتشحن • {orderStats.awaitingBosta}{" "}
                بانتظار بوسطة
              </p>
            </div>

            <div className="bg-rose-50/70 border border-rose-200 rounded-xl p-3.5">
              <span className="text-xs font-semibold text-rose-800">
                ملغي / مرتجع
              </span>
              <p className="text-2xl font-extrabold text-rose-700 mt-1">
                {orderStats.cancelledOrRefunded.toLocaleString()}{" "}
                <span className="text-xs font-medium text-rose-400">أوردر</span>
              </p>
            </div>
          </div>
        </div>

        {/* Actions & Table */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm">
          <div className="p-4 sm:p-5 border-b border-slate-200 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Users className="w-5 h-5 text-indigo-600" />
                <h2 className="font-bold text-slate-900 text-sm sm:text-base">
                  ملخص المسوّقين ({filteredAndSortedSummary.length} /{" "}
                  {affiliates.length})
                </h2>
              </div>

              <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto">
                <button
                  onClick={openAddModal}
                  className="flex items-center justify-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-2 rounded-xl text-xs font-bold transition"
                >
                  <Plus className="w-4 h-4 shrink-0" />
                  <span>إضافة مسوّق</span>
                </button>

                <label className="flex items-center justify-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-2 rounded-xl text-xs font-bold transition cursor-pointer">
                  <Upload className="w-4 h-4 shrink-0" />
                  <span>{importing ? "جاري..." : "استيراد CSV"}</span>
                  <input
                    type="file"
                    accept=".csv"
                    onChange={handleImportCsv}
                    disabled={importing}
                    className="hidden"
                  />
                </label>

                <button
                  disabled={exportingCreds}
                  onClick={handleExportAffiliatesCredentialsXlsx}
                  className="flex items-center justify-center gap-1.5 bg-slate-900 hover:bg-slate-800 text-white px-3 py-2 rounded-xl text-xs font-bold transition disabled:opacity-50"
                  title="تحميل ملف إكسيل بالإيميلات وكلمات المرور الخاصة بالمسوّقين"
                >
                  <Download className="w-4 h-4 shrink-0" />
                  <span>
                    {exportingCreds
                      ? "جاري التصدير..."
                      : "بيانات المسوّقين (Excel)"}
                  </span>
                </button>

                <button
                  onClick={handleExportDetailedOrders}
                  className="flex items-center justify-center gap-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 px-3 py-2 rounded-xl text-xs font-bold transition"
                >
                  <FileSpreadsheet className="w-4 h-4 shrink-0" />
                  <span>تصدير الطلبات</span>
                </button>

                <button
                  disabled={exportingBosta}
                  onClick={handleExportBostaGifts}
                  className="col-span-2 sm:col-span-1 flex items-center justify-center gap-1.5 bg-pink-600 hover:bg-pink-700 text-white px-3.5 py-2 rounded-xl text-xs font-bold transition shadow-sm disabled:opacity-50"
                >
                  <Package className="w-4 h-4 shrink-0" />
                  <span>
                    {exportingBosta ? "جاري التجهيز..." : "شيت بوسطة للهدايا"}
                  </span>
                </button>
              </div>
            </div>

            {/* Search, Sort & Quick Selection / PDF Export Bar */}
            <div className="flex flex-col lg:flex-row items-stretch lg:items-center gap-3 pt-2 border-t border-slate-100">
              <div className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="ابحث بكود الخصم أو اسم المسوّق..."
                  className="w-full pr-9 pl-8 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:border-indigo-500"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    className="text-slate-400 hover:text-slate-700 absolute left-2.5 top-1/2 -translate-y-1/2"
                    title="مسح البحث"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 sm:py-1.5">
                  <ArrowUpDown className="w-4 h-4 text-slate-500 shrink-0" />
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

                <button
                  type="button"
                  onClick={() => selectTopN(5)}
                  className="flex items-center gap-1 bg-slate-100 hover:bg-indigo-50 hover:text-indigo-700 hover:border-indigo-200 text-slate-700 border border-slate-200 px-2.5 py-2 rounded-xl text-xs font-bold transition"
                  title="تحديد أول 5 حسب الترتيب الحالي"
                >
                  <ListOrdered className="w-3.5 h-3.5 shrink-0" />
                  <span>أول 5</span>
                </button>

                <button
                  type="button"
                  onClick={() => selectTopN(10)}
                  className="flex items-center gap-1 bg-slate-100 hover:bg-indigo-50 hover:text-indigo-700 hover:border-indigo-200 text-slate-700 border border-slate-200 px-2.5 py-2 rounded-xl text-xs font-bold transition"
                  title="تحديد أول 10 حسب الترتيب الحالي"
                >
                  <ListOrdered className="w-3.5 h-3.5 shrink-0" />
                  <span>أول 10</span>
                </button>

                {selectedIds.length > 0 && (
                  <button
                    type="button"
                    onClick={clearSelection}
                    className="px-2.5 py-2 rounded-xl text-xs font-bold text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition"
                  >
                    إلغاء ({selectedIds.length})
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleDownloadSelectedPdf}
                  className="flex items-center gap-1.5 bg-rose-600 hover:bg-rose-700 text-white px-3.5 py-2 rounded-xl text-xs font-bold transition shadow-sm"
                >
                  <FileText className="w-4 h-4 shrink-0" />
                  <span>
                    تحميل PDF{" "}
                    {selectedIds.length > 0 ? `(${selectedIds.length})` : ""}
                  </span>
                </button>
              </div>
            </div>
          </div>

          <div className="w-full overflow-x-auto lg:overflow-visible">
            <table className="w-full min-w-[920px] lg:min-w-0 table-auto text-[11px] text-right">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="p-2 font-semibold w-7 text-center">
                    <input
                      type="checkbox"
                      aria-label="تحديد الكل"
                      checked={
                        filteredAndSortedSummary.length > 0 &&
                        filteredAndSortedSummary.every((r) =>
                          selectedSet.has(r.id)
                        )
                      }
                      onChange={(e) => {
                        if (e.target.checked) {
                          setSelectedIds(
                            filteredAndSortedSummary.map((r) => r.id)
                          );
                        } else {
                          setSelectedIds([]);
                        }
                      }}
                      className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                    />
                  </th>
                  <th className="p-2 font-semibold w-8 text-center">#</th>
                  <th className="p-2 font-semibold">المسوّق والدخول</th>
                  <th className="p-2 font-semibold">الكود</th>
                  <th className="p-2 font-semibold">الاستخدام</th>
                  <th className="p-2 font-semibold">مكافأة كل 10</th>
                  <th className="p-2 font-semibold">الطلبات</th>
                  <th className="p-2 font-semibold">المبيعات</th>
                  <th className="p-2 font-semibold">العمولة</th>
                  <th className="p-2 font-semibold">البونص</th>
                  <th className="p-2 font-semibold">الهدايا</th>
                  <th className="p-2 font-semibold text-indigo-700">
                    الإجمالي
                  </th>
                  <th className="p-2 font-semibold">الصرف</th>
                  <th className="p-2 font-semibold">إدارة</th>
                  <th className="p-2 font-semibold text-center">PDF</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredAndSortedSummary.length === 0 ? (
                  <tr>
                    <td
                      colSpan={15}
                      className="p-8 text-center text-slate-400 font-medium"
                    >
                      لا توجد نتائج مطابقة للبحث
                    </td>
                  </tr>
                ) : (
                  filteredAndSortedSummary.map((row, idx) => {
                    const isChecked = selectedSet.has(row.id);
                    const hasUnpaidComm = row.unpaidCommission > 0;
                    const hasUnpaidBonus = row.unpaidBonuses > 0;
                    const hasUsageReward = row.usageReward > 0;
                    const isBusy = payingKey?.startsWith(`${row.id}:`);

                    return (
                      <tr
                        key={row.id}
                        className={`transition ${
                          isChecked
                            ? "bg-indigo-50/50 hover:bg-indigo-50/80"
                            : "hover:bg-slate-50/70"
                        }`}
                      >
                        <td className="p-2 text-center">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => toggleRowSelection(row.id)}
                            aria-label={`تحديد ${row.name}`}
                            className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                          />
                        </td>
                        <td className="p-2 text-center font-extrabold text-indigo-700">
                          {idx + 1}
                        </td>
                        <td className="p-2 break-all max-w-[180px]">
                          <div className="space-y-0.5">
                            <button
                              onClick={() => openAffiliateReport(row)}
                              className="text-right group block"
                            >
                              <div className="font-bold text-indigo-700 group-hover:underline flex flex-wrap items-center gap-1">
                                <span>{row.name}</span>
                                <span className="text-[10px] font-bold text-slate-500">
                                  ({row.commission_rate}%)
                                </span>
                                {row.paymentMethods.length > 0 && (
                                  <span
                                    title={`مسجل ${row.paymentMethods.length} وسيلة دفع`}
                                    className="text-emerald-600 inline-flex items-center gap-0.5 text-[10px] font-extrabold"
                                  >
                                    <CreditCard className="w-3 h-3" />
                                    ({row.paymentMethods.length})
                                  </span>
                                )}
                              </div>
                            </button>

                            <div className="text-[10px] text-slate-600 font-mono">
                              {row.email}
                            </div>

                            <div className="flex flex-wrap items-center gap-1 text-[10px]">
                              <span className="bg-slate-100 border border-slate-200 text-slate-800 font-mono px-1 py-0.5 rounded">
                                {row.plain_password || "—"}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard.writeText(
                                    `بيانات الدخول لـ EZE-HEALTH:\nالإيميل: ${row.email}\nكلمة المرور: ${row.plain_password || "—"}\nكود الخصم: ${row.discount_code}`
                                  );
                                  setCopiedRowId(row.id);
                                  setTimeout(() => setCopiedRowId(null), 1800);
                                }}
                                className="inline-flex items-center gap-0.5 text-indigo-600 hover:text-indigo-800 font-bold"
                                title="نسخ بيانات دخول المسوّق"
                              >
                                {copiedRowId === row.id ? (
                                  <>
                                    <Check className="w-3 h-3 text-emerald-600" />
                                    <span className="text-emerald-600">
                                      تم النسخ
                                    </span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3 h-3" />
                                    <span>نسخ</span>
                                  </>
                                )}
                              </button>
                            </div>
                          </div>
                        </td>
                        <td className="p-2 break-words">
                          <span className="px-1.5 py-0.5 bg-slate-100 rounded-lg font-mono font-bold text-[10px] text-slate-800">
                            {row.discount_code}
                          </span>
                        </td>
                        <td className="p-2 font-extrabold text-slate-900">
                          {row.usageCount} مرة
                        </td>
                        <td className="p-2 font-extrabold text-violet-700">
                          {row.usageReward.toLocaleString()} ج.م
                        </td>
                        <td className="p-2">
                          <div className="font-semibold text-slate-900">
                            {row.ordersCount} مسلّم
                          </div>
                          {row.pendingOrdersCount > 0 && (
                            <div className="text-[10px] text-amber-600 flex items-center gap-0.5">
                              <Truck className="w-3 h-3 shrink-0" />
                              <span>{row.pendingOrdersCount} شحن</span>
                            </div>
                          )}
                        </td>
                        <td className="p-2 font-semibold">
                          {row.totalSales.toLocaleString()} ج.م
                        </td>
                        <td className="p-2 font-bold text-slate-900">
                          <div>
                            {row.totalCommission.toLocaleString()} ج.م
                          </div>
                          {row.priorUnpaidCount > 0 && (
                            <div className="text-[9px] text-amber-700 font-bold leading-tight mt-0.5">
                              تشمل +{row.priorUnpaidCommission.toLocaleString()}{" "}
                              ج.م متأخر (لم يُصرف مع الشهر السابق)
                            </div>
                          )}
                        </td>
                        <td className="p-2 font-bold text-purple-600">
                          {row.totalBonuses.toLocaleString()} ج.م
                        </td>
                        <td className="p-2 text-[10px]">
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
                        <td className="p-2 font-extrabold text-indigo-700 bg-indigo-50/40">
                          {row.grandTotal.toLocaleString()} ج.م
                        </td>
                        <td className="p-2">
                          {(() => {
                            const availableModesCount =
                              (hasUnpaidComm ? 1 : 0) +
                              (hasUnpaidBonus ? 1 : 0) +
                              (hasUsageReward ? 1 : 0);

                            if (availableModesCount === 0) {
                              return row.isFullyPaid ||
                                row.hasPaidOutAnything ? (
                                <span className="inline-flex items-center gap-0.5 text-emerald-600 text-[10px] font-bold">
                                  <CheckCircle2 className="w-3 h-3 shrink-0" />{" "}
                                  تم الصرف
                                </span>
                              ) : (
                                <span className="text-slate-400 text-[10px] font-semibold">
                                  لا يوجد عمولة
                                </span>
                              );
                            }

                            return (
                              <div className="flex flex-col gap-1">
                                {hasUnpaidComm && (
                                  <button
                                    disabled={isBusy}
                                    onClick={() =>
                                      handlePayoutAction("commission", row)
                                    }
                                    className="bg-emerald-600 hover:bg-emerald-700 text-white px-2 py-0.5 rounded-lg text-[10px] font-bold transition shadow-sm disabled:opacity-50"
                                  >
                                    {payingKey === `${row.id}:commission`
                                      ? "..."
                                      : "صرف العمولة"}
                                  </button>
                                )}

                                {hasUnpaidBonus && (
                                  <button
                                    disabled={isBusy}
                                    onClick={() =>
                                      handlePayoutAction("bonus", row)
                                    }
                                    className="bg-purple-600 hover:bg-purple-700 text-white px-2 py-0.5 rounded-lg text-[10px] font-bold transition shadow-sm disabled:opacity-50"
                                  >
                                    {payingKey === `${row.id}:bonus`
                                      ? "..."
                                      : "صرف البونص"}
                                  </button>
                                )}

                                {hasUsageReward && (
                                  <button
                                    disabled={isBusy}
                                    onClick={() =>
                                      handlePayoutAction("usage_reward", row)
                                    }
                                    className="bg-violet-600 hover:bg-violet-700 text-white px-2 py-0.5 rounded-lg text-[10px] font-bold transition shadow-sm disabled:opacity-50"
                                  >
                                    {payingKey === `${row.id}:usage_reward`
                                      ? "..."
                                      : "صرف مكافأة 10"}
                                  </button>
                                )}

                                {availableModesCount >= 2 && (
                                  <button
                                    disabled={isBusy}
                                    onClick={() =>
                                      handlePayoutAction("all", row)
                                    }
                                    className="bg-indigo-700 hover:bg-indigo-800 text-white px-2 py-0.5 rounded-lg text-[10px] font-bold transition shadow-sm disabled:opacity-50"
                                  >
                                    {payingKey === `${row.id}:all`
                                      ? "..."
                                      : "صرف الكل"}
                                  </button>
                                )}
                              </div>
                            );
                          })()}
                        </td>
                        <td className="p-2">
                          <div className="flex items-center gap-0.5">
                            <button
                              onClick={() => openAffiliateReport(row)}
                              className="p-1 text-slate-500 hover:text-purple-600 hover:bg-purple-50 rounded-lg transition"
                              title="تقرير المسوّق والبونص والهدايا"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => openEditModal(row)}
                              className="p-1 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition"
                              title="تعديل البيانات والعمولة والباسورد والشحن والدفع"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => handleDelete(row)}
                              className="p-1 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition"
                              title="حذف المسوّق"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                        <td className="p-2 text-center">
                          <button
                            type="button"
                            onClick={() => handleDownloadAffiliatePdf(row)}
                            className="inline-flex items-center justify-center p-1 text-rose-600 hover:text-white hover:bg-rose-600 bg-rose-50 border border-rose-200 rounded-lg transition"
                            title={`تحميل تقرير PDF لـ ${row.name}`}
                          >
                            <ArrowDownToLine className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </main>

      {/* نافذة تعديل بريد وكلمة مرور الأدمن */}
      {adminCredModalOpen && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl w-full max-w-md p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-lg text-slate-900 flex items-center gap-2">
                <KeyRound className="w-5 h-5 text-indigo-600" />
                تعديل بيانات حساب الأدمن
              </h3>
              <button
                onClick={() => setAdminCredModalOpen(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveAdminCredentials} className="space-y-3">
              <div>
                <label className="text-xs font-bold text-slate-600">
                  البريد الإلكتروني للأدمن
                </label>
                <input
                  required
                  type="email"
                  dir="ltr"
                  value={adminCredForm.email}
                  onChange={(e) =>
                    setAdminCredForm({ ...adminCredForm, email: e.target.value })
                  }
                  className="w-full border border-slate-200 rounded-xl p-2.5 text-sm mt-1 font-mono focus:outline-none focus:border-indigo-500 text-left"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-600">
                  كلمة المرور الجديدة
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={adminCredForm.password}
                  onChange={(e) =>
                    setAdminCredForm({
                      ...adminCredForm,
                      password: e.target.value,
                    })
                  }
                  className="w-full border border-slate-200 rounded-xl p-2.5 text-sm mt-1 font-mono focus:outline-none focus:border-indigo-500 text-left"
                  placeholder="أدخل كلمة مرور جديدة (6 أحرف على الأقل)"
                />
              </div>

              <button
                disabled={savingAdminCred}
                className="w-full bg-indigo-600 hover:bg-indigo-700 text-white py-2.5 rounded-xl font-bold text-sm transition disabled:opacity-50"
              >
                {savingAdminCred ? "جاري الحفظ..." : "حفظ بيانات الأدمن"}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* نافذة إدارة الإعلانات الثابتة */}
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

      {/* نافذة التقرير الكامل للمسوّق */}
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
                onClick={closeAffiliateReport}
                className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-xl"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {reportData.priorUnpaidCount > 0 && (
              <div className="bg-amber-50 border border-amber-300 rounded-xl p-3.5 text-xs text-amber-950 font-semibold space-y-2">
                <div>
                  يوجد{" "}
                  <span className="font-extrabold">
                    {reportData.priorUnpaidCount}
                  </span>{" "}
                  أوردر متأخر (من 01-11-2026 حتى قبل {fromDate}) تم تسليمها
                  وعمولتها{" "}
                  <span className="font-extrabold">
                    {reportData.priorUnpaidComm.toLocaleString()} ج.م
                  </span>{" "}
                  مضافة على إجمالي العمولة ولم تُصرف مع عمولة الشهر السابق.
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {reportData.priorUnpaidOrders.map((po) => (
                    <span
                      key={po.id}
                      className="bg-white border border-amber-200 px-2 py-0.5 rounded font-mono text-[11px] text-amber-900"
                    >
                      {po.order_number} ({toCairoDateStr(po.created_at)} •{" "}
                      {Number(po.commission_amount).toLocaleString()} ج.م)
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* تفصيل حالات أوردرات المسوّق في الفترة */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
                <span className="text-[11px] text-slate-500 font-semibold">
                  الإجمالي الكلي
                </span>
                <p className="text-lg font-extrabold text-slate-900 mt-0.5">
                  {reportData.totalCount}
                </p>
              </div>
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3">
                <span className="text-[11px] text-emerald-700 font-semibold">
                  تم التسليم (paid)
                </span>
                <p className="text-lg font-extrabold text-emerald-700 mt-0.5">
                  {reportData.deliveredCount}
                </p>
              </div>
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-3">
                <span className="text-[11px] text-amber-700 font-semibold">
                  في الشحن (pending)
                </span>
                <p className="text-lg font-extrabold text-amber-700 mt-0.5">
                  {reportData.shippingCount}
                </p>
              </div>
              <div className="bg-rose-50 border border-rose-200 rounded-xl p-3">
                <span className="text-[11px] text-rose-700 font-semibold">
                  ملغي / مرتجع
                </span>
                <p className="text-lg font-extrabold text-rose-700 mt-0.5">
                  {reportData.cancelledOrRefundedCount}
                </p>
              </div>
            </div>

            {/* بيانات شحن الهدايا (عرض فقط) */}
            <div className="bg-pink-50/40 border border-pink-200 rounded-2xl p-4 space-y-2">
              <div className="flex items-center gap-2 font-bold text-slate-800 text-sm">
                <Package className="w-4 h-4 text-pink-600" />
                <span>بيانات شحن الهدايا المسجلة:</span>
              </div>
              {reportData.shipping?.address ? (
                <div className="text-xs text-slate-700 grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div>
                    <span className="text-slate-400">الاسم: </span>
                    <span className="font-bold">
                      {reportData.shipping.full_name}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400">هاتف 1: </span>
                    <span className="font-mono font-bold" dir="ltr">
                      {reportData.shipping.phone1}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400">هاتف 2: </span>
                    <span className="font-mono font-bold" dir="ltr">
                      {reportData.shipping.phone2}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400">المدينة: </span>
                    <span className="font-bold">{reportData.shipping.city}</span>
                  </div>
                  <div>
                    <span className="text-slate-400">المنطقة: </span>
                    <span className="font-bold">
                      {reportData.shipping.area || "—"}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400">علامة مميزة: </span>
                    <span className="font-bold">
                      {reportData.shipping.landmark || "—"}
                    </span>
                  </div>
                  <div className="sm:col-span-3">
                    <span className="text-slate-400">العنوان بالتفصيل: </span>
                    <span className="font-bold">
                      {reportData.shipping.address}
                    </span>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-slate-400">
                  لم يقم المسوّق بإضافة بيانات شحن الهدايا بعد.
                </p>
              )}
            </div>

            {/* بيانات استلام العمولة (عرض فقط) */}
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
              <div className="flex items-center gap-2 font-bold text-slate-800">
                <CreditCard className="w-4 h-4 text-emerald-600" />
                <span>
                  وسائل استلام العمولة المسجلة (
                  {reportData.paymentMethods.length}/3):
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
            <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                <span className="text-xs text-slate-500">أوردرات الفترة</span>
                <p className="text-lg font-extrabold text-slate-900 mt-1">
                  {reportData.deliveredCount} مسلّم
                </p>
                <span className="text-xs text-amber-600">
                  {reportData.inTransitCount} قيد الشحن
                </span>
              </div>
              <div className="bg-violet-50 p-4 rounded-xl border border-violet-200">
                <span className="text-xs text-violet-700">مكافأة كل 10</span>
                <p className="text-lg font-extrabold text-violet-700 mt-1">
                  {reportData.usageReward.toLocaleString()} ج.م
                </p>
              </div>
              <div className="bg-amber-50 p-4 rounded-xl border border-amber-200">
                <span className="text-xs text-amber-700">
                  عمولات مستحقة للدفع
                </span>
                <p className="text-lg font-extrabold text-amber-700 mt-1">
                  {reportData.unpaidComm.toLocaleString()} ج.م
                </p>
              </div>
              <div className="bg-purple-50 p-4 rounded-xl border border-purple-200">
                <span className="text-xs text-purple-700">
                  بونص مستحق للدفع
                </span>
                <p className="text-lg font-extrabold text-purple-700 mt-1">
                  {reportData.unpaidBonus.toLocaleString()} ج.م
                </p>
              </div>
              <div className="bg-emerald-50 p-4 rounded-xl border border-emerald-200">
                <span className="text-xs text-emerald-700">
                  تم دفعه (عمولات)
                </span>
                <p className="text-lg font-extrabold text-emerald-700 mt-1">
                  {reportData.paidComm.toLocaleString()} ج.م
                </p>
                <span className="text-[11px] font-bold text-purple-700">
                  بونص مدفوع: {reportData.paidBonus.toLocaleString()} ج.م
                </span>
              </div>
              <div className="col-span-2 md:col-span-1 bg-pink-50 p-4 rounded-xl border border-pink-200">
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

            {/* قسم الهدايا */}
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

            {/* جدول أوردرات المسوّق مع تفاصيل المنتجات وعددها والفلترة والترتيب */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="font-bold text-slate-900">
                  أوردرات المسوّق خلال الفترة ({reportData.visibleOrders.length}{" "}
                  / {reportData.orders.length})
                </h4>

                <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5">
                  <ArrowUpDown className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  <select
                    value={reportOrderSort}
                    onChange={(e) =>
                      setReportOrderSort(e.target.value as ReportOrderSort)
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
                    label: `الكل (${reportData.totalCount})`,
                  },
                  {
                    key: "paid" as const,
                    label: `تم التسليم (${reportData.deliveredCount})`,
                  },
                  {
                    key: "pending" as const,
                    label: `في الشحن (${reportData.shippingCount})`,
                  },
                  {
                    key: "cancelled_refunded" as const,
                    label: `ملغي / مرتجع (${reportData.cancelledOrRefundedCount})`,
                  },
                ].map((tab) => (
                  <button
                    key={tab.key}
                    onClick={() => setReportOrderFilter(tab.key)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                      reportOrderFilter === tab.key
                        ? "bg-indigo-600 text-white"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="border border-slate-200 rounded-xl overflow-x-auto">
                <table className="w-full min-w-[740px] table-auto text-xs text-right">
                  <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="p-3">رقم الطلب</th>
                      <th className="p-3">التاريخ</th>
                      <th className="p-3">المنتجات</th>
                      <th className="p-3">قيمة الطلب</th>
                      <th className="p-3">العمولة</th>
                      <th className="p-3">حالة الطلب</th>
                      <th className="p-3">حالة الصرف</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {reportData.visibleOrders.length === 0 ? (
                      <tr>
                        <td
                          colSpan={7}
                          className="p-6 text-center text-slate-400"
                        >
                          لا توجد أوردرات مطابقة لهذا الفلتر في الفترة المحددة
                        </td>
                      </tr>
                    ) : (
                      reportData.visibleOrders.map((o) => {
                        const orderItems = parseOrderItems(o.items);
                        return (
                          <tr key={o.id}>
                            <td className="p-3 font-mono font-bold whitespace-nowrap">
                              {o.order_number}
                            </td>
                            <td className="p-3 text-slate-500 whitespace-nowrap">
                              {new Date(o.created_at).toLocaleDateString(
                                "ar-EG",
                                { timeZone: "Africa/Cairo" }
                              )}
                            </td>
                            <td className="p-3">
                              {orderItems.length > 0 ? (
                                <ul className="space-y-1">
                                  {orderItems.map((item, idx) => (
                                    <li
                                      key={idx}
                                      className="text-xs text-slate-700"
                                    >
                                      {item.title}{" "}
                                      <span className="text-sky-600 font-bold">
                                        (×{item.quantity})
                                      </span>{" "}
                                      -
                                    </li>
                                  ))}
                                </ul>
                              ) : (
                                <span className="text-slate-400">—</span>
                              )}
                            </td>
                            <td className="p-3 font-semibold whitespace-nowrap">
                              {Number(o.total_price).toLocaleString()} ج.م
                            </td>
                            <td className="p-3 font-bold text-indigo-700 whitespace-nowrap">
                              {Number(o.commission_amount).toLocaleString()} ج.م
                            </td>
                            <td className="p-3 whitespace-nowrap">
                              {o.status === "paid" ? (
                                <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 font-bold">
                                  تم التسليم
                                </span>
                              ) : o.status === "pending" ? (
                                <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 font-bold">
                                  في الشحن (اتشحن)
                                </span>
                              ) : o.status === "cancelled" ? (
                                <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 font-bold">
                                  ملغي
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-bold">
                                  مرتجع
                                </span>
                              )}
                            </td>
                            <td className="p-3 whitespace-nowrap">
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
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* نافذة إضافة / تعديل مسوّق (تشمل البيانات الأساسية + بيانات الشحن + بيانات الدفع) */}
      {modalOpen && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 space-y-5 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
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

            <form onSubmit={handleSaveAffiliate} className="space-y-5">
              {/* 1. البيانات الأساسية */}
              <div className="space-y-3">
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
                    onChange={(e) =>
                      setForm({ ...form, email: e.target.value })
                    }
                    className="w-full border border-slate-200 rounded-xl p-2.5 text-sm mt-1 focus:outline-none focus:border-indigo-500"
                    placeholder="karim10@eze-health.com"
                  />
                </div>

                {editing && (
                  <div>
                    <label className="text-xs font-bold text-slate-600">
                      كلمة المرور
                    </label>
                    <input
                      type="text"
                      value={form.password}
                      onChange={(e) =>
                        setForm({ ...form, password: e.target.value })
                      }
                      className="w-full border border-slate-200 rounded-xl p-2.5 text-sm mt-1 font-mono focus:outline-none focus:border-indigo-500"
                      placeholder="اكتب كلمة المرور"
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
                      onChange={(e) => {
                        const nextCode = e.target.value.toUpperCase();
                        const prevDefault = buildDefaultAffiliateLink(
                          form.discount_code
                        );
                        const shouldAutoFill =
                          !form.affiliate_link.trim() ||
                          form.affiliate_link.trim() === prevDefault;
                        setForm({
                          ...form,
                          discount_code: nextCode,
                          affiliate_link: shouldAutoFill
                            ? buildDefaultAffiliateLink(nextCode)
                            : form.affiliate_link,
                        });
                      }}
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
                    placeholder="https://eze-health.com/discount/gemy10"
                  />
                </div>
              </div>

              {/* 2. بيانات شحن الهدايا */}
              <div className="bg-pink-50/50 border border-pink-200 rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-bold text-pink-950 text-xs sm:text-sm">
                    <MapPin className="w-4 h-4 text-pink-600" />
                    <span>بيانات شحن الهدايا (بوسطة)</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditShipEnabled((prev) => !prev)}
                    className={`px-3 py-1 rounded-lg text-xs font-bold border transition ${
                      editShipEnabled
                        ? "bg-pink-600 text-white border-pink-600"
                        : "bg-white text-pink-700 border-pink-300"
                    }`}
                  >
                    {editShipEnabled ? "✓ مفعّلة" : "+ إضافة / تعديل الشحن"}
                  </button>
                </div>

                {editShipEnabled && (
                  <div className="space-y-3 pt-1 text-xs">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label className="font-bold text-slate-600">
                          الاسم بالكامل *
                        </label>
                        <input
                          required={editShipEnabled}
                          value={editShipForm.full_name}
                          onChange={(e) =>
                            setEditShipForm({
                              ...editShipForm,
                              full_name: e.target.value,
                            })
                          }
                          className="w-full bg-white border border-pink-200 rounded-lg p-2 mt-1"
                        />
                      </div>
                      <div>
                        <label className="font-bold text-slate-600">
                          هاتف 1 (11 رقم) *
                        </label>
                        <input
                          required={editShipEnabled}
                          inputMode="numeric"
                          value={editShipForm.phone1}
                          onChange={(e) =>
                            setEditShipForm({
                              ...editShipForm,
                              phone1: e.target.value.replace(/\D/g, ""),
                            })
                          }
                          className="w-full bg-white border border-pink-200 rounded-lg p-2 mt-1 font-mono"
                        />
                      </div>
                      <div>
                        <label className="font-bold text-slate-600">
                          هاتف 2 (11 رقم) *
                        </label>
                        <input
                          required={editShipEnabled}
                          inputMode="numeric"
                          value={editShipForm.phone2}
                          onChange={(e) =>
                            setEditShipForm({
                              ...editShipForm,
                              phone2: e.target.value.replace(/\D/g, ""),
                            })
                          }
                          className="w-full bg-white border border-pink-200 rounded-lg p-2 mt-1 font-mono"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label className="font-bold text-slate-600">
                          المحافظة *
                        </label>
                        <select
                          required={editShipEnabled}
                          value={editShipForm.city}
                          onChange={(e) =>
                            setEditShipForm({
                              ...editShipForm,
                              city: e.target.value,
                            })
                          }
                          className="w-full bg-white border border-pink-200 rounded-lg p-2 mt-1"
                        >
                          {BOSTA_GOVERNORATES.map((gov) => (
                            <option key={gov} value={gov}>
                              {gov}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="font-bold text-slate-600">
                          المنطقة *
                        </label>
                        <input
                          required={editShipEnabled}
                          value={editShipForm.area || ""}
                          onChange={(e) =>
                            setEditShipForm({
                              ...editShipForm,
                              area: e.target.value,
                            })
                          }
                          className="w-full bg-white border border-pink-200 rounded-lg p-2 mt-1"
                          placeholder="مثلاً: التل الكبير، مدينة نصر"
                        />
                      </div>
                      <div>
                        <label className="font-bold text-slate-600">
                          علامة مميزة
                        </label>
                        <input
                          value={editShipForm.landmark || ""}
                          onChange={(e) =>
                            setEditShipForm({
                              ...editShipForm,
                              landmark: e.target.value,
                            })
                          }
                          className="w-full bg-white border border-pink-200 rounded-lg p-2 mt-1"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="font-bold text-slate-600">
                        العنوان بالتفصيل *
                      </label>
                      <input
                        required={editShipEnabled}
                        value={editShipForm.address}
                        onChange={(e) =>
                          setEditShipForm({
                            ...editShipForm,
                            address: e.target.value,
                          })
                        }
                        className="w-full bg-white border border-pink-200 rounded-lg p-2 mt-1"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* 3. وسائل استلام العمولة */}
              <div className="bg-emerald-50/40 border border-emerald-200 rounded-2xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-bold text-emerald-950 text-xs sm:text-sm">
                    <CreditCard className="w-4 h-4 text-emerald-600" />
                    <span>وسائل استلام العمولة</span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {[
                      { key: "instapay" as const, label: "InstaPay" },
                      { key: "wallet" as const, label: "محفظة كاش" },
                      { key: "bank" as const, label: "حساب بنكي" },
                    ].map((m) => {
                      const active = editPayEnabledMethods[m.key];
                      return (
                        <button
                          type="button"
                          key={m.key}
                          onClick={() =>
                            setEditPayEnabledMethods((prev) => ({
                              ...prev,
                              [m.key]: !prev[m.key],
                            }))
                          }
                          className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition ${
                            active
                              ? "bg-emerald-600 text-white border-emerald-600"
                              : "bg-white text-slate-600 border-slate-200"
                          }`}
                        >
                          {active ? "✓ " : "+ "}
                          {m.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {editPayEnabledMethods.instapay && (
                  <div className="bg-white border border-emerald-200 rounded-xl p-3 grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    <div>
                      <label className="font-bold text-slate-600">
                        عنوان أو رقم InstaPay *
                      </label>
                      <input
                        value={editInstapay.instapay_address}
                        onChange={(e) =>
                          setEditInstapay({
                            ...editInstapay,
                            instapay_address: e.target.value,
                          })
                        }
                        className="w-full border border-slate-200 rounded-lg p-2 mt-1"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-600">
                        اسم صاحب الحساب *
                      </label>
                      <input
                        value={editInstapay.account_name}
                        onChange={(e) =>
                          setEditInstapay({
                            ...editInstapay,
                            account_name: e.target.value,
                          })
                        }
                        className="w-full border border-slate-200 rounded-lg p-2 mt-1"
                      />
                    </div>
                  </div>
                )}

                {editPayEnabledMethods.wallet && (
                  <div className="bg-white border border-emerald-200 rounded-xl p-3 grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    <div>
                      <label className="font-bold text-slate-600">
                        رقم المحفظة (11 رقم) *
                      </label>
                      <input
                        inputMode="numeric"
                        value={editWallet.wallet_phone}
                        onChange={(e) =>
                          setEditWallet({
                            ...editWallet,
                            wallet_phone: e.target.value.replace(/\D/g, ""),
                          })
                        }
                        className="w-full border border-slate-200 rounded-lg p-2 mt-1 font-mono"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-600">
                        اسم صاحب المحفظة *
                      </label>
                      <input
                        value={editWallet.account_name}
                        onChange={(e) =>
                          setEditWallet({
                            ...editWallet,
                            account_name: e.target.value,
                          })
                        }
                        className="w-full border border-slate-200 rounded-lg p-2 mt-1"
                      />
                    </div>
                  </div>
                )}

                {editPayEnabledMethods.bank && (
                  <div className="bg-white border border-emerald-200 rounded-xl p-3 grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                    <div>
                      <label className="font-bold text-slate-600">
                        البنك *
                      </label>
                      <select
                        value={editBank.bank_name}
                        onChange={(e) =>
                          setEditBank({
                            ...editBank,
                            bank_name: e.target.value,
                          })
                        }
                        className="w-full bg-white border border-slate-200 rounded-lg p-2 mt-1"
                      >
                        {EGYPTIAN_BANKS.map((b) => (
                          <option key={b} value={b}>
                            {b}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="font-bold text-slate-600">
                        رقم الحساب / IBAN *
                      </label>
                      <input
                        value={editBank.bank_account}
                        onChange={(e) =>
                          setEditBank({
                            ...editBank,
                            bank_account: e.target.value,
                          })
                        }
                        className="w-full border border-slate-200 rounded-lg p-2 mt-1 font-mono"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-600">
                        اسم صاحب الحساب *
                      </label>
                      <input
                        value={editBank.account_name}
                        onChange={(e) =>
                          setEditBank({
                            ...editBank,
                            account_name: e.target.value,
                          })
                        }
                        className="w-full border border-slate-200 rounded-lg p-2 mt-1"
                      />
                    </div>
                  </div>
                )}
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