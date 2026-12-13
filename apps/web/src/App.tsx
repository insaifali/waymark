import { JoinCompany, IncomingInvitations } from './pages/Invitations';
import { Preferences, Unsubscribe } from './pages/Preferences';
import { CompanyMail } from './pages/MailSettings';
import { can } from '@waymark/core';
import { useQuery } from '@tanstack/react-query';
import { AppShell, type Profile } from './components/AppShell';
import { SetupPage, SetupRail } from './pages/SetupPage';
import { AccountPage, isAccountPath } from './pages/AccountPage';
import { CreateCompany, Members } from './pages/Companies';
import type { CompanyChoice, InvitationSummary } from '@waymark/shared';
import { API_URL, api } from './lib/api';

function Workspace() {
  const session = useQuery({
    queryKey: ['session'],
    staleTime: 0,
    retry: false,
    queryFn: async () => {
      const response = await fetch(API_URL + '/api/session', { credentials: 'include' });
      if (response.status === 401) {
        location.replace('/sign-in');
        return false;
      }
      if (!response.ok) throw new Error('Unavailable');
      const profile = (await response.json()) as Profile;
      const companies = await api<CompanyChoice[]>('/api/companies');
      const invites =
        !companies.length && location.pathname === '/'
          ? await api<(InvitationSummary & { token: string })[]>('/api/invites/mine')
          : [];
      return { profile, companies, invites };
    },
  });
  if (session.isError)
    return (
      <p className="p-6">
        Waymark is unavailable.{' '}
        <a className="text-primary" href="/">
          Try again
        </a>
      </p>
    );
  if (!session.data)
    return (
      <p role="status" className="p-6">
        Checking your session…
      </p>
    );
  const { profile, companies, invites } = session.data;
  const active = companies.find((c) => c.active);
  const create = location.pathname === '/create-company' || !companies.length;
  const admin = can(profile.orgRole, 'org.mail.manage');
  const setup = location.pathname === '/setup/mail';
  const mail = setup || location.pathname === '/settings/mail';
  const preferences = location.pathname === '/settings/notifications';
  const members = location.pathname === '/members';
  return (
    <AppShell
      key={active?.membershipId}
      profile={profile}
      companies={companies}
      rail={!preferences && !mail && !create && !members && active ? <SetupRail /> : null}
    >
      {active && admin && !create && !mail && <CompanyMail company={active} page="banner" />}
      {preferences ? (
        <Preferences />
      ) : invites.length ? (
        <IncomingInvitations invites={invites} />
      ) : create ? (
        <CreateCompany first={!companies.length} />
      ) : !active ? (
        <p className="p-5">Choose a company from the top bar to continue.</p>
      ) : mail ? (
        admin && (!setup || profile.orgRole === 'owner') ? (
          <CompanyMail company={active} page={setup ? 'setup' : 'settings'} />
        ) : (
          <p>
            Page unavailable.{' '}
            <a href="/" className="text-primary">
              Return home
            </a>
          </p>
        )
      ) : members ? (
        <Members key={active.membershipId} company={active} />
      ) : (
        <SetupPage invite={admin} />
      )}
    </AppShell>
  );
}
export function App() {
  const path = location.pathname;
  if (path === '/invite') return <JoinCompany />;
  if (path === '/unsubscribe') return <Unsubscribe />;
  return isAccountPath(path) ? <AccountPage path={path} /> : <Workspace />;
}
