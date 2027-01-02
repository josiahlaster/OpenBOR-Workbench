import { it, expect } from "vitest";
import { parseAir, rectangle, selectAll } from "./air";
import { choose, autoChoose } from "./files";
import { convert, settings } from "./convert";
import { actPalette, unpack, render, sff, type Bank } from "./sprites";
import { addModel, setMethod } from "../core/creator";
import type { Project } from "../core/types";
const project: Project = {
  id: "test",
  name: "test",
  description: "",
  assetPaths: [],
  entities: [],
  modelsFile: null,
  modelsFileName: "models.txt",
  createdAt: 0,
  updatedAt: 0,
};
const source = `[Begin Action 0] ; stance
Clsn2Default: 1
Clsn2[0]=-3,-10,3,0
0,0, 1,-2, 5
LoopStart
Clsn2: 0
Clsn1: 1
Clsn1[0]=0,-7,8,-4
0,0, 0,0, 5
0,0, 0,0, 5`;
const actions = parseAir(source);
const sprite = {
  x: 2,
  y: 8,
  read: () => ({
    w: 3,
    h: 1,
    data: new Uint8Array([0, 1, 0]),
    palette: [
      [255, 0, 255, 0],
      [0, 255, 0, 255],
    ],
  }),
};
const bank: Bank = {
  version: "test",
  sprites: new Map([["0,0", sprite]]),
  warnings: [],
};
const opts = { ...settings, name: "Test" };
it("uses one-frame overrides and restores defaults", () => {
  const f = actions[0].frames;
  expect(f.map((x) => x.body.length)).toEqual([1, 0, 1]);
  expect(f.map((x) => x.attack.length)).toEqual([0, 1, 0]);
  expect(actions[0].loop).toBe(1);
});
it("converts alignment, cumulative tick timing, hitboxes and registration", async () => {
  const r = await convert(project, actions, bank, ["idle"], opts);
  expect(r.assets).toHaveLength(1);
  const anim = r.plan.parsed.animations[0];
  expect(anim.frames[0].offset).toEqual([1, 10]);
  expect(anim.frames[1].attack?.damage).toBe(10);
  expect(anim.frames[2].attack).toBeNull();
  expect(anim.frames.map((f) => f.delay)).toEqual([8, 9, 8]);
  expect(anim.loop).toEqual([1, 1, 0]);
  expect(addModel(project, r.plan).next.modelsFile).not.toContain("Test");
});
it("requires draft for missing artwork", async () => {
  const r = await convert(
    project,
    actions,
    { ...bank, sprites: new Map() },
    ["idle"],
    {
      ...opts,
      method: "know",
    },
  );
  expect(r.missing).toHaveLength(1);
  expect(() => addModel(project, r.plan)).toThrow(/Draft/);
});
it("rejects collisions with imported asset paths", async () => {
  await expect(
    convert(
      { ...project, assetPaths: ["Build/Data/Chars/Test/S0_0.PNG"] },
      actions,
      bank,
      ["idle"],
      opts,
    ),
  ).rejects.toThrow(/already exists/);
});
it("resolves DEF relative paths and quoted names", async () => {
  const files = new Map([
    [
      "test/actor.def",
      new Blob(['name = "New Man" ; test\nanim=A.air\nsprite = images\\x.sff']),
    ],
    ["other.air", new Blob()],
    ["test/a.air", new Blob()],
    ["test/images/x.sff", new Blob()],
  ]);
  expect(await choose(files, "test/actor.def")).toMatchObject({
    name: "New_Man",
    air: "test/a.air",
    bank: "test/images/x.sff",
  });
});
it("supports merging or selecting collision rectangles", () => {
  expect(
    rectangle(
      [
        [1, 1, 0, 0],
        [2, 2, 3, 3],
      ],
      1,
      2,
      2,
      true,
    ),
  ).toEqual([1, 2, 8, 8]);
  expect(
    rectangle(
      [
        [1, 1, 0, 0],
        [2, 2, 3, 3],
      ],
      1,
      2,
      2,
      false,
    ),
  ).toEqual([1, 2, 4, 4]);
});
it("scales and mirrors sprite origins", () => {
  expect(render(sprite, 2, "h")).toMatchObject({ w: 6, h: 2, x: 2, y: 16 });
});
it("decodes RLE8, RLE5 and LZ5 packets", () => {
  const result = new Uint8Array([3, 3, 3]);
  expect(unpack(new Uint8Array([3, 0, 0, 0, 67, 3]), 2, 3)).toEqual(result);
  expect(unpack(new Uint8Array([3, 0, 0, 0, 2, 128, 3]), 3, 3)).toEqual(result);
  expect(unpack(new Uint8Array([3, 0, 0, 0, 2, 35, 1, 0]), 4, 3)).toEqual(
    result,
  );
});
it("stops on invalid or truncated input", () => {
  expect(() => sff(new Uint8Array(20))).toThrow();
  expect(() => unpack(new Uint8Array(4), 2, 1)).toThrow();
  expect(() => parseAir("garbage")).toThrow();
});
function header(size: number, version: number) {
  const b = new Uint8Array(size);
  b.set(new TextEncoder().encode("ElecbyteSpr"));
  b[15] = version;
  const v = new DataView(b.buffer);
  return {
    b,
    d: (i: number, x: number) => v.setUint32(i, x, true),
    u: (i: number, x: number) => v.setUint16(i, x, true),
  };
}
it("reads SFF v1 PCX rows and preserves signed linked axes", () => {
  const { b, d, u } = header(1500, 1);
  d(20, 2);
  d(24, 512);
  d(512, 1468);
  d(516, 924);
  u(520, 7);
  b.set([10, 5, 1, 8], 544);
  b[609] = 1;
  u(610, 1);
  b[672] = 1;
  b[699] = 12;
  u(1476, -2);
  u(1482, 1);
  const sprites = sff(b).sprites;
  expect(sprites.get("0,1")?.x).toBe(-2);
  expect(sprites.get("0,1")?.read().data[0]).toBe(1);
});
it("reads a v2 raw sprite with palette and linked image", () => {
  const { b, d, u } = header(620, 2);
  d(36, 512);
  d(40, 2);
  d(44, 568);
  d(48, 1);
  d(52, 584);
  u(516, 1);
  u(518, 1);
  b[527] = 8;
  d(528, 8);
  d(532, 1);
  u(542, 1);
  d(580, 8);
  b.set([255, 0, 255, 0, 44, 55, 66, 255, 1], 584);
  const image = sff(b).sprites.get("0,1")!.read();
  expect(image.palette[image.data[0]]).toEqual([44, 55, 66, 255]);
});
it("prefers the character DEF and follows palette preference order", async () => {
  const files = new Map([
    ["x/ending.def", new Blob(["spr=ending.sff"])],
    ["x/ending.sff", new Blob()],
    [
      "x/hero.def",
      new Blob([
        "anim=hero.air\nsprite=hero.sff\npal.defaults = 6,3,4,2\npal1=base.act\npal6=blue.ACT\npal3=red.act",
      ]),
    ],
    ["x/hero.air", new Blob()],
    ["x/hero.sff", new Blob()],
    ["x/blue.act", new Blob()],
    ["x/red.act", new Blob()],
  ]);
  expect(await autoChoose(files)).toMatchObject({
    def: "x/hero.def",
    bank: "x/hero.sff",
    act: "x/blue.act",
  });
  files.delete("x/blue.act");
  expect((await autoChoose(files)).act).toBe("x/red.act");
});
it("reverses MUGEN ACT entries without reversing channels", () => {
  const b = new Uint8Array(768);
  b.set([10, 20, 30, 40, 50, 60], 762);
  expect(actPalette(b).slice(0, 2)).toEqual([
    [40, 50, 60, 0],
    [10, 20, 30, 255],
  ]);
  expect(() => actPalette(b.slice(3))).toThrow();
});
it("isolates the large portrait palette between shared PCX frames", () => {
  const { b, d, u } = header(3512, 1);
  d(20, 3);
  d(24, 512);
  b[32] = 1;
  for (let i = 0; i < 3; i++) {
    const p = 512 + 1000 * i;
    d(p, p + 1000);
    d(p + 4, 968);
    u(p + 12, i === 1 ? 9000 : 0);
    u(p + 14, i);
    b[p + 18] = i === 2 ? 1 : 0;
    b.set([10, 5, 1, 8], p + 32);
    b[p + 97] = 1;
    u(p + 98, 1);
    b[p + 160] = 1;
    b[p + 231] = 12;
    b[p + 235] = i + 1;
  }
  const act = new Uint8Array(768);
  act[762] = 35;
  const color = (bank: Bank, id: string) =>
    bank.sprites.get(id)!.read().palette[1][0];
  expect(color(sff(b), "0,2")).toBe(1);
  expect(color(sff(b, act), "0,2")).toBe(35);
  expect(color(sff(b, act), "9000,1")).toBe(2);
});
it("selects all readable actions, preserves manual mappings and prevents temporary registrations", async () => {
  const list = [
    actions[0],
    { ...actions[0], id: 4002 },
    { ...actions[0], id: 4002 },
    { ...actions[0], id: 1, frames: [] },
  ];
  const mapping = selectAll(list, ["stand", "", "", ""]);
  expect(mapping).toEqual(["stand", "mugen_4002", "mugen_4002_2", ""]);
  const r = await convert(project, list, bank, mapping, opts);
  const { next, entity } = addModel(project, r.plan);
  expect(r.count).toBe(3);
  expect(() => setMethod(next, entity, "know")).toThrow(/temporary/);
});

