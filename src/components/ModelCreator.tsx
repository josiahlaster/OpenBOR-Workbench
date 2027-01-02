import {DeleteModel} from './DeleteModel';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Trash2,
  ArrowLeft,
  ArrowRight,
  Check,
  Download,
  Plus,
  FileText,
  Shield,
  User,
  Users,
  Box,
  Zap,
  Sparkles,
} from 'lucide-react';
import { Button, Modal } from './ui';
import {
  animationChoices,
  gamePath,
  initial,
  methodHelp,
  planModel,
  registration,
  type Options,
  type Method,
  type Template,
} from '../core/creator';
import { TYPE_OPTIONS } from '../core/fields';
import { parseModel, isLevelModel } from '../core/parser';
import { setHeaderField } from '../core/editor';
import { customTemplates, persistTemplates, presets, modelArchive, folderSupported } from '../lib/modelFiles';
import { downloadText } from '../lib/format';
import { navigate } from '../lib/router';
import { useApp } from '../state/AppStore';
import type { Project, ProjectEntity } from '../core/types';
import { storage } from '../storage/db';
import starter from '../templates/00.png';
import empty from '../templates/empty.gif';
import './modelCreator.css';

const methods: Method[] = ['know', 'load', 'draft'];
const steps = ['Template', 'Details', 'Animations & sprite', 'Review'];
const icons = [User, Shield, Users, Box, Zap, Sparkles, FileText];
const message = (e: unknown) => (e instanceof Error ? e.message : 'Could not complete this operation.');
function libraryWrite(t: Template, previous?: string) {
  const list = customTemplates().filter((x) => x.title !== previous);
  if (
    !t.title.trim() ||
    [...presets, ...list].some((x) => x.title.toLowerCase() === t.title.trim().toLowerCase())
  )
    throw Error('Choose a unique template name.');
  if (!t.source.trim() || t.source.length > 2 * 1024 * 1024 || isLevelModel(parseModel(t.source)))
    throw Error('Choose a nonempty model template up to 2 MB.');
  const next = [...list, { ...t, title: t.title.trim() }];
  persistTemplates(next);
  return next;
}

export function ModelTools({
  project,
  entity,
  dirty,
}: {
  project: Project;
  entity: ProjectEntity;
  dirty: boolean;
}) {
  const { changeMethod, notify } = useApp();
  const [busy, setBusy] = useState(false);
  const [deleting,setDeleting]=useState(false);
  const method = registration(project, entity);
  async function run(fn: () => Promise<void>) {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) notify(message(e), 'error');
    } finally {
      setBusy(false);
    }
  }
  function saveTemplate() {
    const title = window.prompt('Name this reusable template', entity.summary.name + ' template');
    if (!title) return;
    try {
      const source = setHeaderField(entity.raw, 'name', ['%FullName']);
      libraryWrite({ title, source, description: 'Saved from ' + entity.fileName });
      notify('Template saved with its existing asset references.', 'success');
    } catch (e) {
      notify(message(e), 'error');
    }
  }
  return (
    <div className="mc-tools">
      <label>
        Load method{' '}
        <select
          className="input"
          aria-label="Load method"
          value={method}
          disabled={dirty || busy}
          onChange={(e) => {
            const choice = e.target.value as Method;
            void run(async () => {
              await changeMethod(project, entity, choice);
              notify(methodHelp[choice], 'success');
            });
          }}
        >
          {methods.map((m) => (
            <option value={m} key={m}>
              {m === 'draft' ? 'Draft · unregistered' : m}
            </option>
          ))}
        </select>
      </label>
      <span className="small muted">
        {dirty ? 'Apply and save edits to use model tools.' : methodHelp[method]}
      </span>
      <Button size="sm" disabled={dirty || busy} onClick={saveTemplate}>
        Save as template
      </Button>
      {folderSupported() && (
        <Button
          size="sm"
          disabled={dirty || busy}
          onClick={() =>
            void run(async () => {
              await modelArchive(project, entity, true);
              notify('Model exported to a new folder.', 'success');
            })
          }
        >
          Save to folder
        </Button>
      )}
      <Button
        size="sm"
        icon={Download}
        disabled={dirty || busy}
        onClick={() => void run(() => modelArchive(project, entity))}
      >
        Model ZIP
      </Button>
      <Button icon={Trash2} size="sm" variant="danger" disabled={busy} onClick={()=>setDeleting(true)}>Delete model</Button>
      {deleting&&<DeleteModel project={project} entity={entity} close={()=>setDeleting(false)} done={()=>navigate('entities')}/>}
    </div>
  );
}

