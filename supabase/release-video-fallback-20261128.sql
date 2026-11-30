-- Apply after release-autodrive-20261128.sql. New RPCs only; existing text/video RPCs remain intact.
begin;
alter table experiment_sessions add column if not exists assignment_fallback jsonb;

create or replace function check_initial_video_fallback_v1(p_record jsonb,p_uid text,p_session_id uuid,p_n integer,p_topic text)
returns void language plpgsql as $$
begin
 if jsonb_typeof(p_record) is distinct from 'object' or p_record->>'version' is distinct from 'initial-video-error-text-v1' or
 p_record->>'uid' is distinct from p_uid or p_record->>'sessionId' is distinct from p_session_id::text or
 p_record->>'originalTopic' is distinct from 'autodrive' or p_record->>'originalExperimentVersion' is distinct from '2026-11-28-v6' or
 p_record->>'assignedTopic' is distinct from p_topic or p_topic not in ('fertility','ai') or p_n not in (8,24,48) or
 (p_record->>'conditionN')::integer is distinct from p_n or p_record->>'reason' is distinct from 'initial_video_load_error' or
 p_record->>'failureCount' is distinct from '1' or jsonb_typeof(p_record->'randomDraw') is distinct from 'number' or
 (p_record->>'randomDraw')::bigint<0 or (p_record->>'randomDraw')::bigint>4294967295 or
 p_topic is distinct from (case when (p_record->>'randomDraw')::bigint<2147483648 then 'fertility' else 'ai' end) or
 coalesce((p_record->'error'->>'code')::integer,0) not in (2,3,4) or jsonb_typeof(p_record->'error'->'message') is distinct from 'string' or
 length(p_record->'error'->>'message')>500 or jsonb_typeof(p_record->'video') is distinct from 'object' or
 jsonb_typeof(p_record->'failedAt') is distinct from 'number' or jsonb_typeof(p_record->'video'->'enteredAt') is distinct from 'number' or
 (p_record->>'failedAt')::bigint<(p_record->'video'->>'enteredAt')::bigint or
 jsonb_typeof(p_record->'video'->'initialPlayedMs') is distinct from 'number' or
 (p_record->'video'->>'initialPlayedMs')::bigint<0 or (p_record->'video'->>'initialPlayedMs')::bigint>=15000 or
 p_record->'video'->>'qualifiedAt' is not null or coalesce((p_record->'video'->>'loadErrors')::integer,0)<1 or
 coalesce((p_record->'video'->'surfaces'->>'pretest')::bigint,-1)<>0 or coalesce((p_record->'video'->'surfaces'->>'reading')::bigint,-1)<>0 or
 coalesce((p_record->'video'->>'completed')::boolean,false) and
 (p_record->'video'->>'initialPlayedMs')::bigint>=greatest(0,(p_record->'video'->>'durationMs')::bigint-350)
 then raise exception 'Invalid initial-video fallback record' using errcode='23514'; end if;
end;
$$;

create or replace function save_experiment_pretest_fallback_v1(
 p_uid text,p_session_id uuid,p_condition_n integer,p_topic_key text,p_questionnaire_version text,p_pretest jsonb,p_secret_hash text,p_permission_check jsonb,p_assignment_fallback jsonb
) returns void language plpgsql as $$
declare previous jsonb;
begin
 perform pg_advisory_xact_lock(hashtextextended(p_uid,0));
 perform check_initial_video_fallback_v1(p_assignment_fallback,p_uid,p_session_id,p_condition_n,p_topic_key);
 if (p_assignment_fallback->>'failedAt')::bigint>(p_pretest->>'startedAt')::bigint then raise exception 'Fallback after pretest' using errcode='23514'; end if;
 perform save_experiment_pretest_v7(p_uid,p_session_id,p_condition_n,p_topic_key,p_questionnaire_version,p_pretest,p_secret_hash,p_permission_check);
 select assignment_fallback into previous from experiment_sessions where uid=p_uid for update;
 if previous is not null and previous is distinct from p_assignment_fallback then raise exception 'Conflicting fallback' using errcode='23505'; end if;
 update experiment_sessions set assignment_fallback=p_assignment_fallback where uid=p_uid;
end;
$$;

create or replace function submit_experiment_fallback_v1(p_payload jsonb,p_payload_hash text,p_completion_code text,p_secret_hash text)
returns text language plpgsql as $$
declare s experiment_sessions%rowtype;
begin
 perform pg_advisory_xact_lock(hashtextextended(p_payload->>'uid',0));
 select * into s from experiment_sessions where uid=p_payload->>'uid' for update;
 if not found or s.assignment_fallback is null or s.assignment_fallback is distinct from p_payload->'assignmentFallback' then
 raise exception 'Missing or conflicting fallback' using errcode='23514'; end if;
 perform check_initial_video_fallback_v1(s.assignment_fallback,s.uid,s.session_id,s.condition_n,s.topic_key);
 return submit_experiment_v7(p_payload,p_payload_hash,p_completion_code,p_secret_hash);
end;
$$;
revoke all on function check_initial_video_fallback_v1(jsonb,text,uuid,integer,text) from public,anon,authenticated;
revoke all on function save_experiment_pretest_fallback_v1(text,uuid,integer,text,text,jsonb,text,jsonb,jsonb) from public,anon,authenticated;
revoke all on function submit_experiment_fallback_v1(jsonb,text,text,text) from public,anon,authenticated;
grant execute on function check_initial_video_fallback_v1(jsonb,text,uuid,integer,text) to service_role;
grant execute on function save_experiment_pretest_fallback_v1(text,uuid,integer,text,text,jsonb,text,jsonb,jsonb) to service_role;
grant execute on function submit_experiment_fallback_v1(jsonb,text,text,text) to service_role;
notify pgrst,'reload schema';
commit;
