# Project Progress: AI Business Automation Platform

_Last updated: 2026-12-09_

## Environment facts (read first)
- macOS arm64, Node 22.12, npm 11.17. Local MongoDB 7.0 (standalone, **no transactions**; code falls back automatically) and Redis 7 run via Homebrew.
- **The project lives in an iCloud-synced Desktop folder and the disk is ~98% full.** macOS evicts files to iCloud, and Node then hangs reading them.
  `node_modules` in both apps is a symlink to `node_modules.nosync`; Next.js builds to `.next.nosync`. After any `npm install`, run:
  `mv node_modules node_modules.nosync && ln -s node_modules.nosync node_modules` (npm replaces the symlink with a real folder).
- Library majors in use: Express 5, Mongoose 9, Zod 4, BullMQ 6, ioredis 6, TypeScript 6, Vitest 5, Next 16, React 19, Tailwind 4.

## Phase status
| Phase | Scope | Status |
|---|---|---|
| 1 | Repo, architecture, env, DB, Redis, queues, auth, users, RBAC, audit | ✅ Done |
| 2 | CRM, customers, Excel/CSV import, segments | ⏳ Next |
| 3 | WhatsApp Cloud API, webhooks, inbox | ☐ |
| 4 | Email providers, templates, campaigns, tracking | ☐ |
| 5 | AI support, knowledge base, RAG, escalation | ☐ |
| 6 | AI marketing engine | ☐ |
| 7 | Social media integrations, calendar, publishing | ☐ |
| 8 | Automation engine, workflows, triggers | ☐ |
| 9 | Approvals, analytics, reports, notifications | ☐ |
| 10 | Security review, tests, Docker, docs | ☐ |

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

## External credentials needed (not available in this environment)
- `SMTP_*` for system emails. Until configured, invitation links are shown in the UI and reset and verify links are written to the API log (development only).

## Known limitations / follow-ups
- The dashboard page is a stub until Phase 9 (analytics) supplies real metrics.
- The topbar notifications badge calls `/notifications/unread-count`, which is implemented in Phase 9.

## Next step
Phase 2: customers module (model, CRUD, custom fields, duplicate detection, timeline, notes, follow-ups, export), customer import engine (upload → preview → mapping → BullMQ chunked processing → report), segments (rule-based filters). Then the frontend pages for customers, imports and segments.
