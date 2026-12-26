import { Keyboard, LogOut, Moon, Sun } from 'lucide-react';
import Menu from './Menu';
import { Avatar } from './Logo';
import { useAuthStore } from '../../stores/authStore';
import { useThemeStore } from '../../stores/themeStore';
import { useUIStore } from '../../stores/uiStore';
import { signOut } from '../../services/signOut';
import { shortcut } from '../../utils/platform';

/** Who's signed in: their details, the theme, shortcuts, signing out. */
export default function AccountMenu() {
  const user = useAuthStore((s) => s.user);
  const theme = useThemeStore((s) => s.theme);
  const name = user?.name ?? 'Account';
  return (
    <Menu
      label="Account"
      tip={name}
      triggerClassName="ui-icon-btn rounded-full"
      trigger={<Avatar id={user?.id ?? ''} name={name} size={26} />}
      width="w-60"
      header={
        <div className="mb-1 flex items-center gap-2.5 border-b border-ui-border px-2 pb-2.5 pt-1.5">
          <Avatar id={user?.id ?? ''} name={name} size={32} />
          <div className="min-w-0">
            <div className="truncate text-[13px] font-medium text-ui-fg">{name}</div>
            {user?.email && <div className="truncate text-xs text-ui-subtle">{user.email}</div>}
          </div>
        </div>
      }
      items={[
        {
          id: 'theme',
          label: theme === 'dark' ? 'Light mode' : 'Dark mode',
          icon: theme === 'dark' ? Sun : Moon,
          hint: shortcut('Shift+Alt+D'),
          run: () => useThemeStore.getState().toggle(),
        },
        {
          id: 'shortcuts',
          label: 'Keyboard shortcuts',
          icon: Keyboard,
          hint: '?',
          run: () => useUIStore.getState().setShowShortcuts(true),
        },
        {
          id: 'sign-out',
          label: 'Sign out',
          icon: LogOut,
          separated: true,
          run: () => void signOut(),
        },
      ]}
    />
  );
}
