# CLAUDE.md — rules for Claude in the Waymark repo

## How we work

- Before anything else, read this file and ALL of `SYSTEM.md`. Look at `docs/design-reference-*.png` for the visual style.
- Build ONE phase at a time from `docs/PROMPTS.md`. Stop at the end of each phase and wait until I type "next phase".
- At the end of every phase: explain what you did in plain English, tell me exactly what to test (including Mailpit and a second browser window), suggest a commit message, then run the security self-check below.
- All business rules live in `packages/core` as pure functions with tests. Add or update tests BEFORE using new logic in the API or UI.
- Zod schemas shared by web and API live in `packages/shared`.
- Don't rewrite the starter's config, schema, core logic or design tokens unless the phase asks you to.
- Don't upgrade a library to a new major version (or a release candidate) without asking me. Current pins: Prisma 7 (8 is RC), TypeScript 6 (7 is a rewrite), `@dnd-kit/core` 6 + `@dnd-kit/sortable` (not `@dnd-kit/react` 0.x).
- Never run destructive commands (deleting data, `prisma migrate reset`, force push, `rm -rf` outside build folders) without asking me first.

## Security & ethics rules (non-negotiable)

- Follow OWASP Top 10:2025. Before finishing any phase, do a short security self-check.
- Access control: every server action/API checks the signed-in user AND ownership of the record.
  Never trust ids, roles or prices sent from the client. Deny by default.
- Injection: use the ORM / parameterised queries only. Never build SQL, shell commands or HTML from
  user input. No eval. No dangerouslySetInnerHTML with user content.
- Validate every input on the server with Zod (types, lengths, ranges, formats).
- Secrets only in .env.local / hosting env vars. Never print, log or commit them. Never expose a
  secret to client code (only VITE_ values reach the browser — never put secrets there).
- Errors: users see a generic message, details go to server logs. Never log passwords, tokens or
  full personal data.
- Rate-limit sign-in and write endpoints. Keep security headers on.
- Collect the minimum personal data. Support export and deletion of a user's data.
- Add new dependencies only if well-known and maintained; run npm audit after adding.
- Accessibility WCAG 2.2 AA. No dark patterns. Clear disclaimers where results are estimates.
- Never run destructive commands (data deletion, migrate reset, force push) without asking me.

## Project rules (multi-tenant tracker)

- Every database access goes through `scoped(orgId, where)` from `@waymark/db`. organizationId always comes from
  the server session (`req.auth.orgId`), never from the request body, query or socket payload.
- Another company's ids return 404. Write a test for every new endpoint proving company B
  can't read, change or delete company A's records.
- Socket.io: auth on handshake, membership check on every join, clients never emit to rooms,
  the server emits only after the database commit.
- Mail credentials: encrypt with `apps/api/src/lib/crypto.ts` before saving; never return, log or send
  them to the client; never put them in test fixtures.
- Company emails go through the queue and the company's own config only. Never fall back to
  the platform mailer. Never send mail directly from a request handler.
- SMTP host and port must pass `assertSafeSmtpTarget` on save and again at send time.
- Escape all user-supplied values in email templates and strip line breaks from headers.
- Ranks and workflow transitions are computed and checked on the server (`rankBetween`, `canTransition`).
- In development, mail goes to Mailpit only.
- Project chat: membership is checked on every join, history load and send; messages are
  plain text (no HTML, no markdown, no link previews); length and rate limits always on.

## Security self-check (paste at the end of every phase)

- [ ] Every new route uses requireAuth/requireOrg and `scoped()`; other companies' ids → 404
- [ ] Every input validated with Zod on the server
- [ ] No secrets or personal data in logs, responses or client code
- [ ] No raw SQL strings, no `dangerouslySetInnerHTML`, no `eval`
- [ ] Rate limits on new write endpoints; errors are generic to users
- [ ] Tests added for the abuse cases, not only the happy path

## Commands

`npm run dev` · `npm test` · `npm run typecheck` · `npm run lint` · `npm run db:migrate` · `npm run db:seed` · `npm run audit`
