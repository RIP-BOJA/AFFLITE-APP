import { NextResponse } from "next/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

function generatePassword(length = 10) {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!@#";
  let pass = "";
  for (let i = 0; i < length; i++) {
    pass += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return pass;
}

export async function POST() {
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

  const supabaseAdmin = createAdminClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );

  const { data: missingAffs, error } = await supabaseAdmin
    .from("affiliates")
    .select("id, email, discount_code, plain_password")
    .eq("role", "affiliate")
    .or("plain_password.is.null,plain_password.eq.");

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  let updatedCount = 0;
  for (const aff of missingAffs || []) {
    const newPass = generatePassword(10);

    const { error: authErr } = await supabaseAdmin.auth.admin.updateUserById(
      aff.id,
      { password: newPass }
    );

    if (!authErr) {
      const { error: dbErr } = await supabaseAdmin
        .from("affiliates")
        .update({ plain_password: newPass })
        .eq("id", aff.id);

      if (!dbErr) updatedCount++;
    }
  }

  return NextResponse.json({ success: true, updatedCount });
}