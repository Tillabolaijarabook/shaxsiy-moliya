// Shaxsiy moliya — Mini App va sayt (PWA) uchun bitta kod.
//  • Telegram ichida: Telegram initData imzosi bilan kiradi
//  • Brauzer / o'rnatilgan ilova: bot bergan havola yoki 6 xonali kod → sessiya tokeni
"use strict";

const API = "https://ngopcjgkpdixdjsyouxv.supabase.co/functions/v1/app-api";
const TOKEN_KALIT = "sm_token";
const tg = window.Telegram && window.Telegram.WebApp;
const MINI = !!(tg && tg.initData);

const OYLAR = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"];
const HAFTA = ["", "dushanba", "seshanba", "chorshanba", "payshanba", "juma", "shanba", "yakshanba"];
const HQ = ["", "Du", "Se", "Ch", "Pa", "Ju", "Sh", "Ya"];
const RANGLAR = ["#4f7cf7", "#f2994a", "#27ae60", "#eb5757", "#9b51e0", "#2d9cdb", "#f2c94c", "#e86fa6",
  "#56ccf2", "#6fcf97", "#bb6bd9", "#828282", "#219653", "#f2785c", "#5b6cff", "#c9a227"];

const S = {
  holat: null,
  tab: "asosiy",
  hisobot: { tur: "oy", sana: null },
  yozuvlar: { oy: null, toifa: null },
  formaTaymer: null,
};

// ───────────────────────── Yordamchilar ─────────────────────────
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const som = (n) => Math.round(Number(n) || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ");
function qisqa(n) {
  n = Number(n) || 0;
  const a = Math.abs(n);
  if (a >= 1e6) return (n / 1e6).toFixed(a % 1e6 === 0 ? 0 : a >= 1e7 ? 1 : 2).replace(/\.?0+$/, "").replace(".", ",") + " mln";
  if (a >= 1e3) return Math.round(n / 1e3) + " ming";
  return String(n);
}
function kunQosh(iso, n) { const t = new Date(iso + "T00:00:00Z"); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); }
function haftaKuni(iso) { const d = new Date(iso + "T00:00:00Z").getUTCDay(); return d === 0 ? 7 : d; }
const oyBoshi = (iso) => iso.slice(0, 8) + "01";
const oyOxiri = (iso) => kunQosh(kunQosh(oyBoshi(iso), 32).slice(0, 8) + "01", -1);
const oyQosh = (iso, n) => { const [y, m] = iso.split("-").map(Number); const t = new Date(Date.UTC(y, m - 1 + n, 1)); return t.toISOString().slice(0, 10); };
const bugun = () => (S.holat && S.holat.bugun) || new Date(Date.now() + 5 * 3600e3).toISOString().slice(0, 10);
function sanaMatn(iso, toliq) {
  if (iso === bugun()) return "Bugun";
  if (iso === kunQosh(bugun(), -1)) return "Kecha";
  const [y, m, d] = iso.split("-").map(Number);
  return `${d}-${OYLAR[m - 1]}${y !== Number(bugun().slice(0, 4)) ? " " + y : ""}${toliq ? ", " + HAFTA[haftaKuni(iso)] : ""}`;
}
const oyNomi = (iso) => { const s = OYLAR[Number(iso.slice(5, 7)) - 1]; return s[0].toUpperCase() + s.slice(1) + " " + iso.slice(0, 4); };
const toifa = (id) => (S.holat?.toifalar || []).find((t) => t.id === id);
const hamyon = (id) => (S.holat?.hamyonlar || []).find((h) => h.id === id);
function rang(toifaId) {
  const i = (S.holat?.toifalar || []).findIndex((t) => t.id === toifaId);
  return RANGLAR[(i < 0 ? 11 : i) % RANGLAR.length];
}
const titra = (tur) => { try { tur === "ok" ? tg.HapticFeedback.notificationOccurred("success") : tur === "xato" ? tg.HapticFeedback.notificationOccurred("error") : tg.HapticFeedback.impactOccurred("light"); } catch {} };

// Mini App va brauzer xotirasi alohida bo'lishi mumkin — kalitlarni ham ajratamiz
const TK = MINI ? TOKEN_KALIT + "_tg" : TOKEN_KALIT;
function tokenOl() { try { return localStorage.getItem(TK); } catch { return null; } }
function tokenQoy(t) { try { t ? localStorage.setItem(TK, t) : localStorage.removeItem(TK); } catch {} }

// Xom so'rov
async function soro(amal, malumot = {}) {
  const sarlavha = { "content-type": "application/json" };
  const tok = tokenOl();
  if (tok) sarlavha.authorization = "Bearer " + tok;
  try {
    const r = await fetch(API, { method: "POST", headers: sarlavha, body: JSON.stringify({ amal, ...malumot }) });
    return await r.json();
  } catch {
    return { ok: false, xato: "Internet bilan aloqa yo'q" };
  }
}

// Mini App: Telegram imzosi bilan seans ochish (bot kodi kerak emas)
async function miniKirish() {
  const j = await soro("kirish", { initData: tg.initData, qurilma: navigator.userAgent });
  if (!j.ok) throw new Error(j.xato || "Kirib bo'lmadi");
  tokenQoy(j.natija.token);
}

// Asosiy so'rov: seans yo'q bo'lsa — kirish, PIN kerak bo'lsa — PIN oynasi, keyin so'rov qayta yuboriladi
async function api(amal, malumot = {}, qayta = true) {
  const j = await soro(amal, malumot);
  if (j.ok) {
    if (j.pin_muddat) S.pinMuddat = Date.parse(j.pin_muddat);
    return j.natija;
  }
  if (j.xato === "kirish_kerak") {
    tokenQoy(null);
    if (MINI && qayta) { await miniKirish(); return api(amal, malumot, false); }
    kirishEkrani();
    throw new Error("Qayta kiring");
  }
  if ((j.xato === "pin_kerak" || j.xato === "pin_yoq") && qayta) {
    await pinSora(j.xato === "pin_yoq" ? "yangi" : "kirit");
    return api(amal, malumot, false);
  }
  throw new Error(j.xato || "Xato");
}

function toast(matn, tugma, amal, ms = 4000) {
  const t = $("#toast");
  t.innerHTML = `<div>${matn}</div>${tugma ? `<button>${esc(tugma)}</button>` : ""}`;
  t.hidden = false;
  if (tugma) t.querySelector("button").onclick = () => { t.hidden = true; amal(); };
  clearTimeout(t._taymer);
  t._taymer = setTimeout(() => (t.hidden = true), ms);
}

// ───────────────────────── Grafiklar ─────────────────────────
function donut(qismlar, markaz) {
  const jami = qismlar.reduce((s, q) => s + q.v, 0) || 1;
  const R = 15.9155, C = 100;
  let siljish = 0;
  const doiralar = qismlar.map((q) => {
    const uz = (q.v / jami) * C;
    const s = `<circle r="${R}" cx="21" cy="21" fill="none" stroke="${q.rang}" stroke-width="6" stroke-dasharray="${Math.max(uz - 0.6, 0.1)} ${C - Math.max(uz - 0.6, 0.1)}" stroke-dashoffset="${-siljish}"/>`;
    siljish += uz;
    return s;
  }).join("");
  return `<div class="donut"><svg viewBox="0 0 42 42"><circle r="${R}" cx="21" cy="21" fill="none" stroke="var(--chiziq)" stroke-width="6"/>${doiralar}</svg>
    <div class="markaz"><div>${markaz}</div></div></div>`;
}

