# Deployment

## Where to host
| Part | Hostinger VPS | Vercel |
|---|---|---|
| Website/dashboard (`frontend`) and `admin` | Yes | Yes |
| API and worker (`backend`) | Yes | **No.** They run all the time, use Redis queues, stream live updates and keep uploads on disk. |
| MongoDB, Redis | Yes | No (needs hosted services) |

Recommended: everything on one VPS, using the steps below. Use a plan with at least 4 GB of memory (building the web apps needs it) and Ubuntu with Docker.
Shared or "web hosting" plans cannot run this project.

## Live server, step by step
1. **DNS.** Add two A records that point to the server's IP address, for example `example.com` and `admin.example.com`. Wait until both resolve.
2. **Firewall.** Allow only SSH (22), 80 and 443.
3. **Get the code** onto the server and open its folder.
4. **Domains.** `cp .env.example .env`, then set `SITE_DOMAIN` and `ADMIN_DOMAIN`.
5. **Secrets.** `cp backend/.env.example backend/.env && chmod 600 backend/.env`, then set:
   - `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `ENCRYPTION_KEY`: a different value for each, from `openssl rand -hex 32`. The API refuses to start with the example values.
     If you bring an existing database, keep its `ENCRYPTION_KEY`, or every connected account must be connected again.
     Every server that uses the same database (also your own computer) needs the **same** `ENCRYPTION_KEY`. A server with another key says so when it starts, does not check mailboxes, and refuses to save connections, so it cannot damage the ones already there. If the old key is lost, run `npm run key:use-this` once in `backend/` (in the Docker image: `node dist/scripts/use-this-key.js`), restart, and enter the passwords again. Better still, give your own computer its own database.
   - `ADMIN_EMAIL`, `ADMIN_PASSWORD`: the owner's sign-in for the admin site. Use a strong password.
   - `SMTP_*` and `SYSTEM_EMAIL_FROM`: sign-up codes and password resets are sent with these. Without them nobody can sign up by email.
   - An AI key, and the Google, WhatsApp and social keys you use (below).
   - `docker-compose.prod.yml` sets the web addresses, database, Redis and `NODE_ENV` itself, whatever this file says.
6. **Start.** `docker compose -f docker-compose.prod.yml up -d --build`. The first build takes several minutes.
7. **Check.**
   ```bash
   docker compose -f docker-compose.prod.yml ps          # api and mongo "healthy", nothing restarting
   curl https://example.com/health
   docker compose -f docker-compose.prod.yml logs -f api worker
   ```
   Then sign up with a real email address and sign in to the admin site.
8. **Backups.** Run `infrastructure/backups/backup.sh` once by hand, then add it to `crontab -e` (the line is in the file). Copy the backups off the server too.

HTTPS certificates are created and renewed by Caddy. The site does not work over plain HTTP: the sign-in cookie is only sent over HTTPS.

### Addresses to register with other services
| Service | Address |
|---|---|
| Google sign-in (OAuth client, "Authorized redirect URI") | `https://example.com/api/v1/auth/google/callback` |
| WhatsApp webhook | `https://example.com/api/v1/webhooks/whatsapp` |

For WhatsApp, also set `WHATSAPP_APP_SECRET` and `WHATSAPP_WEBHOOK_VERIFY_TOKEN`, and connect a real business number with a permanent (system user) token.
Meta's test number can only message five approved recipients, and temporary tokens expire within a day.

### Update, restore, move data
```bash
# Update
git pull && docker compose -f docker-compose.prod.yml up -d --build

# Restore a backup (replaces the current data)
docker compose -f docker-compose.prod.yml exec -T mongo mongorestore --archive --gzip --drop < db-DATE.archive.gz
docker compose -f docker-compose.prod.yml exec -T api tar -xzf - -C /app < uploads-DATE.tar.gz

# Make a file from a local database, to restore on the server as above
mongodump --db ai_business_automation --archive=db-local.archive.gz --gzip
```

## Web apps on Vercel, backend on the VPS
Possible, but it adds a second host to look after. Create two Vercel projects with root folders `frontend` and `admin`, and set `BACKEND_URL` to the VPS's `https://` address in both before building (it is fixed at build time).
Before going live this way:
- Add the Vercel addresses to `APP_URL` and `CORS_ORIGINS`; `docker-compose.prod.yml` sets these from `SITE_DOMAIN`, so edit them there.
- All visitors reach the API through Vercel's servers. Unless proxy trust is set up for that, the API sees shared addresses and one visitor's failed sign-ins can block others.
- Live updates pass through Vercel and may be cut off by its time limits.

This setup has not been tested.

## Local or single host without HTTPS
`docker compose --profile app up --build -d` starts mongo, redis, api, worker, web and nginx (port 80). Only nginx is reachable from other machines. This is for trying the project out, not for a live server.

## Without Docker
```bash
npm --prefix backend ci && npm --prefix backend run build
node backend/dist/server.js & node backend/dist/worker.js &
npm --prefix frontend ci && BACKEND_URL=http://127.0.0.1:4000 npm --prefix frontend run build
node frontend/.next.nosync/standalone/server.js   # copy public/ and .next.nosync/static/ into standalone/ first
```
Set `NEXT_DIST_DIR=.next` to build into the conventional folder. `admin` is built the same way.

## Scaling and operations
- The API is stateless, so run several instances behind the proxy. Workers scale independently (`--scale worker=N`), and jobs are idempotent and lock-protected.
- Redis must be shared by all API and worker instances; it holds queues, rate limits, locks and pub/sub.
- Health checks: `/health` (liveness), `/health/ready` (Mongo + Redis).
- Images (`infrastructure/docker/*.Dockerfile`) are multi-stage builds on `node:22-alpine` and run as a non-root user.
