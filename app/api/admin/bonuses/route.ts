import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

function getAdminClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}

// جلب كل البونصات
export async function GET() {
  const supabase = getAdminClient();
  const { data, error } = await supabase
    .from("affiliate_bonuses")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ bonuses: data || [] });
}

// إضافة بونص جديد لمسوّق
export async function POST(req: NextRequest) {
  const { affiliate_id, amount, reason } = await req.json();

  if (!affiliate_id || !amount || Number(amount) <= 0) {
    return NextResponse.json(
      { error: "بيانات البونص غير مكتملة" },
      { status: 400 }
    );
  }

  const supabase = getAdminClient();
  const { data, error } = await supabase
    .from("affiliate_bonuses")
    .insert({
      affiliate_id,
      amount: Number(amount),
      reason: reason?.trim() || "بونص تحفيزي",
      status: "unpaid",
    })
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ bonus: data });
}

// تأكيد دفع البونص
export async function PATCH(req: NextRequest) {
  const { id } = await req.json();
  if (!id) {
    return NextResponse.json({ error: "Missing bonus id" }, { status: 400 });
  }

  const supabase = getAdminClient();
  const { error } = await supabase
    .from("affiliate_bonuses")
    .update({ status: "paid", paid_at: new Date().toISOString() })
    .eq("id", id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ success: true });
}

// حذف بونص
export async function DELETE(req: NextRequest) {
  const { id } = await req.json();
  if (!id) {
    return NextResponse.json({ error: "Missing bonus id" }, { status: 400 });
  }

  const supabase = getAdminClient();
  const { error } = await supabase
    .from("affiliate_bonuses")
    .delete()
    .eq("id", id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ success: true });
}