import type { Recap } from '../shared/types';

export type YearsResponse = {
  years: number[];
  current: number;
};

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  const text = await res.text();
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    json = undefined;
  }
  if (!res.ok) {
    const body = json as { message?: string; error?: string } | undefined;
    throw new ApiError(
      res.status,
      body?.message ?? body?.error ?? `Request failed (${res.status})`,
    );
  }
  return json as T;
}

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    json = undefined;
  }
  if (!res.ok) {
    const payload = json as { message?: string; error?: string } | undefined;
    throw new ApiError(
      res.status,
      payload?.message ?? payload?.error ?? `Request failed (${res.status})`,
    );
  }
  return json as T;
}

export async function fetchYears(): Promise<YearsResponse> {
  return getJson<YearsResponse>('/api/years');
}

export async function fetchBackdrop(year: number, count: number): Promise<string[]> {
  const data = await getJson<{ ids: string[] }>(`/api/backdrop?year=${year}&n=${count}`);
  return data.ids;
}

export function fetchRecap(year: number, seed: number, refresh = false): Promise<Recap> {
  const params = new URLSearchParams({ year: String(year), seed: String(seed) });
  if (refresh) params.set('refresh', '1');
  return getJson<Recap>(`/api/recap?${params.toString()}`);
}

export type SharePayload = {
  recap: Recap;
  expiresAt: string;
};

export function fetchShare(token: string): Promise<SharePayload> {
  return getJson<SharePayload>(`/api/share/${encodeURIComponent(token)}`);
}

export type CreatedShare = {
  token: string;
  path: string;
  expiresAt: string;
};

export function createShare(year: number, seed: number, days: number): Promise<CreatedShare> {
  return postJson<CreatedShare>('/api/share', { year, seed, days });
}

export function saveHidden(
  year: number,
  seed: number,
  hidden: { assetIds: string[]; personIds: string[] },
): Promise<Recap> {
  return postJson<Recap>('/api/hidden', { year, seed, ...hidden });
}

export type SavedAlbum = {
  id: string;
  name: string;
  url?: string | null;
  count: number;
};

export function saveAlbum(year: number, seed: number): Promise<SavedAlbum> {
  return postJson<SavedAlbum>('/api/album', { year, seed });
}

export function assetUrl(id?: string): string | undefined {
  return id ? `/api/thumb/${encodeURIComponent(id)}` : undefined;
}

export function personUrl(id: string, name: string): string {
  return `/api/person/${encodeURIComponent(id)}/thumb?name=${encodeURIComponent(name)}`;
}

