# How Waymark checks a form and makes a decision

Imagine Nimal moves LTW-12 to In review. The browser sends the column, neighbouring cards and the issue version. Four different questions matter.

1. **Is the request understandable?** The shared `moveIssueSchema` checks the fields. The server must use the parsed result so an extra rank from the browser disappears.
2. **Whose card is this?** The server must use the signed-in company and check membership, access and version against the database.
3. **Is the move allowed?** The core functions check permissions, workflow and work in progress. For an assignee-only rule, Nimal can move his own card. Another ordinary member cannot.
4. **Where does the card go?** If the neighbours have ranks a and c, the server calculates b. Saving the move and broadcasting it come in later phases.

Phase 2 supplies the input checks and explains the rules. These functions don't sign anyone in, query PostgreSQL, send email or change a board by themselves.

## Core functions

Open the matching file in [packages/core/src](../packages/core/src). Each function gives the same result for the same inputs. In these examples, null means no value.

### Card order · rank.ts

| Function              | Worked example                                                                                                                                                  |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `isValidRank`         | Checks lowercase letters and digits. “ai” works. An empty key, “A” or “a0” fails because a rank cannot end in zero.                                             |
| `rankBetween`         | An empty column starts at “i”. Between “a” and “c” it gives “b”. Between “a” and “b” it adds a digit to give “ai”. Equal or reversed neighbours cause an error. |
| `initialRanks`        | Gives a starting order for a list. Three cards receive “i”, “r”, “w”. Zero cards receive an empty list.                                                         |
| `digit` (internal)    | Converts one base-36 character into its position. “a” is 10. A missing character counts as 0.                                                                   |
| `midpoint` (internal) | Finds the gap, keeping any common beginning. Between “aa” and “ac” it keeps “a” and picks “b”, giving “ab”.                                                     |

### Project and issue keys · issueKey.ts

| Function            | Worked example                                                                                            |
| ------------------- | --------------------------------------------------------------------------------------------------------- |
| `isValidProjectKey` | “A2” passes. “2A” fails. Use 2–10 uppercase letters or digits starting with a letter.                     |
| `suggestProjectKey` | Ali Tours Website gives ATW. If taken, try ATW2. A blank name falls back to PRJ.                          |
| `formatIssueKey`    | Project ALI and positive whole number 42 give ALI-42. Zero throws an error.                               |
| `parseIssueKey`     | “ ALI-42 ” returns project ALI and number 42. ALI-042 returns null. The parser accepts up to nine digits. |

### Who can act · permissions.ts

| Function        | Worked example                                                                                                                                                     |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `can`           | Tests the company role. An admin can manage mail. A member cannot. A missing role gets no access.                                                                  |
| `canInProject`  | A member can create an issue only with project membership. Owners and admins bypass this function’s membership check. Chat still requires separate channel access. |
| `canChangeRole` | An admin can promote a member to admin but cannot make someone an owner or change an owner. Owners pass this role check.                                           |

### Moving a card · workflow.ts

| Function         | Worked example                                                                                                                                                                                                                                                                                    |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `allToAll`       | Builds both directions for every pair of different statuses. Four default columns give 4 × 3 = 12 moves.                                                                                                                                                                                          |
| `canTransition`  | A viewer cannot even reorder cards. Other roles can reorder within a column. Between columns a rule must exist. It can require a role, assignee or estimate. Zero points counts as an estimate. Owners and admins can bypass the assignee-only restriction, while other requirements still apply. |
| `wouldExceedWip` | WIP means work in progress. Adding one card to three with a limit of three triggers a warning. A null limit means unlimited.                                                                                                                                                                      |

### Sprint reports · sprint.ts

Suppose a sprint has four issues worth 5, 3, 8 and unknown points. The 5 finishes on December 2, the 3 on December 4 and the unestimated issue on December 3. The 8 remains open.

