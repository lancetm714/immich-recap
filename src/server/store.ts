import path from 'node:path';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import type { HiddenSet, Recap, SemanticBucket, StoredAsset } from '../shared/types';
import { env } from './env';
import { hashString } from './recap/random';

const dir = path.resolve(process.cwd(), env.dataDir);
/** Keep mock caches and different Immich servers from sharing an index. */
const sourceKey = env.mock
  ? 'mock'
  : `immich-${hashString(env.immichUrl).toString(36)}`;

async function ensureDir(): Promise<void> {
  await mkdir(dir, { recursive: true });
}

async function readJson<T>(file: string): Promise<T | null> {
  try {
    const raw = await readFile(file, 'utf8');
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

async function writeJson(file: string, data: unknown): Promise<void> {
  await ensureDir();
  const tmp = `${file}.tmp`;
  await writeFile(tmp, JSON.stringify(data));
  try {
    await rename(tmp, file);
  } catch {
    // Windows can refuse rename-over-existing in some cases; fall back.
    await writeFile(file, JSON.stringify(data));
  }
}

function assetsPath(year: number): string {
  return path.join(dir, `assets-${sourceKey}-${year}.json`);
}

function recapPath(year: number, seed: number): string {
  return path.join(dir, `recap-${sourceKey}-${year}-${seed}.json`);
}

export type AssetsFile = {
  year: number;
  fetchedAt: string;
  assets: StoredAsset[];
  semantics?: SemanticBucket[];
};

export function readAssets(year: number): Promise<AssetsFile | null> {
  return readJson<AssetsFile>(assetsPath(year));
}

export function writeAssets(file: AssetsFile): Promise<void> {
  return writeJson(assetsPath(file.year), file);
}

export function readRecap(year: number, seed: number): Promise<Recap | null> {
  return readJson<Recap>(recapPath(year, seed));
}

export function writeRecap(recap: Recap): Promise<void> {
  return writeJson(recapPath(recap.year, recap.seed), recap);
}

export type HiddenFile = Record<string, HiddenSet>;

export async function readHiddenFile(): Promise<HiddenFile> {
  return (await readJson<HiddenFile>(path.join(dir, 'hidden.json'))) ?? {};
}

export async function writeHiddenFile(file: HiddenFile): Promise<void> {
  await writeJson(path.join(dir, 'hidden.json'), file);
}
