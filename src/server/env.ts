import 'dotenv/config';

const rawMock = (process.env.IMMICH_MOCK ?? '').trim();
const immichUrl = (process.env.IMMICH_URL ?? '').trim().replace(/\/+$/, '');
const apiKey = (process.env.IMMICH_API_KEY ?? '').trim();

const hasCredentials = Boolean(immichUrl && apiKey);
const wantsMock = rawMock === '1' || rawMock === 'true';

export const env = {
  port: Number(process.env.PORT ?? 4827),
  /** Loopback by default; set HOST=0.0.0.0 only when you want LAN access. */
  host: process.env.HOST ?? '127.0.0.1',
  immichUrl,
  apiKey,
  dataDir: process.env.DATA_DIR ?? './data',
  /** Mock explicitly, or fall back to mock when credentials are missing. */
  mock: wantsMock || !hasCredentials,
  mockReason: wantsMock
    ? 'IMMICH_MOCK=1'
    : hasCredentials
      ? null
      : 'IMMICH_URL / IMMICH_API_KEY not set',
};
