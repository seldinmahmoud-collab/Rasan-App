create extension if not exists pgcrypto with schema extensions;

create table if not exists public.user_roles (
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('customer', 'seller', 'admin')),
  granted_by uuid references auth.users (id),
  granted_at timestamptz not null default now(),
  primary key (user_id, role)
);

create or replace function public.has_role(p_role text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.user_roles
    where user_id = (select auth.uid())
      and role = p_role
  );
$$;

create or replace function public.has_admin_with_mfa()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select auth.jwt() ->> 'aal') = 'aal2', false)
    and exists (
      select 1
      from public.user_roles
      where user_id = (select auth.uid())
        and role = 'admin'
    );
$$;

revoke all on function public.has_role(text) from public, anon;
revoke all on function public.has_admin_with_mfa() from public, anon;
grant execute on function public.has_role(text) to authenticated;
grant execute on function public.has_admin_with_mfa() to authenticated;

revoke all on table public.user_roles from anon, public;
grant select on table public.user_roles to authenticated;
alter table public.user_roles enable row level security;

drop policy if exists "Users and MFA admins can view roles" on public.user_roles;
create policy "Users and MFA admins can view roles"
  on public.user_roles for select to authenticated
  using ((select auth.uid()) = user_id or (select public.has_admin_with_mfa()));

create or replace function public.create_default_customer_role()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.user_roles (user_id, role)
  values (new.id, 'customer')
  on conflict (user_id, role) do nothing;
  return new;
end;
$$;

drop trigger if exists create_customer_role_after_signup on auth.users;
create trigger create_customer_role_after_signup
  after insert on auth.users
  for each row execute function public.create_default_customer_role();

insert into public.user_roles (user_id, role)
select id, 'customer' from auth.users
on conflict (user_id, role) do nothing;

create table if not exists public.supplier_agreement_versions (
  id uuid primary key default extensions.gen_random_uuid(),
  version text not null unique check (char_length(version) between 1 and 40),
  content text not null check (char_length(content) between 1 and 100000),
  content_sha256 text not null check (content_sha256 ~ '^[0-9a-f]{64}$'),
  status text not null default 'draft' check (status in ('draft', 'published', 'retired')),
  created_by uuid not null references auth.users (id),
  created_at timestamptz not null default now(),
  reviewed_by uuid references auth.users (id),
  reviewed_at timestamptz,
  published_at timestamptz,
  constraint supplier_agreement_review_fields_check check (
    (status = 'draft' and reviewed_by is null and reviewed_at is null and published_at is null)
    or (status in ('published', 'retired') and reviewed_by is not null and reviewed_at is not null and published_at is not null)
  )
);

create unique index if not exists supplier_agreement_one_published_idx
  on public.supplier_agreement_versions ((status))
  where status = 'published';

create table if not exists public.seller_applications (
  id uuid primary key default extensions.gen_random_uuid(),
  seller_id uuid not null references auth.users (id) on delete cascade,
  legal_name text not null check (char_length(legal_name) between 2 and 150),
  business_name text not null default '' check (char_length(business_name) <= 150),
  phone_number text not null check (char_length(phone_number) between 7 and 25),
  country_code text not null check (country_code in ('AE', 'SA', 'QA', 'BH', 'KW', 'OM')),
  registration_number text not null default '' check (char_length(registration_number) <= 100),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  submitted_at timestamptz not null default now(),
  decided_by uuid references auth.users (id),
  decided_at timestamptz,
  decision_reason text not null default '' check (char_length(decision_reason) <= 2000),
  constraint seller_application_decision_fields_check check (
    (status = 'pending' and decided_by is null and decided_at is null)
    or (status in ('approved', 'rejected') and decided_by is not null and decided_at is not null)
  )
);

create unique index if not exists seller_applications_one_pending_per_user_idx
  on public.seller_applications (seller_id)
  where status = 'pending';

