import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

function sanitizeSlug(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 40) || "store"
  );
}

function getAdminClient() {
  return createAdminClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } }
  );
}

export async function POST(req: NextRequest) {
  try {
    const supabaseAdmin = getAdminClient();

    // ندعم الجلسة من الكوكيز أو من Authorization: Bearer (بعد signUp مباشرة).
    const bearer = (req.headers.get("authorization") || "")
      .replace(/^Bearer\s+/i, "")
      .trim();

    let user = null;

    if (bearer) {
      const { data } = await supabaseAdmin.auth.getUser(bearer);
      user = data.user;
    }

    if (!user) {
      const supabaseServer = await createClient();
      const { data } = await supabaseServer.auth.getUser();
      user = data.user;
    }

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const storedName =
      user.user_metadata?.full_name || user.user_metadata?.name || "";
    const storedStore =
      user.user_metadata?.store_name || user.user_metadata?.store || "";

    const displayName =
      String(body.name || storedName || "").trim() ||
      String(user.email || "").split("@")[0] ||
      "Merchant";
    const storeName =
      String(body.storeName || storedStore || "").trim() || displayName;

    // إذا كان للمستخدم ملف موجود بالفعل، نعيد متجره بدون إنشاء نسخة جديدة.
    const { data: existingProfile } = await supabaseAdmin
      .from("affiliates")
      .select("id, role, shop_id")
      .eq("id", user.id)
      .maybeSingle();

    if (existingProfile?.shop_id) {
      return NextResponse.json({
        success: true,
        alreadyProvisioned: true,
        shopId: existingProfile.shop_id,
        role: existingProfile.role,
      });
    }

    if (existingProfile && existingProfile.role !== "admin") {
      return NextResponse.json(
        {
          error:
            "هذا الحساب مسوّق وليس تاجراً. تواصل مع التاجر الذي أضافك لإكمال الربط.",
        },
        { status: 403 }
      );
    }

    // متجر موجود بالفعل لنفس المالك (مثلاً أنشأه OAuth).
    const { data: ownedShop } = await supabaseAdmin
      .from("shops")
      .select("id")
      .eq("owner_id", user.id)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();

    let shopId = ownedShop?.id as string | undefined;

    if (!shopId) {
      const baseSlug = sanitizeSlug(storeName);
      let domain = `${baseSlug}.myshopify.com`;
      let created = false;
      let lastError: string | null = null;

      for (let attempt = 0; attempt < 6 && !created; attempt += 1) {
        const { data: conflict } = await supabaseAdmin
          .from("shops")
          .select("id")
          .ilike("shop_domain", domain)
          .maybeSingle();

        if (!conflict) {
          const { data: inserted, error } = await supabaseAdmin
            .from("shops")
            .insert({
              owner_id: user.id,
              shop_domain: domain,
              shop_name: storeName,
              default_commission_rate: 10,
              is_active: true,
            })
            .select("id")
            .single();

          if (!error && inserted) {
            shopId = inserted.id as string;
            created = true;
          } else {
            lastError = error?.message || null;
            if (error?.code !== "23505") break;
          }
        }

        if (!created) {
          const suffix = crypto.randomBytes(3).toString("hex");
          domain = `${baseSlug}-${suffix}.myshopify.com`;
        }
      }

      if (!created || !shopId) {
        return NextResponse.json(
          { error: lastError || "تعذر إنشاء مساحة بيانات المتجر" },
          { status: 500 }
        );
      }
    }

    const profilePayload = {
      shop_id: shopId,
      name: displayName,
      email: String(user.email || "").toLowerCase(),
      role: "admin",
    };

    if (existingProfile) {
      const { error } = await supabaseAdmin
        .from("affiliates")
        .update(profilePayload)
        .eq("id", user.id);
      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
    } else {
      const { error } = await supabaseAdmin.from("affiliates").insert({
        id: user.id,
        ...profilePayload,
        commission_rate: 10,
      });
      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
    }

    return NextResponse.json({
      success: true,
      shopId,
      role: "admin",
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "تعذر تجهيز حساب المتجر";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
