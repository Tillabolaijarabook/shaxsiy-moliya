-- Shaxsiy moliya — asosiy baza
-- Summalar so'mda, butun son (bigint). Vaqt — Asia/Tashkent.
-- Hamma jadvalga faqat Edge Function (service_role) orqali kiriladi: RLS yoqilgan, anon/authenticated uchun qoida yo'q.

-- ───────────────────────── Yordamchi ─────────────────────────
create or replace function public.norm(t text) returns text
language sql immutable as $$
  select btrim(regexp_replace(translate(lower(coalesce(t, '')), '''`ʻʼ’‘´', ''), '\s+', ' ', 'g'))
$$;

create or replace function public.bugun() returns date
language sql stable as $$ select (now() at time zone 'Asia/Tashkent')::date $$;

-- ───────────────────────── Jadvallar ─────────────────────────
create table public.foydalanuvchilar (
  id              bigserial primary key,
  telegram_id     bigint not null unique,
  ism             text,
  kunlik_soat     smallint not null default 21 check (kunlik_soat between 0 and 23),
  kutish          jsonb,                 -- bot suhbat holati, masalan {"tur":"summa","qoralama":12}
  oxirgi_kunlik   date,
  oxirgi_haftalik date,
  oxirgi_oylik    date,
  yaratilgan      timestamptz not null default now()
);

create table public.hamyonlar (
  id                 bigserial primary key,
  foydalanuvchi_id   bigint not null references public.foydalanuvchilar(id) on delete cascade,
  nom                text not null,
  turi               text not null check (turi in ('naqd', 'karta', 'elektron', 'boshqa')),
  belgi              text not null default '💰',
  boshlangich_qoldiq bigint not null default 0,
  asosiy             boolean not null default false,
  faol               boolean not null default true,
  tartib             int not null default 0,
  unique (foydalanuvchi_id, nom)
);

create table public.toifalar (
  id               bigserial primary key,
  foydalanuvchi_id bigint not null references public.foydalanuvchilar(id) on delete cascade,
  turi             text not null check (turi in ('rasxod', 'daromad')),
  nom              text not null,
  belgi            text not null default '📦',
  oylik_limit      bigint check (oylik_limit is null or oylik_limit > 0),
  boshqa           boolean not null default false,   -- "Boshqa" — topilmaganda shu tushadi
  faol             boolean not null default true,
  tartib           int not null default 0,
  unique (foydalanuvchi_id, turi, nom)
);

-- Bot o'rganadigan so'zlar: "taksi" → Transport, oxirgi summa, hamyon
create table public.kalit_sozlar (
  id               bigserial primary key,
  foydalanuvchi_id bigint not null references public.foydalanuvchilar(id) on delete cascade,
  soz              text not null,                 -- norm() qilingan
  toifa_id         bigint not null references public.toifalar(id) on delete cascade,
  hamyon_id        bigint references public.hamyonlar(id) on delete set null,
  oxirgi_summa     bigint,
  ishlatilgan      int not null default 0,        -- 0 = boshlang'ich lug'at, >0 = siz tasdiqlagansiz
  oxirgi           timestamptz,
  unique (foydalanuvchi_id, soz)
);

create table public.takroriy (
  id                 bigserial primary key,
  foydalanuvchi_id   bigint not null references public.foydalanuvchilar(id) on delete cascade,
  nom                text not null,
  turi               text not null default 'rasxod' check (turi in ('rasxod', 'daromad')),
  summa              bigint not null check (summa > 0),
  toifa_id           bigint references public.toifalar(id) on delete set null,
  hamyon_id          bigint references public.hamyonlar(id) on delete set null,
  kun                smallint not null check (kun between 1 and 31),
  faol               boolean not null default true,
  oxirgi_yaratilgan  date,
  yaratilgan         timestamptz not null default now()
);

create table public.yozuvlar (
  id               bigserial primary key,
  foydalanuvchi_id bigint not null references public.foydalanuvchilar(id) on delete cascade,
  turi             text not null check (turi in ('rasxod', 'daromad', 'otkazma')),
  summa            bigint not null check (summa > 0),
  toifa_id         bigint references public.toifalar(id),
  hamyon_id        bigint not null references public.hamyonlar(id),
  hamyon2_id       bigint references public.hamyonlar(id),   -- faqat o'tkazmada: qayerga
  sana             date not null default public.bugun(),
  izoh             text,
  manba            text not null default 'bot' check (manba in ('bot', 'sayt', 'takroriy')),
  takroriy_id      bigint references public.takroriy(id) on delete set null,
  yaratilgan       timestamptz not null default now(),
  ochirilgan       timestamptz,                              -- yumshoq o'chirish
  check ((turi = 'otkazma') = (hamyon2_id is not null)),
  check (turi = 'otkazma' or toifa_id is not null)
);
create index yozuvlar_fs on public.yozuvlar (foydalanuvchi_id, sana) where ochirilgan is null;

-- Tasdiqlanmagan yozuvlar (bot kartochkasi)
create table public.qoralamalar (
  id               bigserial primary key,
  foydalanuvchi_id bigint not null references public.foydalanuvchilar(id) on delete cascade,
  turi             text not null default 'rasxod' check (turi in ('rasxod', 'daromad')),
  summa            bigint check (summa is null or summa > 0),
  toifa_id         bigint references public.toifalar(id) on delete set null,
  hamyon_id        bigint references public.hamyonlar(id) on delete set null,
  sana             date not null default public.bugun(),
  izoh             text,
  manba            text not null default 'bot',
  takroriy_id      bigint references public.takroriy(id) on delete set null,
  chat_id          bigint,
  xabar_id         bigint,
  yaratilgan       timestamptz not null default now()
);

alter table public.foydalanuvchilar enable row level security;
alter table public.hamyonlar        enable row level security;
alter table public.toifalar         enable row level security;
alter table public.kalit_sozlar     enable row level security;
alter table public.takroriy         enable row level security;
alter table public.yozuvlar         enable row level security;
alter table public.qoralamalar      enable row level security;

-- ───────────────────────── Boshlang'ich ma'lumot ─────────────────────────
create or replace function public.boshlangich_toldir(f bigint) returns void
language plpgsql security definer set search_path = public as $$
declare
  r record;
  w text;
begin
  insert into hamyonlar (foydalanuvchi_id, nom, turi, belgi, asosiy, tartib) values
    (f, 'Naqd',          'naqd',     '💵', true,  1),
    (f, 'Karta',         'karta',    '💳', false, 2),
    (f, 'Click / Payme', 'elektron', '📲', false, 3)
  on conflict do nothing;

  insert into toifalar (foydalanuvchi_id, turi, nom, belgi, boshqa, tartib)
  select f, x.turi, x.nom, x.belgi, x.boshqa, x.tartib from (values
    ('rasxod',  'Oziq-ovqat',        '🛒', false,  1),
    ('rasxod',  'Kafe va restoran',  '🍽', false,  2),
    ('rasxod',  'Transport',         '🚕', false,  3),
    ('rasxod',  'Avto va benzin',    '⛽', false,  4),
    ('rasxod',  'Uy va ijara',       '🏠', false,  5),
    ('rasxod',  'Kommunal',          '💡', false,  6),
    ('rasxod',  'Aloqa va internet', '📱', false,  7),
    ('rasxod',  'Kiyim',             '👕', false,  8),
    ('rasxod',  'Sog''liq',          '💊', false,  9),
    ('rasxod',  'Ta''lim',           '🎓', false, 10),
    ('rasxod',  'Ko''ngilochar',     '🎉', false, 11),
    ('rasxod',  'Sovg''a va to''y',  '🎁', false, 12),
    ('rasxod',  'Bolalar',           '👶', false, 13),
    ('rasxod',  'Uy-ro''zg''or',     '🧴', false, 14),
    ('rasxod',  'Kredit va qarz',    '🏦', false, 15),
    ('rasxod',  'Boshqa',            '📦', true,  99),
    ('daromad', 'Oylik',             '💼', false,  1),
    ('daromad', 'Bonus',             '🏆', false,  2),
    ('daromad', 'Qo''shimcha ish',   '💻', false,  3),
    ('daromad', 'Biznes',            '🏢', false,  4),
    ('daromad', 'Qaytgan pul',       '↩️', false,  5),
    ('daromad', 'Boshqa daromad',    '📦', true,  99)
  ) as x(turi, nom, belgi, boshqa, tartib)
  on conflict do nothing;

  for r in select * from (values
    ('Oziq-ovqat',        'non sut gosht bozor market magazin dokon meva sabzavot oziq produkt tuxum yog guruch un shakar korzinka makro havas kolbasa pishloq хлеб продукты магазин'),
    ('Kafe va restoran',  'obed tushlik kafe restoran kofe coffee choyxona osh lavash shaurma burger pizza somsa nonushta ovqat fastfud wolt express24 yandex eda обед кафе'),
    ('Transport',         'taksi taxi metro avtobus transport poyezd marshrutka yol такси метро'),
    ('Avto va benzin',    'benzin metan propan zapravka moy mashina moyka shina jarima avto бензин'),
    ('Uy va ijara',       'ijara kvartira uy аренда'),
    ('Kommunal',          'svet elektr gaz suv kommunal issiqlik musor chiqindi коммуналка свет'),
    ('Aloqa va internet', 'telefon internet paynet beeline ucell mobiuz uzmobile tarif wifi интернет'),
    ('Kiyim',             'kiyim poyabzal krossovka futbolka shim koylak kurtka oyoq одежда'),
    ('Sog''liq',          'dori apteka dorixona shifokor vrach klinika tish analiz аптека'),
    ('Ta''lim',           'kurs kitob oqish kontrakt repetitor maktab'),
    ('Ko''ngilochar',     'kino oyin dam sayohat park netflix spotify obuna'),
    ('Sovg''a va to''y',  'sovga gul toy tugilgan подарок'),
    ('Bolalar',           'bogcha oyinchoq pampers bolalar'),
    ('Uy-ro''zg''or',     'sovun poroshok shampun gigiyena xojalik idish'),
    ('Kredit va qarz',    'kredit qarz nasiya rassrochka muddatli кредит'),
    ('Oylik',             'oylik maosh zarplata avans зарплата'),
    ('Bonus',             'bonus premiya премия'),
    ('Qo''shimcha ish',   'freelance frilans buyurtma zakaz'),
    ('Biznes',            'foyda savdo sotdim tushum'),
    ('Qaytgan pul',       'qaytdi qaytarildi keshbek cashback')
  ) as x(toifa, sozlar) loop
    foreach w in array regexp_split_to_array(r.sozlar, '\s+') loop
      insert into kalit_sozlar (foydalanuvchi_id, soz, toifa_id)
      select f, norm(w), t.id from toifalar t
      where t.foydalanuvchi_id = f and t.nom = r.toifa
      on conflict do nothing;
    end loop;
  end loop;
end $$;

-- Bot foydalanuvchini topadi yoki yaratadi.
-- Ruxsat: egasi_id berilgan bo'lsa — faqat u; aks holda birinchi /start bosgan odam yagona egasi bo'ladi.
create or replace function public.bot_foydalanuvchi(p_tg bigint, p_ism text, p_egasi bigint default null)
returns public.foydalanuvchilar
language plpgsql security definer set search_path = public as $$
declare u foydalanuvchilar;
begin
  select * into u from foydalanuvchilar where telegram_id = p_tg;
  if found then return u; end if;
  if p_egasi is not null and p_egasi <> p_tg then return null; end if;
  if p_egasi is null and exists (select 1 from foydalanuvchilar) then return null; end if;
  insert into foydalanuvchilar (telegram_id, ism) values (p_tg, p_ism) returning * into u;
  perform boshlangich_toldir(u.id);
  return u;
end $$;

-- ───────────────────────── Qoralama (tasdiqlash kartochkasi) ─────────────────────────
-- p: {turi?, summa?, sana?, izoh, sozlar[], hamyon_turi?}
create or replace function public.qoralama_yarat(f bigint, p jsonb) returns bigint
language plpgsql security definer set search_path = public as $$
declare
  v_izoh   text := nullif(btrim(p->>'izoh'), '');
  v_norm   text := norm(p->>'izoh');
  v_sozlar text[] := coalesce((select array_agg(norm(x)) from jsonb_array_elements_text(p->'sozlar') x where norm(x) <> ''), '{}');
  v_turi   text := p->>'turi';
  v_summa  bigint := nullif(p->>'summa', '')::bigint;
  k        kalit_sozlar;
  t        toifalar;
  v_hamyon bigint;
  q        bigint;
begin
  -- 1) Kalit so'z: avval to'liq ibora, keyin so'zlar (qo'shimchali shakli ham: "taksiga" → "taksi")
  select ks.* into k from kalit_sozlar ks join toifalar tt on tt.id = ks.toifa_id and tt.faol
  where ks.foydalanuvchi_id = f
    and (v_turi is null or tt.turi = v_turi)
    and (ks.soz = v_norm
         or exists (select 1 from unnest(v_sozlar) s
                    where s = ks.soz or (length(ks.soz) >= 3 and s like ks.soz || '%')))
  order by (ks.soz = v_norm) desc, ks.ishlatilgan desc, length(ks.soz) desc
  limit 1;

  if k.id is not null then
    select * into t from toifalar where id = k.toifa_id;
  else
    select * into t from toifalar
    where foydalanuvchi_id = f and boshqa and turi = coalesce(v_turi, 'rasxod') limit 1;
  end if;
  v_turi := t.turi;

  -- 2) Summa yozilmagan bo'lsa — shu ibora uchun oxirgi summa ("bir xil bo'lsa — tasdiqlang")
  if v_summa is null and k.soz = v_norm then v_summa := k.oxirgi_summa; end if;

  -- 3) Hamyon: matnda aytilgan → shu so'z uchun eslab qolingan → asosiy
  if p ? 'hamyon_turi' then
    select id into v_hamyon from hamyonlar
    where foydalanuvchi_id = f and faol and turi = p->>'hamyon_turi' order by asosiy desc, tartib limit 1;
  end if;
  if v_hamyon is null and k.soz = v_norm then v_hamyon := k.hamyon_id; end if;
  if v_hamyon is null then
    select id into v_hamyon from hamyonlar where foydalanuvchi_id = f and faol order by asosiy desc, tartib limit 1;
  end if;

  insert into qoralamalar (foydalanuvchi_id, turi, summa, toifa_id, hamyon_id, sana, izoh, manba)
  values (f, v_turi, v_summa, t.id, v_hamyon,
          coalesce(nullif(p->>'sana', '')::date, bugun()), v_izoh, coalesce(p->>'manba', 'bot'))
  returning id into q;
  return q;
end $$;

-- Kartochka uchun to'liq ma'lumot
create or replace function public.qoralama_korinish(f bigint, q bigint) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', d.id, 'turi', d.turi, 'summa', d.summa, 'sana', d.sana, 'izoh', d.izoh, 'manba', d.manba,
    'toifa_id', d.toifa_id, 'toifa', t.nom, 'toifa_belgi', t.belgi,
    'hamyon_id', d.hamyon_id, 'hamyon', h.nom, 'hamyon_belgi', h.belgi,
    'chat_id', d.chat_id, 'xabar_id', d.xabar_id)
  from qoralamalar d
  left join toifalar t on t.id = d.toifa_id
  left join hamyonlar h on h.id = d.hamyon_id
  where d.id = q and d.foydalanuvchi_id = f
$$;

-- Kartochkada o'zgartirish: maydon = turi | summa | toifa | hamyon | sana | xabar
create or replace function public.qoralama_ozgartir(f bigint, q bigint, maydon text, qiymat text) returns boolean
language plpgsql security definer set search_path = public as $$
declare d qoralamalar; v_toifa bigint;
begin
  select * into d from qoralamalar where id = q and foydalanuvchi_id = f for update;
  if not found then return false; end if;
  case maydon
    when 'turi' then
      if qiymat not in ('rasxod', 'daromad') then return false; end if;
      if d.turi <> qiymat then
        select id into v_toifa from toifalar where foydalanuvchi_id = f and turi = qiymat and boshqa limit 1;
        update qoralamalar set turi = qiymat, toifa_id = v_toifa where id = q;
      end if;
    when 'summa' then
      if qiymat::bigint <= 0 then return false; end if;
      update qoralamalar set summa = qiymat::bigint where id = q;
    when 'toifa' then
      select id into v_toifa from toifalar where id = qiymat::bigint and foydalanuvchi_id = f and faol;
      if v_toifa is null then return false; end if;
      update qoralamalar set toifa_id = v_toifa, turi = (select turi from toifalar where id = v_toifa) where id = q;
    when 'hamyon' then
      if not exists (select 1 from hamyonlar where id = qiymat::bigint and foydalanuvchi_id = f and faol) then return false; end if;
      update qoralamalar set hamyon_id = qiymat::bigint where id = q;
    when 'sana' then
      if qiymat::date > bugun() then return false; end if;
      update qoralamalar set sana = qiymat::date where id = q;
    when 'xabar' then
      update qoralamalar set chat_id = split_part(qiymat, ':', 1)::bigint, xabar_id = split_part(qiymat, ':', 2)::bigint where id = q;
    else return false;
  end case;
  return true;
end $$;

-- Tasdiqlash. majburiy=false bo'lsa va xuddi shunday yozuv bugun bor bo'lsa — {"holat":"oxshash"} qaytaradi.
create or replace function public.qoralama_tasdiqla(f bigint, q bigint, majburiy boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  d qoralamalar;
  t toifalar;
  y bigint;
  o record;
  v_norm text;
  v_oy_jami bigint;
begin
  select * into d from qoralamalar where id = q and foydalanuvchi_id = f for update;
  if not found then return jsonb_build_object('holat', 'topilmadi'); end if;
  if d.summa is null then return jsonb_build_object('holat', 'summa_yoq'); end if;
  if d.toifa_id is null or d.hamyon_id is null then return jsonb_build_object('holat', 'toliq_emas'); end if;

  if not majburiy then
    select yz.id, yz.yaratilgan into o from yozuvlar yz
    where yz.foydalanuvchi_id = f and yz.ochirilgan is null and yz.sana = d.sana
      and yz.summa = d.summa and yz.toifa_id = d.toifa_id and yz.turi = d.turi
    order by yz.id desc limit 1;
    if found then
      return jsonb_build_object('holat', 'oxshash', 'yozuv_id', o.id,
        'vaqt', to_char(o.yaratilgan at time zone 'Asia/Tashkent', 'HH24:MI'));
    end if;
  end if;

  insert into yozuvlar (foydalanuvchi_id, turi, summa, toifa_id, hamyon_id, sana, izoh, manba, takroriy_id)
  values (f, d.turi, d.summa, d.toifa_id, d.hamyon_id, d.sana, d.izoh, d.manba, d.takroriy_id)
  returning id into y;

  -- O'rganish: shu ibora → shu toifa, hamyon va summa
  v_norm := norm(d.izoh);
  if v_norm <> '' and length(v_norm) <= 40 then
    insert into kalit_sozlar (foydalanuvchi_id, soz, toifa_id, hamyon_id, oxirgi_summa, ishlatilgan, oxirgi)
    values (f, v_norm, d.toifa_id, d.hamyon_id, d.summa, 1, now())
    on conflict (foydalanuvchi_id, soz) do update
      set toifa_id = excluded.toifa_id, hamyon_id = excluded.hamyon_id,
          oxirgi_summa = excluded.oxirgi_summa, ishlatilgan = kalit_sozlar.ishlatilgan + 1, oxirgi = now();
  end if;

  delete from qoralamalar where id = q;

  select * into t from toifalar where id = d.toifa_id;
  select coalesce(sum(summa), 0) into v_oy_jami from yozuvlar
  where foydalanuvchi_id = f and ochirilgan is null and toifa_id = d.toifa_id
    and sana >= date_trunc('month', d.sana)::date and sana < (date_trunc('month', d.sana) + interval '1 month')::date;

  return jsonb_build_object(
    'holat', 'saqlandi', 'yozuv_id', y,
    'kun_rasxod', (select coalesce(sum(summa), 0) from yozuvlar
                   where foydalanuvchi_id = f and ochirilgan is null and turi = 'rasxod' and sana = d.sana),
    'toifa', t.nom, 'toifa_oy_jami', v_oy_jami, 'toifa_limit', t.oylik_limit);
end $$;

-- Saqlangan yozuvni bekor qilish (yumshoq o'chirish)
create or replace function public.yozuv_ochir(f bigint, y bigint) returns boolean
language sql security definer set search_path = public as $$
  with u as (
    update yozuvlar set ochirilgan = now()
    where id = y and foydalanuvchi_id = f and ochirilgan is null returning 1)
  select exists (select 1 from u)
$$;

-- ───────────────────────── Hisobotlar ─────────────────────────
create or replace function public.hisobot(f bigint, boshi date, oxiri date) returns jsonb
language sql stable security definer set search_path = public as $$
with y as (
  select yz.*, t.nom as toifa, t.belgi, t.oylik_limit
  from yozuvlar yz left join toifalar t on t.id = yz.toifa_id
  where yz.foydalanuvchi_id = f and yz.ochirilgan is null and yz.sana between boshi and oxiri
),
kunlar as (
  select g::date as sana from generate_series(boshi, least(oxiri, bugun()), interval '1 day') g
)
select jsonb_build_object(
  'boshi', boshi, 'oxiri', oxiri,
  'otgan_kunlar', (select count(*) from kunlar),
  'jami_kunlar', oxiri - boshi + 1,
  'daromad', (select coalesce(sum(summa), 0) from y where turi = 'daromad'),
  'rasxod',  (select coalesce(sum(summa), 0) from y where turi = 'rasxod'),
  'soni',    (select count(*) from y where turi <> 'otkazma'),
  'toifalar', coalesce((
     select jsonb_agg(x order by x.summa desc) from (
       select toifa_id as id, toifa as nom, belgi, sum(summa) as summa, count(*) as soni, max(oylik_limit) as limit
       from y where turi = 'rasxod' group by toifa_id, toifa, belgi) x), '[]'),
  'daromad_toifalar', coalesce((
     select jsonb_agg(x order by x.summa desc) from (
       select toifa as nom, belgi, sum(summa) as summa, count(*) as soni
       from y where turi = 'daromad' group by toifa, belgi) x), '[]'),
  'kunlar', coalesce((
     select jsonb_agg(jsonb_build_object('sana', k.sana,
        'rasxod', coalesce((select sum(summa) from y where turi = 'rasxod' and y.sana = k.sana), 0),
        'daromad', coalesce((select sum(summa) from y where turi = 'daromad' and y.sana = k.sana), 0))
        order by k.sana)
     from kunlar k), '[]'),
  -- Hafta kunlari: 1 = dushanba … 7 = yakshanba; o'rtacha = jami / shu kun necha marta kelgani
  'hafta_kunlari', coalesce((
     select jsonb_agg(jsonb_build_object('kun', d, 'jami', jami, 'necha', necha,
                                         'ortacha', case when necha > 0 then round(jami::numeric / necha) else 0 end)
                      order by d)
     from (
       select extract(isodow from k.sana)::int as d, count(*) as necha,
              coalesce(sum((select coalesce(sum(summa), 0) from y where turi = 'rasxod' and y.sana = k.sana)), 0) as jami
       from kunlar k group by 1) w), '[]'),
  'eng_katta', (
     select jsonb_build_object('summa', summa, 'izoh', izoh, 'toifa', toifa, 'belgi', belgi, 'sana', sana)
     from y where turi = 'rasxod' order by summa desc, id limit 1)
)
$$;

create or replace function public.hamyon_qoldiqlari(f bigint) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', h.id, 'nom', h.nom, 'belgi', h.belgi,
    'qoldiq', h.boshlangich_qoldiq
      + coalesce((select sum(case
                    when y.turi = 'daromad' then y.summa
                    when y.turi = 'rasxod' then -y.summa
                    when y.turi = 'otkazma' and y.hamyon_id = h.id then -y.summa
                    else y.summa end)
                  from yozuvlar y
                  where y.foydalanuvchi_id = f and y.ochirilgan is null
                    and (y.hamyon_id = h.id or y.hamyon2_id = h.id)), 0))
    order by h.tartib), '[]')
  from hamyonlar h where h.foydalanuvchi_id = f and h.faol
$$;

-- Bugun qaysi takroriy to'lovlar vaqti keldi (oy 30 kunlik bo'lsa, 31-sanadagilar oxirgi kunda)
create or replace function public.takroriy_bugun(f bigint) returns setof public.takroriy
language sql stable security definer set search_path = public as $$
  select * from takroriy t
  where t.foydalanuvchi_id = f and t.faol
    and least(t.kun, extract(day from (date_trunc('month', bugun()) + interval '1 month - 1 day'))::int)
        <= extract(day from bugun())::int
    and (t.oxirgi_yaratilgan is null or t.oxirgi_yaratilgan < date_trunc('month', bugun())::date)
    and t.yaratilgan::date <= bugun()
$$;

create or replace function public.takroriy_qoralama(f bigint, tid bigint) returns bigint
language plpgsql security definer set search_path = public as $$
declare t takroriy; q bigint;
begin
  select * into t from takroriy where id = tid and foydalanuvchi_id = f;
  if not found then return null; end if;
  insert into qoralamalar (foydalanuvchi_id, turi, summa, toifa_id, hamyon_id, izoh, manba, takroriy_id)
  values (f, t.turi, t.summa,
          coalesce(t.toifa_id, (select id from toifalar where foydalanuvchi_id = f and turi = t.turi and boshqa limit 1)),
          coalesce(t.hamyon_id, (select id from hamyonlar where foydalanuvchi_id = f and faol order by asosiy desc, tartib limit 1)),
          t.nom, 'takroriy', t.id)
  returning id into q;
  update takroriy set oxirgi_yaratilgan = bugun() where id = tid;
  return q;
end $$;

-- Funksiyalarni faqat service_role chaqira oladi
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on all functions in schema public to service_role;
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
