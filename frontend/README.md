# Frontend: how the code is organised

The rule: **every page owns a folder, and everything that page uses lives inside it.** Only code used by several sections goes in `src/components`.

```
src/
  app/
    (marketing)/               the public website (header + footer, no login needed)
      page.tsx                 home / landing page at "/"
      _components/             home-page sections: home-hero, problem-section, product-tour, reply-pipeline, use-cases…
        mocks/                 the product illustrations (chat, inbox, auto-reply log, Lead Finder, campaign)
      _lib/home-content.ts     the home page's text (features, steps, FAQ): edit words here, not in components
      about/  services/  contact/   each page: page.tsx + _components/ (its sections) + _lib/ (its text, schema)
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
        _lib/                  ← helpers, constants, hooks and types used only by this page (no components)
      automation/
        page.tsx               list of workflows
        _components/           parts shared by all automation screens (e.g. run-status-badge)
        _lib/                  their colours and labels (run-status.ts)
        [id]/                  the workflow builder page
          page.tsx
          _components/         builder-only parts (trigger-card, step-card, target-select, publish-modal, …)
          _lib/                builder-only helpers (group-issues, step-targets, use-step-options)
        runs/[id]/             the run viewer page
  components/                  shared by several sections only
    ui/                        design system, one file each: button, card, card-header, input, select, modal, confirm-dialog…
                               (import them all from '@/components/ui')
    layout/                    sidebar, top bar, auth guard, providers
    marketing/                 shared by the public pages (+ index.ts)
      layout/                  site-header, header-shell, header-actions, nav-link, mobile-nav, theme-toggle, site-logo, site-footer
      sections/                container, section, kicker, section-heading, page-hero, button-link, arrow-link, reveal,
                               cta-section, check-list, faq-list, faq-section
    shared/                    page header, search box, stat card, rule builder
    tables/                    data table and pagination
    analytics/charts/          daily-bars, breakdown-bars, funnel (+ index.ts)
    email/deliverability/      domain-checks, capacity-line, inbox-check, types (+ index.ts)
    ai/ social/ whatsapp/ automation/   feature parts used by 2+ sections
  config/navigation.ts         the sidebar menu (main items + "More tools")
  config/site.ts               the public website's name, menu, footer links and contact details
  lib/                         API client, permissions, formatting helpers
  hooks/  stores/  types/      shared hooks, Zustand stores, API types
```

Folders that start with `_` are **private**: Next.js never turns them into URLs.

## Where do I put new code?

| You are adding… | Put it in |
|---|---|
| A new public page | a new folder under `app/(marketing)/<name>/` with `page.tsx`, `_components/` and `_lib/<name>-content.ts`; add it to `SITE_NAV` in `config/site.ts` |
| A new screen | a new folder under `app/(dashboard)/<name>/` with `page.tsx`, and add it to `config/navigation.ts` |
| A part used only by one page | that page's `_components/<part-name>.tsx` |
| A part used by several pages of one section (e.g. campaigns list + campaign detail) | the section's `_components/` (e.g. `campaigns/_components/`) and import it with `../_components/...` |
| A part used by different sections | `src/components/<area>/` |
| A basic building block (button, input…) | `src/components/ui/` |

Naming: one component per file, file name in kebab-case matching the component (`ThreadHeader` → `thread-header.tsx`).

More rules:
- **A page file stays short.** It loads data, holds the page's state, and puts the parts together. A card, a pop-up or a toolbar becomes its own file in `_components/`.
- **No second component inside a file.** A small helper component also gets its own file (e.g. `step-heading.tsx`, `online-dot.tsx`).
- **No components in `_lib/`.** Constants, label maps, hooks, types and pure functions go there (`results-options.ts`, `use-visible-columns.ts`, `campaign-draft.ts`).
- **A family of related shared parts gets a folder with an `index.ts`**, so its imports stay short (`@/components/email/deliverability`).
- Table column lists live next to the table as `<name>-columns.tsx` and export a lowercase function or array (`historyColumns`, `leadColumns`).

## Public website

`/` (home), `/services`, `/about` and `/contact` are public pages. Signed-in users reach the app at `/dashboard`.

- **Text lives in `_lib/*-content.ts`**, so wording can be changed without touching layout code.
- **Contact details** on the Contact page come from `.env.local`; each one appears only when set:
  `NEXT_PUBLIC_CONTACT_EMAIL`, `NEXT_PUBLIC_CONTACT_PHONE`, `NEXT_PUBLIC_CONTACT_ADDRESS`. Hours are in `config/site.ts`.
- **The contact form** posts to `POST /api/v1/website/contact` (no login; 5 messages per 10 minutes per visitor; a hidden field stops simple bots). Messages appear in the admin console under **Website messages** (super admin only).
- **Look and feel.** The site has its own warm paper-and-ink palette, scoped to `.site` in `app/globals.css`. It reuses the app's colour variables, so `bg-app`, `text-default` and the rest follow it automatically. Headlines use Instrument Serif and text uses Geist, with Geist Mono for small labels (`app/(marketing)/fonts.ts`). Light, dark and system themes share the app's saved setting; the switch is in the header, the footer and the mobile menu.
- **Pictures are built in HTML.** The product illustrations are real markup (`_components/mocks/`), so they stay sharp, follow the theme and are hidden from screen readers. Their sample data is clearly illustrative.
- **Policies, Help Center and FAQ.** The text lives in each page's `_lib/*-content.ts`; `components/marketing/docs/` draws it. Footer, related links and `sitemap.xml` come from `config/policies.ts`: change `POLICIES_UPDATED` there when a policy changes. The policies describe what the code does, so update them when cookies, providers or retention periods change.
- **No made-up proof.** The pages contain no testimonials, customer logos or statistics. Add real ones only when you have permission to use them.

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
