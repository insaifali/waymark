import { lazy, Suspense } from 'react';
import { CalendarPage } from './pages/Calendar';
import { Privacy } from './pages/Privacy';
import { Policies } from './pages/Policies';
import { Notifications } from './pages/Notifications';
import { Workflow } from './pages/Workflow';
import { IssueView } from './pages/Issues';
import { Projects } from './pages/Projects';
import { JoinCompany, IncomingInvitations } from './pages/Invitations';
import { Preferences, Unsubscribe } from './pages/Preferences';
import { CompanyMail } from './pages/MailSettings';
import { can } from '@waymark/core';
import { useQuery } from '@tanstack/react-query';
import { AppShell, type Profile } from './components/AppShell';
import { SettingsLayout } from './pages/Settings';
import { Navigate, BrowserRouter, Routes, Route, useLocation } from 'react-router';
import { Home, MyWork, Chats, ProjectPage, QuickFind, WeekRail, NotFound } from './pages/Workspace';
import { AccountPage, isAccountPath } from './pages/AccountPage';
import { CreateCompany, Members } from './pages/Companies';
import type { CompanyChoice, InvitationSummary, WorkspaceProject } from '@waymark/shared';
import { API_URL, api } from './lib/api';

const Help = lazy(() => import('./pages/Help'));
function Workspace() {
  const { pathname } = useLocation();
  const full = ['/', '/calendar', '/my-work', '/search'].includes(pathname);
  const session = useQuery({
    queryKey: ['session', full],
    gcTime: 0,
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
      const invites = !companies.length
        ? await api<(InvitationSummary & { token: string })[]>('/api/invites/mine')
        : [];
      const active = companies.find((c) => c.active);
      const projects = active
        ? await api<WorkspaceProject[]>(
            '/api/workspace/' + active.membershipId + (full ? '?full=1' : ''),
          )
        : [];
      return { profile, companies, invites, projects };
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
  const { profile, companies, invites, projects } = session.data;
  const active = companies.find((c) => c.active);

  const admin = can(profile.orgRole, 'org.mail.manage');
  const create = can(profile.orgRole, 'project.create');
  const projectProps = {
    manage: can(profile.orgRole, 'project.members.manage'),
    create,
    membershipId: active?.membershipId ?? '',
  };
  const home = pathname === '/';
  const rail =
    active && ['/', '/my-work'].includes(pathname) ? <WeekRail projects={projects} /> : null;
  const unavailable = <NotFound />;
  return (
    <AppShell
      key={active?.membershipId}
      projects={projects}
      profile={profile}
      companies={companies}
      rail={rail}
    >
      {active && admin && home && <CompanyMail company={active} page="banner" />}
      <Routes>
        <Route
          path="/help"
          element={
            <Suspense fallback={<p role="status">Loading Help…</p>}>
              <Help projects={projects} active={!!active} admin={admin} create={create} />
            </Suspense>
          }
        />
        {active && (
          <Route
            path="/notifications"
            element={<Notifications membership={active.membershipId} />}
          />
        )}
        <Route path="/settings" element={<SettingsLayout manageMail={!!active && admin} />}>
          <Route index element={<Navigate to="account" replace />} />
          {(['account', 'theme', 'privacy'] as const).map((section) => (
            <Route
              key={section}
              path={section}
              element={
                <Privacy
                  key={section}
                  section={section}
                  userId={profile.userId}
                  membership={projectProps.membershipId}
                  admin={admin}
                  owner={profile.orgRole === 'owner'}
                />
              }
            />
          ))}
          <Route path="notifications" element={<Preferences userId={profile.userId} />} />
          {active && admin && (
            <Route path="mail" element={<CompanyMail company={active} page="settings" />} />
          )}
        </Route>
        <Route path="/create-company" element={<CreateCompany first={!companies.length} />} />
        <Route
          path="/"
          element={
            active ? (
              <Home projects={projects} company={active.name} manage={admin} create={create} />
            ) : invites.length ? (
              <IncomingInvitations invites={invites} />
            ) : companies.length ? (
              <p>Choose a company from the top bar to continue.</p>
            ) : (
              <CreateCompany first />
            )
          }
        />
        {active && (
          <>
            <Route
              path="/members"
              element={<Members key={active.membershipId} company={active} />}
            />
            <Route
              path="/setup/mail"
              element={
                profile.orgRole === 'owner' ? (
                  <CompanyMail company={active} page="setup" />
                ) : (
                  unavailable
                )
              }
            />
            <Route path="/my-work" element={<MyWork projects={projects} />} />
            <Route path="/chats" element={<Chats projects={projects} />} />
            <Route path="/calendar" element={<CalendarPage projects={projects} />} />
            <Route
              path="/issues/:issueKey"
              element={<IssueView membershipId={projectProps.membershipId} />}
            />
            <Route path="/search" element={<QuickFind projects={projects} />} />
            <Route path="/projects" element={<Projects {...projectProps} mode="list" />} />
            <Route
              path="/projects/new"
              element={create ? <Projects {...projectProps} mode="new" /> : unavailable}
            />
            <Route
              path="/projects/:key/workflow"
              element={
                can(profile.orgRole, 'workflow.manage') ? (
                  <Workflow
                    key={projectProps.membershipId + pathname}
                    membershipId={projectProps.membershipId}
                  />
                ) : (
                  unavailable
                )
              }
            />
            <Route
              path="/projects/:key/settings"
              element={<Projects {...projectProps} mode="settings" />}
            />
            <Route
              path="/projects/:key/:view"
              element={
                <ProjectPage
                  membershipId={projectProps.membershipId}
                  create={create}
                  projects={projects}
                  manage={admin}
                />
              }
            />
          </>
        )}
        <Route path="*" element={unavailable} />
      </Routes>
    </AppShell>
  );
}

function Pages() {
  const { pathname } = useLocation();
  if (isAccountPath(pathname)) return <AccountPage key={pathname} path={pathname} />;
  return (
    <Routes>
      <Route path="/privacy" element={<Policies termsPage={false} />} />
      <Route path="/terms" element={<Policies termsPage />} />
      <Route path="/invite" element={<JoinCompany />} />
      <Route path="/unsubscribe" element={<Unsubscribe />} />
      <Route path="*" element={<Workspace />} />
    </Routes>
  );
}
export function App() {
  return (
    <BrowserRouter>
      <Pages />
    </BrowserRouter>
  );
}
