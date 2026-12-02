// Botga yozilgan erkin matnni tushunish:
//   "taksi 25000", "obed 45k", "+3 mln oylik", "kecha benzin 200 ming", "kartadan bozor 150 000", "1.5 mln ijara"
// Natija bazadagi qoralama_yarat() ga beriladi — toifani baza o'zi (o'rgangan so'zlari bo'yicha) aniqlaydi.

export type HamyonTuri = "naqd" | "karta" | "elektron";

export interface Tahlil {
  turi?: "rasxod" | "daromad";
  summa?: number;
  sana: string; // YYYY-MM-DD
  izoh: string;
  sozlar: string[];
  hamyon_turi?: HamyonTuri;
  kichik_son?: boolean; // "obed 45" → 45 000 deb olindi
}

export function norm(t: string): string {
  return t.toLowerCase().replace(/['`ʻʼ’‘´]/g, "").replace(/\s+/g, " ").trim();
}

/** Toshkent vaqti bo'yicha bugungi sana (YYYY-MM-DD), kun siljishi bilan */
export function toshkentSana(siljish = 0, hozir = new Date()): string {
  const t = new Date(hozir.getTime() + 5 * 3600_000 + siljish * 86400_000);
  return t.toISOString().slice(0, 10);
}

const MING = new Set(["k", "к", "ming", "min", "мин", "тыс", "тысяч", "minga"]);
const MLN = new Set(["m", "м", "mln", "млн", "million", "millon", "milion", "миллион", "mlnga"]);

const SANA_SOZLAR: Record<string, number> = {
  bugun: 0, сегодня: 0,
  kecha: -1, kechagi: -1, вчера: -1,
  "otgan kuni": -2, "avvalgi kuni": -2, "oldingi kuni": -2, позавчера: -2,
};

const HAMYON_SOZLAR: [RegExp, HamyonTuri][] = [
  [/^(naqd|naxt|naqt|нал|наличные)\w*$/, "naqd"],
  [/^(karta|kartadan|kartaga|kartochka|plastik|uzcard|humo|visa|карта|карты|картой)\w*$/, "karta"],
  [/^(click|clickdan|payme|paymedan|paynet|uzum|apelsin|клик)\w*$/, "elektron"],
];

const DAROMAD_BELGI = /^\+/;

export function tahlil(matn: string, hozir = new Date()): Tahlil {
  let s = norm(matn);
  const natija: Tahlil = { sana: toshkentSana(0, hozir), izoh: "", sozlar: [] };

  // "+" bilan boshlansa — daromad; "-" — rasxod
  if (DAROMAD_BELGI.test(s)) { natija.turi = "daromad"; s = s.replace(/^\+\s*/, ""); }
  else if (/^-\s*\d/.test(s)) { natija.turi = "rasxod"; s = s.replace(/^-\s*/, ""); }

  // Sana so'zlari (ikki so'zlilar oldin)
  for (const [soz, sil] of Object.entries(SANA_SOZLAR).sort((a, b) => b[0].length - a[0].length)) {
    const re = new RegExp(`(^|\\s)${soz}(\\s|$)`);
    if (re.test(s)) { natija.sana = toshkentSana(sil, hozir); s = s.replace(re, " "); break; }
  }
  // Aniq sana: 25.11 yoki 25.11.2026 yoki 25/11
  // (keyin "mln", "ming", "k" kelsa — bu summa: "1.5 mln")
  const sm = s.match(/(^|\s)(\d{1,2})[./](\d{1,2})(?:[./](\d{2,4}))?(?=\s|$)(?!\s*(?:k|к|m|м|ming|min|mln|млн|тыс|million|so'?m|сум)(?:\s|$))/);
  if (sm) {
    const kun = +sm[2], oy = +sm[3];
    if (kun >= 1 && kun <= 31 && oy >= 1 && oy <= 12) {
      const bugun = toshkentSana(0, hozir);
      let yil = sm[4] ? +sm[4] : +bugun.slice(0, 4);
      if (yil < 100) yil += 2000;
      let sana = `${yil}-${String(oy).padStart(2, "0")}-${String(kun).padStart(2, "0")}`;
      if (!sm[4] && sana > bugun) sana = `${yil - 1}${sana.slice(4)}`; // kelajak emas — o'tgan yil
      natija.sana = sana;
      s = s.replace(sm[0], " ");
    }
  }

  // Summa: "1 500 000", "1.5 mln", "45k", "200 ming", "25000", "2,5mln"
  const re = /(^|\s)(\d{1,3}(?:[  ]\d{3})+|\d+(?:[.,]\d+)?)\s*([a-zа-я]+)?(?=\s|$)/giu;
  let eng: { qiymat: number; boshi: number; uzun: number; kichik: boolean } | null = null;
  for (const m of s.matchAll(re)) {
    const birlik = (m[3] || "").toLowerCase();
    let son = parseFloat(m[2].replace(/[  ]/g, "").replace(",", "."));
    let birlikIshlatildi = false;
    if (MING.has(birlik)) { son *= 1_000; birlikIshlatildi = true; }
    else if (MLN.has(birlik)) { son *= 1_000_000; birlikIshlatildi = true; }
    else if (/^(som|сум|so|sum|uzs)$/.test(birlik)) birlikIshlatildi = true;
    let kichik = false;
    if (!birlikIshlatildi && son > 0 && son < 1000) { son *= 1000; kichik = true; } // "obed 45" = 45 000
    const qiymat = Math.round(son);
    if (qiymat > 0 && (!eng || qiymat > eng.qiymat)) {
      const uzun = birlikIshlatildi ? m[0].length : m[0].length - (m[3] ? m[3].length : 0);
      eng = { qiymat, boshi: m.index!, uzun, kichik };
    }
  }
  if (eng) {
    natija.summa = eng.qiymat;
    natija.kichik_son = eng.kichik;
    s = (s.slice(0, eng.boshi) + " " + s.slice(eng.boshi + eng.uzun)).trim();
  }
  s = s.replace(/(^|\s)(som|сум|sum|uzs)(?=\s|$)/g, " ");

  // Hamyon so'zlari
  const qolgan: string[] = [];
  for (const soz of s.split(/\s+/).filter(Boolean)) {
    const topildi = HAMYON_SOZLAR.find(([r]) => r.test(soz));
    if (topildi && !natija.hamyon_turi) { natija.hamyon_turi = topildi[1]; continue; }
    qolgan.push(soz);
  }

  natija.izoh = qolgan.join(" ").replace(/[,.;:!?]+$/g, "").trim();
  natija.sozlar = qolgan.map((w) => w.replace(/[^\p{L}\p{N}-]/gu, "")).filter((w) => w.length >= 2);
  return natija;
}

/** Foydalanuvchi faqat summa yozganda ("45000", "45k", "1.2 mln") */
export function faqatSumma(matn: string): number | null {
  const t = tahlil(matn);
  if (t.summa && t.izoh === "" ) return t.summa;
  return null;
}

/** 1250000 → "1 250 000" */
export function som(n: number | string | null | undefined): string {
  const x = Math.round(Number(n || 0));
  return x.toLocaleString("ru-RU").replace(/ | |,/g, " ");
}

/** Qisqa: 1 250 000 → "1,25 mln", 45 000 → "45 ming" */
export function qisqa(n: number): string {
  if (Math.abs(n) >= 1_000_000) return `${(n / 1_000_000).toFixed(n % 1_000_000 === 0 ? 0 : 2).replace(/\.?0+$/, "").replace(".", ",")} mln`;
  if (Math.abs(n) >= 1_000) return `${Math.round(n / 1_000)} ming`;
  return String(n);
}
