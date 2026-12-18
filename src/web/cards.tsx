import { useEffect, useState } from 'react';
import type { Card } from '../shared/types';
import { useViewer } from './lightbox';
import { useUrls } from './urls';
import { placeKey, WorldMap } from './WorldMap';

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function formatKm(km?: number): string {
  if (!km || km <= 0) return '0 km';
  if (km >= 10_000) return `${Math.round(km / 1000)}k km`;
  if (km >= 1000) return `${(km / 1000).toFixed(1)}k km`;
  return `${Math.round(km)} km`;
}

function monthYear(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
}

function CountUp({ value }: { value: string }) {
  const numeric = /^[\d,]+$/.test(value);
  const target = numeric ? Number(value.replace(/,/g, '')) : 0;
  const [shown, setShown] = useState(0);

  useEffect(() => {
    if (!numeric) return;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    if (reduce) {
      setShown(target);
      return;
    }
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / 900);
      setShown(Math.round(target * (1 - Math.pow(1 - t, 3))));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [numeric, target]);

  return <>{numeric ? shown.toLocaleString('en-US') : value}</>;
}

function Cover({ card }: { card: Extract<Card, { kind: 'cover' }> }) {
  const { asset } = useUrls();
  const src = asset(card.assetId);
  return (
    <div className="card card-cover">
      {src && <img className="ambient" src={src} alt="" aria-hidden />}
      <p className="eyebrow">Year in review</p>
      <h1 className="year">{card.year}</h1>
      <p className="lede">{card.subtitle}</p>
    </div>
  );
}

function Numbers({ card }: { card: Extract<Card, { kind: 'numbers' }> }) {
  return (
    <div className="card">
      <p className="eyebrow">By the numbers</p>
      <h2 className="title">{card.title}</h2>
      {card.subtitle && <p className="lede small">{card.subtitle}</p>}
      <div className="stat-grid">
        {card.stats.map((stat) => (
          <div className="stat" key={stat.label}>
            <div className="stat-value">
              <CountUp value={stat.value} />
            </div>
            <div className="stat-label">{stat.label}</div>
            {stat.hint && <div className="stat-hint">{stat.hint}</div>}
          </div>
        ))}
      </div>
    </div>
  );
}

