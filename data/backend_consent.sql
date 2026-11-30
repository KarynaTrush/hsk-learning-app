alter table public.profiles add column if not exists research_consent boolean;
alter table public.profiles add column if not exists research_consent_at timestamptz;

create or replace function public.delete_my_research_data()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not authenticated';
  end if;
  delete from public.answer_events where user_id = uid;
  delete from public.recommendation_events where user_id = uid;
end;
$$;

revoke execute on function public.delete_my_research_data() from public, anon;
grant execute on function public.delete_my_research_data() to authenticated;
