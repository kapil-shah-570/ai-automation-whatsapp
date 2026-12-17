# Project Progress: AI Business Automation Platform

_Last updated: 2026-12-09_

## Environment facts (read first)
- macOS arm64, Node 22.12, npm 11.17. Local MongoDB 7.0 (standalone, **no transactions**; code falls back automatically) and Redis 7 run via Homebrew.
- **The project now lives at `~/Developer/ai-business-automation`** (moved 2026-12-09). `~/Desktop/whatsapp-business/ai-business-automation` is a symlink to it.
  The Desktop is iCloud-synced and the disk is nearly full, so macOS kept evicting source and `node_modules` files to iCloud, and tsc/vitest/node hung reading them. `.nosync` renames did not prevent this.
  If anything hangs, check `find . -type f -flags +dataless`. The backend still uses a `node_modules -> node_modules.nosync` symlink and Next builds to `.next.nosync`; both are harmless.
- Library majors in use: Express 5, Mongoose 9, Zod 4, BullMQ 6, ioredis 6, TypeScript 6, Vitest 5, Next 16, React 19, Tailwind 4.

## Phase status
| Phase | Scope | Status |
|---|---|---|
| 1 | Repo, architecture, env, DB, Redis, queues, auth, users, RBAC, audit | ✅ Done |
| 2 | CRM, customers, Excel/CSV import, segments | ✅ Done |
| 3 | WhatsApp Cloud API, webhooks, inbox | ✅ Done |
| 4 | Email providers, templates, campaigns, tracking (+ approvals core) | ✅ Done |
| 5 | AI support, knowledge base, RAG, escalation | ✅ Done |
| 6 | AI marketing engine | ✅ Done |
| 7 | Social media integrations, calendar, publishing | ✅ Done |
| 8 | Automation engine, workflows, triggers | ✅ Done |
| 9 | Approvals UI polish, analytics, reports, notifications | ✅ Done |
| 10 | Security review, tests, Docker, docs | ✅ Done (Docker image build not run here: no Docker daemon) |

## Phase 1: completed and verified
**Backend**
- Zod-validated env config (`src/config/env.ts`), pino logger with secret redaction, error envelope, centralized error handler, request IDs.
- MongoDB connection with optional-transaction helper; Redis client with distributed lock, idempotency claim and cache helpers.
- Redis-backed rate limiter (shared across instances, fails open).
- Auth: register (org + admin), login, refresh-token rotation with reuse detection (family revocation), logout / logout-all, forgot/reset password, email verification, change password, invitation acceptance, `/auth/me`.
- RBAC: 6 roles → permission matrix (`modules/permissions`), `authorize()` middleware, per-request user re-check (deactivation and role changes apply immediately), super-admin org override header.
- Users: list/search/filter/sort, invite (emailed, or a one-time link returned when SMTP is not configured), revoke, role/status changes with last-admin protection, profile and notification preferences.
- Organizations: settings (brand context, approval policies, messaging limits, AI thresholds) with partial dotted updates.
- Audit logs: model, service, list endpoint with filters.
- BullMQ infrastructure: 10 named queues with per-queue retry/backoff/timeout/concurrency/rate limits, processor registry, worker runner with timeouts, dead-letter collection (`FailedJob`), admin endpoints for queue stats, retry and discard.
- Typed in-process domain event bus (handlers hand off to queues).
- `server.ts` (API) and `worker.ts` (separate worker process; `WORKER_QUEUES` filter); `RUN_WORKERS_IN_API` for development.
- OpenAPI served at `/api/docs` (catalog in `src/config/api-catalog.ts`); health at `/health` and `/health/ready`.

**Frontend**
- Next 16 App Router, Tailwind 4 design tokens, dark/light/system theme with no flash.
- Same-origin `/api/v1` proxy via rewrites (httpOnly refresh cookie is first-party; `BACKEND_URL` is server-only).
- API client: in-memory access token, single-flight refresh on 401, upload with progress (XHR), authenticated downloads.
- UI kit: Button, Input/Select/Textarea/Checkbox, accessible Field, Card, Badge/StatusBadge, Modal/ConfirmDialog (native `<dialog>`), Toaster, Tabs, Switch, Empty/Error/NotConfigured states, DataTable (sorting, selection, pagination), SearchInput (debounced), StatCard.
- Layout: collapsible permission-filtered sidebar, mobile drawer, topbar with breadcrumbs, theme toggle, notifications bell and user menu; AuthGuard and RequirePermission.
- Pages: login, register, forgot/reset password, verify email, accept invitation, team, settings (profile, password, notification prefs, organization, brand, policies, background jobs / dead-letter), audit logs.

**Verification (2026-12-09)**
- Backend: `tsc` ✅, `eslint` ✅, `vitest`: 9/9 ✅ (auth, refresh rotation and reuse, reset password, invitations and RBAC, cross-org isolation, last-admin guard, settings and audit).
- Frontend: `tsc` ✅, `eslint` ✅, `next build` ✅.
- Manual smoke: API `/health/ready` reports mongo and redis true; register → cookie → refresh through the Next proxy works.

