import type {
  Card,
  HiddenSet,
  Milestone,
  MonthBar,
  PersonStat,
  PlaceEntry,
  PlacePoint,
  Recap,
  SemanticBucket,
  StoredAsset,
  StoredPerson,
} from '../../shared/types';
import { hashString, mulberry32, pick, shuffle } from './random';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Bump when card logic changes so cached recaps are rebuilt. */
export const RECAP_ENGINE_VERSION = 8;

function formatNumber(value: number): string {
  return value.toLocaleString('en-US');
}

function dayKey(takenAt: string): string | null {
  const key = takenAt.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(key) ? key : null;
}

function computeStreak(dayKeys: string[]): number {
  const unique = [...new Set(dayKeys)].sort();
  if (unique.length === 0) return 0;

  let best = 1;
  let current = 1;
  let previous = Date.parse(`${unique[0]}T00:00:00Z`);

  for (let i = 1; i < unique.length; i += 1) {
    const time = Date.parse(`${unique[i]}T00:00:00Z`);
    if (Number.isNaN(time) || Number.isNaN(previous)) continue;
    const diff = Math.round((time - previous) / 86_400_000);
    current = diff === 1 ? current + 1 : 1;
    if (current > best) best = current;
    previous = time;
  }

  return best;
}

function topCamera(assets: StoredAsset[]): string | undefined {
  const counts = new Map<string, number>();
  for (const asset of assets) {
    const make = asset.make?.trim();
    const model = asset.model?.trim();
    let label: string;
    if (make && model) {
      label = model.toLowerCase().startsWith(make.toLowerCase()) ? model : `${make} ${model}`;
    } else {
      label = model || make || '';
    }
    if (!label) continue;
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }

  let best: string | undefined;
  let bestCount = 0;
  for (const [label, count] of counts) {
    if (count > bestCount) {
      best = label;
      bestCount = count;
    }
  }
  return best;
}

function aggregatePeople(assets: StoredAsset[]): { stats: PersonStat[]; distinct: number } {
  const counts = new Map<string, { person: StoredPerson; count: number }>();
  const distinct = new Set<string>();

  for (const asset of assets) {
    for (const person of asset.people) {
      distinct.add(person.id);
      if (!person.name.trim()) continue;
      const existing = counts.get(person.id);
      if (existing) {
        existing.count += 1;
      } else {
        counts.set(person.id, { person, count: 1 });
      }
    }
  }

  const stats = [...counts.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, 6)
    .map(({ person, count }) => ({
      id: person.id,
      name: person.name,
      count,
      thumb: `/api/person/${encodeURIComponent(person.id)}/thumb?name=${encodeURIComponent(person.name)}`,
    }));

  return { stats, distinct: distinct.size };
}

type GeoAsset = StoredAsset & { lat: number; lon: number };

function hasCoord(asset: StoredAsset): asset is GeoAsset {
  const { lat, lon } = asset;
  return (
    typeof lat === 'number' &&
    typeof lon === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    Math.abs(lat) <= 85 &&
    Math.abs(lon) <= 180 &&
    !(lat === 0 && lon === 0)
  );
}

function placeKey(asset: GeoAsset): string {
  const city = asset.city?.trim();
  if (city) return `${city.toLowerCase()}|${(asset.country ?? '').trim().toLowerCase()}`;
  const lat = Math.round(asset.lat * 2) / 2;
  const lon = Math.round(asset.lon * 2) / 2;
  return `${lat.toFixed(1)},${lon.toFixed(1)}`;
}

function haversineKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const rad = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

type PlaceCluster = {
  key: string;
  name?: string;
  country?: string;
  lat: number;
  lon: number;
  count: number;
};

type PlacesData = {
  points: PlacePoint[];
  home: PlacePoint;
  entries: PlaceEntry[];
  places: number;
  countries: number;
  routeKm: number;
  farthestKm?: number;
  farthestName?: string;
};

