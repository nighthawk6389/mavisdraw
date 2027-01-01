import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import {
  authorizeUrl,
  canSignIn,
  connectWithCode,
  connectWithToken,
  disconnect,
  getBoard,
  getBoardPart,
  getConnection,
  getPicture,
  isPart,
  listBoards,
  MiroError,
} from '../services/miroService.js';

const tokenSchema = z.object({
  token: z
    .string()
    .trim()
    // (Any token can be sent in a header, and nothing else can)
    .regex(/^[\x21-\x7e]{10,2000}$/),
});
const callbackSchema = z.object({
  code: z.string().min(1).max(2000),
  state: z.string().min(1).max(2000),
});
const boardSchema = z.object({ board: z.string().regex(/^[\w=-]{4,100}$/) });
const pageSchema = z.object({ cursor: z.string().min(1).max(4000).optional() });
const searchSchema = z.object({ query: z.string().trim().max(200).default('') });
const pictureSchema = z.object({ url: z.string().min(1).max(4000) });

/** Reading a person's own Miro boards, to bring them here. */
export async function miroRoutes(app: FastifyInstance): Promise<void> {
  type Answer = (request: FastifyRequest, reply: FastifyReply) => Promise<unknown>;
  const own = (answer: Answer) => ({
    preHandler: [requireAuth],
    handler: async (request: FastifyRequest, reply: FastifyReply) => {
      try {
        return await answer(request, reply);
      } catch (err) {
        if (err instanceof z.ZodError) {
          return reply.code(400).send({ error: 'That isn’t a Miro board.' });
        }
        if (!(err instanceof MiroError)) throw err;
        request.log.warn({ status: err.statusCode, reason: err.message }, 'Miro refused');
        if (err.retryAfter) void reply.header('Retry-After', String(err.retryAfter));
        return reply.code(err.statusCode).send({ error: err.message, retryAfter: err.retryAfter });
      }
    },
  });

  app.get(
    '/api/miro',
    own(async (request) => ({
      connection: await getConnection(request.user!.userId),
      signIn: canSignIn(),
    })),
  );

  app.post(
    '/api/miro/token',
    own(async (request) => {
      const given = tokenSchema.safeParse(request.body);
      if (!given.success) {
        throw new MiroError('That isn’t an access token. Copy it again, whole.', 400);
      }
      return { connection: await connectWithToken(request.user!.userId, given.data.token) };
    }),
  );

  app.get(
    '/api/miro/authorize',
    own(async (request) => ({ url: authorizeUrl(request.user!.userId) })),
  );

  app.post(
    '/api/miro/callback',
    own(async (request) => {
      const { code, state } = callbackSchema.parse(request.body);
      return { connection: await connectWithCode(request.user!.userId, code, state) };
    }),
  );

  app.delete(
    '/api/miro',
    own(async (request, reply) => {
      await disconnect(request.user!.userId);
      return reply.code(204).send();
    }),
  );

  app.get(
    '/api/miro/boards',
    own(async (request) => {
      const { query } = searchSchema.parse(request.query);
      return { boards: await listBoards(request.user!.userId, query) };
    }),
  );

  app.get(
    '/api/miro/boards/:board',
    own(async (request) => {
      const { board } = boardSchema.parse(request.params);
      return { board: await getBoard(request.user!.userId, board) };
    }),
  );

  app.get(
    '/api/miro/boards/:board/picture',
    own(async (request, reply) => {
      const { board } = boardSchema.parse(request.params);
      const { url } = pictureSchema.parse(request.query);
      const { type, bytes } = await getPicture(request.user!.userId, board, url);
      // (Someone else's picture, on our address: never a page of ours)
      return reply
        .header('Content-Type', type)
        .header('X-Content-Type-Options', 'nosniff')
        .header('Content-Disposition', 'attachment')
        .header('Cache-Control', 'private, no-store')
        .send(bytes);
    }),
  );

  app.get(
    '/api/miro/boards/:board/:part',
    own(async (request) => {
      const { board } = boardSchema.parse(request.params);
      const { part } = request.params as { part: string };
      const { cursor } = pageSchema.parse(request.query);
      if (!isPart(part)) throw new MiroError('There’s no such part of a board.', 404);
      return getBoardPart(request.user!.userId, board, part, cursor);
    }),
  );
}
