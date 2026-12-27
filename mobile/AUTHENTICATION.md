# Customer authentication setup

The app uses Supabase email/password authentication with PKCE and a persisted mobile session. Local development defaults to the staging Supabase environment. Production builds must explicitly set both `APP_VARIANT` and `EXPO_PUBLIC_APP_VARIANT` to `production` and receive production Supabase URL/publishable-key variables from the EAS `production` environment. Staging profiles select only staging Supabase variables; missing values never fall back across environments. Never add a secret or service-role key to the app.

The configured production iOS bundle identifier is `com.rasanuae.app` (staging uses `com.rasanuae.app.staging`). Confirm the production identifier is registered to the RASAN Apple Developer team before provisioning signing credentials.

## Supabase settings

1. In Supabase, enable the Email provider and email confirmation.
2. Under **Authentication → URL Configuration → Redirect URLs**, allow:
   - `rasan://auth/callback`
   - `rasan://auth/reset-password`
3. Ensure the confirmation email template uses Supabase's `{{ .ConfirmationURL }}` so the requested app redirect is preserved.

The app's `rasan` scheme is declared in `app.json`. Install a development or production build after changing the scheme so iOS and Android register it; Expo Go does not provide a stable custom-scheme callback. Password recovery returns to the app and exchanges the PKCE code before allowing a new password.

Customer profile access is isolated by Row Level Security; authentication alone does not grant access to other customers' data. The profile migration and setup steps are documented below.

## Customer profile setup (Stage 7, Phase A)

The customer profile screen requires the `customer_profiles` table and its Row Level Security policies. Apply the migration before testing profile load or save:

1. Open `mobile/supabase/migrations/20261111000000_customer_profiles.sql` in the repository.
2. In the Supabase Dashboard, open **SQL Editor**, create a new query, paste the entire migration file, and select **Run**.
3. Confirm that the query completes successfully. The migration enables RLS, grants authenticated customers only `SELECT`, `INSERT`, and `UPDATE`, installs a signup trigger, and safely backfills existing auth users.
4. In SQL Editor, run this verification query and confirm that it returns `customer_profiles` with `rowsecurity = true`:

   ```sql
   select c.relname as table_name, c.relrowsecurity as rowsecurity
   from pg_class c
   join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public'
     and c.relname = 'customer_profiles';
   ```

5. Verify the three customer policies:

   ```sql
   select policyname, cmd
   from pg_policies
   where schemaname = 'public'
     and tablename = 'customer_profiles'
   order by cmd;
   ```

6. Sign in with a customer account in the app, open **Account**, and save profile details. Verify with a second customer account that the first customer's details are not visible or editable.

The account screen also creates a missing row safely on first profile load, covering accounts created before this migration. The registered email is read from Supabase Auth and is not included in the editable profile table. Gold is the customer default shown in the app; Diamond/Platinum assignment is intentionally not exposed to customers or stored in this customer-writable table. Do not consider profiles available until the migration and customer-isolation check have both succeeded.

## Seller and admin setup (Version 8, Phase 1)

Apply `mobile/supabase/migrations/20261116000000_seller_admin_phase1.sql` after the customer profile migration. This migration adds role grants, seller applications, reviewed supplier agreement versions/signatures, private seller documents, horse submissions, verified passports, administrative RPCs, and an audit log. It does not modify customer profile policies or membership data.

1. Apply the migration in a non-production Supabase project first. Confirm the new public tables have RLS enabled and that the `seller-documents` Storage bucket is private.
2. Assign the initial admin role only to trusted operator accounts using the Supabase SQL Editor or another service-role-only administrative process. Never grant roles from the mobile client. For example, after resolving the account UUID from a trusted source:

   ```sql
   insert into public.user_roles (user_id, role)
   values ('<trusted-admin-auth-user-uuid>', 'admin')
   on conflict (user_id, role) do nothing;
   ```

3. Admins must enroll a TOTP authenticator in the mobile app and verify a code. Admin screens and database administrative functions require an `aal2` session; client-side navigation is not the security boundary.
4. An MFA-authenticated admin creates a supplier agreement draft, enters the complete RASAN-approved text, and explicitly reviews/publishes it. Draft or otherwise unreviewed agreement text is not shown for signing and cannot satisfy seller approval. Do not publish placeholder, illustrative, or legally unreviewed text.
5. Sellers submit an application and sign the currently published agreement in-app. The signature record preserves the authenticated signer, typed name, timestamp, agreement version, content SHA-256, and affirmative acceptance. Confirm with RASAN legal counsel that this signing method and agreement text meet applicable requirements before production use.
6. Only the server-side approval operation can grant the seller role, and it refuses approval without a signature for the currently published reviewed version. Approved sellers may upload files to the private bucket and submit horse records; they cannot set review statuses or passport IDs.
7. Admin review operations require an MFA-authenticated admin role and write audit entries. Horse verification creates a unique `RASAN-HP-000001`-style passport ID in the database; a rejected or pending submission has no passport ID. Existing `RASAN-<10 digits>` passport IDs are preserved. New IDs use exactly `RASAN-HP-` plus six digits, and issuance stops safely at `RASAN-HP-999999` without recycling IDs. Passport sequence allocation by `nextval()` and forward-only `setval()` is not rolled back by a later transaction rollback, so staging gaps may remain. Document access uses short-lived signed URLs after authorization.

The mobile app may contain public client configuration such as the Supabase URL and publishable key, public Shopify Storefront token, and owner-approved legal URLs. Never add a Supabase service-role key or Shopify Admin/private token to app configuration. Validate role isolation with customer, pending seller, approved seller, and MFA admin accounts before production. Existing customer screens, Gold membership behavior, and the AE/SA/QA/BH/KW/OM marketplace markets remain customer functionality and are not changed by seller review decisions.

Verified horses are **not yet connected to the public customer marketplace**. The current customer horse provider continues to return illustrative sample listings; verified seller submissions and passport records remain in their review/database workflow and are not surfaced as customer listings or advertised as public passports.

For the full non-production migration and security test sequence, see `mobile/STAGING_VALIDATION.md`.

## Account deletion requests and legal links (Sprint 2)

The Account screen links to owner-provided Privacy Policy and Terms & Conditions HTTPS URLs. Configure `EXPO_PUBLIC_PRIVACY_POLICY_URL` and `EXPO_PUBLIC_TERMS_CONDITIONS_URL` in the relevant EAS environments before release; the app does not supply or invent legal text or URLs.

Account deletion is request-only. The authenticated client first verifies its current user with Supabase Auth, then calls the no-argument `request_account_deletion()` RPC. The server derives the requester from `auth.uid()`, deduplicates a pending request, and the table RLS allows users to read only their own request. MFA-authenticated admins can review requests through the gated admin screen; review decisions are audited and may mark a request for separate manual processing or reject it. No client-side account deletion, service-role key, or automated record deletion is implemented.

The request migration is source-only until separately approved and applied. There is no documented retention schedule or legal-hold/anonymization procedure in this repository. Before approving any manual deletion, RASAN must define applicable retention and legal-hold requirements for customer profiles, seller applications/documents, signed agreements, horse submissions/passports, ownership evidence, and audit records. Existing foreign keys include cascades as well as restrictive references, so deleting an Auth user could remove or block related records; this implementation does not execute that operation. The request table intentionally has no Auth foreign key so a request cannot disappear through a cascade. Its request records retain the user UUID; a retention period for those records must also be defined.
