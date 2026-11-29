import React, { useEffect, useRef, useState } from 'react';
import { Bell } from 'lucide-react';
import { useNotificationStore } from '../../stores/notificationStore';
import { useCommentsStore } from '../../stores/commentsStore';
import { navigate, projectPath } from '../../routing';
import type { NotificationData } from '../../services/api';
import { relativeTime } from './commentUtils';

const POLL_MS = 30_000;

/** @mentions and replies, with an unread badge. Polls, and refreshes on focus. */
export default function NotificationBell() {
  const notifications = useNotificationStore((s) => s.notifications);
  const unreadCount = useNotificationStore((s) => s.unreadCount);
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const load = () => void useNotificationStore.getState().load();
    load();
    const timer = setInterval(load, POLL_MS);
    window.addEventListener('focus', load);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', load);
    };
  }, []);

  // Close when clicking outside
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('pointerdown', onDown);
    return () => window.removeEventListener('pointerdown', onDown);
  }, [open]);

  const openNotification = (n: NotificationData) => {
    setOpen(false);
    void useNotificationStore.getState().markRead([n.id]);
    if (useCommentsStore.getState().projectId === n.projectId) {
      void useCommentsStore.getState().goToThread(n.threadId);
    } else {
      navigate(`${projectPath(n.projectId, n.diagramId)}?thread=${encodeURIComponent(n.threadId)}`);
    }
  };

  return (
    <div className="relative" ref={rootRef}>
      <button
        type="button"
        className="ui-icon-btn"
        data-tip="Notifications"
        data-tip-align="end"
        aria-label={unreadCount ? `Notifications (${unreadCount} unread)` : 'Notifications'}
        aria-haspopup="true"
        aria-expanded={open}
        data-testid="notification-bell"
        onClick={() => setOpen((o) => !o)}
      >
        <Bell size={17} strokeWidth={1.75} aria-hidden="true" />
        {unreadCount > 0 && (
          <span
            className="absolute -right-1 -top-1 flex h-4 min-w-4 animate-pop-in items-center justify-center rounded-full bg-ui-danger px-1 text-[10px] font-semibold leading-none text-white ring-2 ring-ui-surface"
            data-testid="notification-count"
          >
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>
      {open && (
        <div
          className="ui-popover absolute right-0 top-full z-50 mt-2 w-80 origin-top-right overflow-hidden"
          role="menu"
          aria-label="Notifications"
        >
          <div className="flex items-center justify-between border-b border-ui-border px-3 py-2.5">
            <span className="text-[13px] font-semibold text-ui-fg">Notifications</span>
            {unreadCount > 0 && (
              <button
                type="button"
                className="text-xs font-medium text-ui-accent hover:underline"
                onClick={() => void useNotificationStore.getState().markRead()}
              >
                Mark all read
              </button>
            )}
          </div>
          <ul className="max-h-96 overflow-y-auto">
            {notifications.length === 0 && (
              <li className="px-3 py-8 text-center text-[13px] text-ui-subtle">
                You&apos;re all caught up.
              </li>
            )}
            {notifications.map((n) => (
              <li key={n.id}>
                <button
                  type="button"
                  role="menuitem"
                  data-testid="notification-item"
                  className={`w-full border-b border-ui-border px-3 py-2.5 text-left transition-colors last:border-0 hover:bg-ui-hover ${n.readAt ? '' : 'bg-ui-accent-soft/60'}`}
                  onClick={() => openNotification(n)}
                >
                  <div className="text-xs text-ui-fg">
                    <span className="font-semibold">{n.actor.name}</span>{' '}
                    {n.type === 'mention' ? 'mentioned you' : 'replied'} in{' '}
                    <span className="font-medium">{n.diagramTitle}</span>
                    <span className="text-ui-subtle"> · {n.projectName}</span>
                  </div>
                  <p className="mt-0.5 line-clamp-2 text-xs text-ui-subtle">{n.excerpt}</p>
                  <div className="mt-0.5 text-[10px] text-ui-subtle">
                    {relativeTime(n.createdAt)}
                  </div>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
