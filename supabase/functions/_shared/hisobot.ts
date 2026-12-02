// Bazadagi hisobot() natijasidan Telegram uchun matn va xulosalar tayyorlash
import { som, qisqa } from "./parser.ts";

export interface Toifa { id?: number; nom: string; belgi: string; summa: number; soni: number; limit?: number | null }
export interface Hisobot {
  boshi: string; oxiri: string; otgan_kunlar: number; jami_kunlar: number;
  daromad: number; rasxod: number; soni: number;
  toifalar: Toifa[]; daromad_toifalar: Toifa[];
  kunlar: { sana: string; rasxod: number; daromad: number }[];
  hafta_kunlari: { kun: number; jami: number; necha: number; ortacha: number }[];
  eng_katta: { summa: number; izoh: string | null; toifa: string; belgi: string; sana: string } | null;
}

export const OYLAR = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"];
export const HAFTA = ["", "Dushanba", "Seshanba", "Chorshanba", "Payshanba", "Juma", "Shanba", "Yakshanba"];
export const HAFTA_Q = ["", "Du", "Se", "Ch", "Pa", "Ju", "Sh", "Ya"];

export const esc = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function sanaMatn(iso: string, bugun?: string): string {
  if (bugun) {
    if (iso === bugun) return "Bugun";
    if (iso === kunQosh(bugun, -1)) return "Kecha";
  }
  const [y, m, d] = iso.split("-").map(Number);
  const yil = bugun && bugun.slice(0, 4) === String(y) ? "" : ` ${y}`;
  return `${d}-${OYLAR[m - 1]}${yil}`;
}

export function kunQosh(iso: string, n: number): string {
  const t = new Date(iso + "T00:00:00Z");
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}

/** ISO hafta kuni: 1 = dushanba … 7 = yakshanba */
export function haftaKuni(iso: string): number {
  const d = new Date(iso + "T00:00:00Z").getUTCDay();
  return d === 0 ? 7 : d;
}

export function oyBoshi(iso: string): string { return iso.slice(0, 8) + "01"; }
export function oyOxiri(iso: string): string { return kunQosh(kunQosh(oyBoshi(iso), 32).slice(0, 8) + "01", -1); }

function chiziq(ulush: number, uzun = 10): string {
  const n = Math.max(0, Math.min(uzun, Math.round(ulush * uzun)));
  return "▓".repeat(n) + "░".repeat(uzun - n);
}

function foiz(a: number, b: number): string {
  if (!b) return "";
  const f = Math.round(((a - b) / b) * 100);
  return f > 0 ? `+${f}%` : `${f}%`;
}