create table if not exists public.seller_agreement_signatures (
  id uuid primary key default extensions.gen_random_uuid(),
  application_id uuid not null references public.seller_applications (id) on delete cascade,
  signer_id uuid not null references auth.users (id),
  signer_name text not null check (char_length(signer_name) between 2 and 150),
  agreement_version_id uuid not null references public.supplier_agreement_versions (id),
  agreement_sha256 text not null check (agreement_sha256 ~ '^[0-9a-f]{64}$'),
  acceptance_statement text not null,
  signed_at timestamptz not null default now(),
  unique (application_id, agreement_version_id)
);

create table if not exists public.seller_documents (
  id uuid primary key default extensions.gen_random_uuid(),
  seller_id uuid not null references auth.users (id) on delete cascade,
  document_type text not null check (char_length(document_type) between 2 and 60),
  file_name text not null check (char_length(file_name) between 1 and 255),
  object_path text not null unique,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  submitted_at timestamptz not null default now(),
  reviewed_by uuid references auth.users (id),
  reviewed_at timestamptz,
  review_note text not null default '' check (char_length(review_note) <= 2000),
  constraint seller_document_review_fields_check check (
    (status = 'pending' and reviewed_by is null and reviewed_at is null)
    or (status in ('approved', 'rejected') and reviewed_by is not null and reviewed_at is not null)
  )
);

create table if not exists public.seller_horse_submissions (
  id uuid primary key default extensions.gen_random_uuid(),
  seller_id uuid not null references auth.users (id) on delete cascade,
  country_code text not null check (country_code in ('AE', 'SA', 'QA', 'BH', 'KW', 'OM')),
  horse_data jsonb not null check (jsonb_typeof(horse_data) = 'object'),
  status text not null default 'pending' check (status in ('pending', 'verified', 'rejected')),
  submitted_at timestamptz not null default now(),
  reviewed_by uuid references auth.users (id),
  reviewed_at timestamptz,
  review_note text not null default '' check (char_length(review_note) <= 2000),
  constraint seller_horse_review_fields_check check (
    (status = 'pending' and reviewed_by is null and reviewed_at is null)
    or (status in ('verified', 'rejected') and reviewed_by is not null and reviewed_at is not null)
  )
);

create sequence if not exists public.rasan_horse_passport_sequence;

create table if not exists public.verified_horses (
  id uuid primary key default extensions.gen_random_uuid(),
  submission_id uuid not null unique references public.seller_horse_submissions (id),
  seller_id uuid not null references auth.users (id),
  country_code text not null check (country_code in ('AE', 'SA', 'QA', 'BH', 'KW', 'OM')),
  horse_data jsonb not null check (jsonb_typeof(horse_data) = 'object'),
  passport_id text not null unique default (
    'RASAN-' || lpad(nextval('public.rasan_horse_passport_sequence')::text, 10, '0')
  ),
  verified_by uuid not null references auth.users (id),
  verified_at timestamptz not null default now()
);

create table if not exists public.admin_audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid not null references auth.users (id),
  action text not null check (char_length(action) between 2 and 100),
  entity_type text not null check (char_length(entity_type) between 2 and 100),
  entity_id uuid,
  before_data jsonb,
  after_data jsonb,
  created_at timestamptz not null default now()
);

revoke all on table public.supplier_agreement_versions,
  public.seller_applications,
  public.seller_agreement_signatures,
  public.seller_documents,
  public.seller_horse_submissions,
  public.verified_horses,
  public.admin_audit_logs
from anon, public;

grant select on public.supplier_agreement_versions,
  public.seller_applications,
  public.seller_agreement_signatures,
  public.seller_documents,
  public.seller_horse_submissions,
  public.verified_horses,
  public.admin_audit_logs
to authenticated;

alter table public.supplier_agreement_versions enable row level security;
alter table public.seller_applications enable row level security;
alter table public.seller_agreement_signatures enable row level security;
alter table public.seller_documents enable row level security;
alter table public.seller_horse_submissions enable row level security;
alter table public.verified_horses enable row level security;
alter table public.admin_audit_logs enable row level security;

