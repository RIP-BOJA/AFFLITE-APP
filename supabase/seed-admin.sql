-- =========================================================
-- Seed: Super Admin
-- شغّل هذا الملف بعد supabase/schema.sql
-- =========================================================
-- بيانات الدخول الافتراضية (يمكن تغييرها من لوحة التحكم لاحقاً):
--   Email:    admin@systemaffiliate.app
--   Password: SystemAdmin@2026!
-- =========================================================
-- هذا الملف Idempotent: يمكن تشغيله أكثر من مرة بأمان.
-- =========================================================

create extension if not exists pgcrypto;

do $$
declare
  admin_email text := 'admin@systemaffiliate.app';
  admin_password_value text := 'SystemAdmin@2026!';
  admin_name text := 'Super Admin';
  admin_id uuid;
  admin_shop_id uuid;
begin
  -- 1) البحث عن مستخدم المصادقة أو إنشاؤه.
  select u.id
    into admin_id
    from auth.users u
   where lower(u.email) = lower(admin_email)
   limit 1;

  if admin_id is null then
    admin_id := gen_random_uuid();

    insert into auth.users (
      instance_id,
      id,
      aud,
      role,
      email,
      encrypted_password,
      email_confirmed_at,
      raw_app_meta_data,
      raw_user_meta_data,
      created_at,
      updated_at,
      confirmation_token,
      recovery_token,
      email_change_token_new,
      email_change
    ) values (
      '00000000-0000-0000-0000-000000000000',
      admin_id,
      'authenticated',
      'authenticated',
      admin_email,
      crypt(admin_password_value, gen_salt('bf')),
      now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      jsonb_build_object('full_name', admin_name),
      now(),
      now(),
      '',
      '',
      '',
      ''
    );

  else
    update auth.users
       set encrypted_password = crypt(admin_password_value, gen_salt('bf')),
           email_confirmed_at = coalesce(email_confirmed_at, now()),
           updated_at = now()
     where id = admin_id;
  end if;

  -- ضمان وجود هوية الدخول بالإيميل حتى لو كان المستخدم موجوداً مسبقاً.
  insert into auth.identities (
    id,
    provider_id,
    user_id,
    identity_data,
    provider,
    last_sign_in_at,
    created_at,
    updated_at
  ) values (
    gen_random_uuid(),
    admin_id::text,
    admin_id,
    jsonb_build_object('sub', admin_id::text, 'email', admin_email),
    'email',
    now(),
    now(),
    now()
  )
  on conflict (provider_id, provider) do nothing;

  -- 2) متجر افتراضي للأدمن (Tenant) إن لم يكن لديه متجر.
  select s.id
    into admin_shop_id
    from public.shops s
   where s.owner_id = admin_id
   order by s.created_at asc
   limit 1;

  if admin_shop_id is null then
    insert into public.shops (
      owner_id,
      shop_domain,
      shop_name,
      default_commission_rate,
      is_active
    ) values (
      admin_id,
      'admin-' || substr(admin_id::text, 1, 8) || '.myshopify.com',
      admin_name,
      10,
      true
    )
    returning id into admin_shop_id;
  end if;

  -- 3) ملف الأدمن في جدول affiliates.
  insert into public.affiliates (
    id,
    shop_id,
    name,
    email,
    role,
    commission_rate,
    admin_password
  ) values (
    admin_id,
    admin_shop_id,
    admin_name,
    admin_email,
    'admin',
    10,
    admin_password_value
  )
  on conflict (id) do update
    set shop_id = excluded.shop_id,
        name = excluded.name,
        email = excluded.email,
        role = 'admin',
        admin_password = excluded.admin_password,
        updated_at = now();

  raise notice 'Admin ready: %', admin_email;
end $$;
