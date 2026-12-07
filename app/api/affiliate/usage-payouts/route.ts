import { NextResponse } from "next/server";
import { getAdminSupabase } from "@/lib/adminShop";
import { createClient } from "@/lib/supabase/server";

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "غير مصرح" }, { status: 401 });
  }

  const supabaseAdmin = getAdminSupabase();
  const { data, error } = await supabaseAdmin
    .from("affiliate_usage_payouts")
    .select("*")
    .eq("affiliate_id", user.id)
    .order("paid_at", { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ payouts: data || [] });
}
