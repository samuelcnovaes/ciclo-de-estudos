-- Administrative study-data backup. Auth credentials and access roles are never exported/restored.
create or replace function performance_private.platform_study_backup(target_email text default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 if auth.uid() is null or not exists(select 1 from public.platform_access where user_id=auth.uid() and active and role='admin') then raise exception 'Somente administradores ativos podem gerar backups.' using errcode='42501'; end if;
 if target_email is not null and not exists(select 1 from auth.users where lower(email)=lower(btrim(target_email))) then raise exception 'Usuário não encontrado.';end if;
 select jsonb_build_object('format','platform-study-backup','version',1,'project','hksxuvnevztwnyfbuftx','createdAt',now(),'accounts',coalesce(jsonb_agg(jsonb_build_object('userId',u.id,'email',u.email,'name',coalesce(u.raw_user_meta_data->>'first_name',''),'cycle',case when c.user_id is null then null else jsonb_build_object('payload',c.payload,'version',c.version,'updatedAt',c.updated_at) end,'performance',case when p.user_id is null then null else jsonb_build_object('payload',p.payload,'version',p.version,'updatedAt',p.updated_at) end) order by u.email),'[]'::jsonb)) into result from auth.users u left join public.ciclo_study_state c on c.user_id=u.id left join public.performance_report_state p on p.user_id=u.id where target_email is null or lower(u.email)=lower(btrim(target_email));
 insert into public.platform_access_audit(actor,target,application,action) values(auth.uid(),(select id from auth.users where lower(email)=lower(btrim(target_email))),'backup','export');
 return result;
end $$;
revoke all on function performance_private.platform_study_backup(text) from public,anon;
grant execute on function performance_private.platform_study_backup(text) to authenticated;
create or replace function public.platform_study_backup(target_email text default null) returns jsonb language sql security invoker set search_path='' as $$select performance_private.platform_study_backup(target_email)$$;
revoke all on function public.platform_study_backup(text) from public,anon;
grant execute on function public.platform_study_backup(text) to authenticated;

create or replace function performance_private.platform_restore_study_backup(backup jsonb,expected jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare item jsonb; prior jsonb; uid uuid; cv bigint; pv bigint; restored integer:=0;
begin
 if auth.uid() is null or not exists(select 1 from public.platform_access where user_id=auth.uid() and active and role='admin') then raise exception 'Somente administradores ativos podem restaurar backups.' using errcode='42501';end if;
 if backup->>'format' is distinct from 'platform-study-backup' or backup->>'version' is distinct from '1' or backup->>'project' is distinct from 'hksxuvnevztwnyfbuftx' or jsonb_typeof(backup->'accounts') is distinct from 'array' or jsonb_typeof(expected) is distinct from 'array' then raise exception 'Arquivo de backup inválido.';end if;
 if jsonb_array_length(backup->'accounts')<1 or jsonb_array_length(backup->'accounts')>10000 or (select count(*)<>count(distinct lower(value->>'email')) from jsonb_array_elements(backup->'accounts')) then raise exception 'Lista de usuários inválida ou duplicada.';end if;
 lock table public.ciclo_study_state,public.performance_report_state in share row exclusive mode;
 for item in select value from jsonb_array_elements(backup->'accounts') loop
  select id into uid from auth.users where lower(email)=lower(btrim(item->>'email'));if uid is null then raise exception 'Conta não encontrada: %. Cadastre a conta antes de restaurar.',item->>'email';end if;
  select value into prior from jsonb_array_elements(expected) where lower(value->>'email')=lower(item->>'email');if prior is null then raise exception 'Confira novamente os dados atuais antes de restaurar.';end if;
  select version into cv from public.ciclo_study_state where user_id=uid;select version into pv from public.performance_report_state where user_id=uid;
  if cv is distinct from (prior->>'cycleVersion')::bigint or pv is distinct from (prior->>'performanceVersion')::bigint then raise exception 'Os dados de % mudaram. Gere uma nova conferência.',item->>'email';end if;
  if (item->'cycle' is null or item->'cycle'='null'::jsonb) and (item->'performance' is null or item->'performance'='null'::jsonb) then continue;end if;
  if item->'cycle' is not null and item->'cycle'<>'null'::jsonb then
   if jsonb_typeof(item->'cycle'->'payload') is distinct from 'object' then raise exception 'Planejamento inválido.';end if;
   insert into public.ciclo_study_state(user_id,payload) values(uid,item->'cycle'->'payload') on conflict(user_id) do update set payload=excluded.payload;
  end if;
  if item->'performance' is not null and item->'performance'<>'null'::jsonb then
   if jsonb_typeof(item->'performance'->'payload') is distinct from 'object' then raise exception 'Desempenho inválido.';end if;
   insert into public.performance_report_state(user_id,payload) values(uid,item->'performance'->'payload') on conflict(user_id) do update set payload=excluded.payload;
  end if;
  insert into public.platform_access_audit(actor,target,application,action) values(auth.uid(),uid,'backup','restore');restored:=restored+1;
 end loop;
 return jsonb_build_object('restored',restored);
end $$;
revoke all on function performance_private.platform_restore_study_backup(jsonb,jsonb) from public,anon;
grant execute on function performance_private.platform_restore_study_backup(jsonb,jsonb) to authenticated;
create or replace function public.platform_restore_study_backup(backup jsonb,expected jsonb) returns jsonb language sql security invoker set search_path='' as $$select performance_private.platform_restore_study_backup(backup,expected)$$;
revoke all on function public.platform_restore_study_backup(jsonb,jsonb) from public,anon;
grant execute on function public.platform_restore_study_backup(jsonb,jsonb) to authenticated;
