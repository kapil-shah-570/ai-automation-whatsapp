# Frontend: how the code is organised

The rule: **every page owns a folder, and everything that page uses lives inside it.** Only code used by several sections goes in `src/components`.

```
src/
  app/
    (auth)/                    login, register, password reset… (no sidebar)
    (dashboard)/               every screen with the sidebar
      conversations/           ← the Inbox page = one folder
        page.tsx               ← only the page itself (short: wires the parts together)
        _components/           ← one file per component, used only by this page
          inbox-view.tsx         conversation list + filters
          thread.tsx             the open conversation
          channel-icon.tsx       WhatsApp / email icon
          media-image.tsx        image attachments
          status-icon.tsx        sent / delivered / read ticks
          ai-reply-assist.tsx    "Draft with AI" button
        _lib/                  ← helpers/types used only by this page (when needed)
      automation/
        page.tsx               list of workflows
        _components/           parts shared by all automation screens (e.g. run-status)
        [id]/                  the workflow builder page
          page.tsx
          _components/         builder-only parts (step-card, config-fields, …)
        runs/[id]/             the run viewer page
  components/                  shared by several sections only
    ui/                        design system: Button, Card, Input, Modal, Badge, Tabs…
    layout/                    sidebar, top bar, auth guard, providers
    shared/                    page header, search box, stat card, rule builder
    tables/                    data table
    analytics/ ai/ social/ whatsapp/ automation/   feature parts used by 2+ sections
  config/navigation.ts         the sidebar menu (main items + "More tools")
  lib/                         API client, permissions, formatting helpers
  hooks/  stores/  types/      shared hooks, Zustand stores, API types
```

Folders that start with `_` are **private**: Next.js never turns them into URLs.

## Where do I put new code?

| You are adding… | Put it in |
|---|---|
| A new screen | a new folder under `app/(dashboard)/<name>/` with `page.tsx`, and add it to `config/navigation.ts` |
| A part used only by one page | that page's `_components/<part-name>.tsx` |
| A part used by several pages of one section (e.g. campaigns list + campaign detail) | the section's `_components/` (e.g. `campaigns/_components/`) and import it with `../_components/...` |
| A part used by different sections | `src/components/<area>/` |
| A basic building block (button, input…) | `src/components/ui/` |

Naming: one component per file, file name in kebab-case matching the component (`ThreadHeader` → `thread-header.tsx`).

## Commands
```bash
npm run dev        # http://localhost:3000 (needs the backend on :4000)
npm run typecheck
npm run lint
npm test
npm run build
```

## Everyday pages (simple menu)
| Page | Folder | What it does |
|---|---|---|
| Home | `app/(dashboard)/dashboard` | Action tiles, getting-started checklist (`_components/setup-guide.tsx`), broken connections |
| Send | `app/(dashboard)/send/[channel]` | `whatsapp`, `email` or `both`; steps are separate files in `_components/`, helpers in `_lib/send-utils.ts` |
| Message history | `app/(dashboard)/history` | Every message with plain statuses (`lib/message-status.ts`) |
| Automations | `app/(dashboard)/automations` | AI reply switches + ready-made automations as on/off switches |
