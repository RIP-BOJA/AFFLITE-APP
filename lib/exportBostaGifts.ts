import JSZip from "jszip";

export type BostaGiftRow = {
  fullName: string;
  phone1: string;
  phone2?: string;
  city: string;
  area?: string;
  address: string;
  landmark?: string;
  workAddress?: "Yes" | "No" | "";
  locationUrl?: string;
  notes?: string;
  cashAmount?: number | null;
  itemsCount?: number;
  packageDescription?: string;
  orderReference?: string;
  packageValue?: number | null;
  depositAmount?: number | null;
  allowOpening?: "Yes" | "No" | "";
  brand?: string;
};

const BOSTA_TEMPLATE_URLS = [
  "/api/admin/bosta-template",
  "/templates/bosta-template.xlsx",
  "/templates/Bosta Upload Template AR V3.5.xlsx",
];

function cleanPhone(raw?: string): string {
  const digits = String(raw || "").replace(/\D/g, "");
  if (digits.startsWith("20") && digits.length === 12) {
    return `0${digits.slice(2)}`;
  }
  return digits;
}

function normalizeArabicKey(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/\s+/g, " ");
}

const BOSTA_OFFICIAL_GOV: Record<string, string> = {
  "اسوان": "أسوان",
  "اسيوط": "أسيوط",
  "الاسكندريه": "الإسكندرية",
  "الاسماعيليه": "الإسماعيلية",
  "الاقصر": "الأقصر",
  "البحر الاحمر": "البحر الأحمر",
  "البحيره": "البحيرة",
  "الجيزه": "الجيزة",
  "الدقهليه": "الدقهلية",
  "الساحل الشمالي": "الساحل الشمالي",
  "السويس": "السويس",
  "الشرقيه": "الشرقية",
  "الغربيه": "الغربية",
  "الفيوم": "الفيوم",
  "القاهره": "القاهرة",
  "القليوبيه": "القليوبية",
  "المنوفيه": "المنوفية",
  "المنيا": "المنيا",
  "الوادي الجديد": "الوادي الجديد",
  "بني سويف": "بني سويف",
  "بور سعيد": "بور سعيد",
  "بورسعيد": "بور سعيد",
  "جنوب سيناء": "جنوب سيناء",
  "شمال سيناء": "شمال سيناء",
  "دمياط": "دمياط",
  "سوهاج": "سوهاج",
  "قنا": "قنا",
  "كفر الشيخ": "كفر الشيخ",
  "مرسي مطروح": "مرسى مطروح",
  "مطروح": "مرسى مطروح",
};