| Function                 | Worked example                                                                                                                                       |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sumPoints`              | 5 + 3 + 8 + 0 = 16 planned points.                                                                                                                   |
| `completedPoints`        | 5 + 3 + 0 = 8 completed points.                                                                                                                      |
| `velocity`               | With 20, 24, 19 and 25 points from recent sprints, the last three average 68 ÷ 3 = 22.7 rounded. Empty history gives 0.                              |
| `burndown`               | For December 1–5, the ideal remaining totals are 16, 12, 8, 4, 0. On December 4 the actual series is 16, 11, 11, 8, null. Tomorrow is still unknown. |
| `daysLeft`               | December 12 through 14 gives 3 days including today. A finished sprint gives 0.                                                                      |
| `addDays` (internal)     | Adding one calendar day to 2028-02-28 gives leap day, 2028-02-29. Uses UTC.                                                                          |
| `daysBetween` (internal) | December 12 to 14 spans two midnight boundaries. This is why daysLeft adds one.                                                                      |

### Notifications · notifications.ts

| Function            | Worked example                                                                                                                                                                                                     |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `audienceFor`       | When Kamal assigns an issue to Nimal, only Nimal is included. Comments reach the assignee, reporter and watchers once each. The actor and people without access are removed. Invitations use their own email flow. |
| `defaultPreference` | A chat mention or status change starts with in-app alerts only. Assignments start with both email and in-app alerts.                                                                                               |
| `wants`             | If Nimal disables assignment email, the email check returns false. Invitations are mandatory.                                                                                                                      |
| `recipientsFor`     | Combines the audience and preferences. With the setting above, Nimal appears in the in-app list and the email list is empty.                                                                                       |

### Company email · mailRouting.ts

| Function            | Worked example                                                                                                                                                                                                                                                                          |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `routeCompanyMail`  | Verified settings give SEND. Missing, failing or unverified settings give HOLD through day seven, then DROP. The current function checks age only for unverified or missing settings. When building the worker, cover mail verified after expiry so expired invites cannot be released. |
| `classifySmtpError` | 535 means authentication failed. 550 is permanent. A temporary 450 response should be retried.                                                                                                                                                                                          |
| `retryDelaySeconds` | Retry delays grow from 30 to 120 to 480 seconds. The worker must enforce the five-attempt cap.                                                                                                                                                                                          |
| `overHourlyLimit`   | With a limit of 300, the next send is allowed at 299 and blocked at 300.                                                                                                                                                                                                                |
| `needsReverify`     | Changing the host, provider, port, security mode, username, sender address or secret requires another test. Changing just the display name does not.                                                                                                                                    |

### Project chat · chat.ts

| Function               | Worked example                                                                                                                                                               |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `normaliseChatBody`    | Removes stray control characters and outer spaces, preserving line breaks. “ Hi ” becomes “Hi”. Empty or over 4,000 fails.                                                   |
| `canEditMessage`       | The sender can edit an undeleted message at 14 minutes and exactly 15 minutes. At 16 minutes the answer is no.                                                               |
| `canDeleteForEveryone` | The sender can remove an undeleted message through exactly 60 minutes. One millisecond later is too late.                                                                    |
| `tickState`            | With three other members, two deliveries means sent. Three deliveries means delivered. Three readers means read. Alone in the chat gives sent.                               |
| `tokenizeChatBody`     | “@sam see ALI-42 https://example.test” separates a known mention, ordinary text, issue key and web link. Unknown handles and HTML stay text. The UI must render text safely. |
| `mentionedUserIds`     | If @Sam and @sam refer to the same member, that member’s ID appears once.                                                                                                    |

## Shared form checks

See [schemas.ts](../packages/shared/src/schemas.ts). A Zod schema describes the acceptable shape of an input. Use the same checks in the browser for quick feedback and again on the server for enforcement. Use the parsed data only. A valid ID still needs an ownership check.

```ts
import { createProjectSchema } from '@waymark/shared';

