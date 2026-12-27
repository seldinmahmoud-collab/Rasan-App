# Version 8 Phase 1 staging validation

This guide is for a dedicated non-production Supabase project and test accounts only. It does not authorize applying the migration to production. Never put a Supabase service-role key in the mobile app or a client-side environment variable.

## 1. Prepare staging

1. Select a dedicated Supabase staging project and take/export a recoverable database backup.
2. Confirm staging has the Email auth provider enabled. Configure the `rasan://auth/callback` and `rasan://auth/reset-password` redirect URLs as described in `AUTHENTICATION.md`.
3. Configure the mobile staging environment with only the staging project URL and publishable key. Confirm the Expo build environment points to staging, not production.
4. In **SQL Editor**, inspect whether `public.customer_profiles` exists and has RLS enabled. If it does not, apply `supabase/migrations/20261111000000_customer_profiles.sql` first. Do not rerun it blindly in a database with unknown state.
5. Apply the complete `supabase/migrations/20261116000000_seller_admin_phase1.sql` in SQL Editor. Do not run these steps against production.
6. Confirm all statements complete successfully before proceeding. The repo currently has no `supabase/config.toml` or CLI migration history setup, so a SQL Editor run will not provide automatic version tracking; record the applied migration name and date in the staging change record.

## 2. Verify schema, RLS, grants, and private storage

Run these checks in SQL Editor. All eight Version 8 application tables should have RLS enabled:

```sql
select c.relname as table_name, c.relrowsecurity as rls_enabled
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in (
    'user_roles',
    'supplier_agreement_versions',
    'seller_applications',
    'seller_agreement_signatures',
    'seller_documents',
    'seller_horse_submissions',
    'verified_horses',
    'admin_audit_logs'
  )
order by c.relname;
```

Confirm policies exist and are scoped to the expected tables:

```sql
select tablename, policyname, cmd, roles
from pg_policies
where schemaname = 'public'
  and tablename in (
    'user_roles',
    'supplier_agreement_versions',
    'seller_applications',
    'seller_agreement_signatures',
    'seller_documents',
    'seller_horse_submissions',
    'verified_horses',
    'admin_audit_logs',
    'objects'
  )
order by tablename, policyname;
```

Confirm the seller bucket is private and bounded:

```sql
select id, public, file_size_limit, allowed_mime_types
from storage.buckets
where id = 'seller-documents';
```

Expected: `public = false`, 20 MiB maximum, and only the configured PDF/JPEG/PNG/WebP types. Inspect table grants as well as policies; application/authenticated table access should not include direct decision/status updates, and `user_roles` must not grant client insert/update/delete.

## 3. Provision a staging admin safely

1. Create a dedicated, email-confirmed staging operator through Supabase Auth. Do not use a customer or seller test account as the permanent admin.
2. Resolve and independently verify that operator's exact `auth.users.id` in the staging project:

   ```sql
   select id, email, email_confirmed_at
   from auth.users
   where email = '<staging-admin-email>';
   ```

3. From trusted SQL Editor/operator access, grant only the `admin` role to that verified UUID:

   ```sql
   insert into public.user_roles (user_id, role)
   values ('<verified-staging-admin-uuid>', 'admin')
   on conflict (user_id, role) do nothing;
   ```

4. Sign in to the staging app as that operator. Enroll and verify a TOTP factor. Confirm the session reaches AAL2 before attempting administration. Do not grant the role through app metadata or client writes.
5. Confirm an admin RPC works with the AAL2 session and fails with an AAL1 session. A hidden admin route alone is not evidence of authorization; the database operation must reject it.

## 4. Run role-isolation checks

Use separate staging accounts: an ordinary customer, a pending applicant, an approved seller, and the MFA-enrolled admin. Perform these checks through the mobile app or authenticated Supabase clients using each account's own session:

| Action | Customer | Pending applicant | Approved seller | Admin at AAL1 | Admin at AAL2 |
|---|---|---|---|---|---|
| Read another user's application/profile | Denied | Denied | Denied | Denied | Allowed for admin workflow |
| Create seller application for self | Allowed | No second pending application | Denied as already approved | Allowed only as applicant, not by admin privilege | Allowed only as applicant, not by admin privilege |
| Sign unreviewed/draft agreement | Denied | Denied | Denied | Denied | Denied |
| Sign current published agreement for own pending application | Denied | Allowed | Denied | Denied | Denied |
| Approve/reject application or review documents/horses | Denied | Denied | Denied | Denied | Allowed |
| Submit horse/document | Denied | Denied | Allowed | Denied unless independently approved seller | Allowed only if independently approved seller |
| Read audit log | Denied | Denied | Denied | Denied | Allowed |

