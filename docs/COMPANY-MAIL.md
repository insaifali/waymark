# Testing company email

Company mail is separate from account verification and password recovery. Each company has one sender configuration. Only owners and admins can manage it. The worker sends tests to the signed-in admin’s verified account email.

## Local Mailpit test

1. Start Docker Desktop, run `npm run db:up` and `npm run dev`. The API and worker need the same database and mail encryption key. Local testing needs `NODE_ENV=development` and `ALLOW_LOCAL_SMTP=true`.
2. Sign in as an owner. Create a company to see step 3, or open [Settings > Mail](http://localhost:5173/settings/mail).
3. Choose SMTP, host `localhost`, port `1025`. Waymark turns off encryption for this local Mailpit target only. No password is needed. Use a fictional sender like `projects@example.test`.
4. Select **Send test email**. Wait for confirmation and check [Mailpit](http://localhost:8025) for one new **Waymark test email for** your company. Check both the sender and recipient.
5. Save the same settings within 15 minutes. The page should show a verification timestamp. A test of a draft does not replace the saved sender. Saving a changed transport requires a new successful test. A display name change alone preserves verification.
6. In a private window sign in as a viewer. The mail settings and banner should be absent. Another company’s owner should see that company's own settings.
7. To check skipping, use a new company. **Skip for now** leaves its mail settings empty. Dismissing the dashboard reminder hides it for seven days for that user and company.

There are five tests per hour per company and per IP. A failed connection counts. Development never delivers to external mailboxes.

## Real mailbox test

Use a separate HTTPS deployment with a dedicated test company, a verified admin email you control and a sender you are authorized to use. Keep the local development installation on Mailpit. Configure the deployed API and worker with `NODE_ENV=production`, `ALLOW_LOCAL_SMTP=false`, matching encryption settings and the deployed web and API origins. Use a separate database and environment secrets. Keep the account mailer configured separately.

- **SMTP** — Enter your provider’s public host, username and password. Use port 465 with SSL/TLS or 587 with STARTTLS as instructed by the provider. Leave a saved password blank to keep it. Changing the server, port or security mode requires entering it again to avoid sending a saved password to another destination.
- **Google or Microsoft 365** — Register the deployment as a web application with the chosen provider. Set the callback to the API origin followed by `/api/mail/oauth/callback`. Configure the corresponding `GOOGLE_MAIL_CLIENT_ID` and `GOOGLE_MAIL_CLIENT_SECRET` or `MICROSOFT_MAIL_CLIENT_ID` and `MICROSOFT_MAIL_CLIENT_SECRET` on both the API and worker. Restart both. Select the provider, enter the mailbox and sender, click **Connect mailbox**, then approve access with the matching account. Connecting saves an encrypted credential. For Microsoft 365, confirm SMTP AUTH is enabled for the test mailbox.

Use **Send test email** and check the admin inbox and spam folder. Check the From and Reply-To headers, then save and reload. A successful test confirms that the SMTP server accepted the message. It cannot guarantee inbox placement.

Provider references include [Google's SMTP OAuth scopes](https://developers.google.com/workspace/gmail/imap/xoauth2-protocol), [Google's web server flow](https://developers.google.com/identity/protocols/oauth2/web-server) and [Microsoft's SMTP OAuth permissions](https://learn.microsoft.com/en-us/exchange/client-developer/legacy-protocols/how-to-authenticate-an-imap-pop-smtp-application-by-using-oauth).

## Phase 6 delivery checks

Start the local database and Mailpit with `npm run db:up`, then run `npm run dev`.
In a second terminal on macOS, run the following command.

```sh
WAYMARK_MAILPIT_TEST=1 npm test -- apps/api/src/test/mailpit.test.ts
```

The test creates a temporary company and recipient, queues one assignment and checks the signed unsubscribe link. In [Mailpit](http://localhost:8025), look for the newest **TST-1** message from **team@example.test**. The test removes its temporary account when it finishes, so the link in that sample no longer works.

Click the bell in Waymark to manage your own settings. Changes apply across companies for that account. Each unsubscribe link lasts 30 days and disables email for one activity. Invitations and account security messages have no unsubscribe link.

### Connecting future events

Create the queue function with `companyQueue(boss, env)` at server startup. After checking permissions and committing the change, call `enqueueCompanyMail(orgId, template, recipientUserId, data)` for the recipients selected by the core notification rules. Use the notification event name for the template and supply an app link. Project events require a project ID, and chat mentions also require a channel ID. For invitations use a null recipient and a scoped invitation ID. The worker looks up the address at delivery time.

The worker rechecks held jobs every minute. Mail older than seven days expires. Temporary failures wait 30 seconds, 2 minutes, 8 minutes and 32 minutes before the fifth and final attempt. A mailbox sign-in failure pauses company delivery until an administrator verifies the mailbox again. The delivery log stores status and identifiers without message bodies.
