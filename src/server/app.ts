import path from 'node:path';
import { existsSync } from 'node:fs';
import Fastify, {
  type FastifyInstance,
  type FastifyReply,
  type FastifyRequest,
} from 'fastify';
import fastifyStatic from '@fastify/static';
import type { Recap } from '../shared/types';
import { env } from './env';
import { loadAssets } from './ingest';
import { buildRecap, RECAP_ENGINE_VERSION } from './recap/engine';
import { readRecap, writeRecap } from './store';
import {
  createAlbum,
  fetchPersonThumbnail,
  fetchThumbnail,
  fetchYears,
  ImmichError,
} from './immich';
import { mockPersonThumbnail, mockThumbnail } from './mock';
import { createShare, findShare, listShares, revokeShare } from './shares';
import {
  applyHidden,
  applyHiddenSemantics,
  getHidden,
  normalizeHidden,
  sameHidden,
  setHidden,
} from './hidden';

const CURRENT_YEAR = new Date().getFullYear();
const MIN_YEAR = 1900;
const MAX_YEAR = 2100;

function clampYear(value: number): number {
  if (!Number.isFinite(value)) return CURRENT_YEAR;
  return Math.min(MAX_YEAR, Math.max(MIN_YEAR, Math.trunc(value)));
}

function clampSeed(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.trunc(value)) : 0;
}

function clampDays(value: number): number {
  return Math.min(365, Math.max(1, Math.trunc(value) || 30));
}

async function availableYears(): Promise<number[]> {
  if (env.mock) {
    return Array.from({ length: 5 }, (_, i) => CURRENT_YEAR - i);
  }
  return fetchYears();
}

async function getRecap(year: number, seed: number, refresh: boolean): Promise<Recap> {
  const source = await loadAssets(year, refresh);
  const hidden = await getHidden(year);

  if (!refresh) {
    const cached = await readRecap(year, seed);
    if (
      cached &&
      cached.sourceFetchedAt === source.fetchedAt &&
      cached.engineVersion === RECAP_ENGINE_VERSION &&
      sameHidden(cached.hidden ?? normalizeHidden(), hidden)
    ) {
      return cached;
    }
  }

  const recap = buildRecap(
    year,
    seed,
    applyHidden(source.assets, hidden),
    source.fetchedAt,
    applyHiddenSemantics(source.semantics ?? [], hidden),
    hidden,
  );
  await writeRecap(recap);
  return recap;
}

async function sendThumbnail(
  request: FastifyRequest,
  reply: FastifyReply,
  id: string,
): Promise<FastifyReply> {
  reply.header('cache-control', 'public, max-age=86400');

  if (env.mock) {
    return reply.type('image/svg+xml').send(mockThumbnail(id));
  }

  try {
    const image = await fetchThumbnail(id);
    return reply.type(image.contentType).send(image.body);
  } catch (error) {
    request.log.warn({ err: error, id }, 'thumbnail fetch failed, using placeholder');
    return reply.type('image/svg+xml').send(mockThumbnail(id));
  }
}

async function sendPersonThumbnail(
  request: FastifyRequest,
  reply: FastifyReply,
  id: string,
  name: string,
): Promise<FastifyReply> {
  reply.header('cache-control', 'public, max-age=86400');

  if (env.mock) {
    return reply.type('image/svg+xml').send(mockPersonThumbnail(id, name));
  }

  try {
    const image = await fetchPersonThumbnail(id);
    return reply.type(image.contentType).send(image.body);
  } catch {
    return reply.type('image/svg+xml').send(mockPersonThumbnail(id, name));
  }
}

