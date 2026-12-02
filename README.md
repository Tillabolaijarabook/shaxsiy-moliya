# Shaxsiy moliya

Oylik daromad va xarajatlar hisobi: **Telegram bot** + **Mini App** + telefonga o'rnatiladigan **sayt (PWA)** + **Supabase** bazasi.

* Sayt / ilova: **https://tillabolaijarabook.github.io/shaxsiy-moliya/**
* Telegram ichida: botdagi **📱 Ilova** tugmasi yoki `/ilova`
* Brauzerda yoki o'rnatilgan ilovada kirish: botga `/sayt` → havola yoki 6 xonali kod
Pul qayerga ketyapti, qaysi kunlari ko'p sarflanyapti — hisobot va xulosalar bilan.

```
Telegram ──► Supabase Edge Function (telegram-bot) ──► PostgreSQL (jadvallar + hisobot funksiyalari)
                    ▲
          pg_cron (har 10 daqiqa): kunlik / haftalik / oylik xulosa, takroriy to'lovlar

Mini App / sayt (app/, GitHub Pages) ──► Edge Function (app-api) ──► o'sha baza
   kirish: Telegram initData imzosi  yoki  bot bergan kod → sessiya tokeni (90 kun)

GitHub (main) ──► GitHub Actions: sinovlar → baza migratsiyasi → bot va API joylanadi → webhook, menyu tugmasi
              └─► app/ o'zgarsa: sayt GitHub Pages'ga chiqadi
```

## Bot qanday ishlaydi

Oddiy yozasiz — bot **tayyor kartochka** chiqaradi, **✅ Tasdiqlash** ni bossangiz bazaga yoziladi:

| Yozasiz | Bot tushunadi |
|---|---|
| `taksi 25000` | 📉 Rasxod · 🚕 Transport · 25 000 |
| `obed 45k` yoki `obed 45` | 🍽 Kafe · 45 000 |
| `+5 mln oylik` | 📈 Daromad · 💼 Oylik · 5 000 000 |
| `kecha benzin 200 ming` | ⛽ Avto · 200 000 · kechagi sana |
| `25.11 dori 80000` | 💊 Sog'liq · 25-noyabr |
| `kartadan bozor 150 000` | 🛒 Oziq-ovqat · 💳 Karta |
| `choy` (summasiz) | oxirgi marta qancha yozgan bo'lsangiz — shu summa |

* **O'rganadi**: toifa yoki hamyonni bir marta to'g'rilab tasdiqlasangiz, keyingi safar o'zi shunday yozadi (summasi bilan).
* **Bir xil bo'lsa — faqat tasdiqlash**: `/tez` — tez-tez yoziladiganlar tugma bo'lib chiqadi, bosasiz → kartochka tayyor.
* **Takroriy to'lovlar**: `/takroriy ijara 2 mln 5` — har oyning 5-sanasida tayyor kartochka keladi.
* **Ikki marta yozishdan himoya**: bugun xuddi shunday yozuv bo'lsa, "yana qo'shaymi?" deb so'raydi.
* **Bekor qilish**: saqlangandan keyin "↩️ Bekor qilish", yoki `/oxirgi` → 🗑.
* Bir xabarda bir necha qator yozsangiz — har biri alohida kartochka.

