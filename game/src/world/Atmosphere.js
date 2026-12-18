// @ts-check
// Light, sky, emission fog and the sun's shadow map of the world (spec/lighting-shadows-particles.md).
// Owned by World; it only changes the scene's lights, background and fog.
import * as THREE from 'three';

const SKY = new THREE.Color(0xa9cbe6);
const SMOG = new THREE.Color(0x8a8170);
const HAZE = new THREE.Color(0xb8b2a6);
const WEATHER_SKY = new THREE.Color(0x8d969e);
const FLASH_SKY = new THREE.Color(0xdde4f0);   // the sky lit by a lightning strike
const SUN_INTENSITY = 2;
const HEMI_INTENSITY = 1.5;
const FOG_TIME_CONSTANT = 3;   // seconds (javaslat)
/** The horizon fog starts at this share of the render distance (plans/done/terrain-integration-plan.md 11., as the study). */
export const HORIZON_START = 0.55;

/**
 * Two fogs at once (plans/done/terrain-integration-plan.md 11.): the horizon's linear fog (HORIZON_START·R → R, always: the
 * world melts into the sky towards the edge of the render distance, so its edge never shows) and the emission fog
 * (exponential, its density from the pollution). Three.js knows one fog per scene and uploads either near/far (Fog)
 * or the density (FogExp2), so this is a linear Fog whose `near` carries the render distance and whose `far` carries
 * the emission fog's density; the shared fog chunk below takes the larger cover of the two. Every built-in material
 * (and any shader with the fog chunks) gets it.
 */
class HorizonFog extends THREE.Fog {
  constructor(color) { super(color, 1000, 0.001); }
  /** the render distance R (m) */
  get horizon() { return this.near; }
  set horizon(r) { this.near = r; }
  /** the emission fog's density (as FogExp2.density) */
  get density() { return this.far; }
  set density(d) { this.far = d; }
}
THREE.ShaderChunk.fog_fragment = /* glsl */`
#ifdef USE_FOG
  #ifdef FOG_EXP2
    float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
  #else
    // HorizonFog: fogNear = the render distance, fogFar = the emission fog's density
    float fogFactor = max( smoothstep( ${HORIZON_START.toFixed(2)} * fogNear, fogNear, vFogDepth ), 1.0 - exp( - fogFar * fogFar * vFogDepth * vFogDepth ) );
  #endif
  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
#endif
`;

export class Atmosphere {
  /** @param {THREE.Scene} scene @param {THREE.WebGLRenderer} renderer @param {number} fogLevel starting fog (0..1) */
  constructor(scene, renderer, fogLevel) {
    this.scene = scene;
    this.renderer = renderer;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.shadowMap.autoUpdate = false;
    /** The sky colour (also the scene background). */
    this.background = SKY.clone();
    scene.background = this.background;
    this.fog = new HorizonFog(SKY.getHex());
    scene.fog = this.fog;

    this.hemi = new THREE.HemisphereLight(0xdff1ff, 0x59606b, HEMI_INTENSITY);
    this.sun = new THREE.DirectionalLight(0xffffff, SUN_INTENSITY);
    this.sun.shadow.mapSize.set(1024, 1024);
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.6;
    const sc = this.sun.shadow.camera;
    sc.left = -110; sc.right = 110; sc.top = 110; sc.bottom = -110; sc.near = 1; sc.far = 400;
    scene.add(this.hemi, this.sun, this.sun.target);
    /** Camera target where the shadow map was last drawn; far away = redraw on the next update. */
    this.shadowAnchor = new THREE.Vector3(1e9, 0, 0);
    this.fogShown = fogLevel;
    this.tmpSky = new THREE.Color();
  }

  /** Real shadow map only at MEDIUM (LOW = blob shadows, drawn by UnitViews). */
  setShadows(level) {
    this.sun.castShadow = level === 'MEDIUM';
    this.invalidateShadow();
  }

  /** Frees the shadow map; the renderer is shared with the next session. */
  dispose() {
    this.scene.remove(this.hemi, this.sun, this.sun.target);
    this.hemi.dispose();
    this.sun.dispose();
  }

  /** Something changed on the ground: redraw the shadow map on the next update. */
  invalidateShadow() { this.shadowAnchor.set(1e9, 0, 0); }

  /**
   * @param {number} dt seconds
   * @param {{ target: THREE.Vector3, animate: boolean, fogTarget: number, renderDistance: number, cameraDistance: number, darken: number, flash?: number }} o
   *   animate: animated instances moved this frame (their shadows need a redraw now and then)
   */
  update(dt, o) {
    // One sun shadow map around the camera, redrawn only when needed.
    const t = o.target;
    this.sun.position.set(t.x + 60, 120, t.z + 45);
    this.sun.target.position.set(t.x, 0, t.z);
    if (this.sun.castShadow && (this.shadowAnchor.distanceTo(t) > 20 || o.animate)) {
      this.shadowAnchor.copy(t);
      this.sun.target.updateMatrixWorld();
      this.renderer.shadowMap.needsUpdate = true;
    }
    // Emission fog follows the last 5 game days, eased with a 3 s time constant.
    this.fogShown += (o.fogTarget - this.fogShown) * (1 - Math.exp(-dt / FOG_TIME_CONSTANT));
    this.applyFog(this.fogShown, o.renderDistance, o.cameraDistance, o.darken, o.flash ?? 0);
  }

  /** f = 0..1 (spec/lighting-shadows-particles.md#kibocsátás-és-köd-javaslat); wd = weather darkening; flash = lightning 0..1. */
  applyFog(f, R, D, wd, flash = 0) {
    const base = 0.3 / R;
    // At full fog the render-distance edge is at most 85% covered and the camera target at least 70% visible.
    const max = Math.min(1.377 / R, 0.597 / Math.max(D, 1));
    const fog = this.fog;
    fog.horizon = R;
    fog.density = base + f * Math.max(0, max - base);
    fog.color.copy(SKY).lerp(SMOG, f * 0.85);
    this.background.copy(this.tmpSky.copy(SKY).lerp(HAZE, f * 0.5)).lerp(fog.color, 0.35);
    // the horizon melts into the sky: the fog has the sky's colour (no line where the land ends)
    fog.color.lerp(this.background, 0.6);
    // Rain or snow (extras) darkens the light a little on top of the emission fog.
    if (wd) this.background.lerp(WEATHER_SKY, wd * 2);
    this.sun.intensity = SUN_INTENSITY * (1 - 0.3 * f) * (1 - wd);
    this.hemi.intensity = HEMI_INTENSITY * (1 - 0.15 * f) * (1 - wd * 0.5);
    if (flash) {
      this.background.lerp(FLASH_SKY, flash * 0.6);
      this.hemi.intensity *= 1 + flash * 1.2;
    }
  }
}
