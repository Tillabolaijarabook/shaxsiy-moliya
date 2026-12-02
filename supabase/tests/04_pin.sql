-- PIN: o'rnatish, 1 soatlik seans, xato urinishlar, blok, /pin bilan tozalash
\set QUIET on
\pset tuples_only on
\pset format unaligned
create or replace function pg_temp.tekshir(shart boolean, nom text) returns text language plpgsql as $$
begin
  if not coalesce(shart, false) then raise exception 'XATO: %', nom; end if;
  return 'ok  ' || nom;
end $$;
\o /dev/null
select sessiya_yarat((select id from foydalanuvchilar where telegram_id = 111), 'pinT', 'test');
\o
select pg_temp.tekshir((sessiya_holat('pinT')->>'pin_bor')::boolean = false, 'yangi seans: PIN hali yo''q');
select pg_temp.tekshir((sessiya_holat('pinT')->>'ochiq')::boolean = false, 'PIN yo''q — seans yopiq');
select pg_temp.tekshir(pin_ornat('pinT', '12a4') ? 'xato', 'noto''g''ri formatdagi PIN rad');
select pg_temp.tekshir((pin_ornat('pinT', '4821')->>'ok')::boolean, 'PIN o''rnatildi');
select pg_temp.tekshir((sessiya_holat('pinT')->>'ochiq')::boolean, 'PIN qo''ygach seans ochiq');
select pg_temp.tekshir((select pin_xesh <> '4821' from foydalanuvchilar where telegram_id = 111), 'PIN ochiq holda saqlanmaydi');
-- 1 soat o'tdi
update sessiyalar set pin_muddat = now() - interval '1 minute' where token_xesh = 'pinT';
select pg_temp.tekshir((sessiya_holat('pinT')->>'ochiq')::boolean = false, '1 soatdan keyin yopiladi');
select pg_temp.tekshir(pin_ornat('pinT', '0000')->>'xato' = 'pin_kerak', 'yopiq seansda PIN''ni almashtirib bo''lmaydi');
select pg_temp.tekshir((pin_kirit('pinT', '4821')->>'ok')::boolean, 'to''g''ri PIN — ochiladi');
select pg_temp.tekshir((sessiya_holat('pinT')->>'ochiq')::boolean, 'yana ochiq');
-- Xato urinishlar
select pg_temp.tekshir((pin_kirit('pinT', '1111')->>'qolgan')::int = 4, '1-xato: 4 ta qoldi');
\o /dev/null
select pin_kirit('pinT', '1111'); select pin_kirit('pinT', '1111'); select pin_kirit('pinT', '1111');
\o
select pg_temp.tekshir((pin_kirit('pinT', '1111')->>'xato') like '%15 daqiqaga bloklandi%', '5-xato: blok');
select pg_temp.tekshir((sessiya_holat('pinT')->>'ochiq')::boolean = false, 'blokda seans yopildi');
select pg_temp.tekshir((pin_kirit('pinT', '4821')->>'xato') like '%daqiqadan keyin%', 'blok vaqtida to''g''ri PIN ham ishlamaydi');
-- Bot /pin
\o /dev/null
select pin_tozala((select id from foydalanuvchilar where telegram_id = 111));
\o
select pg_temp.tekshir((sessiya_holat('pinT')->>'pin_bor')::boolean = false, '/pin — PIN tozalandi');
select pg_temp.tekshir((pin_ornat('pinT', '9090')->>'ok')::boolean, 'yangi PIN qo''yildi (blok ham olindi)');
\o /dev/null
select qulfla('pinT');
\o
select pg_temp.tekshir((sessiya_holat('pinT')->>'ochiq')::boolean = false, 'qo''lda qulflash');
