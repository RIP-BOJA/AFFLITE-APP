import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

// جلب الإعلانات النشطة (بحد أقصى 5)
export async function GET() {
  const { data, error } = await supabaseAdmin
    .from("announcements")
    .select("*")
    .eq("is_active", true)
    .order("updated_at", { ascending: false })
    .limit(5);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ announcements: data || [] });
}

// إضافة إعلان جديد (بحد أقصى 5 إعلانات)
export async function POST(req: Request) {
  try {
    const { title, message } = await req.json();

    if (!title || !message) {
      return NextResponse.json({ error: "العنوان والرسالة مطلوبان" }, { status: 400 });
    }

    const { count } = await supabaseAdmin
      .from("announcements")
      .select("*", { count: "exact", head: true })
      .eq("is_active", true);

    if ((count || 0) >= 5) {
      return NextResponse.json(
        { error: "الحد الأقصى 5 إعلانات مثبتة. احذف إعلاناً أولاً." },
        { status: 400 }
      );
    }

    const { data, error } = await supabaseAdmin
      .from("announcements")
      .insert({ title: title.trim(), message: message.trim(), is_active: true })
      .select()
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ announcement: data });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

// حذف إعلان محدد
export async function DELETE(req: Request) {
  try {
    const { id } = await req.json();
    const { error } = await supabaseAdmin
      .from("announcements")
      .delete()
      .eq("id", id);

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}