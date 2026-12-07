-- =========================================================
-- Shopify Affiliate Dashboard — Multi-tenant schema
-- =========================================================
-- This script is idempotent: it can be run on a fresh project or
-- on an existing database created by the old schema.
--
-- Run it in Supabase SQL Editor (or with `supabase db push`).
-- =========================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------
-- 1) المتاجر / المستأجرين (Tenants)
-- ---------------------------------------------------------
create table if not exists public.shops (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  shop_domain text not null,
  shop_name text,
  -- رابط واجهة المتجر الذي تُبنى عليه روابط التسويق (اختياري)
  store_url text,
  access_token text,
  webhook_secret text,
  -- مفاتيح تطبيق Shopify الخاص بكل متجر (اختياري للربط اليدوي)
  shopify_api_key text,
  shopify_api_secret text,
  -- معرف فريد لرابط الويب هوك الخاص بكل متجر (لا يمكن تخمينه)
  webhook_token text not null default encode(gen_random_bytes(18), 'hex'),
  -- حالة الربط: pending / connected / error
  integration_status text not null default 'pending',
  last_connection_at timestamptz,
  last_connection_error text,
  last_sync_at timestamptz,
  last_webhook_at timestamptz,
  -- مفتاح بوسطة الافتراضي (للتوافق مع النسخة القديمة)
  bosta_api_key text,
  -- حساب بوسطة للمنتجات القديمة فقط
  bosta_api_key_legacy text,
  -- حساب بوسطة للمنتجات الجديدة/المختلطة
  bosta_api_key_current text,
  -- كلمات مفتاحية لعناوين المنتجات القديمة (لتوجيه شحنات بوسطة)
  legacy_product_keywords text[] not null default '{}'::text[],
  default_commission_rate numeric(5,2) not null default 10.00,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.shops add column if not exists owner_id uuid references auth.users(id) on delete cascade;
alter table public.shops add column if not exists shop_domain text;
alter table public.shops add column if not exists shop_name text;
alter table public.shops add column if not exists store_url text;
alter table public.shops add column if not exists access_token text;
alter table public.shops add column if not exists webhook_secret text;
alter table public.shops add column if not exists shopify_api_key text;
alter table public.shops add column if not exists shopify_api_secret text;
alter table public.shops add column if not exists webhook_token text;
alter table public.shops add column if not exists integration_status text not null default 'pending';
alter table public.shops add column if not exists last_connection_at timestamptz;
alter table public.shops add column if not exists last_connection_error text;
alter table public.shops add column if not exists last_sync_at timestamptz;
alter table public.shops add column if not exists last_webhook_at timestamptz;
alter table public.shops add column if not exists bosta_api_key text;
alter table public.shops add column if not exists bosta_api_key_legacy text;
alter table public.shops add column if not exists bosta_api_key_current text;
alter table public.shops add column if not exists legacy_product_keywords text[] not null default '{}'::text[];
alter table public.shops add column if not exists default_commission_rate numeric(5,2) not null default 10.00;
alter table public.shops add column if not exists is_active boolean not null default true;
alter table public.shops add column if not exists created_at timestamptz not null default now();
alter table public.shops add column if not exists updated_at timestamptz not null default now();

-- تعبئة توكن الويب هوك للمتاجر القديمة التي لا تملك توكن.
update public.shops
set webhook_token = encode(gen_random_bytes(18), 'hex')
where webhook_token is null or length(trim(webhook_token)) = 0;

alter table public.shops alter column webhook_token
  set default encode(gen_random_bytes(18), 'hex');
alter table public.shops alter column webhook_token set not null;

alter table public.shops drop constraint if exists shops_integration_status_check;
alter table public.shops
  add constraint shops_integration_status_check
  check (integration_status in ('pending', 'connected', 'error'));

create unique index if not exists shops_shop_domain_uidx
  on public.shops (lower(shop_domain));
create unique index if not exists shops_webhook_token_uidx
  on public.shops (webhook_token);
create index if not exists shops_owner_idx on public.shops (owner_id);

-- ---------------------------------------------------------
-- 2) المسوّقون والأدمن (Affiliates + Admins)
--    كل سجل مرتبط بمتجر واحد فقط عبر shop_id.
-- ---------------------------------------------------------
create table if not exists public.affiliates (
  id uuid primary key references auth.users(id) on delete cascade,
  shop_id uuid references public.shops(id) on delete cascade,
  name text not null,
  email text not null unique,
  role text not null default 'affiliate' check (role in ('affiliate', 'admin')),
  discount_code text,
  commission_rate numeric(5,2) not null default 10.00,
  affiliate_link text,
  plain_password text,
  admin_password text,
  shipping_info jsonb,
  payment_info jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.affiliates add column if not exists shop_id uuid references public.shops(id) on delete cascade;
alter table public.affiliates add column if not exists affiliate_link text;
alter table public.affiliates add column if not exists plain_password text;
alter table public.affiliates add column if not exists admin_password text;
alter table public.affiliates add column if not exists shipping_info jsonb;
alter table public.affiliates add column if not exists payment_info jsonb;
alter table public.affiliates add column if not exists updated_at timestamptz not null default now();

-- الكود فريد داخل المتجر فقط، وليس على مستوى التطبيق كله.
alter table public.affiliates drop constraint if exists affiliates_discount_code_key;
create unique index if not exists affiliates_shop_discount_code_uidx
  on public.affiliates (shop_id, upper(discount_code))
  where discount_code is not null;
create index if not exists affiliates_shop_role_idx
  on public.affiliates (shop_id, role);
create index if not exists affiliates_owner_lookup_idx
  on public.affiliates (id, shop_id);

-- ---------------------------------------------------------
-- 3) الطلبات والعمولات (Affiliate orders)
-- ---------------------------------------------------------
create table if not exists public.affiliate_orders (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid references public.shops(id) on delete cascade,
  shopify_order_id text not null,
  order_number text not null,
  affiliate_id uuid not null references public.affiliates(id) on delete cascade,
  items jsonb not null default '[]'::jsonb,
  total_price numeric(12,2) not null default 0,
  commission_amount numeric(12,2) not null default 0,
  status text not null default 'unfulfilled',
  payout_status text not null default 'unpaid' check (payout_status in ('unpaid', 'paid')),
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.affiliate_orders add column if not exists shop_id uuid references public.shops(id) on delete cascade;
alter table public.affiliate_orders add column if not exists payout_status text not null default 'unpaid';
alter table public.affiliate_orders add column if not exists paid_at timestamptz;
alter table public.affiliate_orders add column if not exists updated_at timestamptz not null default now();

-- حالة الطلب تشمل الآن unfulfilled (بانتظار الشحن) بجانب باقي الحالات.
alter table public.affiliate_orders drop constraint if exists affiliate_orders_status_check;
alter table public.affiliate_orders
  add constraint affiliate_orders_status_check
  check (status in ('unfulfilled', 'pending', 'paid', 'cancelled', 'refunded'));

-- منع تكرار الطلب داخل نفس المتجر فقط (بدلاً من قيد عالمي).
alter table public.affiliate_orders drop constraint if exists affiliate_orders_shopify_order_id_key;
create unique index if not exists affiliate_orders_shop_order_uidx
  on public.affiliate_orders (shop_id, shopify_order_id);
create index if not exists affiliate_orders_shop_number_idx
  on public.affiliate_orders (shop_id, order_number);
create index if not exists idx_affiliate_orders_affiliate_date
  on public.affiliate_orders (affiliate_id, created_at desc);
create index if not exists affiliate_orders_shop_payout_idx
  on public.affiliate_orders (shop_id, payout_status, status, created_at);

-- ---------------------------------------------------------
-- 4) البونص (Bonuses)
-- ---------------------------------------------------------
create table if not exists public.affiliate_bonuses (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  affiliate_id uuid not null references public.affiliates(id) on delete cascade,
  amount numeric(12,2) not null default 0,
  reason text,
  status text not null default 'unpaid' check (status in ('unpaid', 'paid')),
  paid_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists affiliate_bonuses_shop_aff_idx
  on public.affiliate_bonuses (shop_id, affiliate_id, created_at desc);

-- ---------------------------------------------------------
-- 5) الهدايا (Gifts) — مع منع إعادة تصدير نفس الهدية
-- ---------------------------------------------------------
create table if not exists public.affiliate_gifts (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  affiliate_id uuid not null references public.affiliates(id) on delete cascade,
  description text not null,
  quantity integer not null default 1,
  cost numeric(12,2) not null default 0,
  status text not null default 'pending'
    check (status in ('pending', 'exported', 'shipped', 'cancelled')),
  bosta_account text,
  tracking_number text,
  exported_at timestamptz,
  shipped_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.affiliate_gifts add column if not exists status text not null default 'pending';
alter table public.affiliate_gifts add column if not exists bosta_account text;
alter table public.affiliate_gifts add column if not exists tracking_number text;
alter table public.affiliate_gifts add column if not exists exported_at timestamptz;
alter table public.affiliate_gifts add column if not exists shipped_at timestamptz;
alter table public.affiliate_gifts add column if not exists updated_at timestamptz not null default now();

alter table public.affiliate_gifts drop constraint if exists affiliate_gifts_status_check;
alter table public.affiliate_gifts
  add constraint affiliate_gifts_status_check
  check (status in ('pending', 'exported', 'shipped', 'cancelled'));

create index if not exists affiliate_gifts_shop_aff_idx
  on public.affiliate_gifts (shop_id, affiliate_id, created_at desc);
create index if not exists affiliate_gifts_shop_status_idx
  on public.affiliate_gifts (shop_id, status);

-- ---------------------------------------------------------
-- 6) دفتر مكافآت الاستخدام (Usage reward ledger)
--    صف واحد لكل متجر/مسوّق/شهر = صرف مرة واحدة فقط.
-- ---------------------------------------------------------
create table if not exists public.affiliate_usage_payouts (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  affiliate_id uuid not null references public.affiliates(id) on delete cascade,
  year integer not null,
  month integer not null,
  amount numeric(12,2) not null default 0,
  paid_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create unique index if not exists affiliate_usage_payouts_shop_month_uidx
  on public.affiliate_usage_payouts (shop_id, affiliate_id, year, month);
create index if not exists affiliate_usage_payouts_shop_idx
  on public.affiliate_usage_payouts (shop_id, affiliate_id, paid_at desc);

-- ---------------------------------------------------------
-- 7) الإعلانات (Announcements)
-- ---------------------------------------------------------
create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  title text not null,
  message text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists announcements_shop_active_idx
  on public.announcements (shop_id, is_active, updated_at desc);

