import { useState, useEffect } from 'react';
import type { Action } from './air';
import { resolveMove, type Analysis, type Rules, type Edit } from './combat';
import { Button } from '../components/ui';
import type { Bank } from './sprites';
import { Preview } from './Preview';
import type { settings } from './convert';

type Props = {
  append: boolean;
  info: Analysis;
  rules: Rules;
  update: (r: Rules) => void;
  actions: Action[];
  map: string[];
  assign: (m: string[]) => void;
  bank: Bank;
  opts: typeof settings;
  act: string;
};
function Listen({ clip }: { clip?: Blob }) {
  const [src, set] = useState('');
  useEffect(() => {
    if (!clip) {
      set('');
      return;
    }
    const url = URL.createObjectURL(clip);
    set(url);
    return () => URL.revokeObjectURL(url);
  }, [clip]);
  return src ? (
    <audio controls preload="metadata" src={src} style={{ maxWidth: '100%', height: 34 }} />
  ) : null;
}
export function CombatPanel({ append, info, rules, update, actions, map, assign, bank, opts, act }: Props) {
  const [idx, select] = useState(() => {
    const first = map.indexOf('attack1');
    return first < 0 ? map.findIndex((m) => m.trim()) : first;
  });
  const [binding, bind] = useState(''),
    [clip, listen] = useState(() => [...info.sounds.keys()][0] || '');
  const action = actions[idx],
    edit = rules.edits[idx] || {},
    move = resolveMove(info, action.id, edit);
  const patch = (p: Partial<Rules>) => update({ ...rules, ...p });
  const change = (p: Edit) => patch({ edits: { ...rules.edits, [idx]: { ...edit, ...p } } });
  const choices = info.moves.filter((m) => m.action === action.id);
  const special = /^freespecial\d*$/i.test(map[idx].trim());
  const slot = Array.from({ length: 20 }, (_, i) => 'freespecial' + (i + 1)).find(
    (n) => !map.some((v) => (v.toLowerCase() === 'freespecial' ? 'freespecial1' : v.toLowerCase()) === n),
  );
  const sounds = [...info.sounds.keys()];
  const bindings = info.bindings;
  const picked = binding === '' ? undefined : bindings[+binding];
  const target = actions.findIndex((a) => a.id === picked?.action);
  const assigned = target >= 0 ? map[target] : '';
  const eligible = target >= 0 && (!assigned || /^(mugen_|freespecial)/i.test(assigned));
  const dest = /^freespecial/i.test(assigned) ? assigned : slot;
  function attach() {
    if (!picked || !dest || !eligible) return;
    if (
      assigned &&
      /^freespecial/i.test(assigned) &&
      !confirm('Replace the current command and source state for ' + assigned + '?')
    )
      return;
    const m = info.moves.find((m) => m.state === picked.state);
    assign(map.map((name, i) => (i === target ? dest : name)));
    patch({
      edits: {
        ...rules.edits,
        [target]: { ...rules.edits[target], state: picked.state, command: picked.keys, cost: m?.cost || 0 },
      },
    });
    select(target);
    bind('');
  }
  const soundOptions = sounds.map((k) => <option key={k}>{k}</option>);
  const sourceHits = move?.hits.map((h) => h.damage ?? 'expression').join(', ');
  const variants = [...info.colors].filter(([key]) => key !== act);
  return (
    <>
      {append && (
        <p>
          Append mode keeps the destination header unchanged. Add commands, attack chains and palette settings
          manually in its editor. Frame sounds, boxes and damage are included.
        </p>
      )}
      <div className="mg-row">
        <h3>Combat & audio</h3>
        <span>
          {info.moves.length} states · {info.sounds.size} sounds · {info.bindings.length} input matches
        </span>
      </div>
      <div className="mc-fields">
        <label>
          Damage source
          <select
            className="input"
            value={+rules.damage}
            onChange={(e) => patch({ damage: !!+e.target.value })}
          >
            <option value={1}>HitDef, then fallback ({opts.damage})</option>
            <option value={0}>Fallback only ({opts.damage})</option>
          </select>
        </label>
        <label>
          Sound import
          <select
            className="input"
            value={rules.sound}
            onChange={(e) => patch({ sound: e.target.value as Rules['sound'] })}
          >
            <option value="used">Assigned sounds only</option>
            <option value="all">All available sounds</option>
            <option value="off">Off</option>
          </select>
        </label>
        {!append && (
          <label>
            Attack chain
            <input
              className="input"
              placeholder="Example 1 1 2 3"
              value={rules.chain}
              onChange={(e) => patch({ chain: e.target.value })}
            />
          </label>
        )}
      </div>
      {!append && (
        <>
          <p>Use numbers from your selected attack animations. Leave blank to keep the engine default.</p>
          <details className="mg-panel">
            <summary>Map a special move · {bindings.length} candidates</summary>
            <div className="mc-fields">
              <label>
                Source command
                <select className="input" value={binding} onChange={(e) => bind(e.target.value)}>
                  <option value="">Choose a command…</option>
                  {bindings.map((b, i) => (
                    <option key={i} value={i}>
                      {b.name} · {b.input} → {b.action} (state {b.state})
                    </option>
                  ))}
                </select>
              </label>
              <Button disabled={!eligible || !dest} onClick={attach}>
                Assign {dest || 'move'}
              </Button>
            </div>
            {picked && (
              <p>
                {eligible
                  ? picked.keys || 'Enter an OpenBOR command manually after assigning.'
                  : 'Already mapped to ' + assigned + '. Clear this action in Animations first.'}
              </p>
            )}
            <p>
              Moves use animation, cost and input suggestions. Check release timing and diagonals. Helpers,
              projectile spawning, AI and conditional logic require manual work. Each action has one
              destination.
            </p>
          </details>
        </>
      )}
      <div className="mg-split">
        <div className="mg-form">
          <label>
            Adjust animation
            <select className="input" value={idx} onChange={(e) => select(+e.target.value)}>
              {actions.map(
                (a, i) =>
                  map[i]?.trim() && (
                    <option key={i} value={i}>
                      {map[i]} · {a.id}
                    </option>
                  ),
              )}
            </select>
          </label>
          {choices.length > 0 && (
            <label>
              Source state
              <select
                className="input"
                value={move?.state ?? ''}
                onChange={(e) => change({ state: +e.target.value })}
              >
                <option value="" disabled>
                  Choose a state
                </option>
                {choices.map((m, i) => (
                  <option key={i} value={m.state}>
                    {m.state} · {m.hits.length} hits · {m.cues.length} cues
                  </option>
                ))}
              </select>
            </label>
          )}
          {special && !append && (
            <>
              <label>
                OpenBOR command
                <input
                  className="input"
                  placeholder="D F A"
                  value={edit.command ?? ''}
                  onChange={(e) => change({ command: e.target.value })}
                />
              </label>
              <p>
                Directions U D F B, then A, A2, A3, A4, J or S. Suggested buttons a/b/c/x/y/z map to
                A/A2/A3/A4/S/J.
              </p>
              <label>
                MP cost
                <input
                  className="input"
                  type="number"
                  min={0}
                  value={edit.cost ?? 0}
                  onChange={(e) => change({ cost: +e.target.value })}
                />
              </label>
            </>
          )}
          <label>
            Damage override
            <input
              type="number"
              className="input"
              min={0}
              value={edit.damage ?? ''}
              placeholder={rules.damage && sourceHits ? 'HitDef ' + sourceHits : 'Fallback ' + opts.damage}
              onChange={(e) => change({ damage: e.target.value })}
            />
          </label>
          {move?.complex && (
            <p>Review this move in playtest. Some source controllers or conditions cannot be carried over.</p>
          )}
          <p>
            {action.frames.filter((f) => f.attack.length).length} attack frames ·{' '}
            {sourceHits ? 'HitDef damage ' + sourceHits : 'No literal damage detected'}
          </p>
          {rules.sound !== 'off' && !!sounds.length && (
            <>
              <label>
                Frame sound
                <select
                  className="input"
                  value={edit.sound ?? 'auto'}
                  onChange={(e) => change({ sound: e.target.value === 'auto' ? undefined : e.target.value })}
                >
                  <option value="auto">
                    Auto {move?.cues.map((c) => c.id + ' @ ' + (c.frame + 1)).join(' · ')}
                  </option>
                  <option value="">Silent</option>
                  {soundOptions}
                </select>
              </label>
              {edit.sound && (
                <label>
                  Play on frame
                  <input
                    className="input"
                    type="number"
                    min={1}
                    max={action.frames.length}
                    value={edit.frame ?? 1}
                    onChange={(e) => change({ frame: +e.target.value })}
                  />
                </label>
              )}
              <label>
                Impact sound
                <select
                  className="input"
                  value={edit.fx ?? 'auto'}
                  onChange={(e) => change({ fx: e.target.value === 'auto' ? undefined : e.target.value })}
                >
                  <option value="auto">
                    Auto{' '}
                    {move?.hits
                      .map((h) => h.fx)
                      .filter(Boolean)
                      .join(' · ')}
                  </option>
                  <option value="">Omit override</option>
                  {soundOptions}
                </select>
              </label>
            </>
          )}
        </div>
        <div className="mg-form">
          <Preview key={idx} action={action} bank={bank} scale={1} merge={opts.merge} />
          {!!sounds.length && (
            <>
              <label>
                Listen to sound
                <select className="input" value={clip} onChange={(e) => listen(e.target.value)}>
                  {soundOptions}
                </select>
              </label>
              <Listen clip={info.sounds.get(clip)} />
            </>
          )}
        </div>
      </div>
      {!append && !!variants.length && (
        <details className="mg-panel">
          <summary>Alternate palettes · {rules.palettes.length} selected</summary>
          <p>
            Choose up to 12 additional color sets. OpenBOR applies these by color index. Check special effects
            in playtest.
          </p>
          <div className="mc-fields">
            {variants.map(([key, colors]) => (
              <label key={key}>
                <span>
                  <input
                    type="checkbox"
                    checked={rules.palettes.includes(key)}
                    onChange={(e) =>
                      patch({
                        palettes: e.target.checked
                          ? [...rules.palettes, key]
                          : rules.palettes.filter((n) => n !== key),
                      })
                    }
                  />
                  {key.split('/').pop()}
                </span>
                <span style={{ height: 9, display: 'flex' }}>
                  {colors.slice(1).map(([r, g, b], i) => (
                    <i key={i} style={{ flex: 1, background: 'rgb(' + [r, g, b].join(',') + ')' }} />
                  ))}
                </span>
              </label>
            ))}
          </div>
        </details>
      )}
    </>
  );
}
