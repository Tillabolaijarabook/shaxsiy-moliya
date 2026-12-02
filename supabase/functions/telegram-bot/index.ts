// Shaxsiy moliya — Telegram bot (Supabase Edge Function, webhook)
//   POST (Telegram)            → xabar va tugmalar
//   POST ?vazifa=rejali (cron) → kunlik / haftalik / oylik xulosa, takroriy to'lovlar
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import { faqatSumma, norm, qisqa, som, tahlil, toshkentSana } from "../_shared/parser.ts";
import {
  esc, HAFTA, haftaKuni, Hisobot, hisobotMatni, kunQosh, OYLAR, oyBoshi, oyOxiri, sanaMatn,
} from "../_shared/hisobot.ts";

const TOKEN = Deno.env.get("TELEGRAM_BOT_TOKEN") ?? "";
const APP_URL = Deno.env.get("APP_URL") ?? "https://tillabolaijarabook.github.io/shaxsiy-moliya/";
const EGASI = Deno.env.get("TELEGRAM_OWNER_ID") ? Number(Deno.env.get("TELEGRAM_OWNER_ID")) : null;
// Ruxsat etilgan Telegram ID'lar (vergul bilan), ko'pi bilan 2 kishi. Bo'sh bo'lsa — faqat birinchi /start bosgan egasi.
const RUXSAT = (Deno.env.get("TELEGRAM_RUXSAT") ?? "").split(/[\s,;]+/).filter((x) => /^\d+$/.test(x)).map(Number);
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});

// ───────────────────────── Yordamchilar ─────────────────────────
type Tugma = { text: string; callback_data?: string; url?: string; web_app?: { url: string } };
type Klav = Tugma[][];

async function tg(method: string, body: Record<string, unknown>) {
  const r = await fetch(`https://api.telegram.org/bot${TOKEN}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const j = await r.json();
  if (!j.ok && !String(j.description).includes("message is not modified")) console.error(method, j.description);
  return j;
}
const yubor = (chat: number, text: string, klav?: Klav) =>
  tg("sendMessage", { chat_id: chat, text, parse_mode: "HTML", reply_markup: klav ? { inline_keyboard: klav } : undefined });
const tahrir = (chat: number, msg: number, text: string, klav?: Klav) =>
  tg("editMessageText", { chat_id: chat, message_id: msg, text, parse_mode: "HTML", reply_markup: { inline_keyboard: klav ?? [] } });

async function rpc<T = any>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.rpc(fn, args);
  if (error) throw new Error(`${fn}: ${error.message}`);
  return data as T;
}

let _kalit = "";
async function webhookKalit(): Promise<string> {
  if (_kalit) return _kalit;
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("webhook:" + TOKEN));
  _kalit = [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 40);
  return _kalit;
}

interface Foyd { id: number; telegram_id: number; ism: string; kunlik_soat: number; kutish: any }

async function foydalanuvchi(from: { id: number; first_name?: string }): Promise<Foyd | null> {
  const u = await rpc<Foyd | null>("bot_foydalanuvchi", {
    p_tg: from.id, p_ism: from.first_name ?? null, p_egasi: EGASI, p_ruxsat: RUXSAT.length ? RUXSAT : null,
  });
  return u && u.id ? u : null;
}

const kutish = (f: number, k: unknown) => db.from("foydalanuvchilar").update({ kutish: k }).eq("id", f);

// ───────────────────────── Kartochka ─────────────────────────
async function kartaMatni(f: number, q: number, izoh = ""): Promise<{ text: string; klav: Klav } | null> {
  const d = await rpc<any>("qoralama_korinish", { f, q });
  if (!d) return null;
  const bugun = toshkentSana();
  const tur = d.turi === "daromad" ? "📈 <b>Daromad</b>" : "📉 <b>Rasxod</b>";
  const qator = [
    d.manba === "takroriy" ? "🔁 <b>Takroriy to'lov vaqti keldi</b>\n" : "",
    `${tur} · ${d.toifa_belgi ?? ""} ${esc(d.toifa ?? "—")}`,
    d.izoh ? `📝 ${esc(d.izoh)}` : "",
    d.summa ? `💰 <b>${som(d.summa)} so'm</b>` : "💰 Summa: <b>❓</b> — summani yozib yuboring",
    `${d.hamyon_belgi ?? "💳"} ${esc(d.hamyon ?? "—")} · 📅 ${sanaMatn(d.sana, bugun)}`,
    izoh,
  ].filter(Boolean);
  const boshqaTur = d.turi === "daromad" ? "📉 Rasxod" : "📈 Daromad";
  return {
    text: qator.join("\n"),
    klav: [
      [{ text: "✅ Tasdiqlash", callback_data: `ok:${q}` }],
      [
        { text: "📂 Toifa", callback_data: `tl:${q}` },
        { text: "💳 Hamyon", callback_data: `hl:${q}` },
        { text: "📅 Sana", callback_data: `sl:${q}` },
      ],
      [
        { text: "✏️ Summa", callback_data: `sm:${q}` },
        { text: `🔄 ${boshqaTur}`, callback_data: `tt:${q}` },
        { text: "❌ Bekor", callback_data: `no:${q}` },
      ],
    ],
  };
}

