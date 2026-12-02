// Mini App uchun API. Har so'rov Telegram initData imzosi bilan tekshiriladi (bot tokeni orqali).
// POST { initData, amal, ...malumot }
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import { tahlil, toshkentSana } from "../_shared/parser.ts";
import { Hisobot, xulosalar } from "../_shared/hisobot.ts";
import { initDataImzo } from "../_shared/telegram.ts";

const TOKEN = Deno.env.get("TELEGRAM_BOT_TOKEN") ?? "";
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "POST, OPTIONS",
  "access-control-allow-headers": "content-type, authorization, apikey, x-client-info",
};
const json = (d: unknown, status = 200) =>
  new Response(JSON.stringify(d), { status, headers: { ...CORS, "content-type": "application/json" } });

class Xato extends Error {
  constructor(msg: string, public status = 400) { super(msg); }
}

async function rpc<T = any>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.rpc(fn, args);
  if (error) throw new Error(`${fn}: ${error.message}`);
  return data as T;
}

const enc = new TextEncoder();
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const initDataTekshir = (d: string) => initDataImzo(d, TOKEN);
const RUXSAT = (Deno.env.get("TELEGRAM_RUXSAT") ?? "").split(/[\s,;]+/).filter((x) => /^\d+$/.test(x)).map(Number);
const ruxsatmi = (tgId: number) => !RUXSAT.length || RUXSAT.includes(Number(tgId));

// ───────────────────────── Amallar ─────────────────────────
type Amal = (f: number, d: any) => Promise<unknown>;

const sana = (s: unknown) => {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) throw new Xato("Sana noto'g'ri");
  return s;
};
const son = (s: unknown) => {
  const n = Number(s);
  if (!Number.isFinite(n) || n <= 0 || n > 1e13) throw new Xato("Summa noto'g'ri");
  return Math.round(n);
};

async function egalik(f: number, toifa_id: number, hamyon_id: number) {
  const { data: t } = await db.from("toifalar").select("id,turi").eq("id", toifa_id).eq("foydalanuvchi_id", f).single();
  const { data: h } = await db.from("hamyonlar").select("id").eq("id", hamyon_id).eq("foydalanuvchi_id", f).single();
  if (!t || !h) throw new Xato("Toifa yoki hamyon topilmadi");
  return t.turi as "rasxod" | "daromad";
}

