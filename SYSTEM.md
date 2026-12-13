# Waymark — system spec

Waymark is a multi-company project tracker: companies sign up, invite their team, run projects with backlogs, sprints and live Kanban boards, talk in a per-project team chat, and send every email through their own mail settings.

This file is the source of truth for Claude in VS Code. Read it fully before every phase.

---

## 1. Features

| Area              | What it does                                                                                                                              |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Accounts          | Sign up, verify email, sign in, reset password, MFA option (Better Auth)                                                                  |
| Companies         | Create a company at sign-up, switch between companies, roles: owner, admin, member, viewer                                                |
| Onboarding        | Step 1 account → step 2 company → step 3 **company email setup with "Skip for now"** → dashboard                                          |
| Company mail      | Per-company SMTP / Google OAuth2 / Microsoft 365 OAuth2, encrypted, test-send, verified status                                            |
| Invites           | Invite by email + role, 48 h single-use link, resend, revoke, sent through the company's mail                                             |
| Projects          | Key (e.g. LTW), members, settings, default workflow, archive                                                                              |
| Issues            | Epic, story, task, bug, sub-task; assignee, reporter, priority, labels, points, due date, comments, attachments, watchers, links, history |
| Workflows         | Statuses + allowed transitions with rules (only assignee, needs assignee, needs estimate, role-limited)                                   |
| Backlog + sprints | Drag to rank, plan / start / complete sprints, carry-over                                                                                 |
| Board             | Kanban columns = statuses, dnd-kit drag and drop + keyboard moves, WIP limits                                                             |
| Live updates      | Socket.io: board, backlog, issue page, presence                                                                                           |
| Project chat      | Auto-created with each project. WhatsApp-style, text only: ticks, typing, unread, reply, @mentions, edit/delete, search                   |
| Notifications     | In-app bell + email (assigned, mentioned, status, comment, due soon, sprint, daily digest) with preferences + unsubscribe                 |
| Reports           | Burndown, velocity, cumulative flow; CSV export                                                                                           |
| Privacy           | Export my data, delete account, delete company (7-day grace), chat retention                                                              |
| Theme             | Light and dark theme switch (top bar), follows the system setting until the user chooses                                                  |

## 2. Accuracy and trust

- Ranking: `rankBetween()` (fractional keys, base-36) — the server computes every rank. Tested for 200 inserts in one spot.
- Workflows: `canTransition()` runs on the server for every status change. The UI only uses it to grey out columns.
- Issue numbers: `Project.nextIssueNumber` is incremented inside the same transaction that creates the issue (`UPDATE … RETURNING`), so two people creating issues at once never get the same key.
- Sprint maths: story points are whole numbers → exact integer sums. Burndown and velocity are pure functions with worked examples.
- Live updates: the database is the source of truth; every issue has a `version`. Older socket events are ignored; stale writes get 409.

## 3. Tech stack (versions verified on npm, December 2026)

| Layer         | Package                                                | Version                | Note                                                                     |
| ------------- | ------------------------------------------------------ | ---------------------- | ------------------------------------------------------------------------ |
| Runtime       | Node.js                                                | 22 LTS (≥ 22.12)       | pg-boss needs ≥ 22.12                                                    |
| Language      | TypeScript                                             | 6.0.3                  | 7.0 is the Go rewrite and typescript-eslint doesn't support it yet       |
| Frontend      | React / React DOM                                      | 19.3.1                 |                                                                          |
| Build         | Vite + @vitejs/plugin-react                            | 8.4.2 / 6.3.1          |                                                                          |
| Styling       | Tailwind CSS + @tailwindcss/vite                       | 4.3.5                  | tokens in `apps/web/src/styles.css`; add shadcn/ui components in Phase 8 |
| Server state  | @tanstack/react-query                                  | 5.108.7                |                                                                          |
| Routing       | react-router                                           | 8.5.4                  | added in Phase 8                                                         |
| Icons         | lucide-react                                           | 1.91.0                 |                                                                          |
| Drag and drop | @dnd-kit/core + @dnd-kit/sortable + @dnd-kit/utilities | 6.3.1 / 10.0.0 / 3.2.2 | `@dnd-kit/react` is 0.x (rewrite) — not used                             |
| API           | Express                                                | 5.3.0                  |                                                                          |
| Real-time     | socket.io + socket.io-client                           | 4.8.4                  |                                                                          |
| Database      | PostgreSQL                                             | 17 (Docker)            |                                                                          |
| ORM           | prisma + @prisma/client + @prisma/adapter-pg           | 7.10.1                 | Prisma 8 is a release candidate — stay on 7                              |
| Auth          | better-auth (organization plugin)                      | 1.7.30                 | wired in Phase 3                                                         |
| Validation    | zod                                                    | 4.6.7                  |                                                                          |
| Mail          | nodemailer                                             | 10.6.6                 |                                                                          |
| Queue         | pg-boss                                                | 12.41.0                | uses the same Postgres, no Redis                                         |
| Security      | helmet / cors / express-rate-limit                     | 9.0.0 / 2.8.6 / 8.7.6  |                                                                          |
| Logging       | pino + pino-http                                       | 10.4.0 / 11.0.0        | secrets redacted                                                         |
| Tests         | vitest + supertest (+ Playwright later)                | 5.1.2 / 7.3.2          |                                                                          |
| Dev mail      | Mailpit (Docker)                                       | latest                 | http://localhost:8025                                                    |