async function kartaYubor(u: Foyd, chat: number, q: number, izoh = "") {
  const k = await kartaMatni(u.id, q, izoh);
  if (!k) return;
  const r = await yubor(chat, k.text, k.klav);
  if (r.ok) await rpc("qoralama_ozgartir", { f: u.id, q, maydon: "xabar", qiymat: `${chat}:${r.result.message_id}` });
  const d = await rpc<any>("qoralama_korinish", { f: u.id, q });
  if (d && !d.summa) await kutish(u.id, { tur: "summa", qoralama: q });
}

async function kartaYangila(u: Foyd, chat: number, msg: number, q: number, izoh = "") {
  const k = await kartaMatni(u.id, q, izoh);
  if (!k) return tahrir(chat, msg, "Bu kartochka eskirgan.");
  return tahrir(chat, msg, k.text, k.klav);
}

// ───────────────────────── Xabarlar ─────────────────────────
const YORDAM = `<b>Qanday yozish kerak</b>
Oddiy yozing, men kartochka tayyorlayman — <b>✅ Tasdiqlash</b> ni bossangiz bazaga yoziladi:

• <code>taksi 25000</code>
• <code>obed 45k</code> · <code>obed 45</code> (= 45 000)
• <code>+5 mln oylik</code> — "+" bilan boshlansa daromad
• <code>kecha benzin 200 ming</code> · <code>25.11 dori 80000</code>
• <code>kartadan bozor 150 000</code> — hamyonni ham aytish mumkin
• <code>choy</code> — summasiz: oldingi summani o'zim qo'yaman

Toifani bir marta to'g'rilasangiz, keyingi safar o'zim eslab qolaman.

<b>Buyruqlar</b>
/tez — tez-tez yoziladiganlar (bir bosishda)
/bugun · /hafta · /oy · /otganoy — hisobotlar
/hamyonlar — qoldiqlar
/oxirgi — oxirgi yozuvlar (o'chirish)
/limit — oylik limitlar: <code>/limit kafe 1 mln</code>
/takroriy — har oylik to'lovlar: <code>/takroriy ijara 2 mln 5</code> (har oyning 5-sanasida)
/soat — kunlik xulosa vaqti: <code>/soat 21</code>
/ilova — 📱 ilovani ochish (grafiklar, tezkor tugmalar)
/sayt — brauzerda kirish / telefonga o'rnatish uchun kod
/pin — ilova PIN'ini unutdingizmi? Tozalab, yangisini qo'yasiz`;

const ILOVA_TUGMA: Klav = [[{ text: "📱 Ilovani ochish", web_app: { url: APP_URL } }]];

async function saytKirish(u: Foyd, chat: number) {
  const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
  const kod = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, "0");
  const havola = hex(crypto.getRandomValues(new Uint8Array(32)).buffer);
  const xesh = hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(havola)));
  await rpc("kirish_kodi_yarat", { f: u.id, p_kod: kod, p_havola_xesh: xesh });
  return yubor(chat, [
    "🌐 <b>Saytga kirish</b>",
    "",
    `🔑 Kod: <code>${kod}</code>  (30 daqiqa, bir marta)`,
    "",
    "<b>Android / kompyuter:</b> pastdagi tugmani bosing — sayt ochiladi va o'zi kiradi. Keyin brauzer menyusi ⋮ → «Ilovani o'rnatish».",
    "",
    "<b>iPhone:</b>",
    `1) Safari'da oching: ${APP_URL}`,
    "   (tugma Telegram ichida ochsa — pastdagi 🧭 Safari belgisini bosing)",
    "2) Ulashish ⎋ → «На экран \"Домой\"» → Добавить",
    "3) Bosh ekrandagi «Moliya»ni oching va yuqoridagi kodni kiriting",
    "",
    "🔐 Kirgach 4 xonali PIN o'ylab topasiz. Keyingi safar — faqat PIN (1 soatda bir so'raladi).",
    "📲 Yana oson yo'l: botdagi «📱 Ilova» → ⚙️ → «Bosh ekranga qo'shish» (Telegram orqali ochiladi).",
    "",
    "Kodni hech kimga bermang.",
  ].join("\n"), [[{ text: "🌐 Saytni ochish", url: `${APP_URL}#kirish=${havola}` }]]);
}

