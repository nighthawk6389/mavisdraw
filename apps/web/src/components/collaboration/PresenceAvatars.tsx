import React from 'react';
import { useCollaborationStore } from '../../stores/collaborationStore';

export default function PresenceAvatars() {
  const connectedUsers = useCollaborationStore((s) => s.connectedUsers);
  const connectionStatus = useCollaborationStore((s) => s.connectionStatus);
  const followingUserId = useCollaborationStore((s) => s.followingUserId);
  const followUser = useCollaborationStore((s) => s.followUser);

  const showIndicator = connectionStatus !== 'disconnected' || connectedUsers.length > 0;
  if (!showIndicator) return null;

  const statusColor =
    connectionStatus === 'connecting' || connectionStatus === 'syncing'
      ? 'bg-ui-warning animate-pulse'
      : 'bg-ui-subtle';

  const statusText =
    connectionStatus === 'connecting'
      ? 'Connecting…'
      : connectionStatus === 'syncing'
        ? 'Syncing…'
        : 'Offline';

  const handleAvatarClick = (userId: string) => {
    // Toggle follow: click to follow, click again to unfollow
    if (followingUserId === userId) {
      followUser(null);
    } else {
      followUser(userId);
    }
  };

  return (
    <div className="mr-1 flex items-center gap-1.5" data-testid="presence">
      {/* Only when something's up: connected is how it should be */}
      {connectionStatus !== 'connected' && (
        <div
          className={`h-2 w-2 rounded-full ring-2 ring-ui-surface ${statusColor}`}
          title={statusText}
          role="status"
          aria-label={statusText}
        />
      )}

      {/* Offline label when disconnected */}
      {connectionStatus === 'disconnected' && (
        <span className="text-xs text-ui-subtle">Offline</span>
      )}

      {/* User avatars — clickable to follow viewport */}
      <div className="flex -space-x-1.5">
        {connectedUsers.slice(0, 5).map((user) => {
          const isFollowing = followingUserId === user.id;
          return (
            <button
              key={user.id}
              onClick={() => handleAvatarClick(user.id)}
              data-tip={isFollowing ? `Following ${user.name}` : user.name}
              className={`relative flex h-7 w-7 animate-pop-in cursor-pointer items-center justify-center rounded-full text-xs font-semibold text-white ring-2 transition-transform duration-150 ${
                isFollowing
                  ? 'z-10 scale-110 ring-ui-accent'
                  : 'ring-ui-surface hover:z-10 hover:-translate-y-0.5'
              }`}
              style={{ backgroundColor: user.color }}
              aria-label={
                isFollowing
                  ? `Unfollow ${user.name}`
                  : `Follow ${user.name}`
              }
              aria-pressed={isFollowing}
            >
              {user.name.charAt(0).toUpperCase()}
            </button>
          );
        })}
        {connectedUsers.length > 5 && (
          <div className="flex h-7 w-7 items-center justify-center rounded-full bg-ui-sunken text-xs font-medium text-ui-muted ring-2 ring-ui-surface">
            +{connectedUsers.length - 5}
          </div>
        )}
      </div>

      {connectedUsers.length > 0 && (
        <span className="hidden text-xs text-ui-subtle 2xl:inline">
          {connectedUsers.length} online
        </span>
      )}
    </div>
  );
}
