import { useState, useEffect, useMemo, useRef, type PointerEvent } from 'react';
import { Button, Modal } from '../components/ui';
import {
  cellLines,
  ground,
  merge,
  split,
  serialize,
  type Track,
  type Rect,
  type Cell,
  type Report,
} from './studioCore';
import { render, type Bank } from './sprites';
import { rectangle } from './air';
import './studio.css';
function useImage(blob?: Blob) {
  const [url, set] = useState('');
  useEffect(() => {
    if (!blob) {
      set('');
      return;
    }
    const u = URL.createObjectURL(blob);
    set(u);
    return () => URL.revokeObjectURL(u);
  }, [blob]);
  return url;
}
type Props = {
  report: Report;
  initial: Track[];
  bank: Bank;
  scale: number;
  damage: number;
  apply: (r: Report, t: Track[]) => void;
  close: () => void;
};
type Tool = 'body' | 'attack' | 'offset';
const colors = { body: '#42cef7', attack: '#ff745d' };
export function Studio({ report, initial, bank, scale, damage, apply, close }: Props) {
  const [list, set] = useState(initial),
    [index, select] = useState(0),
    [frame, seek] = useState(0),
    [playing, play] = useState(false);
  const [tool, choose] = useState<Tool>('body'),
    [error, fail] = useState(''),
    [suffix, name] = useState(''),
    [tail, pick] = useState(''),
    [zoom, magnify] = useState(1);
  const history = useRef<{ list: Track[]; index: number; frame: number }[]>([]);
  const drag = useRef<{ x: number; y: number; cell: Cell; resize: boolean } | null>(null);
  const a = list[index],
    c = a.cells[frame],
    src = c.source;
  const source = useMemo(() => {
    try {
      const sprite = bank.sprites.get(src.id);
      return sprite && render(sprite, 1, src.flip);
    } catch {
      return undefined;
    }
  }, [bank, src]);
  const blobs = useMemo(() => new Map(report.assets.map((a) => [a.path, a.blob])), [report.assets]);
  const orig = useImage(source?.blob),
    url = useImage(blobs.get(c.path));
  const selected = tool === 'offset' ? undefined : c[tool];
  const prev = a.cells[frame - 1];
  function mark() {
    history.current = [...history.current.slice(-39), { list, index, frame }];
    play(false);
    fail('');
  }
  function reset(i: number) {
    select(i);
    seek(0);
    pick('');
    name('');
    play(false);
    fail('');
  }
  function edit(p: Partial<Cell>, record = true) {
    if (record) mark();
    const cells = a.cells.slice();
    cells[frame] = { ...c, ...p };
    const all = list.slice();
    all[index] = { ...a, cells };
    set(all);
  }
  function run(fn: () => void) {
    try {
      fail('');
      fn();
    } catch (e) {
      fail(e instanceof Error ? e.message : String(e));
    }
  }
  useEffect(() => {
    if (!playing) return;
    const timer = setTimeout(
      () => seek(frame + 1 < a.cells.length ? frame + 1 : (a.loop ?? 0)),
      c.delay < 0 ? 800 : Math.max(10, c.delay * 10),
    );
    return () => clearTimeout(timer);
  }, [a, frame, playing, c.delay]);
  function point(e: PointerEvent<SVGSVGElement>) {
    const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(e.currentTarget.getScreenCTM()!.inverse());
    return { x: Math.round(pt.x), y: Math.round(pt.y) };
  }
  function draw(target: boolean) {
    const factor = target ? scale : 1;
    const x = target ? c.x : (source?.x ?? 0) - src.x,
      y = target ? c.y : (source?.y ?? 0) - src.y;
    const img = target ? url : orig;
    const w = target ? Math.max(1, Math.round((source?.w ?? 1) * scale)) : source?.w;
    const h = target ? Math.max(1, Math.round((source?.h ?? 1) * scale)) : source?.h;
    const extent = factor / zoom;
    return (
      <div>
        <div className="st-title">
          <b>{target ? 'OpenBOR · ' + a.name : 'MUGEN · ' + c.action}</b>
          <span>
            {target
              ? c.delay < 0
                ? 'Hold'
                : c.delay + ' cs'
              : src.ticks < 0
                ? 'Hold'
                : src.ticks + ' ticks'}
          </span>
        </div>
        <svg
          aria-label={target ? 'OpenBOR canvas' : 'MUGEN canvas'}
          viewBox={[-155 * extent, -164 * extent, 310 * extent, 210 * extent].join(' ')}
          onPointerDown={(e) => {
            if (!target || (!selected && tool !== 'offset')) return;
            mark();
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = { ...point(e), cell: c, resize: (e.target as Element).hasAttribute('data-size') };
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (!target || !d) return;
            const p = point(e),
              dx = p.x - d.x,
              dy = p.y - d.y;
            if (tool === 'offset') edit({ x: d.cell.x - dx, y: d.cell.y - dy }, false);
            else {
              const box = d.cell[tool];
              if (box) {
                const [l, t, w, h] = box;
                edit(
                  {
                    [tool]: d.resize
                      ? [l, t, Math.max(1, w + dx), Math.max(1, h + dy)]
                      : [l + dx, t + dy, w, h],
                  },
                  false,
                );
              }
            }
          }}
          onLostPointerCapture={() => (drag.current = null)}
          onPointerUp={() => (drag.current = null)}
        >
          <path
            stroke="#70809b"
            strokeDasharray="4 3"
            vectorEffect="non-scaling-stroke"
            d="M -5000 0 H 5000 M0 -5000 V5000"
          />
          {img ? (
            <image href={img} x={-x} y={-y} width={w} height={h} />
          ) : (
            <text fill="#eee" fontSize={12 * extent} textAnchor="middle" y={-50 * extent}>
              No image
            </text>
          )}
          {(['body', 'attack'] as const).map((k) =>
            (target ? (c[k] ? [c[k]!] : []) : src[k].map((b) => rectangle([b], x, y, 1, true)!)).map(
              ([l, t, w, h], i) => (
                <rect
                  key={k + i}
                  x={l - x}
                  y={t - y}
                  width={w}
                  height={h}
                  stroke={colors[k]}
                  strokeWidth={target && tool === k ? 2 : 1}
                  vectorEffect="non-scaling-stroke"
                  fill={colors[k] + '19'}
                />
              ),
            ),
          )}
          {target && selected && (
            <rect
              data-size=""
              style={{ cursor: 'nwse-resize' }}
              x={selected[0] + selected[2] - x - 5 * extent}
              y={selected[1] + selected[3] - y - 5 * extent}
              width={10 * extent}
              height={10 * extent}
              fill="white"
            />
          )}
        </svg>
      </div>
    );
  }
  function num(label: string, value: number, fn: (v: number) => void, min = -9999) {
    return (
      <label>
        {label}
        <input
          className="input"
          type="number"
          min={min}
          value={value}
          onChange={(e) => fn(Math.max(min, Math.trunc(+e.target.value)))}
        />
      </label>
    );
  }
  return (
    <Modal
      open
      wide
      title="Conversion studio"
      subtitle="Source frames stay unchanged. Apply your edits to the import preview."
      onClose={close}
      footer={
        <>
          <Button onClick={close}>Cancel</Button>
          <Button
            disabled={!history.current.length}
            onClick={() => {
              const h = history.current.pop()!;
              set(h.list);
              reset(h.index);
              seek(h.frame);
            }}
          >
            Undo
          </Button>
          <Button variant="primary" onClick={() => run(() => apply(serialize(report, list), list))}>
            Apply edits
          </Button>
        </>
      }
    >
      <div className="mc mg st">
        <div className="mg-row">
          <select
            aria-label="Studio animation"
            className="input"
            value={index}
            onChange={(e) => reset(+e.target.value)}
          >
            {list.map((t, i) => (
              <option key={i} value={i}>
                {t.name} · {t.cells.length} frames
              </option>
            ))}
          </select>
          <Button onClick={() => play(!playing)}>{playing ? 'Pause' : 'Play both'}</Button>
          <Button
            onClick={() => {
              seek(Math.max(0, frame - 1));
              play(false);
            }}
          >
            Previous
          </Button>
          <Button
            onClick={() => {
              seek(Math.min(a.cells.length - 1, frame + 1));
              play(false);
            }}
          >
            Next frame
          </Button>
          <select aria-label="Zoom" className="input" value={zoom} onChange={(e) => magnify(+e.target.value)}>
            {[0.5, 1, 1.5, 2, 3].map((z) => (
              <option key={z} value={z}>
                {z}×
              </option>
            ))}
          </select>
        </div>
        <div className="st-pair">
          {draw(false)}
          {draw(true)}
        </div>
        <div className="mg-row">
          <span>
            Frame {frame + 1} / {a.cells.length}
          </span>
          <input
            aria-label="Studio frame"
            type="range"
            min={0}
            max={a.cells.length - 1}
            value={frame}
            onChange={(e) => {
              play(false);
              seek(+e.target.value);
            }}
          />
          <span>Sprite {src.id}</span>
        </div>
        <div className="mg-row">
          <div className="segmented">
            {(['body', 'attack', 'offset'] as const).map((k, i) => (
              <button type="button" key={k} className={tool === k ? 'active' : ''} onClick={() => choose(k)}>
                {['Body box', 'Attack box', 'Offset'][i]}
              </button>
            ))}
          </div>
          {tool !== 'offset' && (
            <Button
              onClick={() =>
                edit({
                  [tool]: selected ? undefined : [c.x - 12, c.y - 36, 24, 30],
                  damage: tool === 'attack' && !selected ? damage : c.damage,
                })
              }
            >
              {selected ? 'Remove box' : 'Add box'}
            </Button>
          )}
          <Button
            onClick={() =>
              run(() => {
                const cells = a.cells.map((cell) => ground(cell, bank, scale));
                mark();
                set(list.map((t) => (t === a ? { ...a, cells } : t)));
                choose('offset');
              })
            }
          >
            Align feet
          </Button>
        </div>
        <div className="st-fields">
          {tool === 'offset' ? (
            <>
              {num('Offset X', c.x, (x) => edit({ x }))}
              {num('Offset Y', c.y, (y) => edit({ y }))}
            </>
          ) : (
            selected
              ?.map((v, i) =>
                num(
                  ['Box X', 'Box Y', 'Width', 'Height'][i],
                  v,
                  (n) => {
                    const box = selected.slice() as Rect;
                    box[i] = n;
                    edit({ [tool]: box });
                  },
                  i > 1 ? 1 : -9999,
                ),
              )
              .map((el, i) => <div key={i}>{el}</div>)
          )}
          {tool === 'attack' && selected && num('Damage', c.damage, (damage) => edit({ damage }), 0)}
          {num('Delay (cs)', c.delay, (delay) => edit({ delay: delay || 1 }), -1)}
        </div>
        <p>
          Drag in OpenBOR to move the selected box or offset. Drag the white corner to resize. Align feet
          centers every frame on its lowest visible pixels. Use it for grounded poses only.
        </p>
        <details className="mg-panel">
          <summary>Split or merge animations</summary>
          <p>Split before the current frame. The first part keeps the original name and move settings.</p>
          <div className="mg-row">
            <input
              className="input"
              aria-label="Second animation name"
              placeholder="New animation name"
              value={suffix}
              onChange={(e) => name(e.target.value)}
            />
            <Button
              disabled={!frame}
              onClick={() =>
                run(() => {
                  const out = split(list, index, frame, suffix);
                  mark();
                  set(out);
                  reset(index + 1);
                })
              }
            >
              Split here
            </Button>
          </div>
          <p>
            Merge appends another animation and removes its separate entry. The first loop wins. A hold at the
            join becomes 1 cs.
          </p>
          <div className="mg-row">
            <select
              className="input"
              aria-label="Merge animation"
              value={tail}
              onChange={(e) => pick(e.target.value)}
            >
              <option value="">Choose animation</option>
              {list.map(
                (t, i) =>
                  i !== index && (
                    <option key={i} value={i}>
                      {t.name}
                    </option>
                  ),
              )}
            </select>
            <Button
              disabled={!tail}
              onClick={() =>
                run(() => {
                  const out = merge(list, index, +tail, report.plan.raw);
                  mark();
                  set(out);
                  reset(index - (+tail < index ? 1 : 0));
                })
              }
            >
              Merge into {a.name}
            </Button>
          </div>
        </details>
        <details className="mg-panel">
          <summary>OpenBOR frame code</summary>
          <pre>{cellLines(c, prev).join('\n')}</pre>
        </details>
        {error && <div role="alert">{error}</div>}
      </div>
    </Modal>
  );
}
