import React, { useCallback, useEffect, useState, useRef } from 'react';
import {
  apiInviteToWorkspace,
  apiRemoveWorkspaceMember,
  apiRevokeWorkspaceInvite,
  apiSetWorkspaceRole,
  apiWorkspaceMembers,
  type PendingInvite,
  type WorkspaceMember,
  type WorkspaceResponse,
  type WorkspaceRole,
} from '../../services/api';
import { useAuthStore } from '../../stores/authStore';
import { useModalDialog } from '../ui/useModalDialog';

/** Who's in a workspace; invite by email; change roles. */
export default function WorkspaceMembersDialog({
  workspace,
  onClose,
  onChanged,
}: {
  workspace: WorkspaceResponse;
  onClose: () => void;
  onChanged: () => void;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  useModalDialog(dialogRef, onClose);
  const me = useAuthStore((s) => s.user?.id);
  const [members, setMembers] = useState<WorkspaceMember[]>([]);
  const [invites, setInvites] = useState<PendingInvite[]>([]);
  const [myRole, setMyRole] = useState<WorkspaceRole>(workspace.role);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'member' | 'admin'>('member');
  const [message, setMessage] = useState<{ text: string; link?: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const canManage = myRole !== 'member';

  const load = useCallback(async () => {
    try {
      const res = await apiWorkspaceMembers(workspace.id);
      setMembers(res.members);
      setInvites(res.invites);
      setMyRole(res.role);
    } catch (err) {
      setError((err as Error).message);
    }
  }, [workspace.id]);

  useEffect(() => {
    let cancelled = false;
    apiWorkspaceMembers(workspace.id)
      .then((res) => {
        if (cancelled) return;
        setMembers(res.members);
        setInvites(res.invites);
        setMyRole(res.role);
      })
      .catch((err: Error) => !cancelled && setError(err.message));
    return () => {
      cancelled = true;
    };
  }, [workspace.id]);

  const invite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setError(null);
    try {
      const result = await apiInviteToWorkspace(workspace.id, email.trim(), role);
      if (result.status === 'added') {
        setMessage({
          text: `${email.trim()} was added to the workspace${result.emailed ? ' (we let them know by email)' : ''}.`,
        });
      } else {
        setMessage({
          text: result.emailed
            ? `We emailed ${email.trim()} an invite — they'll join when they sign up. You can also share the link:`
            : `${email.trim()} doesn't have an account yet. Send them this link — they'll join when they sign up:`,
          link: `${window.location.origin}${result.inviteUrl}`,
        });
      }
      setEmail('');
      await load();
      onChanged();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const act = async (fn: () => Promise<unknown>) => {
    setError(null);
    try {
      await fn();
      await load();
      onChanged();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[rgb(10_12_18/0.36)] backdrop-blur-[3px] animate-fade-in p-4"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={`${workspace.name} members`}
        className="w-full max-w-lg rounded-2xl border border-ui-border bg-ui-surface shadow-dialog animate-dialog-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b px-5 py-3">
          <h2 className="font-semibold text-ui-fg">{workspace.name} · Members</h2>
          <button
            type="button"
            aria-label="Close"
            className="text-ui-subtle hover:text-ui-muted"
            onClick={onClose}
          >
            ×
          </button>
        </div>

        {canManage && (
          <form onSubmit={invite} className="flex gap-2 border-b px-5 py-3">
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Invite by email"
              aria-label="Email to invite"
              className="flex-1 rounded-md border border-ui-border-strong px-3 py-1.5 text-sm focus:border-ui-accent focus:outline-none"
            />
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as 'member' | 'admin')}
              aria-label="Role"
              className="ui-input pr-8 h-9 w-auto"
            >
              <option value="member">Member</option>
              <option value="admin">Admin</option>
            </select>
            <button type="submit" className="ui-btn ui-btn-primary">
              Invite
            </button>
          </form>
        )}

        {message && (
          <div
            className="border-b bg-ui-accent-soft px-5 py-2 text-sm text-blue-900"
            data-testid="invite-result"
          >
            {message.text}
            {message.link && (
              <div className="mt-1 flex gap-2">
                <input
                  readOnly
                  value={message.link}
                  className="flex-1 rounded border bg-ui-surface px-2 py-1 font-mono text-xs"
                  aria-label="Invite link"
                />
                <button
                  type="button"
                  className="rounded bg-ui-surface px-2 text-xs text-ui-accent ring-1 ring-ui-accent/30 hover:bg-ui-accent-soft"
                  onClick={() => void navigator.clipboard?.writeText(message.link!)}
                >
                  Copy
                </button>
              </div>
            )}
          </div>
        )}
        {error && <div className="border-b bg-red-50 px-5 py-2 text-sm text-red-700">{error}</div>}

        <ul className="max-h-80 overflow-y-auto px-5 py-2" aria-label="Members">
          {members.map((m) => (
            <li
              key={m.userId}
              className="flex items-center gap-3 py-2"
              data-testid="workspace-member"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-indigo-100 text-xs font-semibold text-indigo-700">
                {m.name.slice(0, 1).toUpperCase()}
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium text-ui-fg">
                  {m.name} {m.userId === me && <span className="text-ui-subtle">(you)</span>}
                </div>
                <div className="truncate text-xs text-ui-subtle">{m.email}</div>
              </div>
              {canManage && m.userId !== me && (myRole === 'owner' || m.role !== 'owner') ? (
                <>
                  <select
                    value={m.role}
                    aria-label={`${m.name}'s role`}
                    onChange={(e) =>
                      void act(() =>
                        apiSetWorkspaceRole(
                          workspace.id,
                          m.userId,
                          e.target.value as WorkspaceRole,
                        ),
                      )
                    }
                    className="rounded border border-ui-border-strong px-1 py-0.5 text-xs"
                  >
                    <option value="member">Member</option>
                    <option value="admin">Admin</option>
                    {myRole === 'owner' && <option value="owner">Owner</option>}
                  </select>
                  <button
                    type="button"
                    className="text-xs text-ui-subtle hover:text-red-600"
                    onClick={() => void act(() => apiRemoveWorkspaceMember(workspace.id, m.userId))}
                  >
                    Remove
                  </button>
                </>
              ) : (
                <span className="text-xs capitalize text-ui-subtle">{m.role}</span>
              )}
            </li>
          ))}
          {invites.map((i) => (
            <li
              key={i.id}
              className="flex items-center gap-3 py-2 text-sm"
              data-testid="pending-invite"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-full border border-dashed border-ui-border-strong text-xs text-ui-subtle">
                ✉
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-ui-fg">{i.email}</div>
                <div className="text-xs text-ui-subtle">Invited · {i.role}</div>
              </div>
              <button
                type="button"
                className="text-xs text-ui-accent hover:underline"
                onClick={() =>
                  void navigator.clipboard?.writeText(`${window.location.origin}/invite/${i.token}`)
                }
              >
                Copy link
              </button>
              <button
                type="button"
                className="text-xs text-ui-subtle hover:text-red-600"
                onClick={() => void act(() => apiRevokeWorkspaceInvite(workspace.id, i.id))}
              >
                Revoke
              </button>
            </li>
          ))}
        </ul>

        <div className="flex justify-between border-t px-5 py-3 text-xs text-ui-subtle">
          <span>Members can edit every project in the workspace; admins can manage it.</span>
          <button
            type="button"
            className="text-red-500 hover:underline"
            onClick={() => {
              if (me && confirm(`Leave ${workspace.name}?`)) {
                void act(() => apiRemoveWorkspaceMember(workspace.id, me)).then(onClose);
              }
            }}
          >
            Leave
          </button>
        </div>
      </div>
    </div>
  );
}
