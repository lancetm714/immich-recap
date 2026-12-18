import type { StoredAsset } from '../shared/types';
import { hashString, mulberry32 } from './recap/random';

const PEOPLE = [
  'Maya',
  'Jonas',
  'Priya',
  'Sam',
  'Lena',
  'Marco',
  'Aiko',
  'Noah',
  'Elena',
  'Theo',
];

const PLACES = [
  { city: 'Lisbon', country: 'Portugal', lat: 38.72, lon: -9.14 },
  { city: 'Berlin', country: 'Germany', lat: 52.52, lon: 13.4 },
  { city: 'Kyoto', country: 'Japan', lat: 35.01, lon: 135.77 },
  { city: 'Reykjavik', country: 'Iceland', lat: 64.15, lon: -21.94 },
  { city: 'Austin', country: 'United States', lat: 30.27, lon: -97.74 },
  { city: 'Barcelona', country: 'Spain', lat: 41.39, lon: 2.17 },
  { city: 'Home', country: 'Home', lat: 47.6, lon: -122.3 },
];

const CAMERAS = [
  { make: 'Apple', model: 'iPhone 15 Pro' },
  { make: 'Sony', model: 'A7 IV' },
  { make: 'Fujifilm', model: 'X-T5' },
  { make: 'Google', model: 'Pixel 8' },
  { make: 'Canon', model: 'EOS R6' },
];

// Relative shooting volume per month (Dec gets a holiday bump).
const MONTH_WEIGHTS = [0.55, 0.6, 0.75, 1.0, 1.2, 1.55, 1.8, 1.7, 1.15, 0.95, 0.8, 1.45];
const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

function daysInMonth(year: number, month: number): number {
  if (month === 2) {
    const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
    return leap ? 29 : 28;
  }
  return DAYS_IN_MONTH[month - 1];
}

function pad(value: number): string {
  return value < 10 ? `0${value}` : String(value);
}

/**
 * Deterministic synthetic library. The same (year) always yields the same
 * assets, so recap caches and thumbnails stay stable across reloads.
 */
export function mockAssets(year: number): StoredAsset[] {
  const rng = mulberry32(hashString(`mock:${year}`));
  const target = 1400 + Math.floor(rng() * 900);
  const totalWeight = MONTH_WEIGHTS.reduce((a, b) => a + b, 0);
  const assets: StoredAsset[] = [];
  let index = 0;

  for (let month = 1; month <= 12; month += 1) {
    const count = Math.max(1, Math.round((MONTH_WEIGHTS[month - 1] / totalWeight) * target));
    for (let i = 0; i < count; i += 1) {
      const day = 1 + Math.floor(rng() * daysInMonth(year, month));
      const hour = Math.floor(rng() * 24);
      const minute = Math.floor(rng() * 60);
      const second = Math.floor(rng() * 60);

      const personCount = rng() < 0.45 ? 0 : 1 + (rng() < 0.35 ? 1 : 0) + (rng() < 0.12 ? 1 : 0);
      const peopleIdx = new Set<number>();
      while (peopleIdx.size < personCount) {
        peopleIdx.add(Math.floor(rng() * PEOPLE.length));
      }

      const place = rng() < 0.62 ? PLACES[Math.floor(rng() * PLACES.length)] : undefined;
      const camera = CAMERAS[Math.floor(rng() * CAMERAS.length)];
      const favorite = rng() < 0.045;

      assets.push({
        id: `mock-${year}-${index}`,
        takenAt: `${year}-${pad(month)}-${pad(day)}T${pad(hour)}:${pad(minute)}:${pad(second)}`,
        favorite,
        make: camera.make,
        model: camera.model,
        city: place?.city,
        country: place?.country,
        lat: place?.lat,
        lon: place?.lon,
        people: [...peopleIdx].map((personIndex) => ({
          id: `person-${personIndex}`,
          name: PEOPLE[personIndex],
        })),
      });
      index += 1;
    }
  }

  return assets;
}

function hueOf(id: string): number {
  return hashString(id) % 360;
}

/** Abstract gradient "photo" so the demo is self-contained and offline. */
export function mockThumbnail(id: string): string {
  const rng = mulberry32(hashString(`thumb:${id}`));
  const h1 = hueOf(id);
  const h2 = (h1 + 40 + Math.floor(rng() * 80)) % 360;
  const h3 = (h1 + 180) % 360;
  const w = 1200;
  const h = 1600;

  const blobs = Array.from({ length: 3 }, () => {
    const cx = Math.floor(rng() * w);
    const cy = Math.floor(rng() * h);
    const r = 260 + Math.floor(rng() * 420);
    const hh = (h1 + Math.floor(rng() * 120)) % 360;
    return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="hsl(${hh} 85% 62%)" opacity="0.38" filter="url(#soft)"/>`;
  }).join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid slice">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="hsl(${h1} 62% 42%)"/>
      <stop offset="0.55" stop-color="hsl(${h2} 58% 28%)"/>
      <stop offset="1" stop-color="hsl(${h3} 52% 16%)"/>
    </linearGradient>
    <radialGradient id="vig" cx="50%" cy="42%" r="75%">
      <stop offset="0.55" stop-color="#000" stop-opacity="0"/>
      <stop offset="1" stop-color="#000" stop-opacity="0.55"/>
    </radialGradient>
    <filter id="soft" x="-50%" y="-50%" width="200%" height="200%">
      <feGaussianBlur stdDeviation="70"/>
    </filter>
  </defs>
  <rect width="${w}" height="${h}" fill="url(#bg)"/>
  ${blobs}
  <rect width="${w}" height="${h}" fill="url(#vig)"/>
</svg>`;
}

export function mockPersonThumbnail(id: string, name: string): string {
  const h1 = hueOf(id);
  const h2 = (h1 + 55) % 360;
  const initials = (name || '?')
    .trim()
    .split(/\s+/)
    .map((part) => part[0] ?? '')
    .join('')
    .slice(0, 2)
    .toUpperCase() || '?';

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="hsl(${h1} 68% 55%)"/>
      <stop offset="1" stop-color="hsl(${h2} 64% 38%)"/>
    </linearGradient>
  </defs>
  <rect width="400" height="400" fill="url(#g)"/>
  <text x="200" y="200" text-anchor="middle" dominant-baseline="central"
    font-family="ui-sans-serif, system-ui, sans-serif" font-size="150" font-weight="700"
    fill="#fff" fill-opacity="0.92">${initials}</text>
</svg>`;
}
