-- Har 10 daqiqada botni "uyg'otadi": kunlik/haftalik/oylik xulosa va takroriy to'lovlarni vaqti kelganda yuboradi.
-- Bot tomoni idempotent: har bir xulosa kuniga bir martadan ortiq yuborilmaydi.
-- (Mahalliy sinovda pg_cron / pg_net bo'lmasa — o'tkazib yuboriladi.)
do $$
begin
  if not exists (select 1 from pg_available_extensions where name = 'pg_cron')
     or not exists (select 1 from pg_available_extensions where name = 'pg_net') then
    raise notice 'pg_cron yoki pg_net yo''q — rejali vazifa o''rnatilmadi';
    return;
  end if;

  create extension if not exists pg_cron with schema pg_catalog;
  create extension if not exists pg_net with schema extensions;

  perform cron.schedule(
    'moliya-rejali',
    '*/10 * * * *',
    $cmd$
      select net.http_post(
        url     := 'https://ngopcjgkpdixdjsyouxv.supabase.co/functions/v1/telegram-bot?vazifa=rejali',
        body    := '{}'::jsonb,
        headers := '{"Content-Type": "application/json"}'::jsonb
      )
    $cmd$
  );
end $$;
