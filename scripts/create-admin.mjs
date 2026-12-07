/**
 * إنشاء / تحديث حساب الأدمن (Super Admin) ومتجر افتراضي له.
 *
 * التشغيل:
 *   npm run seed:admin
 *
 * يقرأ القيم من .env.local ثم من متغيرات البيئة.
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { createClient } from "@supabase/supabase-js";

function loadEnvFile() {
  const candidates = [".env.local", ".env"];
  for (const file of candidates) {
    const fullPath = path.resolve(process.cwd(), file);
    if (!fs.existsSync(fullPath)) continue;

    const content = fs.readFileSync(fullPath, "utf8");
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) continue;
      const eq = line.indexOf("=");
      if (eq === -1) continue;

      const key = line.slice(0, eq).trim();
      let value = line.slice(eq + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      if (key && process.env[key] === undefined) {
        process.env[key] = value;
      }
    }
  }
}

loadEnvFile();

const SUPABASE_URL = (process.env.NEXT_PUBLIC_SUPABASE_URL || "").trim();
const SERVICE_ROLE_KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
const ADMIN_EMAIL = (
  process.env.ADMIN_EMAIL || "admin@systemaffiliate.app"
)
  .trim()
  .toLowerCase();
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "SystemAdmin@2026!";
const ADMIN_NAME = process.env.ADMIN_NAME || "Super Admin";

if (!/^https?:\/\//i.test(SUPABASE_URL) || !SERVICE_ROLE_KEY) {
  console.error(
    "❌ تأكد من ضبط NEXT_PUBLIC_SUPABASE_URL و SUPABASE_SERVICE_ROLE_KEY في .env.local"
  );
  process.exit(1);
}

const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

async function findUserByEmail(email) {
  let page = 1;
  const perPage = 1000;

  while (page <= 20) {
    const { data, error } = await admin.auth.admin.listUsers({
      page,
      perPage,
    });
    if (error) throw error;

    const users = data?.users || [];
    const found = users.find(
      (u) => String(u.email || "").toLowerCase() === email
    );
    if (found) return found;
    if (users.length < perPage) return null;
    page += 1;
  }

  return null;
}

async function main() {
  console.log(`\n⏳ إنشاء/تحديث الأدمن: ${ADMIN_EMAIL}\n`);

  let userId;
  const existing = await findUserByEmail(ADMIN_EMAIL);

  if (existing) {
    userId = existing.id;
    const { error } = await admin.auth.admin.updateUserById(userId, {
      password: ADMIN_PASSWORD,
      email_confirm: true,
      user_metadata: { full_name: ADMIN_NAME },
    });
    if (error) throw error;
    console.log("✅ تم تحديث حساب المصادقة الموجود.");
  } else {
    const { data, error } = await admin.auth.admin.createUser({
      email: ADMIN_EMAIL,
      password: ADMIN_PASSWORD,
      email_confirm: true,
      user_metadata: { full_name: ADMIN_NAME },
    });
    if (error) throw error;
    userId = data.user?.id;
    if (!userId) throw new Error("لم يتم إنشاء المستخدم");
    console.log("✅ تم إنشاء حساب مصادقة جديد.");
  }

  // متجر افتراضي للأدمن إن لم يكن لديه متجر.
  const { data: existingShop, error: shopLookupError } = await admin
    .from("shops")
    .select("id, shop_domain, shop_name")
    .eq("owner_id", userId)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (shopLookupError) throw shopLookupError;

  let shopId = existingShop?.id;

  if (!shopId) {
    const suffix = crypto.randomBytes(4).toString("hex");
    const domain = `admin-${suffix}.myshopify.com`;

    const { data: insertedShop, error: insertShopError } = await admin
      .from("shops")
      .insert({
        owner_id: userId,
        shop_domain: domain,
        shop_name: ADMIN_NAME,
        default_commission_rate: 10,
        is_active: true,
      })
      .select("id")
      .single();

    if (insertShopError) throw insertShopError;
    shopId = insertedShop.id;
    console.log(`✅ تم إنشاء متجر افتراضي: ${domain}`);
  } else {
    console.log(`✅ يوجد متجر مرتبط بالفعل: ${existingShop.shop_domain}`);
  }

  const { data: existingAffiliate, error: affiliateLookupError } = await admin
    .from("affiliates")
    .select("id")
    .eq("id", userId)
    .maybeSingle();

  if (affiliateLookupError) throw affiliateLookupError;

  if (existingAffiliate) {
    const { error } = await admin
      .from("affiliates")
      .update({
        shop_id: shopId,
        name: ADMIN_NAME,
        email: ADMIN_EMAIL,
        role: "admin",
        admin_password: ADMIN_PASSWORD,
      })
      .eq("id", userId);
    if (error) throw error;
    console.log("✅ تم تحديث ملف الأدمن في جدول affiliates.");
  } else {
    const { error } = await admin.from("affiliates").insert({
      id: userId,
      shop_id: shopId,
      name: ADMIN_NAME,
      email: ADMIN_EMAIL,
      role: "admin",
      commission_rate: 10,
      admin_password: ADMIN_PASSWORD,
    });
    if (error) throw error;
    console.log("✅ تم إنشاء ملف الأدمن في جدول affiliates.");
  }

  console.log("\n==============================================");
  console.log("🔑 بيانات الدخول:");
  console.log(`   Email:    ${ADMIN_EMAIL}`);
  console.log(`   Password: ${ADMIN_PASSWORD}`);
  console.log("==============================================\n");
}

main().catch((err) => {
  console.error("\n❌ فشل إنشاء الأدمن:", err?.message || err);
  process.exit(1);
});
