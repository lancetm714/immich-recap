import type { StoredAsset, StoredPerson } from '../shared/types';
import { env } from './env';

type ImmichPerson = { id?: string; name?: string };

type ImmichAsset = {
  id: string;
  type?: string;
  isFavorite?: boolean;
  localDateTime?: string;
  fileCreatedAt?: string;
  originalFileName?: string;
  exifInfo?: {
    dateTimeOriginal?: string;
    make?: string;
    model?: string;
    city?: string;
    country?: string;
    latitude?: number;
    longitude?: number;
  };
  people?: ImmichPerson[];
};

type SearchResponse = {
  assets?: {
    total?: number;
    count?: number;
    items?: ImmichAsset[];
    nextPage?: string | null;
  };
};

function headers(): Record<string, string> {
  return {
    'x-api-key': env.apiKey,
    accept: 'application/json',
  };
}

function url(pathname: string): string {
  return `${env.immichUrl}${pathname}`;
}

export class ImmichError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'ImmichError';
  }
}

async function searchPage(body: Record<string, unknown>): Promise<SearchResponse> {
  const res = await fetch(url('/api/search/metadata'), {
    method: 'POST',
    headers: { ...headers(), 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(45_000),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(`Immich search failed (${res.status}): ${detail.slice(0, 200)}`);
  }
  return (await res.json()) as SearchResponse;
}

function mapAsset(item: ImmichAsset): StoredAsset {
  const exif = item.exifInfo ?? {};
  const people: StoredPerson[] = (item.people ?? [])
    .filter((person): person is Required<ImmichPerson> => Boolean(person?.id))
    .map((person) => ({ id: person.id, name: person.name ?? '' }));

  return {
    id: item.id,
    takenAt:
      exif.dateTimeOriginal ??
      item.localDateTime ??
      item.fileCreatedAt ??
      '',
    favorite: Boolean(item.isFavorite),
    make: exif.make || undefined,
    model: exif.model || undefined,
    city: exif.city || undefined,
    country: exif.country || undefined,
    lat: typeof exif.latitude === 'number' ? exif.latitude : undefined,
    lon: typeof exif.longitude === 'number' ? exif.longitude : undefined,
    people,
  };
}

/** Paginate one calendar year, month by month, to keep pages bounded. */
export async function fetchYearAssets(year: number): Promise<StoredAsset[]> {
  const seen = new Map<string, StoredAsset>();

  for (let month = 1; month <= 12; month += 1) {
    const after = new Date(Date.UTC(year, month - 1, 1)).toISOString();
    const before = new Date(Date.UTC(year, month, 1)).toISOString();
    let page = 1;

    for (;;) {
      const data = await searchPage({
        page,
        size: 1000,
        takenAfter: after,
        takenBefore: before,
        withExif: true,
        withPeople: true,
        order: 'asc',
      });

      const items = data.assets?.items ?? [];
      for (const item of items) {
        if (item.type && item.type !== 'IMAGE') continue;
        const asset = mapAsset(item);
        if (asset.takenAt) seen.set(asset.id, asset);
      }

      if (items.length < 1000) break;
      page += 1;
      if (page > 200) break;
    }
  }

  return [...seen.values()];
}

export async function fetchYears(): Promise<number[]> {
  try {
    const res = await fetch(url('/api/timeline/buckets?size=YEAR'), {
      headers: headers(),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error(String(res.status));
    const buckets = (await res.json()) as Array<{ timeBucket?: string; count?: number }>;
    const years = buckets
      .filter((bucket) => (bucket.count ?? 0) > 0)
      .map((bucket) => new Date(bucket.timeBucket ?? '').getUTCFullYear())
      .filter((value) => Number.isFinite(value) && value > 1900);
    const unique = [...new Set(years)].sort((a, b) => b - a);
    if (unique.length > 0) return unique;
  } catch {
    // fall through to a sensible default
  }

  const current = new Date().getFullYear();
  return [current, current - 1];
}

export type Binary = { contentType: string; body: Buffer };

async function binary(pathname: string): Promise<Binary> {
  const res = await fetch(url(pathname), {
    headers: headers(),
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`Immich media failed (${res.status})`);
  return {
    contentType: res.headers.get('content-type') ?? 'image/jpeg',
    body: Buffer.from(await res.arrayBuffer()),
  };
}

export function fetchThumbnail(id: string): Promise<Binary> {
  return binary(`/api/assets/${encodeURIComponent(id)}/thumbnail?size=preview`);
}

export function fetchPersonThumbnail(id: string): Promise<Binary> {
  return binary(`/api/people/${encodeURIComponent(id)}/thumbnail`);
}

export type SmartSearchItem = {
  id: string;
  type?: string;
};

export type SmartSearchOptions = {
  query?: string;
  queryAssetId?: string;
  size?: number;
  page?: number;
  takenAfter?: string;
  takenBefore?: string;
};

export async function smartSearch(options: SmartSearchOptions): Promise<SmartSearchItem[]> {
  const res = await fetch(url('/api/search/smart'), {
    method: 'POST',
    headers: { ...headers(), 'content-type': 'application/json' },
    body: JSON.stringify({ page: 1, size: 24, ...options }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new ImmichError(res.status, `Immich smart search failed (${res.status}): ${detail.slice(0, 160)}`);
  }
  const data = (await res.json()) as { assets?: { items?: SmartSearchItem[] } };
  return data.assets?.items ?? [];
}

export type CreatedAlbum = {
  id: string;
  albumName: string;
};

export async function createAlbum(
  albumName: string,
  description: string,
  assetIds: string[],
): Promise<CreatedAlbum> {
  const res = await fetch(url('/api/albums'), {
    method: 'POST',
    headers: { ...headers(), 'content-type': 'application/json' },
    body: JSON.stringify({ albumName, description, assetIds }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new ImmichError(res.status, `Immich album create failed (${res.status}): ${detail.slice(0, 200)}`);
  }
  return (await res.json()) as CreatedAlbum;
}
