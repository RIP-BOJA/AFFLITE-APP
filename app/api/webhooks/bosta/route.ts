import { NextRequest } from "next/server";
import { handleBostaWebhook } from "@/lib/bostaWebhook";

export async function POST(req: NextRequest) {
  return handleBostaWebhook(req);
}
