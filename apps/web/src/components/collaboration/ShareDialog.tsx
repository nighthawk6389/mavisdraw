import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  apiCreateShareLink,
  apiInviteToProject,
  apiListPermissions,
  apiListProjectInvites,
  apiRevokePermission,
  apiRevokeProjectInvite,
  apiTransferProject,
  type PendingInvite,
  type PermissionResponse,
} from '../../services/api';
import { LINK_LIFETIMES, describeExpiry, isExpired } from './shareLinkExpiry';
import { usePermissionStore } from '../../stores/permissionStore';
import { toast } from '../../stores/toastStore';
import type { CanvasStyle } from '../../editor/canvasStyle';
import { useCanvasStyleStore } from '../../stores/canvasStyleStore';
import EmbedSection from './EmbedSection';
import LookSelect from './LookSelect';
import { useModalDialog } from '../ui/useModalDialog';
import { CloseButton } from '../ui/Panel';
import Select from '../ui/Select';

interface ShareDialogProps {
  projectId: string;
  isOpen: boolean;
  onClose: () => void;
}

export default function ShareDialog({ projectId, isOpen, onClose }: ShareDialogProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  useModalDialog(dialogRef, onClose, isOpen);
  const [permissions, setPermissions] = useState<PermissionResponse[]>([]);
  const [created, setCreated] = useState<{ url: string; role: string } | null>(null);
  // How a view link shows the map: as the person sharing it sees it, until they choose
  const ownLook = useCanvasStyleStore((s) => s.style);
  const [chosenLook, setLook] = useState<CanvasStyle | null>(null);
  const look = chosenLook ?? ownLook;
  const board = created?.role === 'viewer' && look === 'board';
  const shareLink = created && `${created.url}${board ? '?look=board' : ''}`;
  const [shareRole, setShareRole] = useState<'viewer' | 'editor'>('viewer');
  // Links stop letting people join after a month unless chosen otherwise
  const [shareLifetime, setShareLifetime] = useState<number | null>(30);
  const [isLoading, setIsLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'viewer' | 'editor' | 'admin'>('editor');
  const [inviteResult, setInviteResult] = useState<{ text: string; link?: string } | null>(null);
  const [invites, setInvites] = useState<PendingInvite[]>([]);
  const isOwner = usePermissionStore((s) => s.role === 'owner');

  const loadPermissions = useCallback(async () => {
    try {
      setError(null);
      const [response, pending] = await Promise.all([
        apiListPermissions(projectId),
        apiListProjectInvites(projectId).catch(() => ({ invites: [] as PendingInvite[] })),
      ]);
      setPermissions(response.permissions);
      setInvites(pending.invites);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to load permissions';
      setError(message);
    }
  }, [projectId]);

  useEffect(() => {
    if (isOpen) {
      loadPermissions();
      setCreated(null);
      setCopied(false);
      setError(null);
    }
  }, [isOpen, loadPermissions]);

  const handleCreateLink = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const response = await apiCreateShareLink(projectId, shareRole, shareLifetime);
      const { shareToken, role } = response.share;
      setCreated({ url: `${window.location.origin}/share/${shareToken}`, role });
      loadPermissions();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to create share link';
      setError(message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleCopyLink = async () => {
    if (shareLink) {
      await navigator.clipboard.writeText(shareLink);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleRevoke = async (permissionId: string) => {
    try {
      setError(null);
      await apiRevokePermission(permissionId);
      setPermissions((prev) => prev.filter((p) => p.id !== permissionId));
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to revoke permission';
      setError(message);
    }
  };

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    const email = inviteEmail.trim();
    if (!email) return;
    setError(null);
    try {
      const result = await apiInviteToProject(projectId, email, inviteRole);
      setInviteResult(
        result.status === 'added'
          ? {
              text: `${email} now has access${result.emailed ? ' (we let them know by email)' : ''}.`,
            }
          : {
              text: result.emailed
                ? `We emailed ${email} an invite — they'll get access when they sign up. You can also share the link:`
                : `${email} doesn't have an account yet. Send them this link — they'll get access when they sign up:`,
              link: `${window.location.origin}${result.inviteUrl}`,
            },
      );
      setInviteEmail('');
      await loadPermissions();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to invite');
    }
  };

  const handleTransfer = async (permission: PermissionResponse) => {
    if (!permission.userId) return;
    const who = permission.name ?? permission.email ?? 'them';
    if (!confirm(`Make ${who} the owner? You'll stay on as an admin.`)) return;
    try {
      await apiTransferProject(projectId, permission.userId);
      usePermissionStore.getState().setRole('admin');
      toast(`${who} now owns this project`, 'success');
      await loadPermissions();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to transfer ownership');
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-[rgb(10_12_18/0.36)] backdrop-blur-[3px] animate-fade-in flex items-center justify-center z-50">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-dialog-title"
        tabIndex={-1}
        className="border border-ui-border bg-ui-surface rounded-2xl shadow-dialog animate-dialog-in w-full max-w-md mx-4 flex max-h-[90vh] flex-col"
      >
        <div className="flex items-center justify-between p-4 border-b border-ui-border">
          <h3 id="share-dialog-title" className="text-lg font-semibold text-ui-fg">Share Project</h3>
          <CloseButton onClick={onClose} />
        </div>

        <div className="p-4 space-y-4 overflow-y-auto">
          {error && (
            <div className="text-sm text-ui-danger bg-ui-danger/[0.07] border border-ui-danger/25 rounded-md px-3 py-2">
              {error}
            </div>
          )}

          {/* Invite by email */}
          <div>
            <h4 className="text-sm font-medium text-ui-fg mb-2">Invite people</h4>
            <form onSubmit={handleInvite} className="flex items-center gap-2">
              <input
                type="email"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="name@company.com"
                aria-label="Email to invite"
                className="flex-1 px-3 py-2 border border-ui-border-strong rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-ui-accent/30"
              />
              <Select
                label="Invite role"
                className="w-auto"
                value={inviteRole}
                options={[
                  { value: 'viewer', label: 'Can view' },
                  { value: 'editor', label: 'Can edit' },
                  ...(isOwner ? [{ value: 'admin' as const, label: 'Admin' }] : []),
                ]}
                onChange={setInviteRole}
              />
              <button
                type="submit"
                className="ui-btn ui-btn-primary"
              >
                Invite
              </button>
            </form>
            {inviteResult && (
              <div
                className="mt-2 rounded-md bg-ui-accent-soft px-3 py-2 text-sm text-ui-accent"
                data-testid="invite-result"
              >
                {inviteResult.text}
                {inviteResult.link && (
                  <input
                    readOnly
                    value={inviteResult.link}
                    aria-label="Invite link"
                    className="mt-1 w-full rounded border bg-ui-surface px-2 py-1 font-mono text-xs"
                    onFocus={(e) => e.currentTarget.select()}
                  />
                )}
              </div>
            )}
            {invites.length > 0 && (
              <ul className="mt-2 space-y-1">
                {invites.map((i) => (
                  <li
                    key={i.id}
                    className="flex items-center justify-between rounded-md bg-ui-sunken px-3 py-1.5 text-sm"
                    data-testid="pending-invite"
                  >
                    <span className="truncate text-ui-fg">
                      ✉ {i.email}{' '}
                      <span className="text-xs text-ui-subtle">· invited · {i.role}</span>
                    </span>
                    <span className="flex gap-2 text-xs">
                      <button
                        type="button"
                        className="text-ui-accent hover:underline"
                        onClick={() =>
                          void navigator.clipboard?.writeText(
                            `${window.location.origin}/invite/${i.token}`,
                          )
                        }
                      >
                        Copy link
                      </button>
                      <button
                        type="button"
                        className="text-ui-danger hover:text-ui-danger"
                        onClick={() =>
                          void apiRevokeProjectInvite(projectId, i.id).then(() =>
                            setInvites((prev) => prev.filter((x) => x.id !== i.id)),
                          )
                        }
                      >
                        Revoke
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Create share link */}
          <div>
            <h4 className="text-sm font-medium text-ui-fg mb-2">Create share link</h4>
            <div className="flex items-center gap-2">
              <Select
                label="Link role"
                className="w-auto"
                value={shareRole}
                options={[
                  { value: 'viewer', label: 'Can view' },
                  { value: 'editor', label: 'Can edit' },
                ]}
                onChange={setShareRole}
              />
              <Select
                label="Link expires"
                className="w-auto"
                value={shareLifetime == null ? 'never' : String(shareLifetime)}
                options={LINK_LIFETIMES.map((l) => ({
                  value: l.days == null ? 'never' : String(l.days),
                  label: l.label,
                }))}
                onChange={(v) => setShareLifetime(v === 'never' ? null : Number(v))}
              />
              <button
                onClick={handleCreateLink}
                disabled={isLoading}
                className="ui-btn ui-btn-primary"
              >
                {isLoading ? 'Creating...' : 'Create Link'}
              </button>
            </div>

            <p className="mt-1.5 text-xs text-ui-muted" data-testid="share-link-hint">
              {shareRole === 'viewer'
                ? 'Anyone with the link can look around, without an account.'
                : 'Anyone with the link can edit, once signed in.'}
            </p>

            {shareLink && (
              <div className="mt-2 flex items-center gap-2">
                <input
                  type="text"
                  value={shareLink}
                  readOnly
                  className="min-w-0 flex-1 px-3 py-2 border border-ui-border-strong rounded-md text-sm bg-ui-sunken"
                />
                <button
                  onClick={handleCopyLink}
                  className="ui-btn ui-btn-secondary"
                >
                  {copied ? 'Copied!' : 'Copy'}
                </button>
                {created?.role === 'viewer' && (
                  <LookSelect
                    value={look}
                    onChange={(next) => {
                      setLook(next);
                      setCopied(false);
                    }}
                  />
                )}
              </div>
            )}
          </div>

          {/* Current permissions */}
          <div>
            <h4 className="text-sm font-medium text-ui-fg mb-2">People with access</h4>
            {permissions.length === 0 ? (
              <p className="text-sm text-ui-subtle">No one else has access yet</p>
            ) : (
              <ul className="space-y-2">
                {permissions
                  .filter((p) => p.userId)
                  .map((permission) => (
                    <li
                      key={permission.id}
                      className="flex items-center justify-between py-2 px-3 bg-ui-sunken rounded-md"
                    >
                      <div>
                        <div className="text-sm font-medium text-ui-fg">
                          {permission.name ?? permission.email ?? 'Unknown'}
                        </div>
                        {permission.email && (
                          <div className="text-xs text-ui-subtle">{permission.email}</div>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-ui-subtle bg-ui-border px-2 py-0.5 rounded">
                          {permission.role}
                        </span>
                        {isOwner && (
                          <button
                            onClick={() => void handleTransfer(permission)}
                            className="text-xs text-ui-subtle hover:text-ui-fg"
                          >
                            Make owner
                          </button>
                        )}
                        <button
                          onClick={() => handleRevoke(permission.id)}
                          className="text-xs text-ui-danger hover:text-ui-danger"
                        >
                          Remove
                        </button>
                      </div>
                    </li>
                  ))}
              </ul>
            )}
          </div>

          {/* Active share links */}
          {permissions.filter((p) => p.shareToken && !p.userId).length > 0 && (
            <div>
              <h4 className="text-sm font-medium text-ui-fg mb-1">Share links</h4>
              <p className="mb-2 text-xs text-ui-subtle">
                Revoking or expiring a link stops new people joining with it. People who already
                joined keep access: remove them above.
              </p>
              <ul className="space-y-2">
                {permissions
                  .filter((p) => p.shareToken && !p.userId)
                  .map((permission) => (
                    <li
                      key={permission.id}
                      data-testid="share-link-item"
                      className="flex items-center justify-between py-2 px-3 bg-ui-sunken rounded-md"
                    >
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-ui-subtle">Link ({permission.role})</span>
                        <span className="text-xs text-ui-subtle font-mono">
                          ...{permission.shareToken?.slice(-8)}
                        </span>
                        <span
                          className={`text-xs ${isExpired(permission.expiresAt) ? 'text-ui-danger' : 'text-ui-subtle'}`}
                        >
                          {describeExpiry(permission.expiresAt)}
                        </span>
                      </div>
                      <button
                        onClick={() => handleRevoke(permission.id)}
                        className="text-xs text-ui-danger hover:text-ui-danger"
                      >
                        Revoke
                      </button>
                    </li>
                  ))}
              </ul>
            </div>
          )}

          <div className="border-t border-ui-border pt-4">
            <EmbedSection projectId={projectId} />
          </div>
        </div>

        <div className="p-4 border-t border-ui-border">
          <button
            onClick={onClose}
            className="w-full py-2 text-sm text-ui-muted hover:text-ui-fg"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
