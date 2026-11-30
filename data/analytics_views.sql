create schema if not exists analytics;

revoke all on schema analytics from public, anon, authenticated;

create table if not exists analytics.config (
  salt text not null default gen_random_uuid()::text
);

insert into analytics.config (salt)
select gen_random_uuid()::text
where not exists (select 1 from analytics.config);

revoke all on analytics.config from public, anon, authenticated;

create or replace view analytics.answers as
select
  a.id,
  md5(a.user_id::text || (select salt from analytics.config limit 1)) as learner,
  a.hanzi,
  a.correct,
  a.response_ms,
  a.exercise_type,
  a.skill,
  a.source,
  a.policy,
  a.created_at,
  (select min(w.hsk_level) from public.words w where w.hanzi = a.hanzi) as word_hsk,
  p.hsk_level as learner_hsk
from public.answer_events a
join public.profiles p on p.id = a.user_id and p.research_consent is true;

create or replace view analytics.recommendations as
select
  r.id,
  md5(r.user_id::text || (select salt from analytics.config limit 1)) as learner,
  r.rec_type,
  r.reason,
  r.score,
  r.rank,
  r.action,
  r.policy,
  r.created_at
from public.recommendation_events r
join public.profiles p on p.id = r.user_id and p.research_consent is true;

revoke all on analytics.answers from public, anon, authenticated;
revoke all on analytics.recommendations from public, anon, authenticated;