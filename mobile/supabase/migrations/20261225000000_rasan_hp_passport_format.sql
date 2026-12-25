-- Additive migration: issue new RASAN Digital Horse Passport IDs as
-- RASAN-HP-000001 through RASAN-HP-999999.
--
-- Existing passport IDs and verified_horses relationships are preserved.
--
-- Transaction boundary:
--   This migration is safe to execute in an explicit PostgreSQL transaction.
-- Sequence setval() is a PostgreSQL nontransactional sequence operation:
--   a forward-only setval() may survive a later migration rollback. This
-- migration only advances, never decreases, and never cycles.

begin;

-- Preflight 1: no table or ID-format mutation occurs before these checks.
do $$
declare
  v_unknown_count bigint;
  v_sequence_last bigint;
begin
  if to_regclass('public.verified_horses') is null then
    raise exception 'The verified_horses table is required before this migration';
  end if;

  select count(*)
  into v_unknown_count
  from public.verified_horses
  where passport_id is null
     or (
       passport_id !~ '^RASAN-[0-9]{10}$'
       and passport_id !~ '^RASAN-HP-[0-9]{6}$'
     );

  if v_unknown_count > 0 then
    raise exception 'Passport format migration aborted: % existing passport ID(s) have an unsupported format',
      v_unknown_count
      using errcode = '22023';
  end if;

  select last_value
  into v_sequence_last
  from pg_sequences
  where schemaname = 'public'
    and sequencename = 'rasan_horse_passport_sequence';

  -- pg_sequences.last_value is NULL for an existing sequence that has never
  -- been called. That is a valid uncalled state, not a missing sequence.
  v_sequence_last := coalesce(v_sequence_last, 0);
end;
$$;

create sequence if not exists public.rasan_horse_passport_sequence;

create or replace function public.format_rasan_hp_passport_id(p_number bigint)
returns text
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_number is null or p_number < 1 or p_number > 999999 then
    raise exception 'RASAN Digital Horse Passport sequence value must be between 1 and 999999'
      using errcode = '22023';
  end if;
  return 'RASAN-HP-' || lpad(p_number::text, 6, '0');
end;
$$;

create or replace function public.reserve_rasan_hp_passport_id(
  p_sequence regclass default 'public.rasan_horse_passport_sequence'::regclass
)
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_number bigint;
begin
  begin
    v_number := nextval(p_sequence);
  exception
    when sqlstate '2200H' then
      raise exception 'RASAN Digital Horse Passport capacity exhausted; no passport ID was issued'
        using errcode = 'P0001';
  end;

  begin
    return public.format_rasan_hp_passport_id(v_number);
  exception
    when sqlstate '22023' then
      raise exception 'RASAN Digital Horse Passport capacity exhausted; no passport ID was issued'
        using errcode = 'P0001';
  end;
end;
$$;

revoke all on function public.format_rasan_hp_passport_id(bigint) from public, anon, authenticated;
revoke all on function public.reserve_rasan_hp_passport_id(regclass) from public, anon, authenticated;

-- Sequence preflight and forward-only synchronization.
do $$
declare
  v_hp_max bigint := 0;
  v_sequence_last bigint;
  v_sequence_uncalled boolean := false;