async function xabar(m: any) {
  if (m.chat?.type !== "private" || !m.text) return;
  const chat = m.chat.id;
  const u = await foydalanuvchi(m.from);
  if (!u) {
    if (String(m.text).startsWith("/start")) await begonaHaqida(m.from);
    return yubor(chat, "⛔ Bu shaxsiy bot.");
  }
  const matn: string = m.text.trim();

  if (matn.startsWith("/")) {
    await kutish(u.id, null);
    return buyruq(u, chat, matn);
  }

  // Summa kutilayotgan bo'lsa
  if (u.kutish?.tur === "summa") {
    const s = faqatSumma(matn);
    if (s) {
      await kutish(u.id, null);
      const q = u.kutish.qoralama;
      await rpc("qoralama_ozgartir", { f: u.id, q, maydon: "summa", qiymat: String(s) });
      const d = await rpc<any>("qoralama_korinish", { f: u.id, q });
      if (d?.xabar_id) await kartaYangila(u, d.chat_id, d.xabar_id, q);
      else await kartaYubor(u, chat, q);
      return;
    }
    await kutish(u.id, null);
  }

  // Har qatorni alohida yozuv deb olamiz (bir nechta xarajatni birdaniga yuborish mumkin)
  const qatorlar = matn.split("\n").map((s) => s.trim()).filter(Boolean).slice(0, 10);
  for (const qator of qatorlar) {
    const t = tahlil(qator);
    if (!t.summa && !t.izoh) {
      if (qatorlar.length === 1) await yubor(chat, "Tushunmadim 🙂 Masalan: <code>taksi 25000</code>\n/yordam");
      continue;
    }
    const q = await rpc<number>("qoralama_yarat", { f: u.id, p: t });
    const izoh = t.kichik_son ? `<i>(${qator.match(/\d+/)?.[0]} deb yozdingiz — ${som(t.summa)} deb oldim)</i>` : "";
    await kartaYubor(u, chat, q, izoh);
  }
}

// Ro'yxatda yo'q odam /start bossa — egasiga xabar (ikkinchi odamning ID'sini bilib olish uchun ham qulay)
async function begonaHaqida(from: { id: number; first_name?: string; last_name?: string; username?: string }) {
  const { data: ega } = await db.from("foydalanuvchilar").select("telegram_id").order("id").limit(1).maybeSingle();
  if (!ega || ega.telegram_id === from.id) return;
  const ism = [from.first_name, from.last_name].filter(Boolean).join(" ");
  await yubor(ega.telegram_id, [
    "🔔 <b>Botga begona odam kirmoqchi bo'ldi</b>",
    `👤 ${esc(ism)}${from.username ? ` (@${esc(from.username)})` : ""}`,
    `🆔 <code>${from.id}</code>`,
    "",
    "Unga ruxsat berish uchun shu ID'ni GitHub'dagi <code>TELEGRAM_RUXSAT</code> secret'iga qo'shing (vergul bilan, ko'pi bilan 2 ta).",
  ].join("\n"));
}

