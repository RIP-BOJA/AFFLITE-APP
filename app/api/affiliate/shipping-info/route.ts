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

  const { shipping_info } = await req.json();

  if (
    !shipping_info?.full_name?.trim() ||
    !shipping_info?.phone1?.trim() ||
    !shipping_info?.phone2?.trim() ||
    !shipping_info?.city?.trim() ||
    !shipping_info?.address?.trim()
  ) {
    return NextResponse.json(
      { error: "الاسم ورقمين الهاتف والمدينة والعنوان بالتفصيل مطلوبين" },
      { status: 400 }
    );
  }

  const supabaseAdmin = createAdminClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );

  const { error } = await supabaseAdmin
    .from("affiliates")
    .update({ shipping_info })
    .eq("id", user.id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ success: true, shipping_info });
}