import { analyze, initialRules, resolveMove, translate } from "./combat";
import { pcm, readSnd } from "./sound";
const states = `[Data]
life = 740
power=2000
[Velocity]
walk.fwd = 3.2
[StateDef 401]
anim = 0
poweradd=-25
[State 401,1]
type=HitDef
trigger1=AnimElem = 2
damage=32, 4
hitsound=S3,1
[State 401,2]
type=PlaySnd
trigger1=Time = 5
value=1,2`;
const inputs = `[Command]
name="burst"
command=~D, DF, F, a
[Statedef -1]
[State -1, burst]
type=ChangeState
value=401
triggerall = command = "burst"`;
it("resolves commands through a state with a different AIR action", () => {
  const info = analyze([states, inputs], actions);
  expect(info.stats).toMatchObject({ life: 740, power: 2000, "walk.fwd": 3.2 });
  expect(info.bindings[0]).toMatchObject({
    action: 0,
    state: 401,
    keys: "D F A",
  });
  expect(info.moves[0].cues).toEqual([{ id: "1,2", frame: 1 }]);
  expect(info.moves[0].hits[0]).toEqual({ frame: 1, damage: 32, fx: "3,1" });
  expect(info.moves[0].cost).toBe(25);
});
it("avoids ambiguous state inference and nonliteral damage", () => {
  const info = analyze(
    [states, states.replace("401", "402").replace("32, 4", "var(3)")],
    actions,
  );
  expect(resolveMove(info, 0)).toBeUndefined();
  expect(resolveMove(info, 0, { state: 402 })?.hits[0].damage).toBeUndefined();
  expect(translate("x+y")).toBe("");
  expect(translate("~D, DB, B, b")).toBe("D B A2");
});
it("emits selected combat fields, palette files and assigned sounds", async () => {
  const info = analyze([states, inputs], actions);
  info.sounds.set("1,2", new Blob(["a"]));
  info.sounds.set("3,1", new Blob(["b"]));
  info.sounds.set("5,0", new Blob(["c"]));
  info.colors.set("blue", sprite.read().palette);
  const result = await convert(
    project,
    actions,
    bank,
    ["freespecial1"],
    opts,
    info,
    {
      ...initialRules,
      mp: "100",
      palettes: ["blue"],
      edits: { 0: { command: "D F A", cost: 25 } },
    },
  );
  expect(result.plan.raw).toContain("com D F A freespecial1");
  expect(result.plan.raw).toContain("energycost 25 1");
  expect(result.plan.raw).toContain("alternatepal data/chars/test/alt1.png");
  expect(result.plan.raw).toContain("sound data/chars/test/snd_1_2.wav");
  expect(result.plan.raw).toContain("hitfx data/chars/test/snd_3_1.wav");
  expect(result.plan.parsed.animations[0].frames[1].attack?.damage).toBe(32);
  expect(result.wavs).toBe(2);
  expect(result.assets).toHaveLength(5);
  expect(result.assets.map((a) => a.path)).toContain(
    "data/chars/test/snd_3_1.wav",
  );
});
it("honors explicit damage, audio opt-out and chain validation", async () => {
  const info = analyze([states], actions);
  const result = await convert(
    project,
    actions,
    bank,
    ["attack1"],
    opts,
    info,
    {
      ...initialRules,
      chain: "1 1",
      sound: "off",
      edits: { 0: { damage: "19" } },
    },
  );
  expect(result.plan.raw).toContain("atchain 1 1");
  expect(result.plan.parsed.animations[0].frames[1].attack?.damage).toBe(19);
  expect(result.wavs).toBe(0);
  await expect(
    convert(project, actions, bank, ["attack1"], opts, info, {
      ...initialRules,
      chain: "1 2",
    }),
  ).rejects.toThrow(/attack numbers/);
});
it("rejects duplicate command assignments", async () => {
  await expect(
    convert(
      project,
      [...actions, ...actions],
      bank,
      ["freespecial1", "freespecial2"],
      opts,
      analyze([], actions),
      {
        ...initialRules,
        edits: { 0: { command: "D F A" }, 1: { command: "d f a" } },
      },
    ),
  ).rejects.toThrow(/Two moves/);
});
it("extracts PCM sound entries with odd data lengths and rejects truncated banks", () => {
  const b = new Uint8Array(40 + 47);
  const v = new DataView(b.buffer);
  const chars = (pos: number, s: string) =>
    b.set(new TextEncoder().encode(s), pos);
  const d = (pos: number, n: number) => v.setUint32(pos, n, true);
  chars(0, "ElecbyteSnd");
  d(16, 1);
  d(20, 24);
  d(28, 47);
  d(32, 3);
  d(36, 1);
  chars(40, "RIFF");
  d(44, 39);
  chars(48, "WAVEfmt ");
  d(56, 16);
  d(60, 65537);
  d(64, 22050);
  d(68, 22050);
  d(72, 524289);
  chars(76, "data");
  d(80, 3);
  b.set([0, 128, 255], 84);
  expect(readSnd(b, []).get("3,1")?.size).toBe(50);
  expect(() => pcm(b.subarray(40, 86))).toThrow(/Truncated/);
  expect(() => readSnd(b.subarray(0, 8), [])).toThrow();
});

