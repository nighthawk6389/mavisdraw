import type { FastifyInstance } from 'fastify';
import { and, eq } from 'drizzle-orm';
import { nanoid } from 'nanoid';
import { z } from 'zod';
import { addTechnologiesToYaml, RULES_FILE, type TechnologyRule } from '@mavisdraw/compat/repo';
import { requireAuth } from '../middleware/auth.js';
import { db } from '../db/client.js';
import { repoInvestigations } from '../db/schema.js';
import { checkProjectAccess } from '../services/diagramService.js';
import { isAgentConfigured } from '../services/agentService.js';
import {
  InvestigationError,
  latestInvestigation,
  prepareInvestigation,
  runInvestigation,
  setFindingStatus,
  type InvestigationEvent,
} from '../services/investigation.js';
import type { Finding } from '../services/investigationTools.js';
import {
  GitHubError,
  getFileWithSha,
  getRepoInfo,
  getTokenForHost,
  openFilePullRequest,
} from '../services/githubService.js';
import { linkedRepositories } from '../services/agentRepos.js';
import { config } from '../config.js';

/** One investigation at a time per person, and a few an hour (each is many model turns). */
const PER_HOUR = parseInt(process.env.INVESTIGATIONS_PER_HOUR ?? '6', 10);
const running = new Set<string>();
const recent = new Map<string, number[]>();

function allowRun(userId: string): string | null {
  if (running.has(userId)) return 'You already have an investigation running.';
  const now = Date.now();
  const window = (recent.get(userId) ?? []).filter((t) => now - t < 3600_000);
  recent.set(userId, window);
  if (window.length >= PER_HOUR)
    return `That’s ${PER_HOUR} investigations this hour: try again later.`;
  window.push(now);
  return null;
}

const canEdit = (access: string | null) => !!access && access !== 'viewer';

