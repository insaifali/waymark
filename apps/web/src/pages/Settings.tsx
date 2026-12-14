import { Bell, Mail, Palette, Settings, ShieldCheck, UserRound } from 'lucide-react';
import { NavLink, Outlet } from 'react-router';

const tabs = [
  { path: 'account', label: 'Account', icon: UserRound },
  { path: 'theme', label: 'Theme', icon: Palette },
  { path: 'privacy', label: 'Privacy', icon: ShieldCheck },
  { path: 'notifications', label: 'Notifications', icon: Bell },
  { path: 'mail', label: 'Mail', icon: Mail },
];

export function SettingsLayout({ manageMail }: { manageMail: boolean }) {
  return (
    <div className="min-w-0 space-y-5">
      <h1 className="flex items-center gap-3 text-2xl font-bold">
        <span className="grid size-11 place-items-center rounded-xl bg-primary-soft text-primary">
          <Settings size={22} aria-hidden />
        </span>
        Settings
      </h1>
      <nav
        aria-label="Settings sections"
        className="settings-tabs flex flex-wrap gap-1 border-b border-border pb-3"
      >
        {tabs
          .filter((tab) => tab.path !== 'mail' || manageMail)
          .map(({ path, label, icon: Icon }) => (
            <NavLink
              key={path}
              to={path}
              className={({ isActive }) =>
                'inline-flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm font-semibold transition-colors ' +
                (isActive
                  ? 'bg-primary-soft text-primary'
                  : 'text-muted hover:bg-surface-2 hover:text-fg')
              }
            >
              <Icon size={17} aria-hidden />
              {label}
            </NavLink>
          ))}
      </nav>
      <Outlet />
    </div>
  );
}