async function buyruq(u: Foyd, chat: number, matn: string) {
  const [bosh, ...qol] = matn.split(/\s+/);
  const cmd = bosh.slice(1).split("@")[0].toLowerCase();
  const arg = qol.join(" ");
  const bugun = toshkentSana();

  switch (cmd) {
    case "start":
      return yubor(chat, `Assalomu alaykum, ${esc(u.ism ?? "")}! 👋\nMen sizning shaxsiy moliya yordamchingizman.\n\n${YORDAM}`, ILOVA_TUGMA);
    case "ilova":
    case "app":
      return yubor(chat, "📱 Ilova: bosh sahifa, tezkor tugmalar, grafikli hisobotlar va limitlar.", ILOVA_TUGMA);
    case "sayt":
      return saytKirish(u, chat);
    case "pin":
      await rpc("pin_tozala", { f: u.id });
      return yubor(chat, "🔑 PIN tozalandi. Ilovani ochsangiz, yangi 4 xonali PIN o'ylab topishni so'raydi.\nHamma qurilmalardagi seanslar qulflandi.", ILOVA_TUGMA);
    case "yordam":
    case "help":
      return yubor(chat, YORDAM);
    case "bugun":
      return hisobotYubor(u, chat, "Bugun", bugun, bugun);
    case "hafta": {
      const b = kunQosh(bugun, 1 - haftaKuni(bugun));
      return hisobotYubor(u, chat, "Shu hafta", b, bugun, { oldingi: [kunQosh(b, -7), kunQosh(bugun, -7)], haftaKunlari: false });
    }
    case "oy": {
      const b = oyBoshi(bugun), kun = Number(bugun.slice(8));
      const ob = oyBoshi(kunQosh(b, -1));
      const oo = kunQosh(ob, Math.min(kun, Number(oyOxiri(ob).slice(8))) - 1);
      return hisobotYubor(u, chat, `${cap(OYLAR[Number(bugun.slice(5, 7)) - 1])} ${bugun.slice(0, 4)}`, b, oyOxiri(bugun), {
        oldingi: [ob, oo], oyPrognoz: true, haftaKunlari: true,
      });
    }
    case "otganoy": {
      const b = oyBoshi(kunQosh(oyBoshi(bugun), -1));
      const ob = oyBoshi(kunQosh(b, -1));
      return hisobotYubor(u, chat, `${cap(OYLAR[Number(b.slice(5, 7)) - 1])} ${b.slice(0, 4)}`, b, oyOxiri(b), {
        oldingi: [ob, oyOxiri(ob)], haftaKunlari: true,
      });
    }
    case "hamyonlar": {
      const h = await rpc<any[]>("hamyon_qoldiqlari", { f: u.id });
      const jami = h.reduce((s, x) => s + Number(x.qoldiq), 0);
      return yubor(chat, ["💼 <b>Hamyonlar</b>", "", ...h.map((x) => `${x.belgi} ${esc(x.nom)}: <b>${som(x.qoldiq)}</b>`), "", `Jami: <b>${som(jami)}</b>`,
        "", "<i>Boshlang'ich qoldiqni kiritish: /qoldiq naqd 500000</i>"].join("\n"));
    }
    case "qoldiq": {
      const t = tahlil(arg);
      if (!t.hamyon_turi || t.summa == null) return yubor(chat, "Masalan: <code>/qoldiq karta 1 200 000</code> — hozir kartada qancha bor bo'lsa");
      const { data: h } = await db.from("hamyonlar").select("id,nom").eq("foydalanuvchi_id", u.id).eq("turi", t.hamyon_turi).limit(1).single();
      if (!h) return yubor(chat, "Hamyon topilmadi");
      // hozirgi qoldiq = kiritilgan summa bo'lishi uchun boshlang'ichni moslaymiz
      const hl = await rpc<any[]>("hamyon_qoldiqlari", { f: u.id });
      const hozir = Number(hl.find((x) => x.id === h.id)?.qoldiq ?? 0);
      const { data: hh } = await db.from("hamyonlar").select("boshlangich_qoldiq").eq("id", h.id).single();
      await db.from("hamyonlar").update({ boshlangich_qoldiq: Number(hh!.boshlangich_qoldiq) + t.summa - hozir }).eq("id", h.id);
      return yubor(chat, `✅ ${esc(h.nom)}: hozirgi qoldiq ${som(t.summa)} deb belgilandi`);
    }
    case "oxirgi": {
      const { data } = await db.from("yozuvlar").select("id,turi,summa,sana,izoh,toifalar(nom,belgi)")
        .eq("foydalanuvchi_id", u.id).is("ochirilgan", null).order("id", { ascending: false }).limit(10);
      if (!data?.length) return yubor(chat, "Hali yozuv yo'q.");
      const q = data.map((y: any, i: number) =>
        `${i + 1}. ${y.turi === "daromad" ? "📈" : "📉"} ${y.toifalar?.belgi ?? ""} ${esc(y.izoh || y.toifalar?.nom)} — <b>${som(y.summa)}</b> · ${sanaMatn(y.sana, bugun)}`);
      const klav: Klav = [];
      data.forEach((y: any, i: number) => {
        if (i % 5 === 0) klav.push([]);
        klav[klav.length - 1].push({ text: `🗑 ${i + 1}`, callback_data: `ud:${y.id}` });
      });
      return yubor(chat, ["🧾 <b>Oxirgi yozuvlar</b>", "", ...q, "", "<i>O'chirish uchun raqamni bosing</i>"].join("\n"), klav);
    }
    case "tez": {
      const { data } = await db.from("kalit_sozlar").select("id,soz,oxirgi_summa,toifalar(belgi)")
        .eq("foydalanuvchi_id", u.id).gt("ishlatilgan", 0).not("oxirgi_summa", "is", null)
        .order("ishlatilgan", { ascending: false }).limit(12);
      if (!data?.length) return yubor(chat, "Hali tez-tez yoziladigan narsa yo'q. Bir necha marta yozib tasdiqlang — shu yerda chiqadi.");
      const klav: Klav = [];
      data.forEach((k: any, i: number) => {
        if (i % 2 === 0) klav.push([]);
        klav[klav.length - 1].push({ text: `${k.toifalar?.belgi ?? ""} ${k.soz} · ${qisqa(k.oxirgi_summa)}`, callback_data: `tz:${k.id}` });
      });
      return yubor(chat, "⚡ <b>Tez yozish</b> — bosing, kartochka tayyor bo'ladi:", klav);
    }
    case "limit":
      return limitBuyruq(u, chat, arg);
    case "takroriy":
      return takroriyBuyruq(u, chat, arg);
    case "soat": {
      const s = Number(arg);
      if (!arg || !Number.isInteger(s) || s < 0 || s > 23) return yubor(chat, `Kunlik xulosa hozir soat <b>${u.kunlik_soat}:00</b> da keladi.\nO'zgartirish: <code>/soat 22</code>`);
      await db.from("foydalanuvchilar").update({ kunlik_soat: s }).eq("id", u.id);
      return yubor(chat, `✅ Kunlik xulosa endi soat ${s}:00 da keladi`);
    }
    default:
      return yubor(chat, "Bunday buyruq yo'q. /yordam");
  }
}

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

