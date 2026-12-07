import { createClient as createAdminClient } from "@supabase/supabase-js";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

export type ShopContext = {
  user: User;
  shopId: string | null;
  supabaseAdmin: SupabaseClient;
};

export function getAdminSupabase() {
  return createAdminClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } }
  );
}

/**
 * تحديد المتجر الخاص بأي مستخدم (أدمن أو مسوّق).
 * أولوية: shop_id الموجود على البروفايل، ثم ملكية متجر.
 */
export async function resolveShopIdForUser(
  supabaseAdmin: SupabaseClient,
  userId: string
): Promise<string | null> {
  const { data: profile } = await supabaseAdmin
    .from("affiliates")
    .select("shop_id")
    .eq("id", userId)
    .maybeSingle();

  if (profile?.shop_id) return profile.shop_id as string;

  const { data: shop } = await supabaseAdmin
    .from("shops")
    .select("id")
    .eq("owner_id", userId)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  return (shop?.id as string) ?? null;
}

/** جلب سياق المستخدم مع التحقق من صلاحية الأدمن فقط. */
export async function getAuthenticatedAdminShop(): Promise<ShopContext | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const supabaseAdmin = getAdminSupabase();

  const { data: profile } = await supabaseAdmin
    .from("affiliates")
    .select("role, shop_id")
    .eq("id", user.id)
    .maybeSingle();

  if (profile?.role !== "admin") return null;

  const shopId = await resolveShopIdForUser(supabaseAdmin, user.id);

  return { user, shopId, supabaseAdmin };
}

/** جلب سياق أي مستخدم مرتبط بمتجر (أدمن أو مسوّق). */
export async function getAuthenticatedShopUser(): Promise<ShopContext | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const supabaseAdmin = getAdminSupabase();
  const shopId = await resolveShopIdForUser(supabaseAdmin, user.id);

  return { user, shopId, supabaseAdmin };
}
