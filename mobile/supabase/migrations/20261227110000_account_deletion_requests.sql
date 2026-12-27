create table public.account_deletion_requests (
  id uuid primary key default extensions.gen_random_uuid(),
  -- Deliberately no auth.users foreign key: review records must not cascade away.
  user_id uuid not null,
  status text not null default 'pending'
    check (status in ('pending', 'requires_manual_action', 'rejected')),
  requested_at timestamptz not null default now(),
  reviewed_by uuid,
  reviewed_at timestamptz,
  constraint account_deletion_request_review_fields_check check (
    (status = 'pending' and reviewed_by is null and reviewed_at is null)
    or (
      status in ('requires_manual_action', 'rejected')
      and reviewed_by is not null
      and reviewed_at is not null
    )
  )
);

create unique index account_deletion_requests_one_pending_per_user_idx
  on public.account_deletion_requests (user_id)
  where status = 'pending';

revoke all on table public.account_deletion_requests from anon, authenticated, public;
grant select on table public.account_deletion_requests to authenticated;
alter table public.account_deletion_requests enable row level security;

create policy "Users and MFA admins can view account deletion requests"
  on public.account_deletion_requests for select to authenticated
  using (
    user_id = (select auth.uid())
    or (select public.has_admin_with_mfa())
  );

create function public.request_account_deletion()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_request_id uuid;
begin
  if v_user_id is null then
    raise exception 'An authenticated user is required'
      using errcode = '42501';
  end if;

  select id
  into v_request_id
  from public.account_deletion_requests
  where user_id = v_user_id
    and status = 'pending'
  order by requested_at desc
  limit 1;

  if v_request_id is not null then
    return v_request_id;
  end if;

  begin
    insert into public.account_deletion_requests (user_id)
    values (v_user_id)
    returning id into v_request_id;
  exception
    when unique_violation then
      select id
      into v_request_id
      from public.account_deletion_requests
      where user_id = v_user_id
        and status = 'pending'
      order by requested_at desc
      limit 1;
  end;

  if v_request_id is null then
    raise exception 'The account-deletion request could not be recorded';
  end if;

  return v_request_id;
end;
$$;

revoke all on function public.request_account_deletion() from public, anon;
grant execute on function public.request_account_deletion() to authenticated;

create function public.review_account_deletion_request(
  p_request_id uuid,
  p_decision text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (select public.has_admin_with_mfa()) then
    raise exception 'MFA-authenticated administrator required'
      using errcode = '42501';
  end if;

  if p_decision not in ('requires_manual_action', 'rejected') then
    raise exception 'Decision must require manual action or reject the request'
      using errcode = '22023';
  end if;

  update public.account_deletion_requests
  set status = p_decision,
      reviewed_by = (select auth.uid()),
      reviewed_at = now()
  where id = p_request_id
    and status = 'pending';

  if not found then
    raise exception 'A pending account-deletion request is required'
      using errcode = '22023';
  end if;

  insert into public.admin_audit_logs (
    actor_id, action, entity_type, entity_id, before_data, after_data
  )
  values (
    (select auth.uid()),
    'account_deletion_request_' || p_decision,
    'account_deletion_request',
    p_request_id,
    jsonb_build_object('status', 'pending'),
    jsonb_build_object('status', p_decision)
  );
end;
$$;

revoke all on function public.review_account_deletion_request(uuid, text) from public, anon;
grant execute on function public.review_account_deletion_request(uuid, text) to authenticated;
