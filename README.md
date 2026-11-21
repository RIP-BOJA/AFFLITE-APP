# بوابة شركاء التسويق لشوبيفاي (Shopify Affiliate Dashboard)

نظام متكامل باللغة العربية (RTL) لمتابعة مبيعات وعمولات المسوّقين بأكواد الخصم على شوبيفاي، مبني بـ **Next.js + Tailwind CSS + Supabase**.

## خطوات التشغيل السريع

### 1. تجهيز Supabase
1. أنشئ مشروع جديد مجاني على [Supabase](https://supabase.com).
2. افتح **SQL Editor** وانسخ محتوى ملف `supabase/schema.sql` واضغط **Run**.
3. من **Authentication -> Users** أضف حساب الأدمن وحسابات المسوّقين (بالإيميل والباسورد).
4. أضف بياناتهم في جدول `affiliates` (مع وضع `role = 'admin'` للأدمن، ووضع `discount_code` بحروف كبيرة للمسوّقين).

### 2. إعداد المتغيرات (Environment Variables)
انسخ ملف `.env.example` إلى `.env.local` واملأ المفاتيح الخاصة بك.

### 3. التشغيل المحلي أو الرفع على Netlify / Vercel
```bash
npm install
npm run dev
```
وعند الرفع على **Netlify** أو **Vercel**، أضف نفس المتغيرات من `.env.local` في إعدادات Environment Variables.

### 4. ربط Shopify Webhooks
1. من لوحة تحكم شوبيفاي: `Settings -> Notifications -> Webhooks`.
2. أضف Webhook للأحداث التالية:
   - `Order creation`
   - `Order updated`
   - `Order cancellation`
   - `Refund create`
3. ضع الرابط: `https://your-domain.com/api/webhooks/shopify`
4. انسخ مفتاح التوقيع (`Webhook Signing Secret`) وضعه في `SHOPIFY_WEBHOOK_SECRET`.
