# Automation engine

Workflows are **typed data**, not code. There is no arbitrary JavaScript, and no user-defined expression is ever evaluated.

## Definition
- **Trigger** (13 types): customer created, customer updated, customers imported, tag added, WhatsApp message received, email event (delivered/opened/clicked/bounced…), campaign scheduled, campaign completed, form submitted, incoming webhook, schedule (cron + time zone), custom event, manual.
- **Conditions**: a safe rule list (field, operator, value) joined with all/any. Fields come from a fixed context whitelist.
- **Steps** (18 types):
  - messaging: send WhatsApp template, send WhatsApp text, send email
  - CRM: add tag, remove tag, update field, assign owner (specific or round-robin), create task
  - flow: wait, branch, request approval, run another workflow
  - AI: classify, generate AI response (draft or send only if confident)
  - content: generate marketing content, publish social post
  - other: notify team, call webhook (target n8n connection or allow-listed URL)
- Steps form a graph through `next`, `onTrue`/`onFalse` and `onRejected`. Publishing validates it: no unknown references, no cycles, no unreachable steps, and no customer steps when the trigger has no customer.

## Safety rules
- Workflows triggered by **imported customers cannot contain messaging steps**. Imported contacts are never auto-messaged.
- Messaging steps respect per-channel consent, suppressions and the WhatsApp 24-hour window. They use idempotency keys (`wf-{runId}-{stepId}`), so a retry never sends twice.
- Loop protection: events caused by a workflow carry `_wf {depth, chain}`. The depth limit is 3, and a workflow never re-triggers itself.
- Re-entry control: re-entry can be allowed or blocked per customer, with an optional cooldown. Manual runs bypass these rules.
- Outbound webhooks and n8n calls:
  - pass the SSRF guard and reject private IPs unless `AUTOMATION_ALLOW_PRIVATE_WEBHOOKS=true`
  - are HMAC-signed
  - time out after 15 s and do not follow redirects
- The allowed hosts are set in **Settings → Automation**.

## Execution
- Draft and published versions are kept separately. Each run snapshots the published definition it started with.
- The trigger job is idempotent: one run per (workflow, event).
- Steps run in a `workflows` queue job with a run lock:
  - Transient errors retry with backoff.
  - When retries are exhausted, the run fails and the job stays dead-lettered.
  - Permanent errors fail the run and send a notification.
  - A failed run emits `workflow.failed`, which template E listens for.
- Waits and approvals park the run (`waiting`, `awaiting_approval`) and resume through delayed jobs or the approval decision.
- Runs can be cancelled and retried from the UI (`/automation/runs/:id`). Archiving a workflow cancels its active runs.

## Templates
A. Excel import → AI campaign suggestion (approval-gated)
B. WhatsApp support triage
C. Customer follow-up
D. Weekly social content
E. Failed-automation alert

All templates are created as drafts, so you review them before publishing.