function Bars({ card }: { card: Extract<Card, { kind: 'bars' }> }) {
  const max = Math.max(1, ...card.data.map((month) => month.value));
  const [selected, setSelected] = useState(card.highlight);
  const picked = card.data[selected];

  return (
    <div className="card">
      <p className="eyebrow">The rhythm</p>
      <h2 className="title">{card.title}</h2>
      {card.subtitle && <p className="lede small">{card.subtitle}</p>}
      <p className="bar-readout" aria-live="polite">
        {picked && (
          <>
            <b>{MONTH_NAMES[selected]}</b> · {picked.value.toLocaleString('en-US')}{' '}
            {picked.value === 1 ? 'photo' : 'photos'}
          </>
        )}
      </p>
      <div className="bars" role="group" aria-label="Photos taken per month">
        {card.data.map((month, index) => {
          const height = Math.max(3, Math.round((month.value / max) * 100));
          const isPeak = index === card.highlight;
          const isSelected = index === selected;
          return (
            <button
              type="button"
              key={month.label}
              className={`bar-col${isPeak ? ' is-peak' : ''}${isSelected ? ' is-selected' : ''}`}
              onMouseEnter={() => setSelected(index)}
              onFocus={() => setSelected(index)}
              onClick={() => setSelected(index)}
              aria-pressed={isSelected}
              aria-label={`${MONTH_NAMES[index]}: ${month.value} photos`}
            >
              <div className="bar-track">
                <div className="bar-fill" style={{ height: `${height}%` }} />
              </div>
              <span className="bar-label">{month.label}</span>
              <span className="bar-count">{month.value}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function People({
  card,
  actions,
}: {
  card: Extract<Card, { kind: 'people' }>;
  actions?: CardActions;
}) {
  const { person: personUrl } = useUrls();
  return (
    <div className="card">
      <p className="eyebrow">The cast</p>
      <h2 className="title">{card.title}</h2>
      {card.subtitle && <p className="lede small">{card.subtitle}</p>}
      <div className="people-grid">
        {card.people.map((entry) => (
          <div className="person" key={entry.id}>
            <div className="avatar">
              <img src={personUrl(entry.id, entry.name)} alt={entry.name} loading="lazy" />
            </div>
            <div className="person-name">{entry.name}</div>
            <div className="person-count">
              {entry.count} {entry.count === 1 ? 'photo' : 'photos'}
            </div>
            {actions && (
              <button
                type="button"
                className="hide-btn"
                onClick={() => actions.hidePerson(entry.id)}
                aria-label={`Hide ${entry.name} from this recap`}
                title="Hide from this recap"
              >
                Hide
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function Milestones({ card }: { card: Extract<Card, { kind: 'milestones' }> }) {
  const { asset } = useUrls();
  const openViewer = useViewer();
  const ids = card.items.flatMap((item) => (item.assetId ? [item.assetId] : []));

  return (
    <div className="card">
      <p className="eyebrow">The calendar</p>
      <h2 className="title">{card.title}</h2>
      {card.subtitle && <p className="lede small">{card.subtitle}</p>}
      <ul className="milestones">
        {card.items.map((item) => {
          const src = asset(item.assetId);
          const index = item.assetId ? ids.indexOf(item.assetId) : -1;
          return (
            <li className="milestone" key={item.label}>
              {src && index >= 0 ? (
                <button
                  type="button"
                  className="tap milestone-thumb"
                  onClick={() => openViewer(ids, index)}
                  aria-label={`Open ${item.label.toLowerCase()} photo`}
                >
                  <img src={src} alt="" loading="lazy" />
                </button>
              ) : (
                <div className="milestone-thumb" />
              )}
              <div className="milestone-text">
                <span className="milestone-label">{item.label}</span>
                <strong className="milestone-value">{item.value}</strong>
                {item.detail && <span className="milestone-detail">{item.detail}</span>}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function formatPlaceCount(value: number): string {
  return value.toLocaleString('en-US');
}

function Places({ card }: { card: Extract<Card, { kind: 'places' }> }) {
  const [active, setActive] = useState<string | null>(null);

  return (
    <div className="card card-places">
      <p className="eyebrow">The map</p>
      <h2 className="title">{card.title}</h2>
      <p className="lede small">{card.subtitle}</p>

      <div className="places-layout">
        <div className="map-wrap">
          <WorldMap
            points={card.points}
            home={card.home}
            active={active}
            onSelect={setActive}
          />
        </div>

        <div className="places-side">
          <ul className="place-list">
            {card.entries.map((entry, index) => {
              const key =
                entry.lat !== undefined && entry.lon !== undefined
                  ? placeKey({ lat: entry.lat, lon: entry.lon })
                  : null;
              const isActive = key !== null && key === active;
              return (
                <li
                  key={`${entry.name}-${index}`}
                  className={`${entry.home ? 'home' : ''}${isActive ? ' is-active' : ''}`}
                >
                  <button
                    type="button"
                    className="place-btn"
                    disabled={!key}
                    aria-pressed={isActive}
                    onMouseEnter={() => {
                      if (key) setActive(key);
                    }}
                    onFocus={() => {
                      if (key) setActive(key);
                    }}
                    onClick={() => {
                      if (key) setActive((current) => (current === key ? null : key));
                    }}
                  >
                    <span className="place-name">
                      {entry.name}
                      {entry.home && <em>home</em>}
                    </span>
                    <span className="place-count">{formatPlaceCount(entry.count)}</span>
                  </button>
                </li>
              );
            })}
          </ul>

          <div className="place-meta">
            <div>
              <b>{card.places}</b>
              <span>places</span>
            </div>
            {card.countries > 0 && (
              <div>
                <b>{card.countries}</b>
                <span>{card.countries === 1 ? 'country' : 'countries'}</span>
              </div>
            )}
            {card.routeKm > 0 && (
              <div>
                <b>≈ {formatKm(card.routeKm)}</b>
                <span>between</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function Duo({ card }: { card: Extract<Card, { kind: 'duo' }> }) {
  const { person: personUrl, asset } = useUrls();
  const openViewer = useViewer();
  const from = monthYear(card.firstAt);
  const to = monthYear(card.lastAt);
  const range = from && to && from !== to ? `${from} – ${to}` : from || to;

  return (
    <div className="card">
      <p className="eyebrow">The duo</p>
      <h2 className="title">{card.title}</h2>
      <p className="lede small">{card.subtitle}</p>

      <div className="duo">
        <div className="duo-faces">
          <div className="duo-face">
            <img src={personUrl(card.a.id, card.a.name)} alt={card.a.name} loading="lazy" />
            <strong>{card.a.name}</strong>
          </div>
          <span className="duo-amp" aria-hidden>
            ×
          </span>
          <div className="duo-face">
            <img src={personUrl(card.b.id, card.b.name)} alt={card.b.name} loading="lazy" />
            <strong>{card.b.name}</strong>
          </div>
        </div>

        <div className="duo-meta">
          <div className="duo-count">
            {card.count.toLocaleString('en-US')}
            <span>photos together</span>
          </div>
          {range && <div className="duo-range">{range}</div>}
        </div>
      </div>

      {card.assetIds.length > 0 && (
        <div className="duo-strip">
          {card.assetIds.map((id, index) => {
            const src = asset(id);
            return src ? (
              <button
                key={id}
                type="button"
                className="tap"
                onClick={() => openViewer(card.assetIds, index)}
                aria-label={`Open photo ${index + 1} of ${card.assetIds.length}`}
              >
                <img src={src} alt="" loading="lazy" />
              </button>
            ) : null;
          })}
        </div>
      )}
    </div>
  );
}

function Shot({
  card,
  actions,
}: {
  card: Extract<Card, { kind: 'image' }>;
  actions?: CardActions;
}) {
  const { asset } = useUrls();
  const openViewer = useViewer();
  const src = asset(card.assetId);

  return (
    <div className="card card-shot">
      <figure className="shot">
        {src ? (
          <button
            type="button"
            className="tap"
            onClick={() => openViewer(card.assetId ? [card.assetId] : [])}
            aria-label="Open photo full size"
          >
            <img src={src} alt={card.title} />
          </button>
        ) : (
          <div className="shot-empty" />
        )}
        <figcaption className="shot-caption">
          <span className="eyebrow">{card.caption ?? 'One for the wall'}</span>
          <h2 className="title tight">{card.title}</h2>
          {card.subtitle && <p className="lede small">{card.subtitle}</p>}
          {actions && card.assetId && (
            <button
              type="button"
              className="hide-btn inline"
              onClick={() => actions.hideAsset(card.assetId as string)}
            >
              Hide this photo
            </button>
          )}
        </figcaption>
      </figure>
    </div>
  );
}

function Closing({
  card,
  onRestart,
}: {
  card: Extract<Card, { kind: 'closing' }>;
  onRestart: () => void;
}) {
  const { asset } = useUrls();
  const src = asset(card.assetId);
  return (
    <div className="card card-cover card-closing">
      {src && <img className="ambient" src={src} alt="" aria-hidden />}
      <p className="eyebrow">End of reel</p>
      <h1 className="year small-year">{card.year}</h1>
      <h2 className="title tight">{card.title}</h2>
      <p className="lede">{card.subtitle}</p>
      <button className="btn primary" type="button" onClick={onRestart}>
        Start over
      </button>
    </div>
  );
}

function Semantic({ card }: { card: Extract<Card, { kind: 'semantic' }> }) {
  const { asset } = useUrls();
  const openViewer = useViewer();
  return (
    <div className="card card-semantic">
      <p className="eyebrow">AI picks · {card.label}</p>
      <h2 className="title">{card.title}</h2>
      <p className="lede small">{card.subtitle}</p>
      <div className="semantic-grid">
        {card.assetIds.slice(0, 4).map((id, index) => {
          const src = asset(id);
          return src ? (
            <button
              key={id}
              type="button"
              className="tap"
              onClick={() => openViewer(card.assetIds, index)}
              aria-label={`Open photo ${index + 1}`}
            >
              <img src={src} alt="" loading="lazy" />
            </button>
          ) : null;
        })}
      </div>
      <p className="semantic-note">{card.count} close matches from smart search</p>
    </div>
  );
}

export type CardActions = {
  hidePerson: (id: string) => void;
  hideAsset: (id: string) => void;
};

export function CardView({
  card,
  onRestart,
  actions,
}: {
  card: Card;
  onRestart: () => void;
  actions?: CardActions;
}) {
  switch (card.kind) {
    case 'cover':
      return <Cover card={card} />;
    case 'numbers':
      return <Numbers card={card} />;
    case 'bars':
      return <Bars card={card} />;
    case 'milestones':
      return <Milestones card={card} />;
    case 'people':
      return <People card={card} actions={actions} />;
    case 'places':
      return <Places card={card} />;
    case 'duo':
      return <Duo card={card} />;
    case 'semantic':
      return <Semantic card={card} />;
    case 'image':
      return <Shot card={card} actions={actions} />;
    case 'closing':
      return <Closing card={card} onRestart={onRestart} />;
    default:
      return null;
  }
}
