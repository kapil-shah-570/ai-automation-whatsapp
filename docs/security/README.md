# Security

## Authentication and sessions
- Short-lived JWT access tokens (15 m) are held in memory. Refresh tokens are rotating, httpOnly, SameSite cookies, stored hashed and revocable.
- Reuse of a refresh token revokes the whole token family.
- People stay signed in while they use the app, and are signed out after 7 days without use (`REFRESH_TOKEN_TTL_DAYS`). Opening the app, clicking, typing and scrolling count as use; a tab left open does not.
- Passwords are hashed with bcrypt, and a strength policy is enforced.

## Authorization
RBAC through `authorize(permission)` on every route. Roles are owner, admin, manager, marketing, support, viewer and others. Exports and audit logs need explicit permissions (`customers:export`, `audit:read`, `reports:manage`).

## Tenant isolation
Every query is scoped by `organizationId` from the token, and tests cover cross-org access.

## Secrets
- Integration secrets are encrypted at rest (AES-256-GCM) and excluded from queries by default (`select: false`).
- They are never sent to the browser. The frontend has only public `NEXT_PUBLIC_*` values; `BACKEND_URL` is server-side only.
- Logs redact authorization headers, tokens, passwords and secrets (pino redaction).

## Inbound requests
- `helmet` security headers and a strict CORS allow-list. Public `/hooks/*` allow any origin but send no credentials.
- Zod validation on every body, query and param.
- Rate limits are Redis-backed per route group: auth, AI, webhooks, hooks, exports. nginx adds a second layer.
- Webhook signatures are verified on the raw body:
  - Meta: `X-Hub-Signature-256`
  - Resend: Svix
  - SES: SNS signature
  - workflow hooks: HMAC with timestamp tolerance
- Upload type and size limits apply, and file content is checked against the declared type.

## Outbound requests
- SSRF guard on every user-supplied URL (knowledge-base URLs, workflow webhooks, n8n). It blocks loopback, link-local/metadata, RFC 1918 and IPv6 private ranges, and non-HTTP(S) schemes; outbound calls do not follow redirects.
- Outbound workflow webhooks also require an org allow-list.
- No unofficial WhatsApp libraries and no browser automation.

## Data and compliance
- Imported customers are never auto-messaged. Consent is per channel, suppression lists are honoured, and campaigns include unsubscribe links.
- CSV exports escape formula injection (cells starting with `= + - @ \t \r` get a `'` prefix).
- Audit log for sensitive actions (auth, role changes, integrations, exports, approvals, workflow publishing).
- Approvals gate AI public content, promotions, campaigns and social publishing, according to org policy.

## Operator checklist
- Set unique 32-byte `JWT_*_SECRET` values and `ENCRYPTION_KEY`. Rotating `ENCRYPTION_KEY` means integrations must be re-entered.
- Serve over HTTPS only and set `NODE_ENV=production`. `docker-compose.prod.yml` does both.
- Keep `AUTOMATION_ALLOW_PRIVATE_WEBHOOKS=false` unless n8n is self-hosted on a private network.
- Keep MongoDB and Redis off the internet. `docker-compose.prod.yml` publishes no ports for them; they have no password, so never add any.