function aggregatePlaces(assets: StoredAsset[]): PlacesData | null {
  const sums = new Map<
    string,
    { name?: string; country?: string; latSum: number; lonSum: number; count: number }
  >();

  for (const asset of assets) {
    if (!hasCoord(asset)) continue;
    const key = placeKey(asset);
    let bucket = sums.get(key);
    if (!bucket) {
      bucket = { name: asset.city?.trim() || undefined, country: asset.country?.trim() || undefined, latSum: 0, lonSum: 0, count: 0 };
      sums.set(key, bucket);
    }
    bucket.latSum += asset.lat;
    bucket.lonSum += asset.lon;
    bucket.count += 1;
    if (!bucket.name && asset.city) bucket.name = asset.city.trim();
    if (!bucket.country && asset.country) bucket.country = asset.country.trim();
  }

  if (sums.size === 0) return null;

  const centroids = new Map<string, PlaceCluster>();
  for (const [key, bucket] of sums) {
    centroids.set(key, {
      key,
      name: bucket.name,
      country: bucket.country,
      lat: bucket.latSum / bucket.count,
      lon: bucket.lonSum / bucket.count,
      count: bucket.count,
    });
  }

  const all = [...centroids.values()].sort((a, b) => b.count - a.count);
  const home = all[0];
  const rest = all.slice(1);

  let farthest = { cluster: home, km: 0 };
  for (const cluster of rest) {
    const km = haversineKm(home, cluster);
    if (km > farthest.km) farthest = { cluster, km };
  }

  // Approximate route: chronological hops between distinct place clusters.
  const ordered = assets
    .filter(hasCoord)
    .sort((a, b) => a.takenAt.localeCompare(b.takenAt));
  let routeKm = 0;
  let previousKey: string | null = null;
  let previous: PlaceCluster | undefined;
  for (const asset of ordered) {
    const key = placeKey(asset);
    if (key === previousKey) continue;
    const current = centroids.get(key);
    if (!current) continue;
    if (previous) routeKm += haversineKm(previous, current);
    previous = current;
    previousKey = key;
  }

  const toPoint = (cluster: PlaceCluster): PlacePoint => ({
    lat: Math.round(cluster.lat * 10_000) / 10_000,
    lon: Math.round(cluster.lon * 10_000) / 10_000,
    count: cluster.count,
    name: cluster.name,
    country: cluster.country,
  });

  const countries = new Set(all.map((cluster) => cluster.country).filter(Boolean) as string[]).size;

  return {
    points: rest.slice(0, 24).map(toPoint),
    home: { ...toPoint(home), name: home.name ?? 'Home' },
    entries: all.slice(0, 6).map((cluster) => ({
      name: cluster.name ?? 'Unnamed place',
      country: cluster.country,
      count: cluster.count,
      home: cluster === home,
      lat: Math.round(cluster.lat * 10_000) / 10_000,
      lon: Math.round(cluster.lon * 10_000) / 10_000,
    })),
    places: all.length,
    countries,
    routeKm: Math.round(routeKm / 10) * 10,
    farthestKm: rest.length > 0 ? Math.round(farthest.km) : undefined,
    farthestName:
      rest.length > 0
        ? (farthest.cluster.name ?? farthest.cluster.country ?? 'an unnamed place')
        : undefined,
  };
}

function personStat(person: StoredPerson, count: number): PersonStat {
  return {
    id: person.id,
    name: person.name,
    count,
    thumb: `/api/person/${encodeURIComponent(person.id)}/thumb?name=${encodeURIComponent(person.name)}`,
  };
}

type DuoData = {
  a: StoredPerson;
  b: StoredPerson;
  count: number;
  firstAt: string;
  lastAt: string;
  assetIds: string[];
  days: Set<string>;
};

