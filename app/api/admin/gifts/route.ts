import { NextRequest, NextResponse } from "next/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

async function verifyAdmin() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: profile } = await supabase
    .from("affiliates")
    .select("role")
    .eq("id", user.id)
    .single();

  return profile?.role === "admin" ? user : null;
}

function getAdminClient() {
  return createAdminClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}

export async function GET() {
  if (!(await verifyAdmin())) {
    return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
  }

  const supabaseAdmin = getAdminClient();
  const { data, error } = await supabaseAdmin
    .from("affiliate_gifts")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ gifts: data || [] });
}

export async function POST(req: NextRequest) {
  if (!(await verifyAdmin())) {
    return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
  }

  const { affiliate_id, description, quantity, unit_cost } = await req.json();
  if (!affiliate_id || !description) {
    return NextResponse.json({ error: "البيانات ناقصة" }, { status: 400 });
  }

  const qty = Math.max(1, Number(quantity) || 1);
  const unitPrice = Math.max(0, Number(unit_cost) || 0);
  const totalCost = qty * unitPrice;

  const supabaseAdmin = getAdminClient();
  const { data, error } = await supabaseAdmin
    .from("affiliate_gifts")
    .insert({
      affiliate_id,
      description: String(description).trim(),
      quantity: qty,
      cost: totalCost,
    })
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ gift: data });
}

export async function DELETE(req: NextRequest) {
  if (!(await verifyAdmin())) {
    return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
  }

  const { id } = await req.json();
  const supabaseAdmin = getAdminClient();
  const { error } = await supabaseAdmin
    .from("affiliate_gifts")
    .delete()
    .eq("id", id);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ success: true });
}