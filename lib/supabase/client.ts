import { createBrowserClient } from "@supabase/ssr";

const FALLBACK_URL = "https://placeholder.supabase.co";
const FALLBACK_KEY = "placeholder-anon-key";

let warnedAboutConfig = false;

function readConfig() {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || "").trim();
  const key = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "").trim();
  const isValidUrl = /^https?:\/\//i.test(url);

  if (!isValidUrl || !key) {
    if (!warnedAboutConfig && typeof window !== "undefined") {
      warnedAboutConfig = true;
      console.error(
        "Supabase غير مهيأ: تأكد من NEXT_PUBLIC_SUPABASE_URL و NEXT_PUBLIC_SUPABASE_ANON_KEY في .env.local"
      );
    }
  }

  return {
    url: isValidUrl ? url : FALLBACK_URL,
    key: key || FALLBACK_KEY,
  };
}

let browserClient: ReturnType<typeof createBrowserClient> | null = null;

export function createClient() {
  // عميل واحد فقط في المتصفح لتجنب إنشاء جلسات متعددة.
  if (browserClient) return browserClient;

  const { url, key } = readConfig();

  // القيم الاحتياطية تسمح بعمل build/prerender بدون أسرار،
  // بينما تظهر رسالة واضحة في المتصفح عند عدم ضبط البيئة.
  browserClient = createBrowserClient(url, key);
  return browserClient;
}
