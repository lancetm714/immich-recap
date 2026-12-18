/**
 * Integration tests for the Immich Recap companion API.
 *
 * Usage:
 *   npm run test:api
 *   BASE_URL=http://localhost:4827 npm run test:api
 *
 * Exits 1 if any assertion fails.
 */

const BASE = (process.env.BASE_URL ?? 'http://localhost:4827').replace(/\/+$/, '');
const CARD_KINDS = new Set([
  'cover',
  'numbers',
  'bars',
  'milestones',
  'people',
  'places',
  'duo',
  'semantic',
  'image',
  'closing',
]);

let passed = 0;
let failed = 0;
const failures = [];

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function request(path) {
  const res = await fetch(`${BASE}${path}`, { signal: AbortSignal.timeout(30_000) });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = undefined;
  }
  return { res, text, json };
}

async function send(path, { method = 'POST', body } = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: body ? { 'content-type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(60_000),
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = undefined;
  }
  return { res, text, json };
}

async function test(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`  \u2713 ${name}`);
  } catch (error) {
    failed += 1;
    failures.push({ name, message: error.message });
    console.log(`  \u2717 ${name}\n      ${error.message}`);
  }
}

function assertCard(card, index) {
  assert(card && typeof card === 'object', `card ${index} is not an object`);
  assert(CARD_KINDS.has(card.kind), `card ${index} has unknown kind "${card.kind}"`);

  switch (card.kind) {
    case 'cover':
      assert(Number.isInteger(card.year), 'cover.year must be an integer');
      assert(typeof card.title === 'string' && card.title.length > 0, 'cover.title missing');
      assert(typeof card.subtitle === 'string', 'cover.subtitle missing');
      break;
    case 'numbers':
      assert(typeof card.title === 'string', 'numbers.title missing');
      assert(Array.isArray(card.stats) && card.stats.length > 0, 'numbers.stats empty');
      for (const stat of card.stats) {
        assert(typeof stat.label === 'string', 'stat.label missing');
        assert(typeof stat.value === 'string', 'stat.value missing');
      }
      break;
    case 'bars':
      assert(Array.isArray(card.data) && card.data.length === 12, 'bars.data must have 12 months');
      assert(card.data.every((m) => typeof m.label === 'string' && Number.isFinite(m.value)), 'bars.data invalid');
      assert(Number.isInteger(card.highlight), 'bars.highlight must be an integer');
      break;
    case 'people':
      assert(Array.isArray(card.people) && card.people.length >= 2, 'people.people needs 2+ entries');
      for (const person of card.people) {
        assert(typeof person.id === 'string', 'person.id missing');
        assert(typeof person.name === 'string', 'person.name missing');
        assert(Number.isFinite(person.count), 'person.count missing');
        assert(typeof person.thumb === 'string' && person.thumb.startsWith('/api/person/'), 'person.thumb invalid');
      }
      break;
    case 'places':
      assert(Array.isArray(card.points), 'places.points missing');
      assert(card.home && Number.isFinite(card.home.lat) && Number.isFinite(card.home.lon), 'places.home invalid');
      assert(Array.isArray(card.entries) && card.entries.length > 0, 'places.entries empty');
      assert(
        card.entries.every((entry) => Number.isFinite(entry.lat) && Number.isFinite(entry.lon)),
        'place entries need coordinates for linked map highlighting',
      );
      for (const point of card.points) {
        assert(Number.isFinite(point.lat) && Number.isFinite(point.lon), 'place point coords invalid');
        assert(Number.isFinite(point.count) && point.count > 0, 'place point count invalid');
      }
      assert(Number.isFinite(card.places) && card.places >= 2, 'places.places invalid');
      assert(Number.isFinite(card.countries) && card.countries >= 0, 'places.countries invalid');
      assert(Number.isFinite(card.routeKm) && card.routeKm >= 0, 'places.routeKm invalid');
      break;
    case 'duo':
      assert(typeof card.a?.id === 'string' && typeof card.b?.id === 'string', 'duo people missing');
      assert(card.a.id !== card.b.id, 'duo people must differ');
      assert(Number.isFinite(card.count) && card.count >= 3, 'duo.count invalid');
      assert(typeof card.firstAt === 'string' && typeof card.lastAt === 'string', 'duo dates missing');
      assert(Array.isArray(card.assetIds) && card.assetIds.length > 0, 'duo.assetIds empty');
      break;
    case 'semantic':
      assert(typeof card.slug === 'string' && card.slug.length > 0, 'semantic.slug missing');
      assert(typeof card.label === 'string' && card.label.length > 0, 'semantic.label missing');
      assert(typeof card.title === 'string' && card.title.length > 0, 'semantic.title missing');
      assert(Array.isArray(card.assetIds) && card.assetIds.length > 0, 'semantic.assetIds empty');
      assert(
        Number.isFinite(card.count) && card.count >= card.assetIds.length,
        'semantic.count invalid',
      );
      break;
    case 'image':
      assert(typeof card.title === 'string', 'image.title missing');
      assert(typeof card.assetId === 'string' && card.assetId.length > 0, 'image.assetId missing');
      break;
    case 'closing':
      assert(Number.isInteger(card.year), 'closing.year must be an integer');
      assert(typeof card.title === 'string', 'closing.title missing');
      assert(typeof card.subtitle === 'string', 'closing.subtitle missing');
      break;
    default:
      break;
  }
}