function aggregateDuo(assets: StoredAsset[]): DuoData | null {
  const pairs = new Map<string, DuoData>();
  const ordered = [...assets].sort((a, b) => a.takenAt.localeCompare(b.takenAt));

  for (const asset of ordered) {
    const seen = new Set<string>();
    const people = asset.people.filter((person) => {
      const name = person.name.trim();
      if (!name || seen.has(person.id)) return false;
      seen.add(person.id);
      return true;
    });
    if (people.length < 2) continue;

    for (let i = 0; i < people.length; i += 1) {
      for (let j = i + 1; j < people.length; j += 1) {
        const [a, b] =
          people[i].id < people[j].id ? [people[i], people[j]] : [people[j], people[i]];
        const key = `${a.id}:${b.id}`;
        const existing = pairs.get(key);
        if (existing) {
          existing.count += 1;
          existing.lastAt = asset.takenAt;
          const day = asset.takenAt.slice(0, 10);
          if (existing.assetIds.length < 30 && !existing.days.has(day)) {
            existing.assetIds.push(asset.id);
            existing.days.add(day);
          }
        } else {
          const day = asset.takenAt.slice(0, 10);
          pairs.set(key, {
            a,
            b,
            count: 1,
            firstAt: asset.takenAt,
            lastAt: asset.takenAt,
            assetIds: [asset.id],
            days: new Set([day]),
          });
        }
      }
    }
  }

  let best: DuoData | null = null;
  for (const pair of pairs.values()) {
    if (!best || pair.count > best.count) best = pair;
  }
  return best;
}

/** Pick up to `count` entries spread across the list (keeps the strip varied). */
function spreadPicks(ids: string[], count: number): string[] {
  if (ids.length <= count) return ids;
  const picks: string[] = [];
  for (let i = 0; i < count; i += 1) {
    picks.push(ids[Math.round((i * (ids.length - 1)) / (count - 1))]);
  }
  return [...new Set(picks)];
}

const SEMANTIC_COPY: Record<string, { title: string; subtitle: string }> = {
  food: { title: 'A year of good food', subtitle: 'Plates, tables, and the meals in between.' },
  water: { title: 'By the water', subtitle: 'Coastlines, lakes, and the odd puddle.' },
  music: { title: 'Live music', subtitle: 'Stages, crowds, and a few encores.' },
  winter: { title: 'Winter light', subtitle: 'Cold air and the white stuff.' },
  museum: { title: 'Art & museums', subtitle: 'A little culture in the year.' },
  mountains: { title: 'High places', subtitle: 'The views that took some climbing.' },
  sunset: { title: 'Golden hours', subtitle: 'When the light did the work.' },
  sports: { title: 'Game on', subtitle: 'Fields, courts, and finish lines.' },
  waterfall: { title: 'Flowing water', subtitle: 'Where the water put on a show.' },
  flowers: { title: 'In bloom', subtitle: 'The year, up close.' },
  city: { title: 'City life', subtitle: 'Streets, skylines, and sidewalks.' },
  animals: { title: 'Animals', subtitle: 'The creatures that photobombed.' },
};

function pickSemanticCards(buckets: SemanticBucket[], rng: () => number): Card[] {
  const candidates = buckets.filter(
    (bucket) => bucket.coherence >= 0.08 && bucket.assetIds.length >= 8,
  );
  if (candidates.length === 0) return [];

  const scored = candidates
    .map((bucket) => ({ bucket, score: bucket.coherence + rng() * 0.28 }))
    .sort((a, b) => b.score - a.score);

  const cards: Card[] = [];
  const used = new Set<string>();

  for (const { bucket } of scored) {
    if (cards.length >= 3) break;
    const overlap =
      bucket.assetIds.filter((id) => used.has(id)).length / Math.max(1, bucket.assetIds.length);
    if (cards.length > 0 && overlap > 0.4) continue;

    const copy = SEMANTIC_COPY[bucket.slug] ?? {
      title: bucket.label,
      subtitle: 'A corner of the year.',
    };
    cards.push({
      kind: 'semantic',
      slug: bucket.slug,
      label: bucket.label,
      title: copy.title,
      subtitle: copy.subtitle,
      count: bucket.count,
      assetIds: bucket.assetIds.slice(0, 6),
    });
    for (const id of bucket.assetIds) used.add(id);
  }

  return cards;
}

function formatDay(dayKeyValue: string): string {
  const [, month, day] = dayKeyValue.split('-');
  return `${MONTHS[Number(month) - 1]} ${Number(day)}`;
}