drop policy if exists "Applicants and MFA admins can view applications" on public.seller_applications;
create policy "Applicants and MFA admins can view applications"
  on public.seller_applications for select to authenticated
  using (seller_id = (select auth.uid()) or (select public.has_admin_with_mfa()));

drop policy if exists "Applicants and MFA admins can view signatures" on public.seller_agreement_signatures;
create policy "Applicants and MFA admins can view signatures"
  on public.seller_agreement_signatures for select to authenticated
  using (
    signer_id = (select auth.uid())
    or (select public.has_admin_with_mfa())
  );

drop policy if exists "Users can view published agreements and MFA admins can view all" on public.supplier_agreement_versions;
create policy "Users can view published agreements and MFA admins can view all"
  on public.supplier_agreement_versions for select to authenticated
  using (status = 'published' or (select public.has_admin_with_mfa()));

drop policy if exists "Approved sellers and MFA admins can view documents" on public.seller_documents;
create policy "Approved sellers and MFA admins can view documents"
  on public.seller_documents for select to authenticated
  using (seller_id = (select auth.uid()) or (select public.has_admin_with_mfa()));

drop policy if exists "Sellers and MFA admins can view horse submissions" on public.seller_horse_submissions;
create policy "Sellers and MFA admins can view horse submissions"
  on public.seller_horse_submissions for select to authenticated
  using (seller_id = (select auth.uid()) or (select public.has_admin_with_mfa()));

drop policy if exists "Sellers and MFA admins can view verified passports" on public.verified_horses;
create policy "Sellers and MFA admins can view verified passports"
  on public.verified_horses for select to authenticated
  using (
    seller_id = (select auth.uid()) or (select public.has_admin_with_mfa())
  );

drop policy if exists "MFA admins can view audit logs" on public.admin_audit_logs;
create policy "MFA admins can view audit logs"
  on public.admin_audit_logs for select to authenticated
  using ((select public.has_admin_with_mfa()));

