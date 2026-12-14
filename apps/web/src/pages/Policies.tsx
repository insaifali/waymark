import { Link } from 'react-router';

const privacy = [
  [
    'What Waymark stores',
    'Waymark uses your name, email address and account settings to sign you in and show your identity to teammates. Sessions may record your IP address and browser. Company records include memberships, issue activity, comments, messages, attachments and administrative actions.',
  ],
  [
    'Who can see your work',
    'Your company manages workspace access. Project teammates can read shared work. Company owners can export company records, including project chats. Owners and administrators can review recent audit events.',
  ],
  [
    'Services that handle data',
    'The operator’s hosting and database providers process account and workspace data. Issue files use private file storage and chat files are stored in the database. Waymark uses platform mail for account access. Each company’s configured mail provider sends its invitations and project notifications. Ask the operator for the providers and backup arrangements for this installation.',
  ],
  [
    'Your choices',
    'Use Notifications → Preferences to control optional email and in-app alerts. Your browser stores theme and sound choices. Pending chat drafts queued for delivery can remain in the current tab. Waymark does not include advertising trackers or email tracking pixels.',
  ],
  [
    'Retention and removal',
    'Company administrators can keep chat history indefinitely or set a 90-day or 365-day limit. The nightly job deletes expired chat messages and their files. Account deletion removes profile and login data. Shared work remains attributed to Deleted user. Names or other information typed into shared content may remain. Company deletion has a seven-day cancellation period before permanent cleanup.',
  ],
  [
    'Access and questions',
    'Download your information in Settings → Privacy or request deletion in Settings → Account. Contact your workspace administrator or the operator of this installation for corrections, questions or help with shared content.',
  ],
];
const terms = [
  [
    'Using Waymark',
    'Use your own account and keep your sign-in details private. Only access workspaces you are authorised to use. Report unexpected access to your administrator.',
  ],
  [
    'Working together',
    'Share only material you have permission to use. Respect the privacy of teammates. Do not upload harmful files, harass others, disrupt the service or attempt to bypass access controls.',
  ],
  [
    'Company responsibilities',
    'Company administrators manage members, project access, mail providers and chat retention. Owners can download company records or schedule permanent deletion. Keep exports private and make a separate backup of important files before deleting data.',
  ],
  [
    'Changes and support',
    'Service availability depends on your operator and connected services. Contact your workspace administrator for support, account changes or questions about the rules for your company.',
  ],
];
export function Policies({ termsPage }: { termsPage: boolean }) {
  return (
    <main className="policy-page h-dvh overflow-y-auto bg-bg p-5 text-fg">
      <div className="mx-auto max-w-3xl space-y-6 py-6">
        <nav className="flex justify-between font-semibold text-primary">
          <Link to="/">Waymark</Link>
          <Link to={termsPage ? '/privacy' : '/terms'}>
            {termsPage ? 'Privacy policy' : 'Terms of use'}
          </Link>
        </nav>
        <article className="space-y-6 border-t border-border py-8">
          <h1 className="text-3xl font-bold">{termsPage ? 'Terms of use' : 'Privacy policy'}</h1>
          {(termsPage ? terms : privacy).map(([heading, text]) => (
            <section key={heading}>
              <h2 className="mb-2 text-lg font-bold">{heading}</h2>
              <p className="leading-7 text-muted">{text}</p>
            </section>
          ))}
        </article>
        <Link className="font-semibold text-primary" to="/settings/privacy">
          Settings → Privacy
        </Link>
      </div>
    </main>
  );
}
