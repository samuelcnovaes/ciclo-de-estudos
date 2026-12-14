-- Integration test: synthetic account and all writes are rolled back.
begin;
do $$
declare test_id uuid:=gen_random_uuid();admin_id uuid;mail text;doc jsonb;expected jsonb;result jsonb;rejected boolean;before_version bigint;
begin
 select user_id into admin_id from public.platform_access where active and role='admin' limit 1;if admin_id is null then raise exception 'Test requires an administrator';end if;
 mail:='backup-test-'||test_id::text||'@example.invalid';
 insert into auth.users(id,email,raw_user_meta_data,raw_app_meta_data) values(test_id,mail,'{}','{}');
 perform set_config('request.jwt.claim.sub',test_id::text,true);
 rejected:=false;begin perform public.platform_study_backup(mail);exception when insufficient_privilege then rejected:=true;end;if not rejected then raise exception 'Member could export';end if;
 rejected:=false;begin perform public.platform_restore_study_backup('{}','[]');exception when insufficient_privilege then rejected:=true;end;if not rejected then raise exception 'Member could restore';end if;
 perform set_config('request.jwt.claim.sub',admin_id::text,true);
 insert into public.ciclo_study_state(user_id,payload) values(test_id,'{"test":1}');
 doc:=public.platform_study_backup(mail);if jsonb_array_length(doc->'accounts')<>1 or doc->'accounts'->0->'cycle'->'payload'->>'test'<>'1' then raise exception 'Export mismatch';end if;
 select version into before_version from public.ciclo_study_state where user_id=test_id;
 expected:=jsonb_build_array(jsonb_build_object('email',mail,'cycleVersion',before_version,'performanceVersion',null));
 doc:=jsonb_set(doc,'{accounts,0,cycle,payload}','{"test":2}');
 result:=public.platform_restore_study_backup(doc,expected);if result->>'restored'<>'1' or (select payload->>'test' from public.ciclo_study_state where user_id=test_id)<>'2' then raise exception 'Restore mismatch';end if;
 rejected:=false;begin perform public.platform_restore_study_backup(doc,expected);exception when raise_exception then rejected:=true;end;if not rejected then raise exception 'Stale version accepted';end if;
 select version into before_version from public.ciclo_study_state where user_id=test_id;
 expected:=jsonb_build_array(jsonb_build_object('email',mail,'cycleVersion',before_version,'performanceVersion',null));
 doc:=jsonb_set(doc,'{accounts,0,cycle,payload}','{"test":3}');doc:=jsonb_set(doc,'{accounts}',(doc->'accounts')||jsonb_build_array(jsonb_build_object('email','missing-'||test_id::text||'@example.invalid','cycle',null,'performance',null)));
 rejected:=false;begin perform public.platform_restore_study_backup(doc,expected);exception when raise_exception then rejected:=true;end;if not rejected or (select payload->>'test' from public.ciclo_study_state where user_id=test_id)<>'2' then raise exception 'Multi-user restore was not atomic';end if;
 if has_function_privilege('anon','public.platform_study_backup(text)','execute') or has_function_privilege('anon','public.platform_restore_study_backup(jsonb,jsonb)','execute') then raise exception 'Anonymous execute granted';end if;
end $$;
rollback;