async function hisobotYubor(u: Foyd, chat: number, sarlavha: string, b: string, o: string,
  opts: { oldingi?: [string, string]; oyPrognoz?: boolean; haftaKunlari?: boolean } = {}) {
  const h = await rpc<Hisobot>("hisobot", { f: u.id, boshi: b, oxiri: o });
  const old = opts.oldingi ? await rpc<Hisobot>("hisobot", { f: u.id, boshi: opts.oldingi[0], oxiri: opts.oldingi[1] }) : null;
  return yubor(chat, hisobotMatni(sarlavha, h, old, opts));
}

async function toifaTop(u: Foyd, matn: string) {
  const n = norm(matn);
  if (!n) return null;
  const { data } = await db.from("toifalar").select("id,nom,belgi,turi,oylik_limit").eq("foydalanuvchi_id", u.id).eq("faol", true);
  const toif = (data ?? []) as any[];
  return toif.find((t) => norm(t.nom) === n) ?? toif.find((t) => norm(t.nom).startsWith(n)) ?? toif.find((t) => norm(t.nom).includes(n)) ?? null;
}

async function limitBuyruq(u: Foyd, chat: number, arg: string) {
  if (!arg) {
    const bugun = toshkentSana();
    const h = await rpc<Hisobot>("hisobot", { f: u.id, boshi: oyBoshi(bugun), oxiri: oyOxiri(bugun) });
    const { data } = await db.from("toifalar").select("id,nom,belgi,oylik_limit").eq("foydalanuvchi_id", u.id).not("oylik_limit", "is", null);
    if (!data?.length) return yubor(chat, "Limit qo'yilmagan.\nMasalan: <code>/limit kafe 1 mln</code> — Kafe uchun oyiga 1 mln\nO'chirish: <code>/limit kafe 0</code>");
    const q = data.map((t: any) => {
      const s = h.toifalar.find((x) => x.id === t.id)?.summa ?? 0;
      const f = Math.round((s / t.oylik_limit) * 100);
      return `${f >= 100 ? "🔴" : f >= 80 ? "🟡" : "🟢"} ${t.belgi} ${esc(t.nom)}: ${som(s)} / ${som(t.oylik_limit)} (${f}%)`;
    });
    return yubor(chat, ["🎯 <b>Bu oy limitlar</b>", "", ...q].join("\n"));
  }
  const t = tahlil(arg);
  const nom = t.izoh.replace(/(^|\s)0(?=\s|$)/g, " ").trim();
  const toifa = await toifaTop(u, nom);
  if (!toifa) return yubor(chat, `"${esc(nom)}" toifasi topilmadi. Toifalar: /oy hisobotida ko'rinadi.`);
  const limit = t.summa && t.summa > 0 ? t.summa : null;
  if (/(^|\s)0(\s|$)/.test(arg)) {
    await db.from("toifalar").update({ oylik_limit: null }).eq("id", toifa.id);
    return yubor(chat, `✅ ${toifa.belgi} ${esc(toifa.nom)} — limit olib tashlandi`);
  }
  if (!limit) return yubor(chat, "Summani yozing: <code>/limit kafe 1 mln</code>");
  await db.from("toifalar").update({ oylik_limit: limit }).eq("id", toifa.id);
  return yubor(chat, `✅ ${toifa.belgi} ${esc(toifa.nom)} — oyiga ${som(limit)} so'm. 80% va 100% ga yetganda ogohlantiraman.`);
}

async function takroriyBuyruq(u: Foyd, chat: number, arg: string) {
  if (!arg) {
    const { data } = await db.from("takroriy").select("id,nom,summa,kun,turi").eq("foydalanuvchi_id", u.id).eq("faol", true).order("kun");
    if (!data?.length) return yubor(chat, "Takroriy to'lov yo'q.\nQo'shish: <code>/takroriy ijara 2 mln 5</code> — har oyning 5-sanasida so'rayman\nDaromad: <code>/takroriy +oylik 5 mln 10</code>");
    const klav: Klav = data.map((t: any) => [{ text: `🗑 ${t.nom}`, callback_data: `td:${t.id}` }]);
    return yubor(chat, ["🔁 <b>Takroriy to'lovlar</b>", "",
      ...data.map((t: any) => `• har oyning <b>${t.kun}</b>-sanasi — ${esc(t.nom)}: ${t.turi === "daromad" ? "+" : ""}${som(t.summa)}`),
      "", "<i>Vaqti kelganda tayyor kartochka yuboraman — summa bir xil bo'lsa, faqat tasdiqlaysiz.</i>"].join("\n"), klav);
  }
  const km = arg.match(/\s(\d{1,2})$/);
  const kun = km ? Number(km[1]) : NaN;
  if (!km || kun < 1 || kun > 31) return yubor(chat, "Oxirida sanani yozing: <code>/takroriy ijara 2 mln 5</code>");
  const t = tahlil(arg.slice(0, km.index));
  if (!t.summa || !t.izoh) return yubor(chat, "Nomi va summasini yozing: <code>/takroriy ijara 2 mln 5</code>");
  // Toifa va hamyonni oddiy yozuvdagidek aniqlaymiz
  const q = await rpc<number>("qoralama_yarat", { f: u.id, p: t });
  const d = await rpc<any>("qoralama_korinish", { f: u.id, q });
  await db.from("qoralamalar").delete().eq("id", q);
  await db.from("takroriy").insert({
    foydalanuvchi_id: u.id, nom: t.izoh, turi: d.turi, summa: t.summa, toifa_id: d.toifa_id, hamyon_id: d.hamyon_id, kun,
    // bu oy uchun allaqachon o'tgan bo'lsa — keyingi oydan
    oxirgi_yaratilgan: kun < Number(toshkentSana().slice(8)) ? toshkentSana() : null,
  });
  return yubor(chat, `✅ Har oyning <b>${kun}</b>-sanasida: ${d.toifa_belgi} ${esc(t.izoh)} — ${som(t.summa)}\nVaqti kelganda tayyor kartochka yuboraman.`);
}