function formatClock(takenAt: string): string {
  const match = /T(\d{2}):(\d{2})/.exec(takenAt);
  if (!match) return '';
  const hour = Number(match[1]);
  const hour12 = ((hour + 11) % 12) + 1;
  return `${hour12}:${match[2]} ${hour < 12 ? 'AM' : 'PM'}`;
}

function pickMilestones(assets: StoredAsset[]): Milestone[] {
  const ordered = assets
    .filter((asset) => dayKey(asset.takenAt))
    .sort((a, b) => a.takenAt.localeCompare(b.takenAt));
  if (ordered.length === 0) return [];

  const perDay = new Map<string, number>();
  for (const asset of ordered) {
    const key = dayKey(asset.takenAt) as string;
    perDay.set(key, (perDay.get(key) ?? 0) + 1);
  }

  let busiestDay = ordered[0].takenAt.slice(0, 10);
  let busiestCount = 0;
  for (const [key, count] of perDay) {
    if (count > busiestCount || (count === busiestCount && key < busiestDay)) {
      busiestDay = key;
      busiestCount = count;
    }
  }

  const first = ordered[0];
  const last = ordered[ordered.length - 1];
  const busiestShot = ordered.find((asset) => dayKey(asset.takenAt) === busiestDay);

  return [
    {
      label: 'Busiest day',
      value: formatDay(busiestDay),
      detail: `${formatNumber(busiestCount)} ${busiestCount === 1 ? 'photo' : 'photos'}`,
      assetId: busiestShot?.id,
    },
    {
      label: 'First photo',
      value: formatDay(dayKey(first.takenAt) as string),
      detail: formatClock(first.takenAt),
      assetId: first.id,
    },
    {
      label: 'Last photo',
      value: formatDay(dayKey(last.takenAt) as string),
      detail: formatClock(last.takenAt),
      assetId: last.id,
    },
  ];
}

function pickHighlights(assets: StoredAsset[], rng: () => number): string[] {
  const byMonth = new Map<string, StoredAsset[]>();
  for (const asset of assets) {
    const key = asset.takenAt.slice(5, 7);
    if (!/^\d{2}$/.test(key)) continue;
    const list = byMonth.get(key);
    if (list) list.push(asset);
    else byMonth.set(key, [asset]);
  }

  const picks: string[] = [];
  for (let month = 1; month <= 12; month += 1) {
    const pool = byMonth.get(String(month).padStart(2, '0')) ?? [];
    const scored = pool.map((asset) => ({
      asset,
      score: (asset.favorite ? 3 : 0) + Math.min(asset.people.length, 2) + rng() * 1.6,
    }));
    scored.sort((a, b) => b.score - a.score);
    for (const { asset } of scored.slice(0, 4)) picks.push(asset.id);
  }
  return picks.slice(0, 48);
}