## Phase 2: completed and verified
**Backend**
- `Customer` model: E.164 phone, normalized email, per-org unique partial indexes (duplicate prevention), per-channel consent with source and timestamp, communication preferences, custom fields (Map), lead status, assignee, archive.
- Customers API: list/search/filter/sort/paginate (tags, status, segment, consent, country, source, owner, dates, archived), create/update with normalization and duplicate detection (409 with `duplicateId`), archive/restore, permanent erasure, bulk actions, streamed CSV export (formula-injection safe), timeline, notes, consent changes, potential-duplicate finder, merge, facets, GDPR JSON export.
- Activity timeline (`Activity`) written by all modules.
- Safe rule language (`segment-rules.ts`): allow-listed fields and operators → Mongo filter, plus identical in-memory evaluator (to be reused by automation conditions and campaigns).
- Segments: CRUD, live preview (count + sample), list customers by segment.
- CRM: custom field definitions; tasks/follow-ups with assignment notifications and a scheduled due-reminder job (BullMQ job scheduler, every 5 min).
- Import engine: multer upload (size and extension limits) + magic-byte sniffing, header/preview/auto-mapping, start with mapping + options (duplicate strategy skip/update, default country, tags, source, consent requiring attestation), BullMQ worker with streaming CSV/XLSX parsing, 500-row chunks, in-file and DB dedupe, progress, cancellation between chunks, error CSV report, timeline entries, `customers.imported` event, completion notification. Import never messages customers.
- Notifications: in-app + queued email per user preferences, targeted by user/permission/role, dedupe keys, unread count, mark read; dead-letter and escalation alerts.
- Storage helper with org-scoped dirs and path-traversal guard.

**Frontend**
- Customers list (filters incl. segment and consent, search, sort, selection with bulk actions, CSV export, create modal, custom fields manager), customer profile (details, consent controls, follow-up tasks, filtered timeline with notes, edit, archive/restore, permanent delete, GDPR export).
- Import wizard (drag and drop with upload progress → column mapping with samples → options and consent attestation → live progress with polling → results, error table and error-report download) + history.
- Segments with reusable visual `RuleBuilder` and live match preview.
- Notifications page (all/unread, category filter, mark read).

**Verification (2026-12-09)**
- Backend: `tsc` ✅, `eslint` ✅, `vitest` 19/19 ✅, run twice (customers CRUD/normalization/duplicates/timeline/archive, bulk/consent/export/merge, cross-org isolation, segments Mongo + in-memory rules, injection rejection, tasks, CSV import with dedupe/errors/custom fields, XLSX import with update strategy, malicious upload rejection). Imports are exercised through a real BullMQ worker on Redis db 15.
- Frontend: `tsc` ✅, `eslint` ✅ (warnings only), `next build` ✅, component tests 5/5 ✅.
- Note: one XLSX upload test returned 500 once and did not reproduce in three later runs; watch for flakiness.

## Phase 3: completed and verified
**Backend**
- Integrations vault: AES-256-GCM encrypted credentials, provider registry (zod schemas, fields, requirements, live `test()`), multi-account support, masked secrets (never returned), integration call logs (TTL), token-expiry warnings, status `connected/error/expired/disconnected`.
- WhatsApp Cloud API adapter (official Graph API only): text, template, media, interactive; mark-read; phone number info; template list/create/delete; media download proxy. Errors are classified as retryable or auth (auth errors mark the integration as `error`).
- Send pipeline: `queueWhatsAppMessage`, then an idempotent message record, then a BullMQ `whatsapp` job, then delivery. Eligibility is enforced per message: 24h service window (otherwise an approved template is required), marketing opt-in, weekly frequency cap, do-not-contact, opt-out re-checked at send time. Blocked sends are recorded with a reason.
- Webhooks: GET verify (platform or per-org verify token); POST with X-Hub-Signature-256 HMAC (raw body), routed by `phone_number_id`, processed in a queue. Handles inbound messages (customer auto-created as a lead, conversation, activity, `whatsapp.message_received` event), STOP/START keywords (consent), and status updates with out-of-order protection.
- Conversations inbox: list/filter, messages, assign, status, AI or human mode, agent reply (switches to human), mark read, escalation (notifications).
- Realtime: Redis pub/sub feeding a per-org SSE stream (token sent in a header, never in the URL).

**Frontend**: Integrations page (catalog, connect/test/disconnect, logs), WhatsApp page (setup and webhook values, templates with preview/sync/create/delete, message log, analytics), live inbox (conversation list, thread, template sender, AI-assist button that is wired up in Phase 5).

**Verification**: `whatsapp.test.ts`, 5 tests: connect with live test and secrets never returned; webhook verify token; unsigned webhook rejection, signed inbound processing, agent reply and status updates; 24h window, idempotency and opt-out keywords; template validation against synced approvals and permanent failure on provider rejection. These run through real BullMQ workers. Only the Meta Graph API is mocked, and only in tests.