// ───────────────────────── Tugmalar ─────────────────────────
async function tugma(cb: any) {
  const chat = cb.message?.chat?.id, msg = cb.message?.message_id;
  const javob = (text?: string) => tg("answerCallbackQuery", { callback_query_id: cb.id, text });
  const u = await foydalanuvchi(cb.from);
  if (!u || !chat) return javob("⛔");
  const [amal, a, b] = String(cb.data).split(":");
  const q = Number(a);
  const bugun = toshkentSana();

  switch (amal) {
    case "ok":
    case "okf": {
      await kutish(u.id, null);
      const r = await rpc<any>("qoralama_tasdiqla", { f: u.id, q, majburiy: amal === "okf" });
      if (r.holat === "summa_yoq") { await kutish(u.id, { tur: "summa", qoralama: q }); return javob("Avval summani yozib yuboring"); }
      if (r.holat === "topilmadi") { await tahrir(chat, msg, "Bu kartochka eskirgan."); return javob(); }
      if (r.holat === "oxshash") {
        const k = await kartaMatni(u.id, q, `\n⚠️ <b>Bugun soat ${r.vaqt} da xuddi shunday yozuv bor.</b> Yana qo'shaymi?`);
        await tahrir(chat, msg, k!.text, [[{ text: "✅ Ha, yana qo'sh", callback_data: `okf:${q}` }, { text: "❌ Yo'q", callback_data: `no:${q}` }]]);
        return javob();
      }
      const eski = cb.message.text?.split("\n").filter((s: string) => !s.startsWith("⚠️") && !s.startsWith("Yana") && !s.startsWith("(")).join("\n") ?? "";
      let qosh = `\n\n📉 Bugungi rasxod: <b>${som(r.kun_rasxod)}</b>`;
      if (r.toifa_limit) {
        const f = r.toifa_oy_jami / r.toifa_limit;
        if (f >= 1) qosh += `\n🔴 <b>${esc(r.toifa)}</b> oylik limiti oshdi: ${som(r.toifa_oy_jami)} / ${som(r.toifa_limit)}`;
        else if (f >= 0.8) qosh += `\n🟡 <b>${esc(r.toifa)}</b>: limitning ${Math.round(f * 100)}% ishlatildi (${som(r.toifa_oy_jami)} / ${som(r.toifa_limit)})`;
      }
      await tahrir(chat, msg, `✅ <b>Saqlandi</b>\n${esc(eski.replace(/^🔁.*\n?/, ""))}${qosh}`,
        [[{ text: "↩️ Bekor qilish", callback_data: `ud:${r.yozuv_id}` }]]);
      return javob("✅ Saqlandi");
    }
    case "no":
      await kutish(u.id, null);
      await db.from("qoralamalar").delete().eq("id", q).eq("foydalanuvchi_id", u.id);
      await tahrir(chat, msg, "❌ Bekor qilindi");
      return javob();
    case "tt": {
      const d = await rpc<any>("qoralama_korinish", { f: u.id, q });
      if (!d) return javob("Eskirgan");
      await rpc("qoralama_ozgartir", { f: u.id, q, maydon: "turi", qiymat: d.turi === "daromad" ? "rasxod" : "daromad" });
      await kartaYangila(u, chat, msg, q);
      return javob();
    }
    case "tl": {
      const d = await rpc<any>("qoralama_korinish", { f: u.id, q });
      if (!d) return javob("Eskirgan");
      const { data } = await db.from("toifalar").select("id,nom,belgi").eq("foydalanuvchi_id", u.id)
        .eq("turi", d.turi).eq("faol", true).order("tartib");
      const klav: Klav = [];
      (data ?? []).forEach((t: any, i: number) => {
        if (i % 2 === 0) klav.push([]);
        klav[klav.length - 1].push({ text: `${t.belgi} ${t.nom}`, callback_data: `ts:${q}:${t.id}` });
      });
      klav.push([{ text: "⬅️ Orqaga", callback_data: `bk:${q}` }]);
      await tg("editMessageReplyMarkup", { chat_id: chat, message_id: msg, reply_markup: { inline_keyboard: klav } });
      return javob("Toifani tanlang");
    }
    case "hl": {
      const { data } = await db.from("hamyonlar").select("id,nom,belgi").eq("foydalanuvchi_id", u.id).eq("faol", true).order("tartib");
      const klav: Klav = (data ?? []).map((h: any) => [{ text: `${h.belgi} ${h.nom}`, callback_data: `hs:${q}:${h.id}` }]);
      klav.push([{ text: "⬅️ Orqaga", callback_data: `bk:${q}` }]);
      await tg("editMessageReplyMarkup", { chat_id: chat, message_id: msg, reply_markup: { inline_keyboard: klav } });
      return javob("Hamyonni tanlang");
    }
    case "sl": {
      const klav: Klav = [
        [0, -1, -2].map((n) => ({ text: n === 0 ? "Bugun" : n === -1 ? "Kecha" : sanaMatn(kunQosh(bugun, n)), callback_data: `ss:${q}:${n}` })),
        [-3, -4, -5, -6].map((n) => ({ text: `${HAFTA[haftaKuni(kunQosh(bugun, n))].slice(0, 3)} ${Number(kunQosh(bugun, n).slice(8))}`, callback_data: `ss:${q}:${n}` })),
        [{ text: "⬅️ Orqaga", callback_data: `bk:${q}` }],
      ];
      await tg("editMessageReplyMarkup", { chat_id: chat, message_id: msg, reply_markup: { inline_keyboard: klav } });
      return javob("Boshqa sana uchun matnda yozing: 25.11 dori 80000");
    }
    case "ts":
      await rpc("qoralama_ozgartir", { f: u.id, q, maydon: "toifa", qiymat: b });
      await kartaYangila(u, chat, msg, q);
      return javob();
    case "hs":
      await rpc("qoralama_ozgartir", { f: u.id, q, maydon: "hamyon", qiymat: b });
      await kartaYangila(u, chat, msg, q);
      return javob();
    case "ss":
      await rpc("qoralama_ozgartir", { f: u.id, q, maydon: "sana", qiymat: kunQosh(bugun, Number(b)) });
      await kartaYangila(u, chat, msg, q);
      return javob();
    case "sm":
      await kutish(u.id, { tur: "summa", qoralama: q });
      return javob("Yangi summani yozib yuboring");
    case "bk":
      await kartaYangila(u, chat, msg, q);
      return javob();
    case "ud": {
      const ok = await rpc<boolean>("yozuv_ochir", { f: u.id, y: q });
      if (cb.message.text?.startsWith("✅ Saqlandi")) {
        await tahrir(chat, msg, ok ? `↩️ <b>Bekor qilindi</b> — yozuv o'chirildi` : "Bu yozuv allaqachon o'chirilgan");
      }
      return javob(ok ? "🗑 O'chirildi" : "Allaqachon o'chirilgan");
    }
    case "tz": {
      const { data: k } = await db.from("kalit_sozlar").select("soz,oxirgi_summa").eq("id", q).eq("foydalanuvchi_id", u.id).single();
      if (!k) return javob("Topilmadi");
      const nq = await rpc<number>("qoralama_yarat", { f: u.id, p: { izoh: k.soz, sozlar: k.soz.split(" "), summa: k.oxirgi_summa } });
      await kartaYubor(u, chat, nq);
      return javob();
    }
    case "td":
      await db.from("takroriy").update({ faol: false }).eq("id", q).eq("foydalanuvchi_id", u.id);
      await tahrir(chat, msg, "🗑 Takroriy to'lov o'chirildi. Ro'yxat: /takroriy");
      return javob();
  }
  return javob();
}

