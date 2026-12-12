# Supabase

The CFO Suite stores parsed financial data in the `cfo_*` tables of the Verexon Supabase project, and uses Supabase Auth for sign-in.

## Migrations

Run in order in the Supabase SQL editor (or with `supabase db push`). Each file is idempotent.

| File | What it does | Status |
|---|---|---|
| `0001_initial_schema.sql` | Tables, constraints and RLS as first built | Applied |
| `0002_security_hardening.sql` | Removes the open RLS policies (anon could read/write), adds indexes | Applied 11 Dec 2026 |
| `0003_budgets.sql` | Adds `cfo_budgets` for Variance Analysis | Applied 11 Dec 2026 |
| `0004_self_serve_signup.sql` | Profiles, one workspace per company created at sign-up, approval switch, platform admins | Applied 11 Dec 2026 |
| `0005_settings_layers.sql` | Platform, app and client settings (brand, currency, display units, targets) | Applied 12 Dec 2026 |

## Access model

- Anyone can create an account at `/sign-up` (name, company, work email, password of 12+ characters). Supabase sends a confirmation email; the account can't sign in until the link is opened.
- At sign-up a database trigger (`cfo_private.handle_new_user`) creates the person's profile, a new workspace (`cfo_clients` row) named after their company, and an owner membership. If that ever fails, the app creates them on first sign-in.
- Every query in the app filters by the signed-in person's own workspace id (`src/lib/workspace.ts`), so one client never sees another client's data.
- All table access happens on the server with the service role key, after the user's session has been checked. RLS is enabled on every table with no policies for `anon` or `authenticated`, so the public anon key can't read or write data.
- `cfo_settings.require_approval` (switch on the admin page) decides whether new sign-ups wait for approval. Emails listed in `cfo_settings.admin_emails` become platform admins and see **Clients and access** (`/admin`), where accounts can be approved, paused or restored.
- Raw uploaded files are archived in the private `cfo-uploads` storage bucket under the workspace id and downloaded through 60-second signed links.

## Auth settings (Supabase dashboard)

- Authentication > Sign In / Providers > Email: enabled, "Allow new users to sign up" on, "Confirm email" on, minimum password length 12.
- Authentication > URL Configuration: Site URL is `https://verexon-cfo-suite.vercel.app`, with `/auth/callback` and `/auth/confirm` in Redirect URLs. Update both if the portal moves to a custom domain.
- Authentication > Email Templates: the confirmation and reset links point to `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=...`, so a link opened on another device still works.
- Authentication > Emails > SMTP Settings: Supabase's built-in mailer only delivers to members of the Supabase organisation and only a few emails an hour. Client emails need a custom SMTP server (Hostinger: host `smtp.hostinger.com`, port 465, username and sender = the mailbox address, password entered in the dashboard). After that, raise Authentication > Rate Limits > emails per hour.