## Phase 4: completed and verified
**Backend**
- Email providers: SMTP (nodemailer), Gmail API (OAuth refresh token → raw MIME), Resend, Amazon SES v2 (built-in SigV4 signer, raw MIME). Each has a live connection test, and provider errors are classified (permanent errors are not retried).
- Email send pipeline (`queueEmail` → `email` queue → `deliverEmail`): template variables, eligibility (marketing needs opt-in + frequency cap), **suppression list** check at queue time and again at send, List-Unsubscribe + one-click headers on every email, unsubscribe footer auto-added to marketing email.
- Signed unsubscribe tokens (HMAC) plus public `/public/unsubscribe`: GET shows a confirmation page (so link scanners don't unsubscribe people), POST opts the customer out (RFC 8058). Rate limited.
- Delivery webhooks: Resend (Svix signature, replay-deduped), SES via SNS (RSA signature verification with SigV1/SigV2, cert host pinned to `sns.*.amazonaws.com`, auto-confirms subscription). Hard bounces and complaints add the address to the suppression list; complaints also opt the customer out. Opens are stored as **estimated**.
- Email templates CRUD; suppression list CRUD (email and WhatsApp, also enforced for WhatsApp via eligibility).
- **Approvals module**: requests with a content snapshot, one pending approval per resource, approve/reject/request changes, comments, separation of duties (a requester can't approve their own request unless they are the only approver), atomic decision, handler registry per resource type, notifications to approvers and requester, audit log, `approval.decided` event.
- **Campaigns**: audience by segment, rules or customer IDs; live estimate (matched/reachable/opted-in); draft → launch → approval (per org policy `bulkEmail`/`bulkWhatsapp`) → scheduled (optional future time) → running → completed. The dispatch job streams the audience in batches, honours throttle and quiet hours (org timezone, defers the whole dispatch), uses idempotency keys `camp-{id}-{customer}-{channel}` (safe to re-run), checks pause/cancel between batches, and fails the campaign fast on configuration errors. Pause, resume and cancel (cancel also cancels queued messages and their jobs). Stats are aggregated from message records. A finalizer job (every 60s) completes campaigns, emits `campaign.completed` and sends notifications. Recipient list with per-recipient status.

**Frontend**: Email page (accounts with webhook URLs, 30-day stats, templates with sandboxed HTML preview, delivery log, suppression list), Campaigns (list with filters, new-campaign builder with live audience estimate, consent warnings, email or WhatsApp template content, detail with live stats, recipients, edit/launch/schedule/pause/resume/cancel/delete), Approvals (queue with filters, detail with snapshot preview, decision note, comments).

**Fixes in this phase**: XLSX import intermittently failed with `Cannot read properties of undefined (reading 'sheets')`. The cause was an exceljs streaming-reader bug when `xl/workbook.xml` comes after the worksheets in the zip; worked around in `import.parser.ts`.

**Verification (2026-12-09)**
- Backend: `tsc` ✅, `eslint` ✅, `vitest` **33/33** ✅ (5 files). New `email-campaigns.test.ts`: Resend connect + secrets hidden + unsubscribe headers; marketing consent and suppression blocking; permanent provider error → failed without retry; unsubscribe GET/POST and token tampering; Resend webhook signature, delivered and hard-bounce suppression; SNS signature verification and SES normalization; quiet-hours maths; full campaign approval → dispatch → completion with idempotent re-dispatch; rejection returns to editable. Only the Resend HTTP API is mocked.
- Frontend: `tsc` ✅, `eslint` ✅, `next build` ✅ (24 routes).

## Phase 5: completed and verified
**Backend**
- OpenAI provider in the integrations vault (live test via `/models`, optional org ID and OpenAI-compatible base URL). The org integration is preferred and the server-side `OPENAI_API_KEY` is a fallback. Keys never reach the browser.
- AI client over HTTPS (chat, JSON-mode chat, embeddings in batches of 96), error classification (auth errors mark the integration; 429/5xx retry), token usage captured.
- Knowledge base: upload (PDF via `unpdf`, DOCX via the existing jszip, TXT/MD/HTML/CSV) with magic-byte checks; public URL ingestion with **SSRF protection** (DNS resolution, private/loopback/link-local/metadata ranges blocked, every redirect re-validated, 2 MB cap, content-type allow-list); pasted text. Paragraph-aware chunking with overlap, embeddings stored per chunk (`select: false`). Ingestion runs on the `ai` queue, notifies on failure, supports reprocess, enable/disable and delete.
- Retrieval: in-app cosine top-k over the org's enabled chunks by default; MongoDB Atlas `$vectorSearch` when `KB_VECTOR_INDEX` is set. Org-isolated.
- Support agent (RAG): system prompt grounded strictly in the retrieved knowledge, with prompt-injection guard, JSON output (reply, intent, confidence, escalate, sources). Confidence is calibrated against retrieval scores (no grounding caps it at 0.3). Escalation on org keywords (word-boundary match), sensitive intents (when `approvals.sensitiveResponses`) and below-threshold confidence.
- Auto-reply job (on `whatsapp.message_received`, 2.5s coalescing delay): only when the org enabled it, the conversation is in AI mode, the message is still the latest, the 24h window is open and no agent has replied. Otherwise it escalates (conversation goes to human mode, `conversation.escalated` event, notification). Replies are sent through the normal policy-checked WhatsApp pipeline with an idempotency key.
- Agent draft, conversation summary/intent, test assistant, evaluation runner (expected keywords), interaction log with feedback, AI stats (auto-sent, escalation rate, confidence, latency, tokens, intents). Per-user AI rate limit (30/min).
- Fix: `escalateConversation` now emits `conversation.escalated`, so escalation notifications actually fire.
- Fix: XLSX import is now reliable. The exceljs streaming reader silently dropped rows (or threw) depending on zip entry order, so files of 10 MB or less are parsed in memory and larger files are streamed.

**Frontend**: Knowledge Base page (upload with progress, add URL or text, live processing status, enable toggle, reprocess, delete, chunk viewer, retrieval tester), AI Assistant page (test chat with confidence, intent, escalation and sources, plus feedback; auto-reply policy controls with stats; activity log; evaluation runner), inbox "Summarize" button and summary banner, AI setup banner when OpenAI isn't configured.

**Verification (2026-12-09)**: backend `tsc` ✅ `eslint` ✅ `vitest` **42/42** ✅ (new `ai.test.ts`, 9 tests: chunking; OpenAI connect with secret hidden; text ingest and retrieval; DOCX and real PDF extraction; mismatched-content rejection; SSRF blocking (loopback, metadata, IPv6, file:, RFC1918); cross-org isolation; keyword matching; assistant answers with sources, escalation without knowledge, feedback, stats, evaluation; WhatsApp auto-reply end to end, keyword escalation with notification and no AI reply, draft, summary; "not configured" returns 424 instead of inventing answers). Only the OpenAI and Meta HTTP APIs are mocked. Import test ran 5 times in a row with no failures. Frontend `tsc` ✅ `eslint` ✅ `next build` ✅.

## Phase 6: completed and verified
**Backend**: `MarketingContent` (9 content types) with full version history (AI or human, instructions, model, compliance warnings). Generation is grounded in org brand settings (description, voice, audience, objectives, website; competitors are never named), with no invented facts ([placeholders]), JSON output and per-type field guides. Regenerate with instructions, human edits and version restore each create a new version. Advisory compliance linting covers unsubstantiated claims ("guaranteed", "100%", "risk-free", "cure"…) and discounts without terms. Submission goes through approvals per policy (`aiPublicContent`, plus `promotionalOffers` for offers) or auto-approves when policy is off. Content is locked while pending; rejected or changes-requested content can be revised. Only approved content can be used: email copy becomes a draft email campaign (still subject to campaign launch approval), and WhatsApp copy becomes a Meta MARKETING template (customer name becomes `{{1}}`). Usage is tracked (`usedIn`, status `used`), AI usage is logged, and per-user rate limits apply.
**Frontend**: AI Marketing page (filters, generator with type-specific brief, content viewer with sandboxed HTML preview, compliance warnings, edit, regenerate, history and restore, submit, create campaign, create WhatsApp template).
**Verification**: backend `marketing.test.ts` 6/6 (compliance lint; brand-grounded prompt incl. competitor rule; versioning and restore; approval gate, pending lock, approved copy to draft campaign, used tracking; rejected content unusable but revisable; auto-approve when policy off; viewer forbidden). Only OpenAI is mocked. Frontend `tsc` ✅ `eslint` ✅ `next build` ✅.

## Phase 7: completed and verified
**Backend**: Facebook Page (Graph API `/feed` and `/photos`), Instagram Business (Content Publishing API: container, status poll, `media_publish`, permalink) and LinkedIn organization pages (Posts API with versioned headers, reserved-character escaping, article links) in the integrations vault. Each has a live test, multi-account support (one per page or account) and token-expiry capture (Meta `debug_token`, or an operator-entered date for LinkedIn's 60-day tokens), feeding the existing daily expiry reminders. Platform validation runs before scheduling (Instagram needs an HTTPS JPEG/PNG and ≤2,200 chars/30 hashtags; LinkedIn ≤3,000 chars and no images yet; Facebook limits). Draft → submit → approval (`socialPublish`) or direct → scheduled (delayed job on the `social` queue) → publish per target. Published targets are skipped on retry, transient errors retry with backoff, permanent errors fail that target only (`partially_published`), auth errors mark the integration, and failure notifications are sent. Cancel removes delayed jobs. Posts can be created only from **approved** marketing content (marked used). Unified content calendar (posts + campaigns). Metrics sync every 6h (Facebook reactions/comments/shares, Instagram likes/comments; LinkedIn analytics not collected, and this is stated in the API response).
**Frontend**: Social Media page (composer with account selection, live platform validation and image preview; posts list with per-platform status and engagement; post detail with publish, schedule, cancel, retry, edit and delete; accounts with token expiry; analytics), Content Calendar (month grid, platform colour coding, links to posts and campaigns), and a "Create social post" action on approved marketing content.
**Verification**: `social.test.ts` 7/7 (connect all three with live tests, token expiry stored, tokens hidden; platform rules; approval → publish to FB + LinkedIn with ids, URLs and LinkedIn payload; metrics sync; partial failure with notification and the FB photo endpoint used for images; transient failure kept for retry; scheduling → delayed job → calendar → cancel removes the job; only approved marketing content becomes a post). Only the Meta and LinkedIn HTTP APIs are mocked. Frontend `tsc` ✅ `eslint` ✅ (warnings only: `<img>` for external user-supplied image URLs is intentional) `next build` ✅.

## Phase 8: completed and verified
**Backend** (`src/modules/automation/`):
- Typed, safe workflow definitions: 13 trigger types, whitelisted all/any conditions and 18 step types. There is no JS or expression evaluation.
- Graph validation on publish: references, cycles, reachability, customer-less triggers, and imported-customer triggers combined with messaging steps (rejected).
- Draft and published versions with restore. Each run snapshots its definition.
- Idempotent triggers (one run per workflow and event), a run lock, retries with backoff, dead-lettering, non-retryable failure handling with notification and a `workflow.failed` event, a 60 s job budget with continuation, and waits through delayed jobs.
- Approval steps are wired into the approvals module. Loop protection (depth 3) and re-entry/cooldown rules apply.
- Schedules use BullMQ job schedulers with time zones. Public `/hooks/:key` endpoints serve forms and HMAC-signed webhooks.
- The n8n provider and allow-listed, SSRF-safe, signed URL webhooks time out after 15 s and do not follow redirects.
- Templates A–E. Customers now emit `tag.added`. The automation allow-list lives in organization settings.

**Frontend**: workflow list and overview, a builder (trigger, conditions, step cards with spec-driven pickers backed by the API, branch targets, live validation issues), publish/run-now/archive/delete, versions, hook panel (URL, secret rotation, signing instructions), run history, a run viewer with step log polling plus cancel and retry, and a templates page.

**Verification**: `automation.test.ts` 10/10. It covers:
- validation rules
- customer.created → tag/task/branch run
- idempotency
- wait → resume
- approval approve/reject
- signed hook accept/reject
- loop protection
- retry after failure, cancel
- n8n signed call (HTTP mocked)
- templates
- schedule sync

## Phase 9: completed and verified
**Backend**:
- `GET /analytics/overview?days=`: live aggregations in the org time zone covering customers, consent, messaging, campaigns, AI, automation, social and approvals. Nothing is hardcoded.
- Reports, six types: customers, messages, campaigns, workflow runs, AI interactions, audit logs.
  - Per-type permissions.
  - Streamed CSV export with a BOM and formula-injection escaping.
  - Generated-and-kept runs, deleted after 30 days.
  - Scheduled daily/weekly/monthly reports in the org time zone, claimed atomically by a 5-minute job. Recipients are notified with a link only, so no data goes out by email.
- Notifications unread-count and the approvals link to workflow runs are done.

**Frontend**: the dashboard now uses live analytics (stub removed). New pages: Analytics (daily bars, breakdowns, funnel) and Reports (export, generate, schedules, run downloads). The approvals page links to workflow runs.

**Verification**: `analytics-reports.test.ts` 4/4. It covers:
- overview numbers matching seeded data
- CSV escaping and BOM
- viewer gets 403
- marketing manager blocked from audit logs
- schedule dedupe and atomic claim
- Kathmandu (+05:45) and New York next-run calculations

## Phase 10: completed (with one environment limitation)
- **Security review**: see `docs/security/README.md`.
  - helmet, CORS allow-list (public hooks have no credentials), zod everywhere, Redis rate limits plus nginx limits
  - raw-body signature checks, SSRF guard, RBAC on every route, tenant scoping
  - encrypted integration secrets with `select: false`, log redaction, CSV injection escaping
  - consent rules for imported customers
- **Docker**: multi-stage non-root backend and frontend Dockerfiles (tini, healthcheck), Next `output: 'standalone'`, `.dockerignore` files, and compose services api/worker/web/nginx (profile `app`) on a Mongo replica set and Redis AOF. nginx has SSE passthrough, rate limits and a commented TLS block.
- **Seed**: `npm --prefix backend run seed [-- --demo]` uses the real `register` path, is idempotent, and refuses demo data in production.
- **Docs**: `README.md` and `docs/{architecture,database,api,automation,integrations,security,deployment}/README.md`.

**Final verification (2026-12-09)**:
- backend `tsc` ✅ `eslint` ✅ (0 problems) `vitest` **69/69** ✅ across 10 files
- frontend `tsc` ✅ `eslint` ✅ (4 warnings, all intentional `<img>` / RHF `watch`) `vitest` 5/5 ✅ `next build` ✅ (33 routes)
- Production smoke test:
  - Setup: compiled `dist/server.js`, plus the Next standalone server proxying `/api/v1`.
  - `/health/ready` reported mongo and redis true. Login, dashboard, automation and reports pages returned 200. An unauthenticated API call returned 401.
  - Through the proxy: register, analytics overview, templates list, create workflow from template, create customer and CSV export all returned real data.

## Update 2026-12-10: support mailbox, human-like AI replies, simple UI
**Goal from the owner:** bulk WhatsApp (~5,000/day) and email (~50,000/day), AI that answers every customer question on WhatsApp **and email** like a person, and a UI simple enough for any staff member.

**Backend**
- New `mailbox` integration ("Support mailbox"): IMAP to read plus the same mailbox's SMTP to reply, using `imapflow` and `mailparser`.
  - Polled every minute, fanned out per mailbox, with a Redis lock.
  - The first poll only sets a baseline (old mail is never answered). The UIDVALIDITY cursor re-baselines if the server mailbox is recreated.
  - Handles 50 messages per poll and is idempotent per Message-ID.
- Inbound email processing (`email-inbound.ts`):
  - Skips automated mail: Auto-Submitted, Precedence bulk/list, List-* headers, delivery reports, no-reply/mailer-daemon senders, out-of-office subjects, and the mailbox's own address.
  - Strips quoted history and signatures.
  - Creates the contact (source `email`, consent unknown), the email conversation and the message, logs activity, publishes realtime, emits `email.message_received`.
- AI email auto-reply (`autoReplyEmail`):
  - Same RAG grounding and escalation rules as WhatsApp.
  - Email format with greeting, sign-off and org signature.
  - Replies in-thread: `Re:` subject, In-Reply-To/References, sent from the support address, no List-Unsubscribe on thread replies.
  - Loop guard: max 5 AI emails per conversation per 24h.
  - A human-mode conversation keeps the AI silent.
- AI prompt rewritten to sound human:
  - warm tone, empathy, no robotic phrases
  - customer first name, same language, one clarifying question when unclear
  - honest if asked whether it is a bot
  - Greetings and thanks are answered without needing knowledge (`CONVERSATIONAL_INTENTS`). All business facts still come only from the knowledge base.
- "Always reply" holding message (`ai.holdingReplyEnabled` / `holdingReplyText`) on WhatsApp and email when a question goes to a human. Sent at most once per conversation per 12h.
- Staff can reply to email conversations from the Inbox (same thread).
- Campaign audience `all` ("All contacts"). Consent and opt-out are still enforced per message.

**Frontend**
- Simple menu with 8 items: Home, Inbox, Send WhatsApp, Send Email, Contacts, AI Auto-Reply, Connections, Settings. Everything else is under a collapsible "More tools".
- **Send** page (`/send/whatsapp`, `/send/email`):
  - who: all / tag / group; promotion vs service
  - message: approved template, or subject + plain text
  - when, and speed (Normal 60, Fast 300, Max 1,000 per minute) with estimated duration
  - live recipient count, confirm, then creates and launches a real campaign (or sends it for approval)
- **AI Auto-Reply** page: setup checklist, WhatsApp/email/always-reply switches, holding text, "how careful" (0.8/0.7/0.55), email signature, knowledge status and a "Try it" box.
- **Home**: big action tiles plus a "Needs your attention" list of escalated conversations, then the live stats.
- **Inbox**: WhatsApp/email channel icons and filter, email subject and readable bodies, email reply box (Ctrl+Enter).
- **Connections**: mailbox presets (Gmail/Workspace, Zoho, Hostinger, Titan, Yahoo, Other) fill in server settings and show app-password guidance.

**Verification**
- backend `tsc` ✅ `eslint` ✅ `vitest` **74/74** ✅. The new `email-inbound.test.ts` has 5 tests:
  - automated-mail detection and quote stripping
  - inbound → contact → AI reply in thread from the support address
  - duplicate ignored
  - greeting answered; out-of-office, list and own-address mail ignored
  - unknown question → one holding reply and escalation; staff reply in thread; AI silent in human mode
  - IMAP baseline, cursor and UIDVALIDITY handling
  - Only the mailbox's IMAP/SMTP and OpenAI are mocked.
- A test caught and fixed a real bug: mailparser groups List-* headers under `list`.
- frontend `tsc` ✅ `eslint` ✅ (0 errors) `vitest` 5/5 ✅ `next build` ✅.
- Live API smoke test: mailbox appears in the catalog, the new AI settings save, the "all" audience estimate works, and a bad mailbox login reports an error status.

**Real-world limits (not software limits)**
- WhatsApp: Meta messaging tiers are 250 → 1K → 10K → 100K unique users per 24h, raised automatically with good quality. 5,000/day needs the 10K tier. Bulk messages must use approved templates, and promotions need opt-in.
- Email at 50,000/day needs Amazon SES or Resend with a verified domain (SPF, DKIM, DMARC), a gradual warm-up, and a spam rate below 0.3%. Gmail/Workspace SMTP is limited to roughly 500–2,000 per day.
- Microsoft 365/Outlook.com mailboxes need OAuth for IMAP, which is not implemented yet.

## Update 2026-12-10 (b): simple connection forms
- Each provider declares typed fields (`text/email/url/number/select/toggle/date`), `advanced` fields (shown under "More options"), plain-language numbered `steps` with links, `presets`, a `badge`, and `accountKeyFrom`.
- Presets (`ask` = advanced fields the preset still needs):
  - SMTP: Gmail/Workspace, Outlook/M365, Zoho, Hostinger, Titan, Brevo, SendGrid, Mailgun, Other
  - Support inbox: Gmail, Zoho, Hostinger, Titan, Yahoo, Other
- Main fields per provider:
  - SMTP: send-from address, password, sender name
  - Resend: API key, address, name
  - SES: keys, region dropdown, address, name
  - Support inbox: address, password, name
  - OpenAI: API key only (models are dropdowns under More options)
  - WhatsApp: phone number ID, WABA ID, token
  - Facebook / Instagram / LinkedIn: ID + token
  - n8n: webhook address
- Smart defaults:
  - SMTP/IMAP login defaults to the email address.
  - SSL is on for port 465.
  - LinkedIn token expiry defaults to 60 days.
- No "account key" or "label" to type: multi-account connections are named after the sender address, page ID or host. Edits keep the same account.
- Validation errors name the form field ("Password is required").
- Connections page:
  - grouped sections (WhatsApp, Send emails, Receive emails, AI, Social, Automation) with a progress strip
  - a typed connect form with show/hide for secrets, a "How to get these details" guide, provider buttons and a plain test result
  - connection history folded away
- New category `inbox` for the support mailbox. UI wording changed from "Integrations" to "Connections".
- Verification:
  - backend 77/77 (new `connections.test.ts`: catalog steps/fields/presets, automatic account naming, friendly errors)
  - frontend tsc/eslint (0 errors), 5/5 tests, `next build`
  - live catalog check on the dev server

## External credentials needed (not available in this environment)
- `SMTP_*` for system emails. Until configured, invitation links are shown in the UI and reset and verify links are written to the API log (development only).
- **WhatsApp**: Meta app + WhatsApp Business Account, permanent system-user access token, phone number ID, WABA ID, app secret; a public HTTPS URL for `/api/v1/webhooks/whatsapp` (e.g. via a tunnel in development) subscribed to the `messages` field.
- **Email** (any one): SMTP host and credentials; or Gmail OAuth client ID/secret + refresh token (scope `gmail.send`); or Resend API key + verified domain (+ webhook signing secret); or AWS SES access keys + verified identity (+ configuration set → SNS topic → public HTTPS webhook URL).
- **OpenAI**: API key with access to the chat model (default `gpt-4o-mini`) and embedding model (default `text-embedding-3-small`), entered per org in Integrations or as server `OPENAI_API_KEY`. Optional: MongoDB Atlas with a vector index on `knowledgechunks.embedding` (`KB_VECTOR_INDEX`).
- **Support mailbox** (for email auto-replies): mailbox address + password/app password, IMAP enabled (Gmail: 2-Step Verification + App password).
- **n8n** (optional): webhook URL + signing secret; host added to Settings → Automation allow-list.
- **Social**: Meta app with `pages_manage_posts`, `pages_read_engagement`, `instagram_basic`, `instagram_content_publish` (App Review for production) + long-lived Page/IG tokens; LinkedIn app with Community Management API (`w_organization_social`) + admin access token (60-day expiry).
- `API_PUBLIC_URL` must be the public HTTPS base URL in production (used for unsubscribe links and webhook URLs).

## Known limitations / follow-ups
- **Docker images were not built in this environment** because the Docker daemon is not running. The Dockerfiles, compose file and nginx config are written. The native production build they wrap (`npm run build` → `node dist/server.js` and Next standalone) was verified. Run `docker compose --profile app up --build` once on a machine with Docker.
- **Live external providers have not been exercised.** No credentials exist here for WhatsApp Cloud API, email providers, OpenAI, Meta/Instagram, LinkedIn or n8n. Their HTTP calls are covered by tests against mocked provider responses. Each needs a real "Test connection" once credentials are entered (see `docs/integrations`).
- LinkedIn analytics and LinkedIn image posts are not implemented. The API states this.
- No CI pipeline file has been added yet.

## Next step
1. Enter real credentials in Integrations and run each "Test connection".
2. Build and run the Docker stack, then enable TLS in nginx.
3. Optionally add CI that runs `npm run typecheck && npm run lint && npm test && npm run build` with Mongo and Redis services.

## Update 2026-12-10 (c): simpler everyday use
- Home: "Getting started" checklist (8 steps, computed from real data) + "Fix these connections" box (`GET /messaging/setup`).
- Send page split into components; new **Both at once** mode (`/send/both`) creates one WhatsApp and one email campaign for the same audience.
- **Send a test to me** on the Send page (`POST /messaging/test`, status polled via `GET /messaging/test/:id`); tester's address saved as a contact tagged `test-contact`.
- **Message history** page (`/history`, `GET /messaging/history`): every WhatsApp/email message in and out, plain-language statuses and failure reasons.
- **Automations** page (`/automations`, `GET/POST /automation/simple`): AI reply switches + ready-made workflows as one on/off switch (create → publish → activate; off = pause). Turning on WhatsApp triage turns off simple AI auto-reply (no double replies).
- WhatsApp AI: waits ~6 s and answers the whole burst of unanswered messages at once; best-effort read receipt + typing indicator.
- Pre-launch template checks (image header link, unsupported carousel/variables, marketing category vs service), Resend sender-domain check, clearer connection errors, quiet-hours notice + "Send now anyway", timezone banner/dropdown.
- Tests: backend 85 (new: messaging, template requirements, Resend gmail refusal).

## Update 2026-12-13: every message type, inbox placement, TikTok, social insights
**Goal from the owner:** bulk WhatsApp/email (5,000 at one click) landing in the inbox, AI replies to *all* kinds of WhatsApp and email messages, TikTok alongside Instagram/Facebook/LinkedIn, and finding which content works best in the market.

**AI understands every WhatsApp message type** (`modules/ai/media-understanding.ts`)
- Voice notes are transcribed (OpenAI `/audio/transcriptions`, `whisper-1` by default, selectable on the OpenAI connection).
- Photos are described by the vision model, including visible text such as order numbers and errors.
- Documents (PDF, DOCX, TXT, CSV, MD, HTML) are read, up to 4,000 characters.
- Contact cards become names and numbers. Stickers and videos are acknowledged.
- A lone 👍 reaction gets no reply. Unreadable files or files over the size limit go to a human with the holding reply.
- Results are cached on the message (`media.transcript` / `media.description`), shown in the Inbox and kept in AI context.
- **Bug fixed:** inbound media downloads always failed because WhatsApp serves media from `lookaside.fbsbx.com`, which the host allow-list did not include. This also affected the Inbox media viewer.

**Inbox placement** (`modules/email/deliverability.ts`)
- Sender domain check (SPF incl. provider include, DKIM by provider selectors or a custom `dkimSelector`, DMARC policy, MX) with a plain fix per item, cached 10 min.
  - Bulk mail "from" a free mailbox domain through another service is flagged as a failure.
- Spam-content check: caps, repeated "!", watched phrases, link shorteners, IP links, look-alike links, scripts/forms, image-only, 102 KB Gmail clipping, personalisation tip.
- Daily cap per sender: the smallest of the "Daily sending limit" field, the **warm-up** ramp (50 → 50,000 over 22 days, starting on the first bulk send) and known mailbox-host limits (Gmail 450/1,800, M365 9,000, Hostinger/Titan/Zoho 900).
  - Bulk mail over the cap waits for the next UTC day, spread over its first 4 hours. Replies to customers are never held.
- Campaign reputation guard (in the 60 s finalizer):
  - **auto-pause** at >5% hard bounces or >0.3% spam complaints (≥100 sent)
  - **auto-pause** at WhatsApp quality RED or >30% failures
  - notification plus a banner on the campaign page
- **Bug fixed:** pausing a campaign did not stop already-queued messages, because dispatch queues everyone up front with delays.
  - Send workers now hold messages of paused campaigns.
  - Resume runs `release-held`, which re-queues them at the throttle.
- API: `GET /email/deliverability`, `POST /email/deliverability/check`. UI: "Inbox check" card on the Send page; domain health and today's allowance per sender on the Email page.

**TikTok** (`modules/social/tiktok.provider.ts`)
- Content Posting API direct post: video (`PULL_FROM_URL`) or photo.
- Picks an allowed privacy level from `creator_info`.
- Polls the publish status and returns the public URL.
- Metrics via `/video/query`.
- Access token cached encrypted in Redis. A rotated refresh token is saved, both at runtime and during connect/test.
- TikTok-specific validation (mp4/mov/webm or jpg/webp, no PNG, 2,200 chars).
- **LinkedIn** post statistics are now collected (likes, comments, shares, impressions).
- **LinkedIn API version fixed:** the hard-coded `202501` is past LinkedIn's sunset, so LinkedIn calls would be rejected. It is now `LINKEDIN_API_VERSION` (default `202610`); verify it against LinkedIn's versioning page and bump it yearly.
- Account keys drop a leading "@" (people type "@handle").

**Social insights** (`modules/social-insights/`, page `/insights`, in the main menu)
- Daily collection (03:30 UTC) plus a manual "Refresh data".
  - Own posts with engagement from Facebook, Instagram, LinkedIn and TikTok.
  - Up to 10 Instagram competitor accounts (Business Discovery) and 10 hashtags (top media).
  - One failing source never stops the others; errors are shown in plain language.
- "What works":
  - best posting times (weekday × 3 h, org timezone)
  - best formats (yours and the market's), caption length, platforms
  - hashtags that work (yours and trending in the market)
  - competitor table (followers, engagement rate, top format, posts/week)
  - top posts
- "Explore posts" filters: source, platform, format, period, hashtag, caption search, and sorting.
- "Content ideas": AI ideas grounded in those numbers (platform, format, hook, ready caption, hashtags, best time, why).
  - Rules: never copy competitors; [placeholders] instead of invented facts.
  - "Use this" opens the post composer, so the normal approval flow applies.
- Honest limit, stated in the UI: Facebook, LinkedIn and TikTok do not let business apps read other accounts or trends, so market data is Instagram-only.

**Verification (2026-12-13)**
- backend `tsc` ✅ `eslint` ✅ `vitest` **106/106** ✅. 21 new tests in `media-understanding.test.ts` (4), `deliverability.test.ts` (11) and `social-insights.test.ts` (6). Only external HTTP APIs and DNS are mocked.
- frontend `tsc` ✅ `eslint` ✅ (0 errors; 4 existing `<img>` warnings) `vitest` 5/5 ✅ `next build` ✅ (`/insights` added).
- Live smoke test on the dev API with real workers: catalog lists TikTok and the new sender fields; inbox check; insights settings, refresh job and overview; real-DNS domain checks.
