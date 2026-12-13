# Waymark

Waymark helps teams plan work, track deadlines and discuss projects. Each company has its own workspace. Switch companies from the top bar and choose a project in the sidebar to open its board.

Maintained by [Saif (@insaifali)](https://github.com/insaifali)

## Start your day

Sign in with the address your team invited. On **Home**, check **Up next** for work assigned to you and **Recently updated** for changes across projects. Open **My work** to narrow the list. The examples below follow Sara at the fictional Lanka Trails team.

![Sara’s home page with her next two issues, sprint progress and weekly calendar](docs/screenshots/home-light.png)

## Take an issue from To do to Done

1. Open a project and choose **Add issue**. Give it a specific title, such as “Fix broken gallery on mobile”. Choose **Bug** for a defect, **Task** for a piece of work or **Story** for a user need. Use **Epic** to group related work and **Subtask** for a step under a parent issue.
2. Assign the issue, set a due date and describe how to tell when it’s done. In **Backlog**, group issues into a sprint if the team works in cycles.
3. Drag the card to **In progress** or use the status menu on the card. If a move is blocked, check the required fields and the destination’s issue limit. Owners and admins can review the rules in project settings.
4. Open the issue to attach evidence or type `@` and select a teammate in a comment. Use **Chat** for project-wide discussion and **History** to see who changed the issue.
5. Move the issue to **Done** after review. Use **Completed** or **Incomplete** above the board to check what remains.

![Dark board with five issues across To do, In progress, In review and Done](docs/screenshots/board-dark.png)

## Check deadlines on the go

Open **Calendar** and select **Today**. On desktop, hover over a deadline for details. On a phone, tap an entry in the date list to open it. Pink marks overdue work, orange means due today, blue means upcoming, green means completed and purple marks sprint deadlines.

<img src="docs/screenshots/calendar-mobile.png" width="320" alt="Mobile calendar showing completed, overdue, due today and upcoming issues">

## Make Waymark yours

Open **Notifications** to manage alerts for project messages and mentions. Use **Privacy & account** to change your password or theme. Open **Help** in the sidebar for detailed walkthroughs.

## Security and privacy

Company and project membership determine what you can access. Viewers cannot move issues. Owners can export company data and manage chat retention. Deleting your account removes access and anonymises your profile, but shared content can still contain details you typed. Keep secrets out of comments, chat and attachments.

### Report a vulnerability

Email [thesaifonline@gmail.com](mailto:thesaifonline@gmail.com) privately. Include the affected page or component, steps to reproduce the problem and its likely impact. Leave out passwords, tokens and personal data. Please avoid public GitHub issues for security reports.

## Technology

Waymark uses TypeScript, React, Vite and Tailwind CSS for the interface, Express and Socket.IO for the API and live updates, and PostgreSQL with Prisma for storage. A worker handles mail and scheduled jobs. Vitest runs the tests and Playwright generates this guide’s images.

## Licence

© 2026 [Saif (@insaifali)](https://github.com/insaifali). All rights reserved.

Reuse requires prior written permission. See the [licence](LICENSE) for details.
