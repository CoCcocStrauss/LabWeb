begin;

alter table public.experiment_sessions
  add column if not exists reading_progress jsonb;

create or replace function public.save_experiment_reading_progress(
  p_uid text,
  p_session_id uuid,
  p_secret_hash text,
  p_topic_key text,
  p_condition_n integer,
  p_progress jsonb
) returns void language plpgsql as $$
declare
  session_row public.experiment_sessions%rowtype;
  previous jsonb;
begin
  select * into session_row from public.experiment_sessions where uid = p_uid for update;
  if not found
    or session_row.session_id is distinct from p_session_id
    or session_row.session_secret_hash is null
    or session_row.session_secret_hash is distinct from p_secret_hash
    or session_row.topic_key is distinct from p_topic_key
    or session_row.condition_n is distinct from p_condition_n
    or session_row.questionnaire_version not in ('2026-11-25-v5', '2026-11-28-v6')
  then
    raise exception 'Invalid reading session' using errcode = '42501';
  end if;
  if session_row.completed_at is not null then return; end if;

  previous := session_row.reading_progress;
  if previous is not null then
    if previous->'startedAt' is distinct from p_progress->'startedAt'
      or previous->'postOrder' is distinct from p_progress->'postOrder'
      or previous->'postCues' is distinct from p_progress->'postCues'
      or previous->'cueCondition' is distinct from p_progress->'cueCondition'
      or previous->'experimentVersion' is distinct from p_progress->'experimentVersion'
      or previous->'materialsVersion' is distinct from p_progress->'materialsVersion'
    then
      raise exception 'Conflicting reading assignment' using errcode = '42501';
    end if;
    -- A delayed or repeated active checkpoint must never undo the end of reading.
    if previous->>'finishedAt' is not null
      and previous->'finishedAt' is distinct from p_progress->'finishedAt'
    then return; end if;
    if (p_progress->>'revision')::bigint <= (previous->>'revision')::bigint
      and (p_progress->>'finishedAt' is null or previous->>'finishedAt' is not null)
    then return; end if;
  end if;

  update public.experiment_sessions
  set reading_progress = p_progress || jsonb_build_object('serverSavedAt', clock_timestamp())
  where uid = p_uid;
end;
$$;

revoke all on function public.save_experiment_reading_progress(text,uuid,text,text,integer,jsonb)
  from public, anon, authenticated;
grant execute on function public.save_experiment_reading_progress(text,uuid,text,text,integer,jsonb)
  to service_role;
notify pgrst, 'reload schema';
commit;
