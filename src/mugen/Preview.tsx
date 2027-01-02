import { useEffect, useMemo, useState } from 'react';
import { render, type Bank } from './sprites';
import { alignment } from './convert';
import type { Action } from './air';
import { Button } from '../components/ui';
export function Preview({
  action,
  bank,
  scale,
  merge,
}: {
  action: Action;
  bank: Bank;
  scale: number;
  merge: boolean;
}) {
  const [index, seek] = useState(0),
    [playing, play] = useState(true);
  const f = action.frames[index];
  const [url, setUrl] = useState('');
  const sprite = bank.sprites.get(f?.id);
  const img = useMemo(() => {
    try {
      return sprite && render(sprite, scale, f.flip);
    } catch {
      return undefined;
    }
  }, [sprite, scale, f]);
  useEffect(() => {
    if (!img) {
      setUrl('');
      return;
    }
    const u = URL.createObjectURL(img.blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [img]);
  useEffect(() => {
    if (!playing || !f || action.frames.length < 2) return;
    const t = setTimeout(
      () => seek((i) => (i + 1 < action.frames.length ? i + 1 : (action.loop ?? 0) % action.frames.length)),
      f.ticks < 0 ? 800 : Math.max(17, (f.ticks * 1000) / 60),
    );
    return () => clearTimeout(t);
  }, [index, playing, f, action]);
  if (!f) return <p>No readable frames</p>;
  const { ox, oy, body, attack } = alignment(f, img?.x ?? 0, img?.y ?? 0, scale, merge);
  const zoom = Math.max(1, scale);
  return (
    <div className="mg-preview">
      <h3>
        Action {action.id} · {action.frames.length} frames
      </h3>
      <svg
        viewBox={[-150 * zoom, -172 * zoom, 300 * zoom, 210 * zoom].join(' ')}
        aria-label="Animation preview"
      >
        <path d="M-1400 0 H1400 M0 -1500 V400" stroke="currentColor" opacity=".3" strokeDasharray="4 4" />
        {img && url ? (
          <image href={url} x={-ox} y={-oy} width={img.w} height={img.h} />
        ) : (
          <text textAnchor="middle" y="-45" fill="currentColor">
            {f.id.startsWith('-1,') ? 'Blank frame' : 'Unavailable • ' + f.id}
          </text>
        )}
        {[body, attack].map(
          (box, i) =>
            box && (
              <rect
                key={i}
                x={box[0] - ox}
                y={box[1] - oy}
                width={box[2]}
                height={box[3]}
                stroke={i ? '#fe6969' : '#39ccef'}
                fill={i ? '#fe696922' : '#39ccef22'}
              />
            ),
        )}
      </svg>
      <div className="mg-row">
        <Button onClick={() => play(!playing)}>{playing ? 'Pause' : 'Play'}</Button>
        <input
          aria-label="Preview frame"
          type="range"
          min={0}
          max={action.frames.length - 1}
          value={index}
          onChange={(e) => {
            play(false);
            seek(+e.target.value);
          }}
        />
      </div>
      <p>
        Frame {index + 1} · Sprite {f.id} · {f.ticks < 0 ? 'Hold' : f.ticks + ' ticks'}
      </p>
      <p>
        Blue body · Red attack · Offset {ox}, {oy}
      </p>
    </div>
  );
}