/** Xulosalar — hisobotdan va oldingi davr bilan solishtirishdan */
export function xulosalar(h: Hisobot, oldingi?: Hisobot | null, oyPrognoz = false): string[] {
  const x: string[] = [];

  // Hafta kunlari: qaysi kuni ko'p sarflanadi
  const hk = h.hafta_kunlari.filter((k) => k.necha > 0);
  if (hk.length >= 4 && h.rasxod > 0) {
    const max = hk.reduce((a, b) => (b.ortacha > a.ortacha ? b : a));
    const qolgan = hk.filter((k) => k !== max);
    const qolganOrt = qolgan.reduce((s, k) => s + k.jami, 0) / Math.max(1, qolgan.reduce((s, k) => s + k.necha, 0));
    if (max.ortacha > 0 && qolganOrt > 0 && max.ortacha / qolganOrt >= 1.3) {
      x.push(`Eng ko'p — <b>${HAFTA[max.kun].toLowerCase()}</b> kunlari: o'rtacha ${qisqa(max.ortacha)} (boshqa kunlardan ${(max.ortacha / qolganOrt).toFixed(1).replace(".", ",")} barobar ko'p)`);
    }
    const dam = hk.filter((k) => k.kun >= 6), ish = hk.filter((k) => k.kun <= 5);
    const ort = (a: typeof hk) => a.reduce((s, k) => s + k.jami, 0) / Math.max(1, a.reduce((s, k) => s + k.necha, 0));
    if (dam.length && ish.length) {
      const d = ort(dam), i = ort(ish);
      if (d > 0 && i > 0 && Math.abs(d / i - 1) >= 0.25) {
        x.push(`Dam olish kunlari o'rtacha ${qisqa(Math.round(d))}, ish kunlari ${qisqa(Math.round(i))}`);
      }
    }
  }

  // Oldingi davr bilan toifalar
  if (oldingi && oldingi.rasxod > 0 && h.rasxod > 0) {
    const f = foiz(h.rasxod, oldingi.rasxod);
    x.push(`Umumiy rasxod oldingi davrga nisbatan <b>${f}</b> (${qisqa(oldingi.rasxod)} → ${qisqa(h.rasxod)})`);
    const eski = new Map(oldingi.toifalar.map((t) => [t.nom, t.summa]));
    const ozgarish = h.toifalar
      .map((t) => ({ t, eski: eski.get(t.nom) || 0 }))
      .filter((o) => o.t.summa >= h.rasxod * 0.05 && o.eski > 0 && Math.abs(o.t.summa / o.eski - 1) >= 0.25)
      .sort((a, b) => Math.abs(b.t.summa - b.eski) - Math.abs(a.t.summa - a.eski))
      .slice(0, 2);
    for (const o of ozgarish) {
      x.push(`${o.t.belgi} ${esc(o.t.nom)}: ${foiz(o.t.summa, o.eski)} (${qisqa(o.eski)} → ${qisqa(o.t.summa)})`);
    }
    const yangi = h.toifalar.filter((t) => !eski.has(t.nom) && t.summa >= h.rasxod * 0.1).slice(0, 1);
    for (const t of yangi) x.push(`${t.belgi} ${esc(t.nom)} — oldingi davrda yo'q edi, endi ${qisqa(t.summa)}`);
  }

  // Kunlik o'rtacha va oy oxiri prognozi
  if (h.otgan_kunlar > 0 && h.rasxod > 0) {
    const kunlik = Math.round(h.rasxod / h.otgan_kunlar);
    let s = `Kunlik o'rtacha rasxod: ${qisqa(kunlik)}`;
    if (oyPrognoz && h.otgan_kunlar < h.jami_kunlar) s += `. Shu tezlikda oy oxiriga ~<b>${qisqa(kunlik * h.jami_kunlar)}</b>`;
    x.push(s);
  }

  // Jamg'arma
  if (h.daromad > 0) {
    const j = Math.round(((h.daromad - h.rasxod) / h.daromad) * 100);
    x.push(j >= 0 ? `Daromadning <b>${j}%</b> i qoldi` : `⚠️ Rasxod daromaddan ${qisqa(h.rasxod - h.daromad)} ko'p`);
  }

  // Limitlar
  for (const t of h.toifalar) {
    if (!t.limit) continue;
    const u = t.summa / t.limit;
    if (u >= 1) x.push(`🔴 ${t.belgi} ${esc(t.nom)} limiti oshdi: ${qisqa(t.summa)} / ${qisqa(t.limit)}`);
    else if (u >= 0.8) x.push(`🟡 ${t.belgi} ${esc(t.nom)} limitining ${Math.round(u * 100)}% ishlatildi`);
  }

  if (h.eng_katta && h.soni > 3) {
    const e = h.eng_katta;
    x.push(`Eng katta xarajat: ${e.belgi} ${esc(e.izoh || e.toifa)} — ${som(e.summa)} (${sanaMatn(e.sana)})`);
  }
  return x;
}

export function hisobotMatni(sarlavha: string, h: Hisobot, oldingi?: Hisobot | null, opts: { oyPrognoz?: boolean; haftaKunlari?: boolean } = {}): string {
  const q: string[] = [`📊 <b>${esc(sarlavha)}</b>`, ""];
  if (h.soni === 0) {
    q.push("Bu davrda yozuv yo'q.");
    return q.join("\n");
  }
  q.push(`💰 Daromad: <b>${som(h.daromad)}</b>`);
  q.push(`💸 Rasxod: <b>${som(h.rasxod)}</b>`);
  if (h.daromad > 0) q.push(`📈 Farq: <b>${som(h.daromad - h.rasxod)}</b>`);

  if (h.toifalar.length) {
    q.push("", "<b>Pul qayerga ketdi:</b>");
    for (const t of h.toifalar.slice(0, 8)) {
      const u = h.rasxod ? t.summa / h.rasxod : 0;
      q.push(`${t.belgi} ${esc(t.nom)} — ${som(t.summa)} (${Math.round(u * 100)}%)\n<code>${chiziq(u)}</code>`);
    }
    if (h.toifalar.length > 8) {
      const qol = h.toifalar.slice(8).reduce((s, t) => s + t.summa, 0);
      q.push(`… yana ${h.toifalar.length - 8} ta toifa — ${som(qol)}`);
    }
  }
  if (h.daromad_toifalar.length) {
    q.push("", "<b>Daromad manbalari:</b>");
    for (const t of h.daromad_toifalar) q.push(`${t.belgi} ${esc(t.nom)} — ${som(t.summa)}`);
  }

  if (opts.haftaKunlari && h.rasxod > 0) {
    const hk = h.hafta_kunlari.filter((k) => k.necha > 0);
    const max = Math.max(...hk.map((k) => k.ortacha));
    q.push("", "<b>Hafta kunlari (o'rtacha rasxod):</b>");
    for (const k of hk) {
      q.push(`<code>${HAFTA_Q[k.kun]} ${chiziq(max ? k.ortacha / max : 0, 8)}</code> ${qisqa(k.ortacha)}`);
    }
  }

  const x = xulosalar(h, oldingi, opts.oyPrognoz);
  if (x.length) q.push("", "<b>💡 Xulosalar:</b>", ...x.map((s) => "• " + s));
  return q.join("\n");
}