export function buildRecap(
  year: number,
  seed: number,
  assets: StoredAsset[],
  sourceFetchedAt: string,
  semantics: SemanticBucket[] = [],
  hidden: HiddenSet = { assetIds: [], personIds: [] },
): Recap {
  const rng = mulberry32(hashString(`${year}:${seed}`));
  const favorites = assets.filter((asset) => asset.favorite);
  const dayKeys = assets.map((asset) => dayKey(asset.takenAt)).filter((key): key is string => Boolean(key));

  const monthCounts = MONTHS.map((label, index) => ({
    label,
    value: assets.filter((asset) => asset.takenAt.slice(5, 7) === String(index + 1).padStart(2, '0')).length,
  }));

  const { stats: peopleStats, distinct: peopleCount } = aggregatePeople(assets);
  const camera = topCamera(assets);
  const places = aggregatePlaces(assets);
  const duo = aggregateDuo(assets);

  const stats = {
    total: assets.length,
    favorites: favorites.length,
    activeDays: new Set(dayKeys).size,
    longestStreak: computeStreak(dayKeys),
    people: peopleCount,
    topCamera: camera,
  };

  const heroPool = favorites.length > 0 ? favorites : assets;
  const hero = pick(rng, shuffle(rng, heroPool));
  const bestPool = hero
    ? heroPool.filter((asset) => asset.id !== hero.id)
    : heroPool;
  const best = pick(rng, bestPool.length > 0 ? shuffle(rng, bestPool) : heroPool);
  const highlights = pickHighlights(assets, rng);

  const cards: Card[] = [];

  cards.push({
    kind: 'cover',
    year,
    title: `Your ${year}`,
    subtitle:
      assets.length > 0
        ? `${formatNumber(assets.length)} photos. One whole year.`
        : 'A quiet year. Next one is yours.',
    assetId: hero?.id,
  });

  if (assets.length > 0) {
    const numberStats = [
      { label: 'Photos', value: formatNumber(stats.total) },
      { label: 'Favorites', value: formatNumber(stats.favorites) },
      { label: 'Days with a shot', value: formatNumber(stats.activeDays) },
      { label: 'Longest streak (days)', value: formatNumber(stats.longestStreak) },
    ];
    if (stats.people > 0) {
      numberStats.push({ label: 'People', value: formatNumber(stats.people) });
    }
    if (places && places.places > 0) {
      numberStats.push({ label: 'Places', value: formatNumber(places.places) });
    }

    cards.push({
      kind: 'numbers',
      title: 'The year in numbers',
      subtitle: 'A few things you probably did not count.',
      stats: numberStats,
    });

    const peak = monthCounts.reduce((a, b) => (b.value > a.value ? b : a), monthCounts[0]);
    cards.push({
      kind: 'bars',
      title: 'When you were shooting',
      subtitle: peak.value > 0 ? `${peak.label} was your busiest month.` : 'Every month was quiet.',
      data: monthCounts satisfies MonthBar[],
      highlight: monthCounts.findIndex((month) => month.value === peak.value),
    });

    const items = pickMilestones(assets);
    if (items.length > 0) {
      cards.push({
        kind: 'milestones',
        title: 'Milestones',
        subtitle: 'The days that stood out.',
        items,
      });
    }
  }

  if (places && places.places >= 2) {
    cards.push({
      kind: 'places',
      title: 'Where the year took you',
      subtitle: places.farthestName
        ? `Farthest from home: ${places.farthestName}${
            places.farthestKm ? ` (${places.farthestKm.toLocaleString('en-US')} km)` : ''
          }.`
        : 'A map of where you were.',
      points: places.points,
      home: places.home,
      entries: places.entries,
      places: places.places,
      countries: places.countries,
      routeKm: places.routeKm,
      farthestKm: places.farthestKm,
      farthestName: places.farthestName,
    });
  }

  if (peopleStats.length >= 2) {
    cards.push({
      kind: 'people',
      title: 'Your people',
      subtitle: 'The faces that kept showing up.',
      people: peopleStats,
    });
  }

  if (duo && duo.count >= 3) {
    cards.push({
      kind: 'duo',
      title: 'Your duo',
      subtitle: 'The two faces that kept showing up together.',
      a: personStat(duo.a, duo.count),
      b: personStat(duo.b, duo.count),
      count: duo.count,
      firstAt: duo.firstAt,
      lastAt: duo.lastAt,
      assetIds: spreadPicks(duo.assetIds, 3),
    });
  }

  cards.push(...pickSemanticCards(semantics, rng));

  if (best) {
    const monthIndex = Number(best.takenAt.slice(5, 7)) - 1;
    cards.push({
      kind: 'image',
      title: 'One for the wall',
      subtitle: favorites.length > 0 ? 'Drawn from your favorites.' : 'A random keeper.',
      assetId: best.id,
      caption: MONTHS[monthIndex] ? `${MONTHS[monthIndex]} ${year}` : String(year),
    });
  }

  cards.push({
    kind: 'closing',
    year,
    title: "That's a wrap",
    subtitle: camera
      ? `Most of ${year} was shot on your ${camera}. See you next year.`
      : `See you in ${year + 1}.`,
    assetId: hero?.id,
  });

  return {
    schema: 1,
    engineVersion: RECAP_ENGINE_VERSION,
    year,
    seed,
    generatedAt: new Date().toISOString(),
    sourceFetchedAt,
    highlights,
    backdrop: shuffle(rng, assets.map((asset) => asset.id)).slice(0, 16),
    stats,
    hidden,
    cards,
  };
}
