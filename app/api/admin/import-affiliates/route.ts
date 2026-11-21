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

  const { data: profile } = await supabase
    .from("affiliates")
    .select("role")
    .eq("id", user.id)
    .single();

  if (profile?.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { rows } = (await req.json()) as { rows: ImportRow[] };
  if (!Array.isArray(rows) || rows.length === 0) {
    return NextResponse.json({ error: "الملف فارغ" }, { status: 400 });
  }

  const supabaseAdmin = createAdminClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );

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
      name,
      email,
      role: "affiliate",
      discount_code: discountCode,
      commission_rate: rate,
    });

    if (dbErr) {
      errors.push(`${email}: ${dbErr.message}`);
      continue;
    }

    created++;
  }

  return NextResponse.json({ created, errors });
}