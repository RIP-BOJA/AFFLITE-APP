-- =========================================================
-- Shopify Affiliate & Payouts Dashboard - Supabase Schema
-- =========================================================

-- 1. جدول المسوّقين والأدمن
create table if not exists public.affiliates (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null,
  email text not null unique,
  role text not null default 'affiliate' check (role in ('affiliate', 'admin')),
  discount_code text unique,
  commission_rate numeric(5,2) not null default 10.00,
  created_at timestamptz not null default now()
);

-- 2. جدول الأوردرات والعمولات
create table if not exists public.affiliate_orders (
  id uuid primary key default gen_random_uuid(),
  shopify_order_id text not null unique,
  order_number text not null,
  affiliate_id uuid not null references public.affiliates(id) on delete cascade,
  items jsonb not null default '[]'::jsonb,
  total_price numeric(12,2) not null default 0,
  commission_amount numeric(12,2) not null default 0,
  status text not null default 'pending' check (status in ('pending', 'paid', 'cancelled', 'refunded')),
  payout_status text not null default 'unpaid' check (payout_status in ('unpaid', 'paid')),
  paid_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_affiliate_orders_affiliate_date
  on public.affiliate_orders (affiliate_id, created_at desc);

create index if not exists idx_affiliates_discount_code
  on public.affiliates (discount_code);

-- 3. تفعيل الحماية (Row Level Security)
alter table public.affiliates enable row level security;
alter table public.affiliate_orders enable row level security;

-- دالة مساعدة للتحقق هل المستخدم أدمن
create or replace function public.is_admin()
returns boolean
language sql
security definer
as $$
  select exists (
    select 1 from public.affiliates
    where id = auth.uid() and role = 'admin'
  );
$$;

-- سياسات جدول المسوّقين
drop policy if exists "Affiliates read own profile" on public.affiliates;
create policy "Affiliates read own profile" on public.affiliates
  for select using (auth.uid() = id or public.is_admin());

-- سياسات جدول الأوردرات
drop policy if exists "Read own orders or admin reads all" on public.affiliate_orders;
create policy "Read own orders or admin reads all" on public.affiliate_orders
  for select using (auth.uid() = affiliate_id or public.is_admin());

drop policy if exists "Admins update payout status" on public.affiliate_orders;
create policy "Admins update payout status" on public.affiliate_orders
  for update using (public.is_admin());
