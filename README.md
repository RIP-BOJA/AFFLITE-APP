# System Affiliate Dashboard

نظام White-label متعدد المتاجر (Multi-Tenant) باللغة العربية (RTL) لمتابعة مبيعات وعمولات المسوّقين بأكواد الخصم على Shopify، مبني بـ **Next.js + Tailwind CSS + Supabase**.

كل تاجر لديه مساحة بيانات معزولة تماماً (Tenant / `shop_id`)، ويمكنه ربط متجره بنفسه من داخل لوحة التحكم.

## خطوات التشغيل السريع

### 1. تجهيز Supabase

1. أنشئ مشروعاً جديداً على [Supabase](https://supabase.com).
2. افتح **SQL Editor** وانسخ محتوى ملف `supabase/schema.sql` واضغط **Run**.
3. (اختياري) أنشئ حساب الأدمن الافتراضي بتشغيل ملف `supabase/seed-admin.sql` بنفس الطريقة.
4. بعد تشغيل السكيما، كل تاجر يسجل حساباً جديداً من صفحة `/login` سيحصل على متجر/مساحة بيانات مستقلة تلقائياً.

### 2. إعداد المتغيرات (Environment Variables)

انسخ ملف `.env.example` إلى `.env.local` واملأ المفاتيح الخاصة بك:

```bash
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=

SHOPIFY_API_KEY=
SHOPIFY_API_SECRET=
SHOPIFY_APP_URL=https://your-domain.com
SHOPIFY_SCOPES=read_orders,read_discounts

NEXT_PUBLIC_APP_URL=https://your-domain.com
NEXT_PUBLIC_DEFAULT_STORE_URL=
ADMIN_EMAIL=admin@systemaffiliate.app
ADMIN_PASSWORD=SystemAdmin@2026!
```

> `SUPABASE_SERVICE_ROLE_KEY` لا يجب أن يظهر في المتصفح إطلاقاً. يستخدم فقط داخل مسارات الخادم.

### 3. إنشاء حساب الأدمن (Super Admin)

الطريقة الموصى بها:

```bash
npm install
npm run seed:admin
```

أو شغّل ملف `supabase/seed-admin.sql` من SQL Editor.

بيانات الدخول الافتراضية:

- **البريد الإلكتروني:** `admin@systemaffiliate.app`
- **كلمة المرور:** `SystemAdmin@2026!`

يمكن تغيير البريد وكلمة المرور لاحقاً من داخل لوحة الأدمن (زر بيانات الحساب) أو من `Authentication -> Users` في Supabase.

### 4. التشغيل المحلي أو الرفع

```bash
npm run dev
```

وعند الرفع على **Vercel** أو **Netlify**، أضف نفس المتغيرات في إعدادات Environment Variables.

## ربط Shopify لكل تاجر (Self-Service)

1. يسجل التاجر حساباً جديداً من `/login` ثم يدخل إلى `/admin`.
2. يفتح **إعدادات الربط** ويضيف:
   - `Shop Domain` مثل `your-store.myshopify.com`
   - `Admin API Access Token`
   - `Webhook Signing Secret`
3. يضغط **اختبار الاتصال** للتأكد من صحة التوكن.
4. ينسخ **رابط Webhook المخصص** الظاهر في نفس النافذة، وهو بهذا الشكل:

   ```
   https://your-domain.com/api/webhooks/shopify/<merchant-token>
   ```

5. من Shopify: `Settings -> Notifications -> Webhooks` أضف الأحداث التالية على نفس الرابط:
   - `orders/create`
   - `orders/updated`
   - `orders/cancelled`
   - `orders/fulfilled`
   - `orders/paid`
   - `refunds/create`

6. أي Webhook يصل يتم التحقق من توقيعه `X-Shopify-Hmac-Sha256` باستخدام سرّ نفس المتجر فقط، ويُسجَّل في **سجل Webhooks** داخل لوحة التاجر.

> يوجد أيضاً مسار توافق عام `/api/webhooks/shopify` يحدد المتجر من هيدر `x-shopify-shop-domain`، لكن المسار المخصص لكل متجر هو الموصى به.

## تعدد المتاجر والأمان

- جدول `shops` يمثل الـ Tenant، وكل الجداول مرتبطة بـ `shop_id`.
- سياسات RLS تمنع أي تاجر من رؤية بيانات تاجر آخر.
- كلمات المرور والمفاتيح لا تُعرض كنص صريح في واجهات الإعدادات.
- الطلبات التي تم صرف عمولتها لا تتغير حالتها من Webhooks لاحقة حفاظاً على السجل المالي.
- Webhooks التي لا تطابق نطاق المتجر أو توقيعها غير صحيح تُرفض وتُسجَّل.

## التحقق

```bash
npx tsc --noEmit
npx next lint
npm run build
```
