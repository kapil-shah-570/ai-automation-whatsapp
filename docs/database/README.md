# Database

MongoDB through Mongoose 9. Each collection is scoped by `organizationId`, with compound indexes that lead with it.

| Area | Models |
|---|---|
| Tenancy & identity | Organization, User, Invitation, RefreshToken, AuditLog |
| CRM | Customer, CustomField, Segment, CustomerImport, Activity, Task, Suppression |
| Messaging | Conversation, Message, WhatsAppTemplate, EmailTemplate, Campaign |
| AI | KnowledgeDocument, KnowledgeChunk, AiInteraction, MarketingContent |
| Social | SocialPost |
| Automation | Workflow (draft + published versions, hook secret hidden), WorkflowRun (definition snapshot, step log, lock, idempotency key) |
| Governance | Approval, Notification |
| Integrations | Integration (secrets AES-256-GCM encrypted, `select: false`), IntegrationLog |
| Reports | ScheduledReport, ReportRun (CSV files kept 30 days) |

## Notes
- **Transactions**: they are used when MongoDB runs as a replica set. On a standalone server the code falls back to non-transactional writes with idempotent steps.
- **Consent**: per-channel consent (WhatsApp/email: opted_in / opted_out / unknown) is stored on each customer. Importing customers never sets opt-in, and messaging steps check it.
- **Vector search**: knowledge chunks store embeddings. Set `KB_VECTOR_INDEX` to use an Atlas Vector Search index; otherwise retrieval uses in-app cosine similarity.
- **Backups**: run `mongodump` on a schedule, or use Atlas continuous backup. Back up the `uploads` volume too, since it holds knowledge-base files and generated reports.
