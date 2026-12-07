import { NextRequest } from "next/server";
import { handleShopifyOrderWebhook } from "@/lib/shopifyWebhook";

export async function POST(req: NextRequest) {
  return handleShopifyOrderWebhook(req);
}
