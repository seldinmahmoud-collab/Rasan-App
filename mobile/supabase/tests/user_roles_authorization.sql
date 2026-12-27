-- Run after the user_roles authorization migrations.
-- Verifies direct client writes are denied while authenticated reads remain.

do $$
declare
  v_privilege text;
  v_column text;
begin
  if not exists (
    select 1
    from pg_class
    where oid = 'public.user_roles'::regclass
      and relrowsecurity
  ) then
    raise exception 'Row-level security must remain enabled on public.user_roles';
  end if;

  if not exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'user_roles'
      and policyname = 'Users and MFA admins can view roles'
      and cmd = 'SELECT'
      and 'authenticated' = any(roles)
      and qual like '%auth.uid%'
      and qual like '%user_id%'
      and qual like '%has_admin_with_mfa%'
  ) then
    raise exception 'Authenticated role SELECT policy must remain scoped to self and MFA admins';
  end if;

  if not has_table_privilege('authenticated', 'public.user_roles', 'SELECT') then
    raise exception 'Authenticated role must retain SELECT on public.user_roles';
  end if;

  foreach v_privilege in array array['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']
  loop
    if has_table_privilege('authenticated', 'public.user_roles', v_privilege) then
      raise exception 'Authenticated role must not retain % on public.user_roles', v_privilege;
    end if;

    if has_table_privilege('anon', 'public.user_roles', v_privilege) then
      raise exception 'Anonymous role must not retain % on public.user_roles', v_privilege;
    end if;
  end loop;

  if has_table_privilege('anon', 'public.user_roles', 'SELECT') then
    raise exception 'Anonymous role must not have SELECT on public.user_roles';
  end if;

  for v_column in
    select attname
    from pg_attribute
    where attrelid = 'public.user_roles'::regclass
      and attnum > 0
      and not attisdropped
  loop
    foreach v_privilege in array array['INSERT', 'UPDATE', 'REFERENCES']
    loop
      if has_column_privilege('authenticated', 'public.user_roles', v_column, v_privilege) then
        raise exception 'Authenticated role must not retain column % on public.user_roles.%', v_privilege, v_column;
      end if;

      if has_column_privilege('anon', 'public.user_roles', v_column, v_privilege) then
        raise exception 'Anonymous role must not retain column % on public.user_roles.%', v_privilege, v_column;
      end if;
    end loop;

    if has_column_privilege('anon', 'public.user_roles', v_column, 'SELECT') then
      raise exception 'Anonymous role must not retain SELECT on public.user_roles.%', v_column;
    end if;
  end loop;
end;
$$;
