import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import type { Recap } from '../shared/types';
import { env } from './env';

export type ShareRecord = {
  token: string;
  createdAt: string;
  expiresAt: string;
  /** Immutable snapshot: later library changes do not alter an existing link. */
  recap: Recap;
  assetIds: string[];
  personIds: string[];
};

export type ShareSummary = {
  token: string;
  year: number;
  seed: number;
  createdAt: string;
  expiresAt: string;
};

const dir = path.resolve(process.cwd(), env.dataDir);
const file = path.join(dir, 'shares.json');

let chain: Promise<void> = Promise.resolve();

function withLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = chain.then(fn, fn);
  chain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

async function readAll(): Promise<ShareRecord[]> {
  try {
    const raw = await readFile(file, 'utf8');
    const data = JSON.parse(raw) as unknown;
    if (Array.isArray(data)) return data as ShareRecord[];
    if (data && typeof data === 'object' && Array.isArray((data as { shares?: unknown }).shares)) {
      return (data as { shares: ShareRecord[] }).shares;
    }
    return [];
  } catch {
    return [];
  }
}

async function writeAll(records: ShareRecord[]): Promise<void> {
  await mkdir(dir, { recursive: true });
  const tmp = `${file}.tmp`;
  const payload = JSON.stringify(records);
  await writeFile(tmp, payload);
  try {
    await rename(tmp, file);
  } catch {
    await writeFile(file, payload);
  }
}

function isExpired(record: ShareRecord): boolean {
  return Date.parse(record.expiresAt) <= Date.now();
}

function collectIds(recap: Recap): { assetIds: string[]; personIds: string[] } {
  const assetIds = new Set<string>();
  const personIds = new Set<string>();

  for (const card of recap.cards) {
    if ('assetId' in card && card.assetId) assetIds.add(card.assetId);
    if (card.kind === 'people') {
      for (const person of card.people) personIds.add(person.id);
    }
    if (card.kind === 'duo') {
      personIds.add(card.a.id);
      personIds.add(card.b.id);
      for (const id of card.assetIds) assetIds.add(id);
    }
    if (card.kind === 'semantic') {
      for (const id of card.assetIds) assetIds.add(id);
    }
  }

  for (const id of recap.backdrop) assetIds.add(id);

  return { assetIds: [...assetIds], personIds: [...personIds] };
}

export async function createShare(recap: Recap, days: number): Promise<ShareRecord> {
  const safeDays = Math.min(365, Math.max(1, Math.trunc(days) || 30));
  const now = new Date();
  const record: ShareRecord = {
    token: randomBytes(24).toString('base64url'),
    createdAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + safeDays * 86_400_000).toISOString(),
    recap: { ...recap, highlights: [] },
    ...collectIds(recap),
  };

  await withLock(async () => {
    const records = (await readAll()).filter((entry) => !isExpired(entry));
    records.push(record);
    await writeAll(records);
  });

  return record;
}

export async function findShare(
  token: string,
): Promise<{ record: ShareRecord | null; expired: boolean }> {
  return withLock(async () => {
    const records = await readAll();
    const record = records.find((entry) => entry.token === token);
    if (!record) return { record: null, expired: false };

    if (isExpired(record)) {
      await writeAll(records.filter((entry) => entry.token !== token));
      return { record: null, expired: true };
    }
    return { record, expired: false };
  });
}

export async function revokeShare(token: string): Promise<boolean> {
  return withLock(async () => {
    const records = await readAll();
    const next = records.filter((entry) => entry.token !== token);
    if (next.length === records.length) return false;
    await writeAll(next);
    return true;
  });
}

export async function listShares(): Promise<ShareSummary[]> {
  return withLock(async () => {
    const records = await readAll();
    const active = records.filter((entry) => !isExpired(entry));
    if (active.length !== records.length) await writeAll(active);
    return active.map((entry) => ({
      token: entry.token,
      year: entry.recap.year,
      seed: entry.recap.seed,
      createdAt: entry.createdAt,
      expiresAt: entry.expiresAt,
    }));
  });
}
