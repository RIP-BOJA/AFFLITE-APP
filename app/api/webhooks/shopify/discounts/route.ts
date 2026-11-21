import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { createClient } from '@supabase/supabase-js';

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

function verifyShopifyWebhook(rawBody: string, hmacHeader: string | null) {
  const secret = process.env.SHOPIFY_WEBHOOK_SECRET;
  if (!secret || !hmacHeader) return false;
  const hash = crypto
    .createHmac('sha256', secret)
    .update(rawBody, 'utf8')
    .digest('base64');
  return crypto.timingSafeEqual(Buffer.from(hash), Buffer.from(hmacHeader));
}

export async function POST(req: Request) {
  try {
    const rawBody = await req.text();
    const hmacHeader = req.headers.get('x-shopify-hmac-sha256');

    if (!verifyShopifyWebhook(rawBody, hmacHeader)) {
      return NextResponse.json({ error: 'Invalid webhook signature' }, { status: 401 });
    }

    const data = JSON.parse(rawBody);
    const rawCode = (data.title || '').trim();

    if (!rawCode) {
      return NextResponse.json({ message: 'No discount code title found' }, { status: 200 });
    }

    const discountCode = rawCode.toUpperCase();
    const affiliateLink = `https://eze-health.com/discount/${discountCode}`;

    const { data: existing } = await supabaseAdmin
      .from('affiliates')
      .select('id')
      .ilike('discount_code', discountCode)
      .maybeSingle();

    if (existing) {
      return NextResponse.json({ message: 'Affiliate already exists' }, { status: 200 });
    }

    const emailSlug = discountCode.toLowerCase().replace(/[^a-z0-9]/g, '') || `aff${Date.now()}`;
    const tempEmail = `${emailSlug}@eze-health.com`;
    const tempPassword = 'Eze@123456';

    const { data: authUser, error: authError } = await supabaseAdmin.auth.admin.createUser({
      email: tempEmail,
      password: tempPassword,
      email_confirm: true,
    });

    if (authError || !authUser.user) {
      console.error('Auth create error:', authError);
      return NextResponse.json({ error: authError?.message || 'Failed to create auth user' }, { status: 500 });
    }

    const { error: dbError } = await supabaseAdmin.from('affiliates').insert({
      id: authUser.user.id,
      name: discountCode,
      email: tempEmail,
      role: 'affiliate',
      discount_code: discountCode,
      commission_rate: 10,
      affiliate_link: affiliateLink,
    });

    if (dbError) {
      console.error('DB insert error:', dbError);
      return NextResponse.json({ error: dbError.message }, { status: 500 });
    }

    return NextResponse.json({ success: true, discountCode, tempEmail, affiliateLink }, { status: 200 });
  } catch (err: any) {
    console.error('Discount webhook error:', err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