function ustunlar(qiymatlar, { yorliq, ustidan = true, sinf = "", belgilash } = {}) {
  const max = Math.max(...qiymatlar.map((q) => q.v), 1);
  const maxI = qiymatlar.findIndex((q) => q.v === max && max > 0);
  return `<div class="ustunlar ${sinf}">${qiymatlar.map((q, i) => `
    <div class="ustun ${i === maxI ? "max" : ""} ${belgilash && belgilash(q) ? "bugun" : ""}" title="${esc(q.t || "")}: ${som(q.v)}">
      ${ustidan ? `<em>${q.v ? qisqa(q.v).replace(" ming", "k").replace(" mln", "M") : ""}</em>` : ""}
      <i style="height:${(q.v / max) * 100}%"></i>
      ${yorliq ? `<span>${esc(q.y)}</span>` : ""}
    </div>`).join("")}</div>`;
}

function kalendar(boshi, kunlar) {
  const max = Math.max(...kunlar.map((k) => k.rasxod), 1);
  const bosh = haftaKuni(boshi) - 1;
  const oxir = oyOxiri(boshi);
  const xarita = Object.fromEntries(kunlar.map((k) => [k.sana, k.rasxod]));
  let h = HQ.slice(1).map((d) => `<div class="hk">${d}</div>`).join("");
  for (let i = 0; i < bosh; i++) h += `<div class="kun yoq"></div>`;
  for (let s = boshi; s <= oxir; s = kunQosh(s, 1)) {
    const v = xarita[s];
    const kelajak = s > bugun();
    const a = v ? 0.15 + 0.85 * (v / max) : 0;
    const fon = v ? `background: rgba(229,72,77,${a.toFixed(2)}); color: ${a > 0.55 ? "#fff" : "inherit"}` : "";
    h += `<button class="kun ${kelajak ? "kelajak" : ""} ${s === bugun() ? "bugun" : ""}" style="${fon}" data-kun="${s}">
      ${Number(s.slice(8))}${v ? `<small>${qisqa(v).replace(" ming", "k").replace(" mln", "M")}</small>` : ""}</button>`;
  }
  return `<div class="kalendar">${h}</div>
    <div class="izoh-shkala">kam <i style="background:rgba(229,72,77,.2)"></i><i style="background:rgba(229,72,77,.55)"></i><i style="background:rgba(229,72,77,1)"></i> ko'p</div>`;
}

function yozuvQator(y) {
  const t = toifa(y.toifa_id) || {};
  const h = hamyon(y.hamyon_id) || {};
  const r = rang(y.toifa_id);
  return `<button class="qator" data-yozuv="${y.id}">
    <div class="ikon" style="background:${r}22">${esc(t.belgi || "📦")}</div>
    <div class="orta"><b>${esc(y.izoh || t.nom || "")}</b><span>${esc(t.nom || "")} · ${esc(h.nom || "")}</span></div>
    <div class="ong raqam ${y.turi === "daromad" ? "yashil" : ""}">${y.turi === "daromad" ? "+" : "−"}${som(y.summa)}</div>
  </button>`;
}

function yozuvBosilsa(el, royxat) {
  el.querySelectorAll("[data-yozuv]").forEach((b) => b.onclick = () => {
    const y = royxat.find((x) => x.id === Number(b.dataset.yozuv));
    if (y) forma({ ...y });
  });
}

// ───────────────────────── Ekranlar ─────────────────────────
async function yangila() {
  S.holat = await api("holat");
}

function ekran(tab) {
  S.tab = tab;
  document.querySelectorAll("#nav [data-tab]").forEach((b) => b.classList.toggle("faol", b.dataset.tab === tab));
  window.scrollTo(0, 0);
  ({ asosiy: asosiyEkran, hisobot: hisobotEkran, yozuvlar: yozuvlarEkran, limitlar: limitlarEkran })[tab]();
}

