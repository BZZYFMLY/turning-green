// The industrial buildings of the study in the 3D view (game/src/sim/terrain/v2/industry.js): one of each around every home, on the base
// level of their footprint (buildProbe), registered in world.buildings (the vegetation keeps off them), and their
// industrial roads (spec "Ipari utak"): a few per frame into the road network (drawn and graded like the settlement
// roads), and each home's network on to the nearest settlement road once the routed roads reach it.
import * as THREE from 'three';
import { centred, placeCopy } from '../../../game/src/world/terrain/modelFit.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { CELL } from '../../../game/src/sim/terrain/v2/terrain.js';
import { buildProbe } from '../../../game/src/sim/terrain/v2/buildProbe.js';
import { createIndustry, INDUSTRY } from '../../../game/src/sim/terrain/v2/industry.js';

const URLS = import.meta.glob('../../../assets/models/*/*.glb', { query: '?url', import: 'default', eager: true });
const urlOf = (slug) => Object.entries(URLS).find(([p]) => p.endsWith(`/${slug}/${slug}.glb`))?.[1];

export class IndustryLayer {
  /** @param {THREE.Scene} scene @param {(link: any) => void} onRoad a new road (into the network, drawn, graded) */
  constructor(scene, onRoad) {
    this.group = new THREE.Group();
    scene.add(this.group);
    this.onRoad = onRoad;
    this.loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    /** @type {Map<string, Promise<THREE.Group>>} */
    this.models = new Map();
    this.industry = null;
    this.world = null;
  }

  model(slug) {
    if (!this.models.has(slug)) this.models.set(slug, this.loader.loadAsync(urlOf(slug)).then((g) => centred(g.scene)));
    return /** @type {Promise<THREE.Group>} */ (this.models.get(slug));
  }

  /** After the view registered the start buildings. */
  setWorld(world) {
    for (const c of [...this.group.children]) c.removeFromParent();
    this.world = world;
    const ind = createIndustry(world);
    this.industry = ind;
    world.industry = ind;
    const t0 = performance.now();
    ind.place();
    this.placeMs = performance.now() - t0;
    this.roadsDone = false;
    this.linkTimer = 0;
    for (const s of ind.sites) {
      if (!INDUSTRY.includes(s.slug)) continue;   // (the start buildings are the view's)
      const base = buildProbe(world, s.i, s.j, s.w, s.d).base;
      this.onPad?.({ i: s.i, j: s.j, w: s.w, d: s.d, base });   // (the view levels the ground under it)
      this.model(s.slug).then((m) => {
        if (this.world !== world) return;
        const o = placeCopy(m);
        o.position.set((s.i + s.w / 2) * CELL, base, (s.j + s.d / 2) * CELL);
        this.group.add(o);
        this.smoke?.track(o);
      }).catch(() => {});
    }
  }

  /** Every frame: a few milliseconds of industrial road search; the home networks' links to the settlement roads. */
  update(dt) {
    const ind = this.industry;
    if (!ind) return;
    const t0 = performance.now();
    while (!this.roadsDone && performance.now() - t0 < 6) {
      const link = ind.nextRoad();
      if (link === undefined) { this.roadsDone = true; this.connectPorts(); break; }
      if (link) this.onRoad(link);
    }
    if (!this.roadsDone) return;
    this.linkTimer -= dt;
    if (this.linkTimer > 0 || ind.nets.every((n) => n.linked)) return;
    this.linkTimer = 1;
    this.world.homes.forEach((_, k) => { const link = ind.linkHome(k); if (link) { this.onRoad(link); this.connectPorts(); } });
  }

  /**
   * Every building's port opens towards the building. A building's own road starts at its port with that branch,
   * but the first building of a home (its pumpjack) gets no road of its own: the next ones' roads end on its port
   * from their side, so the road ran past it. A port on a road without the branch gets it now: a road of one cell
   * (no change to the generator, so the industry of the two engines stays the same).
   */
  connectPorts() {
    const sm = this.world.settlements;
    for (const s of this.industry.sites) {
      const p = s.port, r = sm.roadsIn(p.i, p.j, 1, 1)[0], toward = (p.dir + 2) % 4;
      if (!r || r.mask & (1 << toward)) continue;
      this.onRoad({ path: [{ i: p.i, j: p.j, level: r.level }], pa: p, pb: p, industrial: true });
    }
  }
}
