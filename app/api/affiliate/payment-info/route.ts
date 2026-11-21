import { NextRequest, NextResponse } from "next/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "غير مصرح" }, { status: 401 });
  }

  const { payment_info } = await req.json();

  if (!payment_info) {
    return NextResponse.json(
      { error: "بيانات الدفع مطلوبة" },
      { status: 400 }
    );
  }

  const normalizedInfo = Array.isArray(payment_info)
    ? payment_info.slice(0, 3)
    : [payment_info];

  const supabaseAdmin = createAdminClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );

  const { error } = await supabaseAdmin
    .from("affiliates")
    .update({ payment_info: normalizedInfo })
    .eq("id", user.id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ success: true, payment_info: normalizedInfo });
}