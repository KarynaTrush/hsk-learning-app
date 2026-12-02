create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule(
  'xinna-send-reminders',
  '0 * * * *',
  $$
  select net.http_post(
    url := 'https://xmfbytrnbuojjlpsvvwt.supabase.co/functions/v1/send-reminders',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', 'PUT_YOUR_CRON_SECRET_HERE'),
    body := '{}'::jsonb
  );
  $$
);