export async function investigationRoutes(app: FastifyInstance): Promise<void> {
  // Start one; its progress and findings stream back as newline-delimited JSON
  app.post(
    '/api/projects/:id/investigations',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const body = z
        .object({ crossRepo: z.boolean().default(false) })
        .safeParse(request.body ?? {});
      if (!body.success) return reply.code(400).send({ error: 'Validation failed' });
      const userId = request.user!.userId;
      if (!canEdit(await checkProjectAccess(id, userId))) {
        return reply.code(403).send({ error: 'Only editors can run an investigation' });
      }
      if (!isAgentConfigured()) {
        return reply.code(503).send({ error: 'AI is not configured on this server' });
      }
      let prepared;
      try {
        prepared = await prepareInvestigation(id, userId, body.data.crossRepo);
      } catch (err) {
        if (err instanceof InvestigationError) {
          return reply.code(err.statusCode).send({ error: err.message });
        }
        throw err;
      }
      const refused = allowRun(userId);
      if (refused) return reply.code(429).send({ error: refused });

      // Stop (and stop paying) when the person closes the panel or the tab
      const abort = new AbortController();
      request.raw.on('close', () => abort.abort());

      reply.hijack();
      const headers: Record<string, string> = {
        'content-type': 'application/x-ndjson; charset=utf-8',
        'cache-control': 'no-cache',
        'x-accel-buffering': 'no',
      };
      const origin = request.headers.origin;
      if (origin && origin === config.corsOrigin) {
        headers['access-control-allow-origin'] = origin;
        headers['access-control-allow-credentials'] = 'true';
        headers['vary'] = 'Origin';
      }
      reply.raw.writeHead(200, headers);
      const emit = (e: InvestigationEvent) => {
        if (!reply.raw.writableEnded) reply.raw.write(`${JSON.stringify(e)}\n`);
      };
      running.add(userId);
      try {
        await runInvestigation(prepared, emit, abort.signal);
      } catch (err) {
        request.log.error({ err }, 'Investigation failed');
        emit({
          type: 'finished',
          status: 'failed',
          summary: null,
          error: 'The investigation failed.',
        });
      } finally {
        running.delete(userId);
        reply.raw.end();
      }
    },
  );

  // The latest one, with its findings (anyone who can open the project)
  app.get(
    '/api/projects/:id/investigations/latest',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      if (!(await checkProjectAccess(id, request.user!.userId))) {
        return reply.code(404).send({ error: 'Project not found' });
      }
      return reply.send({ investigation: await latestInvestigation(id) });
    },
  );

  // A finding added to the map, dismissed, or back to new
  app.patch(
    '/api/projects/:id/investigations/:investigationId/findings/:index',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const { id, investigationId, index } = request.params as {
        id: string;
        investigationId: string;
        index: string;
      };
      const body = z
        .object({ status: z.enum(['accepted', 'dismissed', 'new']) })
        .safeParse(request.body ?? {});
      const at = Number(index);
      if (!body.success || !Number.isInteger(at) || at < 0) {
        return reply.code(400).send({ error: 'Validation failed' });
      }
      if (!canEdit(await checkProjectAccess(id, request.user!.userId))) {
        return reply.code(403).send({ error: 'Access denied' });
      }
      const finding = await setFindingStatus(id, investigationId, at, body.data.status);
      if (!finding) return reply.code(404).send({ error: 'Finding not found' });
      return reply.send({ finding });
    },
  );

  // Teach the repository what was learned: a pull request adding the
  // findings' rules to .mavisdraw/topology.yml, opened with the person's own
  // GitHub access (they need push rights; the repository's team reviews it)
  app.post(
    '/api/projects/:id/investigations/:investigationId/rules-pr',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const { id, investigationId } = request.params as { id: string; investigationId: string };
      const body = z
        .object({ findings: z.array(z.number().int().min(0)).min(1).max(50) })
        .safeParse(request.body ?? {});
      if (!body.success) return reply.code(400).send({ error: 'Validation failed' });
      const userId = request.user!.userId;
      if (!canEdit(await checkProjectAccess(id, userId))) {
        return reply.code(403).send({ error: 'Access denied' });
      }
      const row = await db.query.repoInvestigations.findFirst({
        where: and(
          eq(repoInvestigations.id, investigationId),
          eq(repoInvestigations.projectId, id),
        ),
      });
      if (!row) return reply.code(404).send({ error: 'Investigation not found' });
      const findings = row.findings as Finding[];
      // The rules come from what was stored, never from the request
      const rules = new Map<string, TechnologyRule>();
      for (const i of body.data.findings) {
        const rule = findings[i]?.rule;
        if (rule) rules.set(rule.id, rule);
      }
      if (rules.size === 0) return reply.code(400).send({ error: 'Those findings have no rules' });

      const [owner, repo] = row.repository.split('/');
      const link = (await linkedRepositories(id)).find(
        (r) => `${r.owner}/${r.repo}`.toLowerCase() === row.repository.toLowerCase(),
      );
      const token = link ? await getTokenForHost(userId, link.host) : null;
      if (!token) {
        return reply
          .code(400)
          .send({
            error: `Connect your GitHub account to open a pull request on ${row.repository}`,
          });
      }
      try {
        const info = await getRepoInfo(token.accessToken, owner, repo, token.enterpriseUrl);
        if (!info.push) {
          return reply.code(403).send({
            error: `Your GitHub account can’t push to ${row.repository}: copy the rules and send them to its team instead`,
          });
        }
        const existing = await getFileWithSha(
          token.accessToken,
          owner,
          repo,
          RULES_FILE,
          info.defaultBranch,
          token.enterpriseUrl,
        );
        let content: string;
        try {
          content = addTechnologiesToYaml(existing?.content ?? null, Array.from(rules.values()));
        } catch (err) {
          return reply.code(409).send({ error: err instanceof Error ? err.message : String(err) });
        }
        const names = Array.from(rules.values()).map((r) => r.name);
        const pr = await openFilePullRequest(
          token.accessToken,
          owner,
          repo,
          {
            base: info.defaultBranch,
            branch: `mavisdraw/topology-${nanoid(8)
              .toLowerCase()
              .replace(/[^a-z0-9]/g, 'x')}`,
            path: RULES_FILE,
            content,
            sha: existing?.sha ?? null,
            message: `Teach MavisDraw to recognise ${names.join(', ')}`,
            title: `Teach MavisDraw to recognise ${names.join(', ')}`,
            body: [
              `An architecture investigation in MavisDraw found what these are; with these rules, maps and pull request checks recognise them without one.`,
              '',
              ...Array.from(rules.values()).map(
                (r) =>
                  `- **${r.name}** (${r.kind}): ${[
                    ...(r.packages ?? []),
                    ...(r.images ?? []),
                    ...(r.env ?? []),
                    ...(r.schemes ?? []).map((s) => `${s}://`),
                  ]
                    .map((p) => `\`${p.replace(/`/g, '')}\``)
                    .join(', ')}`,
              ),
              '',
              'See docs/topology.md in MavisDraw for the format.',
            ].join('\n'),
          },
          token.enterpriseUrl,
        );
        return reply.send({ url: pr.url, number: pr.number });
      } catch (err) {
        if (err instanceof GitHubError) {
          return reply
            .code(err.statusCode === 404 ? 404 : 502)
            .send({ error: `GitHub: ${err.message}` });
        }
        throw err;
      }
    },
  );
}
