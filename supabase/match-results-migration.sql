-- Apply after ended-session-migration.sql. Only the original host can read an ended session.
begin;
create or replace function public.rally_get(p_id uuid) returns jsonb language sql security definer set search_path=public,pg_temp as $$
 select case when coalesce((state->>'live')::boolean,false) or host_id=auth.uid()
             then jsonb_build_object('state',state,'version',version,'isHost',coalesce(host_id=auth.uid(),false))
             else jsonb_build_object('ended',true) end
 from rally_sessions where id=p_id $$;
create or replace function public.rally_my_sessions() returns jsonb language sql security definer set search_path=public,pg_temp as $$
 select coalesce(jsonb_agg(jsonb_build_object('state',state,'version',version) order by created_at desc),'[]'::jsonb)
 from rally_sessions where host_id=auth.uid() and (
  coalesce((state->>'live')::boolean,false) or
  case when jsonb_typeof(state->'matchHistory')='array' then jsonb_array_length(state->'matchHistory')>0 else false end
 ) $$;
commit;
