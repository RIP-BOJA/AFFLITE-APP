import { NextResponse } from "next/server";
import fs from "fs";
import path from "path";

const CANDIDATE_PATHS = [
  path.join(process.cwd(), "public", "templates", "bosta-template.xlsx"),
  path.join(
    process.cwd(),
    "public",
    "templates",
    "Bosta Upload Template AR V3.5.xlsx"
  ),
  path.join(
    process.cwd(),
    "public",
    "templates",
    "Bosta Upload Template AR V3.5 (1).xlsx"
  ),
];

export async function GET() {
  for (const filePath of CANDIDATE_PATHS) {
    if (fs.existsSync(filePath)) {
      const buffer = fs.readFileSync(filePath);
      return new NextResponse(buffer, {
        status: 200,
        headers: {
          "Content-Type":
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Cache-Control": "no-store",
        },
      });
    }
  }

  return NextResponse.json(
    {
      error:
        "ملف قالب بوسطة غير موجود في public/templates/. ضع الملف باسم bosta-template.xlsx داخل مجلد public/templates/",
    },
    { status: 404 }
  );
}