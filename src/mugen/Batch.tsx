import { useRef, useState } from 'react';
import { Button, Modal } from '../components/ui';
import { filesFromDrop } from '../components/ImportDialog';
import { useApp } from '../state/AppStore';
import { autoChoose, collect, readBank, type Files } from './files';
import { parseAir, suggested } from './air';
import { companions } from './combat';
import { convert, settings } from './convert';
import { addDraft } from './studioCore';
import type { Project } from '../core/types';

type Row = { files: Files; name: string; label: string; selected: boolean; error?: string };
async function scan(input: File[]) {
  const groups = new Map<string, File[]>(),
    rows: Row[] = [];
  for (const file of input) {
    const path = file.webkitRelativePath || file.name;
    const key = /\.(rar|zip)$/i.test(path) ? path : 'folder';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(file);
  }
  for (const [label, files] of groups) {
    if (!files.some((f) => /\.(air|zip|rar)$/i.test(f.name))) continue;
    try {
      const data = await collect(files);
      const dirs = new Set(
        [...data.keys()].filter((k) => /\.air$/i.test(k)).map((k) => k.slice(0, k.lastIndexOf('/') + 1)),
      );
      for (const dir of dirs) {
        const subset =
          dirs.size === 1
            ? data
            : new Map(
                [...data].filter(
                  ([k]) =>
                    k.startsWith(dir) &&
                    ![...dirs].some((other) => other !== dir && other.startsWith(dir) && k.startsWith(other)),
                ),
              );
        const choice = await autoChoose(subset);
        rows.push({ files: subset, name: choice.name, label: label + ' ' + choice.air, selected: true });
      }
    } catch (e) {
      rows.push({ files: new Map(), name: '', label, selected: false, error: String(e) });
    }
  }
  if (!rows.length) throw Error('Choose character archives or a parent folder containing character folders.');
  return rows;
}
export function Batch({ project, close, done }: { project: Project; close: () => void; done: () => void }) {
  const { saveConversion, notify } = useApp();
  const [rows, set] = useState<Row[]>([]),
    [busy, wait] = useState(''),
    [error, fail] = useState('');
  const [ready, stage] = useState<{
    next: Project;
    assets: { path: string; blob: Blob }[];
    details: string[];
  }>();
  const input = useRef<HTMLInputElement>(null),
    folder = useRef<HTMLInputElement>(null);
  async function run(task: () => Promise<void>) {
    if (busy) return;
    wait('Reading…');
    fail('');
    try {
      await task();
    } catch (e) {
      fail(e instanceof Error ? e.message : String(e));
    } finally {
      wait('');
    }
  }
  const pick = (files: Promise<File[]>) =>
    run(async () => {
      stage(undefined);
      set(await scan(await files));
    });
  const selected = rows.filter((r) => r.selected);
  async function process() {
    if (ready) {
      wait('Saving drafts…');
      await saveConversion(ready.next, ready.assets);
      notify('Imported ' + selected.length + ' drafts.', 'success');
      done();
      return;
    }
    let next = project;
    const assets: { path: string; blob: Blob }[] = [],
      details: string[] = [];
    for (const [i, row] of selected.entries()) {
      wait('Converting ' + (i + 1) + ' / ' + selected.length + ' · ' + row.name);
      try {
        const selection = await autoChoose(row.files);
        const actions = parseAir(await row.files.get(selection.air)!.text());
        const bank = await readBank(row.files, selection.bank, selection.act);
        const info = await companions(row.files, selection, actions, bank);
        const map = actions.map((a, j) =>
          a.frames.length && actions.findIndex((x) => x.id === a.id) === j ? suggested[a.id] || '' : '',
        );
        const r = await convert(next, actions, bank, map, { ...settings, name: row.name }, info);
        next = addDraft(next, r);
        for (const asset of r.assets) assets.push(asset);
        details.push(
          row.name +
            ' · ' +
            r.count +
            ' animations · ' +
            r.spriteCount +
            ' sprites · ' +
            r.wavs +
            ' sounds · ' +
            r.missing.length +
            ' unresolved\n' +
            [...r.missing, ...r.notes, ...r.plan.findings.map((f) => f.message)].join('\n'),
        );
      } catch (e) {
        throw Error(row.label + ' • ' + (e instanceof Error ? e.message : String(e)));
      }
    }
    stage({ next, assets, details });
  }
  return (
    <Modal
      open
      wide
      title="Batch conversion"
      subtitle={project.name + ' · Draft only'}
      onClose={() => {
        if (!busy) close();
      }}
      footer={
        <>
          <Button disabled={!!busy} onClick={() => (ready ? stage(undefined) : close())}>
            Back
          </Button>
          <Button variant="primary" disabled={!!busy || !selected.length} onClick={() => void run(process)}>
            {ready ? 'Save drafts' : 'Review batch'}
          </Button>
        </>
      }
    >
      <div className="mc mg" inert={!!busy}>
        {!ready ? (
          <>
            <div
              className="mg-drop"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                void pick(filesFromDrop(e.dataTransfer));
              }}
            >
              <h3>Drop multiple ZIP or RAR archives, or a folder of character folders</h3>
              <p>
                Use one character per folder. The importer selects the first matching definition, suggested
                actions, default colors and assigned sounds. All models stay unregistered.
              </p>
              <div className="mg-row">
                <Button onClick={() => input.current?.click()}>Choose archives</Button>
                <Button
                  onClick={() => {
                    folder.current!.setAttribute('webkitdirectory', '');
                    folder.current!.click();
                  }}
                >
                  Choose parent folder
                </Button>
              </div>
              {[input, folder].map((ref, i) => (
                <input
                  key={i}
                  hidden
                  type="file"
                  multiple
                  ref={ref}
                  onChange={(e) => {
                    if (e.target.files?.length) void pick(Promise.resolve([...e.target.files]));
                    e.target.value = '';
                  }}
                />
              ))}
            </div>
            {rows.map((r, i) => (
              <div className="mg-row" key={i}>
                <label style={{ maxWidth: '60%', overflowWrap: 'anywhere' }}>
                  <input
                    type="checkbox"
                    disabled={!!r.error}
                    checked={r.selected}
                    onChange={(e) =>
                      set(rows.map((x) => (x === r ? { ...r, selected: e.target.checked } : x)))
                    }
                  />
                  {r.label}
                </label>
                {r.error ? (
                  <p>{r.error}</p>
                ) : (
                  <input
                    className="input"
                    aria-label={'Batch name ' + (i + 1)}
                    value={r.name}
                    onChange={(e) => set(rows.map((x) => (x === r ? { ...r, name: e.target.value } : x)))}
                  />
                )}
              </div>
            ))}
          </>
        ) : (
          <>
            <h3>
              {selected.length} drafts · {ready.assets.length} files
            </h3>
            <p>Expand each character for warnings. Save drafts adds all selected models together.</p>
            {ready.details.map((s, i) => (
              <details key={i} className="mg-panel">
                <summary>{s.split('\n')[0]}</summary>
                <pre>{s.slice(s.indexOf('\n') + 1) || 'No warnings'}</pre>
              </details>
            ))}
          </>
        )}
      </div>
      {busy && <div role="status">{busy}</div>}
      {error && (
        <div className="mg-error" role="alert">
          {error}
        </div>
      )}
    </Modal>
  );
}
