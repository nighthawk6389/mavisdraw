import { nanoid } from 'nanoid';
import { eq, and } from 'drizzle-orm';
import { db } from '../db/client.js';
import { projectPermissions, projects, users } from '../db/schema.js';
import type { PermissionRole } from '../db/schema.js';

const ROLE_RANK: Record<PermissionRole, number> = { viewer: 0, editor: 1, admin: 2 };

export interface ShareLinkResult {
  id: string;
  shareToken: string;
  role: PermissionRole;
  projectId: string;
  /** When it stops letting people join (null: never). */
  expiresAt: string | null;
  createdAt: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** A link still lets people join (one without an expiry always does). */
export function shareLinkOpen(expiresAt: Date | null, now = Date.now()): boolean {
  return !expiresAt || expiresAt.getTime() > now;
}

export async function createShareLink(
  projectId: string,
  role: PermissionRole,
  expiresInDays: number | null = null,
): Promise<ShareLinkResult> {
  const shareToken = nanoid(32);
  const now = new Date();
  const expiresAt = expiresInDays ? new Date(now.getTime() + expiresInDays * DAY_MS) : null;

  const [permission] = await db
    .insert(projectPermissions)
    .values({
      id: nanoid(),
      projectId,
      role,
      shareToken,
      expiresAt,
      createdAt: now,
      updatedAt: now,
    })
    .returning();

  return {
    id: permission.id,
    shareToken: permission.shareToken!,
    role: permission.role,
    projectId: permission.projectId,
    expiresAt: permission.expiresAt?.toISOString() ?? null,
    createdAt: permission.createdAt.toISOString(),
  };
}

export async function resolveShareToken(
  shareToken: string,
  userId: string,
): Promise<{ projectId: string; role: PermissionRole } | 'expired' | null> {
  const permission = await db.query.projectPermissions.findFirst({
    where: eq(projectPermissions.shareToken, shareToken),
  });

  if (!permission) return null;
  // Past its expiry a link joins nobody new; those who joined keep access
  if (!shareLinkOpen(permission.expiresAt)) return 'expired';

  // The owner following their own link gets nothing new (a share row would
  // list them as a viewer, and outlive a transfer of ownership)
  const project = await db.query.projects.findFirst({
    where: eq(projects.id, permission.projectId),
    columns: { ownerId: true },
  });
  if (project?.ownerId === userId) return { projectId: permission.projectId, role: permission.role };

  // Check if user already has access
  const existing = await db.query.projectPermissions.findFirst({
    where: and(
      eq(projectPermissions.projectId, permission.projectId),
      eq(projectPermissions.userId, userId),
    ),
  });

  if (existing) {
    // Opening an editor link as a viewer upgrades you (it never downgrades)
    if (ROLE_RANK[permission.role] > ROLE_RANK[existing.role]) {
      await db
        .update(projectPermissions)
        .set({ role: permission.role, updatedAt: new Date() })
        .where(eq(projectPermissions.id, existing.id));
      return { projectId: permission.projectId, role: permission.role };
    }
    return { projectId: permission.projectId, role: existing.role };
  }

  // Grant access to the user
  await db.insert(projectPermissions).values({
    id: nanoid(),
    projectId: permission.projectId,
    userId,
    role: permission.role,
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  return { projectId: permission.projectId, role: permission.role };
}

/** What a share token lets someone without an account do. */
export type ViewLink =
  | { status: 'ok'; project: { id: string; name: string; rootDiagramId: string | null } }
  /** It lets people edit: that takes an account, so changes have a name to them. */
  | { status: 'account_required' }
  | { status: 'expired' }
  | { status: 'unknown' };

/**
 * A share link opened without signing in. Looking only: a link that lets
 * people edit gives nothing away until they sign in, and nobody is added to
 * the project. Checked on every request, so revoking the link, turning it
 * into an edit link or its expiry ends the viewing too.
 */
export async function resolveViewLink(shareToken: string): Promise<ViewLink> {
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(shareToken)) return { status: 'unknown' };
  const [link] = await db
    .select({
      role: projectPermissions.role,
      userId: projectPermissions.userId,
      expiresAt: projectPermissions.expiresAt,
      id: projects.id,
      name: projects.name,
      rootDiagramId: projects.rootDiagramId,
    })
    .from(projectPermissions)
    .innerJoin(projects, eq(projects.id, projectPermissions.projectId))
    .where(eq(projectPermissions.shareToken, shareToken));
  // A person's own row is never a link
  if (!link || link.userId) return { status: 'unknown' };
  if (!shareLinkOpen(link.expiresAt)) return { status: 'expired' };
  if (link.role !== 'viewer') return { status: 'account_required' };
  return {
    status: 'ok',
    project: { id: link.id, name: link.name, rootDiagramId: link.rootDiagramId },
  };
}

export async function getProjectPermissions(projectId: string) {
  const permissions = await db.query.projectPermissions.findMany({
    where: eq(projectPermissions.projectId, projectId),
    with: { user: true },
  });

  return permissions.map((p) => ({
    id: p.id,
    userId: p.userId,
    email: p.email ?? p.user?.email ?? null,
    name: p.user?.name ?? null,
    role: p.role,
    shareToken: p.shareToken,
    expiresAt: p.expiresAt?.toISOString() ?? null,
    createdAt: p.createdAt.toISOString(),
  }));
}

export async function updatePermission(permissionId: string, role: PermissionRole) {
  const [updated] = await db
    .update(projectPermissions)
    .set({ role, updatedAt: new Date() })
    .where(eq(projectPermissions.id, permissionId))
    .returning();

  return updated;
}

export async function revokePermission(permissionId: string) {
  await db.delete(projectPermissions).where(eq(projectPermissions.id, permissionId));
}

export async function revokeUserAccess(projectId: string, userId: string) {
  await db
    .delete(projectPermissions)
    .where(
      and(eq(projectPermissions.projectId, projectId), eq(projectPermissions.userId, userId)),
    );
}