function asosiyEkran() {
  const h = S.holat;
  const ism = MINI ? tg.initDataUnsafe?.user?.first_name : "";
  const jamiQ = h.hamyonlar.reduce((s, x) => s + Number(x.qoldiq), 0);
  const top = h.oy.toifalar.slice(0, 5);
  const tez = (h.tez || []).map((k) => {
    const t = toifa(k.toifa_id) || {};
    return `<button class="tez" data-tez="${k.id}"><span class="b">${esc(t.belgi || "⚡")}</span><span class="n">${esc(k.soz)}</span><span class="s">${qisqa(k.oxirgi_summa)}</span></button>`;
  }).join("");

  $("#main").innerHTML = `
    <div class="davr" style="margin-bottom:12px">
      <h2>${ism ? "Salom, " + esc(ism) + " 👋" : "Shaxsiy moliya"}</h2>
      <button class="nav" id="sozlamaBtn" aria-label="Sozlamalar">⚙️</button>
    </div>
    <div id="ornatKarta"></div>
    <div class="karta oy-karta">
      <div class="yorliq">${esc(oyNomi(h.bugun))} · rasxod</div>
      <div class="katta raqam">${som(h.oy.rasxod)} <span class="xira" style="font-size:16px;font-weight:500">so'm</span></div>
      <div class="uchlik">
        <div><span>Bugun</span><b class="raqam">${som(h.oy.bugun_rasxod)}</b></div>
        <div><span>Daromad</span><b class="raqam yashil">${som(h.oy.daromad)}</b></div>
        <div><span>Qoldi</span><b class="raqam ${h.oy.daromad - h.oy.rasxod < 0 ? "qizil" : ""}">${som(h.oy.daromad - h.oy.rasxod)}</b></div>
      </div>
    </div>
    <div class="hamyonlar">
      ${h.hamyonlar.map((x) => `<div class="hamyon"><span>${esc(x.belgi)} ${esc(x.nom)}</span><b class="raqam">${som(x.qoldiq)}</b></div>`).join("")}
      <div class="hamyon"><span>Jami</span><b class="raqam">${som(jamiQ)}</b></div>
    </div>

    <h3>⚡ Tezkor</h3>
    ${tez ? `<div class="tez-grid">${tez}</div>` : `<div class="karta bosh-holat kichik">Ko'p yoziladigan narsalaringiz shu yerda tugma bo'lib chiqadi — bir bosishda yozasiz.</div>`}
    <div class="ikki-btn">
      <button class="btn rasxod" data-yangi="rasxod">📉 Rasxod</button>
      <button class="btn daromad" data-yangi="daromad">📈 Daromad</button>
    </div>

    ${top.length ? `<h3>Bu oy qayerga ketdi</h3>
    <div class="royxat">${top.map((t) => `
      <button class="toifa-qator" data-toifa="${t.id}">
        <div class="yuqori"><span>${esc(t.belgi)} ${esc(t.nom)}</span><b class="raqam">${som(t.summa)}</b></div>
        <div class="bar"><i style="width:${(t.summa / h.oy.rasxod) * 100}%;background:${rang(t.id)}"></i></div>
      </button>`).join("")}</div>` : ""}

    <h3>Oxirgi yozuvlar</h3>
    ${h.oxirgi.length ? `<div class="royxat">${h.oxirgi.map(yozuvQator).join("")}</div>
      <button class="btn" style="margin-top:8px;width:100%" id="hammasi">Hammasini ko'rish →</button>`
      : `<div class="karta bosh-holat">Hali yozuv yo'q. Pastdagi <b>＋</b> tugmasini bosing yoki botga <code>taksi 25000</code> deb yozing.</div>`}
  `;
  const m = $("#main");
  m.querySelectorAll("[data-tez]").forEach((b) => b.onclick = () => {
    const k = h.tez.find((x) => x.id === Number(b.dataset.tez));
    const t = toifa(k.toifa_id);
    titra();
    forma({ turi: t?.turi || "rasxod", summa: k.oxirgi_summa, toifa_id: k.toifa_id, hamyon_id: k.hamyon_id, izoh: k.soz, sana: bugun() });
  });
  m.querySelectorAll("[data-yangi]").forEach((b) => b.onclick = () => forma({ turi: b.dataset.yangi }));
  m.querySelectorAll("[data-toifa]").forEach((b) => b.onclick = () => {
    S.yozuvlar = { oy: oyBoshi(bugun()), toifa: Number(b.dataset.toifa) };
    ekran("yozuvlar");
  });
  yozuvBosilsa(m, h.oxirgi);
  const hb = $("#hammasi");
  if (hb) hb.onclick = () => { S.yozuvlar = { oy: oyBoshi(bugun()), toifa: null }; ekran("yozuvlar"); };
  $("#sozlamaBtn").onclick = sozlamalar;
  ornatKartaChiz();
}

function davrOraliq() {
  const { tur, sana } = S.hisobot;
  if (tur === "oy") {
    const b = oyBoshi(sana), o = oyOxiri(sana);
    const joriy = b === oyBoshi(bugun());
    const ob = oyQosh(b, -1);
    const kun = Number(bugun().slice(8));
    const oldingi = joriy ? [ob, kunQosh(ob, Math.min(kun, Number(oyOxiri(ob).slice(8))) - 1)] : [ob, oyOxiri(ob)];
    return { b, o, joriy, oldingi, nom: oyNomi(b), prognoz: joriy };
  }
  const b = kunQosh(sana, 1 - haftaKuni(sana)), o = kunQosh(b, 6);
  const joriy = b <= bugun() && bugun() <= o;
  const oldingi = [kunQosh(b, -7), joriy ? kunQosh(bugun(), -7) : kunQosh(o, -7)];
  return { b, o, joriy, oldingi, nom: `${sanaMatn(b).replace("Bugun", Number(b.slice(8)) + "-" + OYLAR[Number(b.slice(5, 7)) - 1])} – ${sanaMatn(o)}`, prognoz: false };
}

async function hisobotEkran() {
  if (!S.hisobot.sana) S.hisobot.sana = bugun();
  const d = davrOraliq();
  $("#main").innerHTML = `
    <div class="seg" style="margin-bottom:10px">
      <button data-tur="oy" class="${S.hisobot.tur === "oy" ? "faol" : ""}">Oy</button>
      <button data-tur="hafta" class="${S.hisobot.tur === "hafta" ? "faol" : ""}">Hafta</button>
    </div>
    <div class="davr">
      <button class="nav" id="oldin">‹</button>
      <div class="nom">${esc(d.nom)}</div>
      <button class="nav" id="keyin" ${d.joriy ? "disabled" : ""}>›</button>
    </div>
    <div id="hisobotTana"><div class="yuklanmoqda" style="min-height:40vh"><div class="spinner"></div></div></div>`;
  document.querySelectorAll("[data-tur]").forEach((b) => b.onclick = () => { S.hisobot = { tur: b.dataset.tur, sana: bugun() }; hisobotEkran(); });
  $("#oldin").onclick = () => { S.hisobot.sana = S.hisobot.tur === "oy" ? oyQosh(d.b, -1) : kunQosh(d.b, -7); hisobotEkran(); };
  $("#keyin").onclick = () => { S.hisobot.sana = S.hisobot.tur === "oy" ? oyQosh(d.b, 1) : kunQosh(d.b, 7); hisobotEkran(); };

  let r;
  try { r = await api("hisobot", { boshi: d.b, oxiri: d.o, oldingi: d.oldingi, prognoz: d.prognoz }); }
  catch (e) { $("#hisobotTana").innerHTML = `<div class="karta bosh-holat">${esc(e.message)}</div>`; return; }
  if (S.tab !== "hisobot") return;
  const h = r.h;
  const taqqos = (a, b) => {
    if (!b) return "";
    const f = Math.round(((a - b) / b) * 100);
    return `<span class="${f > 0 ? "qizil" : "yashil"}">${f > 0 ? "▲" : "▼"} ${Math.abs(f)}%</span>`;
  };
  const hk = h.hafta_kunlari.filter((k) => k.necha > 0);

  $("#hisobotTana").innerHTML = h.soni === 0 ? `<div class="karta bosh-holat">Bu davrda yozuv yo'q.</div>` : `
    <div class="karta">
      <div class="uchlik">
        <div><span>Rasxod</span><b class="raqam qizil">${som(h.rasxod)}</b></div>
        <div><span>Daromad</span><b class="raqam yashil">${som(h.daromad)}</b></div>
        <div><span>Farq</span><b class="raqam">${som(h.daromad - h.rasxod)}</b></div>
      </div>
      ${r.oldingi && r.oldingi.rasxod ? `<div class="taqqos xira">Rasxod oldingi davrga nisbatan ${taqqos(h.rasxod, r.oldingi.rasxod)} (${qisqa(r.oldingi.rasxod)} edi)</div>` : ""}
    </div>

    ${h.toifalar.length ? `<h3>Pul qayerga ketdi</h3>
    <div class="karta">
      <div class="donut-blok">
        ${donut(h.toifalar.map((t) => ({ v: Number(t.summa), rang: rang(t.id) })), `<b class="raqam">${qisqa(h.rasxod)}</b><span>rasxod</span>`)}
        <div class="legend">${h.toifalar.slice(0, 7).map((t) => `<div><i style="background:${rang(t.id)}"></i><span>${esc(t.nom)}</span><b class="raqam">${Math.round((t.summa / h.rasxod) * 100)}%</b></div>`).join("")}
          ${h.toifalar.length > 7 ? `<div class="xira"><i></i><span>yana ${h.toifalar.length - 7} ta</span></div>` : ""}</div>
      </div>
    </div>
    <div class="royxat" style="margin-top:10px">${h.toifalar.map((t) => {
      const lim = t.limit && S.hisobot.tur === "oy" ? t.limit : null;
      const w = lim ? Math.min(100, (t.summa / lim) * 100) : (t.summa / h.toifalar[0].summa) * 100;
      const lr = lim ? (t.summa >= lim ? "var(--qizil)" : t.summa >= lim * 0.8 ? "var(--sariq)" : "var(--yashil)") : rang(t.id);
      return `<button class="toifa-qator" data-toifa="${t.id}">
        <div class="yuqori"><span>${esc(t.belgi)} ${esc(t.nom)} <span class="xira kichik">· ${t.soni} ta</span></span><b class="raqam">${som(t.summa)}</b></div>
        <div class="bar"><i style="width:${w}%;background:${lr}"></i></div>
        ${lim ? `<div class="kichik xira" style="margin-top:3px">Limit: ${som(lim)} · ${Math.round((t.summa / lim) * 100)}%</div>` : ""}
      </button>`;
    }).join("")}</div>` : ""}

    ${hk.length >= 2 && h.rasxod > 0 ? `<h3>Hafta kunlari · o'rtacha rasxod</h3>
    <div class="karta">${ustunlar(hk.map((k) => ({ v: Number(k.ortacha), y: HQ[k.kun], t: HAFTA[k.kun] })), { yorliq: true })}</div>` : ""}

    ${S.hisobot.tur === "oy" && h.rasxod > 0 ? `<h3>Kunlar bo'yicha</h3>
    <div class="karta">${kalendar(d.b, h.kunlar)}</div>` : ""}

    ${S.hisobot.tur === "hafta" && h.rasxod > 0 ? `<h3>Kunlar bo'yicha</h3>
    <div class="karta">${ustunlar(h.kunlar.map((k) => ({ v: Number(k.rasxod), y: HQ[haftaKuni(k.sana)], t: k.sana })), { yorliq: true })}</div>` : ""}

    ${r.xulosalar.length ? `<h3>Xulosalar</h3><div class="karta xulosa">${r.xulosalar.map((x) => `<div>${x}</div>`).join("")}</div>` : ""}

    ${h.daromad_toifalar.length ? `<h3>Daromad manbalari</h3>
    <div class="royxat">${h.daromad_toifalar.map((t) => `<div class="qator"><div class="ikon" style="background:#30a46c22">${esc(t.belgi)}</div>
      <div class="orta"><b>${esc(t.nom)}</b><span>${t.soni} ta</span></div><div class="ong raqam yashil">+${som(t.summa)}</div></div>`).join("")}</div>` : ""}
  `;
  const tana = $("#hisobotTana");
  tana.querySelectorAll("[data-toifa]").forEach((b) => b.onclick = () => {
    S.yozuvlar = { oy: S.hisobot.tur === "oy" ? d.b : oyBoshi(d.b), toifa: Number(b.dataset.toifa) };
    ekran("yozuvlar");
  });
  tana.querySelectorAll("[data-kun]").forEach((b) => b.onclick = () => {
    const k = h.kunlar.find((x) => x.sana === b.dataset.kun);
    if (k && (k.rasxod || k.daromad)) toast(`${sanaMatn(k.sana, true)}: rasxod <b>${som(k.rasxod)}</b>${k.daromad ? `, daromad ${som(k.daromad)}` : ""}`);
  });
}

async function yozuvlarEkran() {
  if (!S.yozuvlar.oy) S.yozuvlar.oy = oyBoshi(bugun());
  const b = S.yozuvlar.oy, o = oyOxiri(b);
  const t = S.yozuvlar.toifa ? toifa(S.yozuvlar.toifa) : null;
  $("#main").innerHTML = `
    <div class="davr">
      <button class="nav" id="oldin">‹</button>
      <div class="nom">${esc(oyNomi(b))}</div>
      <button class="nav" id="keyin" ${b >= oyBoshi(bugun()) ? "disabled" : ""}>›</button>
    </div>
    ${t ? `<div class="filtr">${esc(t.belgi)} ${esc(t.nom)} <button id="filtrX">✕</button></div>` : ""}
    <div id="royxatTana"><div class="yuklanmoqda" style="min-height:40vh"><div class="spinner"></div></div></div>`;
  $("#oldin").onclick = () => { S.yozuvlar.oy = oyQosh(b, -1); yozuvlarEkran(); };
  $("#keyin").onclick = () => { S.yozuvlar.oy = oyQosh(b, 1); yozuvlarEkran(); };
  if (t) $("#filtrX").onclick = () => { S.yozuvlar.toifa = null; yozuvlarEkran(); };

  let r;
  try { r = await api("yozuvlar", { boshi: b, oxiri: o, toifa_id: S.yozuvlar.toifa }); }
  catch (e) { $("#royxatTana").innerHTML = `<div class="karta bosh-holat">${esc(e.message)}</div>`; return; }
  if (S.tab !== "yozuvlar") return;
  if (!r.length) { $("#royxatTana").innerHTML = `<div class="karta bosh-holat">Bu oyda yozuv yo'q.</div>`; return; }

  const kunlar = {};
  for (const y of r) (kunlar[y.sana] = kunlar[y.sana] || []).push(y);
  const jamiR = r.filter((y) => y.turi === "rasxod").reduce((s, y) => s + Number(y.summa), 0);
  const jamiD = r.filter((y) => y.turi === "daromad").reduce((s, y) => s + Number(y.summa), 0);
  $("#royxatTana").innerHTML = `
    <div class="karta"><div class="uchlik" style="grid-template-columns:1fr 1fr">
      <div><span>Rasxod · ${r.filter((y) => y.turi === "rasxod").length} ta</span><b class="raqam qizil">${som(jamiR)}</b></div>
      <div><span>Daromad</span><b class="raqam yashil">${som(jamiD)}</b></div>
    </div></div>
    ${Object.entries(kunlar).map(([s, ys]) => {
      const kr = ys.filter((y) => y.turi === "rasxod").reduce((a, y) => a + Number(y.summa), 0);
      return `<div class="kun-sarlavha"><b>${esc(sanaMatn(s, true))}</b>${kr ? `<span class="raqam">−${som(kr)}</span>` : ""}</div>
        <div class="royxat">${ys.map(yozuvQator).join("")}</div>`;
    }).join("")}`;
  yozuvBosilsa($("#royxatTana"), r);
}

