import { NextRequest, NextResponse } from "next/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

type ImportRow = {
  name: string;
  email: string;
  discount_code: string;
  commission_rate?: number;
  password?: string;
};

export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const supabaseAdmin = createAdminClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );

  const { data: profile } = await supabaseAdmin
    .from("affiliates")
    .select("role, shop_id")
    .eq("id", user.id)
    .single();

  if (profile?.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let shopId = profile.shop_id;
  if (!shopId) {
    const { data: shop } = await supabaseAdmin
      .from("shops")
      .select("id")
      .eq("owner_id", user.id)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    shopId = shop?.id ?? null;
  }

  if (!shopId) {
    return NextResponse.json(
      { error: "يجب ربط أو إعداد المتجر أولاً قبل استيراد المسوّقين" },
      { status: 400 }
    );
  }

  const { rows } = (await req.json()) as { rows: ImportRow[] };
  if (!Array.isArray(rows) || rows.length === 0) {
    return NextResponse.json({ error: "الملف فارغ" }, { status: 400 });
  }

  let created = 0;
  const errors: string[] = [];

  for (const row of rows) {
    const email = row.email?.trim().toLowerCase();
    const name = row.name?.trim();
    const discountCode = row.discount_code?.trim().toUpperCase();
    const rate = Number(row.commission_rate) || 10;
    const defaultPassword = row.password?.trim() || "12345678";

    if (!email || !name || !discountCode) {
      errors.push(`سطر ناقص بيانات: ${email || name || "غير معروف"}`);
      continue;
    }

    const { data: authData, error: authErr } =
      await supabaseAdmin.auth.admin.createUser({
        email,
        password: defaultPassword,
        email_confirm: true,
      });

    if (authErr || !authData.user) {
      errors.push(`${email}: ${authErr?.message || "فشل إنشاء الحساب"}`);
      continue;
    }

    const { error: dbErr } = await supabaseAdmin.from("affiliates").insert({
      id: authData.user.id,
      shop_id: shopId,
      name,
      email,
      role: "affiliate",
      discount_code: discountCode,
      commission_rate: rate,
      plain_password: defaultPassword,
    });

    if (dbErr) {
      await supabaseAdmin.auth.admin.deleteUser(authData.user.id);
      errors.push(`${email}: ${dbErr.message}`);
      continue;
    }

    created++;
  }

  return NextResponse.json({ created, errors });
}