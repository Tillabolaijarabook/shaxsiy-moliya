-- Ilovaga kirish: birinchi marta — bot kodi (sayt) yoki Telegram (Mini App), keyin 4 xonali PIN.
-- PIN bilan ochilgan seans 1 soat; keyin yana PIN. 5 marta xato — 15 daqiqa blok. PIN'ni bot /pin bilan tozalaydi.
create extension if not exists pgcrypto with schema extensions;

alter table public.foydalanuvchilar
  add column if not exists pin_xesh text,
  add column if not exists pin_xato int not null default 0,
  add column if not exists pin_blok timestamptz;

alter table public.sessiyalar
  add column if not exists pin_muddat timestamptz;   -- shu vaqtgacha PIN'siz ishlaydi

-- Mini App uchun: Telegram imzosi tekshirilgach sessiya ochiladi (bot kodi kerak emas)
create or replace function public.sessiya_yarat(f bigint, p_token_xesh text, p_qurilma text) returns void
language sql security definer set search_path = public as $$
  insert into sessiyalar (foydalanuvchi_id, token_xesh, qurilma, muddat)
  values (f, p_token_xesh, left(p_qurilma, 200), now() + interval '90 days');
$$;

-- Har so'rovda: token → {f, pin_bor, ochiq, pin_muddat}
create or replace function public.sessiya_holat(p_token_xesh text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s sessiyalar; u foydalanuvchilar;
begin
  select * into s from sessiyalar where token_xesh = p_token_xesh and muddat > now();
  if not found then return null; end if;
  select * into u from foydalanuvchilar where id = s.foydalanuvchi_id;
  if s.oxirgi < now() - interval '1 hour' then
    update sessiyalar set oxirgi = now(), muddat = now() + interval '90 days' where id = s.id;
  end if;
  return jsonb_build_object(
    'f', s.foydalanuvchi_id,
    'telegram_id', u.telegram_id,
    'pin_bor', u.pin_xesh is not null,
    'ochiq', u.pin_xesh is not null and s.pin_muddat is not null and s.pin_muddat > now(),
    'pin_muddat', s.pin_muddat);
end $$;

-- PIN qo'yish: PIN hali yo'q bo'lsa, yoki seans ochiq bo'lsa (o'zgartirish)
create or replace function public.pin_ornat(p_token_xesh text, p_pin text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare s sessiyalar; u foydalanuvchilar; m timestamptz := now() + interval '1 hour';
begin
  if p_pin !~ '^\d{4}$' then return jsonb_build_object('xato', 'PIN 4 ta raqam bo''lishi kerak'); end if;
  select * into s from sessiyalar where token_xesh = p_token_xesh and muddat > now();
  if not found then return jsonb_build_object('xato', 'kirish_kerak'); end if;
  select * into u from foydalanuvchilar where id = s.foydalanuvchi_id for update;
  if u.pin_xesh is not null and (s.pin_muddat is null or s.pin_muddat <= now()) then
    return jsonb_build_object('xato', 'pin_kerak');
  end if;
  update foydalanuvchilar set pin_xesh = crypt(p_pin, gen_salt('bf', 8)), pin_xato = 0, pin_blok = null where id = u.id;
  update sessiyalar set pin_muddat = m where id = s.id;
  return jsonb_build_object('ok', true, 'pin_muddat', m);
end $$;

-- PIN kiritish: to'g'ri bo'lsa seans 1 soatga ochiladi
create or replace function public.pin_kirit(p_token_xesh text, p_pin text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare s sessiyalar; u foydalanuvchilar; m timestamptz := now() + interval '1 hour';
begin
  select * into s from sessiyalar where token_xesh = p_token_xesh and muddat > now();
  if not found then return jsonb_build_object('xato', 'kirish_kerak'); end if;
  select * into u from foydalanuvchilar where id = s.foydalanuvchi_id for update;
  if u.pin_xesh is null then return jsonb_build_object('xato', 'pin_yoq'); end if;
  if u.pin_blok is not null and u.pin_blok > now() then
    return jsonb_build_object('xato', format('Ko''p xato. %s daqiqadan keyin urining yoki botga /pin yozing.',
      ceil(extract(epoch from u.pin_blok - now()) / 60)::int));
  end if;
  if p_pin ~ '^\d{4}$' and crypt(p_pin, u.pin_xesh) = u.pin_xesh then
    update foydalanuvchilar set pin_xato = 0, pin_blok = null where id = u.id;
    update sessiyalar set pin_muddat = m where id = s.id;
    return jsonb_build_object('ok', true, 'pin_muddat', m);
  end if;
  if u.pin_xato + 1 >= 5 then
    update foydalanuvchilar set pin_xato = 0, pin_blok = now() + interval '15 minutes' where id = u.id;
    update sessiyalar set pin_muddat = null where foydalanuvchi_id = u.id;
    return jsonb_build_object('xato', 'PIN 5 marta xato. 15 daqiqaga bloklandi. Esdan chiqqan bo''lsa — botga /pin yozing.');
  end if;
  update foydalanuvchilar set pin_xato = u.pin_xato + 1 where id = u.id;
  return jsonb_build_object('xato', format('PIN noto''g''ri. Yana %s ta urinish qoldi.', 4 - u.pin_xato), 'qolgan', 4 - u.pin_xato);
end $$;

-- Qo'lda qulflash
create or replace function public.qulfla(p_token_xesh text) returns void
language sql security definer set search_path = public as $$
  update sessiyalar set pin_muddat = null where token_xesh = p_token_xesh;
$$;

-- Bot /pin: PIN'ni tozalash (keyingi kirishda yangisi so'raladi), hamma seanslar qulflanadi
create or replace function public.pin_tozala(f bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  update foydalanuvchilar set pin_xesh = null, pin_xato = 0, pin_blok = null where id = f;
  update sessiyalar set pin_muddat = null where foydalanuvchi_id = f;
end $$;

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on all functions in schema public to service_role;
