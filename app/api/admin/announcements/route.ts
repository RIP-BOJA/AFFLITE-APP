import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAuthenticatedAdminShop, getAdminSupabase } from "@/lib/adminShop";

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabaseAdmin = getAdminSupabase();

  // تحديد متجر المستخدم سواء كان أدمن أو مسوّق
  const { data: profile } = await supabaseAdmin
    .from("affiliates")
    .select("shop_id")
    .eq("id", user.id)
    .maybeSingle();

  let shopId = profile?.shop_id ?? null;
  if (!shopId) {
    const { data: shop } = await supabaseAdmin
      .from("shops")
      .select("id")
      .eq("owner_id", user.id)
      .limit(1)
      .maybeSingle();
    shopId = shop?.id ?? null;
  }

  if (!shopId) {
    return NextResponse.json({ announcements: [] });
  }

  const { data, error } = await supabaseAdmin
    .from("announcements")
    .select("*")
    .eq("shop_id", shopId)
    .eq("is_active", true)
    .order("updated_at", { ascending: false })
    .limit(5);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ announcements: data || [] });
}

export async function POST(req: Request) {
  try {
    const ctx = await getAuthenticatedAdminShop();
    if (!ctx || !ctx.shopId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    const { title, message } = await req.json();
    if (!title || !message) {
      return NextResponse.json({ error: "العنوان والرسالة مطلوبان" }, { status: 400 });
    }

    const { count } = await ctx.supabaseAdmin
      .from("announcements")
      .select("*", { count: "exact", head: true })
      .eq("shop_id", ctx.shopId)
      .eq("is_active", true);

    if ((count || 0) >= 5) {
      return NextResponse.json(
        { error: "الحد الأقصى 5 إعلانات مثبتة. احذف إعلاناً أولاً." },
        { status: 400 }
      );
    }

    const { data, error } = await ctx.supabaseAdmin
      .from("announcements")
      .insert({
        shop_id: ctx.shopId,
        title: title.trim(),
        message: message.trim(),
        is_active: true,
      })
      .select()
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ announcement: data });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const ctx = await getAuthenticatedAdminShop();
    if (!ctx || !ctx.shopId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
    }

    const { id } = await req.json();
    const { error } = await ctx.supabaseAdmin
      .from("announcements")
      .delete()
      .eq("id", id)
      .eq("shop_id", ctx.shopId);

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}