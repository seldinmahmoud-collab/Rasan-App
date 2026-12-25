-- Local-only Digital Horse Passport integration test.
--
-- Run only against a fresh, disposable local Supabase database. Never run this
-- file against staging or production. This test requires an empty
-- public.verified_horses table and the real passport sequence to be uncalled
-- at last_value=1, with MAXVALUE 999999 and NO CYCLE.
--
-- IMPORTANT: a SQL GUC is only an operator confirmation latch; PostgreSQL
-- cannot prove from inside the container that it is local. Before execution,
-- independently verify from the host that:
--   1. `docker context inspect "$(docker context show)"` identifies this
--      Codespace's local Docker daemon, not a remote Docker context.
--   2. `<LOCAL_DB_CONTAINER>` is the running database container belonging to
--      the intended disposable Supabase project, and its host mapping matches
--      `127.0.0.1:<LOCAL_DB_PORT>`. Inspect it with
--      `docker inspect --format '{{.Name}} {{.State.Running}} {{json .NetworkSettings.Ports}}' <LOCAL_DB_CONTAINER>`.
--   3. `supabase status --workdir <LOCAL_PROJECT_DIR>` reports the local
--      database target at `127.0.0.1:<LOCAL_DB_PORT>/postgres`, and
--      `<LOCAL_PROJECT_DIR>/supabase/.temp/project-ref` is absent.
--      Supabase status may display generated local keys; do not copy or share
--      its full output.
--
-- Safe one-session execution from the host (replace every placeholder with
-- values verified for the disposable local project; do not use credentials):
--
-- LOCAL_PROJECT_DIR="<LOCAL_PROJECT_DIR>"
-- LOCAL_DB_CONTAINER="<LOCAL_DB_CONTAINER>"
-- LOCAL_DB_PORT="<LOCAL_DB_PORT>"
-- TEST_FILE="<PATH_TO_THIS_TEST_FILE>"
-- ADMIN_USER_ID="<LOCAL_ADMIN_AUTH_USER_UUID>"
-- SELLER_USER_ID="<LOCAL_SELLER_AUTH_USER_UUID>"
-- TARGET_CONFIRM="LOCAL_DOCKER_CONFIRMED:${LOCAL_DB_CONTAINER}@127.0.0.1:${LOCAL_DB_PORT}/postgres"
--
-- test ! -e "$LOCAL_PROJECT_DIR/supabase/.temp/project-ref"
-- {
--   printf "SELECT set_config('rasan.local_test_target','%s',false);\n" "$TARGET_CONFIRM"
--   printf "SELECT set_config('rasan.test_admin_user_id','%s',false);\n" "$ADMIN_USER_ID"
--   printf "SELECT set_config('rasan.test_seller_user_id','%s',false);\n" "$SELLER_USER_ID"
--   cat "$TEST_FILE"
-- } | docker exec -i "$LOCAL_DB_CONTAINER" \
--     psql -X -v ON_ERROR_STOP=1 -U postgres -d postgres -f -
--
-- This starts one psql session inside the named container. The three GUCs and
-- this test's SQL are sent through that session. Do not split them across
-- separate `supabase db query` calls.
--
-- The test creates no Auth users. Test roles and table rows are rolled back.
-- PostgreSQL sequence advances are not transactional: successful verification
-- consumes the real local sequence's first value even though the transaction
-- rolls back. A failure after allocation may also consume a value. Do not
-- rerun against that database; discard it and provision a fresh disposable
-- local database before another run.

begin;

do $passport_local_test$
declare
  v_local_target text;
  v_admin_id uuid;
  v_seller_id uuid;
  v_submission_id uuid;
  v_duplicate_submission_id uuid;
  v_returned_passport_id text;
  v_retry_passport_id text;
  v_attempt_succeeded boolean;
  v_duplicate_insert_succeeded boolean;
  v_error_code text;
  v_error_message text;
  v_constraint_name text;
  v_before_last_value bigint;
  v_after_last_value bigint;
  v_before_is_called boolean;
  v_after_is_called boolean;
  v_max_value bigint;
  v_cycle boolean;
  v_verified_count bigint;
