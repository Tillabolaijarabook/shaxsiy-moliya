-- Sayt kirishi: kod / havola → sessiya, brute-force himoyasi
\set QUIET on
\pset tuples_only on
\pset format unaligned
create or replace function pg_temp.tekshir(shart boolean, nom text) returns text language plpgsql as $$
begin
  if not coalesce(shart, false) then raise exception 'XATO: %', nom; end if;
  return 'ok  ' || nom;
end $$;
\o /dev/null
select kirish_kodi_yarat((select id from foydalanuvchilar where telegram_id = 111), '123456', 'havola1');
\o
select pg_temp.tekshir((kirish('000000', null, 't0', 'x')) ? 'xato', 'noto''g''ri kod rad etildi');
select pg_temp.tekshir((kirish('123456', null, 'tok1', 'Chrome')->>'foydalanuvchi_id') is not null, 'to''g''ri kod → sessiya');
select pg_temp.tekshir((kirish('123456', null, 'tok2', 'x')) ? 'xato', 'kod ikkinchi marta ishlamaydi');
select pg_temp.tekshir(sessiya_tekshir('tok1') = (select id from foydalanuvchilar where telegram_id = 111), 'sessiya tokeni ishlaydi');
select pg_temp.tekshir(sessiya_tekshir('yoq') is null, 'begona token rad etildi');
\o /dev/null
select kirish_kodi_yarat((select id from foydalanuvchilar where telegram_id = 111), '654321', 'havola2');
\o
select pg_temp.tekshir((kirish(null, 'havola2', 'tok3', 'x')->>'foydalanuvchi_id') is not null, 'havola bilan kirish');
select pg_temp.tekshir((kirish(null, 'havola2', 'tok3b', 'x')) ? 'xato', 'havola ikkinchi marta ishlamaydi');
select pg_temp.tekshir((kirish('654321', null, 'tok3c', 'iPhone')->>'foydalanuvchi_id') is not null, 'havola ishlatilgach ham kod ishlaydi (iPhone)');
-- Brute-force: 20 xatodan keyin kod bilan kirish yopiladi
\o /dev/null
select kirish_kodi_yarat((select id from foydalanuvchilar where telegram_id = 111), '111111', 'havola3');
select kirish(lpad(g::text, 6, '9'), null, 'x' || g, 'x') from generate_series(1, 20) g;
\o
select pg_temp.tekshir((kirish('111111', null, 'tok4', 'x')->>'xato') like 'Juda ko''p%', '20 xatodan keyin to''g''ri kod ham bloklanadi');
select pg_temp.tekshir((kirish(null, 'havola3', 'tok5', 'x')->>'foydalanuvchi_id') is not null, 'havola (uzun token) bloklanmaydi');
