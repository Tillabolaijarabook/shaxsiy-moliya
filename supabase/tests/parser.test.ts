// Ishga tushirish: node supabase/tests/parser.test.ts
import { tahlil, som, qisqa } from "../functions/_shared/parser.ts";
import assert from "node:assert/strict";

const hozir = new Date("2026-12-02T10:00:00Z"); // Toshkent: 15:00, 2-dekabr
const t = (m: string) => tahlil(m, hozir);
let n = 0;
function ok(nom: string, fn: () => void) { fn(); n++; console.log("ok ", nom); }

ok("taksi 25000", () => { const r = t("taksi 25000"); assert.equal(r.summa, 25000); assert.equal(r.izoh, "taksi"); assert.equal(r.sana, "2026-12-02"); });
ok("obed 45k", () => assert.equal(t("obed 45k").summa, 45000));
ok("obed 45 (kichik son)", () => { const r = t("obed 45"); assert.equal(r.summa, 45000); assert.equal(r.kichik_son, true); });
ok("+3 mln oylik", () => { const r = t("+3 mln oylik"); assert.equal(r.summa, 3000000); assert.equal(r.turi, "daromad"); assert.equal(r.izoh, "oylik"); });
ok("oylik 5 mln", () => assert.equal(t("oylik 5 mln").summa, 5000000));
ok("1.5 mln ijara", () => { const r = t("1.5 mln ijara"); assert.equal(r.summa, 1500000); assert.equal(r.izoh, "ijara"); });
ok("2,5mln", () => assert.equal(t("mashina 2,5mln").summa, 2500000));
ok("bozor 150 000", () => { const r = t("bozor 150 000"); assert.equal(r.summa, 150000); assert.equal(r.izoh, "bozor"); });
ok("1 250 000 so'm", () => { const r = t("telefon 1 250 000 so'm"); assert.equal(r.summa, 1250000); assert.equal(r.izoh, "telefon"); });
ok("kecha benzin 200 ming", () => { const r = t("kecha benzin 200 ming"); assert.equal(r.summa, 200000); assert.equal(r.sana, "2026-12-01"); assert.equal(r.izoh, "benzin"); });
ok("o'tgan kuni", () => assert.equal(t("o'tgan kuni non 5000").sana, "2026-11-30"));
ok("25.11 sana", () => { const r = t("25.11 dori 80000"); assert.equal(r.sana, "2026-11-25"); assert.equal(r.summa, 80000); });
ok("kelajak sana → o'tgan yil", () => assert.equal(t("20.12 kino 50000").sana, "2025-12-20"));
ok("kartadan", () => { const r = t("kartadan bozor 150k"); assert.equal(r.hamyon_turi, "karta"); assert.equal(r.izoh, "bozor"); });
ok("click", () => assert.equal(t("internet 100k click").hamyon_turi, "elektron"));
ok("summasiz", () => { const r = t("choy"); assert.equal(r.summa, undefined); assert.equal(r.izoh, "choy"); });
ok("ruscha", () => { const r = t("Такси 30 тыс"); assert.equal(r.summa, 30000); assert.equal(r.izoh, "такси"); });
ok("ko'p so'z", () => { const r = t("Onamga sovg'a gul 300 000"); assert.deepEqual(r.sozlar, ["onamga", "sovga", "gul"]); });
ok("som()", () => assert.equal(som(1250000), "1 250 000"));
ok("qisqa()", () => { assert.equal(qisqa(1250000), "1,25 mln"); assert.equal(qisqa(3000000), "3 mln"); assert.equal(qisqa(45000), "45 ming"); });
console.log(`\n${n} ta sinov o'tdi`);