import {
  tracks,
  serialize,
  split,
  merge,
  ground,
  appendPlan,
  addDraft,
} from "./studioCore";
it("preserves frame events and costs through edits and clears inherited boxes", async () => {
  const r = await convert(project, actions, bank, ["idle"], opts);
  const list = tracks(r, actions, ["idle"]);
  const cells = list[0].cells;
  expect(ground(cells[0], bank, 2)).toMatchObject({ x: 3, y: 2 });
  list[0].start = ["energycost 15 1"];
  cells[1].events = ["sound data/test.wav", "hitfx data/hit.wav"];
  Object.assign(cells[1], { x: 14, y: 13, damage: 17, attack: [2, 3, 4, 5] });
  const result = serialize(r, tracks(serialize(r, list), actions, ["idle"]));
  expect(result.plan.raw).toContain("energycost 15 1");
  expect(result.plan.raw).toContain("sound data/test.wav");
  expect(result.plan.raw).toContain("hitfx data/hit.wav");
  expect(result.plan.raw).toContain("attack 2 3 4 5 17 0");
  expect(result.plan.raw).toContain("attack none");
  expect(result.plan.raw).toContain("bbox none");
  expect(result.plan.parsed.animations[0].frames[1].offset).toEqual([14, 13]);
});
it("splits at the loop point and guards command and chain targets when joining", async () => {
  const r = await convert(project, actions, bank, ["idle"], opts);
  const list = tracks(r, actions, ["idle"]);
  expect(() => split(list, 0, 1, "IDLE")).toThrow(/unique/);
  const parts = split(list, 0, 1, "attack2");
  expect(parts.map((p) => p.loop)).toEqual([null, 0]);
  for (const header of ["atchain 1 2", "com D F A attack2"])
    expect(() => merge(parts, 0, 1, header)).toThrow(/assignment/);
  expect(merge(parts, 0, 1, "")[0].cells).toEqual(list[0].cells);
});
it("appends with isolated files, revisions and unchanged registration", async () => {
  const r = await convert(project, actions, bank, ["idle"], opts);
  const saved = addDraft(project, r);
  expect(saved.modelsFile).toBe(project.modelsFile);
  expect(project.entities).toHaveLength(0);
  expect(saved.entities[0].registration).toBe("draft");
  expect(() => appendPlan(saved, saved.entities[0], r)).toThrow(/duplicate/);
  const extra = await convert(saved, actions, bank, ["attack2"], {
    ...opts,
    name: "Extra",
  });
  const before = saved.entities[0];
  const result = appendPlan(
    {
      ...saved,
      assetPaths: [...saved.assetPaths, "data/chars/test/IMPORT1_s0_0.png"],
    },
    before,
    extra,
  );
  expect(result.entity.raw.startsWith(before.raw)).toBe(true);
  expect(result.entity.revisions[1].raw).toBe(before.raw);
  expect(result.next.modelsFile).toBe(saved.modelsFile);
  expect(result.body).toContain("anim attack2");
  expect(result.body).toContain("import2_s0_0.png");
  expect(result.body).toContain(result.assets[0].path);
});
