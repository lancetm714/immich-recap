import { useEffect, useRef, useState } from 'react';
import { useUrls } from './urls';

const INTERVAL_MS = 5000;

type Frame = { seq: number; id: string };

export function shuffled<T>(items: readonly T[]): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function Backdrop({ ids, enabled }: { ids: string[]; enabled: boolean }) {
  const { asset } = useUrls();
  const [order] = useState(() => shuffled(ids));
  const [frames, setFrames] = useState<Frame[]>([]);
  const sequence = useRef(0);

  useEffect(() => {
    if (!enabled || order.length === 0) return;

    const push = () => {
      const seq = sequence.current;
      sequence.current += 1;
      const id = order[seq % order.length];
      setFrames((current) => [...current.slice(-1), { seq, id }]);
    };

    push();
    const timer = window.setInterval(push, INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [enabled, order]);

  if (!enabled) return null;

  return (
    <div className="bg-layer" aria-hidden="true">
      {frames.map((frame, index) => {
        const src = asset(frame.id);
        if (!src) return null;
        const leaving = index < frames.length - 1;
        return (
          <div key={frame.seq} className={`bg-frame${leaving ? ' is-leaving' : ''}`}>
            <img src={src} alt="" className={frame.seq % 2 === 0 ? 'pan-a' : 'pan-b'} />
          </div>
        );
      })}
      <div className="bg-veil" />
    </div>
  );
}
