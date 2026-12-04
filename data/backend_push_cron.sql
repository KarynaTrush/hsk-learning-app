create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule(
  'xinna-send-reminders',
  '0 * * * *',
  $$
  select net.http_post(
    url := 'https://xmfbytrnbuojjlpsvvwt.supabase.co/functions/v1/send-reminders',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', 'XinnaSecuredCron2026_x7k9!'),
    body := '{}'::jsonb
  );
  $$
);