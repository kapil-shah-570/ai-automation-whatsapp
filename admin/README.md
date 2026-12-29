# Admin control center

A separate app for organization admins. It runs on its own port (3001) and talks to the same backend API as the main app (`frontend/`, port 3000), so people sign in with their normal account. Only users with the `users:manage` permission (organization admins, super admins) get in.

## What it does

- **Overview & team** (`/`): company-wide numbers, a "needs attention" bar, and one row per person showing what they are working on (open and overdue tasks, open chats) and what they did in the chosen period (tasks done, messages sent, actions).
- **Users & logins** (`/users`): every person with their login email, last seen, and emails, WhatsApp messages, leads and contacts for the chosen dates. Click a name (here or on any other page) for that person alone (`/users/<id>`): totals for today, week, month, year and all time; one row per day, week, month or year; every email and WhatsApp message with recipient, topic, time and result; lead searches with topic, address and time; the activity timeline; and **Login & controls** (change email, name, phone, role; set a new password or email a reset link; disable; sign out; hand over work). Passwords are stored one-way, so they can be replaced but never shown. The platform owner sees every organization here, but customers and message texts of other organizations stay hidden. Changes are written to that organization's audit log.
- **Person panel** (**Quick view** on the overview): their activity timeline, a **Sending** tab with their day-by-day WhatsApp and email records, plus controls to change role, disable or enable the account, sign them out of all devices, and hand their open work to someone else.
- **People & data** (`/people`): how many people are online now, working today and this week, and how many people worked each day, with time spent. Each person's last-seen time and active minutes are shown. A second tab shows each person's own data: contacts created and owned, Lead Finder searches, leads found and added, bulk sends and file imports. Super admins also see whole-platform numbers for every organization.
- **Lead searches** (`/leads`): every Lead Finder search in the company and who ran it. Download any search, or all of them, as Excel or CSV, or delete a search.
- **Tasks** (`/tasks`): every task in the company. Assign new work, filter by person, status or due date, and reassign, complete, reopen or cancel many at once.
- **Sending & usage** (`/usage`): WhatsApp messages and emails per day and per person for any period (today, last 30 days, last month, custom dates and more), with delivered, read/opened and failed counts. Every date has a row. Bulk sends count for the person who launched them. Export to CSV, or rebuild the history from all past messages.
- **Bulk sends** (`/sends`): every campaign that was launched, who launched it, when, and its results. Open one to see each message it sent.
- **Message records** (`/messages`): each and every sent message, filterable by person, campaign, channel, type, status and date, with CSV export (up to 100 000 rows per file).
- **Activity** (`/activity`): pick a person to see everything they did.
- **Website messages** (`/website-messages`, super admin only): messages from the public website's Contact page. Filter by status and topic, search, open one to reply by email or phone, add a private note, and mark it replied or closed.

## Run it

```bash
cp .env.example .env.local   # BACKEND_URL and NEXT_PUBLIC_MAIN_APP_URL
npm install
npm run dev                  # http://localhost:3001
```

The backend must be running (`npm run dev:backend` from the project root).

## Where things are

```
admin/
├── src/app/                 # routes: login, (console)/ overview, people, tasks, usage, sends, messages, leads, activity
│   └── (console)/<page>/    # each page owns a folder: page.tsx + _components/ (e.g. tasks/_components/tasks-view.tsx)
├── src/features/admin/      # parts used by several admin pages: team table, person panel, tasks panel, summary cell…
│   └── lib/                 # hooks, types and labels (no components)
├── src/components/          # this app's own UI kit (one component per file), layout (admin shell, auth guard) and tables
├── src/config/navigation.ts # the side menu and the admin permission
├── src/lib, stores, hooks   # API client (same-origin proxy to the backend), session, helpers
└── next.config.ts           # proxies /api/v1 to BACKEND_URL
```

Code rules are the same as in `frontend/README.md`: one component per file, named after it in kebab-case; page-only parts in the page's `_components/`; helpers and labels in `lib/` or `_lib/`.

The admin API itself lives in the backend at `backend/src/modules/admin/` (it runs inside the API server, next to the database models and login checks it uses). Endpoints: `GET /admin/overview`, `GET /admin/users/:id/activity`, `POST /admin/users/:id/sign-out`, `POST /admin/users/:id/hand-over`, `POST /admin/tasks/bulk`, `GET /admin/usage`, `GET /admin/usage/export`, `POST /admin/usage/rebuild`, `GET /admin/users/:id/usage`, `GET /admin/sends`, `GET /admin/messages`, `GET /admin/messages/export`, `GET /admin/presence`, `GET /admin/data`, `GET /admin/platform` (super admin), and `/admin/accounts` (list, `/:id`, `/:id/work`, `/:id/messages`, `/:id/searches`, `/:id/activity`, `PATCH /:id`, `/:id/password`, `/:id/reset-link`, `/:id/sign-out`).

How the usage records are stored: each message stays in the `messages` collection for good. On top of that, the backend keeps one `usagedailies` record per organization, day, person, channel and type (bulk, direct, automation, AI, system), each with its own id and its counts (total, sent, delivered, read, failed, blocked, waiting) plus the campaigns involved. An hourly job refreshes the last three days, because delivery and read receipts keep arriving. The first time the usage page opens, the whole history is built in the background, and **Rebuild history** runs that again. Days follow the organization's time zone.
