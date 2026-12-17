# API

- Base path: `/api/v1`
- Interactive docs: `GET /api/docs` (Swagger UI); raw OpenAPI: `GET /api/docs.json`
- Auth: `Authorization: Bearer <access token>`. `POST /auth/refresh` uses the httpOnly refresh cookie and rotates it.

## Envelope
```json
{ "success": true, "data": { }, "meta": { "page": 1, "limit": 20, "total": 120, "pages": 6 } }
{ "success": false, "error": { "code": "VALIDATION_ERROR", "message": "…", "details": [ ] } }
```

## Common status codes
| Code | Meaning |
|---|---|
| 400 / 422 | Validation or business-rule failure |
| 401 | Missing or expired token |
| 403 | Role lacks the permission (RBAC) |
| 404 | Not found within your organization |
| 409 | Conflict (duplicate, wrong state) |
| 424 | Integration not configured. The API never invents a result. |
| 429 | Rate limited |

## Route groups
`auth`, `users`, `roles`, `organizations`, `customers`, `custom-fields`, `segments`, `imports`, `conversations`, `whatsapp`, `email`, `campaigns`, `suppressions`, `ai`, `knowledge-base`, `marketing`, `social`, `automation`, `approvals`, `notifications`, `analytics`, `reports`, `integrations`, `audit-logs`.

## Public, unauthenticated endpoints
| Endpoint | Protection |
|---|---|
| `GET/POST /webhooks/whatsapp` | Meta verify token + `X-Hub-Signature-256` |
| `POST /webhooks/email/*` | Provider signature (Resend/Svix, SES/SNS) |
| `GET /public/unsubscribe/:token`, tracking pixels and links | Signed tokens |
| `POST /hooks/:hookKey` | Workflow form/webhook trigger. Signed hooks need `X-ABA-Signature: t=<unix>,v1=<hex HMAC-SHA256(secret, "<t>.<raw body>")>` with a 5-minute tolerance. |