function toOfficialBostaGov(rawCity?: string): string {
  const cleaned = String(rawCity || "").trim();
  if (!cleaned) return "";
  return BOSTA_OFFICIAL_GOV[normalizeArabicKey(cleaned)] || cleaned;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function inlineStrCell(
  ref: string,
  styleId: string,
  val?: string | null
): string {
  const cleaned = String(val ?? "").trim();
  if (!cleaned) {
    return `<c r="${ref}" s="${styleId}"/>`;
  }
  return `<c r="${ref}" s="${styleId}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(
    cleaned
  )}</t></is></c>`;
}

function numberCell(
  ref: string,
  styleId: string,
  val?: number | null
): string {
  if (val === undefined || val === null || !Number.isFinite(Number(val))) {
    return `<c r="${ref}" s="${styleId}"/>`;
  }
  return `<c r="${ref}" s="${styleId}"><v>${Number(val)}</v></c>`;
}

function buildBostaDataRowXml(rowNum: number, r: BostaGiftRow): string {
  const p1 = cleanPhone(r.phone1);
  const p2 = cleanPhone(r.phone2);
  const cityVal = toOfficialBostaGov(r.city);
  const areaVal = String(r.area || "").trim();

  const cashVal =
    r.cashAmount !== undefined &&
    r.cashAmount !== null &&
    Number(r.cashAmount) > 0
      ? Number(r.cashAmount)
      : null;

  const pkgVal =
    r.packageValue !== undefined &&
    r.packageValue !== null &&
    Number(r.packageValue) > 0
      ? Number(r.packageValue)
      : 100;

  const depVal =
    r.depositAmount !== undefined && r.depositAmount !== null
      ? Number(r.depositAmount)
      : null;

  const itemsVal = Math.max(1, Number(r.itemsCount) || 1);

  return (
    `<row r="${rowNum}" spans="1:28" s="68" customFormat="1" ht="15.75" customHeight="1">` +
    inlineStrCell(`A${rowNum}`, "54", r.fullName) +
    inlineStrCell(`B${rowNum}`, "55", p1) +
    inlineStrCell(`C${rowNum}`, "55", p2) +
    inlineStrCell(`D${rowNum}`, "56", cityVal) +
    inlineStrCell(`E${rowNum}`, "57", areaVal) +
    inlineStrCell(`F${rowNum}`, "58", r.address) +
    inlineStrCell(`G${rowNum}`, "58", r.landmark) +
    inlineStrCell(`H${rowNum}`, "58", r.workAddress) +
    inlineStrCell(`I${rowNum}`, "60", r.locationUrl) +
    inlineStrCell(`J${rowNum}`, "61", r.notes) +
    `<c r="K${rowNum}" s="62"/>` +
    numberCell(`L${rowNum}`, "69", cashVal) +
    numberCell(`M${rowNum}`, "59", itemsVal) +
    inlineStrCell(`N${rowNum}`, "59", r.packageDescription) +
    inlineStrCell(`O${rowNum}`, "59", r.orderReference) +
    numberCell(`P${rowNum}`, "63", pkgVal) +
    numberCell(`Q${rowNum}`, "63", depVal) +
    `<c r="R${rowNum}" s="63"/>` +
    `<c r="S${rowNum}" s="63"/>` +
    inlineStrCell(`T${rowNum}`, "63", r.allowOpening) +
    inlineStrCell(`U${rowNum}`, "172", r.brand || "System Affiliate Dashboard") +
    `<c r="V${rowNum}" s="62"/>` +
    `<c r="W${rowNum}" s="64"/>` +
    `<c r="X${rowNum}" s="65"/>` +
    `<c r="Y${rowNum}" s="66"/>` +
    `<c r="Z${rowNum}" s="67"/>` +
    `<c r="AA${rowNum}" s="62"/>` +
    `<c r="AB${rowNum}" s="62"/>` +
    `</row>`
  );
}

async function fetchTemplateBuffer(): Promise<ArrayBuffer> {
  for (const url of BOSTA_TEMPLATE_URLS) {
    const res = await fetch(encodeURI(url), { cache: "no-store" });
    if (res.ok) {
      return res.arrayBuffer();
    }
  }
  throw new Error(
    "ملف قالب بوسطة غير موجود في public/templates/. ضع الملف باسم bosta-template.xlsx داخل مجلد public/templates/"
  );
}

export async function exportBostaGiftsXlsx(
  filenameBase: string,
  rows: BostaGiftRow[]
): Promise<void> {
  if (!rows || rows.length === 0) {
    throw new Error("لا يوجد أوردرات لتصديرها في شيت بوسطة.");
  }

  const arrayBuffer = await fetchTemplateBuffer();
  const zip = await JSZip.loadAsync(arrayBuffer);

  const sheetFile = zip.file("xl/worksheets/sheet3.xml");
  if (!sheetFile) {
    throw new Error("ملف القالب غير صالح: لم يتم العثور على sheet3.xml");
  }

  let sheetXml = await sheetFile.async("string");
  const newRowsXml = rows
    .map((row, idx) => buildBostaDataRowXml(idx + 3, row))
    .join("");

  // استبدال صفوف البيانات من Row 3 وحتى Row (3 + rows.length - 1) بشكل مرتب ودقيق
  for (let i = 0; i < rows.length; i++) {
    const targetRowNum = i + 3;
    const rowPattern = new RegExp(
      `<row r="${targetRowNum}"(?:\\s+[^>]*)?>[\\s\\S]*?<\\/row>`
    );
    if (i === 0) {
      if (rowPattern.test(sheetXml)) {
        sheetXml = sheetXml.replace(rowPattern, newRowsXml);
      } else {
        sheetXml = sheetXml.replace(
          /<\/sheetData>/,
          `${newRowsXml}</sheetData>`
        );
      }
    } else {
      sheetXml = sheetXml.replace(rowPattern, "");
    }
  }

  zip.file("xl/worksheets/sheet3.xml", sheetXml);

  const outBlob = await zip.generateAsync({
    type: "blob",
    mimeType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    compression: "DEFLATE",
  });

  const url = URL.createObjectURL(outBlob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${filenameBase}.xlsx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}