function limitlarEkran() {
  const h = S.holat;
  const sarf = Object.fromEntries(h.oy.toifalar.map((t) => [t.id, Number(t.summa)]));
  const rasxodT = h.toifalar.filter((t) => t.turi === "rasxod");
  const limitli = rasxodT.filter((t) => t.oylik_limit);
  const qator = (t) => {
    const s = sarf[t.id] || 0, l = t.oylik_limit;
    const f = l ? s / l : 0;
    const r = !l ? rang(t.id) : f >= 1 ? "var(--qizil)" : f >= 0.8 ? "var(--sariq)" : "var(--yashil)";
    return `<div class="limit-qator">
      <div class="ikon" style="font-size:20px">${esc(t.belgi)}</div>
      <div class="orta">
        <div class="yuqori"><span>${esc(t.nom)}</span><span class="raqam ${f >= 1 ? "qizil" : ""}">${som(s)}${l ? ` / ${qisqa(l)}` : ""}</span></div>
        ${l ? `<div class="bar"><i style="width:${Math.min(100, f * 100)}%;background:${r}"></i></div>
          <div class="kichik xira" style="margin-top:3px">${f >= 1 ? `Limitdan ${som(s - l)} oshdi` : `Yana ${som(l - s)} qoldi · ${Math.round(f * 100)}%`}</div>` : ""}
      </div>
      <button class="tahr" data-limit="${t.id}">${l ? "O'zgartirish" : "+ Limit"}</button>
    </div>`;
  };
  $("#main").innerHTML = `
    <h2 style="margin:4px 4px 2px">🎯 Oylik limitlar</h2>
    <div class="xira kichik" style="margin:0 4px">${esc(oyNomi(bugun()))} · 80% va 100% ga yetganda bot ogohlantiradi</div>
    ${limitli.length ? `<h3>Limit qo'yilganlar</h3><div class="royxat">${limitli.map(qator).join("")}</div>` : ""}
    <h3>${limitli.length ? "Boshqa toifalar" : "Toifalar"}</h3>
    <div class="royxat">${rasxodT.filter((t) => !t.oylik_limit).map(qator).join("")}</div>`;
  $("#main").querySelectorAll("[data-limit]").forEach((b) => b.onclick = () => limitOyna(toifa(Number(b.dataset.limit))));
}

function limitOyna(t) {
  sheet(`
    <div class="sheet-bosh"><b>${esc(t.belgi)} ${esc(t.nom)} — oylik limit</b><button data-yop>✕</button></div>
    <div class="summa-maydon"><input id="limSumma" inputmode="numeric" placeholder="0" value="${t.oylik_limit ? som(t.oylik_limit) : ""}"><span>so'm</span></div>
    <div class="tez-summalar">${[300000, 500000, 1000000, 2000000, 3000000, 5000000].map((v) => `<button data-v="${v}">${qisqa(v)}</button>`).join("")}</div>
    <div class="saqla-blok">
      <button class="btn urgu" style="width:100%" id="limSaqla">Saqlash</button>
      ${t.oylik_limit ? `<button class="btn xavf" style="width:100%;margin-top:8px" id="limOchir">Limitni olib tashlash</button>` : ""}
    </div>`, (el) => {
    const inp = $("#limSumma", el);
    summaFormat(inp);
    el.querySelectorAll("[data-v]").forEach((b) => b.onclick = () => { inp.value = som(b.dataset.v); });
    const yoz = async (limit) => {
      try {
        await api("limit", { toifa_id: t.id, limit });
        titra("ok"); sheetYop(); await yangila(); ekran(S.tab);
      } catch (e) { toast(esc(e.message)); }
    };
    $("#limSaqla", el).onclick = () => { const v = raqam(inp.value); if (v > 0) yoz(v); };
    const o = $("#limOchir", el);
    if (o) o.onclick = () => yoz(null);
  });
}

// ───────────────────────── Qo'shish / tahrirlash oynasi ─────────────────────────
const raqam = (s) => Number(String(s).replace(/\D/g, "")) || 0;
function summaFormat(inp) {
  inp.addEventListener("input", () => {
    const v = raqam(inp.value);
    inp.value = v ? som(v) : "";
  });
}

function sheet(html, ichida) {
  const s = $("#sheet");
  s.innerHTML = `<div class="tutqich"></div>${html}`;
  s.hidden = false;
  $("#parda").hidden = false;
  document.body.style.overflow = "hidden";
  s.querySelectorAll("[data-yop]").forEach((b) => b.onclick = sheetYop);
  if (MINI) { tg.BackButton.show(); }
  ichida && ichida(s);
}
function sheetYop() {
  $("#sheet").hidden = true;
  $("#parda").hidden = true;
  document.body.style.overflow = "";
  if (MINI) tg.BackButton.hide();
}

function forma(y) {
  const tahrir = !!y.id;
  const f = {
    id: y.id, turi: y.turi || "rasxod", summa: y.summa || 0, izoh: y.izoh || "",
    sana: y.sana || bugun(),
    toifa_id: y.toifa_id, hamyon_id: y.hamyon_id || (S.holat.hamyonlar[0] || {}).id,
  };
  if (!f.toifa_id || toifa(f.toifa_id)?.turi !== f.turi) f.toifa_id = null;

  sheet(`
    <div class="sheet-bosh"><b>${tahrir ? "Yozuvni tahrirlash" : "Yangi yozuv"}</b><button data-yop>✕</button></div>
    ${tahrir ? "" : `<div class="aqlli"><input class="inp" id="aqlli" placeholder="Tez yozing: taksi 25000" autocomplete="off" enterkeyhint="done"></div>
    <div class="aqlli-izoh" id="aqlliIzoh"></div>`}
    <div class="seg turi" id="turiSeg">
      <button data-turi="rasxod">📉 Rasxod</button>
      <button data-turi="daromad">📈 Daromad</button>
    </div>
    <div class="summa-maydon"><input id="summa" inputmode="numeric" placeholder="0" autocomplete="off"><span>so'm</span></div>
    <div class="tez-summalar" id="tezSumma">${[5000, 10000, 20000, 50000, 100000, 200000, 500000].map((v) => `<button data-v="${v}">${qisqa(v)}</button>`).join("")}</div>
    <div class="maydon-nom">Toifa</div><div class="chips" id="toifaChips"></div>
    <div class="maydon-nom">Hamyon</div><div class="chips" id="hamyonChips"></div>
    <div class="maydon-nom">Sana</div><div class="chips" id="sanaChips"></div>
    <div class="maydon-nom">Izoh</div><input class="inp" id="izoh" placeholder="Masalan: taksi uyga" maxlength="200" autocomplete="off">
    <div class="saqla-blok">
      <button class="btn urgu" style="width:100%" id="saqla">✅ ${tahrir ? "Saqlash" : "Tasdiqlash va saqlash"}</button>
      ${tahrir ? `<button class="btn xavf" style="width:100%;margin-top:8px" id="ochir">🗑 O'chirish</button>` : ""}
    </div>`, (el) => {
    const summa = $("#summa", el), izoh = $("#izoh", el);
    summaFormat(summa);

    const chiz = () => {
      el.querySelectorAll("#turiSeg button").forEach((b) => b.classList.toggle("faol", b.dataset.turi === f.turi));
      summa.value = f.summa ? som(f.summa) : "";
      izoh.value = f.izoh;
      $("#toifaChips", el).innerHTML = S.holat.toifalar.filter((t) => t.turi === f.turi)
        .map((t) => `<button class="chip ${t.id === f.toifa_id ? "faol" : ""}" data-t="${t.id}">${esc(t.belgi)} ${esc(t.nom)}</button>`).join("");
      $("#hamyonChips", el).innerHTML = S.holat.hamyonlar
        .map((h) => `<button class="chip ${h.id === f.hamyon_id ? "faol" : ""}" data-h="${h.id}">${esc(h.belgi)} ${esc(h.nom)}</button>`).join("");
      const kunlar = [0, -1, -2].map((n) => kunQosh(bugun(), n));
      const boshqa = !kunlar.includes(f.sana);
      $("#sanaChips", el).innerHTML = kunlar.map((s, i) => `<button class="chip ${s === f.sana ? "faol" : ""}" data-s="${s}">${i === 0 ? "Bugun" : i === 1 ? "Kecha" : sanaMatn(s)}</button>`).join("")
        + `<label class="chip ${boshqa ? "faol" : ""}">📅 <input type="date" id="sanaInp" max="${bugun()}" value="${f.sana}"></label>`;
      el.querySelectorAll("[data-t]").forEach((b) => b.onclick = () => { f.toifa_id = Number(b.dataset.t); titra(); chiz(); });
      el.querySelectorAll("[data-h]").forEach((b) => b.onclick = () => { f.hamyon_id = Number(b.dataset.h); titra(); chiz(); });
      el.querySelectorAll("[data-s]").forEach((b) => b.onclick = () => { f.sana = b.dataset.s; titra(); chiz(); });
      $("#sanaInp", el).onchange = (e) => { if (e.target.value && e.target.value <= bugun()) { f.sana = e.target.value; chiz(); } };
    };
    chiz();

    summa.addEventListener("input", () => (f.summa = raqam(summa.value)));
    izoh.addEventListener("input", () => (f.izoh = izoh.value));
    el.querySelectorAll("#turiSeg button").forEach((b) => b.onclick = () => {
      if (f.turi !== b.dataset.turi) { f.turi = b.dataset.turi; f.toifa_id = null; titra(); chiz(); }
    });
    el.querySelectorAll("#tezSumma [data-v]").forEach((b) => b.onclick = () => { f.summa = Number(b.dataset.v); titra(); chiz(); });

    // "taksi 25000" → maydonlarni o'zi to'ldiradi (bot bilan bir xil o'rganilgan so'zlar)
    const aqlli = $("#aqlli", el);
    if (aqlli) {
      aqlli.addEventListener("input", () => {
        clearTimeout(S.formaTaymer);
        const m = aqlli.value.trim();
        if (m.length < 2) { $("#aqlliIzoh", el).textContent = ""; return; }
        S.formaTaymer = setTimeout(async () => {
          try {
            const r = await api("taxmin", { matn: m });
            if (aqlli.value.trim() !== m) return;
            Object.assign(f, { turi: r.turi, toifa_id: r.toifa_id, hamyon_id: r.hamyon_id, sana: r.sana, izoh: r.izoh || "" });
            if (r.summa) f.summa = r.summa;
            chiz();
            const t = toifa(r.toifa_id);
            $("#aqlliIzoh", el).innerHTML = `✨ ${esc(t?.belgi || "")} ${esc(t?.nom || "")}${r.summa ? ` · ${som(r.summa)}` : ""}${r.kichik_son ? " <i>(ming deb oldim)</i>" : ""}`;
          } catch {}
        }, 450);
      });
      aqlli.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); aqlli.blur(); } });
      if (!y.summa && !y.toifa_id) setTimeout(() => aqlli.focus(), 300);
    }

    const saqlaBtn = $("#saqla", el);
    saqlaBtn.onclick = async () => {
      if (!f.summa) { toast("Summani kiriting"); summa.focus(); titra("xato"); return; }
      if (!f.toifa_id) { toast("Toifani tanlang"); titra("xato"); return; }
      saqlaBtn.disabled = true;
      try {
        if (tahrir) {
          await api("tahrir", f);
          titra("ok"); sheetYop(); toast("✅ O'zgartirildi");
        } else {
          let r = await api("saqla", f);
          if (r.holat === "oxshash") {
            const ha = await tasdiq(`Bugun soat ${r.vaqt} da xuddi shunday yozuv bor. Yana qo'shaymi?`);
            if (!ha) { saqlaBtn.disabled = false; return; }
            r = await api("saqla", { ...f, majburiy: true });
          }
          if (r.holat !== "saqlandi") throw new Error("Saqlanmadi");
          titra("ok"); sheetYop();
          let xabar = `✅ Saqlandi · bugun jami ${som(r.kun_rasxod)}`;
          if (r.toifa_limit) {
            const u = r.toifa_oy_jami / r.toifa_limit;
            if (u >= 1) xabar = `🔴 ${esc(r.toifa)} limiti oshdi: ${qisqa(r.toifa_oy_jami)} / ${qisqa(r.toifa_limit)}`;
            else if (u >= 0.8) xabar = `🟡 ${esc(r.toifa)}: limitning ${Math.round(u * 100)}% ishlatildi`;
          }
          toast(xabar, "Bekor qilish", async () => { await api("ochir", { id: r.yozuv_id }); await yangila(); ekran(S.tab); toast("↩️ Bekor qilindi"); }, 6000);
        }
        await yangila(); ekran(S.tab);
      } catch (e) {
        saqlaBtn.disabled = false; titra("xato"); toast(esc(e.message));
      }
    };
    const ochirBtn = $("#ochir", el);
    if (ochirBtn) ochirBtn.onclick = async () => {
      if (!(await tasdiq("Bu yozuv o'chirilsinmi?"))) return;
      try {
        await api("ochir", { id: f.id });
        titra("ok"); sheetYop();
        toast("🗑 O'chirildi", "Qaytarish", async () => { await api("tikla", { id: f.id }); await yangila(); ekran(S.tab); });
        await yangila(); ekran(S.tab);
      } catch (e) { toast(esc(e.message)); }
    };
  });
}

