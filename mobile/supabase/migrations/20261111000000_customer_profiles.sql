create table if not exists public.customer_profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '' check (char_length(full_name) <= 100),
  phone_number text not null default '' check (char_length(phone_number) <= 25),
  country_code text constraint customer_profiles_country_code_check
    check (country_code is null or country_code in ('AE', 'SA', 'QA', 'BH', 'KW', 'OM')),
  city text not null default '' check (char_length(city) <= 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

do $$
begin
  alter table public.customer_profiles
    drop constraint if exists customer_profiles_country_code_check;

  alter table public.customer_profiles
    add constraint customer_profiles_country_code_check
    check (country_code is null or country_code in ('AE', 'SA', 'QA', 'BH', 'KW', 'OM'));
end;
$$;

revoke all on table public.customer_profiles from anon, public;
grant select, insert, update on table public.customer_profiles to authenticated;

alter table public.customer_profiles enable row level security;

drop policy if exists "Customers can view their own profile" on public.customer_profiles;
create policy "Customers can view their own profile"
  on public.customer_profiles for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Customers can create their own profile" on public.customer_profiles;
create policy "Customers can create their own profile"
  on public.customer_profiles for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Customers can update their own profile" on public.customer_profiles;
create policy "Customers can update their own profile"
  on public.customer_profiles for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create or replace function public.set_customer_profile_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists set_customer_profile_updated_at on public.customer_profiles;
create trigger set_customer_profile_updated_at
  before update on public.customer_profiles
  for each row execute function public.set_customer_profile_updated_at();

create or replace function public.create_customer_profile_for_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.customer_profiles (user_id)
  values (new.id)
  on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists create_customer_profile_after_signup on auth.users;
create trigger create_customer_profile_after_signup
  after insert on auth.users
  for each row execute function public.create_customer_profile_for_new_user();

insert into public.customer_profiles (user_id)
select id from auth.users
on conflict (user_id) do nothing;