`package.json` has an `overrides` entry for `effect` (a Prisma CLI dependency) to clear a high-severity advisory.

## 4. Architecture

```
 Browser (React SPA, apps/web)
   │  HTTPS (REST, cookies)        WebSocket (Socket.io)
   ▼                               ▼
 apps/api  ── Express + Socket.io on one HTTP server ──┐
   │  Prisma (scoped by organizationId)                │ enqueue jobs
   ▼                                                   ▼
 PostgreSQL  ◄────────────── pg-boss queue ◄──── apps/worker
                                                   │ Nodemailer (company's own SMTP/OAuth)
                                                   ▼
                                     Each company's mail server  (Mailpit in dev)
```

```
waymark/
  apps/
    api/        Express API + Socket.io (src/app.ts, server.ts, lib/, middleware/, routes/, socket/)
    worker/     pg-boss worker: mail, digests, chat retention, rank rebalance
    web/        React + Vite + Tailwind (src/components, pages, theme, lib)
  packages/
    core/       PURE business logic + tests (rank, workflow, permissions, issueKey, sprint,
                notifications, mailRouting, chat)
    shared/     Zod schemas + socket event types used by web, api and worker
    db/         Prisma client (driver adapter) + scoped() tenant helper; generated client in src/generated
  prisma/       schema.prisma, seed.ts, migrations/ (created in Phase 1)
  docs/         PROMPTS.md, design references
```

## 5. Database

Full schema: `prisma/schema.prisma`. Key rules:

- Every tenant table has `organizationId` + an index. Queries go through `scoped(orgId, where)`.
- Auth tables (`user`, `session`, `account`, `verification`, `organization`, `member`, `invitation`) follow Better Auth. In Phase 3 run `npx @better-auth/cli generate` and reconcile differences before the auth migration.
- `Issue.rank` is a base-36 string; `Issue.version` bumps on every write.
- `MailConfig` is one per company; secrets are `secretEncrypted` + `secretIv` + `secretTag` + `keyVersion`.
- `MailLog` never stores email bodies or secrets.
- `ChatChannel` (one per project), `ChatMember` (read/delivered pointers), `ChatMessage` (plain text, `clientMessageId` unique per sender).
- `AuditLog` for security events.

Seed (`npm run db:seed`): two fictional companies — **Lanka Trails Ltd** (project LTW, 4 users with every role) and **Ceylon Build Co** (project CBS, 2 users) — each with a workflow, an active sprint, issues and a project chat. Mail settings are not seeded (onboarding adds them). Sign-in accounts are created in Phase 3.

## 6. Core logic (packages/core) — every function has worked-example tests

| File             | Functions                                                                                      | Worked example                                                     |
| ---------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| rank.ts          | `rankBetween`, `initialRanks`, `isValidRank`                                                   | between "a" and "c" → "b"; between "a" and "b" → "ai"              |
| workflow.ts      | `canTransition`, `DEFAULT_STATUSES`, `allToAll`, `wouldExceedWip`                              | only the assignee (or an admin) can move In progress → In review   |
| permissions.ts   | `can`, `canInProject`, `canChangeRole`                                                         | members can't manage mail; admins can't create owners              |
| issueKey.ts      | `formatIssueKey`, `parseIssueKey`, `suggestProjectKey`                                         | ALI + 42 → ALI-42; "Ali Tours Website" → ATW                       |
| sprint.ts        | `completedPoints`, `velocity`, `burndown`, `daysLeft`                                          | velocity of 20, 24, 19, 25 (last 3) = 22.7                         |
| notifications.ts | `audienceFor`, `recipientsFor`, `defaultPreference`                                            | Kamal assigns to Nimal → only Nimal; never the actor               |
| mailRouting.ts   | `routeCompanyMail`, `classifySmtpError`, `retryDelaySeconds`, `needsReverify`                  | company skipped mail setup → invite HOLD (never sent via platform) |
| chat.ts          | `normaliseChatBody`, `canEditMessage`, `canDeleteForEveryone`, `tickState`, `tokenizeChatBody` | edit allowed at 14 min, not 16; `<script>` stays text              |

