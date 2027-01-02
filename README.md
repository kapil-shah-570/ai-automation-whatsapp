# AI Business Automation Platform

A multi-tenant platform for small and medium businesses: CRM with Excel/CSV import, WhatsApp Cloud API inbox, email campaigns, an AI support assistant grounded in your knowledge base, AI marketing content, social publishing (Facebook, Instagram, LinkedIn), a workflow automation engine, approvals, analytics and scheduled reports, plus a Lead Finder that discovers local businesses (name, address, phone, email, website, social pages).

There are three independent apps:

| Folder | Stack | Port |
|---|---|---|
| `backend/` | Express 5, TypeScript, MongoDB (Mongoose 9), Redis, BullMQ, Zod, JWT, Swagger | 4000 |
| `frontend/` | Next.js 16 (App Router), React 19, TypeScript, Tailwind 4, TanStack Query, Zustand, React Hook Form + Zod | 3000 |
| `admin/` | Next.js 16 admin control center (team activity, user and task controls); see [admin/README.md](admin/README.md) | 3001 |

The browser talks only to the Next.js app. Next rewrites `/api/v1/*` server-side to the backend, so backend URLs and secrets never reach the browser.

## Requirements
- Node.js 22+
- MongoDB 7+. A replica set is recommended so transactions work; standalone also works through an automatic fallback.
- Redis 7+

## Local development
```bash
npm run install:all                        # installs backend and frontend separately
cp backend/.env.example backend/.env        # then set JWT_*_SECRET and ENCRYPTION_KEY (openssl rand -hex 32)
cp frontend/.env.example frontend/.env.local
npm run services:up                         # MongoDB + Redis via Docker (or use local installs)

npm run dev            # everything at once: main app :3000, admin :3001, API :4000. Ctrl+C stops all

# or each one in its own terminal
npm run dev:backend    # API on :4000, Swagger UI at http://localhost:4000/api/docs
npm run dev:worker     # BullMQ workers (imports, messaging, campaigns, AI, social, workflows, reports…)
npm run dev:frontend   # UI on http://localhost:3000
npm run dev:admin      # admin on http://localhost:3001
```
Alternatively, set `RUN_WORKERS_IN_API=true` to run the workers inside the API process. This is meant for development only.

### First account
- Register at `/register`. This creates an organization and its owner.
- Or seed one from env:
  ```bash
  SEED_ADMIN_EMAIL=admin@example.com SEED_ADMIN_PASSWORD='ChangeMe-Strong-Passw0rd' SEED_ORG_NAME='My Business' \
    npm --prefix backend run seed            # add -- --demo for 5 demo customers + template workflows (refused in production)
  ```
The seed is idempotent. Demo customers have consent status "unknown" and are never messaged automatically.

