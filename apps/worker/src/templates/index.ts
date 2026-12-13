import { escapeHtml, headerSafe } from './escape';

export interface RenderedMail {
  subject: string;
  html: string;
  text: string;
}

interface Base {
  companyName: string;
  link: string;
  preferencesLink?: string;
}

/** Shared layout: company branding, a single button, and a "why you got this" footer. */
function layout(
  b: Base,
  heading: string,
  bodyHtml: string,
  bodyText: string,
  why: string,
  unsubscribable: boolean,
): Omit<RenderedMail, 'subject'> {
  const company = escapeHtml(b.companyName);
  const footerLink =
    unsubscribable && b.preferencesLink
      ? ` · <a href="${escapeHtml(b.preferencesLink)}">Unsubscribe from these emails</a>`
      : '';
  const html = `<!doctype html><html><body style="margin:0;background:#f4f5fa;font-family:Arial,sans-serif;color:#1e1f25">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:16px;padding:32px">
<tr><td style="font-size:13px;color:#6b6f80">${company}</td></tr>
<tr><td style="font-size:20px;font-weight:bold;padding:8px 0 16px">${escapeHtml(heading)}</td></tr>
<tr><td style="font-size:15px;line-height:1.6">${bodyHtml}</td></tr>
<tr><td style="padding:24px 0"><a href="${escapeHtml(b.link)}" style="background:#4d5dfa;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:10px;font-weight:bold;display:inline-block">Open in Waymark</a></td></tr>
<tr><td style="font-size:12px;color:#8a8ea0">${escapeHtml(why)}${footerLink}</td></tr>
</table></td></tr></table></body></html>`;
  const text = `${b.companyName}\n\n${heading}\n\n${bodyText}\n\nOpen: ${b.link}\n\n${why}${unsubscribable && b.preferencesLink ? `\nUnsubscribe from these emails: ${b.preferencesLink}` : ''}`;
  return { html, text };
}

export function inviteEmail(d: Base & { inviterName: string; role: string }): RenderedMail {
  const heading = `${d.inviterName} invited you to ${d.companyName} on Waymark`;
  return {
    subject: headerSafe(`You're invited to join ${d.companyName} on Waymark`),
    ...layout(
      d,
      heading,
      `You've been invited to join as <strong>${escapeHtml(d.role)}</strong>. This invite expires in 48 hours.`,
      `You've been invited to join as ${d.role}. This invite expires in 48 hours.`,
      `You got this because ${d.inviterName} invited this email address. If you weren't expecting it, you can ignore it.`,
      false,
    ),
  };
}

export function issueAssignedEmail(
  d: Base & { actorName: string; issueKey: string; issueTitle: string },
): RenderedMail {
  return {
    subject: headerSafe(`[${d.issueKey}] ${d.issueTitle} was assigned to you`),
    ...layout(
      d,
      `${d.issueKey}: ${d.issueTitle}`,
      `${escapeHtml(d.actorName)} assigned this issue to you.`,
      `${d.actorName} assigned this issue to you.`,
      'You got this because an issue was assigned to you.',
      true,
    ),
  };
}

export function testEmail(d: Base): RenderedMail {
  return {
    subject: headerSafe(`Waymark test email for ${d.companyName}`),
    ...layout(
      d,
      'Your company email works',
      'Waymark can send invites and notifications through these mail settings.',
      'Waymark can send invites and notifications through these mail settings.',
      'You got this because an admin pressed "Send test email".',
      false,
    ),
  };
}

const subjects = {
  'issue.assigned': 'An issue was assigned to you',
  'issue.status_changed': 'An issue changed status',
  'issue.commented': 'A new comment was added',
  'issue.mentioned': 'You were mentioned in an issue comment',
  'issue.due_soon': 'An issue is due soon',
  'chat.message': 'New message in project chat',
  'chat.mentioned': 'You were mentioned in project chat',
  'sprint.started': 'A sprint started',
  'sprint.completed': 'A sprint finished',
  'daily.digest': 'Your daily summary',
};
export function notificationEmail(
  base: Base,
  event: keyof typeof subjects,
  data: import('../../../api/src/lib/mailQueue').CompanyJob['data'],
): RenderedMail {
  const { actorName, issueTitle, issueKey, summary } = data;
  if (event === 'issue.assigned' && actorName && issueTitle && issueKey)
    return issueAssignedEmail({ ...base, actorName, issueTitle, issueKey });
  const heading = subjects[event];
  const body = [issueKey, issueTitle, summary].filter(Boolean).join(' · ') || base.companyName;
  return {
    subject: headerSafe([heading, issueKey, issueTitle].filter(Boolean).join(' · ')),
    ...layout(
      base,
      heading,
      escapeHtml(body),
      body,
      'You received this because email is enabled for this activity in your Waymark preferences.',
      true,
    ),
  };
}
