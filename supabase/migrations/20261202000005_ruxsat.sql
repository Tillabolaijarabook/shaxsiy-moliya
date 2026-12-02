-- Ruxsat: faqat berilgan Telegram ID'lar (ko'pi bilan 2 kishi). Har birining akkaunti va ma'lumotlari alohida.
-- p_ruxsat bo'sh bo'lsa — eski tartib: birinchi /start bosgan yagona egasi.
drop function if exists public.bot_foydalanuvchi(bigint, text, bigint);

create or replace function public.bot_foydalanuvchi(
  p_tg bigint, p_ism text, p_egasi bigint default null, p_ruxsat bigint[] default null
) returns public.foydalanuvchilar
language plpgsql security definer set search_path = public as $$
declare u foydalanuvchilar;
begin
  if p_ruxsat is not null and cardinality(p_ruxsat) > 0 then
    if not (p_tg = any (p_ruxsat)) then return null; end if;
    select * into u from foydalanuvchilar where telegram_id = p_tg;
    if found then return u; end if;
    if (select count(*) from foydalanuvchilar where telegram_id = any (p_ruxsat)) >= 2 then return null; end if;
  else
    select * into u from foydalanuvchilar where telegram_id = p_tg;
    if found then return u; end if;
    if p_egasi is not null and p_egasi <> p_tg then return null; end if;
    if p_egasi is null and exists (select 1 from foydalanuvchilar) then return null; end if;
  end if;
  insert into foydalanuvchilar (telegram_id, ism) values (p_tg, p_ism) returning * into u;
  perform boshlangich_toldir(u.id);
  return u;
end $$;

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on all functions in schema public to service_role;
