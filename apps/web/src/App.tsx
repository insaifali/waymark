import { AppShell } from './components/AppShell';
import { SetupPage, SetupRail } from './pages/SetupPage';

export function App() {
  return (
    <AppShell rail={<SetupRail />}>
      <SetupPage />
    </AppShell>
  );
}
