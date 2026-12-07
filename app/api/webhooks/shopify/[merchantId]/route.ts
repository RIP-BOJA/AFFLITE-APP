import { NextRequest } from "next/server";
import { handleShopifyOrderWebhookForMerchant } from "@/lib/shopifyWebhook";

export async function POST(
  req: NextRequest,
  { params }: { params: { merchantId: string } }
) {
  return handleShopifyOrderWebhookForMerchant(req, params.merchantId);
}
