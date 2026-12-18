import type { HiddenSet, SemanticBucket, StoredAsset } from '../shared/types';
import { readHiddenFile, writeHiddenFile } from './store';

export function normalizeHidden(value?: Partial<HiddenSet>): HiddenSet {
  return {
    assetIds: [...new Set(value?.assetIds ?? [])].sort(),
    personIds: [...new Set(value?.personIds ?? [])].sort(),
  };
}

export function sameHidden(a: HiddenSet, b: HiddenSet): boolean {
  return JSON.stringify(normalizeHidden(a)) === JSON.stringify(normalizeHidden(b));
}

export async function getHidden(year: number): Promise<HiddenSet> {
  const file = await readHiddenFile();
  return normalizeHidden(file[String(year)]);
}

export async function setHidden(year: number, next: HiddenSet): Promise<HiddenSet> {
  const file = await readHiddenFile();
  const clean = normalizeHidden(next);
  if (clean.assetIds.length === 0 && clean.personIds.length === 0) {
    delete file[String(year)];
  } else {
    file[String(year)] = clean;
  }
  await writeHiddenFile(file);
  return clean;
}

export function applyHidden(assets: StoredAsset[], hidden: HiddenSet): StoredAsset[] {
  if (hidden.assetIds.length === 0 && hidden.personIds.length === 0) return assets;
  const assetIds = new Set(hidden.assetIds);
  const personIds = new Set(hidden.personIds);
  return assets
    .filter((asset) => !assetIds.has(asset.id))
    .map((asset) =>
      personIds.size === 0
        ? asset
        : { ...asset, people: asset.people.filter((person) => !personIds.has(person.id)) },
    );
}

export function applyHiddenSemantics(
  buckets: SemanticBucket[],
  hidden: HiddenSet,
): SemanticBucket[] {
  if (hidden.assetIds.length === 0) return buckets;
  const assetIds = new Set(hidden.assetIds);
  return buckets
    .map((bucket) => {
      const kept = bucket.assetIds.filter((id) => !assetIds.has(id));
      const removed = bucket.assetIds.length - kept.length;
      return { ...bucket, assetIds: kept, count: Math.max(0, bucket.count - removed) };
    })
    .filter((bucket) => bucket.assetIds.length > 0);
}
