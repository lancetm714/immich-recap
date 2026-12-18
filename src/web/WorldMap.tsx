import { geoGraticule10, geoNaturalEarth1, geoPath } from 'd3-geo';
import { feature } from 'topojson-client';
import type { PlacePoint } from '../shared/types';
import worldTopology from 'world-atlas/countries-110m.json';

const topology = worldTopology as {
  objects: { countries: unknown };
  [key: string]: unknown;
};

const collection = feature(topology as never, topology.objects.countries as never) as unknown as {
  features: unknown[];
};

const projection = geoNaturalEarth1().fitExtent(
  [
    [8, 8],
    [792, 432],
  ],
  { type: 'Sphere' } as never,
);

const path = geoPath(projection);
const sphere = path({ type: 'Sphere' } as never) ?? '';
const graticule = path(geoGraticule10()) ?? '';
const countries = collection.features.map((shape, index) => ({
  key: index,
  d: path(shape as never) ?? '',
}));

function project(lat: number, lon: number): [number, number] | null {
  return projection([lon, lat]) as [number, number] | null;
}

export function placeKey(point: { lat: number; lon: number }): string {
  return `${point.lat},${point.lon}`;
}

type Props = {
  points: PlacePoint[];
  home?: PlacePoint;
  active?: string | null;
  onSelect?: (key: string | null) => void;
};

export function WorldMap({ points, home, active, onSelect }: Props) {
  const homeXY = home ? project(home.lat, home.lon) : null;
  const activePoint = active
    ? [home, ...points].find((point) => point && placeKey(point) === active)
    : undefined;
  const activeXY = activePoint ? project(activePoint.lat, activePoint.lon) : null;

  const pick = (key: string) => onSelect?.(active === key ? null : key);

  return (
    <svg
      className="world-map"
      viewBox="0 0 800 440"
      role="img"
      aria-label="Map of the places you photographed. Select a dot to highlight it."
    >
      <path className="map-sphere" d={sphere} />
      <path className="map-graticule" d={graticule} />

      {countries.map((country) => (
        <path key={country.key} className="map-country" d={country.d} />
      ))}

      {home &&
        points.slice(0, 12).map((point, index) => {
          const d =
            path({
              type: 'LineString',
              coordinates: [
                [home.lon, home.lat],
                [point.lon, point.lat],
              ],
            } as never) ?? '';
          return d ? <path key={`arc-${index}`} className="map-arc" d={d} /> : null;
        })}

      {points.map((point, index) => {
        const xy = project(point.lat, point.lon);
        if (!xy) return null;
        const key = placeKey(point);
        const radius = Math.min(8, 2 + Math.sqrt(point.count) * 0.9);
        return (
          <circle
            key={`dot-${index}`}
            className={`map-dot${key === active ? ' is-active' : ''}`}
            cx={xy[0]}
            cy={xy[1]}
            r={radius}
            onClick={() => pick(key)}
          >
            <title>
              {point.name ?? 'Place'} · {point.count} photos
            </title>
          </circle>
        );
      })}

      {home && homeXY && (
        <g className="map-home" onClick={() => pick(placeKey(home))}>
          <title>
            {home.name ?? 'Home'} · {home.count} photos
          </title>
          <circle cx={homeXY[0]} cy={homeXY[1]} r={8} />
          <circle cx={homeXY[0]} cy={homeXY[1]} r={3} />
        </g>
      )}

      {activePoint && activeXY && (
        <g className="map-callout-group" pointerEvents="none">
          <circle className="map-ring" cx={activeXY[0]} cy={activeXY[1]} r={13} />
          <text
            className="map-callout"
            x={activeXY[0] + 18}
            y={activeXY[1] - 12}
            textAnchor={activeXY[0] > 620 ? 'end' : 'start'}
          >
            {activePoint.name ?? 'Place'} · {activePoint.count}
          </text>
        </g>
      )}
    </svg>
  );
}
