"use client";

import { useCallback, useEffect, useState } from "react";
import {
  KeyRound,
  Save,
  CheckCircle2,
  Loader2,
  Store,
  ExternalLink,
  SlidersHorizontal,
  Copy,
  Check,
  Webhook,
  RefreshCw,
  AlertCircle,
  Activity,
  Clock,
} from "lucide-react";

interface ShopConfig {
  id?: string;
  shop_domain: string;
  shop_name: string;
  store_url: string;
  access_token: string;
  webhook_secret: string;
  shopify_api_key: string;
  shopify_api_secret: string;
  webhook_token?: string;
  webhook_url?: string;
  webhook_secret_set?: boolean;
  integration_status?: "pending" | "connected" | "error" | string;
  last_connection_at?: string | null;
  last_connection_error?: string | null;
  last_sync_at?: string | null;
  last_webhook_at?: string | null;
  bosta_api_key: string;
  bosta_api_key_legacy: string;
  bosta_api_key_current: string;
  legacy_product_keywords: string;
  default_commission_rate: number;
}

interface WebhookEvent {
  id: string;
  topic: string | null;
  webhook_id: string | null;
  status: string;
  http_status: number | null;
  message: string | null;
  created_at: string;
}

const EMPTY_FORM: ShopConfig = {
  shop_domain: "",
  shop_name: "",
  store_url: "",
  access_token: "",
  webhook_secret: "",
  shopify_api_key: "",
  shopify_api_secret: "",
  bosta_api_key: "",
  bosta_api_key_legacy: "",
  bosta_api_key_current: "",
  legacy_product_keywords: "",
  default_commission_rate: 10,
};