begin
  v_local_target := current_setting('rasan.local_test_target', true);
  if v_local_target is null
     or v_local_target !~ '^LOCAL_DOCKER_CONFIRMED:[A-Za-z0-9_.-]+@127[.]0[.]0[.]1:[0-9]{1,5}/postgres$'
  then
    raise exception 'Local-only guard failed; independently verify the local Docker target and set the confirmation GUC'
      using errcode = '42501';
  end if;

  if current_database() <> 'postgres' then
    raise exception 'Local-only guard failed; expected the local postgres database'
      using errcode = '42501';
  end if;

  v_admin_id := nullif(current_setting('rasan.test_admin_user_id', true), '')::uuid;
  v_seller_id := nullif(current_setting('rasan.test_seller_user_id', true), '')::uuid;

  if v_admin_id is null or v_seller_id is null or v_admin_id = v_seller_id then
    raise exception 'Two distinct local Auth user IDs are required';
  end if;

  if not exists (select 1 from auth.users where id = v_admin_id)
     or not exists (select 1 from auth.users where id = v_seller_id)
  then
    raise exception 'Both test IDs must identify existing Auth users in this local database';
  end if;

  if exists (
    select 1
    from public.user_roles
    where user_id = v_seller_id
      and role = 'admin'
  ) then
    raise exception 'The seller test user must not have the admin role';
  end if;

  if exists (select 1 from public.verified_horses) then
    raise exception 'Fresh local verified_horses table required for the expected first passport ID';
  end if;

  select q.last_value, q.is_called
  into v_before_last_value, v_before_is_called
  from public.rasan_horse_passport_sequence as q;

  select s.max_value, s.cycle
  into v_max_value, v_cycle
  from pg_sequences as s
  where s.schemaname = 'public'
    and s.sequencename = 'rasan_horse_passport_sequence';

  if v_before_last_value is distinct from 1
     or v_before_is_called is distinct from false
     or v_max_value is distinct from 999999
     or v_cycle is distinct from false
  then
    raise exception 'Expected a fresh local sequence (last_value=1, is_called=false, max_value=999999, no cycle)';
  end if;

  insert into public.user_roles (user_id, role, granted_by)
  values (v_admin_id, 'admin', v_admin_id)
  on conflict (user_id, role) do nothing;

  insert into public.user_roles (user_id, role, granted_by)
  values (v_seller_id, 'seller', v_admin_id)
  on conflict (user_id, role) do nothing;

  insert into public.seller_horse_submissions (
    seller_id, country_code, horse_data
  )
  values (
    v_seller_id,
    'AE',
    jsonb_build_object('name', 'Local Passport Workflow Horse', 'breed', 'Test Breed')
  )
  returning id into v_submission_id;

  perform set_config('request.jwt.claim.sub', v_admin_id::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config(
    'request.jwt.claims',
    jsonb_build_object(
      'sub', v_admin_id::text,
      'role', 'authenticated',
      'aal', 'aal1',
      'session_id', 'rasan-local-aal1-denial'
    )::text,
    true
  );

  select q.last_value, q.is_called
  into v_before_last_value, v_before_is_called
  from public.rasan_horse_passport_sequence as q;

  v_attempt_succeeded := false;
  v_error_code := null;
  v_error_message := null;
  begin
    v_returned_passport_id := public.review_seller_horse_submission(
      v_submission_id,
      'verified',
      'Local AAL1 denial test'
    );
    v_attempt_succeeded := true;
  exception
    when others then
      get stacked diagnostics
        v_error_code = returned_sqlstate,
        v_error_message = message_text;
  end;

  select q.last_value, q.is_called
  into v_after_last_value, v_after_is_called
  from public.rasan_horse_passport_sequence as q;

  if v_after_last_value is distinct from v_before_last_value
     or v_after_is_called is distinct from v_before_is_called
  then
    raise exception 'AAL1 denial changed the real local sequence: before=(%,%), after=(%,%)',
      v_before_last_value, v_before_is_called, v_after_last_value, v_after_is_called;
  end if;

  if v_attempt_succeeded then
    raise exception 'AAL1 administrator unexpectedly verified a horse';
  end if;

  if v_error_code is distinct from '42501'
     or v_error_message is distinct from 'MFA-authenticated administrator required'
  then
    raise exception 'AAL1 denial mismatch: SQLSTATE %, message %', v_error_code, v_error_message;
  end if;

  perform set_config('request.jwt.claim.sub', v_seller_id::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config(
    'request.jwt.claims',
    jsonb_build_object(
      'sub', v_seller_id::text,
      'role', 'authenticated',
      'aal', 'aal2',
      'session_id', 'rasan-local-seller-denial'
    )::text,
    true
  );

  select q.last_value, q.is_called
  into v_before_last_value, v_before_is_called
  from public.rasan_horse_passport_sequence as q;

  v_attempt_succeeded := false;
  v_error_code := null;
  v_error_message := null;
  begin
    v_returned_passport_id := public.review_seller_horse_submission(
      v_submission_id,
      'verified',
      'Local seller AAL2 denial test'
    );
    v_attempt_succeeded := true;
  exception
    when others then
      get stacked diagnostics
        v_error_code = returned_sqlstate,
        v_error_message = message_text;
  end;

  select q.last_value, q.is_called
  into v_after_last_value, v_after_is_called
  from public.rasan_horse_passport_sequence as q;

  if v_after_last_value is distinct from v_before_last_value
     or v_after_is_called is distinct from v_before_is_called
  then
    raise exception 'Seller denial changed the real local sequence: before=(%,%), after=(%,%)',
      v_before_last_value, v_before_is_called, v_after_last_value, v_after_is_called;
  end if;

  if v_attempt_succeeded then
    raise exception 'AAL2 seller/non-admin unexpectedly verified a horse';
  end if;

  if v_error_code is distinct from '42501'
     or v_error_message is distinct from 'MFA-authenticated administrator required'
  then
    raise exception 'Seller denial mismatch: SQLSTATE %, message %', v_error_code, v_error_message;
  end if;

  perform set_config('request.jwt.claim.sub', v_admin_id::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config(
    'request.jwt.claims',
    jsonb_build_object(
      'sub', v_admin_id::text,
      'role', 'authenticated',
      'aal', 'aal2',
      'session_id', 'rasan-local-admin-success'
    )::text,
    true
  );

  v_returned_passport_id := public.review_seller_horse_submission(
    v_submission_id,
    'verified',
    'Local AAL2 success test'
  );

  if v_returned_passport_id is distinct from 'RASAN-HP-000001' then
    raise exception 'AAL2 admin returned %, expected RASAN-HP-000001', v_returned_passport_id;
  end if;

  select q.last_value, q.is_called
  into v_after_last_value, v_after_is_called
  from public.rasan_horse_passport_sequence as q;

  if v_after_last_value is distinct from 1 or v_after_is_called is distinct from true then
    raise exception 'Successful local verification should consume only value 1 (last_value=1, is_called=true)';
  end if;

  select count(*)
  into v_verified_count
  from public.verified_horses
  where submission_id = v_submission_id
    and passport_id = 'RASAN-HP-000001'
    and verified_by = v_admin_id;

  if v_verified_count <> 1 then
    raise exception 'Expected exactly one verified-horse row for the successful AAL2 review; found %',
      v_verified_count;
  end if;

  insert into public.seller_horse_submissions (
    seller_id, country_code, horse_data
  )
  values (
    v_seller_id,
    'AE',
    jsonb_build_object('name', 'Local Duplicate Passport Test Horse', 'breed', 'Test Breed')
  )
  returning id into v_duplicate_submission_id;

  select q.last_value, q.is_called
  into v_before_last_value, v_before_is_called
  from public.rasan_horse_passport_sequence as q;

  v_duplicate_insert_succeeded := false;
  v_error_code := null;
  v_error_message := null;
  v_constraint_name := null;
  begin
    insert into public.verified_horses (
      submission_id, seller_id, country_code, horse_data, passport_id, verified_by
    )
    values (
      v_duplicate_submission_id,
      v_seller_id,
      'AE',
      jsonb_build_object('name', 'Duplicate Passport Test', 'breed', 'Test Breed'),
      'RASAN-HP-000001',
      v_admin_id
    );
    v_duplicate_insert_succeeded := true;
  exception
    when unique_violation then
      get stacked diagnostics
        v_error_code = returned_sqlstate,
        v_error_message = message_text,
        v_constraint_name = constraint_name;
  end;

  select q.last_value, q.is_called
  into v_after_last_value, v_after_is_called
  from public.rasan_horse_passport_sequence as q;

  if v_after_last_value is distinct from v_before_last_value
     or v_after_is_called is distinct from v_before_is_called
  then
    raise exception 'Duplicate-passport check changed the real local sequence';
  end if;

  if v_duplicate_insert_succeeded
     or v_error_code is distinct from '23505'
     or v_constraint_name is distinct from 'verified_horses_passport_id_key'
     or position('verified_horses_passport_id_key' in coalesce(v_error_message, '')) = 0
  then
    raise exception 'Duplicate-passport rejection mismatch: SQLSTATE %, constraint %, message %',
      v_error_code, v_constraint_name, v_error_message;
  end if;

  select q.last_value, q.is_called
  into v_before_last_value, v_before_is_called
  from public.rasan_horse_passport_sequence as q;

  v_attempt_succeeded := false;
  v_error_code := null;
  v_error_message := null;
  begin
    v_retry_passport_id := public.review_seller_horse_submission(
      v_submission_id,
      'verified',
      'Local repeated-verification test'
    );
    v_attempt_succeeded := true;
  exception
    when others then
      get stacked diagnostics
        v_error_code = returned_sqlstate,
        v_error_message = message_text;
  end;

  select q.last_value, q.is_called
  into v_after_last_value, v_after_is_called
  from public.rasan_horse_passport_sequence as q;

  if v_after_last_value is distinct from v_before_last_value
     or v_after_is_called is distinct from v_before_is_called
  then
    raise exception 'Repeated-verification check changed the real local sequence';
  end if;

  if v_attempt_succeeded
     or v_error_code is distinct from '22023'
     or v_error_message is distinct from 'A pending horse submission is required'
  then
    raise exception 'Repeated-verification rejection mismatch: SQLSTATE %, message %', v_error_code, v_error_message;
  end if;

  raise notice 'PASS: AAL1 denied; AAL2 seller denied; AAL2 admin received %; duplicate and repeat rejected; local sequence now last_value=1,is_called=true',
    v_returned_passport_id;
end;
$passport_local_test$;

rollback;
