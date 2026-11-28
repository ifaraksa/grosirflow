import QRCode from "qrcode";

interface EmvTlvTag {
  tag: string;
  value: string;
}

export function computeCrc16Ccitt(payload: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

export function verifyQrisCrc(payload: string): boolean {
  const trimmed = payload.trim();
  if (trimmed.length < 12) return false;
  const crcTagIndex = trimmed.lastIndexOf("6304");
  if (crcTagIndex === -1 || crcTagIndex + 8 !== trimmed.length) return false;
  const bodyWithTag = trimmed.slice(0, crcTagIndex + 4);
  const existingCrc = trimmed.slice(crcTagIndex + 4).toUpperCase();
  return computeCrc16Ccitt(bodyWithTag) === existingCrc;
}

export function parseEmvTlv(payload: string): EmvTlvTag[] {
  const tags: EmvTlvTag[] = [];
  let cursor = 0;
  const trimmed = payload.trim();

  while (cursor + 4 <= trimmed.length) {
    const tag = trimmed.slice(cursor, cursor + 2);
    const len = Number.parseInt(trimmed.slice(cursor + 2, cursor + 4), 10);
    if (Number.isNaN(len) || len < 0 || cursor + 4 + len > trimmed.length) {
      throw new Error(`Invalid EMV TLV at position ${cursor}`);
    }
    tags.push({ tag, value: trimmed.slice(cursor + 4, cursor + 4 + len) });
    cursor += 4 + len;
  }

  if (cursor !== trimmed.length) {
    throw new Error("Incomplete QRIS payload.");
  }
  return tags;
}

function encodeEmvTlv(tags: EmvTlvTag[]): string {
  return tags
    .map((t) => `${t.tag}${t.value.length.toString().padStart(2, "0")}${t.value}`)
    .join("");
}

export function generateDynamicQrisPayload(
  staticPayload: string,
  amountRupiah: number
): string {
  const roundedAmount = Math.round(amountRupiah);
  if (roundedAmount <= 0) throw new Error("Amount must be > 0.");

  const parsed = parseEmvTlv(staticPayload);
  const filtered = parsed.filter((t) => t.tag !== "54" && t.tag !== "63");

  let hasTag01 = false;
  const updated = filtered.map((t) => {
    if (t.tag === "01") {
      hasTag01 = true;
      return { tag: "01", value: "12" };
    }
    return t;
  });
  if (!hasTag01) updated.splice(1, 0, { tag: "01", value: "12" });

  const amountTag: EmvTlvTag = { tag: "54", value: roundedAmount.toString() };
  const countryIndex = updated.findIndex((t) => t.tag === "58");
  if (countryIndex !== -1) updated.splice(countryIndex, 0, amountTag);
  else updated.push(amountTag);

  const bodyWithoutCrc = `${encodeEmvTlv(updated)}6304`;
  return `${bodyWithoutCrc}${computeCrc16Ccitt(bodyWithoutCrc)}`;
}

export function extractQrisMerchantName(payload: string): string | null {
  try {
    return parseEmvTlv(payload).find((t) => t.tag === "59")?.value ?? null;
  } catch {
    return null;
  }
}

export async function generateQrisDataUrl(payload: string): Promise<string> {
  return QRCode.toDataURL(payload, {
    errorCorrectionLevel: "M",
    margin: 2,
    width: 320,
    color: { dark: "#0f172a", light: "#ffffff" },
  });
}

export function parseMerchantNotificationAmount(rawText: string): number | null {
  if (!rawText) return null;
  const currencyRegex =
    /(?:Rp\.?|IDR)\s*([0-9]{1,3}(?:[.,][0-9]{3})*(?:[.,][0-9]{1,2})?|[0-9]+(?:[.,][0-9]{1,2})?)/i;
  const match = rawText.match(currencyRegex);
  if (!match) return null;

  let numStr = match[1].trim();
  if (/[.,][0-9]{2}$/.test(numStr)) numStr = numStr.slice(0, -3);
  const amount = Number.parseInt(numStr.replace(/[.,]/g, ""), 10);
  return Number.isNaN(amount) || amount <= 0 ? null : amount;
}
