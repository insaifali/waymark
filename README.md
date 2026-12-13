# Waymark — starter project

Waymark is a multi-company project tracker: backlogs, sprints, live Kanban boards, a WhatsApp-style team chat per project, and email sent through each company's own mail settings. It has light and dark themes.

This README is the **beginner guide for building it**. (The final, user-facing README is written in Phase 19.)

## What's inside

| Folder            | What it is                                                                                    |
| ----------------- | --------------------------------------------------------------------------------------------- |
| `apps/web`        | The website (React + Vite + Tailwind). Starts at http://localhost:5173                        |
| `apps/api`        | The server (Express + Socket.io). Starts at http://localhost:4000                             |
| `apps/worker`     | Background jobs: sends emails, digests, clean-ups                                             |
| `packages/core`   | The business rules, with tests (ranking, workflows, permissions, sprints, mail routing, chat) |
| `packages/shared` | Form/data rules (Zod) and live-event names shared by everything                               |
| `packages/db`     | Database connection (Prisma) and the company-isolation helper                                 |
| `prisma/`         | Database tables (`schema.prisma`) and demo data (`seed.ts`)                                   |
| `docs/`           | Build prompts for Claude and the design references                                            |
| `SYSTEM.md`       | The full spec — Claude reads this before every phase                                          |
| `CLAUDE.md`       | Rules for Claude in this repo                                                                 |

## 1. Install the tools (once)

- **Node.js 22 LTS** — https://nodejs.org → check with `node -v` (must be 22.12 or newer)
- **Docker Desktop** — https://www.docker.com/products/docker-desktop → runs the database and the email catcher
- **VS Code** with the recommended extensions (VS Code offers them when you open the folder)

## 2. First run

Open the folder in VS Code (**File → Open Folder**), then open a terminal (**Ctrl + `**):

```bash
npm install          # installs everything (takes a few minutes the first time)
npm run db:up        # starts PostgreSQL and Mailpit in Docker
```

Fill the two empty secrets in `.env.local`. Run this twice and paste one result into each:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

- `MAIL_ENCRYPTION_KEY=` ← first result
- `BETTER_AUTH_SECRET=` ← second result

Then:

```bash
npm run db:migrate -- --name init   # creates the tables
npm run db:seed                     # first setup only, replaces both demo companies
npm run db:demo-accounts            # adds missing local sign-ins without changing existing passwords
npm test                            # all tests should pass
npm run dev                         # starts web + api + worker
```

Open [Waymark](http://localhost:5173). Sign in as `kamal@lankatrails.example` or `dilani@ceylonbuild.example`. The development script generates `WAYMARK_DEMO_PASSWORD` in the ignored `.env.local` file. Keep it local. To add missing passwords to an existing seeded database, run only `npm run db:demo-accounts`. The script skips existing accounts, including any password you changed.

After sign-in, **API**, **Database** and **Live connection** should show Running. The setup cards are sample data. The first company membership becomes active on sign-in. An account with no company can sign in but has no company access.

For company sender setup, see [Testing company email](docs/COMPANY-MAIL.md).

To try a new account, use [Create account](http://localhost:5173/sign-up) with a fictional address. Open [Mailpit](http://localhost:8025), follow the verification link and press **Verify email**. Use **Forgot password?** to test a reset. Open the original message again if you reload a link before submitting it. Waymark removes the token from the address bar. The worker sends all development mail to local Mailpit. Sign-in, registration, verification and password requests share a limit of 10 per IP every 15 minutes. Sign-out has a separate limit of 30 per IP per minute.

## 3. Put it on GitHub (private)

1. Check `.env.local` is ignored: `git init` then `git check-ignore -v .env.local` must print a rule.
2. In VS Code: **Source Control → Publish to GitHub → private**.
3. On GitHub: **Settings → Code security** → turn on Dependabot alerts, security updates, secret scanning and push protection.
4. Turn on two-factor authentication on GitHub.

## 4. Build with Claude in VS Code

Open Claude in VS Code and paste the **Kickoff** prompt from `docs/PROMPTS.md`. Then for each phase:

1. Claude finishes the phase and tells you what to test.
2. Test it in the browser, at phone size (DevTools → Ctrl/Cmd + Shift + M), in light and dark, and in a second window as another user.
3. Commit (check `.env.local` is **not** in the list) → Sync.
4. Type **next phase**.

## Commands

| Task                                        | Command                                                 |
| ------------------------------------------- | ------------------------------------------------------- |
| Start database + Mailpit                    | `npm run db:up`                                         |
| Stop them                                   | `npm run db:down`                                       |
| Run web + api + worker                      | `npm run dev`                                           |
| Run tests                                   | `npm test`                                              |
| Check types / lint / format                 | `npm run typecheck` · `npm run lint` · `npm run format` |
| Create a migration after editing the schema | `npm run db:migrate -- --name what-changed`             |
| Reset demo data                             | `npm run db:seed`                                       |
| Browse the database                         | `npm run db:studio`                                     |
| Check packages for vulnerabilities          | `npm run audit`                                         |
| Safe minor/patch updates                    | `npm run upgrade:latest`                                |
| Production build of the website             | `npm run build`                                         |

## Version notes

Versions were checked on npm in December 2026. Three packages deliberately stay one step back:

- **Prisma 7.10.1** — Prisma 8 is still a release candidate.
- **TypeScript 6.0.3** — TypeScript 7 is a full rewrite and the linter doesn't support it yet.
- **@dnd-kit/core 6 + @dnd-kit/sortable 10** — the newer `@dnd-kit/react` is still 0.x.

`package.json` overrides `effect` to a patched version (a Prisma CLI dependency had a high-severity advisory).

## Troubleshooting

- **Database shows "down"** → is Docker running? `npm run db:up`, then `npm run db:migrate`.
- **Port 5432 already in use** → another PostgreSQL is running; stop it or change the port in `docker-compose.yml` and `.env.local`.
- **`Invalid environment settings`** → a value in `.env.local` is missing or wrong; the message names it.
- **Prisma "client not generated"** → `npm run db:generate`.
