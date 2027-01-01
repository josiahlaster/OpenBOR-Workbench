import { describe, expect, it } from 'vitest';
import { addModel, initial, planModel, registration, setMethod } from './creator';
import { generateModelsManifest, parseModelsManifest } from './modelsManifest';
import { presets } from '../lib/modelFiles';
import type { Project } from './types';

const project: Project = {
  description: "",
  id: 'project',
  name: 'Test',
  createdAt: 0,
  updatedAt: 0,
  entities: [],
  assetPaths: [],
  modelsFile: null,
  modelsFileName: 'models.txt',
};
const source = presets[0].source;
const settings = { ...initial(source), name: 'Marcus' };

describe('model creator', () => {
  it.each(presets)('creates $title with the default know method', (t) => {
    const plan = planModel(project, t.source, { ...initial(t.source), name: 'Test' });
    expect(plan.errors).toEqual([]);
    expect(plan.parsed.name).toBe('Test');
    expect(plan.raw).not.toMatch(/%Name|%FullName|%Sprite|%Data/);
    expect(plan.findings.filter((f) => f.code === 'FIELD_NUMBER')).toEqual([]);
    const { next, entity } = addModel(project, plan);
    expect(registration(next, entity)).toBe('know');
    expect(next.modelsFile).toContain('know Test data/chars/test/test.txt');
    expect(next.entities[0].revisions[0].raw).toBe(plan.raw);
    expect(project.entities).toHaveLength(0);
  });
  it('preserves manifest comments, aliases, order and line endings', () => {
    const base = '# existing\r\nknow Hero data/hero.txt # keep me\r\nmaxplayers 2\r\n';
    const game = { ...project, modelsFile: base };
    const { next, entity } = addModel(game, planModel(game, source, settings));
    expect(next.modelsFile).toBe(base + 'know Marcus data/chars/marcus/marcus.txt\r\n');
    const loaded = setMethod(next, entity, 'load');
    expect(loaded.modelsFile).toBe(base + 'load Marcus data/chars/marcus/marcus.txt\r\n');
    expect(setMethod(loaded, entity, 'draft').modelsFile).toBe(base);
  });
  it('keeps drafts out of generated and regenerated manifests', () => {
    const { next, entity } = addModel(project, planModel(project, source, { ...settings, method: 'draft' }));
    expect(registration(next, entity)).toBe('draft');
    expect(parseModelsManifest(next.modelsFile!).entries).toHaveLength(0);
    expect(generateModelsManifest(next.entities, next.modelsFile)).not.toContain('Marcus');
    const game = setMethod(next, entity, 'know');
    expect(generateModelsManifest(game.entities, game.modelsFile)).toContain('know Marcus');
  });
  it('preserves on-demand loading when a registration uses an alias', () => {
    const { entity } = addModel(project, planModel(project, source, settings));
    expect(generateModelsManifest([entity], 'know Alias ' + entity.path)).toContain('know Marcus ');
  });
  it('catches case-insensitive name, path and sprite conflicts inside imported root folders', () => {
    const game = {
      ...project,
      assetPaths: ['Sample/Data/Chars/Marcus/00.PNG', 'Sample/Data/Chars/Marcus/Marcus.TXT'],
      modelsFile: 'know MARCUS data/test.txt',
    };
    expect(planModel(game, source, settings).errors.length).toBeGreaterThanOrEqual(3);
    expect(
      planModel(project, source, { ...settings, folder: 'data/../escape' }).errors.length,
    ).toBeGreaterThan(0);
  });
  it('allows a custom destination, animation list, attack and sprite', () => {
    const plan = planModel(project, source, {
      ...settings,
      folder: 'data/heroes',
      filename: 'max.txt',
      named: false,
      damage: '11',
      health: '250',
      animations: ['idle', 'attack1', 'jump'],
      sprite: 'upload',
      image: 'Test.GIF',
    });
    expect(plan.errors).toEqual([]);
    expect(plan.path).toBe('data/heroes/max.txt');
    expect(plan.parsed.animations.map((a) => a.name)).toEqual(['idle', 'attack1', 'jump']);
    expect(plan.parsed.stats.totalDamage).toBe(11);
    expect(plan.refs).toEqual(['data/heroes/00.gif']);
    expect(plan.raw).toMatch(/health\s+250/);
  });
  it('resolves legacy and custom sprite references without writing shared assets', () => {
    const game = { ...project, assetPaths: ['Build/Data/Art/face.png'] };
    const t = 'name %FullName\ntype npc\nanim idle\n frame %Sprite\n';
    const plan = planModel(game, t, {
      ...initial(t),
      name: 'Echo',
      sprite: 'existing',
      image: 'Build/Data/Art/face.png',
    });
    expect(plan.asset).toBe('');
    expect(plan.refs).toEqual(['data/Art/face.png']);
    expect(plan.errors).toEqual([]);
    const effect = presets[5].source;
    expect(planModel(project, effect, { ...initial(effect), name: 'Glow' }).asset).toBe(
      'data/chars/misc/empty.gif',
    );
  });
});
