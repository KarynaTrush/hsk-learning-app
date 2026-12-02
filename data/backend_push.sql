create table if not exists public.push_subscriptions (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  tz text not null default 'UTC',
  lang text not null default 'ru' check (lang in ('ru', 'pl', 'en')),
  remind_hour smallint not null default 19 check (remind_hour between 0 and 23),
  enabled boolean not null default true,
  last_sent_on date,
  created_at timestamptz not null default now()
);

create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);
create index if not exists push_subscriptions_hour_idx on public.push_subscriptions (enabled, remind_hour);

alter table public.push_subscriptions enable row level security;

drop policy if exists "push select own" on public.push_subscriptions;
create policy "push select own" on public.push_subscriptions for select to authenticated using (auth.uid() = user_id);

drop policy if exists "push insert own" on public.push_subscriptions;
create policy "push insert own" on public.push_subscriptions for insert to authenticated with check (auth.uid() = user_id);

drop policy if exists "push update own" on public.push_subscriptions;
create policy "push update own" on public.push_subscriptions for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "push delete own" on public.push_subscriptions;
create policy "push delete own" on public.push_subscriptions for delete to authenticated using (auth.uid() = user_id);

revoke all on table public.push_subscriptions from anon;