// ───────────────────────── Rejali vazifalar (har 10 daqiqada cron) ─────────────────────────
async function belgila(f: number, ustun: string, bugun: string): Promise<boolean> {
  const { data } = await db.from("foydalanuvchilar").update({ [ustun]: bugun }).eq("id", f)
    .or(`${ustun}.is.null,${ustun}.lt.${bugun}`).select("id");
  return !!data?.length;
}

async function rejali() {
  const hozir = new Date(Date.now() + 5 * 3600_000); // Toshkent
  const soat = hozir.getUTCHours();
  const bugun = toshkentSana();
  const { data: users } = await db.from("foydalanuvchilar").select("*");

  for (const u of (users ?? []) as Foyd[]) {
    if (RUXSAT.length && !RUXSAT.includes(Number(u.telegram_id))) continue;
    const chat = u.telegram_id;
    try {
      if (soat >= 9) {
        // Takroriy to'lovlar
        const tlar = await rpc<any[]>("takroriy_bugun", { f: u.id });
        for (const t of tlar) {
          const q = await rpc<number>("takroriy_qoralama", { f: u.id, tid: t.id });
          if (q) await kartaYubor(u, chat, q);
        }
        // Haftalik (dushanba) — o'tgan hafta
        if (haftaKuni(bugun) === 1 && await belgila(u.id, "oxirgi_haftalik", bugun)) {
          const b = kunQosh(bugun, -7), o = kunQosh(bugun, -1);
          const h = await rpc<Hisobot>("hisobot", { f: u.id, boshi: b, oxiri: o });
          const old = await rpc<Hisobot>("hisobot", { f: u.id, boshi: kunQosh(b, -7), oxiri: kunQosh(o, -7) });
          await yubor(chat, hisobotMatni(`O'tgan hafta: ${sanaMatn(b)} – ${sanaMatn(o)}`, h, old, { haftaKunlari: true }));
        }
        // Oylik (1-sana) — o'tgan oy
        if (bugun.slice(8) === "01" && await belgila(u.id, "oxirgi_oylik", bugun)) {
          const b = oyBoshi(kunQosh(bugun, -1)), o = kunQosh(bugun, -1);
          const ob = oyBoshi(kunQosh(b, -1));
          const h = await rpc<Hisobot>("hisobot", { f: u.id, boshi: b, oxiri: o });
          const old = await rpc<Hisobot>("hisobot", { f: u.id, boshi: ob, oxiri: oyOxiri(ob) });
          await yubor(chat, hisobotMatni(`${cap(OYLAR[Number(b.slice(5, 7)) - 1])} oyi yakuni`, h, old, { haftaKunlari: true }));
        }
      }
      // Kunlik xulosa
      if (soat >= u.kunlik_soat && await belgila(u.id, "oxirgi_kunlik", bugun)) {
        await kunlikXulosa(u, chat, bugun);
      }
    } catch (e) {
      console.error("rejali", u.id, e);
    }
  }
}

