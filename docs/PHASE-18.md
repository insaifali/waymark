# Privacy and account operations

Open **Privacy & account** in the sidebar. Owners can download company data, change chat retention and schedule deletion. Owners and admins can review the latest 100 audit events. Account deletion removes access and replaces the profile with “Deleted user”. Shared work remains, including any personal details people typed into messages or issue descriptions.

## Deployment checks

- Apply the profile theme migration and regenerate Prisma before restarting the API and worker.
- Keep the worker running for the 02:00 Asia/Colombo cleanup. Company deletion becomes eligible seven days after confirmation. Cancel before the deadline. Shorter chat retention takes effect on the next cleanup.
- Mount the same private ~/.waymark/attachments directory for the API and worker. File removal happens after the database transaction commits. Investigate worker errors and reconcile leftover files. Manage backups separately.
- Rate limits and socket counts are per process. Review shared limits before adding API replicas.
- Subscribe to the Node diagnostics channel `waymark.api.error` to forward unexpected API failures. Events include method, status and time. No external monitoring service is configured here.
- Review /privacy and /terms against actual hosting, operator contact details, retention and backup practices before publication.

## Verification

Use a disposable company. Sign in as a member in a second browser and check that company administration and audit entries stay hidden. Change the profile theme and refresh another signed-in session. Check Mailpit for test mail. Never use a live company to test irreversible cleanup.

The local checks cover permission boundaries, confirmation, cancellation, retention, account removal and export throttling. The Phase 19 npm audit reported no known vulnerabilities. The separate security playbook review remains outstanding.
