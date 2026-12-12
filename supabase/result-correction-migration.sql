-- Apply after match-results-migration.sql. This does not reopen ended sessions.
begin;
create or replace function public.rally_correct_result(
 p_id uuid,p_version bigint,p_match_index integer,p_expected integer,p_winner integer
) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare s rally_sessions; match jsonb; old_winner jsonb; next_winner jsonb;
begin
 select * into s from rally_sessions where id=p_id for update;
 if not found or auth.uid() is null or s.host_id is distinct from auth.uid() then
  raise exception 'Host access required';
 end if;
 if (p_winner is not null and p_winner not in (0,1)) or
    (p_expected is not null and p_expected not in (0,1)) then
  raise exception 'Invalid winner';
 end if;
 if s.version is distinct from p_version then raise exception 'Session changed. Refresh and try again.'; end if;
 if p_match_index is null or p_match_index < 0 or
    jsonb_typeof(s.state->'matchHistory') is distinct from 'array' then
  raise exception 'Match not found';
 end if;
 match := s.state->'matchHistory'->p_match_index;
 if jsonb_typeof(match) is distinct from 'object' or not (match ? 'winner') then
  raise exception 'Match not found';
 end if;
 old_winner := coalesce(to_jsonb(p_expected),'null'::jsonb);
 next_winner := coalesce(to_jsonb(p_winner),'null'::jsonb);
 if match->'winner' is distinct from old_winner then
  raise exception 'This result changed. Reopen Edit result and review it again.';
 end if;
 if match->'winner' is distinct from next_winner then
  update rally_sessions
   set state=jsonb_set(s.state,array['matchHistory',p_match_index::text,'winner'],next_winner,false),
       version=s.version+1
   where id=p_id returning * into s;
 end if;
 return jsonb_build_object('state',s.state,'version',s.version,'isHost',true);
end $$;
revoke all on function public.rally_correct_result(uuid,bigint,integer,integer,integer) from public,anon,authenticated;
grant execute on function public.rally_correct_result(uuid,bigint,integer,integer,integer) to authenticated;
commit;
