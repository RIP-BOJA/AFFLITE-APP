import { NextRequest } from "next/server";
import { handleBostaWebhook } from "@/lib/bostaWebhook";

// نقطة متوافقة مع الرابط القديم: تدعم ?shop= و ?shop_id=
export async function POST(req: NextRequest) {
  return handleBostaWebhook(req);
}