const AMALLAR: Record<string, Amal> = {
  async holat(f) {
    const bugun = toshkentSana();
    const oyB = bugun.slice(0, 8) + "01";
    const [hamyonlar, toifalar, tez, oy, oxirgi] = await Promise.all([
      rpc("hamyon_qoldiqlari", { f }),
      db.from("toifalar").select("id,nom,belgi,turi,oylik_limit,tartib").eq("foydalanuvchi_id", f).eq("faol", true).order("tartib"),
      db.from("kalit_sozlar").select("id,soz,oxirgi_summa,toifa_id,hamyon_id").eq("foydalanuvchi_id", f)
        .gt("ishlatilgan", 0).not("oxirgi_summa", "is", null).order("ishlatilgan", { ascending: false }).limit(12),
      rpc<Hisobot>("hisobot", { f, boshi: oyB, oxiri: bugun }),
      db.from("yozuvlar").select("id,turi,summa,sana,izoh,toifa_id,hamyon_id").eq("foydalanuvchi_id", f)
        .is("ochirilgan", null).order("sana", { ascending: false }).order("id", { ascending: false }).limit(6),
    ]);
    return {
      bugun, hamyonlar, toifalar: toifalar.data, tez: tez.data, oxirgi: oxirgi.data,
      oy: { daromad: oy.daromad, rasxod: oy.rasxod, bugun_rasxod: oy.kunlar.find((k) => k.sana === bugun)?.rasxod ?? 0, toifalar: oy.toifalar },
    };
  },

  async hisobot(f, d) {
    const h = await rpc<Hisobot>("hisobot", { f, boshi: sana(d.boshi), oxiri: sana(d.oxiri) });
    const old = d.oldingi ? await rpc<Hisobot>("hisobot", { f, boshi: sana(d.oldingi[0]), oxiri: sana(d.oldingi[1]) }) : null;
    return { h, oldingi: old ? { daromad: old.daromad, rasxod: old.rasxod } : null, xulosalar: xulosalar(h, old, !!d.prognoz) };
  },

  async yozuvlar(f, d) {
    let q = db.from("yozuvlar").select("id,turi,summa,sana,izoh,toifa_id,hamyon_id,manba").eq("foydalanuvchi_id", f)
      .is("ochirilgan", null).gte("sana", sana(d.boshi)).lte("sana", sana(d.oxiri));
    if (d.toifa_id) q = q.eq("toifa_id", Number(d.toifa_id));
    const { data, error } = await q.order("sana", { ascending: false }).order("id", { ascending: false }).limit(1000);
    if (error) throw error;
    return data;
  },

  // "taksi 25000" → toifa, hamyon, summa taxmini (bazaga yozmaydi)
  async taxmin(f, d) {
    const matn = String(d.matn ?? "").slice(0, 200);
    const t = tahlil(matn);
    const q = await rpc<number>("qoralama_yarat", { f, p: t });
    const k = await rpc<any>("qoralama_korinish", { f, q });
    await db.from("qoralamalar").delete().eq("id", q);
    return { turi: k.turi, summa: k.summa, toifa_id: k.toifa_id, hamyon_id: k.hamyon_id, sana: k.sana, izoh: k.izoh, kichik_son: !!t.kichik_son };
  },

  async saqla(f, d) {
    const summa = son(d.summa);
    const turi = await egalik(f, Number(d.toifa_id), Number(d.hamyon_id));
    const s = sana(d.sana);
    if (s > toshkentSana()) throw new Xato("Kelajakdagi sana bo'lmaydi");
    const { data: q, error } = await db.from("qoralamalar").insert({
      foydalanuvchi_id: f, turi, summa, toifa_id: Number(d.toifa_id), hamyon_id: Number(d.hamyon_id), sana: s,
      izoh: String(d.izoh ?? "").trim().slice(0, 200) || null, manba: "sayt",
    }).select("id").single();
    if (error) throw error;
    const r = await rpc<any>("qoralama_tasdiqla", { f, q: q.id, majburiy: !!d.majburiy });
    if (r.holat !== "saqlandi") await db.from("qoralamalar").delete().eq("id", q.id);
    return r;
  },

  async tahrir(f, d) {
    const summa = son(d.summa);
    const turi = await egalik(f, Number(d.toifa_id), Number(d.hamyon_id));
    const s = sana(d.sana);
    const { data, error } = await db.from("yozuvlar").update({
      turi, summa, toifa_id: Number(d.toifa_id), hamyon_id: Number(d.hamyon_id), sana: s,
      izoh: String(d.izoh ?? "").trim().slice(0, 200) || null,
    }).eq("id", Number(d.id)).eq("foydalanuvchi_id", f).is("ochirilgan", null).select("id");
    if (error) throw error;
    if (!data?.length) throw new Xato("Yozuv topilmadi", 404);
    return { ok: true };
  },

  async ochir(f, d) {
    return { ok: await rpc<boolean>("yozuv_ochir", { f, y: Number(d.id) }) };
  },

  async tikla(f, d) {
    const { data } = await db.from("yozuvlar").update({ ochirilgan: null }).eq("id", Number(d.id)).eq("foydalanuvchi_id", f).select("id");
    return { ok: !!data?.length };
  },

  async limit(f, d) {
    const limit = d.limit ? son(d.limit) : null;
    const { data } = await db.from("toifalar").update({ oylik_limit: limit }).eq("id", Number(d.toifa_id)).eq("foydalanuvchi_id", f).select("id");
    if (!data?.length) throw new Xato("Toifa topilmadi", 404);
    return { ok: true };
  },
};

// ───────────────────────── Kirish nuqtasi ─────────────────────────
async function sha256(t: string) {
  return hex(await crypto.subtle.digest("SHA-256", enc.encode(t)));
}

const tokenOl = (req: Request) => {
  const t = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  return /^[a-f0-9]{64}$/.test(t) ? t : null;
};

