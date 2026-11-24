import ExcelJS from "exceljs";

export type BostaGiftRow = {
  fullName: string;
  phone1: string;
  phone2?: string;
  city: string;
  area?: string;
  address: string;
  landmark?: string;
  notes?: string;
  itemsCount?: number;
  packageDescription?: string;
  orderReference?: string;
  codAmount?: number;
};

function cleanPhone(raw?: string): string {
  const digits = String(raw || "").replace(/\D/g, "");
  if (digits.startsWith("20") && digits.length === 12) {
    return `0${digits.slice(2)}`;
  }
  return digits;
}

export async function exportBostaGiftsXlsx(
  filenameBase: string,
  rows: BostaGiftRow[]
): Promise<void> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Add orders here", {
    views: [{ rightToLeft: true }],
  });

  // أسماء الأعمدة مطابقة لتسميات خانات بوسطة لتسهيل المطابقة التلقائية
  const headers = [
    "اسم العميل",
    "التليفون",
    "المحافظة والمنطقة",
    "العنوان",
    "مبلغ التحصيل",
    "علامة مميزة",
    "عنوان عمل؟",
    "التليفون الثاني",
    "عدد القطع",
  ];

  const headerRow = sheet.getRow(1);
  headers.forEach((h, index) => {
    const cell = headerRow.getCell(index + 1);
    cell.value = h;
    cell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 11 };
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF1E1B4B" },
    };
    cell.alignment = { vertical: "middle", horizontal: "right" };
  });
  headerRow.height = 26;

  const widths = [24, 18, 26, 36, 16, 22, 16, 18, 14];
  widths.forEach((w, idx) => {
    sheet.getColumn(idx + 1).width = w;
  });

  rows.forEach((r, idx) => {
    const rowNumber = idx + 2;
    const row = sheet.getRow(rowNumber);
    const p1 = cleanPhone(r.phone1);
    const p2 = cleanPhone(r.phone2);
    const cityStr = String(r.city || "").trim();
    const areaStr = String(r.area || "").trim();
    const govAndArea = areaStr ? `${cityStr} - ${areaStr}` : cityStr;
    const codVal =
      r.codAmount !== undefined && Number(r.codAmount) > 0
        ? Number(r.codAmount)
        : 0;

    row.getCell(1).value = String(r.fullName || "").trim();
    row.getCell(2).value = p1;
    row.getCell(3).value = govAndArea;
    row.getCell(4).value = String(r.address || "").trim();
    row.getCell(5).value = codVal;
    row.getCell(6).value = String(r.landmark || "").trim();
    row.getCell(7).value = "";
    row.getCell(8).value = p2;
    row.getCell(9).value = Math.max(1, Number(r.itemsCount) || 1);

    row.alignment = { vertical: "middle", horizontal: "right" };
    row.getCell(2).numFmt = "@";
    row.getCell(8).numFmt = "@";
    row.getCell(5).numFmt = "#,##0";
  });

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${filenameBase}.xlsx`;
  a.click();
  URL.revokeObjectURL(url);
}