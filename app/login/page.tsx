"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Lock, Mail, User, Store, Loader2, ArrowLeft } from "lucide-react";

export default function LoginPage() {
  const router = useRouter();
  const supabase = createClient();

  const [mode, setMode] = useState<"login" | "signup">("login");
  const [name, setName] = useState("");
  const [storeName, setStoreName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [pendingShop, setPendingShop] = useState("");

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const shop = (params.get("shop") || "").trim();
    if (shop) {
      setPendingShop(shop);
      if (params.get("connected") === "1") {
        setMessage(
          "سجّل الدخول أو أنشئ حساباً لإكمال ربط متجر Shopify تلقائياً."
        );
      }
    }
  }, []);

  async function provisionTenant(
    accessToken: string,
    fullName: string,
    storeName: string
  ) {
    const res = await fetch("/api/auth/provision", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(accessToken
          ? { Authorization: `Bearer ${accessToken}` }
          : {}),
      },
      body: JSON.stringify({ name: fullName, storeName }),
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, data } as {
      ok: boolean;
      data: { error?: string; role?: string; shopId?: string };
    };
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    setMessage("");

    const cleanEmail = email.trim().toLowerCase();

    if (mode === "login") {
      const { data, error: authError } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });

      if (authError || !data.user) {
        setError("البريد الإلكتروني أو كلمة المرور غير صحيحة");
        setLoading(false);
        return;
      }

      const { data: profile } = await supabase
        .from("affiliates")
        .select("role, shop_id")
        .eq("id", data.user.id)
        .maybeSingle();

      // مستخدم موجود في المصادقة لكن لم يكتمل تجهيز متجره بعد
      // (مثلاً تم تأكيد الإيميل بعد إنشاء الحساب).
      if (!profile?.shop_id) {
        const provision = await provisionTenant(
          data.session?.access_token || "",
          String(data.user.user_metadata?.full_name || ""),
          String(data.user.user_metadata?.store_name || "")
        );

        if (!provision.ok) {
          setError(
            provision.data.error || "تعذر تجهيز مساحة بيانات المتجر"
          );
          setLoading(false);
          return;
        }
      }

      const role = profile?.role || "admin";

      if (pendingShop && role === "admin") {
        window.location.href = `/api/shopify/auth?shop=${encodeURIComponent(
          pendingShop
        )}`;
        return;
      }

      if (role === "admin") {
        router.push("/admin");
      } else {
        router.push("/dashboard");
      }
      router.refresh();
      return;
    }

    // وضع إنشاء حساب جديد (Sign Up)
    const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
      email: cleanEmail,
      password,
      options: {
        data: {
          full_name: name.trim(),
          store_name: storeName.trim(),
        },
      },
    });

    if (signUpError || !signUpData.user) {
      setError(signUpError?.message || "تعذر إنشاء الحساب، تأكد من البيانات");
      setLoading(false);
      return;
    }

    // لو الجلسة مفعلة مباشرة (مثلاً لو تأكيد الإيميل مقفول في Supabase)
    if (signUpData.session) {
      const provision = await provisionTenant(
        signUpData.session.access_token,
        name.trim(),
        storeName.trim()
      );

      if (!provision.ok) {
        setError(
          provision.data.error ||
            "تم إنشاء الحساب لكن تعذر تجهيز مساحة المتجر. جرّب تسجيل الدخول."
        );
        setLoading(false);
        return;
      }

      if (pendingShop) {
        window.location.href = `/api/shopify/auth?shop=${encodeURIComponent(
          pendingShop
        )}`;
        return;
      }

      router.push("/admin");
      router.refresh();
      return;
    }

    setMessage(
      "تم إنشاء الحساب بنجاح! برجاء تأكيد البريد الإلكتروني ثم تسجيل الدخول."
    );
    setMode("login");
    setLoading(false);
  }

  return (
    <div
      dir="rtl"
      className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-950 via-slate-900 to-indigo-950 p-4"
    >
      <div className="w-full max-w-md">
        <div className="bg-white/95 backdrop-blur-xl rounded-3xl shadow-2xl border border-white/20 p-8 md:p-10">
          <div className="flex flex-col items-center text-center mb-6">
            <img
              src="/logo.svg"
              alt="System Affiliate Dashboard"
              className="h-16 w-auto object-contain mb-3"
            />
            <h1 className="text-2xl font-extrabold text-slate-900">
              System Affiliate Dashboard
            </h1>
            <p className="text-sm text-slate-500 mt-1">
              {mode === "login"
                ? "سجّل دخولك لإدارة متجرك وحسابات المسوّقين والعمولات"
                : "أنشئ حساباً جديداً وابدأ ربط متجرك وإدارة عمولاتك"}
            </p>
          </div>

          {/* التبديل بين Sign In و Sign Up */}
          <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl mb-6">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setError("");
                setMessage("");
              }}
              className={`py-2 text-sm font-bold rounded-lg transition ${
                mode === "login"
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              تسجيل الدخول
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("signup");
                setError("");
                setMessage("");
              }}
              className={`py-2 text-sm font-bold rounded-lg transition ${
                mode === "signup"
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              إنشاء حساب جديد
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === "signup" && (
              <>
                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                    الاسم الكامل
                  </label>
                  <div className="relative">
                    <User className="w-5 h-5 text-slate-400 absolute right-3.5 top-3" />
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="مثال: محمد إبراهيم"
                      className="w-full pr-11 pl-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 focus:outline-none text-sm transition"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                    اسم المتجر أو البراند (اختياري)
                  </label>
                  <div className="relative">
                    <Store className="w-5 h-5 text-slate-400 absolute right-3.5 top-3" />
                    <input
                      type="text"
                      value={storeName}
                      onChange={(e) => setStoreName(e.target.value)}
                      placeholder="مثال: my-brand"
                      className="w-full pr-11 pl-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 focus:outline-none text-sm transition"
                    />
                  </div>
                </div>
              </>
            )}

            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                البريد الإلكتروني
              </label>
              <div className="relative">
                <Mail className="w-5 h-5 text-slate-400 absolute right-3.5 top-3" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full pr-11 pl-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 focus:outline-none text-sm transition"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                كلمة المرور
              </label>
              <div className="relative">
                <Lock className="w-5 h-5 text-slate-400 absolute right-3.5 top-3" />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pr-11 pl-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 focus:outline-none text-sm transition"
                />
              </div>
            </div>

            {error && (
              <div className="p-3 bg-rose-50 text-rose-700 text-sm font-medium rounded-xl border border-rose-200">
                {error}
              </div>
            )}

            {message && (
              <div className="p-3 bg-emerald-50 text-emerald-700 text-sm font-medium rounded-xl border border-emerald-200">
                {message}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-gradient-to-l from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 text-white py-3 rounded-xl font-bold shadow-lg shadow-indigo-500/25 transition flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {loading ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  {mode === "login"
                    ? "جاري تسجيل الدخول..."
                    : "جاري إنشاء الحساب..."}
                </>
              ) : (
                <>
                  {mode === "login" ? "تسجيل الدخول" : "إنشاء الحساب"}
                  <ArrowLeft className="w-4 h-4" />
                </>
              )}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}