export function ModelCreator({ project, close }: { project: Project; close: () => void }) {
  const { createModel, notify } = useApp();
  const [step, setStep] = useState(0);
  const [custom, setCustom] = useState(customTemplates);
  const [selected, select] = useState(presets[0]);
  const [o, set] = useState(() => initial(presets[0].source));
  const [upload, setUpload] = useState<File>();
  const [error, fail] = useState('');
  const [editing, edit] = useState<Template>();
  const [oldTitle, rename] = useState<string>();
  const [busy, save] = useState(false);
  const [extra, extraName] = useState('');
  const [preview, show] = useState('');
  const closeIfReady = useCallback(() => {
    if (!busy) close();
  }, [close, busy]);
  const change = (patch: Partial<Options>) => {
    set((prev) => ({ ...prev, ...patch }));
    fail('');
  };
  const choose = (t: Template) => {
    select(t);
    set(initial(t.source));
    setUpload(undefined);
    fail('');
    extraName('');
  };
  const plan = useMemo(() => planModel(project, selected.source, o), [project, selected, o]);
  const choices = [
    ...new Set([...initial(selected.source).animations, ...animationChoices, ...o.animations]),
  ];
  const images = useMemo(() => project.assetPaths.filter((p) => /\.(png|gif|bmp)$/i.test(p)), [project]);
  const firstRef = plan.refs[0] || '';
  useEffect(() => {
    let active = true,
      url = '';
    show('');
    if (step < 2) return;
    const display = (blob: Blob) => {
      if (active) {
        url = URL.createObjectURL(blob);
        show(url);
      }
    };
    if (o.sprite === 'upload' && upload) display(upload);
    else if (o.sprite === 'placeholder') show(starter);
    else if (plan.asset === 'data/chars/misc/empty.gif') show(empty);
    else if (o.sprite === 'existing' ? images.includes(o.image) : firstRef)
      void storage
        .listAssets(project.id)
        .then((rows) => {
          const wanted = o.sprite === 'existing' ? o.image : firstRef;
          const asset = rows.find((a) => gamePath(a.path).toLowerCase() === gamePath(wanted).toLowerCase());
          if (asset) display(asset.blob);
        })
        .catch(() => {
          if (active) fail('Could not read the selected image.');
        });
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [project.id, o.sprite, o.image, upload, firstRef, plan.asset, step, images]);
  function modify(t: Template, original?: string) {
    edit(t);
    rename(original);
    fail('');
  }
  async function importTemplate(file: File) {
    try {
      if (file.size > 2 * 1024 * 1024) throw Error('Template files must be 2 MB or smaller.');
      modify({
        title: file.name.replace(/\.txt$/i, ''),
        source: await file.text(),
        description: 'Imported template',
      });
    } catch (e) {
      fail(message(e));
    }
  }
  function storeTemplate() {
    if (!editing) return;
    try {
      const list = libraryWrite(editing, oldTitle);
      setCustom(list);
      choose(list[list.length - 1]);
      edit(undefined);
    } catch (e) {
      fail(message(e));
    }
  }
  async function finish() {
    save(true);
    try {
      let blob: Blob | undefined;
      if (plan.asset) {
        if (o.sprite === 'upload') blob = upload;
        else {
          const response = await fetch(plan.asset === 'data/chars/misc/empty.gif' ? empty : starter);
          if (!response.ok) throw Error('Could not open the bundled starter image.');
          blob = await response.blob();
        }
        if (!blob?.size) throw Error('Choose a nonempty sprite.');
        const bitmap = await createImageBitmap(blob);
        bitmap.close();
      }
      const entity = await createModel(project, plan, blob);
      close();
      navigate('editor/' + entity.id);
      notify(o.name + ' created. ' + methodHelp[o.method], 'success');
    } catch (e) {
      fail(message(e));
      save(false);
    }
  }
  function go(n: number) {
    document.querySelector('.modal-body .mc')?.scrollTo(0, 0);
    fail('');
    setStep(n);
    document.querySelector('.modal-backdrop')?.scrollTo(0, 0);
  }
  const image = (
    <div className="mc-image">
      {preview ? <img src={preview} alt="Starting sprite" /> : <span>No preview</span>}
    </div>
  );
  const invalid = plan.errors.length > 0;
  const findings = plan.notes.length + plan.findings.length;
  return (
    <Modal
      open
      wide
      onClose={closeIfReady}
      title={editing ? 'Template editor' : 'Create model'}
      subtitle={project.name + ' · ' + (editing ? 'Personal template library' : selected.title)}
      footer={
        editing ? (
          <>
            <Button
              onClick={() => {
                edit(undefined);
                fail('');
              }}
            >
              Cancel
            </Button>
            <Button variant="primary" onClick={storeTemplate}>
              Save template
            </Button>
          </>
        ) : (
          <>
            <Button disabled={busy} onClick={close}>
              Cancel
            </Button>
            <span style={{ flex: 1 }} />
            {step > 0 && (
              <Button disabled={busy} icon={ArrowLeft} onClick={() => go(step - 1)}>
                Back
              </Button>
            )}
            {step < 3 ? (
              <Button
                variant="primary"
                iconRight={ArrowRight}
                disabled={step === 1 && !o.name.trim()}
                onClick={() => go(step + 1)}
              >
                {step === 2 ? 'Review model' : 'Next'}
              </Button>
            ) : (
              <Button
                variant="primary"
                icon={Check}
                loading={busy}
                disabled={invalid}
                onClick={() => void finish()}
              >
                Create model
              </Button>
            )}
          </>
        )
      }
    >
      <div className="mc">
        {editing ? (
          <>
            <label>
              Template name
              <input
                className="input"
                value={editing.title}
                onChange={(e) => edit({ ...editing, title: e.target.value })}
              />
            </label>
            <p>
              Use %FullName for the model, %Data%Name for its folder and %Sprite for the chosen image.
              External assets stay in their original project.
            </p>
            <textarea
              aria-label="Template text"
              className="input mono"
              rows={14}
              value={editing.source}
              onChange={(e) => edit({ ...editing, source: e.target.value })}
            />
          </>
        ) : (
          <>
            <div className="mc-steps">
              {steps.map((s, i) => (
                <span key={s} aria-current={i === step ? 'step' : undefined}>
                  {i + 1} · {s}
                </span>
              ))}
            </div>
            {step === 0 && (
              <>
                <div className="mc-grid">
                  {[...presets, ...custom].map((t, i) => {
                    const Icon = icons[i] || FileText;
                    return (
                      <button
                        key={t.title}
                        aria-pressed={selected.title === t.title}
                        onClick={() => choose(t)}
                      >
                        <Icon size={19} />
                        <strong>{t.title}</strong>
                        <span>{t.description}</span>
                      </button>
                    );
                  })}
                </div>
                <div className="row wrap">
                  <label className="btn btn-secondary">
                    Import template
                    <input
                      type="file"
                      className="mc-file"
                      accept=".txt"
                      onChange={(e) => {
                        if (e.target.files?.[0]) void importTemplate(e.target.files[0]);
                        e.target.value = '';
                      }}
                    />
                  </label>
                  <Button
                    onClick={() =>
                      modify({ ...selected, title: selected.title + ' copy', description: 'Custom template' })
                    }
                  >
                    Duplicate
                  </Button>
                  <Button onClick={() => downloadText(selected.title + '.txt', selected.source)}>
                    Export
                  </Button>
                  {custom.some((t) => t.title === selected.title) && (
                    <>
                      <Button onClick={() => modify(selected, selected.title)}>Edit template</Button>
                      <Button
                        variant="danger"
                        onClick={() => {
                          if (
                            window.confirm('Remove this custom template? Existing models will stay intact.')
                          ) {
                            const list = custom.filter((t) => t.title !== selected.title);
                            persistTemplates(list);
                            setCustom(list);
                            choose(presets[0]);
                          }
                        }}
                      >
                        Delete
                      </Button>
                    </>
                  )}
                </div>
                <p>
                  Built-in templates stay available. Import a .txt file or duplicate a template to customize
                  it in this browser.
                </p>
              </>
            )}
            {step === 1 && (
              <>
                <div className="mc-fields">
                  <label>
                    Model name
                    <input
                      className="input"
                      autoFocus
                      placeholder="Marcus"
                      value={o.name}
                      onChange={(e) => change({ name: e.target.value })}
                    />
                  </label>
                  <label>
                    File name
                    <input
                      className="input"
                      placeholder={(o.name.toLowerCase() || 'marcus') + '.txt'}
                      value={o.filename}
                      onChange={(e) => change({ filename: e.target.value })}
                    />
                  </label>
                  <label>
                    Output directory
                    <input
                      className="input"
                      value={o.folder}
                      onChange={(e) => change({ folder: e.target.value })}
                    />
                  </label>
                  <label>
                    Type
                    <select
                      className="input"
                      value={o.type}
                      onChange={(e) => change({ type: e.target.value })}
                    >
                      {TYPE_OPTIONS.map((t) => (
                        <option key={t}>{t}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Health
                    <input
                      className="input"
                      placeholder="Engine default"
                      value={o.health}
                      onChange={(e) => change({ health: e.target.value })}
                    />
                  </label>
                  <label>
                    Speed
                    <input
                      className="input"
                      placeholder="Engine default"
                      value={o.speed}
                      onChange={(e) => change({ speed: e.target.value })}
                    />
                  </label>
                </div>
                <label>
                  <input
                    type="checkbox"
                    checked={o.named}
                    onChange={(e) => change({ named: e.target.checked })}
                  />{' '}
                  Create a folder named after the file
                </label>
                <code>{plan.path}</code>
                <h3>Load method</h3>
                <div className="mc-grid">
                  {methods.map((m) => (
                    <button key={m} aria-pressed={o.method === m} onClick={() => change({ method: m })}>
                      <strong>{m === 'draft' ? 'Draft' : m}</strong>
                      <span>{methodHelp[m]}</span>
                    </button>
                  ))}
                </div>
                {o.name &&
                  plan.errors
                    .filter((e) => !e.includes('sprite') && !e.includes('image'))
                    .map((e) => (
                      <p className="text-danger" key={e}>
                        {e}
                      </p>
                    ))}
              </>
            )}
            {step === 2 && (
              <>
                <h3>Animations · {o.animations.length}</h3>
                <div className="mc-anims">
                  {choices.map((a) => (
                    <label key={a}>
                      <input
                        type="checkbox"
                        checked={o.animations.includes(a)}
                        onChange={(e) =>
                          change({
                            animations: e.target.checked
                              ? [...o.animations, a]
                              : o.animations.filter((v) => v !== a),
                          })
                        }
                      />
                      {a}
                    </label>
                  ))}
                </div>
                <div className="row wrap">
                  <input
                    className="input"
                    style={{ maxWidth: 180 }}
                    aria-label="Additional animation"
                    placeholder="e.g. attack2"
                    value={extra}
                    onChange={(e) => extraName(e.target.value.toLowerCase())}
                  />
                  <Button
                    icon={Plus}
                    disabled={!/^[\w-]+$/.test(extra) || o.animations.includes(extra)}
                    onClick={() => {
                      change({ animations: [...o.animations, extra] });
                      extraName('');
                    }}
                  >
                    Add animation
                  </Button>
                </div>
                {o.animations.some((a) => /^attack1?$/.test(a)) && (
                  <label>
                    Optional starter hitbox damage{' '}
                    <input
                      className="input"
                      style={{ maxWidth: 145 }}
                      placeholder="No hitbox"
                      value={o.damage}
                      onChange={(e) => change({ damage: e.target.value })}
                    />
                  </label>
                )}
                <div className="mc-preview">
                  {image}
                  <div>
                    <h3>Starting sprite</h3>
                    <select
                      aria-label="Starting sprite"
                      className="input"
                      value={o.sprite}
                      onChange={(e) => {
                        change({ sprite: e.target.value as Options['sprite'], image: '' });
                        setUpload(undefined);
                      }}
                    >
                      <option value="placeholder">Placeholder · 94 × 103 PNG</option>
                      <option value="upload">Upload image</option>
                      <option value="existing">Existing project image</option>
                      {!selected.source.includes('%Data%Name/00.png') &&
                        !selected.source.includes('%Sprite') && (
                          <option value="original">Keep template references</option>
                        )}
                    </select>
                    {o.sprite === 'upload' && (
                      <input
                        type="file"
                        accept=".gif,.png,.bmp"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          setUpload(f);
                          change({ image: f?.name ?? '' });
                        }}
                      />
                    )}
                    {o.sprite === 'existing' && (
                      <>
                        <input
                          className="input"
                          aria-label="Search project images"
                          list="sprite-options"
                          placeholder="Type part of a path"
                          value={o.image}
                          onChange={(e) => change({ image: e.target.value })}
                        />
                        <datalist id="sprite-options">
                          {images
                            .filter((v) => v.toLowerCase().includes(o.image.toLowerCase()))
                            .slice(0, 100)
                            .map((p) => (
                              <option key={p} value={p} />
                            ))}
                        </datalist>
                      </>
                    )}
                    <p>
                      {o.sprite === 'original'
                        ? 'Keep original frame paths.'
                        : 'The starter image fills template slots and new animations. For templates without slots, it replaces every frame.'}{' '}
                      Adjust offsets and boxes in Frames.
                    </p>
                  </div>
                </div>
              </>
            )}
            {step === 3 && (
              <>
                <div className="mc-preview">
                  {image}
                  <div>
                    <h3>
                      {o.name} · {o.type}
                    </h3>
                    <code>{plan.path}</code>
                    {plan.asset && <code>+ {plan.asset}</code>}
                    <p>
                      {plan.parsed.animations.length} animations · {plan.parsed.stats.totalFrames} frames
                    </p>
                    <code>{plan.registrationLine || 'Draft · No models.txt entry'}</code>
                  </div>
                </div>
                {plan.errors.map((e) => (
                  <strong key={e} className="text-danger">
                    {e}
                  </strong>
                ))}
                <details open={!!plan.notes.length || !!plan.findings.length}>
                  <summary>
                    Checks · {findings} {findings === 1 ? 'finding' : 'findings'}
                  </summary>
                  {plan.notes.map((n) => (
                    <p key={n}>{n}</p>
                  ))}
                  {plan.findings.map((f, i) => (
                    <p key={i}>
                      {f.severity} · {f.message}
                    </p>
                  ))}
                  <p>Full compatibility checks run on Play. You can keep unfinished models as drafts.</p>
                </details>
                <pre>{plan.raw}</pre>
              </>
            )}
          </>
        )}
        {error && (
          <div className="alert-banner" role="alert">
            {error}
          </div>
        )}
      </div>
    </Modal>
  );
}
