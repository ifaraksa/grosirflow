/**
 * Bilingual Soundbox TTS & Chime engine (Indonesian & English).
 * Runs 100% offline via Web Audio API + Web Speech API.
 */

const SATUAN_ID = [
  "", "satu", "dua", "tiga", "empat", "lima",
  "enam", "tujuh", "delapan", "sembilan", "sepuluh", "sebelas",
];

function terbilangId(n: number): string {
  const num = Math.floor(Math.abs(n));
  if (num < 12) return SATUAN_ID[num];
  if (num < 20) return `${terbilangId(num - 10)} belas`;
  if (num < 100) {
    const p = Math.floor(num / 10);
    const s = num % 10;
    return `${SATUAN_ID[p]} puluh${s > 0 ? ` ${terbilangId(s)}` : ""}`;
  }
  if (num < 200) {
    const s = num - 100;
    return `seratus${s > 0 ? ` ${terbilangId(s)}` : ""}`;
  }
  if (num < 1000) {
    const r = Math.floor(num / 100);
    const s = num % 100;
    return `${SATUAN_ID[r]} ratus${s > 0 ? ` ${terbilangId(s)}` : ""}`;
  }
  if (num < 2000) {
    const s = num - 1000;
    return `seribu${s > 0 ? ` ${terbilangId(s)}` : ""}`;
  }
  if (num < 1_000_000) {
    const rb = Math.floor(num / 1000);
    const s = num % 1000;
    return `${terbilangId(rb)} ribu${s > 0 ? ` ${terbilangId(s)}` : ""}`;
  }
  if (num < 1_000_000_000) {
    const jt = Math.floor(num / 1_000_000);
    const s = num % 1_000_000;
    return `${terbilangId(jt)} juta${s > 0 ? ` ${terbilangId(s)}` : ""}`;
  }
  const m = Math.floor(num / 1_000_000_000);
  const s = num % 1_000_000_000;
  return `${terbilangId(m)} miliar${s > 0 ? ` ${terbilangId(s)}` : ""}`;
}

export function terbilangRupiah(amount: number): string {
  const rounded = Math.round(Math.abs(amount));
  if (rounded === 0) return "nol rupiah";
  return `${terbilangId(rounded).replace(/\s+/g, " ").trim()} rupiah`;
}

export function playSoundboxChime(): void {
  if (typeof window === "undefined") return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const playTone = (freq: number, startSec: number, durSec: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, ctx.currentTime + startSec);
      gain.gain.setValueAtTime(0.001, ctx.currentTime + startSec);
      gain.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + startSec + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + startSec + durSec);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + startSec);
      osc.stop(ctx.currentTime + startSec + durSec);
    };

    playTone(880, 0, 0.18);
    playTone(1174.66, 0.16, 0.28);
  } catch {
    // Ignore autoplay limits
  }
}

export function speakSoundboxPayment(
  amount: number,
  methodLabel = "QRIS",
  locale: "id" | "en" = "id"
): void {
  if (typeof window === "undefined") return;
  playSoundboxChime();

  if (!("speechSynthesis" in window)) return;
  try {
    window.speechSynthesis.cancel();
    const phrase =
      locale === "en"
        ? `${methodLabel} payment of ${Math.round(amount).toLocaleString("en-US")} rupiah received.`
        : `Pembayaran ${methodLabel} sebesar ${terbilangRupiah(amount)} telah diterima.`;
    const utter = new SpeechSynthesisUtterance(phrase);
    utter.lang = locale === "en" ? "en-US" : "id-ID";
    utter.rate = 0.96;

    const voices = window.speechSynthesis.getVoices();
    const targetPrefix = locale === "en" ? "en" : "id";
    const matchedVoice = voices.find((v) =>
      v.lang.toLowerCase().startsWith(targetPrefix)
    );
    if (matchedVoice) utter.voice = matchedVoice;

    setTimeout(() => {
      window.speechSynthesis.speak(utter);
    }, 320);
  } catch {
    // Ignore TTS error
  }
}