-- ---------------------------------------------------------
-- 7.2) سجل Webhooks لكل متجر (Shopify webhook events)
--      يساعد كل عميل على متابعة حالة الربط بنفسه.
-- ---------------------------------------------------------
create table if not exists public.shopify_webhook_events (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  topic text,
  webhook_id text,
  status text not null default 'received'
    check (status in ('received', 'processed', 'ignored', 'failed', 'invalid_hmac', 'unauthorized')),
  http_status integer,
  message text,
  payload_summary jsonb,
  created_at timestamptz not null default now()
);

create index if not exists shopify_webhook_events_shop_created_idx
  on public.shopify_webhook_events (shop_id, created_at desc);
create index if not exists shopify_webhook_events_shop_status_idx
  on public.shopify_webhook_events (shop_id, status);

-- ---------------------------------------------------------
-- 7.1) ترحيل آمن للجداول القديمة (Idempotent backfill)
--      يضمن وجود shop_id في كل الجداول حتى لو كانت الجداول
--      أُنشئت بالنسخة القديمة قبل تفعيل تعدد المتاجر.
-- ---------------------------------------------------------
alter table public.affiliate_bonuses
  add column if not exists shop_id uuid references public.shops(id) on delete cascade;
alter table public.affiliate_gifts
  add column if not exists shop_id uuid references public.shops(id) on delete cascade;
