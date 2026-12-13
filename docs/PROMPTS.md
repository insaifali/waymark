# Waymark build prompts (Claude in VS Code)

Paste the kickoff prompt once. After each phase: test what Claude lists, commit, then type **next phase**.
Claude reads the matching phase below. Every phase ends with the security self-check from CLAUDE.md.

## Kickoff (paste once)

```
You are helping me, a beginner, build Waymark — a multi-company Jira-style project tracker with
live boards, a WhatsApp-style project team chat, per-company email and a light/dark theme.
Before doing anything, read CLAUDE.md and all of SYSTEM.md, and look at the design references
in docs/design-reference-1-home.png and docs/design-reference-2-issue.png.

This folder is a starter monorepo. The config, Prisma schema, seed data, design tokens (light +
dark), the theme switch and the core logic with its tests already exist. Do not rewrite them
unless a phase asks you to.

We will build in the phases listed in docs/PROMPTS.md, ONE phase at a time. Do Phase 0 now.
At the end of every phase: explain what you did in plain English, tell me exactly what to test
(including what to check in Mailpit and in a second browser window), suggest a git commit
message, and then wait until I type "next phase".
```

---

## Phase 0 — Setup check

Check Node (≥ 22.12), that Docker is running, and that `.env.local` has MAIL_ENCRYPTION_KEY and BETTER_AUTH_SECRET filled (say which are empty; never print values). Run `npm install`, `npm run db:up`, `npm test`, `npm run typecheck`, `npm run lint`, `npm run audit`. Check for safe minor/patch updates with `npm run upgrade:check` and apply them only if tests still pass (no new majors). Start `npm run dev` and tell me what the setup page should show. Confirm `.gitignore` covers `.env.local`.

## Phase 1 — Database + tenant isolation

Create the first migration (`npm run db:migrate -- --name init`) and run the seed. Make tenant isolation impossible to forget:

- every query goes through `scoped()` with organizationId from the server session
- add an integration test helper that runs against the local database, and tests proving a user in company A gets 404 (not 403) for company B's project, issue and chat ids, for read, update and delete
- add `Project.nextIssueNumber` allocation in a transaction (`allocateIssueNumber`) with a concurrency test (20 parallel creates → 20 unique numbers)

## Phase 2 — Core logic walkthrough + validation

Walk me through every function in packages/core and every Zod schema in packages/shared in plain English, with the worked examples. Add any missing edge-case tests. Add Zod schemas for every form we'll build (sign-up, company, project, issue, comment, sprint, invite, mail settings, chat).

## Phase 3 — Accounts (Better Auth)

Wire Better Auth into apps/api with the Prisma adapter and the organization plugin. Run `npx @better-auth/cli generate`, compare with prisma/schema.prisma, and migrate. Email + password sign-up with email verification and password reset through the PLATFORM mailer (Mailpit in dev). Secure cookies (HttpOnly, Secure in production, SameSite=Lax), authLimiter on all auth routes, CSRF protection on cookie-based writes. Set `req.auth` (userId, active orgId, orgRole) in middleware and authenticate the Socket.io handshake from the same session. Pages: sign up, sign in, verify email, forgot/reset password — in the design style. Add a dev script that creates sign-in passwords for the seeded demo users through Better Auth (never hand-written hashes).

## Phase 4 — Companies

Onboarding step 2 "Create your company" (name, slug). Company switcher in the top bar, members list with roles, change role (`canChangeRole`), remove member. Audit log for role changes.

## Phase 5 — Company mail settings

Build Company settings > Mail, following SYSTEM.md section 8. Only owner/admin can see or change it.

- Sign-up step 3: after a new user creates their company, show "Set up company email" with the same form, a "Send test email" button, "Save and continue", and an equally visible "Skip for now" button that says "You can do this later in Settings > Mail". Skipping saves nothing and goes to the dashboard. Invited members never see this step.
- Until mail is verified, show admins a dismissible banner linking to Settings > Mail (returns after 7 days), and a "Mail: not set up" badge in Company settings.
- Form: provider (SMTP / Google OAuth2 / Microsoft 365 OAuth2), host, port, security (SSL/TLS or STARTTLS), username, password or OAuth, from name, from address, reply-to. Validate with `mailConfigInputSchema`.
- Encrypt secrets with `encryptSecret` before saving. The API must NEVER return the password or tokens: return `MailConfigView` with `hasSecret`. Changing other fields keeps the old secret.
- `assertSafeSmtpTarget` on save (allowLocal only in development). 10 s timeouts.
- "Send test email": verifies the transport, sends `testEmail` to the admin's own address, marks VERIFIED with a timestamp, or shows a friendly error (details only in server logs). mailTestLimiter + per-company limit.
- `needsReverify` → UNVERIFIED on relevant changes. Help box about SPF, DKIM and DMARC. AuditLog entry (never values).
  Tell me how to test with Mailpit (host localhost, port 1025, STARTTLS off for dev only) and with a real mailbox.

## Phase 6 — Mail engine

