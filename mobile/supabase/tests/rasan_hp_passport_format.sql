-- RASAN staging-only checks for the RASAN-HP- migration.
-- Run only after the migration has been applied to a dedicated staging project.
-- This script is not a production or rollout command.
--
-- Set these staging-only GUC values before running:
--   select set_config('rasan.test_admin_user_id', '<existing-admin-uuid>', false);
--   select set_config('rasan.test_seller_user_id', '<existing-seller-uuid>', false);
--
-- Every permanent row mutation is inside this transaction and is rolled back.
-- Sequence operations are not rolled back; the repeated-verification test is
-- designed to avoid consuming the real passport sequence. Test-only temporary
-- sequences are isolated in pg_temp and are also not staged permanent state.

begin;

do $$
declare
  v_legacy_count bigint;
  v_hp_count bigint;
  v_unknown_count bigint;
  v_sequence record;
  v_temp_sequence regclass;
  v_direct_last_value bigint;
  v_direct_is_called boolean;
  v_admin_id uuid;
  v_seller_id uuid;
  v_submission_id_one uuid;
  v_submission_id_two uuid;
  v_test_passport_one text;
  v_test_passport_two text;
  v_test_number bigint;
  v_duplicate_passport_rejected boolean := false;
  v_duplicate_submission_rejected boolean := false;
  v_repeated_verification_rejected boolean := false;
  v_aal1_verification_rejected boolean := false;