For every denied attempt, verify both an authorization error and no persisted change. Specifically test that a client cannot insert/change `user_roles`, directly change an application/document/horse status, write a passport ID, read another seller's private object, or call an admin RPC without the required admin role and AAL2.

## 5. Exercise seller agreement and approval

1. As admin at AAL2, create an agreement draft in the admin screen. Verify it is not shown to applicants and is not acceptable for signing.
2. In staging only, use text explicitly marked as a test agreement. Review/publish it as admin and verify exactly one active `published` version, a non-null reviewer/timestamp, and a content hash.
3. As a pending seller, accept the published version. Confirm the signature row records the authenticated `signer_id`, typed signer name, version ID, matching SHA-256, acceptance statement, and timestamp.
4. Attempt approval before signing and verify it is rejected. Then approve after signing with an AAL2 admin session and confirm the seller role is granted and the decision is audited.
5. Publish a newer staging agreement version. Verify an old signature no longer satisfies approval for a separate pending application; the current version must be signed.

## 6. Exercise horse validation and passport issuance

1. As a pending seller and as a customer, attempt to call `submit_seller_horse`; both must be rejected.
2. As an approved seller, submit valid data for each supported market code as needed. Verify seller ID/status/country are set server-side and submission data is visible only to that seller and MFA admins.
3. Try malformed data: missing or non-string name/breed, blank/too-short required values, unsupported fields, wrong types for optional fields, over-limit field lengths, payload over 16 KiB, and invalid country code. Each must fail with no row inserted.
4. As admin at AAL2, reject one horse; confirm it has no passport row/ID. Verify another horse; confirm one `verified_horses` row with a generated unique `RASAN-HP-000001`-style ID, matching submission data, verifier and timestamp, plus an audit record. Repeat verification and confirm the operation fails rather than creating a second passport.
5. Confirm `verified_horses` remains private to seller/admin sessions. These verified records are **not yet connected to customer horse listings or public passport views**.

## 7. Check Passport migration compatibility

1. Before applying the migration, record all existing `verified_horses.passport_id` values and `submission_id` relationships.
2. Apply `20261225000000_rasan_hp_passport_format.sql` only to dedicated staging.
3. Confirm every existing passport ID and its `submission_id` relationship is unchanged.
4. Confirm legacy `RASAN-<10 digits>` IDs remain accepted and are not renumbered.
5. Confirm newly verified horses receive `RASAN-HP-` plus exactly six digits, beginning after the maximum existing HP suffix and without moving the sequence backward.
6. Document any staging sequence gap. PostgreSQL `setval()` and `nextval()` sequence consumption is not rolled back by a SQL transaction; this migration only moves the sequence forward and never resets or cycles it.
7. For an uncalled staging sequence, confirm `pg_sequences.last_value` is `NULL` and the first newly issued passport is `RASAN-HP-000001`; the migration must not call `setval()` in this state.
6. Confirm `RASAN-HP-999999` is accepted, while the next issuance fails with a capacity-exhausted error and creates no verified row or audit change.
7. Run `mobile/supabase/tests/rasan_hp_passport_format.sql` in staging only and confirm all notices and assertions pass.

## 8. Check Storage and Version 7 regressions

1. As an approved seller, upload a valid PDF/image within 20 MiB and confirm the object is private and registered as pending. Verify customer/pending seller accounts cannot read it.
2. As admin at AAL2, open the document using the short-lived signed URL, approve/reject it, and confirm audit entry. Confirm customer and other sellers cannot request a usable URL.
3. Sign in with two different customers. Confirm each only reads/writes their own customer profile and membership remains customer-controlled by RASAN (Gold display; no seller/admin operation changes it).
4. Exercise customer home, horse browse/detail (still illustrative), auctions, account/authentication/profile, and shop flows in each configured market: AE, SA, QA, BH, KW, OM. Confirm Shopify country context and cart currency/market still follow the selected country, product details and variant selection remain functional, and unavailable/unpriced variants cannot be added to cart.

## 9. Staging exit criteria

Do not consider staging passed until the migration is applied cleanly, RLS and Storage checks match expected results, the role-denial matrix passes, seller approval requires the currently published signed agreement, MFA checks pass at both AAL1/AAL2, rejected horses have no passport, verified horse IDs are unique and correctly formatted, legacy passport IDs remain unchanged, sequence exhaustion is safe, and the Version 7 customer regression checks pass.

The agreement text/signing method still requires RASAN legal approval before production. Use a separately reviewed production migration procedure and production operator provisioning; do not copy staging data or keys into production.
