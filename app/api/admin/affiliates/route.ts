import { NextRequest, NextResponse } from "next/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

async function verifyAdmin() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: profile } = await supabase
    .from("affiliates")
    .select("role")
    .eq("id", user.id)
    .single();

  return profile?.role === "admin" ? user : null;
}

function getAdminClient() {
  return createAdminClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}

function generatePassword(length = 10) {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!@#";
  let pass = "";
  for (let i = 0; i < length; i++) {
    pass += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return pass;
}

function parseCommissionRate(val: unknown, fallback = 10): number {
  if (val === undefined || val === null || String(val).trim() === "") {
    return fallback;
  }
  const num = Number(val);
  return Number.isFinite(num) ? num : fallback;
}

// 1. إضافة مسوّق جديد
export async function POST(req: NextRequest) {
  if (!(await verifyAdmin())) {
    return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
  }

  const {
    name,
    email,
    discount_code,
    commission_rate,
    password,
    affiliate_link,
    shipping_info,
    payment_info,
  } = await req.json();
  const cleanEmail = String(email || "").trim().toLowerCase();
  const cleanCode = String(discount_code || "").trim().toUpperCase();
  const finalPassword = String(password || "").trim() || generatePassword();
  const safeRate = parseCommissionRate(commission_rate, 10);

  if (!name || !cleanEmail || !cleanCode) {
    return NextResponse.json(
      { error: "الاسم والإيميل والكود مطلوبين" },
      { status: 400 }
    );
  }

  const supabaseAdmin = getAdminClient();

  const { data: authData, error: authErr } =
    await supabaseAdmin.auth.admin.createUser({
      email: cleanEmail,
      password: finalPassword,
      email_confirm: true,
    });

  if (authErr || !authData.user) {
    return NextResponse.json(
      { error: authErr?.message || "فشل إنشاء الحساب" },
      { status: 400 }
    );
  }

  const { error: dbErr } = await supabaseAdmin.from("affiliates").insert({
    id: authData.user.id,
    name: name.trim(),
    email: cleanEmail,
    role: "affiliate",
    discount_code: cleanCode,
    commission_rate: safeRate,
    affiliate_link: affiliate_link?.trim() || null,
    plain_password: finalPassword,
    shipping_info: shipping_info ?? null,
    payment_info: payment_info ?? null,
  });

  if (dbErr) {
    await supabaseAdmin.auth.admin.deleteUser(authData.user.id);
    return NextResponse.json({ error: dbErr.message }, { status: 400 });
  }

  return NextResponse.json({
    success: true,
    credentials: {
      email: cleanEmail,
      password: finalPassword,
      discount_code: cleanCode,
    },
  });
}

// 2. تعديل بيانات المسوّق
export async function PATCH(req: NextRequest) {
  if (!(await verifyAdmin())) {
    return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
  }

  const {
    id,
    name,
    email,
    discount_code,
    commission_rate,
    password,
    affiliate_link,
    shipping_info,
    payment_info,
  } = await req.json();

  if (!id) {
    return NextResponse.json({ error: "معرّف المسوّق مطلوب" }, { status: 400 });
  }

  const supabaseAdmin = getAdminClient();
  const cleanEmail = email ? String(email).trim().toLowerCase() : undefined;
  const cleanPassword = password ? String(password).trim() : undefined;

  if (cleanEmail || cleanPassword) {
    const authUpdates: {
      email?: string;
      password?: string;
      email_confirm?: boolean;
    } = {};
    if (cleanEmail) {
      authUpdates.email = cleanEmail;
      authUpdates.email_confirm = true;
    }
    if (cleanPassword) {
      authUpdates.password = cleanPassword;
    }
    const { error: authErr } = await supabaseAdmin.auth.admin.updateUserById(
      id,
      authUpdates
    );
    if (authErr) {
      return NextResponse.json({ error: authErr.message }, { status: 400 });
    }
  }

  const dbUpdates: Record<string, any> = {};
  if (name !== undefined) dbUpdates.name = String(name).trim();
  if (discount_code !== undefined)
    dbUpdates.discount_code = String(discount_code).trim().toUpperCase();
  if (commission_rate !== undefined)
    dbUpdates.commission_rate = parseCommissionRate(commission_rate, 0);
  if (affiliate_link !== undefined)
    dbUpdates.affiliate_link = String(affiliate_link || "").trim() || null;
  if (shipping_info !== undefined) dbUpdates.shipping_info = shipping_info;
  if (payment_info !== undefined) dbUpdates.payment_info = payment_info;
  if (cleanEmail) dbUpdates.email = cleanEmail;
  if (cleanPassword) dbUpdates.plain_password = cleanPassword;

  if (Object.keys(dbUpdates).length === 0) {
    return NextResponse.json(
      { error: "لا توجد بيانات للتحديث" },
      { status: 400 }
    );
  }

  const { error } = await supabaseAdmin
    .from("affiliates")
    .update(dbUpdates)
    .eq("id", id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
  return NextResponse.json({ success: true });
}

// 3. حذف مسوّق نهائياً
export async function DELETE(req: NextRequest) {
  if (!(await verifyAdmin())) {
    return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
  }

  const { id } = await req.json();
  if (!id) {
    return NextResponse.json({ error: "معرّف المسوّق مطلوب" }, { status: 400 });
  }

  const supabaseAdmin = getAdminClient();
  const { error } = await supabaseAdmin.auth.admin.deleteUser(id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
  return NextResponse.json({ success: true });
}