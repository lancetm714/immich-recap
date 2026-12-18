import type { SemanticBucket, StoredAsset } from '../shared/types';
import { env } from './env';
import { smartSearch } from './immich';
import { hashString } from './recap/random';

type Category = { slug: string; label: string; query: string };

/**
 * Broad, forgiving categories. Labels are intentionally looser than the query
 * so the nearest-neighbour results still read true if the library is thin.
 */
export const SEMANTIC_CATEGORIES: Category[] = [
  { slug: 'food', label: 'Food', query: 'food' },
  { slug: 'water', label: 'By the water', query: 'beach' },
  { slug: 'music', label: 'Live music', query: 'concert' },
  { slug: 'winter', label: 'Winter light', query: 'winter' },
  { slug: 'museum', label: 'Art & museums', query: 'museum' },
  { slug: 'mountains', label: 'High places', query: 'mountains' },
  { slug: 'sunset', label: 'Golden hours', query: 'sunset' },
  { slug: 'sports', label: 'Game on', query: 'sports' },
  { slug: 'waterfall', label: 'Flowing water', query: 'waterfall' },
  { slug: 'flowers', label: 'In bloom', query: 'flowers' },
  { slug: 'city', label: 'City life', query: 'city' },
  { slug: 'animals', label: 'Animals', query: 'animals' },
];

const SAMPLE = 24;
const MIN_HITS = 8;
const CONCURRENCY = 3;

async function mapLimit<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  async function worker(): Promise<void> {
    for (;;) {
      const index = next;
      next += 1;
      if (index >= items.length) return;
      results[index] = await fn(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

/**
 * Smart search always fills the requested page, even for nonsense. To decide
 * whether a category is actually present, measure how much its top hits agree
 * with an image-similarity search anchored on its own top, middle and last
 * results. Coherent categories score high; arbitrary neighbours score low.
 */
async function scoreCategory(
  category: Category,
  yearIds: Set<string>,
  takenAfter: string,
  takenBefore: string,
): Promise<SemanticBucket | null> {
  const filter = { takenAfter, takenBefore };
  const hits = await smartSearch({ query: category.query, size: SAMPLE, ...filter });
  const ids = [...new Set(hits.map((item) => item.id))].filter((id) => yearIds.has(id));
  if (ids.length < MIN_HITS) return null;

  const anchors = [ids[0], ids[Math.floor(ids.length / 2)], ids[ids.length - 1]];
  let total = 0;
  for (const anchor of anchors) {
    const similar = await smartSearch({ queryAssetId: anchor, size: SAMPLE, ...filter });
    const set = new Set(similar.map((item) => item.id));
    total += ids.filter((id) => set.has(id)).length / ids.length;
  }
  const coherence = total / anchors.length;

  return {
    slug: category.slug,
    label: category.label,
    query: category.query,
    coherence: Math.round(coherence * 100) / 100,
    count: ids.length,
    assetIds: ids,
  };
}

function mockSemantics(assets: StoredAsset[]): SemanticBucket[] {
  return SEMANTIC_CATEGORIES.map((category) => {
    const ids = assets
      .filter((asset) => hashString(`${category.slug}:${asset.id}`) % 100 < 16)
      .slice(0, SAMPLE)
      .map((asset) => asset.id);
    return {
      slug: category.slug,
      label: category.label,
      query: category.query,
      coherence: 0.3 + (hashString(category.slug) % 40) / 100,
      count: ids.length,
      assetIds: ids,
    };
  }).filter((bucket) => bucket.assetIds.length >= MIN_HITS);
}

export async function collectSemantics(year: number, assets: StoredAsset[]): Promise<SemanticBucket[]> {
  if (assets.length === 0) return [];
  if (env.mock) return mockSemantics(assets);

  const yearIds = new Set(assets.map((asset) => asset.id));
  const takenAfter = new Date(Date.UTC(year, 0, 1)).toISOString();
  const takenBefore = new Date(Date.UTC(year + 1, 0, 1)).toISOString();

  const buckets = await mapLimit(SEMANTIC_CATEGORIES, CONCURRENCY, async (category) => {
    try {
      return await scoreCategory(category, yearIds, takenAfter, takenBefore);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.warn(`[semantics] ${category.slug} skipped: ${message}`);
      return null;
    }
  });

  return buckets.filter((bucket): bucket is SemanticBucket => bucket !== null);
}
