import { createHash, randomUUID } from 'node:crypto';
import * as Y from 'yjs';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { z } from 'zod';
import type { MavisElement, ModelLink, PortalElement } from '@mavisdraw/types';
import { linksByShape } from '@mavisdraw/llm';
import { portalContents } from '@mavisdraw/export/portal-contents';
import { renderSvgMarkup } from '@mavisdraw/export/svg-markup';
import { requireAuth } from '../middleware/auth.js';
import { embedRateLimit, viewLinkRateLimit } from '../middleware/rateLimit.js';
import {
  checkProjectAccess,
  getDiagramElements,
  getDiagramMeta,
  getDiagramSummaries,
  getElementsOf,
} from '../services/diagramService.js';
import { getEmbed, publishEmbed, resolveEmbed, unpublishEmbed } from '../services/embedService.js';
import { loadLinkedComponents } from '../services/modelService.js';
import { resolveViewLink } from '../services/sharingService.js';
import { loadedRoom } from '../ws/hocuspocus.js';
import { readLiveElements } from '../ws/ydocElements.js';

const publishSchema = z.object({
  rotate: z.boolean().optional(),
  componentLinks: z.boolean().optional(),
});
const svgQuerySchema = z.object({
  d: z.string().max(64).optional(),
  theme: z.enum(['light', 'dark']).optional(),
  style: z.enum(['clean', 'sketchy']).optional(),
  look: z.enum(['paper', 'board']).optional(),
});

/** README images: the drawing scales down past this, the viewBox keeps every detail. */
const SVG_MAX_WIDTH = 1600;
/** Hand-drawn rendering is costly per shape: past this, big maps are drawn clean. */
export const SKETCHY_MAX_ELEMENTS = 1500;
/** Rendered SVGs kept in memory (README images are fetched over and over). */
const SVG_CACHE_BYTES = 32 * 1024 * 1024;
/** A new server may draw differently: its ETags never match an old one's. */
const RENDERER_ID = randomUUID();

const sha1 = (value: string | Uint8Array) => createHash('sha1').update(value).digest('base64url');

/** Nested systems whose contents are looked up for one picture. */
const MAX_CARDS = 100;

/**
 * What a diagram's nested systems hold, by name: their cards list it, as in
 * the editor. Only diagrams of the same project are looked into.
 */
async function nestedContents(
  projectId: string,
  elements: MavisElement[],
): Promise<Record<string, string[]>> {
  const ids = new Set<string>();
  for (const el of elements) {
    const target = el.type === 'portal' ? (el as PortalElement).targetDiagramId : null;
    if (target && ids.size < MAX_CARDS) ids.add(target);
  }
  if (ids.size === 0) return {};
  const inside = (await getElementsOf(projectId, [...ids])) as MavisElement[];
  const all = new Map([...elements, ...inside].map((el) => [el.id, el]));
  return Object.fromEntries([...ids].map((id) => [id, portalContents(all, id)]));
}

/** When a project's diagrams last changed: a nested level shows on its parent's card. */
const lastChange = (diagrams: { updatedAt: Date }[]) =>
  Math.max(0, ...diagrams.map((d) => d.updatedAt.getTime()));

/**
 * An SVG is a document: if someone opens the URL directly, nothing in it
 * may run or load (it's served from the API's origin).
 */
function svgHeaders(reply: FastifyReply, etag: string): FastifyReply {
  return reply
    .header('Content-Type', 'image/svg+xml; charset=utf-8')
    .header(
      'Content-Security-Policy',
      "default-src 'none'; img-src data:; style-src 'unsafe-inline'",
    )
    .header('X-Content-Type-Options', 'nosniff')
    .header('Cache-Control', 'public, max-age=300')
    .header('ETag', etag);
}

