const CODE128_PATTERNS: string[] = [
  "212222", "222122", "222221", "121223", "121322", "131222", "122213", "122312",
  "132212", "221213", "221312", "231212", "112232", "122132", "122231", "113222",
  "123122", "123221", "223211", "221132", "221231", "213212", "223112", "312131",
  "311222", "321122", "321221", "312212", "322112", "322211", "212123", "212321",
  "232121", "111323", "131123", "131321", "112313", "132113", "132311", "211313",
  "231113", "231311", "112133", "112331", "132131", "113123", "113321", "133121",
  "313121", "211331", "231131", "213113", "213311", "213131", "311123", "311321",
  "331121", "312113", "312311", "332111", "314111", "221411", "431111", "111224",
  "111422", "121124", "121421", "141122", "141221", "112214", "112412", "122114",
  "122411", "142112", "142211", "241211", "221114", "413111", "241112", "134111",
  "111242", "121142", "121241", "114212", "124112", "124211", "411212", "421112",
  "421211", "212141", "214121", "412121", "111143", "111341", "131141", "114113",
  "114311", "411113", "411311", "113141", "114131", "311141", "411131", "211412",
  "211214", "211232", "2331112",
];

const START_CODE_B = 104;
const STOP_CODE = 106;

export function encodeCode128B(text: string): {
  modules: number[];
  totalModules: number;
  checksum: number;
} {
  const clean = text.trim();
  if (!clean) throw new Error("Barcode value cannot be empty.");

  const codes: number[] = [START_CODE_B];
  let checksumSum = START_CODE_B;
  for (let i = 0; i < clean.length; i++) {
    const code = clean.charCodeAt(i);
    if (code < 32 || code > 126) {
      throw new Error(`Unsupported Code-128B character: ${clean[i]}`);
    }
    const val = code - 32;
    codes.push(val);
    checksumSum += val * (i + 1);
  }

  const checksum = checksumSum % 103;
  codes.push(checksum, STOP_CODE);

  const modules: number[] = [];
  let totalModules = 0;
  for (const c of codes) {
    for (const ch of CODE128_PATTERNS[c]) {
      const w = Number(ch);
      modules.push(w);
      totalModules += w;
    }
  }
  return { modules, totalModules, checksum };
}

export function buildCode128SvgRects(
  text: string,
  quietZone = 10
): { viewBoxWidth: number; rects: Array<{ x: number; width: number }> } {
  const { modules, totalModules } = encodeCode128B(text);
  const rects: Array<{ x: number; width: number }> = [];
  let x = quietZone;
  for (let i = 0; i < modules.length; i++) {
    const w = modules[i];
    if (i % 2 === 0) rects.push({ x, width: w });
    x += w;
  }
  return { viewBoxWidth: totalModules + quietZone * 2, rects };
}

export function generateInternalEan13(seedNumber?: number): string {
  const randomPart =
    seedNumber !== undefined
      ? String(seedNumber).padStart(9, "0").slice(-9)
      : String(Math.floor(100000000 + Math.random() * 900000000));
  const base12 = `200${randomPart}`;
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    const digit = Number(base12[i]);
    sum += i % 2 === 0 ? digit : digit * 3;
  }
  return `${base12}${(10 - (sum % 10)) % 10}`;
}
