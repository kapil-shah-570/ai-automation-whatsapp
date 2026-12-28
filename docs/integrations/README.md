# Integrations and credentials

Per-organization credentials are entered in **Integrations**. They are stored encrypted with AES-256-GCM (`ENCRYPTION_KEY`) and are never returned to the browser. Each integration has a live "Test connection" that calls the real provider. Until an integration is configured, actions that need it return `424 INTEGRATION_NOT_CONFIGURED`.

| Integration | What you need |
|---|---|
| **WhatsApp Cloud API** (official only) | <ul><li>Meta app + WhatsApp Business Account</li><li>permanent system-user token</li><li>phone number ID, WABA ID</li><li>app secret (`WHATSAPP_APP_SECRET`) and verify token (`WHATSAPP_WEBHOOK_VERIFY_TOKEN`)</li><li>a public HTTPS URL for `/api/v1/webhooks/whatsapp`, subscribed to `messages`</li></ul> |
| **Email** (any one) | <ul><li>any mailbox: address + (app) password. Server settings are found from the address; presets for Gmail, cPanel, Yahoo, iCloud, Zoho, Hostinger, Titan, GoDaddy, Namecheap, Brevo, SendGrid and more, or any SMTP server</li><li>or Microsoft 365: Entra app with the `Mail.Send` application permission</li><li>or Gmail OAuth client + refresh token (`gmail.send`)</li><li>or Resend API key + verified domain (+ webhook secret)</li><li>or AWS SES keys + verified identity (+ configuration set → SNS → public webhook)</li></ul> |
| **Support mailbox** (receive + AI auto-reply) | Mailbox address, login and password/app password; IMAP enabled. Presets for Gmail/Workspace, cPanel, Yahoo, iCloud, Zoho, Hostinger, Titan and more, or any IMAP server. Only mail that arrives after connecting is processed. Microsoft 365 is not supported yet (needs OAuth). |
| **System email** | `SMTP_*` env. Without it, invite links appear in the UI and reset/verify links appear in the dev log. |
| **OpenAI** | API key (org-level or `OPENAI_API_KEY`); chat model default `gpt-4o-mini` (also reads customer photos), embeddings default `text-embedding-3-small`, voice notes via `whisper-1` (`OPENAI_TRANSCRIPTION_MODEL`) |
| **Facebook / Instagram** | Meta app with `pages_manage_posts`, `pages_read_engagement`, `instagram_basic`, `instagram_content_publish` (App Review for production); long-lived Page/IG tokens |
| **Facebook / Instagram insights** | Same apps. Instagram competitor tracking uses Business Discovery and hashtag tracking uses Hashtag Search (`instagram_basic`, `pages_read_engagement`; Instagram allows 30 different hashtags per 7 days) |
| **LinkedIn** | App with Community Management API (`w_organization_social`, `r_organization_social` for post statistics); admin token (expires after 60 days, and reminders are sent). API version comes from `LINKEDIN_API_VERSION` (YYYYMM). LinkedIn retires versions about 12 months after release, so bump it yearly. |
| **TikTok** | Developer app with Login Kit + Content Posting API (Direct Post), scopes `user.info.basic`, `video.publish`, `video.list`; client key, client secret and a refresh token (365 days; access tokens refresh automatically and rotated refresh tokens are saved). Media URLs must be on a domain verified in the TikTok app. Unaudited apps can post privately (`SELF_ONLY`) only. |
| **n8n** | Webhook URL + shared signing secret. The host must be in the automation allow-list. |

## Production URLs
- `APP_URL`: the public frontend URL, used in email links.
- `API_PUBLIC_URL`: the public HTTPS API base, used for webhook and unsubscribe URLs.
