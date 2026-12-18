/**
 * Read-only contract probe for a real Immich server.
 *
 * Verifies the endpoints and fields this companion depends on, without
 * modifying anything. Reads IMMICH_URL + IMMICH_API_KEY from .env or the
 * environment.
 *
 * Usage:
 *   npm run probe:immich
 *   npm run probe:immich -- 2024
 */

import 'dotenv/config';

const base = (process.env.IMMICH_URL ?? '').trim().replace(/\/+$/, '');
const key = (process.env.IMMICH_API_KEY ?? '').trim();
const requestedYear = Number(process.argv[2]);
const year = Number.isInteger(requestedYear) ? requestedYear : new Date().getFullYear();

let passed = 0;
let failed = 0;

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function headers(json = false) {
  return {
    'x-api-key': key,
    accept: json ? 'application/json' : '*/*',
    ...(json ? { 'content-type': 'application/json' } : {}),
  };
}

async function check(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`  \u2713 ${name}`);
  } catch (error) {
    failed += 1;
    console.log(`  \u2717 ${name}\n      ${error.message}`);
  }
}

async function call(path, init = {}) {
  const started = Date.now();
  const res = await fetch(`${base}${path}`, {
    ...init,
    headers: { ...headers(init.body != null), ...(init.headers ?? {}) },
    signal: AbortSignal.timeout(30_000),
  });
  const ms = Date.now() - started;
  return { res, ms };
}

