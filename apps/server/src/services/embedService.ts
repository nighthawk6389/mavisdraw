import { nanoid } from 'nanoid';
import { eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { projectEmbeds, projects } from '../db/schema.js';

/**
 * A project published as a public, read-only embed (iframe viewer and
 * README image). The token in the URL is the only key: rotating it breaks
 * old links, unpublishing removes it.
 */

export interface EmbedInfo {
  token: string;
  createdAt: string;
  /** Readers see the links in components' panels as well as the shapes' own. */
  componentLinks: boolean;
}

const infoOf = (row: typeof projectEmbeds.$inferSelect): EmbedInfo => ({
  token: row.token,
  createdAt: row.createdAt.toISOString(),
  componentLinks: row.componentLinks,
});

export const looksLikeEmbedToken = (value: string) => /^[A-Za-z0-9_-]{16,64}$/.test(value);

export async function getEmbed(projectId: string): Promise<EmbedInfo | null> {
  const row = await db.query.projectEmbeds.findFirst({
    where: eq(projectEmbeds.projectId, projectId),
  });
  return row ? infoOf(row) : null;
}

/**
 * Publish (or get the existing embed): `rotate` replaces its token,
 * `componentLinks` changes what it shows and keeps the token.
 */
export async function publishEmbed(
  projectId: string,
  userId: string,
  { rotate = false, componentLinks }: { rotate?: boolean; componentLinks?: boolean } = {},
): Promise<EmbedInfo> {
  const existing = await getEmbed(projectId);
  if (existing && componentLinks !== undefined) {
    await db
      .update(projectEmbeds)
      .set({ componentLinks })
      .where(eq(projectEmbeds.projectId, projectId));
    existing.componentLinks = componentLinks;
  }
  if (existing && !rotate) return existing;
  const token = nanoid(24);
  const [row] = await db
    .insert(projectEmbeds)
    .values({ projectId, token, componentLinks: componentLinks ?? true, createdBy: userId })
    .onConflictDoUpdate({
      target: projectEmbeds.projectId,
      set: { token, createdBy: userId, createdAt: new Date() },
    })
    .returning();
  return infoOf(row);
}

export async function unpublishEmbed(projectId: string): Promise<boolean> {
  const deleted = await db
    .delete(projectEmbeds)
    .where(eq(projectEmbeds.projectId, projectId))
    .returning({ projectId: projectEmbeds.projectId });
  return deleted.length > 0;
}

/** The project behind a public embed token, and what it shows; or null. */
export async function resolveEmbed(token: string): Promise<{
  id: string;
  name: string;
  rootDiagramId: string | null;
  componentLinks: boolean;
} | null> {
  if (!looksLikeEmbedToken(token)) return null;
  const [row] = await db
    .select({
      id: projects.id,
      name: projects.name,
      rootDiagramId: projects.rootDiagramId,
      componentLinks: projectEmbeds.componentLinks,
    })
    .from(projectEmbeds)
    .innerJoin(projects, eq(projects.id, projectEmbeds.projectId))
    .where(eq(projectEmbeds.token, token));
  return row ?? null;
}