alter table public.announcements
  add column if not exists shop_id uuid references public.shops(id) on delete cascade;
alter table public.affiliate_usage_payouts
  add column if not exists shop_id uuid references public.shops(id) on delete cascade;

-- ربط الأدمن القديم بأول متجر يملكه (إن وجد).
update public.affiliates a
set shop_id = s.id
from public.shops s
where a.shop_id is null
  and s.owner_id = a.id;

-- تعبئة shop_id للبيانات القديمة من خلال المسوّق.
update public.affiliate_orders o
set shop_id = a.shop_id
from public.affiliates a
where o.shop_id is null
  and o.affiliate_id = a.id
  and a.shop_id is not null;

update public.affiliate_bonuses b
set shop_id = a.shop_id
from public.affiliates a
where b.shop_id is null
  and b.affiliate_id = a.id
  and a.shop_id is not null;

update public.affiliate_gifts g
set shop_id = a.shop_id
from public.affiliates a
where g.shop_id is null
  and g.affiliate_id = a.id
  and a.shop_id is not null;

update public.affiliate_usage_payouts u
set shop_id = a.shop_id
from public.affiliates a
where u.shop_id is null
  and u.affiliate_id = a.id
  and a.shop_id is not null;

-- لو فيه متجر واحد فقط، نربط أي بيانات قديمة متبقية به تلقائياً.
update public.affiliate_orders o
set shop_id = (select id from public.shops order by created_at limit 1)
where o.shop_id is null
  and (select count(*) from public.shops) = 1;