begin
  select coalesce(max(
    substring(passport_id from '^RASAN-HP-([0-9]{6})$')::bigint
  ), 0)
  into v_hp_max
  from public.verified_horses
  where passport_id ~ '^RASAN-HP-[0-9]{6}$';

  select last_value
  into v_sequence_last
  from pg_sequences
  where schemaname = 'public'
    and sequencename = 'rasan_horse_passport_sequence';

  v_sequence_uncalled := v_sequence_last is null;
  v_sequence_last := coalesce(v_sequence_last, 0);

  -- A legacy sequence that is already above the new namespace is exhausted.
  -- Leave it untouched. nextval() may continue advancing it, but the
  -- formatter will reject every value above 999999, so it cannot recycle.
  if v_sequence_uncalled then
    alter sequence public.rasan_horse_passport_sequence
      as bigint
      increment by 1
      minvalue 1
      maxvalue 999999
      no cycle;

    -- Preserve the uncalled state. Do not setval. The next nextval() will
    -- return the sequence start value, 1, producing RASAN-HP-000001.
    if v_hp_max > 0 then
      perform setval(
        'public.rasan_horse_passport_sequence',
        v_hp_max,
        true
      );
    end if;
  elsif v_sequence_last > 999999 then
    -- Do not alter MAXVALUE here: PostgreSQL cannot safely lower a sequence
    -- below an existing last_value above 999999. Disable cycling and leave
    -- the existing state untouched; the formatter rejects every legacy value
    -- above 999999, so no recycled HP passport can be issued.
    alter sequence public.rasan_horse_passport_sequence no cycle;
    raise notice 'RASAN horse passport sequence was already exhausted at %; no sequence reset or decrease occurred',
      v_sequence_last;
  else
    alter sequence public.rasan_horse_passport_sequence
      as bigint
      increment by 1
      minvalue 1
      maxvalue 999999
      no cycle;

    -- setval is only used when an existing HP ID is ahead of the sequence
    -- state. It reserves that existing ID and advances, never decreases.
    if v_hp_max > v_sequence_last then
      perform setval(
        'public.rasan_horse_passport_sequence',
        v_hp_max,
        true
      );
    end if;
  end if;
end;
$$;

alter table public.verified_horses
  alter column passport_id set default public.reserve_rasan_hp_passport_id();

alter table public.verified_horses
  drop constraint if exists verified_horses_passport_id_format_check;

alter table public.verified_horses
  add constraint verified_horses_passport_id_format_check
  check (
    passport_id ~ '^RASAN-[0-9]{10}$'
    or passport_id ~ '^RASAN-HP-[0-9]{6}$'
  );

create or replace function public.review_seller_horse_submission(
  p_submission_id uuid,
  p_decision text,
  p_note text default ''
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_submission public.seller_horse_submissions;
  v_passport_id text;
begin
  if not (select public.has_admin_with_mfa()) then
    raise exception 'MFA-authenticated administrator required' using errcode = '42501';
  end if;
  if p_decision not in ('verified', 'rejected') then
    raise exception 'Decision must be verified or rejected' using errcode = '22023';
  end if;

  select * into v_submission
  from public.seller_horse_submissions
  where id = p_submission_id
  for update;

  if not found or v_submission.status <> 'pending' then
    raise exception 'A pending horse submission is required' using errcode = '22023';
  end if;

  if p_decision = 'verified' then
    v_passport_id := public.reserve_rasan_hp_passport_id();

    insert into public.verified_horses (
      submission_id, seller_id, country_code, horse_data, passport_id, verified_by
    )
    values (
      v_submission.id,
      v_submission.seller_id,
      v_submission.country_code,
      v_submission.horse_data,
      v_passport_id,
      (select auth.uid())
    );
  end if;

  update public.seller_horse_submissions
  set status = p_decision,
      reviewed_by = (select auth.uid()),
      reviewed_at = now(),
      review_note = btrim(coalesce(p_note, ''))
  where id = p_submission_id;

  insert into public.admin_audit_logs (actor_id, action, entity_type, entity_id, before_data, after_data)
  values (
    (select auth.uid()),
    'horse_submission_' || p_decision,
    'seller_horse_submission',
    p_submission_id,
    jsonb_build_object('status', 'pending'),
    jsonb_build_object(
      'status',
      p_decision,
      'passport_id',
      v_passport_id,
      'note',
      btrim(coalesce(p_note, ''))
    )
  );

  return v_passport_id;
end;
$$;

revoke all on function public.review_seller_horse_submission(uuid, text, text) from public, anon;
grant execute on function public.review_seller_horse_submission(uuid, text, text) to authenticated;

commit;
