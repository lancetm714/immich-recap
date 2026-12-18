import { createContext, useContext, useEffect } from 'react';
import { useUrls } from './urls';

export type Viewer = { ids: string[]; index: number };
export type OpenViewer = (ids: string[], index?: number) => void;

export const ViewerContext = createContext<OpenViewer>(() => {});

export function useViewer(): OpenViewer {
  return useContext(ViewerContext);
}

type Props = {
  viewer: Viewer | null;
  onMove: (index: number) => void;
  onClose: () => void;
};

export function Lightbox({ viewer, onMove, onClose }: Props) {
  const { asset } = useUrls();
  const count = viewer?.ids.length ?? 0;
  const index = viewer?.index ?? 0;

  useEffect(() => {
    if (!viewer) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        onMove(Math.min(count - 1, index + 1));
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        onMove(Math.max(0, index - 1));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [viewer, index, count, onMove, onClose]);

  if (!viewer) return null;
  const src = asset(viewer.ids[index]);

  return (
    <div className="lightbox" role="dialog" aria-modal="true" aria-label="Photo viewer" onClick={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <figure className="lightbox-frame" onClick={(event) => event.stopPropagation()}>
        {src && <img src={src} alt="" />}
        <figcaption>
          {index + 1} / {count}
        </figcaption>
      </figure>
      <button className="lb-btn lb-close" type="button" aria-label="Close photo" onClick={onClose}>
        ×
      </button>
      {index > 0 && (
        <button
          className="lb-btn lb-prev"
          type="button"
          aria-label="Previous photo"
          onClick={() => onMove(index - 1)}
        >
          ‹
        </button>
      )}
      {index < count - 1 && (
        <button
          className="lb-btn lb-next"
          type="button"
          aria-label="Next photo"
          onClick={() => onMove(index + 1)}
        >
          ›
        </button>
      )}
    </div>
  );
}
