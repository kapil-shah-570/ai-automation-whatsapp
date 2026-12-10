# AI Business Automation Platform

A multi-tenant platform for small and medium businesses: CRM with Excel/CSV import, WhatsApp Cloud API inbox, email campaigns, an AI support assistant grounded in your knowledge base, AI marketing content, social publishing (Facebook, Instagram, LinkedIn), a workflow automation engine, approvals, analytics and scheduled reports.

There are two independent apps:

| Folder | Stack | Port |
|---|---|---|
| `backend/` | Express 5, TypeScript, MongoDB (Mongoose 9), Redis, BullMQ, Zod, JWT, Swagger | 4000 |
| `frontend/` | Next.js 16 (App Router), React 19, TypeScript, Tailwind 4, TanStack Query, Zustand, React Hook Form + Zod | 3000 |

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

npm run dev:backend    # API on :4000, Swagger UI at http://localhost:4000/api/docs
npm run dev:worker     # BullMQ workers (imports, messaging, campaigns, AI, social, workflows, reports…)
npm run dev:frontend   # UI on http://localhost:3000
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