async function main() {
  console.log(`\nImmich contract probe\nIMMICH_URL = ${base || '(unset)'}\nYEAR = ${year}\n`);

  if (!base || !key) {
    console.error('Set IMMICH_URL and IMMICH_API_KEY (in .env or the environment) first.');
    process.exit(1);
  }

  await check('server reachable (/api/server/ping)', async () => {
    const { res, ms } = await call('/api/server/ping');
    assert(res.ok, `HTTP ${res.status}`);
    const body = await res.json();
    assert(body.res === 'pong', `unexpected body: ${JSON.stringify(body)}`);
    console.log(`      ${ms} ms`);
  });

  await check('server version (/api/server/version)', async () => {
    const { res } = await call('/api/server/version');
    assert(res.ok, `HTTP ${res.status}`);
    const body = await res.json();
    assert(Number.isInteger(body.major), 'version.major missing');
    console.log(`      version ${body.major}.${body.minor}.${body.patch}`);

    const about = await call('/api/server/about');
    if (about.res.ok) {
      const details = await about.res.json();
      if (typeof details.version === 'string') console.log(`      about.version ${details.version}`);
    } else {
      console.log(`      note: /api/server/about is ${about.res.status} (optional, key lacks server.about)`);
    }
  });

  await check('timeline buckets size=YEAR (year picker)', async () => {
    const { res } = await call('/api/timeline/buckets?size=YEAR');
    assert(res.ok, `HTTP ${res.status}`);
    const buckets = await res.json();
    assert(Array.isArray(buckets), 'expected an array');
    const years = buckets
      .filter((b) => (b.count ?? 0) > 0)
      .map((b) => new Date(b.timeBucket).getUTCFullYear());
    assert(years.length > 0, 'no non-empty year buckets returned');
    console.log(`      years: ${[...new Set(years)].sort((a, b) => b - a).slice(0, 8).join(', ')}`);
  });

  let sample;

  await check('search/metadata month pagination (core ingest)', async () => {
    const after = new Date(Date.UTC(year, 6, 1)).toISOString();
    const before = new Date(Date.UTC(year, 7, 1)).toISOString();
    const { res, ms } = await call('/api/search/metadata', {
      method: 'POST',
      body: JSON.stringify({
        page: 1,
        size: 50,
        takenAfter: after,
        takenBefore: before,
        withExif: true,
        withPeople: true,
        order: 'asc',
      }),
    });
    assert(res.ok, `HTTP ${res.status}`);
    const body = await res.json();
    assert(body.assets && Array.isArray(body.assets.items), 'assets.items missing');
    assert(typeof body.assets.total === 'number', 'assets.total missing');
    sample = body.assets.items.find((item) => item.type === 'IMAGE') ?? body.assets.items[0];
    console.log(`      ${body.assets.items.length} items in page, ${body.assets.total} total for July ${year} (${ms} ms)`);
  });

  await check('asset fields we rely on', async () => {
    assert(sample, 'no sample asset (empty library for that month?)');
    assert(typeof sample.id === 'string', 'asset.id missing');
    assert(typeof sample.type === 'string', 'asset.type missing');
    assert('isFavorite' in sample, 'asset.isFavorite missing');
    const exif = sample.exifInfo ?? {};
    const hasAnyDate = Boolean(exif.dateTimeOriginal || sample.localDateTime || sample.fileCreatedAt);
    assert(hasAnyDate, 'no usable capture timestamp');
    console.log(
      `      keys present: ${['id', 'type', 'isFavorite', 'localDateTime', 'fileCreatedAt']
        .filter((k) => sample[k] !== undefined)
        .join(', ')}`,
    );
    console.log(
      `      exif: ${['dateTimeOriginal', 'make', 'model', 'city', 'country', 'latitude', 'longitude']
        .filter((k) => exif[k] !== undefined && exif[k] !== null && exif[k] !== '')
        .join(', ') || '(none populated on sample)'}`,
    );
    console.log(`      people on sample: ${Array.isArray(sample.people) ? sample.people.length : 'missing'}`);
  });

  await check('thumbnail endpoint (preview)', async () => {
    assert(sample?.id, 'no sample asset id');
    const { res, ms } = await call(`/api/assets/${encodeURIComponent(sample.id)}/thumbnail?size=preview`);
    assert(res.ok, `HTTP ${res.status}`);
    const type = res.headers.get('content-type') ?? '';
    assert(type.startsWith('image/'), `expected image content-type, got "${type}"`);
    const bytes = (await res.arrayBuffer()).byteLength;
    assert(bytes > 500, `thumbnail too small (${bytes} bytes)`);
    console.log(`      ${bytes} bytes, ${type}, ${ms} ms`);
  });

  await check('people list + person thumbnail', async () => {
    const { res } = await call('/api/people');
    assert(res.ok, `HTTP ${res.status}`);
    const body = await res.json();
    const people = Array.isArray(body) ? body : body.people;
    assert(Array.isArray(people), 'people payload is neither an array nor { people: [] }');
    const named = people.find((p) => (p.name ?? '').trim().length > 0) ?? people[0];
    assert(named?.id, 'no people returned');
    const total = Array.isArray(body) ? people.length : body.total;
    console.log(`      ${total ?? people.length} people, sample: ${named.name || '(unnamed)'}`);
    const thumb = await call(`/api/people/${encodeURIComponent(named.id)}/thumbnail`);
    assert(thumb.res.ok, `person thumbnail HTTP ${thumb.res.status}`);
    const type = thumb.res.headers.get('content-type') ?? '';
    assert(type.startsWith('image/'), `expected image content-type, got "${type}"`);
  });

  await check('smart search date filter (semantic cards)', async () => {
    const after = new Date(Date.UTC(year, 0, 1)).toISOString();
    const before = new Date(Date.UTC(year + 1, 0, 1)).toISOString();
    const { res, ms } = await call('/api/search/smart', {
      method: 'POST',
      body: JSON.stringify({
        query: 'food',
        page: 1,
        size: 10,
        takenAfter: after,
        takenBefore: before,
      }),
    });
    assert(res.ok, `HTTP ${res.status}`);
    const body = await res.json();
    assert(body.assets && Array.isArray(body.assets.items), 'smart search assets.items missing');
    console.log(`      ${body.assets.items.length} items (${ms} ms)`);
  });

  console.log(`\n${passed} passed, ${failed} failed\n`);
  if (failed > 0) process.exit(1);
}

main().catch((error) => {
  console.error('\nProbe crashed:', error);
  process.exit(1);
});
