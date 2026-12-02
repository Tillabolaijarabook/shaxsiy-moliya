-- Asosiy oqim sinovi: foydalanuvchi → qoralama → tasdiq → o'rganish → hisobot
\set QUIET on
\pset tuples_only on
\pset format unaligned
create or replace function pg_temp.tekshir(shart boolean, nom text) returns text language plpgsql as $$
begin
  if not coalesce(shart, false) then raise exception 'XATO: %', nom; end if;
  return 'ok  ' || nom;
end $$;

select pg_temp.tekshir((bot_foydalanuvchi(111, 'Ega')).id is not null, 'birinchi /start — egasi bo''ladi');
select pg_temp.tekshir((bot_foydalanuvchi(222, 'Begona')).id is null, 'ikkinchi odam kira olmaydi');
select pg_temp.tekshir((select count(*) from toifalar) = 22 and (select count(*) from hamyonlar) = 3, 'standart toifa va hamyonlar');

-- "taksiga 25000" → Transport
select set_config('t.f', (select id::text from foydalanuvchilar where telegram_id = 111), false);
select set_config('t.q', qoralama_yarat(current_setting('t.f')::bigint, '{"izoh":"taksiga","sozlar":["taksiga"],"summa":25000}')::text, false);
select pg_temp.tekshir(qoralama_korinish(current_setting('t.f')::bigint, current_setting('t.q')::bigint)->>'toifa' = 'Transport', 'taksiga → Transport');
select pg_temp.tekshir(qoralama_tasdiqla(current_setting('t.f')::bigint, current_setting('t.q')::bigint)->>'holat' = 'saqlandi', 'tasdiqlandi');

-- Xuddi shu yana → oxshash
select set_config('t.q', qoralama_yarat(current_setting('t.f')::bigint, '{"izoh":"taksiga","sozlar":["taksiga"],"summa":25000}')::text, false);
select pg_temp.tekshir(qoralama_tasdiqla(current_setting('t.f')::bigint, current_setting('t.q')::bigint)->>'holat' = 'oxshash', 'takror yozuv ogohlantirildi');
select pg_temp.tekshir(qoralama_tasdiqla(current_setting('t.f')::bigint, current_setting('t.q')::bigint, true)->>'holat' = 'saqlandi', 'majburiy saqlandi');

-- O'rganish: "choy" noma'lum → Boshqa; Kafe'ga o'zgartirib tasdiqlaymiz, karta bilan
select set_config('t.q', qoralama_yarat(current_setting('t.f')::bigint, '{"izoh":"choy","sozlar":["choy"],"summa":8000}')::text, false);
select pg_temp.tekshir(qoralama_korinish(current_setting('t.f')::bigint, current_setting('t.q')::bigint)->>'toifa' = 'Boshqa', 'noma''lum → Boshqa');
select pg_temp.tekshir(qoralama_ozgartir(current_setting('t.f')::bigint, current_setting('t.q')::bigint, 'toifa',
  (select id::text from toifalar where nom = 'Kafe va restoran')), 'toifa o''zgardi');
select pg_temp.tekshir(qoralama_ozgartir(current_setting('t.f')::bigint, current_setting('t.q')::bigint, 'hamyon',
  (select id::text from hamyonlar where nom = 'Karta')), 'hamyon o''zgardi');
select pg_temp.tekshir(qoralama_tasdiqla(current_setting('t.f')::bigint, current_setting('t.q')::bigint)->>'holat' = 'saqlandi', 'choy saqlandi');
-- Endi summasiz "choy" → Kafe, 8000, Karta
select set_config('t.q', qoralama_yarat(current_setting('t.f')::bigint, '{"izoh":"Choy","sozlar":["choy"]}')::text, false);
select pg_temp.tekshir(
  (select k->>'toifa' = 'Kafe va restoran' and (k->>'summa')::bigint = 8000 and k->>'hamyon' = 'Karta'
   from qoralama_korinish(current_setting('t.f')::bigint, current_setting('t.q')::bigint) k), 'o''rgangan: choy → Kafe, 8000, Karta');

-- Daromad: "+ oylik"
select set_config('t.q', qoralama_yarat(current_setting('t.f')::bigint, '{"izoh":"oylik","sozlar":["oylik"],"summa":5000000}')::text, false);
select pg_temp.tekshir((select k->>'turi' = 'daromad' and k->>'toifa' = 'Oylik'
   from qoralama_korinish(current_setting('t.f')::bigint, current_setting('t.q')::bigint) k), 'oylik → daromad');
select pg_temp.tekshir(qoralama_tasdiqla(current_setting('t.f')::bigint, current_setting('t.q')::bigint)->>'holat' = 'saqlandi', 'oylik saqlandi');

-- Hisobot va qoldiqlar
select pg_temp.tekshir((select (h->>'rasxod')::bigint = 58000 and (h->>'daromad')::bigint = 5000000
   from hisobot(current_setting('t.f')::bigint, date_trunc('month', bugun())::date, bugun()) h), 'oy hisobot: 58 000 rasxod, 5 mln daromad');
select pg_temp.tekshir((select (x->>'qoldiq')::bigint from jsonb_array_elements(hamyon_qoldiqlari(current_setting('t.f')::bigint)) x
   where x->>'nom' = 'Naqd') = 5000000 - 50000, 'naqd qoldiq');

-- O'chirish
select pg_temp.tekshir(yozuv_ochir(current_setting('t.f')::bigint, (select max(id) from yozuvlar where turi = 'rasxod')), 'yozuv o''chirildi');
select pg_temp.tekshir((select (h->>'rasxod')::bigint = 50000
   from hisobot(current_setting('t.f')::bigint, date_trunc('month', bugun())::date, bugun()) h), 'o''chirilgan hisobga kirmaydi');

-- Takroriy
insert into takroriy (foydalanuvchi_id, nom, summa, toifa_id, kun)
values (current_setting('t.f')::bigint, 'ijara', 2000000, (select id from toifalar where nom = 'Uy va ijara'), 1);
select pg_temp.tekshir((select count(*) from takroriy_bugun(current_setting('t.f')::bigint)) = 1, 'takroriy vaqti keldi');
select pg_temp.tekshir(takroriy_qoralama(current_setting('t.f')::bigint, (select id from takroriy limit 1)) is not null, 'takroriy qoralama');
select pg_temp.tekshir((select count(*) from takroriy_bugun(current_setting('t.f')::bigint)) = 0, 'bu oy ikkinchi marta chiqmaydi');

-- Xavfsizlik: anon hech narsa ololmaydi
set role anon;
select pg_temp.tekshir(not has_function_privilege('anon', 'public.hisobot(bigint,date,date)', 'execute'), 'anon funksiyani chaqira olmaydi');
reset role;