function assertRecap(body, expectedYear, expectedSeed) {
  assert(body.schema === 1, `schema should be 1, got ${body.schema}`);
  assert(Number.isInteger(body.engineVersion), 'engineVersion missing');
  assert(body.year === expectedYear, `year should be ${expectedYear}, got ${body.year}`);
  assert(body.seed === expectedSeed, `seed should be ${expectedSeed}, got ${body.seed}`);
  assert(!Number.isNaN(Date.parse(body.generatedAt)), 'generatedAt is not a date');
  assert(typeof body.sourceFetchedAt === 'string', 'sourceFetchedAt missing');
  assert(Array.isArray(body.highlights), 'highlights missing');
  assert(
    Array.isArray(body.backdrop) && body.backdrop.length > 0,
    'backdrop photos missing for ambient background',
  );
  assert(body.highlights.every((id) => typeof id === 'string'), 'highlights must be strings');
  if (body.stats?.total > 0) {
    assert(body.highlights.length > 0, 'highlights should not be empty for a non-empty year');
  }

  const { stats } = body;
  for (const key of ['total', 'favorites', 'activeDays', 'longestStreak', 'people']) {
    assert(Number.isFinite(stats?.[key]), `stats.${key} missing`);
  }
  assert(stats.total >= 0, 'stats.total negative');
  assert(stats.favorites <= stats.total, 'favorites cannot exceed total');

  assert(Array.isArray(body.cards) && body.cards.length >= 2, 'recap needs at least 2 cards');
  body.cards.forEach(assertCard);
  assert(body.cards[0].kind === 'cover', 'first card must be cover');
  assert(body.cards.at(-1).kind === 'closing', 'last card must be closing');
}

