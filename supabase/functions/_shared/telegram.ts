// Telegram Mini App initData imzosini tekshirish
// https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
const enc = new TextEncoder();
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const keshlar = new Map<string, CryptoKey>();

async function kalit(token: string): Promise<CryptoKey> {
  let k = keshlar.get(token);
  if (k) return k;
  const k1 = await crypto.subtle.importKey("raw", enc.encode("WebAppData"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sir = await crypto.subtle.sign("HMAC", k1, enc.encode(token));
  k = await crypto.subtle.importKey("raw", sir, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  keshlar.set(token, k);
  return k;
}

function tengmi(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

export async function initDataImzo(
  initData: string, token: string, maxYosh = 7 * 86400, hozir = Date.now() / 1000,
): Promise<{ id: number; first_name?: string } | null> {
  const p = new URLSearchParams(initData);
  const hash = p.get("hash");
  if (!hash || !token) return null;
  const k = await kalit(token);
  const qatorlar = (chiqar: string[]) =>
    [...p.entries()].filter(([n]) => !chiqar.includes(n)).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([n, v]) => `${n}=${v}`).join("\n");
  let ok = false;
  for (const chiqar of [["hash"], ["hash", "signature"]]) {
    if (tengmi(hex(await crypto.subtle.sign("HMAC", k, enc.encode(qatorlar(chiqar)))), hash)) { ok = true; break; }
  }
  if (!ok) return null;
  const vaqt = Number(p.get("auth_date"));
  if (!vaqt || hozir - vaqt > maxYosh) return null;
  try { return JSON.parse(p.get("user") ?? ""); } catch { return null; }
}

/** Sinovlar uchun: initData yaratish (Telegram qanday imzolasa, shunday) */
export async function initDataYasash(maydonlar: Record<string, string>, token: string): Promise<string> {
  const k = await kalit(token);
  const dcs = Object.entries(maydonlar).sort(([a], [b]) => (a < b ? -1 : 1)).map(([n, v]) => `${n}=${v}`).join("\n");
  const hash = hex(await crypto.subtle.sign("HMAC", k, enc.encode(dcs)));
  return new URLSearchParams({ ...maydonlar, hash }).toString();
}