function formatDate(value?: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("ar-EG", {
    timeZone: "Africa/Cairo",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function eventStatusLabel(status: string): string {
  switch (status) {
    case "processed":
      return "تمت المعالجة";
    case "ignored":
      return "تم التجاهل";
    case "failed":
      return "فشل";
    case "invalid_hmac":
      return "توقيع غير صحيح";
    case "unauthorized":
      return "غير مصرح";
    default:
      return "مستلم";
  }
}

function eventStatusClass(status: string): string {
  switch (status) {
    case "processed":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "ignored":
      return "bg-amber-50 text-amber-700 border-amber-200";
    case "failed":
    case "invalid_hmac":
    case "unauthorized":
      return "bg-rose-50 text-rose-700 border-rose-200";
    default:
      return "bg-slate-50 text-slate-600 border-slate-200";
  }
}

export default function ShopIntegrationsCard() {
  const [form, setForm] = useState<ShopConfig>(EMPTY_FORM);
  const [webhookEvents, setWebhookEvents] = useState<WebhookEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [showManual, setShowManual] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [copiedWebhook, setCopiedWebhook] = useState(false);
  const [appOrigin, setAppOrigin] = useState("");

  const loadShop = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/integrations", {
        cache: "no-store",
      });
      const data = await res.json();
      if (res.ok && data.shop) {
        setForm({
          id: data.shop.id,
          shop_domain: data.shop.shop_domain || "",
          shop_name: data.shop.shop_name || "",
          store_url: data.shop.store_url || "",
          access_token: data.shop.access_token || "",
          webhook_secret: data.shop.webhook_secret || "",
          shopify_api_key: data.shop.shopify_api_key || "",
          shopify_api_secret: data.shop.shopify_api_secret || "",
          webhook_token: data.shop.webhook_token || "",
          webhook_url: data.shop.webhook_url || "",
          webhook_secret_set: Boolean(data.shop.webhook_secret_set),
          integration_status: data.shop.integration_status || "pending",
          last_connection_at: data.shop.last_connection_at || null,
          last_connection_error: data.shop.last_connection_error || null,
          last_sync_at: data.shop.last_sync_at || null,
          last_webhook_at: data.shop.last_webhook_at || null,
          bosta_api_key: data.shop.bosta_api_key || "",
          bosta_api_key_legacy: data.shop.bosta_api_key_legacy || "",
          bosta_api_key_current: data.shop.bosta_api_key_current || "",
          legacy_product_keywords: Array.isArray(
            data.shop.legacy_product_keywords
          )
            ? data.shop.legacy_product_keywords.join(", ")
            : data.shop.legacy_product_keywords || "",
          default_commission_rate: data.shop.default_commission_rate ?? 10,
        });
        setWebhookEvents((data.webhook_events as WebhookEvent[]) || []);
      }
    } catch {
      setErrorMsg("تعذر تحميل إعدادات الربط الحالية");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setAppOrigin(window.location.origin);

    // التحقق إذا عاد المستخدم للتو من مسار Shopify OAuth
    const params = new URLSearchParams(window.location.search);
    if (params.get("shopify_connected") === "1") {
      setStatusMsg(
        "تم ربط متجر Shopify تلقائياً وحفظ صلاحيات الوصول بنجاح! اضغط اختبار الاتصال للتأكيد."
      );
    }

    loadShop();
  }, [loadShop]);

  function handleOAuthConnect() {
    setErrorMsg("");
    setStatusMsg("");

    const rawDomain = form.shop_domain
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, "")
      .replace(/\/.*$/, "");

    if (!rawDomain) {
      setErrorMsg(
        "اكتب نطاق المتجر (Shop Domain) أولاً قبل الضغط على الربط التلقائي"
      );
      return;
    }

    const normalizedDomain = rawDomain.endsWith(".myshopify.com")
      ? rawDomain
      : `${rawDomain}.myshopify.com`;

    window.location.href = `/api/shopify/auth?shop=${encodeURIComponent(
      normalizedDomain
    )}`;
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setStatusMsg("");
    setErrorMsg("");

    try {
      const res = await fetch("/api/admin/integrations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "فشل حفظ المفاتيح");
      } else {
        if (data.shop?.id) {
          setForm((prev) => ({
            ...prev,
            id: data.shop.id,
            webhook_token: data.shop.webhook_token || prev.webhook_token,
            webhook_url: data.shop.webhook_url || prev.webhook_url,
          }));
        }
        setStatusMsg("تم حفظ مفاتيح وإعدادات الربط بنجاح");
        await loadShop();
      }
    } catch {
      setErrorMsg("حدث خطأ أثناء الاتصال بالخادم");
    } finally {
      setSaving(false);
    }
  }

  async function handleTestConnection() {
    setTesting(true);
    setStatusMsg("");
    setErrorMsg("");

    try {
      const res = await fetch("/api/admin/integrations/test", {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || "فشل اختبار الاتصال بـ Shopify");
      } else {
        setStatusMsg(
          `تم الاتصال بنجاح بمتجر "${
            data.shop?.name || form.shop_name || form.shop_domain
          }"${data.shop?.currency ? ` — العملة: ${data.shop.currency}` : ""}`
        );
      }
      await loadShop();
    } catch {
      setErrorMsg("تعذر تنفيذ اختبار الاتصال بالخادم");
    } finally {
      setTesting(false);
    }
  }

  async function handleSyncNow() {
    if (!form.shop_domain.trim()) {
      setErrorMsg("أدخل نطاق المتجر (Shop Domain) أولاً");
      return;
    }

    setSyncing(true);
    setStatusMsg("");
    setErrorMsg("");

    try {
      // 1) حفظ الإعدادات الحالية أولاً حتى تستخدم المزامنة أحدث نطاق/توكن.
      const saveRes = await fetch("/api/admin/integrations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const saveData = await saveRes.json().catch(() => ({}));
      if (!saveRes.ok) {
        setErrorMsg(saveData.error || "فشل حفظ الإعدادات قبل المزامنة");
        return;
      }

      // 2) مزامنة الطلبات من Shopify مباشرة.
      const res = await fetch("/api/admin/sync-shopify", { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(
          data.error ||
            "فشل الاتصال بـ Shopify. تأكد من نطاق المتجر و Admin API Access Token."
        );
        return;
      }

      setStatusMsg(
        `تمت المزامنة بنجاح: تم فحص ${data.totalFetched ?? 0} طلب وتحديث ${
          data.syncedCount ?? 0
        } طلب مرتبط بالمسوّقين.`
      );
      await loadShop();
    } catch {
      setErrorMsg("تعذر تنفيذ المزامنة بالخادم");
    } finally {
      setSyncing(false);
    }
  }

  async function handleCopyWebhook() {
    const url =
      form.webhook_url ||
      (form.id && appOrigin
        ? `${appOrigin}/api/webhooks/shopify/${
            form.webhook_token || form.id
          }`
        : "");

    if (!url) {
      setErrorMsg("احفظ إعدادات المتجر أولاً لتوليد رابط الويب هوك");
      return;
    }

    try {
      await navigator.clipboard.writeText(url);
      setCopiedWebhook(true);
      setTimeout(() => setCopiedWebhook(false), 2000);
    } catch {
      setErrorMsg("تعذر نسخ الرابط، يمكنك تحديده ونسخه يدوياً");
    }
  }

  if (loading) {
    return (
      <div className="p-6 bg-white rounded-2xl border border-slate-200 flex items-center gap-2 text-slate-600 text-sm">
        <Loader2 className="w-4 h-4 animate-spin" />
        جاري تحميل إعدادات الربط...
      </div>
    );
  }

  const integrationStatus = form.integration_status || "pending";
  const hasCredentials = Boolean(form.shop_domain && form.access_token);
  const webhookUrl =
    form.webhook_url ||
    (form.id && appOrigin
      ? `${appOrigin}/api/webhooks/shopify/${form.webhook_token || form.id}`
      : "");

  const statusBadge =
    integrationStatus === "connected"
      ? {
          label: "متصل",
          className:
            "bg-emerald-50 text-emerald-700 border border-emerald-200",
        }
      : integrationStatus === "error"
      ? {
          label: "خطأ في الربط",
          className: "bg-rose-50 text-rose-700 border border-rose-200",
        }
      : {
          label: hasCredentials ? "في انتظار اختبار الاتصال" : "في انتظار الربط",
          className: "bg-amber-50 text-amber-700 border border-amber-200",
        };

  return (
    <div
      dir="rtl"
      className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-6"
    >
      {/* الهيدر وحالة الاتصال */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="p-2 bg-indigo-50 text-indigo-600 rounded-xl">
            <KeyRound className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              إعدادات ربط المتجر والـ API Keys
            </h2>
            <p className="text-xs text-slate-500">
              اربط متجر Shopify تلقائياً بضغطة زر أو أدخل مفاتيح الربط يدوياً
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`px-3 py-1 rounded-full text-xs font-bold ${statusBadge.className}`}
          >
            {statusBadge.label}
          </span>
          <button
            type="button"
            onClick={handleTestConnection}
            disabled={testing || !form.shop_domain}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold transition disabled:opacity-50"
          >
            {testing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            اختبار الاتصال
          </button>
          <button
            type="button"
            onClick={handleSyncNow}
            disabled={syncing || !form.shop_domain}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition disabled:opacity-50"
          >
            {syncing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            {syncing ? "جاري المزامنة..." : "مزامنة الآن"}
          </button>
        </div>
      </div>

      {/* الخيار 1: الربط التلقائي الرسمي عبر Shopify OAuth */}
      <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-sm font-bold text-slate-800">
            1. الربط التلقائي السريع (Shopify OAuth)
          </span>
          <span className="text-[11px] font-semibold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-md">
            موصى به
          </span>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Store className="w-4 h-4 text-slate-400 absolute right-3 top-3" />
            <input
              type="text"
              value={form.shop_domain}
              onChange={(e) =>
                setForm({ ...form, shop_domain: e.target.value })
              }
              placeholder="your-store.myshopify.com"
              className="w-full pr-9 pl-3 py-2 text-sm bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none"
            />
          </div>

          <button
            type="button"
            onClick={handleOAuthConnect}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold rounded-xl transition shrink-0"
          >
            <ExternalLink className="w-4 h-4" />
            ربط تلقائي عبر Shopify
          </button>
        </div>
      </div>

      {/* رابط Webhook المخصص لكل متجر + لوحة متابعة الربط */}
      <div className="p-4 rounded-2xl bg-white border border-slate-200 space-y-4">
        <div className="flex items-center gap-2">
          <Webhook className="w-4 h-4 text-indigo-600" />
          <span className="text-sm font-bold text-slate-800">
            2. رابط Webhook المخصص لمتجرك
          </span>
        </div>

        {webhookUrl ? (
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              readOnly
              value={webhookUrl}
              dir="ltr"
              className="flex-1 px-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl text-slate-700"
            />
            <button
              type="button"
              onClick={handleCopyWebhook}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold rounded-xl transition shrink-0"
            >
              {copiedWebhook ? (
                <Check className="w-4 h-4" />
              ) : (
                <Copy className="w-4 h-4" />
              )}
              {copiedWebhook ? "تم النسخ" : "نسخ الرابط"}
            </button>
          </div>
        ) : (
          <p className="text-xs text-slate-500">
            احفظ نطاق المتجر أولاً ليتم توليد رابط Webhook فريد خاص بك.
          </p>
        )}

        {webhookUrl && /localhost|127\.0\.0\.1/i.test(webhookUrl) && (
          <div className="flex items-start gap-2 p-3 rounded-xl bg-amber-50 border border-amber-200 text-[11px] font-semibold text-amber-800">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              رابط الـ Webhook الحالي محلي (localhost) ولا يمكن لـ Shopify
              الوصول إليه. اضبط <span dir="ltr">NEXT_PUBLIC_APP_URL</span> أو{" "}
              <span dir="ltr">SHOPIFY_APP_URL</span> بالدومين العام ثم أعد فتح
              الإعدادات.
            </span>
          </div>
        )}

        <div className="text-[11px] leading-6 text-slate-600 bg-slate-50 border border-slate-200 rounded-xl p-3">
          <p className="font-bold text-slate-800 mb-1">
            خطوات الربط من داخل Shopify:
          </p>
          <p>
            1. من لوحة Shopify:{" "}
            <span dir="ltr">Settings → Notifications → Webhooks</span>.
          </p>
          <p>
            2. أضف Webhook لكل حدث:{" "}
            <span dir="ltr">
              orders/create, orders/updated, orders/cancelled,
              orders/fulfilled, orders/paid, refunds/create
            </span>
            .
          </p>
          <p>
            3. الصق رابط Webhook أعلاه، وضع نفس{" "}
            <span dir="ltr">Webhook Signing Secret</span> في الحقل اليدوي
            بالأسفل.
          </p>
          <p className="text-slate-500">
            يتم التحقق من توقيع <span dir="ltr">X-Shopify-Hmac-Sha256</span>{" "}
            باستخدام سرّ متجرك فقط، وأي حدث يخص متجراً آخر يُرفض.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
              <Clock className="w-3.5 h-3.5" />
              آخر اختبار اتصال
            </div>
            <p className="text-xs font-bold text-slate-800 mt-1">
              {formatDate(form.last_connection_at)}
            </p>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
              <RefreshCw className="w-3.5 h-3.5" />
              آخر مزامنة للطلبات
            </div>
            <p className="text-xs font-bold text-slate-800 mt-1">
              {formatDate(form.last_sync_at)}
            </p>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
              <Activity className="w-3.5 h-3.5" />
              آخر Webhook مستلم
            </div>
            <p className="text-xs font-bold text-slate-800 mt-1">
              {formatDate(form.last_webhook_at)}
            </p>
          </div>
        </div>

        {form.last_connection_error && (
          <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="break-all">{form.last_connection_error}</span>
          </div>
        )}

        {/* سجل آخر Webhooks */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-slate-700">
              سجل آخر Webhooks المستلمة
            </span>
            <button
              type="button"
              onClick={loadShop}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:text-indigo-700"
            >
              <RefreshCw className="w-3 h-3" />
              تحديث
            </button>
          </div>

          {webhookEvents.length === 0 ? (
            <p className="text-[11px] text-slate-500 bg-slate-50 border border-dashed border-slate-200 rounded-xl p-3 text-center">
              لا توجد Webhooks مستلمة بعد. بعد إضافة الرابط في Shopify ستظهر
              الأحداث هنا تلقائياً.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full text-right text-[11px]">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>
                    <th className="px-3 py-2 font-bold">الحدث</th>
                    <th className="px-3 py-2 font-bold">الحالة</th>
                    <th className="px-3 py-2 font-bold">الرسالة</th>
                    <th className="px-3 py-2 font-bold whitespace-nowrap">
                      الوقت
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {webhookEvents.map((event) => (
                    <tr key={event.id} className="text-slate-700">
                      <td
                        className="px-3 py-2 font-mono text-[10px] text-slate-600"
                        dir="ltr"
                      >
                        {event.topic || "—"}
                      </td>
                      <td className="px-3 py-2">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-md border text-[10px] font-bold ${eventStatusClass(
                            event.status
                          )}`}
                        >
                          {eventStatusLabel(event.status)}
                        </span>
                      </td>
                      <td className="px-3 py-2 max-w-[220px] truncate">
                        {event.message || "—"}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap text-slate-500">
                        {formatDate(event.created_at)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* زر إظهار/إخفاء الربط اليدوي وإعدادات الشحن والعمولة */}
      <div className="border-t border-slate-100 pt-4">
        <button
          type="button"
          onClick={() => setShowManual((prev) => !prev)}
          className="inline-flex items-center gap-2 text-sm font-bold text-slate-700 hover:text-indigo-600 transition"
        >
          <SlidersHorizontal className="w-4 h-4" />
          {showManual
            ? "إخفاء إعدادات الربط اليدوي والشحن والعمولة"
            : "3. الربط اليدوي (Access Token) + إعدادات Bosta والعمولة"}
        </button>

        {showManual && (
          <form
            onSubmit={handleSave}
            className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4"
          >
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                نطاق المتجر (Shopify Domain) *
              </label>
              <input
                type="text"
                required
                value={form.shop_domain}
                onChange={(e) =>
                  setForm({ ...form, shop_domain: e.target.value })
                }
                placeholder="your-store.myshopify.com"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                اسم المتجر / البراند
              </label>
              <input
                type="text"
                value={form.shop_name}
                onChange={(e) =>
                  setForm({ ...form, shop_name: e.target.value })
                }
                placeholder="اسم المتجر"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                رابط واجهة المتجر (لبناء روابط التسويق)
              </label>
              <input
                type="text"
                value={form.store_url}
                onChange={(e) =>
                  setForm({ ...form, store_url: e.target.value })
                }
                placeholder="https://your-store.com"
                dir="ltr"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Shopify Admin API Access Token (يدوي)
              </label>
              <input
                type="password"
                value={form.access_token}
                onChange={(e) =>
                  setForm({ ...form, access_token: e.target.value })
                }
                placeholder="shpat_..."
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Shopify Webhook Secret
              </label>
              <input
                type="password"
                value={form.webhook_secret}
                onChange={(e) =>
                  setForm({ ...form, webhook_secret: e.target.value })
                }
                placeholder="Webhook signing secret"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none"
              />
              {form.webhook_secret_set && (
                <p className="text-[10px] text-emerald-600 mt-1">
                  يوجد Secret محفوظ مسبقاً. اترك الحقل كما هو لعدم تغييره.
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Shopify API Key (خاص بتطبيق المتجر)
              </label>
              <input
                type="password"
                value={form.shopify_api_key}
                onChange={(e) =>
                  setForm({ ...form, shopify_api_key: e.target.value })
                }
                placeholder="Client ID / API Key"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Shopify API Secret (خاص بتطبيق المتجر)
              </label>
              <input
                type="password"
                value={form.shopify_api_secret}
                onChange={(e) =>
                  setForm({ ...form, shopify_api_secret: e.target.value })
                }
                placeholder="Client Secret / API Secret"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none"
              />
              <p className="text-[10px] text-slate-500 mt-1">
                يُستخدم للتحقق من توقيع Webhooks إذا لم تضبط Webhook Secret
                منفصلاً.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Bosta API Key (الافتراضي / الاحتياطي)
              </label>
              <input
                type="password"
                value={form.bosta_api_key}
                onChange={(e) =>
                  setForm({ ...form, bosta_api_key: e.target.value })
                }
                placeholder="مفتاح بوسطة الافتراضي"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Bosta API Key — المنتجات القديمة فقط
              </label>
              <input
                type="password"
                value={form.bosta_api_key_legacy}
                onChange={(e) =>
                  setForm({ ...form, bosta_api_key_legacy: e.target.value })
                }
                placeholder="حساب بوسطة للطلبات التي تحتوي منتجات قديمة فقط"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Bosta API Key — المنتجات الجديدة / المختلطة
              </label>
              <input
                type="password"
                value={form.bosta_api_key_current}
                onChange={(e) =>
                  setForm({ ...form, bosta_api_key_current: e.target.value })
                }
                placeholder="حساب بوسطة للطلبات الجديدة أو المختلطة"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                كلمات عناوين المنتجات القديمة (مفصولة بفاصلة)
              </label>
              <input
                type="text"
                value={form.legacy_product_keywords}
                onChange={(e) =>
                  setForm({ ...form, legacy_product_keywords: e.target.value })
                }
                placeholder="مثال: منتج قديم, Old Product"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                لو كل منتجات الطلب مطابقة لكلمات القائمة → يتم توجيهه لحساب
                المنتجات القديمة. أي منتج جديد أو طلب مختلط → الحساب الحالي.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                نسبة العمولة الافتراضية (%)
              </label>
              <input
                type="number"
                step="0.5"
                min="0"
                max="100"
                value={form.default_commission_rate}
                onChange={(e) =>
                  setForm({
                    ...form,
                    default_commission_rate: Number(e.target.value),
                  })
                }
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none"
              />
            </div>

            <div className="md:col-span-2 flex justify-end pt-2">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold rounded-xl transition disabled:opacity-60"
              >
                {saving ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Save className="w-4 h-4" />
                )}
                حفظ الإعدادات اليدوية
              </button>
            </div>
          </form>
        )}
      </div>

      {/* رسائل الحالة والأخطاء */}
      {(statusMsg || errorMsg) && (
        <div className="pt-1">
          {statusMsg && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center gap-2 text-sm font-medium text-emerald-700">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              {statusMsg}
            </div>
          )}
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-sm font-medium text-rose-700">
              {errorMsg}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
