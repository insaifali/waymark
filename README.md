# Waymark

Waymark helps teams plan work, track deadlines and discuss projects. Each company has its own workspace. Switch companies from the top bar and choose a project in the sidebar to open its board.

Maintained by [Saif (@insaifali)](https://github.com/insaifali)

[User guide](#start-your-day) · [Local development](#local-development) · [Security contact](#report-a-vulnerability)

## Start your day

Sign in with the address your team invited. On **Home**, check **Up next** for work assigned to you and **Recently updated** for changes across projects. Open **My work** to narrow the list. The examples below follow Sara at the fictional Lanka Trails team.

![Sara’s home page with her next two issues, sprint progress and weekly calendar](docs/screenshots/home-light.png)

## Take an issue from To do to Done

1. Open a project and choose **Add issue**. Give it a specific title, such as “Fix broken gallery on mobile”. Choose **Bug** for a defect, **Task** for a piece of work or **Story** for a user need. Use **Epic** to group related work and **Subtask** for a step under a parent issue.
2. Assign the issue, set a due date and describe how to tell when it’s done. In **Backlog**, group issues into a sprint if the team works in cycles.
3. Drag the card to **In progress** or use the status menu on the card. If a move is blocked, check the required fields and the destination’s issue limit. Owners and admins can review the rules in project settings.
4. Open the issue to attach evidence or type `@` and select a teammate in a comment. Use **Chat** for project-wide discussion and **History** to see who changed the issue.
5. If someone else takes over, choose **Hand off** beside your name, select a teammate and a status such as **In review**, and write a required comment about what to do next. Confirm to post it with the teammate’s @mention. Only the new assignee can mark it done or hand it on.
6. Move the issue to **Done** after review. Use **Completed** or **Incomplete** above the board to check what remains.

![Dark board with five issues across To do, In progress, In review and Done](docs/screenshots/board-dark.png)

## Check deadlines on the go

Open **Calendar** and select **Today**. On desktop, hover over a deadline for details. On a phone, tap an entry in the date list to open it. Pink marks overdue work, orange means due today, blue means upcoming, green means completed and purple marks sprint deadlines.

<img src="docs/screenshots/calendar-mobile.png" width="320" alt="Mobile calendar showing completed, overdue, due today and upcoming issues">

## Make Waymark yours

Open **Notifications** to manage alerts for project messages and mentions. Open **Settings** to change your password under **Account**, choose an appearance under **Theme**, or download your data under **Privacy**. Open **Help** in the sidebar for detailed walkthroughs.

## Security and privacy

Company and project membership determine what you can access. Viewers cannot move issues. Owners can export company data and manage chat retention. Deleting your account removes access and anonymises your profile, but shared content can still contain details you typed. Keep secrets out of comments, chat and attachments.

### Report a vulnerability

Email [thesaifonline@gmail.com](mailto:thesaifonline@gmail.com) privately. Include the affected page or component, steps to reproduce the problem and its likely impact. Leave out passwords, tokens and personal data. Please avoid public GitHub issues for security reports.

## Technology

Waymark uses TypeScript, React, Vite and Tailwind CSS for the interface, Express and Socket.IO for the API and live updates, and PostgreSQL with Prisma for storage. A worker handles mail and scheduled jobs. Vitest runs the tests and Playwright generates this guide’s images.

## Local development

### What's inside

| Folder              | What it is                                                                                    |
| ------------------- | --------------------------------------------------------------------------------------------- |
| `apps/web`          | The website (React + Vite + Tailwind). Starts at http://localhost:5173                        |
| `apps/api`          | The server (Express + Socket.io). Starts at http://localhost:4000                             |
| `apps/worker`       | Background jobs: sends emails, digests, clean-ups                                             |
| `packages/core`     | The business rules, with tests (ranking, workflows, permissions, sprints, mail routing, chat) |
| `packages/shared`   | Form/data rules (Zod) and live-event names shared by everything                               |
| `packages/db`       | Database connection (Prisma) and the company-isolation helper                                 |
| `prisma/`           | Database tables (`schema.prisma`) and demo data (`seed.ts`)                                   |
| `e2e/`              | Playwright script for capturing guide images                                                  |
| `docs/screenshots/` | Light, dark and mobile views used in this guide                                               |

### Prerequisites

Install [Node.js](https://nodejs.org/) 22.12 or newer and [Docker Desktop](https://www.docker.com/products/docker-desktop/) with Docker Compose. Check your versions with `node -v` and `docker compose version`. VS Code is optional.

### First run

Start Docker Desktop. Run the following commands from the repository root in a Bash or Zsh terminal.

```bash
cp -n .env.example .env.local  # keep existing local settings
npm run db:up        # starts PostgreSQL and Mailpit in Docker
```

On a fresh installation, fill the two empty secrets in `.env.local`. Run this twice and use a different result for each key.

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

- `MAIL_ENCRYPTION_KEY=` ← first result
- `BETTER_AUTH_SECRET=` ← second result

Check that the database URL points to your local development database.

```bash
npm ci                              # installs dependencies and generates Prisma Client
npm run db:deploy                   # applies existing migrations
```

**Only run the seed on a fresh, disposable database.** It deletes and recreates Lanka Trails and Ceylon Build, including their projects.

```bash
npm run db:seed
npm run db:demo-accounts            # adds missing local sign-ins without changing existing passwords
```

### Start Waymark

For subsequent sessions, start Docker and run `npm run db:up` if the containers are stopped. Skip the seed.

```bash
npm test
npm run dev                         # starts web + api + worker
```

Open [Waymark](http://localhost:5173). Sign in as `kamal@lankatrails.example` or `dilani@ceylonbuild.example`. The development script generates `WAYMARK_DEMO_PASSWORD` in the ignored `.env.local` file. Keep it local. To add missing passwords to an existing seeded database, run only `npm run db:demo-accounts`. The script skips existing accounts, including any password you changed.

The first company membership becomes active on sign-in. An account with no company can sign in but has no company access.

### Test email

Owners and admins can configure a company sender in [Settings → Mail](http://localhost:5173/settings/mail). Test messages go to the signed-in administrator’s verified address. Account verification and password recovery use a separate sender.

To try a new account, use [Create account](http://localhost:5173/sign-up) with a fictional address. Open [Mailpit](http://localhost:8025), follow the verification link and press **Verify email**. Use **Forgot password?** to test a reset. Open the original message again if you reload a link before submitting it. Waymark removes the token from the address bar. The worker sends all development mail to local Mailpit. Sign-in, registration, verification and password requests share a limit of 10 per IP every 15 minutes. Sign-out has a separate limit of 30 per IP per minute.

### Verify the setup

Use separate browser profiles for Kamal and Dilani. Each should see only their own company’s projects. To check live updates, use Kamal and Sara (`sara@lankatrails.example`) in the same project and move a card. Check that Sara cannot access company administration or audit logs. Test retention and deletion only in a disposable company.

Run these against a disposable test environment with PostgreSQL and Mailpit running. The optional Mailpit check sends test messages to the local catcher.

```sh
WAYMARK_MAILPIT_TEST=1 npm test -- --no-file-parallelism
npm run typecheck
npm run lint
npm run build
npm run audit
```

### Refresh the guide images

Install Google Chrome and run `npm run screenshots` from the repository root. The command builds the web app and uses Playwright Core with installed Chrome. It overwrites the three PNGs in [screenshots](docs/screenshots/). Review them alongside the README.

The browser uses a fresh profile for each view. The capture script serves local build files, intercepts API calls and simulates live connections. It shares fictional records from `prisma/demo.ts` with the seed and adds fixed December 2026 deadlines. No login, running server or database seed is needed. An unexpected API request fails the capture.

### Maintenance

- Use `npm run db:migrate -- --name what-changed` after a schema change. Use `npm run db:generate` to refresh Prisma Client.
- Check Docker and port 5432 if PostgreSQL is unavailable. Use `npm run db:down` to stop the local services.
- Keep local secrets and uploaded files out of version control. Review access controls, retention settings and backups before deployment.

## Licence

© 2026 [Saif (@insaifali)](https://github.com/insaifali). All rights reserved.

Reuse requires prior written permission. See the [licence](LICENSE) for details.
