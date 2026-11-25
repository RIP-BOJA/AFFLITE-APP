export const BOSTA_GOVERNORATES: string[] = [
  "اسوان",
  "اسيوط",
  "الاسكندريه",
  "الاسماعيليه",
  "الاقصر",
  "البحر الاحمر",
  "البحيره",
  "الجيزه",
  "الدقهليه",
  "الساحل الشمالي",
  "السويس",
  "الشرقيه",
  "الغربيه",
  "الفيوم",
  "القاهره",
  "القليوبيه",
  "المنوفيه",
  "المنيا",
  "الوادي الجديد",
  "بني سويف",
  "بور سعيد",
  "جنوب سيناء",
  "دمياط",
  "سوهاج",
  "قنا",
  "كفر الشيخ",
  "مرسي مطروح",
];

const EXTRA_CITY_ALIASES: Record<string, string> = {
  cairo: "القاهره",
  giza: "الجيزه",
  alexandria: "الاسكندريه",
  ismailia: "الاسماعيليه",
  "port said": "بور سعيد",
  portsaid: "بور سعيد",
  suez: "السويس",
  mansoura: "الدقهليه",
  dakahlia: "الدقهليه",
  sharqia: "الشرقيه",
  gharbia: "الغربيه",
  monufia: "المنوفيه",
  beheira: "البحيره",
  fayoum: "الفيوم",
  faiyum: "الفيوم",
  "beni suef": "بني سويف",
  minya: "المنيا",
  asyut: "اسيوط",
  sohag: "سوهاج",
  qena: "قنا",
  luxor: "الاقصر",
  aswan: "اسوان",
  "red sea": "البحر الاحمر",
  "new valley": "الوادي الجديد",
  matrouh: "مرسي مطروح",
  "marsa matrouh": "مرسي مطروح",
  "north coast": "الساحل الشمالي",
  "south sinai": "جنوب سيناء",
};

function normalizeArabicKey(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/\s+/g, " ");
}

const NORMALIZED_BOSTA_MAP: Map<string, string> = (() => {
  const map = new Map<string, string>();
  for (const gov of BOSTA_GOVERNORATES) {
    map.set(normalizeArabicKey(gov), gov);
  }
  for (const [alias, targetGov] of Object.entries(EXTRA_CITY_ALIASES)) {
    map.set(normalizeArabicKey(alias), targetGov);
  }
  return map;
})();

export function normalizeBostaCity(rawCity?: string): string {
  const cleaned = String(rawCity || "").trim();
  if (!cleaned) return "";
  return NORMALIZED_BOSTA_MAP.get(normalizeArabicKey(cleaned)) || cleaned;
}