Security helpers with tests in `apps/api/src/lib`: `crypto.ts` (AES-256-GCM), `smtpGuard.ts` (SSRF guard).

## 7. Real-time design (Socket.io)

- Rooms: `org:<id>`, `user:<id>`, `board:<projectId>`, `issue:<id>`, `chat:<channelId>` (`packages/shared/src/socketEvents.ts`).
- Handshake reads the session cookie (Phase 3). Every `room.join` checks membership. Clients never emit to rooms.
- Server emits only after the database commit: `issue.created|updated|moved|deleted`, `comment.added`, `sprint.started|completed`, `presence.update`, `notification.new`, `chat.*`.
- Payloads: ids, changed fields, `version` — nothing the viewer couldn't fetch.
- Reconnect → refetch with TanStack Query (no event replay).
- Two people move the same card: the first write wins; the second gets 409 (stale `version`), its card snaps back and the board refetches.
- Board move: `PATCH /api/issues/:id/move { toStatusId, beforeId, afterId, version }` → server checks company, permission, `canTransition`, computes rank from neighbours' current ranks, saves, bumps version, writes Activity, queues notifications, emits `issue.moved`.
- dnd-kit: `DndContext` per board, `SortableContext` per column, `DragOverlay`, keyboard sensor + screen-reader announcements, pointer sensor with a press delay on touch.

## 8. Mail system

**Two mailers.** Platform mailer (`.env.local` `PLATFORM_SMTP_*`) sends only account emails (verify, reset). Company mailer sends everything about a company's work through that company's `MailConfig`. **No fallback** between them.

**Onboarding step 3 "Set up company email"** — the mail form, _Send test email_, _Save and continue_, and an equally visible **Skip for now — you can do this later in Settings > Mail**. Skipping saves nothing (`Organization.onboardingMailSkipped = true`). Until mail is verified, owners/admins see a dismissible banner (returns after 7 days). Invited members never see this step.

**Flow:** event → `recipientsFor()` → API enqueues `mail.company` job → worker loads `MailConfig` (scoped) → `routeCompanyMail()`:
SEND (decrypt in memory → SSRF guard → Nodemailer → MailLog SENT) · HOLD (no config / unverified / failing; banner for admins; held up to 7 days) · DROP (older than 7 days). Temporary errors retry with backoff (5 attempts); auth errors set the config to FAILING and alert admins in-app.

**Settings > Mail:** owner/admin only. API never returns the secret (`hasSecret: true` only). Changing host, port, security, username, from-address or secret → UNVERIFIED (`needsReverify`). Test-send limited to 5/hour. Help box on SPF, DKIM, DMARC. Microsoft 365 is retiring Basic auth for SMTP AUTH — offer OAuth2 for Microsoft 365 and Google.

**Templates** (`apps/worker/src/templates`): invite, issue-assigned, mentioned, status-changed, comment-added, due-soon, sprint-started, daily-digest, test-email. HTML + text, every value escaped, subjects stripped of line breaks, company branding, "why you got this" footer, unsubscribe on non-essential mail, no tracking pixels.

## 9. Design system (from docs/design-reference-1-home.png and -2-issue.png)

Copy the **style**, not the content or branding of the references.

### Tokens (single source: `apps/web/src/styles.css`)

| Token        | Light                                                                         | Dark            | Used for                                             |
| ------------ | ----------------------------------------------------------------------------- | --------------- | ---------------------------------------------------- |
| canvas       | #ECEEF6                                                                       | #0B0D12         | page behind the app frame                            |
| bg           | #F5F6FB                                                                       | #11141B         | app background                                       |
| surface      | #FFFFFF                                                                       | #181C25         | cards, sidebar, top bar, modals                      |
| surface-2    | #F3F4F9                                                                       | #212633         | inputs, hover, chips, board columns                  |
| border       | #E6E8F0                                                                       | #2B3140         | dividers                                             |
| fg           | #1E1F25                                                                       | #E9EBF2         | main text                                            |
| muted        | #6B6F80                                                                       | #A3A9BC         | secondary text                                       |
| subtle       | #8A8EA0                                                                       | #7D8396         | placeholders/hints only                              |
| primary      | #4D5DFA                                                                       | #6F7CFF         | primary buttons, active tab, links                   |
| primary-soft | #ECEEFE                                                                       | #252A4D         | count badges, icon circles                           |
| ink          | #1E1F25                                                                       | #E9EBF2         | active nav pill, "Calendar" button (inverts in dark) |
| accents      | pink #E2457A · green #6DBB3C · blue #3E7BFA · orange #F59E3B · purple #8B5CF6 | lighter in dark | card left bars, labels, avatars                      |
| promo card   | #6247E5 (both themes)                                                         |                 | sprint card in the right rail                        |

