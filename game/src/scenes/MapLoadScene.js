// The map's preparation before every game (plans/done/terrain-integration-plan.md 4., 7.): the terrain of the game's seed
// and world size with its road network (src/map/prepareMap.js: from this computer's cache, or routed in workers), with
// a progress bar; then the game scene starts with the same data and the ready map. Every way into a game comes here
// (startGame).
import Phaser from 'phaser';
import { Ui, T } from '../ui/Ui.js';
import { gridBackground } from '../ui/background.js';
import { S } from '../strings.js';
import { randomSeed } from '../state/seed.js';
import { prepareMap } from '../map/prepareMap.js';

/** The world size of a game that does not say (the size choice comes with the new game screen). */
export const DEFAULT_WORLD_SIZE = 'medium';

/**
 * Starts a game through the map's preparation: the same data as the game scene takes.
 * @param {Phaser.Scene} scene @param {any} data
 */
export function startGame(scene, data) { scene.scene.start('MapLoad', data); }

/** The seed and world size of the game the data describes (a save, a room's checkpoint, a room or a new game). */
export function mapOfGame(data) {
  const net = data?.net;
  const state = net?.checkpoint ? JSON.parse(net.checkpoint.state) : data?.state;
  const seed = state ? state.seed : net ? net.seed : data?.seed;
  const size = state?.worldSize ?? net?.worldSize ?? data?.worldSize ?? DEFAULT_WORLD_SIZE;
  return { seed, size };
}

export class MapLoadScene extends Phaser.Scene {
  constructor() { super('MapLoad'); }

  init(data) {
    this.data_ = { ...(data ?? {}) };
    // a new game without a seed draws it here, so the map and the game have the same one
    if (!this.data_.state && !this.data_.net && this.data_.seed === undefined) this.data_.seed = randomSeed();
    this.label = S.mapLoad.engine;
    this.value = 0;
    this.error = null;
  }

  create() {
    this.ui = new Ui(this);
    this.draw();
    const onResize = () => this.draw();
    this.scale.on('resize', onResize);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.scale.off('resize', onResize));
    const { seed, size } = mapOfGame(this.data_);
    prepareMap(seed, size, (p) => {
      if (!this.sys.isActive()) return;
      this.value = p.phase === 'engine' ? 0.02 : p.phase === 'cache' ? 0.05 : p.phase === 'roads' ? 0.05 + 0.85 * (p.done / Math.max(1, p.total)) : 0.9 + 0.1 * p.done;
      this.label = p.phase === 'roads' ? S.mapLoad.roads(p.done, p.total) : S.mapLoad[p.phase];
      this.draw();
    }).then((terrain) => {
      if (this.sys.isActive()) this.scene.start('Game', { ...this.data_, terrain });
    }, (e) => {
      console.error(e);
      if (!this.sys.isActive()) return;
      this.error = S.mapLoad.failed(e?.message ?? String(e));
      this.draw();
    });
  }

  draw() {
    const W = this.scale.width, H = this.scale.height;
    this.ui.clear();
    gridBackground(this.ui, W, H);
    this.ui.text(W / 2, H / 2 - 60, S.mapLoad.title, { size: T.f.h2, bold: true, color: T.c.accent, origin: [0.5, 0.5] });
    const bw = Math.min(400, W - 80);
    this.ui.rect(W / 2 - bw / 2, H / 2, bw, 12, T.line, 1, { radius: 6 });
    this.ui.rect(W / 2 - bw / 2, H / 2, Math.max(12, bw * this.value), 12, T.accent, 1, { radius: 6 });
    this.ui.text(W / 2, H / 2 + 30, this.error ?? this.label, { size: T.f.ml, color: this.error ? T.c.bad : T.c.dim, origin: [0.5, 0] });
    if (this.error) this.ui.button(W / 2 - 80, H / 2 + 80, 160, 44, S.mapLoad.back, () => this.scene.start('MainMenu'));
  }
}
