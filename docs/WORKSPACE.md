# Workspace (shared data)

Install the app on any number of PCs; they share one workspace in your Supabase project.

## Set up (once, by an admin)
1. Create a project at supabase.com. Choose the closest region.
2. Authentication → Providers → Email: keep **Confirm email** on.
3. SQL Editor: paste `supabase/migrations/0001_openwist.sql` and run it.
4. Settings → API Keys → **Publishable and secret API keys** tab: copy the **publishable key** (`sb_publishable_…`). If the tab shows *Create new API keys*, click it first; this does not affect existing keys. Supabase is retiring the legacy `anon` key, which the app still accepts for now. Never use a secret or `service_role` key; the app refuses it.
5. In the app: **Workspace → Connect**. Enter the publishable key and an admin passcode (the URL is filled in).
6. Create an account, confirm the email, sign in, **Create workspace**, then **Upload this PC's data**.

## Add people
Invite their email under **Workspace → Members**. They install the app, connect with the same key, create an account with that email, and join automatically.

| Role | Can |
|---|---|
| Owner, admin | Edit everything, manage members, read all Exa chats |
| Editor | Edit data, generate reports |
| Viewer | Read only |

## How it behaves
- Edits apply instantly and are saved to the workspace in the background; other PCs update live.
- Each piece of data (a month of actuals, a group of assumptions, the cap table, a report) is saved separately, so people editing different things never collide.
- If two people change the same item, the first save stands. The second person is told and sees the newer version.
- Offline work is kept and uploaded on reconnect. Edits made while away are never overwritten unless someone changed the same item.
- Your selected scenario is a personal view and is not shared.
- Exa chats are private to their author; owners and admins can read them. Without a workspace they are saved encrypted on the PC.

## Security
- Row-level security on every table; the database, not the app, enforces roles.
- The audit trail is append-only. Writes go through functions that check role and version.
- The sign-in session is stored encrypted by Windows. The Exa key never leaves the PC's secure store.
- Only `https://*.supabase.co` addresses are accepted, and only publishable keys (or the legacy anon key).
- The tables, functions and indexes this app creates are all prefixed `owm_`, and the setup script changes nothing else in the project, so it can share a Supabase project with other apps.

## Tested
`supabase/tests/run-rls-tests.sh` runs 49 checks on a real PostgreSQL: isolation between organisations, role limits, conflict detection, append-only audit, private chats, last-owner protection. The sync engine is tested with two simulated machines (conflicts, offline, live updates, restart). Not tested here: a live Supabase project; the first sign-in is the real test.