update public.affiliate_bonuses b
set shop_id = (select id from public.shops order by created_at limit 1)
where b.shop_id is null
  and (select count(*) from public.shops) = 1;

update public.affiliate_gifts g
set shop_id = (select id from public.shops order by created_at limit 1)
where g.shop_id is null
  and (select count(*) from public.shops) = 1;

update public.announcements n
set shop_id = (select id from public.shops order by created_at limit 1)
where n.shop_id is null
  and (select count(*) from public.shops) = 1;

-- ---------------------------------------------------------
-- 8) دوال مساعدة للصلاحيات (RLS helpers)
-- ---------------------------------------------------------
create or replace function public.current_shop_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select shop_id from public.affiliates where id = auth.uid() limit 1;
$$;

create or replace function public.is_shop_admin(target_shop_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.affiliates a
    where a.id = auth.uid()
      and a.role = 'admin'
      and (
        a.shop_id = target_shop_id
        or (a.shop_id is null and exists (
          select 1 from public.shops s
          where s.id = target_shop_id and s.owner_id = auth.uid()
        ))
      )
  );
$$;

-- للتوافق مع الدوال القديمة
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.affiliates
    where id = auth.uid() and role = 'admin'
  );
$$;

-- ---------------------------------------------------------
-- 9) تفعيل RLS + السياسات
-- ---------------------------------------------------------
alter table public.shops enable row level security;
alter table public.affiliates enable row level security;
alter table public.affiliate_orders enable row level security;
alter table public.affiliate_bonuses enable row level security;
alter table public.affiliate_gifts enable row level security;
alter table public.affiliate_usage_payouts enable row level security;
alter table public.announcements enable row level security;
alter table public.shopify_webhook_events enable row level security;

-- shops
drop policy if exists "shops_select_own" on public.shops;
create policy "shops_select_own" on public.shops
  for select using (owner_id = auth.uid() or id = public.current_shop_id());

drop policy if exists "shops_insert_own" on public.shops;
create policy "shops_insert_own" on public.shops
  for insert with check (owner_id = auth.uid());

drop policy if exists "shops_update_own" on public.shops;
create policy "shops_update_own" on public.shops
  for update using (owner_id = auth.uid()) with check (owner_id = auth.uid());

drop policy if exists "shops_delete_own" on public.shops;
create policy "shops_delete_own" on public.shops
  for delete using (owner_id = auth.uid());

-- منع قراءة أسرار المتجر (Access Token / Webhook Secret / API Keys)
-- من المتصفح مباشرة. الواجهة تقرأ فقط الأعمدة العامة،
-- وكل عمليات الحفظ تتم عبر مسارات الخادم باستخدام service role.
revoke all on public.shops from anon, authenticated;
grant select (
  id,
  shop_domain,
  shop_name,
  store_url,
  default_commission_rate,
  is_active,
  integration_status,
  last_connection_at,
  last_sync_at,
  last_webhook_at,
  created_at,
  updated_at
) on public.shops to authenticated;

-- affiliates
drop policy if exists "Affiliates read own profile" on public.affiliates;
drop policy if exists "affiliates_select" on public.affiliates;
create policy "affiliates_select" on public.affiliates
  for select using (
    auth.uid() = id
    or public.is_shop_admin(shop_id)
  );

drop policy if exists "affiliates_insert_self" on public.affiliates;
create policy "affiliates_insert_self" on public.affiliates
  for insert with check (
    auth.uid() = id
    or public.is_shop_admin(shop_id)
  );