function tasdiq(matn) {
  return new Promise((res) => {
    if (MINI && tg.showConfirm) { try { tg.showConfirm(matn, res); return; } catch {} }
    res(window.confirm(matn));
  });
}

// ───────────────────────── Telefonga o'rnatish (Android / iPhone / Telegram) ─────────────────────────
let ornatishHodisa = null;
window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); ornatishHodisa = e; if (S.tab === "asosiy") ornatKartaChiz(); });
window.addEventListener("appinstalled", () => { ornatishHodisa = null; toast("✅ Ilova o'rnatildi — bosh ekrandan oching"); ornatKartaChiz(); });
const UA = navigator.userAgent;
const ornatilgan = () => window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const iOS = /iphone|ipad|ipod/i.test(UA) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const android = /android/i.test(UA);
const iosSafari = iOS && /Safari\//.test(UA) && !/CriOS|FxiOS|EdgiOS|OPiOS|YaBrowser|GSA\//.test(UA);
const SAYT = location.origin + location.pathname;
const chromeIntent = `intent://${location.host}${location.pathname}#Intent;scheme=https;package=com.android.chrome;end`;
const ULASHISH = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M12 3v12M8 7l4-4 4 4"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/></svg>`;

function tgUyEkrani() {
  return MINI && typeof tg.addToHomeScreen === "function" && tg.isVersionAtLeast && tg.isVersionAtLeast("8.0");
}

