# PassMaster — handover notes

Last updated: 7 Dec 2026. Read this first when starting a new chat.

## What it is
PassMaster (https://passmaster.me) — invitation-only premiere tickets. First event: **The Angry Birds Movie 3 premiere**, Wed 23 Dec 2026, 19:00, Grand Cinemas Al Hamra Tower, Hall 6 (250, open seating), code AB3.

- Code: GitHub `mrjassim1970/passmaster`, branch `main`
- Hosting: Vercel (team `mrjassim-9093`, project `passmaster`) — every push to `main` deploys
- Database: Supabase project `ptfkxqntjxvnzsfblovg` (org "Tathkarti"). The same org holds the live **Bas6a** project: never touch it, never mix data.
- Email: Resend (SMTP for Supabase Auth + registration emails). The Resend account also has bas6a.com: don't touch it.
- Stack: Next.js 16 App Router, server actions, Supabase (service key on the server, RLS on with no policies), Satori for ticket images, EN + AR (`src/lib/i18n.ts`).

## Rules the owner set
- Never type secret keys/tokens yourself: the owner pastes them into Vercel/Supabase.
- DNS (GoDaddy): give exact records; only enter them if asked and logged in.
- Movie artwork belongs to Rovio/Sony.
- Keep phase 1 simple. **Phase 2 (later): public ticket selling like Eventat / Ticketmaster.**
- Short, plain answers.

## Roles (Team page)
| Role | Can do |
|---|---|
| **Super admin** (owner, one per org — mrjassim) | Everything. Only one who edits the Website (unless ticked), adds/changes/removes Admins, and sets Admin ticks. |
| **Admin** | Runs events (guests, tickets, sponsors & hosts, seats, gates, reports, registration). Extra powers only if the Super admin ticks them: Edit website · Manage cinemas · Create & close events · See full Civil IDs · Manage team (Event managers/Viewers only). New Admins start with none. |
| **Event manager** | Edits the events they can see. Cannot create events or manage cinemas. |
| **Viewer** | Look only. |
Nobody can change or remove themselves. Roles are changed from a drop-down on Team.

## Door staff, guests, hosts
- **Door staff**: no accounts. Admin makes a 6-digit PIN per gate on *Gates & scanners*, typing how many hours it is valid (1–72). Staff open the join page, enter PIN + name; the phone works as that gate's scanner up to 72 h. Admin can remove a phone any time. "Open scanner here" for signed-in staff.
- **Guests**: never sign in; personal ticket link with QR.
- **Sponsors / Hosts**: added on *Sponsors & hosts* with a guest allowance (quota) and a category (Sponsor, Host, VIP, …). Each gets a link to fill in guest names. In *Generate tickets* → "Give to: Sponsor / Host", grouped by category.

## Main admin areas
Dashboard (events list; each card has buttons to every section: Overview, Guests, Images, Ticket batches, Sponsors & hosts, Seats, Gates & scanners, Live check-in, Reports) · Cinemas (cinemas + halls + capacities, used as drop-downs everywhere) · Registration (public sign-up forms `/r/<name>`) · Website (home/premieres sections and texts) · Team.

## Tickets
Fixed 1080×1920 template: poster, film/date/time, cinema logo, QR, number/seat, sponsor logos (no label, side by side, two rows if > 5). Saved as **JPEG ≈ 0.17 MB** each (was 2 MB PNG); ZIP of 20 ≈ 3.7 MB.

## Done in the 6–7 Dec 2026 chat (commits)
- 1128986 Website page (show/hide sections, edit texts, steps, film series EN/AR)
- 75f61cf Cinemas with halls; drop-downs linked everywhere; category drop-down
- 755effe Ticket sponsor logos without label
- b319c80 Tickets as compressed JPEG
- bb4604d, dfb4592 Admin pages fit phones
- 57a1d85, ebbee75 "Host" category; Sponsor / Host in Generate tickets
- e65ad9d Dashboard shows all event sections; "Live check-in" tab name
- d4596e8 PIN hours typed by admin
- fbc1bb0 Change role from Team
- f95b967 Super admin vs Admin (migration 0009)
- a55f9fd Admin permission ticks (migration 0010)
- Supabase Auth email (password reset, invites) sends via Resend SMTP — working.

## Still open
- Sending/receiving mailbox for passmaster.me (and separately bas6a.com) — owner chose "later" (Zoho free or Gmail Send-as + ImprovMX).
- Test a real ticket QR with a phone at the door.
- Try inviting a test Admin to check the ticks.
- Confirm The Beast date on Past premieres (site says 7 Oct, 8 pm; deck said 6 Oct, 7:30 pm).
- Delete the old Supabase secret key named "default".
- Phase 2: ticket selling.

## How work is deployed
Commit on `main` → push → Vercel builds (~30–45 s). Check with `vercel ls passmaster --scope mrjassim-9093`. Database changes go in `supabase/migrations/` and are applied to project `ptfkxqntjxvnzsfblovg`.
