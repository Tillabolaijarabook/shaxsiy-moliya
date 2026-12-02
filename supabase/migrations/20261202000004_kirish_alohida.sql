-- Havola va kod endi bir-biridan mustaqil: iPhone'da havola Telegram ichidagi brauzerda ochilib ishlatilsa ham,
-- o'sha kod bilan Safari yoki o'rnatilgan ilovada (uning xotirasi alohida) yana kirish mumkin.
alter table public.kirish_kodlar
  add column if not exists kod_ishlatilgan    timestamptz,
  add column if not exists havola_ishlatilgan timestamptz;

create or replace function public.kirish(p_kod text, p_havola_xesh text, p_token_xesh text, p_qurilma text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare k kirish_kodlar;
begin
  if p_kod is not null and (select count(*) from kirish_xatolar where vaqt > now() - interval '15 minutes') >= 20 then
    return jsonb_build_object('xato', 'Juda ko''p urinish. 15 daqiqadan keyin qayta urining.');
  end if;

  select * into k from kirish_kodlar
  where ishlatilgan is null and muddat > now()
    and ((p_havola_xesh is not null and havola_xesh = p_havola_xesh and havola_ishlatilgan is null)
      or (p_kod is not null and kod = p_kod and kod_ishlatilgan is null))
  order by id desc limit 1
  for update;

  if not found then
    if p_kod is not null then insert into kirish_xatolar default values; end if;
    delete from kirish_xatolar where vaqt < now() - interval '1 day';
    return jsonb_build_object('xato', 'Kod noto''g''ri yoki muddati o''tgan. Botga /sayt yozib yangisini oling.');
  end if;

  if p_havola_xesh is not null and k.havola_xesh = p_havola_xesh then
    update kirish_kodlar set havola_ishlatilgan = now() where id = k.id;
  else
    update kirish_kodlar set kod_ishlatilgan = now() where id = k.id;
  end if;

  insert into sessiyalar (foydalanuvchi_id, token_xesh, qurilma, muddat)
  values (k.foydalanuvchi_id, p_token_xesh, left(p_qurilma, 200), now() + interval '90 days');
  return jsonb_build_object('foydalanuvchi_id', k.foydalanuvchi_id);
end $$;

-- Kod 30 daqiqa amal qiladi (iPhone'da o'rnatib bo'lguncha yetsin)
create or replace function public.kirish_kodi_yarat(f bigint, p_kod text, p_havola_xesh text) returns void
language plpgsql security definer set search_path = public as $$
begin
  update kirish_kodlar set ishlatilgan = now() where foydalanuvchi_id = f and ishlatilgan is null;
  delete from kirish_kodlar where muddat < now() - interval '1 day';
  insert into kirish_kodlar (foydalanuvchi_id, kod, havola_xesh, muddat)
  values (f, p_kod, p_havola_xesh, now() + interval '30 minutes');
end $$;

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on all functions in schema public to service_role;