export async function embedRoutes(app: FastifyInstance): Promise<void> {
  /** Owners and admins publish, like they share. */
  const canPublish = async (projectId: string, userId: string) => {
    const access = await checkProjectAccess(projectId, userId);
    return access === 'owner' || access === 'admin';
  };

  // ── Managing the embed ────────────────────────────────────

  app.get('/api/projects/:id/embed', { preHandler: [requireAuth] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    if (!(await canPublish(id, request.user!.userId))) {
      return reply.code(403).send({ error: 'Only owners and admins can publish embeds' });
    }
    return reply.send({ embed: await getEmbed(id) });
  });

  app.post('/api/projects/:id/embed', { preHandler: [requireAuth] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const parsed = publishSchema.safeParse(request.body ?? {});
    if (!parsed.success) return reply.code(400).send({ error: 'Invalid request' });
    if (!(await canPublish(id, request.user!.userId))) {
      return reply.code(403).send({ error: 'Only owners and admins can publish embeds' });
    }
    const embed = await publishEmbed(id, request.user!.userId, parsed.data);
    return reply.code(201).send({ embed });
  });

  app.delete('/api/projects/:id/embed', { preHandler: [requireAuth] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    if (!(await canPublish(id, request.user!.userId))) {
      return reply.code(403).send({ error: 'Only owners and admins can publish embeds' });
    }
    await unpublishEmbed(id);
    return reply.code(204).send();
  });

  // ── Public, read-only (the token is the key) ──────────────

  type ViewedProject = { id: string; rootDiagramId: string | null; componentLinks: boolean };

  /** A project's levels, by title: what a read-only viewer needs to find its way. */
  const outline = async (project: Pick<ViewedProject, 'id' | 'rootDiagramId'>) => ({
    rootDiagramId: project.rootDiagramId,
    diagrams: (await getDiagramSummaries(project.id)).map((d) => ({
      id: d.id,
      title: d.title,
      parentDiagramId: d.parentDiagramId,
    })),
  });

  /** A diagram of a project someone may view, as it is right now (live room first). */
  const viewedDiagram = async (project: ViewedProject | null, diagramId: string | undefined) => {
    if (!project) return null;
    const id = diagramId || project.rootDiagramId;
    if (!id) return null;
    // Contents are read only if something is drawn (not for a revalidation)
    const diagram = await getDiagramMeta(id);
    if (!diagram || diagram.projectId !== project.id) return null;
    const live = loadedRoom(app.hocuspocus.documents, diagram.id);
    return {
      project,
      diagram,
      /** Changes whenever what would be drawn does (cheap: nothing is read or drawn). */
      version: `${lastChange(await getDiagramSummaries(project.id))}:${live ? sha1(Y.encodeStateVector(live)) : ''}`,
      elements: async () =>
        (
          (live ? readLiveElements(live) : await getDiagramElements(diagram.id)) as MavisElement[]
        ).filter((el) => !el.isDeleted),
    };
  };

  /** A diagram as the read-only viewer draws it: its shapes and nothing about anyone. */
  const forViewer = async (found: NonNullable<Awaited<ReturnType<typeof viewedDiagram>>>) => {
    const elements = await found.elements();
    // The links in components' panels, on their shapes (as in the editor)
    const links: Record<string, ModelLink[]> = found.project.componentLinks
      ? linksByShape(elements, await loadLinkedComponents(found.project.id))
      : {};
    return {
      id: found.diagram.id,
      title: found.diagram.title,
      renderMode: found.diagram.renderMode,
      viewBackgroundColor: found.diagram.viewBackgroundColor,
      elements,
      contents: await nestedContents(found.project.id, elements),
      links,
    };
  };

  // Rendered SVGs by what they show, oldest evicted first
  const svgCache = new Map<string, string>();
  let svgCacheBytes = 0;
  const remember = (key: string, svg: string) => {
    svgCache.set(key, svg);
    svgCacheBytes += svg.length;
    for (const [oldKey, old] of svgCache) {
      if (svgCacheBytes <= SVG_CACHE_BYTES || oldKey === key) break;
      svgCache.delete(oldKey);
      svgCacheBytes -= old.length;
    }
  };

  // ── A project's picture on the dashboard (signed in) ───────

  const thumbQuerySchema = z.object({
    theme: z.enum(['light', 'dark']).optional(),
    look: z.enum(['paper', 'board']).optional(),
  });
  app.get('/api/projects/:id/thumbnail', { preHandler: [requireAuth] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const query = thumbQuerySchema.safeParse(request.query ?? {});
    if (!query.success) return reply.code(400).send({ error: 'Invalid options' });
    if (!(await checkProjectAccess(id, request.user!.userId))) {
      return reply.code(404).send({ error: 'Project not found' });
    }
    // Its top level, as it is now (the live room first, as embeds do)
    const levels = await getDiagramSummaries(id);
    const top = levels.find((d) => d.parentDiagramId === null);
    if (!top) return reply.send({ svg: null });
    const live = loadedRoom(app.hocuspocus.documents, top.id);
    const theme = query.data.theme ?? 'light';
    const version = `${lastChange(levels)}:${live ? sha1(Y.encodeStateVector(live)) : ''}`;
    const look = query.data.look ?? 'paper';
    const key = ['thumb', RENDERER_ID, top.id, version, theme, look].join('|');
    let svg = svgCache.get(key);
    if (svg === undefined) {
      const elements = (
        (live ? readLiveElements(live) : await getDiagramElements(top.id)) as MavisElement[]
      ).filter((el) => !el.isDeleted);
      const contents = await nestedContents(id, elements);
      // An empty map has no picture (the card says it's empty)
      svg =
        elements.length === 0
          ? ''
          : renderSvgMarkup(elements, {
              theme,
              look,
              renderMode: 'clean',
              background: false,
              padding: 16,
              contentsOf: (d) => contents[d] ?? [],
              maxWidth: 560,
            });
      remember(key, svg);
    }
    return reply.header('Cache-Control', 'private, no-cache').send({ svg: svg || null });
  });

  const gone = (reply: FastifyReply) =>
    reply.code(404).send({ error: 'This embed is no longer available' });

  app.get('/api/embed/:token', { preHandler: [embedRateLimit] }, async (request, reply) => {
    const { token } = request.params as { token: string };
    const project = await resolveEmbed(token);
    if (!project) return gone(reply);
    return reply.header('Cache-Control', 'no-cache').send({
      project: { id: project.id, name: project.name },
      ...(await outline(project)),
    });
  });

  app.get(
    '/api/embed/:token/diagrams/:diagramId',
    { preHandler: [embedRateLimit] },
    async (request, reply) => {
      const { token, diagramId } = request.params as { token: string; diagramId: string };
      const found = await viewedDiagram(await resolveEmbed(token), diagramId);
      if (!found) return gone(reply);
      return reply.header('Cache-Control', 'no-cache').send({ diagram: await forViewer(found) });
    },
  );

  app.get('/api/embed/:token/svg', { preHandler: [embedRateLimit] }, async (request, reply) => {
    const { token } = request.params as { token: string };
    const query = svgQuerySchema.safeParse(request.query ?? {});
    if (!query.success) return reply.code(400).send({ error: 'Invalid options' });
    const found = await viewedDiagram(await resolveEmbed(token), query.data.d);
    if (!found) return gone(reply);
    const theme = query.data.theme ?? 'light';
    // Clean, as the editor shows a map (its hand-drawn look is each person's
    // own setting, not the diagram's), unless the image asks for sketchy
    const style = query.data.style ?? 'clean';
    // Known before drawing anything, so revalidations (GitHub's image proxy,
    // CDNs) and repeat fetches cost no rendering
    const look = query.data.look ?? 'paper';
    const key = [RENDERER_ID, found.diagram.id, found.version, theme, style, look].join('|');
    const etag = `"${sha1(key)}"`;
    if (request.headers['if-none-match'] === etag) return svgHeaders(reply, etag).code(304).send();
    let svg = svgCache.get(key);
    if (svg === undefined) {
      const elements = await found.elements();
      const contents = await nestedContents(found.project.id, elements);
      svg = renderSvgMarkup(elements, {
        contentsOf: (d) => contents[d] ?? [],
        theme,
        look,
        renderMode:
          style === 'sketchy' && elements.length <= SKETCHY_MAX_ELEMENTS ? style : 'clean',
        backgroundColor: found.diagram.viewBackgroundColor,
        maxWidth: SVG_MAX_WIDTH,
      });
      remember(key, svg);
    }
    return svgHeaders(reply, etag).send(svg);
  });

  // ── View-only share links, without an account ─────────────

  /** Why a link shows nothing (null: it does). Says nothing about the project. */
  const refusal = (reply: FastifyReply, status: 'account_required' | 'expired' | 'unknown') => {
    void reply.header('Cache-Control', 'no-store');
    if (status === 'expired') {
      return reply.code(410).send({
        code: 'expired',
        error: 'This link has expired. Ask whoever sent it for a new one.',
      });
    }
    if (status === 'account_required') {
      return reply.code(403).send({ code: status, error: 'Sign in to open this link' });
    }
    return reply.code(404).send({ code: 'unknown', error: 'This link no longer works' });
  };

  app.get('/api/share/:token', { preHandler: [viewLinkRateLimit] }, async (request, reply) => {
    const link = await resolveViewLink((request.params as { token: string }).token);
    if (link.status !== 'ok') return refusal(reply, link.status);
    return reply.header('Cache-Control', 'no-store').send({
      project: { name: link.project.name },
      ...(await outline(link.project)),
    });
  });

  app.get(
    '/api/share/:token/diagrams/:diagramId',
    { preHandler: [viewLinkRateLimit] },
    async (request, reply) => {
      const { token, diagramId } = request.params as { token: string; diagramId: string };
      const link = await resolveViewLink(token);
      if (link.status !== 'ok') return refusal(reply, link.status);
      // Whoever has the link sees the map as someone who can look at it does
      const found = await viewedDiagram({ ...link.project, componentLinks: true }, diagramId);
      if (!found) return refusal(reply, 'unknown');
      return reply.header('Cache-Control', 'no-store').send({ diagram: await forViewer(found) });
    },
  );
}
