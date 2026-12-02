-- Ruxsat ro'yxati: faqat 2 ta ID, har birining ma'lumoti alohida
\set QUIET on
\pset tuples_only on
\pset format unaligned
create or replace function pg_temp.tekshir(shart boolean, nom text) returns text language plpgsql as $$
begin
  if not coalesce(shart, false) then raise exception 'XATO: %', nom; end if;
  return 'ok  ' || nom;
end $$;
select pg_temp.tekshir((bot_foydalanuvchi(111, 'Ega', null, array[111, 333]::bigint[])).id is not null, 'ro''yxatdagi 1-odam (mavjud) kiradi');
select pg_temp.tekshir((bot_foydalanuvchi(333, 'Do''st', null, array[111, 333]::bigint[])).id is not null, 'ro''yxatdagi 2-odam — yangi akkaunt');
select pg_temp.tekshir((bot_foydalanuvchi(444, 'Begona', null, array[111, 333]::bigint[])).id is null, 'ro''yxatda yo''q — rad');
select pg_temp.tekshir((bot_foydalanuvchi(222, 'Eski', null, array[111, 333]::bigint[])).id is null, 'ro''yxatdan chiqarilgan — rad');
select pg_temp.tekshir((bot_foydalanuvchi(555, 'Uchinchi', null, array[111, 333, 555]::bigint[])).id is null, '3-odam ro''yxatda bo''lsa ham — ko''pi bilan 2');
select pg_temp.tekshir((select count(*) from toifalar t join foydalanuvchilar f on f.id = t.foydalanuvchi_id where f.telegram_id = 333) = 22, '2-odamning o''z toifalari');
select pg_temp.tekshir((select coalesce(sum((h->>'rasxod')::bigint), 0) from foydalanuvchilar f,
   lateral hisobot(f.id, '2000-01-01', bugun()) h where f.telegram_id = 333) = 0, '2-odam 1-odamning yozuvlarini ko''rmaydi');
