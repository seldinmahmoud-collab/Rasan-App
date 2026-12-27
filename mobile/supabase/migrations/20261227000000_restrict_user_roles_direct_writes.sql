-- Authenticated clients may read roles but must use authorized
-- security-definer workflows for role changes.
revoke all on table public.user_roles from anon, public, authenticated;
revoke all (user_id, role, granted_by, granted_at)
  on table public.user_roles from anon, public, authenticated;
grant select on table public.user_roles to authenticated;
