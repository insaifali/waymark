# Developing Waymark

[User guide](../README.md)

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
cp -n .env.example .env.local  # keep existing local settings
npm run db:up        # starts PostgreSQL and Mailpit in Docker
```

On a fresh installation, fill the two empty secrets in `.env.local`. Run this twice and paste one result into each:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

- `MAIL_ENCRYPTION_KEY=` ← first result
- `BETTER_AUTH_SECRET=` ← second result

Check that the database URL points to a disposable local database. **The seed deletes and recreates Lanka Trails and Ceylon Build, including their projects.** Skip the seed on an existing installation.

```bash
npm ci                              # installs dependencies and generates Prisma Client
npm run db:deploy                   # applies existing migrations
npm run db:seed                     # first setup only, replaces both demo companies
npm run db:demo-accounts            # adds missing local sign-ins without changing existing passwords
npm test                            # all tests should pass
npm run dev                         # starts web + api + worker
```

Open [Waymark](http://localhost:5173). Sign in as `kamal@lankatrails.example` or `dilani@ceylonbuild.example`. The development script generates `WAYMARK_DEMO_PASSWORD` in the ignored `.env.local` file. Keep it local. To add missing passwords to an existing seeded database, run only `npm run db:demo-accounts`. The script skips existing accounts, including any password you changed.

The first company membership becomes active on sign-in. An account with no company can sign in but has no company access.

For company sender setup, see [Testing company email](COMPANY-MAIL.md).

To try a new account, use [Create account](http://localhost:5173/sign-up) with a fictional address. Open [Mailpit](http://localhost:8025), follow the verification link and press **Verify email**. Use **Forgot password?** to test a reset. Open the original message again if you reload a link before submitting it. Waymark removes the token from the address bar. The worker sends all development mail to local Mailpit. Sign-in, registration, verification and password requests share a limit of 10 per IP every 15 minutes. Sign-out has a separate limit of 30 per IP per minute.

## 3. Verify the setup

Use separate browser profiles for Kamal and Dilani. Each should see only their own company’s projects. To check live updates, use Kamal and Sara (`sara@lankatrails.example`) in the same project and move a card. For permission checks and data retention see [Privacy checks](PHASE-18.md).

Run these against a disposable test environment with PostgreSQL and Mailpit running. The optional Mailpit check sends test messages to the local catcher.

```sh
WAYMARK_MAILPIT_TEST=1 npm test -- --no-file-parallelism
npm run typecheck
npm run lint
npm run build
npm run audit
```

## 4. Refresh the guide images

Install Google Chrome and run `npm run screenshots` from the repository root. The command builds the web app and uses Playwright Core with installed Chrome. It overwrites the three PNGs in [screenshots](screenshots/). Review them alongside the README.

The browser uses a fresh profile for each view. The capture script serves local build files, intercepts API calls and simulates live connections. It shares fictional records from `prisma/demo.ts` with the seed and adds fixed December 2026 deadlines. No login, running server or database seed is needed. An unexpected API request fails the capture.

## Maintenance

- Use `npm run db:migrate -- --name what-changed` after a schema change. Use `npm run db:generate` to refresh Prisma Client.
- Check Docker and port 5432 if PostgreSQL is unavailable. Use `npm run db:down` to stop the local services.
- Keep local secrets and uploaded files out of version control. Review [operational checks](PHASE-18.md) before deployment.
