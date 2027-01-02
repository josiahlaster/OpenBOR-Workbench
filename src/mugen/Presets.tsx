import { useState } from 'react';
import { Button } from '../components/ui';
import type { Action } from './air';
import type { Rules } from './combat';
import { useApp } from '../state/AppStore';
type Preset = {
  name: string;
  rows: { id: number; anim: string; command?: string; cost?: number }[];
  chain: string;
};
const key = 'obw.mugen.mapping.v1';
function read(): Preset[] {
  try {
    return JSON.parse(localStorage.getItem(key) || '[]');
  } catch {
    return [];
  }
}
export function Presets({
  actions,
  map,
  assign,
  rules,
  update,
}: {
  actions: Action[];
  map: string[];
  assign: (m: string[]) => void;
  rules: Rules;
  update: (r: Rules) => void;
}) {
  const { notify } = useApp();
  const [list, set] = useState(read),
    [name, pick] = useState('');
  function write(next: Preset[]) {
    try {
      localStorage.setItem(key, JSON.stringify(next));
      set(next);
      return true;
    } catch {
      notify('Browser storage unavailable.', 'error');
      return false;
    }
  }
  function save() {
    const title = window
      .prompt('Save animation mappings, commands and attack chain in this browser', name)
      ?.trim();
    if (!title || (list.some((p) => p.name === title) && !confirm('Replace ' + title + '?'))) return;
    const rows = actions.map((a, i) => ({
      id: a.id,
      anim: map[i],
      command: rules.edits[i]?.command,
      cost: rules.edits[i]?.cost,
    }));
    if (write([...list.filter((p) => p.name !== title), { name: title, rows, chain: rules.chain }])) {
      pick(title);
      notify('Mapping preset saved.', 'success');
    }
  }
  function apply() {
    const preset = list.find((p) => p.name === name);
    if (!preset) return;
    const rows = new Map(preset.rows.map((r) => [r.id, r]));
    const edits: Rules['edits'] = {};
    const next = actions.map((a, i) => {
      const row = rows.get(a.id);
      if (!row || !a.frames.length) return '';
      rows.delete(a.id);
      edits[i] = { command: row.command, cost: row.cost };
      return row.anim;
    });
    if (!next.some(Boolean)) {
      notify('No matching actions.', 'error');
      return;
    }
    assign(next);
    update({ ...rules, chain: preset.chain, edits });
    notify('Applied matching action IDs. Review commands and state choices.', 'success');
  }
  return (
    <details className="mg-panel">
      <summary>Mapping presets · {list.length}</summary>
      <p>
        Save names, commands, costs and attack chain by AIR action number in this browser. Applying a preset
        replaces selections and clears per-action overrides.
      </p>
      <div className="mg-row">
        <select
          className="input"
          style={{ width: 175 }}
          value={name}
          aria-label="Mapping preset"
          onChange={(e) => pick(e.target.value)}
        >
          <option value="">Choose preset</option>
          {list.map((p) => (
            <option key={p.name}>{p.name}</option>
          ))}
        </select>
        <Button onClick={save}>Save preset</Button>
        <Button onClick={apply} disabled={!name}>
          Apply
        </Button>
        <Button
          disabled={!name}
          onClick={() => {
            if (confirm('Delete ' + name + '?') && write(list.filter((p) => p.name !== name))) pick('');
          }}
        >
          Delete preset
        </Button>
      </div>
    </details>
  );
}
