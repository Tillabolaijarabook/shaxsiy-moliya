// Ishga tushirish: deno test supabase/tests/telegram.test.ts
import { initDataImzo, initDataYasash } from "../functions/_shared/telegram.ts";

const TOKEN = "123456:TEST-token";
const hozir = 1_800_000_000;
const user = JSON.stringify({ id: 111, first_name: "Ega" });
const assert = (s: boolean, m: string) => { if (!s) throw new Error(m); };

Deno.test("to'g'ri imzo qabul qilinadi", async () => {
  const d = await initDataYasash({ auth_date: String(hozir - 60), query_id: "AAA", user }, TOKEN);
  assert((await initDataImzo(d, TOKEN, 7 * 86400, hozir))?.id === 111, "qabul qilinmadi");
});
Deno.test("signature maydoni bo'lsa ham", async () => {
  const d = await initDataYasash({ auth_date: String(hozir - 60), signature: "abc", user }, TOKEN);
  assert((await initDataImzo(d, TOKEN, 7 * 86400, hozir))?.id === 111, "qabul qilinmadi");
});
Deno.test("boshqa token bilan imzolangan — rad", async () => {
  const d = await initDataYasash({ auth_date: String(hozir - 60), user }, "999:boshqa");
  assert((await initDataImzo(d, TOKEN, 7 * 86400, hozir)) === null, "rad etilmadi");
});
Deno.test("user o'zgartirilgan — rad", async () => {
  const d = await initDataYasash({ auth_date: String(hozir - 60), user }, TOKEN);
  const soxta = d.replace(encodeURIComponent('"id":111'), encodeURIComponent('"id":222'));
  assert(soxta !== d, "almashtirish ishlamadi");
  assert((await initDataImzo(soxta, TOKEN, 7 * 86400, hozir)) === null, "rad etilmadi");
});
Deno.test("eskirgan — rad", async () => {
  const d = await initDataYasash({ auth_date: String(hozir - 8 * 86400), user }, TOKEN);
  assert((await initDataImzo(d, TOKEN, 7 * 86400, hozir)) === null, "rad etilmadi");
});
Deno.test("hash yo'q — rad", async () => {
  assert((await initDataImzo(`auth_date=${hozir}&user=${encodeURIComponent(user)}`, TOKEN, 7 * 86400, hozir)) === null, "rad etilmadi");
});