`enqueueCompanyMail(orgId, template, recipientUserId, data)` only enqueues (pg-boss) — the API never sends. Worker: load MailConfig (scoped) → `routeCompanyMail` → decrypt in memory → `assertSafeSmtpTarget` again → `buildCompanyTransport` → render template (HTML + text) → send → MailLog (status, attempts, provider message id, error code; no body, no secrets). Retries with `retryDelaySeconds` up to `MAX_MAIL_ATTEMPTS`; auth errors → config FAILING + in-app alert to admins. HOLD jobs are re-checked when the config becomes VERIFIED; DROP after 7 days. Per-company hourly limit. NotificationPreference UI + signed one-click unsubscribe link (not for invites). Platform mailer only for account emails.

## Phase 7 — Invites

Invite by email + role (`inviteSchema`), Better Auth `sendInvitationEmail` → enqueue on the COMPANY mailer. 48 h single-use token bound to the invited email. Resend, revoke, list pending. If company mail isn't verified, show a "Copy invite link" button. inviteLimiter + 50/day per company.

## Phase 8 — App shell + design

Replace the starter page with the real shell from SYSTEM.md section 9 (keep the theme switch and tokens). Add react-router routes, shadcn/ui components themed with our tokens, sidebar (Home, My work, Chats, Calendar, Projects tree), top bar, right rail, empty states, 404 page. Check 375/768/1280 px in light and dark.

## Phase 9 — Projects

Create project (name, key via `suggestProjectKey`), settings, members, archive. Creating a project ALSO creates its default workflow (`DEFAULT_STATUSES`, `allToAll`) and its PROJECT chat channel with the creator as a member — all in ONE transaction. Adding/removing project members updates ChatMember too.

## Phase 10 — Issues

Create/edit issues (`createIssueSchema`), issue detail as a side panel on the board and a full page on direct link — styled like design reference 2 (status pill button, avatars, date/priority icons, meta row, field pills, sub-tasks, attachments, comments on the right). Comments with @mentions, watchers, links, history from Activity. Attachments to a private bucket (or local folder in dev) with size/type limits and short-lived URLs. Description and comments render as plain text or sanitised markdown only.

## Phase 11 — Workflows

Status editor (add, rename, reorder, colour, WIP limit, category) and transition rules editor. Server enforces `canTransition` on every status change. Can't delete a status that still has issues (offer to move them).

## Phase 12 — Backlog + sprints

Backlog list with drag-to-rank (dnd-kit sortable, server computes `rankBetween`), create/start/complete sprint, carry unfinished issues to the backlog or next sprint, committedPoints saved at start.

## Phase 13 — Board

Board with @dnd-kit/core + @dnd-kit/sortable: columns = statuses, cards sorted by rank (IssueCard style from the references). On drop: optimistic move, `PATCH /api/issues/:id/move` with `moveIssueSchema` (neighbours + version, never a rank); server checks permission + `canTransition`, computes rank, saves, bumps version; on error roll back and show the reason. Keyboard dragging + screen-reader announcements, status dropdown alternative, WIP warning, press-delay on touch.

## Phase 14 — Live updates

Socket.io as SYSTEM.md section 7: session-authenticated handshake, membership check on every `room.join`, server emits after commit with versions, clients ignore older versions, refetch on reconnect, presence avatars on the board, per-connection rate limit. Test with two windows in the same company and one from the other company (must receive nothing).

## Phase 15 — Project chat

WhatsApp-style text chat per project (SYSTEM.md + playbook): bubbles, date separators, ticks via `tickState` (sent / delivered / read) and "Seen by", typing indicator (max once per 3 s), online dots, unread badge + "New messages" line, reply quote, @mentions (`tokenizeChatBody` → in-app notification), ALI-42 issue links, edit 15 min / delete-for-everyone 1 h, system messages, infinite scroll up (`chatHistoryQuerySchema`), search, offline queue with `clientMessageId` (no duplicates). Membership checked on join, history and every send. Plain text only, 4,000 chars, 10 messages / 10 s per user. Mobile: full-screen chat, input above the keyboard.

## Phase 16 — Notifications

In-app bell (Socket.io `notification.new`), mark read, preferences page. Email triggers via `recipientsFor` for assigned, mentioned, status changed, commented, due soon (daily job), sprint started/completed, and a daily digest that includes unread chat mentions.

## Phase 17 — Dashboard + reports

Home with real data (Up next, Recently updated, My work tabs, week rail, active sprint card). Reports: burndown (`burndown`), velocity (`velocity`), cumulative flow. Search + filters. CSV export (escape formulas: prefix cells starting with = + - @).

## Phase 18 — Security hardening + privacy

Run the full security audit prompt from my playbook. Per-user rate limits, socket limits, audit log review page, error monitoring hook. Privacy: export my data, delete account, delete company (typed confirmation, 7-day grace), chat retention setting + nightly job, privacy policy + terms pages, theme preference saved to profile. `npm audit` clean.

## Phase 19 — Screenshots + user README

Follow Stage 6 of the playbook: demo seed with a fictional company, Playwright `npm run screenshots` (light + dark + mobile) into docs/screenshots/, then the user-facing README (about, how to use with screenshots, tech stack, security & privacy, licence) and docs/DEVELOPMENT.md for developer setup.
