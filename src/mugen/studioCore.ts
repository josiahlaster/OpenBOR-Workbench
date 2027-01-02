import { owned } from "../core/removeModel";
import { parseModel } from "../core/parser";
import { validateModel } from "../core/validation";
import { buildSummary } from "../core/summary";
import { addModel, gamePath } from "../core/creator";
import { newId } from "../core/importer";
import type { Project, ProjectEntity } from "../core/types";
import type { Action, Frame } from "./air";
import type { convert } from "./convert";
import type { Bank } from "./sprites";

export type Report = Awaited<ReturnType<typeof convert>>;
export type Rect = [number, number, number, number];
export interface Cell {
  source: Frame;
  action: number;
  num: number;
  path: string;
  delay: number;
  x: number;
  y: number;
  body?: Rect;
  attack?: Rect;
  damage: number;
  events: string[];
}
export interface Track {
  name: string;
  loop: number | null;
  start: string[];
  cells: Cell[];
}
export function tracks(
  r: Report,
  actions: Action[],
  mapping: string[],
): Track[] {
  const selected = actions.filter((_, i) => mapping[i]?.trim());
  const model = r.plan.parsed;
  return model.animations.map((a, i) => {
    const original = selected[i];
    if (!original || a.frames.length !== original.frames.length)
      throw Error("Frame counts differ. Check the selected actions.");
    const start: string[] = [];
    const cells = a.frames.map((f, j) => {
      const events: string[] = [];
      for (let n = j ? a.frames[j - 1].line + 1 : a.line + 1; n < f.line; n++) {
        const text = model.lines[n].text.trim();
        if (/^energycost\s/i.test(text)) start.push(text);
        if (/^(sound|hitfx)\s/i.test(text)) events.push(text);
      }
      const hit = f.attack;
      return {
        source: original.frames[j],
        action: original.id,
        num: j + 1,
        path: f.image!,
        delay: f.delay,
        x: f.offset?.[0] ?? 0,
        y: f.offset?.[1] ?? 0,
        body: f.bbox?.slice(0, 4) as Rect | undefined,
        attack: hit
          ? ([hit.x, hit.y, hit.width, hit.height] as Rect)
          : undefined,
        damage: hit?.damage ?? 0,
        events,
      };
    });
    return { name: a.name, loop: a.loop?.[0] ? a.loop[1] : null, start, cells };
  });
}
export function cellLines(f: Cell, prev?: Cell) {
  const lines = ["delay " + f.delay, "offset " + f.x + " " + f.y];
  if (f.body) lines.push("bbox " + f.body.join(" "));
  else if (prev?.body) lines.push("bbox none");
  lines.push(...f.events.filter((e) => f.attack || !/^hitfx\s/i.test(e)));
  if (f.attack)
    lines.push("attack " + f.attack.join(" ") + " " + f.damage + " 0");
  else if (prev?.attack) lines.push("attack none");
  lines.push("frame " + f.path);
  return lines;
}
export function serialize(r: Report, list: Track[]) {
  const head = r.plan.raw.split(/^[ \t]*anim\s+/im)[0].trimEnd();
  const raw =
    [
      head,
      ...list.map((t) => {
        const lines = [
          "anim " + t.name,
          "\tloop " + (t.loop === null ? "0" : "1 " + t.loop),
          ...t.start.map((x) => "\t" + x),
        ];
        t.cells.forEach((c, i) =>
          lines.push(...cellLines(c, t.cells[i - 1]).map((x) => "\t" + x)),
        );
        return lines.join("\n");
      }),
    ].join("\n\n") + "\n";
  const parsed = parseModel(raw);
  if (r.plan.method !== "draft" && list.some((t) => /^mugen_/i.test(t.name)))
    throw Error("Temporary names require Draft.");
  return {
    ...r,
    count: list.length,
    plan: { ...r.plan, raw, parsed, findings: validateModel(parsed) },
  };
}
export function split(list: Track[], index: number, at: number, name: string) {
  name = name.trim().toLowerCase();
  const t = list[index];
  if (
    !/^[a-z][\w]*$/.test(name) ||
    list.some((x) => x.name.toLowerCase() === name)
  )
    throw Error("Choose a unique animation name.");
  if (at <= 0 || at >= t.cells.length)
    throw Error("Choose the first frame of the second animation.");
  const out = list.slice();
  out.splice(
    index,
    1,
    {
      ...t,
      cells: t.cells.slice(0, at),
      loop: t.loop !== null && t.loop < at ? t.loop : null,
    },
    {
      name,
      cells: t.cells.slice(at),
      start: [],
      loop: t.loop !== null && t.loop >= at ? t.loop - at : null,
    },
  );
  return out;
}
export function merge(
  list: Track[],
  index: number,
  other: number,
  header: string,
) {
  const t = list[index],
    tail = list[other];
  if (!tail || t === tail) throw Error("Choose another animation.");
  const attack = tail.name.match(/^attack(\d+)$/i);
  const linked = header.split(/\r?\n/).some((line) => {
    const words = line.trim().toLowerCase().split(/\s+/);
    return (
      (words[0] === "com" && words.at(-1) === tail.name.toLowerCase()) ||
      (attack && words[0] === "atchain" && words.includes(attack[1]))
    );
  });
  if (linked || tail.start.length)
    throw Error(
      "This animation has an input, chain or energy cost. Remove that assignment before merging.",
    );
  const cells = t.cells.slice();
  const last = cells.at(-1)!;
  if (last.delay < 0) cells[cells.length - 1] = { ...last, delay: 1 };
  return list
    .map((a, i) =>
      i === index ? { ...t, cells: [...cells, ...tail.cells] } : a,
    )
    .filter((_, i) => i !== other);
}
// Estimate the foot anchor from the bottom band of visible palette indices.
export function ground(f: Cell, bank: Bank, scale: number): Cell {
  const sprite = bank.sprites.get(f.source.id);
  if (!sprite) return f;
  const { data, w, h } = sprite.read();
  let bottom = -1,
    left = w,
    right = -1;
  for (let y = h - 1; y >= 0; y--) {
    if (bottom >= 0 && bottom - y > Math.max(1, Math.round(h * 0.04))) break;
    for (let x = 0; x < w; x++) {
      const sx = f.source.flip.includes("h") ? w - x - 1 : x;
      const sy = f.source.flip.includes("v") ? h - y - 1 : y;
      if (data[sy * w + sx] !== 0) {
        if (bottom < 0) bottom = y;
        left = Math.min(left, x);
        right = Math.max(right, x);
      }
    }
  }
  return bottom < 0
    ? f
    : {
        ...f,
        x: Math.round((left + right + 1) * 0.5 * scale),
        y: Math.round((bottom + 1) * scale),
      };
}
export function appendPlan(project: Project, entity: ProjectEntity, r: Report) {
  if (r.missing.length || r.plan.errors.length)
    throw Error("Resolve missing images and import errors before appending.");
  const current = parseModel(entity.raw);
  const taken = new Set(current.animations.map((a) => a.name.toLowerCase()));
  const conflicts = r.plan.parsed.animations.filter(
    (a) => taken.has(a.name.toLowerCase()) || /^mugen_/i.test(a.name),
  );
  if (conflicts.length)
    throw Error(
      "Rename or deselect duplicate or temporary animations • " +
        conflicts.map((a) => a.name).join(", "),
    );
  const folder = gamePath(entity.path).replace(/[^/]+$/, "");
  if (!/^data\/(?:[\w.-]+\/)*$/i.test(folder) || folder.includes("../"))
    throw Error("Use a model folder with simple path names.");
  const existing = new Set(
    project.assetPaths.map((p) => gamePath(p).toLowerCase()),
  );
  let prefix = folder + "import1_";
  for (
    let i = 2;
    r.assets.some((a) =>
      existing.has((prefix + a.path.split("/").pop()).toLowerCase()),
    );
    i++
  )
    prefix = folder + "import" + i + "_";
  const assets = r.assets
    .filter((a) => !/(?:\/palette|\/alt\d+)\.png$/i.test(a.path))
    .map((a) => ({ path: prefix + a.path.split("/").pop(), blob: a.blob }));
  const from = r.plan.path.replace(/[^/]+$/, "");
  const body = r.plan.raw
    .slice(r.plan.raw.search(/^[ \t]*anim\s+/im))
    .replaceAll(from, prefix)
    .replace(/\r?\n/g, current.eol || "\n");
  const raw = entity.raw + (current.eol || "\n") + body;
  const parsed = parseModel(raw);
  if (parsed.animations.length !== current.animations.length + r.count)
    throw Error(
      "Could not safely append to this model. Check its script blocks.",
    );
  const stamp = Date.now();
  const updated: ProjectEntity = {
    ...entity,
    raw,
    savedRaw: raw,
    updatedAt: stamp,
    summary: buildSummary(raw),
    generatedSprites: [...owned(entity), ...assets.map((a) => a.path)],
    revisions: [
      {
        id: newId(),
        savedAt: stamp,
        label: "Added MUGEN animations",
        raw,
        stats: parsed.stats,
      },
      {
        id: newId(),
        savedAt: stamp - 1,
        label: "Before MUGEN import",
        raw: entity.raw,
        stats: current.stats,
      },
      ...entity.revisions,
    ].slice(0, 25),
  };
  const next: Project = {
    ...project,
    entities: project.entities.map((e) => (e.id === entity.id ? updated : e)),
    assetPaths: [...project.assetPaths, ...assets.map((a) => a.path)],
    updatedAt: stamp,
    lastOpenedEntityId: entity.id,
  };
  return { next, assets, entity: updated, body };
}
export function addDraft(project: Project, r: Report) {
  if (r.plan.method !== "draft")
    throw Error("Batch conversion requires Draft.");
  const { next, entity } = addModel(project, r.plan);
  entity.generatedSprites = r.assets.map((a) => a.path);
  next.assetPaths = [
    ...new Set([...next.assetPaths, ...entity.generatedSprites]),
  ];
  return { ...next, modelsFile: project.modelsFile };
}
