import { Studio } from './Studio.tsx';
import { Batch } from './Batch';
import { tracks, appendPlan, type Track } from './studioCore';
import { parseModel, isLevelModel } from '../core/parser';
import { newId } from '../core/importer';
import { companions, emptyAnalysis, initialRules } from './combat';
import { CombatPanel } from './CombatPanel';
import { Presets } from './Presets';
import { useState, useCallback, useMemo, useRef } from 'react';
import { Button, Modal } from '../components/ui';
import { filesFromDrop } from '../components/ImportDialog';
import { animationChoices, methodHelp, type Method } from '../core/creator';
import type { Project } from '../core/types';
import { useApp } from '../state/AppStore';
import { navigate } from '../lib/router';
import { autoChoose, choose, collect, readBank, type Files } from './files';
import { selectAll, parseAir, suggested, type Action } from './air';
import { convert, settings } from './convert';
import type { Bank } from './sprites';
import { Preview } from './Preview';
import './mugen.css';
const steps = ['Character', 'Animations', 'Model', 'Combat & audio', 'Review'];
const defaults = (actions: Action[]) =>
  actions.map((a, i) =>
    a.frames.length && actions.findIndex((o) => o.id === a.id) === i ? suggested[a.id] || '' : '',
  );
export default function MugenImport({ project, close }: { project: Project; close: () => void }) {
  const { createModel, notify, saveConversion, drafts } = useApp();
  const [batch, setBatch] = useState(false),
    [studio, openStudio] = useState(false);
  const [timeline, storeTracks] = useState<Track[]>([]),
    [changed, mark] = useState(false);
  const [targetId, target] = useState('');
  const existing = project.entities.find((e) => e.id === targetId);
  const prior = useMemo(
    () => (existing ? parseModel(existing.raw).animations.map((a) => a.name.toLowerCase()) : []),
    [existing],
  );
  const targets = useMemo(
    () => project.entities.filter((e) => e.summary.type !== 'level' && !isLevelModel(parseModel(e.raw))),
    [project.entities],
  );

  const [step, go] = useState(0),
    [busy, wait] = useState(''),
    [error, fail] = useState('');
  const [files, setFiles] = useState<Files>(new Map()),
    [selection, select] = useState({ act: '', def: '', air: '', bank: '', name: '', missing: false });
  const [actions, setActions] = useState<Action[]>([]),
    [bank, setBank] = useState<Bank>(),
    [map, assign] = useState<string[]>([]);
  const [index, show] = useState(0),
    [query, filter] = useState(''),
    [opts, set] = useState(settings);
  const [info, analyze] = useState(emptyAnalysis),
    [rules, update] = useState(initialRules);
  const [report, review] = useState<Awaited<ReturnType<typeof convert>>>();
  const single = useRef<HTMLInputElement>(null),
    folder = useRef<HTMLInputElement>(null);
  const back = useCallback(() => {
    if (!busy) close();
  }, [close, busy]);
  async function run(message: string, fn: () => Promise<void>) {
    if (busy) return;
    fail('');
    wait(message);
    try {
      await fn();
    } catch (e) {
      fail(e instanceof Error ? e.message : String(e));
    } finally {
      wait('');
    }
  }
  function load(input: Promise<File[]>) {
    void run('Reading character files…', async () => {
      const list = await collect(await input);
      const choice = await autoChoose(list);
      setFiles(list);
      select(choice);
    });
  }
  const bankKey = useRef<typeof selection | null>(null);
  const next = () =>
    run(
      [
        'Reading animations…',
        'Preparing model…',
        'Preparing moves…',
        'Converting selected sprites…',
        'Saving model…',
      ][step],
      async () => {
        if (step === 0) {
          const file = files.get(selection.air);
          if (!file) throw Error('Select an AIR file.');
          if (bank && bankKey.current === selection) {
            go(1);
            return;
          }
          const list = parseAir(await file.text());
          const source = await readBank(files, selection.bank, selection.act);
          const extra = await companions(files, selection, list, source);
          analyze(extra);
          update(initialRules);
          bankKey.current = selection;
          setBank(source);
          setActions(list);
          target('');
          mark(false);
          review(undefined);
          assign(defaults(list));
          show(
            Math.max(
              0,
              list.findIndex((a) => a.id === 0),
            ),
          );
          filter('');
          set({ ...settings, name: selection.name });
        } else if (step === 1) {
          if (map.some((m) => /^mugen_/i.test(m.trim()))) set({ ...opts, method: 'draft' });
          if (!map.some((m) => m.trim())) throw Error('Assign at least one action.');
        } else if (step === 2) {
          if (!map.some((m) => m.trim())) throw Error('Select an animation.');
        } else if (step === 3) {
          if (existing && drafts[existing.id])
            throw Error('Save or discard the destination draft before adding animations.');
          const r = await convert(
            project,
            actions,
            bank!,
            map,
            existing
              ? {
                  ...opts,
                  method: 'draft',
                  folder: 'data/chars',
                  name: 'studio_' + newId().replace(/[^a-z0-9]/gi, ''),
                }
              : opts,
            info,
            existing
              ? {
                  ...rules,
                  chain: '',
                  palettes: [],
                  mp: '',
                  edits: Object.fromEntries(
                    Object.entries(rules.edits).map(([id, e]) => [id, { ...e, command: '', cost: 0 }]),
                  ),
                }
              : rules,
          );
          if (existing) appendPlan(project, existing, r);
          review(r);
          storeTracks(tracks(r, actions, map));
          mark(false);
        } else if (report) {
          if (existing) {
            if (drafts[existing.id]) throw Error('Save or discard the destination draft first.');
            const result = appendPlan(project, existing, report);
            await saveConversion(result.next, result.assets);
            close();
            navigate('editor/' + existing.id);
            notify('Animations added. A previous revision is available in History.', 'success');
            return;
          }
          const entity = await createModel(project, report.plan, undefined, report.assets);
          close();
          navigate('editor/' + entity.id);
          notify(opts.name + ' imported. ' + methodHelp[opts.method], 'success');
          return;
        }
        go(step + 1);
      },
    );
  const palettePicker = selection.bank && [...files.keys()].some((k) => /\.act$/i.test(k)) && (
    <label>
      Character palette
      <select
        className="input"
        aria-label="Character palette"
        value={selection.act}
        onChange={(e) => {
          const value = { ...selection, act: e.target.value };
          if (step === 0) select(value);
          else
            void run('Updating colors…', async () => {
              const nextBank = await readBank(files, value.bank, value.act);
              setBank(nextBank);
              update({ ...rules, palettes: rules.palettes.filter((k) => k !== value.act) });
              bankKey.current = value;
              select(value);
            });
        }}
      >
        <option value="">Embedded SFF colors</option>
        {[...files.keys()]
          .filter((k) => /\.act$/i.test(k))
          .map((k) => (
            <option key={k} value={k}>
              {k.split('/').pop()}
            </option>
          ))}
      </select>
    </label>
  );
  const temporary = map.filter((m) => /^mugen_/i.test(m.trim())).length;
  const vacant =
    Array.from({ length: 99 }, (_, i) => 'freespecial' + (i + 1)).find((n) => !map.includes(n)) || '';
  const count = map.filter((m) => m.trim()).length;
  const missing = (a: Action) => a.frames.some((f) => !f.id.startsWith('-1,') && !bank?.sprites.has(f.id));
  const current = map[index] ? index : map.findIndex((m) => m.trim());
  const patch = (changes: Partial<typeof settings>) => set({ ...opts, ...changes });
  const appendPreview = useMemo(
    () => (existing && report && step === 4 ? appendPlan(project, existing, report) : null),
    [existing, report, project, step],
  );
  if (batch)
    return (
      <Batch
        project={project}
        close={() => setBatch(false)}
        done={() => {
          close();
          navigate('entities');
        }}
      />
    );
  if (studio && report && bank)
    return (
      <Studio
        report={report}
        initial={timeline}
        bank={bank}
        scale={opts.scale / 100}
        damage={opts.damage}
        close={() => openStudio(false)}
        apply={(r, list) => {
          if (existing) appendPlan(project, existing, r);
          review(r);
          storeTracks(list);
          mark(true);
          openStudio(false);
        }}
      />
    );
  return (
    <Modal
      open
      wide
      title="Import MUGEN character"
      subtitle={project.name + ' · ' + (selection.air || 'New model')}
      onClose={back}
      footer={
        <>
          {busy && <span role="status">{busy}</span>}
          <Button
            disabled={!!busy}
            onClick={() => {
              fail('');
              if (
                step === 4 &&
                changed &&
                !window.confirm('Going back regenerates this preview and discards studio edits. Continue?')
              )
                return;
              if (step) go(step - 1);
              else close();
            }}
          >
            {step ? 'Back' : 'Cancel'}
          </Button>
          <Button
            variant="primary"
            disabled={!!busy || (!step && !selection.air) || (step === 4 && !!report?.plan.errors.length)}
            onClick={next}
          >
            {
              [
                'Analyze character',
                'Configure model',
                'Combat & audio',
                'Review conversion',
                existing ? 'Append animations' : 'Import model',
              ][step]
            }
          </Button>
        </>
      }
    >
      <div className="mc mg" inert={!!busy} key={step} aria-busy={!!busy}>
        <div className="mc-steps">
          {steps.map((s, i) => (
            <span key={s} aria-current={step === i ? 'step' : undefined}>
              {i + 1}. {s}
            </span>
          ))}
        </div>
        {step === 0 && (
          <>
            <div className="mg-row">
              <strong>Single character</strong>
              <Button onClick={() => setBatch(true)}>Batch conversion</Button>
            </div>
            <div
              className="mg-drop"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                load(filesFromDrop(e.dataTransfer));
              }}
            >
              <h3>Drop a character folder, RAR or ZIP here</h3>
              <p>
                Include AIR, SFF, DEF and ACT for animations and colors. Add CNS, ST, CMD and SND for combat
                and audio.
              </p>
              <div className="mg-row">
                <Button
                  onClick={() => {
                    folder.current!.setAttribute('webkitdirectory', '');
                    folder.current!.click();
                  }}
                >
                  Choose folder
                </Button>
                <Button onClick={() => single.current?.click()}>Choose files, RAR or ZIP</Button>
              </div>
              {[single, folder].map((ref, i) => (
                <input
                  key={i}
                  type="file"
                  hidden
                  multiple
                  ref={ref}
                  onChange={(e) => {
                    if (e.target.files?.length) load(Promise.resolve([...e.target.files]));
                    e.target.value = '';
                  }}
                />
              ))}
            </div>
            <p>
              AIR alone creates a draft with sprite references. For extracted sprites, include group_index.png
              or 10-digit PCX files with their extraction TXT. Select all files together.
            </p>
            {!!files.size && (
              <div className="mc-fields">
                {(['def', 'air', 'bank'] as const).map((key, i) => (
                  <label key={key}>
                    {['Definition', 'Animation file', 'Sprite source'][i]}
                    <select
                      className="input"
                      value={selection[key]}
                      onChange={(e) => {
                        const v = e.target.value;
                        if (key === 'def')
                          void run('Matching files…', async () => select(await choose(files, v)));
                        else select({ ...selection, [key]: v, missing: false });
                      }}
                    >
                      <option value="">{['None', 'Choose AIR', 'Loose images or draft'][i]}</option>
                      {[...files.keys()]
                        .filter((k) => k.toLowerCase().endsWith('.' + (key === 'bank' ? 'sff' : key)))
                        .map((k) => (
                          <option key={k}>{k}</option>
                        ))}
                    </select>
                  </label>
                ))}
                {palettePicker}
              </div>
            )}
            {selection.missing && <p>The DEF references an unavailable SFF. Select a sprite source above.</p>}
          </>
        )}
        {step === 1 && bank && (
          <>
            <div className="mg-row">
              <strong>
                {count} of {actions.length} actions selected
              </strong>
              <span>
                {bank.version} · {bank.sprites.size} sprites · {actions.filter(missing).length} actions
                missing artwork
              </span>
            </div>
            {!!targets.length && (
              <div className="mg-panel">
                <div className="mc-fields">
                  <label>
                    Destination
                    <select
                      className="input"
                      aria-label="Destination"
                      value={targetId}
                      onChange={(e) => target(e.target.value)}
                    >
                      <option value="">Create a new model</option>
                      {targets.map((e) => (
                        <option key={e.id} value={e.id} disabled={!!drafts[e.id]}>
                          {e.summary.name || e.fileName} · {e.path}
                          {drafts[e.id] ? ' (save draft first)' : ''}
                        </option>
                      ))}
                    </select>
                  </label>
                  {existing && (
                    <Button
                      onClick={() =>
                        assign(map.map((m) => (prior.includes(m.trim().toLowerCase()) ? '' : m)))
                      }
                    >
                      Skip existing names
                    </Button>
                  )}
                </div>
                {existing && (
                  <p>
                    Only new animations and their assets are appended. Existing header, commands, palette and
                    registration stay unchanged. Name conflicts must be resolved first.
                  </p>
                )}
              </div>
            )}
            <Presets actions={actions} map={map} assign={assign} rules={rules} update={update} />
            <div className="mg-split">
              <div>
                <div className="mg-row">
                  <input
                    type="search"
                    aria-label="Filter actions"
                    className="input"
                    placeholder="Find action or name"
                    value={query}
                    onChange={(e) => filter(e.target.value)}
                  />
                  <Button
                    onClick={() => {
                      assign(selectAll(actions, map));
                      filter('');
                    }}
                  >
                    Select All
                  </Button>
                  <Button onClick={() => assign(defaults(actions))}>Suggested</Button>
                  <Button onClick={() => assign(actions.map(() => ''))}>Clear</Button>
                </div>
                <div className="mg-list">
                  {actions.map(
                    (a, i) =>
                      (a.id + ' ' + map[i] + ' ' + (suggested[a.id] || '')).includes(query.toLowerCase()) && (
                        <div className="mg-item" key={i} data-active={index === i}>
                          <input
                            type="checkbox"
                            aria-label={'Include action ' + a.id}
                            disabled={!a.frames.length}
                            checked={!!map[i]}
                            onChange={(e) =>
                              assign(
                                map.map((m, j) =>
                                  i === j
                                    ? e.target.checked
                                      ? suggested[a.id] || vacant || selectAll(actions, map)[i]
                                      : ''
                                    : m,
                                ),
                              )
                            }
                          />
                          <button onClick={() => show(i)} aria-pressed={index === i}>
                            {a.id} · {a.frames.length} fr {missing(a) ? '⚠' : ''}
                          </button>
                          <input
                            className="input"
                            list="mg-names"
                            aria-label={'Map action ' + a.id}
                            value={map[i]}
                            placeholder="Skip"
                            onFocus={() => show(i)}
                            onChange={(e) => assign(map.map((m, j) => (i === j ? e.target.value : m)))}
                          />
                        </div>
                      ),
                  )}
                </div>
              </div>
              <datalist id="mg-names">
                {[...new Set([...animationChoices, ...Object.values(suggested)])].map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </datalist>
              <div className="mc-fields">
                <Preview key={index} action={actions[index]} bank={bank} scale={1} merge={opts.merge} />
                {bank.version === 'SFF v1' && palettePicker}
              </div>
            </div>
            <p>
              {temporary > 0 && (
                <strong>
                  {temporary} temporary mugen_ names require Draft. Rename or skip these actions before
                  registration.{' '}
                </strong>
              )}
              Click an action number to preview it. Edit the suggested OpenBOR names or leave blank to skip. ⚠
              indicates missing sprites. Check custom move names against your engine.
            </p>
          </>
        )}
        {step === 2 && (
          <>
            <h3>
              {count} animations · {bank?.version}
            </h3>
            {!existing && Object.keys(info.stats).length > 0 && (
              <div className="mg-panel">
                <div className="mg-row">
                  <strong>Source stats</strong>
                  <Button
                    onClick={() => {
                      const s = info.stats;
                      patch({
                        health: s.life > 0 ? Math.round(s.life) : opts.health,
                        speed:
                          s['walk.fwd'] > 0
                            ? Math.max(5, Math.min(300, Math.round(s['walk.fwd'] * 10)))
                            : opts.speed,
                      });
                      if (s.power >= 0) update({ ...rules, mp: String(Math.round(s.power)) });
                    }}
                  >
                    Use CNS stats
                  </Button>
                </div>
                <p>
                  {Object.entries(info.stats)
                    .map(([k, v]) => k + ' ' + v)
                    .join(' · ')}
                </p>
                <p>
                  Copies life and power to health and MP. Walk speed uses an editable estimate of walk.fwd ×
                  10.
                </p>
              </div>
            )}
            <div className="mc-fields">
              {!existing && (
                <>
                  <label>
                    Model name
                    <input
                      className="input"
                      value={opts.name}
                      onChange={(e) => patch({ name: e.target.value })}
                    />
                  </label>
                  <label>
                    Entity type
                    <select
                      className="input"
                      value={opts.type}
                      onChange={(e) => patch({ type: e.target.value })}
                    >
                      {['player', 'enemy', 'npc'].map((t) => (
                        <option key={t}>{t}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Parent folder
                    <input
                      className="input"
                      value={opts.folder}
                      onChange={(e) => patch({ folder: e.target.value })}
                    />
                  </label>
                  <label>
                    MP
                    <input
                      className="input"
                      type="number"
                      min={0}
                      value={rules.mp}
                      placeholder="Engine default"
                      onChange={(e) => update({ ...rules, mp: e.target.value })}
                    />
                  </label>
                </>
              )}
              {(['health', 'speed', 'damage', 'scale'] as const).map((k, i) =>
                existing && (k === 'health' || k === 'speed') ? null : (
                  <label key={k}>
                    {['Health', 'Speed', 'Attack damage', 'Sprite scale (%)'][i]}
                    <input
                      type="number"
                      min={k === 'scale' || k === 'health' ? 1 : 0}
                      max={k === 'scale' ? 800 : 99999}
                      className="input"
                      value={opts[k]}
                      onChange={(e) => patch({ [k]: +e.target.value })}
                    />
                  </label>
                ),
              )}
              <label>
                Multiple collision boxes
                <select
                  className="input"
                  value={+opts.merge}
                  onChange={(e) => patch({ merge: !!+e.target.value })}
                >
                  <option value={1}>Merge per box type</option>
                  <option value={0}>Keep first per type</option>
                </select>
              </label>
              {!existing && (
                <label>
                  Load method
                  <select
                    className="input"
                    value={opts.method}
                    onChange={(e) => patch({ method: e.target.value as Method })}
                  >
                    <option value="draft">Draft</option>
                    <option disabled={!!temporary}>know</option>
                    <option disabled={!!temporary}>load</option>
                  </select>
                </label>
              )}
            </div>
            <p>
              {existing ? 'Adding animation blocks only.' : methodHelp[opts.method]} Damage is the fallback
              when a selected frame has no usable HitDef.
            </p>
            <code>{existing ? existing.path : opts.folder + '/' + opts.name.toLowerCase() + '/'}</code>
            {bank && current >= 0 && (
              <Preview
                action={actions[current]}
                bank={bank}
                scale={Math.max(0.01, Math.min(8, opts.scale / 100))}
                merge={opts.merge}
              />
            )}
          </>
        )}
        {step === 3 && bank && (
          <CombatPanel
            info={info}
            rules={rules}
            update={update}
            actions={actions}
            map={map}
            assign={assign}
            bank={bank}
            opts={opts}
            append={!!existing}
            act={selection.act}
          />
        )}
        {step === 4 && report && (
          <>
            <div className="mg-row">
              <h3>{existing?.path || report.plan.path}</h3>
              <Button variant="primary" onClick={() => openStudio(true)}>
                Conversion studio
              </Button>
            </div>
            <p>
              {changed ? 'Studio edits applied. ' : ''}Compare frames, edit boxes and offsets, align feet,
              split or merge animations.
            </p>
            <div className="mg-stats">
              {[
                [report.count, 'animations'],
                [report.frames, 'frames'],
                [report.spriteCount, 'sprites'],
                [report.missing.length, 'unresolved'],
              ].map(([n, label]) => (
                <div key={label}>
                  <strong>{n}</strong>
                  {label}
                </div>
              ))}
            </div>
            <p>
              {report.wavs} WAV files ·{' '}
              {changed ? (report.plan.raw.match(/^\s*(sound|hitfx)\s/gim) || []).length : report.soundEvents}{' '}
              sound assignments · {report.palettes} alternate palettes · {report.commands}{' '}
              {report.commands === 1 ? 'command' : 'commands'} ·{' '}
              {changed
                ? report.plan.parsed.stats.attackFrames + ' attack frames'
                : report.damageFrames + ' attack frames with detected or custom damage'}
            </p>
            {!changed && !existing && (
              <Presets
                actions={actions}
                map={map}
                assign={(m) => {
                  assign(m);
                  go(1);
                }}
                rules={rules}
                update={update}
              />
            )}
            <code>
              {existing
                ? 'Append only · current registration retained'
                : report.plan.registrationLine || 'Draft · no models.txt entry'}
            </code>
            <p>
              {report.boxes} sets of multiple boxes {opts.merge ? 'merged' : 'reduced to the first box'}.
              Check attack timing and movement before registering.
            </p>
            {report.plan.errors.map((e) => (
              <strong role="alert" key={e}>
                {e}
              </strong>
            ))}
            {!!report.missing.length && (
              <details open>
                <summary>Unresolved sprites · {report.missing.length}</summary>
                <pre>{report.missing.join('\n')}</pre>
              </details>
            )}
            <details open>
              <summary>
                Conversion notes and model checks · {report.notes.length + report.plan.findings.length}
              </summary>
              {[...report.notes, ...report.plan.findings.map((f) => f.message)].slice(0, 100).map((s, i) => (
                <p key={i}>{s}</p>
              ))}
            </details>
            <details>
              <summary>Generated OpenBOR source</summary>
              <pre>{appendPreview?.body ?? report.plan.raw}</pre>
            </details>
          </>
        )}
      </div>
      {error && (
        <div role="alert" className="mg-error">
          {error}
        </div>
      )}
    </Modal>
  );
}