### Continue with Google
The button is always on the login and signup pages, but works only after you add a Google OAuth client:
1. In [Google Cloud → Credentials](https://console.cloud.google.com/apis/credentials) create an **OAuth client ID** of type **Web application**.
2. Add the redirect URI `<APP_URL>/api/v1/auth/google/callback` (local: `http://localhost:3000/api/v1/auth/google/callback`).
3. Put the ID and secret in `backend/.env` as `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, then restart the API.

New people still give their organization name and mobile number. An existing account is linked by email only for Gmail and Google Workspace addresses.

### Accepting signups
- Someone who signs up (email or Google) cannot sign in until the platform owner accepts them. The owner is the `ADMIN_EMAIL` account from `backend/.env`, or a super admin. They get a notification and an email.
- Accept or reject in **Team & invitations → Signup requests** (main app, linked from the admin menu) or on the admin app's **Signups** page. The person is emailed either way; a rejected signup can still be accepted later.
- People invited by an admin, and accounts made before this existed, are not held up. If no platform owner exists, signups start working at once.
- `SIGNUP_APPROVAL=false` in `backend/.env` turns this off.

### Audit logs
**Audit logs** (main app, linked from the admin menu) lists each person with their sign-ins, actions and failed attempts; choosing one opens only their records. Filter by kind, result and days, or download a CSV (up to 10 000 rows). Organization admins see their own organization. The platform owner sees all, without the details of other organizations' entries.

### Signups and activity records
- The admin app's **Signups** page lists every account on the platform, how it was made, and what the person has and has not done. Only the `ADMIN_EMAIL` account from `backend/.env` (and super admins) can open it. Customer names and message texts of other organizations are left out.
- **Activity** shows one team member's sign-ins, failed sign-ins, actions, refused attempts, messages and pages opened. Form contents are never recorded. Page and action records are deleted after 365 days; the audit log is kept.

## Quality checks
```bash
npm run typecheck   # tsc in both apps
npm run lint        # eslint in both apps
npm test            # backend: vitest against real MongoDB + Redis; frontend: component tests
npm run build       # backend → dist/, frontend → standalone Next build
```
Backend tests mock only external HTTP providers (Meta, OpenAI, email, LinkedIn, n8n). They need MongoDB and Redis running.

## Docker
```bash
docker compose --profile app up --build -d    # mongo (replica set), redis, api, worker, web, nginx on :80
```
See [docs/deployment](docs/deployment/README.md) for production notes: TLS, scaling and backups.

## Lead Finder

**Find new leads** in the main app searches businesses by type and place, then adds the chosen ones to Contacts (consent stays "unknown", so marketing stays blocked until they opt in) or downloads them as Excel or CSV.

| Source | Cost | Data |
|---|---|---|
| OpenStreetMap (Nominatim + Overpass) | Free, no key | Name, address, category, plus phone/email/website where mapped |
| Website crawl (any source) | Free | Emails, phones and social links from the business's own home and contact pages; honours robots.txt |
| Google Places API (New) | Paid key (Connections) | Official Google data: phone, website, rating; up to 60 per search |
| SerpAPI Google Maps | Paid key, 100 free searches/month | What Google Maps shows; up to 120 per search |

Google search pages are not scraped directly: Google blocks it and forbids it in its terms. The paid sources are the supported way to get Google data.

Each business also gets two kinds of extra detail, so you can target better leads:

- **Services & amenities**: swimming pool, bar, night club, spa, gym, sauna, casino, live music, rooftop, restaurant, breakfast, room service, airport transfer, conference and banquet halls, Wi-Fi, parking, delivery, takeaway and more. These come from map tags (free), Google's place details (with a Google key; Google charges a little more per search for them) and the business's own facilities pages (free).
- **Hiring**: whether the company is hiring, its open jobs and careers page, and whether it **hires internationally** (visa sponsorship, work permits, relocation, overseas or foreign candidates, "all nationalities", accommodation provided). This is read from careers and jobs pages on their website (free). With a SerpAPI key, the search can also check **Google Jobs**: it marks businesses that have job listings and adds hiring companies that were not on the map (up to 3 credits per search).

Results come in a spreadsheet-style table:

- **Quick filters**: Hiring now, Hires internationally, With email, With phone, With website, Not added yet.
- **Filter any column like Excel**: Services (shows only businesses with every ticked item, e.g. pool and bar), Hiring, Category and City lists with counts (tick the values you want, `(blank)` included), contact info (has or lacks email, phone, website or social pages), status, source, minimum rating and reviews, and a search box. You can also sort by name, rating, reviews, city or category.
- **Columns**: choose which columns to show. Downloads use the same columns. Your choice is saved in the browser.
- **Download** what you see, either the filtered rows or the ones you selected, as **Excel (.xlsx)** or **CSV**. The Excel file has a bold frozen header, filter buttons on every column, clickable website, email and social links, and an "About this file" sheet listing the search and filters (up to 20,000 rows).
- **Add to contacts in one click**: adds everything matching the filters (up to 5,000 per click) or just the selected rows, with an optional tag. Hiring companies also get the tags `hiring` and `hiring-international`, and their services, open jobs and careers page are saved on the contact.
- **All my leads**: one table across all of your searches, with the same filters and downloads.
- **Each person's searches are their own**: other team members cannot see or open them. Admins can switch to "Everyone's", and the admin app's **Lead searches** page lists every search with who ran it.

## Public website

The frontend serves a public website: home (`/`), Services, About and Contact. The app itself starts at `/dashboard` (signing in still goes through `/login`). Messages from the Contact page are stored by the backend's `website` module (`POST /website/contact`, rate limited, no login) and are read in the admin console under **Website messages** (super admin only). Contact details shown on the site are set with `NEXT_PUBLIC_CONTACT_*` in `frontend/.env.local`. See `frontend/README.md`.

## WhatsApp webhook

Meta delivers customer messages, delivery updates and template reviews to one address:

- **Callback URL:** `<API_PUBLIC_URL>/api/webhooks/whatsapp` (the older `/api/v1/webhooks/whatsapp` keeps working). `API_PUBLIC_URL` must be a public `https://` address; Meta cannot reach `localhost`, so use a tunnel (cloudflared, ngrok) while developing.
- **Set up for you:** saving the WhatsApp connection, or pressing **Connect automatically** in Settings → WhatsApp Integration, links the Meta app to the WhatsApp account and sets the callback URL, verify token and fields. It needs the App Secret and a public `API_PUBLIC_URL`; press it again when that address changes. A callback URL that points somewhere else is only replaced after you confirm.
- **Verify token:** each organization has its own (Settings → WhatsApp Integration: copy, generate, regenerate). A platform-wide one can also be set in `.env` as `WHATSAPP_VERIFY_TOKEN`.
- **Security:** every POST is checked with `X-Hub-Signature-256` against the Meta App Secret (saved on the WhatsApp connection, or `WHATSAPP_APP_SECRET`) over the raw body. Unsigned or wrongly signed requests get 401 and appear in the webhook error log.
- **Many accounts:** events are matched to an organization by phone number ID, or by WhatsApp Business Account ID for template reviews.
- **Saved once:** messages are stored with Meta's message id, so Meta's retries never create duplicates. Text, images, video, documents, audio, stickers, locations, contacts and button/list replies are supported.
- **Status:** Settings → WhatsApp Integration shows whether Meta verified the URL, when the last webhook arrived and recent errors.

## Templates (WhatsApp and email)

- **No approval in this app.** Email templates, WhatsApp templates and AI-written WhatsApp/email copy are ready to use as soon as they are made. Anyone who can send campaigns can create them.
- **Two kinds of WhatsApp template.**
  - **Ready now (instant), the default:** saved in the app only, never reviewed, never pending, and edited as often as you like. It is sent as a normal WhatsApp message, so WhatsApp only delivers it to people who messaged you in the last 24 hours. Header, body, footer and up to 3 quick-reply buttons are kept.
  - **Sent to WhatsApp for review:** needed to message people first or after 24 hours (campaigns, reminders). Meta reviews every new or edited one, usually within minutes, and no app can skip that. The status leaves "Pending" on its own, through Meta's `message_template_status_update` webhook (subscribe to that field in the Meta app) and a check every 5 minutes. Meta lets an approved template be edited at most once a day and 10 times a month.
- **Deleting never fails.** A template is always deleted in the app. If WhatsApp rejects the access token, its copy in WhatsApp Manager may remain and the app says so.
- **Edit and delete your own.** The person who made a template can edit and delete it; organization admins can edit and delete any. Everyone else can see and use them. Campaigns already created keep their own copy of the content.

## Email footer

Menu: **Email → Footer** (admins). Design one footer, Simple or Branding, with a live preview. Upload a logo for it (PNG or JPG): it sits on the opposite side of the text, or on top when centered. Each website gets its own line.

- It is added when an email is sent: campaigns, single emails, workflows, tests and, if switched on, replies. Until a footer is saved, emails go out as before.
- Uploaded logos are stored in the database and loaded by mail programs from `API_PUBLIC_URL`, so they show in received emails only when that is a public address (not localhost).
- It is not saved into messages or templates, so the inbox, chat learning and templates keep only the written words, and a change applies to every email sent after it (also emails already waiting).
- **Colours.** Each branded email can have its own main, text and background colour, and the footer its own band and text colour. Nothing picked = the brand colour (Settings → Brand).
- On "Branded design" emails it replaces the built-in footer. Marketing emails always keep one unsubscribe link.
- Account emails from the platform itself (sign-in codes, invitations) do not carry it.

## Working email addresses and delivery

Menu: **Email → Delivery**. Every contact's address is checked by itself (new, imported or changed), without sending anything.

| Result | Meaning | Bulk emails |
| --- | --- | --- |
| Verified | An email arrived there, or they wrote to you | Sent |
| Looks good | The domain receives emails; the mailbox itself is not proven | Sent |
| Risky | Typing mistake, throw-away address or no mail server | Sent, or skipped with "Also skip risky addresses" |
| Not working | An email came back before, or the domain does not exist | Always skipped |

- No tool can prove a mailbox exists without an email arriving there. The app does not probe mail servers, because that gets senders blocked.
- Returned emails are seen for Resend and Amazon SES through their webhook, and for Gmail, Microsoft and SMTP senders when the same address is also connected as the Support inbox. The page names senders where this is missing.
- "See when bulk emails are opened" is off by default. It needs a public `API_PUBLIC_URL`.
- An address that came back also goes on the suppression list. Removing it there makes the app check it again.
- `EMAIL_CHECK_DNS=false` switches off the domain lookups.

## Trained answers (auto-reply training)

Menu: **Trained answers**. Each business account teaches its own auto-reply. One account's questions and answers are never used for another.

- **Questions & answers.** Each entry holds the question, other ways customers ask it, and the answer. You choose how it replies:
  - **Send exactly.** The answer is sent word for word on WhatsApp or email when a customer asks a matching question. This works even without an AI key.
  - **AI uses it.** The AI writes the reply itself and treats your answer as its most trusted fact, above the knowledge base.
- **Matching.**
  - By the same words, which needs no AI.
  - By the same meaning, using AI embeddings. This catches other wordings and other languages.
  - By required words.
  - Long messages, and messages with an escalation word, always go through the AI or to a person.
- **AI helpers.** "Generate with AI" writes similar wordings, including informal phrasing, typos and the business's language. "Write with AI" drafts an answer from the knowledge base.
- **Add many.** Paste `question | answer` lines, or two columns copied from Excel. Pasting a question you already have updates its answer.
- **What customers ask.** Reads the last 90 days of chats, groups repeated questions and the ones the AI had to hand to a person, and suggests answers taken from your team's replies. You accept, edit or dismiss each one.
- **Test.** Shows what the auto-reply would send for any message, without sending it.

API: `/api/v1/trained-answers` (see the API catalog). Data: `trainedanswers`, `answersuggestions`, `trainingstates`. All three are stored per organization.

## AI providers and how the auto-reply thinks

**Choose your AI.** Connect one or more on **Connections**:
- **OpenAI** and **Google Gemini** can do every AI job: replies, photos, voice notes and knowledge search.
- **Grok** (xAI, `console.x.ai`, paid by use) writes replies, reads photos and voice notes. xAI offers no knowledge-search model. Without another search AI, Grok reads the whole knowledge base for each reply when it is up to 30,000 characters, and matches by words above that. Voice notes go to OpenAI or Gemini first when connected (xAI does not list Nepali).
- **Meta AI** (Meta's Llama API, OpenAI-compatible) writes replies and reads photos. It has no knowledge-search or voice model. With Meta AI alone, knowledge is matched by words. Add OpenAI or Gemini for search by meaning and for voice notes.

On **AI Auto-Reply → AI brain**, pick the AI for **customer replies** and the AI for **everything else**:
- "Automatic" uses the business's own keys first (OpenAI, Gemini, Grok, Meta AI, other, Ollama, in that order), then the platform keys.
- Platform keys go in `backend/.env`: `OPENAI_API_KEY`, `GEMINI_API_KEY`, `XAI_API_KEY`, `META_AI_API_KEY`. `AI_PROVIDER` sets the platform default (`auto`, `openai`, `gemini`, `grok`, `meta_ai`…).
- **Learning starts by itself** when an AI is connected or chosen: it reads all past chats, and re-indexes knowledge, trained answers and learned chats if the knowledge-search model changed. **Re-learn now** does the same by hand if something was missed.

**How a reply is made**, for each WhatsApp or email message:
1. **Exact trained answer.** If a trained answer set to "send exactly" fits, it is sent as written. No AI is needed.
2. **Understand.** The AI reads the message together with the chat so far. It works out what is really asked and splits multiple questions. It also notes the language and how the customer feels. This step can be switched off: **Understand before replying**.
3. **Look up.** The understood questions are used to search:
   - trained answers;
   - the knowledge base;
   - the team's past replies (see below).
   This is why "room ko kati parcha?" finds "room price per night".
4. **Answer or hand over.** The AI writes the reply from those facts only.
   - When it is not confident enough, it hands over to a person. So do refunds, complaints and requests for a person.

**Learning from chats** (on by default; switch: **Learn from past replies**):
- Every hour, each business learns from the replies its own team wrote in the Inbox. Each reply is paired with the customer messages it answered.
- Names, emails and long numbers are masked before saving.
- Past replies guide tone and wording. Trained answers and knowledge win when facts disagree.
- You can see, search and delete what was learned, or forget everything.
- Data is in `chatmemories`, separate for each organization.
- This is retrieval, not model fine-tuning: nothing is sent to an AI company to train its models.

## Integrations and credentials
No external service is required to boot. Each integration reports "not configured" (HTTP 424) until it is connected, so the app never fakes a result. What each one needs is listed in [docs/integrations](docs/integrations/README.md).

## Documentation
- [Architecture](docs/architecture/README.md)
- [Database](docs/database/README.md)
- [API](docs/api/README.md) (live Swagger at `/api/docs`, OpenAPI JSON at `/api/docs.json`)
- [Automation engine](docs/automation/README.md)
- [Integrations and credentials](docs/integrations/README.md)
- [Security](docs/security/README.md)
- [Deployment](docs/deployment/README.md)
- [Project progress and verification log](PROJECT_PROGRESS.md)
# ai-automation-whatsapp
