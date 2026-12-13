# Security policy

## Reporting a vulnerability

Please **do not** open a public GitHub issue for security problems.

Email **security@[YOUR-DOMAIN]** with:

- what you found and where (page, API route or file)
- steps to reproduce
- the impact you think it has

You'll get a reply within 3 working days. Please give us reasonable time to fix the issue before telling anyone else. Only test against your own local copy or an account you own — never against other people's companies or data.

## What we protect

- Each company's data is isolated: every query is scoped to the signed-in user's company.
- Company mail passwords and OAuth tokens are encrypted at rest (AES-256-GCM) and never sent back to the browser.
- Company SMTP hosts are checked against private and internal network addresses (SSRF protection).
- Security headers, rate limits, server-side validation and audit logs are on by default.