// O'rnatish bo'yicha yo'riqnoma va tugmalar (qurilma va brauzerga qarab)
function ornatishBlok() {
  if (MINI) {
    if (tgUyEkrani()) return `
      <div class="kichik xira">Bosh ekranda <b>Moliya</b> belgisi paydo bo'ladi — bosganda shu ilova Telegram orqali ochiladi (Android va iPhone).</div>
      <button class="btn urgu" style="width:100%;margin-top:10px" data-ornat="tg">📲 Bosh ekranga qo'shish</button>`;
    return `<div class="kichik xira">Telegram'ni yangilang yoki botga <b>/sayt</b> yozib, saytni telefonga o'rnating.</div>`;
  }
  if (ornatilgan()) return `<div class="kichik">✅ Ilova o'rnatilgan.</div>`;
  if (iOS && !iosSafari) return `
    <div class="kichik"><b>⚠️ Sayt Safari'da ochilmagan.</b> iPhone'da ilovani faqat <b>Safari</b> orqali o'rnatish mumkin.</div>
    <div class="kichik xira" style="margin-top:6px">Telegram ichida ochilgan bo'lsa — pastdagi <b>🧭</b> (Safari) belgisini bosing. Yoki havolani nusxalab, Safari manzil qatoriga qo'ying.</div>
    <button class="btn urgu" style="width:100%;margin-top:10px" data-ornat="nusxa">🔗 Havolani nusxalash</button>`;
  if (iOS) return `
    <div class="kichik">1) Pastdagi <b>Ulashish</b> ${ULASHISH} tugmasini bosing<br>
      2) Ro'yxatni pastga suring → <b>«На экран "Домой"»</b> / <b>«Add to Home Screen»</b><br>
      3) <b>«Добавить»</b> → bosh ekrandagi <b>Moliya</b>ni oching</div>
    <div class="kichik xira" style="margin-top:6px">O'rnatilgan ilovada bir marta botdagi kod, keyin PIN so'raladi.</div>`;
  if (ornatishHodisa) return `
    <div class="kichik xira">Bosh ekranga alohida ilova bo'lib qo'shiladi.</div>
    <button class="btn urgu" style="width:100%;margin-top:10px" data-ornat="prompt">📲 O'rnatish</button>`;
  if (android) return `
    <div class="kichik">Chrome menyusi <b>⋮</b> → <b>«Ilovani o'rnatish»</b> / <b>«Установить приложение»</b> yoki <b>«Добавить на главный экран»</b>.</div>
    <div class="kichik xira" style="margin-top:6px">Bunday band ko'rinmasa — sayt Telegram ichida yoki boshqa brauzerda ochilgan. Chrome'da oching:</div>
    <a class="btn urgu" style="width:100%;margin-top:10px;text-decoration:none" href="${chromeIntent}">🌐 Chrome'da ochish</a>`;
  return `<div class="kichik">Brauzer manzil qatoridagi <b>o'rnatish</b> belgisini yoki menyudagi <b>«Ilovani o'rnatish»</b> ni bosing.</div>`;
}

