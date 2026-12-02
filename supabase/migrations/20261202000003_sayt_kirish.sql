-- Sayt (brauzer / o'rnatilgan ilova) uchun kirish: bot bergan havola yoki 6 xonali kod → sessiya tokeni.
-- Mini App esa Telegram initData imzosi bilan kiradi (bu jadvallar kerak emas).

create table public.kirish_kodlar (
  id               bigserial primary key,
  foydalanuvchi_id bigint not null references public.foydalanuvchilar(id) on delete cascade,
  kod              text not null,            -- 6 xonali, qisqa muddatli
  havola_xesh      text not null unique,     -- havoladagi uzun tokenning sha256 si
  muddat           timestamptz not null,
  ishlatilgan      timestamptz
);
create index kirish_kodlar_kod on public.kirish_kodlar (kod) where ishlatilgan is null;

create table public.sessiyalar (
  id               bigserial primary key,
  foydalanuvchi_id bigint not null references public.foydalanuvchilar(id) on delete cascade,
  token_xesh       text not null unique,     -- sha256(token); tokenning o'zi faqat brauzerda
  qurilma          text,
  yaratilgan       timestamptz not null default now(),
  oxirgi           timestamptz not null default now(),
  muddat           timestamptz not null
);

-- Kodni taxmin qilishga urinishlar (brute-force himoyasi)
create table public.kirish_xatolar (
  id     bigserial primary key,
  vaqt   timestamptz not null default now()
);

alter table public.kirish_kodlar  enable row level security;
alter table public.sessiyalar     enable row level security;
alter table public.kirish_xatolar enable row level security;

-- Bot chaqiradi: yangi kod + havola tokeni (eski ishlatilmaganlari bekor bo'ladi)
create or replace function public.kirish_kodi_yarat(f bigint, p_kod text, p_havola_xesh text) returns void
language plpgsql security definer set search_path = public as $$
begin
  update kirish_kodlar set ishlatilgan = now() where foydalanuvchi_id = f and ishlatilgan is null;
  delete from kirish_kodlar where muddat < now() - interval '1 day';
  insert into kirish_kodlar (foydalanuvchi_id, kod, havola_xesh, muddat)
  values (f, p_kod, p_havola_xesh, now() + interval '10 minutes');
end $$;

-- Sayt chaqiradi: kod yoki havola → sessiya. Natija: foydalanuvchi_id yoki null.
-- Oxirgi 15 daqiqada 20 tadan ko'p xato bo'lsa — kod bilan kirish vaqtincha yopiladi.
create or replace function public.kirish(p_kod text, p_havola_xesh text, p_token_xesh text, p_qurilma text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare k kirish_kodlar;
begin
  if p_kod is not null and (select count(*) from kirish_xatolar where vaqt > now() - interval '15 minutes') >= 20 then
    return jsonb_build_object('xato', 'Juda ko''p urinish. 15 daqiqadan keyin qayta urining.');
  end if;

  select * into k from kirish_kodlar
  where ishlatilgan is null and muddat > now()
    and ((p_havola_xesh is not null and havola_xesh = p_havola_xesh) or (p_kod is not null and kod = p_kod))
  order by id desc limit 1
  for update;

  if not found then
    if p_kod is not null then insert into kirish_xatolar default values; end if;
    delete from kirish_xatolar where vaqt < now() - interval '1 day';
    return jsonb_build_object('xato', 'Kod noto''g''ri yoki muddati o''tgan. Botga /sayt yozib yangisini oling.');
  end if;

  update kirish_kodlar set ishlatilgan = now() where id = k.id;
  insert into sessiyalar (foydalanuvchi_id, token_xesh, qurilma, muddat)
  values (k.foydalanuvchi_id, p_token_xesh, left(p_qurilma, 200), now() + interval '90 days');
  return jsonb_build_object('foydalanuvchi_id', k.foydalanuvchi_id);
end $$;

-- Har so'rovda: token → foydalanuvchi; muddat sirpanuvchi (ishlatilsa 90 kun uzayadi)
create or replace function public.sessiya_tekshir(p_token_xesh text) returns bigint
language plpgsql security definer set search_path = public as $$
declare s sessiyalar;
begin
  select * into s from sessiyalar where token_xesh = p_token_xesh and muddat > now();
  if not found then return null; end if;
  if s.oxirgi < now() - interval '1 hour' then
    update sessiyalar set oxirgi = now(), muddat = now() + interval '90 days' where id = s.id;
  end if;
  return s.foydalanuvchi_id;
end $$;

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on all functions in schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