const result = createProjectSchema.safeParse({ name: 'Ali Tours', key: ' atw ' });
if (result.success) {
  // result.data.key is 'ATW'
}
```

### Accounts, companies and invitations

| Schema                 | Worked example                                                                                                                                                                                                   |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `signUpSchema`         | Sam, sam@example.test and a 12–128 character password with uppercase, lowercase and a special character pass. The name is trimmed and limited to 100. Password spaces are preserved. An extra role is discarded. |
| `signInSchema`         | An email and a nonempty password up to 128 characters pass the form check. Authentication must still verify them.                                                                                                |
| `forgotPasswordSchema` | sam@example.test passes. “sam” fails.                                                                                                                                                                            |
| `resetPasswordSchema`  | Requires a nonblank reset token up to 2,048 characters and a new password meeting the signup rules. The reset form also checks that both entries match. The auth service must verify expiry and single use.      |
| `createCompanySchema`  | “Lanka Trails” and “ Lanka-Trails ” give the slug “lanka-trails”. Use 2–63 letters or digits with optional single hyphens between groups. “a--b” fails.                                                          |
| `inviteSchema`         | An email with viewer, member or admin passes. An invitation offering owner fails.                                                                                                                                |

### Projects, issues and comments

| Schema                | Worked example                                                                                                                                                    |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `createProjectSchema` | “Ali Tours” and “ atw ” give ATW. Names take 2–80 characters and optional descriptions up to 2,000.                                                               |
| `issueTypeSchema`     | Accepts epic, story, task, bug or subtask. “urgent” fails.                                                                                                        |
| `prioritySchema`      | Accepts lowest, low, medium, high or highest. “critical” fails.                                                                                                   |
| `createIssueSchema`   | Project p and title “Fix login” default to task and medium priority. Optional estimates are whole numbers from 0 to 100. 2.5 and 2026-02-29 as a due date fail.   |
| `updateIssueSchema`   | Version 3 and a new title pass. Setting assigneeId to null clears the assignee. A version alone or a version with only a forged rank fails.                       |
| `moveIssueSchema`     | Version 3, destination s1, beforeId null and afterId i2 describe a move to the top. Two identical nonempty neighbours fail. Both can be null for an empty column. |
| `createCommentSchema` | Issue i and “ Thanks ” give “Thanks”. The server supplies the author.                                                                                             |
| `editCommentSchema`   | A replacement body of up to 10,000 characters passes. Only spaces fails. HTML remains plain text.                                                                 |

### Sprints

| Schema                 | Worked example                                                                                                                                       |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `createSprintSchema`   | Project p and name “Week 1” can be planned without dates. If scheduling, supply both dates. Goal text is optional up to 2,000 characters.            |
| `startSprintSchema`    | December 1–5 works, as does December 1–1. A reversed range fails. The server calculates committed points.                                            |
| `completeSprintSchema` | destinationSprintId null returns unfinished work to the backlog. An ID requests another sprint, which the server must check belongs to this project. |

### Company mail and chat

| Schema                   | Worked example                                                                                                                                                                                                                                                                                                                                                                    |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `mailProviderSchema`     | Accepts SMTP, GOOGLE_OAUTH2 or MICROSOFT_OAUTH2.                                                                                                                                                                                                                                                                                                                                  |
| `mailConfigInputSchema`  | A host such as smtp.example.test, port “587”, STARTTLS, username, sender name and sender email pass. Ports 25, 465, 587 and 2525 are allowed. Port 465 requires TLS. Empty reply-to becomes absent. An omitted or empty secret means keep the saved one. The server still needs its SMTP safety check. Development Mailpit port 1025 needs separate dev-only handling in Phase 5. |
| `chatSendSchema`         | A channel ID, “Hello” and a newly generated UUID pass. replyToId is optional. The same client ID can identify a retry.                                                                                                                                                                                                                                                            |
| `chatEditSchema`         | A replacement message up to 4,000 characters passes. A blank message fails. The server still checks the sender and time window.                                                                                                                                                                                                                                                   |
| `chatReceiptSchema`      | Supply channel c1 and message m1. The session identifies the reader.                                                                                                                                                                                                                                                                                                              |
| `chatHistoryQuerySchema` | No limit gives 50 messages. “100” becomes 100. 101 fails. A before ID requests older messages.                                                                                                                                                                                                                                                                                    |
| `chatSearchSchema`       | “ login ” becomes “login”. Empty searches and queries longer than 200 characters fail.                                                                                                                                                                                                                                                                                            |

### Reusable checks inside the schemas

- `id` accepts 1–64 letters, digits, underscores or hyphens. A space fails. `email` checks email syntax and a 254-character maximum.
- `headerSafe` trims names, checks the length and rejects embedded line breaks. A second line beginning with Bcc fails.
- `integerInput` accepts whole numbers and decimal digit strings. “587” works. An array containing 587 fails.
- `password` checks the new-password length. `version` accepts 1 through 2,147,483,647. Zero fails.
- `issueFields` shares the editable issue fields. A title can be 1–200 characters and a description up to 20,000. The server supplies the rank and issue number.
- `bodyText` checks length and requires visible content beyond whitespace and control characters. A newline alone fails.
- `dates` and `orderedDates` check real calendar dates and their order. February 29 works in 2028 and fails in 2026.

## Try the examples

From the project folder run `npm test -- packages/core packages/shared` for the rules and forms. Run `npm test` with PostgreSQL running for the full suite. The new examples live in [boundaries.test.ts](../packages/core/src/boundaries.test.ts), [forms.test.ts](../packages/shared/src/forms.test.ts) and [schemas.test.ts](../packages/shared/src/schemas.test.ts).