async function main() {
  console.log(`\nImmich Recap API tests\nBASE_URL = ${BASE}\n`);

  let years;
  let current;

  await test('GET /api/health returns a mode', async () => {
    const { res, json } = await request('/api/health');
    assert(res.status === 200, `expected 200, got ${res.status}`);
    assert(json?.ok === true, 'ok should be true');
    assert(['mock', 'immich'].includes(json.mode), `unexpected mode ${json.mode}`);
  });

  await test('GET /api/years returns a descending list', async () => {
    const { res, json } = await request('/api/years');
    assert(res.status === 200, `expected 200, got ${res.status}`);
    assert(Array.isArray(json?.years) && json.years.length > 0, 'years must be a non-empty array');
    assert(json.years.every((y) => Number.isInteger(y)), 'years must be integers');
    const sorted = [...json.years].sort((a, b) => b - a);
    assert(JSON.stringify(sorted) === JSON.stringify(json.years), 'years are not descending');
    assert(Number.isInteger(json.current), 'current year missing');
    years = json.years;
    current = json.current;
  });

  const year = years?.[0] ?? current ?? new Date().getFullYear();

  await test(`GET /api/recap?year=${year} returns a valid story`, async () => {
    const { res, json } = await request(`/api/recap?year=${year}&seed=0`);
    assert(res.status === 200, `expected 200, got ${res.status}`);
    assertRecap(json, year, 0);
  });

  await test('recap is deterministic for the same year + seed', async () => {
    const a = await request(`/api/recap?year=${year}&seed=0`);
    const b = await request(`/api/recap?year=${year}&seed=0`);
    assert(a.text === b.text, 'two identical requests returned different payloads');
  });

  await test('different seeds keep totals but can change the cut', async () => {
    const a = await request(`/api/recap?year=${year}&seed=0`);
    const b = await request(`/api/recap?year=${year}&seed=7`);
    assert(b.res.status === 200, `expected 200, got ${b.res.status}`);
    assertRecap(b.json, year, 7);
    assert(a.json.stats.total === b.json.stats.total, 'totals changed between seeds');
    assert(a.json.stats.favorites === b.json.stats.favorites, 'favorites changed between seeds');
    if (a.text === b.text) {
      console.log('      note: same cut for seed 7 (possible on small libraries)');
    }
  });

  await test('refresh=1 rebuilds a valid story', async () => {
    const { res, json } = await request(`/api/recap?year=${year}&seed=0&refresh=1`);
    assert(res.status === 200, `expected 200, got ${res.status}`);
    assertRecap(json, year, 0);
  });

  await test('invalid year falls back to the current year', async () => {
    const { res, json } = await request('/api/recap?year=not-a-year&seed=0');
    assert(res.status === 200, `expected 200, got ${res.status}`);
    assert(json.year === current, `expected fallback ${current}, got ${json.year}`);
  });

  await test('thumbnail is served as an image with cache headers', async () => {
    const recap = (await request(`/api/recap?year=${year}&seed=0`)).json;
    const assetId = recap.cards.find((c) => c.assetId)?.assetId;
    assert(assetId, 'no card exposed an assetId');
    const res = await fetch(`${BASE}/api/thumb/${encodeURIComponent(assetId)}`, {
      signal: AbortSignal.timeout(30_000),
    });
    assert(res.status === 200, `expected 200, got ${res.status}`);
    const type = res.headers.get('content-type') ?? '';
    assert(type.startsWith('image/'), `expected image content-type, got "${type}"`);
    const cache = res.headers.get('cache-control') ?? '';
    assert(cache.includes('max-age'), `expected cache-control max-age, got "${cache}"`);
    const bytes = (await res.arrayBuffer()).byteLength;
    assert(bytes > 500, `thumbnail too small (${bytes} bytes)`);
  });

  await test('person thumbnail is served as an image', async () => {
    const recap = (await request(`/api/recap?year=${year}&seed=0`)).json;
    const personCard = recap.cards.find((c) => c.kind === 'people');
    if (!personCard) {
      console.log('      skipped: no people card for this year');
      return;
    }
    const person = personCard.people[0];
    const res = await fetch(`${BASE}${person.thumb}`, { signal: AbortSignal.timeout(30_000) });
    assert(res.status === 200, `expected 200, got ${res.status}`);
    const type = res.headers.get('content-type') ?? '';
    assert(type.startsWith('image/'), `expected image content-type, got "${type}"`);
    const bytes = (await res.arrayBuffer()).byteLength;
    assert(bytes > 200, `person thumbnail too small (${bytes} bytes)`);
  });

  await test('unknown API route returns JSON 404', async () => {
    const { res, json } = await request('/api/definitely-not-a-route');
    assert(res.status === 404, `expected 404, got ${res.status}`);
    assert(json?.error === 'Not found', 'expected JSON error body');
  });

  await test('root serves the web shell', async () => {
    const { res, text } = await request('/');
    assert(res.status === 200, `expected 200, got ${res.status}`);
    const type = res.headers.get('content-type') ?? '';
    assert(type.includes('text/html'), `expected text/html, got "${type}"`);
    assert(text.includes('id="root"'), 'web shell missing #root');
  });

  await test('share link round-trip with scoped media', async () => {
    const created = await send('/api/share', {
      method: 'POST',
      body: { year, seed: 0, days: 7 },
    });
    assert(created.res.status === 200, `expected 200, got ${created.res.status}`);
    assert(typeof created.json?.token === 'string' && created.json.token.length > 10, 'token missing');
    assert(created.json.path === `/s/${created.json.token}`, 'share path mismatch');
    assert(Date.parse(created.json.expiresAt) > Date.now(), 'expiry should be in the future');

    const token = created.json.token;
    const shared = await request(`/api/share/${token}`);
    assert(shared.res.status === 200, `expected 200, got ${shared.res.status}`);
    assert(shared.json?.recap?.year === year, 'shared recap year mismatch');
    assert(
      Array.isArray(shared.json.recap.highlights) && shared.json.recap.highlights.length === 0,
      'highlights should be stripped from the share snapshot',
    );

    const assetId = shared.json.recap.cards.find((card) => card.assetId)?.assetId;
    assert(assetId, 'shared recap has no asset to test');
    const thumb = await fetch(`${BASE}/api/share/${token}/thumb/${encodeURIComponent(assetId)}`, {
      signal: AbortSignal.timeout(30_000),
    });
    assert(thumb.status === 200, `share thumb expected 200, got ${thumb.status}`);
    assert((thumb.headers.get('content-type') ?? '').startsWith('image/'), 'share thumb not an image');

    const denied = await fetch(`${BASE}/api/share/${token}/thumb/not-in-this-share`, {
      signal: AbortSignal.timeout(30_000),
    });
    assert(denied.status === 404, `unlisted asset should be 404, got ${denied.status}`);

    const peopleCard = shared.json.recap.cards.find((card) => card.kind === 'people');
    if (peopleCard) {
      const person = peopleCard.people[0];
      const personThumb = await fetch(
        `${BASE}/api/share/${token}/person/${encodeURIComponent(person.id)}/thumb?name=${encodeURIComponent(person.name)}`,
        { signal: AbortSignal.timeout(30_000) },
      );
      assert(personThumb.status === 200, `share person thumb expected 200, got ${personThumb.status}`);
    }

    const revoked = await send(`/api/share/${token}`, { method: 'DELETE' });
    assert(revoked.res.status === 200, `revoke expected 200, got ${revoked.res.status}`);
    const after = await request(`/api/share/${token}`);
    assert(after.res.status === 404, `revoked share should be 404, got ${after.res.status}`);
  });

  await test('album dry-run reports the save plan', async () => {
    const res = await send('/api/album', {
      method: 'POST',
      body: { year, seed: 0, dryRun: true },
    });
    assert(res.res.status === 200, `expected 200, got ${res.res.status}`);
    assert(res.json?.ok === true, 'dry-run should be ok');
    assert(Number.isFinite(res.json.count) && res.json.count > 0, 'dry-run count missing');
    assert(
      Array.isArray(res.json.permissions) && res.json.permissions.includes('album.create'),
      'dry-run permissions missing',
    );
  });

  await test('backdrop endpoint returns fresh random photo ids', async () => {
    const a = await request(`/api/backdrop?year=${year}&n=12`);
    const b = await request(`/api/backdrop?year=${year}&n=12`);
    assert(a.res.status === 200, `expected 200, got ${a.res.status}`);
    assert(Array.isArray(a.json?.ids) && a.json.ids.length === 12, 'expected 12 ids');
    assert(new Set(a.json.ids).size === 12, 'ids should be unique');
    assert(a.text !== b.text, 'two draws returned the same photos');
  });

  await test('concurrent recap requests all succeed', async () => {
    const results = await Promise.all(
      Array.from({ length: 5 }, () => request(`/api/recap?year=${year}&seed=0`)),
    );
    assert(results.every((r) => r.res.status === 200), 'a concurrent request failed');
    const bodies = new Set(results.map((r) => r.text));
    assert(bodies.size === 1, 'concurrent responses differ');
  });

  await test('milestones card lists busiest day, first and last photo', async () => {
    const { json } = await request(`/api/recap?year=${year}&seed=0`);
    const card = json.cards.find((entry) => entry.kind === 'milestones');
    if (!card) {
      console.log('      skipped: no milestones card for this year');
      return;
    }
    assert(
      card.items.map((item) => item.label).join('|') === 'Busiest day|First photo|Last photo',
      'unexpected milestone labels',
    );
  });

  await test('hiding a person and a photo rebuilds the recap without them', async () => {
    const before = await request(`/api/recap?year=${year}&seed=0`);
    const original = before.json.hidden ?? { assetIds: [], personIds: [] };
    const person = before.json.cards.find((entry) => entry.kind === 'people')?.people[0];
    const photo = before.json.highlights[0];
    assert(person && photo, 'need a person and a highlight to test hiding');

    try {
      const hide = await send('/api/hidden', {
        body: {
          year,
          seed: 0,
          assetIds: [...original.assetIds, photo],
          personIds: [...original.personIds, person.id],
        },
      });
      assert(hide.res.status === 200, `expected 200, got ${hide.res.status}`);
      assert(hide.json.hidden.personIds.includes(person.id), 'person not recorded as hidden');
      assert(!hide.json.highlights.includes(photo), 'hidden photo still in highlights');
      const people = hide.json.cards.find((entry) => entry.kind === 'people');
      assert(
        !people || !people.people.some((entry) => entry.id === person.id),
        'hidden person still on the people card',
      );

      const after = await request(`/api/recap?year=${year}&seed=0`);
      assert(after.json.hidden.personIds.includes(person.id), 'hidden set was not persisted');
    } finally {
      await send('/api/hidden', {
        body: {
          year,
          seed: 0,
          assetIds: original.assetIds,
          personIds: original.personIds,
        },
      });
    }
  });

  console.log(`\n${passed} passed, ${failed} failed\n`);
  if (failed > 0) {
    for (const failure of failures) console.log(`  - ${failure.name}: ${failure.message}`);
    process.exit(1);
  }
}

main().catch((error) => {
  console.error('\nTest run crashed:', error);
  process.exit(1);
});
