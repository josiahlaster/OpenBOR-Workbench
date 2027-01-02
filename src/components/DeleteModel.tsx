import { useMemo, useState } from 'react';
import { useApp } from '../state/AppStore';
import { removal } from '../core/removeModel';
import type { Project, ProjectEntity } from '../core/types';
import { Button, Modal } from './ui';
export function DeleteModel({
  project,
  entity,
  close,
  done,
}: {
  project: Project;
  entity: ProjectEntity;
  close: () => void;
  done?: () => void;
}) {
  const { deleteEntity, drafts } = useApp();
  const plan = useMemo(() => removal(project, entity, drafts), [project, entity, drafts]);
  const [include, setInclude] = useState(true);
  const [busy, setBusy] = useState(false);
  const label = entity.summary.type === 'level' ? 'level' : 'model';
  async function confirm() {
    setBusy(true);
    try {
      await deleteEntity(project.id, entity.id, include);
      close();
      done?.();
    } catch {
      setBusy(false);
    }
  }
  return (
    <Modal
      open
      onClose={() => {
        if (!busy) close();
      }}
      title={'Delete ' + (entity.summary.name || entity.fileName) + '?'}
      subtitle={project.name}
      footer={
        <>
          <Button disabled={busy} onClick={close}>
            Cancel
          </Button>
          <Button variant="danger" loading={busy} disabled={busy} onClick={confirm}>
            Delete {label}
          </Button>
        </>
      }
    >
      <div style={{ display: 'grid', gap: 12, fontSize: 13, lineHeight: 1.55, overflowWrap: 'anywhere' }}>
        <code>{entity.path}</code>
        <div>
          This removes the {label}, its revisions and any unsaved edits from this project.{' '}
          {plan.registrations > 0 && 'Matching models.txt entries will also be removed.'}
        </div>
        {!!plan.sprites.length && (
          <>
            <label>
              <input
                type="checkbox"
                checked={include}
                disabled={busy}
                onChange={(e) => setInclude(e.target.checked)}
              />{' '}
              Also delete {plan.sprites.length} generated asset{' '}
              {plan.sprites.length === 1 ? 'file' : 'files'}
            </label>
            <div className="muted">
              {include
                ? 'This frees the asset paths for another import.'
                : 'Keeping these assets may block importing to the same folder.'}
            </div>
          </>
        )}
        {!!plan.shared && <div>Keeping {plan.shared} shared assets referenced by other entities.</div>}
        <div>
          Other game files may still refer to this {label}. Your original files on disk are untouched. This
          action cannot be undone.
        </div>
      </div>
    </Modal>
  );
}