// Kirish → sessiya tokeni (token faqat qurilmada, bazada — xeshi). Keyin PIN.
//   Mini App: Telegram initData imzosi;  Sayt: bot bergan 6 xonali kod yoki havola
async function kirish(d: any) {
  const token = hex(crypto.getRandomValues(new Uint8Array(32)).buffer);
  const tokenXesh = await sha256(token);
  const qurilma = String(d.qurilma ?? "").slice(0, 200);
  let f: number;
  if (d.initData) {
    const tg = await initDataTekshir(String(d.initData));
    if (!tg) throw new Xato("Telegram imzosi tekshiruvdan o'tmadi. Ilovani qayta oching.", 401);
    if (!ruxsatmi(tg.id)) throw new Xato("⛔ Bu shaxsiy ilova.", 403);
    const { data: u } = await db.from("foydalanuvchilar").select("id").eq("telegram_id", tg.id).maybeSingle();
    if (!u) throw new Xato("Avval botga /start yozing", 403);
    f = u.id;
    await rpc("sessiya_yarat", { f, p_token_xesh: tokenXesh, p_qurilma: "Telegram · " + qurilma });
  } else {
    const kod = typeof d.kod === "string" && /^\d{6}$/.test(d.kod) ? d.kod : null;
    const havola = typeof d.havola === "string" && /^[a-f0-9]{64}$/.test(d.havola) ? d.havola : null;
    if (!kod && !havola) throw new Xato("Kodni kiriting");
    const r = await rpc<any>("kirish", {
      p_kod: kod, p_havola_xesh: havola ? await sha256(havola) : null, p_token_xesh: tokenXesh, p_qurilma: qurilma,
    });
    if (r.xato) throw new Xato(r.xato, 401);
    f = r.foydalanuvchi_id;
  }
  const { data: u } = await db.from("foydalanuvchilar").select("pin_xesh").eq("id", f).single();
  return { token, pin_bor: !!u?.pin_xesh };
}

interface Seans { f: number; telegram_id: number; pin_bor: boolean; ochiq: boolean; pin_muddat: string | null }

async function seans(req: Request): Promise<{ s: Seans; xesh: string }> {
  const token = tokenOl(req);
  if (!token) throw new Xato("kirish_kerak", 401);
  const xesh = await sha256(token);
  const s = await rpc<Seans | null>("sessiya_holat", { p_token_xesh: xesh });
  if (!s) throw new Xato("kirish_kerak", 401);
  if (!ruxsatmi(s.telegram_id)) throw new Xato("⛔ Bu shaxsiy ilova.", 403);
  return { s, xesh };
}

// PIN natijasidagi xatolarni HTTP holatiga aylantirish
function pinNatija(r: any) {
  if (r.xato === "kirish_kerak") throw new Xato("kirish_kerak", 401);
  if (r.xato === "pin_kerak" || r.xato === "pin_yoq") throw new Xato(r.xato, 423);
  if (r.xato) throw new Xato(r.xato, 400);
  return r;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ xato: "POST kerak" }, 405);
  try {
    const d = await req.json();
    switch (d.amal) {
      case "kirish":
        return json({ ok: true, natija: await kirish(d) });
      case "chiqish": {
        const t = tokenOl(req);
        if (t) await db.from("sessiyalar").delete().eq("token_xesh", await sha256(t));
        return json({ ok: true, natija: {} });
      }
      case "seans": {
        const { s } = await seans(req);
        return json({ ok: true, natija: { pin_bor: s.pin_bor, ochiq: s.ochiq, pin_muddat: s.pin_muddat } });
      }
      case "pin_ornat": {
        const { xesh } = await seans(req);
        return json({ ok: true, natija: pinNatija(await rpc("pin_ornat", { p_token_xesh: xesh, p_pin: String(d.pin ?? "") })) });
      }
      case "pin_kirit": {
        const { xesh } = await seans(req);
        return json({ ok: true, natija: pinNatija(await rpc("pin_kirit", { p_token_xesh: xesh, p_pin: String(d.pin ?? "") })) });
      }
      case "qulfla": {
        const { xesh } = await seans(req);
        await rpc("qulfla", { p_token_xesh: xesh });
        return json({ ok: true, natija: {} });
      }
    }
    // Qolgan hamma amal: seans PIN bilan ochiq bo'lishi shart
    const { s } = await seans(req);
    if (!s.pin_bor) throw new Xato("pin_yoq", 423);
    if (!s.ochiq) throw new Xato("pin_kerak", 423);
    const amal = AMALLAR[String(d.amal)];
    if (!amal) throw new Xato("Noma'lum amal");
    return json({ ok: true, natija: await amal(s.f, d), pin_muddat: s.pin_muddat });
  } catch (e) {
    const status = e instanceof Xato ? e.status : 500;
    if (status === 500) console.error(e);
    return json({ ok: false, xato: e instanceof Xato ? e.message : "Server xatosi" }, status);
  }
});
