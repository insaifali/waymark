import { useQuery } from '@tanstack/react-query';
import { AppShell, type Profile } from './components/AppShell';
import { SetupPage, SetupRail } from './pages/SetupPage';
import { AccountPage, isAccountPath } from './pages/AccountPage';
import { API_URL } from './lib/api';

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
      return (await response.json()) as Profile;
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
  return (
    <AppShell profile={session.data} rail={<SetupRail />}>
      <SetupPage />
    </AppShell>
  );
}
export function App() {
  const path = location.pathname;
  return isAccountPath(path) ? <AccountPage path={path} /> : <Workspace />;
}
