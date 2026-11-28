export function formatRupiah(amount: number): string {
  const isNegative = amount < 0;
  const abs = Math.abs(Math.round(amount));
  const formatted = abs.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${isNegative ? "-" : ""}Rp${formatted}`;
}

export function formatWeight(grams: number, locale: "id" | "en" = "id"): string {
  if (grams >= 1000) {
    const raw = Number((grams / 1000).toFixed(2)).toString();
    return `${locale === "id" ? raw.replace(".", ",") : raw} kg`;
  }
  return `${Math.round(grams)} g`;
}

export function todayIsoDate(offsetDays = 0): string {
  const now = new Date();
  now.setDate(now.getDate() + offsetDays);
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

const MONTHS_ID = [
  "Jan", "Feb", "Mar", "Apr", "Mei", "Jun",
  "Jul", "Agu", "Sep", "Okt", "Nov", "Des",
];

const MONTHS_EN = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

export function formatDateLocalized(
  isoDate: string | Date | null | undefined,
  locale: "id" | "en" = "id"
): string {
  if (!isoDate) return "-";
  const d =
    typeof isoDate === "string"
      ? new Date(isoDate.length === 10 ? `${isoDate}T00:00:00` : isoDate)
      : isoDate;
  if (Number.isNaN(d.getTime())) return "-";
  const months = locale === "en" ? MONTHS_EN : MONTHS_ID;
  return `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}`;
}

export function formatDateIndo(isoDate: string | Date | null | undefined): string {
  return formatDateLocalized(isoDate, "id");
}

export function formatDateTimeIndo(
  date: string | Date | null | undefined,
  locale: "id" | "en" = "id"
): string {
  if (!date) return "-";
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return "-";
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${formatDateLocalized(d, locale)}, ${hh}:${mm}`;
}