Font **Manrope Variable** (self-hosted via @fontsource, no CDN). Base 14 px; headings 20–28 px bold. Radius: cards 14 px, buttons/inputs 12 px, pills full, app frame 28 px. Shadow: soft two-layer (`--wm-shadow`). Spacing on a 4 px grid; cards 16 px padding; sections 32 px apart.

### Components → screens

| Reference element                                                                                                                                   | Waymark use                                                                                                             |
| --------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Rounded app frame, white top bar with logo, search, icons, user, dark "Calendar" button                                                             | App shell (all pages); theme switch sits left of settings                                                               |
| Left sidebar: dark pill for active item, sections with + buttons, tree of spaces, blue "New Space" button                                           | Home, My work, Chats (unread badge), Calendar; Projects tree (Board, Backlog, Chat per project); "New project" button   |
| Progress card ("Write an article…" 31%) + avatar stack + "Add member"                                                                               | Project header: sprint goal progress, members, Add member                                                               |
| LineUp / Trending cards with coloured left bar, title, 2-line summary, avatars, watcher/comment/attachment counts                                   | Board cards and "Up next" on Home (bar colour = issue type or label)                                                    |
| Dashed "Add Task" tile                                                                                                                              | "Add issue" at the end of a column / lineup                                                                             |
| My Work pill tabs with count badges (To do 15, Comments 2…)                                                                                         | My work tabs: To do, In review, Done, Watching                                                                          |
| My Work rows: breadcrumb path, title, subtask count, avatars, date, "…" menu                                                                        | Issue list rows (backlog, my work, search results)                                                                      |
| Right rail: month, week strip, staggered timeline bars with % rings and avatars                                                                     | Calendar rail: due dates and sprint timeline this week                                                                  |
| Purple promo card with icon + white button                                                                                                          | Active sprint card ("Sprint 4 · 3 days left", Open sprint board)                                                        |
| Issue modal (ref 2): status pill button, avatars, icon buttons (date, timer, flag), Add member, meta row (Created, Created by, Watchers, Last seen) | Issue detail (side panel on board, full page on direct link): status button, assignee/watchers, due date, priority flag |
| Modal left column: title, About, requirements, "See more", coloured field pills, To do/subtasks, Attachments thumbnails                             | Description, custom fields as pills (type, labels, priority), sub-tasks checklist, attachments                          |
| Modal right column: comment thread with avatar, name, time, "Add reaction", "Reply to message"                                                      | Comments + activity tabs (reactions are text-only emoji in a later phase)                                               |

### Layout

- Desktop ≥ 1280: sidebar 256 px · content · right rail 320 px.
- Tablet 768–1279: sidebar becomes a slide-in menu; rail hidden (its content moves into the page).
- Mobile < 768: no frame margins; single column; board shows one column at a time with swipe; chat full screen with the input above the keyboard; touch targets ≥ 44 px.

### Theme switch

Top-bar switch (`role="switch"`, `aria-checked`). Preference `light | dark | system` stored in localStorage key `waymark-theme` (Phase 18 can also save it to the user profile). `public/theme-init.js` sets `data-theme` before first paint so there's no flash. Every colour must come from a token so both themes stay correct.

### Things to avoid (so it doesn't look AI-generated)

- No purple-to-blue gradients, glassmorphism, glow, or emoji as icons.
- No generic hero text ("Supercharge your workflow"), no lorem ipsum in shipped screens.
- Don't centre everything; follow the reference's left-aligned, dense, card-based layout.
- One accent per card (the left bar); don't colour every element.
- Consistent icon set (lucide, 1.75 stroke) and sizes (16/18/20 px).
- Real empty states with one clear action, not illustrations of robots.
- No copied Jira/Atlassian or reference branding, logos or text.

## 10. Security, privacy & ethics

### Threat model