export async function buildApp(): Promise<FastifyInstance> {
  const app = Fastify({ logger: { level: 'info' } });

  app.addHook('onSend', async (_request, reply, payload) => {
    reply.header('referrer-policy', 'no-referrer');
    reply.header('x-content-type-options', 'nosniff');
    reply.header('x-frame-options', 'SAMEORIGIN');
    reply.header('x-robots-tag', 'noindex, nofollow');
    reply.header(
      'content-security-policy',
      "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'self'",
    );
    return payload;
  });

  app.get('/api/health', async () => ({
    ok: true,
    mode: env.mock ? 'mock' : 'immich',
    ...(env.mock && env.mockReason ? { reason: env.mockReason } : {}),
  }));

  app.get('/api/years', async () => {
    const years = await availableYears();
    return { years, current: CURRENT_YEAR };
  });

  app.get('/api/recap', async (request) => {
    const query = request.query as { year?: string; seed?: string; refresh?: string };
    const year = clampYear(Number(query.year ?? CURRENT_YEAR));
    const seed = clampSeed(Number(query.seed ?? 0));
    const refresh = query.refresh === '1' || query.refresh === 'true';
    return getRecap(year, seed, refresh);
  });

  app.get('/api/backdrop', async (request) => {
    const query = request.query as { year?: string; n?: string };
    const year = clampYear(Number(query.year ?? CURRENT_YEAR));
    const count = Math.min(40, Math.max(4, Math.trunc(Number(query.n ?? 16)) || 16));
    const { assets } = await loadAssets(year);
    const ids = applyHidden(assets, await getHidden(year)).map((asset) => asset.id);
    for (let i = ids.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }
    return { ids: ids.slice(0, count) };
  });

  // ---------- Hide photos and people ----------

  app.post('/api/hidden', async (request, reply) => {
    const body = (request.body ?? {}) as {
      year?: unknown;
      seed?: unknown;
      assetIds?: unknown;
      personIds?: unknown;
    };
    const year = clampYear(Number(body.year ?? CURRENT_YEAR));
    const seed = clampSeed(Number(body.seed ?? 0));
    const ids = (value: unknown): string[] =>
      Array.isArray(value)
        ? value.filter((entry): entry is string => typeof entry === 'string' && entry.length > 0 && entry.length <= 200).slice(0, 2000)
        : [];

    if (!Array.isArray(body.assetIds) && !Array.isArray(body.personIds)) {
      return reply.code(400).send({ error: 'invalid', message: 'Send assetIds and/or personIds.' });
    }

    await setHidden(year, { assetIds: ids(body.assetIds), personIds: ids(body.personIds) });
    return getRecap(year, seed, false);
  });

  // ---------- Share links ----------

  app.post('/api/share', async (request) => {
    const body = (request.body ?? {}) as { year?: unknown; seed?: unknown; days?: unknown };
    const year = clampYear(Number(body.year ?? CURRENT_YEAR));
    const seed = clampSeed(Number(body.seed ?? 0));
    const days = clampDays(Number(body.days ?? 30));
    const recap = await getRecap(year, seed, false);
    const share = await createShare(recap, days);
    return {
      token: share.token,
      path: `/s/${share.token}`,
      expiresAt: share.expiresAt,
    };
  });

  app.get('/api/shares', async () => ({ shares: await listShares() }));

  app.get('/api/share/:token', async (request, reply) => {
    const { token } = request.params as { token: string };
    const { record, expired } = await findShare(token);
    if (!record) {
      return reply
        .code(expired ? 410 : 404)
        .send({ error: expired ? 'expired' : 'not_found' });
    }
    reply.header('cache-control', 'no-store');
    return { recap: record.recap, expiresAt: record.expiresAt };
  });

  app.delete('/api/share/:token', async (request, reply) => {
    const { token } = request.params as { token: string };
    const removed = await revokeShare(token);
    if (!removed) return reply.code(404).send({ error: 'not_found' });
    return { ok: true };
  });

  app.get('/api/share/:token/thumb/:id', async (request, reply) => {
    const { token, id } = request.params as { token: string; id: string };
    const { record, expired } = await findShare(token);
    if (!record) {
      return reply
        .code(expired ? 410 : 404)
        .send({ error: expired ? 'expired' : 'not_found' });
    }
    if (!record.assetIds.includes(id)) {
      return reply.code(404).send({ error: 'not_found' });
    }
    return sendThumbnail(request, reply, id);
  });

  app.get('/api/share/:token/person/:id/thumb', async (request, reply) => {
    const { token, id } = request.params as { token: string; id: string };
    const { name } = request.query as { name?: string };
    const { record, expired } = await findShare(token);
    if (!record) {
      return reply
        .code(expired ? 410 : 404)
        .send({ error: expired ? 'expired' : 'not_found' });
    }
    if (!record.personIds.includes(id)) {
      return reply.code(404).send({ error: 'not_found' });
    }
    return sendPersonThumbnail(request, reply, id, name ?? '?');
  });

  // ---------- Save to Immich ----------

  app.post('/api/album', async (request, reply) => {
    const body = (request.body ?? {}) as {
      year?: unknown;
      seed?: unknown;
      dryRun?: unknown;
    };
    const year = clampYear(Number(body.year ?? CURRENT_YEAR));
    const seed = clampSeed(Number(body.seed ?? 0));
    const recap = await getRecap(year, seed, false);
    const assetIds = recap.highlights;
    const name = `Recap ${recap.year}`;

    if (assetIds.length === 0) {
      return reply.code(400).send({ error: 'empty', message: 'No highlights to save.' });
    }

    if (body.dryRun === true) {
      return {
        ok: true,
        name,
        count: assetIds.length,
        permissions: ['album.create', 'albumAsset.create'],
      };
    }

    if (env.mock) {
      return { id: 'mock-album', name, url: null, count: assetIds.length };
    }

    try {
      const album = await createAlbum(
        name,
        `Highlights from your ${recap.year} Immich Recap.`,
        assetIds,
      );
      return {
        id: album.id,
        name: album.albumName ?? name,
        url: `${env.immichUrl}/albums/${album.id}`,
        count: assetIds.length,
      };
    } catch (error) {
      if (error instanceof ImmichError && error.status === 403) {
        return reply.code(403).send({
          error: 'permission',
          message:
            'Your Immich API key needs album.create (and albumAsset.create) to save an album.',
        });
      }
      throw error;
    }
  });

  // ---------- Media ----------

  app.get('/api/thumb/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    return sendThumbnail(request, reply, id);
  });

  app.get('/api/person/:id/thumb', async (request, reply) => {
    const { id } = request.params as { id: string };
    const { name } = request.query as { name?: string };
    return sendPersonThumbnail(request, reply, id, name ?? '?');
  });

  const webDir = path.resolve(process.cwd(), 'dist/web');
  const hasWebBuild = existsSync(path.join(webDir, 'index.html'));

  if (hasWebBuild) {
    await app.register(fastifyStatic, { root: webDir, prefix: '/' });
    app.setNotFoundHandler((request, reply) => {
      if (request.url.startsWith('/api')) {
        return reply.code(404).send({ error: 'Not found' });
      }
      return reply.sendFile('index.html');
    });
  } else {
    app.get('/', async () => ({
      ok: true,
      message: 'Web build not found. Run `npm run dev` (Vite at :5173) or `npm run build` first.',
    }));
  }

  return app;
}