function ornatishTugmalari(el, keyin) {
  el.querySelectorAll("[data-ornat]").forEach((b) => b.onclick = async () => {
    const t = b.dataset.ornat;
    if (t === "tg") {
      try { tg.addToHomeScreen(); } catch { toast("Telegram'ni yangilang"); }
    } else if (t === "prompt" && ornatishHodisa) {
      ornatishHodisa.prompt();
      await ornatishHodisa.userChoice;
      ornatishHodisa = null;
    } else if (t === "nusxa") {
      try { await navigator.clipboard.writeText(SAYT); toast("🔗 Nusxalandi. Safari'ni ochib, manzil qatoriga qo'ying"); }
      catch { window.prompt("Havolani nusxalang:", SAYT); }
    }
    keyin && keyin();
  });
}

const YOPILGAN = "sm_ornat_yopildi";
function ornatKartaChiz() {
  const joy = $("#ornatKarta");
  if (!joy) return;
  let yopilgan = false;
  try { yopilgan = localStorage.getItem(YOPILGAN) === "1"; } catch {}
  const chiz = () => {
    joy.innerHTML = `<div class="karta" style="margin-bottom:10px">
      <div class="davr" style="margin:0 0 6px"><b>📲 Telefonga o'rnating</b><button class="yop-x" data-yop-ornat aria-label="Yopish">✕</button></div>
      ${ornatishBlok()}</div>`;
    ornatishTugmalari(joy, ornatKartaChiz);
    joy.querySelector("[data-yop-ornat]").onclick = () => { try { localStorage.setItem(YOPILGAN, "1"); } catch {} joy.innerHTML = ""; };
  };
  if (yopilgan) { joy.innerHTML = ""; return; }
  if (MINI) {
    if (!tgUyEkrani() || typeof tg.checkHomeScreenStatus !== "function") { joy.innerHTML = ""; return; }
    try { tg.checkHomeScreenStatus((h) => { if (h === "missing") chiz(); else joy.innerHTML = ""; }); } catch { joy.innerHTML = ""; }
    return;
  }
  if (ornatilgan()) { joy.innerHTML = ""; return; }
  chiz();
}

// ───────────────────────── PIN ─────────────────────────
let pinVaada = null;