async function kunlikXulosa(u: Foyd, chat: number, bugun: string) {
  const h = await rpc<Hisobot>("hisobot", { f: u.id, boshi: bugun, oxiri: bugun });
  const o30 = await rpc<Hisobot>("hisobot", { f: u.id, boshi: kunQosh(bugun, -30), oxiri: kunQosh(bugun, -1) });
  const oy = await rpc<Hisobot>("hisobot", { f: u.id, boshi: oyBoshi(bugun), oxiri: oyOxiri(bugun) });
  const q = [`🌙 <b>Bugungi xulosa</b> · ${sanaMatn(bugun)}, ${HAFTA[haftaKuni(bugun)].toLowerCase()}`, ""];
  if (h.soni === 0) {
    q.push("Bugun hech narsa yozilmadi. Unutgan xarajat yo'qmi? 🙂");
  } else {
    q.push(`💸 Rasxod: <b>${som(h.rasxod)}</b>`);
    if (h.daromad) q.push(`💰 Daromad: <b>${som(h.daromad)}</b>`);
    for (const t of h.toifalar.slice(0, 6)) q.push(`   ${t.belgi} ${esc(t.nom)} — ${som(t.summa)}`);
    const ort = o30.rasxod / 30;
    if (ort > 0 && h.rasxod > 0) {
      const f = Math.round((h.rasxod / ort - 1) * 100);
      q.push("", f > 15 ? `📈 Odatdagidan <b>${f}%</b> ko'p (30 kunlik o'rtacha ${qisqa(Math.round(ort))})`
        : f < -15 ? `📉 Odatdagidan <b>${-f}%</b> kam — zo'r! (o'rtacha ${qisqa(Math.round(ort))})`
        : `Odatdagi darajada (o'rtacha ${qisqa(Math.round(ort))})`);
    }
  }
  q.push("", `🗓 Oy boshidan: rasxod ${som(oy.rasxod)}${oy.daromad ? `, daromad ${som(oy.daromad)}` : ""}`);
  for (const t of oy.toifalar) {
    if (t.limit && t.summa / t.limit >= 0.8) q.push(`${t.summa >= t.limit ? "🔴" : "🟡"} ${t.belgi} ${esc(t.nom)}: ${som(t.summa)} / ${som(t.limit)}`);
  }
  return yubor(chat, q.join("\n"));
}

// ───────────────────────── Kirish nuqtasi ─────────────────────────
Deno.serve(async (req) => {
  const url = new URL(req.url);
  if (req.method !== "POST") return new Response("ok");
  if (url.searchParams.get("vazifa") === "rejali") {
    await rejali();
    return new Response("ok");
  }
  if (req.headers.get("x-telegram-bot-api-secret-token") !== (await webhookKalit())) {
    return new Response("forbidden", { status: 403 });
  }
  try {
    const upd = await req.json();
    if (upd.message) await xabar(upd.message);
    else if (upd.callback_query) await tugma(upd.callback_query);
  } catch (e) {
    console.error(e);
  }
  return new Response("ok");
});
