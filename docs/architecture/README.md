# Architecture

```
Browser ──► Next.js (web :3000) ──rewrite /api/v1──► Express API (:4000) ──► MongoDB
                                                         │   ▲                 Redis
                                                         ▼   │
                                             BullMQ queues (Redis) ──► Worker process(es)
External: Meta Graph (WhatsApp/FB/IG), LinkedIn, SMTP/Gmail/Resend/SES, OpenAI, n8n/webhooks
```

## Processes
- **API** (`backend/src/server.ts`): REST under `/api/v1`, plus:
  - Swagger at `/api/docs`
  - health checks at `/health` and `/health/ready`
  - server-sent events for realtime updates (inbox, notifications)
- **Worker** (`backend/src/worker.ts`): every BullMQ processor and repeatable job. It scales horizontally; jobs are idempotent and claimed with locks.
- **Web** (`frontend/`): Next.js App Router. All data comes from the API through TanStack Query. The access token is held in memory and the refresh token is an httpOnly cookie.

## Backend layout
```
src/
  config/      env (zod-validated), logger (secret redaction), API catalog for Swagger
  lib/         errors, http envelope, mongo/redis helpers, crypto (AES-256-GCM), SSRF guard
  middleware/  authenticate, authorize(RBAC), validate(zod), rate-limit, request-id, errors
  events/      typed in-process domain event bus (customer.created, message.received, tag.added…)
  queue/       queue definitions, enqueue with idempotency keys, processor registry
  jobs/        registers all processors + repeatable schedules
  modules/<x>/ model · service · routes · jobs per domain (auth, customers, whatsapp, email,
               campaigns, ai, knowledge-base, ai-marketing, social, automation, approvals,
               analytics, reports, notifications, integrations, audit-logs…)
```

## Queues
`imports`, `whatsapp`, `email`, `campaigns`, `ai`, `social`, `workflows`, `notifications`, `scheduled`, `analytics`.
- Each queue has its own retry and backoff policy.
- Jobs that run out of retries remain as failed jobs, which act as the dead-letter queue, and failure notifications are sent.

## Multi-tenancy
Every document carries `organizationId`, and every query is scoped by the org taken from the JWT. Cross-org access is covered by tests.

## Realtime
Domain events are published to Redis pub/sub and delivered over SSE to connected users in the same org.