begin
  select count(*) into v_legacy_count
  from public.verified_horses
  where passport_id ~ '^RASAN-[0-9]{10}$';

  select count(*) into v_hp_count
  from public.verified_horses
  where passport_id ~ '^RASAN-HP-[0-9]{6}$';

  select count(*) into v_unknown_count
  from public.verified_horses
  where passport_id !~ '^RASAN-[0-9]{10}$'
    and passport_id !~ '^RASAN-HP-[0-9]{6}$';

  if v_unknown_count <> 0 then
    raise exception 'Migration compatibility failure: % unsupported passport ID(s)', v_unknown_count;
  end if;

  if public.format_rasan_hp_passport_id(1) <> 'RASAN-HP-000001'
     or public.format_rasan_hp_passport_id(999999) <> 'RASAN-HP-999999'
  then
    raise exception 'Passport format failure';
  end if;

  begin
    perform public.format_rasan_hp_passport_id(0);
    raise exception 'Passport format unexpectedly accepted zero';
  exception
    when others then
      if sqlerrm = 'Passport format unexpectedly accepted zero' then raise; end if;
  end;

  begin
    perform public.format_rasan_hp_passport_id(1000000);
    raise exception 'Passport format unexpectedly accepted 1000000';
  exception
    when others then
      if sqlerrm = 'Passport format unexpectedly accepted 1000000' then raise; end if;
  end;

  select *
  into v_sequence
  from pg_sequences
  where schemaname = 'public'
    and sequencename = 'rasan_horse_passport_sequence';

  select last_value, is_called
  into v_direct_last_value, v_direct_is_called
  from public.rasan_horse_passport_sequence;

  -- pg_sequences.last_value is NULL for a valid never-called sequence.
  -- Direct last_value=1 and is_called=false confirm that state.
  -- No setval or nextval is performed on the real sequence.
  if v_sequence.last_value is null then
    if v_direct_last_value <> 1 or v_direct_is_called then
      raise exception 'Expected an uncalled staging sequence with direct last_value=1';
    end if;
  elsif v_sequence.last_value < 1 or v_sequence.last_value > 999999 then
    raise exception 'Real passport sequence state is outside the supported range';
  end if;

  if v_sequence.max_value is null
     or v_sequence.max_value <> 999999
     or v_sequence.cycle
  then
    raise exception 'Passport sequence is not capped at 999999 with cycling disabled';
  end if;

  create temp sequence rasan_hp_test_sequence
    increment by 1
    minvalue 1
    maxvalue 999999
    no cycle;

  v_temp_sequence := 'pg_temp.rasan_hp_test_sequence'::regclass;

  if public.reserve_rasan_hp_passport_id(v_temp_sequence) <> 'RASAN-HP-000001'
  then
    raise exception 'Initial temporary sequence did not generate RASAN-HP-000001';
  end if;

  perform setval(v_temp_sequence, 999998, true);

  if public.reserve_rasan_hp_passport_id(v_temp_sequence) <> 'RASAN-HP-999999'
  then
    raise exception 'Final passport ID was not generated correctly';
  end if;

  begin
    perform public.reserve_rasan_hp_passport_id(v_temp_sequence);
    raise exception 'Passport sequence unexpectedly recycled after 999999';
  exception
    when others then
      if sqlerrm = 'Passport sequence unexpectedly recycled after 999999'
         or sqlerrm not like 'RASAN Digital Horse Passport capacity exhausted%'
      then
        raise;
      end if;
  end;

  v_admin_id := nullif(current_setting('rasan.test_admin_user_id', true), '')::uuid;
  v_seller_id := nullif(current_setting('rasan.test_seller_user_id', true), '')::uuid;

  if v_admin_id is null or v_seller_id is null then
    raise exception 'Set rasan.test_admin_user_id and rasan.test_seller_user_id before staged authorization tests';
  end if;

  -- Supabase auth.uid() reads the JWT subject; auth.jwt()/MFA AAL reads
  -- request.jwt.claims. Both claims are set for this staging transaction.
  perform set_config(
    'request.jwt.claims',
    json_build_object(
      'sub', v_admin_id::text,
      'role', 'authenticated',
      'aal', 'aal2',
      'session_id', 'staging-passport-format-test'
    )::text,
    true
  );

  insert into public.user_roles (user_id, role, granted_by)
  values (v_admin_id, 'admin', v_admin_id)
  on conflict (user_id, role) do nothing;

  insert into public.seller_horse_submissions (
    seller_id, country_code, horse_data
  )
  values
    (
      v_seller_id,
      'AE',
      jsonb_build_object('name', 'Staging Passport Horse One', 'breed', 'Staging Breed')
    ),
    (
      v_seller_id,
      'AE',
      jsonb_build_object('name', 'Staging Passport Horse Two', 'breed', 'Staging Breed')
    );

  select id into v_submission_id_one
  from public.seller_horse_submissions
  where horse_data ->> 'name' = 'Staging Passport Horse One'
  order by submitted_at desc
  limit 1;

  select id into v_submission_id_two
  from public.seller_horse_submissions
  where horse_data ->> 'name' = 'Staging Passport Horse Two'
  order by submitted_at desc
  limit 1;

  -- Authorization test: AAL1 must not reach passport allocation.
  perform set_config(
    'request.jwt.claims',
    json_build_object(
      'sub', v_admin_id::text,
      'role', 'authenticated',
      'aal', 'aal1',
      'session_id', 'staging-passport-format-aal1-test'
    )::text,
    true
  );

  begin
    perform public.review_seller_horse_submission(
      v_submission_id_two,
      'verified',
      'Staging AAL1 denial test'
    );
  exception
    when others then
      v_aal1_verification_rejected := true;
  end;

  if not v_aal1_verification_rejected then
    raise exception 'AAL1 administrator verification unexpectedly succeeded';
  end if;

  -- Restore AAL2 claims for the remaining authorized staging tests.
  perform set_config(
    'request.jwt.claims',
    json_build_object(
      'sub', v_admin_id::text,
      'role', 'authenticated',
      'aal', 'aal2',
      'session_id', 'staging-passport-format-test'
    )::text,
    true
  );

  select coalesce(min(n), 0)
  into v_test_number
  from generate_series(900000, 999998) n
  where not exists (
    select 1
    from public.verified_horses
    where passport_id = 'RASAN-HP-' || lpad(n::text, 6, '0')
  );

  if v_test_number = 0 then
    raise exception 'No staging-only temporary passport suffix was available';
  end if;

  v_test_passport_one := 'RASAN-HP-' || lpad(v_test_number::text, 6, '0');

  select coalesce(min(n), 0)
  into v_test_number
  from generate_series(v_test_number + 1, 999999) n
  where not exists (
    select 1
    from public.verified_horses
    where passport_id = 'RASAN-HP-' || lpad(n::text, 6, '0')
  );

  if v_test_number = 0 then
    raise exception 'No second staging-only temporary passport suffix was available';
  end if;

  v_test_passport_two := 'RASAN-HP-' || lpad(v_test_number::text, 6, '0');

  insert into public.verified_horses (
    submission_id, seller_id, country_code, horse_data,
    passport_id, verified_by
  )
  values (
    v_submission_id_one,
    v_seller_id,
    'AE',
    jsonb_build_object('name', 'Staging Passport Horse One', 'breed', 'Staging Breed'),
    v_test_passport_one,
    v_admin_id
  );

  begin
    insert into public.verified_horses (
      submission_id, seller_id, country_code, horse_data,
      passport_id, verified_by
    )
    values (
      v_submission_id_one,
      v_seller_id,
      'AE',
      jsonb_build_object('name', 'Duplicate submission test', 'breed', 'Staging Breed'),
      v_test_passport_two,
      v_admin_id
    );
  exception
    when unique_violation then
      v_duplicate_submission_rejected := true;
  end;

  if not v_duplicate_submission_rejected then
    raise exception 'Duplicate submission_id uniqueness was not enforced';
  end if;

  begin
    insert into public.verified_horses (
      submission_id, seller_id, country_code, horse_data,
      passport_id, verified_by
    )
    values (
      v_submission_id_two,
      v_seller_id,
      'AE',
      jsonb_build_object('name', 'Duplicate passport test', 'breed', 'Staging Breed'),
      v_test_passport_one,
      v_admin_id
    );
  exception
    when unique_violation then
      v_duplicate_passport_rejected := true;
  end;

  if not v_duplicate_passport_rejected then
    raise exception 'Duplicate passport_id uniqueness was not enforced';
  end if;

  -- Mark the submission verified before calling the RPC. This reaches the
  -- repeated-verification guard before reserve_rasan_hp_passport_id() or
  -- nextval() can consume the real passport sequence.
  update public.seller_horse_submissions
  set status = 'verified',
      reviewed_by = v_admin_id,
      reviewed_at = now(),
      review_note = 'Staging repeated-verification test'
  where id = v_submission_id_two;

  begin
    perform public.review_seller_horse_submission(
      v_submission_id_two,
      'verified',
      'Repeated staging verification attempt'
    );
  exception
    when others then
      v_repeated_verification_rejected := true;
  end;

  if not v_repeated_verification_rejected then
    raise exception 'Repeated verification unexpectedly succeeded';
  end if;

  raise notice 'RASAN HP migration compatibility passed: % legacy, % HP, % unsupported',
    v_legacy_count, v_hp_count, v_unknown_count;
end;
$$;

rollback;
