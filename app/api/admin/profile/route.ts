import { NextRequest, NextResponse } from "next/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

function getAdminClient() {
  return createAdminClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}

export async function PATCH(req: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "غير مصرح" }, { status: 401 });
  }

  const { data: profile } = await supabase
    .from("affiliates")
    .select("role")
    .eq("id", user.id)
    .single();

  if (profile?.role !== "admin") {
    return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
  }

  const body = await req.json();
  const cleanEmail = body.email
    ? String(body.email).trim().toLowerCase()
    : undefined;
  const cleanPassword =
    body.password !== undefined ? String(body.password).trim() : undefined;

  if (!cleanEmail && !cleanPassword) {
    return NextResponse.json(
      { error: "أدخل بريداً إلكترونياً أو كلمة مرور جديدة" },
      { status: 400 }
    );
  }

  if (cleanPassword !== undefined && cleanPassword.length < 6) {
    return NextResponse.json(
      { error: "كلمة المرور يجب ألا تقل عن 6 أحرف" },
      { status: 400 }
    );
  }

  const supabaseAdmin = getAdminClient();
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
    user.id,
    authUpdates
  );

  if (authErr) {
    return NextResponse.json({ error: authErr.message }, { status: 400 });
  }

  const dbUpdates: Record<string, any> = {};
  if (cleanEmail) dbUpdates.email = cleanEmail;
  if (cleanPassword) dbUpdates.admin_password = cleanPassword;

  if (Object.keys(dbUpdates).length > 0) {
    const { error: dbErr } = await supabaseAdmin
      .from("affiliates")
      .update(dbUpdates)
      .eq("id", user.id);

    if (dbErr) {
      return NextResponse.json({ error: dbErr.message }, { status: 400 });
    }
  }

  return NextResponse.json({
    success: true,
    email: cleanEmail || user.email,
    password: cleanPassword,
  });
}