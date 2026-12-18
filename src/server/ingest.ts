import type { SemanticBucket } from '../shared/types';
import { env } from './env';
import { fetchYearAssets } from './immich';
import { mockAssets } from './mock';
import { readAssets, writeAssets, type AssetsFile } from './store';
import { collectSemantics } from './semantics';

/**
 * Returns the asset index for a year, from disk when possible.
 * `refresh` forces a re-pull from Immich (or a re-gen in mock mode).
 */
export async function loadAssets(year: number, refresh = false): Promise<AssetsFile> {
  let file: AssetsFile | null = null;
  if (!refresh) {
    const cached = await readAssets(year);
    if (cached && Array.isArray(cached.assets)) {
      file = cached;
    }
  }

  if (!file) {
    const assets = env.mock ? mockAssets(year) : await fetchYearAssets(year);
    file = {
      year,
      fetchedAt: new Date().toISOString(),
      assets,
    };
  }

  if (!Array.isArray(file.semantics)) {
    let semantics: SemanticBucket[] = [];
    try {
      semantics = await collectSemantics(year, file.assets);
    } catch (error) {
      console.warn('[ingest] semantic enrichment failed', error);
    }
    file = { ...file, semantics };
    await writeAssets(file);
  }

  return file;
}