drop policy if exists "affiliates_update" on public.affiliates;
create policy "affiliates_update" on public.affiliates
  for update using (
    auth.uid() = id
    or public.is_shop_admin(shop_id)
  ) with check (
    auth.uid() = id
    or public.is_shop_admin(shop_id)
  );

drop policy if exists "affiliates_delete_admin" on public.affiliates;
create policy "affiliates_delete_admin" on public.affiliates
  for delete using (public.is_shop_admin(shop_id));

-- orders
drop policy if exists "Read own orders or admin reads all" on public.affiliate_orders;
drop policy if exists "Admins update payout status" on public.affiliate_orders;
drop policy if exists "orders_select" on public.affiliate_orders;
create policy "orders_select" on public.affiliate_orders
  for select using (
    auth.uid() = affiliate_id
    or public.is_shop_admin(shop_id)
  );

drop policy if exists "orders_update_admin" on public.affiliate_orders;
create policy "orders_update_admin" on public.affiliate_orders
  for update using (public.is_shop_admin(shop_id))
  with check (public.is_shop_admin(shop_id));

drop policy if exists "orders_insert_admin" on public.affiliate_orders;
create policy "orders_insert_admin" on public.affiliate_orders
  for insert with check (public.is_shop_admin(shop_id));

drop policy if exists "orders_delete_admin" on public.affiliate_orders;
create policy "orders_delete_admin" on public.affiliate_orders
  for delete using (public.is_shop_admin(shop_id));

-- bonuses
drop policy if exists "bonuses_select" on public.affiliate_bonuses;
create policy "bonuses_select" on public.affiliate_bonuses
  for select using (
    auth.uid() = affiliate_id
    or public.is_shop_admin(shop_id)
  );

drop policy if exists "bonuses_write_admin" on public.affiliate_bonuses;
create policy "bonuses_write_admin" on public.affiliate_bonuses
  for all using (public.is_shop_admin(shop_id))
  with check (public.is_shop_admin(shop_id));

-- gifts
drop policy if exists "gifts_select" on public.affiliate_gifts;
create policy "gifts_select" on public.affiliate_gifts
  for select using (
    auth.uid() = affiliate_id
    or public.is_shop_admin(shop_id)
  );

drop policy if exists "gifts_write_admin" on public.affiliate_gifts;
create policy "gifts_write_admin" on public.affiliate_gifts
  for all using (public.is_shop_admin(shop_id))
  with check (public.is_shop_admin(shop_id));

-- usage payouts
drop policy if exists "usage_payouts_select" on public.affiliate_usage_payouts;
create policy "usage_payouts_select" on public.affiliate_usage_payouts
  for select using (
    auth.uid() = affiliate_id
    or public.is_shop_admin(shop_id)
  );

drop policy if exists "usage_payouts_write_admin" on public.affiliate_usage_payouts;
create policy "usage_payouts_write_admin" on public.affiliate_usage_payouts
  for all using (public.is_shop_admin(shop_id))
  with check (public.is_shop_admin(shop_id));

-- announcements
drop policy if exists "announcements_select" on public.announcements;
create policy "announcements_select" on public.announcements
  for select using (
    is_active = true
    and shop_id = public.current_shop_id()
  );

drop policy if exists "announcements_admin_all" on public.announcements;
create policy "announcements_admin_all" on public.announcements
  for all using (public.is_shop_admin(shop_id))
  with check (public.is_shop_admin(shop_id));

-- webhook events: قراءة فقط لأدمن المتجر. الإدخال يتم عبر service role.
drop policy if exists "webhook_events_select_admin" on public.shopify_webhook_events;
create policy "webhook_events_select_admin" on public.shopify_webhook_events
  for select using (public.is_shop_admin(shop_id));

-- ---------------------------------------------------------
-- 10) فهارس مساعدة إضافية
-- ---------------------------------------------------------
create index if not exists idx_affiliates_discount_code
  on public.affiliates (discount_code);
create index if not exists affiliate_orders_created_idx
  on public.affiliate_orders (created_at desc);

-- إعادة تحميل كاش مخطط PostgREST بعد إضافة الجداول/الأعمدة الجديدة.
notify pgrst, 'reload schema';