**Hisobotlar**: `/bugun`, `/hafta`, `/oy`, `/otganoy`, `/hamyonlar`, `/limit`.
Avtomatik: har kuni soat 21:00 (`/soat 22` bilan o'zgaradi) — kunlik xulosa; dushanba 09:00 — o'tgan hafta;
har oyning 1-sanasi 09:00 — o'tgan oy yakuni.

**Xulosalar** (avtomatik topiladi): qaysi hafta kuni ko'p sarflanadi, dam olish va ish kunlari farqi,
oldingi oy/haftaga nisbatan qaysi toifa oshgan, kunlik o'rtacha, oy oxiriga prognoz, jamg'arma foizi, limitlar.

## Ilova (Mini App va sayt)

Bitta kod (`app/`) ikkalasida ishlaydi:

| Bo'lim | Nima bor |
|---|---|
| 🏠 Asosiy | Oy rasxodi, bugun, daromad, hamyonlar qoldig'i, **⚡ tezkor tugmalar** (bir bosishda yozish), toifalar, oxirgi yozuvlar |
| ➕ Qo'shish | "taksi 25000" deb yozsangiz maydonlar o'zi to'ladi; toifa, hamyon, sana tugmalari; o'xshash yozuv bo'lsa so'raydi; "Bekor qilish" |
| 📊 Hisobot | Oy / hafta, doiraviy diagramma, toifalar (limit bilan), hafta kunlari, **kalendar issiqlik xaritasi**, xulosalar, daromad manbalari |
| 🧾 Yozuvlar | Oy bo'yicha, kunlarga bo'lingan; bosib tahrirlash yoki o'chirish (qaytarish mumkin) |
| 🎯 Limitlar | Har toifaga oylik limit, qancha qolgani |

**Kirish va PIN**: birinchi marta — Mini App'da Telegram orqali o'zi, saytda botdagi `/sayt` kodi bilan;
keyin 4 xonali **PIN** o'ylab topiladi. Seans **1 soat**, keyin yana PIN. 5 marta xato — 15 daqiqa blok.
PIN esdan chiqsa — botga `/pin`. Tekshiruv serverda (PIN bazada bcrypt xesh bo'lib saqlanadi).

**Telefonga o'rnatish**:
* Eng oson (Android va iPhone): botdagi **📱 Ilova** → **Bosh ekranga qo'shish** — Telegram orqali ochiladigan belgi.
* Sayt sifatida: botga `/sayt` → Android: Chrome ⋮ → «Ilovani o'rnatish» (Telegram ichida ochilsa — «Chrome'da ochish» tugmasi);
  iPhone: **Safari**'da oching → Ulashish → «На экран "Домой"» → ilovada botdagi kodni kiriting.

## O'rnatish (bir marta)

Supabase loyihasi: `ngopcjgkpdixdjsyouxv` (Shaxsiy moliya).

1. **Supabase access token**: https://supabase.com/dashboard/account/tokens → *Generate new token*.
2. **GitHub secretlar**: repo → *Settings → Secrets and variables → Actions → New repository secret*:

   | Nomi | Qiymati |
   |---|---|
   | `SUPABASE_ACCESS_TOKEN` | 1-qadamdagi token |
   | `SUPABASE_DB_PASSWORD` | Supabase loyihasini ochganda qo'ygan baza paroli |
   | `TELEGRAM_BOT_TOKEN` | @BotFather bergan token |
   | `TELEGRAM_RUXSAT` | Botdan va saytdan foydalanadigan **2 kishining** Telegram ID'lari, vergul bilan: `123456789,987654321`. Har birining akkaunti va ma'lumotlari alohida. Qo'ymasangiz — birinchi `/start` bosgan odam yagona egasi bo'ladi |

3. *Actions → Supabase'ga joylash → Run workflow* (yoki `main` ga istalgan o'zgarish).
   Tugagach botga `/start` yozing.

> Baza paroli esdan chiqqan bo'lsa: Supabase → *Project Settings → Database → Reset database password*.

## Tuzilma

```
supabase/
  migrations/                 baza: jadvallar, funksiyalar, cron
  functions/telegram-bot/     bot (Deno, Edge Function)
  functions/app-api/          Mini App / sayt API
  functions/_shared/          parser.ts — matnni tushunish, hisobot.ts — hisobot va xulosalar
  tests/                      sinovlar (GitHub Actions'da har safar ishlaydi)
app/                          Mini App + sayt (PWA): index.html, app.js, style.css, sw.js, manifest
.github/workflows/joylash.yml sinov → baza, bot, API
.github/workflows/sahifa.yml  sayt → GitHub Pages
```

**Xavfsizlik**: bazaga faqat Edge Function (service_role) kiradi; RLS yoqilgan, ochiq kalit bilan hech narsa o'qib bo'lmaydi.
Telegram so'rovlari maxfiy webhook kaliti bilan tekshiriladi; bot va sayt faqat `TELEGRAM_RUXSAT` dagi ID'larga ishlaydi,
boshqalarga "⛔ Bu shaxsiy bot." deydi va egasiga begonaning ismi va ID'si yuboriladi.
Hech narsa butunlay o'chirilmaydi — o'chirilgan yozuv `ochirilgan` vaqti bilan qoladi.

**Mahalliy sinov**: `node supabase/tests/parser.test.ts` va `sh supabase/tests/ishga_tushir.sh` (PostgreSQL kerak).

## Keyingi bosqichlar

- [ ] Hamyonlar orasida o'tkazma (`kartadan naqdga 500k`)
- [ ] Qarzlar (berdim / oldim)
- [ ] Excel'ga eksport
- [ ] Ixtiyoriy: ovozli xabar va chek rasmini o'qish (AI)
