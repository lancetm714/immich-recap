import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import type { Recap } from '../shared/types';
import { Backdrop, shuffled } from './Backdrop';
import { fetchBackdrop } from './api';
import { CardView } from './cards';
import { Lightbox, ViewerContext, type Viewer } from './lightbox';
import { ShareDialog } from './ShareDialog';

const AUTOPLAY_MS = 30000;

type Props = {
  recap: Recap;
  years: number[];
  year: number;
  busy?: boolean;
  share?: { expiresAt: string };
  onYear?: (year: number) => void;
  onShuffle?: () => void;
};

export function Story({ recap, years, year, busy, share, onYear, onShuffle }: Props) {
  const cards = recap.cards;
  const [index, setIndex] = useState(0);
  const [shareOpen, setShareOpen] = useState(false);
  const [viewer, setViewer] = useState<Viewer | null>(null);
  const [playing, setPlaying] = useState(true);
  const [ambient, setAmbient] = useState(true);
  const [pool, setPool] = useState<string[]>(recap.backdrop);
  const [poolVersion, setPoolVersion] = useState(0);
  const touchStart = useRef<number | null>(null);

  useEffect(() => {
    setIndex(0);
    setPool(recap.backdrop);
    setPoolVersion(0);
  }, [recap.year, recap.seed, recap.cards.length]);

  const refreshPhotos = async () => {
    try {
      const next = share
        ? shuffled(recap.backdrop)
        : await fetchBackdrop(recap.year, recap.backdrop.length);
      if (next.length > 0) {
        setPool(next);
        setPoolVersion((version) => version + 1);
      }
    } catch {
      // keep the current photos if the library request fails
    }
  };

  const go = useCallback(
    (delta: number) => {
      setIndex((current) => Math.min(cards.length - 1, Math.max(0, current + delta)));
    },
    [cards.length],
  );

  const jump = useCallback(
    (target: number) => {
      setIndex(Math.min(cards.length - 1, Math.max(0, target)));
    },
    [cards.length],
  );

  const openViewer = useCallback((ids: string[], start = 0) => {
    if (ids.length === 0) return;
    setViewer({ ids, index: Math.min(ids.length - 1, Math.max(0, start)) });
  }, []);

  const moveViewer = useCallback((next: number) => {
    setViewer((current) => (current ? { ...current, index: next } : current));
  }, []);

  const closeViewer = useCallback(() => setViewer(null), []);

  useEffect(() => {
    if (viewer) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'ArrowRight' || event.key === ' ' || event.key === 'Enter') {
        event.preventDefault();
        go(1);
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        go(-1);
      } else if (event.key === 'Home') {
        event.preventDefault();
        jump(0);
      } else if (event.key === 'End') {
        event.preventDefault();
        jump(cards.length - 1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [viewer, cards.length, go, jump]);

  useEffect(() => {
    if (!playing || viewer || shareOpen) return;
    if (index >= cards.length - 1) {
      setPlaying(false);
      return;
    }
    const timer = window.setTimeout(() => go(1), AUTOPLAY_MS);
    return () => window.clearTimeout(timer);
  }, [playing, index, viewer, shareOpen, cards.length, go]);

  const togglePlay = () => {
    if (!playing && index >= cards.length - 1) jump(0);
    setPlaying((current) => !current);
  };

  const hue = (200 + index * 47) % 360;
  const card = cards[index];
  const expiry = share
    ? new Date(share.expiresAt).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      })
    : '';

  return (
    <ViewerContext.Provider value={openViewer}>
      <div className="app" style={{ '--hue': hue } as CSSProperties}>
        <Backdrop key={`${recap.year}-${recap.seed}-${poolVersion}`} ids={pool} enabled={ambient} />

        <div className="progress" role="tablist" aria-label="Recap progress">
          {cards.map((entry, position) => (
            <button
              key={`${entry.kind}-${position}`}
              type="button"
              className={`seg${position <= index ? ' on' : ''}${position === index ? ' current' : ''}`}
              onClick={() => jump(position)}
              aria-label={`Go to card ${position + 1} of ${cards.length}`}
              aria-selected={position === index}
              role="tab"
            >
              <span />
            </button>
          ))}
        </div>

        <header className="topbar">
          <div className="brand">
            <span className="brand-mark" aria-hidden />
            <span className="brand-text">
              Immich <b>Recap</b>
            </span>
            {busy && <span className="busy">recomputing…</span>}
          </div>

          {share ? (
            <span className="share-badge">Shared · expires {expiry}</span>
          ) : (
            <div className="actions">
              <div
                className={`pills${years.length > 8 ? ' overflowing' : ''}`}
                role="group"
                aria-label="Year"
              >
                {years.map((option) => (
                  <button
                    key={option}
                    type="button"
                    className={`pill${option === year ? ' active' : ''}`}
                    onClick={() => onYear?.(option)}
                  >
                    {option}
                  </button>
                ))}
              </div>
              <button
                className="btn"
                type="button"
                onClick={onShuffle}
                title="Different cut of the same year"
              >
                Shuffle
              </button>
              <button
                className="btn accent"
                type="button"
                onClick={() => setShareOpen(true)}
                title="Create an expiring share link"
              >
                Share
              </button>
            </div>
          )}
        </header>

        <main
          className="stage"
          onTouchStart={(event) => {
            touchStart.current = event.touches[0]?.clientX ?? null;
          }}
          onTouchEnd={(event) => {
            const start = touchStart.current;
            touchStart.current = null;
            if (start == null) return;
            const delta = (event.changedTouches[0]?.clientX ?? start) - start;
            if (Math.abs(delta) > 40) go(delta < 0 ? 1 : -1);
          }}
        >
          <button className="zone left" type="button" aria-label="Previous card" onClick={() => go(-1)} />
          <div className="card-slot" key={`${recap.year}-${recap.seed}-${index}`}>
            <CardView card={card} onRestart={() => jump(0)} />
          </div>
          <button className="zone right" type="button" aria-label="Next card" onClick={() => go(1)} />
        </main>

        <footer className="hint">
          <span className="counter">
            {index + 1} / {cards.length}
          </span>
          <button
            type="button"
            className={`play${playing ? ' on' : ''}`}
            aria-pressed={playing}
            onClick={togglePlay}
          >
            {playing ? 'Pause' : 'Play'}
          </button>
          <button
            type="button"
            className={`play${ambient ? ' on' : ''}`}
            aria-pressed={ambient}
            onClick={() => setAmbient((current) => !current)}
          >
            Ambient
          </button>
          <button
            type="button"
            className="play"
            onClick={refreshPhotos}
            title="Swap in different background photos"
          >
            Photos
          </button>
          <span className="keys">← → · tap sides · swipe · tap photos</span>
        </footer>

        <ShareDialog
          open={shareOpen}
          onClose={() => setShareOpen(false)}
          year={recap.year}
          seed={recap.seed}
        />

        <Lightbox viewer={viewer} onMove={moveViewer} onClose={closeViewer} />
      </div>
    </ViewerContext.Provider>
  );
}
