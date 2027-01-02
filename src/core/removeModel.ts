import { gamePath } from "./creator";
import { parseModelsManifest } from "./modelsManifest";
import type { Project, ProjectEntity, DraftRecord } from "./types";

const key = (path: string) => gamePath(path).toLowerCase();

// Older Workbench imports lack a file inventory. Limit recovery to generated
// frame names in the creation revision, never the entire character directory.
export function owned(entity: ProjectEntity) {
  const folder = gamePath(entity.path).replace(/[^\/]+$/, "");
  if (entity.generatedSprites)
    return entity.generatedSprites.filter(
      (p) =>
        p.startsWith(folder) &&
        /^[\w-]+\.(png|gif|bmp|wav)$/i.test(p.slice(folder.length)),
    );
  const initial = entity.revisions.find((r) => r.label === "Created model");
  if (!initial || entity.registration === undefined) return [];
  return [...initial.raw.matchAll(/^\s*frame\s+([^\s#]+)/gim)]
    .map((m) => m[1])
    .filter(
      (p) =>
        p.startsWith(folder) &&
        /^(?:s-?\d+_-?\d+[hv]*|blank)\.png$/i.test(p.slice(folder.length)),
    );
}
export function removal(
  project: Project,
  entity: ProjectEntity,
  drafts: Record<string, DraftRecord>,
  includeSprites = true,
) {
  const entities = project.entities.filter((e) => e.id !== entity.id);
  const modelPath = key(entity.path);
  const samePath = entities.some((e) => key(e.path) === modelPath);
  const candidates = new Set(owned(entity).map(key));
  const used = new Set<string>();
  if (candidates.size) {
    for (const e of entities) {
      const sources = new Set([
        e.raw,
        e.savedRaw,
        drafts[e.id]?.raw,
        ...e.revisions.map((r) => r.raw),
      ]);
      for (const text of sources)
        if (text) {
          for (const m of text.matchAll(
            /[\w./\\-]+\.(?:png|gif|bmp|wav)\b/gi,
          )) {
            const path = key(m[0]);
            if (candidates.has(path)) used.add(path);
          }
        }
    }
  }
  const sprites: string[] = [];
  const assetPaths = project.assetPaths.filter((path) => {
    const k = key(path);
    if (!samePath && k === modelPath) return false;
    if (!samePath && includeSprites && candidates.has(k) && !used.has(k)) {
      sprites.push(path);
      return false;
    }
    return true;
  });
  let modelsFile = project.modelsFile;
  const removed = new Set<number>();
  if (!samePath && modelsFile) {
    for (const entry of parseModelsManifest(modelsFile).entries)
      if (entry.path && key(entry.path) === modelPath) removed.add(entry.line);
    const lines = modelsFile.split(/(\r\n|\n|\r)/);
    for (const i of [...removed].reverse()) lines.splice(i * 2, 2);
    modelsFile = lines.join("");
  }
  const next: Project = {
    ...project,
    entities,
    assetPaths,
    modelsFile,
    lastOpenedEntityId:
      project.lastOpenedEntityId === entity.id
        ? undefined
        : project.lastOpenedEntityId,
    updatedAt: Date.now(),
  };
  return { next, sprites, shared: used.size, registrations: removed.size };
}