create or replace function public.submit_seller_application(
  p_legal_name text,
  p_business_name text,
  p_phone_number text,
  p_country_code text,
  p_registration_number text default ''
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_application_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if public.has_role('seller') then
    raise exception 'This account is already an approved seller' using errcode = '42501';
  end if;
  insert into public.seller_applications (
    seller_id, legal_name, business_name, phone_number, country_code, registration_number
  )
  values (
    (select auth.uid()),
    btrim(p_legal_name),
    btrim(coalesce(p_business_name, '')),
    btrim(p_phone_number),
    p_country_code,
    btrim(coalesce(p_registration_number, ''))
  )
  returning id into v_application_id;
  return v_application_id;
end;
$$;

create or replace function public.sign_supplier_agreement(
  p_application_id uuid,
  p_agreement_version_id uuid,
  p_signer_name text,
  p_confirmed boolean
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_signature_id uuid;
  v_content_hash text;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if p_confirmed is distinct from true then
    raise exception 'Explicit agreement acceptance is required' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.seller_applications
    where id = p_application_id
      and seller_id = (select auth.uid())
      and status = 'pending'
  ) then
    raise exception 'A pending application belonging to this user is required' using errcode = '42501';
  end if;
  select content_sha256 into v_content_hash
  from public.supplier_agreement_versions
  where id = p_agreement_version_id
    and status = 'published'
  for share;
  if v_content_hash is null then
    raise exception 'A reviewed and published agreement version is required' using errcode = '22023';
  end if;
  insert into public.seller_agreement_signatures (
    application_id,
    signer_id,
    signer_name,
    agreement_version_id,
    agreement_sha256,
    acceptance_statement
  )
  values (
    p_application_id,
    (select auth.uid()),
    btrim(p_signer_name),
    p_agreement_version_id,
    v_content_hash,
    'I have read and agree to the RASAN Supplier Agreement identified by the recorded version and content hash.'
  )
  returning id into v_signature_id;
  return v_signature_id;
end;
$$;

create or replace function public.create_supplier_agreement_version(
  p_version text,
  p_content text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_version_id uuid;
  v_hash text;
begin
  if not (select public.has_admin_with_mfa()) then
    raise exception 'MFA-authenticated administrator required' using errcode = '42501';
  end if;
  v_hash := encode(extensions.digest(convert_to(p_content, 'UTF8'), 'sha256'), 'hex');
  insert into public.supplier_agreement_versions (version, content, content_sha256, created_by)
  values (btrim(p_version), p_content, v_hash, (select auth.uid()))
  returning id into v_version_id;
  insert into public.admin_audit_logs (actor_id, action, entity_type, entity_id, after_data)
  values (
    (select auth.uid()),
    'supplier_agreement_created',
    'supplier_agreement_version',
    v_version_id,
    jsonb_build_object('version', btrim(p_version), 'status', 'draft', 'content_sha256', v_hash)
  );
  return v_version_id;
end;
$$;

create or replace function public.review_supplier_agreement_version(p_version_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_version text;
  v_previous uuid;
begin
  if not (select public.has_admin_with_mfa()) then
    raise exception 'MFA-authenticated administrator required' using errcode = '42501';
  end if;
  select id into v_previous
  from public.supplier_agreement_versions
  where status = 'published'
  for update;
  update public.supplier_agreement_versions
  set status = 'retired'
  where id = v_previous;
  update public.supplier_agreement_versions
  set status = 'published',
      reviewed_by = (select auth.uid()),
      reviewed_at = now(),
      published_at = now()
  where id = p_version_id
    and status = 'draft'
  returning version into v_version;
  if v_version is null then
    raise exception 'A draft agreement version must be selected for review' using errcode = '22023';
  end if;
  insert into public.admin_audit_logs (actor_id, action, entity_type, entity_id, before_data, after_data)
  values (
    (select auth.uid()),
    'supplier_agreement_published',
    'supplier_agreement_version',
    p_version_id,
    case when v_previous is null then null else jsonb_build_object('published_version_id', v_previous) end,
    jsonb_build_object('version', v_version, 'status', 'published')
  );
end;
$$;

create or replace function public.review_seller_application(
  p_application_id uuid,
  p_decision text,
  p_reason text default ''
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_application public.seller_applications;
  v_agreement_version_id uuid;
begin
  if not (select public.has_admin_with_mfa()) then
    raise exception 'MFA-authenticated administrator required' using errcode = '42501';
  end if;
  if p_decision not in ('approved', 'rejected') then
    raise exception 'Decision must be approved or rejected' using errcode = '22023';
  end if;
  select * into v_application
  from public.seller_applications
  where id = p_application_id
  for update;
  if not found or v_application.status <> 'pending' then
    raise exception 'A pending seller application is required' using errcode = '22023';
  end if;
  if p_decision = 'approved' then
    select a.id into v_agreement_version_id
    from public.seller_agreement_signatures s
    join public.supplier_agreement_versions a on a.id = s.agreement_version_id
    where s.application_id = p_application_id
      and s.signer_id = v_application.seller_id
      and s.agreement_sha256 = a.content_sha256
      and a.status = 'published'
      and a.reviewed_at is not null
      and a.published_at is not null
    for share of a;
    if v_agreement_version_id is null then
      raise exception 'A signature for the currently reviewed agreement version is required before approval' using errcode = '22023';
    end if;
  end if;
  update public.seller_applications
  set status = p_decision,
      decided_by = (select auth.uid()),
      decided_at = now(),
      decision_reason = btrim(coalesce(p_reason, ''))
  where id = p_application_id;
  if p_decision = 'approved' then
    insert into public.user_roles (user_id, role, granted_by)
    values (v_application.seller_id, 'seller', (select auth.uid()))
    on conflict (user_id, role) do nothing;
  end if;
  insert into public.admin_audit_logs (actor_id, action, entity_type, entity_id, before_data, after_data)
  values (
    (select auth.uid()),
    'seller_application_' || p_decision,
    'seller_application',
    p_application_id,
    jsonb_build_object('status', 'pending'),
    jsonb_build_object('status', p_decision, 'reason', btrim(coalesce(p_reason, '')))
  );
end;
$$;

create or replace function public.review_seller_document(
  p_document_id uuid,
  p_decision text,
  p_note text default ''
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old_status text;
begin
  if not (select public.has_admin_with_mfa()) then
    raise exception 'MFA-authenticated administrator required' using errcode = '42501';
  end if;
  if p_decision not in ('approved', 'rejected') then
    raise exception 'Decision must be approved or rejected' using errcode = '22023';
  end if;
  update public.seller_documents
  set status = p_decision,
      reviewed_by = (select auth.uid()),
      reviewed_at = now(),
      review_note = btrim(coalesce(p_note, ''))
  where id = p_document_id and status = 'pending'
  returning 'pending' into v_old_status;
  if v_old_status is null then
    raise exception 'A pending seller document is required' using errcode = '22023';
  end if;
  insert into public.admin_audit_logs (actor_id, action, entity_type, entity_id, before_data, after_data)
  values (
    (select auth.uid()),
    'seller_document_' || p_decision,
    'seller_document',
    p_document_id,
    jsonb_build_object('status', v_old_status),
    jsonb_build_object('status', p_decision, 'note', btrim(coalesce(p_note, '')))
  );
end;
$$;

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
    insert into public.verified_horses (
      submission_id, seller_id, country_code, horse_data, verified_by
    )
    values (
      v_submission.id,
      v_submission.seller_id,
      v_submission.country_code,
      v_submission.horse_data,
      (select auth.uid())
    )
    returning passport_id into v_passport_id;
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
    jsonb_build_object('status', p_decision, 'passport_id', v_passport_id, 'note', btrim(coalesce(p_note, '')))
  );
  return v_passport_id;
end;
$$;

create or replace function public.submit_seller_horse(
  p_country_code text,
  p_horse_data jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_submission_id uuid;
begin
  if auth.uid() is null or not (select public.has_role('seller')) then
    raise exception 'Approved seller account required' using errcode = '42501';
  end if;
  if p_horse_data is null
    or jsonb_typeof(p_horse_data) <> 'object'
    or pg_column_size(p_horse_data) > 16384 then
    raise exception 'Horse submission must be a JSON object no larger than 16 KB' using errcode = '22023';
  end if;
  if (p_horse_data - array['name', 'breed', 'age', 'sex', 'location']) <> '{}'::jsonb then
    raise exception 'Horse submission contains unsupported fields' using errcode = '22023';
  end if;
  if jsonb_typeof(p_horse_data -> 'name') <> 'string'
    or char_length(btrim(p_horse_data ->> 'name')) not between 2 and 120 then
    raise exception 'Horse name must be 2 to 120 characters' using errcode = '22023';
  end if;
  if jsonb_typeof(p_horse_data -> 'breed') <> 'string'
    or char_length(btrim(p_horse_data ->> 'breed')) not between 2 and 100 then
    raise exception 'Horse breed must be 2 to 100 characters' using errcode = '22023';
  end if;
  if (p_horse_data ? 'age' and jsonb_typeof(p_horse_data -> 'age') <> 'string')
    or char_length(coalesce(p_horse_data ->> 'age', '')) > 40 then
    raise exception 'Horse age must be a string no longer than 40 characters' using errcode = '22023';
  end if;
  if (p_horse_data ? 'sex' and jsonb_typeof(p_horse_data -> 'sex') <> 'string')
    or char_length(coalesce(p_horse_data ->> 'sex', '')) > 30 then
    raise exception 'Horse sex must be a string no longer than 30 characters' using errcode = '22023';
  end if;
  if (p_horse_data ? 'location' and jsonb_typeof(p_horse_data -> 'location') <> 'string')
    or char_length(coalesce(p_horse_data ->> 'location', '')) > 120 then
    raise exception 'Horse location must be a string no longer than 120 characters' using errcode = '22023';
  end if;
  insert into public.seller_horse_submissions (seller_id, country_code, horse_data)
  values ((select auth.uid()), p_country_code, p_horse_data)
  returning id into v_submission_id;
  return v_submission_id;
end;
$$;

create or replace function public.submit_seller_document(
  p_document_type text,
  p_file_name text,
  p_object_path text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_document_id uuid;
begin
  if auth.uid() is null or not (select public.has_role('seller')) then
    raise exception 'Approved seller account required' using errcode = '42501';
  end if;
  if p_object_path not like ((select auth.uid())::text || '/%') then
    raise exception 'Document path must belong to this seller' using errcode = '42501';
  end if;
  if not exists (
    select 1
    from storage.objects
    where bucket_id = 'seller-documents'
      and name = p_object_path
  ) then
    raise exception 'The uploaded document was not found in private storage' using errcode = '22023';
  end if;
  insert into public.seller_documents (seller_id, document_type, file_name, object_path)
  values ((select auth.uid()), btrim(p_document_type), btrim(p_file_name), p_object_path)
  returning id into v_document_id;
  return v_document_id;
end;
$$;

revoke all on function public.submit_seller_application(text, text, text, text, text) from public, anon;
revoke all on function public.sign_supplier_agreement(uuid, uuid, text, boolean) from public, anon;
revoke all on function public.create_default_customer_role() from public, anon;
revoke all on function public.create_supplier_agreement_version(text, text) from public, anon;
revoke all on function public.review_supplier_agreement_version(uuid) from public, anon;
revoke all on function public.review_seller_application(uuid, text, text) from public, anon;
revoke all on function public.review_seller_document(uuid, text, text) from public, anon;
revoke all on function public.review_seller_horse_submission(uuid, text, text) from public, anon;
revoke all on function public.submit_seller_horse(text, jsonb) from public, anon;
revoke all on function public.submit_seller_document(text, text, text) from public, anon;
grant execute on function public.submit_seller_application(text, text, text, text, text) to authenticated;
grant execute on function public.sign_supplier_agreement(uuid, uuid, text, boolean) to authenticated;
grant execute on function public.create_supplier_agreement_version(text, text) to authenticated;
grant execute on function public.review_supplier_agreement_version(uuid) to authenticated;
grant execute on function public.review_seller_application(uuid, text, text) to authenticated;
grant execute on function public.review_seller_document(uuid, text, text) to authenticated;
grant execute on function public.review_seller_horse_submission(uuid, text, text) to authenticated;
grant execute on function public.submit_seller_horse(text, jsonb) to authenticated;
grant execute on function public.submit_seller_document(text, text, text) to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'seller-documents',
  'seller-documents',
  false,
  20971520,
  array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = false,
    file_size_limit = 20971520,
    allowed_mime_types = array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];

drop policy if exists "Approved sellers can upload seller documents" on storage.objects;
create policy "Approved sellers can upload seller documents"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'seller-documents'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select public.has_role('seller'))
  );

drop policy if exists "Sellers and MFA admins can read seller documents" on storage.objects;
create policy "Sellers and MFA admins can read seller documents"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'seller-documents'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or (select public.has_admin_with_mfa())
    )
  );

drop policy if exists "Sellers can remove unregistered seller document uploads" on storage.objects;
create policy "Sellers can remove unregistered seller document uploads"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'seller-documents'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select public.has_role('seller'))
    and not exists (
      select 1
      from public.seller_documents
      where object_path = storage.objects.name
        and seller_id = (select auth.uid())
    )
  );