// rejim: "kirit" — PIN bilan ochish; "yangi" — birinchi marta PIN o'ylab topish; "ozgartir" — yangi PIN
function pinSora(rejim = "kirit") {
  if (pinVaada) return pinVaada;
  pinVaada = new Promise((tayyor) => {
    sheetYop();
    const oyna = document.createElement("div");
    oyna.id = "pinOyna";
    document.body.appendChild(oyna);
    let birinchi = null, kiritilgan = "", band = false;

    const sarlavha = () => rejim === "kirit" ? "PIN kodni kiriting"
      : birinchi ? "PIN'ni qayta kiriting" : rejim === "ozgartir" ? "Yangi PIN o'ylab toping" : "4 xonali PIN o'ylab toping";
    const izoh = () => rejim === "kirit" ? "Seans 1 soat ochiq turadi"
      : birinchi ? "Tasdiqlash uchun" : "Ilovaga kirishda (1 soatda bir) so'raladi";

    oyna.innerHTML = `
      <div class="pin-ichi">
        <img class="logo" src="img/icon.svg" alt="">
        <h2 id="pinSar"></h2>
        <div class="xira kichik" id="pinIzoh"></div>
        <div class="pin-nuqtalar" id="pinNuqta">${"<i></i>".repeat(4)}</div>
        <div class="pin-xato" id="pinXato"></div>
        <div class="pin-klav">
          ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button data-n="${n}">${n}</button>`).join("")}
          <span></span><button data-n="0">0</button><button data-n="del" aria-label="O'chirish">⌫</button>
        </div>
        <div class="pin-past">
          ${rejim === "kirit" ? `<span class="xira kichik">PIN esdan chiqdimi? Botga <b>/pin</b> yozing</span>` : ""}
          ${rejim === "ozgartir" ? `<button class="havola-btn" id="pinBekor">Bekor qilish</button>` : ""}
          ${!MINI && rejim !== "ozgartir" ? `<button class="havola-btn" id="pinChiq">Chiqish</button>` : ""}
        </div>
      </div>`;
    const chiz = () => {
      $("#pinSar", oyna).textContent = sarlavha();
      $("#pinIzoh", oyna).textContent = izoh();
      oyna.querySelectorAll("#pinNuqta i").forEach((n, i) => n.classList.toggle("tola", i < kiritilgan.length));
    };
    const xato = (m) => {
      $("#pinXato", oyna).textContent = m;
      const n = $("#pinNuqta", oyna);
      n.classList.remove("silkin"); void n.offsetWidth; n.classList.add("silkin");
      titra("xato");
      kiritilgan = ""; chiz();
    };
    const klav = (e) => {
      if (/^\d$/.test(e.key)) bos(e.key);
      else if (e.key === "Backspace") bos("del");
    };
    const yop = () => { document.removeEventListener("keydown", klav); oyna.remove(); pinVaada = null; };
    const tugat = () => { yop(); tayyor(); };
    const yubor = async () => {
      band = true;
      try {
        if (rejim === "kirit") {
          const j = await soro("pin_kirit", { pin: kiritilgan });
          if (j.ok) { S.pinMuddat = Date.parse(j.natija.pin_muddat); titra("ok"); return tugat(); }
          if (j.xato === "pin_yoq") { rejim = "yangi"; kiritilgan = ""; $("#pinXato", oyna).textContent = ""; return chiz(); }
          if (j.xato === "kirish_kerak") {
            tokenQoy(null);
            if (MINI) { await miniKirish(); return xato("Qaytadan kiriting"); }
            yop(); return kirishEkrani();
          }
          return xato(j.xato);
        }
        if (!birinchi) { birinchi = kiritilgan; kiritilgan = ""; $("#pinXato", oyna).textContent = ""; return chiz(); }
        if (birinchi !== kiritilgan) { birinchi = null; return xato("PIN'lar mos kelmadi. Qaytadan o'ylab toping."); }
        const j = await soro("pin_ornat", { pin: kiritilgan });
        if (j.ok) { S.pinMuddat = Date.parse(j.natija.pin_muddat); titra("ok"); toast("🔐 PIN saqlandi"); return tugat(); }
        birinchi = null;
        if (j.xato === "pin_kerak") { rejim = "kirit"; return xato("Avval joriy PIN'ni kiriting"); }
        return xato(j.xato || "Xato");
      } catch (e) { xato(e.message); }
      finally { band = false; }
    };
    const bos = (n) => {
      if (band) return;
      if (n === "del") { kiritilgan = kiritilgan.slice(0, -1); return chiz(); }
      if (kiritilgan.length >= 4) return;
      kiritilgan += n; titra(); chiz();
      if (kiritilgan.length === 4) setTimeout(yubor, 120);
    };
    oyna.querySelectorAll("[data-n]").forEach((b) => b.onclick = () => bos(b.dataset.n));
    document.addEventListener("keydown", klav);
    const bek = $("#pinBekor", oyna);
    if (bek) bek.onclick = tugat;
    const ch = $("#pinChiq", oyna);
    if (ch) ch.onclick = async () => { await soro("chiqish"); tokenQoy(null); yop(); kirishEkrani(); };
    chiz();
  });
  return pinVaada;
}

// 1 soat o'tgach — qayta PIN (ilova ochiq turgan yoki fonga ketib qaytgan bo'lsa ham)
function muddatTekshir() {
  if (S.pinMuddat && Date.now() > S.pinMuddat && !pinVaada && tokenOl()) {
    S.pinMuddat = null;
    pinSora("kirit").then(() => yangila().then(() => ekran(S.tab))).catch(() => {});
  }
}
document.addEventListener("visibilitychange", () => { if (!document.hidden) muddatTekshir(); });
setInterval(muddatTekshir, 20000);

// ───────────────────────── Sozlamalar ─────────────────────────
function sozlamalar() {
  const gacha = S.pinMuddat ? new Date(S.pinMuddat).toTimeString().slice(0, 5) : "";
  sheet(`
    <div class="sheet-bosh"><b>⚙️ Sozlamalar</b><button data-yop>✕</button></div>
    <div class="karta">
      <b>📲 Telefonga o'rnatish</b>
      <div style="margin-top:6px">${ornatishBlok()}</div>
    </div>
    <div class="karta">
      <b>🔐 Xavfsizlik</b>
      <div class="kichik xira" style="margin-top:4px">Ilova 1 soat PIN'siz ochiq turadi, keyin yana PIN so'raydi.${gacha ? ` Hozirgi seans soat ${gacha} gacha.` : ""}</div>
      <div class="ikki-btn">
        <button class="btn" id="qulfBtn">🔒 Qulflash</button>
        <button class="btn" id="pinOzgBtn">🔑 PIN'ni o'zgartirish</button>
      </div>
    </div>
    <div class="karta">
      <b>🤖 Bot buyruqlari</b>
      <div class="kichik xira" style="margin-top:4px">/oy — hisobot · /takroriy — har oylik to'lovlar · /soat 21 — kunlik xulosa vaqti · /qoldiq karta 500000 — hamyon qoldig'i · /pin — PIN'ni tiklash</div>
    </div>
    ${MINI ? "" : `<button class="btn xavf" style="width:100%;margin-top:12px" id="chiqish">Chiqish</button>`}
  `, (el) => {
    ornatishTugmalari(el, sheetYop);
    $("#qulfBtn", el).onclick = async () => {
      await soro("qulfla");
      S.pinMuddat = null;
      await pinSora("kirit");
      ekran(S.tab);
    };
    $("#pinOzgBtn", el).onclick = () => pinSora("ozgartir");
    const c = $("#chiqish", el);
    if (c) c.onclick = async () => {
      if (!(await tasdiq("Bu qurilmadan chiqilsinmi? Keyingi kirishda botdagi kod kerak bo'ladi."))) return;
      await soro("chiqish");
      tokenQoy(null); sheetYop(); kirishEkrani();
    };
  });
}

// ───────────────────────── Kirish (sayt, birinchi marta) ─────────────────────────
function kirishEkrani(xato) {
  $("#nav").hidden = true;
  $("#main").innerHTML = `
    <div class="xato-blok" style="padding-top:32px;padding-bottom:20px">
      <img class="logo" src="img/icon.svg" alt="">
      <h2 style="margin:12px 0 4px">Shaxsiy moliya</h2>
      <div class="xira">Birinchi kirish: botga <b>/sayt</b> yozing va 6 xonali kodni kiriting.<br>Keyingi safar — faqat 4 xonali PIN.</div>
    </div>
    <div class="karta">
      <div class="maydon-nom" style="margin-top:0">Botdagi kod</div>
      <input class="inp" id="kod" inputmode="numeric" maxlength="6" placeholder="••••••" autocomplete="one-time-code"
        style="font-size:28px;text-align:center;letter-spacing:.4em;font-weight:700">
      <div class="aqlli-izoh qizil" id="kodXato">${esc(xato || "")}</div>
      <button class="btn urgu" style="width:100%;margin-top:6px" id="kirBtn">Kirish</button>
    </div>
    <div class="karta"><b>📲 Telefonga o'rnatish</b><div style="margin-top:6px">${ornatishBlok()}</div></div>`;
  ornatishTugmalari($("#main"));
  const inp = $("#kod"), btn = $("#kirBtn");
  const kir = async () => {
    const kod = inp.value.replace(/\D/g, "");
    if (kod.length !== 6) { $("#kodXato").textContent = "6 xonali kodni kiriting"; return; }
    btn.disabled = true;
    const j = await soro("kirish", { kod, qurilma: navigator.userAgent });
    if (!j.ok) { $("#kodXato").textContent = j.xato; btn.disabled = false; return; }
    tokenQoy(j.natija.token);
    await pinSora(j.natija.pin_bor ? "kirit" : "yangi");
    boshla();
  };
  inp.addEventListener("input", () => { inp.value = inp.value.replace(/\D/g, "").slice(0, 6); if (inp.value.length === 6) kir(); });
  btn.onclick = kir;
}

// ───────────────────────── Ishga tushirish ─────────────────────────
async function boshla() {
  $("#nav").hidden = false;
  $("#main").innerHTML = `<div class="yuklanmoqda"><div class="spinner"></div></div>`;
  try {
    await yangila();
    ekran(S.tab);
  } catch (e) {
    if (e.message === "Qayta kiring") return;
    $("#main").innerHTML = `<div class="xato-blok"><div class="e">😕</div><p>${esc(e.message)}</p><button class="btn urgu" id="qayta">Qayta urinish</button></div>`;
    $("#qayta").onclick = boshla;
  }
}

(async function () {
  if (MINI) {
    document.documentElement.setAttribute("data-tg", "");
    tg.ready();
    tg.expand();
    try { tg.disableVerticalSwipes && tg.disableVerticalSwipes(); } catch {}
    tg.BackButton.onClick(sheetYop);
    try { tg.onEvent("homeScreenAdded", () => { toast("✅ Bosh ekranga qo'shildi"); ornatKartaChiz(); }); } catch {}
  }
  document.querySelectorAll("#nav [data-tab]").forEach((b) => b.onclick = () => { titra(); ekran(b.dataset.tab); });
  $("#qoshBtn").onclick = () => { titra(); forma({ turi: "rasxod" }); };
  $("#parda").onclick = sheetYop;

  if ("serviceWorker" in navigator && !MINI) navigator.serviceWorker.register("sw.js").catch(() => {});

  if (MINI) {
    if (!tokenOl()) {
      try { await miniKirish(); }
      catch (e) {
        $("#nav").hidden = true;
        $("#main").innerHTML = `<div class="xato-blok"><div class="e">⛔</div><p>${esc(e.message)}</p></div>`;
        return;
      }
    }
  } else {
    // Bot bergan havola: ...#kirish=<token>
    const m = location.hash.match(/kirish=([a-f0-9]{64})/);
    if (m) {
      history.replaceState(null, "", location.pathname);
      const j = await soro("kirish", { havola: m[1], qurilma: navigator.userAgent });
      if (!j.ok) return kirishEkrani(j.xato);
      tokenQoy(j.natija.token);
    }
    if (!tokenOl()) return kirishEkrani();
  }
  boshla();
})();
