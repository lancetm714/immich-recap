import { useEffect, useState } from 'react';
import type { HiddenSet, Recap } from '../shared/types';
import { ApiError, fetchRecap, fetchShare, fetchYears, saveHidden, type SharePayload } from './api';
import { Story } from './Story';
import { UrlsContext, shareUrls, viewerUrls } from './urls';

function shareTokenFromPath(): string | null {
  const match = window.location.pathname.match(/^\/s\/([A-Za-z0-9_-]+)\/?$/);
  return match ? match[1] : null;
}

function Screen({
  eyebrow,
  title,
  detail,
  action,
}: {
  eyebrow: string;
  title: string;
  detail?: string;
  action?: { label: string; onClick: () => void };
}) {
  return (
    <div className="screen">
      <div className="panel">
        <p className="eyebrow">{eyebrow}</p>
        <h1 className="screen-title">{title}</h1>
        {detail && <p className="muted">{detail}</p>}
        {action && (
          <button className="btn primary" type="button" onClick={action.onClick}>
            {action.label}
          </button>
        )}
      </div>
    </div>
  );
}

export default function App() {
  const shareToken = shareTokenFromPath();

  const [years, setYears] = useState<number[]>([]);
  const [year, setYear] = useState<number>(new Date().getFullYear());
  const [seed, setSeed] = useState<number>(0);
  const [recap, setRecap] = useState<Recap | null>(null);
  const [loading, setLoading] = useState(!shareToken);
  const [error, setError] = useState<string | null>(null);

  const [share, setShare] = useState<SharePayload | null>(null);
  const [shareError, setShareError] = useState<{ status: number; message: string } | null>(null);
  const [hiding, setHiding] = useState(false);

  const hideItems = (next: HiddenSet) => {
    setHiding(true);
    saveHidden(year, seed, next)
      .then((data) => setRecap(data))
      .catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)))
      .finally(() => setHiding(false));
  };

  useEffect(() => {
    if (shareToken) return;
    let alive = true;
    fetchYears()
      .then((data) => {
        if (!alive) return;
        setYears(data.years);
        setYear((current) => (data.years.includes(current) ? current : (data.years[0] ?? current)));
      })
      .catch((err: unknown) => {
        if (alive) setError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      alive = false;
    };
  }, [shareToken]);

  useEffect(() => {
    if (shareToken) return;
    let alive = true;
    setLoading(true);
    setError(null);
    fetchRecap(year, seed)
      .then((data) => {
        if (alive) setRecap(data);
      })
      .catch((err: unknown) => {
        if (alive) setError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [shareToken, year, seed]);

  useEffect(() => {
    if (!shareToken) return;
    let alive = true;
    fetchShare(shareToken)
      .then((data) => {
        if (alive) setShare(data);
      })
      .catch((err: unknown) => {
        if (alive) {
          const status = err instanceof ApiError ? err.status : 0;
          setShareError({
            status,
            message: err instanceof Error ? err.message : String(err),
          });
        }
      });
    return () => {
      alive = false;
    };
  }, [shareToken]);

  if (shareToken) {
    if (shareError) {
      const expired = shareError.status === 410;
      return (
        <Screen
          eyebrow={expired ? 'Link expired' : 'Recap unavailable'}
          title={expired ? 'This recap has expired.' : 'That link does not work.'}
          detail={
            expired
              ? 'Ask the person who shared it for a fresh link.'
              : 'It may have been revoked, or the address is incomplete.'
          }
        />
      );
    }

    if (!share) {
      return <Screen eyebrow="Shared recap" title="Opening the year…" detail="One moment." />;
    }

    return (
      <UrlsContext.Provider value={shareUrls(shareToken)}>
        <Story
          recap={share.recap}
          years={[]}
          year={share.recap.year}
          share={{ expiresAt: share.expiresAt }}
        />
      </UrlsContext.Provider>
    );
  }

  if (error) {
    return (
      <Screen
        eyebrow="Recap unavailable"
        title="Something broke."
        detail={error}
        action={{ label: 'Try again', onClick: () => setSeed((value) => value + 1) }}
      />
    );
  }

  if (!recap) {
    return (
      <Screen
        eyebrow="Building your recap"
        title="Cutting the year…"
        detail={loading ? 'This can take a moment on first run.' : undefined}
      />
    );
  }

  return (
    <UrlsContext.Provider value={viewerUrls}>
      <Story
        recap={recap}
        years={years}
        year={year}
        busy={loading || hiding}
        onYear={(next) => {
          if (next !== year) setYear(next);
        }}
        onShuffle={() => setSeed((value) => value + 1)}
        onHide={hideItems}
      />
    </UrlsContext.Provider>
  );
}