| Data                   | Class                | Threat                                                | Defence                                                                 |
| ---------------------- | -------------------- | ----------------------------------------------------- | ----------------------------------------------------------------------- |
| Company mail secrets   | Secret               | DB leak, API leak, logs                               | AES-256-GCM, never returned, redacted logs, key only in env             |
| Issues, comments, chat | Company-confidential | Other company reading it (IDOR), socket eavesdropping | `scoped()`, 404 for other companies, room membership checks             |
| Users' names, emails   | Personal             | Enumeration, spam via invites                         | Rate limits, generic errors, invites only through verified company mail |
| Server network         | Internal             | SSRF via SMTP host                                    | `assertSafeSmtpTarget` on save and send                                 |
| Email recipients       | Personal             | Phishing/HTML injection via company names or titles   | Escaping, header-safe subjects, links only to the app                   |

### OWASP Top 10:2025

| #   | Risk                               | In Waymark                                                                                                                                                                              |
| --- | ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A01 | Broken access control (incl. SSRF) | requireAuth/requireOrg, `can()`, `scoped()`, 404 for foreign ids, socket membership, SMTP SSRF guard                                                                                    |
| A02 | Misconfiguration                   | helmet headers (CSP, HSTS, frame-ancestors, nosniff, Referrer-Policy, Permissions-Policy), CORS to WEB_ORIGIN only, production CSP on the SPA, `ALLOW_LOCAL_SMTP` refused in production |
| A03 | Supply chain                       | lockfile, pinned versions, Dependabot, `npm audit` in CI, overrides for advisories                                                                                                      |
| A04 | Cryptographic failures             | TLS to DB and SMTP (TLS 1.2+), AES-256-GCM secrets, passwords only in Better Auth                                                                                                       |
| A05 | Injection                          | Prisma only (lint bans `$queryRawUnsafe`), React escaping (lint bans `dangerouslySetInnerHTML`), Zod everywhere, template escaping                                                      |
| A06 | Insecure design                    | rules in `packages/core`, server recomputes ranks, hourly mail limits, abuse-case tests                                                                                                 |
| A07 | Authentication                     | Better Auth sessions (HttpOnly, Secure, SameSite=Lax), rate-limited sign-in, MFA, single-use invite tokens                                                                              |
| A08 | Integrity                          | CSRF protection on cookie writes, `version` checks, CI before deploy                                                                                                                    |
| A09 | Logging & alerting                 | AuditLog, pino redaction, queue-backlog alert in production                                                                                                                             |
| A10 | Exceptional conditions             | fail closed, generic errors, retries/holds for mail, refetch on reconnect                                                                                                               |

### Privacy (Sri Lanka PDPA No. 9 of 2022 as amended; GDPR if EU users)

- Collect the minimum: name, email, optional avatar. No tracking pixels or third-party analytics.
- Export my data (profile, activity, my messages); company export for owners.
- Delete account → personal data removed; their issues/messages show "Deleted user".
- Delete company → owner only, typed confirmation, 7-day grace, then hard delete incl. MailConfig.
- Chat retention per company: forever / 1 year / 90 days.
- Privacy policy + terms pages list processors (DB host, hosting, file storage) and say that each company's own mail provider sends its emails.
- Breach plan: rotate keys (incl. MAIL_ENCRYPTION_KEY with re-encryption), notify affected companies and the Data Protection Authority as the law requires.

### Accessibility (WCAG 2.2 AA)

Contrast ≥ 4.5:1 in both themes, visible focus ring, keyboard drag and drop + a status dropdown alternative, labels on every input, `prefers-reduced-motion` respected, 44 px touch targets.

## 11. Testing checklist

- Unit: `npm test` (core, shared, api helpers, worker templates).
- API: supertest per route, including **company B can't read/update/delete company A's records**.
- Real-time: two users same company see moves/messages within 2 s; other company gets nothing.
- Mail: Mailpit receives exactly the expected emails from the company's from-address; skipped config → held + banner.
- Security: SSRF hosts rejected, secrets never in JSON, XSS strings render as text, signed-out → 401.
- Responsive: 375, 768, 1280 px; light and dark.

## 12. Git workflow and hosting

- `main` protected (CI required, no force push). Commit after every phase.
- Hosting: web → Vercel/Netlify/cPanel static; api + worker → Render/Railway/Fly.io/VPS (WebSockets, always on); Postgres → Neon/Supabase with `sslmode=require`.
- Production: new `MAIL_ENCRYPTION_KEY` and `BETTER_AUTH_SECRET`, `ALLOW_LOCAL_SMTP=false`, web and API on the same parent domain for cookies.

## 13. Glossary

- **Company / organization** — a tenant; all data belongs to exactly one.
- **Rank** — a sortable string that orders cards.
- **Workflow / transition** — allowed status changes for a project.
- **Mailpit** — local inbox that catches every development email.
- **SSRF** — tricking our server into connecting to internal addresses.
- **IDOR** — reading someone else's record by changing an id.
