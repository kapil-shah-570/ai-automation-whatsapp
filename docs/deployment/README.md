# Deployment

## Docker Compose (single host)
```bash
cp backend/.env.example backend/.env    # production values: NODE_ENV=production, secrets, APP_URL, API_PUBLIC_URL, CORS_ORIGINS
docker compose --profile app up --build -d
```
| Service | Purpose |
|---|---|
| `mongo` | MongoDB 7 as a single-node replica set (transactions enabled) |
| `redis` | Redis 7 with AOF persistence |
| `api` | `node dist/server.js`; healthcheck `/health/ready` |
| `worker` | `node dist/worker.js`; scale with `--scale worker=N` |
| `web` | Next.js standalone server. `BACKEND_URL` is a build arg used only for server-side rewrites. |
| `nginx` | Port 80. Proxies `/` to web and `/api/*` and `/health` to api, with SSE unbuffered, rate limits and a 30 MB body limit. Uncomment the TLS server block and mount certificates for HTTPS. |

Images (`infrastructure/docker/*.Dockerfile`) are multi-stage builds on `node:22-alpine`. They run as a non-root user with `tini` as PID 1.

## Without Docker
```bash
npm --prefix backend ci && npm --prefix backend run build
node backend/dist/server.js & node backend/dist/worker.js &
npm --prefix frontend ci && BACKEND_URL=http://127.0.0.1:4000 npm --prefix frontend run build
node frontend/.next.nosync/standalone/server.js   # copy public/ and .next.nosync/static/ into standalone/ first
```
Set `NEXT_DIST_DIR=.next` to build into the conventional folder.

## Scaling and operations
- The API is stateless, so run several instances behind the proxy. Workers scale independently, and jobs are idempotent and lock-protected.
- Redis must be shared by all API and worker instances; it holds queues, rate limits, locks and pub/sub.
- Health checks: `/health` (liveness), `/health/ready` (Mongo + Redis).
- Back up MongoDB and the `uploads` volume.
- WhatsApp and email webhooks need a public HTTPS `API_PUBLIC_URL`.
